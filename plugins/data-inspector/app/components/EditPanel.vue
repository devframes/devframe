<script setup lang="ts">
import type { NodePath, WriteRequest, WriteValue } from '@devframes/plugin-data-inspector/engine'
import FeedbackSpinner from '@antfu/design/components/Feedback/FeedbackSpinner.vue'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@ui-sdk/vue/alert-dialog'
import { Button } from '@ui-sdk/vue/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { Input } from '@ui-sdk/vue/input'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/vue/segmented-control'
import { Textarea } from '@ui-sdk/vue/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, ref, shallowRef, watch } from 'vue'
import { button, input, modalBackdrop, modalCard, tab, tooltip } from '../../../../design/design'
import { formatNodePath, navigateNormalized } from '../composables/display-transform'
import { injectWorkbench } from '../composables/workbench'

const props = defineProps<{
  path: NodePath
}>()

const emit = defineEmits<{
  close: []
}>()

const wb = injectWorkbench()

type ValueType = 'string' | 'number' | 'boolean' | 'null' | 'undefined' | 'json'
const VALUE_TYPES: ValueType[] = [
  'string',
  'number',
  'boolean',
  'null',
  'undefined',
  'json',
]

const checkboxClass = 'outline-none border border-base rounded bg-raised flex h-4 w-4 transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/40'

const node = computed(() => navigateNormalized(wb.result.value, props.path))
const breadcrumb = computed(() => formatNodePath(props.path))

const containerKind = computed<'object' | 'array' | 'map' | 'set' | null>(() => {
  const value = node.value
  if (Array.isArray(value))
    return 'array'
  if (!value || typeof value !== 'object')
    return null
  const obj = value as Record<string, unknown>
  if (obj.$type === 'Map')
    return 'map'
  if (obj.$type === 'Set')
    return 'set'
  if (typeof obj.$type === 'string' || typeof obj.$ref === 'string' || obj.$truncated !== undefined)
    return null
  return 'object'
})

const lastSegment = computed(() => props.path[props.path.length - 1])
const canRename = computed(() => lastSegment.value?.[0] === 'k')
const canSet = computed(() => props.path.length > 0)
const canDelete = computed(() => props.path.length > 0)

const valueType = ref<ValueType>('string')
const valueText = ref('')
const boolValue = ref(true)

function prefill(): void {
  const value = node.value
  if (typeof value === 'string') {
    valueType.value = 'string'
    valueText.value = value
  }
  else if (typeof value === 'number') {
    valueType.value = 'number'
    valueText.value = String(value)
  }
  else if (typeof value === 'boolean') {
    valueType.value = 'boolean'
    boolValue.value = value
  }
  else if (value === null) {
    valueType.value = 'null'
    valueText.value = ''
  }
  else if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).$type === 'string'
    && typeof (value as Record<string, unknown>).value === 'string') {
    valueType.value = 'string'
    valueText.value = (value as Record<string, unknown>).value as string
  }
  else {
    valueType.value = 'json'
    try {
      valueText.value = JSON.stringify(value, null, 2) ?? ''
    }
    catch {
      valueText.value = ''
    }
  }
}
watch(() => props.path, prefill, { immediate: true })

const error = shallowRef<string | null>(null)
const busy = shallowRef(false)

function encodeValue(type: ValueType, text: string, bool: boolean): WriteValue {
  switch (type) {
    case 'string':
      return { kind: 'json', value: text }
    case 'number': {
      const n = Number(text)
      if (text.trim() === '' || Number.isNaN(n))
        throw new Error(`"${text}" is not a number`)
      return { kind: 'json', value: n }
    }
    case 'boolean':
      return { kind: 'json', value: bool }
    case 'null':
      return { kind: 'json', value: null }
    case 'undefined':
      return { kind: 'undefined' }
    case 'json':
      try {
        return {
          kind: 'json',
          value: JSON.parse(text),
        }
      }
      catch (e) {
        throw new Error(`invalid JSON: ${e instanceof Error
          ? e.message
          : String(e)}`)
      }
  }
}

async function submit(request: WriteRequest, onOk?: () => void): Promise<void> {
  busy.value = true
  error.value = null
  const outcome = await wb.applyEdit(request)
  busy.value = false
  if (!outcome.ok) {
    error.value = `${outcome.error.name}: ${outcome.error.message}`
    return
  }
  onOk?.()
}

function applySet(): void {
  let value: WriteValue
  try {
    value = encodeValue(valueType.value, valueText.value, boolValue.value)
  }
  catch (e) {
    error.value = e instanceof Error
      ? e.message
      : String(e)
    return
  }
  void submit({ op: 'set', path: props.path, value }, () => emit('close'))
}

const renameText = ref('')
watch(lastSegment, (seg) => {
  renameText.value = seg?.[0] === 'k'
    ? String(seg[1])
    : ''
}, { immediate: true })

