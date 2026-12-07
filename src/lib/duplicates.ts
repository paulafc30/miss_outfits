import type { Clothe } from '@/types/database'
import { compareSignatures } from './imageHash'

export interface DuplicateInput {
  name: string
  brand?: string | null
  categoryId?: string | null
  colors?: string[]
  /** Firma visual de la foto portada de la prenda nueva (si se pudo calcular). */
  imageHash?: string | null
}

export interface DuplicateMatch {
  clothe: Clothe
  score: number
  reasons: string[]
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'en', 'para', 'un', 'una', 'a'])

function tokens(s: string): Set<string> {
  return new Set(
    normalize(s)
      .split(' ')
      .filter((t) => t.length > 1 && !STOPWORDS.has(t)),
  )
}

/** Parecido entre dos nombres, de 0 a 1 (mezcla Jaccard y contención de tokens). */
export function nameSimilarity(a: string, b: string): number {
  const na = normalize(a)
  const nb = normalize(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  const ta = tokens(a)
  const tb = tokens(b)
  if (ta.size === 0 || tb.size === 0) return 0
  let inter = 0
  for (const t of ta) if (tb.has(t)) inter++
  const jaccard = inter / (ta.size + tb.size - inter)
  // "Camiseta blanca" dentro de "Camiseta blanca básica" cuenta como parecido, pero un nombre
  // de una sola palabra ("Top") no debe parecerse a todo lo que lo contenga ("Top amarillo").
  const containment = Math.min(ta.size, tb.size) >= 2 ? inter / Math.min(ta.size, tb.size) : 0
  return Math.max(jaccard, containment * 0.85)
}

/** Umbrales de la firma visual (forma 256 bits, color medio, proporción). */
const SHAPE_STRONG = 26 // ≈ 10 % de bits distintos
const SHAPE_MEDIUM = 46 // ≈ 18 %
const COLOR_OK = 70 // distancia RGB máxima para considerar el mismo color
const COLOR_CONFLICT = 110 // por encima, son claramente colores distintos
const ASPECT_OK = 0.35 // diferencia de proporción máxima (escala log)

/**
 * Busca en `existing` prendas que podrían ser la misma que `input`.
 * `hashes` mapea id de prenda -> firma visual de su foto portada (solo las calculadas).
 *
 * Reglas, de más a menos importante:
 *  - Descarte: si las dos tienen categoría y es distinta, o las dos tienen colores y no
 *    comparten ninguno, NO son la misma prenda (un bolso marrón no es un bolso rojo).
 *  - La foto por sí sola nunca basta: debe parecerse en forma, color y proporción.
 *  - Mismo nombre (o casi) sin nada que lo contradiga sí avisa.
 */
export function findDuplicates(
  input: DuplicateInput,
  existing: Clothe[],
  hashes: Map<string, string>,
  max = 3,
): DuplicateMatch[] {
  const brand = normalize(input.brand ?? '')
  const colors = new Set((input.colors ?? []).map(normalize).filter(Boolean))
  const out: DuplicateMatch[] = []

  for (const c of existing) {
    // --- descartes ---
    if (input.categoryId && c.category_id && input.categoryId !== c.category_id) continue
    const cColors = (c.colors && c.colors.length > 0 ? c.colors : c.color ? [c.color] : []).map(normalize).filter(Boolean)
    const sharedColor = colors.size > 0 && cColors.some((x) => colors.has(x))
    if (colors.size > 0 && cColors.length > 0 && !sharedColor) continue

    const cmp = input.imageHash && hashes.get(c.id) ? compareSignatures(input.imageHash, hashes.get(c.id)!) : null
    // sin colores escritos, el color de la foto también puede descartar
    if (cmp && cmp.colorDist > COLOR_CONFLICT && (colors.size === 0 || cColors.length === 0)) continue

    // --- puntuación ---
    const reasons: string[] = []
    let score = 0

    const visualOk = !!cmp && cmp.colorDist <= COLOR_OK && cmp.aspectDiff <= ASPECT_OK
    let imageMatch = false
    if (cmp && visualOk && cmp.dist <= SHAPE_STRONG) {
      score += 0.65
      imageMatch = true
      reasons.push('foto casi idéntica')
    } else if (cmp && visualOk && cmp.dist <= SHAPE_MEDIUM) {
      score += 0.3
      imageMatch = true
      reasons.push('foto muy parecida')
    }

    const nameSim = nameSimilarity(input.name, c.name)
    if (nameSim >= 0.85) {
      score += 0.6
      reasons.push('mismo nombre')
    } else if (nameSim >= 0.5) {
      score += 0.25
      reasons.push('nombre parecido')
    }

    // los extras solo suman si ya hay algo en que apoyarse
    if (imageMatch || nameSim >= 0.5) {
      if (brand && normalize(c.brand ?? '') === brand) { score += 0.1; reasons.push('misma marca') }
      if (input.categoryId && c.category_id === input.categoryId) { score += 0.1; reasons.push('misma categoría') }
      if (sharedColor) { score += 0.1; reasons.push('mismo color') }
    }

    if (score >= 0.6) out.push({ clothe: c, score, reasons })
  }

  return out.sort((a, b) => b.score - a.score).slice(0, max)
}
