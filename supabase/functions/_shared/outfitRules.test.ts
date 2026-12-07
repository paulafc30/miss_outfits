import { describe, it, expect } from 'vitest'
import { filterByClimate, filterGymFootwear, isSportShoe, type RuleItem } from './outfitRules'

const it_ = (id: string, nombre: string, tipo: string, extra: Partial<RuleItem> = {}): RuleItem => ({
  id, nombre, tipo, tags: null, ...extra,
})

const closet: RuleItem[] = [
  it_('t1', 'Camiseta manga corta blanca', 'top'),
  it_('t2', 'Jersey de punto gris', 'top'),
  it_('t3', 'Top de tirantes negro', 'top'),
  it_('b1', 'Pantalón vaquero', 'bottom'),
  it_('b2', 'Pantalones cortos lino azul', 'bottom'),
  it_('s1', 'Sandalias beige', 'footwear'),
  it_('s2', 'Botas negras', 'footwear'),
  it_('v1', 'Vestido de verano', 'fullbody', { temporadas: ['Verano'] }),
  it_('v2', 'Vestido de punto', 'fullbody', { temporadas: ['Otoño', 'Invierno'] }),
]

describe('filterByClimate', () => {
  it('con frío quita lo claramente de verano', () => {
    const ids = filterByClimate(closet, 9).map((i) => i.id)
    expect(ids).toEqual(['t2', 'b1', 's2', 'v2'])
  })
  it('con temperatura suave no filtra', () => {
    expect(filterByClimate(closet, 20)).toHaveLength(closet.length)
  })
  it('sin temperatura no filtra', () => {
    expect(filterByClimate(closet, null)).toHaveLength(closet.length)
  })
  it('con calor quita lo marcado solo de invierno', () => {
    const ids = filterByClimate(closet, 30).map((i) => i.id)
    expect(ids).not.toContain('v2')
    expect(ids).toContain('v1')
  })
  it('si el filtro dejaría el armario sin outfit posible, no filtra', () => {
    const summerOnly = [it_('a', 'Camiseta manga corta', 'top'), it_('b', 'Shorts', 'bottom')]
    expect(filterByClimate(summerOnly, 5)).toHaveLength(2)
  })
})

describe('gym', () => {
  const shoes = [
    it_('z1', 'Zapatillas blancas casual', 'footwear'),
    it_('z2', 'Zapatillas running Nike', 'footwear'),
    it_('z3', 'Zapatillas negras', 'footwear', { tags: 'deporte' }),
    it_('x1', 'Leggings negros', 'sportswear'),
  ]
  it('detecta calzado deportivo por nombre o etiquetas', () => {
    expect(isSportShoe(shoes[0])).toBe(false)
    expect(isSportShoe(shoes[1])).toBe(true)
    expect(isSportShoe(shoes[2])).toBe(true)
  })
  it('del calzado deja solo el deportivo y no toca el resto', () => {
    expect(filterGymFootwear(shoes).map((i) => i.id)).toEqual(['z2', 'z3', 'x1'])
  })
})
