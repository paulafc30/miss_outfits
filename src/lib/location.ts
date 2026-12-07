import { supabase } from '@/lib/supabase'

export interface Coords { lat: number; lon: number }

export interface CityResult {
  name: string
  /** Región/provincia, p. ej. "Andalucía". */
  region: string | null
  country: string | null
  lat: number
  lon: number
}

/** Etiqueta legible: "Linares, Andalucía, España". */
export function cityLabel(c: Pick<CityResult, 'name' | 'region' | 'country'>): string {
  return [c.name, c.region, c.country].filter(Boolean).join(', ')
}

/** Busca ciudades por nombre (geocodificación gratuita de Open-Meteo). */
export async function searchCities(query: string): Promise<CityResult[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=es&format=json`
  const res = await fetch(url)
  if (!res.ok) throw new Error('No se pudo buscar la ciudad')
  const data = await res.json()
  return ((data?.results ?? []) as Array<Record<string, unknown>>).map((r) => ({
    name: String(r.name ?? ''),
    region: (r.admin1 as string | undefined) ?? null,
    country: (r.country as string | undefined) ?? null,
    lat: Number(r.latitude),
    lon: Number(r.longitude),
  })).filter((r) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lon))
}

/** Coordenadas de la ciudad guardada en el perfil (o null si no hay). */
export async function getSavedCityCoords(): Promise<Coords | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data } = await supabase
      .from('profiles')
      .select('city_lat, city_lon')
      .eq('id', user.id)
      .maybeSingle()
    if (data?.city_lat != null && data?.city_lon != null) {
      return { lat: data.city_lat, lon: data.city_lon }
    }
  } catch {
    // columnas aún sin migrar o sin red: seguimos sin ciudad
  }
  return null
}

function browserPosition(timeoutMs: number): Promise<Coords | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
    )
  })
}

/**
 * Coordenadas para el clima: primero la ubicación del dispositivo y, si no la da
 * (permiso denegado, sin señal...), la ciudad guardada en el perfil.
 */
export async function resolveCoords(timeoutMs = 5000): Promise<{ lat: number | null; lon: number | null }> {
  const device = await browserPosition(timeoutMs)
  if (device) return device
  const city = await getSavedCityCoords()
  return city ?? { lat: null, lon: null }
}
