import type { BirpcGroup, EventOptions } from 'birpc'
import type { DevframeRpcConnection } from 'devframe/rpc/transports/ws-server'
import type { DevframeNodeContext, DevframeNodeRpcSession, DevframeNodeRpcSessionMeta, DevframeRpcClientFunctions, DevframeRpcServerFunctions } from 'devframe/types'
import type { DevframeAuthHandler } from './auth'
import type { RpcFunctionsHostImpl } from './host-functions'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRpcServer } from 'devframe/rpc/server'
import { diagnostics as rpcDiagnostics } from '../rpc/diagnostics'
import { getRpcCachedSetupResult, getRpcResolvedSetupResult } from '../rpc/handler'
import { validateRpcArgsFast, validateRpcReturnFast } from '../rpc/validate-io'
import { diagnostics } from './diagnostics'

export interface CreateContextRpcServerOptions {
  context: DevframeNodeContext
  /**
   * Auth intent: `true`/omitted gates by default, `false` opts out (auto-trust
   * handshake shim), a {@link DevframeAuthHandler} installs a custom scheme.
   */
  auth?: boolean | DevframeAuthHandler
  /** Lower-level per-call gate by method name and session, without a full handler. */
  authorize?: (methodName: string, session: DevframeNodeRpcSession) => boolean
  /** Called once per new RPC connection, right after its session is created. */
  onPeerConnect?: (connection: DevframeRpcConnection, session: DevframeNodeRpcSession) => void
  /** Called once per closed RPC connection, after the transport's disconnect bookkeeping. */
  onPeerDisconnect?: (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta) => void
  /** Forwarded verbatim to birpc's `rpcOptions` so a host keeps seeing RPC failures. */
  rpcOptions?: Pick<
    EventOptions<DevframeRpcClientFunctions, DevframeRpcServerFunctions, false>,
    'onFunctionError' | 'onGeneralError'
  >
}

export interface ContextRpcServer {
  rpcGroup: BirpcGroup<DevframeRpcClientFunctions, DevframeRpcServerFunctions, false>
  /** The resolved auth handler when `auth` was passed as one. */
  authHandler?: DevframeAuthHandler
  /**
   * Connection lifecycle handlers to wire into a transport binding
   * (`attachWsRpcTransport`'s `onConnected` / `onDisconnected`, or any other
   * crossws adapter's peer hooks via `createWsRpcPeerHooks`).
   */
  onConnected?: (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta) => void
  onDisconnected: (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta) => void
}

/**
 * Bind a devframe context's registered RPC functions to a birpc group,
 * transport-agnostically: the shared core under the instance shell's own
 * HTTP+WS binding (Node http + WS) and the Bun fetch-upgrade tier of
 * `createHandler`.
 *
 * Owns everything about serving RPC that is independent of *how* peers
 * connect: the auth handler's function registration, the
 * `AsyncLocalStorage`-based session resolver (so
 * `ctx.rpc.getCurrentRpcSession()` works inside handlers), the
 * `authorize` gate, and the `auth: false` auto-trust handshake shim.
 */
