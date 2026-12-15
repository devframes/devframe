import process from 'node:process'
import { detect, resolveCommand } from 'package-manager-detector'

/**
 * The local-install command line for `spec` (a `name@version` string), using
 * the package manager of the project at `cwd`. npm projects get the full
 * `npm install` spelling (`resolveCommand` shortens it to `npm i`), and the
 * same spelling covers projects whose manager cannot be detected.
 */
export async function resolveInstallCommandLine(spec: string, cwd: string = process.cwd()): Promise<string> {
  const agent = (await detect({ cwd }))?.agent
  if (!agent || agent === 'npm')
    return `npm install ${spec}`
  const resolved = resolveCommand(agent, 'add', [spec])
  return resolved
    ? [resolved.command, ...resolved.args].join(' ')
    : `npm install ${spec}`
}
