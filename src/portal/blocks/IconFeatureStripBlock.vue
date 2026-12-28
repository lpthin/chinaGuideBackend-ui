<template>
  <section v-if="entries.length" class="pb-section pb-icons">
    <div class="pb-container">
      <div v-if="heading || eyebrow" class="pb-section-header pb-icons__header">
        <p v-if="eyebrow" class="pb-icons__eyebrow">{{ eyebrow }}</p>
        <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
      </div>

      <ul class="pb-icons__strip">
        <li v-for="(entry, index) in entries" :key="index" class="pb-icons__item" :style="{ '--icon-i': index }">
          <span class="pb-icons__disc" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <template v-if="index % 6 === 0">
                <path d="M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z" />
              </template>
              <template v-else-if="index % 6 === 1">
                <path d="M12 3l7 3v5c0 4.4-2.9 7.8-7 9-4.1-1.2-7-4.6-7-9V6z" />
                <path d="M9 12l2 2 4-4" />
              </template>
              <template v-else-if="index % 6 === 2">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 7v5l3 2" />
              </template>
              <template v-else-if="index % 6 === 3">
                <path d="M12 21c5-3 8-6.5 8-11a5 5 0 0 0-9.5-2A5 5 0 0 0 4 10c0 4.5 3 8 8 11z" />
              </template>
              <template v-else-if="index % 6 === 4">
                <path d="M4 17l5-5 4 3 7-8" />
                <path d="M15 7h5v5" />
              </template>
              <template v-else>
                <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
                <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
              </template>
            </svg>
          </span>
          <h3 class="pb-icons__title">{{ entry.title }}</h3>
          <p v-if="entry.summary" class="pb-icons__text">{{ entry.summary }}</p>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'

/** 图标亮点条：圆形线稿图标 + 短标题，适合酒店配套、服务承诺、优势亮点 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 8) : 6
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description')
  }))
  .filter(entry => entry.title))
</script>

<style scoped lang="less">
.pb-icons {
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

  &__strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: calc(18px * var(--portal-spacing-scale));
    margin: calc(40px * var(--portal-spacing-scale)) 0 0;
    padding: 0;
    list-style: none;
  }

  &__item {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: calc(26px * var(--portal-spacing-scale)) 16px;
    border-radius: calc(var(--portal-radius-large, 16px) * 1.1);
    transition: background calc(0.3s * var(--portal-motion-speed)) ease, transform calc(0.3s * var(--portal-motion-speed)) ease;
    animation: pb-icon-in calc(0.65s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--icon-i, 0) * 70ms * var(--portal-motion-speed));

    &:hover {
      transform: translateY(calc(-4px * var(--portal-motion-speed)));
      background: color-mix(in srgb, var(--portal-color-accent) 7%, transparent);

      .pb-icons__disc {
        color: #fff;
        background: var(--portal-color-accent);
        border-color: var(--portal-color-accent);
        transform: rotate(-6deg) scale(1.05);
      }
    }
  }

  &__disc {
    display: grid;
    place-items: center;
    width: 58px;
    height: 58px;
    border: 1px solid color-mix(in srgb, var(--portal-color-accent) 48%, var(--portal-color-border));
    border-radius: 50%;
    color: var(--portal-color-accent);
    background: color-mix(in srgb, var(--portal-color-accent) 8%, transparent);
    transition: transform calc(0.35s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1), background calc(0.3s * var(--portal-motion-speed)) ease, color calc(0.3s * var(--portal-motion-speed)) ease, border-color calc(0.3s * var(--portal-motion-speed)) ease;
  }

  &__title {
    margin: 16px 0 0;
    font-size: calc(16px * var(--portal-font-scale));
    line-height: 1.4;
    font-weight: 650;
    color: var(--portal-color-heading);
  }

  &__text {
    margin: 8px 0 0;
    font-size: calc(13px * var(--portal-font-scale));
    line-height: 1.75;
    color: var(--portal-color-muted);
  }
}

@keyframes pb-icon-in {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 680px) {
  .pb-icons__strip {
    display: flex;
    gap: 12px;
    margin-left: calc(-1 * var(--pb-container-pad, 20px));
    margin-right: calc(-1 * var(--pb-container-pad, 20px));
    padding: 0 var(--pb-container-pad, 20px) 8px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    -webkit-overflow-scrolling: touch;
  }

  .pb-icons__item {
    flex: 0 0 62%;
    scroll-snap-align: start;
    border: 1px solid var(--portal-color-border);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-icons__item {
    animation: none;
  }
}
</style>
