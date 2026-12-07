/**
 * Firma visual para comparar el parecido de dos fotos de prendas (forma + color + proporción).
 * Detecta la misma foto (o casi: comprimida, recortada un poco). No reconoce la misma prenda
 * fotografiada de otra forma.
 */

import { decodeImage } from './imageOrientation'

const CACHE_KEY = 'miss-outfits:img-sig-v2'
const memory = new Map<string, string>()

function readCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function writeCache(url: string, hash: string) {
  try {
    const c = readCache()
    c[url] = hash
    const keys = Object.keys(c)
    if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete c[k]
    localStorage.setItem(CACHE_KEY, JSON.stringify(c))
  } catch {
    // localStorage no disponible: solo caché en memoria
  }
}

/** Firma visual: forma (dHash 256 bits), color medio del objeto y proporción alto/ancho. */
export interface Signature {
  hash: string
  rgb: [number, number, number]
  aspect: number
}

export function serializeSignature(s: Signature): string {
  return `${s.hash}|${s.rgb.join(',')}|${s.aspect.toFixed(2)}`
}

export function parseSignature(raw: string): Signature | null {
  const [hash, rgb, aspect] = raw.split('|')
  if (!hash) return null
  const parts = (rgb ?? '').split(',').map(Number)
  const asp = Number(aspect)
  return {
    hash,
    rgb: parts.length === 3 && parts.every(Number.isFinite) ? [parts[0], parts[1], parts[2]] : [128, 128, 128],
    aspect: Number.isFinite(asp) && asp > 0 ? asp : 1,
  }
}

/**
 * Calcula la firma de una imagen:
 *  1. Se reduce a ~96 px y se estima el color de fondo con las esquinas.
 *  2. Se recorta al objeto (todo lo que difiere del fondo): así una prenda sobre fondo blanco
 *     se compara por su silueta y no por el fondo, que es casi igual en todas las fotos.
 *  3. Se calcula el dHash del recorte, el color medio del objeto y su proporción.
 */
function signatureFromBitmap(bmp: ImageBitmap | HTMLImageElement): Signature {
  const srcW = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width
  const srcH = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height
  const scale = 96 / Math.max(srcW, srcH)
  const W = Math.max(8, Math.round(srcW * scale))
  const H = Math.max(8, Math.round(srcH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.fillStyle = '#fff' // los PNG transparentes (recortes) cuentan como fondo blanco
  ctx.fillRect(0, 0, W, H)
  ctx.drawImage(bmp, 0, 0, W, H)
  const { data } = ctx.getImageData(0, 0, W, H)

  const px = (x: number, y: number) => {
    const i = (y * W + x) * 4
    return [data[i], data[i + 1], data[i + 2]]
  }
  // fondo = media de bloques 3x3 en las cuatro esquinas
  const bg = [0, 0, 0]
  let n = 0
  for (const [cx, cy] of [[0, 0], [W - 3, 0], [0, H - 3], [W - 3, H - 3]]) {
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        const p = px(cx + dx, cy + dy)
        bg[0] += p[0]; bg[1] += p[1]; bg[2] += p[2]; n++
      }
    }
  }
  bg[0] /= n; bg[1] /= n; bg[2] /= n

  let minX = W, minY = H, maxX = -1, maxY = -1, count = 0
  const sum = [0, 0, 0]
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = px(x, y)
      const d = Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2])
      if (d > 40) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; count++
      }
    }
  }

  let bx = 0, by = 0, bw = W, bh = H
  let rgb: [number, number, number]
  const ratio = count / (W * H)
  if (count > 0 && ratio >= 0.015 && ratio <= 0.97) {
    // pequeño margen alrededor del objeto
    const mx = Math.round((maxX - minX + 1) * 0.04)
    const my = Math.round((maxY - minY + 1) * 0.04)
    bx = Math.max(0, minX - mx)
    by = Math.max(0, minY - my)
    bw = Math.min(W, maxX + mx + 1) - bx
    bh = Math.min(H, maxY + my + 1) - by
    rgb = [Math.round(sum[0] / count), Math.round(sum[1] / count), Math.round(sum[2] / count)]
  } else {
    // sin fondo claro (foto de escena completa): se usa la imagen entera
    let r = 0, g = 0, b = 0
    for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2] }
    const total = data.length / 4
    rgb = [Math.round(r / total), Math.round(g / total), Math.round(b / total)]
  }

  // dHash 16x16 del recorte (17 columnas para comparar vecinos)
  const HC = 17
  const HR = 16
  const small = document.createElement('canvas')
  small.width = HC
  small.height = HR
  const sctx = small.getContext('2d', { willReadFrequently: true })
  if (!sctx) throw new Error('canvas')
  sctx.fillStyle = '#fff'
  sctx.fillRect(0, 0, HC, HR)
  sctx.drawImage(canvas, bx, by, bw, bh, 0, 0, HC, HR)
  const sd = sctx.getImageData(0, 0, HC, HR).data
  const gray: number[] = []
  for (let i = 0; i < sd.length; i += 4) gray.push(0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2])
  let bits = ''
  for (let y = 0; y < HR; y++) {
    for (let x = 0; x < HC - 1; x++) bits += gray[y * HC + x] > gray[y * HC + x + 1] ? '1' : '0'
  }
  let hex = ''
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)

  return { hash: hex, rgb, aspect: bw / bh }
}

/** Firma visual (serializada) de un File (foto recién elegida). */
export async function hashFile(file: Blob): Promise<string | null> {
  try {
    const bmp = await decodeImage(file)
    const h = serializeSignature(signatureFromBitmap(bmp))
    if ('close' in bmp) bmp.close()
    return h
  } catch {
    return null
  }
}

/** Firma visual (serializada) de una foto por URL (con caché). Devuelve null si no se puede descargar. */
export async function hashUrl(url: string, signal?: AbortSignal): Promise<string | null> {
  const cached = memory.get(url) ?? readCache()[url]
  if (cached) {
    memory.set(url, cached)
    return cached
  }
  try {
    if (signal?.aborted) return null
    const res = await fetch(url, { signal })
    if (!res.ok) return null
    const h = await hashFile(await res.blob())
    if (h) {
      memory.set(url, h)
      writeCache(url, h)
    }
    return h
  } catch {
    return null
  }
}

/** Distancia de Hamming entre las partes "forma" (hex) de dos firmas. 0 = idénticas. */
export function hashDistance(a: string, b: string): number {
  const ha = a.split('|')[0]
  const hb = b.split('|')[0]
  let d = 0
  for (let i = 0; i < Math.min(ha.length, hb.length); i++) {
    let x = parseInt(ha[i], 16) ^ parseInt(hb[i], 16)
    while (x) {
      d += x & 1
      x >>= 1
    }
  }
  return d
}

export interface SignatureComparison {
  /** Bits distintos en la forma (0-256). */
  dist: number
  /** Distancia entre los colores medios (0-441). */
  colorDist: number
  /** Diferencia de proporción alto/ancho, en escala logarítmica (0 = igual). */
  aspectDiff: number
}

export function compareSignatures(a: string, b: string): SignatureComparison | null {
  const sa = parseSignature(a)
  const sb = parseSignature(b)
  if (!sa || !sb) return null
  return {
    dist: hashDistance(a, b),
    colorDist: Math.hypot(sa.rgb[0] - sb.rgb[0], sa.rgb[1] - sb.rgb[1], sa.rgb[2] - sb.rgb[2]),
    aspectDiff: Math.abs(Math.log(sa.aspect / sb.aspect)),
  }
}
