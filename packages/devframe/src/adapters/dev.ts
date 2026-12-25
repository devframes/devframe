import type { DevframeRpcConnection, WsOriginRegistry } from 'devframe/rpc/transports/ws-server'
import type { Server } from 'node:http'
import type { DevframeAuthHandler } from '../node/auth/handler'
import type { DevframeInstanceRecord } from '../node/instance-registry'
import type { StartedServer } from '../node/instance-shell'
import type { ConnectionMeta } from '../types/context'
import type { DevframeDefinition, DevframeSseOptions, DevframeWsOptions, McpSetting } from '../types/devframe'
import type { DevframeStorageScope } from '../types/host'
import type { StaticAssetsSource } from '../types/remote-assets'
import type { DevframeNodeRpcSession, DevframeNodeRpcSessionMeta } from '../types/rpc'
import { createServer } from 'node:http'
import { open } from 'devframe/utils/open'
import { joinURL, withBase } from 'devframe/utils/url'
import { H3, toNodeHandler } from 'h3'
import { diagnostics } from '../node/diagnostics'
import { isAddressInUse, listenWithLoopbackTwin } from '../node/listen'
import { normalizeHttpServerUrl } from '../node/utils'
import { normalizeBasePath, resolveBasePath, resolveDevServerPort } from './_shared'
import { getInstanceInternals, initDevframe } from './initiate'

export { resolveDevServerPort, resolveMcpConnectionMeta } from './_shared'
export type { ResolveDevServerPortOptions } from './_shared'

export interface CreateDevServerOptions {
  /** Bind host. Default: `def.cli?.host ?? 'localhost'`. */
  host?: string
  /**
   * Port to listen on. When omitted, falls back to
   * {@link resolveDevServerPort}, which respects `def.cli?.port` /
   * `portRange` / `random`. A port set here is used as given: if it is
   * taken, startup fails (`DF0052`) instead of moving to another port.
   */
  port?: number
  /**
   * Preferred port when `port` is omitted, passed to
   * {@link resolveDevServerPort}. Default: `def.cli?.port ?? 9999`.
   */
  defaultPort?: number
  /**
   * Parsed flag bag forwarded to `setup(ctx, { flags })`. The dev
   * server itself only reads `flags.open` from this bag, and only when
   * {@link CreateDevServerOptions.openBrowser} is left undefined.
   */
  flags?: Record<string, unknown>
  /**
   * Override the definition's `clientAssets`.
   * When neither this option nor the definition's client assets are set, the
   * dev server runs in **bridge mode**: only `__connection.json` and the WS
   * endpoint are mounted; the SPA is expected to be hosted elsewhere (e.g. by
   * a parent Vite/Nuxt dev server via `devframeViteBridge` from
   * `@devframes/vite`).
   */
  distDir?: StaticAssetsSource
  /**
   * Override the SPA mount path. Defaults to
   * `resolveBasePath(def, 'standalone')` (i.e. `def.basePath` or `/`).
   */
  basePath?: string
  /**
   * Override how the browser reaches the RPC WebSocket (`def.cli?.ws`).
   * See {@link DevframeWsOptions}: same-server route (default), a dedicated
   * port, or a remote origin. Pass `false` to serve no WebSocket at all;
   * clients connect over the SSE endpoint instead (`backend: 'sse'`).
   */
  ws?: DevframeWsOptions | false
  /**
   * Extra origins to accept on the WS upgrade beyond the loopback default.
   * Add your LAN/tunnel origin here when reaching the tool from another
   * host. Pass `false` to disable origin checking entirely (not
   * recommended). Default: loopback-only.
   */
  allowedOrigins?: readonly string[] | WsOriginRegistry | false
  /**
   * Override the SSE RPC endpoint control (`def.cli?.sse`), enabled by
   * default at `<base>__sse`. Pass `false` to disable, or a
   * {@link DevframeSseOptions} to rename the route.
   */
  sse?: boolean | DevframeSseOptions
  /**
   * h3 app to mount the SPA + connection-meta routes on. When omitted
   * a fresh app is created. Pass a pre-configured app to attach custom
   * middleware (auth, logging, extra static assets) before devframe's
   * own handlers.
   */
  app?: H3
  /**
   * Auto-open the browser. When `undefined` the resolution falls
   * through to `flags.open` (incl. string path) and finally
   * `def.cli?.open`. `false` disables the open regardless of the other
   * sources; a string opens that relative path.
   */
  openBrowser?: boolean | string
  /**
   * Override how authentication resolves, taking precedence over
   * `def.cli?.auth`. Pass `false` to skip the gate entirely (the standard
   * choice for a **hosted** deployment where the host manages auth; see
   * {@link devframeViteBridge} from `@devframes/vite`); a {@link DevframeAuthHandler} to install a custom
   * scheme; or `true` to force devframe's interactive OTP gate on. When
   * omitted, auth resolves from `flags.auth` / `def.cli?.auth` (the standalone
   * default: gated). The `--no-auth` flag (`flags.auth === false`) still forces
   * the gate off regardless of this option.
   */
  auth?: boolean | DevframeAuthHandler
  /**
   * Expose a route-based MCP server on the dev server (Streamable-HTTP).
   * `undefined` falls through to the `'auto'` default (mount once the agent
   * surface is non-empty). `false` disables the route regardless. See
   * {@link McpSetting}.
   */
  mcp?: McpSetting
  /**
   * Called once per new RPC connection, right after its session is created.
   * Forwarded verbatim to the underlying transport binding.
   */
  onPeerConnect?: (connection: DevframeRpcConnection, session: DevframeNodeRpcSession) => void
  /**
   * Called once per closed RPC connection, right after its session's
   * disconnect bookkeeping runs. Forwarded verbatim to the underlying
   * transport binding.
   */
  onPeerDisconnect?: (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta) => void
  /**
   * Runs once the HTTP server is listening and the devframe is ready.
   * Use this callback to print a startup banner.
   */
  onReady?: (info: { origin: string, port: number, app: H3 }) => void | Promise<void>
  /**
   * Override persisted state storage paths per `DevframeStorageScope`.
   * Forwarded to `initDevframe`; omitted uses the standalone host layout
   * (`~/.<id>/devframe/` for the global scope).
   */
  getStorageDir?: (scope: DevframeStorageScope) => string
  /**
   * Publish this server in the global instance registry so discovery tooling
   * (`devframe connect`) finds it. Defaults to `true`. Pass `false` to keep an
   * embedded server out of the registry, or an object to override record fields.
   */
  register?: boolean | Partial<DevframeInstanceRecord>
  /**
   * Proceed even when the definition declares `capabilities.dev: false`.
   * `createDevServer` otherwise refuses such a definition (`DF0058`); this
   * only matters for a caller invoking it directly, bypassing the CLI.
   */
  force?: boolean
}

