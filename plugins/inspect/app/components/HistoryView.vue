<script setup lang="ts">
import type { HistoryRecord } from '../composables/history'
import { Toggle, ToggleIcon } from '@ui-sdk/vue/toggle'
import { Toolbar, ToolbarButton } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { button, tooltip } from '../../../../design/design'
import JsonView from './JsonView.vue'

defineProps<{
  historyRecords: HistoryRecord[]
  isRecording: boolean
}>()

const emit = defineEmits<{
  (e: 'update:isRecording', value: boolean): void
  (e: 'clear'): void
}>()

function formatTime(ms: number): string {
  const date = new Date(ms)
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}.${date.getMilliseconds().toString().padStart(3, '0')}`
}
</script>

<template>
  <div class="pane flex flex-col">
    <Toolbar aria-label="History controls" class="toolbar">
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Toggle
              v-bind="triggerProps"
              :pressed="isRecording"
              aria-label="Record history"
              :class="button({ variant: isRecording ? 'secondary' : 'ghost', size: 'sm' })"
              @pressed-change="(next) => emit('update:isRecording', next)"
            >
              <ToggleIcon>
                <span :class="isRecording ? 'i-ph-record-fill text-error' : 'i-ph-play-duotone'" aria-hidden="true" />
              </ToggleIcon>
              <span>{{ isRecording ? 'Recording' : 'Paused' }}</span>
            </Toggle>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          {{ isRecording ? 'Pause recording' : 'Resume recording' }}
        </TooltipContent>
      </Tooltip>

      <ToolbarButton
        :class="button({ variant: 'ghost', size: 'sm' })"
        @click="emit('clear')"
      >
        <span class="i-ph-trash-duotone" aria-hidden="true" />
        <span>Clear</span>
      </ToolbarButton>

      <span class="muted">{{ historyRecords.length }} records</span>
    </Toolbar>

    <div v-if="historyRecords.length === 0" class="center">
      No history yet.
    </div>
    <div v-else class="flex flex-col gap-3.5 p-3.5">
      <div v-for="rec in historyRecords" :key="rec.id" class="card">
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <span class="muted mono text-[11px]">{{ formatTime(rec.time) }}</span>

          <template v-if="rec.type === 'call'">
            <span class="badge action">RPC Call</span>
            <span class="mono text-[12.5px] font-semibold">{{ rec.method }}</span>
            <span class="muted">{{ rec.duration }}ms</span>
          </template>

          <template v-else>
            <span class="badge static">State Update</span>
            <span class="mono text-[12.5px] font-semibold" style="color: var(--df-accent)">{{ rec.key }}</span>
            <span class="muted">Sync ID: {{ rec.syncId }}</span>
          </template>
        </div>

        <div class="border-l-2 pl-2" style="border-color: var(--df-border-soft)">
          <template v-if="rec.type === 'call'">
            <div class="label mt-0!">
              Arguments
            </div>
            <JsonView :value="rec.args" :expand-depth="1" />

            <template v-if="'result' in rec">
              <div class="label">
                Result
              </div>
              <JsonView :value="rec.result" :expand-depth="1" />
            </template>
            <template v-else-if="'error' in rec">
              <div class="label" style="color: var(--df-danger)">
                Error
              </div>
              <JsonView :value="rec.error" :expand-depth="1" />
            </template>
          </template>

          <template v-else>
            <template v-if="'value' in rec">
              <div class="label mt-0!">
                New State
              </div>
              <JsonView :value="rec.value" :expand-depth="1" />
            </template>
            <template v-else-if="'patches' in rec">
              <div class="label mt-0!">
                Patches
              </div>
              <JsonView :value="rec.patches" :expand-depth="1" />
            </template>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
