<script setup lang="ts">
import type { NodePath, QueryStats } from '@devframes/plugin-data-inspector/engine'
import type { QueryObservation } from '../composables/query-observation'
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
import DisplayBytes from '@antfu/design/components/Display/DisplayBytes.vue'
import DisplayDuration from '@antfu/design/components/Display/DisplayDuration.vue'
import { Button } from '@ui-sdk/vue/button'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/vue/dialog'
import { Separator } from '@ui-sdk/vue/separator'
import { Textarea } from '@ui-sdk/vue/textarea'
import { Toolbar, ToolbarButton } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { useTimeAgo } from '@vueuse/core'
import { computed, onUnmounted, shallowRef, watch } from 'vue'
import { modalBackdrop, modalCard, tooltip } from '../../../../design/design'
import { useDiscoveryViewer } from '../composables/discovery'
import { prepareForDisplay } from '../composables/display-transform'
import { observationMarkdown } from '../composables/query-observation'
import { colorScheme } from '../composables/scheme'
import EditPanel from './EditPanel.vue'

const props = defineProps<{
  observation: QueryObservation | null
  observationNotices: string[]
  result: unknown
  hasResult: boolean
  stats: (QueryStats & { rpcMs: number }) | null
  statsStale: boolean
  error: string | null
  running: boolean
  lastRunAt: number | null
  canEdit?: boolean
  editHint?: 'readonly-source' | 'derived-view' | null
  expand: (path: NodePath) => Promise<unknown>
}>()

const emit = defineEmits<{
  rerun: []
  querySubquery: [path: string]
  queryAppend: [path: string]
}>()

const lastRunRelative = useTimeAgo(() => props.lastRunAt ?? Date.now())
const lastRunExact = computed(() => props.lastRunAt
  ? new Date(props.lastRunAt).toLocaleString()
  : '')
const lastRunIso = computed(() => props.lastRunAt
  ? new Date(props.lastRunAt).toISOString()
  : '')

const editingPath = shallowRef<NodePath | null>(null)

const containerEl = shallowRef<HTMLElement | null>(null)
const viewer = useDiscoveryViewer(containerEl, colorScheme, { view: 'struct', expanded: 2 }, {
  onQuerySubquery: path => emit('querySubquery', path),
  onQueryAppend: path => emit('queryAppend', path),
}, {
  onExpand: path => props.expand(path),
}, {
  enabled: () => props.canEdit ?? false,
  onEdit: path => (editingPath.value = path),
})

const EXPAND_ALL_DEPTH = 100

watch(() => [props.result, props.canEdit] as const, ([value]) => {
  if (props.hasResult)
    void viewer.setData(prepareForDisplay(value, [], props.canEdit ?? false))
})

watch(() => props.canEdit, (value) => {
  if (!value)
    editingPath.value = null
})

const lockTooltip = computed(() => {
  if (props.editHint === 'readonly-source')
    return 'Read-only source: register it with writable: true to edit values'
  if (props.editHint === 'derived-view')
    return 'Editing applies on the root view: clear the query (or run $) to edit'
  return ''
})

