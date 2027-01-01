<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { trapTabKey, useOverlayLayer } from './overlay'

/**
 * 右侧玻璃抽屉：列表行点击后的详情 / 预览 / 轻量编辑统一入口（Spec v1.1 列表交互决策）。
 * 桌面宽 420~480px，移动端自动铺满（max-width: calc(100vw - 12px)）。
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    subtitle?: string
    width?: number | string
    closeOnBackdrop?: boolean
    closeOnEsc?: boolean
  }>(),
  {
    title: '',
    subtitle: '',
    width: 440,
    closeOnBackdrop: true,
    closeOnEsc: true
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  close: []
}>()

const panelRef = ref<HTMLElement | null>(null)
const uid = `ui-drawer-${Math.random().toString(36).slice(2, 8)}`

const panelWidth = computed(() => (typeof props.width === 'number' ? `${props.width}px` : props.width))

function requestClose() {
  emit('update:open', false)
  emit('close')
}

function onBackdrop() {
  if (props.closeOnBackdrop) requestClose()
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
    <Transition name="ui-drawer-backdrop">
      <div v-if="open" class="ui-drawer-backdrop" aria-hidden="true" @click="onBackdrop" />
    </Transition>
    <Transition name="ui-drawer">
      <aside
        v-if="open"
        ref="panelRef"
        class="ui-drawer"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? uid : undefined"
        tabindex="-1"
        :style="{ width: panelWidth }"
        @keydown="trapTabKey($event, panelRef)"
      >
        <header class="ui-drawer__head">
          <slot name="header">
            <div class="ui-drawer__heading">
              <h2 v-if="title" :id="uid" class="ui-drawer__title">{{ title }}</h2>
              <p v-if="subtitle" class="ui-drawer__subtitle">{{ subtitle }}</p>
            </div>
          </slot>
          <button type="button" class="ui-drawer__close" aria-label="关闭抽屉" title="关闭" @click="requestClose">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div class="ui-drawer__body">
          <slot :close="requestClose" />
        </div>
        <footer v-if="$slots.footer" class="ui-drawer__foot">
          <slot name="footer" :close="requestClose" />
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped lang="less">
.ui-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1900;
  background: var(--ui-backdrop, rgba(20, 30, 50, 0.2));
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}

.ui-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 1901;
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 12px);
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-glass-sheet-bg, rgba(250, 251, 255, 0.84));
  border-left: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: 16px 0 0 16px;
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur, 28px)) saturate(var(--ui-glass-sheet-saturate, 180%));
  backdrop-filter: blur(var(--ui-glass-sheet-blur, 28px)) saturate(var(--ui-glass-sheet-saturate, 180%));
  font-family: var(--ui-font-family, inherit);
  transform: translateX(0);

  &:focus {
    outline: none;
  }

  &__head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    min-height: 50px;
    padding: 12px 14px 10px 18px;
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__heading {
    min-width: 0;
  }

  &__title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.012em;
    color: var(--ui-label, #1d1d1f);
  }

  &__subtitle {
    margin: 2px 0 0;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.45;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__close {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
    border-radius: var(--ui-radius-btn, 7px);
    background: var(--ui-control-bg, #ffffff);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    cursor: pointer;
    box-shadow: var(--ui-shadow-control);
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

    &:hover {
      background: var(--ui-control-bg-hover, #f7f8fb);
      color: var(--ui-label, #1d1d1f);
    }

    &:active {
      transform: scale(0.96);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }
  }

  &__body {
    flex: 1;
    min-height: 0;
    padding: 16px 18px 20px;
    overflow-y: auto;
    font-size: var(--ui-font-body, 13px);
    line-height: 1.55;
  }

  &__foot {
    flex: none;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }
}

.ui-drawer-backdrop-enter-active,
.ui-drawer-backdrop-leave-active {
  transition: opacity 0.2s ease;
}

.ui-drawer-backdrop-enter-from,
.ui-drawer-backdrop-leave-to {
  opacity: 0;
}

.ui-drawer-enter-active {
  transition:
    transform var(--ui-dur-sheet, 0.36s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
    opacity 0.2s ease;
}

.ui-drawer-leave-active {
  transition:
    transform 0.24s ease,
    opacity 0.16s ease;
}

.ui-drawer-enter-from,
.ui-drawer-leave-to {
  opacity: 0;
  transform: translateX(100%);
}

@media (prefers-reduced-motion: reduce) {
  .ui-drawer-enter-active,
  .ui-drawer-leave-active,
  .ui-drawer-backdrop-enter-active,
  .ui-drawer-backdrop-leave-active {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-drawer {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
