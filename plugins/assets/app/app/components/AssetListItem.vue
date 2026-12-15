<script setup lang="ts">
import type { TreeNode } from '../utils/tree'
import { TreeGroup, TreeItem, TreeItemCheckbox, TreeItemIndicator, TreeItemLabel } from '@ui-sdk/vue/tree'
import { computed } from 'vue'
import { TYPE_META } from '../utils/assetType'

defineOptions({ name: 'AssetListItem' })

const props = withDefaults(defineProps<{
  node: TreeNode
  depth?: number
  selectable?: boolean
}>(), { depth: 0 })

const icon = computed(() => (props.node.isFolder
  ? 'i-ph-folder-duotone'
  : TYPE_META[props.node.asset?.type ?? 'other'].icon))

const CHECKBOX_CLASS = 'outline-none border border-base rounded bg-raised inline-flex h-4 w-4 shrink-0 cursor-pointer transition items-center justify-center data-[checked]:border-primary-500 data-[checked]:bg-primary-500 data-[indeterminate]:border-primary-500 data-[indeterminate]:bg-primary-500'
</script>

<template>
  <TreeItem :value="node.path" :label="node.name" class="outline-none group">
    <TreeItemLabel
      class="flex w-full cursor-pointer select-none items-center gap-2 border-b border-base px-4 py-1 text-sm hover:bg-active data-[selected]:bg-active group-focus-visible:ring-2 group-focus-visible:ring-inset group-focus-visible:ring-primary-500/40"
      :style="{ paddingLeft: `${1 + depth * 1.25}rem` }"
    >
      <TreeItemCheckbox v-if="selectable" v-slot="{ state }" :class="CHECKBOX_CLASS">
        <span v-if="state.checked === 'indeterminate'" class="i-ph-minus-bold text-micro text-white mt--1px" aria-hidden="true" />
        <span v-else-if="state.checked" class="i-ph-check-bold text-micro text-white mt--1px" aria-hidden="true" />
      </TreeItemCheckbox>
      <span :class="icon" aria-hidden="true" />
      <span class="flex-1 truncate text-left font-mono">{{ node.name }}</span>
      <TreeItemIndicator v-if="node.isFolder" v-slot="{ state }">
        <span class="i-ph-caret-right block transition" :class="state.expanded ? 'rotate-90' : ''" aria-hidden="true" />
      </TreeItemIndicator>
    </TreeItemLabel>
    <TreeGroup v-if="node.isFolder">
      <AssetListItem
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :depth="depth + 1"
        :selectable="selectable"
      />
    </TreeGroup>
  </TreeItem>
</template>
