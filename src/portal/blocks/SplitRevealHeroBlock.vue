<template>
  <section
    v-if="heroImage"
    class="pb-split"
    :class="{
      'pb-split--full': fullScreen,
      'pb-split--right': mediaPosition === 'right'
    }"
    :style="{ '--reveal-from': mediaPosition === 'right' ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }"
  >
    <div class="pb-split__media" aria-hidden="true">
      <div class="pb-split__media-clip">
        <img class="pb-split__img" :src="heroImage" :alt="title || '首屏主视觉'" width="1600" height="900" decoding="async" />
      </div>
    </div>

    <div class="pb-split__body">
      <div class="pb-split__inner">
        <p v-if="eyebrow" class="pb-split__eyebrow">{{ eyebrow }}</p>
        <h1 v-if="titleLines.length" class="pb-split__title">
          <span v-for="(line, index) in titleLines" :key="index" class="pb-split__line">{{ line }}</span>
        </h1>
        <p v-if="subtitle" class="pb-split__subtitle">{{ subtitle }}</p>
        <p v-if="description" class="pb-split__desc">{{ description }}</p>
        <div v-if="chips.length" class="pb-split__chips">
          <span v-for="chip in chips" :key="chip" class="pb-split__chip">{{ chip }}</span>
        </div>
        <div v-if="primaryText || secondaryText" class="pb-split__actions">
          <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-split__btn pb-split__btn--primary">
            {{ primaryText }}
          </PortalBlockLink>
          <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-split__btn pb-split__btn--ghost">
            {{ secondaryText }}
          </PortalBlockLink>
        </div>
      </div>
      <span class="pb-split__seam" aria-hidden="true"></span>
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
 * 分屏揭示首屏（split-reveal-hero）：一侧整幅图片横向揭开，另一侧大标题逐行上浮。
 *
 * 参考 motionsites 的 Solar Fog / Outfit Carousel：左图右字或右图左字，图片用
 * clip-path 从一侧扫开，同时缓慢推近（Ken Burns）；图片下沿浮三枚玻璃标签。
 * 文案缺省时从第一条横幅里取，站内只配图也能立住。
 */
const props = defineProps<BlockContext>()

const slides = computed(() => bannerSlides(props.blockProps))
const firstSlide = computed(() => slides.value.find(slide => slide.mediaType === 'IMAGE' && slide.image))

const heroImage = computed(() => text(props.blockProps, 'imageUrl') || firstSlide.value?.image || '')

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const mediaPosition = computed(() => (text(props.blockProps, 'mediaPosition') === 'right' ? 'right' : 'left'))

const eyebrow = computed(() => text(props.blockProps, 'eyebrow') || firstSlide.value?.eyebrow || '')
const title = computed(() => text(props.blockProps, 'title') || firstSlide.value?.title || '')
/** `|` 断行：中文标题交给数据指定换行点，避免浏览器按字宽把「不必」「更大」拆开 */
const titleLines = computed(() => title.value.split('|').map(line => line.trim()).filter(Boolean))
const subtitle = computed(() => text(props.blockProps, 'subtitle') || firstSlide.value?.subtitle || '')
const description = computed(() => text(props.blockProps, 'description') || firstSlide.value?.description || '')
const primaryText = computed(() => text(props.blockProps, 'primaryText') || firstSlide.value?.ctaText || '')
const primaryLink = computed(() => text(props.blockProps, 'primaryLink') || firstSlide.value?.link || '')
const secondaryText = computed(() => text(props.blockProps, 'secondaryText') || firstSlide.value?.secondaryCtaText || '')
const secondaryLink = computed(() => text(props.blockProps, 'secondaryLink') || firstSlide.value?.secondaryLink || '')

/** 玻璃标签：优先整串 chipsText（`|` 分隔），其次 chipOne/chipTwo/chipThree 三个槽位 */
const chips = computed(() => {
  const packed = text(props.blockProps, 'chipsText')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean)
  if (packed.length) {
    return packed.slice(0, 3)
  }
  return [text(props.blockProps, 'chipOne'), text(props.blockProps, 'chipTwo'), text(props.blockProps, 'chipThree')]
    .filter(Boolean)
})
</script>

