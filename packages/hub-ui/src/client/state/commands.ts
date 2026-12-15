import type { DevframeClientCommand, DevframeCommandEntry, DevframeCommandKeybinding, DevframeDocksUserSettings, DevframeServerCommandEntry } from '@devframes/hub'
import type { CommandsContext, DevframeRpcClient } from '@devframes/hub/client'
import type { SharedState } from 'devframe/utils/shared-state'
import type { WhenContext } from 'devframe/utils/when'
import type { ShallowRef } from 'vue'
import { evaluateWhen } from 'devframe/utils/when'
import { computed, markRaw, reactive, ref, toRaw, watch } from 'vue'
import { sharedStateToRef } from './docks'
import { collectAllKeybindings, filterCommandsByWhen, findCommandDeep, normalizeKeyEvent } from './keybindings'
import { localizeCommand } from './locale'
import { useDockPopupWindow, useIsDockPopupOpen } from './popup'
import { resolveSettingsDefaults } from './settings-defaults'

const commandsContextByRpc = new WeakMap<DevframeRpcClient, CommandsContext>()
const shortcutHandlerByContext = new WeakMap<object, (event: KeyboardEvent) => void>()

export async function createCommandsContext(
  clientType: 'embedded' | 'standalone',
  rpc: DevframeRpcClient,
  settingsState: SharedState<DevframeDocksUserSettings>,
  whenContextProvider?: () => WhenContext,
): Promise<CommandsContext> {
  if (commandsContextByRpc.has(rpc)) {
    return commandsContextByRpc.get(rpc)!
  }

  // Server commands from shared state
  const serverCommandsState = await rpc.sharedState.get('devframe:commands', { initialValue: [] })
  const serverCommands: ShallowRef<DevframeServerCommandEntry[]> = sharedStateToRef(serverCommandsState)

  // Client commands (local registry)
  const clientCommands = reactive(new Map<string, DevframeClientCommand>())

  // Shortcut overrides from user settings
  const settings = sharedStateToRef(settingsState)
  const shortcutOverrides = computed(() => settings.value.commandShortcuts ?? {})
  // The host's published defaults sit between a user override and the
  // command's declared keybinding, so a project can leave a shortcut unbound
  // for everyone while a developer who binds it themselves still wins.
  const seededShortcuts = computed(() => resolveSettingsDefaults(rpc.connectionMeta.configs).commandShortcuts ?? {})

  const paletteOpen = ref(false)
  // See `CommandsContext.paletteScopeId` for the contract; the palette owns
  // clearing it.
  const paletteScopeId = ref<string | null>(null)
  const isDockPopupOpen = useIsDockPopupOpen()

  const getWhenContext = (): WhenContext => {
    if (whenContextProvider)
      return whenContextProvider()
    return {
      clientType,
      dockOpen: false,
      paletteOpen: paletteOpen.value,
      dockSelectedId: '',
      popupOpen: isDockPopupOpen.value,
    }
  }

  // Merged commands
  const commands = computed<DevframeCommandEntry[]>(() => [
    ...serverCommands.value,
    ...Array.from(clientCommands.values()),
  ].map(command => localizeCommand(command)))

  const paletteCommands = computed<DevframeCommandEntry[]>(() => {
    const ctx = getWhenContext()
    const available = filterCommandsByWhen(commands.value, ctx)
    return available.filter(cmd => cmd.showInPalette !== false)
  })

  function register(cmd: DevframeClientCommand | DevframeClientCommand[]): () => void {
    const cmds = Array.isArray(cmd)
      ? cmd
      : [cmd]
    for (const c of cmds) {
      clientCommands.set(c.id, c)
    }
    return () => {
      for (const c of cmds) {
        clientCommands.delete(c.id)
      }
    }
  }

  function openPalette(atCommandId?: string): void {
    paletteScopeId.value = atCommandId ?? null
    paletteOpen.value = true
  }

  async function execute(id: string, ...args: any[]): Promise<unknown> {
    const cmd = findCommandDeep(commands.value, id)
    if (!cmd) {
      throw new Error(`Command "${id}" not found`)
    }

    // Check command-level when clause
    if (cmd.when) {
      const ctx = getWhenContext()
      if (!evaluateWhen(cmd.when, ctx)) {
        throw new Error(`Command "${id}" is not available in the current context`)
      }
    }

    if (cmd.source === 'server') {
      return rpc.call('hub:commands:execute', id, ...args)
    }

    // Client command
    if (cmd.action) {
      return cmd.action(...args)
    }

    throw new Error(`Command "${id}" has no action`)
  }

  function getKeybindings(id: string): DevframeCommandKeybinding[] {
    const cmd = findCommandDeep(commands.value, id)
    if (cmd?.allowShortcuts === false)
      return []

    const overrides = shortcutOverrides.value[id]
    if (overrides !== undefined)
      return overrides

    const seeded = seededShortcuts.value[id]
    if (seeded !== undefined)
      return seeded

    return cmd?.keybindings ?? []
  }

  const handleShortcut = createShortcutHandler(getWhenContext, commands, getKeybindings, execute)

  // Keyboard shortcut listener
  if (typeof window !== 'undefined') {
    setupShortcutListener(handleShortcut)
  }

  const commandsContext: CommandsContext = reactive({
    commands,
    paletteCommands,
    register,
    execute,
    getKeybindings,
    settings: markRaw(settingsState),
    paletteOpen,
    paletteScopeId,
    openPalette,
  })

  shortcutHandlerByContext.set(toRaw(commandsContext), handleShortcut)
  commandsContextByRpc.set(rpc, commandsContext)
  return commandsContext
}

