<script setup lang="ts">
import type { MessageFilters } from '../composables/useMessageFilters'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@ui-sdk/vue/alert-dialog'
import { Button } from '@ui-sdk/vue/button'
import { Separator } from '@ui-sdk/vue/separator'
import { ToolbarButton } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed } from 'vue'
import { button, modalBackdrop, modalCard, tooltip } from '../../../../../design/design'

const props = defineProps<{
  filters: MessageFilters
}>()

const emit = defineEmits<{
  dismissFiltered: []
  clear: []
}>()

const { filters } = props

const dismissDialog = computed(() => {
  if (filters.hasActiveFilter && filters.filteredCount > 0) {
    const count = filters.filteredCount
    const noun = count === 1
      ? 'message'
      : 'messages'
    return {
      kind: 'filtered',
      trigger: 'Dismiss filtered',
      title: 'Dismiss filtered messages?',
      description: `Removes ${count} matching ${noun} from the feed.`,
      agentConfirm: `Dismisses ${count} filtered ${noun} from the feed`,
      confirmLabel: 'Remove matching',
      run: () => emit('dismissFiltered'),
    }
  }
  if (!filters.hasActiveFilter && filters.totalCount > 0) {
    const count = filters.totalCount
    const noun = count === 1
      ? 'message'
      : 'messages'
    return {
      kind: 'all',
      trigger: 'Dismiss all',
      title: 'Dismiss all messages?',
      description: `Removes all ${count} ${noun} from the feed.`,
      agentConfirm: `Clears all ${count} ${noun} from the feed`,
      confirmLabel: 'Clear feed',
      run: () => emit('clear'),
    }
  }
  return null
})
</script>

<template>
  <Tooltip>
    <TooltipTrigger>
      <template #render="{ props: triggerProps }">
        <ToolbarButton v-bind="triggerProps">
          <template #render="{ props: btnProps }">
            <Button
              v-bind="btnProps"
              aria-label="Change sort order"
              class="btn-icon w-auto! h-auto! p-[0.5em] text-sm"
              @click="filters.cycleSortMode"
            >
              <span :class="filters.sortIcon" aria-hidden="true" />
            </Button>
          </template>
        </ToolbarButton>
      </template>
    </TooltipTrigger>
    <TooltipContent :class="tooltip()">
      {{ filters.sortLabel }}
    </TooltipContent>
  </Tooltip>

  <ToolbarButton v-if="filters.hasActiveFilter">
    <template #render="{ props: btnProps }">
      <Button
        v-bind="btnProps"
        aria-label="Reset filters"
        class="btn-text text-sm"
        @click="filters.resetFilters"
      >
        <span class="i-ph:funnel-x-duotone" aria-hidden="true" />
        <span>Reset</span>
      </Button>
    </template>
  </ToolbarButton>

  <AlertDialog v-if="dismissDialog" :key="dismissDialog.kind">
    <ToolbarButton>
      <template #render="{ props: btnProps }">
        <AlertDialogTrigger v-bind="btnProps" class="btn-text text-sm">
          <span class="i-ph:trash-duotone" aria-hidden="true" />
          <span>{{ dismissDialog.trigger }}</span>
        </AlertDialogTrigger>
      </template>
    </ToolbarButton>
    <AlertDialogBackdrop :class="modalBackdrop()" />
    <AlertDialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100%-2rem))]')">
      <AlertDialogTitle class="text-base font-medium color-base">
        {{ dismissDialog.title }}
      </AlertDialogTitle>
      <AlertDialogDescription class="text-sm color-muted">
        {{ dismissDialog.description }}
      </AlertDialogDescription>
      <div class="flex justify-end gap-2 pt-1">
        <AlertDialogClose :class="button({ variant: 'secondary', size: 'sm' })">
          Cancel
        </AlertDialogClose>
        <AlertDialogClose
          value="confirm"
          :data-agent-confirm="dismissDialog.agentConfirm"
          :class="button({ variant: 'destructive', size: 'sm' })"
          @action="dismissDialog.run"
        >
          {{ dismissDialog.confirmLabel }}
        </AlertDialogClose>
      </div>
    </AlertDialogContent>
  </AlertDialog>

  <Separator orientation="vertical" decorative class="h-4 w-px bg-active" />
</template>
