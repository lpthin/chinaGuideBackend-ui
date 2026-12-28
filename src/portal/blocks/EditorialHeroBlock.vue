<template>
  <section v-if="showSection" class="pb-editorial" :class="{ 'pb-editorial--full': fullScreen, 'pb-editorial--media-left': mediaPosition === 'left' }">
    <span class="pb-editorial__glow" aria-hidden="true" />
    <div class="pb-container pb-editorial__grid">
      <div class="pb-editorial__content">
        <p v-if="eyebrow" class="pb-editorial__eyebrow"><span class="pb-editorial__rule" aria-hidden="true" />{{ eyebrow }}</p>
        <h1 v-if="title" class="pb-editorial__title">
          <template v-for="(part, index) in titleParts" :key="index">
            <em v-if="part.em" class="pb-editorial__mark">{{ part.text }}</em>
            <template v-else>{{ part.text }}</template>
          </template>
        </h1>
        <p v-if="subtitle" class="pb-editorial__subtitle">{{ subtitle }}</p>
        <p v-if="description" class="pb-editorial__text">{{ description }}</p>
        <div v-if="primaryText || secondaryText" class="pb-editorial__actions">
          <PortalBlockLink v-if="primaryText" :url="primaryLink" class="pb-editorial__cta">{{ primaryText }}</PortalBlockLink>
          <PortalBlockLink v-if="secondaryText" :url="secondaryLink" class="pb-editorial__cta pb-editorial__cta--ghost">{{ secondaryText }}</PortalBlockLink>
        </div>
        <p v-if="note" class="pb-editorial__note">{{ note }}</p>
      </div>

      <div class="pb-editorial__visual">
        <figure class="pb-editorial__frame">
          <img v-if="imageUrl" :src="imageUrl" :alt="title || '首页主视觉'" class="pb-editorial__image" width="900" height="1100" decoding="async" fetchpriority="high" />
          <div v-else class="pb-editorial__placeholder" aria-hidden="true">
            <span class="pb-editorial__orb" />
            <span class="pb-editorial__monogram">{{ monogram }}</span>
          </div>
          <figcaption v-if="issue || caption" class="pb-editorial__caption">
            <span v-if="issue">{{ issue }}</span>
            <span v-if="caption">{{ caption }}</span>
          </figcaption>
        </figure>
        <span v-if="sideLabel" class="pb-editorial__side" aria-hidden="true">{{ sideLabel }}</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { flag, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 杂志分栏首屏：大标题 + 分栏视觉，强调词用辅色标记，图位缺失时用抽象渐变而非假图 */
const props = defineProps<BlockContext>()

const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const title = computed(() => text(props.blockProps, 'title'))
const highlight = computed(() => text(props.blockProps, 'highlight'))
const subtitle = computed(() => text(props.blockProps, 'subtitle'))
const description = computed(() => text(props.blockProps, 'description'))
const primaryText = computed(() => text(props.blockProps, 'primaryText'))
const primaryLink = computed(() => text(props.blockProps, 'primaryLink'))
const secondaryText = computed(() => text(props.blockProps, 'secondaryText'))
const secondaryLink = computed(() => text(props.blockProps, 'secondaryLink'))
const imageUrl = computed(() => text(props.blockProps, 'imageUrl'))
const note = computed(() => text(props.blockProps, 'note'))
const issue = computed(() => text(props.blockProps, 'issue'))
const caption = computed(() => text(props.blockProps, 'caption'))
const sideLabel = computed(() => text(props.blockProps, 'sideLabel'))
const mediaPosition = computed(() => (text(props.blockProps, 'mediaPosition') === 'left' ? 'left' : 'right'))
const fullScreen = computed(() => flag(props.blockProps, 'fullScreen', true))

const titleParts = computed(() => {
  const raw = title.value
  const mark = highlight.value
  if (!mark || !raw.includes(mark)) {
    return raw ? [{ text: raw, em: false }, ...(mark ? [{ text: mark, em: true }] : [])] : []
  }
  const out: Array<{ text: string; em: boolean }> = []
  const segments = raw.split(mark)
  segments.forEach((segment, index) => {
    if (segment) {
      out.push({ text: segment, em: false })
    }
    if (index < segments.length - 1) {
      out.push({ text: mark, em: true })
    }
  })
  return out
})

const monogram = computed(() => (eyebrow.value || title.value || 'A').trim().slice(0, 2))
const showSection = computed(() => Boolean(title.value || subtitle.value || description.value || imageUrl.value))
</script>

<style scoped lang="less">
.pb-editorial {
  position: relative;
  overflow: hidden;
  padding: calc(64px * var(--portal-spacing-scale)) 0 calc(56px * var(--portal-spacing-scale));
  background: var(--portal-color-bg);
  color: var(--portal-color-text);

  &--full {
    min-height: calc(100svh - var(--pb-header-h, 68px));
    display: flex;
    align-items: center;
  }

  &__glow {
    position: absolute;
    width: 46vw;
    height: 46vw;
    max-width: 620px;
    max-height: 620px;
    right: -12%;
    top: -18%;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--portal-color-accent) 42%, transparent), transparent 68%);
    filter: blur(12px);
    opacity: 0.55;
    animation: pb-editorial-float calc(16s * var(--portal-motion-speed)) ease-in-out infinite alternate;
    pointer-events: none;
  }

  &__grid {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    align-items: center;
    gap: calc(48px * var(--portal-spacing-scale));
  }

  &--media-left &__grid {
    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  }

  &--media-left &__content {
    order: 2;
  }

  &--media-left &__visual {
    order: 1;
  }

  &__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 20px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
    animation: pb-editorial-rise calc(0.7s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  &__rule {
    display: inline-block;
    width: 34px;
    height: 1px;
    background: currentColor;
    transform-origin: left center;
    animation: pb-editorial-rule calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.12s both;
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: clamp(40px, 5.4vw, 78px);
    line-height: 1.06;
    font-weight: var(--portal-font-heading-weight, 700);
    letter-spacing: -0.03em;
    color: var(--portal-color-heading);
    animation: pb-editorial-rise calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.06s both;
  }

  &__mark {
    position: relative;
    font-style: italic;
    color: var(--portal-color-accent);
    background: linear-gradient(transparent 72%, color-mix(in srgb, var(--portal-color-accent) 24%, transparent) 72%);
    background-size: 0% 100%;
    background-repeat: no-repeat;
    animation: pb-editorial-swipe calc(1s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.45s forwards;
  }

  &__subtitle {
    margin: 22px 0 0;
    max-width: 560px;
    font-size: calc(20px * var(--portal-font-scale));
    line-height: 1.6;
    color: var(--portal-color-heading);
    animation: pb-editorial-rise calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.16s both;
  }

  &__text {
    margin: 14px 0 0;
    max-width: 540px;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.9;
    color: var(--portal-color-muted);
    white-space: pre-line;
    animation: pb-editorial-rise calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.22s both;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 30px;
    animation: pb-editorial-rise calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.3s both;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 14px 30px;
    border: 1px solid var(--portal-color-primary);
    border-radius: var(--portal-radius-pill, 999px);
    background: var(--portal-color-primary);
    color: var(--portal-color-on-primary, #fff);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    text-decoration: none;
    transition: transform calc(0.28s * var(--portal-motion-speed)) ease, box-shadow calc(0.28s * var(--portal-motion-speed)) ease, background calc(0.28s * var(--portal-motion-speed)) ease;

    &--ghost {
      background: transparent;
      color: var(--portal-color-heading);
      border-color: var(--portal-color-border);
    }

    &:hover {
      transform: translateY(calc(-2px * var(--portal-motion-speed)));
      box-shadow: 0 14px 30px -16px color-mix(in srgb, var(--portal-color-primary) 70%, transparent);
    }
  }

  &__note {
    margin: 20px 0 0;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
    color: var(--portal-color-muted);
    animation: pb-editorial-rise calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.36s both;
  }

  &__visual {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
  }

  &__frame {
    position: relative;
    margin: 0;
    width: 100%;
    max-width: 520px;
    aspect-ratio: 4 / 5;
    overflow: hidden;
    border-radius: calc(var(--portal-radius-large, 18px) * 1.2);
    background: var(--portal-color-surface);
    box-shadow: 0 34px 70px -38px color-mix(in srgb, var(--portal-color-heading) 55%, transparent);
    animation: pb-editorial-frame calc(1.05s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.1s both;
  }

  &__image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    animation: pb-editorial-zoom calc(18s * var(--portal-motion-speed)) ease-out both;
  }

  &__placeholder {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background:
      radial-gradient(circle at 22% 18%, color-mix(in srgb, var(--portal-color-accent) 70%, transparent), transparent 52%),
      radial-gradient(circle at 82% 78%, color-mix(in srgb, var(--portal-color-primary) 78%, transparent), transparent 58%),
      var(--portal-color-surface);
  }

  &__orb {
    position: absolute;
    width: 62%;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.35);
    box-shadow: 0 0 0 24px rgba(255, 255, 255, 0.06), 0 0 0 56px rgba(255, 255, 255, 0.04);
    animation: pb-editorial-pulse calc(7s * var(--portal-motion-speed)) ease-in-out infinite;
  }

  &__monogram {
    position: relative;
    font-family: var(--portal-font-heading);
    font-size: clamp(64px, 9vw, 128px);
    font-weight: 700;
    letter-spacing: -0.04em;
    color: rgba(255, 255, 255, 0.86);
    mix-blend-mode: overlay;
  }

  &__caption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 18px;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
    color: #fff;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.55));
  }

  &__side {
    position: absolute;
    right: -22px;
    top: 50%;
    transform: translateY(-50%) rotate(180deg);
    writing-mode: vertical-rl;
    font-size: calc(11px * var(--portal-font-scale));
    letter-spacing: 0.34em;
    color: var(--portal-color-muted);
    opacity: 0.72;
  }
}

