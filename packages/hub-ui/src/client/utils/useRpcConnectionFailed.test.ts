import { DEVFRAME_EVENTS } from 'devframe/constants'
import { createEventEmitter } from 'devframe/utils/events'
import { describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { useRpcConnectionFailed } from './useRpcConnectionFailed'

function createContext(status: string) {
  const events = createEventEmitter<any>()
  return {
    events,
    context: {
      rpc: { status, events },
    } as any,
  }
}

describe('useRpcConnectionFailed', () => {
  it('is false while connecting and when the server refused trust', () => {
    expect(useRpcConnectionFailed(createContext('connecting').context).value).toBe(false)
    expect(useRpcConnectionFailed(createContext('unauthorized').context).value).toBe(false)
  })

  it('is true when the transport errored or never opened', () => {
    expect(useRpcConnectionFailed(createContext('error').context).value).toBe(true)
    expect(useRpcConnectionFailed(createContext('disconnected').context).value).toBe(true)
  })

  it('follows status changes and stops listening with its scope', () => {
    const { events, context } = createContext('connecting')
    const scope = effectScope()
    const failed = scope.run(() => useRpcConnectionFailed(context))!

    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'error', 'connecting')
    expect(failed.value).toBe(true)
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'connected', 'error')
    expect(failed.value).toBe(false)

    scope.stop()
    events.emit(DEVFRAME_EVENTS.client.connectionStatus, 'error', 'connected')
    expect(failed.value).toBe(false)
  })
})
