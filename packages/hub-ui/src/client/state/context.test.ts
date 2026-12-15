import type { DevframeDockEntry, DevframeDockPanelState } from '@devframes/hub'
import type { DevframeRpcClient, DockSessionStorage } from '@devframes/hub/client'
import type { SharedState } from 'devframe/utils/shared-state'
import { HUB_EVENTS } from '@devframes/hub/constants'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createEventEmitter } from 'devframe/utils/events'
import { createSharedState } from 'devframe/utils/shared-state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'
import { createDocksContext } from './context'
import { executeSetupScript } from './setup-script'

vi.mock('./setup-script', async importOriginal => ({
  ...await importOriginal<typeof import('./setup-script')>(),
  executeSetupScript: vi.fn(async () => {}),
}))

const gitEntry = {
  id: 'git',
  type: 'custom-render',
  title: 'Git',
  icon: 'ph:git-branch-duotone',
  renderer: { importFrom: '/git-client.js' },
} satisfies DevframeDockEntry

interface StubSharedState<Value extends object> extends SharedState<Value> {
  push: (value: Value) => void
}

function createStubSharedState<Value extends object>(initialValue: Value): StubSharedState<Value> {
  const state = createSharedState({ initialValue }) as StubSharedState<Value>
  state.push = value => state.mutate(() => value)
  return state
}

function createStubRpc() {
  let isTrusted = false
  const events = createEventEmitter<any>()
  const sharedStates = new Map<string, StubSharedState<any>>()
  // eslint-disable-next-line slop/no-chained-type-assertions -- test double implements only the RPC surface createDocksContext exercises; the full client has many more members.
  const rpc = {
    get isTrusted() {
      return isTrusted
    },
    status: 'connected',
    connectionError: null,
    connectionMeta: { backend: 'live', configs: {} },
    connection: {},
    events,
    sharedState: {
      async get(key: string, options?: { initialValue?: object }) {
        if (!sharedStates.has(key))
          sharedStates.set(key, createStubSharedState(options?.initialValue ?? {}))
        return sharedStates.get(key)!
      },
    },
    client: {
      register: vi.fn(),
    },
    call: vi.fn(),
  } as unknown as DevframeRpcClient

  return {
    rpc,
    sharedStates,
    trust() {
      isTrusted = true
      events.emit(DEVFRAME_EVENTS.client.isTrustedUpdated, true)
    },
  }
}

async function flushRestore(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}

