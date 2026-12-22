<script setup lang="ts">
import type { CodeServerPhase } from '../composables/code-server'
import type { CodeServerDetection, CodeServerServerInfo } from '../connect'
import { Button } from '@ui-sdk/vue/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, ref } from 'vue'
import { button, link, spinner, tooltip } from '../../../../design/design'

const props = defineProps<{
  phase: CodeServerPhase
  detection: CodeServerDetection
  server: CodeServerServerInfo
  busy: boolean
  canViewInTerminal?: boolean
}>()

const emit = defineEmits<{
  (e: 'launch'): void
  (e: 'recheck'): void
  (e: 'viewInTerminal'): void
}>()

const DOCS_URL = 'https://coder.com/docs/code-server/latest/install'
const REPO_URL = 'https://github.com/coder/code-server'

const INSTALL_COMMANDS = [
  { label: 'Install script (Linux / macOS)', command: 'curl -fsSL https://code-server.dev/install.sh | sh' },
  { label: 'npm', command: 'npm install -g code-server' },
  { label: 'Homebrew', command: 'brew install code-server' },
]

const copied = ref<string | null>(null)
function copy(command: string): void {
  navigator.clipboard?.writeText(command).then(() => {
    copied.value = command
    setTimeout(() => {
      if (copied.value === command)
        copied.value = null
    }, 1200)
  }).catch(() => {})
}

const backendLabel = computed(() =>
  props.detection.mode === 'tunnel'
    ? 'tunnel'
    : props.detection.backend === 'ms-code-serve-web'
      ? 'code serve-web'
      : 'code-server',
)
const errorText = computed(() => (props.server.status === 'error'
  ? props.server.error
  : undefined))
</script>

