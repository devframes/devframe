import type { RemoteAssetsStore } from './remote-assets'

/** Runtime abstraction serving Devframe UI, metadata, and storage. */
export interface DevframeHost {
  /** Serve static assets (local dir or resolved {@link RemoteAssetsStore}) at `base`. */
  mountStatic: (base: string, source: string | RemoteAssetsStore) => void | Promise<void>

  /**
   * Serve `__connection.json` at `base` for mounted devframe SPAs.
   * Omitting this when mounting servable `clientAssets` emits `DF8106`.
   */
  mountConnectionMeta?: (base: string) => void | Promise<void>

  /** Public origin the host is reachable at (e.g. `http://localhost:5173`). */
  resolveOrigin: () => string

  /**
   * Return the host-owned directory for persisted state:
   * - `workspace`: committable, team-shared (`<workspaceRoot>/.devframe/`)
   * - `project`: per-checkout, gitignored (`<cwd>/node_modules/.<app>/devframe/`)
   * - `global`: per-user (`~/.<app>/devframe/`)
   */
  getStorageDir: (scope: DevframeStorageScope) => string
}

/** Storage placement classes for {@link DevframeHost.getStorageDir}. */
export type DevframeStorageScope = 'workspace' | 'project' | 'global'
