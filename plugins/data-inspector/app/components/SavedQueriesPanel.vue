<script setup lang="ts">
import type { FilterOptions, LegacyQueriesMode, Query, SavedQuery, SavedQueryScope } from '@devframes/plugin-data-inspector/engine'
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
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/vue/dialog'
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/vue/segmented-control'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, ref } from 'vue'
import { button, input, modalBackdrop, modalCard, tab, tooltip } from '../../../../design/design'

const props = defineProps<{
  saved: SavedQuery[]
  suggested: Query[]
  currentQuery: string
  currentFilters: Required<FilterOptions>
  readonly?: boolean
  /**
   * Unclaimed queries from the machine-wide file earlier versions wrote.
   * Empty hides the import entry completely.
   */
  legacy?: SavedQuery[]
}>()

const emit = defineEmits<{
  load: [entry: Query]
  remove: [entry: SavedQuery]
  save: [input: { title?: string, description?: string, scope: SavedQueryScope }]
  /** Claim the selected legacy records into this project, or discard them. */
  legacyResolve: [input: { ids: string[], mode: LegacyQueriesMode }]
}>()

const dialogOpen = ref(false)
const title = ref('')
const description = ref('')
const scope = ref<SavedQueryScope>('project')

const scopeOptions: Array<{ value: SavedQueryScope, label: string, icon: string }> = [
  { value: 'project', label: 'Just me', icon: 'i-ph:user-duotone' },
  { value: 'workspace', label: 'Shared with team', icon: 'i-ph:users-three-duotone' },
]

const filterStates = computed(() => [
  { label: 'Exclude functions', on: props.currentFilters.excludeFunctions },
  { label: 'Exclude _ props', on: props.currentFilters.excludeUnderscoreProps },
  { label: 'Exclude $ props', on: props.currentFilters.excludeDollarProps },
])

interface ListEntry {
  key: string
  recipe: Query
  icon: string
  saved?: SavedQuery
}

const entries = computed<ListEntry[]>(() => [
  ...props.suggested.map(entry => ({
    key: `suggested:${entry.query}`,
    recipe: entry,
    icon: 'i-ph:lightbulb-duotone',
  })),
  ...props.saved.map(entry => ({
    key: `${entry.scope}:${entry.id}`,
    recipe: entry as Query,
    icon: 'i-ph:code-duotone',
    saved: entry,
  })),
])

function entryLabel(entry: ListEntry): string {
  return entry.recipe.title ?? (entry.recipe.query || '$ (entire object)')
}

function onDialogOpenChange(open: boolean): void {
  if (open) {
    title.value = ''
    description.value = ''
  }
}

function submit(): void {
  emit('save', {
    title: title.value.trim() || undefined,
    description: description.value.trim() || undefined,
    scope: scope.value,
  })
  dialogOpen.value = false
}

// ── legacy import ────────────────────────────────────────────────────

const legacyOpen = ref(false)
/** Ids checked in the import dialog; every record starts checked. */
const legacySelected = ref<string[]>([])
const legacyAllSelected = computed(() =>
  (props.legacy?.length ?? 0) > 0 && legacySelected.value.length === props.legacy?.length,
)

function openLegacy(): void {
  legacySelected.value = (props.legacy ?? []).map(entry => entry.id)
  legacyOpen.value = true
}

function toggleLegacy(id: string): void {
  legacySelected.value = legacySelected.value.includes(id)
    ? legacySelected.value.filter(entry => entry !== id)
    : [...legacySelected.value, id]
}

function toggleAllLegacy(): void {
  legacySelected.value = legacyAllSelected.value
    ? []
    : (props.legacy ?? []).map(entry => entry.id)
}

function submitLegacy(mode: LegacyQueriesMode): void {
  if (!legacySelected.value.length)
    return
  emit('legacyResolve', { ids: legacySelected.value, mode })
  legacySelected.value = []
  legacyOpen.value = false
}

interface FilterBadge {
  label: string
  title: string
}

function filterBadges(entry: Query): FilterBadge[] {
  const out: FilterBadge[] = []
  if (entry.excludeFunctions)
    out.push({ label: 'no fn', title: 'Excludes functions' })
  if (entry.excludeUnderscoreProps)
    out.push({ label: 'no _', title: 'Excludes _-prefixed props' })
  if (entry.excludeDollarProps)
    out.push({ label: 'no $', title: 'Excludes $-prefixed props' })
  return out
}
</script>

