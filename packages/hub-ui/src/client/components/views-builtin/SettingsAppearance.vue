<script setup lang="ts">
import type { DocksContext } from '@devframes/hub/client'
import type { ChangeDetails } from '@ui-sdk/core'
import type { SegmentedControlValueChangeReason } from '@ui-sdk/vue/segmented-control'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/vue/segmented-control'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/vue/select'
import { Switch, SwitchThumb } from '@ui-sdk/vue/switch'
import { computed } from 'vue'
import { HUB_UI_LOCALES } from '../../../locales'
import { localePreference, matchLocale, setLocalePreference, t } from '../../i18n'
import { useBranding } from '../../state/branding'
import { colorSchemePreference, setColorSchemePreference } from '../../state/color-mode'
import { isDockPopupSupported, requestDockPopupOpen, useIsDockPopupOpen } from '../../state/popup'
import { useSettings } from '../../state/settings-defaults'

const props = defineProps<{
  context: DocksContext
}>()

const settings = useSettings(props.context)
const settingsStore = props.context.docks.settings
const branding = useBranding()
const panelStore = props.context.panel.store
const isEmbedded = props.context.clientType === 'embedded'
const isDockPopupOpen = useIsDockPopupOpen()

const dockModeOptions = computed(() => {
  const options = [
    {
      value: 'float',
      label: t('appearance.dockFloat'),
      icon: 'i-ph-cards-three-duotone',
    },
    {
      value: 'edge',
      label: t('appearance.dockEdge'),
      icon: 'i-ph-square-half-bottom-duotone',
    },
  ]
  if (isDockPopupSupported()) {
    options.push({
      value: 'popup',
      label: t('appearance.dockPopup'),
      icon: 'i-ph-arrow-square-out-duotone',
    })
  }
  return options
})

const currentDockMode = computed(() => panelStore.mode)

const colorModeOptions = computed(() => [
  {
    value: 'auto',
    label: t('appearance.colorAuto'),
    icon: 'i-ph-laptop-duotone',
  },
  {
    value: 'light',
    label: t('appearance.colorLight'),
    icon: 'i-ph-sun-duotone',
  },
  {
    value: 'dark',
    label: t('appearance.colorDark'),
    icon: 'i-ph-moon-duotone',
  },
] as const)

// Language names stay in their own language so a visitor stranded in the
// wrong locale can still find theirs.
const localeOptions = computed(() => [
  {
    value: 'auto',
    label: t('appearance.languageAuto'),
  },
  ...Object.entries(HUB_UI_LOCALES).map(([value, label]) => ({ value, label })),
])

// `0` turns the recent slots off; the upper bound keeps the bar short.
const recentLimitOptions = computed(() => [
  {
    value: '0',
    label: t('appearance.recentDocksOff'),
  },
  ...[1, 2, 3, 4, 5].map(count => ({
    value: String(count),
    label: String(count),
  })),
])

function onRecentLimitChange(value: string | null): void {
  if (value == null)
    return
  const limit = Number(value)
  if (Number.isInteger(limit) && limit >= 0)
    settingsStore.mutate((s) => { s.docksRecentLimit = limit })
}

function onLocaleChange(value: string | null): void {
  setLocalePreference(matchLocale(value ?? undefined) ?? 'auto')
}

function onColorModeChange(value: string | null): void {
  if (value === 'auto' || value === 'light' || value === 'dark')
    setColorSchemePreference(value)
}

function onDockModeChange(
  mode: string | null,
  details: ChangeDetails<SegmentedControlValueChangeReason>,
): void {
  if (!mode)
    return
  if (mode === 'popup') {
    // Detaching into a popup does not change the persisted dock mode.
    details.cancel()
    requestDockPopupOpen(props.context)
  }
  else {
    panelStore.mode = mode as 'float' | 'edge'
  }
}

