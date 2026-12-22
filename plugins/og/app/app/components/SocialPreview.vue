<script setup lang="ts">
import type { OgSnapshot } from '../connect'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/vue/tabs'
import { computed, shallowRef } from 'vue'
import { tab, tabsList } from '../../../../../design/design'
import { toSocialCard } from '../utils/metadata'
import FacebookPreview from './previews/FacebookPreview.vue'
import LinkedinPreview from './previews/LinkedinPreview.vue'
import TelegramPreview from './previews/TelegramPreview.vue'
import TwitterPreview from './previews/TwitterPreview.vue'

const props = defineProps<{
  snapshot: OgSnapshot
}>()

type Network = 'facebook' | 'linkedin' | 'telegram' | 'twitter'

const network = shallowRef<Network>('twitter')
const card = computed(() => toSocialCard(props.snapshot, network.value === 'twitter'))
const tabs: { value: Network, label: string }[] = [
  { value: 'twitter', label: 'Twitter' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'telegram', label: 'Telegram' },
]
</script>

<template>
  <Tabs v-model="network" class="h-full min-h-100 flex flex-col border border-base rounded-lg overflow-hidden bg-base">
    <header class="flex flex-wrap items-center gap-2 border-b border-base bg-secondary px3 py2">
      <span class="i-ph-share-network-duotone color-active" aria-hidden="true" />
      <h2 class="m0 text-sm font-semibold">
        Social preview
      </h2>
      <TabsList aria-label="Social network" :class="tabsList('ml-auto')">
        <TabsTab v-for="item in tabs" :key="item.value" :value="item.value" :class="tab()">
          {{ item.label }}
        </TabsTab>
      </TabsList>
    </header>
    <TabsPanel value="twitter" class="preview-grid flex flex-1 items-center justify-center overflow-auto p5">
      <TwitterPreview :card="card" />
    </TabsPanel>
    <TabsPanel value="facebook" class="preview-grid flex flex-1 items-center justify-center overflow-auto p5">
      <FacebookPreview :card="card" />
    </TabsPanel>
    <TabsPanel value="linkedin" class="preview-grid flex flex-1 items-center justify-center overflow-auto p5">
      <LinkedinPreview :card="card" />
    </TabsPanel>
    <TabsPanel value="telegram" class="preview-grid flex flex-1 items-center justify-center overflow-auto p5">
      <TelegramPreview :card="card" />
    </TabsPanel>
  </Tabs>
</template>
