<script setup lang="ts">
import type { AssetInfo, AssetType } from './connect'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/vue/alert-dialog'
import { Button } from '@ui-sdk/vue/button'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/vue/dialog'
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { createFileInputController, FileInput, FileInputDropzone } from '@ui-sdk/vue/file-input'
import { Input } from '@ui-sdk/vue/input'
import { Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/vue/resizable'
import { computed, onMounted, ref } from 'vue'
import AssetDetails from './components/AssetDetails.vue'
import AssetGrid from './components/AssetGrid.vue'
import AssetTree from './components/AssetTree.vue'
import Toolbar from './components/Toolbar.vue'
import TypeFilter from './components/TypeFilter.vue'
import { useAssets } from './composables/useAssets'
import { useLocalStorage } from './composables/useLocalStorage'
import { useUpload } from './composables/useUpload'
import {
  button,
  connectionBody,
  connectionGlyph,
  connectionPanel,
  connectionState,
  connectionTitle,
  input,
  modalBackdrop,
  modalCard,
  resizableHandle,
} from './design'
import { ASSET_TYPES } from './utils/assetType'

type ViewMode = 'grid' | 'list'

const DEFAULT_PANEL_PERCENT = 38

const { assets, capabilities, loading, error, isStatic, status, rpc, connect, refresh } = useAssets()
onMounted(connect)

const view = useLocalStorage<ViewMode>('devframes:plugin:assets:view', 'grid')
const panelSize = useLocalStorage<number>('devframes:plugin:assets:panelSize', DEFAULT_PANEL_PERCENT)
const search = ref('')
const typeState = ref<Partial<Record<AssetType, boolean>>>({})
const selected = ref<AssetInfo | undefined>()
const selectedPaths = ref<Set<string>>(new Set())
const mkdirOpen = ref(false)
const newFolderName = ref('')
const bulkDeleteOpen = ref(false)
const fileInput = createFileInputController()

const { uploading, errors: uploadErrors, uploadFiles } = useUpload(rpc, () => void refresh())

const canWrite = computed(() => capabilities.value?.write ?? false)
const readOnly = computed(() => !canWrite.value && !loading.value)

const connState = computed(() => connectionState(status.value))
const banner = computed(() => error.value ?? (uploadErrors.value.length
  ? uploadErrors.value.join(' · ')
  : null))

const typeItems = computed(() => {
  const counts = new Map<AssetType, number>()
  for (const asset of assets.value ?? [])
    counts.set(asset.type, (counts.get(asset.type) ?? 0) + 1)
  return ASSET_TYPES
    .filter(type => counts.has(type))
    .map(type => ({
      type,
      count: counts.get(type)!,
      checked: typeState.value[type] !== false,
    }))
})

const filtered = computed(() => {
  const list = assets.value ?? []
  const query = search.value.trim().toLowerCase()
  return list.filter((asset) => {
    if (typeState.value[asset.type] === false)
      return false
    if (query && !asset.path.toLowerCase().includes(query))
      return false
    return true
  })
})

function toggleType(type: AssetType): void {
  typeState.value = { ...typeState.value, [type]: typeState.value[type] === false }
}

function toggleSelect(path: string): void {
  const next = new Set(selectedPaths.value)
  if (next.has(path))
    next.delete(path)
  else
    next.add(path)
  selectedPaths.value = next
}

function onFilesChosen(files: File[]): void {
  if (!files.length || !canWrite.value)
    return
  void uploadFiles(files.map(file => ({ file, targetPath: file.name })))
  fileInput.clear()
}

async function handleBulkDelete(): Promise<void> {
  if (!rpc.value)
    return
  await rpc.value.call('devframes:plugin:assets:delete', {
    paths: Array.from(selectedPaths.value),
  })
  selectedPaths.value = new Set()
  await refresh()
}

async function handleMkdir(): Promise<void> {
  if (!rpc.value || !newFolderName.value.trim())
    return
  await rpc.value.call('devframes:plugin:assets:mkdir', {
    path: newFolderName.value.trim(),
  })
  newFolderName.value = ''
  mkdirOpen.value = false
  await refresh()
}

function onLayoutCommit(layout: number[]): void {
  if (typeof layout[1] === 'number' && layout[1] > 0)
    panelSize.value = Math.round(layout[1])
}

function reload(): void {
  location.reload()
}
</script>

<template>
  <div v-if="connState" :class="connectionPanel('h-screen')">
    <span :class="[connectionGlyph(connState.spin), connState.icon]" />
    <div :class="connectionTitle()">
      {{ connState.title }}
    </div>
    <div :class="connectionBody()">
      {{ connState.body }}
    </div>
    <Button v-if="connState.reloadable" :class="button({ variant: 'primary' })" @click="reload">
      Reload
    </Button>
  </div>

  <div v-else class="flex h-screen flex-col bg-base color-base">
    <Toolbar
      v-model:search="search"
      v-model:view="view"
      :total="assets?.length ?? 0"
      :filtered="filtered.length"
      :can-write="canWrite"
      :is-static="isStatic"
      :read-only="readOnly"
      :uploading="uploading"
      :selected-count="selectedPaths.size"
      @upload="fileInput.open()"
      @new-folder="mkdirOpen = true"
      @bulk-delete="bulkDeleteOpen = true"
      @clear-selection="selectedPaths = new Set()"
    />

    <TypeFilter :items="typeItems" @toggle="toggleType" />

    <div v-if="banner" class="shrink-0 border-b border-base bg-error/10 px-3 py-1 text-xs text-error">
      {{ banner }}
    </div>

    <Resizable
      v-if="selected"
      class="flex min-h-0 flex-1"
      @layout-commit="onLayoutCommit"
    >
      <ResizablePanel id="assets-browser" :min-size="30" class="min-h-0 overflow-auto">
        <main class="min-h-full">
          <div v-if="loading" class="flex h-full items-center justify-center op-fade text-sm">
            Loading assets…
          </div>
          <div v-else-if="filtered.length === 0" class="flex h-full items-center justify-center op-fade text-sm">
            No assets found.
          </div>
          <AssetGrid
            v-else-if="view === 'grid'"
            :assets="filtered"
            :selectable="canWrite"
            :selected-paths="selectedPaths"
            @select-toggle="toggleSelect"
            @select="selected = $event"
          />
          <AssetTree
            v-else
            :assets="filtered"
            :selected-path="selected?.path"
            :selectable="canWrite"
            :selected-paths="selectedPaths"
            @select-toggle="toggleSelect"
            @select="selected = $event"
          />
        </main>
      </ResizablePanel>

      <ResizableHandle aria-label="Resize details panel" :class="resizableHandle()" />

      <ResizablePanel
        id="assets-details"
        :default-size="panelSize"
        min-size="320px"
        max-size="900px"
        class="min-h-0 overflow-y-auto bg-base"
      >
        <aside class="h-full min-h-0">
          <AssetDetails
            :asset="selected"
            :rpc="rpc"
            :can-write="canWrite"
            @close="selected = undefined"
            @changed="() => void refresh()"
          />
        </aside>
      </ResizablePanel>
    </Resizable>

    <main v-else class="min-h-0 flex-1 overflow-auto">
      <div v-if="loading" class="flex h-full items-center justify-center op-fade text-sm">
        Loading assets…
      </div>
      <div v-else-if="filtered.length === 0" class="flex h-full items-center justify-center op-fade text-sm">
        No assets found.
      </div>
      <AssetGrid
        v-else-if="view === 'grid'"
        :assets="filtered"
        :selectable="canWrite"
        :selected-paths="selectedPaths"
        @select-toggle="toggleSelect"
        @select="selected = $event"
      />
      <AssetTree
        v-else
        :assets="filtered"
        :selected-path="undefined"
        :selectable="canWrite"
        :selected-paths="selectedPaths"
        @select-toggle="toggleSelect"
        @select="selected = $event"
      />
    </main>

    <FileInput
      v-if="canWrite"
      multiple
      :controller="fileInput"
      aria-label="Upload asset files"
      @value-change="onFilesChosen"
    >
      <FileInputDropzone
        target="document"
        class="pointer-events-none fixed inset-0 z-drawer-content hidden items-center justify-center bg-base/80 backdrop-blur-sm data-[dragging]:flex"
      >
        <div class="flex flex-col items-center gap-2 rounded-xl border-2 border-active border-dashed px-10 py-8 text-lg color-active">
          <span class="i-ph-cloud-arrow-up-duotone text-3xl" aria-hidden="true" />
          <span>Drop files to upload</span>
        </div>
      </FileInputDropzone>
    </FileInput>

    <Dialog v-model:open="mkdirOpen">
      <DialogBackdrop :class="modalBackdrop()" />
      <DialogContent keep-mounted :class="modalCard('fixed inset-0 m-auto h-fit')">
        <DialogTitle class="text-base font-semibold">
          New folder
        </DialogTitle>
        <Field>
          <FieldLabel class="sr-only">
            Folder name
          </FieldLabel>
          <Input
            v-model="newFolderName"
            placeholder="Folder name"
            :class="input()"
            @keydown.enter="handleMkdir"
          />
        </Field>
        <div class="flex justify-end gap-2">
          <DialogClose :class="button({ variant: 'secondary' })">
            Cancel
          </DialogClose>
          <Button
            :class="button({ variant: 'primary' })"
            :disabled="!newFolderName.trim()"
            @click="handleMkdir"
          >
            Create folder
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <AlertDialog v-model:open="bulkDeleteOpen">
      <AlertDialogBackdrop :class="modalBackdrop()" />
      <AlertDialogContent keep-mounted :class="modalCard('fixed inset-0 m-auto h-fit')">
        <AlertDialogTitle class="text-base font-semibold">
          Delete assets
        </AlertDialogTitle>
        <AlertDialogDescription class="text-sm color-muted">
          Are you sure you want to delete {{ selectedPaths.size }} asset(s)?
        </AlertDialogDescription>
        <div class="flex justify-end gap-2">
          <AlertDialogClose :class="button({ variant: 'secondary' })">
            Cancel
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            :data-agent-confirm="`Permanently deletes ${selectedPaths.size} selected asset(s) from the assets directory`"
            :class="button({ variant: 'destructive' })"
            @action="handleBulkDelete"
          >
            Delete permanently
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
