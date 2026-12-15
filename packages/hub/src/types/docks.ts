import type { ConnectionMeta, EventEmitter } from 'devframe/types'
import type { DevframeTitleLocales } from './locale'

export interface DevframeDocksHost {
  readonly views: Map<string, DevframeDockUserEntry>
  readonly events: EventEmitter<{
    'docks:entry:updated': (entry: DevframeDockUserEntry) => void
    'docks:activate': (activation: DevframeDockActivation) => void
  }>

  register: <T extends DevframeDockUserEntry>(entry: T, force?: boolean) => {
    update: (patch: Partial<T>) => void
  }
  update: (entry: DevframeDockUserEntry) => void
  values: () => DevframeDockEntry[]

  /**
   * Ask the active viewer to switch its focused dock to `dockId` with optional
   * `params` (also callable via `hub:docks:activate` RPC). Broadcast live and
   * mirrored to `devframe:docks:active` for late-mounting docks. Unknown ids no-op.
   */
  activate: (dockId: string, params?: Record<string, unknown>) => void
}

/** Current state of one dock panel in a host page. */
export interface DevframeDockPanelState {
  state: 'open' | 'closed' | 'hidden'
  selectedDockId?: string
}

/** Request to switch the active dock with an opaque serializable `params` bag. */
export interface DevframeDockActivation {
  dockId: string
  params?: Record<string, unknown>
}

/** Shape of the `devframe:docks:active` shared-state slot. */
export interface DevframeDocksActiveState {
  activation: DevframeDockActivation | null
}

/**
 * Default dock categories ({@link import('../constants').DEFAULT_CATEGORIES_ORDER}).
 * `~builtin` is reserved for viewer-native views and sorts last.
 */
export type DevframeDockEntryCategory
  = | 'framework' // framework internals (Vue / Nuxt / Vite)
    | 'app' // app tools
    | 'ui' // components, design system, styling
    | 'data' // state, storage, queries, database
    | 'web' // network, platform, accessibility
    | 'performance' // profiling, metrics, budgets
    | 'advanced' // power-user / low-level tools
    | 'docs' // documentation, references
    | 'default'
    | '~builtin'
    | (string & {})

export type DevframeDockEntryIcon = string | { light: string, dark: string }

/** Badge color variant for {@link DevframeDockEntryBase.badge}. */
export type DevframeDockBadgeVariant = 'default' | 'info' | 'success' | 'warning' | 'danger'

export interface DevframeDockEntryBase {
  id: string
  title: string
  /** Translations of `title` by BCP 47 tag; see `resolveTitle()` from `@devframes/hub`. */
  titleLocales?: DevframeTitleLocales
  /** One-line tooltip hint shown under {@link title} on hover. */
  description?: string
  icon: DevframeDockEntryIcon
  /**
   * Default sort order in the dock; higher appears earlier.
   * @default 0
   */
  defaultOrder?: number
  /**
   * Dock bucket: outer dock-bar category for ungrouped/orphan entries, or
   * in-group sub-category when {@link groupId} resolves to a registered group.
   *
   * @default 'default'
   */
  category?: DevframeDockEntryCategory
  /**
   * Conditional visibility `when` expression. Set `'false'` to hide unconditionally.
   *
   * @example 'clientType == embedded'
   * @see {@link import('devframe/utils/when').evaluateWhen}
   */
  when?: string
  /**
   * Render-only visibility expression. When `false`, hides the dock-bar button
   * while keeping the entry registered and reachable (e.g. a `subTabs` anchor).
   *
   * @example 'false'
   * @see {@link import('devframe/utils/when').evaluateWhen}
   */
  visibility?: string
  /** Badge text displayed on the dock icon (e.g. unread count). */
  badge?: string
  /** Color variant for {@link badge} (default neutral fill). */
  badgeVariant?: DevframeDockBadgeVariant
  /**
   * Flat pointer to a {@link DevframeViewGroup} id. When the group is registered,
   * the group's {@link category} sets the outer bucket and this entry's {@link category}
   * becomes its in-group sub-category; unresolved ids render top-level.
   *
   * @see {@link DevframeViewGroup}
   */
  groupId?: string
  /**
   * Extra context-menu items for the dock button (rendered above built-in items).
   * Each item invokes a command from `ctx.commands` or `context.commands`.
   *
   * @see {@link DevframeDockContextMenuItem}
   */
  contextMenu?: readonly DevframeDockContextMenuItem[]
}

