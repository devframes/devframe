import type { CAC } from 'cac'
import type { CliFlagsSchema } from '../adapters/flags'
import type { DevframeAuthHandler } from '../node/auth/handler'
import type { DevframeNodeContext } from './context'
import type { McpPrompt, McpResourcesChangedHook, McpResourceTemplate } from './mcp'
import type { StaticAssetsSource } from './remote-assets'
import type { DevframeServiceInput } from './services'
import type { DevframeTracingOptions } from './tracing'

/**
 * Deployment kind: hosted adapters (`vite`, `embedded`) share an origin and
 * default to `/__<id>/`; standalone adapters (`cli`, `build`) default to `/`.
 */
export type DevframeDeploymentKind = 'standalone' | 'hosted'

/**
 * Hub deduplication strategy for duplicate devframe `id`s:
 * `'warn'` (default, keep first and emit `DF8105`), `'silent'`, `'throw'`,
 * or `'duplicate'` (coexist under disambiguated dock ids).
 */
export type DevframeDuplicationStrategy = 'warn' | 'silent' | 'throw' | 'duplicate'

/**
 * RPC WebSocket binding and `__connection.json` advertisement options.
 * Precedence: `url` > `port` > `route`.
 */
export interface DevframeWsOptions {
  /** Relative upgrade route segment. @default '__ws' */
  route?: string
  /** Bind on a dedicated port on the page hostname. Implies {@link sidecar}. */
  port?: number
  /** Start a side-car WS server on a free port (for hosts without upgrade hooks). */
  sidecar?: boolean
  /** Fixed `ws://`/`wss://` URL advertised verbatim (takes precedence over `port`/`route`). */
  url?: string
}

/**
 * SSE RPC endpoint options (enabled alongside WS by default).
 * Pass `sse: false` to disable, or `ws: false` for SSE-only (`backend: 'sse'`).
 */
export interface DevframeSseOptions {
  /** Relative route segment. @default '__sse' */
  route?: string
}

/**
 * Optional identity check layered after the MCP origin gate:
 * - bearer token string (constant-time `Authorization: Bearer <token>`, from an env var)
 * - `(request) => boolean | Promise<boolean>` callback (cannot relax the origin gate)
 * - `false` (default): origin-only, trusting same-machine callers
 */
export type McpAuthorization
  = | string
    | ((request: Request) => boolean | Promise<boolean>)
    | false

/**
 * Route-based MCP mounting setting:
 * - `'auto'` (default): mount when an agent API exists and `@devframes/agentic` is installed (warns `DF0078` if missing)
 * - `true`: always mount at `__mcp` (throws `DF0079` if peer missing)
 * - `false`: never mount or probe
 * - {@link McpRouteOptions}: always mount with custom options
 */
export type McpSetting = boolean | 'auto' | McpRouteOptions

/** Configuration for the Streamable-HTTP MCP route mounted on the dev server. */
export interface McpRouteOptions {
  /** Relative route segment. @default '__mcp' */
  path?: string
  /** Optional identity check evaluated after the origin gate. @default false */
  authorization?: McpAuthorization
  /**
   * Extra allowed `Origin` values beyond loopback (DNS-rebinding protection).
   * Pass `false` to disable origin checks (not recommended). Pair wider origins
   * with {@link authorization}.
   */
  allowedOrigins?: readonly string[] | false
  /**
   * Shared-state keys exposed via `devframe_state_read` and `devframe://state/<key>`:
   * `true` (default, all), `false` (none), or a key predicate.
   */
  exposeSharedState?: boolean | ((key: string) => boolean)
  /** Usage guidance sent in MCP `initialize` and `server/discover` results. */
  instructions?: string
  /** Resource templates served via `resources/templates/list` and `resources/read` (tried after built-in URIs). */
  resourceTemplates?: McpResourceTemplate[]
  /** Subscription hook; call `notify()` to send `notifications/resources/list_changed`. Returns cleanup fn. */
  onResourcesChanged?: McpResourcesChangedHook
  /** Prompt templates served via `prompts/list` and `prompts/get`. */
  prompts?: McpPrompt[]
}

export interface DevframeCliOptions {
  /** Binary name; default: the devframe's `id`. */
  command?: string
  /** Preferred port for the dev server (default 9999). */
  port?: number
  /** Port scan range, forwarded to `get-port-please`. */
  portRange?: [number, number]
  /** Prefer a random open port. */
  random?: boolean
  /** Default host to bind to; `--host` overrides. */
  host?: string
  /**
   * Auto-open the browser when the dev server starts.
   * `true` opens the resolved origin; a string opens that relative path.
   * The `--open` / `--no-open` flags override this.
   */
  open?: boolean | string
  /**
   * Standalone dev-server auth: `true` (default, interactive OTP), `false` (no
   * gate, localhost-only; `--no-auth`), or a custom {@link DevframeAuthHandler}.
   * Hosted adapters ignore this and use host auth.
   *
   * @default true
   */
  auth?: boolean | DevframeAuthHandler
  /** RPC WebSocket options, or `false` for SSE-only (`backend: 'sse'`). */
  ws?: DevframeWsOptions | false
  /** SSE RPC options (enabled by default); pass `false` to disable. */
  sse?: boolean | DevframeSseOptions
  /** CAC hook called after built-in commands register and before `createCac`'s `configureCli`. */
  configure?: (cli: CAC) => void
  /** Typed `dev` command flags validated via Standard Schema ({@link defineCliFlags} / {@link InferCliFlags}). */
  flags?: CliFlagsSchema
}

