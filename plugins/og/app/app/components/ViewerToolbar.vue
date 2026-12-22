<script setup lang="ts">
import { Input, InputGroup } from '@ui-sdk/vue/input'
import { Toolbar, ToolbarButton } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed } from 'vue'
import { button, iconButton, nav, navBrand, spinner, tooltip } from '../../../../../design/design'

const props = defineProps<{
  loading: boolean
  isStatic: boolean
  isEmbedded: boolean
  url?: string
  status?: number
}>()

const emit = defineEmits<{
  inspect: []
  refresh: []
}>()

const target = defineModel<string>('target', { required: true })

const refreshLabel = computed(() =>
  props.isEmbedded ? 'Refresh from the current page' : 'Refresh',
)
</script>

<template>
  <header :class="nav('gap-3')">
    <div :class="navBrand()">
      <span class="i-ph-image-square-duotone text-base color-active" aria-hidden="true" />
      <span>Open Graph</span>
      <span v-if="isStatic" class="rounded bg-secondary px1.5 py0.5 color-muted text-2.5 font-normal">static</span>
    </div>

    <form class="mx-auto w-full max-w-3xl flex flex-1 items-center gap-2 min-w-0" @submit.prevent="emit('inspect')">
      <InputGroup class="min-w-0 flex flex-1 items-center gap-2 border border-base rounded px3 py1.5 bg-base focus-within:border-active">
        <span class="i-ph-globe-hemisphere-west-duotone color-muted shrink-0" aria-hidden="true" />
        <Input
          v-model="target"
          class="min-w-0 flex-1 bg-transparent color-base font-mono text-xs outline-none"
          inputmode="url"
          :placeholder="isEmbedded ? '/' : 'http://localhost:3000'"
          spellcheck="false"
          :aria-label="isEmbedded ? 'Page path or URL' : 'Page URL'"
          :disabled="isStatic"
        />
      </InputGroup>

      <Toolbar aria-label="Inspection actions" class="flex items-center gap-2 shrink-0">
        <Tooltip>
          <TooltipTrigger>
            <template #render="{ props: tooltipProps }">
              <ToolbarButton
                v-bind="tooltipProps"
                :class="iconButton({ variant: 'outline', size: 'sm' })"
                :disabled="isStatic || loading"
                :aria-label="refreshLabel"
                @click="emit('refresh')"
              >
                <span class="i-ph-arrow-clockwise-duotone" aria-hidden="true" />
              </ToolbarButton>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            {{ refreshLabel }}
          </TooltipContent>
        </Tooltip>

        <ToolbarButton
          :class="button({ variant: 'primary', size: 'sm' })"
          :disabled="isStatic || loading"
          @click="emit('inspect')"
        >
          <span v-if="loading" :class="spinner('size-3.5')" aria-hidden="true" />
          <span v-else class="i-ph-magnifying-glass-duotone" aria-hidden="true" />
          <span>Inspect</span>
        </ToolbarButton>
      </Toolbar>
    </form>

    <div v-if="url" class="max-w-80 flex items-center gap-2 color-muted text-xs shrink-0">
      <span class="i-ph-check-circle-duotone shrink-0 color-status-positive" aria-hidden="true" />
      <a :href="url" target="_blank" rel="noreferrer" class="min-w-0 truncate font-mono hover:color-active" :title="url">
        {{ url }}
      </a>
      <span class="shrink-0 font-mono tabular-nums">HTTP {{ status }}</span>
    </div>
  </header>
</template>
