import type { StaticAssetsSource } from './remote-assets'

export interface DevframeViewHost {
  /**
   * Static mounts registered via {@link hostStatic} with their `resolveFrom`
   * base so static builds re-resolve remote sources identically.
   *
   * @internal
   */
  buildStaticDirs: { baseUrl: string, source: StaticAssetsSource, resolveFrom?: string | null }[]
  /**
   * Host static files (local dist directory or {@link StaticAssetsSource}):
   * registers middleware in `dev` mode and copies files in `build` mode.
   * `defaultResolveFrom` overrides `importMetaUrl` for remote sources on this call.
   */
  hostStatic: (baseUrl: string, source: StaticAssetsSource, defaultResolveFrom?: string | null) => void
}
