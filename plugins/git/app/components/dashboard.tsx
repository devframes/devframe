'use client'

import type { GitBranches } from '@devframes/service-git'
import type { DevframeRpcClient } from 'devframe/client'
import { createAgent, registerTools } from '@ui-sdk/react/agent'
import { Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/react/resizable'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  connectionIndicator,
  nav as navBar,
  navBrand,
  popup,
  popupItem,
  resizableHandle,
  tab as tabClass,
  tabsList,
} from '../lib/design'
import { CommitDetailsPanel } from './commit-details-panel'
import { ConnectionState } from './connection-state'
import { LogPanel } from './log-panel'
import { RpcProvider, useRpc } from './rpc-provider'
import { StatusPanel } from './status-panel'
import { useTheme } from './theme'
import { IconButton } from './ui/button'
import { Icon } from './ui/icon'
import { useRpcResource } from './use-rpc-resource'

const gitAgent = typeof window !== 'undefined'
  ? createAgent({
      allow: step => !step.confirm,
    })
  : null

type DashboardPane = 'commits' | 'changes'

interface NavItem {
  id: DashboardPane
  label: string
  icon: string
}

const NAV_ITEMS: NavItem[] = [
  { id: 'commits', label: 'Commits', icon: 'i-ph-git-commit-duotone' },
  { id: 'changes', label: 'Changes', icon: 'i-ph-git-diff-duotone' },
]

function ConnectionBadge() {
  const { status } = useRpc()
  const conn = connectionIndicator(status)
  if (!conn)
    return null
  return (
    <span className={conn.class}>
      <span className={conn.dot} />
      {conn.label}
    </span>
  )
}

function ThemeToggle() {
  const { toggle } = useTheme()
  return (
    <IconButton variant="ghost" size="sm" onClick={toggle} aria-label="Toggle light/dark theme">
      <Icon name="i-ph-sun-duotone dark:i-ph-moon-duotone" className="size-4" />
    </IconButton>
  )
}

function BranchSelect({
  branches,
  disabled,
  value,
  onSelect,
}: {
  branches: GitBranches | null
  disabled: boolean
  value: string | null
  onSelect: (name: string) => void
}) {
  const items = useMemo(
    () => (branches?.isRepo
      ? branches.branches.map(b => ({ value: b.name, label: b.name }))
      : []),
    [branches],
  )
  const placeholder = !branches?.isRepo
    ? 'Not a repository'
    : branches.branches.length === 0
      ? 'No branches'
      : 'Select branch'

  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onValueChange={(next) => {
        if (next)
          onSelect(next)
      }}
    >
      <SelectLabel className="sr-only">Branch</SelectLabel>
      <SelectTrigger className="border-base bg-base hover:bg-active focus-visible:ring-primary-500/40 inline-flex h-7 max-w-48 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-sm color-base transition outline-none focus-visible:ring-2 data-[disabled]:pointer-events-none data-[disabled]:op-50">
        <Icon name="i-ph-git-branch-duotone" className="color-active size-3.5 shrink-0" />
        <SelectValue className="min-w-0 flex-1 truncate text-left" placeholder={placeholder} />
        <Icon name="i-ph-caret-up-down" className="color-faint size-3.5 shrink-0" />
      </SelectTrigger>
      <SelectContent
        sideOffset={4}
        className={popup('min-w-44 max-h-72 overflow-y-auto')}
      >
        {items.map(branch => (
          <SelectItem
            key={branch.value}
            value={branch.value}
            className={popupItem('justify-between')}
          >
            <span className="truncate">{branch.label}</span>
            <SelectItemIndicator>
              <Icon name="i-ph-check" className="color-active size-3.5 shrink-0" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function DashboardBody() {
  const [pane, setPane] = useState<DashboardPane>('commits')
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null)
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null)

  const branchesLoader = useCallback((rpc: DevframeRpcClient) => rpc.call('devframes:service:git:branches'), [])
  const {
    data: branches,
    loading: branchesLoading,
  } = useRpcResource<GitBranches>(branchesLoader)

  useEffect(() => {
    if (!branches?.isRepo) {
      setSelectedBranch(null)
      return
    }
    const names = branches.branches.map(branch => branch.name)
    const current = branches.current
      ?? branches.branches.find(branch => branch.current)?.name
      ?? null
    setSelectedBranch(prev => (prev && names.includes(prev))
      ? prev
      : (current ?? names[0] ?? null))
  }, [branches])

  const selectBranch = (name: string) => {
    setSelectedBranch(name)
    setSelectedCommit(null)
    setPane('commits')
  }

  const showCommitDetails = pane === 'commits' && selectedCommit !== null

  const mainPanels = (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <TabsPanel value="commits" className="flex min-h-0 flex-1 flex-col px-3 py-2.5 outline-none">
        <LogPanel
          branch={selectedBranch}
          selectedHash={selectedCommit}
          onSelectCommit={setSelectedCommit}
        />
      </TabsPanel>
      <TabsPanel value="changes" className="flex min-h-0 flex-1 flex-col px-3 py-2.5 outline-none">
        <StatusPanel />
      </TabsPanel>
    </section>
  )

  return (
    <Tabs
      value={pane}
      onValueChange={(next) => {
        if (next === 'commits' || next === 'changes')
          setPane(next)
      }}
      className="bg-base color-base flex h-svh w-full flex-col overflow-hidden"
    >
      <header className={navBar()}>
        <div className={navBrand()}>
          <Icon name="i-ph-git-fork-duotone" className="text-base color-active" />
          <span>Git</span>
        </div>

        <BranchSelect
          branches={branches}
          disabled={branchesLoading || !branches?.isRepo || branches.branches.length === 0}
          value={selectedBranch}
          onSelect={selectBranch}
        />

        <TabsList aria-label="Git views" className={tabsList()}>
          {NAV_ITEMS.map(({ id, label, icon }) => (
            <TabsTab
              key={id}
              value={id}
              className={tabClass()}
            >
              <Icon name={icon} className="size-4" />
              {label}
            </TabsTab>
          ))}
        </TabsList>

        <div className="flex-1" />
        <ConnectionBadge />
        <ThemeToggle />
      </header>

      <div className="flex min-h-0 flex-1">
        {showCommitDetails && selectedCommit
          ? (
              <Resizable
                autoSaveId="devframe-git:rail-right"
                className="flex min-h-0 w-full flex-1"
              >
                <ResizablePanel id="git-main" minSize={30} className="flex min-h-0 min-w-0 flex-col">
                  {mainPanels}
                </ResizablePanel>
                <ResizableHandle
                  aria-label="Resize commit details"
                  className={resizableHandle()}
                />
                <ResizablePanel
                  id="git-commit-details"
                  defaultSize="480px"
                  minSize="340px"
                  maxSize="760px"
                  className="flex min-h-0 flex-col p-3"
                >
                  <CommitDetailsPanel
                    hash={selectedCommit}
                    onClose={() => setSelectedCommit(null)}
                  />
                </ResizablePanel>
              </Resizable>
            )
          : mainPanels}
      </div>
    </Tabs>
  )
}

function DashboardGate() {
  const { status, error } = useRpc()
  if (status !== 'connected')
    return <ConnectionState status={status} error={error} />
  return <DashboardBody />
}

export function Dashboard() {
  useEffect(() => {
    if (!gitAgent)
      return
    return registerTools(gitAgent, {
      allow: () => true,
    })
  }, [])

  return (
    <RpcProvider>
      <DashboardGate />
    </RpcProvider>
  )
}
