import type { JsonRenderIndex } from '@devframes/json-render'
import type { RpcClientEvents } from 'devframe/client'
import { setImmediate } from 'node:timers/promises'
import { JSON_RENDER_INDEX_KEY } from '@devframes/json-render'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createEventEmitter } from 'devframe/utils/events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { createRpcSharedStateClientHost } from '../../devframe/src/client/rpc-shared-state'

vi.mock('virtual:uno.css', () => ({}))
vi.mock('@antfu/design/components/Feedback/FeedbackSpinner.vue', () => ({
  default: () => null,
}))
vi.mock('../src/renderer', () => ({
  JsonRenderView: ({ spec, interactive }: { spec: { root: string } | null, interactive: boolean }) =>
    spec && `${spec.root} (${interactive ? 'live' : 'static'})`,
}))

// Use Vue's renderer with an in-memory tree so the SPA can mount without a DOM.
class TestNode {
  parent: TestNode | null = null
  children: TestNode[] = []
  text = ''
  content(): string {
    return this.text + this.children.map(child => child.content()).join('')
  }
}

const renderer = vue.createRenderer<TestNode, TestNode>({
  createElement: () => new TestNode(),
  createText: text => Object.assign(new TestNode(), { text }),
  createComment: () => new TestNode(),
  setText: (node, text) => { node.text = text },
  setElementText: (node, text) => {
    node.children = []
    node.text = text
  },
  insert: (node, parent) => {
    node.parent = parent
    parent.children.push(node)
  },
  remove: (node) => {
    if (node.parent)
      node.parent.children.splice(node.parent.children.indexOf(node), 1)
  },
  parentNode: node => node.parent,
  nextSibling: () => null,
  patchProp: () => {},
})

function index(id: string): JsonRenderIndex {
  return {
    [id]: {
      id,
      scope: 'global',
      stateKey: id,
      title: id,
    },
  }
}

async function start(snapshot: JsonRenderIndex | Error | Promise<JsonRenderIndex | undefined>, { trusted = true, backend = 'websocket' } = {}) {
  vi.resetModules()
  const root = new TestNode()
  vi.stubGlobal('document', {
    getElementById: () => root,
    documentElement: {
      classList: {
        toggle() {},
      },
    },
  })
  vi.stubGlobal('window', {
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
    }),
  })
  vi.doMock('vue', () => ({ ...vue, createApp: renderer.createApp }))

  const handlers = new Map<string, (...args: any[]) => void>()
  const events = createEventEmitter<RpcClientEvents>()
  const calls: [string, string][] = []
  function send(method: string, key: string) {
    calls.push([method, key])
    if (method === 'devframe:rpc:server-state:get') {
      if (key !== JSON_RENDER_INDEX_KEY)
        return Promise.resolve({ root: key, elements: {} })
      return snapshot instanceof Error
        ? Promise.reject(snapshot)
        : Promise.resolve(snapshot)
    }
  }
  const rpc = {
    connectionMeta: { backend },
    isTrusted: trusted,
    events,
    client: {
      register: ({ name, handler }: any) => handlers.set(name, handler),
    },
    call: send,
    callEvent: send,
  }
  const sharedState = createRpcSharedStateClientHost(rpc as any)
  vi.doMock('devframe/client', () => ({
    connectDevframe: () => Object.assign(rpc, { sharedState }),
  }))
  await import('../src/spa/main')
  await setImmediate()

  return {
    events,
    content: () => root.content(),
    counts(key: string) {
      const methods = calls.filter(([, k]) => k === key).map(([method]) => method)
      return {
        reads: methods.filter(m => m === 'devframe:rpc:server-state:get').length,
        subscriptions: methods.filter(m => m === 'devframe:rpc:server-state:subscribe').length,
        writes: methods.filter(m => m === 'devframe:rpc:server-state:set' || m === 'devframe:rpc:server-state:patch').length,
      }
    },
    trust() {
      rpc.isTrusted = true
      events.emit(DEVFRAME_EVENTS.client.isTrustedUpdated, true)
    },
    update(value: JsonRenderIndex, syncId: string) {
      handlers.get(DEVFRAME_EVENTS.broadcast.clientStateUpdated)!(JSON_RENDER_INDEX_KEY, value, syncId)
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.doUnmock('devframe/client')
  vi.doUnmock('vue')
})

