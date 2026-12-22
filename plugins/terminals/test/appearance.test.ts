import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_APPEARANCE,
  isFontSize,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  readAppearance,
  resolveFontFamily,
  saveAppearance,
} from '../app/client/appearance'

function createStorage() {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value) },
    removeItem: (key: string) => { store.delete(key) },
    clear: () => { store.clear() },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() { return store.size },
  }
}

describe('terminal appearance preferences', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createStorage())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('isFontSize', () => {
    it('accepts integer sizes within bounds', () => {
      expect(isFontSize(MIN_FONT_SIZE)).toBe(true)
      expect(isFontSize(13)).toBe(true)
      expect(isFontSize(MAX_FONT_SIZE)).toBe(true)
    })

    it('rejects out-of-range, non-integer, and non-numeric values', () => {
      expect(isFontSize(MIN_FONT_SIZE - 1)).toBe(false)
      expect(isFontSize(MAX_FONT_SIZE + 1)).toBe(false)
      expect(isFontSize(13.5)).toBe(false)
      expect(isFontSize(Number.NaN)).toBe(false)
      expect(isFontSize('13')).toBe(false)
      expect(isFontSize(undefined)).toBe(false)
    })
  })

  describe('resolveFontFamily', () => {
    const fallback = resolveFontFamily('')

    it('returns the default monospace stack when empty or blank', () => {
      expect(resolveFontFamily('')).toBe('ui-monospace, SFMono-Regular, Menlo, monospace')
      expect(resolveFontFamily('   , ,  ')).toBe(fallback)
    })

    it('quotes single custom font families and appends the fallback stack', () => {
      expect(resolveFontFamily('JetBrainsMono Nerd Font')).toBe(`"JetBrainsMono Nerd Font", ${fallback}`)
      expect(resolveFontFamily('3270 Nerd Font')).toBe(`"3270 Nerd Font", ${fallback}`)
    })

    it('supports comma-separated CSS fallback stacks', () => {
      expect(resolveFontFamily('JetBrains Mono, Symbols Nerd Font')).toBe(
        `"JetBrains Mono", "Symbols Nerd Font", ${fallback}`,
      )
      expect(resolveFontFamily('"JetBrains Mono", \'Symbols Nerd Font\', monospace')).toBe(
        `"JetBrains Mono", "Symbols Nerd Font", monospace, ${fallback}`,
      )
    })

    it('preserves commas inside quoted font names and escapes quotes', () => {
      expect(resolveFontFamily('"Foo, Bar", Baz')).toBe(`"Foo, Bar", "Baz", ${fallback}`)
      expect(resolveFontFamily('My "Weird" Font')).toBe(`"My \\"Weird\\" Font", ${fallback}`)
    })
  })

  describe('readAppearance and saveAppearance', () => {
    it('returns defaults when storage is empty or invalid', () => {
      expect(readAppearance()).toEqual(DEFAULT_APPEARANCE)

      localStorage.setItem('devframe:terminals:appearance', '{not-json')
      expect(readAppearance()).toEqual(DEFAULT_APPEARANCE)
    })

    it('persists and restores valid preferences', () => {
      saveAppearance({ fontFamily: 'JetBrains Mono, Symbols Nerd Font', fontSize: 15 })
      expect(readAppearance()).toEqual({ fontFamily: 'JetBrains Mono, Symbols Nerd Font', fontSize: 15 })
    })

    it('falls back per field when stored values are partially invalid', () => {
      localStorage.setItem('devframe:terminals:appearance', JSON.stringify({
        fontFamily: '  Fira Code  ',
        fontSize: 999,
      }))
      expect(readAppearance()).toEqual({
        fontFamily: 'Fira Code',
        fontSize: DEFAULT_APPEARANCE.fontSize,
      })
    })

    it('handles blocked storage without throwing', () => {
      vi.stubGlobal('localStorage', {
        getItem() { throw new Error('blocked') },
        setItem() { throw new Error('blocked') },
      })

      expect(() => saveAppearance({ fontFamily: 'Fira Code', fontSize: 14 })).not.toThrow()
      expect(readAppearance()).toEqual(DEFAULT_APPEARANCE)
    })
  })
})
