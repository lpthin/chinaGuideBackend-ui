<template>
  <section v-if="baseCards.length" class="pb-gallery" :class="{ 'pb-gallery--full': fullScreen }">
    <div class="pb-gallery__head">
      <div class="pb-gallery__intro">
        <p v-if="eyebrow" class="pb-gallery__eyebrow">{{ eyebrow }}</p>
        <h1 v-if="titleLines.length" class="pb-gallery__title">
          <span v-for="(line, index) in titleLines" :key="index" class="pb-gallery__line">{{ line }}</span>
        </h1>
        <p v-if="subtitle" class="pb-gallery__subtitle">{{ subtitle }}</p>
        <p v-if="description" class="pb-gallery__desc">{{ description }}</p>
      </div>
      <div class="pb-gallery__side">
        <PortalBlockLink v-if="ctaText" :url="ctaLink" class="pb-gallery__cta">{{ ctaText }}</PortalBlockLink>
        <p v-if="note" class="pb-gallery__note">{{ note }}</p>
      </div>
    </div>

    <div class="pb-gallery__stage">
      <div class="pb-gallery__shelf" aria-hidden="true"></div>
      <div
        class="pb-gallery__track"
        :class="{ 'pb-gallery__track--pausable': pauseOnHover }"
        :style="{ '--rail-speed': `${speedSeconds}s` }"
      >
        <div
          v-for="(group, groupIndex) in railGroups"
          :key="groupIndex"
          class="pb-gallery__group"
          :aria-hidden="groupIndex === 1 ? 'true' : undefined"
        >
          <PortalBlockLink
            v-for="(card, index) in group"
            :key="card.key"
            :url="groupIndex === 0 ? card.link : ''"
            class="pb-gallery__card"
            :class="{
              'pb-gallery__card--clone': groupIndex === 1,
              [`pb-gallery__card--tilt-${card.tilt}`]: card.tilt
            }"
            :style="{ '--card-enter-delay': `${(card.order % 4) * 140}ms` }"
          >
            <figure class="pb-gallery__frame">
              <img :src="card.image" :alt="card.alt || '首屏照片'" loading="lazy" decoding="async" width="900" height="1200" :style="{ objectPosition: card.crop }" />
              <figcaption v-if="showCaptions && card.caption" class="pb-gallery__caption">
                <span class="pb-gallery__index">{{ card.index }}</span>
                <span class="pb-gallery__label">{{ card.caption }}</span>
              </figcaption>
            </figure>
          </PortalBlockLink>
        </div>
      </div>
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
 * 横向画廊首屏（gallery-rail-hero）：标题压在上半屏，唱片架式图片轨道横穿下半屏。
 *
 * 参考 motionsites 的 Record Shelf。演示站每站只有一张首屏大图，所以单图会按不同
 * object-position 裁成四张「唱片封套」，再配 captionsText（`|` 分隔）或横幅自带文案；
 * 多图站则一图一卡。轨道用复制一份实现无缝循环，复制那份对读屏隐藏。
 *
 * 动效只做位移与缩放；悬停暂停、reduced-motion / motion=none 全部静止。
 */
const props = defineProps<BlockContext>()

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const firstSlide = computed(() => bannerSlides(props.blockProps).find(slide => slide.mediaType === 'IMAGE' && slide.image))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow') || firstSlide.value?.eyebrow || '')
const title = computed(() => text(props.blockProps, 'title') || firstSlide.value?.title || '')
/** `|` 断行：中文标题交给数据指定换行点，避免浏览器按字宽把「更大」拆开 */
const titleLines = computed(() => title.value.split('|').map(line => line.trim()).filter(Boolean))
const subtitle = computed(() => text(props.blockProps, 'subtitle') || firstSlide.value?.subtitle || '')
const description = computed(() => text(props.blockProps, 'description') || firstSlide.value?.description || '')
const note = computed(() => text(props.blockProps, 'note'))
const ctaText = computed(() => text(props.blockProps, 'ctaText') || firstSlide.value?.ctaText || '')
const ctaLink = computed(() => text(props.blockProps, 'ctaLink') || firstSlide.value?.link || '')
const pauseOnHover = computed(() => flag(props.blockProps, 'pauseOnHover', true))
const showCaptions = computed(() => flag(props.blockProps, 'showCaptions', true))

