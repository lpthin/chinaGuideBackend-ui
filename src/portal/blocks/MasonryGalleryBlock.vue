<template>
  <section v-if="entries.length" class="pb-section pb-masonry">
    <div class="pb-container">
      <div v-if="heading || eyebrow || intro" class="pb-masonry__head">
        <div>
          <p v-if="eyebrow" class="pb-masonry__eyebrow">{{ eyebrow }}</p>
          <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        </div>
        <p v-if="intro" class="pb-masonry__intro">{{ intro }}</p>
      </div>

      <div class="pb-masonry__grid">
        <button
          v-for="(entry, index) in entries"
          :key="index"
          type="button"
          class="pb-masonry__tile"
          :class="[`pb-masonry__tile--${index % 5}`, { 'pb-masonry__tile--text': !entry.image }]"
          :style="{ '--tile-i': index }"
          :aria-label="`查看${entry.title || '作品'}`"
          @click="open(index)"
        >
          <img v-if="entry.image" :src="entry.image" :alt="entry.title || '作品图片'" class="pb-masonry__img" width="800" height="600" loading="lazy" decoding="async" />
          <span v-else class="pb-masonry__fallback" aria-hidden="true">
            <span class="pb-masonry__big">{{ String(index + 1).padStart(2, '0') }}</span>
          </span>
          <span class="pb-masonry__overlay">
            <span v-if="entry.tag" class="pb-masonry__tag">{{ entry.tag }}</span>
            <span class="pb-masonry__title">{{ entry.title }}</span>
            <span class="pb-masonry__more" aria-hidden="true">查看 ↗</span>
          </span>
        </button>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="active" class="pb-masonry__lightbox" role="dialog" aria-modal="true" :aria-label="active.title || '作品预览'" @click.self="close">
        <div class="pb-masonry__panel">
          <button type="button" class="pb-masonry__close" aria-label="关闭预览" @click="close">×</button>
          <div class="pb-masonry__preview">
            <img v-if="active.image" :src="active.image" :alt="active.title || '作品图片'" />
            <span v-else class="pb-masonry__preview-fallback">{{ active.title || '作品' }}</span>
          </div>
          <div class="pb-masonry__detail">
            <p v-if="active.tag" class="pb-masonry__detail-tag">{{ active.tag }}</p>
            <h3>{{ active.title }}</h3>
            <p v-if="active.summary">{{ active.summary }}</p>
            <PortalBlockLink v-if="active.url" :url="active.url" class="pb-masonry__link">查看项目详情 ↗</PortalBlockLink>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 瀑布流画廊：错落画幅 + 悬停缩放 + 点击灯箱预览，无图时用编号色块而不是灰占位 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const intro = computed(() => text(props.blockProps, 'text'))
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 12) : 8
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description'),
    tag: field(item, 'tag', 'category', 'year', 'industry'),
    image: field(item, 'coverImage', 'image', 'cover'),
    url: field(item, 'link', 'url')
  }))
  .filter(entry => entry.title || entry.image))

const activeIndex = ref(-1)
const active = computed(() => entries.value[activeIndex.value] ?? null)

function open(index: number) {
  activeIndex.value = index
  window.addEventListener('keydown', onKey)
}

function close() {
  activeIndex.value = -1
  window.removeEventListener('keydown', onKey)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close()
  }
}

onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped lang="less">
.pb-masonry {
  &__head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: calc(28px * var(--portal-spacing-scale));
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
    max-width: 440px;
    margin: 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-line;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-auto-rows: 190px;
    grid-auto-flow: dense;
    gap: calc(14px * var(--portal-spacing-scale));
  }

  &__tile {
    position: relative;
    display: block;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: calc(var(--portal-radius-large, 16px) * 1.05);
    background: var(--portal-color-surface);
    color: inherit;
    cursor: pointer;
    text-align: left;
    animation: pb-tile-in calc(0.65s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--tile-i, 0) * 60ms * var(--portal-motion-speed));

    &--0,
    &--3 {
      grid-row: span 2;
    }

    &--1 {
      grid-column: span 2;
    }

    &:hover .pb-masonry__img {
      transform: scale(1.07);
    }

    &:hover .pb-masonry__overlay {
      opacity: 1;
      transform: translateY(0);
    }
  }

  &__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform calc(0.75s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1);
  }

  &__fallback {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background:
      radial-gradient(circle at 24% 22%, color-mix(in srgb, var(--portal-color-accent) 55%, transparent), transparent 52%),
      linear-gradient(135deg, color-mix(in srgb, var(--portal-color-primary) 24%, var(--portal-color-surface)), var(--portal-color-surface));
  }

  &__big {
    font-family: var(--portal-font-heading);
    font-size: clamp(42px, 5vw, 74px);
    font-weight: 800;
    letter-spacing: -0.04em;
    color: color-mix(in srgb, var(--portal-color-heading) 30%, transparent);
  }

  &__overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 18px;
    color: #fff;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
    opacity: 0.92;
    transform: translateY(0);
    transition: opacity calc(0.35s * var(--portal-motion-speed)) ease, transform calc(0.35s * var(--portal-motion-speed)) ease;
  }

  &__tag {
    font-size: calc(11px * var(--portal-font-scale));
    letter-spacing: 0.12em;
    opacity: 0.8;
  }

  &__title {
    font-size: calc(16px * var(--portal-font-scale));
    font-weight: 650;
    line-height: 1.4;
  }

  &__more {
    margin-top: 4px;
    font-size: calc(12px * var(--portal-font-scale));
    color: color-mix(in srgb, var(--portal-color-accent) 80%, #fff);
  }

  &__lightbox {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgba(4, 6, 10, 0.88);
    backdrop-filter: blur(8px);
  }

  &__panel {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
    width: min(1080px, 100%);
    max-height: 86vh;
    overflow: hidden;
    border-radius: 18px;
    background: var(--portal-color-surface, #fff);
    color: var(--portal-color-text, #111);
  }

  &__preview {
    min-height: 360px;
    background: #0c0e12;
    display: grid;
    place-items: center;

    img {
      width: 100%;
      height: 100%;
      max-height: 86vh;
      object-fit: cover;
    }
  }

  &__preview-fallback {
    padding: 24px;
    font-family: var(--portal-font-heading, serif);
    font-size: clamp(28px, 4vw, 52px);
    color: rgba(255, 255, 255, 0.7);
    text-align: center;
  }

  &__detail {
    display: flex;
    flex-direction: column;
    padding: 32px 28px;
    overflow-y: auto;

    h3 {
      margin: 8px 0 0;
      font-family: var(--portal-font-heading, serif);
      font-size: calc(24px * var(--portal-font-scale, 1));
      line-height: 1.35;
    }

    p {
      margin: 14px 0 0;
      font-size: calc(14px * var(--portal-font-scale, 1));
      line-height: 1.85;
      opacity: 0.78;
    }
  }

  &__detail-tag {
    margin: 0 !important;
    font-size: calc(12px * var(--portal-font-scale, 1)) !important;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
    opacity: 1 !important;
  }

  &__link {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    margin-top: 22px;
    padding: 11px 20px;
    border-radius: var(--portal-radius-pill, 999px);
    background: var(--portal-color-primary, #111);
    color: var(--portal-color-on-primary, #fff);
    font-size: calc(13px * var(--portal-font-scale, 1));
    font-weight: 600;
    text-decoration: none;
  }

  &__close {
    position: absolute;
    top: 14px;
    right: 14px;
    z-index: 2;
    width: 34px;
    height: 34px;
    border: 0;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.55);
    color: #fff;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
}

@keyframes pb-tile-in {
  from { opacity: 0; transform: translateY(16px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (max-width: 900px) {
  .pb-masonry {
    &__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: 170px;
    }

    &__head {
      flex-direction: column;
      align-items: flex-start;
    }

    &__panel {
      grid-template-columns: 1fr;
      max-height: 90vh;
      overflow-y: auto;
    }

    &__preview {
      min-height: 220px;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-masonry__tile {
    animation: none;
  }
}
</style>
