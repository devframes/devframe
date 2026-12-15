<script setup lang="ts">
import type { DevframeClientCommand } from '@devframes/hub'
import type { DocksContext } from '@devframes/hub/client'
import type { PaletteCrumb, PaletteFlatItem } from '../../state/palette'
import { Button } from '@ui-sdk/vue/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@ui-sdk/vue/command'
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/vue/dialog'
import { computed, ref, watch } from 'vue'
import { t, tAround } from '../../i18n'
import { flattenPaletteCommands, paletteActionKeepsOpen, paletteScopeTrail, paletteTrailScopeId, reconcilePaletteTrail, resolvePaletteSelection } from '../../state/palette'
import BrandWordmark from '../icons/BrandWordmark.vue'
import CommandPaletteItem from './CommandPaletteItem.vue'

const props = defineProps<{
  context: DocksContext
}>()

const commandsCtx = computed(() => props.context.commands)
const noResults = computed(() => tAround('palette.noResults', 'query'))
const show = computed({
  get: () => commandsCtx.value.paletteOpen,
  set: (v) => { commandsCtx.value.paletteOpen = v },
})

const search = ref('')
const breadcrumb = ref<PaletteCrumb[]>([])
const dynamicItems = ref<DevframeClientCommand[] | undefined>()
const loadingId = ref<string | null>(null)

const flattenedItems = computed<PaletteFlatItem[]>(
  () => flattenPaletteCommands(commandsCtx.value.paletteCommands),
)

const currentFlatItems = computed<PaletteFlatItem[]>(() => {
  if (breadcrumb.value.length > 0) {
    const current = breadcrumb.value.at(-1)!
    return current.items.map(entry => ({ entry, searchTitle: entry.title }))
  }
  return flattenedItems.value
})

const activeItems = computed<PaletteFlatItem[]>(() => {
  if (dynamicItems.value) {
    return dynamicItems.value.map(entry => ({ entry, searchTitle: entry.title }))
  }
  return currentFlatItems.value
})

function itemKeywords(item: PaletteFlatItem): string[] {
  const keywords = [item.searchTitle, item.entry.id]
  if (item.entry.description)
    keywords.push(item.entry.description)
  return keywords
}

function showScope(scopeId: string | null) {
  search.value = ''
  dynamicItems.value = undefined
  const next = paletteScopeTrail(commandsCtx.value.paletteCommands, scopeId)
  breadcrumb.value = next
  if (scopeId != null && !next.some(crumb => crumb.id === scopeId))
    commandsCtx.value.paletteScopeId = null
}

watch(show, (v) => {
  if (v) {
    showScope(commandsCtx.value.paletteScopeId)
  }
  else {
    search.value = ''
    breadcrumb.value = []
    dynamicItems.value = undefined
    // Every close path funnels through `show`: Escape, the backdrop, running a
    // command, and a bare `paletteOpen` toggle, so the scope is dropped here
    // once rather than in each of them. A later Mod+K then opens at the root
    // instead of resurrecting the group it was last scoped to.
    commandsCtx.value.paletteScopeId = null
  }
})

// A scope also arrives while the palette is already open, activating a dock
// group picked from the root list, say. `show` stays `true` throughout, so the
// drill-down follows the scope itself rather than the open transition.
watch(() => commandsCtx.value.paletteScopeId, (scopeId) => {
  if (show.value)
    showScope(scopeId)
})

// A command tree can change while the palette is open (dock registration,
// `when` context, or a client command update). Rebuild each crumb by id so the
// rendered rows and their actions always come from the live tree.
watch(() => commandsCtx.value.paletteCommands, (commands) => {
  if (!show.value || breadcrumb.value.length === 0)
    return
  const scopeId = commandsCtx.value.paletteScopeId
  const scopeWasActive = scopeId != null && breadcrumb.value.some(crumb => crumb.id === scopeId)
  const next = reconcilePaletteTrail(commands, breadcrumb.value, scopeId)
  breadcrumb.value = next
  if (scopeWasActive && scopeId != null && !next.some(crumb => crumb.id === scopeId))
    commandsCtx.value.paletteScopeId = null
})

async function onAction(commandId: string) {
  // Look the entry up again from live state so a removed row no-ops and a
  // replacement runs its latest action.
  const entry = activeItems.value.find(item => item.entry.id === commandId)?.entry
  if (!entry)
    return

  // Ordinary command parents drill down. Dock groups are actionable parents:
  // their action opens a preferred member or scopes the palette for a choice.
  if (resolvePaletteSelection(entry, props.context.docks.entries) === 'drill') {
    commandsCtx.value.paletteScopeId = entry.id
    return
  }

  if (entry.source === 'client' && entry.action) {
    try {
      const result = await entry.action()
      if (Array.isArray(result)) {
        dynamicItems.value = result
        search.value = ''
        return
      }
    }
    catch (err) {
      console.error(`[@devframes/hub-ui] Command "${entry.id}" failed:`, err)
    }
    if (paletteActionKeepsOpen(entry, props.context.docks.entries, commandsCtx.value.paletteOpen, commandsCtx.value.paletteScopeId))
      return
    show.value = false
    return
  }

  if (entry.source === 'server') {
    loadingId.value = entry.id
    try {
      await commandsCtx.value.execute(entry.id)
    }
    catch (err) {
      console.error(`[@devframes/hub-ui] Command "${entry.id}" failed:`, err)
    }
    finally {
      loadingId.value = null
    }
    show.value = false
    return
  }

  show.value = false
}

