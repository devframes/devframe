<script setup lang="ts">
import FeedbackSpinner from '@antfu/design/components/Feedback/FeedbackSpinner.vue'
import { Button } from '@ui-sdk/vue/button'
import { Toolbar, ToolbarButton, ToolbarLink } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { onUnmounted, shallowRef } from 'vue'
import { tooltip } from '../../../../design/design'
import { injectWorkbench } from '../composables/workbench'
import QueryEditor from './QueryEditor.vue'
import QuerySettings from './QuerySettings.vue'

const wb = injectWorkbench()

const copied = shallowRef(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(copiedTimer))

function copyQuery(): void {
  try {
    void navigator.clipboard.writeText(wb.query.value || '$')
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1200)
  }
  catch {}
}
</script>

<template>
  <div class="border-b border-base flex-auto flex-col flex">
    <Toolbar aria-label="Jora query actions" class="flex px3 py2 items-center gap-2 select-none">
      <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
        Jora Query
      </div>
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <ToolbarLink
              v-bind="triggerProps"
              href="https://discoveryjs.github.io/jora/#article:jora-syntax"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Jora query language reference"
              class="flex items-center gap-1 color-muted hover:color-active"
            >
              <span class="i-ph:question-duotone" aria-hidden="true" />
            </ToolbarLink>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Jora query language reference
        </TooltipContent>
      </Tooltip>
      <div class="flex-auto" />
      <Tooltip v-if="wb.query.value">
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <ToolbarButton v-bind="triggerProps">
              <template #render="{ props: btnProps }">
                <Button
                  v-bind="btnProps"
                  aria-label="Copy query"
                  class="btn-icon w-auto! h-auto! p-[0.5em] text-sm"
                  @click="copyQuery"
                >
                  <span :class="copied ? 'i-ph:check' : 'i-ph:copy-duotone'" aria-hidden="true" />
                </Button>
              </template>
            </ToolbarButton>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Copy the jora query
        </TooltipContent>
      </Tooltip>
      <ToolbarButton v-if="wb.query.value">
        <template #render="{ props: btnProps }">
          <Button
            v-bind="btnProps"
            aria-label="Clear query"
            class="btn-action text-sm"
            @click="wb.query.value = ''"
          >
            <span class="i-ph:trash-duotone" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        </template>
      </ToolbarButton>
      <ToolbarButton :disabled="wb.running.value">
        <template #render="{ props: btnProps }">
          <Button
            v-bind="btnProps"
            aria-label="Run query"
            :disabled="wb.running.value"
            class="btn-action text-sm"
            @click="wb.runNow()"
          >
            <FeedbackSpinner v-if="wb.running.value" size="1em" />
            <span v-else class="i-ph:play-duotone" aria-hidden="true" />
            <span>Run</span>
          </Button>
        </template>
      </ToolbarButton>
    </Toolbar>
    <QueryEditor
      v-model="wb.query.value"
      :syntax="wb.syntax.value"
      :suggestions="wb.suggestions.value"
      class="flex-1 min-h-32 mx2"
      @run="wb.runNow()"
      @suggest="wb.scheduleSuggestions($event)"
      @accept="wb.acceptSuggestion($event)"
      @dismiss="wb.suggestions.value = []"
    />
    <QuerySettings
      v-model="wb.settings"
      v-model:auto-run="wb.autoRun.value"
      v-model:auto-run-seconds="wb.autoRunSeconds.value"
      class="py2 px4"
    />
  </div>
</template>
