<script setup lang="ts">
import { Toggle, ToggleGroup } from '@ui-sdk/vue/toggle'
import { computed } from 'vue'
import MessageTag from './MessageTag.vue'

const props = defineProps<{
  label: string
  items: string[]
  active: Set<string>
  styles?: Record<string, { icon?: string, color?: string, label?: string }>
  tag?: 'category' | 'label'
}>()

const emit = defineEmits<{
  toggle: [item: string]
}>()

const activeValues = computed(() => props.items.filter(item => props.active.has(item)))

function isDimmed(item: string): boolean {
  return props.active.size > 0 && !props.active.has(item)
}

function onValueChange(next: string[]): void {
  const nextSet = new Set(next)
  for (const item of props.items) {
    if (props.active.has(item) !== nextSet.has(item))
      emit('toggle', item)
  }
}
</script>

<template>
  <span class="text-xs op-fade">{{ label }}</span>
  <ToggleGroup
    multiple
    :value="activeValues"
    :aria-label="`Filter by ${label}`"
    class="flex flex-wrap items-center gap-0.5"
    @value-change="onValueChange"
  >
    <Toggle
      v-for="item of items"
      :key="item"
      :value="item"
      class="rounded flex items-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[pressed]:op100!"
      :class="[
        tag ? 'p-0.5' : 'px-1.5 py-0.5 gap-0.5 text-xs',
        !tag && !isDimmed(item) ? (styles?.[item]?.color || '') : '',
        isDimmed(item) ? 'op50 saturate-10 hover:op85 hover:saturate-50' : 'op85 hover:op100',
      ]"
    >
      <template v-if="tag">
        <MessageTag :text="item" :kind="tag" />
      </template>
      <template v-else>
        <div v-if="styles?.[item]?.icon" :class="styles[item]!.icon" class="w-3.5 h-3.5" aria-hidden="true" />
        <span>{{ styles?.[item]?.label || item }}</span>
      </template>
    </Toggle>
  </ToggleGroup>
</template>
