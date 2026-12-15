<script setup lang="ts">
import type { DevframeMessageEntry } from '@devframes/hub/types'
import FeedbackEmptyState from '@antfu/design/components/Feedback/FeedbackEmptyState.vue'
import { Button } from '@ui-sdk/vue/button'
import { Listbox, ListboxItem } from '@ui-sdk/vue/listbox'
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

function onValueChange(next: string | string[] | null): void {
  emit('select', typeof next === 'string'
    ? next
    : null)
}
</script>

<template>
  <div class="h-full of-y-auto">
    <FeedbackEmptyState
      v-if="entries.length === 0"
      icon="i-ph:tray-duotone"
      title="No messages"
    />
    <Listbox
      v-else
      deselectable
      activation="manual"
      :value="selectedId"
      aria-label="Messages list"
      class="outline-none"
      @value-change="onValueChange"
    >
      <ListboxItem
        v-for="entry of entries"
        :key="entry.id"
        :value="entry.id"
        :label="entry.message"
        class="w-full text-left border-b border-base hover:bg-active transition text-sm group cursor-pointer outline-none data-[selected]:bg-active data-[highlighted]:bg-active/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/40"
      >
        <MessageItem :entry class="px-3 py-2.5">
          <template #actions>
            <Tooltip>
              <TooltipTrigger>
                <template #render="{ props: triggerProps }">
                  <Button
                    v-bind="triggerProps"
                    :aria-label="`Dismiss message ${entry.message}`"
                    class="btn-icon-compact w-auto! h-auto! p-[0.25em] op0 group-hover:op100 focus-visible:op100 flex-none text-xs"
                    @click.stop="emit('dismiss', entry.id)"
                  >
                    <span class="i-ph:trash-duotone" aria-hidden="true" />
                  </Button>
                </template>
              </TooltipTrigger>
              <TooltipContent :class="tooltip()">
                Dismiss
              </TooltipContent>
            </Tooltip>
          </template>
        </MessageItem>
      </ListboxItem>
    </Listbox>
  </div>
</template>
