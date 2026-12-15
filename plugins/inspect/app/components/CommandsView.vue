<script setup lang="ts">
import type { DevframeInspectCommandInfo, InvokeResult } from '../connect'
import { Input, InputClear, InputGroup } from '@ui-sdk/vue/input'
import { Toolbar, ToolbarInput } from '@ui-sdk/vue/toolbar'
import { computed, reactive, ref } from 'vue'
import CommandRow from './CommandRow.vue'

const props = defineProps<{
  commands: DevframeInspectCommandInfo[] | null
  isStatic: boolean
  results: Record<string, InvokeResult | { ok: false, error: { name: string, message: string } }>
  pending: Record<string, boolean>
}>()

const emit = defineEmits<{
  (e: 'execute', cmd: DevframeInspectCommandInfo, parsedArgs: unknown[]): void
}>()

const search = ref('')
const argsInput = reactive<Record<string, string>>({})

function matches(cmd: DevframeInspectCommandInfo, q: string): boolean {
  if (cmd.id.toLowerCase().includes(q) || cmd.title.toLowerCase().includes(q) || cmd.category?.toLowerCase().includes(q))
    return true
  return cmd.children?.some(child => matches(child, q)) ?? false
}

const filtered = computed(() => {
  const list = props.commands ?? []
  const q = search.value.trim().toLowerCase()
  const matched = q
    ? list.filter(cmd => matches(cmd, q))
    : list
  return [...matched].sort((a, b) => a.title.localeCompare(b.title))
})

const categoryStats = computed(() => {
  const stats: Record<string, number> = {}
  for (const cmd of props.commands ?? []) {
    const category = cmd.category ?? 'uncategorized'
    stats[category] = (stats[category] || 0) + 1
  }
  return stats
})

function execute(cmd: DevframeInspectCommandInfo): void {
  let parsed: unknown[]
  try {
    const raw = JSON.parse(argsInput[cmd.id] || '[]')
    parsed = Array.isArray(raw)
      ? raw
      : [raw]
  }
  catch (e) {
    throw new Error(`Invalid JSON args: ${(e as Error).message}`)
  }
  emit('execute', cmd, parsed)
}
</script>

<template>
  <div class="pane">
    <Toolbar aria-label="Commands filter" class="toolbar">
      <InputGroup class="search">
        <span class="i-ph-magnifying-glass-duotone op-fade shrink-0" aria-hidden="true" />
        <ToolbarInput>
          <template #render="{ props: inputProps }">
            <Input
              v-bind="inputProps"
              v-model="search"
              type="search"
              aria-label="Filter commands"
              placeholder="Filter commands by id, title, category…"
              spellcheck="false"
            />
          </template>
        </ToolbarInput>
        <InputClear aria-label="Clear command filter" class="shrink-0 cursor-pointer rounded p-0.5 op-fade hover:bg-active hover:op100">
          <span class="i-ph-x block text-xs" aria-hidden="true" />
        </InputClear>
      </InputGroup>
      <span class="muted">{{ (commands ?? []).length }} commands</span>
      <span v-for="(count, category) in categoryStats" :key="category" class="muted">
        <span class="badge flag">{{ category }}</span> {{ count }}
      </span>
    </Toolbar>

    <div v-if="!commands" class="center">
      Loading commands…
    </div>
    <div v-else-if="commands.length === 0" class="empty">
      No commands registered. Commands are a `@devframes/hub` feature; this connection isn't mounted inside a hub.
    </div>
    <div v-else-if="filtered.length === 0" class="empty">
      No commands match "{{ search }}".
    </div>

    <div v-else class="fn-list">
      <CommandRow
        v-for="cmd in filtered"
        :key="cmd.id"
        :cmd="cmd"
        :args-input="argsInput"
        :results="results"
        :pending="pending"
        :is-static="isStatic"
        @execute="execute"
        @update-args="(n, v) => argsInput[n] = v"
      />
    </div>
  </div>
</template>