/**
 * Start a devframe dev server for a {@link DevframeDefinition}:
 * h3 + WebSocket RPC + (optionally) the author's SPA mounted at the
 * resolved base path.
 *
 * When `distDir` is omitted (and the definition's client assets are unset) the
 * server runs in **bridge mode**: only `__connection.json` and the WS
 * endpoint are mounted, with no SPA mount. The SPA is expected to be
 * hosted elsewhere (e.g. by a parent Vite/Nuxt dev server); see
 * `devframeViteBridge` from `@devframes/vite`.
 *
 * Returns {@link StartedServer} so callers can close it (SIGINT, hot reload,
 * test teardown). Use directly in custom CLIs; use {@link createCac} for the
 * built-in `dev`/`build`/`mcp` CLI.
 */
export async function createDevServer(
  def: DevframeDefinition,
  options: CreateDevServerOptions = {},
): Promise<StartedServer> {
  if (def.capabilities?.dev === false && !options.force)
    throw diagnostics.DF0058({ id: def.id })

  const host = options.host ?? def.cli?.host ?? 'localhost'
  const flags = options.flags ?? {}
  const basePath = options.basePath
    ? normalizeBasePath(options.basePath)
    : resolveBasePath(def, 'standalone')
  const app = options.app ?? new H3()

  // The dev server is `initDevframe` plus a node listener: the instance owns
  // the whole surface (setup, MCP, meta, SPA, WS binding, auth). Listening
  // starts first so the shared WS tier and advertised origin reflect the real
  // bound port (`port: 0` binds an ephemeral one).
  const server = createServer(toNodeHandler(app))
  const { requestedPort, closeLoopbackTwin } = await listenDevServer(server, def, host, options)
  const address = server.address()
  const port = typeof address === 'object' && address
    ? address.port
    : requestedPort
  // A wildcard bind host (`0.0.0.0` / `::`) isn't dialable from a browser, so
  // advertise a loopback origin for anything that hands a client an absolute URL.
  const origin = normalizeHttpServerUrl(host, port)

  const devframe = initDevframe(def, {
    base: basePath,
    distDir: options.distDir,
    app,
    server,
    host,
    origin,
    ws: options.ws,
    allowedOrigins: options.allowedOrigins,
    sse: options.sse,
    /**
     * The `--no-auth` flag forces the gate off regardless of the `auth`
     * option / definition default (which the instance resolves itself).
     */
    auth: flags.auth === false
      ? false
      : options.auth,
    mcp: options.mcp,
    flags,
    onPeerConnect: options.onPeerConnect,
    onPeerDisconnect: options.onPeerDisconnect,
    getStorageDir: options.getStorageDir,
    /**
     * Publish in the global registry so discovery tooling (`devframe connect`)
     * finds the server without port guessing. The instance owns the record's
     * lifecycle, written once its (pinned) origin resolves, removed on close.
     */
    register: options.register ?? true,
    /**
     * This server is devframe's own, and nothing else handles its upgrades, so
     * off-route upgrade attempts are rejected promptly.
     */
    destroyUnmatchedUpgrades: true,
  })

  try {
    await devframe.ready
  }
  catch (error) {
    await closeLoopbackTwin()
    await new Promise<void>(resolveClose => server.close(() => resolveClose()))
    throw error
  }

  const internals = getInstanceInternals(devframe)
  // The supplied HTTP server has a handle even when WS is disabled.
  const transport = internals.started!

  await options.onReady?.({ origin, port, app })
  await maybeOpenBrowser(def, flags, `${origin}${basePath}`, options.openBrowser, internals.authHandler)

  return {
    origin,
    port,
    app,
    ws: transport.ws,
    rpcGroup: transport.rpcGroup,
    connectionMeta() {
      // Match the JSON form published by HTTP discovery, including custom toJSON methods.
      const meta: ConnectionMeta = JSON.parse(JSON.stringify(devframe.connectionMeta()))
      // Callers resolve these paths against the handle origin.
      for (const endpoint of [meta.websocket, meta.sse]) {
        if (typeof endpoint === 'object' && endpoint.host == null && endpoint.port == null && endpoint.path != null)
          endpoint.path = joinURL(basePath, endpoint.path)
      }
      if (meta.mcp && meta.mcp.port == null)
        meta.mcp.path = joinURL(basePath, meta.mcp.path)
      return meta
    },
    async close() {
      // Instance teardown removes the registry record, detaches the WS
      // transport (and closes any dedicated-port socket server), and disposes
      // MCP sessions; the HTTP server is this function's own to close.
      await devframe.close()
      await closeLoopbackTwin()
      await new Promise<void>(resolveClose => server.close(() => resolveClose()))
    },
  }
}

