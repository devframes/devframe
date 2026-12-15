<script setup lang="ts">
import type { AgentManifest, InvokeResult } from '../connect'
import FeedbackTip from '@antfu/design/components/Feedback/FeedbackTip.vue'
import { Button } from '@ui-sdk/vue/button'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/vue/collapsible'
import { Textarea } from '@ui-sdk/vue/textarea'
import { toAgentToolName } from 'devframe/utils/agent-tool-name'
import { reactive, ref } from 'vue'
import { button } from '../../../../design/design'
import JsonView from './JsonView.vue'

defineProps<{
  manifest: AgentManifest | null
  isStatic: boolean
  results: Record<string, InvokeResult | { ok: false, error: { name: string, message: string } }>
  pending: Record<string, boolean>
}>()

const emit = defineEmits<{
  (e: 'invoke', id: string, parsedArgs: unknown): void
  (e: 'read', id: string): void
}>()

const expanded = ref<string | null>(null)
const argsInput = reactive<Record<string, string>>({})
const invokeErrors = reactive<Record<string, string>>({})

function onOpenChange(id: string, open: boolean): void {
  if (open) {
    expanded.value = id
    argsInput[id] ??= '{}'
  }
  else if (expanded.value === id) {
    expanded.value = null
  }
}

function invokeTool(id: string): void {
  let parsed: unknown
  try {
    const raw = JSON.parse(argsInput[id] || '{}')
    parsed = raw
  }
  catch (err) {
    invokeErrors[id] = `Invalid JSON arguments: ${(err as Error).message}`
    return
  }
  delete invokeErrors[id]
  emit('invoke', id, parsed)
}

function updateToolArgs(id: string, value: string): void {
  argsInput[id] = value
  delete invokeErrors[id]
}

function invokeErrorId(id: string): string {
  return `agent-invoke-error-${toAgentToolName(id)}`
}

function readResource(id: string): void {
  emit('read', id)
}
</script>

