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

/** Run each list from its natural base. Git resolves dot segments in the literal filenames. */
export async function fileSelection(cwd: string, root: string, paths: string[]) {
  if (!paths.length || cwd === root)
    return { cwd, paths, rootDiff: false }
  const rootCount = paths.filter(isRootPath).length
  if (!rootCount)
    return { cwd, paths, rootDiff: false }
  const cwdCount = paths.filter(path => CWD_RELATIVE.test(path)).length
  const fromRoot = rootCount > cwdCount && !needsOriginalCwd()
  if (fromRoot && !cwdCount)
    return { cwd: root, paths, rootDiff: true }

  // Translate only paths from the other base. Git supplies its own worktree prefix even for a symlinked cwd.
  const { stdout } = await runGit(cwd, [
    'rev-parse',
    fromRoot ? '--show-prefix' : '--show-cdup',
  ])
  const prefix = stdout.replace(/\n$/, '')
  const selected = paths.map((path) => {
    const rebase = fromRoot
      ? CWD_RELATIVE.test(path)
      : isRootPath(path)
    return rebase
      ? prefix + path
      : path
  })
  return {
    cwd: fromRoot ? root : cwd,
    paths: selected,
    rootDiff: true,
  }
}

export function fileArgs(command: string[], paths: string[]): string[] {
  return paths.length
    ? [
        '--literal-pathspecs',
        ...command,
        '--',
        ...paths,
      ]
    : command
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
