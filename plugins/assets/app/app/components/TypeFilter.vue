<script setup lang="ts">
import type { AssetType } from '../connect'
import { Toggle, ToggleGroup, ToggleIcon } from '@ui-sdk/vue/toggle'
import { computed } from 'vue'
import { TYPE_META } from '../utils/assetType'

interface TypeFilterItem {
  type: AssetType
  count: number
  checked: boolean
}

const props = defineProps<{ items: TypeFilterItem[] }>()
const emit = defineEmits<{ toggle: [type: AssetType] }>()

const pressedTypes = computed<AssetType[]>(() =>
  props.items.filter(item => item.checked).map(item => item.type),
)

function onValueChange(next: string[]): void {
  const prevSet = new Set<string>(pressedTypes.value)
  const nextSet = new Set(next)
  for (const { type } of props.items) {
    if (prevSet.has(type) !== nextSet.has(type))
      emit('toggle', type)
  }
}
</script>

<template>
  <ToggleGroup
    v-if="items.length > 1"
    multiple
    aria-label="Filter by asset type"
    :value="pressedTypes"
    class="flex shrink-0 flex-wrap items-center gap-2 border-b border-base bg-secondary px-3 py-1.5"
    @value-change="onValueChange"
  >
    <Toggle
      v-for="{ type, count } in items"
      :key="type"
      :value="type"
      :title="`${TYPE_META[type].label} (${count})`"
      class="flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-base px-2 py-1 text-xs op50 grayscale outline-none transition hover:op100 focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[pressed]:bg-active data-[pressed]:op100! data-[pressed]:grayscale-0!"
    >
      <ToggleIcon>
        <span :class="TYPE_META[type].icon" aria-hidden="true" />
      </ToggleIcon>
      <span>{{ TYPE_META[type].label }}</span>
      <span class="op-fade">{{ count }}</span>
    </Toggle>
  </ToggleGroup>
</template>
