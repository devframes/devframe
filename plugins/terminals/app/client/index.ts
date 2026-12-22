import type { DevframeRpcClient } from 'devframe/client'
import { createAgent, registerTools } from '@ui-sdk/svelte/agent'
import { connectDevframe } from 'devframe/client'
import { mount, unmount } from 'svelte'
import { acquireDocumentAgentTools } from '../../../../design/agent-tools'
import App from './App.svelte'
import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './styles.css'

let agent: ReturnType<typeof createAgent> | undefined

function getAgent(): ReturnType<typeof createAgent> {
  agent ??= createAgent({
    allow: step => !step.confirm,
  })
  return agent
}

export interface MountTerminalsOptions {
  rpc?: DevframeRpcClient
  autostart?: boolean
}

export interface TerminalsHandle {
  rpc: DevframeRpcClient
  dispose: () => void
}

export async function mountTerminals(
  container: HTMLElement,
  options: MountTerminalsOptions = {},
): Promise<TerminalsHandle> {
  const rpc = options.rpc ?? await connectDevframe()

  const activeAgent = getAgent()
  const releaseAgentTools = acquireDocumentAgentTools(
    () => registerTools(activeAgent, {
      allow: step => !step.confirm,
    }),
    container.ownerDocument,
  )

  const app = mount(App, {
    target: container,
    props: {
      rpc,
      autostart: options.autostart !== false,
    },
  })

  return {
    rpc,
    dispose() {
      releaseAgentTools()
      unmount(app)
    },
  }
}

export { TERMINAL_STREAM_CHANNEL } from '@devframes/plugin-terminals/constants'
export type { TerminalPreset, TerminalSessionInfo } from '@devframes/plugin-terminals/types'
