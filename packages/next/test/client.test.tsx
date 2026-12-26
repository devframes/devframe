import { DEVFRAME_EVENTS } from 'devframe/constants'
import { Window } from 'happy-dom'
import { act, Activity, StrictMode, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RpcProvider, useRpc, useRpcStatus } from '../src/client'

const connectDevframe = vi.hoisted(() => vi.fn())
vi.mock('devframe/client', () => ({
  connectDevframe,
}))

// React ignores state updates after unmount. Record attempts before React drops them.
const updates = vi.hoisted(() => vi.fn())
vi.mock('react', async (importOriginal) => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useState(initial: unknown) {
      const [state, setState] = react.useState(initial)
      return [
        state,
        (value: unknown) => {
          updates(value)
          setState(value)
        },
      ]
    },
  }
})

function connection() {
  const listeners = new Map<string, () => void>()
  const rpc = {
    status: 'connected',
    connectionError: null,
    events: {
      on: vi.fn((name: string, listener: () => void) => {
        listeners.set(name, listener)
        return vi.fn(() => listeners.delete(name))
      }),
    },
    close: vi.fn(),
  }
  const pending = Promise.withResolvers<typeof rpc>()
  connectDevframe.mockReturnValueOnce(pending.promise)
  return {
    rpc,
    listeners,
    resolve: () => pending.resolve(rpc),
    reject: pending.reject,
  }
}

const { connectionStatus, connectionError } = DEVFRAME_EVENTS.client
const observe = vi.fn()

function Consumer() {
  observe(useRpc(), useRpcStatus())
  return null
}

let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.resetAllMocks()
  const window = new Window()
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(document.createElement('div'))
})

afterEach(() => {
  act(() => root.unmount())
  window.close()
  vi.unstubAllGlobals()
})

function render(baseURL = './') {
  act(() => root.render(<RpcProvider baseURL={baseURL} connectionMeta={{ backend: 'websocket', websocket: {} }}><Consumer /></RpcProvider>))
}

it('publishes live status and removes both listeners before closing', async () => {
  const c = connection()
  render()
  expect(observe).toHaveBeenLastCalledWith(null, { status: 'connecting', error: null })
  await act(async () => c.resolve())
  expect(observe).toHaveBeenLastCalledWith(c.rpc, { status: 'connected', error: null })
  c.rpc.status = 'disconnected'
  const sync = c.listeners.get(connectionStatus)!
  act(sync)
  expect(observe).toHaveBeenLastCalledWith(c.rpc, { status: 'disconnected', error: null })
  act(() => root.unmount())
  updates.mockClear()
  act(sync)
  expect(updates).not.toHaveBeenCalled()
  expect(c.rpc.events.on).toHaveBeenCalledTimes(2)
  expect(c.rpc.events.on).toHaveBeenCalledWith(connectionError, expect.any(Function))
  for (const off of c.rpc.events.on.mock.results) {
    expect(off.value).toHaveBeenCalledOnce()
    expect(off.value).toHaveBeenCalledBefore(c.rpc.close)
  }
  expect(c.rpc.close).toHaveBeenCalledOnce()
})

it('closes a late connection without subscribing or setting state', async () => {
  const c = connection()
  render()
  act(() => root.unmount())
  await act(async () => c.resolve())
  expect(updates).not.toHaveBeenCalled()
  expect(c.rpc.events.on).not.toHaveBeenCalled()
  expect(c.rpc.close).toHaveBeenCalledOnce()
})

it('closes each connection when its own effect ends', async () => {
  const first = connection()
  const second = connection()
  render('/one/')
  await act(async () => first.resolve())
  render('/one/')
  expect(connectDevframe).toHaveBeenCalledTimes(1)
  observe.mockClear()
  render('/two/')
  expect(observe).toHaveBeenNthCalledWith(1, null, { status: 'connecting', error: null })
  expect(connectDevframe).toHaveBeenLastCalledWith(expect.objectContaining({ baseURL: '/two/' }))
  expect(first.rpc.close).toHaveBeenCalledOnce()
  await act(async () => second.resolve())
  expect(observe).toHaveBeenLastCalledWith(second.rpc, { status: 'connected', error: null })
  expect(second.rpc.close).not.toHaveBeenCalled()
  act(() => root.unmount())
  for (const c of [first, second])
    expect(c.rpc.close).toHaveBeenCalledOnce()
})

