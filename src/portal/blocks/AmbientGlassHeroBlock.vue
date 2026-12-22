<template>
  <section
    v-if="heroImage || title"
    ref="root"
    class="pb-ambient"
    :class="{ 'pb-ambient--full': fullScreen }"
    @pointermove="onPointerMove"
    @pointerleave="resetPointer"
  >
    <div class="pb-ambient__scene" aria-hidden="true">
      <img v-if="heroImage" class="pb-ambient__img" :src="heroImage" :alt="title || '首页主视觉'" width="1600" height="900" decoding="async" />
      <span class="pb-ambient__aurora pb-ambient__aurora--1"></span>
      <span class="pb-ambient__aurora pb-ambient__aurora--2"></span>
      <span class="pb-ambient__aurora pb-ambient__aurora--3"></span>
      <span class="pb-ambient__grain"></span>
    </div>

    <div class="pb-ambient__content">
      <div v-if="tags.length" class="pb-ambient__tags">
        <span v-for="tag in tags" :key="tag" class="pb-ambient__tag">
          {{ tag }}
        </span>
      </div>

      <p v-if="eyebrow" class="pb-ambient__eyebrow">{{ eyebrow }}</p>
      <h1 v-if="title" class="pb-ambient__title">{{ title }}</h1>

      <div v-if="subtitle || description || primaryText || secondaryText" class="pb-ambient__glass">
        <p v-if="subtitle" class="pb-ambient__subtitle">{{ subtitle }}</p>
        <p v-if="description" class="pb-ambient__desc">{{ description }}</p>
        <div v-if="primaryText || secondaryText" class="pb-ambient__actions">
          <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-ambient__btn pb-ambient__btn--primary">
            {{ primaryText }}
          </PortalBlockLink>
          <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-ambient__btn pb-ambient__btn--ghost">
            {{ secondaryText }}
          </PortalBlockLink>
        </div>
      </div>
    </div>

    <span class="pb-ambient__edge" aria-hidden="true"></span>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 环境光玻璃首屏（ambient-glass-hero）：暮色实景铺底，极光在画面上慢速漂移，
 * 标题居中压字，正文收进一块毛玻璃卡。参考 motionsites 的 Solar Fog。
 *
 * 指针视差只写 --pointer-x/y 两个变量（rAF 合帧），背景、极光、玻璃卡各按不同倍率跟动；
 * 极光用主题主色/辅色混出，不写死品牌色。reduced-motion 与 motion=none 全部静止。
 */
const props = defineProps<BlockContext>()

const root = ref<HTMLElement | null>(null)
let frame = 0

const firstSlide = computed(() => bannerSlides(props.blockProps).find(slide => slide.mediaType === 'IMAGE' && slide.image))
const heroImage = computed(() => text(props.blockProps, 'imageUrl') || firstSlide.value?.image || '')

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow') || firstSlide.value?.eyebrow || '')
const title = computed(() => text(props.blockProps, 'title') || firstSlide.value?.title || '')
const subtitle = computed(() => text(props.blockProps, 'subtitle') || firstSlide.value?.subtitle || '')
const description = computed(() => text(props.blockProps, 'description') || firstSlide.value?.description || '')
const primaryText = computed(() => text(props.blockProps, 'primaryText') || firstSlide.value?.ctaText || '')
const primaryLink = computed(() => text(props.blockProps, 'primaryLink') || firstSlide.value?.link || '')
const secondaryText = computed(() => text(props.blockProps, 'secondaryText') || firstSlide.value?.secondaryCtaText || '')
const secondaryLink = computed(() => text(props.blockProps, 'secondaryLink') || firstSlide.value?.secondaryLink || '')

/** 玻璃标签：tagsText（`|` 分隔）优先，其次 tagOne/tagTwo/tagThree */
const tags = computed(() => {
  const packed = text(props.blockProps, 'tagsText')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean)
  if (packed.length) {
    return packed.slice(0, 3)
  }
  return [text(props.blockProps, 'tagOne'), text(props.blockProps, 'tagTwo'), text(props.blockProps, 'tagThree')]
    .filter(Boolean)
})