/** One item in {@link DevframeDockEntryBase.contextMenu}. */
export type DevframeDockContextMenuItem
  = | DevframeDockContextMenuCommand
    | DevframeDockContextMenuSeparator

/** Serializable context-menu item that invokes a command. */
export interface DevframeDockContextMenuCommand {
  type?: 'command'
  /** Server or client command id. */
  command: string
  /** Positional command arguments. */
  args?: readonly DevframeDockContextMenuArg[]
  /** Item label (defaults to the command's `title`). */
  title?: string
  /** Translations of `title` by BCP 47 tag; see `resolveTitle()` from `@devframes/hub`. */
  titleLocales?: DevframeTitleLocales
  /** Item icon (defaults to the command's `icon`). */
  icon?: DevframeDockEntryIcon
  /** Conditional visibility expression (also hidden when the command's `when` is false or id is missing). */
  when?: string
  /** Show a checkmark; update via `docks.update()`. */
  checked?: boolean
}

/** Primitive argument value for a context-menu command (serializable over shared state). */
export type DevframeDockContextMenuArg = string | number | boolean | null

/** Separator line in a dock context menu (leading, trailing, and duplicate separators collapse). */
export interface DevframeDockContextMenuSeparator {
  type: 'separator'
}

export interface ClientScriptEntry {
  /**
   * Initialize after trust without waiting for dock activation.
   * @default false
   */
  eager?: boolean
  /**
   * Module to import: a host-served ES module URL, or a bare npm specifier
   * resolved via `ConnectionMeta.configs.dock.clientModuleResolution` (see `DF8111`).
   */
  importFrom: string
  /**
   * Export name to import.
   *
   * @default 'default'
   */
  importName?: string
}

declare module 'devframe/types' {
  interface DevframeConnectionConfigsRegistry {
    /** Static dock-layer config published via `ConnectionMeta.configs.dock`. */
    dock: {
      /**
       * URL template resolving bare-specifier client scripts (`{specifier}` placeholder,
       * e.g. `'/@id/{specifier}'` on Vite). Omit when the host serves URLs only.
       */
      clientModuleResolution?: string
    }
  }
}

export interface DevframeViewIframe extends DevframeDockEntryBase {
  type: 'iframe'
  url: string
  /** Request the address bar for this iframe dock. Pass an object to configure its controls. The user's global always-show setting forces it on for every iframe. */
  addressBar?: boolean | {
    /** Override Back visibility. Cross-origin history access may still be blocked by the browser. */
    back?: boolean
    /** Override Reload visibility. */
    reload?: boolean
    /** Override Open externally visibility. */
    openExternal?: boolean
  }
  /**
   * Shared iframe id (independent of {@link DevframeDockEntryBase.groupId}).
   * Docks sharing a `frameId` reuse one iframe element; omitted = unique frame.
   */
  frameId?: string
  /** Optional page script, initialized on activation or after trust when `eager: true`. */
  clientScript?: ClientScriptEntry
  /**
   * Soft-navigation target within a shared frame (set on member docks, unset on
   * the {@link subTabs} anchor). Sent to the frame nav shim over `postMessage`.
   */
  navTarget?: NavTarget
  /**
   * Marks this iframe as a shared-frame anchor discovering sub-tabs over
   * `postMessage`. Without a shim, renders as a plain iframe. Pair with
   * `visibility: 'false'` to show only synthesized member tabs.
   */
  subTabs?: FrameSubTabsConfig
  /**
   * Remote-UI mode: injects a connection descriptor (WS URL and pre-approved
   * token) into the iframe URL for `connectRemoteDevframe()`. Dev mode only;
   * hidden in build mode unless an explicit `when` is set.
   */
  remote?: boolean | RemoteDockOptions
}

/**
 * Soft-navigation target within a shared frame (`path` is opaque to the hub).
 * Restricted to `path` + `query` so `Immutable<DevframeViewIframe>` narrows back.
 */
