import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomDigits, randomToken, timingSafeEqual } from 'devframe/utils/crypto-token'
import { createSharedState } from 'devframe/utils/shared-state'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStorage } from '../../storage'
import {
  exchangeTempAuthCode,
  getTempAuthCode,
  getTempAuthCodeInfo,
  refreshTempAuthCode,
  verifyAuthToken,
} from '../state'

function makeStorage() {
  return createSharedState({
    initialValue: { trusted: {} as Record<string, any> },
  }) as any
}
function makeSession() {
  return { meta: {} } as any
}
const INFO = { ua: 'test-ua', origin: 'http://localhost' }
const INHERITED_NAMES = [
  'constructor',
  '__proto__',
  'toString',
  'hasOwnProperty',
  'valueOf',
]

beforeEach(() => {
  refreshTempAuthCode()
})

describe('exchangeTempAuthCode', () => {
  it('exchanges a valid code for a token, trusts the session, and rotates the code', () => {
    const storage = makeStorage()
    const session = makeSession()
    const code = getTempAuthCode()
    const token = exchangeTempAuthCode(code, session, INFO, storage)
    expect(token).toBeTruthy()
    expect(session.meta.isTrusted).toBe(true)
    expect(session.meta.clientAuthToken).toBe(token)
    expect(storage.value().trusted[token!]).toMatchObject({ authToken: token, origin: INFO.origin })
    // Code is rotated so it can't be replayed.
    expect(getTempAuthCode()).not.toBe(code)
    // The now-stale code no longer works.
    expect(exchangeTempAuthCode(code, makeSession(), INFO, storage)).toBeNull()
  })

  it('rotates the code after 5 failed attempts', () => {
    const storage = makeStorage()
    const code = getTempAuthCode()
    const wrong = code === '000000'
      ? '111111'
      : '000000'
    for (let i = 0; i < 5; i++)
      expect(exchangeTempAuthCode(wrong, makeSession(), INFO, storage)).toBeNull()
    // Code rotated by the lockout, so the original valid code is now dead.
    expect(getTempAuthCode()).not.toBe(code)
    expect(exchangeTempAuthCode(code, makeSession(), INFO, storage)).toBeNull()
  })

  it('rejects and rotates an expired code', () => {
    vi.useFakeTimers()
    try {
      refreshTempAuthCode()
      const code = getTempAuthCode()
      vi.advanceTimersByTime(5 * 60_000 + 1) // past TEMP_AUTH_CODE_TTL
      const storage = makeStorage()
      expect(exchangeTempAuthCode(code, makeSession(), INFO, storage)).toBeNull()
      expect(getTempAuthCode()).not.toBe(code)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('reports why an exchange failed through onFailure', () => {
    const storage = makeStorage()
    const onFailure = vi.fn()
    const code = getTempAuthCode()
    const wrong = code === '000000'
      ? '111111'
      : '000000'

    // Wrong code -> mismatch
    expect(exchangeTempAuthCode(wrong, makeSession(), INFO, storage, onFailure)).toBeNull()
    expect(onFailure).toHaveBeenCalledWith('mismatch')

    // Valid code -> success, no failure reported
    onFailure.mockClear()
    expect(exchangeTempAuthCode(code, makeSession(), INFO, storage, onFailure)).toBeTruthy()
    expect(onFailure).not.toHaveBeenCalled()

    // Expired code -> expired
    vi.useFakeTimers()
    try {
      refreshTempAuthCode()
      const stale = getTempAuthCode()
      vi.advanceTimersByTime(5 * 60_000 + 1) // past TEMP_AUTH_CODE_TTL
      onFailure.mockClear()
      expect(exchangeTempAuthCode(stale, makeSession(), INFO, storage, onFailure)).toBeNull()
      expect(onFailure).toHaveBeenCalledWith('expired')
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('still reports expired for a code rotated out on expiry before the exchange', () => {
    vi.useFakeTimers()
    try {
      refreshTempAuthCode()
      const stale = getTempAuthCode()
      vi.advanceTimersByTime(5 * 60_000 + 1) // past TEMP_AUTH_CODE_TTL

      // The auth view's mount-time requestAuthCode() rotates the expired code.
      getTempAuthCodeInfo()
      const fresh = getTempAuthCode()
      expect(fresh).not.toBe(stale)

      // Reporting the old code as expired must not count toward the attempt cap.
      const storage = makeStorage()
      const onFailure = vi.fn()
      for (let i = 0; i < 5; i++) {
        onFailure.mockClear()
        expect(exchangeTempAuthCode(stale, makeSession(), INFO, storage, onFailure)).toBeNull()
        expect(onFailure).toHaveBeenCalledWith('expired')
      }
      expect(getTempAuthCode()).toBe(fresh)

      const wrong = ['000000', '111111', '222222'].find(c => c !== fresh && c !== stale)!
      onFailure.mockClear()
      expect(exchangeTempAuthCode(wrong, makeSession(), INFO, storage, onFailure)).toBeNull()
      expect(onFailure).toHaveBeenCalledWith('mismatch')
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('reports expired for any input once the code lifetime elapsed', () => {
    vi.useFakeTimers()
    try {
      refreshTempAuthCode()
      const stale = getTempAuthCode()
      vi.advanceTimersByTime(5 * 60_000 + 1) // past TEMP_AUTH_CODE_TTL

      // The window is dead, so even an input that never matched reports
      // expired. Only a re-issue can succeed, and the message must say so.
      const wrong = ['000000', '111111', '222222'].find(c => c !== stale)!
      const storage = makeStorage()
      const onFailure = vi.fn()
      expect(exchangeTempAuthCode(wrong, makeSession(), INFO, storage, onFailure)).toBeNull()
      expect(onFailure).toHaveBeenCalledWith('expired')

      // The rotation above opened a live window, so the same wrong input is
      // now a mismatch.
      onFailure.mockClear()
      expect(exchangeTempAuthCode(wrong, makeSession(), INFO, storage, onFailure)).toBeNull()
      expect(onFailure).toHaveBeenCalledWith('mismatch')

      // The code that expired still reports expired after the rotation.
      onFailure.mockClear()
      expect(exchangeTempAuthCode(stale, makeSession(), INFO, storage, onFailure)).toBeNull()
      expect(onFailure).toHaveBeenCalledWith('expired')
    }
    finally {
      vi.useRealTimers()
    }
  })
})

describe('verifyAuthToken', () => {
  it('verifies a known token and rejects an unknown one', () => {
    const storage = makeStorage()
    const token = exchangeTempAuthCode(getTempAuthCode(), makeSession(), INFO, storage)!
    const session = makeSession()
    expect(verifyAuthToken(token, session, storage)).toBe(true)
    expect(session.meta.isTrusted).toBe(true)
    expect(verifyAuthToken('not-a-real-token', makeSession(), storage)).toBe(false)
  })

  it.each(INHERITED_NAMES)('rejects the inherited property name %s', (name) => {
    const storage = makeStorage()
    exchangeTempAuthCode(getTempAuthCode(), makeSession(), INFO, storage)
    const session = makeSession()
    expect(verifyAuthToken(name, session, storage)).toBe(false)
    expect(session.meta.isTrusted).toBeUndefined()
    expect(session.meta.clientAuthToken).toBeUndefined()
  })

  it('verifies tokens loaded from a persisted auth.json and rejects inherited names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'devframe-auth-state-'))
    const filepath = join(dir, 'auth.json')
    const token = randomToken()
    writeFileSync(filepath, JSON.stringify({
      trusted: {
        [token]: {
          authToken: token,
          ua: 'ua',
          origin: INFO.origin,
          timestamp: 0,
        },
      },
    }))
    const storage = createStorage<any>({
      filepath,
      initialValue: { trusted: {} },
    })

    expect(verifyAuthToken(token, makeSession(), storage)).toBe(true)
    for (const name of INHERITED_NAMES)
      expect(verifyAuthToken(name, makeSession(), storage)).toBe(false)
  })
})

describe('crypto-token', () => {
  it('timingSafeEqual: equal for identical, false for different length/content', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true)
    expect(timingSafeEqual('abc', 'abd')).toBe(false)
    expect(timingSafeEqual('abc', 'abcd')).toBe(false)
  })
  it('randomDigits returns the requested length of decimal digits', () => {
    const d = randomDigits(6)
    expect(d).toHaveLength(6)
    expect(d).toMatch(/^\d{6}$/)
  })
  it('randomToken returns hex of the expected length', () => {
    expect(randomToken(16)).toMatch(/^[0-9a-f]{32}$/)
  })
})
