import type { DevframeNodeRpcSession } from 'devframe/types'
import type { SharedState } from 'devframe/utils/shared-state'
import type { InternalAnonymousAuthStorage } from '../hub-internals/context'
import { DEVFRAME_OTP_URL_PARAM } from 'devframe/constants'
import { randomDigits, randomToken, timingSafeEqual } from 'devframe/utils/crypto-token'
import { parseUA } from 'ua-parser-modern'

/**
 * Format a raw `navigator.userAgent` string into the short display label
 * shown for a trusted device (e.g. "Chrome 120 | macOS 14 desktop").
 *
 * The client used to parse+format this itself, but that pulled
 * `ua-parser-modern` into the browser bundle for a label nothing else on
 * the client needs; the client now sends the raw string and parsing
 * happens here, at the server ingress, keeping the persisted label format
 * identical.
 */
export function describeUA(userAgent: string): string {
  const info = parseUA(userAgent)
  return [
    info.browser.name,
    info.browser.version,
    '|',
    info.os.name,
    info.os.version,
    info.device.type,
  ].filter(i => i).join(' ')
}

/** Number of decimal digits in a human-typed one-time authentication code. */
const TEMP_AUTH_CODE_LENGTH = 6
/**
 * How long an authentication code stays valid after it is (re)generated. A
 * 6-digit code only has ~20 bits of entropy, so a short lifetime plus the
 * attempt cap below are what keep it brute-force resistant.
 */
const TEMP_AUTH_CODE_TTL = 5 * 60_000
/** Failed attempts allowed against a single code before it is rotated. */
const TEMP_AUTH_MAX_ATTEMPTS = 5

let tempAuthCode: string | undefined
let tempAuthCodeExpiresAt = 0
let tempAuthFailedAttempts = 0

function generateTempCode(): string {
  return randomDigits(TEMP_AUTH_CODE_LENGTH)
}

function ensureTempAuthCode(): string {
  if (tempAuthCode === undefined) {
    tempAuthCode = generateTempCode()
    tempAuthCodeExpiresAt = Date.now() + TEMP_AUTH_CODE_TTL
  }

  return tempAuthCode
}

/**
 * The current one-time authentication code. Display this to the user (e.g. in
 * the dev-server terminal) so they can type it into the browser to authenticate.
 */
export function getTempAuthCode(): string {
  return ensureTempAuthCode()
}

/**
 * The current code plus its expiry timestamp, for display (e.g. the auth
 * banner). An already-expired code is rotated first, so the returned code is
 * always redeemable for its remaining lifetime.
 */
export function getTempAuthCodeInfo(): { code: string, expireAt: number } {
  ensureTempAuthCode()
  if (Date.now() > tempAuthCodeExpiresAt)
    rotateExpiredTempAuthCode()
  return { code: tempAuthCode!, expireAt: tempAuthCodeExpiresAt }
}

/**
 * Rotate the authentication code, resetting its expiry window and failed-attempt
 * counter. Call this when a new authentication flow begins (e.g. when an
 * untrusted client starts authenticating) so the displayed code is freshly
 * valid for its full TTL.
 */
export function refreshTempAuthCode(): string {
  tempAuthCode = generateTempCode()
  tempAuthCodeExpiresAt = Date.now() + TEMP_AUTH_CODE_TTL
  tempAuthFailedAttempts = 0
  return tempAuthCode
}

/**
 * The last code rotated out because its TTL elapsed, kept so an exchange
 * presenting it still reports `expired` instead of `mismatch`. The code is
 * never redeemable again; the record only classifies the failure reason.
 */
let lastExpiredTempAuthCode: string | undefined

/** Rotate out an expired code, keeping it for failure classification. */
function rotateExpiredTempAuthCode(): void {
  lastExpiredTempAuthCode = tempAuthCode
  refreshTempAuthCode()
}

/**
 * Build a "magic link" authentication URL that embeds a one-time code (OTP) in
 * the URL **fragment**. Opening it authenticates the client without typing;
 * print it on startup (devframe stays headless, so the host prints its own
 * banner). Defaults to the current code; the link is subject to the same TTL.
 *
 * The code rides the fragment (`#devframe_otp=…`), not the query string, so it
 * is never sent to the server, written to an access log, or leaked in a
 * `Referer` header; the browser client reads it locally (see
 * `consumeOtpFromUrl`). Any existing fragment parameters are preserved.
 */