describe('createDocksContext', () => {
  it('exposes restored panel state and emits selected, hidden, and closed changes', async () => {
    expect.assertions(9)

    const { rpc, sharedStates, trust } = createStubRpc()
    const panelVisible = ref(false)
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'git',
      selectedDockRoute: null,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session, panelVisible)
    const panelStates: DevframeDockPanelState[] = []
    context.panel.events.on(
      HUB_EVENTS.client.docksPanelStateChanged,
      panelState => panelStates.push(panelState),
    )

    panelVisible.value = true
    await nextTick()
    expect(panelStates).toEqual([
      { state: 'open', selectedDockId: 'git' },
    ])
    panelVisible.value = false
    await nextTick()
    panelStates.length = 0

    trust()
    sharedStates.get('devframe:docks')!.push([gitEntry])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()
    expect(context.panel.state).toEqual({ state: 'hidden', selectedDockId: 'git' })
    expect(panelStates).toEqual([])

    panelVisible.value = true
    await nextTick()
    expect(panelStates.at(-1)).toEqual({ state: 'open', selectedDockId: 'git' })

    session.value.selectedDockId = '~settings'
    await nextTick()
    expect(panelStates.at(-1)).toEqual({ state: 'open', selectedDockId: '~settings' })

    panelVisible.value = false
    await nextTick()
    expect(panelStates.at(-1)).toEqual({ state: 'hidden', selectedDockId: '~settings' })

    session.value.open = false
    session.value.selectedDockId = null
    await nextTick()
    expect(panelStates.at(-1)).toEqual({ state: 'hidden' })

    panelVisible.value = true
    await nextTick()
    expect(panelStates.at(-1)).toEqual({ state: 'closed' })

    panelVisible.value = true
    session.value.open = false
    await nextTick()
    expect(panelStates).toHaveLength(5)
  })

  it('mounts a restored dock once after all initial server state arrives', async () => {
    expect.assertions(8)

    const { rpc, sharedStates, trust } = createStubRpc()
    const executeSetupScriptMock = vi.mocked(executeSetupScript)
    executeSetupScriptMock.mockClear()
    let setupPanelState: DevframeDockPanelState | undefined
    executeSetupScriptMock.mockImplementationOnce(async (_dockEntry, scriptContext) => {
      setupPanelState = scriptContext.panel.state
    })
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'git',
      selectedDockRoute: null,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)

    /** Mirrors the authorization gate temporarily closing the panel on reload. */
    session.value.open = false
    trust()

    expect(session.value.open).toBe(false)

    sharedStates.get('devframe:docks')!.push([gitEntry])
    await flushRestore()

    expect(context.docks.selected).toBeNull()
    expect(session.value.open).toBe(false)
    expect(executeSetupScriptMock).not.toHaveBeenCalled()

    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()

    expect(context.docks.selected?.id).toBe('git')
    expect(session.value.open).toBe(true)
    expect(setupPanelState).toEqual({ state: 'open', selectedDockId: 'git' })
    expect(executeSetupScriptMock).toHaveBeenCalledOnce()
  })

  it('keeps navigation performed before the initial server registry arrives', async () => {
    expect.assertions(2)

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'git',
      selectedDockRoute: null,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)

    session.value.open = false
    trust()
    await context.docks.switchEntry('~settings')

    sharedStates.get('devframe:docks')!.push([gitEntry])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()

    expect(context.docks.selected?.id).toBe('~settings')
    expect(session.value.open).toBe(true)
  })

  it('reopens a group\'s last-opened member ahead of defaultChildId', async () => {
    expect.assertions(4)

    const { rpc, sharedStates, trust } = createStubRpc()
    // No `groupLastChildIds` seed, mirroring a session store persisted before
    // the field existed.
    const session = ref<DockSessionStorage>({
      open: false,
      selectedDockId: null,
      selectedDockRoute: null,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)

    trust()
    sharedStates.get('devframe:docks')!.push([
      {
        id: 'nuxt',
        type: 'group',
        title: 'Nuxt',
        icon: 'ph:cube-duotone',
        defaultChildId: 'nuxt:overview',
      },
      {
        id: 'nuxt:overview',
        type: 'iframe',
        url: '/',
        title: 'Overview',
        icon: 'ph:cube-duotone',
        groupId: 'nuxt',
      },
      {
        id: 'nuxt:modules',
        type: 'iframe',
        url: '/',
        title: 'Modules',
        icon: 'ph:cube-duotone',
        groupId: 'nuxt',
      },
    ] satisfies DevframeDockEntry[])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()

    // Without memory the group activation resolves to `defaultChildId`.
    await context.docks.switchEntry('nuxt')
    expect(context.docks.selected?.id).toBe('nuxt:overview')

    // Opening another member records it as the group's last-opened child.
    await context.docks.switchEntry('nuxt:modules')
    expect(session.value.groupLastChildIds).toEqual({ nuxt: 'nuxt:modules' })

    // Closing and re-activating the group reopens the remembered member.
    await context.docks.switchEntry(null)
    expect(context.docks.selected).toBeNull()
    await context.docks.switchEntry('nuxt')
    expect(context.docks.selected?.id).toBe('nuxt:modules')
  })

  it('loads a group\'s defaultChildId before navigating to the last-opened member', async () => {
    expect.hasAssertions()

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'nuxt:modules',
      selectedDockRoute: null,
      groupLastChildIds: { nuxt: 'nuxt:modules' },
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)
    const opened: string[] = []
    watch(() => session.value.selectedDockId, (id) => {
      if (id)
        opened.push(id)
    }, { flush: 'sync' })

    trust()
    sharedStates.get('devframe:docks')!.push([
      {
        id: 'nuxt',
        type: 'group',
        title: 'Nuxt',
        icon: 'ph:cube-duotone',
        defaultChildId: 'nuxt:overview',
      },
      {
        id: 'nuxt:overview',
        type: 'iframe',
        url: '/',
        title: 'Overview',
        icon: 'ph:cube-duotone',
        groupId: 'nuxt',
      },
      {
        id: 'nuxt:modules',
        type: 'iframe',
        url: '/',
        title: 'Modules',
        icon: 'ph:cube-duotone',
        groupId: 'nuxt',
      },
    ] satisfies DevframeDockEntry[])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()
    // The default member loads first, which takes a few more ticks.
    await vi.waitFor(() => expect(opened).toEqual(['nuxt:overview', 'nuxt:modules']))

    expect(opened).toEqual(['nuxt:overview', 'nuxt:modules'])
    expect(context.docks.selected?.id).toBe('nuxt:modules')
    expect(session.value.groupLastChildIds).toEqual({ nuxt: 'nuxt:modules' })
  })

  it('does not remember a grouped action as the group\'s last-opened member', async () => {
    expect.assertions(1)

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: false,
      selectedDockId: null,
      selectedDockRoute: null,
      groupLastChildIds: {},
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)

    trust()
    sharedStates.get('devframe:docks')!.push([
      {
        id: 'tools',
        type: 'group',
        title: 'Tools',
        icon: 'ph:wrench-duotone',
      },
      {
        id: 'tools:run',
        type: 'action',
        action: { importFrom: '/action.js' },
        title: 'Run',
        icon: 'ph:play-duotone',
        groupId: 'tools',
      },
    ] satisfies DevframeDockEntry[])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()

    await context.docks.switchEntry('tools:run')

    expect(session.value.groupLastChildIds).toEqual({})
  })

  it('keeps a dock closed when the user closes it before initialization finishes', async () => {
    expect.assertions(2)

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'git',
      selectedDockRoute: null,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)

    trust()
    await context.docks.switchEntry(null)
    sharedStates.get('devframe:docks')!.push([gitEntry])
    sharedStates.get('devframe:dock-renderers')!.push({})
    await flushRestore()

    expect(context.docks.selected).toBeNull()
    expect(session.value.open).toBe(false)
  })
})

