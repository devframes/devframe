<script setup lang="ts">
import type { DocksContext } from '@devframes/hub/client'
import { DEFAULT_STATE_USER_SETTINGS } from '@devframes/hub/constants'
import { Button } from '@ui-sdk/vue/button'
import { Switch, SwitchThumb } from '@ui-sdk/vue/switch'
import { onMounted, ref } from 'vue'
import { t } from '../../i18n'
import { useBranding } from '../../state/branding'
import { useConfirm } from '../../state/confirm'
import { useSettings } from '../../state/settings-defaults'

const props = defineProps<{
  context: DocksContext
}>()

const settings = useSettings(props.context)
const settingsStore = props.context.docks.settings
const branding = useBranding()
const confirm = useConfirm()

/**
 * Namespaces whose global settings file predates the project/global split.
 * Non-empty on a machine that ran an earlier version; empty once dismissed.
 */
const legacySettings = ref<string[]>([])

onMounted(async () => {
  // Optional: a server without the built-in notice RPCs answers `undefined`,
  // and the card stays hidden.
  const notice = await props.context.rpc.callOptional('devframe:settings:legacy-notice')
  legacySettings.value = notice?.namespaces ?? []
})

async function dismissLegacySettings() {
  legacySettings.value = []
  await props.context.rpc.callOptional('devframe:settings:legacy-notice-dismiss')
}

async function resetAllSettings() {
  if (await confirm({
    title: t('advanced.resetAll'),
    message: t('advanced.resetAllConfirm'),
  })) {
    settingsStore.mutate(() => {
      return DEFAULT_STATE_USER_SETTINGS()
    })
  }
}

async function resetShortcuts() {
  if (await confirm({
    title: t('advanced.resetShortcuts'),
    message: t('advanced.resetShortcutsConfirm'),
  })) {
    settingsStore.mutate((state) => {
      state.commandShortcuts = {}
    })
  }
}

async function resetDocks() {
  if (await confirm({
    title: t('advanced.resetDocks'),
    message: t('advanced.resetDocksConfirm'),
  })) {
    settingsStore.mutate((state) => {
      const defaults = DEFAULT_STATE_USER_SETTINGS()
      state.docksHidden = defaults.docksHidden
      state.docksCategoriesHidden = defaults.docksCategoriesHidden
      state.docksCustomOrder = defaults.docksCustomOrder
      state.docksPinned = defaults.docksPinned
    })
  }
}

async function deauthorize() {
  if (await confirm({
    title: t('advanced.revoke'),
    message: t('advanced.revokeConfirm', { productName: branding.value.productName }),
  })) {
    // Revokes this session's bearer token server-side; the server then
    // broadcasts `devframe:auth:revoked`, dropping this (and any sibling)
    // client back to untrusted.
    await props.context.rpc.call('devframe:auth:revoke')
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <!-- One-time notice: project and global settings used to share one file -->
    <div
      v-if="legacySettings.length"
      class="flex items-start gap-3 p-4 rounded-lg border border-base bg-secondary"
    >
      <div class="i-ph-info-duotone w-4 h-4 shrink-0 mt-0.5 op60" />
      <div class="flex flex-col gap-0.5 flex-1">
        <div class="text-sm">
          {{ t('advanced.legacySettings') }}
        </div>
        <div class="text-xs op50">
          {{ t('advanced.legacySettingsHint') }}
        </div>
      </div>
      <Button
        class="px-3 py-1.5 rounded bg-active hover:bg-secondary transition-colors text-xs shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        @click="dismissLegacySettings"
      >
        {{ t('advanced.legacySettingsDismiss') }}
      </Button>
    </div>

    <!-- Show Devframe Inspector toggle -->
    <label class="flex items-center gap-3 cursor-pointer group">
      <Switch
        :checked="settings.showDevframeInspector"
        class="w-10 h-6 rounded-full bg-gray/30 data-[checked]:bg-primary transition-colors relative shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        @checked-change="value => settingsStore.mutate((s) => { s.showDevframeInspector = value })"
      >
        <SwitchThumb class="block absolute top-1 left-0 w-4 h-4 rounded-full bg-white shadow transition-transform translate-x-1 data-[checked]:translate-x-5" />
      </Switch>
      <div class="flex flex-col">
        <span class="text-sm">{{ t('advanced.inspector') }}</span>
        <span class="text-xs op50">{{ t('advanced.inspectorHint') }}</span>
      </div>
    </label>

    <div class="border-t border-base" />

    <div class="flex items-start gap-4">
      <div class="flex-1">
        <div class="text-sm">
          {{ t('advanced.resetShortcuts') }}
        </div>
        <div class="text-xs op50 mt-0.5">
          {{ t('advanced.resetShortcutsHint') }}
        </div>
      </div>
      <Button
        :data-agent-confirm="t('advanced.resetShortcutsConfirm')"
        class="px-4 py-2 rounded bg-orange/10 text-orange hover:bg-orange/20 transition-colors flex items-center gap-2 text-sm shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        @click="resetShortcuts"
      >
        <span class="i-ph-keyboard-duotone w-4 h-4" aria-hidden="true" />
        {{ t('advanced.resetShortcutsAction') }}
      </Button>
    </div>

    <div class="flex items-start gap-4">
      <div class="flex-1">
        <div class="text-sm">
          {{ t('advanced.resetDocks') }}
        </div>
        <div class="text-xs op50 mt-0.5">
          {{ t('advanced.resetDocksHint') }}
        </div>
      </div>
      <Button
        :data-agent-confirm="t('advanced.resetDocksConfirm')"
        class="px-4 py-2 rounded bg-orange/10 text-orange hover:bg-orange/20 transition-colors flex items-center gap-2 text-sm shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        @click="resetDocks"
      >
        <span class="i-ph-layout-duotone w-4 h-4" aria-hidden="true" />
        {{ t('advanced.resetDocksAction') }}
      </Button>
    </div>

    <div class="border-t border-base pt-6">
      <div class="flex items-start gap-4">
        <div class="flex-1">
          <div class="text-sm">
            {{ t('advanced.resetAll') }}
          </div>
          <div class="text-xs op50 mt-0.5">
            {{ t('advanced.resetAllHint') }}
          </div>
        </div>
        <Button
          :data-agent-confirm="t('advanced.resetAllConfirm')"
          class="px-4 py-2 rounded bg-red/10 text-red hover:bg-red/20 transition-colors flex items-center gap-2 text-sm shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          @click="resetAllSettings"
        >
          <span class="i-ph-arrow-counter-clockwise w-4 h-4" aria-hidden="true" />
          {{ t('advanced.resetAllAction') }}
        </Button>
      </div>
    </div>

    <div class="border-t border-base pt-6">
      <div class="flex items-start gap-4">
        <div class="flex-1">
          <div class="text-sm">
            {{ t('advanced.revoke') }}
          </div>
          <div class="text-xs op50 mt-0.5">
            {{ t('advanced.revokeHint') }}
          </div>
        </div>
        <Button
          :data-agent-confirm="t('advanced.revokeConfirm', { productName: branding.productName })"
          class="px-4 py-2 rounded bg-red/10 text-red hover:bg-red/20 transition-colors flex items-center gap-2 text-sm shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          @click="deauthorize"
        >
          <span class="i-ph-sign-out-duotone w-4 h-4" aria-hidden="true" />
          {{ t('advanced.revokeAction') }}
        </Button>
      </div>
    </div>
  </div>
</template>
