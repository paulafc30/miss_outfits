import { describe, it, expect } from 'vitest'
import { findDuplicates, nameSimilarity } from '../duplicates'
import { hashDistance } from '../imageHash'
import type { Clothe } from '@/types/database'

const base = {
  user_id: 'u', category_id: 'cat1', location_id: null, image_url: null, image_path: null, notes: null,
  tags: [], status: 'closet', on_wallapop: false, on_vinted: false, price: null, purchase_price: null,
  brand: null, size: null, color: null, colors: [], color_hexes: [], material: null,
  created_at: '', updated_at: '', listed_at: null,
} as unknown as Clothe
const mk = (o: Partial<Clothe>): Clothe => ({ ...base, ...o } as Clothe)

describe('nameSimilarity', () => {
  it('ignora tildes, mayúsculas y palabras vacías', () => {
    expect(nameSimilarity('Camiseta básica', 'camiseta basica')).toBe(1)
    expect(nameSimilarity('Vestido rojo', 'Vestido de color azul')).toBeLessThan(0.5)
  })
})

describe('hashDistance', () => {
  it('cuenta los bits distintos de la parte de forma', () => {
    expect(hashDistance('0000000000000000', '0000000000000000')).toBe(0)
    expect(hashDistance('0000000000000000', 'ffffffffffffffff')).toBe(64)
    expect(hashDistance('0000000000000001|10,10,10|1.00', '0000000000000000|200,0,0|2.00')).toBe(1)
  })
})

// firma: forma|color medio|proporción
const sig = (hash: string, rgb: string, aspect: string) => `${hash}|${rgb}|${aspect}`
const SHAPE_A = '0'.repeat(64)
const SHAPE_A_CLOSE = '0'.repeat(63) + '3' // 2 bits de diferencia
const SHAPE_FAR = 'f'.repeat(32) + '0'.repeat(32)

describe('findDuplicates', () => {
  const existing = [
    mk({ id: '1', name: 'Vestido corto rojo', brand: 'Zara', colors: ['Rojo'], category_id: 'vestidos' }),
    mk({ id: '2', name: 'Pantalón vaquero baggy', brand: 'Bershka', colors: ['Azul'], category_id: 'pantalones' }),
    mk({ id: '3', name: 'Bolso pequeño rojo', colors: ['Rojo'], category_id: 'bolsos' }),
    mk({ id: '4', name: 'Top de tirantes negro', colors: ['Negro'], category_id: 'tops' }),
  ]

  it('detecta el mismo nombre', () => {
    const r = findDuplicates({ name: 'vestido corto rojo' }, existing, new Map())
    expect(r.map((m) => m.clothe.id)).toEqual(['1'])
  })

  it('un bolso marrón no se confunde con un bolso rojo ni con tops', () => {
    const hashes = new Map([
      ['3', sig(SHAPE_A, '170,30,30', '1.30')],
      ['4', sig(SHAPE_A_CLOSE, '20,20,20', '1.00')],
    ])
    const r = findDuplicates(
      { name: 'Bolso marrón pequeño', categoryId: 'bolsos', colors: ['Marrón'], imageHash: sig(SHAPE_A, '110,70,40', '1.30') },
      existing,
      hashes,
    )
    expect(r).toEqual([])
  })

  it('no compara con otra categoría aunque la foto se parezca', () => {
    const hashes = new Map([['4', sig(SHAPE_A, '20,20,20', '1.00')]])
    const r = findDuplicates({ name: 'Bolso', categoryId: 'bolsos', imageHash: sig(SHAPE_A, '20,20,20', '1.00') }, existing, hashes)
    expect(r).toEqual([])
  })

  it('un nombre de una sola palabra no coincide con todo lo que lo contenga', () => {
    const r = findDuplicates({ name: 'Top' }, [mk({ id: 'x', name: 'Top amarillo', colors: ['Amarillo'] })], new Map())
    expect(r).toEqual([])
  })

  it('detecta la misma foto de la misma prenda', () => {
    const hashes = new Map([['2', sig(SHAPE_A, '70,100,150', '0.60')]])
    const r = findDuplicates(
      { name: 'Vaqueros', categoryId: 'pantalones', imageHash: sig(SHAPE_A_CLOSE, '72,98,148', '0.62') },
      existing,
      hashes,
    )
    expect(r.map((m) => m.clothe.id)).toEqual(['2'])
  })

  it('una foto distinta de forma no avisa', () => {
    const hashes = new Map([['2', sig(SHAPE_A, '70,100,150', '0.60')]])
    const r = findDuplicates({ name: 'Algo', imageHash: sig(SHAPE_FAR, '72,98,148', '0.62') }, existing, hashes)
    expect(r).toEqual([])
  })

  it('un parecido de foto medio necesita apoyo del nombre', () => {
    const MEDIUM = '0'.repeat(56) + 'ffffffff' // 32 bits de diferencia (zona media)
    const hashes = new Map([['2', sig(SHAPE_A, '70,100,150', '0.60')]])
    const noName = findDuplicates({ name: 'Otra cosa', imageHash: sig(MEDIUM, '70,100,150', '0.60') }, existing, hashes)
    expect(noName).toEqual([])
    const withName = findDuplicates(
      { name: 'Pantalón vaquero', brand: 'Bershka', imageHash: sig(MEDIUM, '70,100,150', '0.60') },
      existing,
      hashes,
    )
    expect(withName.map((m) => m.clothe.id)).toEqual(['2'])
  })
})
