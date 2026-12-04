<template>
  <div ref="rootEl" class="showcase">
    <header class="showcase__top">
      <div class="showcase__brand">
        建站样板间
        <span>DEMO GALLERY</span>
      </div>
      <div class="showcase__top-note">只展示演示数据，不含客户站点</div>
    </header>

    <main class="showcase__main">
      <section class="showcase__hero">
        <p class="showcase__eyebrow">AI SITE BUILDER · INDUSTRY RECIPES</p>
        <h1>
          {{ industryCountCn }}个行业，<br />
          <em>{{ industryCountCn }}种起手式</em>
        </h1>
        <p class="showcase__lede">
          同一套建站流水线，按行业配方分别给出页面结构、设计系统与文案要点。
          下面是 {{ industryCount }} 套真实生成的样板站，用来回答“这个行业大概长什么样”。
        </p>
        <div class="showcase__facts">
          <span>{{ industryCount }} 个行业样板</span>
          <span>全部虚构品牌与联系方式</span>
          <span>匿名可访问</span>
        </div>
      </section>

      <section v-if="loading" class="showcase__grid" aria-label="正在加载行业样板">
        <div v-for="n in 6" :key="n" class="showcase__card showcase__card--loading">
          <div class="showcase__cover"></div>
          <div class="showcase__body">
            <div class="showcase__line showcase__line--short"></div>
            <div class="showcase__line"></div>
            <div class="showcase__line showcase__line--short"></div>
          </div>
        </div>
      </section>

      <section v-else-if="error" class="showcase__state">
        <h2>样板站清单暂时取不到</h2>
        <p>{{ error }}</p>
        <button type="button" @click="load">重新加载</button>
      </section>

      <section v-else-if="!items.length" class="showcase__state">
        <h2>样板站正在准备中</h2>
        <p>行业配方已经发布，演示站生成后会依次出现在这里。</p>
      </section>

      <section v-else class="showcase__grid showcase__grid--items" aria-label="行业样板站清单">
        <article
          v-for="(item, index) in items"
          :key="item.recipeKey"
          class="showcase__card"
          :style="paletteOf(item.industryCode)"
        >
          <div class="showcase__cover">
            <span class="showcase__index">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="showcase__badge">{{ item.demoLabel }}</span>
            <span class="showcase__industry">{{ item.industryLabel }}</span>
          </div>
          <div class="showcase__body">
            <p class="showcase__recipe">{{ item.recipeName }}</p>
            <h2>{{ item.tagline }}</h2>
            <p class="showcase__site">
              {{ item.brandName || item.siteName }}
              <span v-if="item.siteCode && !item.siteCode.startsWith('brief-')">· {{ item.siteCode }}</span>
            </p>
            <a
              v-if="item.url"
              :href="item.url"
              class="showcase__cta"
              target="_blank"
              rel="noopener"
            >
              查看演示站
              <span aria-hidden="true">→</span>
            </a>
            <p v-else class="showcase__cta showcase__cta--disabled">演示站尚未绑定访问域名</p>
          </div>
        </article>
      </section>

      <section class="showcase__note">
        <div>
          <h2>这些站是怎么来的</h2>
          <p>
            每个样板都由超级管理员在后台选择行业配方后生成，页面结构、配色、字体与文案要点来自配方约束，
            品牌、电话、地址与案例均为虚构演示数据。
          </p>
        </div>
        <div>
          <h2>边界</h2>
          <p>
            展示页不公开配方全文，也不会出现任何客户站点。正式交付仍由平台按客户需求单建站，
            客户不需要自己动手，也不提供导出。
          </p>
        </div>
      </section>
    </main>

    <footer class="showcase__footer">
      <span>建站样板间 · 演示数据仅用于展示</span>
      <span>电话 / 地址 / 案例均为虚构</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { fetchIndustryShowcase, type IndustryShowcaseItem } from '@/portal/api/portalPublic'

const items = ref<IndustryShowcaseItem[]>([])
const loading = ref(true)
const error = ref('')
const rootEl = ref<HTMLElement | null>(null)
let cardObserver: IntersectionObserver | null = null

/** 卡片逐张入场：只做一次，滚出视口后不再收回，也不给「还没滚到」的卡片留空白 */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

function stopCards() {
  cardObserver?.disconnect()
  cardObserver = null
}