/** 速度枚举转秒数：慢 / 标准 / 快 */
const speedSeconds = computed(() => {
  const speed = text(props.blockProps, 'speed')
  if (speed === 'slow') return 52
  if (speed === 'fast') return 22
  return 34
})

/** 同一张图排成唱片墙时用的裁切位：每格取一点不同的局部 */
const CROPS = ['18% 32%', '74% 24%', '38% 72%', '62% 48%']

const captions = computed(() =>
  text(props.blockProps, 'captionsText')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean)
)

interface RailCard {
  key: string
  image: string
  alt: string
  caption: string
  index: string
  crop: string
  tilt: number
  order: number
  link: string
}

const baseCards = computed<RailCard[]>(() => {
  const slides = bannerSlides(props.blockProps).filter(slide => slide.mediaType === 'IMAGE' && slide.image)

  if (!slides.length) {
    return []
  }

  // 单图站点：切四种裁切，文案依次从 captionsText、标题、副标题、备注里取
  if (slides.length === 1) {
    const slide = slides[0]
    const pool = [
      ...captions.value,
      slide.title,
      slide.subtitle,
      slide.note,
      slide.description
    ].filter(Boolean)
    return CROPS.map((crop, index) => ({
      key: `${slide.id}-crop-${index}`,
      image: slide.image,
      alt: pool[index] || slide.title || '首屏画廊',
      caption: pool[index] || '',
      index: String(index + 1).padStart(2, '0'),
      crop,
      tilt: index % 2 === 0 ? -1 : 1,
      order: index,
      link: ''
    }))
  }

  return slides.map((slide, index) => ({
    key: `${slide.id}-${index}`,
    image: slide.image,
    alt: slide.title || '首屏画廊',
    caption: captions.value[index] || slide.title || slide.subtitle,
    index: String(index + 1).padStart(2, '0'),
    crop: '50% 45%',
    tilt: index % 2 === 0 ? -1 : 1,
    order: index,
    link: slide.link
  }))
})

/** 两组等宽卡片接成一条轨道：translateX(-50%) 才能无缝回到起点 */
const railGroups = computed<RailCard[][]>(() => [baseCards.value, baseCards.value])
</script>