describe('standalone JSON Render SPA', () => {
  it('reads and subscribes to the index and view once without writing either back', async () => {
    const spa = await start(index('main'))
    expect(spa.content()).toBe('main (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
    expect(spa.counts('main')).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it.each([{}, undefined])('shows loading until the empty index arrives (%j)', async (value) => {
    const snapshot = Promise.withResolvers<JsonRenderIndex | undefined>()
    const spa = await start(snapshot.promise)
    expect(spa.content()).toBe('Loading…')
    snapshot.resolve(value)
    await setImmediate()
    expect(spa.content()).toBe('No JSON-render views registered.')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it.each(['websocket', 'static'])('shows a failed index read on %s without retrying or writing', async (backend) => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise, { backend })
    expect(spa.content()).toBe('Loading…')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    snapshot.reject(new Error('Snapshot unavailable'))
    await setImmediate()
    expect(spa.content()).toBe('Could not load JSON-render views.')

    if (backend === 'websocket') {
      spa.update(index('recovered'), 'recovery')
      await setImmediate()
      expect(spa.content()).toBe('recovered (live)')
    }
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({
      reads: 1,
      subscriptions: backend === 'static'
        ? 0
        : 1,
      writes: 0,
    })
  })

  it('handles an immediate rejection before the static index is available', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const spa = await start(new Error('Missing file'), { backend: 'static' })
    expect(spa.content()).toBe('Could not load JSON-render views.')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 0, writes: 0 })
  })

  it('ignores failure of a different state while the index is pending', async () => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise)
    spa.events.emit(DEVFRAME_EVENTS.client.sharedStateInitialRead, 'other', 'rejected', new Error('Unrelated read'))
    await setImmediate()
    expect(spa.content()).toBe('Loading…')
    snapshot.resolve(index('main'))
    await setImmediate()
    expect(spa.content()).toBe('main (live)')
  })

  it('keeps a live index when the initial read fails later', async () => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise)
    spa.update(index('new'), 'first')
    await setImmediate()
    expect(spa.content()).toBe('new (live)')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    snapshot.reject(new Error('Read timed out'))
    await setImmediate()
    expect(spa.content()).toBe('new (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it('waits for trust before reading the index', async () => {
    const spa = await start(index('main'), { trusted: false })
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 0, subscriptions: 0, writes: 0 })
    expect(spa.content()).toBe('Loading…')
    spa.trust()
    await setImmediate()
    expect(spa.content()).toBe('main (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it('keeps a live update when an older snapshot arrives late', async () => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise)
    spa.update(index('new'), 'first')
    await setImmediate()
    expect.soft(spa.content()).toBe('new (live)')
    snapshot.resolve(index('old'))
    await setImmediate()
    expect(spa.content()).toBe('new (live)')
    expect(spa.counts('old').reads).toBe(0)
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it('follows updates after the first read', async () => {
    const spa = await start(index('main'))
    spa.update({}, 'removed')
    await setImmediate()
    expect(spa.content()).toBe('No JSON-render views registered.')
    spa.update(index('next'), 'added')
    await setImmediate()
    expect(spa.content()).toBe('next (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 1, writes: 0 })
  })

  it('renders static snapshots without subscriptions or writes', async () => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise, { backend: 'static' })
    expect(spa.content()).toBe('Loading…')
    snapshot.resolve(index('main'))
    await setImmediate()
    expect(spa.content()).toBe('main (static)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ reads: 1, subscriptions: 0, writes: 0 })
    expect(spa.counts('main')).toEqual({ reads: 1, subscriptions: 0, writes: 0 })
  })
})
