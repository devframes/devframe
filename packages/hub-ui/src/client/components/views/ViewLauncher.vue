<script setup lang="ts">
import type { DevframeViewLauncherStatus } from '@devframes/hub'
import type { DocksContext } from '@devframes/hub/client'
import type { HubViewLauncher } from '../../types'
import { HUB_EVENTS } from '@devframes/hub/constants'
import { Button } from '@ui-sdk/vue/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/vue/select'
import { computed, ref, watch } from 'vue'
import { TERMINALS_DOCK_ID } from '../../constants'
import { t } from '../../i18n'
import { localizeTitle } from '../../state/locale'
import DockIcon from '../dock/DockIcon.vue'

const props = defineProps<{
  context: DocksContext
  entry: HubViewLauncher
}>()

// Selectable launch roots the owner attached to the entry. When present a
// picker is shown and the chosen root travels with the launch as `{ root }`.
const roots = computed(() => props.entry.launcher.roots)
const rootItems = computed(() => (roots.value ?? []).map(root => ({
  value: root.value,
  label: root.label,
})))
const selectedRoot = ref<string | undefined>(roots.value?.[0]?.value)

// Keep the selection valid as roots change: default to the first root, and
// reset if the current pick disappears from the list.
watch(roots, (next) => {
  const first = next?.[0]
  if (!first) {
    selectedRoot.value = undefined
    return
  }
  if (!next!.some(root => root.value === selectedRoot.value))
    selectedRoot.value = first.value
}, { immediate: true })

function onLaunch() {
  // The hub's serializable launch path: the launcher binds a command id, and
  // the viewer dispatches it (`hub:commands:execute` for server commands).
  // Status/error/digest updates flow back through the owner patching the dock
  // entry via `docks.update()`.
  const command = props.entry.launcher.command
  if (!command)
    return
  void props.context.commands.execute(
    command,
    roots.value?.length
      ? { root: selectedRoot.value }
      : undefined,
  )
}

const status = computed(() => props.entry.launcher.status || 'idle')
// Hub's author-set `digest`: a short line of progress/status.
const progress = computed(() => props.entry.launcher.digest)
const terminalSessionId = computed(() => props.entry.launcher.terminalSessionId)

// Ask the host shell to switch to the Terminals dock focused on this
// launcher's session (devframe 0.7.3 `hub:docks:activate`). Our shell converges
// on the mirrored `devframe:docks:active` slot to perform the switch.
function viewInTerminal() {
  if (!terminalSessionId.value)
    return
  props.context.rpc.call(HUB_EVENTS.rpc.docksActivate, {
    dockId: TERMINALS_DOCK_ID,
    params: { sessionId: terminalSessionId.value },
  })
}

const iconsMap: Record<DevframeViewLauncherStatus, string> = {
  error: 'i-ph-arrow-clockwise-duotone',
  idle: 'i-ph-rocket-launch-duotone',
  loading: 'i-ph-spinner-gap-duotone animate-spin',
  success: 'i-ph:check',
}

const error = computed(() => props.entry.launcher.error)

const buttonText = computed(() => {
  if (status.value === 'idle')
    return props.entry.launcher.buttonStart || t('launcher.launch')
  else if (status.value === 'loading')
    return props.entry.launcher.buttonLoading || t('common.loading')
  else if (status.value === 'error')
    return t('common.retry')
  else if (status.value === 'success')
    return t('launcher.success')
  else
    return `UNKNOWN STATUS: ${status.value}`
})

// Idle and error are actionable (error = Retry); loading and success are not.
const canLaunch = computed(() => status.value === 'idle' || status.value === 'error')
</script>

<template>
  <div class="flex flex-col gap-4 items-center justify-center h-full relative">
    <DockIcon :icon="entry.launcher.icon || entry.icon" class="w-10 h-10" />
    <h1 class="text-2xl font-bold">
      {{ localizeTitle(entry.launcher).title }}
    </h1>
    <p>{{ entry.launcher.description }}</p>

    <div v-if="roots?.length" class="flex flex-col gap-1 max-w-full w-64 items-start">
      <Select
        :items="rootItems"
        :value="selectedRoot ?? null"
        :disabled="status === 'loading'"
        @value-change="value => value != null && (selectedRoot = value)"
      >
        <SelectLabel class="text-xs op60">
          {{ t('launcher.root') }}
        </SelectLabel>
        <SelectTrigger
          :title="roots.find(root => root.value === selectedRoot)?.description"
          class="w-full inline-flex items-center justify-between gap-2 px3 py2 text-sm rounded-lg bg-base color-base border border-base outline-none transition-all cursor-pointer hover:bg-hover focus-visible:border-active focus-visible:ring-3 focus-visible:ring-primary-500/30 data-[disabled]:op50 data-[disabled]:pointer-events-none"
        >
          <SelectValue class="truncate" />
          <span class="i-ph-caret-down w-3.5 h-3.5 op60 shrink-0" aria-hidden="true" />
        </SelectTrigger>
        <SelectContent class="z-dropdown min-w-[var(--select-trigger-width)] max-h-[min(18rem,var(--select-available-height,18rem))] overflow-y-auto rounded-lg border border-base bg-base p-1 text-sm color-base shadow-lg outline-none transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95">
          <SelectItem
            v-for="root in roots"
            :key="root.value"
            :value="root.value"
            class="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm color-base cursor-pointer select-none outline-none transition data-[highlighted]:bg-active data-[selected]:color-active data-[selected]:font-medium"
          >
            <span class="truncate">{{ root.label }}</span>
            <SelectItemIndicator class="i-ph-check w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <Button
      class="btn-primary min-w-40 justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[disabled]:pointer-events-none data-[disabled]:op40"
      :class="status === 'error' ? 'bg-error! border-error!' : ''"
      :disabled="!canLaunch"
      :aria-busy="status === 'loading' || undefined"
      @click="onLaunch"
    >
      <span :class="iconsMap[status]" class="w-4 h-4 shrink-0" aria-hidden="true" />
      {{ buttonText }}
    </Button>

    <!-- Fixed-height action zone: reserves space so the card doesn't shift as
         the status line / navigation toggle across idle → loading → done. -->
    <div class="min-h-16 max-w-full flex flex-col gap-2 items-center">
      <!-- Failure reason, or a short line of progress/status (never both). -->
      <p v-if="status === 'error' && error" class="max-w-full text-sm text-red-600 dark:text-red-400 text-center text-balance">
        {{ error }}
      </p>
      <div v-else-if="progress" class="inline-flex items-center gap-2 text-sm color-base op70">
        <div v-if="status === 'loading'" class="i-ph-dots-three-outline-duotone animate-pulse flex-none" />
        <span class="truncate">{{ progress }}</span>
      </div>

      <Button
        v-if="terminalSessionId"
        class="inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1 text-sm op75 hover:op100 hover:bg-active transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        @click="viewInTerminal"
      >
        <span class="i-ph-arrow-square-out-duotone w-4 h-4 shrink-0" aria-hidden="true" />
        {{ t('launcher.viewTerminal') }}
      </Button>
    </div>
  </div>
</template>