const groupEntries = [
  {
    id: 'tools',
    type: 'group',
    title: 'Tools',
    icon: 'ph:wrench-duotone',
  },
  {
    id: 'tools:a',
    type: 'iframe',
    title: 'A',
    icon: 'ph:file-duotone',
    url: '/a',
    groupId: 'tools',
  },
  {
    id: 'tools:b',
    type: 'iframe',
    title: 'B',
    icon: 'ph:file-duotone',
    url: '/b',
    groupId: 'tools',
    category: 'app',
  },
  {
    id: 'solo',
    type: 'group',
    title: 'Solo',
    icon: 'ph:circle-duotone',
  },
  {
    id: 'solo:only',
    type: 'iframe',
    title: 'Only',
    icon: 'ph:file-duotone',
    url: '/only',
    groupId: 'solo',
  },
  {
    id: 'defaulted',
    type: 'group',
    title: 'Defaulted',
    icon: 'ph:star-duotone',
    defaultChildId: 'defaulted:second',
  },
  {
    id: 'defaulted:first',
    type: 'iframe',
    title: 'First',
    icon: 'ph:file-duotone',
    url: '/first',
    groupId: 'defaulted',
  },
  {
    id: 'defaulted:second',
    type: 'iframe',
    title: 'Second',
    icon: 'ph:file-duotone',
    url: '/second',
    groupId: 'defaulted',
  },
  {
    id: 'empty',
    type: 'group',
    title: 'Empty',
    icon: 'ph:prohibit-duotone',
  },
] satisfies DevframeDockEntry[]

async function createGroupedContext() {
  const { rpc, sharedStates, trust } = createStubRpc()
  const context = await createDocksContext('embedded', rpc, undefined, ref<DockSessionStorage>({
    open: false,
    selectedDockId: null,
    selectedDockRoute: null,
  }))

  trust()
  sharedStates.get('devframe:docks')!.push(groupEntries)
  sharedStates.get('devframe:dock-renderers')!.push({})
  await flushRestore()

  return context
}

/**
 * Activating a group by id, what a keyboard shortcut and a palette pick both
 * do, must never invent a member for the user.
 */
