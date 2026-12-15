<script setup lang="ts">
import type { DevframeConnectionStatus } from '../connect'
import { Button } from '@ui-sdk/vue/button'
import { computed } from 'vue'
import { button, connectionBody, connectionDetail, connectionGlyph, connectionPanel, connectionTitle } from '../../../../design/design'

const props = defineProps<{
  status: DevframeConnectionStatus
  error?: string | null
}>()

interface Copy { icon: string, title: string, body: string }

const COPY: Record<Exclude<DevframeConnectionStatus, 'connected'>, Copy> = {
  connecting: {
    icon: 'i-ph-plugs-connected-duotone',
    title: 'Connecting…',
    body: 'Establishing a connection to the devframe server.',
  },
  disconnected: {
    icon: 'i-ph-plugs-duotone',
    title: 'Disconnected',
    body: 'Lost the connection to the devframe server. Reload once it is back up.',
  },
  unauthorized: {
    icon: 'i-ph-lock-key-duotone',
    title: 'Not authorized',
    body: 'Reopen the link printed by your dev server, then reload.',
  },
  error: {
    icon: 'i-ph-warning-octagon-duotone',
    title: 'Connection failed',
    body: 'Could not reach the devframe server.',
  },
}

const copy = computed(() => COPY[props.status as Exclude<DevframeConnectionStatus, 'connected'>])
</script>

<template>
  <div
    v-if="status !== 'connected' && copy"
    :class="connectionPanel('absolute inset-0 z-nav color-base font-sans')"
  >
    <div :class="[copy.icon, connectionGlyph(status === 'connecting')]" aria-hidden="true" />
    <div class="flex flex-col gap-1">
      <p :class="connectionTitle()">
        {{ copy.title }}
      </p>
      <p :class="connectionBody()">
        {{ copy.body }}
      </p>
      <code v-if="error && status === 'error'" :class="connectionDetail()">
        {{ error }}
      </code>
    </div>
    <Button v-if="status !== 'connecting'" :class="button({ variant: 'primary', size: 'sm' })" @click="() => location.reload()">
      Reload
    </Button>
  </div>
</template>