<style scoped lang="less">
.pb-split {
  position: relative;
  display: grid;
  grid-template-columns: 1.06fr 1fr;
  align-items: stretch;
  min-height: min(100svh, 940px);
  overflow: hidden;
  background:
    radial-gradient(90% 80% at 100% 0%, color-mix(in srgb, var(--portal-color-accent) 14%, transparent), transparent 58%),
    var(--portal-color-bg);
  color: var(--portal-color-text);

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
  }

  &--right {
    grid-template-columns: 1fr 1.06fr;

    .pb-split__media {
      order: 2;
    }

    .pb-split__body {
      order: 1;
    }
  }

  &__media {
    position: relative;
    overflow: hidden;
    background: color-mix(in srgb, var(--portal-color-text) 88%, var(--portal-color-primary) 12%);
  }

  /* 揭开层：从一侧平扫进来；动画结束后保持打开 */
  &__media-clip {
    position: absolute;
    inset: 0;
    animation: pb-split-reveal calc(1.25s * var(--portal-motion-speed, 1)) cubic-bezier(0.7, 0, 0.2, 1) both;
    animation-play-state: var(--portal-motion-play, running);
  }

  &__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    animation: pb-split-zoom calc(22s * var(--portal-motion-speed, 1)) ease-in-out infinite alternate;
    animation-delay: calc(-3s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
    will-change: transform;
  }

  /* 服务标签跟着正文走：同一行、同一基线，读起来才是「这站能做什么」；
     贴在图片左下角各飘各的，会变成三个没人点、也没对齐的玻璃按钮 */
  &__chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 22px;
    animation: pb-split-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.66s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__chip {
    padding: 7px 14px;
    border: 1px solid color-mix(in srgb, var(--portal-color-text) 16%, transparent);
    border-radius: var(--portal-radius-pill);
    background: color-mix(in srgb, var(--portal-color-primary) 8%, transparent);
    color: color-mix(in srgb, var(--portal-color-text) 82%, transparent);
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.06em;
    line-height: 1.2;
  }

  &__body {
    position: relative;
    display: flex;
    align-items: center;
    padding: clamp(88px, 10vh, 128px) clamp(28px, 5vw, 88px);
  }

  &__inner {
    max-width: 620px;
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 24px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--portal-color-muted);
    animation: pb-split-fade calc(0.7s * var(--portal-motion-speed, 1)) ease both;
    animation-delay: calc(0.2s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);

    &::before {
      content: '';
      width: 22px;
      height: 2px;
      background: var(--portal-color-accent);
    }
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: clamp(40px, 4.8vw, 76px);
    line-height: 1.04;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: var(--portal-color-heading);
    animation: pb-split-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.32s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__line {
    display: block;
  }

  &__subtitle {
    margin: 24px 0 0;
    font-size: calc(clamp(17px, 1.4vw, 21px) * var(--portal-font-scale));
    line-height: 1.62;
    color: color-mix(in srgb, var(--portal-color-text) 78%, transparent);
    animation: pb-split-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.46s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__desc {
    max-width: 520px;
    margin: 14px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    animation: pb-split-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.58s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 34px;
    animation: pb-split-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.78s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 142px;
    padding: 14px 28px;
    border-radius: var(--portal-radius-pill);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    text-decoration: none;
    transition: transform calc(0.3s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);

    &:hover {
      transform: translateY(-3px);
    }

    &--primary {
      background: var(--portal-color-primary);
      color: var(--portal-color-on-primary);
      box-shadow: 0 16px 32px color-mix(in srgb, var(--portal-color-primary) 24%, transparent);
    }

    &--ghost {
      border: 1px solid color-mix(in srgb, var(--portal-color-text) 22%, transparent);
      color: var(--portal-color-text);
    }
  }

  /* 分界线：短暂拉开的一道强调色竖线，把「图」与「字」真正切开 */
  &__seam {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: color-mix(in srgb, var(--portal-color-accent) 72%, transparent);
    transform-origin: top center;
    animation: pb-split-seam calc(1.1s * var(--portal-motion-speed, 1)) cubic-bezier(0.7, 0, 0.2, 1) both;
    animation-delay: calc(0.1s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);

    .pb-split & {
      left: 0;
    }

    .pb-split--right & {
      left: auto;
      right: 0;
    }
  }

  /* 短视口（高 DPI/缩放后的有效 CSS 高度偏矮）：min-height 兜不住内容，
     正文栏的上下留白和字号按 vh 收紧，让标题、标签、按钮仍在一屏内 */
  @media (max-height: 780px) and (min-width: 761px) {
    &--full &__body {
      padding-top: clamp(36px, 6.5vh, 64px);
      padding-bottom: clamp(32px, 6vh, 56px);
    }

    &--full &__eyebrow {
      margin-bottom: 14px;
    }

    &--full &__title {
      font-size: clamp(32px, min(4.6vw, 7.6vh), 64px);
    }

    &--full &__subtitle {
      margin-top: 14px;
      font-size: calc(clamp(15px, 1.3vw, 18px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &--full &__chips {
      margin-top: 14px;
    }

    &--full &__chip {
      padding: 6px 12px;
    }

    &--full &__actions {
      margin-top: 18px;
    }

    &--full &__btn {
      min-width: 128px;
      padding: 11px 24px;
    }
  }

  /* 窄布局（手机/窄窗）：图片高度跟着视口走，不再用 52svh + 360px 硬下限，
     否则 720x600 这类窗口里单图片就吃掉 360px，正文必然被顶出屏幕 */
  @container (max-width: 760px) {
    grid-template-columns: 1fr;
    min-height: 0;

    &--right {
      grid-template-columns: 1fr;
    }

    &__media {
      order: 0 !important;
      height: clamp(200px, 38svh, 380px);
      min-height: 0;
    }

    &__body {
      order: 1 !important;
      padding: clamp(24px, 4.4vh, 44px) 24px clamp(20px, 3.8vh, 38px);
    }

    &__eyebrow {
      margin-bottom: 14px;
    }

    &__title {
      font-size: clamp(30px, 7.6vw, 44px);
    }

    &__subtitle {
      margin-top: 14px;
      font-size: calc(clamp(14px, 3.6vw, 17px) * var(--portal-font-scale));
    }

    &__desc {
      margin-top: 10px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &__chips {
      margin-top: 14px;
    }

    &__chip {
      padding: 6px 12px;
    }

    &__actions {
      margin-top: 18px;
    }

    &__btn {
      min-width: 0;
      padding: 11px 22px;
    }

    &__seam {
      display: none;
    }
  }

  /* 手机/窄窗再叠短视口：图片与正文一起收到最小档，720x600、375x667 也能一屏 */
  @media (max-height: 700px) and (max-width: 760px) {
    &--full &__media {
      height: clamp(140px, 24svh, 240px);
    }

    &--full &__body {
      padding-top: clamp(16px, 2.8vh, 24px);
      padding-bottom: clamp(14px, 2.4vh, 20px);
    }

    &--full &__eyebrow {
      margin-bottom: 10px;
    }

    &--full &__title {
      font-size: clamp(26px, 6.6vw, 36px);
    }

    &--full &__subtitle {
      margin-top: 10px;
      font-size: calc(clamp(13px, 3.4vw, 15px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(12px * var(--portal-font-scale));
    }

    &--full &__chips {
      margin-top: 10px;
    }

    &--full &__chip {
      padding: 5px 10px;
    }

    &--full &__actions {
      margin-top: 12px;
    }

    &--full &__btn {
      padding: 9px 20px;
    }
  }

  /* 手机横屏（高度 ≤520px）：竖屏时的留白与字号在这个高度全放不下，再收一档 */
  @media (max-height: 520px) and (min-width: 761px) {
    &--full &__body {
      padding-top: clamp(12px, 3.4vh, 18px);
      padding-bottom: clamp(10px, 3vh, 16px);
    }

    &--full &__eyebrow {
      margin-bottom: 8px;
    }

    &--full &__title {
      font-size: clamp(24px, min(4vw, 8vh), 44px);
    }

    &--full &__subtitle {
      margin-top: 8px;
      font-size: calc(clamp(13px, 1.2vw, 15px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 6px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.6;
    }

    &--full &__chips {
      margin-top: 8px;
    }

    &--full &__chip {
      padding: 4px 10px;
    }

    &--full &__actions {
      margin-top: 10px;
    }

    &--full &__btn {
      min-width: 0;
      padding: 8px 18px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &__media-clip {
      animation: none;
      clip-path: none;
    }

    &__img,
    &__chips,
    &__eyebrow,
    &__title,
    &__subtitle,
    &__desc,
    &__actions,
    &__seam {
      animation: none;
    }

    &__seam {
      transform: scaleY(1);
    }
  }
}

@keyframes pb-split-reveal {
  from {
    clip-path: var(--reveal-from, inset(0 100% 0 0));
  }
  to {
    clip-path: inset(0 0 0 0);
  }
}

@keyframes pb-split-zoom {
  from {
    transform: scale(1.02) translate3d(0, 0, 0);
  }
  to {
    transform: scale(1.12) translate3d(-1.2%, -1.4%, 0);
  }
}

@keyframes pb-split-rise {
  from {
    opacity: 0;
    transform: translateY(44px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pb-split-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes pb-split-seam {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}
</style>
