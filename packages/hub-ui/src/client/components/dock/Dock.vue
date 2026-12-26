<script setup lang="ts">
import type { DocksContext } from '@devframes/hub/client'
import type { CSSProperties } from 'vue'
import type { DockLayout } from './dock-layout'
import { useEventListener, useFocusWithin, whenever } from '@vueuse/core'
import { computed, onMounted, reactive, ref, useTemplateRef, watch } from 'vue'
import { BUILTIN_ENTRY_CLIENT_AUTH_NOTICE } from '../../constants'
import { t } from '../../i18n'
import { docksSplitGroupsWithCapacity, getEntryGroup, resolveNextRecentDockIds, resolveRecentDockEntries } from '../../state/dock-settings'
import { setDocksOverflowPanel, useDocksGroupPanel } from '../../state/floating-tooltip'
import { useSettings } from '../../state/settings-defaults'
import { useIsRpcTrusted } from '../../utils/useIsRpcTrusted'
import { useRpcConnectionFailure } from '../../utils/useRpcConnectionFailure'
import { useSafeArea } from '../../utils/useSafeArea'
import BrandMark from '../icons/BrandMark.vue'
import {
  dockLayoutCssVars,
  resolveDockAnchor,
  resolveDockEdge,
  resolveDockLayout,
  resolveViewportMargins,
  snapDockPercent,
} from './dock-layout'
import DockEntries from './DockEntries.vue'
import DockEntriesWithCategories from './DockEntriesWithCategories.vue'
import DockOverflowButton from './DockOverflowButton.vue'

const props = defineProps<{
  context: DocksContext
  /**
   * Override individual dock layout tunables (bar height, item capacity,
   * viewport margin, snapping, ...). Merged over `DEFAULT_DOCK_LAYOUT`.
   */
  layout?: Partial<DockLayout>
}>()

// Here we directly destructure is as we don't expect context to be changed
const context = props.context

const layout = computed(() => resolveDockLayout(props.layout))

const isSafari = navigator.userAgent.includes('Safari') && !navigator.userAgent.includes('Chrome')

const anchorEl = useTemplateRef<HTMLDivElement>('anchorEl')

const safeArea = useSafeArea(anchorEl)

// Effective spacing from the viewport edge: device safe-area insets plus the
// configured viewport margin. Passed down to the panel so both stay in sync.
const panelMargins = computed(() => resolveViewportMargins(safeArea.value, layout.value))

const dockEl = useTemplateRef<HTMLDivElement>('dockEl')
const { focused: isFocused } = useFocusWithin(dockEl)

const recalculateCounter = ref(0)
const isHovering = ref(false)

const windowSize = reactive({
  width: window.innerWidth,
  height: window.innerHeight,
})
const draggingOffset = reactive({ x: 0, y: 0 })
const mousePosition = reactive({ x: 0, y: 0 })

function onPointerDown(e: PointerEvent) {
  if (!dockEl.value)
    return
  context.panel.isDragging = true
  const { left, top, width, height } = dockEl.value!.getBoundingClientRect()
  draggingOffset.x = e.clientX - left - width / 2
  draggingOffset.y = e.clientY - top - height / 2
}

const isRpcTrusted = useIsRpcTrusted(context, (isTrusted) => {
  if (isTrusted && context.docks.selected?.id === BUILTIN_ENTRY_CLIENT_AUTH_NOTICE.id) {
    context.docks.switchEntry(null)
  }
  else if (!isTrusted) {
    // On revocation: close current tab and panel
    context.docks.switchEntry(null)
    context.panel.session.open = false
  }
})

const { failed: rpcConnectionFailed } = useRpcConnectionFailure(context)

const groupedEntries = computed(() => context.docks.groupedEntries)

const settings = useSettings(context)

// The recent docks: the entries last selected from beyond the bar (the
// overflow popover or a group popover), raised into their own slots after the
// visible items so they stay one click away. Persisted per-tab in the session
// store (newest first); ids that no longer map to a raisable entry drop out.
// `recentDockId` is the older single-entry field, read until a tab writes
// `recentDockIds`.
const recentEntries = computed(() => {
  const session = context.panel.session
  return resolveRecentDockEntries({
    entries: context.docks.entries,
    groups: groupedEntries.value,
    recentIds: session.recentDockIds ?? (session.recentDockId
      ? [session.recentDockId]
      : []),
    limit: settings.value.docksRecentLimit,
    settings: settings.value,
    whenContext: context.when.context,
  })
})

