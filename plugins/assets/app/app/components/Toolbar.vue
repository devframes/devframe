<script setup lang="ts">
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
import { Input, InputClear, InputGroup } from '@ui-sdk/vue/input'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/vue/segmented-control'
import { Toolbar, ToolbarButton, ToolbarInput } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { button, iconButton, nav, navBrand, tab, tabsList, tooltip } from '../design'

defineProps<{
  total: number
  filtered: number
  canWrite: boolean
  isStatic: boolean
  readOnly: boolean
  uploading: boolean
  selectedCount: number
}>()

const emit = defineEmits<{
  upload: []
  newFolder: []
  bulkDelete: []
  clearSelection: []
}>()

const search = defineModel<string>('search', { default: '' })
const view = defineModel<'grid' | 'list'>('view', { default: 'grid' })

const viewTabs: Array<{ value: 'grid' | 'list', icon: string, label: string }> = [
  { value: 'grid', icon: 'i-ph-grid-four-duotone', label: 'Grid' },
  { value: 'list', icon: 'i-ph-list-duotone', label: 'List' },
]
</script>

<template>
  <Toolbar aria-label="Assets toolbar" :class="nav('sticky top-0 gap-3')">
    <span :class="navBrand()">
      <span class="i-ph-folder-notch-open-duotone text-base color-active" aria-hidden="true" />
      <span>Assets</span>
    </span>
    <DisplayBadge v-if="isStatic" text="static" class="text-xs" />
    <DisplayBadge v-if="readOnly" text="read-only" class="text-xs" />
    <DisplayBadge v-if="uploading" text="uploading…" class="text-xs" />

    <div class="flex-1 min-w-0">
      <InputGroup class="flex max-w-80 w-full items-center gap-1.5 rounded border border-base bg-base px-2 py-1 text-sm transition focus-within:border-active focus-within:ring-2 focus-within:ring-primary-500/40">
        <span class="i-ph-magnifying-glass shrink-0 op-fade" aria-hidden="true" />
        <ToolbarInput>
          <template #render="{ props: inputProps }">
            <Input
              v-bind="inputProps"
              v-model="search"
              type="search"
              aria-label="Search assets"
              placeholder="Search assets…"
              class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:color-faint"
            />
          </template>
        </ToolbarInput>
        <InputClear aria-label="Clear search" class="shrink-0 cursor-pointer rounded p-0.5 op-fade hover:bg-active hover:op100">
          <span class="i-ph-x block text-xs" aria-hidden="true" />
        </InputClear>
      </InputGroup>
    </div>

    <div class="flex items-center gap-1">
      <template v-if="selectedCount > 0">
        <span class="whitespace-nowrap text-sm font-medium">{{ selectedCount }} selected</span>
        <ToolbarButton
          :class="button({ variant: 'destructive', size: 'sm', class: 'h-7! py-0!' })"
          @click="emit('bulkDelete')"
        >
          <span class="i-ph-trash-duotone" aria-hidden="true" />
          <span>Delete selected</span>
        </ToolbarButton>
        <ToolbarButton
          :class="button({ variant: 'ghost', size: 'sm' })"
          @click="emit('clearSelection')"
        >
          Clear selection
        </ToolbarButton>
      </template>
      <template v-else>
        <span class="whitespace-nowrap op-fade text-xs">
          <template v-if="search">{{ filtered }} matched · </template>{{ total }} assets
        </span>
        <Tooltip v-if="canWrite">
          <TooltipTrigger>
            <template #render="{ props: triggerProps }">
              <ToolbarButton
                v-bind="triggerProps"
                aria-label="New folder"
                :class="iconButton()"
                @click="emit('newFolder')"
              >
                <span class="i-ph-folder-plus-duotone" aria-hidden="true" />
              </ToolbarButton>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            New folder
          </TooltipContent>
        </Tooltip>
        <Tooltip v-if="canWrite">
          <TooltipTrigger>
            <template #render="{ props: triggerProps }">
              <ToolbarButton
                v-bind="triggerProps"
                aria-label="Upload assets"
                :class="iconButton()"
                @click="emit('upload')"
              >
                <span class="i-ph-cloud-arrow-up-duotone" aria-hidden="true" />
              </ToolbarButton>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            Upload
          </TooltipContent>
        </Tooltip>
        <SegmentedControl
          :value="view"
          aria-label="View mode"
          :class="tabsList()"
          @value-change="(value) => value && (view = value)"
        >
          <SegmentedControlItem
            v-for="item in viewTabs"
            :key="item.value"
            :value="item.value"
            :class="tab()"
          >
            <span :class="item.icon" aria-hidden="true" />
            <span>{{ item.label }}</span>
          </SegmentedControlItem>
        </SegmentedControl>
      </template>
    </div>
  </Toolbar>
</template>
