<template>
  <section v-if="entries.length" class="pb-section pb-bento">
    <div class="pb-container">
      <div v-if="heading || eyebrow || intro" class="pb-section-header pb-bento__header">
        <p v-if="eyebrow" class="pb-bento__eyebrow">{{ eyebrow }}</p>
        <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        <p v-if="intro" class="pb-bento__intro">{{ intro }}</p>
      </div>

      <div class="pb-bento__grid">
        <PortalBlockLink
          v-for="(entry, index) in entries"
          :key="index"
          :url="entry.url"
          class="pb-bento__card"
          :class="{ 'pb-bento__card--feature': index === 0, 'pb-bento__card--wide': index === 3 }"
          :style="{ '--bento-i': index }"
        >
          <span class="pb-bento__index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <div class="pb-bento__body">
            <h3 class="pb-bento__title">{{ entry.title }}</h3>
            <p v-if="entry.summary" class="pb-bento__text">{{ entry.summary }}</p>
          </div>
          <img v-if="index === 0 && entry.image" :src="entry.image" :alt="entry.title || '特色内容'" class="pb-bento__image" width="900" height="560" loading="lazy" decoding="async" />
          <span v-if="index === 0" class="pb-bento__spot" aria-hidden="true" />
          <span class="pb-bento__arrow" aria-hidden="true">↗</span>
        </PortalBlockLink>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 便当盒网格：第一张主卡跨两格，其余错落排布；悬停抬升 + 渐变光斑，动效只走 CSS */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const intro = computed(() => text(props.blockProps, 'text'))
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 8) : 5
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description'),
    image: field(item, 'coverImage', 'image', 'cover'),
    url: field(item, 'link', 'url')
  }))
  .filter(entry => entry.title))
</script>

<style scoped lang="less">
.pb-bento {
  &__header {
    text-align: left;
    max-width: 760px;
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

  &__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-auto-rows: minmax(190px, auto);
    gap: calc(16px * var(--portal-spacing-scale));
  }

  &__card {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    padding: calc(24px * var(--portal-spacing-scale));
    border: 1px solid var(--portal-color-border);
    border-radius: calc(var(--portal-radius-large, 16px) * 1.1);
    background: var(--portal-color-surface);
    color: inherit;
    text-decoration: none;
    isolation: isolate;
    animation: pb-bento-in calc(0.65s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--bento-i, 0) * 70ms * var(--portal-motion-speed));
    transition: transform calc(0.35s * var(--portal-motion-speed)) ease, box-shadow calc(0.35s * var(--portal-motion-speed)) ease, border-color calc(0.35s * var(--portal-motion-speed)) ease;

    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--portal-color-accent) 18%, transparent), transparent 55%);
      opacity: 0;
      transition: opacity calc(0.35s * var(--portal-motion-speed)) ease;
    }

    &--feature {
      grid-column: span 2;
      grid-row: span 2;
      background: var(--portal-color-inverse-bg, #111);
      color: var(--portal-color-inverse-text, #fff);
    }

    &--wide {
      grid-column: span 2;
    }

    &:hover {
      transform: translateY(calc(-5px * var(--portal-motion-speed)));
      border-color: color-mix(in srgb, var(--portal-color-accent) 55%, var(--portal-color-border));
      box-shadow: 0 24px 48px -30px color-mix(in srgb, var(--portal-color-heading) 55%, transparent);

      &::before {
        opacity: 1;
      }

      .pb-bento__arrow {
        transform: translate(3px, -3px);
        opacity: 1;
      }
    }
  }

  &__index {
    font-family: var(--portal-font-heading);
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 650;
    letter-spacing: 0.18em;
    color: var(--portal-color-accent);
  }

  &__body {
    position: relative;
    z-index: 1;
    margin-top: auto;
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: calc(20px * var(--portal-font-scale));
    line-height: 1.35;
    font-weight: 650;
    color: var(--portal-color-heading);
  }

  &__card--feature &__title {
    font-size: clamp(26px, 3vw, 38px);
    color: var(--portal-color-inverse-text, #fff);
  }

  &__text {
    margin: 10px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.8;
    color: var(--portal-color-muted);
  }

  &__card--feature &__text {
    max-width: 440px;
    color: color-mix(in srgb, var(--portal-color-inverse-text, #fff) 72%, transparent);
  }

  &__image {
    position: absolute;
    inset: 0;
    z-index: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.28;
    transition: transform calc(0.8s * var(--portal-motion-speed)) ease;
  }

  &__card--feature:hover &__image {
    transform: scale(1.05);
  }

  &__spot {
    position: absolute;
    right: -20%;
    bottom: -35%;
    width: 70%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, color-mix(in srgb, var(--portal-color-accent) 55%, transparent), transparent 68%);
    filter: blur(4px);
    z-index: 0;
    animation: pb-bento-float calc(9s * var(--portal-motion-speed)) ease-in-out infinite alternate;
  }

  &__arrow {
    position: absolute;
    top: 20px;
    right: 20px;
    font-size: 18px;
    color: var(--portal-color-accent);
    opacity: 0.55;
    transition: transform calc(0.3s * var(--portal-motion-speed)) ease, opacity calc(0.3s * var(--portal-motion-speed)) ease;
  }
}

@keyframes pb-bento-in {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes pb-bento-float {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(-6%, -8%, 0) scale(1.1); }
}

@media (max-width: 960px) {
  .pb-bento__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pb-bento__card--feature,
  .pb-bento__card--wide {
    grid-column: span 2;
  }

  .pb-bento__card--feature {
    grid-row: auto;
    min-height: 320px;
  }
}

@media (max-width: 600px) {
  .pb-bento__grid {
    grid-template-columns: 1fr;
  }

  .pb-bento__card--feature,
  .pb-bento__card--wide {
    grid-column: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-bento__card,
  .pb-bento__spot {
    animation: none;
  }
}
</style>