export function buildOtpAuthUrl(baseUrl: string, code: string = getTempAuthCode()): string {
  const url = new URL(baseUrl)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  fragment.set(DEVFRAME_OTP_URL_PARAM, code)
  url.hash = fragment.toString()
  return url.href
}

/**
 * Re-authenticate a connection that presents a previously-issued bearer token.
 * Returns `true` and marks the session trusted when the token is known.
 *
 * Used by the `anonymous:devframe:auth` handler so a client that already
 * authenticated (token persisted in the browser) is trusted on reconnect
 * without entering the code again.
 */
export function verifyAuthToken(
  token: string,
  session: DevframeNodeRpcSession,
  storage: SharedState<InternalAnonymousAuthStorage>,
): boolean {
  const trusted = storage.value().trusted
  if (!token || !Object.hasOwn(trusted, token) || !trusted[token])
    return false

  session.meta.clientAuthToken = token
  session.meta.isTrusted = true
  return true
}

/**
 * Why one exchange attempt failed. `expired` means the code lifetime
 * elapsed, so no typed code can succeed until the user requests a new one.
 * This covers the current code past its lifetime, and a code that an
 * earlier rotation replaced. `mismatch` means the current code was still
 * valid, but the typed code matched no code. Lets callers tell the two
 * apart without changing {@link exchangeTempAuthCode}'s return contract.
 */
export type TempAuthExchangeFailure = 'expired' | 'mismatch'

/**
 * Exchange a one-time authentication code for a fresh, node-issued bearer token.
 *
 * On success this mints a high-entropy token, records it in the trusted store,
 * marks the calling session trusted, rotates the code, and returns the token
 * for the client to persist. Returns `null` on any failure and reports why
 * through `onFailure`, so the exchange RPC handler can tell an expired code
 * apart from a wrong one.
 *
 * Because the code is short and human-typed, verification is hardened against
 * brute force: it enforces a time-to-live, compares in constant time, and
 * rotates the code after {@link TEMP_AUTH_MAX_ATTEMPTS} failed attempts so an
 * attacker cannot keep guessing against the same code.
 */
export function exchangeTempAuthCode(
  code: string,
  session: DevframeNodeRpcSession,
  info: { ua: string, origin: string },
  storage: SharedState<InternalAnonymousAuthStorage>,
  onFailure?: (reason: TempAuthExchangeFailure) => void,
): string | null {
  const currentTempAuthCode = ensureTempAuthCode()

  // The code lifetime elapsed, so no typed code can succeed until the user
  // requests a new one. Report `expired` for any input: the reason describes
  // the blocked exchange, not the typed input. Rotate so a stale code can
  // never be redeemed.
  if (Date.now() > tempAuthCodeExpiresAt) {
    rotateExpiredTempAuthCode()
    onFailure?.('expired')
    return null
  }

  if (!timingSafeEqual(code, currentTempAuthCode)) {
    // A code that an earlier rotation replaced still reports expired. It
    // does not count toward the attempt cap.
    if (lastExpiredTempAuthCode !== undefined && timingSafeEqual(code, lastExpiredTempAuthCode)) {
      onFailure?.('expired')
      return null
    }
    tempAuthFailedAttempts += 1
    // Too many wrong guesses, so invalidate this code entirely.
    if (tempAuthFailedAttempts >= TEMP_AUTH_MAX_ATTEMPTS)
      refreshTempAuthCode()
    onFailure?.('mismatch')
    return null
  }

  // Code is valid, so mint a fresh, node-issued bearer token for this client.
  const authToken = randomToken()
  storage.mutate((state) => {
    state.trusted[authToken] = {
      authToken,
      ua: describeUA(info.ua),
      origin: info.origin,
      timestamp: Date.now(),
    }
  })
  session.meta.clientAuthToken = authToken
  session.meta.isTrusted = true

  // Rotate the code so it can never be replayed.
  refreshTempAuthCode()

  return authToken
}
