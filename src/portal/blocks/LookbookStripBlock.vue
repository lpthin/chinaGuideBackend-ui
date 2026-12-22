<template>
  <section v-if="entries.length" class="pb-section pb-section--muted">
    <div class="pb-container">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <div class="pb-lookbook" role="list">
        <PortalBlockLink
          v-for="(entry, index) in entries"
          :key="index"
          :url="entry.url"
          class="pb-lookbook__card"
          role="listitem"
        >
          <img v-if="entry.image" :src="entry.image" :alt="entry.title || '展示图片'" class="pb-lookbook__image" width="640" height="360" loading="lazy" decoding="async" />
          <div class="pb-lookbook__body">
            <h3 v-if="entry.title" class="pb-lookbook__title">{{ entry.title }}</h3>
            <p v-if="entry.summary" class="pb-lookbook__text">{{ entry.summary }}</p>
          </div>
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

/**
 * 横向画册（Phase 2）：与案例网格同一份数据源（cases），版式换成 scroll-snap 横向轨道。
 *
 * <p>只做「横向滑动 + 悬停轻抬」两件事：没有图片或标题的条目直接丢掉，
 * 整块没条目就不渲染；动效只有 CSS，`prefers-reduced-motion` 下把过渡整段关掉。</p>
 */
const props = defineProps<BlockContext>()
const heading = computed(() => text(props.blockProps, 'heading'))
const entries = computed(() => list(props.blockProps, 'items')
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description'),
    image: field(item, 'coverImage', 'image', 'cover'),
    url: field(item, 'link', 'url')
  }))
  .filter(entry => entry.title || entry.image))
</script>

<style scoped lang="less">
.pb-lookbook {
  display: flex;
  gap: calc(20px * var(--portal-spacing-scale));
  overflow-x: auto;
  padding: 4px 2px calc(14px * var(--portal-spacing-scale));
  scroll-snap-type: x mandatory;
  scrollbar-width: thin;

  &__card {
    flex: 0 0 min(78%, 520px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--portal-color-border);
    border-radius: var(--portal-radius);
    background: var(--portal-color-bg);
    color: inherit;
    text-decoration: none;
    scroll-snap-align: start;
    transition:
      transform calc(0.35s * var(--portal-motion-speed)) ease,
      box-shadow calc(0.35s * var(--portal-motion-speed)) ease;
  }

  &__image {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    background: var(--portal-color-surface);
  }

  &__body {
    padding: calc(16px * var(--portal-spacing-scale));
  }

  &__title {
    margin: 0;
    font-size: calc(18px * var(--portal-font-scale));
    font-weight: 650;
    color: var(--portal-color-text);
  }

  &__text {
    margin: 8px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.75;
    color: var(--portal-color-muted);
  }
}

@media (hover: hover) {
  .pb-lookbook__card:hover {
    transform: translateY(calc(-4px * var(--portal-motion-speed)));
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.1);
  }
}

@media (max-width: 640px) {
  .pb-lookbook__card {
    flex-basis: 86%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-lookbook {
    scroll-behavior: auto;
  }

  .pb-lookbook__card,
  .pb-lookbook__card:hover {
    transform: none;
    transition: none;
    box-shadow: none;
  }
}
</style>
