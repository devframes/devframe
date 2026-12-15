import type { JsonRenderIndex } from '@devframes/json-render'
import type { RpcClientEvents } from 'devframe/client'
import type { SharedState } from 'devframe/utils/shared-state'
import { setImmediate } from 'node:timers/promises'
import { JSON_RENDER_INDEX_KEY } from '@devframes/json-render'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createEventEmitter } from 'devframe/utils/events'
import { createSharedState } from 'devframe/utils/shared-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'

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

async function start(
  snapshot: JsonRenderIndex | undefined | Error | Promise<JsonRenderIndex | undefined>,
  { trusted = true, backend = 'websocket' } = {},
) {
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

  const events = createEventEmitter<RpcClientEvents>()
  const states = new Map<string, SharedState<any>>()
  const getCalls: { key: string, hasInitialValue: boolean }[] = []
  const directRpcCalls: [string, string][] = []
  const localWrites: string[] = []
  let applyingRemote = false

  const rpc = {
    connectionMeta: { backend },
    isTrusted: trusted,
    events,
    call: vi.fn((method: string, key: string) => {
      directRpcCalls.push([method, key])
      return Promise.resolve(undefined)
    }),
    sharedState: {
      async get(key: string, options?: { initialValue?: unknown }) {
        getCalls.push({ key, hasInitialValue: options?.initialValue !== undefined })
        const existing = states.get(key)
        if (existing)
          return existing

        const value = key === JSON_RENDER_INDEX_KEY
          ? (snapshot instanceof Error
              ? await Promise.reject(snapshot)
              : await Promise.resolve(snapshot))
          : { root: key, elements: {} }

        const state = createSharedState<any>({
          initialValue: value,
          enablePatches: false,
        })
        state.on('updated', () => {
          if (!applyingRemote)
            localWrites.push(key)
        })
        states.set(key, state)
        return state
      },
    },
  }

  vi.doMock('devframe/client', () => ({
    connectDevframe: () => Promise.resolve(rpc),
  }))

  await import('../src/spa/main')
  await setImmediate()

  return {
    content: () => root.content(),
    getCalls,
    directRpcCalls,
    localWrites,
    counts(key: string) {
      return {
        gets: getCalls.filter(call => call.key === key).length,
        writes: localWrites.filter(k => k === key).length,
      }
    },
    trust() {
      rpc.isTrusted = true
      events.emit(DEVFRAME_EVENTS.client.isTrustedUpdated, true)
    },
    update(value: JsonRenderIndex) {
      const state = states.get(JSON_RENDER_INDEX_KEY)
      if (!state)
        throw new Error('Index state not initialized')
      applyingRemote = true
      try {
        state.mutate(() => value)
      }
      finally {
        applyingRemote = false
      }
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
  it('reads the index and view once without direct RPC reads or writes', async () => {
    const spa = await start(index('main'))
    expect(spa.content()).toBe('main (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
    expect(spa.counts('main')).toEqual({ gets: 1, writes: 0 })
    expect(spa.getCalls.every(call => !call.hasInitialValue)).toBe(true)
    expect(spa.directRpcCalls).toEqual([])
  })

  it.each([{}, undefined])('shows loading until the empty index arrives (%j)', async (value) => {
    const snapshot = Promise.withResolvers<JsonRenderIndex | undefined>()
    const spa = await start(snapshot.promise)
    expect(spa.content()).toBe('Loading…')
    snapshot.resolve(value)
    await setImmediate()
    expect(spa.content()).toBe('No JSON-render views registered.')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
  })

  it.each(['websocket', 'static'])('shows a failed index read on %s without retrying or writing', async (backend) => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise, { backend })
    expect(spa.content()).toBe('Loading…')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    snapshot.reject(new Error('Snapshot unavailable'))
    await setImmediate()
    expect(spa.content()).toBe('Could not load JSON-render views.')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
  })

  it('handles an immediate rejection before the static index is available', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const spa = await start(new Error('Missing file'), { backend: 'static' })
    expect(spa.content()).toBe('Could not load JSON-render views.')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
  })

  it('waits for trust before reading the index', async () => {
    const spa = await start(index('main'), { trusted: false })
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 0, writes: 0 })
    expect(spa.content()).toBe('Loading…')
    spa.trust()
    await setImmediate()
    expect(spa.content()).toBe('main (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
  })

  it('follows updates after the first read without writing back', async () => {
    const spa = await start(index('main'))
    spa.update({})
    await setImmediate()
    expect(spa.content()).toBe('No JSON-render views registered.')
    spa.update(index('next'))
    await setImmediate()
    expect(spa.content()).toBe('next (live)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
    expect(spa.counts('next')).toEqual({ gets: 1, writes: 0 })
  })

  it('renders static snapshots without writes', async () => {
    const snapshot = Promise.withResolvers<JsonRenderIndex>()
    const spa = await start(snapshot.promise, { backend: 'static' })
    expect(spa.content()).toBe('Loading…')
    snapshot.resolve(index('main'))
    await setImmediate()
    expect(spa.content()).toBe('main (static)')
    expect(spa.counts(JSON_RENDER_INDEX_KEY)).toEqual({ gets: 1, writes: 0 })
    expect(spa.counts('main')).toEqual({ gets: 1, writes: 0 })
  })
})
