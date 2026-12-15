import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineDiagnostics } from 'devframe/utils/nostics'
import { isAlias, isMap, isScalar, parseDocument, visit } from 'yaml'

const diagnostics = defineDiagnostics({
  docsBase: 'https://devfra.me/errors',
  codes: {
    DF0087: {
      why: (p: { reason: string }) => `Ecosystem CI failed. ${p.reason}`,
    },
  },
})

function fail(reason: string): never {
  throw diagnostics.DF0087({ reason })
}

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ecosystemDir = resolve(rootDir, '.ecosystem')
const devtoolsDir = resolve(ecosystemDir, 'devtools')

const REPO_URL = 'https://github.com/vitejs/devtools.git'
const RELEASES_API = 'https://api.github.com/repos/vitejs/devtools/releases/latest'
const KEEP = process.env.ECOSYSTEM_KEEP === '1'

interface PackageManifest {
  name: string
  version: string
  dependencies?: Record<string, string>
}

async function main(): Promise<void> {
  const ref = await resolveRef()
  log(`Target: vitejs/devtools @ ${ref}`)

  const tarball = packDevframe()
  log(`Packed devframe: ${tarball}`)

  prepareClone(ref)
  patchWorkspace(tarball)

  // vitejs/devtools runs its build from postinstall. Delay it until verification.
  run('pnpm', ['install', '--no-frozen-lockfile', '--ignore-scripts'], devtoolsDir)
  verifyDevframe(tarball)
  run('pnpm', ['rebuild', '--pending'], devtoolsDir)
  run('pnpm', ['build'], devtoolsDir)
  run('pnpm', ['test'], devtoolsDir)

  log('All downstream checks passed')
}

