<script setup lang="ts">
import type { TreeItemData } from '@ui-sdk/vue/tree'
import type { AssetInfo } from '../connect'
import type { TreeNode } from '../utils/tree'
import { Tree } from '@ui-sdk/vue/tree'
import { computed, ref, watch } from 'vue'
import { buildTree } from '../utils/tree'
import AssetListItem from './AssetListItem.vue'

const props = defineProps<{
  assets: AssetInfo[]
  selectedPath?: string
  selectable: boolean
  selectedPaths: Set<string>
}>()

const emit = defineEmits<{
  selectToggle: [path: string]
  select: [asset: AssetInfo]
}>()

const nodes = computed(() => buildTree(props.assets))

const assetByPath = computed(() => {
  const map = new Map<string, AssetInfo>()
  for (const asset of props.assets)
    map.set(asset.path, asset)
  return map
})

function toTreeItems(list: TreeNode[]): TreeItemData[] {
  return list.map(node => ({
    value: node.path,
    label: node.name,
    ...(node.isFolder
      ? {
          children: toTreeItems(node.children),
        }
      : {}),
  }))
}

const treeItems = computed(() => toTreeItems(nodes.value))

function collectFolders(list: TreeNode[], out: string[] = []): string[] {
  for (const node of list) {
    if (node.isFolder) {
      out.push(node.path)
      collectFolders(node.children, out)
    }
  }
  return out
}

const expanded = ref<string[]>([])
const seenFolders = new Set<string>()

watch(nodes, (list) => {
  const fresh: string[] = []
  for (const path of collectFolders(list)) {
    if (!seenFolders.has(path)) {
      seenFolders.add(path)
      fresh.push(path)
    }
  }
  if (fresh.length) {
    expanded.value = [
      ...expanded.value,
      ...fresh,
    ]
  }
}, { immediate: true })

const checkedPaths = computed(() => Array.from(props.selectedPaths))

function onValueChange(value: string | string[] | null): void {
  if (typeof value !== 'string')
    return
  const asset = assetByPath.value.get(value)
  if (asset)
    emit('select', asset)
}

function onCheckedChange(next: string[]): void {
  const nextSet = new Set(next)
  const paths = new Set([
    ...props.selectedPaths,
    ...nextSet,
  ])
  for (const path of paths) {
    if (props.selectedPaths.has(path) !== nextSet.has(path) && assetByPath.value.has(path))
      emit('selectToggle', path)
  }
}
</script>

<template>
  <Tree
    v-model:expanded="expanded"
    aria-label="Asset files"
    mode="single"
    :items="treeItems"
    :value="selectedPath ?? null"
    :checkable="selectable"
    check-strategy="leaf"
    :checked="checkedPaths"
    @value-change="onValueChange"
    @checked-change="onCheckedChange"
  >
    <AssetListItem
      v-for="node in nodes"
      :key="node.path"
      :node="node"
      :selectable="selectable"
    />
  </Tree>
</template>
