<script setup lang="ts">
import type { DevframeCommandEntry, DevframeCommandKeybinding } from '@devframes/hub'
import type { DocksContext } from '@devframes/hub/client'
import type { ShortcutRow } from '../../state/keybindings'
import { Button } from '@ui-sdk/vue/button'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/vue/dialog'
import { Input } from '@ui-sdk/vue/input'
import { Toggle } from '@ui-sdk/vue/toggle'
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import { filterCommandsByWhen, findCommandDeep, findKeybindingConflict, formatKeybinding, getShortcutRows, isKeybindingOverrideDifferentFromDefault, isMac, KNOWN_BROWSER_SHORTCUTS } from '../../state/keybindings'
import { resolveSettingsDefaults, useSettings } from '../../state/settings-defaults'
import DockIcon from '../dock/DockIcon.vue'

const props = defineProps<{
  context: DocksContext
}>()

const commandsCtx = props.context.commands
const settings = useSettings(props.context)
const shortcutOverrides = computed(() => settings.value.commandShortcuts ?? {})
const shortcutSearch = ref('')

// This page is only reachable with the dock open and the palette closed, so `when`
// is evaluated against that context rather than the live one. `dockOpen`/`paletteOpen`
// are transient dispatch state: `close-panel`'s `!paletteOpen` exists to hand Escape
// to the palette, not to say the command is unbindable, so filtering by them would
// drop permanently bindable rows the moment Ctrl+K is pressed. `popupOpen` and
// `clientType` stay live: those describe whether a command can exist at all, which is
// why the dock-mode commands still vanish while the dock is detached into a popup.
const availableCommands = computed(() => filterCommandsByWhen(
  commandsCtx.commands,
  { ...props.context.when.context, dockOpen: true, paletteOpen: false },
))

const shortcutRows = computed(() => getShortcutRows(availableCommands.value))

const filteredShortcutRows = computed(() => {
  if (!shortcutSearch.value)
    return shortcutRows.value
  const q = shortcutSearch.value.toLowerCase()
  return shortcutRows.value.filter(row =>
    row.command.title.toLowerCase().includes(q)
    || row.command.id.toLowerCase().includes(q)
    || row.command.description?.toLowerCase().includes(q),
  )
})

function getEffectiveKeybindings(id: string): DevframeCommandKeybinding[] {
  return commandsCtx.getKeybindings(id)
}

/**
 * Indent one step per nesting level. An inline style rather than a class, since
 * the depth is only known at runtime and UnoCSS generates utilities from source:
 * a computed `ml-${depth * 6}` would never be emitted. One step is `ml-6`
 * worth of space.
 */
function rowIndentStyle(row: ShortcutRow): Record<string, string> {
  return row.depth > 0
    ? { marginLeft: `${row.depth * 1.5}rem` }
    : {}
}

function isExecutable(command: DevframeCommandEntry): boolean {
  return command.source === 'server' || !!command.action
}

function isOverridden(id: string): boolean {
  return isKeybindingOverrideDifferentFromDefault(shortcutOverrides.value[id], getDefaultKeybindings(id))
}

/**
 * What a reset returns to: the host's published default for this command
 * (`createUi({ settingsDefaults })`), else the command's own binding. Comparing
 * against it rather than against the declared binding keeps a seeded shortcut
 * from reading as "overridden", and makes the clear button put the seed back.
 */
function getDefaultKeybindings(id: string): DevframeCommandKeybinding[] {
  const seeded = resolveSettingsDefaults(props.context.rpc.connectionMeta.configs).commandShortcuts?.[id]
  if (seeded !== undefined)
    return seeded
  return findCommandDeep(commandsCtx.commands, id)?.keybindings ?? []
}

function clearShortcut(commandId: string) {
  commandsCtx.settings.mutate((state) => {
    if (getDefaultKeybindings(commandId).length > 0)
      state.commandShortcuts[commandId] = []
    else
      delete state.commandShortcuts[commandId]
  })
}

function resetShortcut(commandId: string) {
  commandsCtx.settings.mutate((state) => {
    delete state.commandShortcuts[commandId]
  })
}

const editorOpen = ref(false)
const editorCommandId = ref<string | null>(null)
const editorMod = ref(false)
const editorCtrl = ref(false)
const editorAlt = ref(false)
const editorShift = ref(false)
const editorKey = ref('')

function openEditor(commandId: string) {
  const bindings = getEffectiveKeybindings(commandId)
  editorCommandId.value = commandId
  if (bindings.length > 0) {
    const parts = bindings[0]!.key.split('+')
    editorMod.value = parts.includes('Mod')
    editorCtrl.value = parts.includes('Ctrl')
    editorAlt.value = parts.includes('Alt')
    editorShift.value = parts.includes('Shift')
    editorKey.value = parts.filter(p => !['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'].includes(p)).join('+')
  }
  else {
    editorMod.value = false
    editorCtrl.value = false
    editorAlt.value = false
    editorShift.value = false
    editorKey.value = ''
  }
  editorOpen.value = true
}

