import type { EventHandler } from 'h3'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web'
import type { RemoteAssetsErrorMessage, RemoteAssetsStore } from '../types/remote-assets'
import { createReadStream } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { defineHandler, H3 } from 'h3'
import { lookup } from 'mrmime'
import { extname, join, normalize, resolve, sep } from 'pathe'
import { DEVFRAME_EVENTS } from '../events'
import { resolveInstallCommandLine } from './package-manager'

/**
 * What the static-serving engine accepts: a local directory, or a resolved
 * {@link RemoteAssetsStore} back-proxy (from `devframe/utils/remote-assets`).
 */
export type ServableAssets = string | RemoteAssetsStore

export interface ServeStaticOptions {
  /** Default: `['index.html']`. */
  indexNames?: string[]
  /** SPA fallback to `indexNames[0]` on miss. Default: `true`. */
  single?: boolean
  /**
   * Project directory used to pick the package manager named in the
   * remote-assets install hint. It does not change file resolution.
   * Default: `process.cwd()`.
   */
  cwd?: string
}

interface ResolvedFile {
  abs: string
  size: number
  mtime: Date
}

const HTML_EXTENSIONS = ['.html', '.htm']
/** Files up to 256 KiB are read in one shot rather than wrapped in a Node→Web stream pair. */
const DIRECT_READ_THRESHOLD = 256 * 1024

/**
 * The canonical (symlink-resolved) served root, falling back to the lexical
 * path when the directory doesn't exist yet (an empty deployment then serves
 * nothing rather than throwing).
 */
async function canonicalRoot(absDir: string): Promise<string> {
  return realpath(absDir).then(normalize, () => absDir)
}

/**
 * Verify a stat'd file's canonical target stays inside the canonical served
 * root; a symlink inside the root can only resolve to a file still within it;
 * one escaping the root reads as a miss, not a leak.
 */
async function verifyFile(abs: string, size: number, mtime: Date, realRoot: string): Promise<ResolvedFile | null> {
  try {
    const real = normalize(await realpath(abs))
    if (real !== realRoot && !real.startsWith(realRoot + sep))
      return null
    return { abs, size, mtime }
  }
  catch {
    return null
  }
}

async function statFile(abs: string, realRoot: string): Promise<ResolvedFile | null> {
  try {
    const s = await stat(abs)
    if (!s.isFile())
      return null
    return await verifyFile(abs, s.size, s.mtime, realRoot)
  }
  catch {
    return null
  }
}

