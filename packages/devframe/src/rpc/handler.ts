import type { RpcFunctionDefinition, RpcFunctionSetupResult, RpcFunctionType } from './types'
import { diagnostics } from './diagnostics'
import { validateRpcArgsFast, validateRpcReturnFast } from './validate-io'

// Synchronous mirror of settled `definition.setup(context)` results so repeat
// RPC dispatches don't pay a Promise + microtask just to read a settled handler.
const resolvedSetupByDef = new WeakMap<object, WeakMap<object, RpcFunctionSetupResult<any, any>>>()
const resolvedSetupPrimitiveByDef = new WeakMap<object, RpcFunctionSetupResult<any, any>>()

/**
 * Return the already-settled `setup(context)` result synchronously when
 * available, or `undefined` if `setup` hasn't settled yet.
 *
 * @internal
 */
export function getRpcCachedSetupResult<
  ARGS extends any[],
  RETURN = void,
  CONTEXT = undefined,
>(
  definition: RpcFunctionDefinition<any, any, ARGS, RETURN, any, any, CONTEXT>,
  context: CONTEXT,
): RpcFunctionSetupResult<ARGS, RETURN> | undefined {
  if (!definition.setup)
    return undefined
  if (typeof context === 'object' && context !== null)
    return resolvedSetupByDef.get(definition)?.get(context as object)
  return resolvedSetupPrimitiveByDef.get(definition)
}

export async function getRpcResolvedSetupResult<
  NAME extends string,
  TYPE extends RpcFunctionType,
  ARGS extends any[],
  RETURN = void,
  CONTEXT = undefined,
>(
  definition: RpcFunctionDefinition<NAME, TYPE, ARGS, RETURN, any, any, CONTEXT>,
  context: CONTEXT,
): Promise<RpcFunctionSetupResult<ARGS, RETURN>> {
  if (!definition.setup) {
    return {}
  }

  // Cache the setup result per-context so a single module-level definition
  // can serve multiple contexts in the same process (multi-server tests,
  // hot-reload teardown/replay, etc.) without leaking a handler that
  // closed over a prior context's state.
  if (typeof context === 'object' && context !== null) {
    const cached = resolvedSetupByDef.get(definition)?.get(context as object)
    if (cached)
      return cached

    definition.__cache ??= new WeakMap()
    const cache = definition.__cache
    let promise = cache.get(context as object)
    if (!promise) {
      promise = Promise.resolve(definition.setup(context)).then((result) => {
        let map = resolvedSetupByDef.get(definition)
        if (!map) {
          map = new WeakMap()
          resolvedSetupByDef.set(definition, map)
        }
        map.set(context as object, result)
        return result
      })
      // If setup rejects, evict so a later call can retry instead of
      // re-awaiting the cached rejection permanently.
      promise.catch(() => {
        if (cache.get(context as object) === promise)
          cache.delete(context as object)
      })
      cache.set(context as object, promise)
    }
    return await promise
  }

  // Primitive / undefined context: fall back to a single-slot cache.
  const cachedPrimitive = resolvedSetupPrimitiveByDef.get(definition)
  if (cachedPrimitive)
    return cachedPrimitive

  if (!definition.__promise) {
    const promise = Promise.resolve(definition.setup(context)).then((result) => {
      resolvedSetupPrimitiveByDef.set(definition, result)
      return result
    })
    promise.catch(() => {
      if (definition.__promise === promise)
        definition.__promise = undefined
    })
    definition.__promise = promise
  }
  return await definition.__promise
}

export async function getRpcHandler<
  NAME extends string,
  TYPE extends RpcFunctionType,
  ARGS extends any[],
  RETURN = void,
  CONTEXT = undefined,
>(
  definition: RpcFunctionDefinition<NAME, TYPE, ARGS, RETURN, any, any, CONTEXT>,
  context: CONTEXT,
): Promise<(...args: ARGS) => RETURN> {
  let handler = definition.handler
  if (!handler) {
    const cached = getRpcCachedSetupResult(definition, context)
    const result = cached ?? await getRpcResolvedSetupResult(definition, context)
    if (!result.handler) {
      throw diagnostics.DF0024({ name: definition.name })
    }
    handler = result.handler
  }

  // When `args`/`returns` Standard Schemas are declared, validate inputs
  // before the handler runs and the output after it returns (guard-only;
  // payloads are never rewritten). Wrapping here means every invocation
  // path (local, over-the-wire, and the agent/MCP bridge) funnels
  // through the same validation.
  const argsSchema = definition.args
  const returnSchema = definition.returns
  if (!argsSchema && !returnSchema) {
    return handler
  }

  const inner = handler
  const validating = async (...args: ARGS): Promise<RETURN> => {
    const argsPending = validateRpcArgsFast(definition.name, argsSchema, args)
    if (argsPending)
      await argsPending
    const output = await inner(...args)
    return await validateRpcReturnFast(definition.name, returnSchema, output) as RETURN
  }
  return validating as (...args: ARGS) => RETURN
}
