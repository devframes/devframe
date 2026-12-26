<script setup lang="ts">
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/vue/collapsible'

withDefaults(defineProps<{
  title: string
  description?: string
  defaultOpen?: boolean
}>(), { defaultOpen: true })
</script>

<template>
  <Collapsible :default-open="defaultOpen" class="border-b border-base last:border-b-0">
    <CollapsibleTrigger
      v-slot="{ state }"
      class="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left outline-none hover:bg-active focus-visible:ring-2 focus-visible:ring-primary-500/40"
    >
      <span class="i-ph-caret-right transition" :class="state.open ? 'rotate-90' : ''" aria-hidden="true" />
      <span class="text-sm font-mono">{{ title }}</span>
      <span v-if="description" class="op-fade text-xs">{{ description }}</span>
    </CollapsibleTrigger>
    <CollapsiblePanel class="px-2 pb-2">
      <slot />
    </CollapsiblePanel>
  </Collapsible>
</template>
