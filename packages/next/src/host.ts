import type { ConnectionMeta, DevframeHost, DevframeNodeContext, DevframeStorageScope, McpAuthorization, McpPrompt, McpResourcesChangedHook, McpResourceTemplate } from 'devframe'
import { DEVFRAME_CONNECTION_META_FILENAME } from 'devframe/constants'
import { importAgenticMcp } from 'devframe/internal'
import { serveStaticHandler } from 'devframe/utils/serve-static'
import { H3 } from 'h3'

export interface CreateDevframeNextHostOptions {
  /** Public origin of the Next app (e.g. `http://localhost:3000`) for {@link DevframeHost.resolveOrigin}. */
  resolveOrigin: () => string
  /** Storage directory resolver per {@link DevframeHost.getStorageDir}. */
  getStorageDir: (scope: DevframeStorageScope) => string
  /** Initial connection meta; publish later with {@link DevframeNextHost.setConnectionMeta} once side-car starts. */
  connectionMeta?: ConnectionMeta
}

export interface DevframeNextHostMcpOptions {
  /** Optional identity check layered after the origin gate (default `false`, origin-only). See {@link McpAuthorization}. */
  authorization?: McpAuthorization
  /** Name reported in the MCP handshake. @default 'devframe (next)' */
  serverName?: string
  /** Version reported in the MCP handshake. @default '0.0.0' */
  serverVersion?: string
  /** Expose shared-state keys as MCP resources and `devframe:state:read`. @default true */
  exposeSharedState?: boolean | ((key: string) => boolean)
  /** Usage guidance sent in the MCP handshake. */
  instructions?: string
  /** Resource templates served via `resources/templates/list` and `resources/read`. */
  resourceTemplates?: McpResourceTemplate[]
  /** Subscription hook; `notify()` sends `notifications/resources/list_changed`. */
  onResourcesChanged?: McpResourcesChangedHook
  /** Prompt templates served via `prompts/list` and `prompts/get`. */
  prompts?: McpPrompt[]
  /** Allowed origins beyond loopback (`false` disables the origin gate; `Origin`-less requests are rejected). */
  allowedOrigins?: readonly string[] | false
}

export interface DevframeNextHost {
  /** {@link DevframeHost} backed by {@link fetch}. */
  host: DevframeHost
  /** WHATWG `fetch` handler serving mounted SPAs and `<base>/__connection.json` for a Next App Router route. */
  fetch: (request: Request) => Promise<Response>
  /** Publish connection meta once the RPC/WS server is ready (answers `503` until set). */
  setConnectionMeta: (meta: ConnectionMeta) => void
  /**
   * Mount an in-process Streamable-HTTP MCP endpoint at `path` via `@devframes/agentic/mcp`
   * (lazy optional peer; throws `DF0079` if missing).
   */
  mountMcp: (
    ctx: DevframeNodeContext,
    path: string,
    options?: DevframeNextHostMcpOptions,
  ) => Promise<{ dispose: () => Promise<void> }>
}

const META_SUFFIX = `/${DEVFRAME_CONNECTION_META_FILENAME}`

/** Drop trailing slashes from a mount base (`/__git/` → `/__git`). */
function stripTrailingSlash(base: string): string {
  return base.replace(/\/+$/, '')
}

/**
 * Build a Node-runtime {@link DevframeHost} for a Next.js App Router app that
 * hosts one or more devframes, plus the single `fetch` handler its catch-all
 * route delegates to.
 *
 * This is the hosted-adapter counterpart to `devframeViteBridge` for the Next
 * runtime, which (being webpack/Turbopack rather than Vite) can't reuse the
 * Vite middleware path. Instead of hand-rolling static serving in a route
 * handler, static mounts are registered on an internal h3 app and served
 * through devframe's shared `serveStaticHandler` (`app.fetch` makes h3 a
 * WHATWG-`fetch` handler, exactly what an App Router route returns).
 *
 * Pins Node runtime (`export const runtime = 'nodejs'` in the route) because
 * the static handler streams from the filesystem.
 */
export function createDevframeNextHost(
  options: CreateDevframeNextHostOptions,
): DevframeNextHost {
  const app = new H3()
  const metaBases = new Set<string>()
  const mcpMounts = new Map<string, { fetch: (request: Request) => Promise<Response> }>()
  let connectionMeta = options.connectionMeta

  const host: DevframeHost = {
    mountStatic(base, distDir) {
      // h3's sub-app mount matches on segment boundaries and strips `base`
      // from the path, so the static handler sees paths relative to `distDir`,
      // the same longest-prefix behavior the hand-rolled registry did.
      const staticApp = new H3()
      staticApp.use(serveStaticHandler(distDir))
      app.mount(stripTrailingSlash(base), staticApp)
    },
    mountConnectionMeta(base) {
      metaBases.add(stripTrailingSlash(base))
    },
    resolveOrigin: options.resolveOrigin,
    getStorageDir: options.getStorageDir,
  }

  async function fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)

    // MCP endpoints answer before the static handler for the same reason as
    // the connection meta below: SPA fallback must not swallow them.
    const mcp = mcpMounts.get(stripTrailingSlash(pathname))
    if (mcp)
      return mcp.fetch(request)

    // Answer `<base>/__connection.json` before the static handler runs, since a
    // mounted SPA's SPA-fallback would otherwise resolve the miss to
    // `index.html` and swallow the discovery request.
    if (pathname.endsWith(META_SUFFIX)
      && metaBases.has(pathname.slice(0, -META_SUFFIX.length))) {
      if (!connectionMeta)
        return new Response(null, { status: 503 })
      return Response.json(connectionMeta)
    }

    const response = await app.fetch(request)
    // Normalize a miss to a bare 404. An unmounted path falls through to h3's
    // default handler, which returns a JSON error body; for an asset host a
    // body-less 404 is cleaner and matches a plain static server.
    if (response.status === 404)
      return new Response(null, { status: 404 })
    return response
  }

  return {
    host,
    fetch,
    setConnectionMeta(meta) {
      connectionMeta = meta
    },
    async mountMcp(ctx, path, mcpOptions = {}) {
      const { createMcpFetchHandler } = await importAgenticMcp()
      const handler = createMcpFetchHandler(ctx, {
        serverName: mcpOptions.serverName ?? 'devframe (next)',
        serverVersion: mcpOptions.serverVersion ?? '0.0.0',
        exposeSharedState: mcpOptions.exposeSharedState ?? true,
        instructions: mcpOptions.instructions,
        resourceTemplates: mcpOptions.resourceTemplates,
        onResourcesChanged: mcpOptions.onResourcesChanged,
        prompts: mcpOptions.prompts,
        authorization: mcpOptions.authorization,
        allowedOrigins: mcpOptions.allowedOrigins,
      })
      const key = stripTrailingSlash(path)
      mcpMounts.set(key, handler)
      return {
        dispose: async () => {
          mcpMounts.delete(key)
          await handler.dispose()
        },
      }
    },
  }
}