describe('dock group command activation', () => {
  it('opens the palette scoped to the group when no member is an obvious target', async () => {
    expect.assertions(3)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:tools')

    expect(context.commands.paletteOpen).toBe(true)
    expect(context.commands.paletteScopeId).toBe('devframes:docks:tools')
    // No member was picked on the user's behalf.
    expect(context.docks.selected).toBeNull()
  })

  it('closes that palette again on a second activation while it stays scoped', async () => {
    expect.assertions(1)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:tools')
    await context.commands.execute('devframes:docks:tools')

    expect(context.commands.paletteOpen).toBe(false)
  })

  it('re-scopes instead of closing once the palette has stepped back to the root', async () => {
    expect.assertions(2)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:tools')
    // What the palette does when Escape or Backspace pops the last crumb: the
    // list is still open, but no longer showing the group.
    context.commands.paletteScopeId = null
    await context.commands.execute('devframes:docks:tools')

    expect(context.commands.paletteOpen).toBe(true)
    expect(context.commands.paletteScopeId).toBe('devframes:docks:tools')
  })

  it('re-scopes after the palette steps back to the Docks parent', async () => {
    expect.assertions(2)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:tools')
    // The palette keeps its scope aligned with the breadcrumb whose children
    // are currently visible.
    context.commands.paletteScopeId = 'devframes:docks'
    await context.commands.execute('devframes:docks:tools')

    expect(context.commands.paletteOpen).toBe(true)
    expect(context.commands.paletteScopeId).toBe('devframes:docks:tools')
  })

  it('opens the sole visible member directly instead of a one-item palette', async () => {
    expect.assertions(2)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:solo')

    expect(context.docks.selected?.id).toBe('solo:only')
    expect(context.commands.paletteOpen).toBe(false)
  })

  it('honors `defaultChildId` over both the palette and member order', async () => {
    expect.assertions(2)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:defaulted')

    expect(context.docks.selected?.id).toBe('defaulted:second')
    expect(context.commands.paletteOpen).toBe(false)
  })

  it('reopens the last-opened member ahead of `defaultChildId`', async () => {
    expect.assertions(2)

    const context = await createGroupedContext()
    await context.docks.switchEntry('defaulted:first')
    await context.docks.switchEntry(null)
    await nextTick()
    await context.commands.execute('devframes:docks:defaulted')

    expect(context.docks.selected?.id).toBe('defaulted:first')
    expect(context.commands.paletteOpen).toBe(false)
  })

  it('registers no command for a group with nothing to activate', async () => {
    expect.assertions(1)

    const context = await createGroupedContext()

    await expect(context.commands.execute('devframes:docks:empty')).rejects.toThrow(/not found/)
  })

  it('executes a group member command nested below its group', async () => {
    expect.assertions(1)

    const context = await createGroupedContext()
    await context.commands.execute('devframes:docks:tools:b')

    expect(context.docks.selected?.id).toBe('tools:b')
  })

  it('hangs members directly off their group even when sub-categories differ', async () => {
    expect.assertions(1)

    const context = await createGroupedContext()
    const docks = context.commands.commands.find(c => c.id === 'devframes:docks')
    const tools = docks?.children?.find(c => c.id === 'devframes:docks:tools')

    // `tools:a` (default) and `tools:b` (app) land in different in-group
    // sub-categories. The dock rail draws a divider between them; the command
    // tree keeps them siblings, so reaching one is a single step rather than
    // picking an inert category row first.
    expect(tools?.children?.map(c => c.id)).toEqual([
      'devframes:docks:tools:a',
      'devframes:docks:tools:b',
    ])
  })
})

