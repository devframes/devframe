<script setup lang="ts">
import type { InvokeResult, RpcFunctionInfo } from '../connect'
import { Input, InputClear, InputGroup } from '@ui-sdk/vue/input'
import { Toolbar, ToolbarInput } from '@ui-sdk/vue/toolbar'
import { computed, reactive, ref } from 'vue'
import FunctionRow from './FunctionRow.vue'

const props = defineProps<{
  functions: RpcFunctionInfo[] | null
  isStatic: boolean
  results: Record<string, InvokeResult | { ok: false, error: { name: string, message: string } }>
  pending: Record<string, boolean>
}>()

const emit = defineEmits<{
  (e: 'invoke', fn: RpcFunctionInfo, parsedArgs: unknown[]): void
}>()

const search = ref('')
const argsInput = reactive<Record<string, string>>({})
const invokeErrors = reactive<Record<string, string>>({})

const filtered = computed(() => {
  const list = props.functions ?? []
  const q = search.value.trim().toLowerCase()
  const matched = q
    ? list.filter(fn => fn.name.toLowerCase().includes(q))
    : list
  return [...matched].sort((a, b) => a.name.localeCompare(b.name))
})

const typeStats = computed(() => {
  const stats: Record<string, number> = {}
  for (const fn of props.functions ?? [])
    stats[fn.type] = (stats[fn.type] || 0) + 1
  return stats
})

function invoke(fn: RpcFunctionInfo): void {
  let parsed: unknown[]
  try {
    const raw = JSON.parse(argsInput[fn.name] || '[]')
    parsed = Array.isArray(raw)
      ? raw
      : [raw]
  }
  catch (e) {
    invokeErrors[fn.name] = `Invalid JSON arguments: ${(e as Error).message}`
    return
  }
  delete invokeErrors[fn.name]
  emit('invoke', fn, parsed)
}

function updateArgs(name: string, value: string): void {
  argsInput[name] = value
  delete invokeErrors[name]
}
</script>

<template>
  <div class="pane">
    <Toolbar aria-label="Functions filter" class="toolbar">
      <InputGroup class="search">
        <span class="i-ph-magnifying-glass-duotone op-fade shrink-0" aria-hidden="true" />
        <ToolbarInput>
          <template #render="{ props: inputProps }">
            <Input
              v-bind="inputProps"
              v-model="search"
              type="search"
              aria-label="Filter functions"
              placeholder="Filter functions by name…"
              spellcheck="false"
            />
          </template>
        </ToolbarInput>
        <InputClear aria-label="Clear function filter" class="shrink-0 cursor-pointer rounded p-0.5 op-fade hover:bg-active hover:op100">
          <span class="i-ph-x block text-xs" aria-hidden="true" />
        </InputClear>
      </InputGroup>
      <span class="muted">{{ (functions ?? []).length }} functions</span>
      <span v-for="(count, type) in typeStats" :key="type" class="muted">
        <span class="badge" :class="type">{{ type }}</span> {{ count }}
      </span>
    </Toolbar>

    <div v-if="!functions" class="center">
      Loading functions…
    </div>
    <div v-else-if="filtered.length === 0" class="empty">
      No functions match “{{ search }}”.
    </div>

    <div v-else class="fn-list">
      <FunctionRow
        v-for="fn in filtered"
        :key="fn.name"
        :fn="fn"
        :args-input="argsInput"
        :invoke-error="invokeErrors[fn.name]"
        :results="results"
        :pending="pending"
        :is-static="isStatic"
        @invoke="invoke"
        @update-args="updateArgs"
      />
    </div>
  </div>
</template>