const splitEntries = computed(() => {
  return docksSplitGroupsWithCapacity(groupedEntries.value, layout.value.maxVisibleItems, recentEntries.value)
})

const selectedEntry = computed(() => {
  return context.docks.selected
})

// The bar marks the selection only while its panel shows: a toggle action
// hides the panel, and a click on the hidden view then reopens it.
const barSelectedEntry = computed(() => {
  return context.panel.session.open ? selectedEntry.value : null
})

// Remember a recent dock whenever the selection lands on an entry that has
// no slot on the bar as currently rendered (grouped members always; top-level
// entries when picked from the overflow popover). Observing the selection
// (rather than the bar's own click handlers) also covers selections made via
// the command palette, an RPC activation, or the session restore.
watch(selectedEntry, (entry) => {
  if (!entry)
    return
  context.panel.session.recentDockIds = resolveNextRecentDockIds({
    groups: groupedEntries.value,
    capacity: layout.value.maxVisibleItems,
    recentEntries: recentEntries.value,
    selected: entry,
    selectedIsGroupMember: !!getEntryGroup(context.docks.entries, entry),
    limit: settings.value.docksRecentLimit,
  })
  context.panel.session.recentDockId = undefined
})

onMounted(async () => {
  windowSize.width = window.innerWidth
  windowSize.height = window.innerHeight

  useEventListener(window, 'resize', () => {
    windowSize.width = window.innerWidth
    windowSize.height = window.innerHeight
  })

  useEventListener(window, 'pointermove', (e: PointerEvent) => {
    if (!context.panel.isDragging)
      return

    const store = context.panel.store

    const x = e.clientX - draggingOffset.x
    const y = e.clientY - draggingOffset.y

    if (Number.isNaN(x) || Number.isNaN(y))
      return

    mousePosition.x = x
    mousePosition.y = y

    store.position = resolveDockEdge({
      x,
      y,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      layout: layout.value,
    })

    store.left = snapDockPercent(x / window.innerWidth * 100, layout.value)
    store.top = snapDockPercent(y / window.innerHeight * 100, layout.value)
  })
  useEventListener(window, 'pointerup', () => {
    context.panel.isDragging = false
  })
  useEventListener(window, 'pointerleave', () => {
    context.panel.isDragging = false
  })
})

const anchorPos = computed(() => {
  // eslint-disable-next-line ts/no-unused-expressions
  recalculateCounter.value

  const store = context.panel.store

  return resolveDockAnchor({
    edge: store.position,
    leftPercent: store.left,
    topPercent: store.top,
    viewportWidth: windowSize.width,
    viewportHeight: windowSize.height,
    dockWidth: dockEl.value?.clientWidth || 0,
    dockHeight: dockEl.value?.clientHeight || 0,
    margins: panelMargins.value,
  })
})

let _timer: ReturnType<typeof setTimeout> | null = null
function bringUp() {
  isHovering.value = true
  if (context.panel.store.inactiveTimeout < 0)
    return
  if (_timer)
    clearTimeout(_timer)
  _timer = setTimeout(() => {
    isHovering.value = false
  }, +context.panel.store.inactiveTimeout || 0)
}

const isHidden = computed(() => false)

// An open group menu popover anchors to a dock-bar button, so collapsing the rail
// out from under it would leave the menu floating, detached from its trigger.
const docksGroupPanel = useDocksGroupPanel()

const isMinimized = computed(() => {
  if (!settings.value.autoCollapseEdgeToolbar)
    return false
  if (context.panel.store.inactiveTimeout < 0)
    return false
  if (isFocused.value)
    return false
  if (docksGroupPanel.value)
    return false
  // Keep an active tool's button in sight while it hides the panel.
  if (context.when.context.dockActionActive)
    return false
  if (context.panel.store.inactiveTimeout === 0)
    return true
  // @ts-expect-error compatibility
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || navigator.msMaxTouchPoints > 0
  return !context.panel.isDragging
    && !context.panel.session.open
    && !isHovering.value
    && !isTouchDevice
    && context.panel.store.inactiveTimeout
})

const anchorStyle = computed<CSSProperties>(() => {
  return {
    ...dockLayoutCssVars(layout.value),
    left: `${anchorPos.value.left}px`,
    top: `${anchorPos.value.top}px`,
    pointerEvents: isHidden.value ? 'none' : 'auto',
  }
})

