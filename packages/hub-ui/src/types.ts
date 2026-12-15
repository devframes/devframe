/**
 * Framework-free `createUi()` config types. Kept separate from client modules
 * so `dist/index.d.mts` neither pulls in Vue types nor triggers TS2882 for
 * uninstalled optional peers (`@devframes/json-render`).
 */
import type { DevframeDocksUserSettings } from '@devframes/hub/types'

/** Logo URL/data-URI or `{ light, dark }` variants. */
export type BrandingLogo = string | { light: string, dark: string }

/** Value varying by viewer color scheme. */
export type ColorSchemeValue = string | { light: string, dark: string }

/** Standalone viewer CSS background (flat, or `{ standalone, iframe? }`). */
export type ViewerBackground = ColorSchemeValue | {
  standalone: ColorSchemeValue
  iframe?: ColorSchemeValue
}

/**
 * Branding published as `ConnectionMeta.configs.ui.branding` via `createUi({ branding })`.
 * All fields are optional and fall back to Devframe defaults.
 */
export interface DevframeBranding {
  /** Product name for the wordmark, window titles, and user-visible copy. */
  productName?: string
  /** Logo mark (URL or data-URI) rendered via `<img>`. */
  logo?: BrandingLogo
  /** Optional standalone wordmark image (defaults to mark + `productName`). */
  wordmark?: BrandingLogo
  /** Brand color feeding `--devframe-primary` and the primary ramp. */
  primaryColor?: string
  /** Standalone viewer CSS `background`, optionally specialized for iframes. */
  background?: ViewerBackground
  /** Short line for the auth screen and standalone meta description. */
  tagline?: string
  /** Favicon URL for the standalone viewer and popup window. */
  favicon?: string
  /** Window/tab title (defaults to `productName`). */
  windowTitle?: string
}

/**
 * First-run dock-bar preferences published as `ConnectionMeta.configs.ui.dockPreferences`.
 * User overrides take precedence after initial seed.
 */
export interface DevframeDockPreferences {
  /** Top-level dock-bar category weights (lower sorts earlier), merged beneath `DEFAULT_CATEGORIES_ORDER`. */
  categoryOrder?: Record<string, number>
  /** Floating dock inline item capacity before overflow (ignored in edge mode). */
  maxVisibleItems?: number
  /** First-run dock mode. */
  defaultMode?: 'float' | 'edge'
  /** First-run dock position. */
  defaultPosition?: 'left' | 'right' | 'top' | 'bottom'
}

/**
 * Initial embedded dock visibility (`ConnectionMeta.configs.ui.embeddedVisibility`):
 * - `normal` (default): shown immediately.
 * - `passive`: hidden until shortcut; revealing persists per-origin.
 * - `hidden`: hidden until shortcut for the current session only.
 */
export type EmbeddedVisibility = 'normal' | 'passive' | 'hidden'

/**
 * Reference-UI settings merged onto {@link DevframeDocksUserSettings}.
 * Defaults live in `HUB_UI_SETTINGS_DEFAULTS` (`client/state/settings-defaults.ts`).
 */
declare module '@devframes/hub/types' {
  interface DevframeDocksUserSettings {
    /** Show address-bar chrome on iframe dock views. */
    showIframeAddressBar?: boolean
    /** Close the floating dock panel on outside clicks. */
    closeOnOutsideClick?: boolean
    /** Collapse floating/edge toolbar when idle with the panel closed (key name kept for compatibility). */
    autoCollapseEdgeToolbar?: boolean
    /** Show the Devframe Inspector dock (Settings -> Advanced). */
    showDevframeInspector?: boolean
    /** Recent-tool slot count on the float bar after visible items (`0` disables). */
    docksRecentLimit?: number
    /** Widen the group sidebar to show titles next to icons. */
    expandGroupSidebar?: boolean
  }
}

/**
 * Project-level settings seed (`createUi({ settingsDefaults })`). Excludes
 * visitor-owned dock lists and private/legacy keys. Record fields
 * (`commandShortcuts`, `docksCustomOrder`) merge per key with stored values winning.
 */
export type DocksUserSettingsDefaults = Partial<Pick<
  DevframeDocksUserSettings,
  | 'commandShortcuts'
  | 'docksCustomOrder'
  | 'docksRecentLimit'
  | 'showIframeAddressBar'
  | 'closeOnOutsideClick'
  | 'expandGroupSidebar'
>>
