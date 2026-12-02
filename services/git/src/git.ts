import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { isAbsolute, sep } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Field/record separators that never appear in git output we care about. */
export const UNIT = '\x1F'
export const RECORD = '\x1E'

const MAX_BUFFER = 1024 * 1024 * 64

const CWD_RELATIVE = sep === '\\'
  ? /^\.{1,2}(?:[/\\]|$)/
  : /^\.{1,2}(?:\/|$)/

function isRootPath(path: string): boolean {
  return !!path && !CWD_RELATIVE.test(path) && !isAbsolute(path)
}

// Git resolves these paths against the directory where its process starts.
const GIT_PATH_SETTINGS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_GRAFT_FILE',
  'GIT_SHALLOW_FILE',
  'GIT_CONFIG',
  'GIT_CONFIG_GLOBAL',
  'GIT_CONFIG_SYSTEM',
]

function needsOriginalCwd(): boolean {
  return GIT_PATH_SETTINGS.some((key) => {
    const value = process.env[key]
    return value && !isAbsolute(value)
  }) || !!process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES || !!process.env.GIT_CONFIG_PARAMETERS
}

interface FileSelection {
  cwd: string
  paths: string[]
  rootDiff: boolean
  gitDir?: string
}

/** Select the same repository and preserve Git's native interpretation of literal file paths. */
export async function fileSelection(cwd: string, root: string, paths: string[]): Promise<FileSelection> {
  if (!paths.length || cwd === root)
    return { cwd, paths, rootDiff: false }
  const rootCount = paths.filter(isRootPath).length
  if (!rootCount)
    return { cwd, paths, rootDiff: false }
  const cwdCount = paths.filter(path => CWD_RELATIVE.test(path)).length
  let fromRoot = !needsOriginalCwd()
  let selected = paths
  if (cwdCount || !fromRoot) {
    // --show-cdup contains only ../ components. The worktree prefix can itself contain newlines.
    const { stdout } = await runGit(cwd, ['rev-parse', '--show-cdup', '--show-prefix'])
    const end = stdout.indexOf('\n')
    const toRoot = stdout.slice(0, end)
    const toCwd = stdout.slice(end + 1, -1)
    fromRoot = fromRoot && cwdCount * Buffer.byteLength(toCwd) < rootCount * Buffer.byteLength(toRoot)
    selected = paths.map((path) => {
      if (fromRoot) {
        return CWD_RELATIVE.test(path)
          ? toCwd + path
          : path
      }
      return isRootPath(path)
        ? toRoot + path
        : path
    })
  }
  if (!fromRoot)
    return { cwd, paths: selected, rootDiff: true }
  // Two Git directories can share one working tree. Use the Git directory discovered by the service.
  const { stdout } = await runGit(cwd, ['rev-parse', '--absolute-git-dir'])
  return {
    cwd: root,
    paths: selected,
    rootDiff: true,
    gitDir: stdout.replace(/\n$/, ''),
  }
}

export function fileArgs(command: string[], selection: FileSelection): string[] {
  if (!selection.paths.length)
    return command
  const repo = selection.gitDir
    ? [`--git-dir=${selection.gitDir}`, `--work-tree=${selection.cwd}`]
    : []
  return [
    '--literal-pathspecs',
    ...repo,
    ...command,
    '--',
    ...selection.paths,
  ]
}

export interface GitRunResult {
  stdout: string
  stderr: string
}

/**
 * Run a git command in `cwd`. Rejects when git exits non-zero; callers that
 * tolerate failure (e.g. "no upstream configured") should use {@link tryGit}.
 */
export async function runGit(cwd: string, args: string[]): Promise<GitRunResult> {
  // Inherited glob and case-folding modes conflict with the service's exact file selections.
  const selectingFiles = args[0] === '--literal-pathspecs'
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd,
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
    /** Force plain, locale-independent output so parsers stay stable. */
    env: {
      ...process.env,
      ...(selectingFiles && { GIT_GLOB_PATHSPECS: '0', GIT_ICASE_PATHSPECS: '0' }),
      GIT_PAGER: 'cat',
      GIT_OPTIONAL_LOCKS: '0',
      LC_ALL: 'C',
    },
  })
  return { stdout, stderr }
}

/** Run a git command, returning trimmed stdout or `null` when it fails. */
export async function tryGit(cwd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await runGit(cwd, args)
    return stdout.replace(/\n$/, '')
  }
  catch {
    return null
  }
}

/**
 * Caller-supplied revisions must not start with `-`, which Git would parse as
 * an option before it treats the value as a revision.
 */
export function isSafeRevision(rev: string): boolean {
  return rev.length > 0 && !rev.startsWith('-')
}

/** Resolve the repository root for `cwd`, or `null` when `cwd` is outside a repo. */
export async function resolveRepoRoot(cwd: string): Promise<string | null> {
  return tryGit(cwd, ['rev-parse', '--show-toplevel'])
}

/** Split git output on a separator, dropping the trailing empty segment. */
export function splitClean(input: string, separator: string): string[] {
  return input.split(separator).filter(part => part.length > 0)
}

/**
 * Extract a concise, single-line message from a failed `execFile` error.
 * git writes useful text (e.g. "nothing to commit") to stdout/stderr.
 */
export function gitErrorMessage(error: unknown): string {
  const e = error as { stderr?: string, stdout?: string, message?: string }
  const text = (e?.stderr || e?.stdout || e?.message || 'git command failed').trim()
  return text.split('\n')[0]
}
