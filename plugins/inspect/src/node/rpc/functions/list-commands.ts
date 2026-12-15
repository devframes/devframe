import type { DevframeInspectCommandInfo } from '../../types'
import { defineRpcFunction } from 'devframe'
import { projectCommand, resolveHubCommands } from './_hub-commands'

/**
 * List hub commands when mounted in a hub, or an empty array on a plain
 * connection. `snapshot: true` bakes the list into static builds.
 */
export const listCommands = defineRpcFunction({
  name: 'devframes:plugin:inspect:list-commands',
  type: 'query',
  jsonSerializable: true,
  snapshot: true,
  agent: {
    description: 'List every command registered on the hub commands host (id, title, description, category, whether it has a handler, children), when this connection is mounted inside a hub. Read-only. Empty outside a hub.',
    title: 'List hub commands',
  },
  setup: ctx => ({
    handler: async (): Promise<DevframeInspectCommandInfo[]> => {
      const host = resolveHubCommands(ctx)
      if (!host)
        return []
      const out = [
        ...host.commands.values(),
      ].map(projectCommand)
      out.sort((a, b) => a.title.localeCompare(b.title))
      return out
    },
  }),
})