function applyRename(): void {
  if (!renameText.value)
    return
  void submit({
    op: 'rename',
    path: props.path,
    key: { kind: 'json', value: renameText.value },
  }, () => emit('close'))
}

const addKeyText = ref('')
const addValueType = ref<ValueType>('string')
const addValueText = ref('')
const addBoolValue = ref(true)

const addKeyLabel = computed(() => {
  if (containerKind.value === 'array')
    return 'Index (blank appends)'
  if (containerKind.value === 'map')
    return 'Key (JSON or plain string)'
  return 'Key'
})

function encodeAddKey(): WriteValue | undefined {
  const text = addKeyText.value
  if (containerKind.value === 'set')
    return undefined
  if (containerKind.value === 'array') {
    if (text.trim() === '')
      return undefined
    const n = Number(text)
    if (!Number.isInteger(n))
      throw new Error('an array index must be an integer')
    return { kind: 'json', value: n }
  }
  if (containerKind.value === 'map') {
    try {
      return {
        kind: 'json',
        value: JSON.parse(text),
      }
    }
    catch {
      return { kind: 'json', value: text }
    }
  }
  if (!text)
    throw new Error('a property key is required')
  return { kind: 'json', value: text }
}

function applyAdd(): void {
  let key: WriteValue | undefined
  let value: WriteValue
  try {
    key = encodeAddKey()
    value = encodeValue(addValueType.value, addValueText.value, addBoolValue.value)
  }
  catch (e) {
    error.value = e instanceof Error
      ? e.message
      : String(e)
    return
  }
  void submit({
    op: 'add',
    path: props.path,
    key,
    value,
  }, () => {
    addKeyText.value = ''
    addValueText.value = ''
  })
}

async function applyDelete(): Promise<void> {
  await submit({ op: 'delete', path: props.path }, () => emit('close'))
}
</script>

