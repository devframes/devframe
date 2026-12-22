<script setup lang="ts">
import type { DevframeMessageAction, DevframeMessageEntry } from '@devframes/hub/types'
import type {} from '@devframes/service-open'
import type { DevframeConnectionStatus, DevframeRpcClient } from 'devframe/client'
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
import { Button } from '@ui-sdk/vue/button'
import { Input, InputClear, InputGroup } from '@ui-sdk/vue/input'
import { Toolbar, ToolbarInput } from '@ui-sdk/vue/toolbar'
import { computed, onBeforeUnmount, onMounted, ref, toRaw } from 'vue'
import {
  button,
  connectionBody,
  connectionGlyph,
  connectionIndicator,
  connectionPanel,
  connectionState,
  connectionTitle,
} from '../../../../design/design'
import MessagesView from './components/MessagesView.vue'
import MessageToolbarActions from './components/MessageToolbarActions.vue'
import { useMessageFilters } from './composables/useMessageFilters'
import { useMessages } from './state/messages'

const props = defineProps<{
  rpc: DevframeRpcClient
}>()

const state = useMessages(props.rpc)
const filters = useMessageFilters(() => state.entries)

const status = ref<DevframeConnectionStatus>(props.rpc.status)
const offStatus = props.rpc.events.on('connection:status', (next) => {
  status.value = next
})
onBeforeUnmount(offStatus)

const conn = computed(() => connectionIndicator(status.value))
const connState = computed(() => connectionState(status.value))

function reload(): void {
  location.reload()
}

const openServiceAvailable = ref(props.rpc.services.has('@devframes/service-open'))
onMounted(() => {
  props.rpc.services.state()
    .then((state) => {
      openServiceAvailable.value = props.rpc.services.has('@devframes/service-open')
      state.on('updated', () => (openServiceAvailable.value = props.rpc.services.has('@devframes/service-open')))
    })
    .catch(() => {})
})
const canOpenFile = computed(() => props.rpc.connectionMeta.backend !== 'static' && openServiceAvailable.value)

const canActivate = ref(false)
onMounted(() => {
  props.rpc.sharedState
    .get('devframe:docks', { initialValue: null })
    .then((state: { value: () => unknown, on: (e: string, cb: (v: unknown) => void) => void }) => {
      canActivate.value = state.value() != null
      state.on('updated', v => (canActivate.value = v != null))
    })
    .catch(() => {})
})

async function onActivate(action: DevframeMessageAction): Promise<void> {
  const callOptional = props.rpc.callOptional as (name: string, ...args: unknown[]) => Promise<unknown>
  if (action.kind === 'activate') {
    // Static backends have no server relay; post directly on the hub BroadcastChannel.
    if (props.rpc.connectionMeta.backend === 'static' && typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('devframe:docks:activate')
      channel.postMessage(toRaw(action.activate))
      channel.close()
      return
    }
    await callOptional('hub:docks:activate', action.activate)
    return
  }
  if (action.kind === 'command')
    await callOptional('hub:commands:execute', action.command.id, ...(action.command.params ?? []))
}

async function onDismiss(id: string): Promise<void> {
  await props.rpc.call('devframes:plugin:messages:remove', id)
}

async function onDismissFiltered(): Promise<void> {
  for (const entry of filters.filteredEntries)
    await props.rpc.call('devframes:plugin:messages:remove', entry.id)
}

async function onClear(): Promise<void> {
  await props.rpc.call('devframes:plugin:messages:clear')
}

async function onPersist(id: string): Promise<void> {
  await props.rpc.call('devframes:plugin:messages:update', id, { autoDelete: 0 })
}

async function onOpenFile(entry: DevframeMessageEntry): Promise<void> {
  if (!entry.filePosition)
    return
  const { file, line, column } = entry.filePosition
  const open = props.rpc.services.get('@devframes/service-open')
  await open?.rpc.call('open-in-editor', { path: file, line, column })
}
</script>

<template>
  <div class="h-full w-full grid grid-rows-[max-content_1fr] bg-base color-base font-sans">
    <Toolbar
      aria-label="Messages toolbar"
      class="px-3 py-2 border-b border-base flex gap-3 items-center bg-base sticky top-0 z-nav h-nav"
    >
      <div class="flex items-center gap-1.5 shrink-0 font-semibold text-sm select-none">
        <span class="i-ph-notification-duotone text-base color-active" aria-hidden="true" />
        <span>Messages</span>
      </div>

      <div class="flex-1 min-w-0 flex gap-2 items-center">
        <InputGroup
          v-if="!connState"
          class="inline-flex items-center gap-1.5 rounded border border-base bg-base px-2 py-1 text-xs max-w-64 w-full transition has-[input:focus-visible]:border-active has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-primary-500/40"
        >
          <span class="i-ph:magnifying-glass op-fade shrink-0" aria-hidden="true" />
          <ToolbarInput>
            <template #render="{ props: inputProps }">
              <Input
                v-bind="inputProps"
                v-model="filters.search"
                type="search"
                aria-label="Search messages"
                placeholder="Search messages…"
                class="w-full min-w-0 bg-transparent outline-none color-base placeholder:color-faint"
              />
            </template>
          </ToolbarInput>
          <InputClear
            aria-label="Clear message search"
            class="btn-icon w-auto! h-auto! p-0.5 text-xs op-fade hover:op100 shrink-0"
          >
            <span class="i-ph:x" aria-hidden="true" />
          </InputClear>
        </InputGroup>
        <DisplayBadge v-if="filters.totalCount > 0" :color="false" class="text-xs font-mono">
          <template v-if="filters.filteredCount !== filters.totalCount">
            {{ filters.filteredCount }}/{{ filters.totalCount }}
          </template>
          <template v-else>
            {{ filters.totalCount }}
          </template>
        </DisplayBadge>
      </div>

      <div class="flex gap-1 items-center">
        <MessageToolbarActions
          v-if="!connState"
          :filters
          @dismiss-filtered="onDismissFiltered"
          @clear="onClear"
        />
        <span v-if="conn" :class="conn.class">
          <span :class="conn.dot" />
          {{ conn.label }}
        </span>
      </div>
    </Toolbar>

    <div class="min-h-0">
      <div v-if="connState" :class="connectionPanel('h-full')">
        <span :class="[connState.icon, connectionGlyph(connState.spin)]" aria-hidden="true" />
        <div class="flex flex-col gap-1">
          <p :class="connectionTitle()">
            {{ connState.title }}
          </p>
          <p :class="connectionBody()">
            {{ connState.body }}
          </p>
        </div>
        <Button
          v-if="connState.reloadable"
          :class="button({ variant: 'primary', size: 'sm' })"
          @click="reload"
        >
          <span class="i-ph-arrow-clockwise" aria-hidden="true" />
          <span>Reload</span>
        </Button>
      </div>
      <MessagesView
        v-else
        :filters
        :can-open-file="canOpenFile"
        :can-activate="canActivate"
        @dismiss="onDismiss"
        @persist="onPersist"
        @open-file="onOpenFile"
        @activate="onActivate"
      />
    </div>
  </div>
</template>
