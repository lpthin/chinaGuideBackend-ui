<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { trapTabKey, useOverlayLayer } from './overlay'

/**
 * 居中玻璃 Sheet（macOS 式）：轻量确认、简短设置、说明面板。
 * 底部固定 取消 / 完成；Esc、点遮罩可关闭；焦点进入面板并在 Tab 内循环。
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    width?: number | string
    confirmText?: string
    cancelText?: string
    showFooter?: boolean
    showCancel?: boolean
    loading?: boolean
    closeOnBackdrop?: boolean
    closeOnEsc?: boolean
    confirmDisabled?: boolean
  }>(),
  {
    title: '',
    width: 468,
    confirmText: '完成',
    cancelText: '取消',
    showFooter: true,
    showCancel: true,
    loading: false,
    closeOnBackdrop: true,
    closeOnEsc: true,
    confirmDisabled: false
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  confirm: []
  cancel: []
}>()

const panelRef = ref<HTMLElement | null>(null)
const uid = `ui-sheet-${Math.random().toString(36).slice(2, 8)}`

const panelWidth = computed(() => (typeof props.width === 'number' ? `${props.width}px` : props.width))

function requestClose() {
  emit('update:open', false)
  emit('cancel')
}

function onBackdrop() {
  if (props.closeOnBackdrop) requestClose()
}

function onConfirm() {
  if (props.loading || props.confirmDisabled) return
  emit('confirm')
}

const layer = useOverlayLayer(() => props.open, requestClose, {
  lockScroll: true,
  escape: props.closeOnEsc,
  onOpen: () => {
    nextTick(() => panelRef.value?.focus())
  }
})
layer.setClose(requestClose)

watch(
  () => props.open,
  (open) => {
    if (open) nextTick(() => panelRef.value?.focus())
  }
)
</script>

<template>
  <Teleport to="body">
    <Transition name="ui-backdrop">
      <div v-if="open" class="ui-sheet-backdrop" aria-hidden="true" @click="onBackdrop" />
    </Transition>
    <Transition name="ui-sheet">
      <section
        v-if="open"
        ref="panelRef"
        class="ui-sheet"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? uid : undefined"
        tabindex="-1"
        :style="{ width: panelWidth }"
        @keydown="trapTabKey($event, panelRef)"
      >
        <header class="ui-sheet__head">
          <h2 v-if="title" :id="uid" class="ui-sheet__title">{{ title }}</h2>
        </header>
        <div class="ui-sheet__body">
          <slot :close="requestClose" />
        </div>
        <footer v-if="showFooter" class="ui-sheet__foot">
          <slot name="footer" :close="requestClose" :confirm="onConfirm">
            <button v-if="showCancel" type="button" class="ui-sheet__cancel" @click="requestClose">
              {{ cancelText }}
            </button>
            <button
              type="button"
              class="ui-sheet__confirm"
              :disabled="loading || confirmDisabled"
              :aria-busy="loading || undefined"
              @click="onConfirm"
            >
              <span v-if="loading" class="ui-sheet__spinner" aria-hidden="true" />
              {{ confirmText }}
            </button>
          </slot>
        </footer>
      </section>
    </Transition>
  </Teleport>
</template>

<style scoped lang="less">
.ui-sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1900;
  background: var(--ui-backdrop, rgba(20, 30, 50, 0.2));
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}

.ui-sheet {
  position: fixed;
  top: 84px;
  left: 50%;
  z-index: 1901;
  display: flex;
  flex-direction: column;
  width: 468px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 126px);
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-glass-sheet-bg, rgba(250, 251, 255, 0.84));
  border: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: var(--ui-radius-sheet, 16px);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur, 28px)) saturate(var(--ui-glass-sheet-saturate, 180%));
  backdrop-filter: blur(var(--ui-glass-sheet-blur, 28px)) saturate(var(--ui-glass-sheet-saturate, 180%));
  font-family: var(--ui-font-family, inherit);
  transform: translateX(-50%) translateY(0) scale(1);

  &:focus {
    outline: none;
  }

  &__head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 42px;
    padding: 0 18px;
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--ui-label, #1d1d1f);
  }

  &__body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 13px;
    padding: 14px 16px 16px;
    overflow-y: auto;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.6;
  }

  &__foot {
    flex: none;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 16px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__cancel,
  &__confirm {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 28px;
    padding: 0 15px;
    border-radius: var(--ui-radius-btn, 7px);
    font-family: inherit;
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

    &:active:not(:disabled) {
      transform: scale(0.97);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }
  }

  &__cancel {
    border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
    background: var(--ui-control-bg, #ffffff);
    color: var(--ui-label, #1d1d1f);
    box-shadow: var(--ui-shadow-control);

    &:hover {
      background: var(--ui-control-bg-hover, #f7f8fb);
    }
  }

  &__confirm {
    border: 0;
    background: var(--ui-accent-fill, #0071ec);
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);

    &:hover:not(:disabled) {
      background: var(--ui-accent-hover, #0068dc);
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }

  &__spinner {
    width: 11px;
    height: 11px;
    border: 1.6px solid rgba(255, 255, 255, 0.4);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: ui-spin 0.7s linear infinite;
  }
}

@keyframes ui-spin {
  to {
    transform: rotate(360deg);
  }
}

.ui-backdrop-enter-active,
.ui-backdrop-leave-active {
  transition: opacity 0.2s ease;
}

.ui-backdrop-enter-from,
.ui-backdrop-leave-to {
  opacity: 0;
}

.ui-sheet-enter-active {
  transition:
    transform var(--ui-dur-sheet, 0.36s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
    opacity 0.2s ease;
}

.ui-sheet-leave-active {
  transition:
    transform 0.24s ease,
    opacity 0.16s ease;
}

.ui-sheet-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-10px) scale(0.97);
}

.ui-sheet-leave-to {
  opacity: 0;
  transform: translateX(-50%) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .ui-sheet-enter-active,
  .ui-sheet-leave-active,
  .ui-backdrop-enter-active,
  .ui-backdrop-leave-active {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-sheet {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
