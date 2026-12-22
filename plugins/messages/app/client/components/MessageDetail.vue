<script setup lang="ts">
import type { DevframeMessageAction, DevframeMessageEntry, DevframeMessageEntryFrom } from '@devframes/hub/types'
import FeedbackSpinner from '@antfu/design/components/Feedback/FeedbackSpinner.vue'
import { Button } from '@ui-sdk/vue/button'
import { Separator } from '@ui-sdk/vue/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { useClipboard, useTimeAgo } from '@vueuse/core'
import { computed } from 'vue'
import { tooltip } from '../../../../../design/design'
import { fromEntries, levels } from './message-styles'
import MessageTag from './MessageTag.vue'

const props = defineProps<{
  entry: DevframeMessageEntry
  canOpenFile?: boolean
  canActivate?: boolean
}>()

const emit = defineEmits<{
  close: []
  dismiss: [id: string]
  openFile: [entry: DevframeMessageEntry]
  activate: [action: DevframeMessageAction]
  toggleCategory: [category: string]
  toggleLabel: [label: string]
}>()

const timeAgo = useTimeAgo(computed(() => props.entry.timestamp))
const { copy: copyStacktrace, copied: stacktraceCopied } = useClipboard()

const from = computed(() => fromEntries[props.entry.from as DevframeMessageEntryFrom])

function formatAbsoluteTime(ts: number): string {
  return new Date(ts).toLocaleTimeString()
}

function filePositionLabel(pos: NonNullable<DevframeMessageEntry['filePosition']>): string {
  let path = pos.file
  if (pos.line)
    path += `:${pos.line}`
  if (pos.column)
    path += `:${pos.column}`
  return path
}
</script>

