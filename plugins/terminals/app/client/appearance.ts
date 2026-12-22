export interface TerminalAppearance {
  fontFamily: string
  fontSize: number
}

const STORAGE_KEY = 'devframe:terminals:appearance'
const DEFAULT_FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, monospace'

const GENERIC_FONT_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
])

export const DEFAULT_APPEARANCE: Readonly<TerminalAppearance> = { fontFamily: '', fontSize: 13 }
export const MIN_FONT_SIZE = 8
export const MAX_FONT_SIZE = 72

export function isFontSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_FONT_SIZE && value <= MAX_FONT_SIZE
}

function readQuoted(input: string, start: number, quote: string): { text: string, end: number } {
  let text = ''
  for (let i = start; i < input.length; i++) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length)
      text += input[++i]
    else if (ch === quote)
      return { text, end: i }
    else
      text += ch
  }
  return { text, end: input.length }
}

function splitFontStack(input: string): string[] {
  const parts: string[] = []
  let current = ''

  const flush = () => {
    const trimmed = current.trim()
    if (trimmed)
      parts.push(trimmed)
    current = ''
  }

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === ',') {
      flush()
    }
    else if ((ch === '"' || ch === '\'') && !current.trim()) {
      const quoted = readQuoted(input, i + 1, ch)
      current = quoted.text
      i = quoted.end
    }
    else {
      current += ch
    }
  }

  flush()
  return parts
}

function formatFontFamily(name: string): string {
  const clean = name.replace(/[\r\n\0]+/g, ' ').trim()
  if (!clean)
    return ''
  const lower = clean.toLowerCase()
  if (GENERIC_FONT_FAMILIES.has(lower))
    return lower
  return `"${clean.replace(/[\\"]/g, '\\$&')}"`
}

export function resolveFontFamily(fontFamily: string): string {
  const families = splitFontStack(fontFamily)
    .map(formatFontFamily)
    .filter(Boolean)

  if (!families.length)
    return DEFAULT_FONT_FAMILY

  return `${families.join(', ')}, ${DEFAULT_FONT_FAMILY}`
}

export function readAppearance(): TerminalAppearance {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
  }
  catch {
    // The change still applies to the current panel.
  }
}
