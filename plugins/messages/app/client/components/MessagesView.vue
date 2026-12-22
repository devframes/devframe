<script setup lang="ts">
import type { DevframeMessageAction, DevframeMessageEntry } from '@devframes/hub/types'
import type { MessageFilters } from '../composables/useMessageFilters'
import { computed, ref, watch } from 'vue'
import MessageDetail from './MessageDetail.vue'
import MessageFilterBar from './MessageFilterBar.vue'
import MessageList from './MessageList.vue'

const props = defineProps<{
  filters: MessageFilters
  canOpenFile?: boolean
  canActivate?: boolean
}>()

const emit = defineEmits<{
  dismiss: [id: string]
  openFile: [entry: DevframeMessageEntry]
  persist: [id: string]
  activate: [action: DevframeMessageAction]
}>()

const selectedId = ref<string | null>(null)

const selectedEntry = computed(() =>
  selectedId.value == null
    ? null
    : props.filters.allEntries.find(e => e.id === selectedId.value) ?? null)

// Viewing an auto-deleting entry pins it so it cannot vanish mid-read.
watch(selectedEntry, (entry) => {
  if (entry?.autoDelete)
    emit('persist', entry.id)
})

function removeEntry(id: string): void {
  emit('dismiss', id)
  if (selectedId.value === id)
    selectedId.value = null
}
</script>

<template>
  <div class="w-full h-full grid grid-rows-[max-content_1fr]">
    <MessageFilterBar :filters />

    <div class="h-full of-hidden" :class="selectedEntry ? 'grid grid-cols-[1fr_1fr]' : ''">
      <MessageList
        :entries="filters.filteredEntries"
        :selected-id="selectedId"
        @select="selectedId = $event"
        @dismiss="removeEntry"
      />

      <MessageDetail
        v-if="selectedEntry"
        :entry="selectedEntry"
        :can-open-file="canOpenFile"
        :can-activate="canActivate"
        @close="selectedId = null"
        @dismiss="removeEntry"
        @open-file="emit('openFile', $event)"
        @activate="emit('activate', $event)"
        @toggle-category="filters.toggleCategory"
        @toggle-label="filters.toggleLabel"
      />
    </div>
  </div>
</template>