function cleanUrlPath(urlPath: string): string | null {
  let cleaned: string
  try {
    cleaned = decodeURIComponent(urlPath || '/')
  }
  catch {
    return null
  }
  cleaned = cleaned.replace(/[?#].*$/, '')
  if (cleaned.endsWith('/'))
    cleaned = cleaned.slice(0, -1)
  if (cleaned.startsWith('/'))
    cleaned = cleaned.slice(1)
  return cleaned
}

async function resolveDirectoryIndex(abs: string, realRoot: string, indexNames: string[]): Promise<ResolvedFile | null> {
  for (const name of indexNames) {
    const candidate = await statFile(join(abs, name), realRoot)
    if (candidate)
      return candidate
  }
  return null
}

/**
 * Mirror sirv's `extensions: ['html', 'htm']` default: an extension-less
 * request tries `${path}.html` / `${path}.htm` so pretty-URL deployments
 * resolve to the right page before the SPA fallback.
 */
async function resolveHtmlExtension(abs: string, cleaned: string, realRoot: string): Promise<ResolvedFile | null> {
  if (extname(cleaned))
    return null
  for (const ext of HTML_EXTENSIONS) {
    const candidate = await statFile(abs + ext, realRoot)
    if (candidate)
      return candidate
  }
  return null
}

async function resolveTarget(
  absDir: string,
  realRoot: string,
  urlPath: string,
  indexNames: string[],
  single: boolean,
): Promise<ResolvedFile | null> {
  const cleaned = cleanUrlPath(urlPath)
  if (cleaned === null)
    return null

  const abs = normalize(join(absDir, cleaned))
  if (abs !== absDir && !abs.startsWith(absDir + sep))
    return null

  // Single stat covers direct files, directories (index lookup), and misses
  // without re-statting the same path a second time.
  try {
    const s = await stat(abs)
    if (s.isFile()) {
      const direct = await verifyFile(abs, s.size, s.mtime, realRoot)
      if (direct)
        return direct
    }
    else if (s.isDirectory()) {
      const indexed = await resolveDirectoryIndex(abs, realRoot, indexNames)
      if (indexed)
        return indexed
    }
  }
  catch {
    // not found; continue to extension & SPA fallback checks
  }

  const htmlExt = await resolveHtmlExtension(abs, cleaned, realRoot)
  if (htmlExt)
    return htmlExt

  const fallbackIndex = indexNames[0]
  if (single && fallbackIndex && !/\.[a-z0-9]+$/i.test(cleaned)) {
    const indexFile = await statFile(join(absDir, fallbackIndex), realRoot)
    if (indexFile)
      return indexFile
  }

  return null
}

function contentTypeFor(abs: string): string {
  const type = lookup(abs)
  if (!type)
    return 'application/octet-stream'
  if (type === 'text/html')
    return 'text/html; charset=utf-8'
  return type
}

function applyStaticHeadersToHeaders(headers: Headers, file: ResolvedFile): void {
  headers.set('Content-Type', contentTypeFor(file.abs))
  headers.set('Content-Length', String(file.size))
  headers.set('Last-Modified', file.mtime.toUTCString())
  headers.set('Cache-Control', 'no-store')
}

function applyStaticHeadersToNode(res: ServerResponse, file: ResolvedFile): void {
  res.setHeader('Content-Type', contentTypeFor(file.abs))
  res.setHeader('Content-Length', String(file.size))
  res.setHeader('Last-Modified', file.mtime.toUTCString())
  res.setHeader('Cache-Control', 'no-store')
}

interface NormalizedOptions {
  indexNames: string[]
  single: boolean
  cwd?: string
}

function normalizeOptions(options: ServeStaticOptions | undefined): NormalizedOptions {
  return {
    indexNames: options?.indexNames ?? ['index.html'],
    single: options?.single ?? true,
    cwd: options?.cwd,
  }
}

/**
 * Drive one request through a {@link RemoteAssetsStore}: the store's
 * `Response` on a hit, a 404 on a miss, or a 502 (styled error page for HTML
 * navigations) on provider failure, shared between the h3 and connect flavors.
 */
async function remoteResponse(store: RemoteAssetsStore, urlPath: string, accept: string | null | undefined, cwd?: string): Promise<Response> {
  try {
    return (await store.serve(urlPath)) ?? new Response(null, { status: 404 })
  }
  catch (error) {
    if (typeof accept === 'string' && accept.includes('text/html')) {
      const reason = error instanceof Error
        ? error.message
        : String(error)
      const installCommand = await resolveInstallCommandLine(`${store.assets.package}@${store.assets.version}`, cwd)
      return new Response(
        remoteErrorPage(store.assets.package, store.assets.version, reason, installCommand),
        {
          status: 502,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        },
      )
    }
    return new Response(null, { status: 502 })
  }
}

function serveRemoteAssetsHandler(store: RemoteAssetsStore, cwd?: string): EventHandler {
  return defineHandler(async (event) => {
    const method = event.req.method
    if (method !== 'GET' && method !== 'HEAD') {
      event.res.status = 405
      event.res.headers.set('Allow', 'GET, HEAD')
      return ''
    }
    const res = await remoteResponse(store, event.url.pathname, event.req.headers.get('accept'), cwd)
    event.res.status = res.status
    res.headers.forEach((v, k) => event.res.headers.set(k, v))
    if (method === 'HEAD') {
      await res.body?.cancel().catch(() => {})
      return ''
    }
    return (res.body ?? '') as ReadableStream
  })
}

/**
 * h3 event handler that serves files from `source` with SPA fallback: a
 * local directory, or a {@link RemoteAssetsStore} whose files stream through
 * the CDN back-proxy into the local cache.
 *
 * Drop-in replacement for `fromNodeMiddleware(sirv(dir, { dev: true, single: true }))`
 * when the surrounding server is an h3 app: no `Cache-Control` beyond
 * `no-store`, `Content-Type` resolved via `mrmime`, and a miss with no
 * file extension falls back to `<dir>/index.html` so client-side routing
 * works.
 */
export function serveStaticHandler(
  source: ServableAssets,
  options?: ServeStaticOptions,
): EventHandler {
  if (typeof source !== 'string')
    return serveRemoteAssetsHandler(source, options?.cwd)
  const absDir = resolve(source)
  const opts = normalizeOptions(options)
  // Canonicalize the served root once; the containment check compares every
  // candidate's canonical path against it.
  const realRoot = canonicalRoot(absDir)
  return defineHandler(async (event) => {
    const method = event.req.method
    if (method !== 'GET' && method !== 'HEAD') {
      event.res.status = 405
      event.res.headers.set('Allow', 'GET, HEAD')
      return ''
    }
    const file = await resolveTarget(absDir, await realRoot, event.url.pathname, opts.indexNames, opts.single)
    if (!file) {
      event.res.status = 404
      return ''
    }
    applyStaticHeadersToHeaders(event.res.headers, file)
    if (method === 'HEAD')
      return ''
    if (file.size <= DIRECT_READ_THRESHOLD)
      return await readFile(file.abs)
    return Readable.toWeb(createReadStream(file.abs)) as ReadableStream
  })
}

/**
 * Mount {@link serveStaticHandler} on an h3 app at `base`.
 *
 * h3's sub-app mount provides segment-boundary matching and strips `base`
 * from `event.url.pathname`, so the file resolver sees paths relative to
 * `dir`.
 */
export function mountStaticHandler(
  app: H3,
  base: string,
  source: ServableAssets,
  options?: ServeStaticOptions,
): void {
  const staticApp = new H3()
  staticApp.use(serveStaticHandler(source, options))
  app.mount(base.replace(/\/$/, ''), staticApp)
}

/**
 * Connect/Express-style Node middleware variant of {@link serveStaticHandler}.
 *
 * Use when mounting onto `viteServer.middlewares.use(base, …)` or any other
 * Connect stack; avoids forcing the host package to depend on h3 just to
 * adapt an event handler back into Node middleware.
 */
export function serveStaticNodeMiddleware(
  source: ServableAssets,
  options?: ServeStaticOptions,
): (req: IncomingMessage, res: ServerResponse, next?: (err?: Error) => void) => void {
  const absDir = typeof source === 'string'
    ? resolve(source)
    : undefined
  const opts = normalizeOptions(options)
  const realRoot = absDir === undefined
    ? undefined
    : canonicalRoot(absDir)
  return (req, res, next) => {
    void (async () => {
      const method = req.method
      if (method !== 'GET' && method !== 'HEAD') {
        if (next) {
          next()
          return
        }
        res.statusCode = 405
        res.setHeader('Allow', 'GET, HEAD')
        res.end()
        return
      }
      const url = req.url ?? '/'

      if (absDir === undefined) {
        const response = await remoteResponse(source as RemoteAssetsStore, url, req.headers.accept, opts.cwd)
        if (response.status === 404 && next) {
          next()
          return
        }
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        if (method === 'HEAD' || !response.body) {
          await response.body?.cancel().catch(() => {})
          res.end()
          return
        }
        Readable.fromWeb(response.body as NodeWebReadableStream<Uint8Array>).pipe(res)
        return
      }

      const file = await resolveTarget(absDir, await realRoot!, url, opts.indexNames, opts.single)
      if (!file) {
        if (next) {
          next()
          return
        }
        res.statusCode = 404
        res.end()
        return
      }
      applyStaticHeadersToNode(res, file)
      if (method === 'HEAD') {
        res.end()
        return
      }
      createReadStream(file.abs).pipe(res)
    })().catch((err: unknown) => {
      if (next) {
        next(err instanceof Error
          ? err
          : new Error(String(err)))
        return
      }
      res.statusCode = 500
      res.end()
    })
  }
}

/**
 * Minimal, dependency-free HTML shown when a remote-assets request cannot
 * be satisfied (no installed package, no cache, provider unreachable).
 *
 * The page stands on its own when a devframe is opened directly, and
 * announces itself over `postMessage` when it loads inside a viewer's iframe
 * ({@link DEVFRAME_REMOTE_ASSETS_ERROR_MESSAGE_TYPE}) so the viewer can show
 * the same failure in its own UI instead.
 */
function remoteErrorPage(pkg: string, version: string, reason: string, installCommand: string): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const name = esc(pkg)
  const ver = esc(version)
  const message: RemoteAssetsErrorMessage = {
    type: DEVFRAME_EVENTS.postMessage.remoteAssetsError,
    package: pkg,
    version,
    reason,
    installCommand,
  }
  // `</script>` inside the JSON would end the block early; `<` is the only
  // character that can do that, and escaping it keeps the literal valid JS.
  const payload = JSON.stringify(message).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Client assets unavailable</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 14px/1.6 ui-sans-serif, system-ui, sans-serif; background: #fafafa; color: #27272a; }
  main { max-width: 32rem; padding: 2rem; }
  h1 { font-size: 1rem; font-weight: 600; margin: 0 0 .5rem; }
  p { margin: .5rem 0; opacity: .8; }
  pre { font: 12px/1.6 ui-monospace, monospace; background: rgb(125 125 125 / .12); border-radius: 6px; padding: .75rem 1rem; overflow-x: auto; }
  button { font: inherit; padding: .35rem 1rem; border-radius: 6px; border: 1px solid rgb(125 125 125 / .3); background: transparent; color: inherit; cursor: pointer; }
  button:hover { background: rgb(125 125 125 / .08); }
  .muted { opacity: .55; font-size: 12px; }
  @media (prefers-color-scheme: dark) { body { background: #111; color: #d4d4d8; } }
</style>
</head>
<body>
<main>
  <h1>Client assets unavailable</h1>
  <p>The UI for this tool is served from <code>${name}@${ver}</code>, which could not be reached.</p>
  <pre>${esc(reason)}</pre>
  <p>To use it without network access, install the assets package locally:</p>
  <pre>${esc(installCommand)}</pre>
  <button onclick="location.reload()">Retry</button>
  <p class="muted">devframe remote assets</p>
</main>
<script>
  if (window.parent !== window)
    window.parent.postMessage(${payload}, '*')
</script>
</body>
</html>
`
}
