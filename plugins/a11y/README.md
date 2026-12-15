# @devframes/plugin-a11y

> [!WARNING] Experimental
> This devframe is experimental and may change without a major version bump until
> it stabilizes.

An accessibility inspector built on [devframe](../../packages/devframe). It runs
[axe-core](https://github.com/dequelabs/axe-core) against a user app and
displays violations in a [Solid](https://www.solidjs.com/) panel:

- Route-aware tracking: buckets violations by `location.pathname` across History
  API navigations and persists them in `sessionStorage` for the tab session.
- Dashboard and grouped violations: a Dashboard tab (totals, severity breakdown,
  per-route inventory, scan controls) and a Violations tab listing each tracked
  route with the active route marked.
- Select and highlight: hover previews the matching element. Checking a
  violation selects it and draws numbered badges over its elements in the page.
  `<html>` and `<body>` targets show a corner notice.
- Generate fix prompts: a nav button gathers selected violations (rule metadata,
  WCAG tags, docs, and each element's selector, markup, and failure summary,
  grouped by route) into one prompt dialog.
- Constant scanning: a DOM `MutationObserver` and debounced input rescans,
  toggleable from the Dashboard.
- WCAG 2.0 to 2.2 and best-practice: runs the broadened axe tag set, with
  best-practice rules tagged and filterable.
- Console logging: logs new violations (deduplicated) to the browser console.

The scan and highlight loop works in both live dev server mode and static builds.

## How it works

| Piece | Runs in | Role |
|-------|---------|------|
| Page script (`src/inject`) | user app page | Runs axe-core, tracks routes, owns state, draws preview and pinned rings |
| Panel (`src/spa`) | devtools iframe | Solid SPA: Dashboard and grouped violations, triggers preview, pin, and rescan |
| Node (`src/index.ts`, `src/node`, `src/rpc`) | node side | `get-config` RPC (impact taxonomy and runtime config): live in dev, baked in static builds |

The page script and panel communicate over devframe's in-page channel
([`devframe/in-page-channel`](../../packages/devframe/src/in-page-channel/index.ts),
contract in [`src/shared/protocol.ts`](src/shared/protocol.ts)). Because the
channel uses a same-origin handshake in the same tab, both live and static modes
work without a server round-trip. The page script owns the route-to-report map
as shared state, replaying it to late-joining panels and streaming patches on
each change. Devframe RPC supplies configuration via the `static` `get-config`
function, and the panel forwards its runtime-config slice to the page script
over the channel.

In a hub, the devframe declares the page script by path as its dock's client
script, so `devframes: ['@devframes/plugin-a11y']` works with no host wiring.
The hub client runtime (`createDevframeClientRuntime` from
`@devframes/hub/client`) imports it into the host page and invokes its default
export with the client context. A host can also serve the module itself (for
example via `/@fs/...` under Vite) by passing `a11yClientScriptBundlePath` as a
per-mount `clientScript`.

When booted in a hub, the page script mirrors the active route's scan into the
hub messages feed: one summary entry plus one entry per violated rule with
impact level, WCAG tag labels, selector, and bounding box (rendered by
`@devframes/plugin-messages`). Clicking an entry in the messages panel activates
the a11y dock (`hub:docks:activate`) deep-linked to that rule and route (or to
the Dashboard for the summary). Outside a hub, load the same bundle with one
`<script type="module">` tag; the feed mirror stays inactive without hub context.

## Configuration

Pass options to `createA11yDevframe()`. `get-config` exposes them to both the
panel and the page script:

```ts
createA11yDevframe({
  autoScan: true, //         rescan on debounced interaction (default true)
  logIssues: true, //        log new violations to the console (default true)
  defaultHighlight: false, // auto-pin a route's violations on first scan (default false)
  axe: {
    tags: [
      'wcag2a',
      'wcag2aa',
      'wcag21aa',
      'wcag22aa',
      'best-practice'
    ],
    runOptions: {}, //       extra axe `run` options merged over the defaults
  },
})
```

## Run the demo

The demo serves an intentionally broken host page and the panel from one origin
so they share the channel.

```sh
pnpm -C plugins/a11y build       # build the panel + the page-script bundle
pnpm -C plugins/a11y demo        # dev: live WebSocket RPC → http://localhost:4477/

pnpm -C plugins/a11y cli:build   # bake the static deploy (dist/static)
pnpm -C plugins/a11y demo:build  # static: baked RPC dump, no server
```

Open the URL and hover any row in the panel to highlight the matching element on
the page (scrolling it into view if off-screen). Both demo modes behave the same
way; only the panel's `websocket` or `static` tag differs.

Standalone, without a user app:

```sh
pnpx @devframes/plugin-a11y      # the published package, panel only, at /__devframes_plugin_a11y/
pnpm -C plugins/a11y dev         # from source: same, at /__devframes_plugin_a11y/
```

## File map

| Path | Export | Purpose |
|------|--------|---------|
| `src/index.ts` | `.` | `createA11yDevframe()` (also the default export), declaring the page script as its dock's client script; `a11yClientScriptBundlePath` exposes that module for hosts that serve it themselves |
| `src/node/index.ts` | `/node` | `setupA11y(ctx, options?)` registers the RPC functions with the runtime config |
| `src/cli.ts` | `/cli` | `createA11yCli()` backs the `devframes_plugin_a11y` bin |
| `src/client/index.ts` | `/client` | `connectA11y()`, a typed browser RPC client wrapper |
| `src/rpc/` | internal | `get-config` static RPC and type-safe client registry |
| `src/shared/protocol.ts` | internal | Page script to panel in-page channel contract (`A11yChannelProtocol`) |
| `src/inject/` | internal | Page script (axe scan, highlight overlay, hub messages mirror) -> `dist/inject/inject.js` |
| `src/spa/` | internal | Solid panel SPA -> `assets-pkg/dist` (ships in `@devframes/plugin-a11y--assets`) |
| `demo/` | internal | Same-origin host page and server (dev and static modes) |
| `tests/` | internal | Dev-server RPC and static-build dump tests |
