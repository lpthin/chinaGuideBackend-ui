<template>
  <section v-if="title || body" class="pb-statement" :class="`pb-statement--${align}`">
    <span class="pb-statement__grain" aria-hidden="true" />
    <div class="pb-container pb-statement__inner">
      <span v-if="sideLabel" class="pb-statement__side" aria-hidden="true">{{ sideLabel }}</span>
      <p v-if="eyebrow" class="pb-statement__eyebrow">{{ eyebrow }}</p>
      <h2 v-if="title" class="pb-statement__title">
        <template v-for="(part, index) in titleParts" :key="index">
          <em v-if="part.em" class="pb-statement__mark">{{ part.text }}</em>
          <template v-else>{{ part.text }}</template>
        </template>
      </h2>
      <p v-if="body" class="pb-statement__text">{{ body }}</p>
      <PortalBlockLink v-if="linkText" :url="linkLink" class="pb-statement__link">
        {{ linkText }}<span aria-hidden="true">↗</span>
      </PortalBlockLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 宣言大字横幅：超大标题 + 强调词划线动画，作为页面中段的情绪转折 */
const props = defineProps<BlockContext>()

const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const title = computed(() => text(props.blockProps, 'title'))
const highlight = computed(() => text(props.blockProps, 'highlight'))
const body = computed(() => text(props.blockProps, 'text'))
const linkText = computed(() => text(props.blockProps, 'linkText'))
const linkLink = computed(() => text(props.blockProps, 'linkUrl'))
const sideLabel = computed(() => text(props.blockProps, 'sideLabel'))
const align = computed(() => (text(props.blockProps, 'align') === 'left' ? 'left' : 'center'))

const titleParts = computed(() => {
  const raw = title.value
  const mark = highlight.value
  if (!raw) {
    return []
  }
  if (!mark || !raw.includes(mark)) {
    return [{ text: raw, em: false }, ...(mark ? [{ text: mark, em: true }] : [])]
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
</script>

<style scoped lang="less">
.pb-statement {
  position: relative;
  overflow: hidden;
  padding: calc(96px * var(--portal-spacing-scale)) 0;
  background: var(--portal-color-inverse-bg, #111);
  color: var(--portal-color-inverse-text, #fff);

  &__grain {
    position: absolute;
    inset: 0;
    opacity: 0.5;
    background:
      radial-gradient(circle at 12% 20%, color-mix(in srgb, var(--portal-color-accent) 34%, transparent), transparent 38%),
      radial-gradient(circle at 88% 80%, color-mix(in srgb, var(--portal-color-primary) 38%, transparent), transparent 42%);
    animation: pb-statement-drift calc(18s * var(--portal-motion-speed)) ease-in-out infinite alternate;
    pointer-events: none;
  }

  &__inner {
    position: relative;
    z-index: 1;
    max-width: 1080px;
    text-align: center;
  }

  &--left &__inner {
    margin-left: 0;
    text-align: left;
  }

  &__side {
    display: block;
    margin-bottom: 18px;
    font-size: calc(11px * var(--portal-font-scale));
    letter-spacing: 0.34em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
  }

  &__eyebrow {
    margin: 0 0 18px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.26em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
  }

  &__title {
    margin: 0;
    font-family: var(--portal-font-heading);
    font-size: clamp(34px, 5vw, 72px);
    line-height: 1.12;
    font-weight: var(--portal-font-heading-weight, 700);
    letter-spacing: -0.025em;
    color: var(--portal-color-inverse-text, #fff);
    animation: pb-statement-rise calc(0.95s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  &__mark {
    position: relative;
    font-style: normal;
    color: var(--portal-color-accent);
    background: linear-gradient(transparent 78%, color-mix(in srgb, var(--portal-color-accent) 55%, transparent) 78%);
    background-size: 0% 100%;
    background-repeat: no-repeat;
    animation: pb-statement-swipe calc(1.1s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.35s forwards;
  }

  &__text {
    max-width: 720px;
    margin: 24px auto 0;
    font-size: calc(16px * var(--portal-font-scale));
    line-height: 1.95;
    color: color-mix(in srgb, var(--portal-color-inverse-text, #fff) 76%, transparent);
    white-space: pre-line;
    animation: pb-statement-rise calc(0.95s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1) 0.16s both;
  }

  &--left &__text {
    margin-left: 0;
  }

  &__link {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin-top: 30px;
    padding-bottom: 4px;
    border-bottom: 1px solid currentColor;
    color: var(--portal-color-inverse-text, #fff);
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.06em;
    text-decoration: none;
    transition: gap calc(0.3s * var(--portal-motion-speed)) ease, color calc(0.3s * var(--portal-motion-speed)) ease;

    &:hover {
      gap: 16px;
      color: var(--portal-color-accent);
    }
  }
}

@keyframes pb-statement-rise {
  from { opacity: 0; transform: translateY(22px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes pb-statement-swipe {
  to { background-size: 100% 100%; }
}

@keyframes pb-statement-drift {
  from { transform: translate3d(-2%, -1%, 0) scale(1); }
  to { transform: translate3d(2%, 2%, 0) scale(1.06); }
}

@media (prefers-reduced-motion: reduce) {
  .pb-statement__grain,
  .pb-statement__title,
  .pb-statement__mark,
  .pb-statement__text {
    animation: none;
  }

  .pb-statement__mark {
    background-size: 100% 100%;
  }
}
</style>
