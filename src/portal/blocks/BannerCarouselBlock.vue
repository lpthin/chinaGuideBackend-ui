<template>
  <section v-if="slides.length" class="pb-banner">
    <!-- 多屏：每屏都是「媒体 + 完整文案 + CTA」，箭头/圆点/自动播放都由 props 控制 -->
    <div
      v-if="slides.length > 1"
      class="pb-banner__viewport"
      @mouseenter="hovered = true"
      @mouseleave="hovered = false"
      @focusin="hovered = true"
      @focusout="hovered = false"
    >
      <div class="pb-banner__track" :style="{ transform: `translateX(-${index * 100}%)`, transition: trackTransition }">
        <div v-for="(slide, i) in slides" :key="slide.id || i" class="pb-banner__frame">
          <PortalBlockLink :url="slide.link" class="pb-banner__slide">
            <img v-if="slide.mediaType === 'IMAGE'" :src="slide.image" :alt="slide.title || '横幅图片'" width="1600" height="900" decoding="async" />
            <video
              v-else
              :src="slide.video"
              :poster="slide.poster || undefined"
              :autoplay="!reducedMotion"
              muted
              loop
              playsinline
              preload="metadata"
            ></video>
            <div v-if="slide.eyebrow || slide.title || slide.subtitle || slide.description || slide.ctaText" class="pb-banner__caption">
              <div class="pb-banner__inner">
                <p v-if="slide.eyebrow && slide.title" class="pb-banner__eyebrow">{{ slide.eyebrow }}</p>
                <h2 v-if="slide.title">{{ slide.title }}</h2>
                <p v-if="slide.subtitle" class="pb-banner__caption-subtitle">{{ slide.subtitle }}</p>
                <p v-if="slide.description" class="pb-banner__caption-text">{{ slide.description }}</p>
                <span v-if="slide.ctaText" class="pb-banner__cta">{{ slide.ctaText }}</span>
              </div>
            </div>
          </PortalBlockLink>
        </div>
      </div>

      <button
        v-if="showArrows"
        type="button"
        class="pb-banner__arrow pb-banner__arrow--prev"
        aria-label="上一张横幅"
        @click="go(-1)"
      >‹</button>
      <button
        v-if="showArrows"
        type="button"
        class="pb-banner__arrow pb-banner__arrow--next"
        aria-label="下一张横幅"
        @click="go(1)"
      >›</button>

      <div v-if="showDots" class="pb-banner__dots">
        <button
          v-for="(slide, i) in slides"
          :key="`dot-${slide.id || i}`"
          type="button"
          class="pb-banner__dot"
          :class="{ 'is-active': i === index }"
          :aria-label="`第 ${i + 1} 张横幅`"
          :aria-current="i === index ? 'true' : undefined"
          @click="goTo(i)"
        ></button>
      </div>
    </div>

    <!-- 单条横幅是首页首屏的脸面，按主视觉排：整屏媒体 + 文案层，不做「一张裸图」 -->
    <PortalBlockLink v-else :url="single.link || fallbackButtonLink" class="pb-banner__slide pb-banner__slide--single">
      <video
        v-if="single.mediaType === 'VIDEO' && (!reducedMotion || !single.poster)"
        :src="single.video"
        :poster="single.poster || undefined"
        :autoplay="!reducedMotion"
        muted
        loop
        playsinline
        preload="metadata"
      ></video>
      <img v-else :src="single.mediaType === 'VIDEO' ? single.poster : single.image" :alt="heroCopy.title || single.title || '首页横幅'" width="1600" height="900" decoding="async" />
      <div v-if="heroCopy.title || heroCopy.subtitle || heroCopy.description" class="pb-banner__hero">
        <div class="pb-banner__inner">
          <p v-if="heroCopy.eyebrow && heroCopy.title" class="pb-banner__eyebrow">{{ heroCopy.eyebrow }}</p>
          <h2 v-if="heroCopy.title" class="pb-banner__title">{{ heroCopy.title }}</h2>
          <p v-if="heroCopy.subtitle" class="pb-banner__subtitle">{{ heroCopy.subtitle }}</p>
          <p v-if="heroCopy.description" class="pb-banner__text">{{ heroCopy.description }}</p>
          <span v-if="heroCopy.buttonText" class="pb-banner__cta">{{ heroCopy.buttonText }}</span>
        </div>
      </div>
    </PortalBlockLink>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 横幅轮播：
 * ① 多屏时每屏都是完整的一层文案（眉标/标题/副标题/描述/按钮），不是只有图片；
 * ② 自动播放间隔、圆点、箭头、悬停暂停都可配（autoplayInterval=0 表示不自动播）；
 * ③ 系统「减少动态效果」时不自动播、不位移；
 * ④ 只有一条横幅时按整屏主视觉渲染，文案缺省回退到服务端补进来的 heroData / companyInfo 槽位，
 *    所以后台只传一张图也能保住「图片加文字」的首屏，不再是一张裸图。
 *
 * 内置首页的版式里不含本区块：后端渲染首页时，只给「版式里没有 hero / cinematic-hero，
 * 也没有任何横幅区块」的老页补一块（PortalPageResolver）；已有图文主视觉的站点保留自己的首屏。
 */
