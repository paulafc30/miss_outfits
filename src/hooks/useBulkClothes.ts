import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase, STORAGE_BUCKET } from '@/lib/supabase'

/** Parte una lista en trozos para no pasar de límites de URL/petición. */
function chunk<T>(list: T[], size = 100): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Cambia un campo de varias prendas a la vez (ubicación, categoría...). */
function useBulkPatch(patch: (value: string | null) => Record<string, unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, value }: { ids: string[]; value: string | null }) => {
      for (const part of chunk(ids)) {
        const { error } = await supabase.from('clothes').update(patch(value)).in('id', part)
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clothes'] }),
  })
}

/** Mueve varias prendas a una ubicación (null = quitarles la ubicación). */
export const useBulkMoveLocation = () => useBulkPatch((v) => ({ location_id: v }))

/** Cambia la categoría de varias prendas (null = sin categoría). */
export const useBulkSetCategory = () => useBulkPatch((v) => ({ category_id: v }))

/**
 * Cambia las temporadas de varias prendas.
 *  - mode 'add': añade las temporadas elegidas a las que ya tuviera cada prenda.
 *  - mode 'replace': deja cada prenda solo con las temporadas elegidas (vacío = sin temporada).
 */
export function useBulkSetSeasons() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, seasonIds, mode }: { ids: string[]; seasonIds: string[]; mode: 'add' | 'replace' }) => {
      if (mode === 'replace') {
        for (const part of chunk(ids)) {
          const { error } = await supabase.from('clothe_seasons').delete().in('clothe_id', part)
          if (error) throw error
        }
      }
      if (seasonIds.length === 0) return

      // En modo "añadir" no insertamos lo que ya existe (evita choques con la clave única)
      const existing = new Set<string>()
      if (mode === 'add') {
        for (const part of chunk(ids)) {
          const { data, error } = await supabase
            .from('clothe_seasons')
            .select('clothe_id, season_id')
            .in('clothe_id', part)
          if (error) throw error
          for (const r of data ?? []) existing.add(`${r.clothe_id}|${r.season_id}`)
        }
      }
      const rows = ids.flatMap((clothe_id) =>
        seasonIds
          .filter((season_id) => !existing.has(`${clothe_id}|${season_id}`))
          .map((season_id) => ({ clothe_id, season_id })),
      )
      for (const part of chunk(rows, 200)) {
        const { error } = await supabase.from('clothe_seasons').insert(part)
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clothe_seasons'] }),
  })
}

/** Elimina varias prendas y todas sus fotos del almacenamiento. */
export function useBulkDelete() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const part of chunk(ids, 50)) {
        const paths = new Set<string>()
        const { data: imgs } = await supabase.from('clothe_images').select('path').in('clothe_id', part)
        ;(imgs ?? []).forEach((r: { path: string | null }) => r.path && paths.add(r.path))
        const { data: covers } = await supabase.from('clothes').select('image_path').in('id', part)
        ;(covers ?? []).forEach((r: { image_path: string | null }) => r.image_path && paths.add(r.image_path))
        if (paths.size > 0) {
          // Si falla el borrado de ficheros no bloqueamos: es mejor borrar las prendas
          // que dejarlas a medias.
          await supabase.storage.from(STORAGE_BUCKET).remove([...paths])
        }
        const { error } = await supabase.from('clothes').delete().in('id', part)
        if (error) throw error
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clothes'] })
      qc.invalidateQueries({ queryKey: ['clothe_seasons'] })
    },
  })
}
