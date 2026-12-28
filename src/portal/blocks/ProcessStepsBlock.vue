<template>
  <section v-if="entries.length" class="pb-section pb-process">
    <div class="pb-container">
      <div v-if="heading || eyebrow || intro" class="pb-section-header pb-process__header">
        <p v-if="eyebrow" class="pb-process__eyebrow">{{ eyebrow }}</p>
        <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        <p v-if="intro" class="pb-process__intro">{{ intro }}</p>
      </div>

      <ol class="pb-process__track">
        <li v-for="(entry, index) in entries" :key="index" class="pb-process__step" :style="{ '--step-i': index }">
          <span class="pb-process__dot" aria-hidden="true" />
          <span class="pb-process__num" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <div class="pb-process__body">
            <h3 class="pb-process__title">{{ entry.title }}</h3>
            <p v-if="entry.summary" class="pb-process__text">{{ entry.summary }}</p>
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'

/** 流程步骤：编号 + 连接线，进入视口逐级点亮；仅 CSS 动效，reduced-motion 下直接静止展示 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const intro = computed(() => text(props.blockProps, 'text'))
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 6) : 4
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name', 'year'),
    summary: field(item, 'summary', 'description')
  }))
  .filter(entry => entry.title || entry.summary))
</script>

<style scoped lang="less">
.pb-process {
  &__header {
    max-width: 720px;
    text-align: left;
  }

  &__eyebrow {
    margin: 0 0 10px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
  }

  &__intro {
    margin: 12px 0 0;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-line;
  }

  &__track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: calc(22px * var(--portal-spacing-scale));
    margin: calc(42px * var(--portal-spacing-scale)) 0 0;
    padding: 0;
    list-style: none;

    &::before {
      content: '';
      position: absolute;
      top: 15px;
      left: 8px;
      right: 8px;
      height: 1px;
      background: linear-gradient(90deg, var(--portal-color-accent), var(--portal-color-border) 65%, transparent);
      transform-origin: left center;
      animation: pb-process-line calc(1.2s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    }
  }

  &__step {
    position: relative;
    padding-top: 46px;
    animation: pb-process-in calc(0.65s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--step-i, 0) * 90ms * var(--portal-motion-speed));

    &:hover .pb-process__dot {
      transform: scale(1.35);
      box-shadow: 0 0 0 8px color-mix(in srgb, var(--portal-color-accent) 18%, transparent);
    }

    &:hover .pb-process__num {
      color: var(--portal-color-accent);
    }
  }

  &__dot {
    position: absolute;
    top: 9px;
    left: 0;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--portal-color-accent);
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--portal-color-accent) 14%, transparent);
    transition: transform calc(0.3s * var(--portal-motion-speed)) ease, box-shadow calc(0.3s * var(--portal-motion-speed)) ease;
  }

  &__num {
    display: block;
    margin-bottom: 10px;
    font-family: var(--portal-font-heading);
    font-size: calc(13px * var(--portal-font-scale));
    font-weight: 700;
    letter-spacing: 0.18em;
    color: var(--portal-color-muted);
    transition: color calc(0.3s * var(--portal-motion-speed)) ease;
  }

  &__title {
    margin: 0;
    font-size: calc(19px * var(--portal-font-scale));
    line-height: 1.4;
    font-weight: 650;
    color: var(--portal-color-heading);
  }

  &__text {
    margin: 10px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.8;
    color: var(--portal-color-muted);
  }
}

@keyframes pb-process-in {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes pb-process-line {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@media (max-width: 720px) {
  .pb-process__track {
    grid-template-columns: 1fr;
    gap: 0;

    &::before {
      top: 0;
      bottom: 0;
      left: 6px;
      right: auto;
      width: 1px;
      height: auto;
      background: linear-gradient(180deg, var(--portal-color-accent), var(--portal-color-border) 70%, transparent);
      transform-origin: center top;
      animation-name: pb-process-line-v;
    }
  }

  .pb-process__step {
    padding: 0 0 calc(26px * var(--portal-spacing-scale)) 34px;
  }

  .pb-process__dot {
    top: 4px;
    left: 0;
  }
}

@keyframes pb-process-line-v {
  from { transform: scaleY(0); }
  to { transform: scaleY(1); }
}

@media (prefers-reduced-motion: reduce) {
  .pb-process__track::before,
  .pb-process__step {
    animation: none;
  }
}
</style>