const props = defineProps<BlockContext>()

const slides = computed(() => bannerSlides(props.blockProps))

const intervalSeconds = computed(() => {
  const value = props.blockProps?.autoplayInterval
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 5
  }
  return Math.min(20, Math.max(0, Math.round(value)))
})
const showDots = computed(() => flag(props.blockProps, 'showDots', true))
const showArrows = computed(() => flag(props.blockProps, 'showArrows', true))
const pauseOnHover = computed(() => flag(props.blockProps, 'pauseOnHover', true))

const index = ref(0)
const hovered = ref(false)
const reducedMotion = ref(false)

const trackTransition = computed(() => reducedMotion.value ? 'none' : 'transform 0.6s ease')

const canAutoplay = computed(() =>
  slides.value.length > 1 && intervalSeconds.value > 0 && !reducedMotion.value)

let timer: number | null = null
watchEffect(() => {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
  if (!canAutoplay.value) return
  timer = window.setInterval(() => {
    if (document.hidden || (pauseOnHover.value && hovered.value)) return
    index.value = (index.value + 1) % slides.value.length
  }, intervalSeconds.value * 1000)
})

watch(() => slides.value.length, () => {
  index.value = 0
})

let mediaQuery: MediaQueryList | null = null
function syncReducedMotion() {
  reducedMotion.value = mediaQuery?.matches === true
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncReducedMotion()
  mediaQuery.addEventListener('change', syncReducedMotion)
})

onBeforeUnmount(() => {
  if (timer !== null) window.clearInterval(timer)
  mediaQuery?.removeEventListener('change', syncReducedMotion)
})

function go(delta: number) {
  const count = slides.value.length
  if (count === 0) return
  index.value = (index.value + delta + count) % count
}

function goTo(target: number) {
  index.value = target
}



const single = computed(() => slides.value[0])

const fallbackButtonLink = computed(() => text(props.blockProps, 'fallbackButtonLink'))
const fallbackButtonText = computed(() => text(props.blockProps, 'fallbackButtonText'))

const heroCopy = computed(() => ({
  eyebrow: single.value?.eyebrow || text(props.blockProps, 'fallbackEyebrow'),
  title: single.value?.title || text(props.blockProps, 'fallbackTitle'),
  subtitle: single.value?.subtitle || text(props.blockProps, 'fallbackSubtitle'),
  description: single.value?.description || text(props.blockProps, 'fallbackDescription'),
  buttonText: single.value?.ctaText || fallbackButtonText.value
}))
</script>

