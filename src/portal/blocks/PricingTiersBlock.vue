<template>
  <section v-if="entries.length" class="pb-section pb-tiers">
    <div class="pb-container">
      <div v-if="heading || eyebrow || intro" class="pb-section-header pb-tiers__header">
        <p v-if="eyebrow" class="pb-tiers__eyebrow">{{ eyebrow }}</p>
        <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        <p v-if="intro" class="pb-tiers__intro">{{ intro }}</p>
      </div>

      <div class="pb-tiers__grid">
        <article
          v-for="(entry, index) in entries"
          :key="index"
          class="pb-tiers__card"
          :class="{ 'pb-tiers__card--featured': index === featured }"
          :style="{ '--tier-i': index }"
        >
          <span v-if="index === featured" class="pb-tiers__badge">推荐</span>
          <p class="pb-tiers__kicker">{{ String(index + 1).padStart(2, '0') }}</p>
          <h3 class="pb-tiers__title">{{ entry.title }}</h3>
          <p v-if="entry.price" class="pb-tiers__price">{{ entry.price }}</p>
          <p v-if="entry.summary" class="pb-tiers__text">{{ entry.summary }}</p>
          <PortalBlockLink v-if="ctaText" :url="entry.url || ctaLink" class="pb-tiers__cta">{{ ctaText }}</PortalBlockLink>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 服务套餐：三档并列，中间档高亮推荐；悬停抬升，价格/说明缺失时不补假文案 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const intro = computed(() => text(props.blockProps, 'text'))
const ctaText = computed(() => text(props.blockProps, 'ctaText') || '咨询方案')
const ctaLink = computed(() => text(props.blockProps, 'ctaLink'))
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 4) : 3
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description'),
    price: field(item, 'price', 'amount'),
    url: field(item, 'link', 'url')
  }))
  .filter(entry => entry.title))

const featured = computed(() => {
  const raw = props.blockProps?.featuredIndex
  const value = typeof raw === 'number' ? raw : 2
  if (entries.value.length === 0) {
    return -1
  }
  return Math.min(Math.max(value - 1, 0), entries.value.length - 1)
})
</script>

<style scoped lang="less">
.pb-tiers {
  &__header {
    max-width: 720px;
    text-align: center;
    margin-left: auto;
    margin-right: auto;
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
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    align-items: stretch;
    gap: calc(18px * var(--portal-spacing-scale));
    margin-top: calc(42px * var(--portal-spacing-scale));
  }

  &__card {
    position: relative;
    display: flex;
    flex-direction: column;
    padding: calc(30px * var(--portal-spacing-scale)) calc(26px * var(--portal-spacing-scale));
    border: 1px solid var(--portal-color-border);
    border-radius: calc(var(--portal-radius-large, 16px) * 1.15);
    background: var(--portal-color-surface);
    color: var(--portal-color-text);
    overflow: hidden;
    animation: pb-tier-in calc(0.7s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--tier-i, 0) * 85ms * var(--portal-motion-speed));
    transition: transform calc(0.35s * var(--portal-motion-speed)) ease, box-shadow calc(0.35s * var(--portal-motion-speed)) ease, border-color calc(0.35s * var(--portal-motion-speed)) ease;

    &::after {
      content: '';
      position: absolute;
      inset: auto 0 0 0;
      height: 3px;
      background: linear-gradient(90deg, var(--portal-color-accent), transparent);
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform calc(0.45s * var(--portal-motion-speed)) ease;
    }

    &:hover {
      transform: translateY(calc(-6px * var(--portal-motion-speed)));
      border-color: color-mix(in srgb, var(--portal-color-accent) 48%, var(--portal-color-border));
      box-shadow: 0 28px 54px -34px color-mix(in srgb, var(--portal-color-heading) 55%, transparent);

      &::after {
        transform: scaleX(1);
      }
    }

    &--featured {
      border-color: var(--portal-color-accent);
      background: var(--portal-color-inverse-bg, #111);
      color: var(--portal-color-inverse-text, #fff);
      box-shadow: 0 30px 60px -36px color-mix(in srgb, var(--portal-color-accent) 65%, transparent);

      .pb-tiers__title,
      .pb-tiers__price {
        color: var(--portal-color-inverse-text, #fff);
      }

      .pb-tiers__text {
        color: color-mix(in srgb, var(--portal-color-inverse-text, #fff) 72%, transparent);
      }

      .pb-tiers__cta {
        background: var(--portal-color-accent);
        border-color: var(--portal-color-accent);
        color: #fff;
      }
    }
  }

  &__badge {
    position: absolute;
    top: 18px;
    right: 18px;
    padding: 4px 12px;
    border-radius: var(--portal-radius-pill, 999px);
    background: var(--portal-color-accent);
    color: #fff;
    font-size: calc(11px * var(--portal-font-scale));
    font-weight: 650;
    letter-spacing: 0.08em;
  }

  &__kicker {
    margin: 0 0 14px;
    font-family: var(--portal-font-heading);
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 700;
    letter-spacing: 0.2em;
    color: var(--portal-color-accent);
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: calc(22px * var(--portal-font-scale));
    line-height: 1.3;
    font-weight: 650;
    color: var(--portal-color-heading);
  }

  &__price {
    margin: 16px 0 0;
    font-family: var(--portal-font-heading);
    font-size: calc(28px * var(--portal-font-scale));
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--portal-color-heading);
  }

  &__text {
    margin: 14px 0 26px;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-line;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: auto;
    padding: 12px 20px;
    border: 1px solid var(--portal-color-border);
    border-radius: var(--portal-radius-pill, 999px);
    background: transparent;
    color: var(--portal-color-heading);
    font-size: calc(13px * var(--portal-font-scale));
    font-weight: 600;
    text-decoration: none;
    transition: background calc(0.28s * var(--portal-motion-speed)) ease, color calc(0.28s * var(--portal-motion-speed)) ease, border-color calc(0.28s * var(--portal-motion-speed)) ease;

    &:hover {
      background: var(--portal-color-primary);
      border-color: var(--portal-color-primary);
      color: var(--portal-color-on-primary, #fff);
    }
  }
}

@keyframes pb-tier-in {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 820px) {
  .pb-tiers__card--featured {
    order: -1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-tiers__card {
    animation: none;
  }
}
</style>