<template>
  <div class="pane">
    <div v-if="!manifest" class="center">
      Loading agent surface…
    </div>
    <template v-else>
      <div class="section-title">
        Tools · {{ manifest.tools.length }}
      </div>
      <div v-if="manifest.tools.length === 0" class="empty">
        No agent-exposed tools.
      </div>
      <div v-else class="cards">
        <Collapsible
          v-for="tool in manifest.tools"
          :key="tool.id"
          :open="expanded === tool.id"
          class="card"
          @open-change="(open) => onOpenChange(tool.id, open)"
        >
          <CollapsibleTrigger v-slot="{ state }" class="card-head card-head-trigger">
            <span class="chev i-ph-caret-right" :class="{ open: state.open }" aria-hidden="true" />
            <span class="card-title">{{ tool.title }}</span>
            <span class="badge flag">{{ tool.kind }}</span>
            <span class="badge" :class="`safety-${tool.safety}`">{{ tool.safety }}</span>
          </CollapsibleTrigger>
          <div class="id">
            {{ toAgentToolName(tool.id) }}
          </div>
          <div v-if="toAgentToolName(tool.id) !== tool.id" class="id-note">
            internal id: {{ tool.id }}
          </div>
          <p class="desc">
            {{ tool.description }}
          </p>
          <div v-if="tool.tags && tool.tags.length" class="tags">
            <span v-for="tag in tool.tags" :key="tag" class="badge flag">{{ tag }}</span>
          </div>
          <CollapsiblePanel>
            <template v-if="tool.inputSchema">
              <div class="label">
                Input schema
              </div>
              <JsonView :value="tool.inputSchema" :expand-depth="1" />
            </template>
            <template v-if="tool.outputSchema">
              <div class="label">
                Output schema
              </div>
              <JsonView :value="tool.outputSchema" :expand-depth="1" />
            </template>
            <template v-if="tool.examples && tool.examples.length">
              <div class="label">
                Examples
              </div>
              <JsonView :value="tool.examples" :expand-depth="1" />
            </template>

            <div class="label">
              Invoke (MCP format)
            </div>
            <Textarea
              :value="argsInput[tool.id] ?? ''"
              :aria-label="`Arguments for ${tool.title}`"
              class="args"
              spellcheck="false"
              placeholder="{}"
              :aria-invalid="invokeErrors[tool.id] ? 'true' : 'false'"
              :aria-describedby="invokeErrors[tool.id] ? invokeErrorId(tool.id) : undefined"
              @value-change="(value) => updateToolArgs(tool.id, value)"
            />
            <FeedbackTip
              v-if="invokeErrors[tool.id]"
              :id="invokeErrorId(tool.id)"
              class="mt-2"
              type="error"
              icon="i-ph-warning-circle-duotone"
              role="alert"
            >
              {{ invokeErrors[tool.id] }}
            </FeedbackTip>
            <div class="mt-2 flex items-center gap-2">
              <Button
                :class="button({ variant: 'primary', size: 'sm' })"
                :disabled="pending[tool.id] || isStatic"
                :data-agent-confirm="tool.safety === 'destructive' ? `Invoke destructive tool ${toAgentToolName(tool.id)}` : undefined"
                @click="invokeTool(tool.id)"
              >
                <span :class="pending[tool.id] ? 'i-ph-circle-notch animate-spin' : 'i-ph-play-duotone'" aria-hidden="true" />
                <span>{{ pending[tool.id] ? 'Invoking…' : 'Invoke' }}</span>
              </Button>
              <span v-if="isStatic" class="note">read-only static backend</span>
            </div>

            <div v-if="results[tool.id]" class="result">
              <div class="result-head">
                <span v-if="results[tool.id].ok" class="ok">✓ resolved</span>
                <span v-else class="fail">✕ threw</span>
                <span v-if="'durationMs' in results[tool.id]" class="muted">{{ (results[tool.id] as InvokeResult).durationMs }}ms</span>
              </div>
              <JsonView
                v-if="results[tool.id].ok"
                :value="(results[tool.id] as InvokeResult).result"
                :expand-depth="2"
              />
              <JsonView v-else :value="(results[tool.id] as InvokeResult).error" :expand-depth="2" />
            </div>
          </CollapsiblePanel>
        </Collapsible>
      </div>

      <div class="section-title">
        Resources · {{ manifest.resources.length }}
      </div>
      <div v-if="manifest.resources.length === 0" class="empty">
        No agent-readable resources.
      </div>
      <div v-else class="cards">
        <Collapsible
          v-for="res in manifest.resources"
          :key="res.id"
          :open="expanded === res.id"
          class="card"
          @open-change="(open) => onOpenChange(res.id, open)"
        >
          <CollapsibleTrigger v-slot="{ state }" class="card-head card-head-trigger">
            <span class="chev i-ph-caret-right" :class="{ open: state.open }" aria-hidden="true" />
            <span class="card-title">{{ res.name }}</span>
            <span v-if="res.mimeType" class="badge flag">{{ res.mimeType }}</span>
          </CollapsibleTrigger>
          <div class="id">
            {{ res.uri }}
          </div>
          <p v-if="res.description" class="desc">
            {{ res.description }}
          </p>

          <CollapsiblePanel>
            <div class="mt-2 flex items-center gap-2">
              <Button
                :class="button({ variant: 'primary', size: 'sm' })"
                :disabled="pending[res.id] || isStatic"
                @click="readResource(res.id)"
              >
                <span :class="pending[res.id] ? 'i-ph-circle-notch animate-spin' : 'i-ph-book-open-duotone'" aria-hidden="true" />
                <span>{{ pending[res.id] ? 'Reading…' : 'Read Resource' }}</span>
              </Button>
              <span v-if="isStatic" class="note">read-only static backend</span>
            </div>

            <div v-if="results[res.id]" class="result">
              <div class="result-head">
                <span v-if="results[res.id].ok" class="ok">✓ resolved</span>
                <span v-else class="fail">✕ threw</span>
                <span v-if="'durationMs' in results[res.id]" class="muted">{{ (results[res.id] as InvokeResult).durationMs }}ms</span>
              </div>
              <JsonView
                v-if="results[res.id].ok"
                :value="(results[res.id] as InvokeResult).result"
                :expand-depth="2"
              />
              <JsonView v-else :value="(results[res.id] as InvokeResult).error" :expand-depth="2" />
            </div>
          </CollapsiblePanel>
        </Collapsible>
      </div>
    </template>
  </div>
</template>
