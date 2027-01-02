/** Augmentable browser-side RPC function registry. */
export interface DevframeRpcClientFunctions {
  /** Clear cached RPC results and refresh cache eligibility. */
  'devframe:rpc:cache:invalidate': () => Promise<void>
  /** Invoke a tool registered in this browser document. @internal */
  'devframe:agent:invoke-client-tool': (id: string, args: Record<string, unknown>) => Promise<unknown>
  /** Server-to-client notification that this connection's auth token was revoked. @internal */
  'devframe:auth:revoked': () => Promise<void>
  /** Streaming chunk pushed to subscribed clients. @internal */
  'devframe:streaming:chunk': (channel: string, id: string, seq: number, chunk: any) => Promise<void>
  /** Streaming terminator pushed to subscribed clients. @internal */
  'devframe:streaming:end': (channel: string, id: string, error?: { name: string, message: string }) => Promise<void>
  /** Server-to-client cancel for an in-flight upload. @internal */
  'devframe:streaming:upload-cancel': (channel: string, id: string) => Promise<void>
  /** Full shared-state snapshot pushed to subscribed clients. @internal */
  'devframe:rpc:client-state:updated': (key: string, fullState: any, syncId: string) => Promise<void>
  /** Incremental shared-state patch pushed to subscribed clients. @internal */
  'devframe:rpc:client-state:patch': (key: string, patches: any[], syncId: string) => Promise<void>
}

/** Augmentable node-side RPC function registry. */
export interface DevframeRpcServerFunctions {
  /** Methods eligible for automatic client caching. @internal */
  'devframe:rpc:cacheable-functions': () => Promise<string[]>
  /** Replace this connection's browser-agent tool manifest for a tab id. @internal */
  'devframe:agent:sync-client-tools': (clientId: string, tools: import('../client/browser-agent').BrowserAgentToolManifest[], info: import('../client/browser-agent').BrowserAgentClientInfo) => Promise<void>
  /** Authenticate with a stored bearer token (`anonymous:` allows pre-trust calls). @internal */
  'anonymous:devframe:auth': (params: { authToken: string, ua: string, origin: string }) => Promise<{ isTrusted: boolean }>
  /** Exchange a one-time code for a node-issued bearer token (`anonymous:` allows pre-trust calls). @internal */
  'anonymous:devframe:auth:exchange': (params: { code: string, ua: string, origin: string }) => Promise<{ authToken: string | null, reason?: import('../node/auth/state').TempAuthExchangeFailure }>
  /** Request server auth banner print (`reissue: true` rotates code first). @internal */
  'anonymous:devframe:auth:request-code': (params: { ua: string, origin: string, reissue?: boolean }) => Promise<void>
  /** Self-revoke the caller's bearer token (requires trusted session). @internal */
  'devframe:auth:revoke': () => Promise<void>
  /** Subscribe to a shared-state key. @internal */
  'devframe:rpc:server-state:subscribe': (key: string) => Promise<void>
  /** Read current value for a shared-state key. @internal */
  'devframe:rpc:server-state:get': (key: string) => Promise<any>
  /** Replace a shared-state value from a client. @internal */
  'devframe:rpc:server-state:set': (key: string, value: any, syncId: string) => Promise<void>
  /** Apply a shared-state patch from a client. @internal */
  'devframe:rpc:server-state:patch': (key: string, patches: any[], syncId: string) => Promise<void>
  /** Subscribe to a streaming channel with optional replay cursor. @internal */
  'devframe:streaming:subscribe': (channel: string, id: string, opts?: { afterSeq?: number }) => Promise<void>
  /** Unsubscribe from a streaming channel. @internal */
  'devframe:streaming:unsubscribe': (channel: string, id: string) => Promise<void>
  /** Cancel a streaming subscription upstream. @internal */
  'devframe:streaming:cancel': (channel: string, id: string) => Promise<void>
  /** Upload chunk from client to server. @internal */
  'devframe:streaming:upload-chunk': (channel: string, id: string, seq: number, chunk: any) => Promise<void>
  /** Upload terminator from client to server. @internal */
  'devframe:streaming:upload-end': (channel: string, id: string, error?: { name: string, message: string }) => Promise<void>
  /** Start recording a Tracing Channel onto a `devframe:tracing` stream. @internal */
  'devframe:tracing:record': (name: string) => Promise<void>
  /** Stop recording a Tracing Channel (buffered records remain). @internal */
  'devframe:tracing:stop': (name: string) => Promise<void>
  /** Clear a Tracing Channel's buffered records. @internal */
  'devframe:tracing:clear': (name: string) => Promise<void>
}

/** Augmentable shared-state key registry. */
export interface DevframeRpcSharedStates {
  /** Installed wire-service advertisements (`package -> meta`); read-only from the browser. */
  'devframe:services': import('./services').DevframeServicesState
  /** Known Tracing Channels keyed by name; read-only from the browser. */
  'devframe:tracing:channels': Record<string, import('./tracing').DevframeTracingChannelInfo>
}
