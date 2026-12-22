<script setup lang="ts">
import type { DevframeMessageEntryFrom } from '@devframes/hub/types'
import type { MessageFilters } from '../composables/useMessageFilters'
import { Separator } from '@ui-sdk/vue/separator'
import FilterToggles from './FilterToggles.vue'
import { fromEntries, levels } from './message-styles'

const props = defineProps<{
  filters: MessageFilters
}>()

const { filters } = props
</script>

<template>
  <div class="border-base border-b px-3 py-2 flex flex-wrap items-center gap-1">
    <FilterToggles
      label="Level"
      :items="filters.allLevels"
      :active="(filters.activeLevels as Set<string>)"
      :styles="levels"
      @toggle="filters.toggleLevel"
    />

    <Separator orientation="vertical" decorative class="h-4 w-px bg-active mx-1" />

    <FilterToggles
      label="From"
      :items="filters.allSources"
      :active="(filters.activeSources as Set<string>)"
      :styles="fromEntries"
      @toggle="(item) => filters.toggleSource(item as DevframeMessageEntryFrom)"
    />

    <template v-if="filters.allCategories.length > 0">
      <Separator orientation="vertical" decorative class="h-4 w-px bg-active mx-1" />
      <FilterToggles
        label="Category"
        :items="filters.allCategories"
        :active="(filters.activeCategories as Set<string>)"
        tag="category"
        @toggle="filters.toggleCategory"
      />
    </template>

    <template v-if="filters.allLabels.length > 0">
      <Separator orientation="vertical" decorative class="h-4 w-px bg-active mx-1" />
      <FilterToggles
        label="Labels"
        :items="filters.allLabels"
        :active="(filters.activeLabels as Set<string>)"
        tag="label"
        @toggle="filters.toggleLabel"
      />
    </template>
  </div>
</template>