/**
 * Bind the dev server. `getPort` probes only `host`, so it can call a port
 * free while another process holds it on the other loopback address of
 * `localhost`. The twin bind catches that, and a port that was not pinned
 * moves to the next free one.
 */
async function listenDevServer(
  server: Server,
  def: DevframeDefinition,
  host: string,
  options: CreateDevServerOptions,
): Promise<{ requestedPort: number, closeLoopbackTwin: () => Promise<void> }> {
  let requestedPort = options.port ?? await resolveDevServerPort(def, { host, defaultPort: options.defaultPort })
  for (let attempt = 1; ; attempt++) {
    try {
      return { requestedPort, closeLoopbackTwin: await listenWithLoopbackTwin(server, requestedPort, host) }
    }
    catch (error) {
      if (options.port == null && attempt < 3 && isAddressInUse(error)) {
        requestedPort = await resolveDevServerPort(def, { host, defaultPort: requestedPort + 1 })
        continue
      }
      throw diagnostics.DF0052({
        host,
        port: requestedPort,
        reason: error instanceof Error
          ? error.message
          : String(error),
        cause: error,
      })
    }
  }
}

async function maybeOpenBrowser(
  def: DevframeDefinition,
  flags: Record<string, unknown>,
  origin: string,
  override: boolean | string | undefined,
  authHandler: DevframeAuthHandler | undefined,
): Promise<void> {
  const flagsOpen = flags.open as boolean | string | undefined
  const cliOpen = def.cli?.open
  // Explicit override wins; otherwise CLI flag (`--open` / `--no-open`
  // / `--open path`); finally the definition default.
  const resolved = override ?? flagsOpen ?? cliOpen
  if (resolved === undefined || resolved === false)
    return
  const target = typeof resolved === 'string'
    ? withBase(resolved, origin)
    : origin
  // When the server is auth-gated, let the handler embed a one-time
  // credential (e.g. the OTP query param) in the opened URL so the tab
  // lands already authorized instead of prompting the user.
  const authorizedTarget = authHandler?.buildOpenUrl?.(target) ?? target
  try {
    await open(authorizedTarget)
  }
  catch {
    // Failing to launch a browser shouldn't break the dev server.
    // The user can navigate manually.
  }
}
