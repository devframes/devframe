import type { DevframeDocksUserSettings } from '@devframes/hub'
import type { DocksContext } from '@devframes/hub/client'
import type { ConnectionMeta } from 'devframe/types'
import type { Immutable } from 'devframe/utils/shared-state'
import type { ComputedRef } from 'vue'
import type { DocksUserSettingsDefaults } from '../../types'
import { computed } from 'vue'
import { sharedStateToRef } from './docks'
// Registers hub-ui's own settings fields onto DevframeDocksUserSettings.
import '../types'

/** Subset of {@link DevframeDocksUserSettings} contributed by hub-ui. */
export type HubUiSettings = Pick<
  DevframeDocksUserSettings,
  'showIframeAddressBar' | 'closeOnOutsideClick' | 'autoCollapseEdgeToolbar' | 'showDevframeInspector' | 'docksRecentLimit' | 'expandGroupSidebar'
>

/** {@link DevframeDocksUserSettings} with all hub-ui fields resolved to non-optional defaults. */
export type ResolvedDocksUserSettings = DevframeDocksUserSettings & Required<HubUiSettings>

/**
 * Default values for optional hub-ui settings (resolved on read by {@link useSettings}
 * and {@link hubUiSetting} so absent wire keys stay unmaterialized).
 */
const HUB_UI_SETTINGS_DEFAULTS: Required<HubUiSettings> = Object.freeze({
  showIframeAddressBar: false,
  closeOnOutsideClick: false,
  autoCollapseEdgeToolbar: true,
  showDevframeInspector: false,
  docksRecentLimit: 3,
  expandGroupSidebar: false,
})

/** Read boot-time host settings defaults from `ConnectionMeta.configs`. */
export function resolveSettingsDefaults(configs: ConnectionMeta['configs'] | undefined): DocksUserSettingsDefaults {
  return configs?.ui?.settingsDefaults ?? {}
}

/**
 * Baseline `docksCustomOrder` (host seed or `{}`) used when computing reorder
 * diffs so moving a dock back to declared order does not drop an entry and revert to the seed.
 */
export function resolveDefaultDocksCustomOrder(configs: ConnectionMeta['configs'] | undefined): Record<string, number> {
  return resolveSettingsDefaults(configs).docksCustomOrder ?? {}
}

/** Runtime allowlist of scalar settings seedable via `settingsDefaults`. */
const SEEDABLE_SCALAR_KEYS = [
  'docksRecentLimit',
  'showIframeAddressBar',
  'closeOnOutsideClick',
  'expandGroupSidebar',
] as const

/**
 * Stack settings layers: built-in defaults < host seed < visitor-stored values.
 * `docksCustomOrder` merges per key so reordering one dock preserves other seeds;
 * `commandShortcuts` resolves separately in the commands context.
 */
export function resolveUserSettings(
  stored: Immutable<DevframeDocksUserSettings>,
  defaults: DocksUserSettingsDefaults = {},
): ResolvedDocksUserSettings {
  const seeded: Partial<HubUiSettings> = {}
  for (const key of SEEDABLE_SCALAR_KEYS) {
    if (defaults[key] !== undefined)
      (seeded as Record<string, unknown>)[key] = defaults[key]
  }
  return {
    ...HUB_UI_SETTINGS_DEFAULTS,
    ...seeded,
    ...stored,
    docksCustomOrder: {
      ...defaults.docksCustomOrder,
      ...stored.docksCustomOrder,
    },
  } as ResolvedDocksUserSettings
}

/** Read a single hub-ui setting from a possibly unresolved settings object (used by pure `dock-settings` helpers). */
export function hubUiSetting<K extends keyof HubUiSettings>(
  settings: Pick<DevframeDocksUserSettings, K> | undefined,
  key: K,
): Required<HubUiSettings>[K] {
  // Re-assert because TS cannot relate indexed access across mixed boolean/number keys.
  return (settings?.[key] ?? HUB_UI_SETTINGS_DEFAULTS[key]) as Required<HubUiSettings>[K]
}

const settingsByContext = new WeakMap<DocksContext, ComputedRef<ResolvedDocksUserSettings>>()

/**
 * Memoized read-only computed settings merging built-in and host defaults under
 * stored values. Writes go directly to `context.docks.settings.mutate(...)`.
 */
export function useSettings(context: DocksContext): ComputedRef<ResolvedDocksUserSettings> {
  let settings = settingsByContext.get(context)
  if (!settings) {
    const stored = sharedStateToRef(context.docks.settings)
    const defaults = resolveSettingsDefaults(context.rpc.connectionMeta.configs)
    settings = computed(() => resolveUserSettings(stored.value, defaults))
    settingsByContext.set(context, settings)
  }
  return settings
}
