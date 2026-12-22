<template>
  <section
    v-if="slide"
    class="pb-banner pb-banner-hero"
    :class="{
      'pb-banner-hero--full': fullScreen,
      'pb-banner-hero--center': textAlign === 'center'
    }"
  >
    <PortalBlockLink :url="slide.link || fallback.link" class="pb-banner__slide">
      <img :src="slide.image" :alt="copy.title || slide.title || '首页横幅'" width="1600" height="900" decoding="async" fetchpriority="high" />
      <div class="pb-banner__hero">
        <div class="pb-banner__inner">
          <p v-if="copy.eyebrow && copy.title" class="pb-banner__eyebrow">{{ copy.eyebrow }}</p>
          <h2 v-if="copy.title" class="pb-banner__title">{{ copy.title }}</h2>
          <p v-if="copy.subtitle" class="pb-banner__subtitle">{{ copy.subtitle }}</p>
          <p v-if="copy.description" class="pb-banner__text">{{ copy.description }}</p>
          <span v-if="ctaText" class="pb-banner__cta">{{ ctaText }}</span>
        </div>
      </div>
    </PortalBlockLink>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 整屏主视觉：单条图片横幅 = 首页首屏。
 *
 * 文案优先级：横幅自己的 eyebrow/title/subtitle/description/ctaText → 服务端补进来的
 * heroData / companyInfo 兜底槽位。所以后台只传一张图也不会退化成「一张裸图」。
 * 视频横幅不归这里管（用 banner-video）；这一块只挑第一条有图的横幅。
 */
const props = defineProps<BlockContext>()

const slide = computed(() => bannerSlides(props.blockProps).find(entry => entry.mediaType === 'IMAGE'))

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const textAlign = computed(() => text(props.blockProps, 'textAlign') === 'center' ? 'center' : 'left')

const fallback = computed(() => ({
  eyebrow: text(props.blockProps, 'fallbackEyebrow'),
  title: text(props.blockProps, 'fallbackTitle'),
  subtitle: text(props.blockProps, 'fallbackSubtitle'),
  description: text(props.blockProps, 'fallbackDescription'),
  buttonText: text(props.blockProps, 'fallbackButtonText'),
  link: text(props.blockProps, 'fallbackButtonLink')
}))

const copy = computed(() => ({
  eyebrow: slide.value?.eyebrow || fallback.value.eyebrow,
  title: slide.value?.title || fallback.value.title,
  subtitle: slide.value?.subtitle || fallback.value.subtitle,
  description: slide.value?.description || fallback.value.description
}))

const ctaText = computed(() => slide.value?.ctaText || fallback.value.buttonText)
</script>

<style scoped lang="less">
.pb-banner-hero {
  background: var(--portal-color-bg);

  .pb-banner__slide {
    position: relative;
    display: flex;
    align-items: center;
    overflow: hidden;
    min-height: 78vh;
    text-decoration: none;

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    // 文案压在图上，统一加一层底到顶的暗角，避免白字压在亮图上
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(6, 12, 10, 0.42) 0%, rgba(6, 12, 10, 0.18) 42%, rgba(6, 12, 10, 0.78) 100%);
    }
  }

  &--full .pb-banner__slide {
    min-height: 100svh;
  }

  &--center .pb-banner__inner {
    margin: 0 auto;
    text-align: center;

    .pb-banner__text {
      margin-left: auto;
      margin-right: auto;
    }
  }

  .pb-banner__hero {
    position: relative;
    z-index: 1;
    width: 100%;
    padding: 96px clamp(24px, 6vw, 96px);
    color: #fff;
  }

  .pb-banner__inner {
    max-width: 820px;
  }

  .pb-banner__eyebrow {
    display: inline-block;
    margin: 0 0 18px;
    padding: 5px 12px;
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 999px;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
    color: rgba(255, 255, 255, 0.86);
  }

  .pb-banner__title {
    margin: 0;
    font-size: calc(44px * var(--portal-font-scale) * var(--portal-heading-scale));
    line-height: 1.14;
    font-weight: var(--portal-font-heading-weight);
    letter-spacing: -0.02em;
    text-shadow: 0 2px 24px rgba(0, 0, 0, 0.28);
  }

  .pb-banner__subtitle {
    margin: 16px 0 0;
    font-size: calc(18px * var(--portal-font-scale));
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.9);
  }

  .pb-banner__text {
    margin: 12px 0 0;
    max-width: 680px;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: rgba(255, 255, 255, 0.78);
  }

  .pb-banner__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 28px;
    padding: 13px 32px;
    border-radius: 999px;
    background: var(--portal-color-primary);
    color: var(--portal-color-on-primary);
    font-size: calc(15px * var(--portal-font-scale));
    font-weight: 650;
  }
}

@media (max-width: 640px) {
  .pb-banner-hero {
    .pb-banner__slide {
      min-height: 86svh;
    }

    &--full .pb-banner__slide {
      min-height: 92svh;
    }

    .pb-banner__hero {
      padding: 64px 24px;
    }

    .pb-banner__title {
      font-size: calc(30px * var(--portal-font-scale) * var(--portal-heading-scale));
    }
  }
}
</style>
