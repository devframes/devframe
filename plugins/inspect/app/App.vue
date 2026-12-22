<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Tabs, TabsList, TabsPanel, TabsTab, TabsTabIcon } from '@ui-sdk/vue/tabs'
import { Toolbar, ToolbarButton } from '@ui-sdk/vue/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, onMounted, ref } from 'vue'
import {
  button,
  connectionBody,
  connectionDetail,
  connectionGlyph,
  connectionIndicator,
  connectionPanel,
  connectionState,
  connectionTitle,
  iconButton,
  nav,
  navBrand,
  tab as tabClass,
  tabsList,
  tooltip,
} from '../../../design/design'
import AgentSmart from './components/AgentSmart.vue'
import ClientSmart from './components/ClientSmart.vue'
import CommandsSmart from './components/CommandsSmart.vue'
import FunctionsSmart from './components/FunctionsSmart.vue'
import HistorySmart from './components/HistorySmart.vue'
import InstancesSmart from './components/InstancesSmart.vue'
import StateSmart from './components/StateSmart.vue'
import { useRefresh } from './composables/refresh'
import { connect, connection, isStatic } from './composables/rpc'

type Tab = 'functions' | 'client' | 'state' | 'agent' | 'commands' | 'history' | 'instances'

const tab = ref<Tab>('functions')
const { refresh, loading } = useRefresh()

const conn = computed(() => connectionIndicator(connection.status))
const connState = computed(() => connectionState(connection.status))

const allTabs: { value: Tab, label: string, icon: string }[] = [
  { value: 'functions', label: 'Functions', icon: 'i-ph-function-duotone' },
  { value: 'client', label: 'Client', icon: 'i-ph-browser-duotone' },
  { value: 'state', label: 'State', icon: 'i-ph-database-duotone' },
  { value: 'agent', label: 'Agent', icon: 'i-ph-robot-duotone' },
  { value: 'commands', label: 'Commands', icon: 'i-ph-terminal-window-duotone' },
  { value: 'history', label: 'History', icon: 'i-ph-clock-counter-clockwise-duotone' },
  { value: 'instances', label: 'Instances', icon: 'i-ph-broadcast-duotone' },
]

const tabs = computed(() => isStatic()
  ? allTabs.filter(t => t.value !== 'instances')
  : allTabs)

onMounted(connect)

function reload(): void {
  location.reload()
}
</script>

<template>
  <Tabs
    :value="tab"
    class="app"
    @value-change="(value) => value && (tab = value as Tab)"
  >
    <header :class="nav('gap-3')">
      <div :class="navBrand()">
        <span class="i-ph-magnifying-glass-duotone text-base color-active" aria-hidden="true" />
        <span>Devframe Inspector</span>
      </div>

      <TabsList aria-label="Inspector views" :class="tabsList('min-w-0 overflow-x-auto')">
        <TabsTab
          v-for="item in tabs"
          :key="item.value"
          :value="item.value"
          :class="tabClass()"
        >
          <TabsTabIcon>
            <span :class="item.icon" aria-hidden="true" />
          </TabsTabIcon>
          <span>{{ item.label }}</span>
        </TabsTab>
      </TabsList>

      <div class="flex-1 min-w-0" />

      <Toolbar aria-label="Inspector actions" class="flex items-center gap-2 shrink-0">
        <span v-if="conn" :class="conn.class">
          <span :class="conn.dot" />
          {{ conn.label }}
        </span>

        <Tooltip>
          <TooltipTrigger>
            <template #render="{ props: triggerProps }">
              <ToolbarButton
                v-bind="triggerProps"
                aria-label="Refresh"
                :class="iconButton({ size: 'sm' })"
                :disabled="loading || !connection.connected"
                @click="refresh"
              >
                <span :class="loading ? 'i-ph-arrows-clockwise animate-spin' : 'i-ph-arrows-clockwise'" aria-hidden="true" />
              </ToolbarButton>
            </template>
          </TooltipTrigger>
          <TooltipContent :class="tooltip()">
            {{ loading ? 'Refreshing…' : 'Refresh' }}
          </TooltipContent>
        </Tooltip>
      </Toolbar>
    </header>

    <main class="app-body">
      <div v-if="connState" :class="connectionPanel('h-full')">
        <span :class="[connState.icon, connectionGlyph(connState.spin)]" />
        <div class="flex flex-col gap-1">
          <p :class="connectionTitle()">
            {{ connState.title }}
          </p>
          <p :class="connectionBody()">
            {{ connState.body }}
          </p>
          <p v-if="connection.error && connection.status === 'error'" :class="connectionDetail()">
            {{ connection.error }}
          </p>
        </div>
        <Button v-if="connState.reloadable" :class="button({ variant: 'primary', size: 'sm' })" @click="reload">
          <span class="i-ph-arrow-clockwise" aria-hidden="true" />
          <span>Reload</span>
        </Button>
      </div>
      <template v-else>
        <TabsPanel value="functions" class="h-full">
          <FunctionsSmart />
        </TabsPanel>
        <TabsPanel value="client" class="h-full">
          <ClientSmart />
        </TabsPanel>
        <TabsPanel value="state" class="h-full">
          <StateSmart />
        </TabsPanel>
        <TabsPanel value="agent" class="h-full">
          <AgentSmart />
        </TabsPanel>
        <TabsPanel value="commands" class="h-full">
          <CommandsSmart />
        </TabsPanel>
        <TabsPanel value="history" class="h-full">
          <HistorySmart />
        </TabsPanel>
        <TabsPanel v-if="!isStatic()" value="instances" class="h-full">
          <InstancesSmart />
        </TabsPanel>
      </template>
    </main>
  </Tabs>
</template>
