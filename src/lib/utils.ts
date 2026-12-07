import { ClothesStatus } from '@/types/database'

export const STATUS_LABELS: Record<ClothesStatus, string> = {
  closet: 'Armario',
  baul: 'Baúl',
  en_venta: 'En Venta',
  vendida: 'Vendida',
  archivada: 'Archivada',
}

export const STATUS_COLORS: Record<ClothesStatus, string> = {
  closet:    'bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200',
  baul:      'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  en_venta:  'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',
  vendida:   'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-200',
  archivada: 'bg-surface-soft text-muted',
}

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  return new Date(value).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatPrice(value: number | null | undefined): string {
  if (value == null) return ''
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value)
}

/** Llama al endpoint público de microlink.io para extraer metadatos de una URL. */
export async function fetchUrlPreview(url: string): Promise<{
  title?: string
  image?: string
  description?: string
  price?: number
} | null> {
  try {
    const r = await fetch(`https://api.microlink.io?url=${encodeURIComponent(url)}`)
    if (!r.ok) return null
    const json = await r.json()
    if (json.status !== 'success') return null
    const data = json.data ?? {}
    return {
      title: typeof data.title === 'string' ? data.title : undefined,
      // Antes caia al logo del sitio (data.logo) si no habia data.image, lo
      // que en tiendas como Stradivarius mostraba el logo de la marca en vez
      // de la prenda (o directamente nada, si el logo tampoco existia). El
      // logo del sitio nunca es una foto util de la prenda, asi que mejor
      // dejar el campo vacio y que la usuaria suba la imagen a mano.
      image: data.image?.url,
      description: typeof data.description === 'string' ? data.description : undefined,
      price: extractPriceFromMeta(data),
    }
  } catch {
    return null
  }
}

/** Intenta sacar un precio numérico de los metadatos de microlink. */
function extractPriceFromMeta(data: unknown): number | undefined {
  if (!data || typeof data !== 'object') return undefined
  const d = data as Record<string, unknown>
  // Algunos marketplaces exponen og:price:amount → microlink puede devolverlo en data.price
  if (typeof d.price === 'number' && isFinite(d.price)) return d.price
  if (typeof d.price === 'string') {
    const n = parseFloat(d.price.replace(',', '.'))
    if (!isNaN(n) && isFinite(n)) return n
  }
  // Fallback: buscar "N €" o "N,N €" en título o descripción
  const haystack = [d.title, d.description].filter((x) => typeof x === 'string').join(' ')
  const m = haystack.match(/(\d+(?:[.,]\d+)?)\s*€/)
  if (m) {
    const n = parseFloat(m[1].replace(',', '.'))
    if (!isNaN(n) && isFinite(n)) return n
  }
  return undefined
}

export const OFFLINE_MESSAGE = 'Sin conexión. Revisa tu WiFi o tus datos e inténtalo de nuevo.'

/** ¿El navegador sabe que no hay red? */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Mensaje técnico de una excepción cualquiera (solo para detectar el tipo de fallo; nunca se muestra tal cual). */
function rawMessage(err: unknown): string {
  if (typeof err === 'string') return err
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null) {
    const o = err as { message?: unknown; error_description?: unknown; error?: unknown }
    for (const v of [o.message, o.error_description, o.error]) if (typeof v === 'string' && v) return v
  }
  return ''
}

/** Los mensajes que escribimos nosotros en español (con tildes/ñ o frases típicas) sí se pueden enseñar. */
function looksLikeOurOwnMessage(m: string): boolean {
  if (m.length > 200 || /[{}<>]|https?:|undefined|null|relation |column |violates|constraint|syntax|stack|\bat \w+\.|\bHTTP \d|\bnon-2xx|jwt|postgrest|supabase|edge function/i.test(m)) return false
  return /[áéíóúñ¿¡]/i.test(m) || /^(No |Necesitas|Sin |El |La |Los |Las |Hay |Falta|Demasiad|Ese |Esa |Tu |Esta |Este |Elige|Escribe|Indica)/.test(m)
}

/**
 * Convierte cualquier error capturado en un `catch` en un mensaje amable para el
 * usuario (sin textos técnicos en inglés ni detalles internos). El error real se
 * deja en la consola del navegador para depurar: `console.error('[app] …')`.
 */
export function getErrorMessage(err: unknown, fallback = 'Ha ocurrido un error. Inténtalo de nuevo.'): string {
  console.error('[app]', err)
  const raw = rawMessage(err)
  const m = raw.toLowerCase()
  const code = typeof err === 'object' && err !== null ? String((err as { code?: unknown }).code ?? '') : ''
  const status = typeof err === 'object' && err !== null ? Number((err as { status?: unknown }).status) : NaN

  if (isOffline()) return OFFLINE_MESSAGE
  if (/failed to fetch|load failed|networkerror|network request failed|network error|dynamically imported module|importing a module script|err_internet|err_network|fetch failed|abort/.test(m)) {
    return 'Problema de conexión. Revisa tu internet e inténtalo de nuevo.'
  }
  if (/timeout|timed out|etimedout/.test(m)) return 'La conexión ha tardado demasiado. Inténtalo de nuevo.'
  if (/jwt expired|invalid jwt|not authenticated|refresh token|auth session missing/.test(m) || status === 401) {
    return 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
  }
  if (code === '42501' || /row-level security|permission denied|not allowed/.test(m) || status === 403) {
    return 'No tienes permiso para hacer esto.'
  }
  if (code === '23505' || /duplicate key|already exists/.test(m)) return 'Ya existe un elemento igual.'
  if (code === '23503' || /foreign key/.test(m)) return 'Esto está en uso en otro sitio y no se puede cambiar así.'
  if (status === 413 || /payload too large|too large|exceeded the maximum|file size/.test(m)) {
    return 'El archivo es demasiado grande. Prueba con uno más pequeño.'
  }
  if (status === 429 || /rate limit|too many requests|demasiadas/.test(m)) {
    return 'Demasiadas peticiones seguidas. Espera un momento e inténtalo de nuevo.'
  }
  if (status >= 500 || /bad gateway|service unavailable|internal server error|non-2xx/.test(m)) {
    return 'El servidor no responde ahora mismo. Inténtalo en unos minutos.'
  }
  if (raw && looksLikeOurOwnMessage(raw)) return raw
  return fallback
}

/**
 * Devuelve la URL normalizada solo si es http(s); si no (p. ej. `javascript:`),
 * devuelve null. Úsala antes de poner una URL escrita por el usuario en un href.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const u = new URL(value.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}
