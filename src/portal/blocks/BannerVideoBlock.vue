<template>
  <section
    v-if="slide"
    class="pb-banner pb-banner-video"
    :class="{ 'pb-banner-video--full': fullScreen, 'pb-banner-video--plain': !showVideo && !showPoster }"
  >
    <video
      v-if="showVideo"
      ref="videoEl"
      class="pb-banner__media"
      :src="slide.video"
      :poster="slide.poster || undefined"
      :autoplay="!reducedMotion"
      muted
      loop
      playsinline
      preload="metadata"
      @error="failed = true"
      @play="playing = true"
      @pause="playing = false"
    ></video>
    <img v-else-if="showPoster" class="pb-banner__media" :src="slide.poster" :alt="copy.title || slide.title || '横幅视频封面'" width="1600" height="900" decoding="async" />

    <div class="pb-banner__scrim" :style="{ background: scrim }"></div>

    <div class="pb-banner__hero">
      <div class="pb-banner__inner">
        <p v-if="copy.eyebrow && copy.title" class="pb-banner__eyebrow">{{ copy.eyebrow }}</p>
        <h2 v-if="copy.title" class="pb-banner__title">{{ copy.title }}</h2>
        <p v-if="copy.subtitle" class="pb-banner__subtitle">{{ copy.subtitle }}</p>
        <p v-if="copy.description" class="pb-banner__text">{{ copy.description }}</p>
        <PortalBlockLink v-if="ctaText" :url="slide.link || fallback.link" class="pb-banner__cta">
          {{ ctaText }}
        </PortalBlockLink>
      </div>
    </div>

    <button
      v-if="showControls && showVideo"
      type="button"
      class="pb-banner__toggle"
      :aria-label="playing ? '暂停背景视频' : '播放背景视频'"
      @click="togglePlay"
    >
      <span aria-hidden="true">{{ playing ? '❚❚' : '▶' }}</span>
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 视频横幅：整屏视频背景 + 文案层。
 *
 * 三条兜底是同一条纪律「动不了就退回一张图」：
 * ① 系统开了「减少动态效果」→ 不自动播，有封面就只显示封面；
 * ② 视频加载失败（弱网、地址失效）→ 回落封面；连封面都没有就留深色底 + 文案，
 *    绝不把浏览器的破播放器图标摆在首屏；
 * ③ 用户手动暂停后不跟轮播抢控制权。
 */
const props = defineProps<BlockContext>()

const slide = computed(() => bannerSlides(props.blockProps).find(entry => entry.mediaType === 'VIDEO'))

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const showControls = computed(() => flag(props.blockProps, 'showControls', true))
const overlay = computed(() => {
  const value = props.blockProps?.overlay
  return typeof value === 'number' ? Math.min(80, Math.max(0, Math.round(value))) : 35
})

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

const videoEl = ref<HTMLVideoElement | null>(null)
const failed = ref(false)
const playing = ref(false)
const reducedMotion = ref(false)

const showPoster = computed(() => !!slide.value?.poster && (reducedMotion.value || failed.value))
const showVideo = computed(() => !showPoster.value && !(failed.value && !slide.value?.poster))

const scrim = computed(() => {
  const opacity = overlay.value / 100
  return `linear-gradient(180deg, rgba(6, 12, 10, ${opacity * 0.45}) 0%, rgba(6, 12, 10, ${opacity}) 45%, rgba(6, 12, 10, ${Math.max(opacity, 0.72)}) 100%)`
})

let mediaQuery: MediaQueryList | null = null
function syncReducedMotion() {
  reducedMotion.value = mediaQuery?.matches === true
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncReducedMotion()
  mediaQuery.addEventListener('change', syncReducedMotion)
  playing.value = !!videoEl.value && !videoEl.value.paused
})

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', syncReducedMotion)
})

function togglePlay() {
  const video = videoEl.value
  if (!video) return
  if (video.paused) {
    void video.play()
  } else {
    video.pause()
  }
}
</script>

<style scoped lang="less">
.pb-banner-video {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  min-height: 78vh;
  background: #060c0a;

  &--full {
    min-height: 100svh;
  }

  // 视频和封面都不可用：深色底兜住文案，不显示破图
  &--plain {
    background: linear-gradient(135deg, #0a1512 0%, #141f1a 100%);
  }

  .pb-banner__media {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .pb-banner__scrim {
    position: absolute;
    inset: 0;
  }

  .pb-banner__hero {
    position: relative;
    z-index: 2;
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
    text-decoration: none;
  }

  .pb-banner__toggle {
    position: absolute;
    right: clamp(16px, 3vw, 32px);
    bottom: clamp(16px, 3vw, 32px);
    z-index: 3;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.4);
    background: rgba(6, 12, 10, 0.4);
    color: #fff;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;

    &:hover,
    &:focus-visible {
      background: rgba(6, 12, 10, 0.62);
    }
  }
}

@media (max-width: 640px) {
  .pb-banner-video {
    min-height: 86svh;

    &--full {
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

@media (prefers-reduced-motion: reduce) {
  .pb-banner-video .pb-banner__toggle {
    display: none;
  }
}
</style>
