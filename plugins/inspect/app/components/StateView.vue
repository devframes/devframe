<script setup lang="ts">
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { Listbox, ListboxItem } from '@ui-sdk/vue/listbox'
import { computed, ref } from 'vue'
import JsonView from './JsonView.vue'

const props = defineProps<{
  keys: string[] | null
  selectedKey: string | null
  value: unknown
  loading: boolean
  isStatic: boolean
  updates: number
  highlightPaths: Set<string>
}>()

const emit = defineEmits<{
  (e: 'select', key: string): void
}>()

const showInternal = ref(false)

const filteredKeys = computed(() => {
  const list = props.keys ?? []
  if (showInternal.value)
    return list
  return list.filter(k => !k.startsWith('devframe:') && !k.startsWith('__'))
})

const CHECKBOX_CLASS = 'outline-none border border-base rounded bg-raised flex h-3.5 w-3.5 cursor-pointer transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/40'

function onSelectKey(value: string | string[] | null): void {
  if (typeof value === 'string')
    emit('select', value)
}
</script>

<template>
  <div class="split">
    <aside class="keys">
      <div class="keys-head">
        <span>{{ filteredKeys.length }} keys</span>
        <label class="checkbox">
          <Checkbox
            :checked="showInternal"
            :class="CHECKBOX_CLASS"
            @checked-change="(next) => (showInternal = next === true)"
          >
            <CheckboxIndicator class="text-white">
              <span class="i-ph-check-bold text-micro text-white mt--1px" aria-hidden="true" />
            </CheckboxIndicator>
          </Checkbox>
          <span>internal</span>
        </label>
      </div>
      <div class="keys-list">
        <div v-if="!keys" class="empty">
          Loading…
        </div>
        <div v-else-if="filteredKeys.length === 0" class="empty">
          No shared state{{ keys.length ? ' (toggle internal)' : '' }}.
        </div>
        <Listbox
          v-else
          aria-label="Shared state keys"
          :value="selectedKey"
          @value-change="onSelectKey"
        >
          <ListboxItem
            v-for="key in filteredKeys"
            :key="key"
            :value="key"
            class="key-item"
            :title="key"
          >
            {{ key }}
          </ListboxItem>
        </Listbox>
      </div>
    </aside>

    <section class="state-main">
      <div v-if="!selectedKey" class="center">
        Select a shared-state key to inspect its live value.
      </div>
      <div v-else-if="loading" class="center">
        Loading state…
      </div>
      <template v-else>
        <div class="state-meta">
          <span class="state-key">{{ selectedKey }}</span>
          <span v-if="!isStatic" class="pulse">live{{ updates ? ` · ${updates} update${updates > 1 ? 's' : ''}` : '' }}</span>
          <span v-else class="note">static snapshot</span>
        </div>
        <JsonView :value="value" :expand-depth="3" :highlight-paths="highlightPaths" />
      </template>
    </section>
  </div>
</template>
