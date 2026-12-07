import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Modal from '@/components/shared/Modal'
import MultiImagePicker, { PickerImage, previewOf } from '@/components/shared/MultiImagePicker'
import ColorPicker, { type ColorSelection } from '@/components/shared/ColorPicker'
import { colorHexByName } from '@/lib/colorPalette'
import Combobox from '@/components/shared/Combobox'
import DescriptionModal from '@/components/venta/DescriptionModal'
import { useCategories } from '@/hooks/useCategories'
import { useLocations, useCreateLocation, useRenameLocation, useDeleteLocation } from '@/hooks/useLocations'
import { useSeasons, useClotheSeasonIds, useSetClotheSeasons } from '@/hooks/useSeasons'
import { useBrands } from '@/hooks/useBrands'
import { useClothes, useCreateClothe, useDeleteClothe, useUpdateClothe } from '@/hooks/useClothes'
import DuplicateWarningModal from '@/components/armario/DuplicateWarningModal'
import { findDuplicates, type DuplicateMatch } from '@/lib/duplicates'
import { hashFile, hashUrl } from '@/lib/imageHash'
import { uploadImage, deleteImage } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { SIZE_OPTIONS, MATERIAL_OPTIONS } from '@/lib/options'
import { fetchUrlPreview, cx, getErrorMessage, isOffline } from '@/lib/utils'
import { isImageUrl } from '@/lib/sharedItem'
import { useConfirm } from '@/components/shared/ConfirmModal'
import { extractDominantColorName } from '@/lib/colorExtraction'
import type { Clothe, ClothesStatus, ClotheImage } from '@/types/database'
import { ChevronDown, Loader2, Pencil, Plus, Tag, Trash2, Wand2, X } from 'lucide-react'

const ALL_STATUSES: ClothesStatus[] = ['closet', 'baul', 'en_venta', 'vendida', 'archivada']

export interface ClothePrefill {
  name?: string
  url?: string        // si parece imagen, se usa como primera foto
  notes?: string
  price?: number
  /** Precio al que se compró (p. ej. el precio del deseo que acabas de comprar). */
  purchasePrice?: number
  /** Foto ya conocida (URL) para usarla como portada. */
  imageUrl?: string
  /** Si viene desde share de Wallapop/Vinted, activamos su toggle al crear. */
  platform?: 'wallapop' | 'vinted'
  /** Status forzado al crear (e.g. 'en_venta' cuando viene de Wallapop). */
  forceStatus?: ClothesStatus
}

