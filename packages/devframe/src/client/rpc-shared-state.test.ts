import { createEventEmitter } from 'devframe/utils/events'
import { describe, expect, it, vi } from 'vitest'
import { DEVFRAME_EVENTS } from '../events'
import { createRpcSharedStateClientHost } from './rpc-shared-state'

function makeFakeRpc() {
  const events = createEventEmitter<any>()
  const setCalls: any[][] = []
  const rpc = {
    connectionMeta: { backend: 'websocket' },
    isTrusted: false,
    events,
    client: {
      register: () => {},
    },
    callEvent: (name: string, ...args: any[]) => {
      if (name === 'devframe:rpc:server-state:set')
        setCalls.push(args)
    },
    call: async () => undefined,
  } as any
  return { rpc, events, setCalls }
}

describe('client shared state', () => {
  it('does not forward unchanged writes to the RPC server', async () => {
    const { rpc, events, setCalls } = makeFakeRpc()
    const state = await createRpcSharedStateClientHost(rpc).get('k', {
      initialValue: { count: 1 },
    })
    events.emit('rpc:is-trusted:updated', true)

    state.mutate((draft) => {
      draft.count = 1
    })
    expect(setCalls).toHaveLength(0)
    state.mutate((draft) => {
      draft.count = 2
    })
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]?.[1]).toEqual({ count: 2 })
  })

  it('registers the server-sync bridge once across repeated trust flips', async () => {
    const { rpc, events, setCalls } = makeFakeRpc()
    const host = createRpcSharedStateClientHost(rpc)
    const state = await host.get('k', {
      initialValue: { a: 1 },
    })

    events.emit('rpc:is-trusted:updated', true)
    events.emit('rpc:is-trusted:updated', true) // second flip must not re-register

    state.mutate((d: any) => {
      d.a = 2
    })
    expect(setCalls).toHaveLength(1) // exactly one server-state:set, not two
  })
})