// --- Shortcut system ---

function isEditableTarget(event: KeyboardEvent): boolean {
  const path = typeof event.composedPath === 'function'
    ? event.composedPath()
    : [event.target]
  return path.some((target) => {
    if (!target || typeof target !== 'object')
      return false
    const el = target as Partial<HTMLElement>
    if (el.isContentEditable)
      return true
    const tag = typeof el.tagName === 'string'
      ? el.tagName.toUpperCase()
      : ''
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
  })
}

/**
 * Forward unhandled bubble-phase keydowns from a same-origin iframe document
 * to the hub's shortcut handler, leaving editable controls and iframe-handled
 * keys (e.g. `preventDefault()` from Terminals or editors) untouched.
 */
export function handleIframeShortcut(event: KeyboardEvent, commands: CommandsContext): void {
  if (event.defaultPrevented || event.isComposing || isEditableTarget(event))
    return
  shortcutHandlerByContext.get(toRaw(commands))?.(event)
}

function createShortcutHandler(
  getWhenContext: () => WhenContext,
  commands: { value: DevframeCommandEntry[] },
  getKeybindings: (id: string) => DevframeCommandKeybinding[],
  execute: (id: string, ...args: any[]) => Promise<unknown>,
) {
  return (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing)
      return

    // Let the shortcut editor record keys without executing their commands.
    // composedPath reaches the input through shadow DOM; structural checks also
    // work for elements belonging to the popup window's realm.
    const path = typeof e.composedPath === 'function'
      ? e.composedPath()
      : []
    if (path.some(target => (target as Element).classList?.contains('shortcut-key-input')))
      return
    // An open dock context menu owns its keys (Escape closes the menu, not
    // the panel; arrows move between items).
    if (path.some(target => (target as Element).classList?.contains('devframes-dock-menu')))
      return
    // Open ui-sdk popovers (Select, Confirm, shortcut editor) own Escape so
    // dismissing the popup does not also close the dock panel behind it.
    if (e.key === 'Escape' && path.some(target => (target as Element).hasAttribute?.('popover') && (target as Element).hasAttribute?.('data-open')))
      return

    const pressed = normalizeKeyEvent(e)
    if (!pressed || pressed === 'Mod' || pressed === 'Shift' || pressed === 'Alt')
      return

    const whenCtx = getWhenContext()
    const allBindings = collectAllKeybindings(commands, getKeybindings)

    for (const { id, keybinding } of allBindings) {
      if (keybinding.key !== pressed)
        continue
      // Check command-level when clause
      const cmd = findCommandDeep(commands.value, id)
      if (cmd?.when && !evaluateWhen(cmd.when, whenCtx))
        continue

      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat)
        execute(id).catch(console.error)
      return
    }
  }
}

function setupShortcutListener(handler: (e: KeyboardEvent) => void) {
  // Attach to the host window. This covers embedded (shadow DOM) mode and the
  // host page while a popup is open.
  window.addEventListener('keydown', handler, { capture: true })

  watch(useDockPopupWindow(), (popup, _, onCleanup) => {
    if (!popup)
      return
    popup.addEventListener('keydown', handler, { capture: true })
    onCleanup(() => popup.removeEventListener('keydown', handler, { capture: true }))
  })
}
