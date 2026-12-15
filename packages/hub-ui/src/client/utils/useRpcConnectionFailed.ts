import type { DocksContext } from '@devframes/hub/client'
import type { Ref } from 'vue'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { onScopeDispose, ref } from 'vue'

function isFailed(status: DocksContext['rpc']['status']): boolean {
  return status === 'error' || status === 'disconnected'
}

/**
 * Track whether the RPC transport itself failed (`error` or `disconnected`),
 * as opposed to the server refusing trust (`unauthorized`).
 */
export function useRpcConnectionFailed(context: Pick<DocksContext, 'rpc'>): Ref<boolean> {
  const failed = ref(isFailed(context.rpc.status))
  const off = context.rpc.events.on(DEVFRAME_EVENTS.client.connectionStatus, (status) => {
    failed.value = isFailed(status)
  })
  onScopeDispose(() => off())
  return failed
}
