<template>
  <section v-if="hasContent" class="pb-hero" :class="{ 'pb-hero--full': fullScreen }">
    <div class="pb-hero__bg" aria-hidden="true">
      <div v-if="photoStyle" class="pb-hero__photo" :style="photoStyle"></div>
      <span class="pb-hero__shape pb-hero__shape--1"></span>
      <span class="pb-hero__shape pb-hero__shape--2"></span>
    </div>
    <div class="pb-container pb-hero__content">
      <span v-if="eyebrow" class="pb-hero__eyebrow">{{ eyebrow }}</span>
      <h1 v-if="title" class="pb-hero__title">{{ title }}</h1>
      <p v-if="subtitle" class="pb-hero__subtitle">{{ subtitle }}</p>
      <p v-if="description" class="pb-hero__desc">{{ description }}</p>
      <div v-if="primaryText || secondaryText" class="pb-hero__actions">
        <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-hero__btn pb-hero__btn--primary">
          {{ primaryText }}
        </PortalBlockLink>
        <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-hero__btn pb-hero__btn--ghost">
          {{ secondaryText }}
        </PortalBlockLink>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/**
 * 主视觉：槽位全空就整块不渲染，不留一块只有渐变的空白高度。
 *
 * <p>{@code imageUrl} 这一格是 Spec-C §6.5-5 要的那张主视觉图：以前除了页头 logo，全站没有第二个
 * 能填图的槽，"给 hero 配一张图"这句话在渲染层无处落笔。它按**底图**处理——铺在渐变之上、文字之下，
 * 所以 {@code hasContent} 刻意不看它：一张图配零文案不是一个可用的主视觉，让这种组合渲染出来，
 * 页首就只剩一张孤图，而缺文案这件事本该由"这一块没出来"暴露出去。</p>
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

/**
 * 只认「站内相对路径」或 https 绝对地址，且不含引号/括号/空白/反斜杠。
 *
 * <p>值来自素材库或 AI 输出，最后要拼进 CSS 的 {@code url("...")}。放行一个带引号或括号的字符串，
 * 等于允许写图的人往这一格的样式里追加任意声明；认不下就当没有这张图，宁地图位空着。</p>
 */