describe('initial shared-state snapshots', () => {
  function setup() {
    const { rpc, setCalls } = makeFakeRpc()
    const snapshot = Promise.withResolvers<object | undefined>()
    const handlers = new Map<string, (...args: any[]) => void>()
    rpc.isTrusted = true
    rpc.call = () => snapshot.promise
    rpc.client.register = (definition: any) => handlers.set(definition.name, definition.handler)
    const host = createRpcSharedStateClientHost(rpc)
    return {
      rpc,
      host,
      snapshot,
      handlers,
      setCalls,
    }
  }

  it('reads a snapshot without writing it back to the node side', async () => {
    const { rpc, host, snapshot, setCalls } = setup()
    const onRead = vi.fn()
    rpc.events.on(DEVFRAME_EVENTS.client.sharedStateInitialRead, onRead)
    const state = await host.get('k', {
      initialValue: { count: 0, localDefault: true },
    })
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(onRead).toHaveBeenCalledExactlyOnceWith('k', 'resolved')
    expect(state.value()).toEqual({ count: 1, localDefault: true })
    expect(setCalls).toEqual([])
    state.mutate((draft) => {
      draft.count = 2
    })
    expect(setCalls[0]?.[1]).toEqual({ count: 2, localDefault: true })
  })

  it('reports a failed initial read only for a key still waiting for data', async () => {
    const { rpc, host, handlers, snapshot, setCalls } = setup()
    const onRead = vi.fn()
    rpc.events.on(DEVFRAME_EVENTS.client.sharedStateInitialRead, onRead)
    await host.get('pending', { initialValue: {} })
    await host.get('updated', { initialValue: {} })
    await host.get('deleted', { initialValue: {} })
    handlers.get(DEVFRAME_EVENTS.broadcast.clientStateUpdated)!('updated', { count: 1 }, 'newer')
    host.delete('deleted')

    const error = new Error('Snapshot unavailable')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      snapshot.reject(error)
      await expect(snapshot.promise).rejects.toBe(error)
      expect(onRead).toHaveBeenCalledExactlyOnceWith('pending', 'rejected', error)
      expect(setCalls).toEqual([])
    }
    finally {
      log.mockRestore()
    }
  })

  it('keeps local defaults without an update or error when the key is missing', async () => {
    const { rpc, host, snapshot, setCalls } = setup()
    const initialValue = {
      format: (n: number) => String(n),
    }
    const state = await host.get('k', { initialValue })
    const updated = vi.fn()
    const onRead = vi.fn()
    state.on('updated', updated)
    rpc.events.on(DEVFRAME_EVENTS.client.sharedStateInitialRead, onRead)

    snapshot.resolve(undefined)
    await snapshot.promise
    expect(onRead).toHaveBeenCalledExactlyOnceWith('k', 'resolved')
    expect(state.value()).toBe(initialValue)
    expect(updated).not.toHaveBeenCalled()
    expect(setCalls).toEqual([])
  })

  it('forwards local edits triggered by broadcasts without echoing the broadcasts', async () => {
    const { host, snapshot, handlers, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    snapshot.resolve({ count: 0 })
    await snapshot.promise
    state.on('updated', (value) => {
      if (value.count === 2)
        state.mutate(() => ({ count: 3 }))
    })
    handlers.get(DEVFRAME_EVENTS.broadcast.clientStateUpdated)!('k', { count: 1 }, 'full')
    expect(state.value()).toEqual({ count: 1 })
    handlers.get(DEVFRAME_EVENTS.broadcast.clientStatePatch)!('k', [
      {
        op: 'replace',
        path: ['count'],
        value: 2,
      },
    ], 'patch')
    expect(state.value()).toEqual({ count: 3 })
    expect(setCalls.map(([, value]) => value)).toEqual([
      { count: 3 },
    ])
  })

  it('forwards a change to another key with the same sync ID', async () => {
    const { host, snapshot, handlers, setCalls } = setup()
    const initialValue = { count: 0 }
    const source = await host.get('source', { initialValue })
    const target = await host.get('target', { initialValue })
    snapshot.resolve(initialValue)
    await snapshot.promise
    source.on('updated', (value, _, syncId) => target.mutate(() => value, syncId))
    handlers.get(DEVFRAME_EVENTS.broadcast.clientStateUpdated)!('source', { count: 1 }, 'shared')
    expect(setCalls).toEqual([
      [
        'target',
        { count: 1 },
        'shared',
      ],
    ])
  })

  it.each([
    { snapshotValue: undefined, expected: 1 },
    {
      snapshotValue: { count: 2 },
      expected: 2,
    },
  ])('uses the remote value after trust when available ($expected)', async ({ snapshotValue, expected }) => {
    const { rpc, events, setCalls } = makeFakeRpc()
    const snapshot = Promise.withResolvers<typeof snapshotValue>()
    rpc.call = () => snapshot.promise
    const state = await createRpcSharedStateClientHost(rpc).get('k', {
      initialValue: { count: 0 },
    })
    state.mutate(() => ({ count: 1 }))
    events.emit(DEVFRAME_EVENTS.client.isTrustedUpdated, true)
    snapshot.resolve(snapshotValue)
    await snapshot.promise
    expect(state.value()).toEqual({ count: expected })
    expect(setCalls).toEqual([])
  })

  it('keeps an update received while the initial snapshot is pending', async () => {
    const { host, snapshot, handlers } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    handlers.get(DEVFRAME_EVENTS.broadcast.clientStateUpdated)!('k', { count: 2 }, 'newer')
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toEqual({ count: 2 })
  })

  it('keeps a local write made while the initial snapshot is pending', async () => {
    const { host, snapshot, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    state.mutate((draft) => {
      draft.count = 2
    })
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toEqual({ count: 2 })
    expect(setCalls).toHaveLength(1)
  })

  it('keeps a local undo that restores the initial object while the snapshot is pending', async () => {
    const { host, snapshot, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    const initialValue = state.value()
    state.mutate((draft) => {
      draft.count = 2
    })
    state.mutate(() => initialValue)
    expect(state.value()).toBe(initialValue)
    expect(setCalls.map(([, value]) => value)).toEqual([
      { count: 2 },
      { count: 0 },
    ])

    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toBe(initialValue)
    expect(setCalls).toHaveLength(2)
  })

  it('applies the initial snapshot after a mutation that leaves the value unchanged', async () => {
    const { host, snapshot, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    state.mutate((draft) => {
      draft.count = 0
    })
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toEqual({ count: 1 })
    expect(setCalls).toEqual([])
  })

  it('forwards a local write triggered by the initial snapshot', async () => {
    const { host, snapshot, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    state.on('updated', (value) => {
      if (value.count === 1) {
        state.mutate((draft) => {
          draft.count = 2
        })
      }
    })
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toEqual({ count: 2 })
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]?.[1]).toEqual({ count: 2 })
  })

  it('ignores a snapshot after its state is deleted', async () => {
    const { host, snapshot, setCalls } = setup()
    const state = await host.get('k', {
      initialValue: { count: 0 },
    })
    host.delete('k')
    snapshot.resolve({ count: 1 })
    await snapshot.promise
    expect(state.value()).toEqual({ count: 0 })
    expect(setCalls).toEqual([])
  })
})
