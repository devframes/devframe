<script setup lang="ts">
import type { RpcFunctionInfo } from '../connect'
import FeedbackTip from '@antfu/design/components/Feedback/FeedbackTip.vue'
import { Button } from '@ui-sdk/vue/button'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/vue/collapsible'
import { Textarea } from '@ui-sdk/vue/textarea'
import { computed, useId } from 'vue'
import { button } from '../../../../design/design'
import FunctionName from './FunctionName.vue'
import JsonView from './JsonView.vue'

const props = defineProps<{
  fn: RpcFunctionInfo
  argsInput: Record<string, string>
  results: Record<string, any>
  pending: Record<string, boolean>
  isStatic: boolean
  invokeError?: string
}>()

const emit = defineEmits<{
  (e: 'invoke', fn: RpcFunctionInfo): void
  (e: 'updateArgs', name: string, value: string): void
}>()

const invokeErrorId = useId()

const clickable = computed(() =>
  props.fn.invokable || !!props.fn.agent || props.fn.hasArgs || props.fn.hasReturns,
)
</script>

<template>
  <Collapsible class="fn-row">
    <CollapsibleTrigger v-slot="{ state }" class="fn-head" :class="{ clickable }">
      <span class="chev i-ph-caret-right" :class="{ open: state.open }" aria-hidden="true" />
      <FunctionName :name="fn.name" />
      <span class="fn-flags">
        <span class="badge" :class="fn.type">{{ fn.type }}</span>
        <span v-if="fn.agent" class="badge agent" title="Exposed to agents">agent</span>
        <span v-if="fn.jsonSerializable" class="badge flag" title="Strict JSON wire serialization">json</span>
        <span v-if="fn.snapshot" class="badge flag" title="Baked into the static build dump">snapshot</span>
        <span v-if="fn.hasArgs" class="badge flag">args</span>
        <span v-if="fn.hasReturns" class="badge flag">returns</span>
        <span v-if="fn.hasDump" class="badge flag">dump</span>
      </span>
    </CollapsibleTrigger>

    <CollapsiblePanel class="fn-detail">
      <p v-if="fn.agent" class="desc">
        {{ fn.agent.description }}
      </p>

      <template v-if="fn.argsSchema">
        <div class="label">
          Args schema
        </div>
        <JsonView :value="fn.argsSchema" :expand-depth="0" />
      </template>
      <template v-if="fn.returnsSchema">
        <div class="label">
          Returns schema
        </div>
        <JsonView :value="fn.returnsSchema" :expand-depth="0" />
      </template>

      <template v-if="fn.invokable">
        <div class="label">
          Invoke with positional args as a JSON array
        </div>
        <Textarea
          :value="argsInput[fn.name] ?? ''"
          :aria-label="`Arguments for ${fn.name}`"
          class="args"
          spellcheck="false"
          placeholder="[]"
          :aria-invalid="invokeError ? 'true' : 'false'"
          :aria-describedby="invokeError ? invokeErrorId : undefined"
          @value-change="(value) => emit('updateArgs', fn.name, value)"
        />
        <FeedbackTip
          v-if="invokeError"
          :id="invokeErrorId"
          class="mt-2"
          type="error"
          icon="i-ph-warning-circle-duotone"
          role="alert"
        >
          {{ invokeError }}
        </FeedbackTip>
        <div class="mt-2 flex items-center gap-2">
          <Button
            :class="button({ variant: 'primary', size: 'sm' })"
            :disabled="pending[fn.name] || isStatic"
            @click.stop="emit('invoke', fn)"
          >
            <span :class="pending[fn.name] ? 'i-ph-circle-notch animate-spin' : 'i-ph-play-duotone'" aria-hidden="true" />
            <span>{{ pending[fn.name] ? 'Invoking…' : 'Invoke' }}</span>
          </Button>
          <span v-if="isStatic" class="note">read-only static backend, invocation disabled</span>
        </div>
        <div v-if="results[fn.name]" class="result">
          <div class="result-head">
            <span v-if="results[fn.name].ok" class="ok">✓ resolved</span>
            <span v-else class="fail">✕ threw</span>
            <span v-if="'durationMs' in results[fn.name]" class="muted">{{ results[fn.name].durationMs }}ms</span>
          </div>
          <JsonView
            v-if="results[fn.name].ok"
            :value="results[fn.name].result"
            :expand-depth="2"
          />
          <JsonView v-else :value="results[fn.name].error" :expand-depth="2" />
        </div>
      </template>
      <p v-else class="note">
        {{ fn.type }} functions may carry side effects, so the inspector does not invoke them.
      </p>
    </CollapsiblePanel>
  </Collapsible>
</template>
