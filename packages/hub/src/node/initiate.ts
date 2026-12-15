import type { AgenticMcpModule, DevframeInstanceRecord, InstanceShellApi, ResolvedMcpConfig } from 'devframe/internal'
import type { DevframeAuthHandler } from 'devframe/node/auth'
import type { AuthBannerFunction } from 'devframe/recipes/interactive-auth'
import type { WsOriginRegistry } from 'devframe/rpc/transports/ws-server'
import type { ConnectionMeta, DevframeDefinition, DevframeServiceInput, DevframeSseOptions, DevframeStorageScope, DevframeTracingOptions, DevframeWsOptions, McpRouteOptions, McpSetting } from 'devframe/types'
import type { H3 } from 'h3'
import type { Buffer } from 'node:buffer'
import type { IncomingMessage, Server as NodeHttpServer, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { ClientScriptEntry } from '../types/docks'
import type { CreateHubContextOptions, DevframeHubContext } from './context'
import type { InstallDevframeOptions } from './install-devframe'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { DEVFRAME_CONNECTION_META_FILENAME, DEVFRAME_DOCK_IMPORTS_FILENAME, DEVFRAME_MCP_ROUTE } from 'devframe/constants'
import { createH3DevframeHost, createInstanceShell, importAgenticMcp, loadAutoMcpAdapter, resolveInstanceRegister, resolveMcpConfig } from 'devframe/internal'
import { joinURL, withoutLeadingSlash } from 'devframe/utils/url'
import { relative, resolve } from 'pathe'
import { DEVFRAMES_HUB_BASE, DOCK_RENDERERS_STATE_KEY, normalizeHubBase } from '../constants'
import { mountDevframes, renderClientImportsModule, resolveDevframesInput, resolveRendererRegistrations } from './assemble'
import { createHubContext } from './context'
import { diagnostics } from './diagnostics'

/** A `devframes` entry with per-mount dock customization. */
export interface HubDevframeEntry {
  devframe: DevframeDefinition
  /** Per-mount overrides for the auto-synthesized iframe dock entry. */
  dock?: InstallDevframeOptions['dock']
}

type Thenable<T> = T | Promise<T>
type Arrayable<T> = T | readonly T[]

/** Default mount base for a hub instance, re-exported from `../constants` (the client-safe home) for existing importers of this node entry. */
export { DEVFRAMES_HUB_BASE }

/** Content-type for a UI asset key, inferred from its file extension. */
function assetContentType(key: string): string {
  if (key.endsWith('.json'))
    return 'application/json; charset=utf-8'
  if (key.endsWith('.js') || key.endsWith('.mjs'))
    return 'text/javascript; charset=utf-8'
  if (key.endsWith('.css'))
    return 'text/css; charset=utf-8'
  if (key.endsWith('.svg'))
    return 'image/svg+xml'
  if (key.endsWith('.html'))
    return 'text/html; charset=utf-8'
  return 'application/octet-stream'
}

/**
 * Prebuilt dock-renderer module served at `<base>__renderers/<type>.mjs` and
 * advertised in `devframe:dock-renderers` for lazy client import.
 */
export interface DockRendererRegistration {
  /** Dock `type` this renderer handles (e.g. `'json-render'`). */
  type: string
  /** Absolute path to the self-contained browser ES module. */
  file: string
  /**
   * Named export carrying the `DockRenderer`.
   *
   * @default 'default'
   */
  importName?: string
}

/** Headless UI slot data for a hub instance (e.g. `@devframes/hub-ui`'s `createUi()`). */
export interface DevframeHubUi {
  /** Standalone viewer SPA (relative asset paths) served at `<base>`. */
  viewer?: {
    /** Directory of the prebuilt viewer SPA. */
    distDir: string
  }
  /** Prebuilt single-file floating-dock bootstrap served at `<base>embedded.js`. */
  embedded?: {
    /** File path of the prebuilt single-file module. */
    entry: string
  }
  /** Extra UI-owned files served lazily at `<base><key>` (content-type inferred from extension). */
  assets?: Record<string, () => string | Uint8Array>
  /** Setup hook run once at hub init to publish static config via `ctx.staticConfig`. */
  setup?: (ctx: DevframeHubContext) => void | Promise<void>
  /**
   * Default interactive OTP banner (ignored when `auth` is set explicitly).
   */
  authBanner?: AuthBannerFunction
}

export type DevframesInput = Array<
  | DevframeDefinition
  | HubDevframeEntry
  | Thenable<Arrayable<DevframeDefinition | HubDevframeEntry | null | undefined>>
  | (() => Thenable<Arrayable<DevframeDefinition | HubDevframeEntry | null | undefined>>)
>

export interface InitHubOptions {
  /** Hub name used in logs, diagnostics, and MCP server metadata. */
  name?: string
  /** Hub version used in logs, diagnostics, and MCP server metadata. */
  version?: string
  /** Required mount base (e.g. {@link DEVFRAMES_HUB_BASE}), echoed as {@link HubInstance.base}. */
  base: string
  /** Devframes mounted at `<base><id>/` against the shared hub context. */
  devframes?: DevframesInput
  /** Host-level wire services constructed with merged options before `setup`. */
  services?: DevframeServiceInput[]
  /** Host-level Node.js Tracing Channels listed alongside mounted devframes' channels. */
  tracing?: DevframeTracingOptions
  /** Extra RPC declarations registered at context creation (declarative mode only). */
  rpcDeclarations?: CreateHubContextOptions['builtinRpcDeclarations']
  /** Pre-assembled hub context (mutually exclusive with `devframes`); serves hub-level routes only. */
  context?: DevframeHubContext
  /** Runs after devframes mount to register docks, commands, terminals, and messages. */
  configure?: (ctx: DevframeHubContext) => void | Promise<void>
  /** Hub UI slot ({@link DevframeHubUi}); omit for headless mode. */
  ui?: DevframeHubUi
  /** Prebuilt dock-renderer modules served at `<base>__renderers/<type>.mjs` (overridden by client boot renderers). */
  renderers?: readonly DockRendererRegistration[]
  /** Shared `node:http` server for WS upgrades at `<base>__ws`. */
  server?: NodeHttpServer
  /** WebSocket binding (same contract as `initDevframe`); `false` selects SSE-only (`backend: 'sse'`). */
  ws?: DevframeWsOptions | false
  /** SSE RPC endpoint at `<base>__sse` (enabled by default); `false` disables. */
  sse?: boolean | DevframeSseOptions
  /** Side-car WS bind host. @default 'localhost' */
  host?: string
  /** Shared hub auth gate: interactive OTP by default, `false` to disable, or custom {@link DevframeAuthHandler}. */
  auth?: boolean | DevframeAuthHandler
  /** Aggregate Streamable-HTTP MCP route at `<base>__mcp` (default `'auto'`). See {@link McpSetting} / {@link McpRouteOptions}. */
  mcp?: McpSetting
  /** Public origin (or getter); derived from the first request when omitted. */
  origin?: string | (() => string)
  /** Register in `~/.devframe/instances/` for `devframe connect` discovery (`false` by default). */
  register?: boolean | Partial<DevframeInstanceRecord>
  /**
   * URL template resolving bare-specifier client scripts (`{specifier}` placeholder,
   * e.g. `'/@id/{specifier}'` on Vite). Omitting warns `DF8111` on bare specifiers.
   */
  clientModuleResolution?: string
  /** Working directory for the hub context. @default process.cwd() */
  cwd?: string
  /** Override persisted state paths per {@link DevframeStorageScope}. */
  getStorageDir?: (scope: DevframeStorageScope) => string
  /** Extra WS-upgrade origins beyond loopback; `false` disables the gate. */
  allowedOrigins?: readonly string[] | WsOriginRegistry | false
  /** Destroy off-route upgrades on a shared `server`. */
  destroyUnmatchedUpgrades?: boolean
}

export interface HubInstance {
  /** Normalized mount base with leading and trailing slashes (e.g. `/__devframes/`). */
  base: string
  /** Web Standard request handler for a catch-all route under {@link base}. */
  handler: (request: Request) => Promise<Response>
  /** Connect/Express middleware; calls `next()` outside {@link base}. */
  nodeMiddleware: (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => void
  /** Attach a host server's `upgrade` events (returns detach fn). Reports `DF0055`/`DF0056` if transport is already configured. */
  attach: (server: NodeHttpServer) => () => void
  /** Handle a single `upgrade` event from a host-owned listener. Same availability as {@link attach}. */
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  /** Resolves once frames mount and WS binding is live. */
  ready: Promise<void>
  /** Shared hub context once initialized. */
  context: Promise<DevframeHubContext>
  /** `ConnectionMeta` served at `<base>__connection.json` and each frame base. */
  connectionMeta: () => ConnectionMeta
  /** Tear down WS transport, side-car, and MCP handler. */
  close: () => Promise<void>
}

/** Resolve SSE from the metadata directory so proxy prefixes stay intact. */
function withRelativeSsePath(meta: ConnectionMeta | undefined, base: string): ConnectionMeta | undefined {
  if (typeof meta?.sse !== 'object' || !meta.sse.path)
    return meta
  return {
    ...meta,
    sse: {
      ...meta.sse,
      path: relative(base, meta.sse.path),
    },
  }
}

/**
 * Resolve the shared hub context: reuse a caller-supplied one, or build an
 * h3-backed context that serves the hub's connection meta under every frame.
 */
async function resolveHubContext(
  options: InitHubOptions,
  app: H3,
  cwd: string,
  api: InstanceShellApi,
  mountStaticHandler: typeof import('devframe/utils/serve-static').mountStaticHandler,
): Promise<DevframeHubContext> {
  if (options.context && options.devframes?.length)
    throw diagnostics.DF8002()
  if (options.context)
    return options.context

  const h3Host = createH3DevframeHost({
    origin: () => api.origin() ?? 'http://localhost',
    appName: 'devframes',
    workspaceRoot: cwd,
    mount: (mountBase, dir) => {
      // `cwd` is the project the hub serves, which may differ from the
      // process directory; the remote-assets install hint must name that
      // project's package manager.
      mountStaticHandler(app, mountBase, dir, { cwd })
    },
  })
  const host = {
    ...h3Host,
    ...(options.getStorageDir
      ? { getStorageDir: options.getStorageDir }
      : {}),
    /**
     * Serve the hub's own connection meta under every mounted frame's
     * base, so each SPA discovers the shared RPC endpoint via its
     * relative `./__connection.json` fetch; the meta's WS path is
     * hub-base-absolute, so it resolves to the one shared socket no
     * matter how deep the frame base is.
     */
    mountConnectionMeta: (frameBase: string) => {
      app.use(joinURL(frameBase, DEVFRAME_CONNECTION_META_FILENAME), () => withRelativeSsePath(api.connectionMeta(), frameBase))
    },
  }
  const context = await createHubContext({
    cwd,
    workspaceRoot: cwd,
    mode: 'dev',
    host,
    ...(options.rpcDeclarations
      ? { builtinRpcDeclarations: options.rpcDeclarations }
      : {}),
  })
  api.ownTracing(context.tracing)
  return context
}

/**
 * Initiate a hub instance: the whole multi-devframe devtools surface
 * behind one framework-agnostic, web-standard handler. Every mounted
 * devframe shares one context (merged RPC registry, shared state, docks /
 * terminals / messages / commands), one WebSocket transport, and one Auth;
 * the instance serves each frame's SPA at `<base><id>/`, the discovery
 * endpoints (`__connection.json`, `__index.json`, `__client-imports.js`),
 * the aggregate MCP route, and whatever the {@link DevframeHubUi} slot
 * provides, while the hub itself stays headless.
 *
 * The factory is synchronous and initializes eagerly, and binds no port of
 * its own: the WebSocket follows `server` / `ws` (see
 * {@link InitHubOptions.ws}), or waits for the host to hand upgrades over
 * through {@link HubInstance.attach}.
 */
export function initHub(options: InitHubOptions): HubInstance {
  const base = normalizeHubBase(options.base)
  const baseNoSlash = base.slice(0, -1)
  const cwd = options.cwd ?? process.cwd()
  const rendererRegistrations = resolveRendererRegistrations(options.renderers ?? [])
  const useCustomBannerAuth = options.auth !== false && typeof options.auth !== 'object' && !!options.ui?.authBanner
  let createAuthFn: typeof import('devframe/recipes/interactive-auth').createInteractiveAuth | undefined
  let mountStatic: typeof import('devframe/utils/serve-static').mountStaticHandler | undefined

  const shell = createInstanceShell<DevframeHubContext>({
    base,
    host: options.host,
    origin: options.origin,
    /**
     * `false`/an explicit handler are the caller's own call, passed through
     * as-is; `true`/unset both mean "gate with the defaults", so the handler
     * is built lazily from `ctx` either way, taking the UI slot's
     * `authBanner` (e.g. `createUi()`'s branded box) without the caller
     * wiring `auth` themselves.
     */
    auth: useCustomBannerAuth
      ? (ctx: DevframeHubContext) => createAuthFn!(ctx, { banner: options.ui?.authBanner })
      : options.auth,
    server: options.server,
    ws: options.ws,
    sse: options.sse,
    allowedOrigins: options.allowedOrigins,
    destroyUnmatchedUpgrades: options.destroyUnmatchedUpgrades,
    register: resolveInstanceRegister(options.register, {
      id: options.name ?? 'devframes-hub',
      ...(options.name !== undefined
        ? { name: options.name }
        : {}),
      rootDir: cwd,
    }),
    /**
     * One meta document is served from the hub base *and* from every frame
     * base, so the advertised WS path has to be base-absolute to resolve to
     * the same socket from any depth.
     */
    absoluteWsPath: true,
    resolveSidecarPort: async (sidecarHost) => {
      const { getPort } = await import('get-port-please')
      return getPort({
        port: 9777,
        portRange: [9777, 9877],
        host: sidecarHost,
      })
    },
    onMetaUnavailable: () => {
      throw diagnostics.DF8003()
    },

    async init(api) {
      const app = api.app
      const [{ mountStaticHandler }, authMod] = await Promise.all([
        import('devframe/utils/serve-static'),
        useCustomBannerAuth
          ? import('devframe/recipes/interactive-auth')
          : undefined,
      ])
      mountStatic = mountStaticHandler
      if (authMod)
        createAuthFn = authMod.createInteractiveAuth
      const ctx = await resolveHubContext(options, app, cwd, api, mountStaticHandler)

      // Publish the host's bare-specifier resolution template before anything
      // registers a dock, so the docks host's bare-specifier capability check
      // (`DF8111`) already sees it; the shell serializes `ctx.staticConfig`
      // into `ConnectionMeta.configs` after this `init` returns.
      if (options.clientModuleResolution) {
        ctx.staticConfig.dock = {
          ...ctx.staticConfig.dock,
          clientModuleResolution: options.clientModuleResolution,
        }
      }

      const devframes = await resolveDevframesInput(options.devframes ?? [])
      // Host-level services declared on `initHub` join the pre-setup
      // collection alongside every devframe's own declared services.
      for (const input of options.services ?? [])
        void ctx.services.install(input)
      ctx.tracing._applyOptions(options.tracing)
      const setups = await mountDevframes(ctx, devframes, base)

      // Construct every collected service once, then run the setups, so a
      // devframe's setup consumes services (its own or another devframe's)
      // synchronously via `ctx.services.get`.
      await ctx.services.ready()
      for (const run of setups)
        await run()

      await options.configure?.(ctx)

      // The UI slot publishes its own static config (branding, dock
      // preferences, …) into `ctx.staticConfig`, run last so it can see the
      // installed devframes. The instance shell serializes `ctx.staticConfig`
      // into the connection meta right after this `init` returns.
      await options.ui?.setup?.(ctx)

      // Publish the authoritative renderer manifest, including an empty one.
      // Each `importFrom` is base-absolute so it resolves to the served module
      // from any page depth. Clients import a module lazily the first time a
      // dock of that type mounts.
      const manifest: Record<string, ClientScriptEntry> = {}
      for (const registration of rendererRegistrations) {
        manifest[registration.type] = {
          importFrom: joinURL(base, '__renderers', `${registration.type}.mjs`),
          ...(registration.importName
            ? { importName: registration.importName }
            : {}),
        }
      }
      const manifestState = await ctx.rpc.sharedState.get<Record<string, ClientScriptEntry>>(
        DOCK_RENDERERS_STATE_KEY,
        { initialValue: manifest },
      )
      if (manifestState.value() !== manifest)
        manifestState.mutate(() => manifest)

      // Aggregate MCP: one Streamable-HTTP endpoint over the shared
      // context's whole registry. The omitted `'auto'` default mounts when
      // the agent surface is non-empty AND `@devframes/agentic` is installed
      // (missing peer: one DF0078 warning); an explicit setting throws
      // DF0079 without the peer. Origin-only unless the config opts into a
      // bearer/callback.
      const mcpSetting = options.mcp ?? 'auto'
      let mcpModule: AgenticMcpModule | undefined
      let mcpConfig: ResolvedMcpConfig | undefined
      if (mcpSetting === 'auto') {
        mcpModule = await loadAutoMcpAdapter(ctx.agent)
        if (mcpModule)
          mcpConfig = { authorization: false }
      }
      else {
        mcpConfig = resolveMcpConfig(mcpSetting)
      }
      if (!mcpConfig)
        return { context: ctx }

      const mcpRoute = withoutLeadingSlash(mcpConfig.path ?? DEVFRAME_MCP_ROUTE)
      mcpModule ??= await importAgenticMcp()
      const mounted = mcpModule.mountMcpHttp(app, ctx, joinURL(base, mcpRoute), {
        serverName: options.name ?? 'devframes-hub',
        serverVersion: options.version ?? '0.0.0',
        exposeSharedState: mcpConfig.exposeSharedState ?? true,
        instructions: mcpConfig.instructions,
        resourceTemplates: mcpConfig.resourceTemplates,
        onResourcesChanged: mcpConfig.onResourcesChanged,
        prompts: mcpConfig.prompts,
        authorization: mcpConfig.authorization,
        allowedOrigins: mcpConfig.allowedOrigins,
      })
      return {
        context: ctx,
        mcp: { path: mcpRoute },
        dispose: mounted.dispose,
      }
    },

    mount(ctx, meta, api) {
      const app = api.app
      // `meta.configs` already carries whatever `ctx.staticConfig` collected
      // during init: the UI slot's `setup(ctx)` (branding, dock preferences,
      // …) and any devframe's own contributions. Nothing to add here.

      // Hub-level discovery endpoints, registered before the viewer's static
      // mount so its SPA-fallback can't swallow them.
      app.use(joinURL(base, DEVFRAME_CONNECTION_META_FILENAME), () => withRelativeSsePath(meta, base))

      const indexDocument = (): Record<string, unknown> => ({
        name: options.name,
        version: options.version,
        base,
        frames: ctx.frames.map(({ id, base, title }) => ({ id, base, title })),
        endpoints: {
          connection: DEVFRAME_CONNECTION_META_FILENAME,
          clientImports: DEVFRAME_DOCK_IMPORTS_FILENAME,
          index: '__index.json',
          websocket: meta.websocket,
          ...(meta.mcp
            ? { mcp: meta.mcp.path }
            : {}),
          ...(options.ui?.embedded
            ? { embedded: 'embedded.js' }
            : {}),
        },
      })
      app.use(joinURL(base, '__index.json'), () => indexDocument())

      app.use(joinURL(base, DEVFRAME_DOCK_IMPORTS_FILENAME), (event) => {
        event.res.headers.set('Content-Type', 'text/javascript; charset=utf-8')
        event.res.headers.set('Cache-Control', 'no-store')
        return renderClientImportsModule(ctx)
      })

      if (options.ui?.embedded) {
        const entry = resolve(options.ui.embedded.entry)
        // Buffered rather than streamed: the bootstrap is a single ~1 MB file
        // read per request in dev, and a buffered body survives every host's
        // request bridging (dev-server worker proxies included).
        app.use(joinURL(base, 'embedded.js'), async (event) => {
          event.res.headers.set('Content-Type', 'text/javascript; charset=utf-8')
          event.res.headers.set('Cache-Control', 'no-store')
          return await readFile(entry)
        })
      }

      // Renderer modules: each registration's prebuilt bundle, buffered like
      // `embedded.js` (a single self-contained file read per request in dev;
      // a buffered body survives every host's request bridging).
      for (const registration of rendererRegistrations) {
        app.use(joinURL(base, '__renderers', `${registration.type}.mjs`), async (event) => {
          event.res.headers.set('Content-Type', 'text/javascript; charset=utf-8')
          event.res.headers.set('Cache-Control', 'no-store')
          return await readFile(registration.file)
        })
      }

      // UI-owned assets, served from memory. Registered before the viewer's
      // SPA catch-all so these exact routes win, mirroring the discovery
      // endpoints above.
      for (const [key, produce] of Object.entries(options.ui?.assets ?? {})) {
        app.use(joinURL(base, key), (event) => {
          event.res.headers.set('Content-Type', assetContentType(key))
          event.res.headers.set('Cache-Control', 'no-store')
          return produce()
        })
      }

      if (options.ui?.viewer) {
        // The viewer SPA owns the hub base (mounted last, so exact routes above
        // win; frame mounts are longer prefixes and route ahead of it).
        mountStatic!(app, base, resolve(options.ui.viewer.distDir))
      }
      else {
        // Headless root: the index document, so the base is never a dead end.
        app.use(baseNoSlash, () => indexDocument())
        app.use(base, () => indexDocument())
      }
    },
  })

  return {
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
}
