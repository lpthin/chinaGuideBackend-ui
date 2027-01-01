<script setup lang="ts">
import { computed, ref } from 'vue'
import UiPopover from './UiPopover.vue'

/**
 * 筛选 Popover：工具栏右侧「筛选」按钮 + 轻量弹层。
 * 高级筛选不再铺一整块面板；筛选字段放默认插槽，底部固定 重置 / 完成。
 */
const props = withDefaults(
  defineProps<{
    label?: string
    title?: string
    activeCount?: number
    width?: number | string
    showReset?: boolean
    showApply?: boolean
    resetText?: string
    applyText?: string
    disabled?: boolean
  }>(),
  {
    label: '筛选',
    title: '',
    activeCount: 0,
    width: 320,
    showReset: true,
    showApply: true,
    resetText: '重置',
    applyText: '完成',
    disabled: false
  }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  reset: []
  apply: []
}>()

const open = ref(false)

const triggerLabel = computed(() => (open.value ? `收起${props.label}` : props.label))

function onOpenChange(value: boolean) {
  open.value = value
  emit('update:open', value)
}

function onReset() {
  emit('reset')
}

function onApply(close: () => void) {
  close()
  emit('apply')
}
</script>

<template>
  <UiPopover
    :open="open"
    :width="width"
    placement="bottom-end"
    :disabled="disabled"
    :aria-label="title || label"
    @update:open="onOpenChange"
  >
    <template #trigger="{ open: isOpen }">
      <button
        type="button"
        class="ui-filter-trigger"
        :class="{ 'is-active': isOpen || props.activeCount > 0 }"
        :disabled="disabled"
        aria-haspopup="dialog"
        :aria-expanded="isOpen"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        <span>{{ triggerLabel }}</span>
        <span v-if="props.activeCount > 0" class="ui-filter-trigger__count">{{ props.activeCount }}</span>
      </button>
    </template>

    <template #default="{ close }">
      <div class="ui-filter-panel">
        <div class="ui-filter-panel__head">
          <strong class="ui-filter-panel__title">{{ props.title || props.label }}</strong>
          <button v-if="showReset" type="button" class="ui-filter-panel__reset" @click="onReset">
            {{ resetText }}
          </button>
        </div>
        <div class="ui-filter-panel__body">
          <slot :close="close" />
        </div>
        <div v-if="$slots.footer || showApply" class="ui-filter-panel__foot">
          <slot name="footer" :close="close">
            <button type="button" class="ui-filter-panel__apply" @click="onApply(close)">
              {{ applyText }}
            </button>
          </slot>
        </div>
      </div>
    </template>
  </UiPopover>
</template>

<style scoped lang="less">
.ui-filter-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md, 32px);
  padding: 0 11px;
  border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
  border-radius: var(--ui-radius-btn, 7px);
  background: var(--ui-control-bg, #ffffff);
  color: var(--ui-label, #1d1d1f);
  font-family: inherit;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 400;
  letter-spacing: -0.005em;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: var(--ui-shadow-control);
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    border-color var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

  svg {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover, #f7f8fb);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &.is-active {
    border-color: var(--ui-accent, #0071ec);
    color: var(--ui-accent-text, #0062ce);

    svg {
      color: var(--ui-accent-text, #0062ce);
    }
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent, #0071ec);
    outline-offset: 2px;
  }

  &__count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--ui-accent-fill, #0071ec);
    color: #ffffff;
    font-size: 10.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.ui-filter-panel {
  min-width: 0;
  padding: 4px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 8px 8px;
  }

  &__title {
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  &__reset {
    padding: 2px 4px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ui-accent-text, #0062ce);
    font-family: inherit;
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 500;
    cursor: pointer;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 2px 8px 8px;
    max-height: min(60vh, 420px);
    overflow: auto;
  }

  &__foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
    padding: 9px 4px 3px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__apply {
    height: 28px;
    padding: 0 15px;
    border: 0;
    border-radius: var(--ui-radius-btn, 7px);
    background: var(--ui-accent-fill, #0071ec);
    color: #ffffff;
    font-family: inherit;
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 500;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

    &:hover {
      background: var(--ui-accent-hover, #0068dc);
    }

    &:active {
      transform: scale(0.97);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-filter-trigger,
  .ui-filter-panel__apply {
    transition: none;
  }
}
</style>