const selectTriggerClass = 'inline-flex items-center justify-between gap-2 min-w-36 w-fit px-2.5 py-1.5 rounded-md border border-base bg-base color-base text-sm cursor-pointer outline-none transition hover:bg-hover focus-visible:border-active focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[open]:border-active'
const selectContentClass = 'z-dropdown min-w-[var(--select-trigger-width)] max-h-[min(18rem,var(--select-available-height,18rem))] overflow-y-auto rounded-lg border border-base bg-base p-1 text-sm color-base shadow-lg outline-none transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95'
const selectItemClass = 'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm color-base cursor-pointer select-none outline-none transition data-[highlighted]:bg-active data-[selected]:color-active data-[selected]:font-medium data-[disabled]:pointer-events-none data-[disabled]:op40'
const segmentedItemClass = 'flex items-center gap-1.5 px3 py1.5 rounded-md text-sm cursor-pointer select-none outline-none transition-all op60 hover:op100 hover:bg-gray/10 focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[checked]:op100 data-[checked]:bg-base data-[checked]:shadow data-[checked]:text-primary data-[checked]:font-medium'
const switchClass = 'w-10 h-6 rounded-full bg-gray/30 data-[checked]:bg-primary transition-colors relative shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40'
const switchThumbClass = 'block absolute top-1 left-0 w-4 h-4 rounded-full bg-white shadow transition-transform translate-x-1 data-[checked]:translate-x-5'
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-col gap-2">
      <Select
        :items="localeOptions"
        :value="localePreference"
        @value-change="onLocaleChange"
      >
        <div class="flex flex-col">
          <SelectLabel class="text-sm">
            {{ t('appearance.language') }}
          </SelectLabel>
          <span class="text-xs op50">{{ t('appearance.languageHint', { productName: branding.productName }) }}</span>
        </div>
        <SelectTrigger :class="selectTriggerClass">
          <SelectValue />
          <span class="i-ph-caret-down w-3.5 h-3.5 op60 shrink-0" aria-hidden="true" />
        </SelectTrigger>
        <SelectContent :class="selectContentClass">
          <SelectItem
            v-for="option of localeOptions"
            :key="option.value"
            :value="option.value"
            :class="selectItemClass"
          >
            <span>{{ option.label }}</span>
            <SelectItemIndicator class="i-ph-check w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <div class="flex flex-col gap-2">
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.colorMode') }}</span>
        <span class="text-xs op50">{{ t('appearance.colorModeHint', { productName: branding.productName }) }}</span>
      </div>
      <SegmentedControl
        :value="colorSchemePreference"
        :aria-label="t('appearance.colorMode')"
        class="inline-flex items-center gap-1 bg-gray/10 rounded-lg p1 w-fit"
        @value-change="onColorModeChange"
      >
        <SegmentedControlItem
          v-for="option of colorModeOptions"
          :key="option.value"
          :value="option.value"
          :class="segmentedItemClass"
        >
          <span :class="option.icon" class="w-4 h-4" aria-hidden="true" />
          {{ option.label }}
        </SegmentedControlItem>
      </SegmentedControl>
    </div>

    <div v-if="isEmbedded && !isDockPopupOpen" class="flex flex-col gap-2">
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.dockMode') }}</span>
        <span class="text-xs op50">{{ t('appearance.dockModeHint', { productName: branding.productName }) }}</span>
      </div>
      <SegmentedControl
        :value="currentDockMode"
        :aria-label="t('appearance.dockMode')"
        class="inline-flex items-center gap-1 bg-gray/10 rounded-lg p1 w-fit"
        @value-change="onDockModeChange"
      >
        <SegmentedControlItem
          v-for="option of dockModeOptions"
          :key="option.value"
          :value="option.value"
          :class="segmentedItemClass"
        >
          <span :class="option.icon" class="w-4 h-4" aria-hidden="true" />
          {{ option.label }}
        </SegmentedControlItem>
      </SegmentedControl>
    </div>

    <div class="flex flex-col gap-2">
      <Select
        :items="recentLimitOptions"
        :value="String(settings.docksRecentLimit)"
        @value-change="onRecentLimitChange"
      >
        <div class="flex flex-col">
          <SelectLabel class="text-sm">
            {{ t('appearance.recentDocks') }}
          </SelectLabel>
          <span class="text-xs op50">{{ t('appearance.recentDocksHint') }}</span>
        </div>
        <SelectTrigger :class="selectTriggerClass">
          <SelectValue />
          <span class="i-ph-caret-down w-3.5 h-3.5 op60 shrink-0" aria-hidden="true" />
        </SelectTrigger>
        <SelectContent :class="selectContentClass">
          <SelectItem
            v-for="option of recentLimitOptions"
            :key="option.value"
            :value="option.value"
            :class="selectItemClass"
          >
            <span>{{ option.label }}</span>
            <SelectItemIndicator class="i-ph-check w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <label class="flex items-center gap-3 cursor-pointer group">
      <Switch
        :checked="settings.showIframeAddressBar"
        :class="switchClass"
        @checked-change="value => settingsStore.mutate((s) => { s.showIframeAddressBar = value })"
      >
        <SwitchThumb :class="switchThumbClass" />
      </Switch>
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.addressBar') }}</span>
        <span class="text-xs op50">{{ t('appearance.addressBarHint') }}</span>
      </div>
    </label>

    <label class="flex items-center gap-3 cursor-pointer group">
      <Switch
        :checked="settings.closeOnOutsideClick"
        :class="switchClass"
        @checked-change="value => settingsStore.mutate((s) => { s.closeOnOutsideClick = value })"
      >
        <SwitchThumb :class="switchThumbClass" />
      </Switch>
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.closeOutside') }}</span>
        <span class="text-xs op50">{{ t('appearance.closeOutsideHint', { productName: branding.productName }) }}</span>
      </div>
    </label>

    <label class="flex items-center gap-3 cursor-pointer group">
      <Switch
        :checked="settings.autoCollapseEdgeToolbar"
        :class="switchClass"
        @checked-change="value => settingsStore.mutate((s) => { s.autoCollapseEdgeToolbar = value })"
      >
        <SwitchThumb :class="switchThumbClass" />
      </Switch>
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.autoCollapse') }}</span>
        <span class="text-xs op50">{{ t('appearance.autoCollapseHint') }}</span>
      </div>
    </label>

    <label class="flex items-center gap-3 cursor-pointer group">
      <Switch
        :checked="settings.expandGroupSidebar"
        :class="switchClass"
        @checked-change="value => settingsStore.mutate((s) => { s.expandGroupSidebar = value })"
      >
        <SwitchThumb :class="switchThumbClass" />
      </Switch>
      <div class="flex flex-col">
        <span class="text-sm">{{ t('appearance.expandSidebar') }}</span>
        <span class="text-xs op50">{{ t('appearance.expandSidebarHint') }}</span>
      </div>
    </label>
  </div>
</template>