describe('dock route persistence', () => {
  const iframeEntries = [
    {
      id: 'vite',
      type: 'iframe',
      title: 'Vite',
      icon: 'ph:lightning',
      url: '/__devtools-vite/',
    },
    {
      id: 'vite-task',
      type: 'iframe',
      title: 'Vite Task',
      icon: 'ph:list',
      url: '/__devtools-vite-task/',
    },
  ] satisfies DevframeDockEntry[]

  beforeEach(() => {
    vi.stubGlobal('location', new URL('http://localhost:5197/'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('resolves a hub iframe against its serving origin and restores its saved route', async () => {
    const { rpc, sharedStates, trust } = createStubRpc()
    rpc.connection.metaBaseUrl = 'https://hub.example/tools/__connection.json'
    const files = {
      id: 'files',
      type: 'iframe',
      title: 'Files',
      icon: 'ph:folder',
      url: '/files/',
    } as const
    const route = 'https://hub.example/files/tree?sort=name#readme'
    const session = ref<DockSessionStorage>({ open: true, selectedDockId: files.id, selectedDockRoute: route })
    const context = await createDocksContext('embedded', rpc, undefined, session)
    trust()
    sharedStates.get(HUB_EVENTS.sharedState.docks)!.push([
      files,
      { ...files, id: 'nested', url: './panel/' },
      { ...files, id: 'sibling', url: '../other/' },
      { ...files, id: 'report', url: 'reports/panel' },
    ])
    sharedStates.get(HUB_EVENTS.sharedState.dockRenderers)!.push({})
    await flushRestore()

    expect(context.docks.selected).toMatchObject({ url: 'https://hub.example/files/' })
    expect(context.panel.consumeBootRoute?.(files.id)).toBe(route)
    expect(context.docks.entries.find(entry => entry.id === 'nested')).toMatchObject({ url: 'https://hub.example/tools/panel/' })
    expect(context.docks.entries.find(entry => entry.id === 'sibling')).toMatchObject({ url: 'https://hub.example/other/' })
    expect(context.docks.entries.find(entry => entry.id === 'report')).toMatchObject({ url: 'reports/panel' })
    context.docks.register({ ...files, url: '/local/' }, true)
    expect(context.docks.selected).toMatchObject({ url: '/local/' })
  })

  it('keeps relative iframe urls when embedded on the same origin or without a page location', async () => {
    const { rpc, sharedStates, trust } = createStubRpc()
    rpc.connection.metaBaseUrl = '/tools/__connection.json'
    vi.unstubAllGlobals()
    const context = await createDocksContext('embedded', rpc)
    trust()
    sharedStates.get(HUB_EVENTS.sharedState.docks)!.push(iframeEntries)
    sharedStates.get(HUB_EVENTS.sharedState.dockRenderers)!.push({})
    await flushRestore()

    expect(context.docks.entries.find(entry => entry.id === 'vite')).toMatchObject({ url: '/__devtools-vite/' })
  })

  it('clears the old route before publishing a different dock selection', async () => {
    expect.assertions(2)

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'vite',
      selectedDockRoute: 'http://localhost:5197/__devtools-vite/home',
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)
    trust()
    sharedStates.get(HUB_EVENTS.sharedState.docks)!.push(iframeEntries)
    sharedStates.get(HUB_EVENTS.sharedState.dockRenderers)!.push({})
    await flushRestore()

    const snapshots: DockSessionStorage[] = []
    const stop = watch(() => session.value.selectedDockId, () => {
      snapshots.push({ ...session.value })
    }, { flush: 'sync' })
    await context.docks.switchEntry('vite-task')
    stop()

    expect(snapshots).toEqual([
      expect.objectContaining({
        selectedDockId: 'vite-task',
        selectedDockRoute: null,
      }),
    ])
    expect(session.value.selectedDockRoute).toBeNull()
  })

  it.each([
    ['http://localhost:5197/__devtools-vite/home', true],
    ['/__devtools-vite/home?tab=plugins#details', true],
    ['/__devtools-vite/', true],
    ['/__devtools-vite', true],
    ['/__devtools-vite-task/', false],
    ['http://localhost:5198/__devtools-vite/home', false],
    ['https://localhost:5197/__devtools-vite/home', false],
    ['http://[invalid', false],
  ])('restores %s only within the selected dock URL', async (route, valid) => {
    expect.assertions(3)

    const { rpc, sharedStates, trust } = createStubRpc()
    const session = ref<DockSessionStorage>({
      open: true,
      selectedDockId: 'vite',
      selectedDockRoute: route,
    })
    const context = await createDocksContext('embedded', rpc, undefined, session)
    trust()
    sharedStates.get(HUB_EVENTS.sharedState.docks)!.push(iframeEntries)
    sharedStates.get(HUB_EVENTS.sharedState.dockRenderers)!.push({})
    await flushRestore()

    expect(context.panel.consumeBootRoute?.('vite-task')).toBeNull()
    expect(context.panel.consumeBootRoute?.('vite')).toBe(valid ? route : null)
    expect(context.panel.consumeBootRoute?.('vite')).toBeNull()
  })
})
