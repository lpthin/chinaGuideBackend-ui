<script setup lang="ts">
/**
 * 纯白指标卡：圆角图标 + 11.5px 标签 + 22px 等宽读数 + 可选变化提示。
 * 图标由调用方通过 #icon 插槽传入（统一 Lucide 风格 1.75 描边）。
 */
withDefaults(
  defineProps<{
    label: string
    value: string | number
    hint?: string
    trend?: string
    trendTone?: 'up' | 'down' | 'neutral'
    tone?: 'blue' | 'green' | 'indigo' | 'orange'
  }>(),
  { hint: '', trend: '', trendTone: 'up', tone: 'blue' }
)
</script>

<template>
  <div class="ui-stat" :class="`ui-stat--${tone}`">
    <span v-if="$slots.icon" class="ui-stat__icon" aria-hidden="true">
      <slot name="icon" />
    </span>
    <div class="ui-stat__info">
      <small class="ui-stat__label">{{ label }}</small>
      <div class="ui-stat__line">
        <strong class="ui-stat__value">{{ value }}</strong>
        <em v-if="trend" class="ui-stat__trend" :class="`is-${trendTone}`">
          <svg
            v-if="trendTone !== 'neutral'"
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path v-if="trendTone === 'up'" d="m5 12 4.5 4.5L19 7" />
            <path v-else d="M7 7l10 10M17 7v10H7" />
          </svg>
          {{ trend }}
        </em>
      </div>
      <small v-if="hint" class="ui-stat__hint">{{ hint }}</small>
    </div>
  </div>
</template>

<style scoped lang="less">
.ui-stat {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 11px 13px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  box-shadow: var(--ui-shadow-card);

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85);
  }

  &--blue &__icon {
    color: #0071ec;
    background: linear-gradient(180deg, #d4e8ff, #eef5ff);
  }

  &--green &__icon {
    color: var(--ui-green-text, #1f7a36);
    background: linear-gradient(180deg, #d3f4dd, #eefbf2);
  }

  &--indigo &__icon {
    color: #5856d6;
    background: linear-gradient(180deg, #e1ddff, #f2f0ff);
  }

  &--orange &__icon {
    color: var(--ui-orange-text, #b76300);
    background: linear-gradient(180deg, #ffe5c8, #fff5ea);
  }

  &__info {
    min-width: 0;
  }

  &__label,
  &__hint {
    display: block;
    font-size: var(--ui-font-micro, 11.5px);
    line-height: 1.35;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__hint {
    margin-top: 1px;
  }

  &__line {
    display: flex;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
  }

  &__value {
    font-size: var(--ui-font-metric, 22px);
    font-weight: var(--ui-font-metric-weight, 650);
    line-height: var(--ui-font-metric-line, 1.12);
    letter-spacing: -0.025em;
    color: var(--ui-label, #1d1d1f);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  &__trend {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-style: normal;
    font-size: var(--ui-font-micro, 11.5px);
    font-weight: 500;
    white-space: nowrap;

    &.is-up {
      color: var(--ui-green-text, #1f7a36);
    }

    &.is-down {
      color: var(--ui-danger-text, #d70015);
    }

    &.is-neutral {
      color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    }
  }
}

// 2027-01-02：深色图标底只跟两套深色皮肤走，不再跟系统 prefers-color-scheme。
html[data-admin-skin='ink'] .ui-stat,
html[data-admin-skin='linear'] .ui-stat {
  &__icon {
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12);
  }

  &--blue &__icon {
    color: #6aa9ff;
    background: linear-gradient(180deg, rgba(0, 113, 236, 0.34), rgba(0, 113, 236, 0.16));
  }

  &--green &__icon {
    color: #4fd16b;
    background: linear-gradient(180deg, rgba(48, 209, 88, 0.28), rgba(48, 209, 88, 0.12));
  }

  &--indigo &__icon {
    color: #a8a6ff;
    background: linear-gradient(180deg, rgba(94, 92, 230, 0.34), rgba(94, 92, 230, 0.14));
  }

  &--orange &__icon {
    color: #ffb057;
    background: linear-gradient(180deg, rgba(255, 159, 10, 0.3), rgba(255, 159, 10, 0.12));
  }
}
</style>
