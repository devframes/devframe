// Unstable cross-package internals shared between `devframe` and `@devframes/*`
// packages. Not part of the public API; may change in any minor release.
export { loadAutoMcpAdapter, normalizeBasePath, resolveBasePath, resolveMcpConfig } from '../adapters/_shared'
export type { ResolvedMcpConfig } from '../adapters/_shared'
export { getMcpContent } from '../agent/mcp-content'
export { formatMcpError, stringifyForMcp } from '../agent/stringify'
export { argsToJsonSchema, returnToJsonSchema } from '../agent/to-json-schema'
export { importAgenticMcp } from '../node/agentic'
export type { AgenticMcpModule, MountedMcpHttp, MountMcpHttpOptions } from '../node/agentic'
export { LIST_CLIENTS_TOOL } from '../node/client-agent'
export type { ConnectedClient } from '../node/client-agent'
export { diagnostics } from '../node/diagnostics'
export { DevframeAgentHost } from '../node/host-agent'
export * from '../node/host-h3'
export { importRuntimeModule } from '../node/import-runtime-module'
export { listLiveDevframeInstances, probeDevframeOrigin, registerDevframeInstance } from '../node/instance-registry'
export type { DevframeInstanceRecord, DevframeInstanceRegistration } from '../node/instance-registry'
export { createInstanceShell, resolveInstanceRegister, samePath } from '../node/instance-shell'
export type {
  CreateInstanceShellOptions,
  InstanceRegisterConfig,
  InstanceShell,
  InstanceShellApi,
  InstanceShellInit,
  InstanceShellInternals,
  InstanceWsTier,
  StartedServer,
} from '../node/instance-shell'
export { createContextRpcServer } from '../node/rpc-core'
export type { ContextRpcServer, CreateContextRpcServerOptions } from '../node/rpc-core'
export { normalizeHttpServerUrl } from '../node/utils'
export { createRpcWireCodec, peekRpcWireFrame } from '../rpc/wire-codec'
export type { RpcWireCodec } from '../rpc/wire-codec'
export { toolInputToCommandArgs } from '../tool-input'