const panelStyle = computed(() => {
  const style: any = {
    transform: context.panel.isVertical
      ? `translate(-50%, -50%) rotate(90deg)`
      : `translate(-50%, -50%)`,
  }
  if (isHidden.value) {
    style.opacity = 0
    style.pointerEvents = 'none'
  }
  if (context.panel.isDragging)
    style.transition = 'none !important'
  return style
})

whenever(isMinimized, () => {
  setDocksOverflowPanel(null)
})

onMounted(() => {
  if (context.panel.session.open && !isRpcTrusted.value)
    context.panel.session.open = false
  if (isRpcTrusted.value)
    bringUp()
  recalculateCounter.value++
})
</script>

<template>
  <div
    id="devframes-anchor"
    ref="anchorEl"
    :style="[anchorStyle]"
    :class="{
      'devframes-horizontal': !context.panel.isVertical,
      'devframes-vertical': context.panel.isVertical,
      'devframes-minimized': isMinimized,
    }"
    class="color-base"
    @mousemove="bringUp"
  >
    <div
      v-if="!isSafari"
      id="devframes-glowing"
      :class="context.panel.isDragging ? 'op60!' : ''"
    />
    <slot
      :context="context"
      :dock-el="dockEl"
      :selected="context.docks.selected"
      :panel-margins="panelMargins"
      :layout="layout"
    />
    <div
      id="devframes-dock-container"
      ref="dockEl"
      :style="panelStyle"
    >
      <div
        id="devframes-dock"
        @pointerdown="onPointerDown"
      >
        <div
          aria-hidden="true"
          class="pointer-events-none w-3 h-3 absolute left-1/2 top-1/2 translate-x--1/2 translate-y--1/2 transition-opacity duration-300"
          :class="[
            isMinimized ? 'op100' : 'op0',
            context.panel.isVertical ? 'rotate-270' : 'rotate-0',
          ]"
        >
          <BrandMark class="w-full h-full" />
          <div v-if="!isRpcTrusted" class="i-ph-warning-fill text-amber absolute bottom-0 right--1px w-1.5 h-1.5" />
        </div>
        <div
          v-if="!isRpcTrusted"
          :inert="!!isMinimized"
          :aria-hidden="!!isMinimized"
          class="transition duration-300 delay-200 ma"
          :class="isMinimized ? 'opacity-0 pointer-events-none ws-nowrap text-sm text-orange of-hidden' : 'opacity-100'"
        >
          <button
            class="transition rounded-full px4"
            @click="context.docks.toggleEntry(BUILTIN_ENTRY_CLIENT_AUTH_NOTICE.id)"
          >
            <div class="flex items-center gap-1">
              <div
                class="i-ph-warning-fill text-amber flex-none"
                :class="context.panel.isVertical ? 'rotate-270' : 'rotate-0'"
              />
              <div class="ws-nowrap text-amber">
                {{ rpcConnectionFailed ? t('dock.connectionError') : t('dock.unauthorized') }}
              </div>
            </div>
          </button>
        </div>
        <div
          v-if="isRpcTrusted"
          :inert="!!isMinimized"
          :aria-hidden="!!isMinimized"
          :class="isMinimized ? 'opacity-0 pointer-events-none' : 'opacity-100'"
          class="transition duration-200 flex items-center w-full h-full justify-center px1 overflow-hidden"
        >
          <DockEntriesWithCategories
            :context="context"
            :groups="splitEntries.visible"
            :is-vertical="context.panel.isVertical"
            :selected="barSelectedEntry"
            @select="(e) => context.docks.switchEntry(e?.id)"
          />

          <template v-if="splitEntries.recent.length > 0">
            <div class="border-base m1 h-20px w-px border-r-1.5" />
            <DockEntries
              :context="context"
              :entries="splitEntries.recent"
              :is-vertical="context.panel.isVertical"
              :selected="barSelectedEntry"
              @select="(e) => context.docks.switchEntry(e?.id)"
            />
          </template>
          <template v-if="splitEntries.overflow.length > 0">
            <div v-if="splitEntries.recent.length === 0" class="border-base m1 h-20px w-px border-r-1.5" />
            <DockOverflowButton
              :context="context"
              :is-vertical="context.panel.isVertical"
              :groups="splitEntries.overflow"
              :selected="barSelectedEntry"
              @select="(e) => context.docks.switchEntry(e?.id)"
              @activity="bringUp"
            />
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