<style scoped lang="less">
.pb-banner {
  background: var(--portal-color-bg);

  &__viewport {
    position: relative;
    overflow: hidden;
    background: #060c0a;
  }

  &__track {
    display: flex;
    will-change: transform;
  }

  &__frame {
    position: relative;
    flex: 0 0 100%;
    min-width: 100%;
  }

  &__slide {
    position: relative;
    display: block;
    text-decoration: none;

    img,
    video {
      width: 100%;
      height: 420px;
      object-fit: cover;
      display: block;
    }

    &--single {
      /* 页头在文档流里占高，全屏必须用「视口高 - 页头高」，否则底部被切在屏外 */
      min-height: calc(100svh - var(--pb-header-h, 68px));
      display: flex;
      align-items: center;
      overflow: hidden;

      img,
      video {
        position: absolute;
        inset: 0;
        height: 100%;
      }

      // 文案压在图上，统一加一层底到顶的暗角，避免白字压在亮图上
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(6, 12, 10, 0.42) 0%, rgba(6, 12, 10, 0.18) 42%, rgba(6, 12, 10, 0.78) 100%);
      }
    }
  }

  &__hero {
    position: relative;
    z-index: 1;
    width: 100%;
    padding: 96px clamp(24px, 6vw, 96px);
    color: #fff;
  }

  &__inner {
    max-width: 820px;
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
    font-size: calc(44px * var(--portal-font-scale) * var(--portal-heading-scale));
    line-height: 1.14;
    font-weight: var(--portal-font-heading-weight);
    letter-spacing: -0.02em;
    text-shadow: 0 2px 24px rgba(0, 0, 0, 0.28);
  }

  &__subtitle {
    margin: 16px 0 0;
    font-size: calc(18px * var(--portal-font-scale));
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.9);
  }

  &__text {
    margin: 12px 0 0;
    max-width: 680px;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: rgba(255, 255, 255, 0.78);
  }

  &__cta {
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

  &__caption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 48px 24px 64px;
    color: #fff;
    background: linear-gradient(transparent, rgba(5, 1, 15, 0.78));

    h2 {
      margin: 0 0 8px;
      font-size: calc(30px * var(--portal-font-scale) * var(--portal-heading-scale));
    }
  }

  &__caption-subtitle {
    margin: 0 0 6px;
    font-size: calc(16px * var(--portal-font-scale));
    opacity: 0.9;
  }

  &__caption-text {
    margin: 0;
    max-width: 680px;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.7;
    opacity: 0.78;
  }

  &__arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    z-index: 3;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.4);
    background: rgba(6, 12, 10, 0.38);
    color: #fff;
    font-size: 24px;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;

    &--prev {
      left: 16px;
    }

    &--next {
      right: 16px;
    }

    &:hover,
    &:focus-visible {
      background: rgba(6, 12, 10, 0.62);
    }
  }

  &__dots {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    z-index: 3;
    display: flex;
    gap: 8px;
  }

  &__dot {
    width: 9px;
    height: 9px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.6);
    background: transparent;
    cursor: pointer;

    &.is-active {
      background: var(--portal-color-primary);
      border-color: var(--portal-color-primary);
    }
  }
}

@media (max-width: 640px) {
  .pb-banner__slide--single {
    min-height: min(86svh, calc(100svh - var(--pb-header-h, 68px)));
  }

  .pb-banner__slide img,
  .pb-banner__slide video {
    height: 320px;
  }

  .pb-banner__hero {
    padding: 64px 24px;
  }

  .pb-banner__title {
    font-size: calc(30px * var(--portal-font-scale) * var(--portal-heading-scale));
  }

  .pb-banner__caption {
    padding: 40px 20px 56px;

    h2 {
      font-size: calc(22px * var(--portal-font-scale) * var(--portal-heading-scale));
    }
  }

  .pb-banner__arrow {
    display: none;
  }
}

/* 矮视口：单图全屏档同样要一屏放完，留白与字号按视口高收 */
@media (max-height: 640px) {
  .pb-banner__hero {
    padding: 36px clamp(24px, 6vw, 96px);
  }

  .pb-banner__eyebrow {
    margin-bottom: 10px;
  }

  .pb-banner__title {
    font-size: calc(clamp(26px, 5.6vh, 40px) * var(--portal-font-scale) * var(--portal-heading-scale));
  }

  .pb-banner__subtitle {
    margin-top: 8px;
    font-size: calc(14px * var(--portal-font-scale));
  }

  .pb-banner__text {
    margin-top: 6px;
    font-size: calc(12px * var(--portal-font-scale));
    line-height: 1.55;
  }

  .pb-banner__cta {
    margin-top: 14px;
    padding: 9px 20px;
    font-size: calc(13px * var(--portal-font-scale));
  }
}
</style>
