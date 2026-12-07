import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/**
 * Reglas deterministas para las sugerencias de outfit (no dependen de la IA):
 *  - clima: con frío se descartan prendas claramente de verano; con calor, las de invierno.
 *  - gym: solo se ofrece calzado que parezca deportivo.
 * Todas las funciones de filtrado tienen una red de seguridad: si el filtro dejara el
 * armario sin lo básico (algo de arriba y de abajo), se devuelve la lista sin filtrar.
 */

export interface RuleItem {
  id: string
  nombre: string
  tags: string | null
  tipo: string
  /** Nombres de las temporadas asignadas a la prenda (vacío = sin temporada). */
  temporadas?: string[]
}

export function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Prendas que por su nombre son claramente de calor. */
const SUMMER_NAME = /manga corta|sin manga|tirantes|\bshorts?\b|bermudas?|pantalon(es)? cortos?|sandalias?|chanclas?|halter|strapless|bikini|banador|top corto|crop/
/** Prendas que por su nombre son claramente de mucho abrigo. */
const WINTER_NAME = /plumifero|plumas|forro polar|borrego|bufanda|guantes|gorro de lana|abrigo|jersey de lana|punto grueso/
/** Calzado que parece deportivo. */
const SPORT_SHOE = /deport|running|correr|runner|train|entren|gym|fitness|trail|crossfit|padel|tenis|futbol|sport|nike|adidas|asics|new balance|puma|reebok|hoka/

const COLD_MAX = 14 // °C: por debajo, se evita la ropa de verano
const HOT_MIN = 26 // °C: por encima, se evita la ropa de mucho abrigo

const WARM_SEASON = /primavera|verano/
const COLD_SEASON = /otono|invierno/

function textOf(i: RuleItem): string {
  return norm(`${i.nombre} ${i.tags ?? ''}`)
}

function seasonKinds(i: RuleItem): { warm: boolean; cold: boolean } | null {
  const names = (i.temporadas ?? []).map(norm)
  if (names.length === 0) return null
  return { warm: names.some((n) => WARM_SEASON.test(n)), cold: names.some((n) => COLD_SEASON.test(n)) }
}

export function isTooLightForCold(i: RuleItem): boolean {
  if (i.tipo === 'swimwear') return true
  if (SUMMER_NAME.test(textOf(i))) return true
  const k = seasonKinds(i)
  // solo marcada como primavera/verano y no como otoño/invierno
  return !!k && k.warm && !k.cold
}

export function isTooWarmForHeat(i: RuleItem): boolean {
  if (WINTER_NAME.test(textOf(i))) return true
  const k = seasonKinds(i)
  return !!k && k.cold && !k.warm
}

function hasBasics(items: RuleItem[]): boolean {
  const top = items.some((i) => i.tipo === 'top' || i.tipo === 'fullbody')
  const bottom = items.some((i) => i.tipo === 'bottom' || i.tipo === 'fullbody')
  return top && bottom
}

/** Quita prendas que no pegan con la temperatura. Si no quedaría un outfit posible, no filtra. */
export function filterByClimate<T extends RuleItem>(items: T[], tempC: number | null): T[] {
  if (tempC === null || Number.isNaN(tempC)) return items
  let filtered = items
  if (tempC <= COLD_MAX) filtered = items.filter((i) => !isTooLightForCold(i))
  else if (tempC >= HOT_MIN) filtered = items.filter((i) => !isTooWarmForHeat(i))
  else return items
  return hasBasics(filtered) ? filtered : items
}

export function isSportShoe(i: RuleItem): boolean {
  return SPORT_SHOE.test(textOf(i))
}

/** Para gym: del calzado solo deja el que parece deportivo (el resto de prendas no se toca). */
export function filterGymFootwear<T extends RuleItem>(items: T[]): T[] {
  return items.filter((i) => i.tipo !== 'footwear' || isSportShoe(i))
}

/** Frase extra para el prompt según la temperatura. */
export function climatePromptRule(tempC: number | null): string {
  if (tempC === null) return ''
  if (tempC <= COLD_MAX) {
    return 'Hace frio: NO elijas prendas de manga corta, sin mangas, de tirantes, shorts/pantalones cortos ni sandalias. Prioriza manga larga, pantalon largo y capas.'
  }
  if (tempC >= HOT_MIN) {
    return 'Hace calor: NO elijas prendas de abrigo ni de manga larga gruesa; prioriza ropa ligera.'
  }
  return ''
}

/** Mapa id de prenda -> nombres de sus temporadas (para las reglas de clima). */
export async function fetchSeasonNames(
  supabase: SupabaseClient,
  clotheIds: string[],
): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  if (clotheIds.length === 0) return out
  try {
    const { data: links } = await supabase
      .from('clothe_seasons')
      .select('clothe_id, season_id')
      .in('clothe_id', clotheIds)
    const seasonIds = [...new Set((links ?? []).map((l: { season_id: string }) => l.season_id))]
    if (seasonIds.length === 0) return out
    const { data: seasons } = await supabase.from('seasons').select('id, name').in('id', seasonIds)
    const nameById: Record<string, string> = {}
    for (const s of seasons ?? []) nameById[s.id] = s.name
    for (const l of links ?? []) {
      const n = nameById[l.season_id]
      if (!n) continue
      ;(out[l.clothe_id] ||= []).push(n)
    }
  } catch {
    // sin temporadas no pasa nada: las reglas siguen funcionando por nombre
  }
  return out
}
