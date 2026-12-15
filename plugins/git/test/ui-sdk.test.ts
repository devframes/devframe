import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST_CHUNKS = join(PLUGIN_ROOT, 'assets-pkg/dist/_next/static/chunks')

describe('@devframes/plugin-git (@ui-sdk/react output)', () => {
  it('emits @layer ui-sdk before UnoCSS utilities in the static export CSS', () => {
    expect(existsSync(DIST_CHUNKS)).toBe(true)
    const cssFiles = readdirSync(DIST_CHUNKS).filter(name => name.endsWith('.css'))
    expect(cssFiles.length).toBeGreaterThan(0)

    const css = cssFiles.map(name => readFileSync(join(DIST_CHUNKS, name), 'utf8')).join('\n')
    expect(css.startsWith('@layer ui-sdk')).toBe(true)
    expect(css).toContain('data-selected')
    expect(css).toContain('data-highlighted')
    expect(css).toContain('data-open')
    expect(css).toContain('data-dragging')
  })

  it('imports @ui-sdk/core/layer.css before @unocss in globals.css', () => {
    const globals = readFileSync(join(PLUGIN_ROOT, 'app/app/globals.css'), 'utf8')
    const layerIdx = globals.indexOf('@import "@ui-sdk/core/layer.css";')
    const unoIdx = globals.indexOf('@unocss;')
    expect(layerIdx).toBeGreaterThanOrEqual(0)
    expect(unoIdx).toBeGreaterThan(layerIdx)
  })
})