<style scoped lang="less">
.pb-gallery {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: min(100svh, 960px);
  overflow: hidden;
  padding: clamp(96px, 11vh, 140px) 0 clamp(72px, 9vh, 110px);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--portal-color-primary) 8%, transparent) 0%, transparent 46%),
    var(--portal-color-bg);
  color: var(--portal-color-text);

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
  }

  /* 首屏是一整屏时，标题与卡片随视口高度收紧：
     一屏里要同时看到标题与整排卡片，不能永远切掉半张卡 */
  @container (min-width: 721px) {
    &--full {
      padding: clamp(34px, 4.8vh, 56px) 0 clamp(30px, 3.8vh, 46px);
    }

    &--full &__head {
      margin-bottom: clamp(24px, 3vh, 34px);
    }

    &--full &__title {
      font-size: clamp(42px, min(6.6vw, 8.8vh), 100px);
    }

    &--full &__subtitle {
      margin-top: clamp(14px, 2vh, 22px);
    }

    &--full &__card {
      width: clamp(156px, min(18vw, 24vh), 280px);
    }

    &--full &__track {
      padding-bottom: clamp(34px, 4.4vh, 50px);
    }

    &--full &__shelf {
      bottom: clamp(18px, 2.6vh, 32px);
    }
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 32px;
    width: 100%;
    max-width: var(--portal-section-max-width);
    margin: 0 auto clamp(42px, 5vh, 64px);
    padding: 0 clamp(24px, 6vw, 96px);
  }

  &__intro {
    max-width: 760px;
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 22px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.2em;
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
    font-size: clamp(46px, 6.6vw, 104px);
    line-height: 1;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: var(--portal-color-heading);
    animation: pb-gallery-rise calc(0.9s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-play-state: var(--portal-motion-play, running);
  }

  &__line {
    display: block;
  }

  &__subtitle {
    max-width: 560px;
    margin: 26px 0 0;
    font-size: calc(clamp(16px, 1.3vw, 20px) * var(--portal-font-scale));
    line-height: 1.65;
    color: var(--portal-color-muted);
  }

  &__desc {
    max-width: 520px;
    margin: 12px 0 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.8;
    color: color-mix(in srgb, var(--portal-color-text) 60%, transparent);
  }

  &__side {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 8px;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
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

  &__note {
    margin: 0;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
    color: var(--portal-color-muted);
  }

  &__stage {
    position: relative;
    width: 100%;
    overflow: hidden;
  }

  /* 搁板：压在卡片底沿的一条强调色横杠 */
  &__shelf {
    position: absolute;
    right: 0;
    bottom: clamp(34px, 4vh, 52px);
    left: 0;
    height: 14px;
    background: color-mix(in srgb, var(--portal-color-accent) 82%, var(--portal-color-text) 8%);
    opacity: 0.9;
  }

  &__track {
    display: flex;
    align-items: flex-end;
    width: max-content;
    padding-bottom: clamp(58px, 7vh, 84px);
    animation: pb-gallery-rail calc(var(--rail-speed, 34s) * var(--portal-motion-speed, 1)) linear infinite;
    animation-play-state: var(--portal-motion-play, running);
    will-change: transform;

    &--pausable:hover {
      animation-play-state: paused;
    }
  }

  &__group {
    display: flex;
    align-items: flex-end;
    gap: clamp(18px, 2.6vw, 42px);
    padding: 0 clamp(24px, 6vw, 96px);
  }

  &__card {
    display: block;
    position: relative;
    z-index: 1;
    flex: 0 0 auto;
    width: clamp(190px, 19vw, 300px);
    text-decoration: none;
    color: inherit;
    transform: rotate(calc(var(--card-tilt, 0) * 0.8deg));
    transition: transform calc(0.4s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);

    &:hover {
      transform: rotate(0deg) translateY(-14px) scale(1.035);
    }

    &--tilt--1 {
      --card-tilt: -1;
    }

    &--tilt-1 {
      --card-tilt: 1;
    }

    &--clone {
      pointer-events: none;
    }
  }

  &__frame {
    margin: 0;
    padding: clamp(10px, 1vw, 16px);
    border-radius: var(--portal-radius);
    background: color-mix(in srgb, var(--portal-color-bg) 86%, var(--portal-color-text) 6%);
    box-shadow:
      0 1px 0 color-mix(in srgb, var(--portal-color-text) 10%, transparent),
      0 26px 44px color-mix(in srgb, var(--portal-color-text) 16%, transparent);
    animation: pb-gallery-enter calc(0.7s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--card-enter-delay, 0ms);
    animation-play-state: var(--portal-motion-play, running);

    img {
      display: block;
      width: 100%;
      aspect-ratio: 4 / 5;
      border-radius: calc(var(--portal-radius) * 0.6);
      object-fit: cover;
      filter: saturate(1.04) contrast(1.02);
    }
  }

  &__caption {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 12px 4px 2px;
  }

  &__index {
    font-family: var(--portal-font-heading);
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--portal-color-accent);
  }

  &__label {
    overflow: hidden;
    font-size: calc(13px * var(--portal-font-scale));
    white-space: nowrap;
    text-overflow: ellipsis;
    color: color-mix(in srgb, var(--portal-color-text) 72%, transparent);
  }

  /* 短视口（高 DPI/缩放后的有效 CSS 高度偏矮）：标题区与卡片再收一档，
     保证整排卡片连底沿搁板仍在一屏内 */
  @media (max-height: 780px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(18px, 3vh, 30px);
      padding-bottom: clamp(14px, 2.4vh, 24px);
    }

    &--full &__head {
      margin-bottom: clamp(12px, 2vh, 20px);
    }

    &--full &__eyebrow {
      margin-bottom: 12px;
    }

    &--full &__title {
      font-size: clamp(30px, min(6vw, 7.2vh), 80px);
    }

    &--full &__subtitle {
      margin-top: 10px;
      font-size: calc(clamp(14px, 1.2vw, 17px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &--full &__side {
      gap: 10px;
      padding-bottom: 0;
    }

    &--full &__cta {
      padding: 10px 22px;
    }

    &--full &__card {
      width: clamp(112px, min(16vw, 20vh), 260px);
    }

    &--full &__track {
      padding-bottom: clamp(22px, 3.2vh, 32px);
    }

    &--full &__shelf {
      bottom: clamp(10px, 1.8vh, 18px);
    }
  }

  /* 窄窗/手机：整块首屏改成竖向排布，上下留白、标题与卡片都按窄视口收紧，
     否则基础断点里的 96px 顶部留白 + 大标题会把卡片带出屏幕 */
  @container (max-width: 720px) {
    &--full {
      padding: clamp(20px, 5vh, 44px) 0 clamp(16px, 4vh, 32px);
    }

    &__head {
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: clamp(12px, 2.6vh, 24px);
      padding: 0 24px;
    }

    &__eyebrow {
      margin-bottom: 12px;
    }

    &__title {
      font-size: clamp(30px, 8.6vw, 46px);
    }

    &__subtitle {
      margin-top: 12px;
      font-size: calc(clamp(14px, 3.6vw, 16px) * var(--portal-font-scale));
    }

    &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &__side {
      gap: 10px;
      padding-bottom: 0;
    }

    &__cta {
      padding: 10px 22px;
    }

    &__group {
      padding: 0 24px;
    }

    &__card {
      width: clamp(132px, 40vw, 200px);
    }

    &__track {
      padding-bottom: clamp(24px, 4vh, 36px);
    }

    &__shelf {
      bottom: clamp(10px, 2vh, 18px);
    }
  }

  /* 手机/窄窗 + 短视口再收一档，保证 720x600、375x667 一屏放完标题与整排卡片 */
  @media (max-height: 780px) and (max-width: 720px) {
    &--full {
      padding-top: clamp(14px, 3.4vh, 24px);
      padding-bottom: clamp(10px, 2.4vh, 18px);
    }

    &--full &__head {
      margin-bottom: 12px;
    }

    &--full &__eyebrow {
      margin-bottom: 8px;
    }

    &--full &__title {
      font-size: clamp(26px, 7vw, 38px);
    }

    &--full &__subtitle {
      margin-top: 8px;
      font-size: calc(clamp(13px, 3.2vw, 15px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 6px;
      font-size: calc(12px * var(--portal-font-scale));
    }

    &--full &__side {
      gap: 8px;
    }

    &--full &__cta {
      padding: 8px 18px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &--full &__card {
      width: clamp(108px, min(30vw, 18vh), 170px);
    }

    &--full &__track {
      padding-bottom: clamp(16px, 2.6vh, 24px);
    }

    &--full &__shelf {
      bottom: 8px;
    }
  }

  /* 手机横屏（高度 ≤520px）：横屏时宽度仍走桌面断点，但高度只有 390-430，
     标题区、卡片与搁板必须再压一档，否则整排卡片底部会被切掉 */
  @media (max-height: 520px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(10px, 2.6vh, 16px);
      padding-bottom: clamp(6px, 1.8vh, 12px);
    }

    &--full &__head {
      margin-bottom: 8px;
    }

    &--full &__eyebrow {
      margin-bottom: 6px;
    }

    &--full &__title {
      font-size: clamp(26px, min(5vw, 7vh), 52px);
    }

    &--full &__subtitle {
      margin-top: 6px;
      font-size: calc(clamp(12px, 1.2vw, 14px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 4px;
      font-size: calc(11px * var(--portal-font-scale));
    }

    &--full &__side {
      gap: 4px;
      padding-bottom: 0;
    }

    &--full &__cta {
      padding: 7px 16px;
      font-size: calc(12px * var(--portal-font-scale));
    }

    &--full &__group {
      gap: 12px;
      padding: 0 16px;
    }

    &--full &__card {
      width: clamp(72px, min(16vw, 22vh), 170px);
    }

    &--full &__track {
      padding-bottom: clamp(12px, 2.2vh, 18px);
    }

    &--full &__shelf {
      bottom: 6px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &__title,
    &__track,
    &__frame {
      animation: none;
    }

    &__card {
      transform: none;
      transition: none;
    }
  }
}

@keyframes pb-gallery-rail {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(-50%, 0, 0);
  }
}

@keyframes pb-gallery-rise {
  from {
    opacity: 0;
    transform: translateY(46px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pb-gallery-enter {
  from {
    opacity: 0;
    transform: translateY(64px) scale(0.94);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
