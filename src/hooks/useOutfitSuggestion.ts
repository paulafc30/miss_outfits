import { useState } from 'react'
import { getErrorMessage } from '@/lib/utils'
import { resolveCoords } from '@/lib/location'
import { supabase } from '@/lib/supabase'

export type SuggestedOccasion = 'casual' | 'trabajo' | 'cena' | 'gym' | 'evento'

export interface OutfitItem {
  id: string
  name: string
  brand: string | null
  colors: string[]
  image_url: string | null
}

export interface SuggestedOutfit {
  name: string
  reason: string
  items: OutfitItem[]
  weather: string
}

export function useOutfitSuggestion() {
  const [loading, setLoading] = useState(false)
  const [outfits, setOutfits] = useState<SuggestedOutfit[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const suggest = async (occasion: SuggestedOccasion) => {
    setLoading(true)
    setOutfits(null)
    setError(null)

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('No hay sesión activa')

      // Ubicación del dispositivo o, si no la da, la ciudad del perfil (opcional)
      const { lat, lon } = await resolveCoords()

      const { data, error: fnError } = await supabase.functions.invoke('suggest-outfit', {
        body: { occasion, lat, lon },
        headers: { Authorization: `Bearer ${session.access_token}` },
      })

      if (fnError) throw new Error(fnError.message)
      if (data?.error) throw new Error(data.error)

      setOutfits(data.outfits)
    } catch (err) {
      setError(getErrorMessage(err, 'No se han podido generar sugerencias ahora mismo. Inténtalo de nuevo.'))
    } finally {
      setLoading(false)
    }
  }

  const reset = () => { setOutfits(null); setError(null) }

  return { suggest, loading, outfits, error, reset }
}