/**
 * Default dock attributes for the iframe entry synthesized by `ctx.install`.
 * Merged beneath per-mount `dock` overrides; ignored by standalone adapters.
 */
export interface DevframeDockDefaults {
  /** Dock entry title. Defaults to `DevframeDefinition.name`. */
  title?: string
  /** Translations of `title` by BCP 47 tag; see `@devframes/hub`'s `resolveTitle()`. */
  titleLocales?: Record<string, string>
  /** Dock entry icon. Defaults to `DevframeDefinition.icon`. */
  icon?: string | { light: string, dark: string }
  /**
   * Sort weight within the dock; higher sorts earlier.
   * @default 0
   */
  defaultOrder?: number
  /**
   * Category the entry groups under in the dock.
   * @default 'default'
   */
  category?: string
  /** Conditional-visibility `when` expression. Set `'false'` to hide unconditionally. */
  when?: string
  /** Render-only visibility expression; hides the dock button while keeping the entry registered and reachable. */
  visibility?: string
  /** Badge text rendered on the dock icon. */
  badge?: string
  /** Id of the dock group this entry belongs to. */
  groupId?: string
  /**
   * Page script imported into the host page. Absolute paths are served by the
   * hub under the mount base; URLs and bare specifiers pass through.
   */
  clientScript?: {
    /**
     * Initialize after RPC trust without waiting for dock activation.
     * @default false
     */
    eager?: boolean
    /** Absolute filesystem path, served URL, or bare npm specifier. */
    importFrom: string
    /**
     * Named export to import.
     * @default 'default'
     */
    importName?: string
  }
}

/** Runtime metadata passed to `setup(ctx, info)`. */
export interface DevframeSetupInfo {
  /** Parsed CLI flags from the CLI adapter. */
  flags?: Record<string, unknown>
}

export interface DevframeDefinition {
  id: string
  name: string
  /** Semver version shown in hub UIs and diagnostics. */
  version: string
  /** npm package name (e.g. `@scope/my-tool`). */
  packageName: string
  /**
   * Module `import.meta.url` used as the dependency resolution base for remote
   * {@link clientAssets} (default `resolveFrom`) and declared {@link services}.
   */
  importMetaUrl?: string
  /** Project homepage or documentation URL. */
  homepage: string
  /** One-line summary of the tool. */
  description: string
  icon?: string | { light: string, dark: string }
  /** Default dock attributes for hub mounts (`ctx.install`); ignored standalone. */
  dock?: DevframeDockDefaults
  /** Mount path override. Default: `/` standalone, `/__<id>/` hosted. */
  basePath?: string
  /**
   * Hub deduplication strategy when another mounted devframe shares this `id`.
   * @default 'warn'
   */
  duplicationStrategy?: DevframeDuplicationStrategy
  /**
   * Supported runtimes: `build: false` skips the `build` CLI subcommand, throws
   * `DF0042` in `createBuild` (unless `force: true`), and skips the devframe in
   * `buildHub`. `dev: false` throws `DF0058` in `createDevServer` (unless `force: true`).
   */
  capabilities?: {
    dev?: boolean
    build?: boolean
  }
  /**
   * Wire services consumed by this devframe. Queued before `setup(ctx)` and
   * constructed once at `ctx.services.ready()` with merged options.
   */
  services?: DevframeServiceInput[]
  /** Node.js Tracing Channels registered via `ctx.tracing.register()` before `setup(ctx)`. */
  tracing?: DevframeTracingOptions
  /** Built SPA UI: local directory path or {@link StaticAssetsSource} remote package. */
  clientAssets?: StaticAssetsSource
  /** RPC-level configuration. */
  rpc?: DevframeRpcOptions
  /** Node-side setup entrypoint run in every runtime. */
  setup: (ctx: DevframeNodeContext, info?: DevframeSetupInfo) => void | Promise<void>
  cli?: DevframeCliOptions
}

export interface DevframeRpcOptions {
  /**
   * RPC methods owned elsewhere (such as wire services) to bake into static
   * builds. Bare ids bake the no-arg call; `{ method, inputs }` bakes each
   * argument tuple (first tuple becomes the fallback).
   */
  snapshot?: DevframeSnapshotRpcEntry[]
}

/** Argument-tuples to bake for a {@link DevframeSnapshotRpcEntry}, or a provider that computes them at build time. */
export type DevframeSnapshotRpcInputs
  = readonly (readonly unknown[])[]
    | ((ctx: DevframeNodeContext) => readonly (readonly unknown[])[] | Promise<readonly (readonly unknown[])[]>)

/**
 * One {@link DevframeRpcOptions.snapshot} entry: a bare method id (bakes
 * the no-argument call) or a method plus the argument-tuples to bake.
 */
export type DevframeSnapshotRpcEntry
  = string
    | { method: string, inputs: DevframeSnapshotRpcInputs }
