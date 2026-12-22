<script setup lang="ts">
import type { DevframeMessageEntry } from '@devframes/hub/types'
import FeedbackEmptyState from '@antfu/design/components/Feedback/FeedbackEmptyState.vue'
import { Button } from '@ui-sdk/vue/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { tooltip } from '../../../../../design/design'
import MessageItem from './MessageItem.vue'

defineProps<{
  entries: DevframeMessageEntry[]
  selectedId: string | null
}>()

const emit = defineEmits<{
  select: [id: string | null]
  dismiss: [id: string]
}>()
</script>

<template>
  <div class="h-full of-y-auto">
    <FeedbackEmptyState
      v-if="entries.length === 0"
      icon="i-ph:tray-duotone"
      title="No messages"
    />
    <ul
      v-else
      aria-label="Messages list"
      class="m-0 p-0 list-none"
    >
      <li
        v-for="entry of entries"
        :key="entry.id"
        class="flex items-start border-b border-base hover:bg-active transition text-sm group"
        :class="selectedId === entry.id ? 'bg-active' : ''"
      >
        <Button
          :aria-pressed="selectedId === entry.id"
          :aria-label="`Inspect message ${entry.message}`"
          class="flex-1 min-w-0 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/40"
          @click="emit('select', selectedId === entry.id ? null : entry.id)"
        >
          <MessageItem :entry class="px-3 py-2.5" />
        </Button>
        <div class="flex-none pt-2 pr-2">
          <Tooltip>
            <TooltipTrigger>
              <template #render="{ props: triggerProps }">
                <Button
                  v-bind="triggerProps"
                  :aria-label="`Dismiss message ${entry.message}`"
                  :data-agent-confirm="`Dismisses message ${entry.message}`"
                  class="btn-icon-compact w-auto! h-auto! p-[0.25em] op0 group-hover:op100 focus-visible:op100 flex-none text-xs"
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
        </div>
      </li>
    </ul>
  </div>
</template>
