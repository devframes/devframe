import type { DevframeRpcClientFunctions } from 'devframe/types'
import type { DevframeClientRpcHost, DevframeRpcClient, DevframeRpcContext, RpcClientEvents } from './rpc'
import { DEVFRAME_CONNECTION_KEY, DEVFRAME_EVENTS } from 'devframe/constants'
import { RpcFunctionsCollectorBase } from 'devframe/rpc'
import { createEventEmitter } from 'devframe/utils/events'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createRpcWireCodec } from '../rpc/wire-codec'
import { connectDevframe, DevframeConnectionError } from './index'
import { createLiveRpcClientMode } from './rpc-live'

describe('initial RPC connection', { timeout: 1000 }, () => {
  const method = 'devframe:rpc:cacheable-functions'

  beforeEach(() => {
    vi.stubGlobal('navigator', { userAgent: 'test' })
    vi.stubGlobal('location', new URL('http://localhost/'))
    vi.stubGlobal(DEVFRAME_CONNECTION_KEY, undefined)
    vi.stubGlobal('__DEVFRAME_CONNECTION_META__', undefined)
    vi.stubGlobal('__DEVFRAME_CONNECTION_AUTH_TOKEN__', undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function expectConnectionFailure(rpc: DevframeRpcClient, fail: () => void) {
    const errors = vi.fn()
    rpc.events.on(DEVFRAME_EVENTS.client.error, errors)
    expect(rpc.status).toBe('connecting')
    const status = new Promise<string>(resolve => rpc.events.once(DEVFRAME_EVENTS.client.connectionStatus, resolve))
    const pending = rpc.call(method)
    fail()
    expect(['error', 'disconnected']).toContain(await status)
    const later = rpc.callOptional(method)
    await Promise.all([pending, later].map(call => expect(call).rejects.toMatchObject({ kind: 'connection' })))
    expect(errors).toHaveBeenCalledTimes(2)
    expect(errors).toHaveBeenCalledWith(expect.any(DevframeConnectionError), method)
  }

  async function connectSocket() {
    const codec = createRpcWireCodec()
    const trust = Promise.withResolvers<boolean>()
    const handshake = trust.promise.then(
      isTrusted => ({
        r: { isTrusted },
      }),
      error => ({ e: error }),
    )
    const methods: string[] = []
    class Socket extends EventTarget {
      static CONNECTING = 0
      static OPEN = 1
      readyState = Socket.CONNECTING
      open() {
        this.readyState = Socket.OPEN
        this.dispatchEvent(new Event('open'))
      }

      async send(data: string) {
        const request = codec.deserialize(data)
        methods.push(request.m)
        if (!request.i)
          return
        let reply: { r?: unknown, e?: unknown } = {}
        if (request.m === 'anonymous:devframe:auth') {
          reply = await handshake
        }
        else if (request.m === 'anonymous:devframe:auth:exchange') {
          reply.r = { authToken: 'token' }
        }
        else if (request.m === method) {
          reply.r = [
            request.o ? 'optional' : 'required',
          ]
        }
        const response = codec.serialize({ t: 's', i: request.i, ...reply })
        this.dispatchEvent(new MessageEvent('message', { data: response }))
      }

      close() {}
    }
    const WebSocket = vi.fn(Socket)
    vi.stubGlobal('WebSocket', WebSocket)
    const rpc = await connectDevframe({
      connectionMeta: { backend: 'websocket', websocket: {} },
    })
    onTestFinished(() => rpc.close?.())
    const socket = WebSocket.mock.instances[0]!
    return { rpc, socket, trust, methods }
  }

  it.each(['close', 'error'])('rejects calls when WebSocket emits %s before open', async (event) => {
    const { rpc, socket } = await connectSocket()
    await expectConnectionFailure(rpc, () => socket.dispatchEvent(new Event(event)))
  })

  it('does not send user calls if the initial trust request rejects', async () => {
    const { rpc, socket, trust, methods } = await connectSocket()
    socket.open()
    await expectConnectionFailure(rpc, () => trust.reject(new Error('Handshake failed')))
    expect(methods).toEqual(['anonymous:devframe:auth'])
  })

  it.each(['end', 'close'])('rejects calls on SSE %s before the session arrives', async (event) => {
    const stream = new TransformStream()
    const rpc = await connectDevframe({
      connectionMeta: { backend: 'sse', sse: {} },
      sseOptions: {
        fetch: async () => new Response(stream.readable),
      },
    })
    onTestFinished(() => rpc.close?.())
    await expectConnectionFailure(rpc, () => {
      if (event === 'end')
        void stream.writable.close()
      else
        rpc.close?.()
    })
  })

  it('ignores late trust after close and waits for the new handshake', async () => {
    vi.useFakeTimers()
    const old = await connectSocket()
    old.socket.open()
    await expectConnectionFailure(old.rpc, () => old.rpc.close?.())
    const next = await connectSocket()
    next.socket.open()
    const pending = next.rpc.callOptional(method)
    old.trust.resolve(true)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(old.rpc.status).toBe('disconnected')
    expect(old.rpc.isTrusted).toBe(false)
    expect(next.methods).toEqual(['anonymous:devframe:auth'])
    next.trust.resolve(true)
    await expect(pending).resolves.toEqual(['optional'])
    expect(next.rpc.status).toBe('connected')
  })

  it('holds calls until the user enters a code after token refusal', async () => {
    vi.stubGlobal('window', { self: globalThis, top: globalThis })
    const { rpc, socket, trust, methods } = await connectSocket()
    const prompt = vi.fn(() => {
      expect(rpc.status).toBe('unauthorized')
      expect(methods).not.toContain(method)
      return '123456'
    })
    vi.stubGlobal('prompt', prompt)
    socket.open()
    const pending = rpc.call(method)
    trust.resolve(false)
    await expect(pending).resolves.toEqual(['required'])
    expect(prompt).toHaveBeenCalledOnce()
    expect(rpc.isTrusted).toBe(true)
  })
})

function createMode() {
  const clientRpc: DevframeClientRpcHost = new RpcFunctionsCollectorBase<DevframeRpcClientFunctions, DevframeRpcContext>({ rpc: undefined! })
  let onError: (error: Error) => void
  const mode = createLiveRpcClientMode({
    transport: 'websocket',
    connectionMeta: {
      backend: 'websocket',
      websocket: { path: '__ws' },
    },
    events: createEventEmitter<RpcClientEvents>(),
    clientRpc,
    rpcOptions: {
      onRequest: (_req, _next, resolve) => resolve({ isTrusted: true }),
    },
    createChannel: (handlers) => {
      onError = handlers.onError
      return {
        post: vi.fn(),
        on: vi.fn(),
        close: vi.fn(),
      }
    },
  })
  return { mode, onError: onError! }
}

describe('live RPC trust', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { userAgent: 'test' })
    vi.stubGlobal('location', { origin: 'http://localhost' })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('ignores stale trust after an error but accepts a fresh attempt', async () => {
    const { mode, onError } = createMode()
    const pending = mode.requestTrust()
    onError(new Error('POST failed'))
    await expect(pending).resolves.toBe(false)
    expect(mode.status).toBe('error')
    await expect(mode.requestTrustWithToken('retry')).resolves.toBe(true)
    expect(mode.status).toBe('connected')
  })

  it('clears concurrent deadlines as soon as authentication succeeds', async () => {
    expect.assertions(4)
    const { mode } = createMode()
    const first = mode.ensureTrusted(60_000)
    const second = mode.ensureTrusted(30_000)
    expect(vi.getTimerCount()).toBe(2)
    await mode.requestTrustWithToken('test-token')
    await expect(first).resolves.toBe(true)
    await expect(second).resolves.toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves no deadline behind when already trusted', async () => {
    expect.assertions(2)
    const { mode } = createMode()
    await mode.requestTrustWithToken('test-token')
    await expect(mode.ensureTrusted()).resolves.toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves expiry and unlimited trust waits', async () => {
    expect.assertions(4)
    const { mode } = createMode()
    const unlimited = mode.ensureTrusted(0)
    expect(vi.getTimerCount()).toBe(0)
    const expiry = expect(mode.ensureTrusted(10)).rejects.toThrow('Timeout waiting for rpc to be trusted')
    await vi.advanceTimersByTimeAsync(10)
    await expiry
    expect(vi.getTimerCount()).toBe(0)
    await mode.requestTrustWithToken('test-token')
    await expect(unlimited).resolves.toBe(true)
  })
})
