import { isIP } from 'node:net'

// Wildcard bind addresses (`0.0.0.0`, `::`, `''`) are not dialable by browsers; map them to `localhost`.
const NON_DIALABLE_HOSTS = new Set([
  '0.0.0.0',
  '127.0.0.1',
  '::',
  '0000:0000:0000:0000:0000:0000:0000:0000',
  '',
])

/** Map a bind host to a browser-dialable host. */
export function toDialableHost(host: string): string {
  return NON_DIALABLE_HOSTS.has(host)
    ? 'localhost'
    : host
}

/** Format a bind host for use in a URL authority (dialable, IPv6-bracketed). */
export function formatHostForUrl(host: string): string {
  const dialable = toDialableHost(host)
  return isIP(dialable) === 6
    ? `[${dialable}]`
    : dialable
}

export function normalizeHttpServerUrl(host: string, port: number | string): string {
  return `http://${formatHostForUrl(host)}:${port}`
}

/** A relative URL for the mount root must resolve against the discovery document. */
export function relativeDiscoveryPath(route: string): string {
  return route === '/'
    ? './'
    : route
}