<template>
  <div class="flex flex-col h-full min-h-0 bg-base border-l border-base w-100">
    <div class="flex items-center gap-2 px3 py2 border-b border-base select-none">
      <span class="i-ph:pencil-simple-duotone color-active" aria-hidden="true" />
      <div class="font-semibold text-xs op-fade uppercase tracking-wide">
        Edit
      </div>
      <code class="font-mono text-xs color-muted truncate" :title="breadcrumb">{{ breadcrumb }}</code>
      <div class="flex-auto" />
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Button
              v-bind="triggerProps"
              aria-label="Close edit panel"
              class="btn-icon w-auto! h-auto! p-[0.5em] text-sm"
              @click="emit('close')"
            >
              <span class="i-ph:x" aria-hidden="true" />
            </Button>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Close the edit panel
        </TooltipContent>
      </Tooltip>
    </div>

    <div class="flex-1 min-h-0 overflow-auto px3 py2 flex flex-col gap-4 text-sm">
      <div
        v-if="error"
        class="px-2.5 py-1.5 font-mono text-11px whitespace-pre-wrap rounded-lg border border-red-600/40 bg-red-500:8 color-red-700 dark:(border-red-400/40 color-red-300)"
      >
        {{ error }}
      </div>

      <section v-if="canSet" class="flex flex-col gap-2">
        <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
          Set value
        </div>
        <SegmentedControl
          :value="valueType"
          aria-label="Set value type"
          class="flex flex-wrap gap-1 p-0.5 bg-secondary rounded-lg self-start"
          @value-change="v => { if (v) valueType = v as ValueType }"
        >
          <SegmentedControlItem
            v-for="t in VALUE_TYPES"
            :key="t"
            :value="t"
            :class="tab('px-2 py-0.5 text-xs')"
          >
            {{ t }}
          </SegmentedControlItem>
        </SegmentedControl>
        <Input
          v-if="valueType === 'string' || valueType === 'number'"
          v-model="valueText"
          aria-label="New node value"
          :placeholder="valueType === 'number' ? '42' : 'text'"
          :class="input('font-mono text-xs px-2 py-1.5 rounded-lg')"
          @keydown.enter="applySet"
        />
        <Textarea
          v-else-if="valueType === 'json'"
          v-model:value="valueText"
          :rows="6"
          aria-label="New node JSON value"
          placeholder="{ }"
          :class="input('font-mono text-xs px-2 py-1.5 rounded-lg resize-y')"
        />
        <label v-else-if="valueType === 'boolean'" class="flex items-center gap-2 text-xs cursor-pointer select-none">
          <Checkbox
            :checked="boolValue"
            aria-label="Set boolean value"
            :class="checkboxClass"
            @checked-change="v => (boolValue = v === true)"
          >
            <CheckboxIndicator class="text-white">
              <div class="i-ph:check-bold text-micro text-white mt--1px" aria-hidden="true" />
            </CheckboxIndicator>
          </Checkbox>
          <code class="font-mono">{{ boolValue }}</code>
        </label>
        <div v-else class="text-xs color-faint font-mono select-none">
          {{ valueType }}
        </div>
        <Button
          aria-label="Apply node value"
          :disabled="busy"
          class="btn-action text-sm self-start"
          @click="applySet"
        >
          <FeedbackSpinner v-if="busy" size="1em" />
          <span v-else class="i-ph:check" aria-hidden="true" />
          <span>Apply</span>
        </Button>
      </section>

      <section v-if="canRename" class="flex flex-col gap-2">
        <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
          Rename key
        </div>
        <div class="flex gap-2">
          <Input
            v-model="renameText"
            aria-label="Renamed key name"
            :class="input('font-mono text-xs px-2 py-1.5 rounded-lg flex-1')"
            @keydown.enter="applyRename"
          />
          <Button
            aria-label="Rename key"
            :disabled="busy || !renameText"
            class="btn-action text-sm"
            title="Rename the key (the renamed key lands last)"
            @click="applyRename"
          >
            <span class="i-ph:textbox-duotone" aria-hidden="true" />
            <span>Rename</span>
          </Button>
        </div>
      </section>

      <section v-if="containerKind" class="flex flex-col gap-2">
        <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
          Add to {{ containerKind }}
        </div>
        <Input
          v-if="containerKind !== 'set'"
          v-model="addKeyText"
          aria-label="New entry key"
          :placeholder="addKeyLabel"
          :class="input('font-mono text-xs px-2 py-1.5 rounded-lg')"
        />
        <SegmentedControl
          :value="addValueType"
          aria-label="Add value type"
          class="flex flex-wrap gap-1 p-0.5 bg-secondary rounded-lg self-start"
          @value-change="v => { if (v) addValueType = v as ValueType }"
        >
          <SegmentedControlItem
            v-for="t in VALUE_TYPES"
            :key="t"
            :value="t"
            :class="tab('px-2 py-0.5 text-xs')"
          >
            {{ t }}
          </SegmentedControlItem>
        </SegmentedControl>
        <Input
          v-if="addValueType === 'string' || addValueType === 'number'"
          v-model="addValueText"
          aria-label="New entry value"
          placeholder="value"
          :class="input('font-mono text-xs px-2 py-1.5 rounded-lg')"
          @keydown.enter="applyAdd"
        />
        <Textarea
          v-else-if="addValueType === 'json'"
          v-model:value="addValueText"
          :rows="4"
          aria-label="New entry JSON value"
          placeholder="{ }"
          :class="input('font-mono text-xs px-2 py-1.5 rounded-lg resize-y')"
        />
        <label v-else-if="addValueType === 'boolean'" class="flex items-center gap-2 text-xs cursor-pointer select-none">
          <Checkbox
            :checked="addBoolValue"
            aria-label="Add boolean value"
            :class="checkboxClass"
            @checked-change="v => (addBoolValue = v === true)"
          >
            <CheckboxIndicator class="text-white">
              <div class="i-ph:check-bold text-micro text-white mt--1px" aria-hidden="true" />
            </CheckboxIndicator>
          </Checkbox>
          <code class="font-mono">{{ addBoolValue }}</code>
        </label>
        <div v-else class="text-xs color-faint font-mono select-none">
          {{ addValueType }}
        </div>
        <Button
          aria-label="Add entry"
          :disabled="busy"
          class="btn-action text-sm self-start"
          @click="applyAdd"
        >
          <span class="i-ph:plus" aria-hidden="true" />
          <span>Add</span>
        </Button>
      </section>

      <section v-if="canDelete" class="flex flex-col gap-2">
        <div class="font-semibold text-xs op-fade uppercase tracking-wide select-none">
          Danger
        </div>
        <AlertDialog>
          <AlertDialogTrigger
            :disabled="busy"
            :class="button({ variant: 'destructive', size: 'sm', class: 'self-start' })"
          >
            <span class="i-ph:trash-duotone" aria-hidden="true" />
            <span>Delete Key</span>
          </AlertDialogTrigger>
          <AlertDialogBackdrop :class="modalBackdrop()" />
          <AlertDialogContent :class="modalCard('fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100%-2rem))]')">
            <AlertDialogTitle class="text-base font-medium color-base">
              Delete {{ breadcrumb }}?
            </AlertDialogTitle>
            <AlertDialogDescription class="text-sm color-muted">
              This removes the node from the live server data source.
            </AlertDialogDescription>
            <div class="flex justify-end gap-2 pt-1">
              <AlertDialogClose :class="button({ variant: 'secondary', size: 'sm' })">
                Cancel
              </AlertDialogClose>
              <AlertDialogClose
                value="confirm"
                :data-agent-confirm="`Deletes ${breadcrumb} from the live data source`"
                :class="button({ variant: 'destructive', size: 'sm' })"
                @action="applyDelete"
              >
                Delete permanently
              </AlertDialogClose>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  </div>
</template>