const editorComposedKey = computed(() => {
  const parts: string[] = []
  if (editorMod.value)
    parts.push('Mod')
  if (editorCtrl.value)
    parts.push('Ctrl')
  if (editorAlt.value)
    parts.push('Alt')
  if (editorShift.value)
    parts.push('Shift')
  if (editorKey.value)
    parts.push(editorKey.value)
  return parts.join('+')
})

const editorWarnings = computed<string[]>(() => {
  const warnings: string[] = []
  const key = editorComposedKey.value
  if (!key)
    return warnings

  const hasModifier = editorMod.value || editorCtrl.value || editorAlt.value
  if (!hasModifier && editorKey.value) {
    warnings.push(t('shortcuts.warnSingleKey'))
  }

  if (!hasModifier && editorShift.value && editorKey.value.length === 1) {
    warnings.push(t('shortcuts.warnShiftLetter'))
  }

  const browserDescription = KNOWN_BROWSER_SHORTCUTS[key]
  if (browserDescription) {
    warnings.push(t('shortcuts.warnBrowser', {
      description: browserDescription,
      keys: formatKeybinding(key).join('+'),
    }))
  }

  // Hidden commands can share the same mode again after the user switches modes.
  if (editorCommandId.value) {
    const conflict = findKeybindingConflict(commandsCtx.commands, editorCommandId.value, key, getEffectiveKeybindings)
    if (conflict)
      warnings.push(t('shortcuts.warnCommand', { title: conflict.title }))
  }

  return warnings
})

const editorCanSave = computed(() => {
  return editorKey.value.length > 0
})

function onEditorKeyDown(e: KeyboardEvent) {
  e.preventDefault()
  e.stopPropagation()

  if (['Control', 'Meta', 'Alt', 'Shift'].includes(e.key))
    return

  editorMod.value = isMac ? e.metaKey : e.ctrlKey
  if (isMac && e.ctrlKey)
    editorCtrl.value = true
  editorAlt.value = e.altKey
  editorShift.value = e.shiftKey

  let key = e.key
  if (key.length === 1)
    key = key.toUpperCase()
  editorKey.value = key
}

function saveEditor() {
  if (!editorCommandId.value || !editorCanSave.value)
    return
  const override = [
    { key: editorComposedKey.value },
  ]
  if (isKeybindingOverrideDifferentFromDefault(override, getDefaultKeybindings(editorCommandId.value))) {
    commandsCtx.settings.mutate((state) => {
      state.commandShortcuts[editorCommandId.value!] = override
    })
  }
  else {
    commandsCtx.settings.mutate((state) => {
      delete state.commandShortcuts[editorCommandId.value!]
    })
  }
  editorOpen.value = false
  editorCommandId.value = null
}

const modifierToggleClass = 'px-3 py-1.5 rounded-md text-xs font-mono border border-base op50 hover:op80 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[pressed]:bg-primary/15 data-[pressed]:border-primary/30 data-[pressed]:text-primary data-[pressed]:op100'
const kbdClass = 'text-micro color-muted leading-none font-mono px-1 border border-base rounded bg-sunken inline-flex h-5 min-w-5 items-center justify-center'
</script>

