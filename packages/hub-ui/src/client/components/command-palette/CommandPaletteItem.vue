<script setup lang="ts">
import type { DevframeCommandEntry, DevframeCommandKeybinding } from '@devframes/hub'
import { t } from '../../i18n'
import { formatKeybinding } from '../../state/keybindings'
import DockIcon from '../dock/DockIcon.vue'

defineProps<{
  entry: DevframeCommandEntry
  parentTitle?: string
  showParentTitle: boolean
  selected: boolean
  loading: boolean
  keybindings: DevframeCommandKeybinding[]
}>()

const kbdClass = 'text-micro color-muted leading-none font-mono px-1 border border-base rounded bg-sunken inline-flex h-5 min-w-5 items-center justify-center'
</script>

<template>
  <div
    class="flex items-center gap-2 justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors"
    :class="selected ? 'bg-primary/10 text-primary' : 'op80 hover:op100'"
  >
    <div class="flex items-center gap-2 flex-1 of-hidden min-w-0">
      <DockIcon
        v-if="entry.icon"
        :icon="entry.icon"
        class="w-4 h-4 flex-none op70"
        aria-hidden="true"
      />
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="truncate">
            <span v-if="parentTitle && showParentTitle" class="op50">{{ parentTitle }} &rsaquo; </span>
            {{ entry.title }}
          </span>
          <span
            v-if="entry.source === 'server'"
            class="text-[10px] px-1 py-0 rounded bg-blue/10 text-blue shrink-0 leading-4"
          >{{ t('palette.server') }}</span>
        </div>
        <div v-if="selected && entry.description" class="truncate text-xs op40 mt-0.5">
          {{ entry.description }}
        </div>
      </div>
    </div>
    <div class="flex items-center gap-1.5 flex-none" aria-hidden="true">
      <span
        v-for="(kb, ki) in keybindings"
        :key="ki"
        class="inline-flex gap-0.5 items-center"
      >
        <kbd
          v-for="(token, ti) in formatKeybinding(kb.key)"
          :key="ti"
          :class="kbdClass"
        >{{ token }}</kbd>
      </span>
      <span v-if="loading" class="i-ph-spinner-gap-duotone w-3.5 h-3.5 animate-spin op50" />
      <span v-else-if="entry.children?.length" class="i-ph-caret-right w-3 h-3 op40" />
    </div>
  </div>
</template>