@keyframes pb-editorial-rise {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes pb-editorial-rule {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@keyframes pb-editorial-swipe {
  to { background-size: 100% 100%; }
}

@keyframes pb-editorial-frame {
  from { opacity: 0; transform: translateY(22px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes pb-editorial-zoom {
  from { transform: scale(1.08); }
  to { transform: scale(1); }
}

@keyframes pb-editorial-float {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(-4%, 6%, 0) scale(1.08); }
}

@keyframes pb-editorial-pulse {
  0%, 100% { transform: scale(1); opacity: 0.8; }
  50% { transform: scale(1.06); opacity: 1; }
}

@media (max-width: 900px) {
  .pb-editorial {
    &__grid,
    &--media-left &__grid {
      grid-template-columns: 1fr;
      gap: calc(32px * var(--portal-spacing-scale));
    }

    &--media-left &__content,
    &--media-left &__visual {
      order: initial;
    }

    &__frame {
      max-width: 100%;
      aspect-ratio: 4 / 3;
    }

    &__side {
      display: none;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-editorial__glow,
  .pb-editorial__eyebrow,
  .pb-editorial__rule,
  .pb-editorial__title,
  .pb-editorial__mark,
  .pb-editorial__subtitle,
  .pb-editorial__text,
  .pb-editorial__actions,
  .pb-editorial__note,
  .pb-editorial__frame,
  .pb-editorial__image,
  .pb-editorial__orb {
    animation: none;
  }

  .pb-editorial__mark {
    background-size: 100% 100%;
  }
}
</style>
