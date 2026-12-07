import { useEffect, useState } from 'react'
import { Loader2, Plus } from 'lucide-react'
import Modal from '@/components/shared/Modal'
import { cx, getErrorMessage } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { useLocations, useCreateLocation } from '@/hooks/useLocations'
import { useCategories } from '@/hooks/useCategories'
import { useSeasons } from '@/hooks/useSeasons'
import { useBulkMoveLocation, useBulkSetCategory, useBulkSetSeasons } from '@/hooks/useBulkClothes'

export type BulkKind = 'location' | 'category' | 'season'

const NONE = '__none__'

/** Ventana para aplicar un cambio (ubicación, categoría o temporada) a varias prendas. */
export default function BulkActionModal({
  kind,
  ids,
  onClose,
  onDone,
}: {
  kind: BulkKind | null
  ids: string[]
  onClose: () => void
  onDone: (message: string) => void
}) {
  const { user } = useAuth()
  const { data: locations = [] } = useLocations()
  const { data: categories = [] } = useCategories()
  const { data: seasons = [] } = useSeasons()
  const createLocation = useCreateLocation()
  const moveLocation = useBulkMoveLocation()
  const setCategory = useBulkSetCategory()
  const setSeasons = useBulkSetSeasons()

  const [choice, setChoice] = useState<string | null>(null)
  const [seasonIds, setSeasonIds] = useState<string[]>([])
  const [seasonMode, setSeasonMode] = useState<'add' | 'replace'>('add')
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!kind) return
    setChoice(null); setSeasonIds([]); setSeasonMode('add'); setNewName(''); setAdding(false); setError(null); setBusy(false)
  }, [kind])

  if (!kind) return null
  const n = ids.length
  const plural = `${n} prenda${n === 1 ? '' : 's'}`

  async function addLocation() {
    const name = newName.trim()
    if (!name || !user) return
    setError(null)
    try {
      const created = await createLocation.mutateAsync({ user_id: user.id, name })
      setChoice(created.id)
      setNewName('')
      setAdding(false)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo crear la ubicación (¿ya existe una con ese nombre?)'))
    }
  }

  async function apply() {
    setBusy(true); setError(null)
    try {
      if (kind === 'location') {
        await moveLocation.mutateAsync({ ids, value: choice === NONE ? null : choice })
        const name = choice === NONE ? null : locations.find((l) => l.id === choice)?.name
        onDone(name ? `${plural} movida${n === 1 ? '' : 's'} a ${name}` : `Ubicación quitada a ${plural}`)
      } else if (kind === 'category') {
        await setCategory.mutateAsync({ ids, value: choice === NONE ? null : choice })
        const name = choice === NONE ? null : categories.find((c) => c.id === choice)?.name
        onDone(name ? `Categoría "${name}" aplicada a ${plural}` : `Categoría quitada a ${plural}`)
      } else {
        await setSeasons.mutateAsync({ ids, seasonIds, mode: seasonMode })
        onDone(`Temporadas actualizadas en ${plural}`)
      }
      onClose()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo aplicar el cambio'))
      setBusy(false)
    }
  }

  const title = kind === 'location' ? 'Mover a una ubicación' : kind === 'category' ? 'Cambiar categoría' : 'Cambiar temporada'
  const canApply =
    kind === 'season' ? (seasonMode === 'replace' || seasonIds.length > 0) : choice !== null

  const optionCls = (active: boolean) =>
    cx(
      'w-full text-left px-3.5 py-2.5 rounded-xl border-2 text-sm font-medium transition flex items-center gap-2',
      active ? 'border-brand-500 bg-brand-500/15 text-brand-500 font-semibold' : 'border-line bg-surface text-ink/80 hover:bg-surface-soft',
    )

  return (
    <Modal open onClose={onClose} title={title}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Se aplicará a {plural}.</p>

        {kind === 'location' && (
          <div className="space-y-2">
            <button type="button" className={optionCls(choice === NONE)} onClick={() => setChoice(NONE)}>
              Sin ubicación
            </button>
            {locations.map((l) => (
              <button key={l.id} type="button" className={optionCls(choice === l.id)} onClick={() => setChoice(l.id)}>
                {l.name}
              </button>
            ))}
            {adding ? (
              <div className="flex gap-2">
                <input
                  className="input flex-1"
                  value={newName}
                  maxLength={60}
                  autoFocus
                  placeholder="Nombre de la nueva ubicación"
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLocation() } }}
                />
                <button type="button" className="btn-primary" onClick={addLocation} disabled={!newName.trim() || createLocation.isPending}>
                  {createLocation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Crear'}
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="btn-ghost w-full justify-center text-sm">
                <Plus className="w-4 h-4" /> Nueva ubicación
              </button>
            )}
          </div>
        )}

        {kind === 'category' && (
          <div className="space-y-2">
            <button type="button" className={optionCls(choice === NONE)} onClick={() => setChoice(NONE)}>
              Sin categoría
            </button>
            {categories.map((c) => (
              <button key={c.id} type="button" className={optionCls(choice === c.id)} onClick={() => setChoice(c.id)}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                {c.name}
              </button>
            ))}
          </div>
        )}

        {kind === 'season' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 bg-surface-soft rounded-xl p-1">
              {([['add', 'Añadir a las que ya tienen'], ['replace', 'Reemplazar']] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSeasonMode(m)}
                  className={cx(
                    'py-2 rounded-lg text-xs font-semibold transition',
                    seasonMode === m ? 'bg-surface shadow-soft text-ink' : 'text-muted',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {seasons.map((se) => {
                const active = seasonIds.includes(se.id)
                return (
                  <button
                    key={se.id}
                    type="button"
                    aria-pressed={active}
                    className={optionCls(active)}
                    onClick={() => setSeasonIds(active ? seasonIds.filter((x) => x !== se.id) : [...seasonIds, se.id])}
                  >
                    <span aria-hidden>{se.icon}</span>
                    {se.name}
                  </button>
                )
              })}
              {seasons.length === 0 && <p className="text-sm text-muted">Aún no tienes temporadas creadas.</p>}
            </div>
            {seasonMode === 'replace' && seasonIds.length === 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Sin elegir ninguna, se quitarán las temporadas de estas prendas.
              </p>
            )}
          </div>
        )}

        {error && <p className="text-xs text-red-500 bg-red-50 dark:bg-red-500/10 rounded-xl px-3 py-2">{error}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary flex-1 justify-center">Cancelar</button>
          <button type="button" onClick={apply} disabled={!canApply || busy} className="btn-primary flex-1 justify-center">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Aplicar'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
