<template>
  <section
    ref="root"
    class="pb-kinetic"
    :class="{ 'pb-kinetic--full': fullScreen }"
    @pointermove="onPointerMove"
    @pointerleave="resetPointer"
  >
    <div class="pb-kinetic__mesh" aria-hidden="true"></div>
    <div class="pb-kinetic__orbit" aria-hidden="true">
      <span class="pb-kinetic__orb pb-kinetic__orb--1"></span>
      <span class="pb-kinetic__orb pb-kinetic__orb--2"></span>
      <span class="pb-kinetic__orb pb-kinetic__orb--3"></span>
    </div>

    <div class="pb-kinetic__inner">
      <p v-if="eyebrow" class="pb-kinetic__eyebrow">{{ eyebrow }}</p>
      <h1 v-if="segments.length" class="pb-kinetic__title">
        <span v-for="(line, lineIndex) in segments" :key="lineIndex" class="pb-kinetic__line">
          <span class="pb-kinetic__line-inner" :style="{ '--line-delay': `${lineIndex * 160}ms` }">
            <template v-for="(part, partIndex) in line" :key="partIndex">
              <span :class="{ 'pb-kinetic__highlight': part.highlight }">{{ part.text }}</span>
            </template>
          </span>
        </span>
      </h1>
      <p v-if="subtitle" class="pb-kinetic__subtitle">{{ subtitle }}</p>
      <p v-if="description" class="pb-kinetic__desc">{{ description }}</p>
      <div v-if="primaryText || secondaryText" class="pb-kinetic__actions">
        <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-kinetic__btn pb-kinetic__btn--primary">
          {{ primaryText }}
        </PortalBlockLink>
        <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-kinetic__btn pb-kinetic__btn--ghost">
          {{ secondaryText }}
        </PortalBlockLink>
      </div>
    </div>

    <div v-if="ticker.length" class="pb-kinetic__ticker" aria-hidden="true">
      <div class="pb-kinetic__ticker-track">
        <span v-for="(item, index) in tickerLoop" :key="index" class="pb-kinetic__ticker-item">
          {{ item }}<i class="pb-kinetic__ticker-dot"></i>
        </span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 动态字体首屏（kinetic-type-hero）：整屏大字排版 + 逐行上浮 + 关键词荧光下划线。
 *
 * 参考 motionsites 的 Lena Varga / Record Shelf：不靠大图撑场，靠字级、断行和动效。
 * 标题用 `|` 手动断行；没有就给中文逗号断一刀。关键词 `highlight` 只加底色下划线，
 * 不换文字色——底色可能是深浅任意一套主题，换字色会在某几套包上掉对比度。
 * 动效只动 transform/opacity；reduced-motion 与站点 motion=none 时全部静止。
 */
const props = defineProps<BlockContext>()

const root = ref<HTMLElement | null>(null)
let frame = 0

const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const title = computed(() => text(props.blockProps, 'title'))
const highlight = computed(() => text(props.blockProps, 'highlight'))
const subtitle = computed(() => text(props.blockProps, 'subtitle'))
const description = computed(() => text(props.blockProps, 'description'))
const primaryText = computed(() => text(props.blockProps, 'primaryText'))
const primaryLink = computed(() => text(props.blockProps, 'primaryLink'))
const secondaryText = computed(() => text(props.blockProps, 'secondaryText'))
const secondaryLink = computed(() => text(props.blockProps, 'secondaryLink'))

/** 标题断行：显式 `|` 优先；否则在第一个中文逗号后断一刀；太短的行不硬断 */
const lines = computed(() => {
  const raw = title.value.trim()
  if (!raw) {
    return []
  }
  if (raw.includes('|')) {
    return raw.split('|').map(part => part.trim()).filter(Boolean)
  }
  const comma = raw.indexOf('，')
  if (comma > 2 && comma < raw.length - 2) {
    return [raw.slice(0, comma + 1), raw.slice(comma + 1).trim()]
  }
  return [raw]
})

/** 把每行按 highlight 切成三段，命中才包荧光下划线 */
const segments = computed(() =>
  lines.value.map(line => {
    const word = highlight.value.trim()
    if (!word) {
      return [{ text: line, highlight: false }]
    }
    const at = line.indexOf(word)
    if (at < 0) {
      return [{ text: line, highlight: false }]
    }
    return [
      { text: line.slice(0, at), highlight: false },
      { text: word, highlight: true },
      { text: line.slice(at + word.length), highlight: false }
    ].filter(part => part.text)
  })
)

/** 底部跑马灯文案：`|` 分隔；没给就不摆，避免空轨道 */
const ticker = computed(() =>
  text(props.blockProps, 'tickerText')
    .split('|')
    .map(item => item.trim())
    .filter(Boolean)
)
const tickerLoop = computed(() => [...ticker.value, ...ticker.value])

