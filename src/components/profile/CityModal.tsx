import { useEffect, useState } from 'react'
import { Loader2, MapPin, Search } from 'lucide-react'
import Modal from '@/components/shared/Modal'
import { cityLabel, searchCities, type CityResult } from '@/lib/location'
import { getErrorMessage } from '@/lib/utils'

/** Elegir (o quitar) la ciudad que se usa para el clima si no hay ubicación del dispositivo. */
export default function CityModal({
  open,
  onClose,
  current,
  onSave,
}: {
  open: boolean
  onClose: () => void
  current: string | null
  onSave: (city: CityResult | null) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CityResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery(''); setResults(null); setError(null); setSearching(false); setSaving(false)
  }, [open])

  async function search(e?: React.FormEvent) {
    e?.preventDefault()
    setSearching(true); setError(null)
    try {
      setResults(await searchCities(query))
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo buscar. Inténtalo de nuevo.'))
    } finally {
      setSearching(false)
    }
  }

  async function choose(city: CityResult | null) {
    setSaving(true); setError(null)
    try {
      await onSave(city)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo guardar la ciudad.'))
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Tu ciudad">
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Opcional. Se usa para el clima del outfit del día cuando el móvil no comparte su ubicación.
          {current && <> Ahora: <strong className="text-ink">{current}</strong>.</>}
        </p>

        <form onSubmit={search} className="flex gap-2">
          <input
            className="input flex-1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej. Linares"
            autoFocus
          />
          <button type="submit" className="btn-primary" disabled={query.trim().length < 2 || searching} title="Buscar">
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          </button>
        </form>

        {results && results.length === 0 && (
          <p className="text-sm text-muted">No he encontrado esa ciudad. Prueba con otro nombre.</p>
        )}
        {results && results.length > 0 && (
          <ul className="space-y-2">
            {results.map((r, i) => (
              <li key={`${r.lat},${r.lon},${i}`}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => choose(r)}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl border-2 border-line bg-surface hover:bg-surface-soft text-sm font-medium flex items-center gap-2"
                >
                  <MapPin className="w-4 h-4 text-brand-700 shrink-0" />
                  {cityLabel(r)}
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="text-xs text-red-500 bg-red-50 dark:bg-red-500/10 rounded-xl px-3 py-2">{error}</p>}

        {current && (
          <button type="button" className="btn-ghost w-full justify-center text-sm text-red-500" disabled={saving} onClick={() => choose(null)}>
            Quitar ciudad
          </button>
        )}
      </div>
    </Modal>
  )
}
