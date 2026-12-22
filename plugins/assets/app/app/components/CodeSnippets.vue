<script setup lang="ts">
import type { CodeSnippet } from '../connect'
import { Button } from '@ui-sdk/vue/button'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/vue/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, ref, watch } from 'vue'
import { tooltip } from '../design'

const props = defineProps<{ snippets: CodeSnippet[] }>()

const active = ref<string>(props.snippets[0]?.name ?? '')
const copied = ref(false)

watch(() => props.snippets, (list) => {
  if (!list.some(s => s.name === active.value))
    active.value = list[0]?.name ?? ''
})

const current = computed(() =>
  props.snippets.find(s => s.name === active.value) ?? props.snippets[0],
)

async function copy(): Promise<void> {
  if (!current.value)
    return
  await navigator.clipboard.writeText(current.value.code)
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 1500)
}
</script>

<template>
  <Tabs
    v-if="snippets.length"
    :value="active"
    class="-mx-4 -mb-4 border-t border-base px-4 pb-4 pt-3"
    @value-change="(value) => value && (active = value)"
  >
    <div class="mb-2 flex items-center gap-1">
      <TabsList aria-label="Code snippets" class="flex flex-1 items-center gap-1 overflow-x-auto">
        <TabsTab
          v-for="s in snippets"
          :key="s.name"
          :value="s.name"
          class="shrink-0 cursor-pointer rounded px-2 py-1 text-xs op-fade outline-none transition hover:bg-active focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[selected]:bg-active data-[selected]:color-base data-[selected]:op100!"
        >
          {{ s.name }}
        </TabsTab>
      </TabsList>
      <Tooltip :close-on-press="false" @open-change-complete="(open) => !open && (copied = false)">
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Button
              v-bind="triggerProps"
              :aria-label="copied ? 'Copied snippet' : 'Copy snippet'"
              class="shrink-0 cursor-pointer rounded p-1 op-fade outline-none transition hover:bg-active hover:op100 focus-visible:ring-2 focus-visible:ring-primary-500/40"
              @click="copy"
            >
              <span :class="copied ? 'i-ph-check' : 'i-ph-copy'" aria-hidden="true" />
            </Button>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          {{ copied ? 'Copied' : 'Copy' }}
        </TooltipContent>
      </Tooltip>
    </div>
    <TabsPanel
      v-for="s in snippets"
      :key="s.name"
      :value="s.name"
    >
      <pre class="overflow-x-auto rounded-lg bg-secondary p-3 text-xs font-mono"><code>{{ s.code }}</code></pre>
    </TabsPanel>
  </Tabs>
</template>
