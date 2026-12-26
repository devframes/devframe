import type { DevframeDocksUserSettings, DevframeServerCommandEntry } from '@devframes/hub'
import type { DevframeRpcClient } from '@devframes/hub/client'
import type { SharedState } from 'devframe/utils/shared-state'
import type { DocksUserSettingsDefaults } from '../../types'
import { DEFAULT_STATE_USER_SETTINGS, HUB_EVENTS } from '@devframes/hub/constants'
import { createSharedState } from 'devframe/utils/shared-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { createCommandsContext, handleIframeShortcut } from './commands'
import { isMac } from './keybindings'
import { useDockPopupWindow } from './popup'

vi.mock('./popup', () => ({
  useDockPopupWindow: vi.fn(() => shallowRef(null)),
  useIsDockPopupOpen: () => shallowRef(false),
}))

afterEach(() => vi.unstubAllGlobals())

it.each(['standalone', 'shadow-root', 'popup'] as const)('leaves recording keystrokes untouched in %s and resumes shortcuts outside the recorder', async (mode) => {
  const listeners = new Map<string, (event: KeyboardEvent) => void>()
  const host = {
    addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
  }
  vi.stubGlobal('window', host)
  const popup = shallowRef<Window | null>(null)
  vi.mocked(useDockPopupWindow).mockReturnValue(popup)
  const scope = effectScope()
  try {
    // eslint-disable-next-line slop/no-chained-type-assertions -- only sharedState and the connection meta are read by this command context fixture.
    const rpc = {
      sharedState: {
        get: async () => createSharedState({ initialValue: [] }),
      },
      connectionMeta: { configs: {} },
    } as unknown as DevframeRpcClient
    const settings = createSharedState<DevframeDocksUserSettings>({
      initialValue: {
        docksHidden: [],
        docksCategoriesHidden: [],
        docksPinned: [],
        docksCustomOrder: {},
        commandShortcuts: {},
      },
    })
    const context = await scope.run(() => createCommandsContext('standalone', rpc, settings))!
    const action = vi.fn()
    context.register({
      id: 'test:palette',
      source: 'client',
      title: 'Palette',
      keybindings: [
        { key: 'Mod+K' },
      ],
      action,
    })
    if (mode === 'popup') {
      // eslint-disable-next-line slop/no-chained-type-assertions -- the popup fixture only needs the listener registration surface.
      popup.value = host as unknown as Window
      await nextTick()
    }
    const recorder = Object.assign(new EventTarget(), {
      classList: {
        contains: (name: string) => name === 'shortcut-key-input',
      },
    })
    const outside = Object.assign(new EventTarget(), {
      classList: {
        contains: () => false,
      },
    })
    // eslint-disable-next-line slop/no-chained-type-assertions -- Node has no KeyboardEvent; this fixture supplies the fields the shortcut listener reads.
    const event = Object.assign(new Event('keydown'), {
      key: 'k',
      metaKey: isMac,
      ctrlKey: !isMac,
      composedPath: () => [recorder, outside],
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }) as unknown as KeyboardEvent
    Object.defineProperty(event, 'target', {
      value: mode === 'shadow-root'
        ? outside
        : recorder,
    })
    const handler = listeners.get('keydown')!
    handler(event)
    expect(action).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(event.stopPropagation).not.toHaveBeenCalled()

    event.composedPath = () => [outside]
    handler(event)
    expect(action).toHaveBeenCalledOnce()
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(event.stopPropagation).toHaveBeenCalledOnce()
  }
  finally {
    scope.stop()
  }
})

