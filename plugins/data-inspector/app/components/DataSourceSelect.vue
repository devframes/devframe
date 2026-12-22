<script setup lang="ts">
import type { DataSourceMeta } from '@devframes/plugin-data-inspector/engine'
import DisplayIconifyRemoteIcon from '@antfu/design/components/Display/DisplayIconifyRemoteIcon.vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
} from '@ui-sdk/vue/select'
import { computed } from 'vue'
import { popup, popupItem } from '../../../../design/design'

const props = defineProps<{
  sources: DataSourceMeta[]
  placeholder?: string
}>()

const model = defineModel<string>()

const FALLBACK_ICON = 'i-ph:database-duotone'

const active = computed(() => props.sources.find(s => s.id === model.value))
const items = computed(() => props.sources.map(s => ({ value: s.id, label: s.title })))

function iconOf(source: DataSourceMeta | undefined): string {
  return source?.icon || FALLBACK_ICON
}

function onValueChange(next: string | null): void {
  if (typeof next === 'string')
    model.value = next
}
</script>

<template>
  <Select
    :items="items"
    :value="model ?? null"
    :placeholder="placeholder ?? 'Data source'"
    @value-change="onValueChange"
  >
    <SelectLabel class="sr-only">
      Data source
    </SelectLabel>
    <SelectTrigger
      class="text-sm px-2.5 outline-none border border-base rounded bg-base inline-flex gap-2 h-9 min-w-52 max-w-80 transition items-center justify-between cursor-pointer data-[disabled]:op50 focus-visible:ring-2 focus-visible:ring-primary-500/40"
    >
      <span class="inline-flex items-center gap-2 min-w-0">
        <!-- Source icons are declared per-source at runtime, so render via remote-icon. -->
        <DisplayIconifyRemoteIcon :icon="iconOf(active)" class="shrink-0 w-3.5 h-3.5 color-active [&_svg]:h-full [&_svg]:w-full" aria-hidden="true" />
        <span class="truncate font-semibold text-primary">{{ active?.title ?? placeholder ?? 'Data source' }}</span>
      </span>
      <span class="op-fade shrink-0 i-ph:caret-down" aria-hidden="true" />
    </SelectTrigger>
    <SelectContent
      :side-offset="6"
      :class="popup('min-w-[var(--anchor-width)] max-w-100 overflow-hidden')"
    >
      <SelectItem
        v-for="source in sources"
        :key="source.id"
        :value="source.id"
        :label="source.title"
        :class="popupItem('items-start')"
      >
        <DisplayIconifyRemoteIcon :icon="iconOf(source)" class="shrink-0 mt-0.5 w-3.5 h-3.5 color-active [&_svg]:h-full [&_svg]:w-full" aria-hidden="true" />
        <span class="flex flex-col min-w-0 flex-1 of-hidden">
          <span class="flex items-center gap-1.5">
            <span class="truncate font-medium">{{ source.title }}</span>
            <span v-if="source.static" class="shrink-0 text-10px op-fade border border-base rounded px-1">static</span>
          </span>
          <span v-if="source.description" class="text-11px color-faint truncate">{{ source.description }}</span>
        </span>
        <SelectItemIndicator class="color-active inline-flex items-center shrink-0 mt-0.5 data-[unchecked]:invisible">
          <span class="i-ph:check" aria-hidden="true" />
        </SelectItemIndicator>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
