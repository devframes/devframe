import type { DevframeScopedNodeContext } from './scope'

/** Augmentation point mapping service ids to implementation types (`declare module 'devframe'`). */
export interface DevframeServicesRegistry {}

/** Augmented service id or any namespaced string. */
export type DevframeServiceId = keyof DevframeServicesRegistry | (string & {})

/** Resolved service type for an id: augmented type, or `unknown`. */
export type DevframeServiceOf<ID> = ID extends keyof DevframeServicesRegistry
  ? DevframeServicesRegistry[ID]
  : unknown

/** Augmentation point mapping a wire service package name to its RPC scope namespace. */
export interface DevframeServicesScopeRegistry {}

/** Resolved RPC scope namespace for a service package name, or `string`. */
export type DevframeServiceScopeOf<PKG> = PKG extends keyof DevframeServicesScopeRegistry
  ? DevframeServicesScopeRegistry[PKG] & string
  : string

/**
 * Wire service definition: registers RPC under {@link scope}, returns an
 * in-process node API, and advertises to clients via `devframe:services`.
 * Ship a `create<X>Service` factory as the npm package default export.
 */
export interface DevframeServiceDefinition<API = unknown, Options = any> {
  /** npm package name and registry key (`ctx.services.has(pkg)`). */
  package: string
  /** Semver version advertised to clients and checked against descriptor ranges. */
  version: string
  /** RPC namespace (`setup` receives a pre-scoped context). */
  scope: string
  /** JSON-serializable metadata mirrored to clients. */
  meta?: Record<string, unknown>
  /** Factory-baked options merged with installer descriptor options. */
  options?: Options
  /** Merge multiple installers' option sets in declaration order. Default: shallow merge, later wins. */
  mergeOptions?: (sets: Options[]) => Options
  /** Register RPC on the pre-scoped context and return the in-process node API. */
  setup: (ctx: DevframeScopedNodeContext, info: { options?: Options }) => API | Promise<API>
}

/** Declarative reference to a wire service package imported at `ready()`. */
export interface DevframeServiceDescriptor<Options = any> {
  /** npm package name whose default export is the service factory. */
  package: string
  /** Accepted semver range. Mismatch warns (`DF0069`) or throws (`DF0068`) when {@link required}. */
  version?: string
  /**
   * Throw when missing (`DF0067`) or out of range (`DF0068`). When `false`,
   * missing services are skipped.
   *
   * @default false
   */
  required?: boolean
  /** Options contributed to the merge. */
  options?: Options
}

/** Accepted by `ctx.services.install()` and `DevframeDefinition.services`. */
export type DevframeServiceInput<API = unknown, Options = any>
  = DevframeServiceDescriptor<Options> | DevframeServiceDefinition<API, Options>

/** Service advertisement entry stored in `devframe:services` shared state. */
export interface DevframeServiceMeta {
  /** npm package name and registry key. */
  package: string
  /** Installed version. */
  version: string
  /** RPC namespace. */
  scope: string
  /** Extra service metadata. */
  meta?: Record<string, unknown>
}

/** Shape of the `devframe:services` shared state (`package -> meta`). */
export type DevframeServicesState = Record<string, DevframeServiceMeta>

export interface DevframeServicesHost {
  /** Publish a service under a namespaced id (throws `DF0037` if taken). Returns revoke fn. */
  provide: <ID extends DevframeServiceId>(id: ID, service: DevframeServiceOf<ID>) => () => void
  /** Service provided under `id`, or `undefined`. */
  get: <ID extends DevframeServiceId>(id: ID) => DevframeServiceOf<ID> | undefined
  has: (id: DevframeServiceId) => boolean
  /** Invoke `callback` immediately if provided, on `provide`, and on re-provide after revoke. Returns unsubscribe fn. */
  whenAvailable: <ID extends DevframeServiceId>(
    id: ID,
    callback: (service: DevframeServiceOf<ID>) => void,
  ) => () => void
  /** Currently provided service ids. */
  keys: () => string[]
  /**
   * Install a wire service. Before `ready()`, installs queue and merge options;
   * after `ready()`, constructs immediately (late options on an existing package
   * warn `DF0066`). `resolveFrom` sets the descriptor's resolution base.
   */
  install: <API = unknown, Options = any>(
    input: DevframeServiceInput<API, Options>,
    options?: { resolveFrom?: string | null },
  ) => Promise<API | undefined>
  /**
   * Construct queued wire services, merge options, provide node APIs, and
   * advertise via `devframe:services`. Idempotent. Called by adapters before `setup`.
   * @internal
   */
  ready: () => Promise<void>
}
