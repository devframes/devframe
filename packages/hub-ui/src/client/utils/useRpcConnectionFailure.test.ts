import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createEventEmitter } from 'devframe/utils/events'
import { describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { useRpcConnectionFailure } from './useRpcConnectionFailure'

function createContext(status: string, connectionError: Error | null = null) {
  const events = createEventEmitter<any>()
  const rpc = { status, connectionError, events }
  return {
    events,
    rpc,
    context: { rpc } as any,
  }
}

describe('useRpcConnectionFailure', () => {
  it('is false while connecting and when the server refused trust', () => {
    const authError = Object.assign(new Error('refused'), { kind: 'auth' })
    expect(useRpcConnectionFailure(createContext('connecting').context).failed.value).toBe(false)

    const unauthorized = useRpcConnectionFailure(createContext('unauthorized', authError).context)
    expect(unauthorized.failed.value).toBe(false)
    expect(unauthorized.error.value).toBeNull()
  })

  it('is true when the transport errored or never opened and seeds transport errors', () => {
    const wsError = new Error('socket closed')
    const errored = useRpcConnectionFailure(createContext('error', wsError).context)
    expect(errored.failed.value).toBe(true)
    expect(errored.error.value).toBe(wsError)

    const disconnected = useRpcConnectionFailure(createContext('disconnected').context)
    expect(disconnected.failed.value).toBe(true)
    expect(disconnected.error.value).toBeNull()
  })

  it('ignores auth errors on disconnect and connection:error events', () => {
    const authError = Object.assign(new Error('refused'), { kind: 'auth' })
    const { events, rpc, context } = createContext('unauthorized', authError)
    const state = useRpcConnectionFailure(context)

    events.emit(DEVFRAME_EVENTS.client.connectionError, authError)
    expect(state.error.value).toBeNull()

    rpc.status = 'disconnected'
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'disconnected', 'unauthorized')
    expect(state.failed.value).toBe(true)
    expect(state.error.value).toBeNull()
  })

  it('follows status and error changes and stops listening with its scope', () => {
    const { events, rpc, context } = createContext('connecting')
    const scope = effectScope()
    const { failed, error } = scope.run(() => useRpcConnectionFailure(context))!

    const firstError = new Error('blocked by CSP')
    rpc.connectionError = firstError
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'error', 'connecting')
    events.emit(DEVFRAME_EVENTS.client.connectionError, firstError)
    expect(failed.value).toBe(true)
    expect(error.value).toBe(firstError)

    const secondError = new Error('proxy refused')
    rpc.connectionError = secondError
    events.emit(DEVFRAME_EVENTS.client.connectionError, secondError)
    expect(error.value).toBe(secondError)

    rpc.connectionError = null
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'connected', 'error')
    expect(failed.value).toBe(false)
    expect(error.value).toBeNull()

    scope.stop()
    const afterDispose = new Error('late error')
    rpc.connectionError = afterDispose
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'error', 'connected')
    events.emit(DEVFRAME_EVENTS.client.connectionError, afterDispose)
    expect(failed.value).toBe(false)
    expect(error.value).toBeNull()
  })
})