<template>
  <div class="absolute inset-0 flex of-y-auto p-6 box-border bg-base color-base font-sans">
    <div class="m-auto w-full max-w-[560px]">
      <p class="flex items-center gap-1.5 mb-2.5 text-xs tracking-wider uppercase color-muted">
        <span class="i-ph-code-duotone text-sm" aria-hidden="true" />
        <span>{{ backendLabel }}</span>
      </p>

      <div v-if="phase === 'connecting'" class="flex items-center gap-2.5">
        <span :class="spinner('color-muted')" aria-hidden="true" />
        <span class="text-sm color-muted">Connecting to devframe…</span>
      </div>

      <template v-else-if="phase === 'starting'">
        <div class="flex items-center gap-2.5">
          <span :class="spinner('color-muted')" aria-hidden="true" />
          <span class="text-sm color-muted">
            {{ detection.mode === 'tunnel' ? 'Opening the tunnel…' : 'Starting the editor…' }}
          </span>
          <Button
            v-if="canViewInTerminal"
            :class="button({ variant: 'ghost', size: 'sm' })"
            @click="emit('viewInTerminal')"
          >
            <span class="i-ph-terminal-window-duotone" aria-hidden="true" />
            <span>View in terminal</span>
          </Button>
        </div>
        <div
          v-if="server.login"
          class="mt-4 px-3.5 py-3 rounded-md border border-base bg-secondary text-sm"
        >
          <p class="mb-2 color-muted">
            Authorize the tunnel to continue:
          </p>
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="color-muted">Open</span>
            <Button>
              <template #render="{ props: linkProps }">
                <a
                  v-bind="linkProps"
                  :href="server.login.url"
                  target="_blank"
                  rel="noreferrer"
                  :class="link('inline-flex items-center gap-1')"
                >
                  {{ server.login.url }}
                  <span class="i-ph-arrow-square-out size-3.5" aria-hidden="true" />
                </a>
              </template>
            </Button>
            <span class="color-muted">and enter code</span>
            <code class="font-mono color-base px-1.5 py-0.5 rounded bg-base border border-base tracking-wider">{{ server.login.code }}</code>
          </p>
        </div>
      </template>

      <template v-else-if="phase === 'not-installed'">
        <h1 class="mb-2 text-[1.35rem] font-semibold">
          No editor found
        </h1>
        <p class="mb-5 text-sm leading-relaxed color-muted">
          Install <code class="font-mono color-base">code-server</code> (VS Code in the browser), or the
          Microsoft <code class="font-mono color-base">code</code> CLI for <code class="font-mono color-base">code serve-web</code>.
          Pick whichever fits your setup, then re-check.
        </p>

        <div class="flex flex-col gap-3 mb-5">
          <div v-for="{ label, command } in INSTALL_COMMANDS" :key="label">
            <label class="block mb-1 text-xs color-muted">{{ label }}</label>
            <div class="flex items-center gap-2 px-2.5 py-2 rounded-md border border-base bg-secondary">
              <code class="flex-1 of-x-auto whitespace-nowrap font-mono text-xs color-base">{{ command }}</code>
              <Tooltip :close-on-press="false">
                <TooltipTrigger>
                  <template #render="{ props: tooltipProps }">
                    <Button
                      v-bind="tooltipProps"
                      :class="button({ variant: 'outline', size: 'sm', class: 'shrink-0 text-[11px]' })"
                      :aria-label="`Copy ${label} command`"
                      @click="copy(command)"
                    >
                      {{ copied === command ? 'Copied' : 'Copy' }}
                    </Button>
                  </template>
                </TooltipTrigger>
                <TooltipContent :class="tooltip()">
                  {{ copied === command ? 'Copied' : `Copy ${label} command` }}
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <Button
            :class="button({ variant: 'primary' })"
            :disabled="busy"
            @click="emit('recheck')"
          >
            <span v-if="busy" :class="spinner('size-3.5')" aria-hidden="true" />
            <span v-else class="i-ph-arrows-clockwise" aria-hidden="true" />
            <span>{{ busy ? 'Checking…' : 'Re-check' }}</span>
          </Button>
          <Button>
            <template #render="{ props: linkProps }">
              <a
                v-bind="linkProps"
                :href="DOCS_URL"
                target="_blank"
                rel="noreferrer"
                :class="button({ variant: 'ghost', size: 'sm' })"
              >
                <span class="i-ph-arrow-square-out" aria-hidden="true" />
                <span>Installation docs</span>
              </a>
            </template>
          </Button>
          <Button>
            <template #render="{ props: linkProps }">
              <a
                v-bind="linkProps"
                :href="REPO_URL"
                target="_blank"
                rel="noreferrer"
                :class="button({ variant: 'ghost', size: 'sm' })"
              >
                <span class="i-ph-github-logo" aria-hidden="true" />
                <span>GitHub</span>
              </a>
            </template>
          </Button>
        </div>
      </template>

      <template v-else>
        <h1 class="mb-2 text-[1.35rem] font-semibold">
          Launch the editor
        </h1>
        <p class="mb-5 text-sm leading-relaxed color-muted">
          {{ detection.mode === 'tunnel'
            ? 'Open a code tunnel and edit this workspace from the hosted vscode.dev editor, right here.'
            : 'Start an editor scoped to this workspace and open VS Code right here, signed in automatically.' }}
        </p>

        <div
          v-if="errorText"
          class="mb-4 px-3 py-2.5 rounded-md border border-error/35 bg-error/10 text-error text-sm whitespace-pre-wrap break-words"
        >
          {{ errorText }}
        </div>

        <div class="flex flex-wrap gap-x-4 gap-y-1.5 mb-5 text-xs color-muted">
          <span>mode <code class="font-mono color-base">{{ detection.mode }}</code></span>
          <span v-if="detection.mode === 'local'">backend <code class="font-mono color-base">{{ detection.backend }}</code></span>
          <span v-if="detection.version">version <code class="font-mono color-base">{{ detection.version }}</code></span>
          <span>binary <code class="font-mono color-base">{{ detection.bin }}</code></span>
        </div>

        <Button
          :class="button({ variant: 'primary' })"
          :disabled="busy"
          @click="emit('launch')"
        >
          <span v-if="busy" :class="spinner('size-3.5')" aria-hidden="true" />
          <span v-else class="i-ph-rocket-launch-duotone" aria-hidden="true" />
          <span>{{ busy ? 'Starting…' : detection.mode === 'tunnel' ? 'Open tunnel' : 'Launch editor' }}</span>
        </Button>
      </template>
    </div>
  </div>
</template>
