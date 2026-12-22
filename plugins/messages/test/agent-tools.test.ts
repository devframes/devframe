import { describe, expect, it, vi } from 'vitest'
import { acquireDocumentAgentTools } from '../../../design/agent-tools'

describe('acquireDocumentAgentTools', () => {
  it('shares one registration per document across mounts and ignores duplicate release', () => {
    const docA = {} as Document
    const docB = {} as Document
    const unregisterA = vi.fn()
    const unregisterB = vi.fn()
    const registerA1 = vi.fn(() => unregisterA)
    const registerA2 = vi.fn(() => vi.fn())
    const registerB = vi.fn(() => unregisterB)

    const release1 = acquireDocumentAgentTools(registerA1, docA)
    const release2 = acquireDocumentAgentTools(registerA2, docA)
    const releaseB = acquireDocumentAgentTools(registerB, docB)

    expect(registerA1).toHaveBeenCalledTimes(1)
    expect(registerA2).not.toHaveBeenCalled()
    expect(registerB).toHaveBeenCalledTimes(1)

    release1()
    release1()
    expect(unregisterA).not.toHaveBeenCalled()

    release2()
    expect(unregisterA).toHaveBeenCalledTimes(1)
    expect(unregisterB).not.toHaveBeenCalled()

    releaseB()
    expect(unregisterB).toHaveBeenCalledTimes(1)

    const unregisterA2 = vi.fn()
    const registerA3 = vi.fn(() => unregisterA2)
    const release3 = acquireDocumentAgentTools(registerA3, docA)
    expect(registerA3).toHaveBeenCalledTimes(1)
    release3()
    expect(unregisterA2).toHaveBeenCalledTimes(1)
  })

  it('returns a no-op release when no document is available', () => {
    const register = vi.fn(() => vi.fn())
    const release = acquireDocumentAgentTools(register, null)
    release()
    expect(register).not.toHaveBeenCalled()
  })
})
