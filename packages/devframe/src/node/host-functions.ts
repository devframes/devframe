import type { BirpcGroup } from 'birpc'
import type { DevframeNodeContext, DevframeNodeRpcSession, DevframeNodeRpcSessionMeta, DevframeRpcClientFunctions, DevframeRpcServerFunctions, RpcBroadcastOptions, RpcFunctionsHost as RpcFunctionsHostType, RpcSharedStateHost, RpcStreamingHost } from 'devframe/types'
import type { AsyncLocalStorage } from 'node:async_hooks'
import { defineRpcFunction } from 'devframe'
import { DEVFRAME_EVENTS } from 'devframe/constants'
import { RpcFunctionsCollectorBase } from 'devframe/rpc'
import { createDebug } from 'obug'
import { withBroadcastSerializeCache } from '../rpc/wire-codec'
import { removeClientAgentSession } from './client-agent'
import { diagnostics } from './diagnostics'
import { createRpcSharedStateServerHost } from './rpc-shared-state'
import { createRpcStreamingServerHost } from './rpc-streaming'
import { resolveSettingsState } from './settings'

const debugBroadcast = createDebug('devframe:rpc:broadcast')

/**
 * The public, structural shape of `ctx.rpc`. Re-exported from
 * `devframe/types` so `import { RpcFunctionsHost } from 'devframe/node'`
 * resolves to the exact same type as `DevframeNodeContext['rpc']` (and the
 * `devframe` main entry), free of the `@internal` implementation members
 * carried by {@link RpcFunctionsHostImpl}.
 */
export type { RpcFunctionsHost } from 'devframe/types'

/**
 * Concrete implementation backing `ctx.rpc`. Internal: consumers should
 * depend on the structural {@link RpcFunctionsHost} type, never this class.
 * Its `@internal` members (`_rpcGroup`, `_asyncStorage`,
 * `_emitSessionDisconnected`) are wired by `createContextRpcServer` and must not
 * widen the public surface.
 *
 * @internal
 */
export class RpcFunctionsHostImpl extends RpcFunctionsCollectorBase<DevframeRpcServerFunctions, DevframeNodeContext> implements RpcFunctionsHostType {
  /**
   * @internal
   */
  _rpcGroup: BirpcGroup<DevframeRpcClientFunctions, DevframeRpcServerFunctions, false> = undefined!
  _asyncStorage: AsyncLocalStorage<DevframeNodeRpcSession> = undefined!

  constructor(context: DevframeNodeContext) {
    super(context)

    this.sharedState = createRpcSharedStateServerHost(this, key => resolveSettingsState(context, key))
    this.streaming = createRpcStreamingServerHost(this)

    this.register(defineRpcFunction({
      name: 'devframe:rpc:cacheable-functions',
      type: 'query',
      handler: () => [
        ...this.definitions.values(),
      ]
        .filter(fn => fn.type === 'static' || (fn.type === 'query' && fn.cacheable === true))
        .map(fn => fn.name),
    }))
    this.onChanged(() => {
      void this.broadcast({ method: DEVFRAME_EVENTS.broadcast.cacheInvalidate, args: [] })
    })
  }

  sharedState: RpcSharedStateHost
  streaming: RpcStreamingHost

  /**
   * Adapters call this from their WS `onDisconnected` hook so downstream
   * hosts (streaming, …) can free per-session state. Public-ish because
   * tests / custom adapters may want to mirror it.
   *
   * @internal
   */
  _emitSessionDisconnected(meta: DevframeNodeRpcSessionMeta): void {
    this.streaming._onSessionDisconnected(meta)
    removeClientAgentSession(this.context, meta)
  }

  async invokeLocal<
    T extends keyof DevframeRpcServerFunctions,
    Args extends Parameters<DevframeRpcServerFunctions[T]>,
  >(
    method: T,
    ...args: Args
  ): Promise<Awaited<ReturnType<DevframeRpcServerFunctions[T]>>> {
    if (!this.definitions.has(method as string)) {
      throw diagnostics.DF0006({
        name: String(method),
      })
    }

    const handler = await this.getHandler(method)
    return await Promise.resolve(
      (handler as (...args: Args) => ReturnType<DevframeRpcServerFunctions[T]>)(...args),
    ) as Awaited<ReturnType<DevframeRpcServerFunctions[T]>>
  }

  async broadcast<
    T extends keyof DevframeRpcClientFunctions,
    Args extends Parameters<DevframeRpcClientFunctions[T]>,
  >(
    options: RpcBroadcastOptions<T, Args>,
  ): Promise<void> {
    if (!this._rpcGroup)
      return

    const clients = this._rpcGroup.clients
    if (clients.length === 0)
      return

    if (debugBroadcast.enabled)
      debugBroadcast(JSON.stringify(options.method))

    const rawOptions = {
      optional: true,
      event: true,
      ...options,
    }
    const filter = options.filter
    let promises: Promise<unknown>[] | undefined

    const dispatch = () => {
      for (let i = 0, len = clients.length; i < len; i++) {
        const client = clients[i]!
        if (filter && filter(client) === false)
          continue
        const call = client.$callRaw(rawOptions)
        if (call) {
          promises ??= []
          promises.push(call)
        }
      }
    }

    if (rawOptions.event) {
      withBroadcastSerializeCache(
        rawOptions.method as string,
        rawOptions.args,
        !!rawOptions.optional,
        dispatch,
      )
    }
    else {
      dispatch()
    }

    if (promises && promises.length > 0)
      await Promise.allSettled(promises)
  }

  getCurrentRpcSession(): DevframeNodeRpcSession | undefined {
    if (!this._asyncStorage)
      throw diagnostics.DF0007()
    return this._asyncStorage.getStore()
  }
}
