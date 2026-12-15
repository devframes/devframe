import type { DevframeHubUi } from '@devframes/hub/initiate'
import type { HubUiLocale } from './locales'
import type { DevframeBranding, DevframeDockPreferences, DocksUserSettingsDefaults, EmbeddedVisibility } from './types'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuthBanner } from 'devframe/recipes/interactive-auth'

export { HUB_UI_LOCALES, type HubUiLocale } from './locales'
export type { ColorSchemeValue, DevframeBranding, DevframeDockPreferences, EmbeddedVisibility, ViewerBackground } from './types'

declare module 'devframe/types' {
  interface DevframeConnectionConfigsRegistry {
    ui: {
      branding?: DevframeBranding
      embeddedVisibility?: EmbeddedVisibility
      dockPreferences?: DevframeDockPreferences
      /** Project-level settings defaults resolved below visitor-stored settings. */
      settingsDefaults?: DocksUserSettingsDefaults
      /** Default UI language; overwritten at runtime with the resolved locale for child frames. */
      locale?: HubUiLocale
    }
  }
}

/** Resolve built client assets (`dist/client/`), falling back from `src/` when running via workspace alias. */
function clientDir(): string {
  const here = fileURLToPath(new URL('.', import.meta.url))
  const sibling = join(here, 'client')
  // Probe for built `embedded.js` because `src/client/` also exists when running from source.
  if (existsSync(join(sibling, 'embedded.js')))
    return sibling
  return join(here, '../dist/client')
}

export interface CreateUiOptions {
  /** Serve the standalone viewer SPA at `<base>`. @default true */
  viewer?: boolean
  /** Serve the floating-dock bootstrap at `<base>embedded.js`. @default true */
  embedded?: boolean
  /** Rebrand logo, product name, primary color, and viewer metadata (`ConnectionMeta.configs.ui.branding`). */
  branding?: DevframeBranding
  /**
   * Embedded dock reveal policy (`ConnectionMeta.configs.ui.embeddedVisibility`):
   * `'normal'` (default), `'passive'` (`Shift+Alt+D`, persisted per-origin), or `'hidden'` (session only).
   */
  embeddedVisibility?: EmbeddedVisibility
  /** First-run dock-bar preferences (`ConnectionMeta.configs.ui.dockPreferences`). */
  dockPreferences?: DevframeDockPreferences
  /** Project-level user-settings seed resolved below visitor-stored values (`ConnectionMeta.configs.ui.settingsDefaults`). */
  settingsDefaults?: DocksUserSettingsDefaults
  /** Default UI language ({@link HUB_UI_LOCALES}), overridden by a visitor's choice in Settings; when omitted, follows browser language then English. */
  locale?: HubUiLocale
}

/** Reference {@link DevframeHubUi} slot implementation (`@devframes/hub-ui`). */
export function createUi(options: CreateUiOptions = {}): DevframeHubUi {
  const client = clientDir()
  return {
    ...(options.viewer !== false
      ? {
          viewer: {
            distDir: join(client, 'standalone'),
          },
        }
      : {}),
    ...(options.embedded !== false
      ? {
          embedded: {
            entry: join(client, 'embedded.js'),
          },
        }
      : {}),
    setup(ctx) {
      ctx.staticConfig.ui = {
        branding: options.branding || {},
        ...(options.embeddedVisibility
          ? { embeddedVisibility: options.embeddedVisibility }
          : {}),
        ...(options.dockPreferences
          ? { dockPreferences: options.dockPreferences }
          : {}),
        ...(options.settingsDefaults
          ? { settingsDefaults: options.settingsDefaults }
          : {}),
        ...(options.locale
          ? { locale: options.locale }
          : {}),
      }
    },
    authBanner: createAuthBanner({
      title: options.branding?.productName,
    }),
  }
}
