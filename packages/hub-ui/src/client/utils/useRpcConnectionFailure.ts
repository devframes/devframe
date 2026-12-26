import type { DocksContext } from '@devframes/hub/client'
import type { Ref } from 'vue'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { onScopeDispose, ref } from 'vue'

function isFailed(status: DocksContext['rpc']['status']): boolean {
  return status === 'error' || status === 'disconnected'
}

function toTransportError(error: Error | null | undefined): Error | null {
  if (!error)
    return null
  // Auth refusals also set `connectionError` with `kind: 'auth'`; keep them out of transport errors.
  if ('kind' in error && error.kind === 'auth')
    return null
  return error
}

/**
 * Track whether the RPC transport failed (`error` or `disconnected`) and its
 * latest transport error, separate from server auth refusals (`unauthorized`).
 */
export function useRpcConnectionFailure(context: Pick<DocksContext, 'rpc'>): {
  failed: Ref<boolean>
  error: Ref<Error | null>
} {
  const failed = ref(isFailed(context.rpc.status))
  const error = ref<Error | null>(
    failed.value
      ? toTransportError(context.rpc.connectionError)
      : null,
  )

  const offStatus = context.rpc.events.on(DEVFRAME_EVENTS.client.connectionStatus, (status) => {
    const nextFailed = isFailed(status)
    failed.value = nextFailed
    error.value = nextFailed
      ? (toTransportError(context.rpc.connectionError) ?? error.value)
      : null
  })
  const offError = context.rpc.events.on(DEVFRAME_EVENTS.client.connectionError, (err) => {
    const transportError = toTransportError(err)
    if (transportError)
      error.value = transportError
  })

  onScopeDispose(() => {
    offStatus()
    offError()
  })

  return { failed, error }
}
