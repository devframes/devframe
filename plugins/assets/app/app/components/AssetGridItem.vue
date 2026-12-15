<script setup lang="ts">
import type { AssetInfo } from '../connect'
import { Button } from '@ui-sdk/vue/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import AssetPreview from './AssetPreview.vue'

defineProps<{
  asset: AssetInfo
  label: string
  selectable?: boolean
  isSelected?: boolean
}>()

const emit = defineEmits<{
  select: []
  selectToggle: [path: string]
}>()

const CHECKBOX_CLASS = 'outline-none border border-base rounded bg-raised flex h-4 w-4 cursor-pointer transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/40'
</script>

<template>
  <div class="relative overflow-hidden rounded hover:bg-active">
    <Button
      :aria-label="`Inspect ${asset.path}`"
      class="flex w-full cursor-pointer flex-col items-center gap-1 p-2 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
      @click="emit('select')"
    >
      <AssetPreview :asset="asset" class="h-30 w-30 rounded border border-base" />
      <div class="w-full truncate whitespace-nowrap text-center text-xs">
        {{ label }}
      </div>
    </Button>
    <span v-if="selectable" class="absolute left-1 top-1 z-1">
      <Checkbox
        :checked="Boolean(isSelected)"
        :aria-label="`Select ${asset.path}`"
        :class="CHECKBOX_CLASS"
        @checked-change="() => emit('selectToggle', asset.path)"
      >
        <CheckboxIndicator class="text-white">
          <span class="i-ph-check-bold text-micro text-white mt--1px" aria-hidden="true" />
        </CheckboxIndicator>
      </Checkbox>
    </span>
  </div>
</template>
