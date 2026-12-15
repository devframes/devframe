import type { TerminalPreset, TerminalSessionInfo } from '@devframes/plugin-terminals/types'
import type { Meta, StoryObj } from '@storybook/svelte-vite'
import { PRESETS_STATE_KEY, SESSIONS_STATE_KEY } from '@devframes/plugin-terminals/constants'
import App from './App.svelte'

interface MockRpcOptions {
  sessions?: TerminalSessionInfo[]
  presets?: TerminalPreset[]
}

// Hermetic stand-in for the devframe RPC client so stories render offline.
function mockRpc(options: MockRpcOptions = {}) {
  const sessions = options.sessions ?? []
  const presets = options.presets ?? []
  const state = (initial: unknown) =>
    Promise.resolve({
      value: () => initial,
      on: () => () => {},
    })
  return {
    status: 'connected' as const,
    events: {
      on: () => () => {},
    },
    sharedState: {
      get: (key: string, opts?: { initialValue?: unknown }) => {
        if (key === SESSIONS_STATE_KEY)
          return state({ sessions })
        if (key === PRESETS_STATE_KEY)
          return state({ presets })
        return state(opts?.initialValue ?? {})
      },
    },
    call: async (method: string) => (method.endsWith(':list')
      ? sessions
      : undefined),
    streaming: {
      subscribe: () => ({
        [Symbol.asyncIterator]() {
          return {
            next: () => new Promise<never>(() => {}),
          }
        },
        cancel() {},
      }),
    },
  }
}

const sampleSessions: TerminalSessionInfo[] = [
  {
    id: 'shell-1',
    title: 'bash',
    command: '/bin/bash',
    args: [],
    cwd: '/workspace/devframe',
    cols: 80,
    rows: 24,
    mode: 'interactive',
    status: 'running',
    backend: 'pty',
    pid: 4210,
    termCwd: '/workspace/devframe',
    createdAt: 1,
  },
  {
    id: 'build-1',
    title: 'build',
    command: 'pnpm',
    args: ['run', 'build'],
    cwd: '/workspace/devframe',
    cols: 80,
    rows: 24,
    mode: 'readonly',
    status: 'exited',
    exitCode: 0,
    backend: 'pipe',
    createdAt: 2,
  },
]

const samplePresets: TerminalPreset[] = [
  {
    id: 'dev',
    title: 'Dev server',
    command: 'pnpm',
    args: ['dev'],
    mode: 'readonly',
  },
  {
    id: 'shell',
    title: 'Shell',
    command: '/bin/bash',
    args: [],
    mode: 'interactive',
  },
]

const meta = {
  title: 'Terminals/Panel',
  component: App,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof App>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {
  args: {
    rpc: mockRpc() as any,
    autostart: false,
  },
}

export const WithSessions: Story = {
  args: {
    rpc: mockRpc({ sessions: sampleSessions, presets: samplePresets }) as any,
    autostart: false,
  },
}
