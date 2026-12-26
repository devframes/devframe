interface DocumentAgentToolsEntry {
  count: number
  unregister: () => void
}

const REGISTRY_KEY = Symbol.for('@devframes/ui-sdk:agent-tools')

function getRegistry(): WeakMap<Document, DocumentAgentToolsEntry> {
  const host = globalThis as Record<symbol, WeakMap<Document, DocumentAgentToolsEntry> | undefined>
  host[REGISTRY_KEY] ??= new WeakMap<Document, DocumentAgentToolsEntry>()
  return host[REGISTRY_KEY]
}

/**
 * Shares one WebMCP `@ui-sdk` tool registration (`snapshot`, `query`, `act`)
 * per `Document` across independently bundled panels via a `Symbol.for` registry
 * on `globalThis`. Registers on `0 -> 1`, unregisters on `1 -> 0`, and ignores
 * duplicate calls to the returned release function.
 */
export function acquireDocumentAgentTools(
  register: () => () => void,
  doc: Document | null | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): () => void {
  if (!doc)
    return () => {}

  const registry = getRegistry()
  const existing = registry.get(doc)
  if (existing) {
    existing.count += 1
  }
  else {
    registry.set(doc, {
      count: 1,
      unregister: register(),
    })
  }

  let released = false
  return () => {
    if (released)
      return
    released = true
    const current = registry.get(doc)
    if (!current)
      return
    current.count -= 1
    if (current.count <= 0) {
      registry.delete(doc)
      current.unregister()
    }
  }
}
