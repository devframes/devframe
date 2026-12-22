<script setup lang="ts">
// Types-only: loads service-open's RPC/scope augmentations so the scoped
// `open.rpc.call('open-in-editor', …)` below is fully typed.
import type {} from '@devframes/service-open'
import type { DevframeRpcClient } from 'devframe/client'
import type { AssetImageMeta, AssetInfo } from '../connect'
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
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/vue/dialog'
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/vue/tooltip'
import { computed, ref, watch } from 'vue'
import { button, iconButton, input, modalBackdrop, modalCard, tooltip } from '../design'
import { fileNameOf, formatFileSize, formatTimeAgo } from '../utils/format'
import { highlightAsset } from '../utils/highlight'
import { buildSnippets } from '../utils/snippets'
import AssetPreview from './AssetPreview.vue'
import CodeSnippets from './CodeSnippets.vue'

const props = defineProps<{
  asset: AssetInfo
  rpc: DevframeRpcClient | null
  canWrite: boolean
}>()

const emit = defineEmits<{ close: [], changed: [] }>()

const SUPPORTS_PREVIEW = new Set([
  'image',
  'text',
  'video',
  'audio',
  'font',
])

const imageMeta = ref<AssetImageMeta | null>(null)
const textContent = ref<string | null>(null)
const highlightedHtml = ref<string | null>(null)
const deleteOpen = ref(false)
const renameOpen = ref(false)
const newName = ref('')
const busy = ref(false)
const errorNotice = ref<string | null>(null)

watch(() => props.asset.path, (path) => {
  imageMeta.value = null
  textContent.value = null
  highlightedHtml.value = null
  errorNotice.value = null
  const rpc = props.rpc
  if (!rpc)
    return
  if (props.asset.type === 'image')
    void rpc.call('devframes:plugin:assets:read-image-meta', path).then((m) => { imageMeta.value = m })
  if (props.asset.type === 'text') {
    void rpc.call('devframes:plugin:assets:read-text', path, 5000).then(async (c) => {
      textContent.value = c
      const html = c == null
        ? null
        : await highlightAsset(rpc, path, c)
      if (props.asset.path === path)
        highlightedHtml.value = html
    })
  }
}, { immediate: true })

const openServiceAvailable = ref(false)
watch(() => props.rpc, (rpc) => {
  if (!rpc)
    return
  openServiceAvailable.value = rpc.services.has('@devframes/service-open')
  rpc.services.state()
    .then((state) => {
      openServiceAvailable.value = rpc.services.has('@devframes/service-open')
      state.on('updated', () => (openServiceAvailable.value = rpc.services.has('@devframes/service-open')))
    })
    .catch(() => {})
}, { immediate: true })

function gcd(a: number, b: number): number {
  return b
    ? gcd(b, a % b)
    : a
}

const aspectRatio = computed(() => {
  const m = imageMeta.value
  if (!m?.width || !m?.height)
    return ''
  const ratio = gcd(m.width, m.height)
  return ratio > 3
    ? `${m.width / ratio}:${m.height / ratio}`
    : ''
})

const snippets = computed(() => buildSnippets(props.asset, imageMeta.value))
const supportsPreview = computed(() => SUPPORTS_PREVIEW.has(props.asset.type))

async function runAction(fn: () => Promise<void>): Promise<void> {
  if (!props.rpc)
    return
  errorNotice.value = null
  busy.value = true
  try {
    await fn()
  }
  catch (cause) {
    errorNotice.value = cause instanceof Error
      ? cause.message
      : String(cause)
  }
  finally {
    busy.value = false
  }
}

async function handleDelete(): Promise<void> {
  await runAction(async () => {
    await props.rpc!.call('devframes:plugin:assets:delete', {
      paths: [props.asset.path],
    })
    emit('changed')
    emit('close')
  })
}

async function handleRename(): Promise<void> {
  if (!newName.value.trim())
    return
  await runAction(async () => {
    await props.rpc!.call('devframes:plugin:assets:rename', { path: props.asset.path, newName: newName.value })
    renameOpen.value = false
    emit('changed')
    emit('close')
  })
}

async function handleOpenInEditor(): Promise<void> {
  await runAction(async () => {
    const open = props.rpc!.services.get('@devframes/service-open')
    if (open && props.asset.fsPath)
      await open.rpc.call('open-in-editor', { path: props.asset.fsPath })
  })
}

async function handleRevealInFolder(): Promise<void> {
  await runAction(async () => {
    const open = props.rpc!.services.get('@devframes/service-open')
    if (open && props.asset.fsPath) {
      const parent = props.asset.fsPath.replace(/[/\\][^/\\]*$/, '')
      await open.rpc.call('open-in-finder', { path: parent })
    }
  })
}

function onRenameOpenChange(open: boolean): void {
  if (open)
    newName.value = fileNameOf(props.asset.path).replace(/\.[^./]+$/, '')
}

function openInBrowser(): void {
  window.open(props.asset.publicPath, '_blank')
}
</script>

