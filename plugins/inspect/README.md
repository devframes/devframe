# @devframes/plugin-inspect

> [!WARNING] Experimental
> This devframe is experimental and may change without a major version bump until
> it stabilizes.

A built-in devframe that inspects its own connection (or the hub connection when
mounted in a hub): browse registered RPC functions and metadata, invoke
read-only `query`/`static` functions, watch shared-state keys update live,
inspect the agent-exposed API, and list other running devframe dev servers.

Built on devframe's framework-neutral client (`connectDevframe`,
`rpc.sharedState`) with a Vue + Vite SPA.

## Use it standalone

```bash
pnpx @devframes/plugin-inspect
```

Opens the inspector against a fresh standalone devframe connection, useful as a
reference and for poking at the introspection RPCs themselves.

## Mount into a Vite host

```ts
// vite.config.ts
import createInspectDevframe from '@devframes/plugin-inspect'
import { devframeVite } from '@devframes/vite/single'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    devframeVite(createInspectDevframe()),
  ],
})
```

## Programmatic

```ts
import { createInspectDevframe } from '@devframes/plugin-inspect'

const devframe = createInspectDevframe({ port: 9100 })
```

## RPC

All functions are namespaced `devframes:plugin:inspect:*`:

| Function | Type | What it returns |
|----------|------|-----------------|
| `list-functions` | `query` (snapshot) | Every registered RPC function with metadata (type, JSON-serializable/snapshot flags, args/return JSON Schema, agent exposure). |
| `invoke` | `action` | Invokes a read-only `query`/`static` function by name and returns a result envelope. Refuses `action`/`event` functions. |
| `list-state-keys` | `query` (snapshot) | The keys of every shared-state entry on the connection. |
| `describe-agent` | `query` (snapshot) | The agent manifest: tools and readable resources. |
| `list-instances` | `query` (live) | Every devframe dev server currently running on the machine, discovered through the shared instance registry. Powers the read-only Instances tab. |

The three snapshot `query` functions are agent-exposed (read-only) and bake into
the static dump, so functions, state keys, and the agent API still load in
static builds. `list-instances` is live-only, so the Instances tab appears only
with a live backend.
