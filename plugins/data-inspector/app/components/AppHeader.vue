<script setup lang="ts">
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
import { Toggle } from '@ui-sdk/vue/toggle'
import { Toolbar, ToolbarLink } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed } from 'vue'
import { connectionIndicator, tooltip } from '../../../../design/design'
import { connection } from '../composables/rpc'
import { isDark } from '../composables/scheme'

const conn = computed(() => connectionIndicator(connection.status))
</script>

<template>
  <Toolbar
    aria-label="Data Inspector header"
    class="px-3 py-2 border-b border-base flex gap-3 items-center bg-base sticky top-0 z-nav h-nav shrink-0"
  >
    <div class="min-w-0 flex items-center gap-1.5">
      <span class="flex items-center gap-1.5 shrink-0 font-semibold text-sm select-none">
        <span class="i-ph-crosshair-duotone text-base color-active" aria-hidden="true" />
        <span>Data Inspector</span>
      </span>
      <span class="truncate op-fade text-xs select-none">Inspect server side data/objects interactively</span>
      <DisplayBadge
        v-if="connection.mode === 'static'"
        class="flex items-center gap-1.5 py-1 text-xs select-none"
        text="static"
        :color="false"
      />
      <span v-else-if="conn" :class="conn.class" :title="connection.error ?? undefined">
        <span :class="conn.dot" />
        {{ conn.label }}
      </span>
    </div>

    <div class="flex-1 min-w-0" />

    <div class="flex gap-1 items-center">
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <ToolbarLink
              v-bind="triggerProps"
              href="https://devfra.me/plugins/data-inspector"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Data Inspector documentation"
              class="btn-icon w-auto! h-auto! p-[0.5em]"
            >
              <span class="i-ph:book-open-duotone" aria-hidden="true" />
            </ToolbarLink>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Data Inspector docs: using the plugin and providing data sources
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Toggle
              v-bind="triggerProps"
              v-model:pressed="isDark"
              aria-label="Toggle dark mode"
              class="btn-icon w-auto! h-auto! p-[0.5em]"
            >
              <span class="i-ph:sun-duotone dark:i-ph:moon-duotone" aria-hidden="true" />
            </Toggle>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Toggle dark mode
        </TooltipContent>
      </Tooltip>
    </div>
  </Toolbar>
</template>