export function createContextRpcServer(options: CreateContextRpcServerOptions): ContextRpcServer {
  const { context } = options
  const rpcHost = context.rpc as RpcFunctionsHostImpl

  const asyncStorage = new AsyncLocalStorage<DevframeNodeRpcSession>()

  // A full auth handler (e.g. from `createInteractiveAuth`) registers its own
  // RPC functions and supplies both the resolver gate and the connect-time
  // trust hook. `authorize`/`onPeerConnect` are the lower-level escape
  // hatches for callers not using a full handler.
  const authHandler: DevframeAuthHandler | undefined = typeof options.auth === 'object'
    ? options.auth
    : undefined
  const effectiveAuthorize = options.authorize ?? authHandler?.authorize

  if (authHandler) {
    for (const fn of authHandler.rpcFunctions) {
      if (!rpcHost.definitions.has(fn.name))
        rpcHost.register(fn)
    }
  }

  // Cache per-peer session objects and bound dispatchers so hot RPC calls
  // avoid per-call closure/object/Promise allocations. Keying by `definition`
  // identity means `rpcHost.update()` naturally invalidates stale wrappers.
  const peerSessions = new WeakMap<object, DevframeNodeRpcSession>()
  const peerDispatchCache = new WeakMap<object, WeakMap<object, (...args: any[]) => any>>()

  function getSession(rpc: any): DevframeNodeRpcSession {
    let session = peerSessions.get(rpc)
    if (!session) {
      session = { rpc, meta: rpc.$meta as DevframeNodeRpcSessionMeta }
      peerSessions.set(rpc, session)
    }
    return session
  }

  function buildInvoker(
    session: DevframeNodeRpcSession,
    definition: NonNullable<ReturnType<typeof rpcHost.definitions.get>>,
    inner: (...args: any[]) => any,
  ): (this: any, ...args: any[]) => any {
    const argsSchema = definition.args
    const returnSchema = definition.returns

    if (!argsSchema && !returnSchema) {
      return function (this: any, ...args: any[]) {
        return asyncStorage.run(session, () => inner.apply(this, args))
      }
    }

    const invokeAndValidateReturn = (thisArg: any, args: any[]) => {
      // Enter the session scope after argument validation, since
      // WebContainer does not preserve it across awaits.
      const output = asyncStorage.run(session, () => inner.apply(thisArg, args))
      if (!returnSchema)
        return output
      if (output && typeof (output as PromiseLike<unknown>).then === 'function') {
        return (output as Promise<unknown>).then(resolved =>
          validateRpcReturnFast(definition.name, returnSchema, resolved),
        )
      }
      return validateRpcReturnFast(definition.name, returnSchema, output)
    }

    return function (this: any, ...args: any[]) {
      const argsPending = validateRpcArgsFast(definition.name, argsSchema, args)
      if (argsPending)
        return argsPending.then(() => invokeAndValidateReturn(this, args))
      return invokeAndValidateReturn(this, args)
    }
  }

  function cacheDispatcher(
    rpc: any,
    name: string,
    definition: NonNullable<ReturnType<typeof rpcHost.definitions.get>>,
    inner: (...args: any[]) => any,
  ): { invoke: (this: any, ...args: any[]) => any, dispatcher: (...args: any[]) => any } {
    const session = getSession(rpc)
    const invoke = buildInvoker(session, definition, inner)
    const dispatcher = effectiveAuthorize
      ? function (this: any, ...args: any[]) {
        if (!effectiveAuthorize(name, session))
          throw diagnostics.DF0036({ name })
        return invoke.apply(this, args)
      }
      : invoke
    let defCache = peerDispatchCache.get(rpc)
    if (!defCache) {
      defCache = new WeakMap()
      peerDispatchCache.set(rpc, defCache)
    }
    defCache.set(definition, dispatcher)
    return { invoke, dispatcher }
  }

  const rpcGroup = createRpcServer<DevframeRpcClientFunctions, DevframeRpcServerFunctions>(
    // The resolver below loads handlers from their definitions.
    {} as DevframeRpcServerFunctions,
    {
      rpcOptions: {
        /**
         * Forwarded as-is so a host with its own structured diagnostics
         * keeps seeing RPC failures.
         */
        onFunctionError: options.rpcOptions?.onFunctionError,
        onGeneralError: options.rpcOptions?.onGeneralError,
        /**
         * Wrap each RPC handler in an AsyncLocalStorage context so
         * `ctx.rpc.getCurrentRpcSession()` works inside handlers (used
         * by streaming subscribe/unsubscribe/cancel and shared-state
         * sync), and (when an `authorize` gate is configured) reject
         * the call before it ever reaches the handler. Mirrors
         * `packages/core/src/node/ws.ts`'s resolver.
         */
        resolver(name) {
          // eslint-disable-next-line ts/no-this-alias
          const rpc = this
          const definition = rpcHost.definitions.get(name)
          if (!definition)
            return undefined

          const cached = peerDispatchCache.get(rpc)?.get(definition)
          if (cached)
            return cached

          const inner = definition.handler
            ?? getRpcCachedSetupResult(definition, context)?.handler
          if (inner)
            return cacheDispatcher(rpc, name, definition, inner).dispatcher

          // Cold path: `definition.setup` hasn't settled yet. Once it settles,
          // cache the fast dispatcher for all subsequent calls.
          return async function (this: any, ...args: any[]) {
            const session = getSession(rpc)
            if (effectiveAuthorize && !effectiveAuthorize(name, session))
              throw diagnostics.DF0036({ name })
            const result = await getRpcResolvedSetupResult(definition, context)
            if (!result.handler)
              throw rpcDiagnostics.DF0024({ name: definition.name })
            return cacheDispatcher(rpc, name, definition, result.handler).invoke.apply(this, args)
          }
        },
      },
    },
  )

  ;(rpcHost as any)._rpcGroup = rpcGroup
  ;(rpcHost as any)._asyncStorage = asyncStorage
  ;(rpcHost as any)._authDisabled = options.auth === false

  // The browser client always calls `anonymous:devframe:auth` on connect.
  // With `auth: false`, register a noop auto-trust handler so that hardcoded
  // handshake succeeds. A host passing a full `DevframeAuthHandler` registered
  // the real one above and never sets `auth: false`, so the paths never
  // overlap.
  if (options.auth === false && !rpcHost.definitions.has('anonymous:devframe:auth')) {
    rpcHost.register({
      name: 'anonymous:devframe:auth',
      type: 'action',
      handler: () => {
        const session = rpcHost.getCurrentRpcSession()
        if (session)
          session.meta.isTrusted = true
        return { isTrusted: true }
      },
    })
  }

  const onConnected = (authHandler || options.onPeerConnect)
    ? (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta): void => {
        const session: DevframeNodeRpcSession = {
          meta,
          rpc: rpcGroup.clients.find(client => (client as any).$meta === meta) as any,
        }
        authHandler?.onConnect(connection, session)
        options.onPeerConnect?.(connection, session)
      }
    : undefined

  const onDisconnected = (connection: DevframeRpcConnection, meta: DevframeNodeRpcSessionMeta): void => {
    options.onPeerDisconnect?.(connection, meta)
    rpcHost._emitSessionDisconnected(meta)
  }

  return {
    rpcGroup,
    authHandler,
    onConnected,
    onDisconnected,
  }
}
