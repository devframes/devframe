/**
 * Maximum tool-name length several MCP clients enforce (the Anthropic API
 * pattern is `^[a-zA-Z0-9_-]{1,128}$`).
 */
const MAX_TOOL_NAME_LENGTH = 128

/**
 * Derive the wire-safe MCP tool name (`^[a-zA-Z0-9_-]{1,128}$`) from a
 * colon-namespaced internal tool id (e.g. `devframe:state:read` -> `devframe_state_read`).
 * Pure string transform usable from browser UIs too.
 */
export function toAgentToolName(id: string): string {
  return id.replace(/[^\w-]+/g, '_').slice(0, MAX_TOOL_NAME_LENGTH)
}
