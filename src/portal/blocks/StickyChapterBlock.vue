<template>
  <section v-if="chapters.length" class="pb-section">
    <div class="pb-container">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <div class="pb-sticky">
        <nav v-if="chapters.length > 1" class="pb-sticky__nav" aria-label="章节导航">
          <ol class="pb-sticky__nav-list">
            <li v-for="(chapter, index) in chapters" :key="index">
              <button
                type="button"
                class="pb-sticky__nav-item"
                :class="{ 'is-active': index === active }"
                :aria-current="index === active ? 'true' : undefined"
                @click="goTo(index)"
              >
                <span class="pb-sticky__number">{{ number(index) }}</span>
                <span class="pb-sticky__nav-label">{{ chapter.label }}</span>
              </button>
            </li>
          </ol>
        </nav>
        <div class="pb-sticky__chapters">
          <article
            v-for="(chapter, index) in chapters"
            :key="index"
            :ref="el => setChapter(el, index)"
            class="pb-sticky__chapter"
            :class="{ 'is-active': index === active }"
          >
            <span class="pb-sticky__number">{{ number(index) }}</span>
            <h3 v-if="chapter.title" class="pb-sticky__title">{{ chapter.title }}</h3>
            <p v-if="chapter.text" class="pb-sticky__text">{{ chapter.text }}</p>
          </article>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'

/**
 * 粘性章节（Phase 2）：左栏章节索引用 position: sticky 跟着视口，右栏逐章滚动。
 *
 * <p>索引当前项靠 IntersectionObserver 判定；没有观察器、只有一章、或访客开了 reduced-motion
 * 时索引仍可点击跳转，只是当前项停在第一章。动效只服务阅读位置，绝不挡住正文。</p>
 *
 * <p>这一块刻意没有图片槽：每站 5 张图位已排给首屏/服务/前后对比，
 * 再开一格只会让出图预算与验收口径跟着涨，而粘性的看点本来就在版式。</p>
 */
const props = defineProps<BlockContext>()
const heading = computed(() => text(props.blockProps, 'heading'))
const chapters = computed(() => list(props.blockProps, 'items')
  .map(item => {
    // 绑 milestones 时字段是 title/subtitle/body，绑 faqs 时是 question/answer：
    // 两族数据同一块版式，字段名在入口处对齐，不为数据源再造第二个组件。
    const title = field(item, 'title', 'name', 'question')
    const date = field(item, 'date', 'subtitle')
    return {
      title,
      date,
      label: title || date,
      text: field(item, 'summary', 'description', 'body', 'answer')
    }
  })
  .filter(chapter => chapter.title || chapter.date || chapter.text))

const active = ref(0)
const chapterEls: HTMLElement[] = []
let observer: IntersectionObserver | null = null

function number(index: number): string {
  return String(index + 1).padStart(2, '0')
}

function setChapter(el: unknown, index: number) {
  if (el instanceof HTMLElement) {
    chapterEls[index] = el
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

function goTo(index: number) {
  active.value = index
  const el = chapterEls[index]
  if (el && typeof el.scrollIntoView === 'function') {
    // 动效 none 档位下速度变量是 0：平滑滚动也一并退回瞬时，不然「关掉动效」只关了 CSS 那一半
    el.scrollIntoView({ behavior: motionAllowed(el) ? 'smooth' : 'auto', block: 'start' })
  }
}

/** 站点主题的动效档位（--portal-motion-speed）：元素继承得到，读不到就按允许动效处理 */
function motionAllowed(el: HTMLElement): boolean {
  if (prefersReducedMotion() || typeof window === 'undefined') {
    return false
  }
  const speed = Number.parseFloat(window.getComputedStyle(el).getPropertyValue('--portal-motion-speed'))
  return Number.isFinite(speed) ? speed > 0 : true
}

onMounted(() => {
  if (chapters.value.length < 2 || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    return
  }
  // 中线窄带：只有真正推到视口中部的章节才算当前项，上下两章同时可见时不来回跳
  observer = new IntersectionObserver(records => {
    for (const record of records) {
      if (!record.isIntersecting) continue
      const index = Number((record.target as HTMLElement).dataset.chapterIndex)
      if (Number.isInteger(index) && index >= 0) {
        active.value = index
      }
    }
  }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 })
  chapterEls.forEach((el, index) => {
    el.dataset.chapterIndex = String(index)
    observer?.observe(el)
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<style scoped lang="less">
.pb-sticky {
  display: grid;
  grid-template-columns: minmax(0, 240px) minmax(0, 1fr);
  gap: calc(56px * var(--portal-spacing-scale));
  align-items: start;

  &__nav {
    position: sticky;
    /* 粘在视口上沿而不是区块上沿：章节推进时索引一路跟着看 */
    top: calc(32px * var(--portal-spacing-scale));
    align-self: start;
  }

  &__nav-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__nav-item {
    display: flex;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 10px 14px;
    border: none;
    border-left: 2px solid transparent;
    border-radius: 0 var(--portal-radius) var(--portal-radius) 0;
    background: transparent;
    color: var(--portal-color-muted);
    font: inherit;
    font-size: calc(14px * var(--portal-font-scale));
    text-align: left;
    cursor: pointer;
    transition:
      color calc(0.2s * var(--portal-motion-speed)) ease,
      background calc(0.2s * var(--portal-motion-speed)) ease,
      border-color calc(0.2s * var(--portal-motion-speed)) ease;

    &:hover {
      color: var(--portal-color-text);
      background: color-mix(in srgb, var(--portal-color-primary) 6%, transparent);
    }

    &.is-active {
      border-left-color: var(--portal-color-primary);
      color: var(--portal-color-text);
      font-weight: 650;
      background: color-mix(in srgb, var(--portal-color-primary) 9%, transparent);
    }
  }

  &__number {
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--portal-color-primary);
  }

  &__chapters {
    min-width: 0;
  }

  &__chapter {
    padding: calc(40px * var(--portal-spacing-scale)) 0;
    border-top: 1px solid var(--portal-color-border);
    scroll-margin-top: calc(32px * var(--portal-spacing-scale));

    &:first-child {
      padding-top: 0;
      border-top: none;
    }

    &:last-child {
      padding-bottom: 0;
    }

    &.is-active .pb-sticky__title {
      color: var(--portal-color-primary);
    }
  }

  &__title {
    margin: 10px 0 0;
    font-size: calc(24px * var(--portal-font-scale));
    font-weight: 650;
    line-height: 1.35;
    color: var(--portal-color-text);
    transition: color calc(0.2s * var(--portal-motion-speed)) ease;
  }

  &__text {
    margin: 14px 0 0;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-wrap;
  }
}

@container portal-viewport (max-width: 900px) {
  /* 窄屏没有并排的地方：索引收起来，章节本身已经是一条清楚的顺序 */
  .pb-sticky {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .pb-sticky__nav {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-sticky__nav-item,
  .pb-sticky__title {
    transition: none;
  }
}
</style>