<template>
  <div class="h-full of-y-auto border-l border-base p-4">
    <div class="flex items-start gap-2 mb-3">
      <div class="flex-1 font-medium text-lg">
        {{ entry.message }}
      </div>
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Button
              v-bind="triggerProps"
              aria-label="Dismiss selected message"
              :data-agent-confirm="`Dismisses message ${entry.message}`"
              class="btn-icon w-auto! h-auto! p-[0.5em]"
              @click="emit('dismiss', entry.id)"
            >
              <span class="i-ph:trash-duotone" aria-hidden="true" />
            </Button>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Dismiss
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Button
              v-bind="triggerProps"
              aria-label="Close message detail"
              class="btn-icon w-auto! h-auto! p-[0.5em]"
              @click="emit('close')"
            >
              <span class="i-ph:x" aria-hidden="true" />
            </Button>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Close detail
        </TooltipContent>
      </Tooltip>
    </div>

    <div class="flex flex-wrap items-center gap-2 mb-3 text-xs">
      <span class="flex items-center gap-1" :class="levels[entry.level].color">
        <div :class="levels[entry.level].icon" class="w-3.5 h-3.5" aria-hidden="true" />
        <span class="capitalize">{{ entry.level }}</span>
      </span>
      <span v-if="from" class="flex items-center gap-1" :class="from.color">
        <div :class="from.icon" class="w-3.5 h-3.5" aria-hidden="true" />
        {{ from.label }}
      </span>
      <span v-if="entry.status === 'loading'" class="flex items-center gap-1 text-amber">
        <FeedbackSpinner size="0.75rem" />
        Loading
      </span>
      <span class="op40" :title="formatAbsoluteTime(entry.timestamp)">
        {{ timeAgo }}
      </span>
      <span v-if="entry.notify" class="flex items-center gap-0.5 op40">
        <div class="i-ph:bell-duotone w-3.5 h-3.5" aria-hidden="true" />
        notify
      </span>
    </div>

    <div v-if="entry.description" class="text-sm op80 mb-3 whitespace-pre-wrap">
      {{ entry.description }}
    </div>

    <div v-if="entry.category || entry.labels?.length" class="flex flex-wrap gap-1 mb-3">
      <Button
        v-if="entry.category"
        :aria-label="`Filter by category ${entry.category}`"
        class="cursor-pointer rounded"
        @click="emit('toggleCategory', entry.category)"
      >
        <MessageTag :text="entry.category" kind="category" />
      </Button>
      <Button
        v-for="label of entry.labels"
        :key="label"
        :aria-label="`Filter by label ${label}`"
        class="cursor-pointer rounded-full"
        @click="emit('toggleLabel', label)"
      >
        <MessageTag :text="label" kind="label" />
      </Button>
    </div>

    <div v-if="canActivate && entry.actions?.length" class="flex flex-wrap gap-1.5 mb-3">
      <Button
        v-for="action of entry.actions"
        :key="action.id"
        class="flex items-center gap-1.5 text-sm px-2 py-1 rounded border border-base hover:bg-active transition cursor-pointer"
        @click="emit('activate', action)"
      >
        <div class="i-ph:arrow-square-out-duotone w-3.5 h-3.5" aria-hidden="true" />
        <span>{{ action.label }}</span>
      </Button>
    </div>

    <Button
      v-if="entry.filePosition && canOpenFile"
      :aria-label="`Open file ${filePositionLabel(entry.filePosition)}`"
      class="flex items-start gap-1.5 text-left text-sm color-active hover:underline mb-3 break-all cursor-pointer"
      @click="emit('openFile', entry)"
    >
      <div class="i-ph:file-code-duotone w-4 h-4 flex-none mt-0.5" aria-hidden="true" />
      <span>{{ filePositionLabel(entry.filePosition) }}</span>
    </Button>
    <div
      v-else-if="entry.filePosition"
      class="flex items-start gap-1.5 text-sm op60 mb-3 break-all"
    >
      <div class="i-ph:file-code-duotone w-4 h-4 flex-none mt-0.5" aria-hidden="true" />
      <span>{{ filePositionLabel(entry.filePosition) }}</span>
    </div>

    <div v-if="entry.elementPosition" class="text-sm mb-3 bg-gray/5 rounded p-2">
      <div class="op50 text-xs mb-1">
        Element
      </div>
      <div v-if="entry.elementPosition.selector" class="font-mono text-xs">
        {{ entry.elementPosition.selector }}
      </div>
      <div v-if="entry.elementPosition.description" class="text-xs op70 mt-1">
        {{ entry.elementPosition.description }}
      </div>
      <div v-if="entry.elementPosition.boundingBox" class="text-xs op50 mt-1 font-mono">
        {{ entry.elementPosition.boundingBox.x }}, {{ entry.elementPosition.boundingBox.y }}
        ({{ entry.elementPosition.boundingBox.width }} × {{ entry.elementPosition.boundingBox.height }})
      </div>
    </div>

    <div v-if="entry.stacktrace" class="mb-3">
      <div class="op50 text-xs mb-1">
        Stack Trace
      </div>
      <div class="group relative">
        <pre class="text-xs bg-gray/5 rounded p-2 of-x-auto whitespace-pre-wrap font-mono">{{ entry.stacktrace }}</pre>
        <Tooltip>
          <TooltipTrigger>
            <template #render="{ props: triggerProps }">
              <Button
                v-bind="triggerProps"
                aria-label="Copy stack trace"
                class="btn-icon-compact w-auto! h-auto! p-[0.25em] absolute top-1.5 right-1.5 op0 group-hover:op100 focus-visible:op100 text-xs bg-base border border-base"
                @click="copyStacktrace(entry.stacktrace)"
              >
                <span :class="stacktraceCopied ? 'i-ph:check' : 'i-ph:copy'" aria-hidden="true" />
              </Button>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            Copy
          </TooltipContent>
        </Tooltip>
      </div>
    </div>

    <div v-if="entry.autoDismiss || entry.autoDelete" class="flex flex-wrap gap-3 mb-3 text-xs op50">
      <span v-if="entry.autoDismiss" class="flex items-center gap-1">
        <div class="i-ph:bell-slash-duotone w-3.5 h-3.5" aria-hidden="true" />
        Auto-dismiss: {{ entry.autoDismiss / 1000 }}s
      </span>
      <span v-if="entry.autoDelete" class="flex items-center gap-1">
        <div class="i-ph:timer-duotone w-3.5 h-3.5" aria-hidden="true" />
        Auto-delete: {{ entry.autoDelete / 1000 }}s
      </span>
    </div>

    <Separator decorative class="my-3 h-px w-full bg-active" />
    <div class="flex flex-col gap-1 text-xs op40 font-mono">
      <span>ID: {{ entry.id }}</span>
      <span>{{ formatAbsoluteTime(entry.timestamp) }} ({{ new Date(entry.timestamp).toLocaleDateString() }})</span>
    </div>
  </div>
</template>
