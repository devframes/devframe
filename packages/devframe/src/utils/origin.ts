/**
 * Dependency-free origin and hostname predicates shared by WS, SSE, MCP origin
 * gates, and auth-link origin validation.
 */

/**
 * Whether `hostname` is loopback (`localhost`, `*.localhost`, `::1`, or a
 * canonical dotted-decimal IPv4 literal in `127.0.0.0/8`).
 *
 * Matches IPv4 structurally rather than `startsWith('127.')` so DNS names like
 * `127.attacker.example` cannot bypass the loopback origin gate.
 */
export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1')
    return true
  return isLoopbackIPv4(h)
}

/**
 * Whether a socket peer `address` (`net.Socket.remoteAddress`) is loopback:
 * `::1`, `127.0.0.0/8`, or IPv4-mapped IPv6 (`::ffff:127.0.0.1`).
 * Rejects hostnames so callers prove same-machine locality from the socket.
 */
export function isLoopbackAddress(address: string): boolean {
  let h = address.trim().replace(/^\[|\]$/g, '')
  const zone = h.indexOf('%') // strip IPv6 zone id (e.g. fe80::1%eth0)
  if (zone !== -1)
    h = h.slice(0, zone)
  if (h === '::1')
    return true
  const mapped = /^::ffff:(.+)$/i.exec(h)
  return isLoopbackIPv4(mapped ? mapped[1] : h)
}

function isLoopbackIPv4(hostname: string): boolean {
  const octets = hostname.split('.')
  if (octets.length !== 4 || !octets.every(isDecimalOctet))
    return false
  return Number(octets[0]) === 127
}

/** Canonical IPv4 octet: 1-3 digits, no leading zero, 0-255. */
function isDecimalOctet(part: string): boolean {
  if (!/^\d{1,3}$/.test(part) || (part.length > 1 && part[0] === '0'))
    return false
  return Number(part) <= 255
}

/**
 * Default origin policy for a localhost dev tool: allow requests with no
 * `Origin` header (native, non-browser clients), allow any loopback origin
 * (so cross-port localhost dev setups keep working), and allow explicitly
 * configured origins. Everything else, such as a real remote page in the dev's
 * browser, is rejected.
 */
export function isAllowedOrigin(origin: string | undefined, allowedOrigins: readonly string[]): boolean {
  if (!origin)
    return true
  if (allowedOrigins.includes(origin))
    return true
  try {
    return isLoopbackHostname(new URL(origin).hostname)
  }
  catch {
    return false
  }
}

/**
 * Decide whether a request-derived origin candidate may back a devframe's
 * advertised public origin, the destination of the OTP magic link. Stricter
 * than {@link isAllowedOrigin}: it rejects credentials, a path, a query, a
 * fragment, a malformed port, and non-HTTP(S) schemes, and adopts a candidate
 * only when its hostname is loopback or its canonical origin exactly matches
 * an `allowedOrigins` entry (a caller with no static list passes none, so only
 * loopback qualifies). Returns the canonical origin to adopt, or `undefined`
 * to reject. Forwarded headers are never consulted.
 */
export function validateOriginCandidate(
  candidate: string,
  allowedOrigins?: readonly string[],
): string | undefined {
  let url: URL
  try {
    url = new URL(candidate)
  }
  catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    return undefined
  // A canonical origin has no credentials, path, query, or fragment; any of
  // these means a full or poisoned URL, not a bare authority safe to advertise.
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== ''))
    return undefined
  const canonical = url.origin
  if (canonical === 'null')
    return undefined
  if (isLoopbackHostname(url.hostname) || allowedOrigins?.includes(canonical))
    return canonical
  return undefined
}
