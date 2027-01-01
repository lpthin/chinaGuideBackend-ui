<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface UiSegmentedOption {
  label: string
  value: string | number
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number
    options: UiSegmentedOption[]
    size?: 'sm' | 'md'
    ariaLabel?: string
  }>(),
  { size: 'sm', ariaLabel: '' }
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number]
  change: [value: string | number]
}>()

const rootRef = ref<HTMLElement | null>(null)
const thumbReady = ref(false)
const thumbLeft = ref(0)
const thumbWidth = ref(0)

const thumbStyle = computed(() => ({
  width: `${thumbWidth.value}px`,
  transform: `translateX(${thumbLeft.value}px)`
}))

function measure() {
  const root = rootRef.value
  if (!root) return
  const active = root.querySelector<HTMLElement>('[aria-checked="true"]')
  if (!active || !active.offsetWidth) {
    thumbReady.value = false
    return
  }
  thumbLeft.value = active.offsetLeft
  thumbWidth.value = active.offsetWidth
  thumbReady.value = true
}

function select(option: UiSegmentedOption) {
  if (option.disabled || option.value === props.modelValue) return
  emit('update:modelValue', option.value)
  emit('change', option.value)
}

function onKeydown(event: KeyboardEvent) {
  const options = props.options.filter((item) => !item.disabled)
  if (!options.length) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  const current = options.findIndex((item) => item.value === props.modelValue)
  const step = event.key === 'ArrowRight' ? 1 : -1
  const next = options[(Math.max(0, current) + step + options.length) % options.length]
  select(next)
  nextTick(() => {
    rootRef.value?.querySelectorAll<HTMLElement>('.ui-segmented__item')[props.options.indexOf(next)]?.focus()
  })
}

onMounted(() => {
  nextTick(measure)
  // 选项尺寸由内容/字体决定，模型切换与窗口 size 变化时重测即可；不用 ResizeObserver，避免测试环境 mock 差异
  if (typeof window !== 'undefined') window.addEventListener('resize', measure)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('resize', measure)
})

watch(
  () => [props.modelValue, props.options.length],
  () => nextTick(measure)
)
</script>

<template>
  <div
    ref="rootRef"
    class="ui-segmented"
    :class="[`ui-segmented--${size}`, { 'is-ready': thumbReady }]"
    role="radiogroup"
    :aria-label="ariaLabel || undefined"
    @keydown="onKeydown"
  >
    <span class="ui-segmented__thumb" :style="thumbStyle" aria-hidden="true" />
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      class="ui-segmented__item"
      :aria-checked="option.value === modelValue"
      :disabled="option.disabled"
      :tabindex="option.value === modelValue ? 0 : -1"
      @click="select(option)"
    >
      <slot name="option" :option="option">{{ option.label }}</slot>
    </button>
  </div>
</template>

<style scoped lang="less">
.ui-segmented {
  position: relative;
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  max-width: 100%;

  &__thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 0;
    z-index: 0;
    border-radius: var(--ui-radius-sm, 6px);
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(31, 64, 120, 0.14), 0 2px 6px rgba(31, 64, 120, 0.07);
    opacity: 0;
    pointer-events: none;
    transition:
      transform 0.32s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
      width 0.24s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
  }

  &.is-ready .ui-segmented__thumb {
    opacity: 1;
  }

  &__item {
    position: relative;
    z-index: 1;
    min-width: 44px;
    height: 22px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--ui-radius-sm, 6px);
    background: transparent;
    color: var(--ui-label, #1d1d1f);
    font-family: inherit;
    font-size: 12px;
    font-weight: 400;
    line-height: 1;
    letter-spacing: -0.005em;
    white-space: nowrap;
    cursor: pointer;
    transition:
      color var(--ui-dur-fast, 0.16s) ease,
      background var(--ui-dur-fast, 0.16s) ease;

    &:hover:not(:disabled):not([aria-checked='true']) {
      background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
    }

    &[aria-checked='true'] {
      font-weight: 500;
    }

    &:disabled {
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      cursor: not-allowed;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 1px;
    }
  }

  &--md &__item {
    height: 26px;
    padding: 0 12px;
    font-size: 13px;
  }
}

@media (prefers-color-scheme: dark) {
  :root:not([data-ui-theme='light']) .ui-segmented {
    &__thumb {
      background: #636366;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 2px 8px rgba(0, 0, 0, 0.25);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-segmented__thumb,
  .ui-segmented__item {
    transition: none;
  }
}
</style>
