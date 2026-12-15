<script setup lang="ts">
import type { FilterOptions } from '@devframes/plugin-data-inspector/engine'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { NumberInput, NumberInputControl, NumberInputGroup } from '@ui-sdk/vue/number-input'

const settings = defineModel<Required<FilterOptions>>({ required: true })
const autoRun = defineModel<boolean>('autoRun', { default: false })
const autoRunSeconds = defineModel<number>('autoRunSeconds', { default: 5 })

const FILTER_OPTIONS: Array<{ key: keyof FilterOptions, label: string }> = [
  { key: 'excludeFunctions', label: 'Exclude functions' },
  { key: 'excludeUnderscoreProps', label: 'Exclude _ props' },
  { key: 'excludeDollarProps', label: 'Exclude $ props' },
]

const checkboxClass = 'outline-none border border-base rounded bg-raised flex h-4 w-4 transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/40'

function onSecondsChange(next: number | null): void {
  if (next != null)
    autoRunSeconds.value = next
}
</script>

<template>
  <div class="flex flex-col gap-2 text-sm">
    <div class="flex items-center gap-4 flex-wrap">
      <span class="text-xs font-medium color-muted uppercase tracking-wide select-none">Filters</span>
      <label
        v-for="opt in FILTER_OPTIONS"
        :key="opt.key"
        class="text-sm inline-flex gap-1.5 cursor-pointer select-none items-center"
      >
        <Checkbox
          :checked="settings[opt.key]"
          :class="checkboxClass"
          @checked-change="v => (settings[opt.key] = v === true)"
        >
          <CheckboxIndicator class="text-white">
            <div class="i-ph:check-bold text-micro text-white mt--1px" aria-hidden="true" />
          </CheckboxIndicator>
        </Checkbox>
        <span>{{ opt.label }}</span>
      </label>
    </div>
    <div class="flex items-center gap-2 select-none color-base">
      <label class="text-sm inline-flex gap-1.5 cursor-pointer select-none items-center">
        <Checkbox
          :checked="autoRun"
          :class="checkboxClass"
          @checked-change="v => (autoRun = v === true)"
        >
          <CheckboxIndicator class="text-white">
            <div class="i-ph:check-bold text-micro text-white mt--1px" aria-hidden="true" />
          </CheckboxIndicator>
        </Checkbox>
        <span>Auto rerun every</span>
      </label>
      <NumberInput
        :value="autoRunSeconds"
        :min="1"
        :max="3600"
        :disabled="!autoRun"
        @value-change="onSecondsChange"
      >
        <NumberInputGroup class="inline-flex">
          <NumberInputControl
            aria-label="Auto rerun interval in seconds"
            class="w-14 px-1.5 py-0.5 text-center rounded border border-base bg-secondary font-mono text-xs tabular-nums data-[disabled]:op-fade focus-visible:border-primary-600/50 dark:focus-visible:border-primary-400/50 outline-none"
          />
        </NumberInputGroup>
      </NumberInput>
      <span class="text-xs" :class="autoRun ? 'color-muted' : 'color-faint'">seconds</span>
    </div>
  </div>
</template>