describe('command shortcut eligibility', () => {
  it('ignores saved and default bindings while preserving explicit calls and palette shortcuts', async () => {
    const command = {
      id: 'tool:open-file',
      title: 'Open File',
      source: 'server',
      showInPalette: false,
      allowShortcuts: false,
      keybindings: [
        { key: 'Alt+E' },
      ],
    } satisfies DevframeServerCommandEntry
    const serverState = createSharedState<DevframeServerCommandEntry[]>({
      initialValue: [command],
    })
    const settings = createSharedState({
      initialValue: {
        ...DEFAULT_STATE_USER_SETTINGS(),
        commandShortcuts: {
          [command.id]: [
            { key: 'Alt+Y' },
          ],
        },
      },
    })
    const call = vi.fn()
    // eslint-disable-next-line slop/no-chained-type-assertions -- the command context only needs these two RPC APIs and the connection meta.
    const rpc = {
      sharedState: {
        get: async () => serverState,
      },
      call,
      connectionMeta: { configs: {} },
    } as unknown as DevframeRpcClient
    const window = new EventTarget()
    vi.stubGlobal('window', window)
    const context = await createCommandsContext('embedded', rpc, settings)
    const openPalette = vi.fn()
    context.register({
      id: 'tool:palette',
      title: 'Toggle Palette',
      source: 'client',
      showInPalette: false,
      keybindings: [
        { key: 'Alt+K' },
      ],
      action: openPalette,
    })

    const press = (key: string) => window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), {
      key,
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
    }))

    const unhandled = press('y')
    expect(call).not.toHaveBeenCalled()
    expect(unhandled).toBe(true)
    expect(context.getKeybindings(command.id)).toEqual([])
    settings.mutate((state) => {
      delete state.commandShortcuts[command.id]
    })
    expect(press('e')).toBe(true)
    expect(call).not.toHaveBeenCalled()

    press('k')
    expect(openPalette).toHaveBeenCalledOnce()
    await context.execute(command.id, 'src/main.ts')
    expect(call).toHaveBeenCalledExactlyOnceWith(HUB_EVENTS.rpc.commandsExecute, command.id, 'src/main.ts')
  })
})