it('ignores status updates from the previous URL before its effect cleanup', async () => {
  const first = connection()
  const second = connection()
  render('/one/')
  await act(async () => first.resolve())

  function DuringSwitch() {
    useLayoutEffect(() => {
      expect(first.rpc.close).not.toHaveBeenCalled()
      first.rpc.status = 'disconnected'
      first.listeners.get(connectionStatus)!()
    }, [])
    return <Consumer />
  }

  observe.mockClear()
  act(() => root.render(<RpcProvider baseURL="/two/"><DuringSwitch /></RpcProvider>))
  expect(first.rpc.close).toHaveBeenCalledOnce()
  expect(observe).toHaveBeenCalled()
  for (const snapshot of observe.mock.calls) {
    expect(snapshot).toEqual([
      null,
      { status: 'connecting', error: null },
    ])
  }
  await act(async () => second.resolve())
  expect(observe).toHaveBeenLastCalledWith(second.rpc, { status: 'connected', error: null })
})

it('never exposes a closed connection when Activity shows the provider again', async () => {
  const first = connection()
  const second = connection()
  function Reader() {
    const rpc = useRpc()
    const status = useRpcStatus()
    useLayoutEffect(() => {
      observe(rpc, status)
    })
    return null
  }
  function show(mode: 'visible' | 'hidden') {
    act(() => root.render(<Activity mode={mode}><RpcProvider><Reader /></RpcProvider></Activity>))
  }

  show('visible')
  await act(async () => first.resolve())
  expect(observe).toHaveBeenLastCalledWith(first.rpc, { status: 'connected', error: null })
  show('hidden')
  expect(first.rpc.close).toHaveBeenCalledOnce()
  observe.mockClear()
  show('visible')
  expect(observe).toHaveBeenNthCalledWith(1, null, { status: 'connecting', error: null })
  await act(async () => second.resolve())
  expect(observe).toHaveBeenLastCalledWith(second.rpc, { status: 'connected', error: null })
})

it('resets a connection error when Activity hides and shows the provider again', async () => {
  const first = connection()
  const second = connection()
  const error = new Error('Connection failed')
  function show(mode: 'visible' | 'hidden') {
    act(() => root.render(<Activity mode={mode}><RpcProvider><Consumer /></RpcProvider></Activity>))
  }

  show('visible')
  await act(async () => first.reject(error))
  expect(observe).toHaveBeenLastCalledWith(null, { status: 'error', error })
  show('hidden')
  observe.mockClear()
  show('visible')
  expect(observe).toHaveBeenNthCalledWith(1, null, { status: 'connecting', error: null })
  await act(async () => second.resolve())
  expect(observe).toHaveBeenLastCalledWith(second.rpc, { status: 'connected', error: null })
})

it('keeps the second StrictMode connection when the first resolves last', async () => {
  const first = connection()
  const second = connection()
  act(() => root.render(<StrictMode><RpcProvider><Consumer /></RpcProvider></StrictMode>))
  await act(async () => second.resolve())
  await act(async () => first.resolve())
  expect(first.rpc.events.on).not.toHaveBeenCalled()
  expect(first.rpc.close).toHaveBeenCalledOnce()
  expect(updates).toHaveBeenCalledTimes(1)
  expect(observe).toHaveBeenLastCalledWith(second.rpc, { status: 'connected', error: null })
  expect(second.rpc.close).not.toHaveBeenCalled()
  act(() => root.unmount())
  expect(second.rpc.close).toHaveBeenCalledOnce()
})

it('reports a connection failure only while mounted', async () => {
  const first = connection()
  const second = connection()
  const error = new Error('Connection failed')
  render()
  await act(async () => first.reject(error))
  expect(observe).toHaveBeenLastCalledWith(null, { status: 'error', error })
  render('/two/')
  expect(observe).toHaveBeenLastCalledWith(null, { status: 'connecting', error: null })
  act(() => root.unmount())
  updates.mockClear()
  await act(async () => second.reject(error))
  expect(updates).not.toHaveBeenCalled()
})
