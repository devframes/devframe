import type { DevframeDefinition, McpSetting } from 'devframe'
import type { DevframeInstance } from 'devframe/initiate'
import type { DevframeAuthHandler } from 'devframe/node/auth'
import type { WsOriginRegistry } from 'devframe/rpc/transports/ws-server'
import type { IncomingMessage, Server as NodeHttpServer, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import process from 'node:process'
import { initDevframe } from 'devframe/initiate'
import { diagnostics, normalizeBasePath, resolveBasePath } from 'devframe/internal'
import { resolveStaticAssetsSource } from 'devframe/utils/remote-assets'
import { serveStaticNodeMiddleware } from 'devframe/utils/serve-static'
import { join, resolve } from 'pathe'

/** Minimal structural slice of `ViteDevServer` used by devframe Vite plugins. */
export interface DevframeViteDevServerLike {
  middlewares: {
    use: ((path: string, handler: (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => void) => void)
      & ((handler: (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => void) => void)
  }
  /** Structural to accept Vite's `http.Server | Http2SecureServer | null`. */
  httpServer?: { once: (event: 'close', listener: () => void) => unknown } | null
}

/** Vite `Plugin` for devframe serve-only hooks. */
export type DevframeVitePlugin = Plugin

export interface DevframeVitePluginOptions {
  /** Mount base (default `def.basePath ?? '/__<id>/'`); relative paths like `'./'` normalize to absolute. */
  base?: string
}

/**
 * Statically mount `def.clientAssets` at `options.base` inside a Vite dev
 * server without starting an RPC server (use {@link devframeViteBridge} for live RPC).
 */
export function devframeVitePlugin(d: DevframeDefinition, options: DevframeVitePluginOptions = {}): DevframeVitePlugin {
  const base = normalizeMountBase(options.base ?? resolveBasePath(d, 'hosted'))
  const distDir = d.clientAssets

  return {
    name: `devframe:${d.id}`,
    apply: 'serve',
    configureServer(server: DevframeViteDevServerLike) {
      if (!distDir)
        return
      const source = resolveStaticAssetsSource(distDir, join(process.cwd(), 'node_modules', `.${d.id}`, 'devframe'), d.importMetaUrl)
      server.middlewares.use(base, serveStaticNodeMiddleware(typeof source === 'string'
        ? resolve(source)
        : source))
    },
  }
}

export interface DevframeViteBridgeOptions {
  /** Mount base (default `def.basePath ?? '/__<id>/'`); relative paths normalize to absolute. */
  base?: string
  /** Pin a side-car WS port instead of sharing Vite's HTTP server. */
  port?: number
  /** Side-car bind host (default `def.cli?.host ?? 'localhost'`). */
  host?: string
  /** Flag bag forwarded to `def.setup(ctx, { flags })`. */
  flags?: Record<string, unknown>
  /**
   * Auth gate for the bridged RPC endpoint: interactive OTP by default (unless
   * `cli.auth` opts out), custom {@link DevframeAuthHandler}, or `false` for localhost.
   *
   * @default gated (interactive OTP unless `cli.auth` opts out)
   */
  auth?: boolean | DevframeAuthHandler
  /** Route-based MCP endpoint at `<base>__mcp` (default `'auto'`). */
  mcp?: McpSetting
  /** Extra allowed WS origins beyond loopback, or `false` to disable. Forwarded to `initDevframe`. */
  allowedOrigins?: readonly string[] | WsOriginRegistry | false
}

/**
 * Bridge a devframe's RPC/WebSocket backend into a Vite dev server that owns
 * the SPA (`clientAssets` is not mounted). Serves `__connection.json`, `__ws`,
 * and optional `__mcp` via {@link initDevframe}. Gates with interactive OTP by default.
 */
export function devframeViteBridge(d: DevframeDefinition, options: DevframeViteBridgeOptions = {}): DevframeVitePlugin {
  const base = normalizeMountBase(options.base ?? resolveBasePath(d, 'hosted'))
  let instance: DevframeInstance | undefined

  return {
    name: `devframe:${d.id}`,
    apply: 'serve',
    async configureServer(server: DevframeViteDevServerLike) {
      // Vite re-invokes `configureServer` on each restart cycle; close
      // the prior handle so we don't leak the WS transport. Silent catch,
      // since a stale handle's close failure shouldn't block a fresh start.
      await instance?.close().catch(() => {})
      instance = undefined

      try {
        const created = initDevframe(d, {
          base,
          /**
           * The host app owns the SPA in bridge mode, so never mount the
           * definition's own client assets here.
           */
          distDir: false,
          flags: options.flags,
          host: options.host,
          // Pinned port → explicit side-car. Otherwise share Vite's own
          // HTTP server; a middleware-mode Vite (no httpServer) has no
          // upgrade to share, so ask for an auto-port side-car instead.
          ...(options.port != null
            ? {
                ws: { port: options.port },
              }
            : server.httpServer
              // `initDevframe`'s `server` option shares a real
              // `node:http` server's WS upgrade listener; Vite's dev
              // server is always one in practice (never the HTTP/2
              // variant `ViteDevServer['httpServer']` also allows for).
              ? { server: server.httpServer as NodeHttpServer }
              : {
                  ws: { sidecar: true },
                }),
          /**
           * Gate by default: an unset `auth` defers to the handler
           * (devframe's interactive OTP unless `cli.auth` opts out) rather
           * than leaving the socket ungated. `false` opts out explicitly.
           */
          auth: options.auth,
          mcp: options.mcp,
          allowedOrigins: options.allowedOrigins,
        })
        server.middlewares.use(created.nodeMiddleware)
        await created.ready
        instance = created
      }
      catch (e) {
        diagnostics.DF0033({
          id: d.id,
          reason: String(e),
          cause: e as Error,
        }, { method: 'warn' })
        return
      }

      server.httpServer?.once('close', () => {
        void instance?.close().catch(() => {})
      })
    },

    async closeBundle() {
      await instance?.close().catch(() => {})
      instance = undefined
    },
  }
}

export interface DevframeViteOptions extends DevframeViteBridgeOptions {
  /**
   * Start devframe's RPC/WS bridge ({@link devframeViteBridge}) instead of
   * statically mounting the built SPA ({@link devframeVitePlugin}).
   *
   * @default false (static mount, no server)
   */
  bridge?: boolean
}

/**
 * Convenience wrapper around {@link devframeVitePlugin} /
 * {@link devframeViteBridge}, picked via `options.bridge`. Reach for the
 * two underlying plugins directly when a devframe needs both mounted at
 * once (e.g. a bridge for RPC alongside a static mount serving its own
 * bundled UI).
 */
export function devframeVite(d: DevframeDefinition, options: DevframeViteOptions = {}): DevframeVitePlugin {
  const { bridge, ...rest } = options
  return bridge
    ? devframeViteBridge(d, rest)
    : devframeVitePlugin(d, { base: rest.base })
}

/**
 * Make `base` safe for `server.middlewares.use(path, …)`. Vite's connect
 * router matches by absolute URL prefix, so relative spellings like
 * `'./'` (commonly used for base-agnostic Nuxt builds) collapse to the
 * origin root before the shared leading/trailing-slash normalization.
 */
function normalizeMountBase(base: string): string {
  return normalizeBasePath(base.replace(/^\.\/?/, '/'))
}
