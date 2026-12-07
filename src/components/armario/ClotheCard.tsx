import { useRef } from 'react'
import { Check, ImageOff, MoreVertical } from 'lucide-react'
import { cx } from '@/lib/utils'
import type { Clothe, Category } from '@/types/database'

export default function ClotheCard({
  clothe,
  category,
  onClick,
  selectMode = false,
  selected = false,
  onLongPress,
}: {
  clothe: Clothe
  category?: Category
  onClick?: () => void
  /** En modo selección el check aparece siempre y el toque marca/desmarca. */
  selectMode?: boolean
  selected?: boolean
  /** Pulsación larga (móvil): se usa para empezar a seleccionar. */
  onLongPress?: () => void
}) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)

  function startPress(e: React.PointerEvent) {
    if (!onLongPress || selectMode || e.pointerType === 'mouse') return
    fired.current = false
    timer.current = window.setTimeout(() => {
      fired.current = true
      onLongPress()
    }, 500)
  }
  function cancelPress() {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
  }
  function handleClick() {
    // si acaba de saltar la pulsación larga, ese mismo toque no debe abrir la ficha
    if (fired.current) { fired.current = false; return }
    onClick?.()
  }

  return (
    <button
      onClick={handleClick}
      onPointerDown={startPress}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => { if (onLongPress) e.preventDefault() }}
      aria-pressed={selectMode ? selected : undefined}
      className={cx(
        'card overflow-hidden text-left hover:shadow-md transition group select-none [-webkit-touch-callout:none]',
        selected && 'ring-2 ring-brand-600 ring-offset-2 ring-offset-page',
      )}
    >
      <div className="aspect-square bg-surface-soft relative">
        {clothe.image_url ? (
          <img decoding="async" src={clothe.image_url} alt={clothe.name} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center"><ImageOff className="w-8 h-8 text-muted/50" /></div>
        )}
        {selectMode ? (
          <div
            className={cx(
              'absolute top-2 left-2 w-6 h-6 rounded-full border-2 flex items-center justify-center shadow-soft transition',
              selected ? 'bg-brand-600 border-brand-600 text-white' : 'bg-surface/90 border-line text-transparent',
            )}
          >
            <Check className="w-3.5 h-3.5" />
          </div>
        ) : (
          <div className="absolute top-2 right-2 p-1 rounded-full bg-surface/90 opacity-0 group-hover:opacity-100 transition">
            <MoreVertical className="w-4 h-4 text-ink/80" />
          </div>
        )}
      </div>
      <div className="p-2.5">
        <p className="text-sm font-medium truncate">{clothe.name}</p>
        {category && (
          <span className="chip mt-1 bg-surface-soft text-muted gap-1.5 font-medium">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: category.color }} />
            {category.name}
          </span>
        )}
      </div>
    </button>
  )
}
