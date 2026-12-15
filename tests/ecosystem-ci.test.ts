import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import process from 'node:process'
import { execSync } from 'tinyexec'
import { expect, it, onTestFinished } from 'vitest'
import { parse } from 'yaml'

function fixture(overrides: string, extraFile = false) {
  const root = mkdtempSync(resolve(tmpdir(), 'ecosystem-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const repo = resolve(root, '.ecosystem/devtools')
  const consumer = resolve(repo, 'packages/core')
  const pkg = resolve(root, 'packages/devframe')
  const workspace = resolve(repo, 'pnpm-workspace.yaml')
  const candidate = resolve(root, '.ecosystem/devframe-1.0.0.tgz')
  for (const dir of [
    consumer,
    pkg,
    resolve(root, 'scripts'),
  ])
    mkdirSync(dir, { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../node_modules'), resolve(root, 'node_modules'), 'junction')
  copyFileSync(resolve(import.meta.dirname, '../scripts/ecosystem-ci.ts'), resolve(root, 'scripts/ecosystem-ci.ts'))
  writeFileSync(resolve(root, 'package.json'), '{"type":"module"}')
  writeFileSync(resolve(pkg, 'package.json'), JSON.stringify({ name: 'devframe', version: '1.0.0', main: 'index.js' }))
  writeFileSync(resolve(pkg, 'index.js'), 'module.exports = require("./marker")')
  writeFileSync(resolve(pkg, 'marker.js'), 'module.exports = "original"')
  writeFileSync(resolve(pkg, 'marker.json'), '"candidate"')
  execSync('pnpm', ['pack', '--pack-destination', repo], {
    nodePath: false,
    throwOnError: true,
    nodeOptions: { cwd: pkg },
  })
  if (extraFile)
    rmSync(resolve(pkg, 'marker.js'))
  else
    writeFileSync(resolve(pkg, 'marker.js'), 'module.exports = "candidate"')

  writeFileSync(resolve(repo, 'package.json'), JSON.stringify({
    private: true,
    scripts: { postinstall: 'pnpm run build', build: 'node packages/core/build.cjs', test: 'node --version' },
  }))
  writeFileSync(resolve(consumer, 'package.json'), JSON.stringify({
    name: 'core',
    dependencies: { devframe: '1.0.0' },
  }))
  writeFileSync(resolve(consumer, 'build.cjs'), 'require("node:fs").writeFileSync("built", require("devframe"))')
  writeFileSync(workspace, `offline: true
packages: [packages/*]
${overrides}`)
  function run() {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/ecosystem-ci.ts'], {
      cwd: root,
      env: {
        ...process.env,
        // Load devframe/utils/nostics through the same alias as the real script.
        TSX_TSCONFIG_PATH: resolve(import.meta.dirname, '../tsconfig.json'),
        ECOSYSTEM_KEEP: '1',
        ECOSYSTEM_DEVFRAME_REF: 'fixture',
      },
      encoding: 'utf8',
    })
    return { status: result.status, output: result.stdout + result.stderr }
  }
  return {
    run,
    workspace,
    candidate,
    built: resolve(repo, 'built'),
  }
}

it('installs the packed devframe and keeps sibling and catalog aliases on repeated runs', () => {
  const { run, workspace, candidate, built } = fixture(`overrides:
  devframe: &shared file:./devframe-1.0.0.tgz
  sibling: *shared
catalogs:
  deps:
    devframe: *shared
`)
  for (let i = 0; i < 2; i++) {
    const { status, output } = run()
    expect(status, output).toBe(0)
    expect(readFileSync(built, 'utf8')).toBe('candidate')
    rmSync(built)
    const yaml = readFileSync(workspace, 'utf8')
    expect(yaml).toContain('&shared')
    expect(yaml).toContain('*shared')
    expect(parse(yaml)).toMatchObject({
      overrides: { devframe: `file:${candidate}`, sibling: 'file:./devframe-1.0.0.tgz' },
      catalogs: {
        deps: { devframe: 'file:./devframe-1.0.0.tgz' },
      },
    })
  }
}, 30000)

it('adds missing overrides', () => {
  const { run, built } = fixture('')
  const { status, output } = run()
  expect(status, output).toBe(0)
  expect(readFileSync(built, 'utf8')).toBe('candidate')
}, 15000)

it.each(['changed', 'extra'])('stops before postinstall when the same version has %s files', (difference) => {
  const { run, built } = fixture('overrides:\n  devframe@1.0.0: file:./devframe-1.0.0.tgz\n', difference === 'extra')
  const { status, output } = run()
  expect(status, output).toBe(1)
  expect(output).toMatch(/DF0087.*marker\.js\b/s)
  expect(existsSync(built)).toBe(false)
}, 15000)

it('rejects unsupported overrides before install', () => {
  const { run, workspace } = fixture('overrides: []\n')
  const { status, output } = run()
  expect(status).toBe(1)
  expect(output).toMatch(/DF0087.*overrides/s)
  expect(output).not.toContain('$ pnpm install')
  expect(readFileSync(workspace, 'utf8')).toContain('overrides: []')
})