<template>
  <div class="flex flex-col gap-2 min-h-0">
    <!-- One-time import: earlier versions kept one file for every project. -->
    <div
      v-if="legacy?.length && !readonly"
      class="flex items-start gap-2 px-2 py-1.5 border border-base rounded bg-secondary"
    >
      <span class="shrink-0 color-active i-ph:clock-counter-clockwise-duotone" />
      <div class="flex flex-col min-w-0 flex-1">
        <span class="text-xs">Older Vite DevTools versions saved private queries from every project in one file.</span>
        <span class="text-11px color-faint">{{ legacy.length }} still unclaimed. Import the ones that belong to this project.</span>
      </div>
      <Button class="btn-action text-sm shrink-0" @click="openLegacy">
        Review
      </Button>
    </div>

    <div class="flex items-center gap-2">
      <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
        Saved Queries
      </div>
      <span v-if="saved.length + suggested.length" class="text-xs op-fade font-mono tabular-nums">({{ saved.length + suggested.length }})</span>
      <div class="flex-1" />
      <Dialog v-if="!readonly" v-model:open="dialogOpen" @open-change="onDialogOpenChange">
        <DialogTrigger class="btn-action text-sm">
          <span class="i-ph:bookmark-simple-duotone" aria-hidden="true" />
          <span>Save query</span>
        </DialogTrigger>
        <DialogBackdrop :class="modalBackdrop()" />
        <DialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] max-w-lg w-[min(32rem,calc(100%-2rem))] p-0 gap-0 overflow-hidden')">
          <header class="px-3 py-2 border-b border-base flex shrink-0 gap-2 items-start justify-between">
            <div class="min-w-0">
              <DialogTitle class="color-base font-medium">
                Save query
              </DialogTitle>
              <DialogDescription class="text-sm op-fade">
                Stores the query text together with the active filter options.
              </DialogDescription>
            </div>
            <DialogClose class="btn-icon shrink-0 h-7 w-7" aria-label="Close save query dialog">
              <span class="i-ph:x" aria-hidden="true" />
            </DialogClose>
          </header>

          <div class="p-3 flex-1 overflow-auto flex flex-col gap-3">
            <div class="px-3 py-2 rounded-lg bg-secondary border border-base font-mono text-xs whitespace-pre-wrap break-all max-h-24 overflow-auto">
              {{ currentQuery.trim() || '$' }}
            </div>
            <div class="flex items-center gap-3 flex-wrap text-xs">
              <span class="color-muted">Filters:</span>
              <span
                v-for="state in filterStates"
                :key="state.label"
                class="flex items-center gap-1"
                :class="state.on ? 'color-base' : 'color-faint'"
              >
                <span :class="state.on ? 'i-ph:check-circle-duotone color-active' : 'i-ph:circle-duotone'" aria-hidden="true" />
                {{ state.label }}
              </span>
            </div>
            <Field class="flex flex-col gap-1">
              <FieldLabel class="sr-only">
                Query title
              </FieldLabel>
              <Input
                v-model="title"
                placeholder="Title (optional, becomes the storage id)"
                :class="input()"
              />
            </Field>
            <Field class="flex flex-col gap-1">
              <FieldLabel class="sr-only">
                Query description
              </FieldLabel>
              <Input
                v-model="description"
                placeholder="Description (optional)"
                :class="input()"
              />
            </Field>
            <div class="flex flex-col gap-1.5">
              <span class="text-xs color-muted">Save location</span>
              <SegmentedControl
                :value="scope"
                aria-label="Save location"
                class="inline-flex items-center gap-1 p-1 rounded-lg bg-secondary w-max"
                @value-change="v => { if (v) scope = v as SavedQueryScope }"
              >
                <SegmentedControlItem
                  v-for="opt in scopeOptions"
                  :key="opt.value"
                  :value="opt.value"
                  :class="tab()"
                >
                  <span :class="opt.icon" aria-hidden="true" />
                  <span>{{ opt.label }}</span>
                </SegmentedControlItem>
              </SegmentedControl>
              <span class="text-11px color-faint">
                {{ scope === 'workspace' ? '.devframe/, committed and shared with the team' : 'node_modules/, this checkout only' }}
              </span>
            </div>
          </div>

          <footer class="px-2 py-2 border-t border-base flex shrink-0 gap-2 justify-end">
            <DialogClose class="btn-action">
              Cancel
            </DialogClose>
            <Button class="btn-primary" @click="submit">
              Save
            </Button>
          </footer>
        </DialogContent>
      </Dialog>
    </div>

    <div v-if="entries.length" class="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-1">
      <div
        v-for="entry in entries"
        :key="entry.key"
        class="group flex items-center gap-1 border border-base rounded hover:bg-active transition"
        :title="entry.recipe.description ?? entry.recipe.query"
      >
        <Button
          :aria-label="`Load query ${entryLabel(entry)}`"
          class="flex-1 min-w-0 flex items-center gap-2 px1.5 py-1 text-left cursor-pointer"
          @click="emit('load', entry.recipe)"
        >
          <span class="shrink-0 color-active" :class="entry.icon" aria-hidden="true" />
          <span class="flex flex-col min-w-0 flex-1">
            <span class="text-sm truncate">{{ entryLabel(entry) }}</span>
            <span v-if="entry.recipe.title || !entry.recipe.query" class="font-mono text-11px color-faint truncate">{{ entry.recipe.query || '$' }}</span>
          </span>
          <span
            v-for="badge in filterBadges(entry.recipe)"
            :key="badge.label"
            :title="badge.title"
            class="shrink-0 font-mono text-10px color-muted bg-secondary border border-base rounded px-1.5 py-0.5 leading-none"
          >{{ badge.label }}</span>
        </Button>

        <AlertDialog v-if="entry.saved && !readonly">
          <Tooltip>
            <TooltipTrigger>
              <template #render="{ props: triggerProps }">
                <AlertDialogTrigger
                  v-bind="triggerProps"
                  :aria-label="`Delete saved query ${entryLabel(entry)}`"
                  class="btn-icon w-auto! h-auto! p-[0.5em] text-sm mr-1 op0 group-hover:op100 focus-visible:op100 transition-opacity"
                >
                  <span class="i-ph:trash-duotone" aria-hidden="true" />
                </AlertDialogTrigger>
              </template>
            </TooltipTrigger>
            <TooltipContent :class="tooltip()">
              Delete
            </TooltipContent>
          </Tooltip>
          <AlertDialogBackdrop :class="modalBackdrop()" />
          <AlertDialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100%-2rem))]')">
            <AlertDialogTitle class="text-base font-medium color-base">
              Delete saved query?
            </AlertDialogTitle>
            <AlertDialogDescription class="text-sm color-muted">
              Removes "{{ entryLabel(entry) }}" from saved queries.
            </AlertDialogDescription>
            <div class="flex justify-end gap-2 pt-1">
              <AlertDialogClose :class="button({ variant: 'secondary', size: 'sm' })">
                Cancel
              </AlertDialogClose>
              <AlertDialogClose
                value="confirm"
                :data-agent-confirm="`Deletes saved query ${entryLabel(entry)}`"
                :class="button({ variant: 'destructive', size: 'sm' })"
                @action="emit('remove', entry.saved)"
              >
                Remove query
              </AlertDialogClose>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
    <div v-else class="text-xs color-faint px-1 select-none">
      No queries yet. Compose one and hit "Save query".
    </div>

    <Dialog v-model:open="legacyOpen">
      <DialogBackdrop :class="modalBackdrop()" />
      <DialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] max-w-lg w-[min(32rem,calc(100%-2rem))] p-0 gap-0 overflow-hidden')">
        <header class="px-3 py-2 border-b border-base flex shrink-0 gap-2 items-start justify-between">
          <div class="min-w-0">
            <DialogTitle class="color-base font-medium">
              Import saved queries
            </DialogTitle>
            <DialogDescription class="text-sm op-fade">
              Earlier versions of Vite DevTools wrote private queries from every project on this machine into one file. Claim the ones that belong to this project; the rest stay unclaimed for the other projects.
            </DialogDescription>
          </div>
          <DialogClose class="btn-icon shrink-0 h-7 w-7" aria-label="Close import saved queries dialog">
            <span class="i-ph:x" aria-hidden="true" />
          </DialogClose>
        </header>

        <div class="p-3 flex-1 overflow-auto flex flex-col gap-2">
          <div class="flex items-center gap-2 text-xs">
            <Button class="btn-action text-sm" @click="toggleAllLegacy">
              {{ legacyAllSelected ? 'Select none' : 'Select all' }}
            </Button>
            <span class="color-faint">{{ legacySelected.length }} of {{ legacy?.length ?? 0 }} selected</span>
          </div>
          <label
            v-for="record in legacy"
            :key="record.id"
            class="flex items-start gap-2 px-2 py-1.5 rounded border border-base hover:bg-active cursor-pointer"
          >
            <Checkbox
              :checked="legacySelected.includes(record.id)"
              :aria-label="`Select ${record.title ?? record.query}`"
              class="outline-none border border-base rounded bg-raised flex h-4 w-4 shrink-0 mt-0.5 cursor-pointer transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/40"
              @checked-change="toggleLegacy(record.id)"
            >
              <CheckboxIndicator class="text-white">
                <div class="i-ph:check-bold text-micro text-white mt--1px" aria-hidden="true" />
              </CheckboxIndicator>
            </Checkbox>
            <div class="flex flex-col min-w-0">
              <span class="text-sm truncate">{{ record.title ?? record.query }}</span>
              <span class="font-mono text-11px color-faint truncate">{{ record.query }}</span>
            </div>
          </label>
        </div>

        <footer class="px-2 py-2 border-t border-base flex shrink-0 gap-2 justify-end">
          <Button class="btn-action" :disabled="!legacySelected.length" @click="submitLegacy('discard')">
            Discard
          </Button>
          <Button class="btn-primary" :disabled="!legacySelected.length" @click="submitLegacy('claim')">
            Claim into this project
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  </div>
</template>