const copied = shallowRef<'json' | 'markdown' | null>(null)
const copying = shallowRef(false)
const manualCopyOpen = shallowRef(false)
const manualCopyText = shallowRef('')
const copyError = shallowRef('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(copiedTimer))

async function copyResult(format: 'json' | 'markdown'): Promise<void> {
  if (!props.hasResult || !props.observation || copying.value)
    return
  // Serialize at click time, before a refresh can replace the observation.
  const text = format === 'markdown'
    ? observationMarkdown(props.observation, props.observationNotices)
    : JSON.stringify(props.observation.result, null, 2) ?? 'null'
  copying.value = true
  copied.value = null
  copyError.value = ''
  clearTimeout(copiedTimer)
  try {
    await navigator.clipboard.writeText(text)
    copied.value = format
    copiedTimer = setTimeout(() => (copied.value = null), 1200)
  }
  catch {
    copyError.value = 'Clipboard write failed. Select and copy the complete text below.'
    manualCopyText.value = text
    manualCopyOpen.value = true
  }
  finally {
    copying.value = false
  }
}

interface ToolbarAction {
  id: string
  label: string
  hint: string
  icon: string
  disabled?: boolean
  onClick: () => void
}

const toolbarActions = computed<ToolbarAction[]>(() => {
  const actions: ToolbarAction[] = []
  if (props.hasResult) {
    actions.push(
      {
        id: 'expand',
        label: 'Expand all result levels',
        hint: 'Expand all levels',
        icon: 'i-ph:arrows-out-line-vertical',
        onClick: () => viewer.setExpanded(EXPAND_ALL_DEPTH),
      },
      {
        id: 'collapse',
        label: 'Collapse all result levels',
        hint: 'Collapse to the top level',
        icon: 'i-ph:arrows-in-line-vertical',
        onClick: () => viewer.setExpanded(1),
      },
    )
  }
  actions.push(
    {
      id: 'copy-json',
      label: 'Copy result as JSON',
      hint: 'Copy the result as JSON',
      icon: copied.value === 'json'
        ? 'i-ph:check'
        : 'i-ph:copy-duotone',
      disabled: !props.hasResult || copying.value,
      onClick: () => void copyResult('json'),
    },
    {
      id: 'copy-markdown',
      label: 'Copy result with context',
      hint: 'Copy result with context',
      icon: copied.value === 'markdown'
        ? 'i-ph:check'
        : 'i-ph:file-text-duotone',
      disabled: !props.hasResult || copying.value,
      onClick: () => void copyResult('markdown'),
    },
    {
      id: 'rerun',
      label: 'Re-run query',
      hint: 'Re-run against the live object',
      icon: props.running
        ? 'i-ph:arrows-clockwise animate-spin'
        : 'i-ph:arrows-clockwise',
      disabled: props.running,
      onClick: () => emit('rerun'),
    },
  )
  return actions
})

function selectAll(event: FocusEvent): void {
  const target = event.target
  if (target instanceof HTMLTextAreaElement)
    target.select()
}
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center gap-3 px-3 py-1.5 border-b border-base min-h-9 text-xs ws-nowrap color-muted font-mono tabular-nums flex-wrap" :class="{ 'op-fade': statsStale }">
      <template v-if="stats">
        <span class="flex items-center gap-1"><span class="op50">jora</span> <DisplayDuration :ms="stats.queryMs" colorize /></span>
        <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
        <span class="flex items-center gap-1"><span class="op50">norm</span> <DisplayDuration :ms="stats.normalize.ms" colorize /></span>
        <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
        <span class="flex items-center gap-1"><span class="op50">rpc</span> <DisplayDuration :ms="stats.rpcMs" colorize /></span>
        <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
        <span class="flex items-center gap-1"><DisplayBytes :bytes="stats.payloadBytes" colorize /></span>
        <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
        <span>{{ stats.normalize.nodes }} <span class="op50">nodes</span></span>
        <template v-if="stats.normalize.refs">
          <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
          <span>{{ stats.normalize.refs }} <span class="op50">refs</span></span>
        </template>
        <DisplayBadge v-if="stats.normalize.truncatedEntries || stats.normalize.truncatedDepth" :color="12" text="truncated" />
        <template v-if="lastRunAt">
          <Separator orientation="vertical" decorative class="h-5 w-px bg-active" />
          <Tooltip>
            <TooltipTrigger>
              <template #render="{ props: triggerProps }">
                <time v-bind="triggerProps" :datetime="lastRunIso" class="flex items-center gap-1">
                  {{ lastRunRelative }}
                </time>
              </template>
            </TooltipTrigger>
            <TooltipContent :class="tooltip()">
              {{ lastRunExact }}
            </TooltipContent>
          </Tooltip>
        </template>
      </template>
      <span v-else class="op-fade select-none">no query run yet</span>
      <div class="flex-auto" />
      <span v-if="running" class="flex items-center gap-1.5 color-faint">
        <span class="i-ph:circle-notch animate-spin" aria-hidden="true" />
        running
      </span>
      <Tooltip v-if="editHint">
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <span
              v-bind="triggerProps"
              tabindex="0"
              aria-label="Editing status"
              class="flex items-center color-faint"
            >
              <span :class="editHint === 'readonly-source' ? 'i-ph:lock-simple-duotone' : 'i-ph:pencil-simple-slash-duotone'" aria-hidden="true" />
            </span>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          {{ lockTooltip }}
        </TooltipContent>
      </Tooltip>
      <Toolbar aria-label="Result viewer actions" class="flex items-center gap-1">
        <Tooltip v-for="action in toolbarActions" :key="action.id">
          <TooltipTrigger>
            <template #render="{ props: triggerProps }">
              <ToolbarButton v-bind="triggerProps" :disabled="action.disabled">
                <template #render="{ props: btnProps }">
                  <Button
                    v-bind="btnProps"
                    :aria-label="action.label"
                    :disabled="action.disabled"
                    class="btn-icon w-auto! h-auto! p-[0.5em] text-sm"
                    @click="action.onClick"
                  >
                    <span :class="action.icon" aria-hidden="true" />
                  </Button>
                </template>
              </ToolbarButton>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            {{ action.hint }}
          </TooltipContent>
        </Tooltip>
      </Toolbar>
      <span class="sr-only" role="status">{{ copied ? 'Copied to clipboard' : '' }}</span>
    </div>

    <div v-if="hasResult && observationNotices.length" class="px-3 py-2 text-xs color-muted border-b border-base" role="status">
      <p v-for="notice in observationNotices" :key="notice">
        {{ notice }}
      </p>
    </div>

    <Dialog v-model:open="manualCopyOpen">
      <DialogBackdrop :class="modalBackdrop()" />
      <DialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] max-w-lg w-[min(32rem,calc(100%-2rem))] p-0 gap-0 overflow-hidden')">
        <header class="px-3 py-2 border-b border-base flex shrink-0 gap-2 items-start justify-between">
          <div class="min-w-0">
            <DialogTitle class="color-base font-medium">
              Copy manually
            </DialogTitle>
            <DialogDescription v-if="copyError" class="text-sm op-fade">
              {{ copyError }}
            </DialogDescription>
          </div>
          <DialogClose class="btn-icon shrink-0 h-7 w-7" aria-label="Close manual copy dialog">
            <span class="i-ph:x" aria-hidden="true" />
          </DialogClose>
        </header>
        <div class="p-3 flex-1 overflow-auto">
          <Textarea
            v-model:value="manualCopyText"
            read-only
            :rows="14"
            aria-label="Complete copy text"
            class="w-full min-w-0 rounded border border-base bg-base px-2.5 py-1.5 font-mono text-xs color-base outline-none resize-y focus-visible:border-active focus-visible:ring-2 focus-visible:ring-primary-500/40"
            @focus="selectAll"
          />
        </div>
      </DialogContent>
    </Dialog>

    <div
      v-if="error"
      class="mx-3 mt-2 px-3 py-2 font-mono text-xs whitespace-pre-wrap rounded-lg border border-red-600/40 bg-red-500:8 color-red-700 dark:(border-red-400/40 color-red-300)"
    >
      {{ error }}
    </div>

    <div v-show="hasResult" class="flex-1 min-h-0 flex">
      <div ref="containerEl" class="di-result-host flex-1 min-w-0 min-h-0 overflow-auto" />
      <EditPanel
        v-if="editingPath && canEdit"
        :path="editingPath"
        @close="editingPath = null"
      />
    </div>
    <div v-if="!hasResult" class="flex-1 grid place-items-center select-none">
      <div class="flex flex-col items-center gap-2 color-faint">
        <span class="i-ph:tree-structure-duotone text-3xl" aria-hidden="true" />
        <span class="text-sm">Run a successful query to view and copy its result</span>
      </div>
    </div>
  </div>
</template>