function armCards() {
  stopCards()
  if (typeof window === 'undefined' || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    return
  }
  const cards = Array.from(
    rootEl.value?.querySelectorAll<HTMLElement>('.showcase__grid--items .showcase__card') ?? []
  )
  if (!cards.length) {
    return
  }
  try {
    cardObserver = new IntersectionObserver(records => {
      for (const record of records) {
        if (!record.isIntersecting) continue
        ;(record.target as HTMLElement).classList.add('is-in')
        cardObserver?.unobserve(record.target)
      }
    }, { threshold: 0.12 })
  } catch {
    cardObserver = null
    return
  }
  cards.forEach((card, index) => {
    card.style.setProperty('--card-delay', `${(index % 3) * 70}ms`)
    card.classList.add('is-armed')
    cardObserver?.observe(card)
  })
}

onBeforeUnmount(stopCards)

/** 展示页文案跟着真实演示站数量走：失败少于预期时也不会写死五/九 */
const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const industryCount = computed(() => items.value.length || 9)
const industryCountCn = computed(() => CN_NUM[industryCount.value] || String(industryCount.value))

/** 封面用行业色做底：截图文件存在时叠在上面，不存在时也不出破图 */
const PALETTES: Record<string, { accent: string; wash: string }> = {
  dental: { accent: '#1F6F5C', wash: '#E8F1EC' },
  law: { accent: '#8A5A2B', wash: '#F3EADF' },
  hvac: { accent: '#C4552D', wash: '#F8E7DF' },
  moving: { accent: '#1E5AA8', wash: '#E4EDF8' },
  salon: { accent: '#A8566B', wash: '#F7E8EC' },
  preschool: { accent: '#C96A3D', wash: '#FBEFE7' },
  eldercare: { accent: '#2F6B5F', wash: '#E7F0EC' },
  auto: { accent: '#2B5F8A', wash: '#E4EDF5' },
  pet: { accent: '#2E7C6B', wash: '#E6F2EE' }
}

function paletteOf(industryCode: string) {
  const known = PALETTES[industryCode] ? industryCode : ''
  const palette = known ? PALETTES[known] : { accent: '#2F4F4F', wash: '#EDF1F1' }
  return {
    '--accent': palette.accent,
    '--wash': palette.wash,
    '--cover-color': palette.accent,
    // 截图存在时盖一层暗色保证白字可读；文件缺失时这一层渐变仍在，不出破图。
    // 只用白名单里的行业码拼 URL：配方字段是后台可改的，不把它直接当 CSS 片段。
    '--cover-image': known
      ? `linear-gradient(180deg, rgba(10, 15, 14, 0.08) 0%, rgba(10, 15, 14, 0.72) 100%), url('/showcase/${known}.png')`
      : 'linear-gradient(135deg, #edf1f1, #dbe3de)'
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await fetchIndustryShowcase()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '无法获取样板站清单'
    items.value = []
  } finally {
    loading.value = false
  }
  await nextTick()
  armCards()
}

onMounted(() => {
  // 这一页是公开面，标题不能被工作台的默认标题覆盖；门户页会自己重设，不需要这里恢复
  document.title = '行业样板间 · 建站样板'
  load()
})
</script>

