import type { DevframeHost, DevframeNodeContext, DevframeRpcClientFunctions, DevframeRpcServerFunctions } from 'devframe/types'
import type { AuthBannerInfo } from '../interactive-auth'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRpcClient } from 'devframe/rpc/client'
import { createWsRpcChannel } from 'devframe/rpc/transports/ws-client'
import { getPort } from 'get-port-please'
import { describe, expect, it, vi } from 'vitest'
import { serveTestContext } from '../../../../../tests/helpers/serve-test-context'
import { getTempAuthCode } from '../../node/auth/state'
import { createHostContext } from '../../node/context'
import { getInternalContext } from '../../node/hub-internals/context'
import { createInteractiveAuth } from '../interactive-auth'

const INHERITED_NAMES = [
  'constructor',
  '__proto__',
  'toString',
  'hasOwnProperty',
  'valueOf',
]

function makeHost(storageDir: string): DevframeHost {
  return {
    mountStatic: () => {},
    resolveOrigin: () => 'http://localhost',
    getStorageDir: () => storageDir,
  }
}

async function createTestContext(): Promise<DevframeNodeContext> {
  const storageDir = mkdtempSync(join(tmpdir(), 'devframe-interactive-auth-'))
  return createHostContext({
    cwd: storageDir,
    mode: 'dev',
    host: makeHost(storageDir),
  })
}

/** Starts a fully-authenticated server with one trusted-only probe method. */
async function startAuthenticatedServer(
  banners: AuthBannerInfo[] = [],
  preTrust = false,
  onTrusted?: (info: { authToken: string }) => void,
) {
  const context = await createTestContext()
  context.rpc.register({
    name: 'test:trusted-only',
    type: 'query',
    handler: () => 'ok',
  })
  const auth = createInteractiveAuth(context, {
    banner: info => banners.push(info),
    onTrusted,
  })

  const host = '127.0.0.1'
  const port = await getPort({ port: 0, host })
  const server = await serveTestContext({
    context,
    host,
    port,
    auth,
    onPeerConnect: preTrust
      ? (_peer, session) => {
          session.meta.isTrusted = true
        }
      : undefined,
  })
  return { context, auth, server, host, port }
}

function connectClient(host: string, port: number, authToken?: string) {
  return createRpcClient<DevframeRpcServerFunctions, DevframeRpcClientFunctions>(
    {} as DevframeRpcClientFunctions,
    {
      channel: createWsRpcChannel({ url: `ws://${host}:${port}`, authToken }),
    },
  )
}

