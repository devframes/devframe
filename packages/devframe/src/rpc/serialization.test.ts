import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { strictJsonStringify } from './serialization'

describe('strictJsonStringify', () => {
  it('matches JSON.stringify for plain JSON values', () => {
    const value = {
      a: 1,
      b: 'two',
      c: [true, null, 3.14],
    }
    expect(strictJsonStringify(value)).toBe(JSON.stringify(value))
  })

  it('accepts a plain object from another realm', () => {
    const value = runInNewContext('({ nested: { x: 1 } })')
    expect(strictJsonStringify([value])).toBe('[{"nested":{"x":1}}]')
  })

  it('rejects class instances and Maps from another realm', () => {
    const [instance, map] = runInNewContext('[new (class Point {})(), new Map()]')
    expect(() => strictJsonStringify(instance)).toThrowError(/is a Point/)
    expect(() => strictJsonStringify(map)).toThrowError(/is a Map/)
  })

  it('rejects Map', () => {
    expect(() => strictJsonStringify({
      a: new Map([
        ['k', 1],
      ]),
    }, 'fn'))
      .toThrowError(/jsonSerializable: true.*is a Map/)
  })

  it('rejects Set', () => {
    expect(() => strictJsonStringify({
      a: new Set([1, 2]),
    }, 'fn'))
      .toThrowError(/is a Set/)
  })

  it('rejects Date', () => {
    expect(() => strictJsonStringify({
      when: new Date(),
    }, 'fn'))
      .toThrowError(/is a Date/)
  })

  it('rejects BigInt', () => {
    expect(() => strictJsonStringify({ n: 1n }, 'fn'))
      .toThrowError(/is a BigInt/)
  })

  it('rejects class instances', () => {
    class Thing {
      x = 1
    }
    expect(() => strictJsonStringify({
      t: new Thing(),
    }, 'fn'))
      .toThrowError(/is a Thing/)
  })

  it('rejects undefined inside an array (lossy → null in JSON)', () => {
    expect(() => strictJsonStringify({
      items: [1, undefined, 3],
    }, 'fn'))
      .toThrowError(/is a undefined/)
  })

  it('allows undefined as an object property (legitimate optional field)', () => {
    expect(strictJsonStringify({ a: 1, missing: undefined })).toBe('{"a":1}')
  })

  it('allows undefined at the root (action returning nothing)', () => {
    expect(strictJsonStringify(undefined)).toBe(undefined as any)
  })

  it('rejects circular references via the native TypeError', () => {
    const obj: any = { a: 1 }
    obj.self = obj
    expect(() => strictJsonStringify(obj, 'fn'))
      .toThrowError(/circular|Converting circular/i)
  })

  it('mentions the function name in the diagnostic', () => {
    expect(() => strictJsonStringify({
      a: new Map(),
    }, 'plugin:my-fn'))
      .toThrowError(/plugin:my-fn/)
  })

  it('delegates serialization to native JSON.stringify without a replacer', () => {
    const spy = vi.spyOn(JSON, 'stringify')
    try {
      const result = strictJsonStringify({
        a: 1,
        b: {
          c: [2, 3],
        },
      })
      expect(result).toBe('{"a":1,"b":{"c":[2,3]}}')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]).toHaveLength(1)
    }
    finally {
      spy.mockRestore()
    }
  })
})
