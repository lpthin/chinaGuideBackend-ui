<template>
  <div ref="rootEl" class="showcase">
    <UiAmbient fixed />

    <header class="showcase__top">
      <div class="showcase__top-inner">
        <div class="showcase__brand">
          建站样板间
          <span>DEMO GALLERY</span>
        </div>
        <div class="showcase__top-right">
          <div class="showcase__top-note">只展示演示数据，不含客户站点</div>
          <!-- 公开页顶部只摆这一颗蓝色主按钮：平台公开面唯一对外联系口 -->
          <a-button type="primary" class="showcase__contact" @click="contactPlatform">联系平台</a-button>
        </div>
      </div>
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
        <UiEmpty title="样板站清单暂时取不到" :description="error">
          <a-button @click="load">重新加载</a-button>
        </UiEmpty>
      </section>

      <section v-else-if="!items.length" class="showcase__state">
        <UiEmpty title="样板站正在准备中" description="行业配方已经发布，演示站生成后会依次出现在这里。" />
      </section>

      <section v-else class="showcase__grid showcase__grid--items" aria-label="行业样板站清单">
        <article
          v-for="(item, index) in items"
          :key="item.recipeKey"
          class="showcase__card"
        >
          <div class="showcase__cover">
            <img
              v-if="coverSrc(item)"
              class="showcase__cover-img"
              :src="coverSrc(item)"
              :alt="`${item.industryLabel}样板站封面`"
              loading="lazy"
              decoding="async"
              @error="markCoverFailed(item.recipeKey)"
            />
            <span v-else class="showcase__cover-fallback" aria-hidden="true">{{ item.industryLabel }}</span>
            <span class="showcase__index">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="showcase__badge">{{ item.demoLabel }}</span>
          </div>
          <div class="showcase__body">
            <span class="showcase__industry">{{ item.industryLabel }}</span>
            <h2>{{ item.tagline }}</h2>
            <!-- 外链压在预览热区之上：原来一键直达 demo 站的行为不变，点卡片其余位置才是看详细说明 -->
            <div class="showcase__actions">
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
          </div>
          <button
            type="button"
            class="showcase__card-hit"
            :aria-label="`查看「${item.tagline}」详细说明`"
            @click="openDetail(item)"
          />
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

    <!-- 案例详细说明收进预览 Sheet：卡片本身只留封面、行业与一句话亮点 -->
    <UiSheet
      v-model:open="detailOpen"
      :title="detail ? `${detail.industryLabel} · 案例预览` : '案例预览'"
      :width="520"
    >
      <div v-if="detail" class="showcase__detail">
        <div class="showcase__detail-cover">
          <img
            v-if="coverSrc(detail)"
            class="showcase__cover-img"
            :src="coverSrc(detail)"
            :alt="`${detail.industryLabel}样板站封面`"
            @error="markCoverFailed(detail.recipeKey)"
          />
          <span v-else class="showcase__cover-fallback" aria-hidden="true">{{ detail.industryLabel }}</span>
        </div>
        <p class="showcase__recipe">{{ detail.recipeName }}</p>
        <h3 class="showcase__detail-title">{{ detail.tagline }}</h3>
        <p class="showcase__site">
          {{ detail.brandName || detail.siteName }}
          <span v-if="detail.siteCode && !detail.siteCode.startsWith('brief-')">· {{ detail.siteCode }}</span>
        </p>
        <p class="showcase__detail-note">
          这个样板由行业配方生成：页面结构、配色、字体与文案要点来自配方约束，品牌、电话、地址与案例均为虚构演示数据。
        </p>
      </div>
      <template #footer="{ close }">
        <a-button @click="close">关闭</a-button>
        <a
          v-if="detail?.url"
          :href="detail.url"
          class="showcase__cta"
          target="_blank"
          rel="noopener"
        >
          查看演示站
          <span aria-hidden="true">→</span>
        </a>
        <p v-else class="showcase__cta showcase__cta--disabled">演示站尚未绑定访问域名</p>
      </template>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { fetchIndustryShowcase, type IndustryShowcaseItem } from '@/portal/api/portalPublic'
import { UiAmbient, UiEmpty, UiSheet } from '@/components/ui'

const router = useRouter()

const items = ref<IndustryShowcaseItem[]>([])
const loading = ref(true)
const error = ref('')
const rootEl = ref<HTMLElement | null>(null)
let cardObserver: IntersectionObserver | null = null

/** 预览 Sheet：点卡片才取详细说明，不额外发请求，数据仍是上面那一份 */
const detailOpen = ref(false)
const detailKey = ref('')
const detail = computed<IndustryShowcaseItem | null>(
  () => items.value.find(item => item.recipeKey === detailKey.value) ?? null
)

function openDetail(item: IndustryShowcaseItem) {
  detailKey.value = item.recipeKey
  detailOpen.value = true
}

/** 公开页的「联系平台」走真实工单页；未登录时由路由守卫带去登录，不另造入口 */
function contactPlatform() {
  router.push({ name: 'workspace-portal-support' })
}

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