<style scoped lang="less">
.showcase {
  min-height: 100vh;
  background: #f7f5f0;
  color: #1d2423;
  font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    max-width: 1240px;
    margin: 0 auto;
    padding: 28px 32px 12px;
  }

  &__brand {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.04em;

    span {
      display: block;
      margin-top: 4px;
      font-size: 10px;
      font-weight: 500;
      letter-spacing: 0.22em;
      color: #7a837f;
    }
  }

  &__top-note {
    font-size: 12px;
    color: #7a837f;
  }

  &__main {
    max-width: 1240px;
    margin: 0 auto;
    padding: 36px 32px 64px;
  }

  &__hero {
    max-width: 760px;
    margin-bottom: 56px;

    h1 {
      margin: 18px 0 20px;
      font-size: clamp(40px, 6vw, 72px);
      line-height: 1.02;
      font-weight: 650;
      letter-spacing: -0.04em;

      em {
        font-style: normal;
        color: var(--accent, #1f6f5c);
      }
    }
  }

  &__eyebrow {
    margin: 0;
    font-size: 11px;
    letter-spacing: 0.2em;
    color: #7a837f;
  }

  &__lede {
    max-width: 620px;
    margin: 0;
    font-size: 16px;
    line-height: 1.8;
    color: #55605c;
  }

  &__facts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 24px;
    margin-top: 22px;
    font-size: 12px;
    color: #7a837f;

    span::before {
      content: '';
      display: inline-block;
      width: 5px;
      height: 5px;
      margin-right: 8px;
      border-radius: 50%;
      background: #b9c2bc;
      vertical-align: 2px;
    }
  }

  // 首屏文案一次错开入场，避免整页第一眼就是一堵静止的墙
  @media (prefers-reduced-motion: no-preference) {
    &__eyebrow,
    &__hero h1,
    &__lede,
    &__facts {
      animation: showcase-rise 0.72s cubic-bezier(0.16, 1, 0.3, 1) both;
    }

    &__eyebrow {
      animation-delay: 0.04s;
    }

    &__hero h1 {
      animation-delay: 0.12s;
    }

    &__lede {
      animation-delay: 0.2s;
    }

    &__facts {
      animation-delay: 0.28s;
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 24px;
  }

  &__card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid rgba(29, 36, 35, 0.1);
    border-radius: 18px;
    background: #fff;
    transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.35s ease;

    // 入场用独立的 translate 属性，避免和 hover 的 transform 抢同一个属性
    &.is-armed {
      opacity: 0;
      translate: 0 22px;
    }

    &.is-armed.is-in {
      opacity: 1;
      translate: 0 0;
      transition:
        opacity 0.6s ease var(--card-delay, 0ms),
        translate 0.6s cubic-bezier(0.16, 1, 0.3, 1) var(--card-delay, 0ms),
        transform 0.35s cubic-bezier(0.16, 1, 0.3, 1),
        box-shadow 0.35s ease;
    }

    &:hover {
      transform: translateY(-4px);
      box-shadow: 0 18px 40px rgba(29, 36, 35, 0.12);

      .showcase__cover {
        transform: scale(1.04);
      }
    }

    &--loading {
      pointer-events: none;
    }
  }

  &__cover {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 190px;
    padding: 18px;
    background-color: var(--cover-color, #edf1f1);
    background-image: var(--cover-image, linear-gradient(135deg, #edf1f1, #dbe3de));
    background-size: cover;
    background-position: center;
    color: #fff;
    transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    will-change: transform;
  }

  &__index {
    font-size: 11px;
    letter-spacing: 0.16em;
    opacity: 0.72;
  }

  &__badge {
    align-self: flex-start;
    padding: 3px 8px;
    border: 1px solid rgba(255, 255, 255, 0.5);
    border-radius: 999px;
    font-size: 10px;
    letter-spacing: 0.08em;
    background: rgba(0, 0, 0, 0.12);
  }

  &__industry {
    font-size: 22px;
    font-weight: 650;
    letter-spacing: 0.02em;
    text-shadow: 0 1px 12px rgba(0, 0, 0, 0.18);
  }

  &__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    padding: 22px 20px 20px;
  }

  &__recipe {
    margin: 0;
    font-size: 12px;
    letter-spacing: 0.04em;
    color: #8a938e;
  }

  &__body h2 {
    margin: 0;
    font-size: 18px;
    line-height: 1.45;
    font-weight: 620;
    color: #1d2423;
  }

  &__site {
    margin: 0;
    font-size: 12px;
    color: #7a837f;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: auto;
    padding-top: 14px;
    font-size: 13px;
    font-weight: 600;
    color: var(--accent, #1f6f5c);
    text-decoration: none;

    &--disabled {
      color: #a4aca7;
      font-weight: 500;
    }
  }

  &__line {
    height: 12px;
    border-radius: 6px;
    background: #eef0ed;

    &--short {
      width: 56%;
    }
  }

  &__state {
    padding: 48px 0;
    text-align: center;
    color: #55605c;

    h2 {
      margin: 0 0 8px;
      font-size: 20px;
    }

    button {
      margin-top: 16px;
      padding: 8px 18px;
      border: 1px solid #1f6f5c;
      border-radius: 999px;
      background: #fff;
      color: #1f6f5c;
      cursor: pointer;
    }
  }

  &__note {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
    margin-top: 56px;
    padding-top: 32px;
    border-top: 1px solid rgba(29, 36, 35, 0.12);

    h2 {
      margin: 0 0 10px;
      font-size: 15px;
    }

    p {
      margin: 0;
      font-size: 13px;
      line-height: 1.9;
      color: #68726d;
    }
  }

  &__footer {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    max-width: 1240px;
    margin: 0 auto;
    padding: 24px 32px 40px;
    border-top: 1px solid rgba(29, 36, 35, 0.08);
    font-size: 11px;
    color: #8a938e;
  }
}

@media (max-width: 960px) {
  .showcase__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .showcase__note {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .showcase__top,
  .showcase__main,
  .showcase__footer {
    padding-left: 20px;
    padding-right: 20px;
  }

  .showcase__grid {
    grid-template-columns: 1fr;
  }

  .showcase__footer {
    flex-direction: column;
  }
}

@keyframes showcase-rise {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
