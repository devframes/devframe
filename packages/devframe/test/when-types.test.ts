import { copyFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, it, onTestFinished } from 'vitest'

it('validates when expressions without installing whenexpr', () => {
  // A workspace install can resolve whenexpr from devframe's devDependencies.
  const dir = mkdtempSync(join(tmpdir(), 'devframe-when-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const pkg = join(dir, 'node_modules/devframe')
  cpSync(new URL('../dist', import.meta.url), join(pkg, 'dist'), { recursive: true })
  copyFileSync(new URL('../package.json', import.meta.url), join(pkg, 'package.json'))

  const entry = join(dir, 'index.mts')
  writeFileSync(entry, `
    import { evaluateWhen } from 'devframe/utils/when'

    const ctx = { dockOpen: true, paletteOpen: false }
    evaluateWhen('dockOpen && !paletteOpen', ctx)
    // @ts-expect-error Invalid operator
    evaluateWhen('dockOpen &&& !paletteOpen', ctx)
    // @ts-expect-error Unknown context key
    evaluateWhen('dockClosed', ctx)
  `)

  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    lib: ['lib.es2022.d.ts'],
    types: [],
    strict: true,
    skipLibCheck: false,
    noEmit: true,
  })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  expect(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual([])
})
