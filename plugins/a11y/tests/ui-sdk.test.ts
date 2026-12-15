import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { assertClientBuilt } from './_utils'

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST_ASSETS = join(PLUGIN_ROOT, 'assets-pkg/dist/assets')

describe('@devframes/plugin-a11y (@ui-sdk/web output)', () => {
  it('emits @layer ui-sdk before UnoCSS utilities and bundles @ui-sdk/web elements', () => {
    assertClientBuilt()
    expect(existsSync(DIST_ASSETS)).toBe(true)

    const files = readdirSync(DIST_ASSETS)
    const cssFiles = files.filter(name => name.endsWith('.css'))
    const jsFiles = files.filter(name => name.endsWith('.js'))
    expect(cssFiles.length).toBeGreaterThan(0)
    expect(jsFiles.length).toBeGreaterThan(0)

    const css = cssFiles.map(name => readFileSync(join(DIST_ASSETS, name), 'utf8')).join('\n')
    expect(css.startsWith('@layer ui-sdk')).toBe(true)
    expect(css).toContain('data-checked')
    expect(css).toContain('data-pressed')
    expect(css).toContain('data-open')

    const js = jsFiles.map(name => readFileSync(join(DIST_ASSETS, name), 'utf8')).join('\n')
    for (const tag of [
      'ui-button',
      'ui-switch',
      'ui-toggle-group',
      'ui-collapsible',
      'ui-checkbox',
      'ui-dialog',
      'ui-textarea',
    ]) {
      expect(js).toContain(tag)
    }
  })
})
