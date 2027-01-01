<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { useOverlayLayer } from './overlay'

type PopoverPlacement = 'bottom-end' | 'bottom-start' | 'bottom' | 'top-end' | 'top-start'

const props = withDefaults(
  defineProps<{
    open?: boolean
    placement?: PopoverPlacement
    width?: number | string
    offset?: number
    disabled?: boolean
    matchWidth?: boolean
    closeOnContentClick?: boolean
    ariaLabel?: string
  }>(),
  {
    open: undefined,
    placement: 'bottom-end',
    width: undefined,
    offset: 6,
    disabled: false,
    matchWidth: false,
    closeOnContentClick: false,
    ariaLabel: ''
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  'open-change': [value: boolean]
}>()

const innerOpen = ref(false)
const triggerRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const position = ref({ top: 0, left: 0, width: '' as string, placement: 'bottom' as 'bottom' | 'top' })
const positioned = ref(false)

const isOpen = computed(() => (props.open === undefined ? innerOpen.value : props.open))

function setOpen(next: boolean) {
  if (props.disabled && next) return
  if (props.open === undefined) innerOpen.value = next
  emit('update:open', next)
  emit('open-change', next)
  if (!next) positioned.value = false
}

function toggle() {
  setOpen(!isOpen.value)
}

function close() {
  if (isOpen.value) setOpen(false)
}

function onTriggerClick() {
  if (props.disabled) return
  toggle()
}

function onPanelClick() {
  if (props.closeOnContentClick) close()
}

function computePosition() {
  const trigger = triggerRef.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const panel = panelRef.value
  const gap = props.offset
  const panelWidth = props.matchWidth ? rect.width : panel?.offsetWidth || (typeof props.width === 'number' ? props.width : 0)
  const panelHeight = panel?.offsetHeight || 0
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800

  const alignStart = props.placement.endsWith('-start')
  const alignCenter = props.placement === 'bottom'
  let left = alignCenter ? rect.left + rect.width / 2 - panelWidth / 2 : alignStart ? rect.left : rect.right - panelWidth
  left = Math.max(8, Math.min(left, viewportW - panelWidth - 8))

  const wantsTop = props.placement.startsWith('top')
  const bottomTop = rect.bottom + gap
  const topTop = rect.top - gap - panelHeight
  const actualPlacement: 'bottom' | 'top' =
    wantsTop || (bottomTop + panelHeight > viewportH - 8 && topTop >= 8) ? 'top' : 'bottom'
  const top = Math.max(8, actualPlacement === 'top' ? topTop : bottomTop)

  const styleWidth = props.matchWidth
    ? `${rect.width}px`
    : typeof props.width === 'number'
      ? `${props.width}px`
      : props.width || ''
  position.value = { top, left, width: styleWidth, placement: actualPlacement }
  positioned.value = true
}

const panelStyle = computed(() => ({
  top: `${position.value.top}px`,
  left: `${position.value.left}px`,
  width: position.value.width || undefined,
  visibility: (positioned.value ? 'visible' : 'hidden') as 'visible' | 'hidden'
}))

function onDocumentPointerDown(event: PointerEvent | MouseEvent) {
  const target = event.target as Node | null
  if (!target) return
  if (triggerRef.value?.contains(target) || panelRef.value?.contains(target)) return
  close()
}

function bindGlobalListeners() {
  if (typeof document === 'undefined') return
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  window.addEventListener('resize', computePosition)
  window.addEventListener('scroll', computePosition, true)
}

function unbindGlobalListeners() {
  if (typeof document === 'undefined') return
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  window.removeEventListener('resize', computePosition)
  window.removeEventListener('scroll', computePosition, true)
}

const layer = useOverlayLayer(isOpen, close, { lockScroll: false, escape: true })
layer.setClose(close)

watch(
  isOpen,
  async (open) => {
    if (open) {
      positioned.value = false
      await nextTick()
      computePosition()
      bindGlobalListeners()
    } else {
      unbindGlobalListeners()
    }
  },
  { immediate: true }
)

onBeforeUnmount(unbindGlobalListeners)
</script>

<template>
  <span ref="triggerRef" class="ui-popover__trigger" @click="onTriggerClick">
    <slot name="trigger" :open="isOpen" :toggle="toggle" :close="close" />
  </span>
  <Teleport to="body">
    <Transition name="ui-popover">
      <div
        v-if="isOpen"
        ref="panelRef"
        class="ui-popover__panel"
        :class="`is-${position.placement}`"
        :style="panelStyle"
        role="dialog"
        :aria-label="ariaLabel || undefined"
        @click="onPanelClick"
      >
        <slot :close="close" :open="isOpen" />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="less">
.ui-popover__trigger {
  display: inline-flex;
  max-width: 100%;
}

.ui-popover__panel {
  position: fixed;
  z-index: 1600;
  padding: 5px;
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
  border: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: var(--ui-radius-popper, 12px);
  box-shadow: var(--ui-shadow-popover);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  transform-origin: top right;
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.45;

  &.is-top {
    transform-origin: bottom right;
  }
}

.ui-popover-enter-active,
.ui-popover-leave-active {
  transition:
    opacity var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
}

.ui-popover-enter-from,
.ui-popover-leave-to {
  opacity: 0;
  transform: scale(0.94) translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .ui-popover-enter-active,
  .ui-popover-leave-active {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-popover__panel {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