describe('same-origin iframe shortcut forwarding', () => {
  async function setup() {
    const window = new EventTarget()
    vi.stubGlobal('window', window)
    // eslint-disable-next-line slop/no-chained-type-assertions -- only sharedState and connectionMeta are read while creating the command context fixture.
    const rpc = {
      sharedState: {
        get: async () => createSharedState({ initialValue: [] }),
      },
      connectionMeta: { configs: {} },
    } as unknown as DevframeRpcClient
    const settings = createSharedState<DevframeDocksUserSettings>({
      initialValue: DEFAULT_STATE_USER_SETTINGS(),
    })
    const context = await createCommandsContext('standalone', rpc, settings)
    const action = vi.fn()
    context.register({
      id: 'test:palette',
      source: 'client',
      title: 'Palette',
      keybindings: [
        { key: 'Mod+K' },
      ],
      action,
    })
    return { context, action, settings, window }
  }

  function createKeyEvent(options: {
    target?: object
    path?: object[]
    defaultPrevented?: boolean
    isComposing?: boolean
    repeat?: boolean
  } = {}) {
    const target = options.target ?? { tagName: 'BODY' }
    const path = options.path ?? [target]
    // eslint-disable-next-line slop/no-chained-type-assertions -- Node has no KeyboardEvent; this fixture supplies the fields the shortcut handler reads.
    const event = Object.assign(new Event('keydown', { cancelable: true }), {
      key: 'k',
      metaKey: isMac,
      ctrlKey: !isMac,
      altKey: false,
      shiftKey: false,
      isComposing: options.isComposing ?? false,
      repeat: options.repeat ?? false,
      composedPath: () => path,
      stopPropagation: vi.fn(),
    }) as unknown as KeyboardEvent
    Object.defineProperty(event, 'target', { value: target })
    if (options.defaultPrevented)
      event.preventDefault()
    return event
  }

  it('forwards unhandled shortcuts from non-editable iframe targets', async () => {
    const { context, action } = await setup()
    const event = createKeyEvent({
      target: { tagName: 'DIV' },
    })
    handleIframeShortcut(event, context)
    expect(action).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
    expect(event.stopPropagation).toHaveBeenCalledOnce()
  })

  it.each([
    [
      'INPUT',
      { tagName: 'INPUT' },
    ],
    [
      'TEXTAREA',
      { tagName: 'TEXTAREA' },
    ],
    [
      'SELECT',
      { tagName: 'SELECT' },
    ],
    [
      'contenteditable',
      { tagName: 'DIV', isContentEditable: true },
    ],
  ])('leaves shortcuts untouched when focus is inside %s', async (_, target) => {
    const { context, action } = await setup()
    const event = createKeyEvent({
      target,
      path: [
        target,
        { tagName: 'BODY' },
      ],
    })
    handleIframeShortcut(event, context)
    expect(action).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('skips events already handled by the iframe or during IME composition', async () => {
    const { context, action } = await setup()
    handleIframeShortcut(createKeyEvent({ defaultPrevented: true }), context)
    handleIframeShortcut(createKeyEvent({ isComposing: true }), context)
    expect(action).not.toHaveBeenCalled()
  })

  it('consumes repeated shortcut keydowns without re-executing the command', async () => {
    const { context, action } = await setup()
    handleIframeShortcut(createKeyEvent({ repeat: false }), context)
    const repeat = createKeyEvent({ repeat: true })
    handleIframeShortcut(repeat, context)
    expect(action).toHaveBeenCalledOnce()
    expect(repeat.defaultPrevented).toBe(true)
    expect(repeat.stopPropagation).toHaveBeenCalledOnce()
  })

  it('leaves Escape to open ui-sdk popovers instead of triggering panel-close shortcuts', async () => {
    const { context } = await setup()
    const closePanel = vi.fn()
    context.register({
      id: 'test:close-panel',
      source: 'client',
      title: 'Close',
      keybindings: [
        { key: 'Escape' },
      ],
      action: closePanel,
    })
    const openPopover = {
      tagName: 'DIV',
      hasAttribute: (name: string) => name === 'popover' || name === 'data-open',
    }
    // eslint-disable-next-line slop/no-chained-type-assertions -- Node has no KeyboardEvent; this fixture supplies the fields the shortcut handler reads.
    const esc = Object.assign(new Event('keydown', { cancelable: true }), {
      key: 'Escape',
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      isComposing: false,
      repeat: false,
      composedPath: () => [
        openPopover,
        { tagName: 'BODY' },
      ],
      stopPropagation: vi.fn(),
    }) as unknown as KeyboardEvent
    Object.defineProperty(esc, 'target', { value: openPopover })
    handleIframeShortcut(esc, context)
    expect(closePanel).not.toHaveBeenCalled()
    expect(esc.defaultPrevented).toBe(false)
  })
})

describe('keybindings seeded by the host', () => {
  /** An RPC fixture that answers with no server commands and carries the host's `ui` config. */
  function createRpc(settingsDefaults?: DocksUserSettingsDefaults): DevframeRpcClient {
    // eslint-disable-next-line slop/no-chained-type-assertions -- only shared state and the connection meta are read while the context boots.
    return {
      sharedState: {
        get: async () => createSharedState({ initialValue: [] }),
      },
      connectionMeta: {
        configs: settingsDefaults
          ? {
              ui: { settingsDefaults },
            }
          : {},
      },
    } as unknown as DevframeRpcClient
  }

  function createSettings(): SharedState<DevframeDocksUserSettings> {
    return createSharedState<DevframeDocksUserSettings>({
      initialValue: DEFAULT_STATE_USER_SETTINGS(),
    })
  }

  it('binds a command to the host default when the user has no override', async () => {
    expect.assertions(1)

    const settings = createSettings()
    const context = await createCommandsContext(
      'standalone',
      createRpc({
        commandShortcuts: {
          'test:seeded': [
            { key: 'Mod+J' },
          ],
        },
      }),
      settings,
    )
    context.register({
      id: 'test:seeded',
      source: 'client',
      title: 'Seeded',
      keybindings: [
        { key: 'Mod+K' },
      ],
      action: () => {},
    })

    expect(context.getKeybindings('test:seeded')).toEqual([
      { key: 'Mod+J' },
    ])
  })

  it('lets a user override win over the host default', async () => {
    expect.assertions(1)

    const settings = createSettings()
    const context = await createCommandsContext(
      'standalone',
      createRpc({
        commandShortcuts: {
          'test:seeded': [
            { key: 'Mod+J' },
          ],
        },
      }),
      settings,
    )
    context.register({
      id: 'test:seeded',
      source: 'client',
      title: 'Seeded',
      keybindings: [
        { key: 'Mod+K' },
      ],
      action: () => {},
    })
    settings.mutate((state) => {
      state.commandShortcuts['test:seeded'] = []
    })

    expect(context.getKeybindings('test:seeded')).toEqual([])
  })

  it('keeps the declared keybinding when the host seeds nothing', async () => {
    expect.assertions(1)

    const settings = createSettings()
    const context = await createCommandsContext('standalone', createRpc(), settings)
    context.register({
      id: 'test:declared',
      source: 'client',
      title: 'Declared',
      keybindings: [
        { key: 'Mod+K' },
      ],
      action: () => {},
    })

    expect(context.getKeybindings('test:declared')).toEqual([
      { key: 'Mod+K' },
    ])
  })
})
