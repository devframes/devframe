import type { DevframeRpcClient, DevframeRpcClientOptions } from 'devframe/client'
import { createAgent, registerTools } from '@ui-sdk/vue/agent'
import { connectDevframe } from 'devframe/client'
import { createApp } from 'vue'
import { acquireDocumentAgentTools } from '../../../../design/agent-tools'
import App from './App.vue'

import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './style.css'

export type { DevframeRpcClient }
export { useMessages } from './state/messages'

let sharedAgent: ReturnType<typeof createAgent> | undefined

export function connectMessages(options?: DevframeRpcClientOptions): Promise<DevframeRpcClient> {
  return connectDevframe(options)
}

export interface MountMessagesOptions {
  /** Reuse an existing RPC client (e.g. the host page's) instead of connecting. */
  rpc?: DevframeRpcClient
}

export interface MessagesHandle {
  rpc: DevframeRpcClient
  dispose: () => void
}

export async function mountMessages(
  container: HTMLElement,
  options: MountMessagesOptions = {},
): Promise<MessagesHandle> {
  const rpc = options.rpc ?? await connectMessages()

  sharedAgent ??= createAgent({
    allow: step => !step.confirm,
  })
  const agent = sharedAgent
  const releaseAgentTools = acquireDocumentAgentTools(
    () => registerTools(agent, {
      allow: () => true,
    }),
    container.ownerDocument,
  )

  const app = createApp(App, { rpc })
  app.mount(container)

  return {
    rpc,
    dispose() {
      releaseAgentTools()
      app.unmount()
    },
  }
}

export type { MessagesState } from './state/messages'
export type {
  DevframeMessageEntry,
  DevframeMessageEntryFrom,
  DevframeMessageEntryInput,
  DevframeMessageLevel,
  DevframeMessagesListDelta,
} from '@devframes/hub/types'
export { MESSAGES_UPDATED_EVENT } from '@devframes/plugin-messages/constants'
