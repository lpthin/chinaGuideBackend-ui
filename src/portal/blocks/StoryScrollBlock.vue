<template>
  <section v-if="entries.length" class="pb-section">
    <div class="pb-container">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <div class="pb-story">
        <article
          v-for="(entry, index) in entries"
          :key="index"
          :ref="el => setItem(el, index)"
          class="pb-story__item"
          :class="{ 'is-visible': visible[index] }"
        >
          <span v-if="entry.date" class="pb-story__date">{{ entry.date }}</span>
          <div class="pb-story__body">
            <h3 v-if="entry.title" class="pb-story__title">{{ entry.title }}</h3>
            <p v-if="entry.description" class="pb-story__text">{{ entry.description }}</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'

/**
 * 滚动叙事（Phase 2）：绑 milestones，逐条进入视口时显现。
 *
 * <p>内容优先：没有 IntersectionObserver、或访客开了 reduced-motion，就一次性全部显示，
 * 绝不用动效挡住正文；观察器在组件卸载时断开。</p>
 */
const props = defineProps<BlockContext>()
const heading = computed(() => text(props.blockProps, 'heading'))
const entries = computed(() => list(props.blockProps, 'items')
  .map(item => ({
    date: field(item, 'date'),
    title: field(item, 'title'),
    description: field(item, 'description')
  }))
  .filter(entry => entry.date || entry.title || entry.description))

const visible = ref<boolean[]>([])
const itemEls: HTMLElement[] = []
let observer: IntersectionObserver | null = null

function setItem(el: unknown, index: number) {
  if (el instanceof HTMLElement) {
    itemEls[index] = el
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

onMounted(() => {
  visible.value = entries.value.map(() => false)
  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    visible.value = entries.value.map(() => true)
    return
  }
  observer = new IntersectionObserver(records => {
    for (const record of records) {
      if (!record.isIntersecting) continue
      const index = Number((record.target as HTMLElement).dataset.storyIndex)
      if (Number.isInteger(index) && index >= 0) {
        visible.value[index] = true
        observer?.unobserve(record.target)
      }
    }
  }, { threshold: 0.2 })
  itemEls.forEach((el, index) => {
    el.dataset.storyIndex = String(index)
    observer?.observe(el)
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<style scoped lang="less">
.pb-story {
  display: flex;
  flex-direction: column;
  gap: calc(18px * var(--portal-spacing-scale));

  &__item {
    display: grid;
    grid-template-columns: minmax(90px, 130px) minmax(0, 1fr);
    gap: calc(20px * var(--portal-spacing-scale));
    padding: calc(18px * var(--portal-spacing-scale)) 0;
    border-bottom: 1px solid var(--portal-color-border);
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity calc(0.55s * var(--portal-motion-speed)) ease,
      transform calc(0.55s * var(--portal-motion-speed)) ease;

    &:last-child {
      border-bottom: none;
    }

    &.is-visible {
      opacity: 1;
      transform: none;
    }
  }

  &__date {
    font-size: calc(14px * var(--portal-font-scale));
    font-weight: 700;
    color: var(--portal-color-primary);
    white-space: nowrap;
  }

  &__title {
    margin: 0;
    font-size: calc(18px * var(--portal-font-scale));
    font-weight: 650;
    color: var(--portal-color-text);
  }

  &__text {
    margin: 8px 0 0;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-wrap;
  }
}

@media (max-width: 640px) {
  .pb-story__item {
    grid-template-columns: 1fr;
    gap: 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-story__item {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
</style>
