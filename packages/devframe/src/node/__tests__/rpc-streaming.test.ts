import type { DevframeNodeContext, DevframeNodeRpcSession, DevframeNodeRpcSessionMeta, DevframeRpcClientFunctions, DevframeRpcServerFunctions } from 'devframe/types'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRpcStreamingClientHost } from 'devframe/client'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createRpcClient } from 'devframe/rpc/client'
import { createRpcServer } from 'devframe/rpc/server'
import { createWsRpcChannel } from 'devframe/rpc/transports/ws-client'
import { attachWsRpcTransport } from 'devframe/rpc/transports/ws-server'
import { getPort } from 'get-port-please'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'

import { RpcFunctionsHostImpl } from '../host-functions'

vi.stubGlobal('WebSocket', WebSocket)

interface Harness {
  port: number
  rpcHost: RpcFunctionsHostImpl
  close: () => Promise<void>
}

async function bootHost(): Promise<Harness> {
  const port = await getPort({ host: '127.0.0.1', random: true })
  const mockContext = {} as DevframeNodeContext
  const rpcHost = new RpcFunctionsHostImpl(mockContext)

  const asyncStorage = new AsyncLocalStorage<any>()

  const rpcGroup = createRpcServer<DevframeRpcClientFunctions, DevframeRpcServerFunctions>(
    rpcHost.functions,
    {
      rpcOptions: {
        resolver(_name, fn) {
          // eslint-disable-next-line ts/no-this-alias
          const rpc = this
          if (!fn)
            return undefined
          return async function (this: any, ...args) {
            return await asyncStorage.run({ rpc, meta: rpc.$meta }, async () => {
              return (await fn).apply(this, args)
            })
          }
        },
      },
    },
  )

  const { close: closeWs } = attachWsRpcTransport(rpcGroup, {
    port,
    host: '127.0.0.1',
    onDisconnected: (_peer, meta) => {
      rpcHost._emitSessionDisconnected(meta)
    },
  })

  ;(rpcHost as any)._rpcGroup = rpcGroup
  ;(rpcHost as any)._asyncStorage = asyncStorage

  return {
    port,
    rpcHost,
    async close() {
      await closeWs()
    },
  }
}

interface FakeClient {
  frames: unknown[][]
  rpc: ReturnType<typeof createRpcClient<DevframeRpcServerFunctions, DevframeRpcClientFunctions>>
  streaming: ReturnType<typeof createRpcStreamingClientHost>
  close: () => void
}

