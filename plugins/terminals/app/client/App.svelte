<script lang="ts">
  import type { TerminalPreset, TerminalSessionInfo } from '@devframes/plugin-terminals/types'
  import type { DevframeConnectionStatus, DevframeRpcClient } from 'devframe/client'
  import type { TerminalAppearance } from './appearance'
  import type { DotState } from './design'
  import { DOCKS_ACTIVE_STATE_KEY, PLUGIN_ID, PRESETS_STATE_KEY, SESSIONS_STATE_KEY } from '@devframes/plugin-terminals/constants'
  import {
    AlertDialog,
    AlertDialogBackdrop,
    AlertDialogClose,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
  } from '@ui-sdk/svelte/alert-dialog'
  import { Button } from '@ui-sdk/svelte/button'
  import { Input } from '@ui-sdk/svelte/input'
  import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/svelte/menu'
  import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs'
  import { Toolbar, ToolbarButton } from '@ui-sdk/svelte/toolbar'
  import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/svelte/tooltip'
  import { onMount } from 'svelte'
  import {
    button,
    connectionBody,
    connectionGlyph,
    connectionPanel,
    connectionState,
    connectionTitle,
    dot,
    iconButton,
    modalBackdrop,
    modalCard,
    nav,
    navBrand,
    navTab,
    popup,
    popupItem,
    tag,
    toolbar,
    tooltip,
  } from './design'
  import { readAppearance, saveAppearance } from './appearance'
  import AppearanceDialog from './AppearanceDialog.svelte'
  import TerminalView from './TerminalView.svelte'

  interface Props {
    rpc: DevframeRpcClient
    autostart: boolean
  }

  const { rpc, autostart }: Props = $props()

  let connectionStatus = $state<DevframeConnectionStatus>('connected')

  $effect(() => {
    connectionStatus = rpc.status ?? 'connected'
    return rpc.events?.on('connection:status', (status: DevframeConnectionStatus) => {
      connectionStatus = status
    })
  })

  const connCopy = $derived(connectionState(connectionStatus))

  let isDark = $state(true)
  let sessions = $state<TerminalSessionInfo[]>([])
  let presets = $state<TerminalPreset[]>([])
  let activeId = $state<string | null>(null)
  let renamingId = $state<string | null>(null)
  let renameDraft = $state('')
  let presetsOpen = $state(false)
  let appearance = $state.raw(readAppearance())

  function applyAppearance(next: TerminalAppearance): void {
    appearance = next
    saveAppearance(next)
  }

  interface ConfirmDialog {
    title: string
    body: string
    confirmLabel: string
    confirmDescription: string
    onConfirm: () => void
  }
  let confirmOpen = $state(false)
  let confirmDialog = $state<ConfirmDialog | null>(null)

  const activeSession = $derived(sessions.find(s => s.id === activeId) ?? null)

  const exitedCount = $derived(
    sessions.filter(s => !isExternal(s) && s.status !== 'running').length,
  )

  // Queued focus request from hub dock activation when the session hasn't arrived yet.
  let pendingFocusId: string | null = null

  function requestFocus(id: string): void {
    if (sessions.some(s => s.id === id)) {
      activeId = id
      pendingFocusId = null
    }
    else {
      pendingFocusId = id
    }
  }

  function readHashId(): string | null {
    if (typeof location === 'undefined')
      return null
    return new URLSearchParams(location.hash.replace(/^#/, '')).get('id')
  }

  function writeHashId(id: string): void {
    if (typeof location === 'undefined' || typeof history === 'undefined')
      return
    const target = `#id=${id}`
    if (location.hash !== target)
      history.replaceState(history.state, '', target)
  }

  function displayName(info: TerminalSessionInfo): string {
    return info.customTitle || info.termTitle || info.processName || info.title
  }

  function isExternal(info: TerminalSessionInfo): boolean {
    return Boolean(info.channel)
  }

  function pickActive(list: TerminalSessionInfo[]): void {
    if (pendingFocusId && list.some(x => x.id === pendingFocusId)) {
      activeId = pendingFocusId
      pendingFocusId = null
      return
    }
    if (activeId && !list.some(x => x.id === activeId))
      activeId = null
    if (!activeId && list.length) {
      const hashId = readHashId()
      activeId = (hashId && list.some(x => x.id === hashId)) ? hashId : list[list.length - 1].id
    }
  }

  onMount(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const applyScheme = (dark: boolean): void => {
      isDark = dark
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.classList.toggle('light', !dark)
    }
    applyScheme(mq.matches)
    const onMq = (e: MediaQueryListEvent): void => applyScheme(e.matches)
    mq.addEventListener('change', onMq)

    const onHashChange = (): void => {
      const id = readHashId()
      if (id && sessions.some(s => s.id === id))
        activeId = id
    }
    window.addEventListener('hashchange', onHashChange)

    return () => {
      mq.removeEventListener('change', onMq)
      window.removeEventListener('hashchange', onHashChange)
    }
  })

  onMount(() => {
    let offSessions: (() => void) | undefined
    let offPresets: (() => void) | undefined

    rpc.sharedState.get(PRESETS_STATE_KEY, { initialValue: { presets: [] } }).then((state: any) => {
      presets = state.value().presets || []
      offPresets = state.on('updated', (full: any) => { presets = full.presets || [] })
    })

    rpc.sharedState.get(SESSIONS_STATE_KEY, { initialValue: { sessions: [] } }).then((state: any) => {
      const sync = (list: TerminalSessionInfo[]): void => {
        sessions = list
        pickActive(list)
      }
      sync(state.value().sessions || [])
      offSessions = state.on('updated', (full: any) => sync(full.sessions || []))
    })

    return () => {
      offSessions?.()
      offPresets?.()
    }
  })

  let offActivation: (() => void) | undefined

  function applyActivation(activation: unknown): void {
    if (!activation || typeof activation !== 'object')
      return
    const { dockId, params } = activation as { dockId?: string, params?: Record<string, unknown> }
    if (dockId !== PLUGIN_ID)
      return
    const sessionId = params?.sessionId
    if (typeof sessionId === 'string')
      requestFocus(sessionId)
  }

  onMount(() => {
    rpc.sharedState.get(DOCKS_ACTIVE_STATE_KEY, { initialValue: { activation: null } }).then((state: any) => {
      applyActivation(state.value().activation)
      offActivation = state.on('updated', (full: any) => applyActivation(full.activation))
    })
    return () => offActivation?.()
  })

  onMount(async () => {
    let existing: TerminalSessionInfo[] | null = null
    try {
      existing = await rpc.call('devframes:plugin:terminals:list') as TerminalSessionInfo[]
    }
    catch {
      existing = null
    }
    if (existing) {
      sessions = existing
      pickActive(existing)
    }
    const hasSessions = existing ? existing.length > 0 : sessions.length > 0
    if (autostart && !hasSessions)
      spawn({ mode: 'interactive' })
  })

  $effect(() => {
    if (activeId)
      writeHashId(activeId)
  })

  async function spawn(req: any): Promise<void> {
    try {
      const info = await rpc.call('devframes:plugin:terminals:spawn', req) as any
      if (info?.id)
        activeId = info.id
    }
    catch {}
  }

  function runPreset(id: string): void {
    presetsOpen = false
    spawn({ presetId: id })
  }

  function control(s: TerminalSessionInfo, action: 'terminate' | 'restart' | 'remove'): void {
    if (isExternal(s))
      rpc.call(`hub:terminals:${action}`, s.id).catch(() => {})
    else
      rpc.call(`devframes:plugin:terminals:${action}`, { id: s.id }).catch(() => {})
  }

  function canRestart(s: TerminalSessionInfo): boolean {
    return s.restartable !== false
  }

  function restartSession(id: string): void {
    const s = sessions.find(x => x.id === id)
    if (s)
      control(s, 'restart')
  }

  function killSession(id: string): void {
    const s = sessions.find(x => x.id === id)
    if (!s)
      return
    confirmDialog = {
      title: 'Kill process',
      body: `Terminate “${displayName(s)}”? The process stops, but the session stays in the list so you can read its output or restart it.`,
      confirmLabel: 'Confirm kill',
      confirmDescription: `Terminate running terminal process ${displayName(s)}`,
      onConfirm: () => control(s, 'terminate'),
    }
    confirmOpen = true
  }

  function removeSession(id: string): void {
    const s = sessions.find(x => x.id === id)
    if (!s)
      return
    if (s.status === 'running') {
      confirmDialog = {
        title: 'Remove terminal',
        body: `“${displayName(s)}” is still running. Removing it terminates the process and discards its output.`,
        confirmLabel: 'Kill & remove',
        confirmDescription: `Terminate and remove running terminal ${displayName(s)}`,
        onConfirm: () => control(s, 'remove'),
      }
      confirmOpen = true
      return
    }
    control(s, 'remove')
  }

  function resolveConfirm(): void {
    const action = confirmDialog?.onConfirm
    confirmDialog = null
    action?.()
  }

  function clearExited(): void {
    rpc.call('devframes:plugin:terminals:clear-exited').catch(() => {})
  }

  function startRename(s: TerminalSessionInfo): void {
    if (isExternal(s))
      return
    renamingId = s.id
    renameDraft = displayName(s)
  }

  function commitRename(id: string): void {
    if (renamingId !== id)
      return
    const next = renameDraft.trim()
    renamingId = null
    rpc.call('devframes:plugin:terminals:rename', { id, title: next }).catch(() => {})
  }

  function focusSelect(node: HTMLInputElement) {
    node.focus()
    node.select()
  }

  function statusDot(status: string): DotState {
    if (status === 'running')
      return 'running'
    return status === 'exited' ? 'idle' : 'error'
  }
</script>

{#snippet terminalIcon(icon: string, className = '')}
  {#if icon.startsWith('mask:')}
    {@const maskUrl = icon.slice(5).trim()}
    <div
      class="shrink-0 w-1em h-1em {className}"
      aria-hidden="true"
      style:background-color={maskUrl ? 'currentColor' : 'transparent'}
      style:mask={maskUrl ? `url(${JSON.stringify(maskUrl)}) center / contain no-repeat` : 'none'}
      style:mask-mode="alpha"
    ></div>
  {:else}
    <div class="{icon} shrink-0 {className}" aria-hidden="true"></div>
  {/if}
{/snippet}

{#if connCopy}
  <div class={connectionPanel('absolute inset-0 color-base font-sans')}>
    <div class="{connCopy.icon} {connectionGlyph(connCopy.spin)}" aria-hidden="true"></div>
    <div class="flex flex-col gap-1">
      <p class={connectionTitle()}>{connCopy.title}</p>
      <p class={connectionBody()}>{connCopy.body}</p>
    </div>
    {#if connCopy.reloadable}
      <Button class={button({ variant: 'primary', size: 'sm' })} onclick={() => location.reload()}>
        <span class="i-ph-arrow-clockwise" aria-hidden="true"></span>
        <span>Reload</span>
      </Button>
    {/if}
  </div>
{:else}
  <Tabs
    bind:value={() => activeId ?? '', (next) => { activeId = next || null }}
    class="absolute inset-0 flex flex-col bg-base color-base font-sans of-hidden"
  >
    <nav class={nav()}>
      <div class={navBrand('pr-2 mr-1 border-r border-base')}>
        <div class="i-ph-terminal-window-duotone text-base color-active" aria-hidden="true"></div>
        <span class="hidden sm:inline">Terminals</span>
      </div>

      <div class="flex-1 flex items-center gap-1 of-x-auto of-y-hidden py-1 min-w-0">
        <TabsList aria-label="Terminal sessions" class="flex items-center gap-1">
          {#each sessions as s (s.id)}
            {#if renamingId === s.id}
              <Input
                bind:value={renameDraft}
                aria-label={`Rename terminal ${displayName(s)}`}
                class="text-sm w-44 px2 py1 rounded border border-active bg-secondary color-base outline-none font-mono"
                spellcheck={false}
                onkeydown={(e: KeyboardEvent) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitRename(s.id)
                  }
                  else if (e.key === 'Escape') {
                    e.preventDefault()
                    renamingId = null
                  }
                }}
                onblur={() => commitRename(s.id)}
                onclick={(e: MouseEvent) => e.stopPropagation()}
              >
                {#snippet render({ props })}
                  <input {...props} use:focusSelect />
                {/snippet}
              </Input>
            {:else}
              <div class="group relative inline-flex items-center shrink-0">
                <TabsTab
                  value={s.id}
                  class={navTab({ active: activeId === s.id, class: 'pr-6' })}
                  title={isExternal(s) ? displayName(s) : `${displayName(s)} - double-click to rename`}
                  ondblclick={(e: MouseEvent) => {
                    if (isExternal(s))
                      return
                    e.preventDefault()
                    e.stopPropagation()
                    startRename(s)
                  }}
                >
                  <span class={dot(statusDot(s.status))} aria-hidden="true"></span>
                  {#if s.icon}
                    {@render terminalIcon(s.icon)}
                  {/if}
                  <span class="truncate">{displayName(s)}</span>
                </TabsTab>
                <Button
                  aria-label={`Close terminal ${displayName(s)}`}
                  data-agent-confirm={s.status !== 'running' ? `Remove terminal ${displayName(s)} and discard its scrollback` : undefined}
                  class="absolute right-1 inline-flex items-center justify-center rounded p-0.5 op0 group-hover:op60 focus-visible:op100 hover:op100! transition-opacity shrink-0"
                  onclick={() => removeSession(s.id)}
                >
                  <span class="i-ph-x text-xs" aria-hidden="true"></span>
                </Button>
              </div>
            {/if}
          {/each}
        </TabsList>

        <Tooltip>
          <TooltipTrigger>
            {#snippet render({ props })}
              <Button
                {...props}
                class={iconButton({ variant: 'ghost', size: 'sm', class: 'shrink-0' })}
                aria-label="New terminal"
                onclick={() => spawn({ mode: 'interactive' })}
              >
                <span class="i-ph-plus" aria-hidden="true"></span>
              </Button>
            {/snippet}
          </TooltipTrigger>
          <TooltipContent class={tooltip()}>New terminal</TooltipContent>
        </Tooltip>
      </div>

      {#if exitedCount > 0}
        <Tooltip>
          <TooltipTrigger>
            {#snippet render({ props })}
              <Button
                {...props}
                class={button({ variant: 'outline', size: 'sm', class: 'shrink-0' })}
                aria-label="Clear exited sessions"
                data-agent-confirm={`Remove all ${exitedCount} stopped terminal session(s) and discard their scrollback`}
                onclick={() => clearExited()}
              >
                <span class="i-ph-broom-duotone" aria-hidden="true"></span>
                <span class="hidden sm:inline">Clear exited</span>
              </Button>
            {/snippet}
          </TooltipTrigger>
          <TooltipContent class={tooltip()}>Remove all stopped sessions</TooltipContent>
        </Tooltip>
      {/if}

      {#if presets.length}
        <Menu bind:open={presetsOpen} onAction={(id) => runPreset(id)}>
          <MenuTrigger
            class={button({ variant: 'outline', size: 'sm', class: 'shrink-0 data-[open]:bg-active! data-[open]:color-active data-[open]:border-active!' })}
            aria-label="Presets"
          >
            <span class="i-ph-play-duotone" aria-hidden="true"></span>
            <span class="hidden sm:inline">Presets</span>
            <span class="i-ph-caret-down text-xs op-fade" aria-hidden="true"></span>
          </MenuTrigger>
          <MenuContent align="end" sideOffset={4} class={popup('min-w-52 flex flex-col gap-0.5')}>
            {#each presets as p (p.id)}
              <MenuItem value={p.id} class={popupItem()}>
                {@render terminalIcon(p.icon || 'i-ph-terminal-duotone', 'op-fade')}
                <span class="truncate flex-1">{p.title}</span>
                <span class="font-mono text-xs op-mute">{p.mode === 'interactive' ? 'tty' : 'log'}</span>
              </MenuItem>
            {/each}
          </MenuContent>
        </Menu>
      {/if}
      <AppearanceDialog {appearance} onApply={applyAppearance} />
    </nav>

    {#if activeSession}
      {@const s = activeSession}
      <div class={toolbar()}>
        <span class={tag(s.mode === 'interactive' ? 'blue' : 'amber')}>
          {s.mode === 'interactive' ? 'interactive' : 'readonly'}
        </span>
        <span class="font-mono truncate op-fade flex items-center gap-1.5" title={`${s.command} ${s.args.join(' ')}`}>
          {#if s.icon}
            {@render terminalIcon(s.icon, 'text-base')}
          {/if}
          {s.command}{s.args.length ? ` ${s.args.join(' ')}` : ''}
        </span>
        {#if s.termCwd}
          <span class="flex items-center gap-1 font-mono text-xs op-mute truncate" title={s.termCwd}>
            <div class="i-ph-folder-duotone shrink-0" aria-hidden="true"></div>
            <span class="truncate">{s.termCwd}</span>
          </span>
        {/if}
        <span class="flex items-center gap-1.5 op-mute font-mono text-xs tabular-nums shrink-0">
          {#if s.status === 'running'}
            <span class={dot('running')} aria-hidden="true"></span>
            {s.backend}{s.pid ? ` · ${s.pid}` : ''}
          {:else}
            {s.status}{s.exitCode != null ? ` (${s.exitCode})` : ''}
          {/if}
        </span>

        <div class="flex-1"></div>

        <Toolbar aria-label="Active terminal actions" class="flex items-center gap-1 shrink-0">
          {#if canRestart(s)}
            <Tooltip>
              <TooltipTrigger>
                {#snippet render({ props: tooltipProps })}
                  <ToolbarButton
                    {...tooltipProps}
                    class={iconButton({ variant: 'ghost', size: 'sm' })}
                    aria-label="Restart session"
                    data-agent-confirm={s.status === 'running' ? `Terminate and restart running terminal ${displayName(s)}` : undefined}
                    onclick={() => restartSession(s.id)}
                  >
                    <span class="i-ph-arrow-clockwise-duotone" aria-hidden="true"></span>
                  </ToolbarButton>
                {/snippet}
              </TooltipTrigger>
              <TooltipContent class={tooltip()}>Restart</TooltipContent>
            </Tooltip>
          {/if}
          {#if s.status === 'running'}
            <Tooltip>
              <TooltipTrigger>
                {#snippet render({ props: tooltipProps })}
                  <ToolbarButton
                    {...tooltipProps}
                    class={iconButton({ variant: 'ghost', size: 'sm', class: 'hover:text-red' })}
                    aria-label="Kill process"
                    onclick={() => killSession(s.id)}
                  >
                    <span class="i-ph-prohibit-duotone" aria-hidden="true"></span>
                  </ToolbarButton>
                {/snippet}
              </TooltipTrigger>
              <TooltipContent class={tooltip()}>Kill process</TooltipContent>
            </Tooltip>
          {:else}
            <Tooltip>
              <TooltipTrigger>
                {#snippet render({ props: tooltipProps })}
                  <ToolbarButton
                    {...tooltipProps}
                    class={iconButton({ variant: 'ghost', size: 'sm' })}
                    aria-label="Remove session"
                    data-agent-confirm={`Remove terminal ${displayName(s)} and discard its scrollback`}
                    onclick={() => removeSession(s.id)}
                  >
                    <span class="i-ph-trash-duotone" aria-hidden="true"></span>
                  </ToolbarButton>
                {/snippet}
              </TooltipTrigger>
              <TooltipContent class={tooltip()}>Remove session</TooltipContent>
            </Tooltip>
          {/if}
        </Toolbar>
      </div>
    {/if}

    <div class="relative flex-1 min-h-0 bg-base">
      {#if sessions.length === 0}
        <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 op-mute select-none">
          <div class="i-ph-terminal-window-duotone text-5xl" aria-hidden="true"></div>
          <div class="flex items-center gap-1.5 text-sm">
            <span>No sessions.</span>
            <Button
              class={button({ variant: 'outline', size: 'sm' })}
              onclick={() => spawn({ mode: 'interactive' })}
            >
              <span class="i-ph-plus" aria-hidden="true"></span>
              <span>Start new terminal</span>
            </Button>
          </div>
        </div>
      {/if}
      {#each sessions as s (s.id)}
        <TabsPanel value={s.id} keepMounted class="absolute inset-0">
          <TerminalView {rpc} info={s} active={activeId === s.id} {isDark} {appearance} />
        </TabsPanel>
      {/each}
    </div>

    <AlertDialog
      bind:open={confirmOpen}
      onOpenChange={(open, details) => {
        if (!open && details.returnValue === 'confirm')
          resolveConfirm()
      }}
      onOpenChangeComplete={(open) => {
        if (!open)
          confirmDialog = null
      }}
    >
      <AlertDialogBackdrop class={modalBackdrop()} />
      <AlertDialogContent class={modalCard('fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2')}>
        <div class="flex items-start gap-3">
          <div class="i-ph-warning-duotone text-xl text-error shrink-0 mt-0.5" aria-hidden="true"></div>
          <div class="flex flex-col gap-1 min-w-0">
            <AlertDialogTitle class="text-sm font-semibold color-base">
              {confirmDialog?.title ?? 'Confirm action'}
            </AlertDialogTitle>
            <AlertDialogDescription class="text-sm op-mute">
              {confirmDialog?.body ?? ''}
            </AlertDialogDescription>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <AlertDialogClose class={button({ variant: 'outline', size: 'sm' })}>
            Cancel
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            data-agent-confirm={confirmDialog?.confirmDescription ?? 'Terminates the running terminal process'}
            class={button({ variant: 'destructive', size: 'sm' })}
          >
            {confirmDialog?.confirmLabel ?? 'Confirm'}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  </Tabs>
{/if}