function goBack() {
  if (dynamicItems.value) {
    dynamicItems.value = undefined
    search.value = ''
    return
  }
  if (breadcrumb.value.length > 0) {
    breadcrumb.value.pop()
    commandsCtx.value.paletteScopeId = paletteTrailScopeId(breadcrumb.value)
    search.value = ''
    return
  }
  show.value = false
}

function goToCrumb(index: number) {
  breadcrumb.value.splice(index)
  commandsCtx.value.paletteScopeId = paletteTrailScopeId(breadcrumb.value)
  search.value = ''
}

function onInputKeyDown(e: KeyboardEvent) {
  if (e.isComposing)
    return
  if (e.key === 'Backspace' && !search.value && (breadcrumb.value.length > 0 || dynamicItems.value)) {
    e.preventDefault()
    goBack()
    return
  }
  if (e.key === 'Escape' && !search.value && (breadcrumb.value.length > 0 || dynamicItems.value)) {
    e.preventDefault()
    e.stopPropagation()
    goBack()
  }
}

function getKeybindings(id: string) {
  return commandsCtx.value.getKeybindings(id)
}
</script>

<template>
  <Dialog v-model:open="show" modal="trap-focus">
    <DialogBackdrop
      class="devframes-command-palette fixed inset-0 z-command-palette bg-white/50 dark:bg-black/30 backdrop-blur-1 transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0"
    />
    <DialogContent
      initial-focus="[data-slot='command-input']"
      class="devframes-command-palette fixed left-1/2 top-[20vh] -translate-x-1/2 z-command-palette w-[calc(100vw-2rem)] max-w-lg outline-none transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-98 data-[starting-style]:-translate-y-2 data-[ending-style]:opacity-0 data-[ending-style]:scale-98 data-[ending-style]:-translate-y-2"
    >
      <DialogTitle class="sr-only">
        {{ t('command.togglePalette') }}
      </DialogTitle>
      <BrandWordmark class="absolute top--32px left-5px pointer-events-none" />
      <Command
        v-model:query="search"
        class="w-full bg-glass:80 color-base border border-base rounded-lg shadow-xl of-hidden flex flex-col max-h-[60vh]"
        @action="onAction"
      >
        <header class="border-b border-base flex items-center px-3">
          <template v-if="breadcrumb.length > 0">
            <Button
              v-for="(crumb, i) in breadcrumb"
              :key="crumb.id"
              class="text-xs op60 hover:op80 mr-1 flex items-center gap-0.5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 rounded"
              @click="goToCrumb(i)"
            >
              {{ crumb.title }}
              <span class="op40" aria-hidden="true">&rsaquo;</span>
            </Button>
          </template>
          <CommandInput
            :aria-label="t('palette.placeholder')"
            :placeholder="t('palette.placeholder')"
            class="flex-1 bg-transparent py-3 outline-none text-sm color-base"
            @keydown.capture="onInputKeyDown"
          />
        </header>

        <CommandEmpty class="hidden data-[empty]:flex py-8 flex-col items-center justify-center gap-2 op50 text-sm">
          <span class="i-ph-magnifying-glass-duotone w-6 h-6" aria-hidden="true" />
          <div v-if="search">
            {{ noResults[0] }}<strong class="text-primary op100">{{ search }}</strong>{{ noResults[1] }}
          </div>
          <div v-else>
            {{ t('palette.empty') }}
          </div>
        </CommandEmpty>

        <CommandList class="flex-1 of-y-auto p-1.5">
          <CommandItem
            v-for="item of activeItems"
            :id="`cmd-${item.entry.id}`"
            :key="item.entry.id"
            v-slot="{ state }"
            :value="item.entry.id"
            :label="item.entry.title"
            :keywords="itemKeywords(item)"
            class="w-full text-left cursor-pointer outline-none"
          >
            <CommandPaletteItem
              :entry="item.entry"
              :parent-title="item.parentTitle"
              :show-parent-title="!breadcrumb.length"
              :selected="state.highlighted"
              :loading="loadingId === item.entry.id"
              :keybindings="getKeybindings(item.entry.id)"
            />
          </CommandItem>
        </CommandList>

        <footer class="border-t border-base flex items-center justify-between gap-4 px-3 py-1.5 text-[10px] op50">
          <div class="flex items-center gap-1.5">
            <kbd class="px-1 py-0.5 rounded border border-base bg-base font-mono">&darr;&uarr;</kbd>
            <span>{{ t('palette.navigate') }}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <kbd class="px-1 py-0.5 rounded border border-base bg-base font-mono">esc</kbd>
            <span>{{ breadcrumb.length > 0 || dynamicItems ? t('palette.back') : t('palette.close') }}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <kbd class="px-1 py-0.5 rounded border border-base bg-base font-mono">&crarr;</kbd>
            <span>{{ t('palette.select') }}</span>
          </div>
        </footer>
      </Command>
    </DialogContent>
  </Dialog>
</template>
