import type { DevframeAgentHost } from './agent'
import type { DevframeDiagnosticsHost } from './diagnostics'
import type { DevframeHost } from './host'
import type { DevframeScopedNodeContext, SettingsForNamespace } from './scope'
import type { DevframeServicesHost } from './services'
import type { DevframeTracingHost } from './tracing'
import type { DevframeViewHost } from './views'

export interface DevframeCapabilities {
  rpc?: boolean
  views?: boolean
}

/** Framework-neutral node context: RPC, views, diagnostics, agent, services, and tracing. */
export interface DevframeNodeContext {
  readonly workspaceRoot: string
  readonly cwd: string
  /** `'dev'` for live interactive sessions; `'build'` for one-shot static snapshot builds. */
  readonly mode: 'dev' | 'build'
  /** Host runtime abstraction (`mountStatic`, `resolveOrigin`, `getStorageDir`). */
  host: DevframeHost
  rpc: import('./rpc').RpcFunctionsHost
  views: DevframeViewHost
  /** Structured diagnostics host wrapping `nostics`. */
  diagnostics: DevframeDiagnosticsHost
  /** Agent host aggregating MCP-exposed tools and resources. */
  agent: DevframeAgentHost
  /** Typed, namespaced cross-devframe service registry ({@link DevframeServicesRegistry}). */
  services: DevframeServicesHost
  /** Node.js Tracing Channel host. */
  tracing: DevframeTracingHost
  /**
   * Non-reactive boot-time config serialized once into {@link ConnectionMeta.configs}.
   * Mutate only during `setup(ctx)`.
   */
  staticConfig: Partial<DevframeConnectionConfigsRegistry>
  /**
   * Return a namespace-scoped context prefixing RPC ids, shared-state keys, and
   * streaming channels with `<namespace>:` and exposing typed `settings`.
   * Pass `null` or `''` for the base context.
   */
  scope: {
    <NS extends string>(namespace: NS): DevframeScopedNodeContext<NS, SettingsForNamespace<NS>>
    (namespace?: null | ''): DevframeNodeContext
  }
}

/**
 * Proxy-safe WebSocket endpoint descriptor. `path` resolves relative to
 * `__connection.json` on the page's own origin; set `port`/`host` only for a
 * cross-origin or side-car socket.
 */
export interface ConnectionMetaWebsocket {
  /** Relative path (default `__ws`) resolved against `__connection.json`, or `/...` against page origin. */
  path?: string
  /** Port override combined with page hostname unless `host` is set. */
  port?: number
  /** Host override (`hostname[:port]`) for a cross-origin endpoint. */
  host?: string
}

/** Proxy-safe SSE endpoint descriptor (`http(s)://`), mirroring {@link ConnectionMetaWebsocket}. */
export interface ConnectionMetaSse {
  /** Relative path (default `__sse`) resolved against `__connection.json`, or `/...` against page origin. */
  path?: string
  /** Port override combined with page hostname unless `host` is set. */
  port?: number
  /** Host override (`hostname[:port]`) for a cross-origin endpoint. */
  host?: string
}

export interface ConnectionMeta {
  /** Primary RPC transport (`websocket` / `sse`), `static` (baked dump), or `none`. */
  backend: 'websocket' | 'sse' | 'static' | 'none'
  /** WebSocket endpoint: object descriptor, port number, or URL/path string. */
  websocket?: number | string | ConnectionMetaWebsocket
  /** SSE endpoint (`GET` stream, `POST` calls): object descriptor or URL/path string. */
  sse?: string | ConnectionMetaSse
  /** Route-based MCP Streamable-HTTP endpoint (`path` relative to `__connection.json`; optional side-car `port`). */
  mcp?: { path: string, port?: number }
  /** Method names with `jsonSerializable: true` (strict JSON wire encoding; others use structured-clone). */
  jsonSerializableMethods?: string[]
  /**
   * Owning `__connection.json` URL for resolving relative paths in inherited or
   * static per-frame connection metadata.
   */
  baseUrl?: string
  /**
   * Pre-issued bearer token for hub-controlled per-frame metadata only.
   * Never emit in a publicly reachable standalone `__connection.json`.
   */
  authToken?: string
  /**
   * Session-scoped bearer token for trusted external viewers to register their
   * origin before opening the WebSocket. Keep same-origin until verified.
   */
  viewerOriginToken?: string
  /**
   * Read-only boot-time config merged by package via {@link DevframeConnectionConfigsRegistry}.
   * For mutable, synced state, use {@link DevframeSettingsRegistry} or shared state.
   */
  configs?: Partial<DevframeConnectionConfigsRegistry>
}

/** Augmentation point for {@link ConnectionMeta.configs} (`@devframes/hub` adds `dock`; `@devframes/hub-ui` adds `ui`). */
export interface DevframeConnectionConfigsRegistry {}
