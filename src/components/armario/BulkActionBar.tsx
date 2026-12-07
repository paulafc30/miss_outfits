import { MapPin, Tag, Sun, Trash2, X } from 'lucide-react'

/** Barra fija con las acciones en bloque sobre las prendas seleccionadas. */
export default function BulkActionBar({
  count,
  hiddenCount,
  visibleCount,
  onSelectVisible,
  onClear,
  onCancel,
  onLocation,
  onCategory,
  onSeason,
  onDelete,
}: {
  /** Total de prendas seleccionadas (incluidas las que ahora no se ven por el filtro). */
  count: number
  /** Cuántas seleccionadas quedan fuera del filtro/búsqueda actual. */
  hiddenCount: number
  /** Cuántas prendas se ven ahora mismo. */
  visibleCount: number
  onSelectVisible: () => void
  onClear: () => void
  onCancel: () => void
  onLocation: () => void
  onCategory: () => void
  onSeason: () => void
  onDelete: () => void
}) {
  const disabled = count === 0
  const actions = [
    { label: 'Ubicación', icon: MapPin, onClick: onLocation },
    { label: 'Categoría', icon: Tag, onClick: onCategory },
    { label: 'Temporada', icon: Sun, onClick: onSeason },
    { label: 'Eliminar', icon: Trash2, onClick: onDelete, danger: true },
  ]
  return (
    <div className="fixed inset-x-3 bottom-[5.25rem] z-20 mx-auto max-w-xl safe-bottom">
      <div className="card shadow-lift p-2.5 space-y-2 bg-surface">
        <div className="flex items-center gap-2 px-1">
          <p className="text-sm font-semibold text-ink flex-1 min-w-0 truncate">
            {count === 0 ? 'Toca prendas para elegirlas' : `${count} seleccionada${count === 1 ? '' : 's'}`}
            {hiddenCount > 0 && (
              <span className="text-xs font-normal text-muted"> · {hiddenCount} fuera del filtro</span>
            )}
          </p>
          <button
            type="button"
            onClick={onSelectVisible}
            disabled={visibleCount === 0}
            className="text-xs font-medium text-brand-700 whitespace-nowrap disabled:opacity-40"
          >
            Elegir las {visibleCount} visibles
          </button>
          {count > 0 && (
            <button type="button" onClick={onClear} className="text-xs font-medium text-muted whitespace-nowrap">
              Limpiar
            </button>
          )}
          <button type="button" onClick={onCancel} className="p-1 rounded-lg text-muted hover:bg-surface-soft" title="Salir de la selección">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {actions.map(({ label, icon: Icon, onClick, danger }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              disabled={disabled}
              className={
                'flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] font-semibold transition disabled:opacity-40 ' +
                (danger
                  ? 'text-red-600 bg-red-50 dark:bg-red-500/10'
                  : 'text-ink bg-surface-soft hover:bg-brand-500/15 hover:text-brand-500 active:bg-brand-500/15 active:text-brand-500')
              }
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