const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function onPointerMove(event: PointerEvent) {
  if (reducedMotion || !root.value || frame) {
    return
  }
  const rect = root.value.getBoundingClientRect()
  const x = ((event.clientX - rect.left) / rect.width - 0.5) * 2
  const y = ((event.clientY - rect.top) / rect.height - 0.5) * 2
  frame = requestAnimationFrame(() => {
    frame = 0
    root.value?.style.setProperty('--pointer-x', x.toFixed(3))
    root.value?.style.setProperty('--pointer-y', y.toFixed(3))
  })
}

function resetPointer() {
  root.value?.style.setProperty('--pointer-x', '0')
  root.value?.style.setProperty('--pointer-y', '0')
}
</script>

<style scoped lang="less">
.pb-ambient {
  --pointer-x: 0;
  --pointer-y: 0;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: min(100svh, 960px);
  overflow: hidden;
  padding: clamp(110px, 14vh, 170px) clamp(24px, 6vw, 88px) clamp(96px, 12vh, 140px);
  background:
    radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--portal-color-primary) 26%, #0b1220) 0%, transparent 62%),
    linear-gradient(160deg, color-mix(in srgb, var(--portal-color-text) 90%, #000) 0%, #0b1220 58%, color-mix(in srgb, var(--portal-color-primary) 34%, #05080f) 100%);
  color: #f7f9fb;
  isolation: isolate;

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
  }

  &__scene {
    position: absolute;
    inset: 0;
    z-index: 0;
  }

  &__img {
    position: absolute;
    inset: -6%;
    width: 112%;
    height: 112%;
    object-fit: cover;
    filter: saturate(0.92) brightness(0.82) contrast(1.05);
    transform:
      translate3d(calc(var(--pointer-x) * -14px), calc(var(--pointer-y) * -10px), 0)
      scale(1.04);
    transition: transform calc(0.7s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);
    animation: pb-ambient-breathe calc(26s * var(--portal-motion-speed, 1)) ease-in-out infinite alternate;
    animation-play-state: var(--portal-motion-play, running);
  }

  /* 极光：三团大半径柔光，屏幕混合；跟着指针做不同倍率的位移 */
  &__aurora {
    position: absolute;
    border-radius: 50%;
    filter: blur(70px);
    mix-blend-mode: screen;
    opacity: 0.6;
    animation: pb-ambient-drift calc(16s * var(--portal-motion-speed, 1)) ease-in-out infinite alternate;
    animation-play-state: var(--portal-motion-play, running);

    &--1 {
      width: 58vw;
      height: 46vw;
      left: -12%;
      top: 6%;
      background: color-mix(in srgb, var(--portal-color-primary) 62%, transparent);
    }

    &--2 {
      width: 52vw;
      height: 42vw;
      right: -8%;
      bottom: 2%;
      background: color-mix(in srgb, var(--portal-color-accent) 58%, transparent);
      animation-delay: -5s;
      animation-duration: calc(21s * var(--portal-motion-speed, 1));
    }

    &--3 {
      width: 30vw;
      height: 26vw;
      left: 38%;
      top: 34%;
      background: color-mix(in srgb, var(--portal-color-primary) 32%, var(--portal-color-accent) 26%, transparent);
      animation-delay: -11s;
      animation-duration: calc(26s * var(--portal-motion-speed, 1));
      opacity: 0.42;
    }
  }

  /* 细颗粒让整幅画面更像「照片」而不是纯渐变 */
  &__grain {
    position: absolute;
    inset: 0;
    opacity: 0.16;
    background-image:
      radial-gradient(color-mix(in srgb, #fff 8%, transparent) 0.6px, transparent 0.6px),
      radial-gradient(color-mix(in srgb, #fff 5%, transparent) 0.6px, transparent 0.6px);
    background-position: 0 0, 7px 9px;
    background-size: 13px 13px, 17px 17px;
    mix-blend-mode: overlay;
  }

  &__content {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 980px;
    text-align: center;
  }

  /* 三枚标签整组一起浮：各自错相位时它们永远不在一条基线上，看着像没对齐的按钮 */
  &__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin-bottom: clamp(26px, 4vh, 44px);
    animation: pb-ambient-float calc(7s * var(--portal-motion-speed, 1)) ease-in-out infinite alternate;
    animation-play-state: var(--portal-motion-play, running);
  }

  &__tag {
    padding: 8px 16px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: var(--portal-radius-pill);
    background: rgba(10, 14, 22, 0.26);
    backdrop-filter: blur(12px) saturate(1.2);
    color: rgba(255, 255, 255, 0.9);
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.1em;
  }

  &__eyebrow {
    margin: 0 0 20px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.7);
    animation: pb-ambient-fade calc(0.8s * var(--portal-motion-speed, 1)) ease both;
    animation-play-state: var(--portal-motion-play, running);
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: clamp(44px, 6.2vw, 96px);
    line-height: 1.02;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #fff;
    text-shadow: 0 6px 48px rgba(4, 8, 16, 0.5);
    animation: pb-ambient-rise calc(1s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(0.14s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  /* 玻璃卡：真毛玻璃 + 内高光边，抬升到画面上方；随指针做轻微反向位移 */
  &__glass {
    max-width: 640px;
    margin: clamp(30px, 4.6vh, 52px) auto 0;
    padding: clamp(26px, 3.4vw, 42px) clamp(24px, 3.6vw, 44px);
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: calc(var(--portal-radius-large) * 1.15);
    background:
      linear-gradient(135deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.05) 46%, rgba(255, 255, 255, 0.1)),
      rgba(12, 16, 24, 0.34);
    backdrop-filter: blur(22px) saturate(1.35);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 34px 70px rgba(2, 6, 14, 0.45);
    transform: translate3d(calc(var(--pointer-x) * 6px), calc(var(--pointer-y) * 4px), 0);
    transition: transform calc(0.7s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);
    animation: pb-ambient-fade calc(0.9s * var(--portal-motion-speed, 1)) ease both;
    animation-delay: calc(0.3s * var(--portal-motion-speed, 1));
    animation-play-state: var(--portal-motion-play, running);
  }

  &__subtitle {
    margin: 0;
    font-size: calc(clamp(16px, 1.4vw, 20px) * var(--portal-font-scale));
    line-height: 1.62;
    color: rgba(255, 255, 255, 0.92);
  }

  &__desc {
    margin: 12px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.8;
    color: rgba(255, 255, 255, 0.72);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
    margin-top: 26px;
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 138px;
    padding: 13px 28px;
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
      box-shadow: 0 14px 32px color-mix(in srgb, var(--portal-color-primary) 40%, transparent);
    }

    &--ghost {
      border: 1px solid rgba(255, 255, 255, 0.36);
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }
  }

  /* 底沿的一道细光，收住整幅画面 */
  &__edge {
    position: absolute;
    right: 18%;
    bottom: 0;
    left: 18%;
    z-index: 1;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
  }

  /* 短视口（高 DPI/缩放后的有效 CSS 高度偏矮）：min-height 兜不住内容，
     收紧上/下留白、标题与玻璃卡，保证整块首屏仍在一屏内。
     玻璃卡自带内边距，整块比其余几个首屏高，断点因此放到 830px */
  @media (max-height: 830px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(40px, 7vh, 72px);
      padding-bottom: clamp(36px, 6vh, 60px);
    }

    &--full &__tags {
      margin-bottom: clamp(12px, 2vh, 20px);
    }

    &--full &__tag {
      padding: 6px 14px;
    }

    &--full &__eyebrow {
      margin-bottom: 12px;
    }

    &--full &__title {
      font-size: clamp(34px, min(6.2vw, 10.4vh), 84px);
    }

    &--full &__glass {
      margin-top: clamp(14px, 2.6vh, 26px);
      padding: clamp(16px, 2.6vh, 24px) clamp(20px, 3.6vw, 38px);
    }

    &--full &__subtitle {
      font-size: calc(clamp(14px, 1.2vw, 17px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &--full &__actions {
      margin-top: 16px;
    }

    &--full &__btn {
      min-width: 124px;
      padding: 10px 24px;
    }
  }

  @container (max-width: 760px) {
    &__title {
      font-size: clamp(36px, 9.6vw, 54px);
    }

    &__glass {
      margin-top: 26px;
    }

    &__img,
    &__glass {
      transform: none;
    }
  }

  /* 窄窗/手机 + 短视口：基础留白是给整屏大图的，720x600 这类窗口里会把玻璃卡顶出屏幕，
     这里把上/下留白、标签、标题和玻璃卡一起收到最小档 */
  @media (max-height: 780px) and (max-width: 760px) {
    &--full {
      padding-top: clamp(24px, 5vh, 40px);
      padding-bottom: clamp(18px, 4vh, 30px);
    }

    &--full &__tags {
      margin-bottom: clamp(10px, 1.8vh, 16px);
    }

    &--full &__tag {
      padding: 4px 12px;
      font-size: calc(11px * var(--portal-font-scale));
    }

    &--full &__eyebrow {
      margin-bottom: 8px;
    }

    &--full &__title {
      font-size: clamp(28px, 8.4vw, 42px);
    }

    &--full &__glass {
      margin-top: clamp(10px, 2vh, 16px);
      padding: clamp(12px, 2vh, 16px) clamp(16px, 3.4vw, 26px);
    }

    &--full &__subtitle {
      font-size: calc(clamp(13px, 3.2vw, 15px) * var(--portal-font-scale));
      line-height: 1.5;
    }

    &--full &__desc {
      margin-top: 6px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.6;
    }

    &--full &__actions {
      margin-top: 12px;
    }

    &--full &__btn {
      min-width: 0;
      padding: 8px 18px;
    }
  }

  /* 手机横屏（高度 ≤520px）：把标签、标题与玻璃卡再压一档，844x390 这类也能一屏 */
  @media (max-height: 520px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(14px, 3.4vh, 22px);
      padding-bottom: clamp(10px, 2.8vh, 18px);
    }

    &--full &__tags {
      margin-bottom: 8px;
    }

    &--full &__tag {
      padding: 3px 10px;
    }

    &--full &__eyebrow {
      margin-bottom: 6px;
    }

    &--full &__title {
      font-size: clamp(26px, min(5.4vw, 8vh), 56px);
    }

    &--full &__glass {
      margin-top: 8px;
      padding: clamp(10px, 2vh, 14px) clamp(14px, 3vw, 22px);
    }

    &--full &__subtitle {
      font-size: calc(clamp(12px, 1.6vw, 14px) * var(--portal-font-scale));
      line-height: 1.45;
    }

    &--full &__desc {
      margin-top: 4px;
      font-size: calc(11px * var(--portal-font-scale));
      line-height: 1.5;
    }

    &--full &__actions {
      margin-top: 10px;
    }

    &--full &__btn {
      min-width: 0;
      padding: 7px 16px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &__img,
    &__aurora,
    &__tags,
    &__eyebrow,
    &__title,
    &__glass {
      animation: none;
    }

    &__img,
    &__glass {
      transform: none;
      transition: none;
    }
  }
}

@keyframes pb-ambient-breathe {
  from {
    transform: translate3d(calc(var(--pointer-x, 0) * -14px), calc(var(--pointer-y, 0) * -10px), 0) scale(1.04);
  }
  to {
    transform: translate3d(calc(var(--pointer-x, 0) * -14px - 1.5%), calc(var(--pointer-y, 0) * -10px + 1%), 0) scale(1.1);
  }
}

@keyframes pb-ambient-drift {
  from {
    transform: translate3d(calc(var(--pointer-x, 0) * 26px), calc(var(--pointer-y, 0) * 18px), 0) scale(1);
  }
  to {
    transform: translate3d(calc(var(--pointer-x, 0) * 44px + 4%), calc(var(--pointer-y, 0) * 30px - 3%), 0) scale(1.08);
  }
}

@keyframes pb-ambient-rise {
  from {
    opacity: 0;
    transform: translateY(36px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pb-ambient-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes pb-ambient-float {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-7px);
  }
}
</style>