describe('recipes/interactive-auth', () => {
  it('createInteractiveAuth() returns a layer with the expected shape', async () => {
    const context = await createTestContext()
    const auth = createInteractiveAuth(context)

    expect(auth.rpcFunctions.map(fn => fn.name)).toEqual([
      'anonymous:devframe:auth',
      'anonymous:devframe:auth:exchange',
      'anonymous:devframe:auth:request-code',
      'devframe:auth:revoke',
    ])
    expect(typeof auth.authorize).toBe('function')
    expect(typeof auth.onConnect).toBe('function')
    expect(typeof auth.printBanner).toBe('function')
  })

  it('authorize() allows anonymous methods and requires trust for everything else', async () => {
    const context = await createTestContext()
    const auth = createInteractiveAuth(context)
    const session = { meta: {} } as any

    expect(auth.authorize('anonymous:devframe:auth', session)).toBe(true)
    expect(auth.authorize('anonymous:devframe:auth:exchange', session)).toBe(true)
    expect(auth.authorize('some-plugin:do-something', session)).toBe(false)

    session.meta.isTrusted = true
    expect(auth.authorize('some-plugin:do-something', session)).toBe(true)
  })

  it('printBanner() only prints once per code, with the code expiry', async () => {
    const context = await createTestContext()
    const seen: AuthBannerInfo[] = []
    const auth = createInteractiveAuth(context, {
      banner: info => seen.push(info),
    })

    auth.printBanner()
    auth.printBanner()
    expect(seen).toHaveLength(1)
    expect(seen[0]!.code).toBe(getTempAuthCode())
    expect(seen[0]!.expireAt).toBeGreaterThan(Date.now())
    expect(seen[0]!.requester).toBeUndefined()
  })

  it('request-code RPC prints the banner with the requester, dedupes per code, and reissue rotates it', async () => {
    const banners: AuthBannerInfo[] = []
    const { server, host, port } = await startAuthenticatedServer(banners)

    try {
      const client = connectClient(host, port)
      const requester = { ua: 'test', origin: 'http://localhost:5173' }

      // First hit of the auth view prints the current code once.
      await client.$call('anonymous:devframe:auth:request-code', requester)
      await client.$call('anonymous:devframe:auth:request-code', requester)
      expect(banners).toHaveLength(1)
      expect(banners[0]!.code).toBe(getTempAuthCode())
      expect(banners[0]!.expireAt).toBeGreaterThan(Date.now())
      expect(banners[0]!.requester?.origin).toBe('http://localhost:5173')

      // The manual "re-issue" button rotates the code and always prints.
      await client.$call('anonymous:devframe:auth:request-code', { ...requester, reissue: true })
      expect(banners).toHaveLength(2)
      expect(banners[1]!.code).not.toBe(banners[0]!.code)
      expect(banners[1]!.code).toBe(getTempAuthCode())
      client.$close()
    }
    finally {
      await server.close()
    }
  })

  it('round-trips: untrusted connect -> exchange -> trusted -> reconnect with the returned bearer, no new code', async () => {
    const { server, host, port } = await startAuthenticatedServer()

    try {
      // An untrusted connection can only reach `anonymous:`-prefixed methods.
      const untrusted = connectClient(host, port)
      await expect(untrusted.$call('test:trusted-only' as any)).rejects.toThrow()

      const handshake = await untrusted.$call('anonymous:devframe:auth', { authToken: '', ua: 'test', origin: 'http://localhost' })
      expect(handshake).toEqual({ isTrusted: false })

      const code = getTempAuthCode()
      const { authToken } = await untrusted.$call('anonymous:devframe:auth:exchange', { code, ua: 'test', origin: 'http://localhost' })
      expect(authToken).toBeTruthy()
      const codeAfterExchange = getTempAuthCode()
      expect(codeAfterExchange).not.toBe(code)

      // Now trusted; the probe method succeeds on the same connection.
      await expect(untrusted.$call('test:trusted-only' as any)).resolves.toBe('ok')
      untrusted.$close()

      // Reconnect with the returned bearer, trusted without a new code.
      const returning = connectClient(host, port, authToken!)
      const reauth = await returning.$call('anonymous:devframe:auth', { authToken: authToken!, ua: 'test', origin: 'http://localhost' })
      expect(reauth).toEqual({ isTrusted: true })
      await expect(returning.$call('test:trusted-only' as any)).resolves.toBe('ok')
      expect(getTempAuthCode()).toBe(codeAfterExchange)
      returning.$close()
    }
    finally {
      await server.close()
    }
  })

  it('onTrusted() fires once a code exchange succeeds; an exchange never prints a banner', async () => {
    const banners: AuthBannerInfo[] = []
    const trusted: { authToken: string }[] = []
    const { server, host, port } = await startAuthenticatedServer(banners, false, info => trusted.push({
      authToken: info.authToken,
    }))

    try {
      const client = connectClient(host, port)
      await client.$call('anonymous:devframe:auth:exchange', { code: 'wrong1', ua: 'test', origin: 'http://localhost' })
      expect(trusted).toHaveLength(0)

      const code = getTempAuthCode()
      const { authToken } = await client.$call('anonymous:devframe:auth:exchange', { code, ua: 'test', origin: 'http://localhost' })

      expect(trusted.map(info => info.authToken)).toEqual([authToken])
      // Printing is on-demand only (view mount / re-issue / printBanner()).
      expect(banners).toHaveLength(0)
      client.$close()
    }
    finally {
      await server.close()
    }
  })

  it('returns an exchange failure reason, telling an expired code apart from a wrong one', async () => {
    const { server, host, port } = await startAuthenticatedServer()

    try {
      const client = connectClient(host, port)

      const code = getTempAuthCode()
      const wrong = code === '000000'
        ? '111111'
        : '000000'
      await expect(client.$call('anonymous:devframe:auth:exchange', { code: wrong, ua: 'test', origin: 'http://localhost' }))
        .resolves
        .toEqual({ authToken: null, reason: 'mismatch' })

      // Jump past the code's TTL; the round-trip still runs on real timers.
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        vi.setSystemTime(Date.now() + 5 * 60_000 + 1)
        await expect(client.$call('anonymous:devframe:auth:exchange', { code, ua: 'test', origin: 'http://localhost' }))
          .resolves
          .toEqual({ authToken: null, reason: 'expired' })
      }
      finally {
        vi.useRealTimers()
      }

      // The expiry rotated the code, so the fresh one still exchanges.
      const fresh = getTempAuthCode()
      await expect(client.$call('anonymous:devframe:auth:exchange', { code: fresh, ua: 'test', origin: 'http://localhost' }))
        .resolves
        .toMatchObject({
          authToken: expect.any(String),
        })
      client.$close()
    }
    finally {
      await server.close()
    }
  })

  it('reports expired when a mount-time request-code rotates the expired code before the exchange', async () => {
    const { server, host, port } = await startAuthenticatedServer()

    try {
      const client = connectClient(host, port)
      const code = getTempAuthCode()

      // Jump past the code's TTL; the round-trip still runs on real timers.
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        vi.setSystemTime(Date.now() + 5 * 60_000 + 1)
        await client.$call('anonymous:devframe:auth:request-code', { ua: 'test', origin: 'http://localhost' })
        expect(getTempAuthCode()).not.toBe(code)
        await expect(client.$call('anonymous:devframe:auth:exchange', { code, ua: 'test', origin: 'http://localhost' }))
          .resolves
          .toEqual({ authToken: null, reason: 'expired' })
      }
      finally {
        vi.useRealTimers()
      }
      client.$close()
    }
    finally {
      await server.close()
    }
  })

  it('preserves trust established by the host before the client handshake', async () => {
    const { server, host, port } = await startAuthenticatedServer([], true)

    try {
      const client = connectClient(host, port)
      const handshake = await client.$call('anonymous:devframe:auth', { authToken: '', ua: 'test', origin: 'http://localhost' })

      expect(handshake).toEqual({ isTrusted: true })
      await expect(client.$call('test:trusted-only' as any)).resolves.toBe('ok')
      client.$close()
    }
    finally {
      await server.close()
    }
  })

  describe('remote-dock tokens (onConnect)', () => {
    // Minimal stand-in for the crossws `Peer`; `onConnect` only reads
    // `request.url` and `request.headers.get('origin')`.
    function fakePeer(token: string, origin?: string): any {
      return {
        request: {
          url: `/?devframe_auth_token=${encodeURIComponent(token)}`,
          headers: {
            get: (name: string) => (name.toLowerCase() === 'origin'
              ? origin ?? null
              : null),
          },
        },
      }
    }

    it('trusts a valid remote-dock token when originLock is off, regardless of origin', async () => {
      const context = await createTestContext()
      const auth = createInteractiveAuth(context)
      const token = getInternalContext(context).allocateRemoteToken('dock-1', 'http://localhost:5173', false)

      const session = { meta: {} } as any
      auth.onConnect(fakePeer(token, 'http://anywhere.example'), session)
      expect(session.meta.isTrusted).toBe(true)
      expect(session.meta.clientAuthToken).toBe(token)
    })

    it('honors originLock: trusts only when the request Origin matches the dock origin', async () => {
      const context = await createTestContext()
      const auth = createInteractiveAuth(context)
      const dockOrigin = 'http://localhost:5173'
      const token = getInternalContext(context).allocateRemoteToken('dock-2', dockOrigin, true)

      const matching = { meta: {} } as any
      auth.onConnect(fakePeer(token, dockOrigin), matching)
      expect(matching.meta.isTrusted).toBe(true)

      const mismatched = { meta: {} } as any
      auth.onConnect(fakePeer(token, 'http://evil.example'), mismatched)
      expect(mismatched.meta.isTrusted).toBeUndefined()

      const noOrigin = { meta: {} } as any
      auth.onConnect(fakePeer(token), noOrigin)
      expect(noOrigin.meta.isTrusted).toBeUndefined()
    })

    it('does not trust an unknown or revoked remote token', async () => {
      const context = await createTestContext()
      const auth = createInteractiveAuth(context)
      const internal = getInternalContext(context)
      const token = internal.allocateRemoteToken('dock-3', 'http://localhost:5173', false)
      internal.revokeRemoteTokensForDock('dock-3')

      const session = { meta: {} } as any
      auth.onConnect(fakePeer(token, 'http://localhost:5173'), session)
      expect(session.meta.isTrusted).toBeUndefined()

      const unknown = { meta: {} } as any
      auth.onConnect(fakePeer('deadbeef', 'http://localhost:5173'), unknown)
      expect(unknown.meta.isTrusted).toBeUndefined()
    })

    it.each(INHERITED_NAMES)('does not trust the inherited property name %s as a bearer token', async (name) => {
      const context = await createTestContext()
      const auth = createInteractiveAuth(context)

      const session = { meta: {} } as any
      auth.onConnect(fakePeer(name, 'http://localhost:5173'), session)
      expect(session.meta.isTrusted).toBeUndefined()
      expect(session.meta.clientAuthToken).toBeUndefined()
    })
  })

  it('does not trust inherited property names over the WS query param or the auth RPC', async () => {
    const { server, host, port } = await startAuthenticatedServer()

    try {
      for (const name of INHERITED_NAMES) {
        const client = connectClient(host, port, name)
        await expect(client.$call('test:trusted-only' as any)).rejects.toThrow()
        const result = await client.$call('anonymous:devframe:auth', { authToken: name, ua: 'test', origin: 'http://localhost' })
        expect(result).toEqual({ isTrusted: false })
        await expect(client.$call('test:trusted-only' as any)).rejects.toThrow()
        client.$close()
      }
    }
    finally {
      await server.close()
    }
  })

  it('self-revoke: devframe:auth:revoke drops the caller to untrusted and invalidates the token', async () => {
    const { server, host, port } = await startAuthenticatedServer()

    try {
      const client = connectClient(host, port)
      const code = getTempAuthCode()
      const { authToken } = await client.$call('anonymous:devframe:auth:exchange', { code, ua: 'test', origin: 'http://localhost' })
      expect(authToken).toBeTruthy()

      await client.$call('devframe:auth:revoke')
      await expect(client.$call('test:trusted-only' as any)).rejects.toThrow()
      client.$close()

      // The revoked token no longer re-authenticates.
      const reconnect = connectClient(host, port, authToken!)
      const result = await reconnect.$call('anonymous:devframe:auth', { authToken: authToken!, ua: 'test', origin: 'http://localhost' })
      expect(result).toEqual({ isTrusted: false })
      reconnect.$close()
    }
    finally {
      await server.close()
    }
  })
})
