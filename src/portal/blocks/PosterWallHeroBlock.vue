<template>
  <section
    v-if="cards.length"
    ref="root"
    class="pb-wall"
    :class="{ 'pb-wall--full': fullScreen }"
    @pointermove="onPointerMove"
    @pointerleave="resetPointer"
  >
    <div class="pb-wall__dots" aria-hidden="true"></div>

    <div class="pb-wall__head">
      <p v-if="eyebrow" class="pb-wall__eyebrow">{{ eyebrow }}</p>
      <h1 v-if="title" class="pb-wall__title">{{ title }}</h1>
      <p v-if="subtitle" class="pb-wall__subtitle">{{ subtitle }}</p>
      <p v-if="description" class="pb-wall__desc">{{ description }}</p>
      <PortalBlockLink v-if="ctaText" :url="ctaLink" class="pb-wall__cta">{{ ctaText }}</PortalBlockLink>
    </div>

    <div class="pb-wall__stage">
      <figure
        v-for="(card, index) in cards"
        :key="card.key"
        class="pb-wall__card"
        :class="`pb-wall__card--${index}`"
        :style="{ '--card-delay': `${index * 120}ms` }"
      >
        <span class="pb-wall__tape" aria-hidden="true"></span>
        <img :src="card.image" :alt="card.caption || title || '首屏照片'" loading="lazy" decoding="async" width="900" height="1200" :style="{ objectPosition: card.crop }" />
        <figcaption v-if="showCaptions && card.caption" class="pb-wall__caption">
          <span class="pb-wall__index">{{ card.index }}</span>
          <span>{{ card.caption }}</span>
        </figcaption>
      </figure>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import { bannerSlides } from './bannerSlides'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 拍立得墙首屏（poster-wall-hero）：一张主图按不同裁切做成六张相纸钉在墙上。
 *
 * 参考 motionsites 的 Record Shelf / Moss Island：标题在左，照片墙在右错落排开。
 * 演示站每站只有一张首屏图，所以六张卡的差异化来自裁切位、倾角与 captionsText；
 * 多图站则一图一卡。卡片入场是「甩上墙」的强动效，悬停抬起并转正。
 * reduced-motion / motion=none 时全部静止。手机端退成两列相纸网格。
 */
const props = defineProps<BlockContext>()

const root = ref<HTMLElement | null>(null)
let frame = 0

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const firstSlide = computed(() => bannerSlides(props.blockProps).find(slide => slide.mediaType === 'IMAGE' && slide.image))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow') || firstSlide.value?.eyebrow || '')
const title = computed(() => text(props.blockProps, 'title') || firstSlide.value?.title || '')
const subtitle = computed(() => text(props.blockProps, 'subtitle') || firstSlide.value?.subtitle || '')
const description = computed(() => text(props.blockProps, 'description') || firstSlide.value?.description || '')
const ctaText = computed(() => text(props.blockProps, 'ctaText') || firstSlide.value?.ctaText || '')
const ctaLink = computed(() => text(props.blockProps, 'ctaLink') || firstSlide.value?.link || '')
const showCaptions = computed(() => flag(props.blockProps, 'showCaptions', true))

const CROPS = ['16% 24%', '78% 18%', '36% 64%', '62% 42%', '24% 80%', '86% 66%']

const captions = computed(() =>
  text(props.blockProps, 'captionsText')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean)
)

interface WallCard {
  key: string
  image: string
  caption: string
  index: string
  crop: string
}

const cards = computed<WallCard[]>(() => {
  const slides = bannerSlides(props.blockProps).filter(slide => slide.mediaType === 'IMAGE' && slide.image)
  const single = text(props.blockProps, 'imageUrl')

  if (!slides.length && !single) {
    return []
  }

  // 单图站：切六个局部，文案从 captionsText → 首条横幅字段里依次取
  const slide = slides[0]
  const pool = [
    ...captions.value,
    slide?.title,
    slide?.subtitle,
    slide?.note,
    slide?.description
  ].filter(Boolean)

  return CROPS.map((crop, index) => {
    const image = slides.length > 1 ? slides[index % slides.length].image : single || (slide?.image as string)
    return {
      key: `${index}-${image}`,
      image,
      caption: captions.value[index] || pool[index] || slide?.title || '',
      index: String(index + 1).padStart(2, '0'),
      crop
    }
  })
})