<template>
  <p class="text-sm op50 mb-4">
    {{ t('shortcuts.intro') }}
  </p>

  <div class="mb-3">
    <Input
      v-model="shortcutSearch"
      type="search"
      :aria-label="t('shortcuts.search')"
      :placeholder="t('shortcuts.search')"
      class="w-full bg-gray/10 rounded-lg px-3 py-2 text-sm color-base outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
    />
  </div>

  <div class="border border-base rounded-lg overflow-hidden">
    <div
      v-for="row of filteredShortcutRows"
      :key="row.command.id"
      class="flex items-center gap-3 px-4 py-2.5 hover:bg-gray/5 transition-colors border-b border-base last:border-b-0"
    >
      <DockIcon
        v-if="row.command.icon"
        :icon="row.command.icon"
        class="w-4 h-4 shrink-0 op60"
        :style="rowIndentStyle(row)"
      />
      <div v-else :style="rowIndentStyle(row)" class="w-4 h-4 shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="truncate text-sm">{{ row.command.title }}</span>
          <span
            v-if="row.command.source === 'server'"
            class="text-[10px] px-1.5 py-0.5 rounded bg-blue/10 text-blue shrink-0"
          >{{ t('palette.server') }}</span>
        </div>
        <div v-if="row.command.description" class="text-xs op40 truncate mt-0.5">
          {{ row.command.description }}
        </div>
      </div>

      <div v-if="isExecutable(row.command)" class="flex items-center gap-1.5 shrink-0">
        <template v-if="getEffectiveKeybindings(row.command.id).length > 0">
          <Button
            v-for="(kb, ki) of getEffectiveKeybindings(row.command.id)"
            :key="ki"
            class="flex items-center gap-0.5 hover:bg-gray/10 rounded px-1 py-0.5 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
            :title="t('shortcuts.edit')"
            :aria-label="`${t('shortcuts.edit')}: ${row.command.title}`"
            @click="openEditor(row.command.id)"
          >
            <span class="inline-flex gap-0.5 items-center">
              <kbd
                v-for="(token, ti) in formatKeybinding(kb.key)"
                :key="ti"
                :class="kbdClass"
              >{{ token }}</kbd>
            </span>
          </Button>
        </template>
        <Button
          v-else
          class="text-xs op30 hover:op60 px-2 py-1 rounded hover:bg-gray/10 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          :aria-label="`${t('shortcuts.add')}: ${row.command.title}`"
          @click="openEditor(row.command.id)"
        >
          {{ t('shortcuts.add') }}
        </Button>

        <Button
          v-if="getEffectiveKeybindings(row.command.id).length > 0"
          class="w-5 h-5 flex items-center justify-center rounded hover:bg-gray/20 transition-colors op30 hover:op70 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          :title="t('shortcuts.clear')"
          :aria-label="`${t('shortcuts.clear')}: ${row.command.title}`"
          @click="clearShortcut(row.command.id)"
        >
          <span class="i-ph-x text-xs" aria-hidden="true" />
        </Button>

        <Button
          v-if="isOverridden(row.command.id)"
          class="w-5 h-5 flex items-center justify-center rounded hover:bg-gray/20 transition-colors op30 hover:op70 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          :title="t('shortcuts.resetDefault')"
          :aria-label="`${t('shortcuts.resetDefault')}: ${row.command.title}`"
          @click="resetShortcut(row.command.id)"
        >
          <span class="i-ph-arrow-counter-clockwise text-xs" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <div
      v-if="filteredShortcutRows.length === 0"
      class="py-6 text-center text-sm op40"
    >
      {{ t('shortcuts.empty') }}
    </div>
  </div>

  <Dialog
    v-model:open="editorOpen"
    modal="trap-focus"
    @open-change="open => !open && (editorCommandId = null)"
  >
    <DialogBackdrop class="fixed inset-0 z-command-palette bg-black/30 backdrop-blur-1 transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
    <DialogContent class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-command-palette bg-base color-base border border-base rounded-lg shadow-xl w-96 max-w-[calc(100vw-2rem)] p-5 outline-none transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95">
      <DialogTitle class="text-sm font-medium mb-4">
        {{ t('shortcuts.editTitle') }}
      </DialogTitle>

      <div class="mb-4">
        <label class="text-xs op50 mb-1.5 block">{{ t('shortcuts.editHint') }}</label>
        <Input
          :value="editorComposedKey ? formatKeybinding(editorComposedKey).join(' + ') : ''"
          :aria-label="t('shortcuts.editHint')"
          :placeholder="t('shortcuts.pressKeys')"
          read-only
          class="shortcut-key-input w-full bg-gray/10 border border-base rounded-lg px-3 py-2.5 text-center text-sm font-mono color-base outline-none focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary-500/40"
          @keydown="onEditorKeyDown"
        />
      </div>

      <div class="flex items-center gap-2 mb-4">
        <Toggle v-model:pressed="editorMod" :class="modifierToggleClass">
          {{ isMac ? '\u2318 Cmd' : 'Ctrl' }}
        </Toggle>
        <Toggle v-if="isMac" v-model:pressed="editorCtrl" :class="modifierToggleClass">
          ⌃ Ctrl
        </Toggle>
        <Toggle v-model:pressed="editorAlt" :class="modifierToggleClass">
          {{ isMac ? '\u2325 Alt' : 'Alt' }}
        </Toggle>
        <Toggle v-model:pressed="editorShift" :class="modifierToggleClass">
          {{ isMac ? '\u21E7 Shift' : 'Shift' }}
        </Toggle>
      </div>

      <div v-if="editorWarnings.length > 0" class="mb-4 flex flex-col gap-1.5">
        <div
          v-for="(warning, wi) of editorWarnings"
          :key="wi"
          class="flex items-center gap-1.5 text-xs text-amber"
        >
          <span class="i-ph-warning-duotone w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {{ warning }}
        </div>
      </div>

      <div class="flex items-center justify-end gap-2">
        <DialogClose class="px-3 py-1.5 rounded text-xs op60 hover:op100 hover:bg-gray/10 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40">
          {{ t('common.cancel') }}
        </DialogClose>
        <Button
          class="px-3 py-1.5 rounded text-xs transition-colors bg-primary/15 text-primary hover:bg-primary/25 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[disabled]:op30 data-[disabled]:cursor-not-allowed data-[disabled]:pointer-events-none"
          :disabled="!editorCanSave"
          @click="saveEditor"
        >
          {{ t('common.ok') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