export default function ClotheForm({
  open,
  onClose,
  clothe,
  defaultStatus = 'closet',
  prefill,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  clothe?: Clothe | null
  defaultStatus?: ClothesStatus
  prefill?: ClothePrefill
  /** Se llama una vez guardada la prenda (antes de cerrar). */
  onSaved?: () => void
}) {
  const { user } = useAuth()
  const { data: categories = [] } = useCategories()
  const { data: locations = [], refetch: refetchLocations } = useLocations()
  const createLocation = useCreateLocation()
  const renameLocation = useRenameLocation()
  const deleteLocation = useDeleteLocation()
  const { data: seasons = [] } = useSeasons()
  const { data: existingSeasonIds = [] } = useClotheSeasonIds(clothe?.id)
  const setClotheSeasonsM = useSetClotheSeasons()
  const { data: brandSuggestions = [] } = useBrands()
  const createMut = useCreateClothe()
  const updateMut = useUpdateClothe()
  const deleteMut = useDeleteClothe()
  const confirm = useConfirm()
  const qc = useQueryClient()
  const { data: allClothes = [] } = useClothes(ALL_STATUSES)
  const [dupMatches, setDupMatches] = useState<DuplicateMatch[]>([])

  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [locationId, setLocationId] = useState<string>('')
  const [locationMode, setLocationMode] = useState<'add' | 'rename' | null>(null)
  const [newLocationName, setNewLocationName] = useState('')
  const [locationError, setLocationError] = useState<string | null>(null)
  const [selectedSeasonIds, setSelectedSeasonIds] = useState<string[]>([])
  const [brand, setBrand] = useState('')
  const [size, setSize] = useState('')
  const [colorSelections, setColorSelections] = useState<ColorSelection[]>([])
  const colorNames = colorSelections.map((c) => c.name)
  const colorHexes = colorSelections.map((c) => c.hex)
  const [material, setMaterial] = useState('')
  const [tags, setTags] = useState('')
  const [notes, setNotes] = useState('')
  const [price, setPrice] = useState<string>('')
  const [purchasePrice, setPurchasePrice] = useState<string>('')
  const [images, setImages] = useState<PickerImage[]>([])
  const [originalImages, setOriginalImages] = useState<ClotheImage[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [descOpen, setDescOpen] = useState(false)
  // Bloque plegable de venta/compra: cerrado salvo que ya haya datos de venta
  const [saleOpen, setSaleOpen] = useState(false)
  const [fetchingPreview, setFetchingPreview] = useState(false)
  const [suggestedColor, setSuggestedColor] = useState<string | null>(null)
  const [suggestionDismissed, setSuggestionDismissed] = useState(false)

  // al abrir el formulario, relee las ubicaciones por si la lista guardada estuviera desactualizada
  useEffect(() => {
    if (open) void refetchLocations()
  }, [open, refetchLocations])

  useEffect(() => {
    if (!open) return
    if (clothe) {
      setName(clothe.name)
      setCategoryId(clothe.category_id ?? '')
      setLocationId(clothe.location_id ?? '')
      setSelectedSeasonIds(existingSeasonIds)
      setBrand(clothe.brand ?? '')
      setSize(clothe.size ?? '')
      {
        const names = clothe.colors ?? (clothe.color ? [clothe.color] : [])
        const hexes = clothe.color_hexes ?? []
        setColorSelections(names.map((n, i) => ({ name: n, hex: hexes[i] ?? colorHexByName(n) ?? '#999999' })))
      }
      setMaterial(clothe.material ?? '')
      setTags(clothe.tags.join(', '))
      setNotes(clothe.notes ?? '')
      setPrice(clothe.price ? String(clothe.price) : '')
      setPurchasePrice(clothe.purchase_price != null ? String(clothe.purchase_price) : '')
      setSaleOpen(!!clothe.price || clothe.purchase_price != null || clothe.status !== 'closet')
      supabase
        .from('clothe_images')
        .select('*')
        .eq('clothe_id', clothe.id)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true })
        .then(({ data }) => {
          const list = (data ?? []) as ClotheImage[]
          setOriginalImages(list)
          setImages(list.map((it) => ({ kind: 'existing', id: it.id, url: it.url, path: it.path })))
        })
    } else {
      setName(prefill?.name ?? '')
      setLocationId(''); setCategoryId(''); setSelectedSeasonIds([]); setBrand(''); setSize(''); setColorSelections([]); setMaterial('')
      setTags('')
      setNotes(prefill?.notes ?? '')
      setPrice(prefill?.price != null ? String(prefill.price) : '')
      setPurchasePrice(prefill?.purchasePrice != null ? String(prefill.purchasePrice) : '')
      setSaleOpen(
        prefill?.price != null || prefill?.purchasePrice != null || !!prefill?.platform ||
        (prefill?.forceStatus ?? defaultStatus) !== 'closet',
      )
      setOriginalImages([])
      const sharedUrl = prefill?.url ?? ''
      if (prefill?.imageUrl) {
        setImages([{ kind: 'new-url', tempId: crypto.randomUUID(), url: prefill.imageUrl }])
      } else if (sharedUrl && isImageUrl(sharedUrl)) {
        // URL directa a una imagen — la usamos como primera foto
        setImages([{ kind: 'new-url', tempId: crypto.randomUUID(), url: sharedUrl }])
      } else if (sharedUrl) {
        // URL de página de producto: pedimos los metadatos vía microlink
        setImages([])
        setFetchingPreview(true)
        fetchUrlPreview(sharedUrl)
          .then((preview) => {
            if (!preview) return
            if (preview.image) {
              setImages([{ kind: 'new-url', tempId: crypto.randomUUID(), url: preview.image }])
            }
            // No pisamos lo que ya venía en prefill
            if (preview.title && !prefill?.name) setName(preview.title)
            if (preview.description && !prefill?.notes) setNotes(preview.description)
            if (preview.price != null && prefill?.price == null) { setPrice(String(preview.price)); setSaleOpen(true) }
          })
          .finally(() => setFetchingPreview(false))
      } else {
        setImages([])
      }
    }
    setError(null)
    setSuggestedColor(null)
    setSuggestionDismissed(false)
  }, [open, clothe, prefill])

  // Detectar color dominante de la primera imagen (la portada) y sugerirlo
  // si la usuaria aún no ha elegido ningún color manualmente.
  useEffect(() => {
    if (!open) return
    if (colorSelections.length > 0) { setSuggestedColor(null); return }
    if (images.length === 0) { setSuggestedColor(null); return }
    const first = images[0]
    const src = previewOf(first)
    if (!src) return
    let cancelled = false
    extractDominantColorName(src).then((name) => {
      if (!cancelled) setSuggestedColor(name)
    })
    return () => { cancelled = true }
  }, [open, images, colorSelections])

  /** Construye una prenda "virtual" con los valores actuales del formulario,
   *  para que el modal de descripción pueda generarse sin guardar todavía. */
  const virtualClothe = useMemo<Clothe>(() => ({
    id: clothe?.id ?? 'preview',
    user_id: user?.id ?? '',
    name: name.trim() || 'Sin nombre',
    category_id: categoryId || null,
    location_id: locationId || null,
    image_url: null,
    image_path: null,
    notes: notes.trim() || null,
    tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
    status: clothe?.status ?? defaultStatus,
    on_wallapop: clothe?.on_wallapop ?? false,
    on_vinted: clothe?.on_vinted ?? false,
    price: price ? Number(price) : null,
    purchase_price: purchasePrice ? Number(purchasePrice) : null,
    sold_at: clothe?.sold_at ?? null,
    brand: brand.trim() || null,
    size: size.trim() || null,
    color: colorNames[0] ?? null,
    colors: colorNames,
    color_hexes: colorHexes,
    material: material.trim() || null,
    created_at: clothe?.created_at ?? new Date().toISOString(),
    updated_at: clothe?.updated_at ?? new Date().toISOString(),
    listed_at: clothe?.listed_at ?? null,
  }), [clothe, user, name, categoryId, locationId, brand, size, colorSelections, material, tags, notes, price, purchasePrice, defaultStatus])

  async function syncImages(clotheId: string, userId: string) {
    const stillThere = new Set(
      images.filter((i) => i.kind === 'existing').map((i) => i.kind === 'existing' ? i.id : '')
    )
    const toDelete = originalImages.filter((o) => !stillThere.has(o.id))
    for (const orig of toDelete) {
      if (orig.path) await deleteImage(orig.path)
      await supabase.from('clothe_images').delete().eq('id', orig.id)
    }

    for (let i = 0; i < images.length; i++) {
      const item = images[i]
      if (item.kind === 'existing') {
        const orig = originalImages.find((o) => o.id === item.id)
        if (orig && orig.position !== i) {
          await supabase.from('clothe_images').update({ position: i }).eq('id', item.id)
        }
      } else if (item.kind === 'new-file') {
        const up = await uploadImage(item.file, userId)
        const { error: insErr } = await supabase.from('clothe_images').insert({
          clothe_id: clotheId, user_id: userId, url: up.url, path: up.path, position: i,
        })
        if (insErr) throw insErr
      } else if (item.kind === 'new-url') {
        const { error: insErr } = await supabase.from('clothe_images').insert({
          clothe_id: clotheId, user_id: userId, url: item.url, path: null, position: i,
        })
        if (insErr) throw insErr
      }
    }
  }

  /** Busca prendas ya guardadas que se parezcan a la que se está creando. */
  async function checkDuplicates(): Promise<DuplicateMatch[]> {
    // Las prendas en venta o ya vendidas no cuentan como "ya la tienes" (muchas no tienen ni foto).
    const comparable = allClothes.filter((c) => c.status !== 'en_venta' && c.status !== 'vendida')
    try {
      const cover = images[0]
      const coverHash = cover
        ? cover.kind === 'new-file' ? await hashFile(cover.file) : await hashUrl(previewOf(cover))
        : null

      // Solo calculamos el hash de las fotos de prendas que ya parecen candidatas por texto
      // o, si la prenda nueva tiene foto, de todas (con tope de tiempo para no bloquear el guardado).
      const hashes = new Map<string, string>()
      if (coverHash) {
        // solo las prendas que no se descartan ya por categoría (ahorra descargas)
        const withPhoto = comparable.filter(
          (c) => c.image_url && !(categoryId && c.category_id && c.category_id !== categoryId),
        )
        // Sin red no merece la pena intentarlo; y al pasar el tiempo CANCELAMOS las descargas
        // pendientes para que no le quiten ancho de banda a la subida de la foto.
        const ctrl = new AbortController()
        const work = (async () => {
          for (let i = 0; i < withPhoto.length && !ctrl.signal.aborted; i += 4) {
            const batch = withPhoto.slice(i, i + 4)
            const res = await Promise.all(batch.map((c) => hashUrl(c.image_url!, ctrl.signal)))
            batch.forEach((c, j) => { const h = res[j]; if (h) hashes.set(c.id, h) })
          }
        })()
        if (!isOffline()) {
          await Promise.race([work, new Promise((r) => setTimeout(r, 4000))])
        }
        ctrl.abort()
      }

      return findDuplicates(
        { name, brand, categoryId, colors: colorNames, imageHash: coverHash },
        comparable,
        hashes,
      )
    } catch {
      return [] // ante cualquier fallo, no bloqueamos el guardado
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!clothe && dupMatches.length === 0) {
      setSubmitting(true); setError(null)
      const matches = await checkDuplicates()
      if (matches.length > 0) {
        setDupMatches(matches)
        setSubmitting(false)
        return
      }
    }
    await doSave()
  }

  async function doSave() {
    if (!user) return
    setSubmitting(true); setError(null)
    try {
      const payload: Partial<Clothe> & { name: string } = {
        name: name.trim(),
        category_id: categoryId || null,
        location_id: locationId || null,
        brand: brand.trim() || null,
        size: size.trim() || null,
        color: colorNames[0] ?? null,  // se mantiene por backward compat con esquema antiguo
        colors: colorNames,
        color_hexes: colorHexes,
        material: material.trim() || null,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        notes: notes.trim() || null,
        price: price ? Number(price) : null,
        purchase_price: purchasePrice ? Number(purchasePrice) : null,
      }

      // Al crear desde share de Wallapop/Vinted, activar el toggle correspondiente
      if (!clothe && prefill?.platform === 'wallapop') payload.on_wallapop = true
      if (!clothe && prefill?.platform === 'vinted') payload.on_vinted = true

      let clotheId: string
      if (clothe) {
        await updateMut.mutateAsync({ id: clothe.id, ...payload })
        clotheId = clothe.id
      } else {
        const created = await createMut.mutateAsync({
          user_id: user.id,
          status: prefill?.forceStatus ?? defaultStatus,
          ...payload,
        })
        clotheId = created.id
      }

      try {
        await syncImages(clotheId, user.id)
        await setClotheSeasonsM.mutateAsync({ clotheId, seasonIds: selectedSeasonIds })
      } catch (stepErr) {
        // Si la prenda es nueva y falla la subida de fotos (mala conexión…), la borramos: así no
        // queda una prenda vacía y sin foto, y al reintentar no se crean duplicados.
        if (!clothe) {
          await supabase.from('clothes').delete().eq('id', clotheId)
          await qc.invalidateQueries({ queryKey: ['clothes'] })
        }
        throw stepErr
      }
      // Las fotos se suben DESPUÉS de crear la prenda (y un trigger de la base de datos rellena
      // su portada). Hay que refrescar ahora, si no el listado se queda con la prenda sin foto
      // hasta recargar la página.
      await qc.invalidateQueries({ queryKey: ['clothes'] })
      onSaved?.()
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo guardar. Inténtalo de nuevo.'))
    } finally {
      setSubmitting(false)
    }
  }

  function closeLocationEditor() {
    setLocationMode(null)
    setNewLocationName('')
    setLocationError(null)
  }

  async function handleSaveLocation() {
    const name = newLocationName.trim()
    if (!user || !name) return
    setLocationError(null)
    const sameName = locations.find((l) => l.name.toLowerCase() === name.toLowerCase())
    try {
      if (locationMode === 'rename') {
        if (!locationId) return
        if (sameName && sameName.id !== locationId) {
          setLocationError('Ya tienes una ubicación con ese nombre')
          return
        }
        await renameLocation.mutateAsync({ id: locationId, name })
      } else if (sameName) {
        setLocationId(sameName.id)
      } else {
        const created = await createLocation.mutateAsync({ user_id: user.id, name })
        setLocationId(created.id)
      }
    } catch (err) {
      setLocationError(getErrorMessage(err, 'No se pudo guardar la ubicación'))
      return
    }
    closeLocationEditor()
  }

  async function handleDeleteLocation() {
    const loc = locations.find((l) => l.id === locationId)
    if (!loc) return
    const ok = await confirm({
      title: 'Eliminar ubicación',
      message: `Vas a borrar la ubicación "${loc.name}". Las prendas que estén ahí se quedarán sin ubicación (no se borran).`,
      confirmText: 'Eliminar',
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteLocation.mutateAsync(loc.id)
      setLocationId('')
    } catch (err) {
      setLocationError(getErrorMessage(err, 'No se pudo eliminar la ubicación'))
    }
  }

  async function handleDelete() {
    if (!clothe) return
    const ok = await confirm({
      title: 'Eliminar prenda',
      message: `Vas a borrar "${clothe.name}" y todas sus fotos. Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar',
      destructive: true,
    })
    if (!ok) return
    await deleteMut.mutateAsync(clothe)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={clothe ? 'Editar prenda' : 'Nueva prenda'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {prefill?.platform && !clothe && (
          <div className="px-3 py-2 rounded-xl bg-brand-soft text-brand-700 dark:text-brand-200 text-xs">
            <strong>Datos extraídos de {prefill.platform === 'wallapop' ? 'Wallapop' : 'Vinted'}.</strong>{' '}
            Revisa el precio y rellena talla, color y composición si faltan.
          </div>
        )}
        {fetchingPreview && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-brand-soft text-brand-700 text-xs">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Obteniendo datos del enlace…
          </div>
        )}
        <MultiImagePicker images={images} onChange={setImages} />
        <p className="text-[11px] text-muted leading-relaxed -mt-1">
          📸 Mejor resultado con el boton de mejora de imagen: fondo blanco o liso, buena luz natural, prenda extendida o en percha y encuadre centrado.
        </p>

        <div>
          <label className="label">Nombre</label>
          <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Camisa blanca" />
        </div>

        <div>
          <label className="label">Categoría</label>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">— Sin categoría —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="label">Ubicación</label>
          <div className="flex gap-2">
            <select
              className="input flex-1 min-w-0"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">— Sin ubicación —</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            {locationId && (
              <button
                type="button"
                onClick={() => {
                  setLocationError(null)
                  setNewLocationName(locations.find((l) => l.id === locationId)?.name ?? '')
                  setLocationMode('rename')
                }}
                aria-label="Renombrar ubicación seleccionada"
                className="btn-secondary px-3"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {locationId && (
              <button
                type="button"
                onClick={handleDeleteLocation}
                aria-label="Eliminar ubicación seleccionada"
                className="btn-secondary px-3"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          {locationMode ? (
            <div className="flex gap-2 mt-2">
              <input
                className="input flex-1"
                autoFocus
                maxLength={60}
                value={newLocationName}
                onChange={(e) => setNewLocationName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); void handleSaveLocation() }
                  if (e.key === 'Escape') closeLocationEditor()
                }}
                placeholder="Ej: Armario del pasillo"
              />
              <button
                type="button"
                onClick={() => void handleSaveLocation()}
                disabled={!newLocationName.trim() || createLocation.isPending || renameLocation.isPending}
                className="btn-primary"
              >
                {createLocation.isPending || renameLocation.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : locationMode === 'rename' ? 'Guardar' : 'Añadir'}
              </button>
              <button
                type="button"
                onClick={closeLocationEditor}
                aria-label="Cancelar"
                className="btn-secondary px-3"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => { setLocationError(null); setNewLocationName(''); setLocationMode('add') }}
              className="mt-2 text-xs font-semibold text-brand-700 hover:text-brand-800 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Añadir ubicación
            </button>
          )}
          {locationError && <p className="text-xs text-red-600 mt-1">{locationError}</p>}
        </div>

        <div>
          <label className="label">Temporada <span className="text-muted font-normal text-xs">(puedes seleccionar varias)</span></label>
          <div className="flex flex-wrap gap-2 mt-1">
            {seasons.map((s) => {
              const active = selectedSeasonIds.includes(s.id)
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSeasonIds(
                    active
                      ? selectedSeasonIds.filter((id) => id !== s.id)
                      : [...selectedSeasonIds, s.id]
                  )}
                  className={cx(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border-2 transition',
                    active
                      ? 'border-transparent text-white'
                      : 'border-line bg-surface text-muted hover:text-ink hover:border-muted/40'
                  )}
                  style={active ? { backgroundColor: s.color } : undefined}
                >
                  <span>{s.icon}</span>
                  {s.name}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Marca</label>
            <Combobox value={brand} onChange={setBrand} suggestions={brandSuggestions} placeholder="Zara" />
          </div>
          <div>
            <label className="label">Talla</label>
            <Combobox value={size} onChange={setSize} suggestions={SIZE_OPTIONS} placeholder="M / 38" />
          </div>
        </div>

        <div>
          <label className="label">Colores</label>
          <ColorPicker
            value={colorSelections}
            onChange={setColorSelections}
            max={3}
            imageUrl={images.length > 0 ? previewOf(images[0]) : null}
          />
          {suggestedColor && colorSelections.length === 0 && !suggestionDismissed && (
            <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-brand-soft text-brand-700 dark:text-brand-200 text-xs animate-fade-in">
              <Wand2 className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1">
                Tu foto parece{' '}
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full align-middle mx-0.5 border border-line"
                  style={{
                    background:
                      colorHexByName(suggestedColor) === 'multicolor'
                        ? 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)'
                        : colorHexByName(suggestedColor) ?? '#999',
                  }}
                />
                <strong className="ml-0.5">{suggestedColor}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setColorSelections([{ name: suggestedColor, hex: colorHexByName(suggestedColor) ?? '#999999' }])
                  setSuggestionDismissed(true)
                }}
                className="font-semibold underline shrink-0"
              >
                Usar
              </button>
              <button
                type="button"
                onClick={() => setSuggestionDismissed(true)}
                className="p-0.5 rounded hover:bg-brand-100 dark:hover:bg-brand-500/10 shrink-0"
                aria-label="Cerrar sugerencia"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="label">Material</label>
          <Combobox value={material} onChange={setMaterial} suggestions={MATERIAL_OPTIONS} placeholder="Algodón" />
        </div>

        <div>
          <label className="label">Etiquetas (separadas por coma)</label>
          <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="verano, casual" />
        </div>

        {/* Venta y compra: plegado por defecto para no saturar el formulario */}
        <div className="rounded-xl border border-line overflow-hidden">
          <button
            type="button"
            onClick={() => setSaleOpen((v) => !v)}
            aria-expanded={saleOpen}
            className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-ink bg-surface-soft hover:bg-surface transition"
          >
            <Tag className="w-4 h-4 text-brand-700" />
            <span className="flex-1 text-left">Venta y compra</span>
            {(price || purchasePrice) && !saleOpen && (
              <span className="text-[11px] font-medium text-muted">
                {[price && `Venta ${price} €`, purchasePrice && `Compra ${purchasePrice} €`].filter(Boolean).join(' · ')}
              </span>
            )}
            <ChevronDown className={cx('w-4 h-4 text-muted transition-transform', saleOpen && 'rotate-180')} />
          </button>
          {saleOpen && (
            <div className="p-3.5 space-y-3 border-t border-line">
              <div>
                <label className="label">Precio de venta (opcional)</label>
                <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="20.00" />
              </div>
              <div>
                <label className="label">Precio de compra (opcional)</label>
                <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} placeholder="35.00" />
                <p className="text-[11px] text-muted mt-1">Lo que te costó. Sirve para calcular tu margen cuando la vendas.</p>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="label mb-0">Notas</span>
            <button
              type="button"
              onClick={() => setDescOpen(true)}
              disabled={!name.trim()}
              className="btn-ghost text-xs py-0.5 px-2 gap-1"
              title="Generar descripción con IA"
            >
              <Wand2 className="w-3 h-3" /> Generar con IA
            </button>
          </div>
          <textarea
            className="input resize-none"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas sobre la prenda..."
          />
        </div>

        {error && (
          <p className="text-xs text-red-500 bg-red-50 dark:bg-red-500/10 rounded-xl px-3 py-2">{error}</p>
        )}

        <div className="flex gap-3 pt-1">
          {clothe && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={submitting}
              className="btn-secondary text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button type="submit" disabled={submitting || !name.trim()} className="btn-primary flex-1 justify-center">
            {submitting
              ? <><Loader2 className="w-4 h-4 animate-spin" />{images.some((i) => i.kind === 'new-file') ? 'Subiendo fotos…' : 'Guardando…'}</>
              : clothe ? 'Guardar cambios' : 'Añadir prenda'}
          </button>
        </div>
      </form>

      <DuplicateWarningModal
        open={dupMatches.length > 0}
        matches={dupMatches}
        saving={submitting}
        onCancel={() => setDupMatches([])}
        onSaveAnyway={async () => { await doSave(); setDupMatches([]) }}
      />

      <DescriptionModal
        open={descOpen}
        onClose={() => setDescOpen(false)}
        clothe={virtualClothe}
        mode="product"
      />
    </Modal>
  )
}
