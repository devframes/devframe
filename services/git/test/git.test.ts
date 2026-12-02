import type { DevframeHost } from 'devframe/types'
import type { GitServiceApi } from '../src/index'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHostContext } from 'devframe/node'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGitService } from '../src/index'
import { createEditedRepo, createPathRepo, createSharedWorktreeRepo, createTempDir, createTempRepo } from './_repo'

const cleanups: (() => void)[] = []
const readmes: [string, string][] = [
  ['README.md', 'root'],
  ['packages/app/README.md', 'package'],
]
afterEach(() => {
  for (const fn of cleanups.splice(0))
    fn()
})

function nullHost(dir: string): DevframeHost {
  return {
    mountStatic: () => {},
    resolveOrigin: () => 'http://localhost',
    getStorageDir: () => join(dir, '.storage'),
  }
}

/** Install the git service against `cwd` and return its node API. */
async function createGit(cwd: string): Promise<GitServiceApi> {
  const ctx = await createHostContext({
    cwd,
    mode: 'dev',
    host: nullHost(cwd),
  })
  const install = ctx.services.install(createGitService())
  await ctx.services.ready()
  return (await install)!
}

describe('@devframes/service-git', () => {
  it('reports branch, staged, unstaged, and untracked status', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const status = await git.status()
    expect(status.isRepo).toBe(true)
    expect(status.branch).toBe('main')
    expect(status.detached).toBe(false)
    expect(status.head).toMatch(/^[0-9a-f]+$/)
    expect(status.clean).toBe(false)
    expect(status.canWrite).toBe(true)
    expect(status.staged).toContainEqual({ path: 'staged.txt', status: 'added' })
    expect(status.unstaged).toContainEqual({ path: 'README.md', status: 'modified' })
    expect(status.untracked).toContain('untracked.txt')
  })

  it('returns the commit log newest-first with parents', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const log = await git.log({ limit: 30 })
    expect(log.commits).toHaveLength(2)
    expect(log.commits[0].subject).toBe('feat: add a.txt')
    expect(log.commits[1].subject).toBe('init: add readme')
    expect(log.commits[0].parents).toEqual([log.commits[1].hash])
    expect(log.hasMore).toBe(false)
  })

  it('paginates the log and flags more history', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const page = await git.log({ limit: 1 })
    expect(page.commits).toHaveLength(1)
    expect(page.hasMore).toBe(true)
    const tail = await git.log({ limit: 1, skip: 2 })
    expect(tail.commits).toHaveLength(0)
    expect(tail.hasMore).toBe(false)
  })

  it('treats dashed revisions as invalid instead of git options (log + show)', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const logMarker = join(repo.dir, 'log-injected.txt')
    const log = await git.log({ ref: `--output=${logMarker}` })
    expect(log.commits).toEqual([])
    expect(existsSync(logMarker)).toBe(false)

    const showMarker = join(repo.dir, 'show-injected.txt')
    const detail = await git.show({ hash: `--output=${showMarker}` })
    expect(detail.found).toBe(false)
    expect(existsSync(showMarker)).toBe(false)
  })

  it('returns commit details with per-file change kinds', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const log = await git.log({ limit: 1 })
    const detail = await git.show({ hash: log.commits[0].hash })
    expect(detail.found).toBe(true)
    expect(detail.files.find(f => f.path === 'a.txt')?.status).toBe('added')
  })

  it('reads a file at a ref, signalling absence with found: false', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    // HEAD holds the committed README, not the modified working tree.
    const readme = await git.readFile({ path: 'README.md' })
    expect(readme.found).toBe(true)
    expect(readme.binary).toBe(false)
    expect(readme.ref).toBe('HEAD')
    expect(readme.content).toBe('# Demo\n')

    // `a.txt` only exists from the second commit, absent at the initial one.
    const log = await git.log({})
    const initHash = log.commits[1].hash
    const atInit = await git.readFile({ path: 'a.txt', ref: initHash })
    expect(atInit.found).toBe(false)
    expect(atInit.content).toBeNull()
    expect(atInit.ref).toBe(initHash)

    const atHead = await git.readFile({ path: 'a.txt' })
    expect(atHead.found).toBe(true)
    expect(atHead.content).toBe('hello\n')
  })

  it('treats a dashed ref as invalid when reading a file', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const marker = join(repo.dir, 'readfile-injected.txt')
    const file = await git.readFile({ path: 'README.md', ref: `--output=${marker}` })
    expect(file.found).toBe(false)
    expect(existsSync(marker)).toBe(false)
  })

  it('lists tags newest-first with target sha, date, and annotation flag', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const { tags } = await git.tags()
    expect(tags.map(t => t.name)).toEqual(['v1.0.0', 'v0.0.1'])

    const annotated = tags[0]
    expect(annotated.annotated).toBe(true)
    expect(annotated.subject).toBe('release one')
    // `creatordate` populates for annotated tags (a naive committerdate is empty).
    expect(annotated.date).toBe(Date.parse('2021-06-01T00:00:00Z'))

    const lightweight = tags[1]
    expect(lightweight.annotated).toBe(false)
    expect(lightweight.date).toBeGreaterThan(0)
    expect(lightweight.sha).toMatch(/^[0-9a-f]+$/)
  })

  it('scopes the log to commits touching given paths', async () => {
    const repo = createPathRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    expect((await git.log({})).commits).toHaveLength(3)

    const src = await git.log({
      paths: ['src'],
    })
    expect(src.commits.map(c => c.subject)).toEqual(['fix: src a', 'feat: src a'])

    const docs = await git.log({
      paths: ['docs/b.md'],
    })
    expect(docs.commits.map(c => c.subject)).toEqual(['docs: b'])
  })

  it('lists local branches, current first', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const result = await git.branches()
    expect(result.current).toBe('main')
    expect(result.branches[0].current).toBe(true)
    expect(result.branches.map(b => b.name).sort()).toEqual(['feature/x', 'main'])
  })

  it('summarizes working-tree, staged, and single-path diffs', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    const wt = await git.diff()
    expect(wt.staged).toBe(false)
    expect(wt.files.map(f => f.path)).toContain('README.md')
    expect(wt.files.map(f => f.path)).not.toContain('staged.txt')
    expect(wt.patch).toBeNull()

    const staged = await git.diff({ staged: true })
    expect(staged.files.map(f => f.path)).toContain('staged.txt')

    const single = await git.diff({ path: 'README.md' })
    expect(single.path).toBe('README.md')
    expect(single.patch).toContain('+more')
  })

  it('stages, unstages, and commits (writes always available)', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)

    let status = await git.stage({
      paths: ['README.md', 'untracked.txt'],
    })
    expect(status.staged.map(f => f.path)).toEqual(
      expect.arrayContaining(['staged.txt', 'README.md', 'untracked.txt']),
    )
    status = await git.unstage({
      paths: ['staged.txt'],
    })
    expect(status.staged.map(f => f.path)).not.toContain('staged.txt')

    const result = await git.commit({ message: 'test: commit from service' })
    expect(result.ok).toBe(true)
    expect(result.hash).toMatch(/^[0-9a-f]+$/)
    const log = await git.log({})
    expect(log.commits[0].subject).toBe('test: commit from service')
  })

  it.each(['.', 'packages/app'])('previews and reads the selected file from %s', async (cwd) => {
    const repo = createEditedRepo(readmes)
    cleanups.push(repo.cleanup)
    const git = await createGit(join(repo.dir, cwd))
    const paths = (await git.status()).unstaged.map(file => file.path)
    expect(paths).toEqual(['README.md', 'packages/app/README.md'])
    const root = { file: paths[0], location: 'root' }
    const pkg = { file: paths[1], location: 'package' }
    const selections = [
      { path: root.file, ...root },
      { path: pkg.file, ...pkg },
      {
        path: './README.md',
        ...(cwd === '.'
          ? root
          : pkg),
      },
    ]
    for (const { path, file, location } of selections) {
      const diff = await git.diff({ path })
      expect(diff.files.map(f => f.path)).toEqual([file])
      expect(diff.patch).toContain(`+${location} edited`)
      const log = await git.log({
        paths: [path],
      })
      expect(log.commits.map(c => c.subject)).toEqual([`add ${location}`])
      expect((await git.readFile({ path })).content).toBe(`${location} committed\n`)
    }

    await git.stage({ paths })
    for (const { path, file, location } of selections) {
      const diff = await git.diff({ path, staged: true })
      expect(diff.files.map(f => f.path)).toEqual([file])
      expect(diff.patch).toContain(`+${location} edited`)
    }
    const packagePath = 'packages//app/./README.md'
    expect((await git.diff({ path: packagePath, staged: true })).patch).toContain('+package edited')
    const remaining = await git.unstage({
      paths: [packagePath],
    })
    expect(remaining.staged.map(f => f.path)).toEqual([root.file])
  })

  it('stages and unstages root and explicit package paths in the same request', async () => {
    const repo = createEditedRepo(readmes)
    cleanups.push(repo.cleanup)
    const git = await createGit(join(repo.dir, 'packages/app'))
    const root = 'README.md'
    const pkg = 'packages/app/README.md'
    async function stagedAfter(action: 'stage' | 'unstage', ...paths: string[]) {
      const status = await git[action]({ paths })
      return status.staged.map(f => f.path)
    }

    expect(await stagedAfter('stage', root)).toEqual([root])
    expect(await stagedAfter('stage', '.')).toEqual([root, pkg])
    expect(await stagedAfter('unstage', root)).toEqual([pkg])
    expect(await stagedAfter('unstage', pkg)).toEqual([])
    expect(await stagedAfter('stage', '.')).toEqual([pkg])
    expect(await stagedAfter('unstage', './README.md')).toEqual([])
    expect(await stagedAfter('stage', root, './README.md')).toEqual([root, pkg])
    expect(await stagedAfter('unstage', '.')).toEqual([root])
    expect(await stagedAfter('stage', pkg)).toEqual([root, pkg])
    expect(await stagedAfter('unstage', root, './README.md')).toEqual([])
  })

  it('selects literal status paths for routes with brackets and names with spaces', async () => {
    const route = 'pages/[id].tsx'
    const space = ' note.md'
    const repo = createEditedRepo([
      [route, 'route'],
      ['pages/i.tsx', 'neighbor'],
      [space, 'space'],
      ['note.md', 'plain'],
    ])
    cleanups.push(repo.cleanup)
    const git = await createGit(join(repo.dir, 'pages'))

    expect((await git.diff({ path: route })).files.map(f => f.path)).toEqual([route])
    const log = await git.log({
      paths: ['./[id].tsx', space],
    })
    expect(log.commits.map(c => c.subject)).toEqual(['add space', 'add route'])
    expect((await git.readFile({ path: space })).content).toBe('space committed\n')
    const staged = await git.stage({
      paths: [route, '../ note.md'],
    })
    expect(staged.staged.map(f => f.path)).toEqual([space, route])
    await git.stage({
      paths: ['pages/i.tsx'],
    })
    const remaining = await git.unstage({
      paths: [route, space],
    })
    expect(remaining.staged.map(f => f.path)).toEqual(['pages/i.tsx'])
  })

  it('keeps relative Git settings bound to the service cwd', async () => {
    const repo = createEditedRepo(readmes)
    cleanups.push(repo.cleanup)
    const cwd = join(repo.dir, 'packages/app')
    vi.stubEnv('GIT_DIR', '../../.git')
    vi.stubEnv('GIT_WORK_TREE', '../..')
    try {
      const git = await createGit(cwd)
      const path = 'README.md'
      expect((await git.diff({ path })).patch).toContain('+root edited')
      const staged = await git.stage({
        paths: [path],
      })
      expect(staged.staged.map(f => f.path)).toEqual([path])
      const log = await git.log({
        paths: [path],
      })
      expect(log.commits.map(c => c.subject)).toEqual(['add root'])
      expect((await git.unstage({
        paths: [path],
      })).staged).toEqual([])
    }
    finally {
      vi.unstubAllEnvs()
    }
  })

  it('uses the selected Git directory when two indexes share a worktree', async () => {
    const repo = createSharedWorktreeRepo()
    cleanups.push(repo.cleanup)
    const inner = await createGit(join(repo.dir, 'packages/app'))
    const outer = await createGit(repo.dir)
    const paths = ['README.md']
    const log = await inner.log({ paths })
    expect(log.commits.map(c => c.subject)).toEqual(['inner README'])
    expect((await inner.stage({ paths })).staged.map(f => f.path)).toEqual(paths)
    expect((await outer.status()).staged).toEqual([])
    expect((await inner.unstage({ paths })).staged).toEqual([])
  })

  it('preserves relative diff headers for an absolute package file', async () => {
    const repo = createEditedRepo(readmes, true)
    cleanups.push(repo.cleanup)
    const cwd = join(repo.dir, 'packages/app')
    const git = await createGit(cwd)
    const path = join(cwd, 'README.md')
    const header = 'diff --git a/README.md b/README.md'
    expect((await git.diff({ path })).patch?.split('\n')[0]).toBe(header)
    await git.stage({
      paths: [path],
    })
    expect((await git.diff({ path, staged: true })).patch?.split('\n')[0]).toBe(header)
  })

  it('rejects an empty commit message', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const git = await createGit(repo.dir)
    const result = await git.commit({ message: '   ' })
    expect(result.ok).toBe(false)
    expect(result.hash).toBeNull()
  })

  it('degrades gracefully outside a git repository', async () => {
    const dir = createTempDir()
    cleanups.push(dir.cleanup)
    const git = await createGit(dir.dir)

    expect((await git.status()).isRepo).toBe(false)
    expect((await git.log({})).isRepo).toBe(false)
    expect((await git.branches()).isRepo).toBe(false)
    expect((await git.tags()).isRepo).toBe(false)
    expect((await git.diff()).isRepo).toBe(false)
    expect((await git.readFile({ path: 'README.md' })).isRepo).toBe(false)
  })

  it('registers scoped RPC that mirrors the node API', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const ctx = await createHostContext({
      cwd: repo.dir,
      mode: 'dev',
      host: nullHost(repo.dir),
    })
    void ctx.services.install(createGitService())
    await ctx.services.ready()

    const status = await (ctx.rpc.invokeLocal as (m: string, ...a: unknown[]) => Promise<{ isRepo: boolean }>)(
      'devframes:service:git:status',
    )
    expect(status.isRepo).toBe(true)
  })

  it('exposes agent-flagged read ops on the agent surface', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)
    const ctx = await createHostContext({
      cwd: repo.dir,
      mode: 'dev',
      host: nullHost(repo.dir),
    })
    void ctx.services.install(createGitService())
    await ctx.services.ready()

    // Auto-discovered from the RPC `agent` field; the hub's MCP surfaces this
    // as `devframes_service_git_status` (the e2e asserts that name).
    const tool = ctx.agent.getTool('devframes:service:git:status')
    expect(tool?.title).toBe('Git status')
  })
})
