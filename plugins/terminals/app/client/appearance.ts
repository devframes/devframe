export interface TerminalAppearance {
  fontFamily: string
  fontSize: number
}

const STORAGE_KEY = 'devframe:terminals:appearance'
const DEFAULT_FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, monospace'

export const DEFAULT_APPEARANCE: Readonly<TerminalAppearance> = { fontFamily: '', fontSize: 13 }
export const MIN_FONT_SIZE = 8
export const MAX_FONT_SIZE = 72

export function isFontSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_FONT_SIZE && value <= MAX_FONT_SIZE
}

export function resolveFontFamily(fontFamily: string): string {
  if (!fontFamily)
    return DEFAULT_FONT_FAMILY

  // Keep the entire name as one CSS family, even if it contains commas or quotes.
  return `"${CSS.escape(fontFamily)}", ${DEFAULT_FONT_FAMILY}`
}

export function readAppearance(): TerminalAppearance {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (saved && typeof saved === 'object') {
      return {
        fontFamily: 'fontFamily' in saved && typeof saved.fontFamily === 'string'
          ? saved.fontFamily.trim()
          : DEFAULT_APPEARANCE.fontFamily,
        fontSize: 'fontSize' in saved && isFontSize(saved.fontSize)
          ? saved.fontSize
          : DEFAULT_APPEARANCE.fontSize,
      }
    }
  }
  catch {
    // The browser can block storage, or the stored value can be invalid.
  }
  return { ...DEFAULT_APPEARANCE }
}

export function saveAppearance(appearance: TerminalAppearance): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
  }
  catch {
    // The change still applies to the current panel.
  }
}
