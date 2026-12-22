<template>
  <section v-if="showSection" class="pb-cinematic" :class="{ 'pb-cinematic--full': fullScreen }">
    <div v-if="imageUrl" class="pb-cinematic__media" aria-hidden="true">
      <img :src="imageUrl" :alt="title || '首页主视觉'" class="pb-cinematic__image" width="1600" height="900" decoding="async" fetchpriority="high" />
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
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 电影感首屏（Phase 2）：全屏底图 + 深色压字 + 缓慢推近。
 *
 * <p>首屏的图与全部文案可以绑后台「首页横幅」（props.items ← 数据源 banners）：
 * 绑定后访客看到的就是后台维护的那一份，版式里不再抄第二份。没绑 items 的存量页面
 * 照旧读本块的静态槽位；绑了就以横幅为准，后台停用/清空横幅时首屏跟着收起，
 * 不拿版式里的旧文案顶上——那是「后台改了网站不改」的老毛病。眉标、次级按钮与
 * 底部说明也在横幅那一条上维护（V245），不再藏在页面 layout 里。</p>
 *
 * <p>没有图也照常渲染文字（渐变底），但有图时才启动推近；动效只有 CSS，
 * `prefers-reduced-motion` 下整段关掉。图位由出图链路按 imageUrl 填，不编造假图。</p>
 */
const props = defineProps<BlockContext>()
/** 版式是否显式绑了 items：绑了就把首屏交给后台横幅，解决「网站 banner 与后台 banner 两份真相」 */
const bannerBound = computed(() => Boolean(props.blockProps
  && Object.prototype.hasOwnProperty.call(props.blockProps, 'items')))
const banner = computed(() => bannerSlides(props.blockProps).find(item => item.mediaType === 'IMAGE'))
const eyebrow = computed(() => (bannerBound.value ? banner.value?.eyebrow || '' : text(props.blockProps, 'eyebrow')))
const title = computed(() => (bannerBound.value ? banner.value?.title || '' : text(props.blockProps, 'title')))
const subtitle = computed(() => (bannerBound.value ? banner.value?.subtitle || '' : text(props.blockProps, 'subtitle')))
const description = computed(() => (bannerBound.value ? banner.value?.description || '' : text(props.blockProps, 'description')))
const primaryText = computed(() => (bannerBound.value ? banner.value?.ctaText || '' : text(props.blockProps, 'primaryText')))
const primaryLink = computed(() => (bannerBound.value ? banner.value?.link || '' : text(props.blockProps, 'primaryLink')))
const secondaryText = computed(() => (bannerBound.value ? banner.value?.secondaryCtaText || '' : text(props.blockProps, 'secondaryText')))
const secondaryLink = computed(() => (bannerBound.value ? banner.value?.secondaryLink || '' : text(props.blockProps, 'secondaryLink')))
const note = computed(() => (bannerBound.value ? banner.value?.note || '' : text(props.blockProps, 'note')))
const imageUrl = computed(() => (bannerBound.value ? banner.value?.image || '' : text(props.blockProps, 'imageUrl')))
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

  /* 全屏档必须把页头算进去：页头在文档流里占高，100svh 不含它，
     照旧撑满会把首屏底部切在屏外（--pb-header-h 由 PortalViewportPreview 实测写入） */
  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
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

/* 窄窗口：上下留白与字号一起收，避免文案堆叠把首屏顶出屏幕 */
@container portal-viewport (max-width: 720px) {
  .pb-cinematic__content {
    padding-top: calc(40px * var(--portal-spacing-scale));
    padding-bottom: calc(36px * var(--portal-spacing-scale));
  }

  .pb-cinematic__eyebrow {
    margin-bottom: 12px;
  }

  .pb-cinematic__title {
    font-size: calc(clamp(30px, 8vw, 42px) * var(--portal-font-scale) * var(--portal-heading-scale));
  }

  .pb-cinematic__subtitle {
    margin-top: 12px;
    font-size: calc(15px * var(--portal-font-scale));
  }

  .pb-cinematic__text {
    margin-top: 8px;
    font-size: calc(13px * var(--portal-font-scale));
    line-height: 1.7;
  }

  .pb-cinematic__actions {
    margin-top: 16px;
    gap: 10px;
  }

  .pb-cinematic__cta {
    padding: 10px 18px;
  }

  .pb-cinematic__note {
    margin-top: 10px;
  }
}

/* 矮视口（横屏手机、缩放后的笔记本屏）：再压一档，一屏必须放得完 */
@media (max-height: 640px) {
  .pb-cinematic__content {
    padding-top: 24px;
    padding-bottom: 22px;
  }

  .pb-cinematic__eyebrow {
    margin-bottom: 8px;
    padding: 3px 10px;
    font-size: calc(11px * var(--portal-font-scale));
  }

  .pb-cinematic__title {
    font-size: calc(clamp(24px, 4vh, 34px) * var(--portal-font-scale) * var(--portal-heading-scale));
  }

  .pb-cinematic__subtitle {
    margin-top: 8px;
    font-size: calc(13px * var(--portal-font-scale));
  }

  .pb-cinematic__text {
    margin-top: 6px;
    font-size: calc(12px * var(--portal-font-scale));
    line-height: 1.55;
  }

  .pb-cinematic__actions {
    margin-top: 10px;
    gap: 8px;
  }

  .pb-cinematic__cta {
    padding: 8px 16px;
    font-size: calc(12px * var(--portal-font-scale));
  }

  .pb-cinematic__note {
    margin-top: 8px;
    font-size: calc(11px * var(--portal-font-scale));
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
