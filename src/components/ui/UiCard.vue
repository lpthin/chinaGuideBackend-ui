<script setup lang="ts">
/**
 * 内容卡片：全站内容层一律纯白、不透明、不模糊（Spec v1.1 决策）。
 * radius=card（16px，主面板/工作区） / tile（14px，指标卡、小卡）。
 */
withDefaults(
  defineProps<{
    radius?: 'card' | 'tile'
    padding?: 'none' | 'sm' | 'md' | 'lg'
    hoverable?: boolean
    as?: string
  }>(),
  { radius: 'card', padding: 'md', hoverable: false, as: 'section' }
)
</script>

<template>
  <component
    :is="as"
    class="ui-card"
    :class="[`ui-card--${radius}`, `ui-card--pad-${padding}`, { 'is-hoverable': hoverable }]"
  >
    <header v-if="$slots.header" class="ui-card__header">
      <slot name="header" />
    </header>
    <div class="ui-card__body">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="ui-card__footer">
      <slot name="footer" />
    </footer>
  </component>
</template>

<style scoped lang="less">
.ui-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));

  &--card {
    border-radius: var(--ui-radius-card, 16px);
  }

  &--tile {
    border-radius: var(--ui-radius-tile, 14px);
  }

  &.is-hoverable:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &__header {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  &__body {
    flex: 1;
    min-width: 0;
  }

  &__footer {
    flex: none;
  }

  &--pad-none {
    padding: 0;
  }

  &--pad-sm {
    padding: 11px 13px;
  }

  &--pad-md {
    padding: 16px 18px;
  }

  &--pad-lg {
    padding: 20px 22px;
  }

  &--pad-sm .ui-card__header,
  &--pad-md .ui-card__header,
  &--pad-lg .ui-card__header {
    margin-bottom: 12px;
  }

  &--pad-sm .ui-card__footer,
  &--pad-md .ui-card__footer,
  &--pad-lg .ui-card__footer {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-card {
    transition: none;

    &.is-hoverable:hover {
      transform: none;
    }
  }
}
</style>
