import type { DevframeRpcConnection, WsOriginRegistry } from 'devframe/rpc/transports/ws-server'
import type { ConnectionMeta, DevframeNodeContext, DevframeNodeRpcSession, DevframeNodeRpcSessionMeta, DevframeStorageScope } from 'devframe/types'
import type { H3 } from 'h3'
import type { Buffer } from 'node:buffer'
import type { IncomingMessage, Server as NodeHttpServer, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { AgenticMcpModule } from '../node/agentic'
import type { DevframeAuthHandler } from '../node/auth/handler'
import type { DevframeInstanceRecord } from '../node/instance-registry'
import type { InstanceShellInternals, StartedServer } from '../node/instance-shell'
import type { DevframeDefinition, DevframeSetupInfo, DevframeSseOptions, DevframeWsOptions, McpSetting } from '../types/devframe'
import type { StaticAssetsSource } from '../types/remote-assets'
import type { ResolvedMcpConfig } from './_shared'
import process from 'node:process'
import { joinURL, withoutLeadingSlash } from 'devframe/utils/url'
import { resolve } from 'pathe'
import { DEVFRAME_CONNECTION_META_FILENAME, DEVFRAME_MCP_ROUTE } from '../constants'
import { importAgenticMcp } from '../node/agentic'
import { createHostContext } from '../node/context'
import { diagnostics } from '../node/diagnostics'
import { createH3DevframeHost } from '../node/host-h3'
import { createInstanceShell, resolveInstanceRegister } from '../node/instance-shell'
import { relativeDiscoveryPath } from '../node/utils'
import { loadAutoMcpAdapter, normalizeBasePath, resolveDevServerPort, resolveMcpConfig } from './_shared'

export interface InitDevframeOptions {
  /** Required mount base (e.g. `/__my-tool/`), echoed as {@link DevframeInstance.base}. */
  base: string
  /** Override `def.clientAssets`. Omit to inherit `def.clientAssets`; pass `false` (or leave both unset) for bridge mode (no SPA). */
  distDir?: StaticAssetsSource | false
  /** Shared `node:http` server for WS upgrades at `<base>__ws`. */
  server?: NodeHttpServer
  /**
   * RPC WebSocket binding (precedence: `ws.port` > `server` > `ws.sidecar` > manual `attach`).
   * `ws.url` overrides only the advertised URL. Pass `false` for SSE-only (`backend: 'sse'`).
   */
  ws?: DevframeWsOptions | false
  /** SSE RPC endpoint at `<base>__sse` (enabled by default). Pass `false` to disable. */
  sse?: boolean | DevframeSseOptions
  /** Bind host for a side-car WS server (default: `def.cli?.host ?? 'localhost'`). */
  host?: string
  /**
   * RPC auth: `true` (default, interactive OTP), custom {@link DevframeAuthHandler},
   * or `false` (localhost-only opt-out). Ignored when `ws.url` is used alone.
   */
  auth?: boolean | DevframeAuthHandler
  /** Route-based MCP endpoint at `<base>__mcp` (default `'auto'`). See {@link McpSetting}. */
  mcp?: McpSetting
  /**
   * Public origin (or getter) for magic links and absolute dock URLs.
   * When omitted, derived only from loopback or `allowedOrigins` requests (never raw `Host`/forwarded headers).
   */
  origin?: string | (() => string)
  /** Register in `~/.devframe/instances/` for `devframe connect` discovery (`false` by default). */
  register?: boolean | Partial<DevframeInstanceRecord>
  /** Parsed flags forwarded to `def.setup(ctx, { flags })`. */
  flags?: Record<string, unknown>
  /** Extra allowed WS upgrade origins beyond loopback, or `false` to disable (not recommended). */
  allowedOrigins?: readonly string[] | WsOriginRegistry | false
  /** Existing h3 app to mount routes onto (default: fresh internal app). */
  app?: H3
  /** Override persisted state storage paths per {@link DevframeStorageScope}. */
  getStorageDir?: (scope: DevframeStorageScope) => string
  /** Destroy unmatched WS upgrades on a shared `server` (default `false`). */
  destroyUnmatchedUpgrades?: boolean
  /** Invoked when a new RPC connection session opens. */
  onPeerConnect?: (connection: DevframeRpcConnection, session: DevframeNodeRpcSession) => void
  /** Invoked after an RPC connection closes. */
  onPeerDisconnect?: (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta) => void
}

export interface DevframeInstance {
  /** Normalized mount base with leading and trailing slashes (e.g. `/__my-tool/`). */
  base: string
  /** Web Standard request handler for catch-all routes under {@link base}; 404 outside. */
  handler: (request: Request) => Promise<Response>
  /** Connect/Express middleware; calls `next()` outside {@link base} (or on unmatched paths at `/`). */
  nodeMiddleware: (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => void
  /** Attach a host server's `upgrade` events (returns detach fn). Reports `DF0055`/`DF0056` if transport is already configured. */
  attach: (server: NodeHttpServer) => () => void
  /** Handle a single `upgrade` event from a host-owned listener. Same availability as {@link attach}. */
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  /** Resolves once `def.setup` and WS binding complete (awaited internally by `handler`/`nodeMiddleware`). */
  ready: Promise<void>
  /** Initialized node context for advanced wiring. */
  context: Promise<DevframeNodeContext>
  /** `ConnectionMeta` served at `<base>__connection.json` (throws `DF0054` before ready). */
  connectionMeta: () => ConnectionMeta
  /** Tear down WS transport, side-car, and MCP sessions. */
  close: () => Promise<void>
}

/**
 * Live internals of a handler, for the first-party adapters built on it
 * (`createDevServer` exposes the transport's `ws`/`rpcGroup` through its
 * `StartedServer` contract).
 *
 * @internal
 */
export interface DevframeInstanceInternals {
  /** The bound HTTP+WS server handle backing the side-car / shared-server WS tiers. */
  readonly started?: StartedServer
  /** The resolved auth handler when the gate is active. */
  readonly authHandler?: DevframeAuthHandler
}

const INSTANCE_INTERNALS = new WeakMap<object, InstanceShellInternals>()

/** @internal */
export function getInstanceInternals(handler: object): DevframeInstanceInternals {
  return INSTANCE_INTERNALS.get(handler) ?? {}
}

/**
 * Serve a devframe through one framework-agnostic, web-standard handler:
 * the SPA, `__connection.json` discovery, the WebSocket RPC endpoint, the
 * auth gate, and the optional MCP route, all under a single mount base.
 * Mount `handler` on any framework's catch-all route (or `nodeMiddleware` on
 * a connect stack) and the devframe is live inside that app.
 *
 * The factory is synchronous and kicks off initialization eagerly;
 * `handler`/`nodeMiddleware` await readiness internally. Nothing binds a port
 * on its own: the WebSocket resolves in precedence order: `ws.port` (pinned
 * side-car) > `server` (shared upgrade at `<base>__ws`) > `ws.sidecar`
 * (auto-port side-car) > the host driving upgrades itself through
 * {@link DevframeInstance.attach}. Meanwhile `ws.url`, when set, overrides the
 * advertised* endpoint (the tunnel pattern) and on its own hands the whole
 * transport to an external server. `__connection.json` reflects whichever
 * combination is active.
 */
export function initDevframe(
  def: DevframeDefinition,
  options: InitDevframeOptions,
): DevframeInstance {
  const base = normalizeBasePath(options.base)
  const distDir = options.distDir === false
    ? undefined
    : options.distDir ?? def.clientAssets
  const host = options.host ?? def.cli?.host ?? 'localhost'
  let mountStatic: typeof import('devframe/utils/serve-static').mountStaticHandler | undefined

  const shell = createInstanceShell<DevframeNodeContext>({
    base,
    app: options.app,
    host,
    origin: options.origin,
    /**
     * Auth resolution mirrors `createDevServer`: gate by default, explicit
     * `false` opts out, a handler object installs a custom scheme.
     */
    auth: options.auth !== undefined
      ? options.auth
      : def.cli?.auth,
    server: options.server,
    ws: options.ws ?? def.cli?.ws,
    sse: options.sse ?? def.cli?.sse,
    allowedOrigins: options.allowedOrigins,
    destroyUnmatchedUpgrades: options.destroyUnmatchedUpgrades,
    onPeerConnect: options.onPeerConnect,
    onPeerDisconnect: options.onPeerDisconnect,
    register: resolveInstanceRegister(options.register, { id: def.id, name: def.name }),
    resolveSidecarPort: sidecarHost => resolveDevServerPort(def, { host: sidecarHost }),
    onMetaUnavailable: () => {
      throw diagnostics.DF0054({ id: def.id })
    },

    async init(api) {
      const app = api.app
      const { mountStaticHandler } = await import('devframe/utils/serve-static')
      mountStatic = mountStaticHandler
      const h3Host = createH3DevframeHost({
        origin: () => api.origin() ?? 'http://localhost',
        appName: def.id,
        mount: (mountBase, dir) => {
          mountStaticHandler(app, mountBase, dir)
        },
      })
      const hostImpl = options.getStorageDir
        ? { ...h3Host, getStorageDir: options.getStorageDir }
        : h3Host
      const context = await createHostContext({
        cwd: process.cwd(),
        mode: 'dev',
        host: hostImpl,
        importMetaUrl: def.importMetaUrl,
      })
      api.ownTracing(context.tracing)
      const setupInfo: DevframeSetupInfo = { flags: options.flags ?? {} }
      // Wire services are constructed and made ready BEFORE setup, so
      // `setup(ctx)` can consume them synchronously (`ctx.services.get`).
      for (const input of def.services ?? [])
        void context.services.install(input, { resolveFrom: def.importMetaUrl })
      await context.services.ready()
      context.tracing._applyOptions(def.tracing)
      await def.setup(context, setupInfo)

      const mcp = await mountMcpRoute(app, context, def, base, options.mcp ?? 'auto')

      return {
        context,
        ...(mcp?.meta
          ? { mcp: mcp.meta }
          : {}),
        ...(mcp?.dispose
          ? { dispose: mcp.dispose }
          : {}),
      }
    },

    async mount(context, meta, api) {
      const app = api.app
      // Discovery meta before the SPA mount so its SPA-fallback can't swallow
      // the route; both sit at the SPA root for relative `./__connection.json`
      // fetches.
      app.use(joinURL(base, DEVFRAME_CONNECTION_META_FILENAME), () => meta)

      if (distDir) {
        let source: string | Awaited<ReturnType<typeof import('devframe/utils/remote-assets').resolveStaticAssetsSource>>
        if (typeof distDir === 'string') {
          source = resolve(distDir)
        }
        else {
          const { resolveStaticAssetsSource } = await import('devframe/utils/remote-assets')
          const resolved = resolveStaticAssetsSource(distDir, context.host.getStorageDir('project'), def.importMetaUrl)
          source = typeof resolved === 'string'
            ? resolve(resolved)
            : resolved
        }
        mountStatic!(app, base, source)
      }
    },
  })

  const instance: DevframeInstance = {
    base: shell.base,
    handler: shell.handler,
    nodeMiddleware: shell.nodeMiddleware,
    attach: shell.attach,
    handleUpgrade: shell.handleUpgrade,
    ready: shell.ready,
    context: shell.context,
    connectionMeta: shell.connectionMeta,
    close: shell.close,
  }
  INSTANCE_INTERNALS.set(instance, shell.internals)
  return instance
}

/**
 * Mount the route-based MCP server at `<base>__mcp`, before the SPA static
 * catch-all so the exact route wins. The adapter (from the optional
 * `@devframes/agentic` peer) is pulled in dynamically only when the route
 * mounts, keeping it and the MCP SDK out of consumer bundles: `'auto'`
 * mounts once `setup()` left a non-empty agent surface AND the peer is
 * installed (an empty surface loads no MCP code; a non-empty one without the
 * peer warns once and mounts nothing); an explicit setting mounts
 * unconditionally, throwing DF0079 when the peer is absent. The resolved
 * config is origin-only unless it opts into a bearer/callback.
 */
async function mountMcpRoute(
  app: H3,
  context: DevframeNodeContext,
  def: DevframeDefinition,
  base: string,
  setting: McpSetting,
): Promise<{ meta: ConnectionMeta['mcp'], dispose: () => Promise<void> } | undefined> {
  let module: AgenticMcpModule | undefined
  let config: ResolvedMcpConfig | undefined
  if (setting === 'auto') {
    module = await loadAutoMcpAdapter(context.agent)
    if (module)
      config = { authorization: false }
  }
  else {
    config = resolveMcpConfig(setting)
  }
  if (!config)
    return undefined

  const route = withoutLeadingSlash(config.path ?? DEVFRAME_MCP_ROUTE)
  module ??= await importAgenticMcp()
  const mounted = module.mountMcpHttp(app, context, joinURL(base, route), {
    serverName: `${def.id} (devframe)`,
    serverVersion: def.version ?? '0.0.0',
    exposeSharedState: config.exposeSharedState ?? true,
    instructions: config.instructions,
    resourceTemplates: config.resourceTemplates,
    onResourcesChanged: config.onResourcesChanged,
    prompts: config.prompts,
    authorization: config.authorization,
    allowedOrigins: config.allowedOrigins,
  })
  return {
    meta: {
      path: relativeDiscoveryPath(route),
    },
    dispose: mounted.dispose,
  }
}