export interface NavTarget {
  path: string
  /** `readonly` arrays preserve narrowing under shared-state `Immutable`. */
  query?: Record<string, string | readonly string[]>
}

/** Configuration for a {@link DevframeViewIframe.subTabs} anchor. */
export interface FrameSubTabsConfig {
  protocol: 'postmessage'
  /**
   * Timeout (ms) waiting for the shim's `ready` before treating the frame as shim-less.
   *
   * @default 3000
   */
  handshakeTimeoutMs?: number
}

export interface RemoteDockOptions {
  /**
   * Connection descriptor transport: `'fragment'` (default, omitted from HTTP
   * requests and Referer) or `'query'` (when fragments are rewritten; exposes
   * token in logs/Referer).
   *
   * @default 'fragment'
   */
  transport?: 'fragment' | 'query'
  /**
   * Require WS `Origin` to match the dock URL origin.
   *
   * @default true
   */
  originLock?: boolean
}

export interface RemoteConnectionInfo extends ConnectionMeta {
  backend: 'websocket'
  websocket: string
  v: 1
  authToken: string
  origin: string
}

export type DevframeViewLauncherStatus = 'idle' | 'loading' | 'success' | 'error'

export interface DevframeViewLauncher extends DevframeDockEntryBase {
  type: 'launcher'
  launcher: {
    icon?: DevframeDockEntryIcon
    title: string
    titleLocales?: DevframeTitleLocales
    status?: DevframeViewLauncherStatus
    error?: string
    description?: string
    buttonStart?: string
    buttonLoading?: string
    /** Command id dispatched via `hub:commands:execute` (serializable path for out-of-process viewers). */
    command?: string
    /** Tracked terminal session id for a "view in terminal" action (`hub:docks:activate`). */
    terminalSessionId?: string
    /** Latest single progress line displayed inline; patch via `docks.update()`. */
    digest?: string
    /** In-process launch handler (stripped from shared state; use {@link command} for out-of-process viewers). */
    onLaunch?: () => Promise<void>
  }
}

export interface DevframeViewAction extends DevframeDockEntryBase {
  type: 'action'
  action: ClientScriptEntry
  /**
   * On/off toggle tool (e.g. element picker): runs {@link action} once and drives
   * state via `entry:activated` / `entry:deactivated`, hiding an open panel while
   * active without changing selection. When `false`, each click runs the script again.
   *
   * @default false
   */
  toggle?: boolean
}

export interface DevframeViewCustomRender extends DevframeDockEntryBase {
  type: 'custom-render'
  renderer: ClientScriptEntry
}

/** Viewer-native view for a reserved `id` (settings, feeds). Category defaults to `'~builtin'`. */
export interface DevframeViewBuiltin extends DevframeDockEntryBase {
  type: '~builtin'
  id: string
}

/**
 * Dock group collapsing entries whose {@link DevframeDockEntryBase.groupId}
 * matches this `id`. Supplies the outer category for itself and its members;
 * one level deep (must not set `groupId`).
 */
export interface DevframeViewGroup extends DevframeDockEntryBase {
  type: 'group'
  /** Member id opened on group activation (omit for popover-only). */
  defaultChildId?: string
  /**
   * Per-group in-group sub-category weight overrides (merged over
   * `DEFAULT_CATEGORIES_ORDER`; lower sorts earlier).
   */
  categoryOrder?: Record<string, number>
  /** Optional accent color for the group button and popover. */
  accentColor?: string
}

/** Open registry of dock entry variants keyed by `type`; opt-in packages extend via declaration merging. */
export interface DevframeDockEntryRegistry {
  'iframe': DevframeViewIframe
  'action': DevframeViewAction
  'custom-render': DevframeViewCustomRender
  'launcher': DevframeViewLauncher
  'group': DevframeViewGroup
  '~builtin': DevframeViewBuiltin
}

export type DevframeDockUserEntry = DevframeDockEntryRegistry[keyof DevframeDockEntryRegistry]

export type DevframeDockEntry = DevframeDockUserEntry

export type DevframeDockEntriesGrouped = [category: string, entries: DevframeDockEntry[]][]