function bootClient(port: number): FakeClient {
  // Mimic the minimal `DevframeRpcClient` surface that
  // `createRpcStreamingClientHost` uses (events, isTrusted, callEvent,
  // client.register).
  const listeners = new Set<(trusted: boolean) => void>()
  const fakeEvents = {
    on(name: string, fn: (trusted: boolean) => void) {
      if (name === DEVFRAME_EVENTS.client.isTrustedUpdated)
        listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }

  // Lazily filled below, but the streaming host needs it during register().
  // We use the actual client functions object as the "client.register" target.
  const frames: unknown[][] = []
  const clientFns: any = {}
  const clientRpcStub = {
    register(def: { name: string, handler: (...args: any[]) => any }) {
      clientFns[def.name] = (...args: any[]) => {
        frames.push([def.name, ...args])
        return def.handler(...args)
      }
    },
  }

  const rpc = createRpcClient<DevframeRpcServerFunctions, DevframeRpcClientFunctions>(
    clientFns,
    {
      channel: createWsRpcChannel({ url: `ws://127.0.0.1:${port}` }),
    },
  )

  const fakeRpcClient = {
    isTrusted: true,
    events: fakeEvents,
    client: clientRpcStub,
    callEvent: (name: any, ...args: any[]) => (rpc as any).$callEvent(name, ...args),
  } as any

  const streaming = createRpcStreamingClientHost(fakeRpcClient)

  return {
    rpc,
    frames,
    streaming,
    close() {
      // ws closes when server tears down
    },
  }
}

describe('outbound stream retention', () => {
  const name = DEVFRAME_EVENTS.stream.tracing

  function setup() {
    const host = new RpcFunctionsHostImpl({} as DevframeNodeContext)
    host._asyncStorage = new AsyncLocalStorage()
    const meta = {} as DevframeNodeRpcSessionMeta
    const send = vi.fn<DevframeNodeRpcSession['rpc']['$callRaw']>()
    const peer: Partial<DevframeNodeRpcSession['rpc']> = { $meta: meta, $callRaw: send }
    const rpc = peer as DevframeNodeRpcSession['rpc']
    host._rpcGroup = {
      clients: [rpc],
    } as typeof host._rpcGroup
    const channel = host.streaming.create<string>(name, { replayWindow: 2, closedStreamRetention: 100 })
    const subscribe = (id: string) => host._asyncStorage.run({ meta, rpc }, () => host.invokeLocal('devframe:streaming:subscribe', name, id))
    return {
      host,
      channel,
      meta,
      rpc,
      send,
      subscribe,
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('expires three streams on one live session just like a stream without subscribers', async () => {
    const { channel, meta, subscribe } = setup()
    for (const id of ['idle', 'one', 'two', 'three']) {
      const stream = channel.start({ id })
      if (id !== 'idle') {
        await subscribe(id)
        expect(meta.subscribedStreams?.size).toBe(1)
      }
      stream.close()
      expect(meta.subscribedStreams?.size ?? 0).toBe(0)
      vi.advanceTimersByTime(99)
      expect(channel.ids()).toEqual([id])
      vi.advanceTimersByTime(1)
      expect(channel.ids()).toEqual([])
      expect(meta.subscribedStreams?.size ?? 0).toBe(0)
    }
  })

  it('releases a late subscriber after replay and starts retention again', async () => {
    const { channel, meta, subscribe, send } = setup()
    const stream = channel.start()
    stream.write('last')
    stream.close()
    vi.advanceTimersByTime(50)
    await subscribe(stream.id)
    expect(send.mock.calls.map(([frame]) => [frame.method, ...frame.args])).toEqual([
      [
        DEVFRAME_EVENTS.broadcast.streamingChunk,
        name,
        stream.id,
        1,
        'last',
      ],
      [
        DEVFRAME_EVENTS.broadcast.streamingEnd,
        name,
        stream.id,
        undefined,
      ],
    ])
    expect(meta.subscribedStreams?.size ?? 0).toBe(0)
    vi.advanceTimersByTime(99)
    expect(channel.ids()).toEqual([stream.id])
    vi.advanceTimersByTime(1)
    expect(channel.ids()).toEqual([])
  })

  it('keeps a replacement when the previous stream would expire', async () => {
    const { channel, subscribe, meta } = setup()
    const first = channel.start()
    await subscribe(first.id)
    first.close()
    const next = channel.start({ id: first.id })
    await subscribe(next.id)
    vi.advanceTimersByTime(100)
    expect(channel.get(next.id)).toBe(next)
    expect(meta.subscribedStreams?.size).toBe(1)
    next.close()
    expect(meta.subscribedStreams?.size).toBe(0)
  })

  it.each(['unsubscribe', 'disconnect'])('removes a reader on %s before the stream ends', async (action) => {
    const { host, channel, meta, rpc, subscribe, send } = setup()
    const stream = channel.start()
    await subscribe(stream.id)
    if (action === 'unsubscribe')
      await host._asyncStorage.run({ meta, rpc }, () => host.invokeLocal('devframe:streaming:unsubscribe', name, stream.id))
    else
      host._emitSessionDisconnected(meta)
    expect(stream.signal.aborted).toBe(action === 'disconnect')
    stream.close()
    expect(send).not.toHaveBeenCalled()
    expect(meta.subscribedStreams?.size).toBe(0)
    vi.advanceTimersByTime(100)
    expect(channel.ids()).toEqual([])
  })
})

describe('rpc-streaming integration', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = await bootHost()
  })

  afterEach(async () => {
    await harness.close()
  })

  it('round-trips chunks from server to client in order', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:words', {
      replayWindow: 64,
    })

    const client = bootClient(harness.port)

    // give the WS a moment to connect
    await new Promise(r => setTimeout(r, 50))

    const stream = channel.start({ id: 'words-1' })
    const reader = client.streaming.subscribe<string>('test:words', 'words-1')

    // small delay so subscribe arrives before producer writes
    await new Promise(r => setTimeout(r, 30))

    stream.write('alpha')
    stream.write('beta')
    stream.write('gamma')
    stream.close()

    const collected: string[] = []
    for await (const chunk of reader)
      collected.push(chunk)

    expect(collected).toEqual(['alpha', 'beta', 'gamma'])
    expect(reader.done).toBe(true)
  })

  it('replays buffered chunks for a late subscriber', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:replay', {
      replayWindow: 64,
    })

    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    // Producer runs first; subscriber comes later.
    const stream = channel.start({ id: 'replay-1' })
    stream.write('one')
    stream.write('two')
    stream.write('three')

    const reader = client.streaming.subscribe<string>('test:replay', 'replay-1')
    await new Promise(r => setTimeout(r, 50))
    stream.close()

    const collected: string[] = []
    for await (const chunk of reader)
      collected.push(chunk)

    expect(collected).toEqual(['one', 'two', 'three'])
  })

  it('aborts the server stream when a client cancels (single subscriber)', async () => {
    const channel = harness.rpcHost.streaming.create<number>('test:cancel')
    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const stream = channel.start({ id: 'cancel-1' })
    const reader = client.streaming.subscribe<number>('test:cancel', 'cancel-1')

    await new Promise(r => setTimeout(r, 30))

    expect(stream.signal.aborted).toBe(false)
    reader.cancel()

    await vi.waitFor(() => {
      expect(stream.signal.aborted).toBe(true)
    })
  })

  it.each(['close', 'error'] as const)('delivers the final chunk and one end on %s before releasing both readers', async (finish) => {
    const { rpcHost, port } = harness
    const name = DEVFRAME_EVENTS.stream.tracing
    const channel = rpcHost.streaming.create<string>(name)
    const stream = channel.start()
    const clients = [
      bootClient(port),
      bootClient(port),
    ]
    const observer = bootClient(port)
    await vi.waitFor(() => expect(rpcHost._rpcGroup.clients).toHaveLength(3))
    const sessions = rpcHost._rpcGroup.clients.map(client => client.$meta as DevframeNodeRpcSessionMeta)
    const readers = clients.map(client => client.streaming.subscribe(name, stream.id))
    await vi.waitFor(() => expect(sessions.filter(meta => meta.subscribedStreams?.size)).toHaveLength(2))

    // Delay filtering until after the producer has finished.
    const dispatch = rpcHost.broadcast.bind(rpcHost)
    vi.spyOn(rpcHost, 'broadcast').mockImplementation(async (options) => {
      await Promise.resolve()
      await dispatch(options)
    })
    stream.write('last')
    if (finish === 'error')
      stream.error(new TypeError('failed'))
    else
      stream.close()

    await vi.waitFor(() => expect(readers.every(reader => reader.done)).toBe(true))
    const error = finish === 'error'
      ? { name: 'TypeError', message: 'failed' }
      : undefined
    for (const client of clients) {
      expect(client.frames).toEqual([
        [
          DEVFRAME_EVENTS.broadcast.streamingChunk,
          name,
          stream.id,
          1,
          'last',
        ],
        [
          DEVFRAME_EVENTS.broadcast.streamingEnd,
          name,
          stream.id,
          error,
        ],
      ])
    }
    expect(observer.frames).toEqual([])
    expect(sessions.map(meta => meta.subscribedStreams?.size ?? 0)).toEqual([0, 0, 0])
    expect(channel.ids()).toEqual([])
  })

  it('fans out the same chunks to two subscribers', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:fanout', {
      replayWindow: 8,
    })

    const a = bootClient(harness.port)
    const b = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const stream = channel.start({ id: 'fan-1' })
    const readerA = a.streaming.subscribe<string>('test:fanout', 'fan-1')
    const readerB = b.streaming.subscribe<string>('test:fanout', 'fan-1')

    await new Promise(r => setTimeout(r, 30))

    stream.write('hello')
    stream.write('world')
    stream.close()

    const collectedA: string[] = []
    const collectedB: string[] = []
    for await (const chunk of readerA) collectedA.push(chunk)
    for await (const chunk of readerB) collectedB.push(chunk)

    expect(collectedA).toEqual(['hello', 'world'])
    expect(collectedB).toEqual(['hello', 'world'])
  })

  it('uploads chunks from client to server in order', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:upload-happy')
    const reader = channel.openInbound({ id: 'up-1' })

    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const sink = client.streaming.upload<string>('test:upload-happy', 'up-1')
    sink.write('alpha')
    sink.write('beta')
    sink.write('gamma')
    sink.close()

    const collected: string[] = []
    for await (const chunk of reader)
      collected.push(chunk)

    expect(collected).toEqual(['alpha', 'beta', 'gamma'])
  })

  it('propagates client-side error to the server reader', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:upload-error')
    const reader = channel.openInbound({ id: 'up-2' })

    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const sink = client.streaming.upload<string>('test:upload-error', 'up-2')
    sink.write('hello')
    sink.error(new Error('upstream-bork'))

    const collected: string[] = []
    let caught: unknown
    try {
      for await (const chunk of reader)
        collected.push(chunk)
    }
    catch (e) {
      caught = e
    }
    expect(collected).toEqual(['hello'])
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toBe('upstream-bork')
  })

  it('aborts the client sink when the server cancels', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:upload-server-cancel')
    const reader = channel.openInbound({ id: 'up-3' })

    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const sink = client.streaming.upload<string>('test:upload-server-cancel', 'up-3')
    sink.write('first')

    // Server consumes one chunk then cancels.
    const consumed: string[] = []
    const consumer = (async () => {
      for await (const chunk of reader) {
        consumed.push(chunk)
        if (consumed.length === 1)
          reader.cancel()
      }
    })()

    await consumer

    await vi.waitFor(() => {
      expect(sink.signal.aborted).toBe(true)
    })
    expect(consumed).toEqual(['first'])
  })

  it('ends the server reader when the uploading client disconnects', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:upload-disconnect')
    const reader = channel.openInbound({ id: 'up-4' })

    const client = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const sink = client.streaming.upload<string>('test:upload-disconnect', 'up-4')
    sink.write('mid-flight')

    // Drain at least the first chunk before terminating.
    const collected: string[] = []
    const consumer = (async () => {
      try {
        for await (const chunk of reader)
          collected.push(chunk)
      }
      catch {
        // Disconnect surfaces as an error end frame; that's the test path.
      }
    })()

    await new Promise(r => setTimeout(r, 50))

    // Slam the WS server side so the uploading session disconnects.
    await harness.close()

    await consumer
    expect(collected).toEqual(['mid-flight'])
  })

  it('keeps the stream alive when one of two subscribers cancels', async () => {
    const channel = harness.rpcHost.streaming.create<string>('test:fanout-cancel', {
      replayWindow: 8,
    })

    const a = bootClient(harness.port)
    const b = bootClient(harness.port)
    await new Promise(r => setTimeout(r, 50))

    const stream = channel.start({ id: 'fan-2' })
    const readerA = a.streaming.subscribe<string>('test:fanout-cancel', 'fan-2')
    const readerB = b.streaming.subscribe<string>('test:fanout-cancel', 'fan-2')

    await new Promise(r => setTimeout(r, 30))

    stream.write('first')
    await new Promise(r => setTimeout(r, 30))
    readerA.cancel()
    await new Promise(r => setTimeout(r, 30))

    expect(stream.signal.aborted).toBe(false)

    stream.write('second')
    stream.close()

    const collectedB: string[] = []
    for await (const chunk of readerB) collectedB.push(chunk)
    expect(collectedB).toEqual(['first', 'second'])
  })
})
