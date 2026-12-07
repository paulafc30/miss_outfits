import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { safeHttpUrl, getErrorMessage, formatPrice, OFFLINE_MESSAGE } from '../utils'

describe('safeHttpUrl', () => {
  it('acepta http y https', () => {
    expect(safeHttpUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeHttpUrl('  http://example.com  ')).toBe('http://example.com/')
  })
  it('rechaza esquemas peligrosos y basura', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpUrl('data:text/html,<script>1</script>')).toBeNull()
    expect(safeHttpUrl('no es una url')).toBeNull()
    expect(safeHttpUrl('')).toBeNull()
    expect(safeHttpUrl(null)).toBeNull()
  })
})

describe('getErrorMessage', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })

  it('no enseña textos técnicos en inglés: usa el respaldo', () => {
    expect(getErrorMessage(new Error('boom'), 'respaldo')).toBe('respaldo')
    expect(getErrorMessage({ message: 'relation "x" does not exist' }, 'respaldo')).toBe('respaldo')
    expect(getErrorMessage(undefined)).toBe('Ha ocurrido un error. Inténtalo de nuevo.')
  })
  it('conserva los mensajes en español escritos por la app', () => {
    expect(getErrorMessage(new Error('No se pudo girar esa foto'), 'x')).toBe('No se pudo girar esa foto')
  })
  it('traduce fallos de red, sesión, permisos y servidor', () => {
    expect(getErrorMessage(new TypeError('Failed to fetch'))).toMatch(/conexión/)
    expect(getErrorMessage(new Error('Failed to fetch dynamically imported module: https://x/a.js'))).toMatch(/conexión/)
    expect(getErrorMessage({ message: 'JWT expired' })).toMatch(/sesión/)
    expect(getErrorMessage({ code: '42501', message: 'new row violates row-level security policy' })).toMatch(/permiso/)
    expect(getErrorMessage({ code: '23505', message: 'duplicate key value' })).toMatch(/Ya existe/)
    expect(getErrorMessage({ status: 503, message: 'x' })).toMatch(/servidor/)
  })
  it('sin conexión del navegador siempre avisa de eso', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(getErrorMessage(new Error('lo que sea'))).toBe(OFFLINE_MESSAGE)
    vi.unstubAllGlobals()
  })
})

describe('formatPrice', () => {
  it('formatea euros y tolera null', () => {
    expect(formatPrice(null)).toBe('')
    expect(formatPrice(12.5)).toContain('12,50')
  })
})