async function resolveRef(): Promise<string> {
  const override = process.env.ECOSYSTEM_DEVFRAME_REF
  if (override)
    return override

  const headers: Record<string, string> = { 'user-agent': 'devframe-ecosystem-ci' }
  if (process.env.GITHUB_TOKEN)
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`

  const res = await fetch(RELEASES_API, { headers })
  if (!res.ok)
    fail(`Failed to query latest release: ${res.status} ${res.statusText}`)
  const data = await res.json() as { tag_name?: string }
  if (!data.tag_name)
    fail('GitHub release payload missing tag_name')
  return data.tag_name
}

function packDevframe(): string {
  const devframePkg = resolve(rootDir, 'packages', 'devframe')
  const pkg = readManifest(resolve(devframePkg, 'package.json'))
  const expected = `${pkg.name}-${pkg.version}.tgz`

  mkdirSync(ecosystemDir, { recursive: true })
  for (const f of readdirSync(ecosystemDir)) {
    if (/^devframe-\d.*\.tgz$/.test(f))
      rmSync(resolve(ecosystemDir, f))
  }

  run('pnpm', ['pack', '--pack-destination', ecosystemDir], devframePkg)

  const tarball = resolve(ecosystemDir, expected)
  if (!existsSync(tarball))
    fail(`Expected packed tarball not found: ${tarball}`)
  return tarball
}

function prepareClone(ref: string): void {
  mkdirSync(ecosystemDir, { recursive: true })

  if (KEEP && existsSync(devtoolsDir)) {
    log(`Reusing existing clone at ${devtoolsDir} (ECOSYSTEM_KEEP=1)`)
    return
  }

  if (existsSync(devtoolsDir))
    rmSync(devtoolsDir, { recursive: true, force: true })

  // Use init + fetch instead of `clone --branch` so any ref works: tag,
  // branch, or commit SHA. GitHub allows fetching reachable SHAs by default.
  mkdirSync(devtoolsDir, { recursive: true })
  run('git', ['init', '--quiet'], devtoolsDir)
  run('git', ['remote', 'add', 'origin', REPO_URL], devtoolsDir)
  run('git', ['fetch', '--depth', '1', 'origin', ref], devtoolsDir)
  run('git', ['checkout', '--quiet', 'FETCH_HEAD'], devtoolsDir)
}

function patchWorkspace(tarball: string): void {
  const path = resolve(devtoolsDir, 'pnpm-workspace.yaml')
  const doc = parseDocument(readFileSync(path, 'utf8'))
  if (doc.errors.length || !isMap(doc.contents))
    fail(`Invalid ${path}. ${doc.errors.join(' ')}`)

  const overrides = doc.get('overrides', true)
  if (overrides !== undefined && (!isMap(overrides) || overrides.anchor))
    fail('Expected overrides to be a standalone mapping in pnpm-workspace.yaml.')

  const key = ['overrides', 'devframe']
  const previous = doc.getIn(key, true)
  if (previous !== undefined && !isScalar(previous) && !isAlias(previous))
    fail('Expected a scalar or alias for overrides.devframe.')

  // Move the shared version to its first use so later aliases still resolve.
  if (isScalar(previous) && previous.anchor) {
    visit(doc, {
      Alias(_, alias) {
        if (alias.resolve(doc) === previous)
          return previous.clone() as typeof previous
      },
    })
  }
  doc.setIn(key, doc.createNode(`file:${tarball}`))
  writeFileSync(path, doc.toString())
}

function packageFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile())
    .map(file => relative(dir, resolve(file.parentPath, file.name)))
    .filter(path => !path.startsWith(`node_modules${sep}`))
}

function verifyDevframe(tarball: string): void {
  const consumer = resolve(devtoolsDir, 'packages/core')
  if (!readManifest(resolve(consumer, 'package.json')).dependencies?.devframe)
    fail('Expected packages/core to depend on devframe.')

  // A fresh Node process avoids the tsx path aliases in this repository.
  const entry = fileURLToPath(execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    'process.stdout.write(import.meta.resolve("devframe"))',
  ], { cwd: consumer, encoding: 'utf8' }))
  const installed = dirname(createRequire(resolve(consumer, 'package.json')).resolve('devframe/package.json'))
  if (!installed.startsWith(devtoolsDir + sep) || !entry.startsWith(installed + sep))
    fail(`Unexpected devframe entry at ${entry} for packages/core.`)

  const temp = mkdtempSync(resolve(ecosystemDir, 'packed-'))
  try {
    run('tar', ['-xzf', tarball], temp)
    const packed = resolve(temp, 'package')
    const files = new Set([
      ...packageFiles(packed),
      ...packageFiles(installed),
    ])
    for (const file of files) {
      const source = resolve(packed, file)
      const target = resolve(installed, file)
      if (!existsSync(source) || !existsSync(target) || !readFileSync(source).equals(readFileSync(target)))
        fail(`Installed file ${target} differs from ${tarball}.`)
    }
    log(`Verified packed devframe for packages/core at ${entry}`)
  }
  finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function readManifest(file: string): PackageManifest {
  return JSON.parse(readFileSync(file, 'utf8')) as PackageManifest
}

function run(cmd: string, args: string[], cwd: string = rootDir): void {
  log(`$ ${cmd} ${args.join(' ')}  (in ${cwd})`)
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: false })
  if (result.error)
    fail(`Command failed to spawn: ${cmd} ${args.join(' ')}: ${result.error.message}`)
  if (result.signal)
    fail(`Command terminated by signal ${result.signal}: ${cmd} ${args.join(' ')}`)
  if (result.status !== 0)
    fail(`Command failed (exit ${result.status ?? 'unknown'}): ${cmd} ${args.join(' ')}`)
}

function log(msg: string): void {
  console.log(`[ecosystem-ci] ${msg}`)
}

main().catch((err) => {
  if (err?.code !== 'DF0087') {
    diagnostics.DF0087({
      reason: err instanceof Error
        ? err.message
        : String(err),
    }, { method: 'error' })
  }
  process.exitCode = 1
})
