<script setup lang="ts">
import type { DevframeViewBuiltin } from '@devframes/hub'
import type { DocksContext } from '@devframes/hub/client'
import { Tabs, TabsList, TabsPanel, TabsTab, TabsTabIcon } from '@ui-sdk/vue/tabs'
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import SettingsAdvanced from './SettingsAdvanced.vue'
import SettingsAppearance from './SettingsAppearance.vue'
import SettingsDocks from './SettingsDocks.vue'
import SettingsShortcuts from './SettingsShortcuts.vue'

defineProps<{
  context: DocksContext
  entry: DevframeViewBuiltin
}>()

const tabs = computed(() => [
  {
    id: 'appearance',
    label: t('settings.appearance'),
    icon: 'i-ph-paint-brush-duotone',
  },
  {
    id: 'docks',
    label: t('settings.docks'),
    icon: 'i-ph-layout-duotone',
  },
  {
    id: 'shortcuts',
    label: t('settings.shortcuts'),
    icon: 'i-ph-keyboard-duotone',
  },
  {
    id: 'advanced',
    label: t('settings.advanced'),
    icon: 'i-ph-wrench-duotone',
  },
] as const)

type TabId = (typeof tabs)['value'][number]['id']
const activeTab = ref<TabId>('appearance')

function onTabChange(value: string | null) {
  if (value)
    activeTab.value = value as TabId
}
</script>

<template>
  <Tabs
    :value="activeTab"
    class="h-full w-full overflow-hidden flex flex-col"
    @value-change="onTabChange"
  >
    <TabsList
      :aria-label="t('dock.settings')"
      class="flex items-center border-b border-base px-6 shrink-0"
    >
      <TabsTab
        v-for="tab of tabs"
        :key="tab.id"
        :value="tab.id"
        class="flex items-center gap-1.5 px-4 py-3 text-sm transition-colors relative cursor-pointer outline-none op50 hover:op80 focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[selected]:op100 data-[selected]:text-primary"
      >
        <TabsTabIcon :class="tab.icon" class="w-4 h-4" />
        {{ tab.label }}
        <span
          v-if="activeTab === tab.id"
          aria-hidden="true"
          class="absolute bottom-0 left-2 right-2 h-0.5 bg-primary rounded-full"
        />
      </TabsTab>
    </TabsList>

    <div class="flex-1 overflow-auto p8" style="scrollbar-gutter: stable;">
      <div class="max-w-200 mx-auto">
        <TabsPanel value="appearance" class="outline-none">
          <SettingsAppearance :context="context" />
        </TabsPanel>
        <TabsPanel value="docks" class="outline-none">
          <SettingsDocks :context="context" />
        </TabsPanel>
        <TabsPanel value="shortcuts" class="outline-none">
          <SettingsShortcuts :context="context" />
        </TabsPanel>
        <TabsPanel value="advanced" class="outline-none">
          <SettingsAdvanced :context="context" />
        </TabsPanel>
      </div>
    </div>
  </Tabs>
</template>