const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 指针视差：只写两个 CSS 变量，不逐帧动 DOM；rAF 合帧，离开归零 */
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
.pb-kinetic {
  --pointer-x: 0;
  --pointer-y: 0;
  position: relative;
  display: flex;
  align-items: center;
  min-height: min(100svh, 920px);
  overflow: hidden;
  padding: clamp(104px, 13vh, 168px) clamp(24px, 6vw, 96px) clamp(96px, 12vh, 140px);
  background:
    radial-gradient(120% 90% at 12% 4%, color-mix(in srgb, var(--portal-color-primary) 10%, transparent), transparent 60%),
    radial-gradient(100% 80% at 92% 96%, color-mix(in srgb, var(--portal-color-accent) 18%, transparent), transparent 62%),
    var(--portal-color-bg);
  color: var(--portal-color-text);

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
  }

  /* 细网格压在背景上，给大字一个「印刷底板」；只走边框色，深浅主题都成立 */
  &__mesh {
    position: absolute;
    inset: 0;
    opacity: 0.5;
    background-image:
      linear-gradient(color-mix(in srgb, var(--portal-color-text) 5%, transparent) 1px, transparent 1px),
      linear-gradient(90deg, color-mix(in srgb, var(--portal-color-text) 5%, transparent) 1px, transparent 1px);
    background-size: 72px 72px;
    mask-image: radial-gradient(70% 70% at 50% 42%, #000 20%, transparent 100%);
  }

  /* 三颗慢速光斑做环境动效；位移跟着指针走，幅度上限 22px */
  &__orbit {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  &__orb {
    position: absolute;
    border-radius: 50%;
    filter: blur(46px);
    opacity: 0.5;
    animation: pb-kinetic-drift calc(18s * var(--portal-motion-speed, 1)) ease-in-out infinite alternate;
    animation-play-state: var(--portal-motion-play, running);

    &--1 {
      width: clamp(180px, 26vw, 360px);
      height: clamp(180px, 26vw, 360px);
      left: 6%;
      top: 10%;
      background: color-mix(in srgb, var(--portal-color-primary) 30%, transparent);
    }

    &--2 {
      width: clamp(140px, 20vw, 280px);
      height: clamp(140px, 20vw, 280px);
      right: 8%;
      top: 32%;
      background: color-mix(in srgb, var(--portal-color-accent) 34%, transparent);
      animation-delay: -6s;
      animation-duration: calc(22s * var(--portal-motion-speed, 1));
    }

    &--3 {
      width: clamp(120px, 16vw, 220px);
      height: clamp(120px, 16vw, 220px);
      left: 38%;
      bottom: 6%;
      background: color-mix(in srgb, var(--portal-color-primary) 22%, var(--portal-color-accent) 12%);
      animation-delay: -12s;
      animation-duration: calc(26s * var(--portal-motion-speed, 1));
    }
  }

  &__inner {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: calc(var(--portal-section-max-width) + 120px);
    transform: translate3d(calc(var(--pointer-x) * 10px), calc(var(--pointer-y) * 8px), 0);
    transition: transform calc(0.5s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1);
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 28px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--portal-color-muted);

    &::before {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--portal-color-accent);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--portal-color-accent) 22%, transparent);
    }
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-weight: 800;
    font-size: clamp(52px, 8.4vw, 132px);
    line-height: 0.96;
    letter-spacing: -0.04em;
    color: var(--portal-color-text);
  }

  &__line {
    display: block;
    overflow: hidden;
    padding-bottom: 0.08em;
  }

  &__line-inner {
    display: block;
    animation: pb-kinetic-rise calc(1s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: var(--line-delay, 0ms);
    animation-play-state: var(--portal-motion-play, running);
  }

  /* 关键词不换字色，只在字下方压一条强调色块：任意主题的对比度都不受影响 */
  &__highlight {
    background: linear-gradient(
      transparent 64%,
      color-mix(in srgb, var(--portal-color-accent) 78%, transparent) 64%,
      color-mix(in srgb, var(--portal-color-accent) 78%, transparent) 92%,
      transparent 92%
    );
    padding-bottom: 0.04em;
  }

  &__subtitle {
    max-width: 620px;
    margin: 34px 0 0;
    font-size: calc(clamp(17px, 1.4vw, 22px) * var(--portal-font-scale));
    line-height: 1.6;
    color: var(--portal-color-muted);
  }

  &__desc {
    max-width: 560px;
    margin: 14px 0 0;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.8;
    color: color-mix(in srgb, var(--portal-color-text) 62%, transparent);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 38px;
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 148px;
    padding: 15px 30px;
    border-radius: var(--portal-radius-pill);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.02em;
    text-decoration: none;
    transition:
      transform calc(0.32s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1),
      box-shadow calc(0.32s * var(--portal-motion-speed, 1)) ease;

    &--primary {
      background: var(--portal-color-primary);
      color: var(--portal-color-on-primary);
      box-shadow: 0 14px 30px color-mix(in srgb, var(--portal-color-primary) 26%, transparent);

      &:hover {
        transform: translateY(-3px);
        box-shadow: 0 20px 40px color-mix(in srgb, var(--portal-color-primary) 34%, transparent);
      }
    }

    &--ghost {
      border: 1px solid color-mix(in srgb, var(--portal-color-text) 24%, transparent);
      color: var(--portal-color-text);
      background: color-mix(in srgb, var(--portal-color-bg) 72%, transparent);

      &:hover {
        transform: translateY(-3px);
        border-color: color-mix(in srgb, var(--portal-color-text) 48%, transparent);
      }
    }
  }

  &__ticker {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 2;
    overflow: hidden;
    border-top: 1px solid color-mix(in srgb, var(--portal-color-text) 12%, transparent);
    background: color-mix(in srgb, var(--portal-color-bg) 76%, transparent);
    backdrop-filter: blur(10px);
  }

  &__ticker-track {
    display: flex;
    width: max-content;
    padding: 16px 0;
    animation: pb-kinetic-marquee calc(24s * var(--portal-motion-speed, 1)) linear infinite;
    animation-play-state: var(--portal-motion-play, running);

    &:hover {
      animation-play-state: paused;
    }
  }

  &__ticker-item {
    display: inline-flex;
    align-items: center;
    gap: 18px;
    padding: 0 26px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--portal-color-muted);
    white-space: nowrap;
  }

  &__ticker-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--portal-color-accent);
  }

  /* 短视口（高 DPI/缩放后的有效 CSS 高度偏矮）：min-height 兜不住内容，
     这里按 vh 一起收紧字号与间距，保证大字、按钮和底部跑马灯仍在一屏内。
     大字标题在两行时的固有高度更高，断点比其余首屏高一档 */
  @media (max-height: 820px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(48px, 8vh, 84px);
      padding-bottom: clamp(56px, 8vh, 76px);
    }

    &--full &__eyebrow {
      margin-bottom: clamp(10px, 1.8vh, 18px);
    }

    &--full &__title {
      font-size: clamp(36px, min(8.4vw, 11vh), 108px);
    }

    &--full &__subtitle {
      margin-top: clamp(14px, 2.4vh, 22px);
      font-size: calc(clamp(14px, 1.2vw, 17px) * var(--portal-font-scale));
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(13px * var(--portal-font-scale));
    }

    &--full &__actions {
      margin-top: clamp(14px, 2.4vh, 22px);
    }

    &--full &__btn {
      padding: 11px 24px;
    }
  }

  @container (max-width: 720px) {
    &__title {
      font-size: clamp(40px, 11vw, 64px);
    }

    &__inner {
      transform: none;
    }
  }

  /* 手机/窄窗 + 短视口：基础留白与大字按 vh 收紧，并给底部跑马灯留出固定空间，
     保证 720x600、375x667 里标题、按钮和跑马灯仍在一屏内 */
  @media (max-height: 780px) and (max-width: 720px) {
    &--full {
      padding-top: clamp(20px, 4.4vh, 36px);
      padding-bottom: clamp(56px, 8vh, 72px);
    }

    &--full &__eyebrow {
      margin-bottom: clamp(8px, 1.6vh, 14px);
    }

    &--full &__title {
      font-size: clamp(30px, 6.4vw, 46px);
    }

    &--full &__subtitle {
      margin-top: clamp(10px, 2vh, 16px);
      font-size: calc(clamp(13px, 3vw, 15px) * var(--portal-font-scale));
      line-height: 1.5;
    }

    &--full &__desc {
      margin-top: 8px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.6;
    }

    &--full &__actions {
      margin-top: clamp(10px, 2vh, 14px);
    }

    &--full &__btn {
      min-width: 0;
      padding: 9px 20px;
    }
  }

  /* 手机横屏（高度 ≤520px）：大字标题按高度再压一档，并保留跑马灯固定空间 */
  @media (max-height: 520px) and (min-width: 721px) {
    &--full {
      padding-top: clamp(14px, 3.4vh, 22px);
      padding-bottom: clamp(40px, 9vh, 48px);
    }

    &--full &__eyebrow {
      margin-bottom: 8px;
    }

    &--full &__title {
      font-size: clamp(28px, min(6.4vw, 9vh), 72px);
    }

    &--full &__subtitle {
      margin-top: 10px;
      font-size: calc(clamp(12px, 1.2vw, 15px) * var(--portal-font-scale));
      line-height: 1.45;
    }

    &--full &__desc {
      margin-top: 6px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.5;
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
    &__orb,
    &__line-inner,
    &__ticker-track {
      animation: none;
    }

    &__inner {
      transform: none;
      transition: none;
    }
  }
}

@keyframes pb-kinetic-rise {
  from {
    opacity: 0;
    transform: translateY(112%) rotate(2.5deg);
  }
  to {
    opacity: 1;
    transform: translateY(0) rotate(0deg);
  }
}

@keyframes pb-kinetic-drift {
  from {
    transform: translate3d(calc(var(--pointer-x, 0) * 18px), calc(var(--pointer-y, 0) * 14px), 0) scale(1);
  }
  to {
    transform: translate3d(calc(var(--pointer-x, 0) * 34px + 16px), calc(var(--pointer-y, 0) * 24px - 12px), 0) scale(1.12);
  }
}

@keyframes pb-kinetic-marquee {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(-50%, 0, 0);
  }
}
</style>