/**
 * 封面用真实样板站截图（public/showcase/<行业码>.png），文件缺失或被拦截时退回令牌底色 + 行业名，不出破图。
 * 只用白名单里的行业码拼 URL：配方字段是后台可改的，不把它直接当 CSS 片段。
 */
const COVER_CODES = ['dental', 'law', 'hvac', 'moving', 'salon', 'preschool', 'eldercare', 'auto', 'pet']
const failedCovers = ref<Record<string, boolean>>({})

function coverSrc(item: IndustryShowcaseItem): string {
  if (failedCovers.value[item.recipeKey]) return ''
  if (!COVER_CODES.includes(item.industryCode)) return ''
  return `/showcase/${item.industryCode}.png`
}

function markCoverFailed(recipeKey: string) {
  failedCovers.value = { ...failedCovers.value, [recipeKey]: true }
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
  position: relative;
  min-height: 100vh;
  background: var(--ui-page-bg, #f1f4fa);
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);

  // 顶部工具栏：玻璃只用在这里、详情 Sheet 与弹层；内容卡不毛玻璃
  &__top {
    position: sticky;
    top: 0;
    z-index: 5;
    background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
    backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  }

  &__top-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    max-width: 1240px;
    margin: 0 auto;
    padding: 12px 32px;
  }

  &__brand {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--ui-label, #1d1d1f);

    &::before {
      content: '';
      flex: 0 0 10px;
      width: 10px;
      height: 10px;
      border-radius: 3px;
      background: linear-gradient(140deg, var(--ui-accent, #0071ec), var(--ui-accent-pressed, #005fc9));
    }

    span {
      font-family: 'SFMono-Regular', Consolas, monospace;
      font-size: 10px;
      font-weight: 500;
      letter-spacing: 0.2em;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    }
  }

  &__top-right {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }

  &__top-note {
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    white-space: nowrap;
  }

  // 全页唯一的蓝色实心主按钮
  &__contact.ant-btn.ant-btn-primary {
    flex: none;
    height: 32px;
    padding: 0 14px;
    color: #ffffff;
    font-family: inherit;
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 600;
    background: var(--ui-accent-fill, #0071ec);
    border: 0;
    border-radius: var(--ui-radius-btn, 7px);
    box-shadow: none;
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

    &:hover,
    &:focus {
      color: #ffffff;
      background: var(--ui-accent-hover, #0068dc);
    }

    &:active {
      color: #ffffff;
      background: var(--ui-accent-pressed, #005fc9);
      transform: scale(0.98);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }
  }

  &__main {
    position: relative;
    z-index: 1;
    max-width: 1240px;
    margin: 0 auto;
    padding: 40px 32px 72px;
  }

  &__hero {
    max-width: 720px;
    margin-bottom: 40px;

    h1 {
      margin: 14px 0 16px;
      font-size: clamp(26px, 3.4vw, 38px);
      line-height: 1.15;
      font-weight: 650;
      letter-spacing: -0.02em;
      color: var(--ui-label, #1d1d1f);

      em {
        font-style: normal;
        color: var(--ui-accent-text, #0062ce);
      }
    }
  }

  &__eyebrow {
    margin: 0;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 10.5px;
    letter-spacing: 0.18em;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }

  &__lede {
    max-width: 640px;
    margin: 0;
    font-size: 15px;
    line-height: 1.8;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__facts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 22px;
    margin-top: 20px;
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));

    span::before {
      content: '';
      display: inline-block;
      width: 5px;
      height: 5px;
      margin-right: 8px;
      border-radius: 50%;
      background: var(--ui-accent, #0071ec);
      opacity: 0.6;
      vertical-align: 2px;
    }
  }

  // 首屏文案一次错开入场，避免整页第一眼就是一堵静止的墙
  @media (prefers-reduced-motion: no-preference) {
    &__eyebrow,
    &__hero h1,
    &__lede,
    &__facts {
      animation: showcase-rise 0.6s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
    }

    &__eyebrow {
      animation-delay: 0.04s;
    }

    &__hero h1 {
      animation-delay: 0.1s;
    }

    &__lede {
      animation-delay: 0.16s;
    }

    &__facts {
      animation-delay: 0.22s;
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 22px;
  }

  // 内容卡：纯白不透明、1px 细线、令牌阴影与圆角；不毛玻璃、不半透
  &__card {
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--ui-surface, #ffffff);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-card, 16px);
    box-shadow: var(--ui-shadow-card);
    transition:
      transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
      box-shadow var(--ui-dur-fast, 0.16s) ease;

    // 入场用独立的 translate 属性，避免和 hover 的 transform 抢同一个属性
    &.is-armed {
      opacity: 0;
      translate: 0 18px;
    }

    &.is-armed.is-in {
      opacity: 1;
      translate: 0 0;
      transition:
        opacity 0.5s ease var(--card-delay, 0ms),
        translate 0.5s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) var(--card-delay, 0ms),
        transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
        box-shadow var(--ui-dur-fast, 0.16s) ease;
    }

    // hover 轻抬起：短暂、可打断
    &:hover,
    &:focus-within {
      transform: translateY(-3px);
      box-shadow: var(--ui-shadow-card-hover);
    }

    &:hover .showcase__cover-img,
    &:focus-within .showcase__cover-img {
      transform: scale(1.03);
    }

    &--loading {
      pointer-events: none;
    }
  }

  &__card-hit {
    position: absolute;
    inset: 0;
    z-index: 2;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: inherit;
    cursor: pointer;

    // 卡片是 overflow: hidden，焦点环往内收才看得见
    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: -3px;
    }
  }

  &__cover {
    position: relative;
    display: block;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: linear-gradient(135deg, var(--ui-fill, rgba(120, 120, 128, 0.12)) 0%, var(--ui-surface-subtle, #f7f8fb) 100%);
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__cover-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    transition: transform 0.5s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
  }

  &__cover-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 16px;
    font-size: 18px;
    font-weight: 650;
    letter-spacing: 0.04em;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    text-align: center;
  }

  // 封面角标：实心纯白小片，不叠毛玻璃
  &__index,
  &__badge {
    position: absolute;
    z-index: 1;
    top: 10px;
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    font-size: 10.5px;
    line-height: 1;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    background: var(--ui-surface, #ffffff);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-pill, 999px);
    box-shadow: var(--ui-shadow-control);
  }

  &__index {
    left: 10px;
    font-family: 'SFMono-Regular', Consolas, monospace;
    letter-spacing: 0.08em;
  }

  &__badge {
    right: 10px;
    letter-spacing: 0.04em;
  }

  &__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px 16px;
  }

  &__industry {
    align-self: flex-start;
    padding: 2px 8px;
    font-size: var(--ui-font-micro, 11.5px);
    font-weight: 600;
    line-height: 1.5;
    letter-spacing: 0.02em;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));
    border-radius: var(--ui-radius-pill, 999px);
  }

  &__body h2 {
    margin: 0;
    font-size: var(--ui-font-section-title, 16px);
    font-weight: 600;
    line-height: 1.45;
    letter-spacing: -0.01em;
    color: var(--ui-label, #1d1d1f);
  }

  &__actions {
    position: relative;
    z-index: 3;
    display: flex;
    align-items: center;
    margin-top: auto;
    padding-top: 6px;
  }

  &__recipe {
    margin: 0;
    font-size: var(--ui-font-micro, 11.5px);
    letter-spacing: 0.04em;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }

  &__site {
    margin: 0;
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }

  // 预览 Sheet 里的「查看演示站」：默认按钮观感的外链，跳转行为与原来一致
  &__cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 28px;
    padding: 0 14px;
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
    text-decoration: none;
    background: var(--ui-control-bg, #ffffff);
    border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
    border-radius: var(--ui-radius-btn, 7px);
    box-shadow: var(--ui-shadow-control);
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

    &:hover {
      color: var(--ui-accent-text, #0062ce);
      background: var(--ui-control-bg-hover, #f7f8fb);
    }

    &:active {
      transform: scale(0.97);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }

    &--disabled {
      margin: 0;
      font-weight: 500;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      background: transparent;
      border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14));
      box-shadow: none;
    }
  }

  &__detail {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__detail-cover {
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: linear-gradient(135deg, var(--ui-fill, rgba(120, 120, 128, 0.12)) 0%, var(--ui-surface-subtle, #f7f8fb) 100%);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-tile, 14px);
  }

  &__detail-title {
    margin: 0;
    font-size: 18px;
    font-weight: 650;
    line-height: 1.4;
    letter-spacing: -0.01em;
    color: var(--ui-label, #1d1d1f);
  }

  &__detail-note {
    margin: 4px 0 0;
    padding-top: 12px;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.7;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__line {
    height: 12px;
    border-radius: var(--ui-radius-sm, 6px);
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));

    &--short {
      width: 56%;
    }
  }

  &__state {
    display: flex;
    justify-content: center;
    padding: 32px 16px;
    background: var(--ui-surface, #ffffff);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-card, 16px);
    box-shadow: var(--ui-shadow-card);
  }

  &__note {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
    margin-top: 52px;
    padding-top: 28px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));

    h2 {
      margin: 0 0 8px;
      font-size: 15px;
      font-weight: 600;
      color: var(--ui-label, #1d1d1f);
    }

    p {
      margin: 0;
      font-size: var(--ui-font-caption, 12.5px);
      line-height: 1.8;
      color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    }
  }

  &__footer {
    position: relative;
    z-index: 1;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    max-width: 1240px;
    margin: 0 auto;
    padding: 22px 32px 40px;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    font-size: var(--ui-font-micro, 11.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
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
  .showcase__top-inner,
  .showcase__main,
  .showcase__footer {
    padding-left: 20px;
    padding-right: 20px;
  }

  .showcase__top-note {
    display: none;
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
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .showcase__card,
  .showcase__card.is-armed.is-in,
  .showcase__cover-img,
  .showcase__cta,
  .showcase__contact.ant-btn.ant-btn-primary {
    transition: none;
  }

  .showcase__card:hover,
  .showcase__card:focus-within {
    transform: none;
  }

  .showcase__card:hover .showcase__cover-img,
  .showcase__card:focus-within .showcase__cover-img {
    transform: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .showcase__top {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
