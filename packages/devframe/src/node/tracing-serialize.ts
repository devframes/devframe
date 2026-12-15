import type { SerializedValue } from 'devframe/types'

export interface SerializeTraceValueOptions {
  maxDepth?: number
  maxString?: number
  maxKeys?: number
}

const DEFAULT_MAX_DEPTH = 4
const DEFAULT_MAX_STRING = 2000
const DEFAULT_MAX_KEYS = 50

/**
 * Ancestor tracker for cycle detection:
 * - `undefined` at depth 0
 * - a single `object` reference at depth 1 (avoids allocating a `WeakSet` for
 *   flat and 1-level-nested objects, the common case for trace contexts)
 * - a `WeakSet<object>` once recursion reaches depth >= 2
 */
type SeenAncestors = object | WeakSet<object> | undefined

function isAncestor(seen: SeenAncestors, value: object): boolean {
  if (!seen)
    return false
  return seen instanceof WeakSet
    ? seen.has(value)
    : seen === value
}

function pushAncestor(seen: SeenAncestors, value: object): { next: SeenAncestors, owned: boolean } {
  if (!seen)
    return { next: value, owned: false }
  if (seen instanceof WeakSet) {
    seen.add(value)
    return { next: seen, owned: true }
  }
  const set = new WeakSet<object>()
  set.add(seen)
  set.add(value)
  return { next: set, owned: true }
}

function visit(
  input: unknown,
  depth: number,
  maxDepth: number,
  maxString: number,
  maxKeys: number,
  seen: SeenAncestors,
): SerializedValue | undefined {
  switch (typeof input) {
    case 'string':
      return input.length > maxString
        ? `${input.slice(0, maxString)}… (${input.length - maxString} more chars)`
        : input
    case 'number':
      return Number.isFinite(input)
        ? input
        : String(input)
    case 'boolean':
      return input
    case 'bigint':
      return `${input}n`
    case 'undefined':
    case 'function':
    case 'symbol':
      return undefined
  }
  if (input === null)
    return null
  return visitObject(input as object, depth, maxDepth, maxString, maxKeys, seen)
}

function serializeSpecialObject(input: object): SerializedValue | undefined {
  if (input instanceof Error) {
    return {
      name: input.name,
      message: input.message,
      ...(input.stack
        ? { stack: input.stack }
        : {}),
    }
  }
  if (input instanceof Date) {
    return Number.isNaN(input.getTime())
      ? 'Invalid Date'
      : input.toISOString()
  }
  if (ArrayBuffer.isView(input))
    return `[${input.constructor.name} ${input.byteLength}]`
  if (input instanceof ArrayBuffer)
    return `[ArrayBuffer ${input.byteLength}]`
  return undefined
}

function visitCollection(
  input: object,
  depth: number,
  maxDepth: number,
  maxString: number,
  maxKeys: number,
  seen: SeenAncestors,
): SerializedValue {
  const { next, owned } = pushAncestor(seen, input)
  try {
    if (Array.isArray(input)) {
      const len = input.length
      const out: SerializedValue[] = Array.from({ length: len })
      for (let i = 0; i < len; i++)
        out[i] = visit(input[i], depth + 1, maxDepth, maxString, maxKeys, next) ?? null
      return out
    }
    if (input instanceof Set)
      return Array.from(input, item => visit(item, depth + 1, maxDepth, maxString, maxKeys, next) ?? null)
    return Array.from(input as Map<unknown, unknown>, ([k, v]) => [
      visit(k, depth + 1, maxDepth, maxString, maxKeys, next) ?? null,
      visit(v, depth + 1, maxDepth, maxString, maxKeys, next) ?? null,
    ])
  }
  finally {
    if (owned)
      (next as WeakSet<object>).delete(input)
  }
}

function visitObject(
  input: object,
  depth: number,
  maxDepth: number,
  maxString: number,
  maxKeys: number,
  seen: SeenAncestors,
): SerializedValue {
  const ctor = (input as { constructor?: unknown }).constructor
  if (ctor !== Object) {
    const special = serializeSpecialObject(input)
    if (special !== undefined)
      return special
  }

  if (isAncestor(seen, input))
    return '[Circular]'
  const isList = ctor !== Object && (Array.isArray(input) || input instanceof Set || input instanceof Map)
  if (depth >= maxDepth)
    return isList ? '[Array]' : '[Object]'

  if (isList)
    return visitCollection(input, depth, maxDepth, maxString, maxKeys, seen)

  return visitPlainObject(input, ctor, depth, maxDepth, maxString, maxKeys, seen, false)
}

function readPropertySafe(input: object, key: string): unknown {
  try {
    return (input as Record<string, unknown>)[key]
  }
  catch (error) {
    return error
  }
}

function shouldSkipKey(input: object, key: string, checkOwn: boolean, skipEnvelope: boolean): boolean {
  if (checkOwn && !Object.hasOwn(input, key))
    return true
  return skipEnvelope && (key === 'result' || key === 'error')
}

function visitPlainObject(
  input: object,
  ctor: unknown,
  depth: number,
  maxDepth: number,
  maxString: number,
  maxKeys: number,
  seen: SeenAncestors,
  skipTraceEnvelopeKeys: boolean,
): SerializedValue {
  const out: { [key: string]: SerializedValue } = {}
  const checkOwn = ctor !== Object
  let childSeen: SeenAncestors
  let childSeenOwned = false
  let kept = 0
  let overflow = 0

  try {
    for (const key in input) {
      if (shouldSkipKey(input, key, checkOwn, skipTraceEnvelopeKeys))
        continue
      if (kept >= maxKeys) {
        overflow += 1
        continue
      }
      kept += 1
      const raw = readPropertySafe(input, key)
      if (typeof raw === 'object' && raw !== null && childSeen === undefined) {
        const pushed = pushAncestor(seen, input)
        childSeen = pushed.next
        childSeenOwned = pushed.owned
      }
      const serialized = visit(raw, depth + 1, maxDepth, maxString, maxKeys, childSeen)
      if (serialized !== undefined)
        out[key] = serialized
    }
    if (overflow > 0)
      out['…'] = `${overflow} more keys`
    return out
  }
  finally {
    if (childSeenOwned)
      (childSeen as WeakSet<object>).delete(input)
  }
}

/**
 * Flatten an arbitrary trace payload (request objects, sockets, errors,
 * cycles) into a JSON-shaped value. Never throws: anything it cannot
 * represent becomes a short placeholder string or is dropped.
 */
export function serializeTraceValue(value: unknown, options?: SerializeTraceValueOptions): SerializedValue {
  const maxDepth = options?.maxDepth ?? DEFAULT_MAX_DEPTH
  const maxString = options?.maxString ?? DEFAULT_MAX_STRING
  const maxKeys = options?.maxKeys ?? DEFAULT_MAX_KEYS
  return visit(value, 0, maxDepth, maxString, maxKeys, undefined) ?? null
}

/**
 * Serialize a `TracingChannel` context object while omitting the `result` and
 * `error` envelope fields in one pass, avoiding an intermediate `{ ...rest }`
 * shallow copy on every span phase.
 *
 * @internal
 */
export function serializeTraceContext(context: object): SerializedValue {
  return visitPlainObject(
    context,
    (context as { constructor?: unknown }).constructor,
    0,
    DEFAULT_MAX_DEPTH,
    DEFAULT_MAX_STRING,
    DEFAULT_MAX_KEYS,
    undefined,
    true,
  )
}
