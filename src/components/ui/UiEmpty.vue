<script setup lang="ts">
/**
 * 轻量空态：一句标题 + 一句引导，不再用大插画占屏（Spec 空态规范）。
 * 尺寸 sm 用于卡片内小空区，md 用于整块内容区。
 */
withDefaults(
  defineProps<{
    title: string
    description?: string
    size?: 'sm' | 'md'
  }>(),
  { description: '', size: 'md' }
)
</script>

<template>
  <div class="ui-empty" :class="`ui-empty--${size}`">
    <span v-if="$slots.icon" class="ui-empty__icon" aria-hidden="true">
      <slot name="icon" />
    </span>
    <strong class="ui-empty__title">{{ title }}</strong>
    <small v-if="description" class="ui-empty__desc">{{ description }}</small>
    <div v-if="$slots.default" class="ui-empty__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="less">
.ui-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 12px;
  text-align: center;

  &__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 46px;
    height: 46px;
    margin-bottom: 8px;
    color: #4f83d8;
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: 50%;
    background: linear-gradient(180deg, #f4f8ff, #eef3fc);
    box-shadow: 0 8px 20px rgba(31, 64, 120, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9);
  }

  &__title {
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    line-height: 1.4;
    color: var(--ui-label, #1d1d1f);
  }

  &__desc {
    max-width: 280px;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.5;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }

  &--sm {
    padding: 8px;
  }

  &--sm &__icon {
    width: 36px;
    height: 36px;
    margin-bottom: 6px;
  }
}

@media (prefers-color-scheme: dark) {
  :root:not([data-ui-theme='light']) .ui-empty {
    &__icon {
      color: #6aa9ff;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.04));
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
    }
  }
}
</style>
