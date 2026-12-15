# @devframes/plugin-code-server

> [!WARNING] Experimental
> This devframe is experimental and may change without a major version bump until
> it stabilizes.

Run VS Code in the browser as a devframe panel. The devframe detects a local
editor binary, launches it on demand, and embeds it in an auto-authenticated
`<iframe>`. The launcher is a Vue SPA built on `@antfu/design`.

## How it works

- Detection: probes the resolved binary with `--version` on startup. When none
  is found, the launcher shows install instructions.
- Launch: starts the editor as a child process bound to a free port, scoped to
  the workspace, and waits for readiness before loading the iframe.
- Auto-auth: generates fresh auth material per launch for the authorized client
  so the editor opens signed in. `code-server` uses a session cookie
  (`HASHED_PASSWORD`); `code serve-web` uses a `?tkn=` query token.

## Backends & modes

`mode: 'local'` (default) embeds a local server. Set `backend` explicitly or
leave it unset to auto-detect (`code-server`, then `code serve-web`).

| `backend` | Binary | Auth |
|-----------|--------|------|
| `'code-server'` | Coder [`code-server`](https://github.com/coder/code-server) | password + session cookie |
| `'ms-code-serve-web'` | Microsoft [`code serve-web`](https://code.visualstudio.com/docs/remote/vscode-server) | connection token (`?tkn=`) |

`mode: 'tunnel'` runs Microsoft's `code tunnel` and embeds `vscode.dev`. The
first launch shows a device-login prompt in the launcher; `vscode.dev` handles
authentication.

## Usage

### Standalone CLI

```sh
pnpx @devframes/plugin-code-server        # dev server + launcher
```

### Programmatic

```ts
import { createCodeServerDevframe } from '@devframes/plugin-code-server'

export default createCodeServerDevframe({
  // backend: 'code-server' | 'ms-code-serve-web' (default: auto)
  // mode: 'local' | 'tunnel'
  // serverPort: 8080 (default: free port near 8080)
  // startOnBoot: true (default: on demand)
  // reuseExistingServer: true (adopt a server on the port)
  // tunnel: { name: 'my-box' }
})
```

### Vite host

```ts
import { codeServerVite } from '@devframes/plugin-code-server/vite'

export default {
  plugins: [
    codeServerVite()
  ],
}
```

## RPC

| Function | Type | Purpose |
|----------|------|---------|
| `devframes:plugin:code-server:detect` | query | Re-probe; returns `{ installed, version, bin, backend, mode }`. |
| `devframes:plugin:code-server:status` | query | Current status + connect descriptor when running. |
| `devframes:plugin:code-server:start` | action | Launch and wait for readiness. |
| `devframes:plugin:code-server:stop` | action | Stop the process. |

Status (minus the connect descriptor) is mirrored into the
`devframes:plugin:code-server:state` shared state for reactive UIs.

## UI

The launcher is a Vue SPA (`src/spa`). `LauncherView.vue` is a pure,
state-driven view decoupled from RPC, so every phase renders in isolation and has
a Storybook story; `App.vue` wires the live connection to it and mounts the
editor in a full-bleed, auto-authenticated iframe (`EditorFrame.vue`).

```sh
pnpm storybook         # dev
pnpm build-storybook   # static build
```

Stories: connecting, not-installed, launch, launch (serve-web), launch-error,
starting, tunnel-login, and a running `EditorFrame` (mock editor).
