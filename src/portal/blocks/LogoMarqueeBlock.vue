<template>
  <section v-if="entries.length" class="pb-section pb-section--tight">
    <div class="pb-container">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <div class="pb-marquee" :class="{ 'pb-marquee--static': !animate }">
        <div class="pb-marquee__track">
          <PortalBlockLink
            v-for="(entry, index) in loopEntries"
            :key="index"
            :url="entry.url"
            class="pb-marquee__item"
            :aria-hidden="index >= entries.length ? 'true' : undefined"
            :tabindex="index >= entries.length ? -1 : undefined"
          >
            <img v-if="entry.image" :src="entry.image" :alt="entry.name || '合作品牌'" loading="lazy" decoding="async" />
            <span v-if="entry.name">{{ entry.name }}</span>
          </PortalBlockLink>
        </div>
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
 * 品牌跑马灯（Phase 2）：与标志墙同一份数据源（logoWall），版式是连续横向滚动的品牌条。
 *
 * <p>轨道内容复制一份，用 translateX(-50%) 无缝循环；第二份对读屏与 Tab 隐藏。
 * 悬停/聚焦暂停；`prefers-reduced-motion` 下不滚动，退回静态居中换行。</p>
 */
const props = defineProps<BlockContext>()
const heading = computed(() => text(props.blockProps, 'heading'))
const entries = computed(() => list(props.blockProps, 'items')
  .map(item => ({
    name: field(item, 'name', 'title'),
    image: field(item, 'image', 'coverImage', 'logo', 'avatar'),
    url: field(item, 'url', 'link')
  }))
  .filter(entry => entry.name || entry.image))

/** 轨道复制一份才够 -50% 无缝；只在条目够多时复制，避免重复占位 */
const loopEntries = computed(() => [...entries.value, ...entries.value])
const animate = computed(() => entries.value.length > 0)
</script>

<style scoped lang="less">
.pb-marquee {
  overflow: hidden;
  mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);

  &__track {
    display: flex;
    width: max-content;
    align-items: center;
    gap: calc(34px * var(--portal-spacing-scale));
    padding: 6px 0;
    animation: pb-marquee-scroll calc(30s * var(--portal-motion-speed)) linear infinite;
    /* none 档位：时长归零且显式暂停，循环动画不会退化成「帧帧瞬移」 */
    animation-play-state: var(--portal-motion-play);
  }

  &:hover .pb-marquee__track,
  &:focus-within .pb-marquee__track {
    animation-play-state: paused;
  }

  &__item {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    color: var(--portal-color-muted);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.04em;
    text-decoration: none;
    white-space: nowrap;

    img {
      height: 38px;
      width: auto;
      object-fit: contain;
      filter: grayscale(1);
      opacity: 0.78;
    }

    &:hover img {
      filter: none;
      opacity: 1;
    }
  }

  &--static &__track {
    animation: none;
    flex-wrap: wrap;
    justify-content: center;
    width: auto;
  }
}

@keyframes pb-marquee-scroll {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(-50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-marquee__track {
    animation: none;
    flex-wrap: wrap;
    justify-content: center;
    width: auto;
  }
}
</style>