const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 整面墙轻微跟手：只写两个变量，rAF 合帧 */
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
.pb-wall {
  --pointer-x: 0;
  --pointer-y: 0;
  position: relative;
  display: grid;
  grid-template-columns: minmax(300px, 0.82fr) 1.18fr;
  align-items: center;
  gap: clamp(28px, 4vw, 64px);
  min-height: min(100svh, 960px);
  overflow: hidden;
  padding: clamp(96px, 11vh, 140px) clamp(24px, 5vw, 80px);
  background:
    radial-gradient(80% 70% at 8% 12%, color-mix(in srgb, var(--portal-color-primary) 12%, transparent), transparent 62%),
    radial-gradient(70% 60% at 96% 88%, color-mix(in srgb, var(--portal-color-accent) 14%, transparent), transparent 60%),
    var(--portal-color-bg);
  color: var(--portal-color-text);

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
  }

  /* 首屏铺满一屏时，照片墙高度按可用视口反向推算：
     上下留白 + 墙高恰好等于「视口 - 页头」，相纸底部不会被切在屏幕外 */
  @container (min-width: 821px) {
    &--full {
      padding: clamp(20px, 2.6vh, 28px) clamp(24px, 5vw, 80px);
    }

    &--full &__stage {
      height: min(calc(100svh - var(--pb-header-h, 68px) - clamp(40px, 5.2vh, 56px)), 720px);
    }
  }

  &__dots {
    position: absolute;
    inset: 0;
    opacity: 0.55;
    background-image: radial-gradient(color-mix(in srgb, var(--portal-color-text) 7%, transparent) 1px, transparent 1px);
    background-size: 26px 26px;
    mask-image: radial-gradient(72% 66% at 62% 46%, #000 30%, transparent 100%);
    pointer-events: none;
  }

  &__head {
    position: relative;
    z-index: 2;
    max-width: 560px;
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 22px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--portal-color-muted);

    &::before {
      content: '';
      width: 26px;
      height: 2px;
      background: var(--portal-color-accent);
    }
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: clamp(42px, 5.4vw, 84px);
    line-height: 1.02;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: var(--portal-color-heading);
    animation: pb-wall-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-play-state: var(--portal-motion-play, running);
  }

  &__subtitle {
    max-width: 480px;
    margin: 24px 0 0;
    font-size: calc(clamp(16px, 1.3vw, 20px) * var(--portal-font-scale));
    line-height: 1.65;
    color: var(--portal-color-muted);
  }

  &__desc {
    max-width: 460px;
    margin: 12px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.85;
    color: color-mix(in srgb, var(--portal-color-text) 60%, transparent);
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 30px;
    padding: 14px 30px;
    border-radius: var(--portal-radius-pill);
    background: var(--portal-color-primary);
    color: var(--portal-color-on-primary);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    text-decoration: none;
    transition: transform calc(0.3s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);

    &:hover {
      transform: translateY(-3px);
    }
  }

  &__stage {
    position: relative;
    z-index: 1;
    height: min(76vh, 720px);
    transform:
      translate3d(calc(var(--pointer-x) * 12px), calc(var(--pointer-y) * 10px), 0)
      rotate(calc(var(--pointer-x) * 1.2deg));
    transition: transform calc(0.6s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);
  }

  /* 相纸：白边、底影、顶部一小段胶带；位置由各槽位类给变量，手机端整体退成网格 */
  &__card {
    position: absolute;
    left: var(--card-x, 0%);
    top: var(--card-y, 0%);
    width: var(--card-w, 26%);
    margin: 0;
    padding: 10px 10px 14px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--portal-color-bg) 90%, #fff 10%);
    box-shadow:
      0 2px 0 color-mix(in srgb, var(--portal-color-text) 8%, transparent),
      0 26px 48px color-mix(in srgb, var(--portal-color-text) 22%, transparent);
    transform: rotate(var(--card-r, 0deg));
    animation: pb-wall-in calc(0.95s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) backwards;
    animation-delay: var(--card-delay, 0ms);
    animation-play-state: var(--portal-motion-play, running);
    will-change: transform;
    transition:
      transform calc(0.42s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1),
      box-shadow calc(0.42s * var(--portal-motion-speed, 1)) ease;
    z-index: var(--card-z, 1);

    img {
      display: block;
      width: 100%;
      aspect-ratio: 4 / 5;
      object-fit: cover;
      filter: saturate(1.08) contrast(1.03);
    }

    &:hover {
      transform: rotate(0deg) translateY(-16px) scale(1.06);
      box-shadow:
        0 2px 0 color-mix(in srgb, var(--portal-color-text) 8%, transparent),
        0 38px 64px color-mix(in srgb, var(--portal-color-text) 30%, transparent);
      z-index: 20;
    }

    &--0 {
      --card-x: 2%;
      --card-y: 6%;
      --card-w: 25%;
      --card-r: -6deg;
      --card-z: 3;
    }

    &--1 {
      --card-x: 27%;
      --card-y: 0%;
      --card-w: 28%;
      --card-r: 3.5deg;
      --card-z: 5;
    }

    &--2 {
      --card-x: 56%;
      --card-y: 7%;
      --card-w: 24%;
      --card-r: -2.5deg;
      --card-z: 2;
    }

    /* 第三张从右上往下挪一档，与 05/06 排成下排：
       原来的高位右挂会压住 03 的说明文字、又被 06 压住 04 的序号 */
    &--3 {
      --card-x: 76%;
      --card-y: 46%;
      --card-w: 23%;
      --card-r: 4deg;
      --card-z: 4;
    }

    &--4 {
      --card-x: 16%;
      --card-y: 46%;
      --card-w: 27%;
      --card-r: 5deg;
      --card-z: 6;
    }

    &--5 {
      --card-x: 47%;
      --card-y: 42%;
      --card-w: 26%;
      --card-r: -4.5deg;
      --card-z: 7;
    }
  }

  &__tape {
    position: absolute;
    top: -12px;
    left: 50%;
    width: 66px;
    height: 24px;
    background: color-mix(in srgb, var(--portal-color-accent) 24%, rgba(255, 255, 255, 0.86));
    transform: translateX(-50%) rotate(-2.4deg);
    opacity: 0.9;
    box-shadow: 0 2px 8px color-mix(in srgb, var(--portal-color-text) 12%, transparent);
  }

  &__caption {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 10px 2px 0;
    font-size: calc(12px * var(--portal-font-scale));
    line-height: 1.4;
    color: color-mix(in srgb, var(--portal-color-text) 72%, transparent);
  }

  &__index {
    font-family: var(--portal-font-heading);
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--portal-color-accent);
  }

  @container (max-width: 820px) {
    grid-template-columns: 1fr;
    align-items: start;
    padding-top: clamp(32px, 6vh, 64px);
    padding-bottom: clamp(28px, 5vh, 72px);

    &__stage {
      display: flex;
      gap: 14px;
      height: auto;
      padding-top: 14px;
      padding-bottom: 4px;
      overflow-x: auto;
      overflow-y: hidden;
      scroll-snap-type: x proximity;
      transform: none;
    }

    &__card {
      position: relative;
      left: auto;
      top: auto;
      flex: 0 0 auto;
      width: clamp(128px, 44vw, 230px);
      transform: rotate(var(--card-r, 0deg));
      scroll-snap-align: start;
    }

    &__title {
      font-size: clamp(34px, 8.6vw, 52px);
    }

    &__head {
      max-width: none;
    }
  }

  /* 窄桌面 + 短视口（721-820 宽）：不让相纸墙退成纵向排布（会把首屏拉成两屏多），
     回到错落相纸墙，并按可用高度反算舞台高度 */
  @media (max-height: 780px) and (min-width: 721px) {
    &--full {
      grid-template-columns: minmax(260px, 0.82fr) 1.18fr;
      align-items: center;
      padding: clamp(14px, 2.2vh, 22px) clamp(20px, 4vw, 40px);
      gap: clamp(18px, 3vw, 32px);
    }

    &--full &__head {
      max-width: none;
    }

    &--full &__eyebrow {
      margin-bottom: clamp(8px, 1.6vh, 14px);
    }

    &--full &__title {
      font-size: clamp(30px, min(5.4vw, 8.4vh), 64px);
    }

    &--full &__subtitle {
      margin-top: clamp(10px, 1.8vh, 16px);
      font-size: calc(clamp(14px, 1.2vw, 17px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
      line-height: 1.7;
    }

    &--full &__cta {
      margin-top: clamp(12px, 2vh, 18px);
      padding: 10px 22px;
    }

    &--full &__stage {
      display: block;
      overflow: visible;
      height: min(calc(100svh - var(--pb-header-h, 68px) - clamp(36px, 4.8vh, 52px)), 720px);
    }

    &--full &__card {
      position: absolute;
      left: var(--card-x, 0%);
      top: var(--card-y, 0%);
      width: var(--card-w, 26%);
      transform: rotate(var(--card-r, 0deg));
    }
  }

  /* 手机竖屏偏矮时：横向相纸带再收一档，标题区同步收紧，保证仍在一屏内 */
  @media (max-height: 780px) and (max-width: 720px) {
    &--full {
      padding-top: clamp(20px, 4vh, 32px);
      padding-bottom: clamp(16px, 3vh, 24px);
    }

    &--full &__eyebrow {
      margin-bottom: 10px;
    }

    &--full &__title {
      font-size: clamp(28px, 7vw, 40px);
    }

    &--full &__subtitle {
      margin-top: 10px;
      font-size: calc(clamp(13px, 3.2vw, 15px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.6;
    }

    &--full &__cta {
      margin-top: 12px;
      padding: 9px 20px;
    }

    &--full &__card {
      width: clamp(96px, min(26vw, 20vh), 150px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &__title,
    &__card {
      animation: none;
    }

    &__stage {
      transform: none;
      transition: none;
    }

    &__card {
      transition: none;
    }
  }
}

@keyframes pb-wall-rise {
  from {
    opacity: 0;
    transform: translateY(42px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pb-wall-in {
  from {
    opacity: 0;
    transform: translateY(110px) scale(0.82) rotate(calc(var(--card-r, 0deg) + 10deg));
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1) rotate(var(--card-r, 0deg));
  }
}
</style>
