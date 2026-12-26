'use client'

import type { FileStatusCode } from '@devframes/service-git'
import type { DiffChangeType, DiffFileChange } from './parse-patch'
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible'
import { useMemo } from 'react'
import { Badge } from '../ui/badge'
import { FileIcon } from '../ui/file-icon'
import { Icon } from '../ui/icon'
import { ScrollArea } from '../ui/scroll-area'
import { Skeleton } from '../ui/skeleton'
import { StatusMark } from '../ui/status-mark'
import { buildFileModel } from './build-model'
import { DiffFile } from './diff-file'
import { parseUnifiedPatch } from './parse-patch'

type DiffLayout = 'flat' | 'collapsible'

export interface DiffPatchViewProps {
  patch: string | null
  loading: boolean
  truncated: boolean
  scroll?: boolean
  layout?: DiffLayout
}

function changeTypeStatus(type: DiffChangeType): FileStatusCode {
  switch (type) {
    case 'new':
      return 'added'
    case 'deleted':
      return 'deleted'
    case 'rename-pure':
    case 'rename-changed':
      return 'renamed'
    default:
      return 'modified'
  }
}

function DiffFileSection({ file, defaultOpen }: { file: DiffFileChange, defaultOpen: boolean }) {
  const model = useMemo(() => buildFileModel(file), [file])
  const label = file.prevName
    ? `${file.prevName} → ${file.name}`
    : file.name

  return (
    <Collapsible defaultOpen={defaultOpen}>
      <CollapsibleTrigger
        aria-label={`Toggle diff for ${label}`}
        className="group hover:bg-active bg-secondary flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-left font-mono text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
      >
        <Icon name="i-ph-caret-right" className="color-faint size-3 transition-transform group-data-[open]:rotate-90" />
        <StatusMark code={changeTypeStatus(file.type)} />
        <FileIcon path={file.name} className="size-3.5" />
        <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
        {file.hunks.length > 0
          ? (
              <span className="shrink-0 tabular-nums">
                <span className="text-success">{`+${file.additions}`}</span>
                {' '}
                <span className="text-error">{`−${file.deletions}`}</span>
              </span>
            )
          : file.type.startsWith('rename')
            ? <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">renamed</Badge>
            : <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">bin</Badge>}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <DiffFile model={model} />
      </CollapsiblePanel>
    </Collapsible>
  )
}

function DiffFileBlock({ file }: { file: DiffFileChange }) {
  const model = useMemo(() => buildFileModel(file), [file])
  const label = file.prevName
    ? `${file.prevName} → ${file.name}`
    : file.name
  return (
    <div>
      <div className="bg-secondary flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-xs">
        <StatusMark code={changeTypeStatus(file.type)} />
        <FileIcon path={file.name} className="size-3.5" />
        <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
        <span className="shrink-0 tabular-nums">
          <span className="text-success">{`+${file.additions}`}</span>
          {' '}
          <span className="text-error">{`−${file.deletions}`}</span>
        </span>
      </div>
      <DiffFile model={model} />
    </div>
  )
}

export function DiffPatchView({ patch, loading, truncated, scroll = true, layout = 'flat' }: DiffPatchViewProps) {
  const files = useMemo(() => (patch
    ? parseUnifiedPatch(patch)
    : []), [patch])

  if (loading)
    return <Skeleton className="h-40 w-full" />
  if (!patch || files.length === 0)
    return <p className="color-muted p-3 text-sm">No textual diff available (binary or unchanged).</p>

  if (layout === 'collapsible') {
    return (
      <div className="flex flex-col [&>*+*]:border-t [&>*+*]:border-base">
        {files.map((file, i) => (
          <DiffFileSection key={file.name || i} file={file} defaultOpen={files.length === 1} />
        ))}
        {truncated && <p className="text-warning px-3 py-1 text-xs">Patch truncated.</p>}
      </div>
    )
  }

  const body = (
    <>
      <div className="flex flex-col [&>*+*]:border-t [&>*+*]:border-base">
        {files.map((file, i) => (
          <DiffFileBlock key={file.name || i} file={file} />
        ))}
      </div>
      {truncated && <p className="text-warning px-3 py-1 text-xs">Patch truncated.</p>}
    </>
  )
  if (!scroll)
    return <div>{body}</div>
  return <ScrollArea className="h-72 w-full">{body}</ScrollArea>
}