<template>
  <div class="flex min-h-full w-full flex-col gap-4 p-4">
    <div class="flex items-center justify-between gap-2">
      <h2 class="truncate text-sm font-medium font-mono">
        {{ asset.path }}
      </h2>
      <Tooltip>
        <TooltipTrigger>
          <template #render="{ props: triggerProps }">
            <Button
              v-bind="triggerProps"
              aria-label="Close details"
              :class="iconButton()"
              @click="emit('close')"
            >
              <span class="i-ph-x" aria-hidden="true" />
            </Button>
          </template>
        </TooltipTrigger>
        <TooltipContent :class="tooltip()">
          Close
        </TooltipContent>
      </Tooltip>
    </div>

    <div v-if="supportsPreview" class="flex items-center justify-center">
      <AssetPreview
        :asset="asset"
        detail
        :text-content="textContent"
        :highlighted-html="highlightedHtml"
        class="max-h-80 min-h-20 w-auto min-w-20 rounded border border-base"
      />
    </div>

    <table class="w-full table-fixed">
      <tbody>
        <tr>
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            Public Path
          </td>
          <td class="text-sm">
            <div class="flex items-center gap-1 overflow-hidden">
              <a :href="asset.publicPath" target="_blank" rel="noreferrer" class="flex-1 truncate text-xs color-active font-mono">{{ asset.publicPath }}</a>
              <Tooltip>
                <TooltipTrigger>
                  <template #render="{ props: triggerProps }">
                    <Button
                      v-bind="triggerProps"
                      aria-label="Open in browser"
                      :class="iconButton({ size: 'sm' })"
                      @click="openInBrowser"
                    >
                      <span class="i-ph-arrow-square-out" aria-hidden="true" />
                    </Button>
                  </template>
                </TooltipTrigger>
                <TooltipContent :class="tooltip()">
                  Open in browser
                </TooltipContent>
              </Tooltip>
            </div>
          </td>
        </tr>
        <tr>
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            Type
          </td>
          <td class="text-sm capitalize">
            {{ asset.type }}
          </td>
        </tr>
        <tr v-if="imageMeta?.width">
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            Image Size
          </td>
          <td class="text-sm font-mono tabular-nums">
            {{ imageMeta.width }} x {{ imageMeta.height }}
          </td>
        </tr>
        <tr v-if="aspectRatio">
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            Aspect Ratio
          </td>
          <td class="text-sm font-mono tabular-nums">
            {{ aspectRatio }}
          </td>
        </tr>
        <tr>
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            File Size
          </td>
          <td class="text-sm font-mono tabular-nums">
            {{ formatFileSize(asset.size) }}
          </td>
        </tr>
        <tr>
          <td class="w-28 whitespace-nowrap pr-4 text-right text-xs op-fade">
            Last Modified
          </td>
          <td class="text-sm">
            {{ new Date(asset.mtime).toLocaleString() }}
            <span class="op-fade">({{ formatTimeAgo(asset.mtime) }})</span>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="flex flex-wrap gap-2">
      <Button :class="button({ variant: 'primary' })" @click="openInBrowser">
        <span class="i-ph-download-simple-duotone" aria-hidden="true" />
        <span>Download</span>
      </Button>
      <Button
        v-if="openServiceAvailable && asset.fsPath"
        :class="button({ variant: 'secondary' })"
        :disabled="busy"
        @click="handleOpenInEditor"
      >
        <span class="i-ph-code-duotone" aria-hidden="true" />
        <span>Open in Editor</span>
      </Button>
      <Button
        v-if="openServiceAvailable && asset.fsPath"
        :class="button({ variant: 'secondary' })"
        :disabled="busy"
        @click="handleRevealInFolder"
      >
        <span class="i-ph-folder-open-duotone" aria-hidden="true" />
        <span>Reveal in Folder</span>
      </Button>

      <Dialog v-if="canWrite" v-model:open="renameOpen" @open-change="onRenameOpenChange">
        <DialogTrigger :class="button({ variant: 'secondary' })">
          <span class="i-ph-text-aa-duotone" aria-hidden="true" />
          <span>Rename</span>
        </DialogTrigger>
        <DialogBackdrop :class="modalBackdrop()" />
        <DialogContent :class="modalCard('fixed inset-0 m-auto h-fit')">
          <DialogTitle class="text-base font-semibold">
            Rename asset
          </DialogTitle>
          <Field>
            <FieldLabel class="sr-only">
              New asset name
            </FieldLabel>
            <Input
              v-model="newName"
              placeholder="New name"
              :data-agent-confirm="`Renames ${asset.path} in the assets directory`"
              :class="input()"
              @keydown.enter="handleRename"
            />
          </Field>
          <div class="flex justify-end gap-2">
            <DialogClose :class="button({ variant: 'secondary' })">
              Cancel
            </DialogClose>
            <Button
              :class="button({ variant: 'primary' })"
              :disabled="busy || !newName.trim()"
              :data-agent-confirm="`Renames ${asset.path} in the assets directory`"
              @click="handleRename"
            >
              Save name
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog v-if="canWrite" v-model:open="deleteOpen">
        <AlertDialogTrigger :class="button({ variant: 'destructive' })">
          <span class="i-ph-trash-duotone" aria-hidden="true" />
          <span>Delete asset</span>
        </AlertDialogTrigger>
        <AlertDialogBackdrop :class="modalBackdrop()" />
        <AlertDialogContent :class="modalCard('fixed inset-0 m-auto h-fit')">
          <AlertDialogTitle class="text-base font-semibold">
            Delete asset
          </AlertDialogTitle>
          <AlertDialogDescription class="text-sm color-muted">
            Are you sure you want to delete <strong class="font-mono color-base">{{ fileNameOf(asset.path) }}</strong>?
          </AlertDialogDescription>
          <div class="flex justify-end gap-2">
            <AlertDialogClose :class="button({ variant: 'secondary' })">
              Cancel
            </AlertDialogClose>
            <AlertDialogClose
              value="confirm"
              :data-agent-confirm="`Permanently deletes ${asset.path} from the assets directory`"
              :class="button({ variant: 'destructive' })"
              :disabled="busy"
              @action="handleDelete"
            >
              Delete permanently
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>

    <div v-if="errorNotice" class="text-xs text-error">
      {{ errorNotice }}
    </div>

    <div class="flex-1" />

    <CodeSnippets v-if="snippets.length" :snippets="snippets" />
  </div>
</template>
