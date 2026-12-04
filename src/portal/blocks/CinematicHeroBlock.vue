<template>
  <section v-if="showSection" class="pb-cinematic" :class="{ 'pb-cinematic--full': fullScreen }">
    <div v-if="imageUrl" class="pb-cinematic__media" aria-hidden="true">
      <img :src="imageUrl" alt="" class="pb-cinematic__image" />
      <span class="pb-cinematic__scrim" />
    </div>
    <div v-else class="pb-cinematic__fallback" aria-hidden="true" />
    <div class="pb-container pb-cinematic__content">
      <p v-if="eyebrow" class="pb-cinematic__eyebrow">{{ eyebrow }}</p>
      <h1 v-if="title" class="pb-cinematic__title">{{ title }}</h1>
      <p v-if="subtitle" class="pb-cinematic__subtitle">{{ subtitle }}</p>
      <p v-if="description" class="pb-cinematic__text">{{ description }}</p>
      <div v-if="primaryText || secondaryText" class="pb-cinematic__actions">
        <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-cinematic__cta">{{ primaryText }}</PortalBlockLink>
        <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-cinematic__cta pb-cinematic__cta--ghost">
          {{ secondaryText }}
        </PortalBlockLink>
      </div>
      <p v-if="note" class="pb-cinematic__note">{{ note }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 电影感首屏（Phase 2）：全屏底图 + 深色压字 + 缓慢推近。
 *
 * <p>没有图也照常渲染文字（渐变底），但有图时才启动推近；动效只有 CSS，
 * `prefers-reduced-motion` 下整段关掉。图位由出图链路按 imageUrl 填，不编造假图。</p>
 */
const props = defineProps<BlockContext>()
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const title = computed(() => text(props.blockProps, 'title'))
const subtitle = computed(() => text(props.blockProps, 'subtitle'))
const description = computed(() => text(props.blockProps, 'description'))
const primaryText = computed(() => text(props.blockProps, 'primaryText'))
const primaryLink = computed(() => text(props.blockProps, 'primaryLink'))
const secondaryText = computed(() => text(props.blockProps, 'secondaryText'))
const secondaryLink = computed(() => text(props.blockProps, 'secondaryLink'))
const note = computed(() => text(props.blockProps, 'note'))
const imageUrl = computed(() => text(props.blockProps, 'imageUrl'))
const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const showSection = computed(() => Boolean(title.value || subtitle.value || description.value || imageUrl.value))
</script>

<style scoped lang="less">
.pb-cinematic {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  min-height: 72vh;
  color: #fff;
  background: #101614;

  &--full {
    min-height: 100svh;
  }

  &__media,
  &__fallback {
    position: absolute;
    inset: 0;
  }

  &__fallback {
    background: linear-gradient(135deg, #101614 0%, #1f3a33 55%, #0c1210 100%);
  }

  &__image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    animation: pb-cinematic-zoom calc(18s * var(--portal-motion-speed)) ease-out both;
  }

  &__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(6, 12, 10, 0.52) 0%, rgba(6, 12, 10, 0.24) 42%, rgba(6, 12, 10, 0.72) 100%);
  }

  &__content {
    position: relative;
    z-index: 1;
    padding-top: calc(72px * var(--portal-spacing-scale));
    padding-bottom: calc(72px * var(--portal-spacing-scale));
    animation: pb-cinematic-rise calc(0.8s * var(--portal-motion-speed)) ease both;
  }

  &__eyebrow {
    display: inline-block;
    margin: 0 0 18px;
    padding: 5px 12px;
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 999px;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
    color: rgba(255, 255, 255, 0.86);
  }

  &__title {
    margin: 0;
    max-width: 820px;
    font-size: calc(44px * var(--portal-font-scale) * var(--portal-heading-scale));
    line-height: 1.14;
    font-weight: var(--portal-font-heading-weight);
    letter-spacing: -0.02em;
    text-shadow: 0 2px 24px rgba(0, 0, 0, 0.28);
  }

  &__subtitle {
    margin: 16px 0 0;
    max-width: 720px;
    font-size: calc(18px * var(--portal-font-scale));
    color: rgba(255, 255, 255, 0.9);
  }

  &__text {
    margin: 12px 0 0;
    max-width: 680px;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: rgba(255, 255, 255, 0.78);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 26px;
  }

  &__note {
    margin: 14px 0 0;
    font-size: calc(13px * var(--portal-font-scale));
    letter-spacing: 0.04em;
    color: rgba(255, 255, 255, 0.7);
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 11px 22px;
    border-radius: 999px;
    background: var(--portal-color-primary);
    color: var(--portal-color-on-primary);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 650;
    text-decoration: none;

    &--ghost {
      background: transparent;
      border: 1px solid rgba(255, 255, 255, 0.55);
      color: #fff;
    }
  }
}

@keyframes pb-cinematic-zoom {
  from {
    transform: scale(1.06);
  }
  to {
    transform: scale(1);
  }
}

@keyframes pb-cinematic-rise {
  from {
    opacity: 0;
    transform: translateY(26px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-cinematic__image,
  .pb-cinematic__content {
    animation: none;
  }
}
</style>