const photoUrl = computed(() => {
  const value = text(props.blockProps, 'imageUrl')
  if (!value) {
    return ''
  }
  const absolute = /^https:\/\/[^\s"'()\\]+$/i
  const relative = /^\/[^\s"'()\\]*$/
  return absolute.test(value) || relative.test(value) ? value : ''
})

const photoStyle = computed(() => (photoUrl.value ? { backgroundImage: `url("${photoUrl.value}")` } : null))

/**
 * 全屏槽（后端 hero dataSchema 里的 fullScreen 布尔）：为真时这一屏占满视口。
 * 默认关——没有整屏视觉料的站，硬拉 100vh 只会露出一大片空渐变。
 */
const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', false))

const hasContent = computed(() => Boolean(title.value || subtitle.value || description.value || eyebrow.value))
</script>

<style scoped lang="less">
.pb-hero {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 580px;
  padding: calc(112px * var(--portal-spacing-scale)) 0 calc(96px * var(--portal-spacing-scale));
  overflow: hidden;
  /* 深色底由「主色 + 深海蓝」混出来：参照火山引擎的深蓝主视觉，
     冷色站是蓝，暖色站也不会退回陶土褐。 */
  background: linear-gradient(
    118deg,
    color-mix(in srgb, var(--portal-color-primary) 58%, #041B3D) 0%,
    color-mix(in srgb, var(--portal-color-primary) 28%, #07204A) 52%,
    #050F24 100%
  );

  &__bg {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
    background-size: 56px 56px;

    /* 右侧一团暖光，让深底不至于平：颜色仍派生自主色，换配色不用改这里 */
    &::after {
      content: '';
      position: absolute;
      width: 560px;
      height: 560px;
      right: -90px;
      bottom: -260px;
      border-radius: 50%;
      background: radial-gradient(circle, color-mix(in srgb, var(--portal-color-primary) 42%, transparent), transparent 68%);
    }
  }

  /* 主视觉底图：压在渐变之上、文字之下，靠透明度让位给白色标题——
     这里不做"图够暗就提亮"的判断，那需要知道图片内容，而区块层拿不到。 */
  &__photo {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    opacity: 0.34;
  }

  /* 右侧两道同心细弧，与 logo 的飞线同一种语言；
     以前是两团模糊色块，糊在标题后面看着像渲染没画完。 */
  &__shape {
    position: absolute;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: none;

    &--1 {
      width: 560px;
      height: 560px;
      top: -210px;
      right: -120px;
    }

    &--2 {
      width: 880px;
      height: 880px;
      top: -360px;
      right: -250px;
      border-color: rgba(255, 255, 255, 0.08);
    }
  }

  &__content {
    position: relative;
    max-width: 820px;
    margin-right: auto;
    text-align: left;
    color: #fff;

    /* 文字入场：逐层淡入上移。动效只长在装饰层，内容本身不依赖动画才可见——
       reduced-motion 下整段关掉，文字直接以终态出现。 */
    > * {
      animation: pb-hero-rise 0.7s ease both;
    }

    > *:nth-child(2) {
      animation-delay: 0.08s;
    }

    > *:nth-child(3) {
      animation-delay: 0.16s;
    }

    > *:nth-child(4) {
      animation-delay: 0.24s;
    }

    > *:nth-child(5) {
      animation-delay: 0.32s;
    }
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 7px 17px 7px 13px;
    margin-bottom: 22px;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 20px;
    font-size: calc(13px * var(--portal-font-scale));
    letter-spacing: 0.02em;
    background: rgba(255, 255, 255, 0.08);

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.9);
    }
  }

  &__title {
    margin: 0 0 18px;
    max-width: 760px;
    font-size: calc(clamp(34px, 4.4vw, 56px) * var(--portal-font-scale));
    font-weight: 700;
    line-height: 1.12;
    letter-spacing: -1px;
  }

  &__subtitle {
    margin: 0 0 12px;
    max-width: 720px;
    font-size: calc(19px * var(--portal-font-scale));
    line-height: 1.65;
    color: rgba(255, 255, 255, 0.88);
  }

  &__desc {
    margin: 0 0 32px;
    max-width: 620px;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: rgba(255, 255, 255, 0.62);
  }

  &__actions {
    display: flex;
    gap: 14px;
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  &__btn {
    padding: 12px 30px;
    border-radius: calc(var(--portal-radius) - 2px);
    font-size: calc(15px * var(--portal-font-scale));
    text-decoration: none;

    &--primary {
      background: #fff;
      color: var(--portal-color-text);
      font-weight: 600;

      /* 主 CTA 的强调色落在交互态上：静止态仍是白底，
         悬停/键盘聚焦时底色翻成辅助色、外圈同色半透明描边。
         文字翻白：暖色方案里的辅助色是深陶土，深字压上去等于没有对比。 */
      &:hover,
      &:focus-visible {
        background: var(--portal-color-accent);
        color: #fff;
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--portal-color-accent) 35%, transparent);
      }
    }

    &--ghost {
      border: 1px solid rgba(255, 255, 255, 0.5);
      color: #fff;

      &:hover,
      &:focus-visible {
        border-color: rgba(255, 255, 255, 0.9);
        background: rgba(255, 255, 255, 0.08);
      }
    }
  }
}

@container portal-viewport (max-width: 640px) {
  .pb-hero {
    min-height: 440px;
    padding: calc(88px * var(--portal-spacing-scale)) 0 calc(64px * var(--portal-spacing-scale));

    &__desc {
      margin-bottom: 26px;
    }

    /* 窄屏同组 CTA 不再折成两行：一折行两个按钮中心线就差出一截（PR-R06 375×667 判错位）。
       改为同排等分、文字多时按钮内部换行、两边一起撑高，中心线仍在一条水平线上。 */
    &__actions {
      flex-wrap: nowrap;
      gap: 10px;
    }

    &__btn {
      flex: 1 1 0;
      min-width: 0;
      padding: 11px 14px;
      font-size: calc(13px * var(--portal-font-scale));
      text-align: center;
    }
  }
}

/* 全屏档：100vh 在移动浏览器上会把地址栏算进可视区（内容被顶出屏），
   所以先给 100vh 兜旧浏览器、再用 100svh（最小视口高）覆盖新浏览器。
   页头在文档流里占高，必须从视口高里减掉，否则首屏永远比屏幕多一截页头。 */
.pb-hero--full {
  min-height: calc(100vh - var(--pb-header-h, 68px));
  min-height: calc(100svh - var(--pb-header-h, 68px));
}

/* 矮视口：眉标/标题/副题/描述/按钮五层内容加固定大留白会超过一屏，
   留白与字号按视口高收紧（窄窗口的 640 断点仍由上面的容器查询兜底） */
@media (max-height: 640px) and (min-width: 641px) {
  .pb-hero {
    /* 矮视口（含笔记本矮窗与 844×390 横屏）地板不能再固定 580px：减掉页头后按可视高收，
       与设计包 `.pbv__frame.pb-style-*` 同名断点同一口径（PR-R06 首屏必过） */
    min-height: min(580px, calc(100svh - var(--pb-header-h, 68px) - 1px));
    padding-top: clamp(28px, 5vh, 56px);
    padding-bottom: clamp(24px, 4.4vh, 48px);

    &__eyebrow {
      margin-bottom: 12px;
      padding: 5px 13px 5px 10px;
      font-size: calc(12px * var(--portal-font-scale));
    }

    &__title {
      margin-bottom: 10px;
      font-size: calc(clamp(28px, min(4.4vw, 5.6vh), 52px) * var(--portal-font-scale));
    }

    &__subtitle {
      margin-bottom: 6px;
      font-size: calc(clamp(14px, 1.3vw, 18px) * var(--portal-font-scale));
      line-height: 1.5;
    }

    &__desc {
      margin-bottom: 14px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.6;
    }

    &__actions {
      gap: 8px;
    }

    &__btn {
      padding: 8px 18px;
      font-size: calc(12px * var(--portal-font-scale));
    }
  }
}

@media (max-height: 480px) {
  .pb-hero {
    padding-top: 14px;
    padding-bottom: 14px;

    &__eyebrow {
      margin-bottom: 6px;
      padding: 3px 10px 3px 8px;
      font-size: calc(10px * var(--portal-font-scale));
      gap: 6px;
    }

    &__title {
      margin-bottom: 6px;
      font-size: calc(clamp(22px, 6vh, 30px) * var(--portal-font-scale));
    }

    &__subtitle {
      margin-bottom: 4px;
      font-size: calc(12px * var(--portal-font-scale));
      line-height: 1.4;
    }

    &__desc {
      margin-bottom: 8px;
      font-size: calc(10px * var(--portal-font-scale));
      line-height: 1.45;
    }

    &__btn {
      padding: 6px 14px;
      font-size: calc(11px * var(--portal-font-scale));
    }
  }
}

@keyframes pb-hero-rise {
  from {
    opacity: 0;
    transform: translateY(18px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* 系统要求减少动效时，入场动画整段作废：这是无障碍硬约束，不是口味开关 */
@media (prefers-reduced-motion: reduce) {
  .pb-hero__content > * {
    animation: none;
  }
}
</style>
