import { diagnostics } from './diagnostics'

/**
 * Prefix marking `structured-clone-es` wire payloads (used when `jsonSerializable`
 * is `false`/omitted). Unprefixed frames are plain JSON (`{...}` birpc envelopes).
 */
export const STRUCTURED_CLONE_PREFIX = 's:'

/**
 * `JSON.stringify` with pre-validation throwing `DF0020` for lossy types
 * (`Map`, `Set`, `Date`, `BigInt`, class instances, `undefined` in arrays).
 * Pre-validating keeps V8 on its fast C++ serializer instead of a JS replacer.
 * Object-property `undefined`, root `undefined`, `Symbol`, and `Function` are allowed.
 */
export function strictJsonStringify(value: unknown, fnName: string = ''): string {
  validateJsonSafe(value, undefined, '', fnName, 0, undefined)
  return JSON.stringify(value)
}

const objectConstructorSource = Function.prototype.toString.call(Object)

function isPlainObjectPrototype(proto: object | null): boolean {
  if (proto === null || proto === Object.prototype)
    return true

  // Each realm has its own Object.prototype and native Object constructor.
  const ctor = Object.getOwnPropertyDescriptor(proto, 'constructor')?.value
  return typeof ctor === 'function'
    && ctor.prototype === proto
    && Function.prototype.toString.call(ctor) === objectConstructorSource
}

/** Depth after which we switch to cycle-tracking so deep trees stay safe without allocating a Set on the common path. */
const CYCLE_CHECK_DEPTH = 64

function validateArrayItems(
  value: unknown[],
  fnName: string,
  depth: number,
  seen: Set<object> | undefined,
): void {
  for (let i = 0, len = value.length; i < len; i++) {
    const item = value[i]
    if (item === undefined)
      throw nonJsonAt(fnName, 'undefined', value, i)
    if (typeof item === 'object' && item !== null)
      validateJsonSafe(item, value, i, fnName, depth + 1, seen)
    else if (typeof item === 'bigint')
      throw nonJsonAt(fnName, 'BigInt', value, i)
  }
}

function validateObjectProps(
  value: object,
  ctor: unknown,
  fnName: string,
  depth: number,
  seen: Set<object> | undefined,
): void {
  const checkOwn = ctor !== Object
  for (const prop in value) {
    if (checkOwn && !Object.hasOwn(value, prop))
      continue
    const item = (value as Record<string, unknown>)[prop]
    if (typeof item === 'object' && item !== null)
      validateJsonSafe(item, value, prop, fnName, depth + 1, seen)
    else if (typeof item === 'bigint')
      throw nonJsonAt(fnName, 'BigInt', value, prop)
  }
}

function validateJsonSafe(
  value: unknown,
  parent: unknown,
  key: string | number,
  fnName: string,
  depth: number,
  seen: Set<object> | undefined,
): void {
  if (typeof value !== 'object' || value === null) {
    if (typeof value === 'bigint')
      throw nonJsonAt(fnName, 'BigInt', parent, key)
    return
  }

  let activeSeen = seen
  if (depth >= CYCLE_CHECK_DEPTH) {
    activeSeen ??= new Set<object>()
    if (activeSeen.has(value)) {
      // Delegate circular references to native `JSON.stringify` so callers
      // observe the exact native `TypeError`.
      JSON.stringify(value)
      return
    }
    activeSeen.add(value)
  }

  try {
    if (Array.isArray(value)) {
      validateArrayItems(value, fnName, depth, activeSeen)
      return
    }
    const ctor = (value as { constructor?: unknown }).constructor
    if (ctor !== Object)
      assertPlainObject(value, parent, key, fnName)
    validateObjectProps(value, ctor, fnName, depth, activeSeen)
  }
  finally {
    activeSeen?.delete(value)
  }
}

/** Throw `DF0020` when a non-`Object`-constructor object is not JSON-safe. */
function assertPlainObject(original: object, holder: unknown, key: string | number, fnName: string): void {
  const proto = Object.getPrototypeOf(original)
  if (isPlainObjectPrototype(proto))
    return
  if (original instanceof Map)
    throw nonJsonAt(fnName, 'Map', holder, key)
  if (original instanceof Set)
    throw nonJsonAt(fnName, 'Set', holder, key)
  if (original instanceof Date)
    throw nonJsonAt(fnName, 'Date', holder, key)
  const ctorName = (original as { constructor?: { name?: string } }).constructor?.name
    ?? 'class instance'
  throw nonJsonAt(fnName, ctorName, holder, key)
}

function nonJsonAt(fnName: string, type: string, parent: unknown, key: string | number): Error {
  const path = formatPath(parent, key)
  return diagnostics.DF0020({ name: fnName || '<anonymous>', type, path })
}

function formatPath(parent: unknown, key: string | number): string {
  if (Array.isArray(parent))
    return `[${key}]`
  if (key === '')
    return '<root>'
  return String(key)
}
