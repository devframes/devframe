import type { DevframeDefinition } from 'devframe'
import { devframeViteBridge } from '@devframes/vite/single'
import { addPlugin, addVitePlugin, createResolver, defineNuxtModule } from '@nuxt/kit'

export interface DevframeNuxtModuleOptions {
  /** Base URL (relative to `document.baseURI`) for `__connection.json` and dump shards. @default './' */
  baseURL?: string
  /** Skip setting `app.baseURL: './'` and `vite.base: './'`. @default false */
  skipAppDefaults?: boolean
  /** Devframe definition for the dev-time RPC bridge (`nuxt dev`); omit for client-only. */
  devframe?: DevframeDefinition
  /** Start `devframeViteBridge` alongside `nuxt dev` when `devframe` is set (`true`, `false`, or overrides). @default true */
  devMiddleware?: boolean | {
    /** Bridge port override (default via `get-port-please`). */
    port?: number
    /** Bridge bind host (default `nuxt.options.devServer.host ?? devframe.cli?.host ?? 'localhost'`). */
    host?: string
    /** Flag bag forwarded to `devframe.setup(ctx, { flags })`. */
    flags?: Record<string, unknown>
  }
}

export type ModuleOptions = DevframeNuxtModuleOptions

/**
 * Nuxt module wiring a Nuxt SPA as a devframe browser client (`useNuxtApp().$rpc`),
 * with base-agnostic relative paths and an optional `nuxt dev` RPC bridge.
 */
export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: '@devframes/nuxt',
    configKey: 'devframe',
  },
  defaults: {
    baseURL: './',
    skipAppDefaults: false,
    devMiddleware: true,
  },
  setup(options, nuxt) {
    const { resolve } = createResolver(import.meta.url)

    if (!options.skipAppDefaults) {
      // Relative app baseURL so the production SSG output resolves
      // assets against `document.baseURI`. Leaves explicit overrides
      // alone, since authors who set these already are in charge.
      nuxt.options.app ??= {} as any
      nuxt.options.app.baseURL ??= './'
      nuxt.options.vite ??= {}
      ;(nuxt.options.vite as any).base ??= './'
    }

    // Expose the resolved baseURL to the runtime plugin via Nuxt's
    // `runtimeConfig.public` so it survives a Nitro static build.
    nuxt.options.runtimeConfig ??= {} as any
    nuxt.options.runtimeConfig.public ??= {} as any
    const publicConfig = nuxt.options.runtimeConfig.public as Record<string, any>

    // override baseURL
    publicConfig.devframe = { ...publicConfig.devframe, baseURL: options.baseURL }

    const runtimeDir = resolve('./runtime')

    nuxt.hook('prepare:types', ({ references }) => {
      references.push({
        path: resolve(runtimeDir, 'types'),
      })
    })

    addPlugin({
      src: resolve(runtimeDir, 'plugin.client'),
      mode: 'client',
    })

    // Dev-time RPC bridge. Skipped without a definition or when the
    // user opts out; `apply: 'serve'` on the inner Vite plugin is a
    // second guard against accidental activation during build.
    if (options.devframe && options.devMiddleware !== false && nuxt.options.dev) {
      const mw = typeof options.devMiddleware === 'object'
        ? options.devMiddleware
        : {}
      const host = mw.host
        ?? (nuxt.options.devServer as any)?.host
        ?? options.devframe.cli?.host

      addVitePlugin(devframeViteBridge(options.devframe, {
        base: options.baseURL ?? './',
        port: mw.port,
        host,
        flags: mw.flags,
      }) as any)
    }
  },
})
