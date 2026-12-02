import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveInstallCommandLine } from './package-manager'

const tmps: string[] = []

function makeTmp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'devframe-package-manager-')))
  tmps.push(dir)
  return dir
}

afterEach(() => {
  while (tmps.length)
    rmSync(tmps.pop()!, { recursive: true, force: true })
})

describe('resolveInstallCommandLine', () => {
  it('uses the package manager named by the lockfile', async () => {
    const dir = makeTmp()
    writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 1\n')
    await expect(resolveInstallCommandLine('@scope/demo@1.2.3', dir)).resolves.toBe('pnpm add @scope/demo@1.2.3')
  })

  it('walks up from a nested directory to the project root', async () => {
    const dir = makeTmp()
    writeFileSync(join(dir, 'package-lock.json'), '{}\n')
    const nested = join(dir, 'packages', 'demo')
    mkdirSync(nested, { recursive: true })
    await expect(resolveInstallCommandLine('@scope/demo@1.2.3', nested)).resolves.toBe('npm install @scope/demo@1.2.3')
  })

  it('falls back to the npm spelling when nothing identifies the manager', async () => {
    await expect(resolveInstallCommandLine('@scope/demo@1.2.3', makeTmp())).resolves.toBe('npm install @scope/demo@1.2.3')
  })
})
