<script setup lang="ts">
/**
 * 抓取与访问：读 page_view_log 聚合，回答「搜索引擎与 AI 爬虫有没有来、来过哪些页面」。
 * 没有访问日志时显示未测量，不把空日志说成 0 次访问。
 */
import { computed, onMounted, ref, watch } from 'vue'
import type { Component } from 'vue'
import {
  EyeOutlined,
  FileTextOutlined,
  GlobalOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  UserOutlined
} from '@ant-design/icons-vue'
import { describeHttpError } from '../../api/http'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type { SeoAccessResponse } from '../../api/seoDiagnostic'
import StateBlock from '../../components/StateBlock.vue'
import { UiCard, UiStatTile } from '../../components/ui'
import { dateText, numText } from './seoModel'

const props = withDefaults(
  defineProps<{
    days?: number
    refreshTick?: number
  }>(),
  { days: 30, refreshTick: 0 }
)

const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<SeoAccessResponse | null>(null)

let seq = 0

const hasSite = computed(() => data.value?.hasSite !== false)

type KpiTone = 'blue' | 'green' | 'indigo' | 'orange'

interface KpiCard {
  key: string
  label: string
  value: number
  hint: string
  tone: KpiTone
}

/** 指标卡图标：与 UiStatTile 的 1.75 描边 Lucide 风格一致，只在模板里按 key 取用 */
const kpiIcons: Record<string, Component> = {
  pageviews: EyeOutlined,
  humanPageviews: UserOutlined,
  botHits: RobotOutlined,
  searchEngineHits: SearchOutlined,
  aiCrawlerHits: GlobalOutlined,
  seoFileTotal: FileTextOutlined
}

const kpiCards = computed<KpiCard[]>(() => {
  const d = data.value
  if (!d) return []
  return [
    { key: 'pageviews', label: '总访问次数', value: d.pageviews, hint: '真人与爬虫请求合计', tone: 'blue' },
    { key: 'humanPageviews', label: '真人访问', value: d.humanPageviews, hint: '已排除识别出的爬虫 UA', tone: 'green' },
    { key: 'botHits', label: '爬虫访问', value: d.botHits, hint: '识别为搜索引擎 / AI / 其他爬虫的请求', tone: 'orange' },
    { key: 'searchEngineHits', label: '搜索引擎爬虫', value: d.searchEngineHits, hint: 'Googlebot、Bingbot、Baiduspider 等', tone: 'indigo' },
    { key: 'aiCrawlerHits', label: 'AI 爬虫', value: d.aiCrawlerHits, hint: 'GPTBot、ClaudeBot、PerplexityBot 等', tone: 'indigo' },
    { key: 'seoFileTotal', label: 'SEO 文件访问', value: d.seoFileTotal, hint: 'robots.txt / sitemap / llms.txt 被抓取次数', tone: 'orange' }
  ]
})

const seoFileRows = computed(() => {
  const f = data.value?.seoFileHits
  if (!f) return []
  return [
    { key: 'robots', label: '/robots.txt', value: f.robots, hint: '爬虫抓取入口，决定哪些路径允许被抓' },
    { key: 'sitemap', label: '/sitemap.xml', value: f.sitemap, hint: '站点地图，帮助发现新 URL' },
    { key: 'llms', label: '/llms.txt', value: f.llms, hint: '给 AI 搜索引擎的站点说明' },
    { key: 'llmsFull', label: '/llms-full.txt', value: f.llmsFull, hint: '给 AI 搜索引擎的完整内容索引' }
  ]
})

const botCategoryMax = computed(() => {
  const list = data.value?.botByCategory || []
  return list.reduce((max, row) => Math.max(max, Number(row.hits) || 0), 0)
})

function barPct(value: number, max: number): number {
  if (!max) return 0
  return Math.max(2, Math.round((Number(value) / max) * 100))
}

const trendMax = computed(() => {
  const list = data.value?.trend || []
  return list.reduce((max, row) => Math.max(max, Number(row.humanPageviews) || 0, Number(row.botHits) || 0), 0)
})

const topBotPages = computed(() => data.value?.topBotPages || [])
const trendRows = computed(() => data.value?.trend || [])

async function load() {
  const my = ++seq
  loading.value = true
  error.value = null
  try {
    const res = await seoDiagnosticApi.access({ days: props.days })
    if (my !== seq) return
    data.value = res
  } catch (e) {
    if (my !== seq) return
    error.value = describeHttpError(e)
  } finally {
    if (my === seq) loading.value = false
  }
}

watch(
  () => [props.days, props.refreshTick],
  () => {
    void load()
  }
)

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="seo-access">
    <StateBlock v-if="error" state="error" :detail="error">
      <a-button size="small" @click="load">重试</a-button>
    </StateBlock>
    <StateBlock
      v-else-if="data && !hasSite"
      state="empty"
      title="暂无可以诊断的站点"
      :detail="data.message || undefined"
      next="先在右上角选择一个客户，并确认该客户已有对公众开放的站点"
    />
    <a-spin v-else :spinning="loading && !data">
      <div v-if="data" class="seo-access__body">
        <!-- 玻璃工具条：统计周期一眼可见 + 刷新；玻璃只在这条工具条，下面内容卡全部纯白不透明 -->
        <div class="seo-access__bar">
          <div class="seo-access__chips">
            <span class="scope-chip seo-access__period">
              统计周期：{{ dateText(data.periodStart) }} ~ {{ dateText(data.periodEnd) }}（近 {{ days }} 天）
            </span>
          </div>
          <button
            type="button"
            class="glass-control"
            :class="{ 'is-spinning': loading }"
            :disabled="loading"
            aria-label="刷新"
            title="刷新"
            @click="load"
          >
            <ReloadOutlined />
            <span>刷新</span>
          </button>
        </div>

        <StateBlock
          v-if="!data.hasData"
          state="not-measured"
          title="还没有访问日志"
          :detail="`统计周期 ${dateText(data.periodStart)} ~ ${dateText(data.periodEnd)} 内 page_view_log 没有本站记录`"
          next="站点对外发布并被真人访问、被搜索引擎或 AI 爬虫抓取后，这里才会出现数据；空着不代表是 0"
        />

        <template v-else>
          <!-- 指标卡：纯白 UiStatTile（不透明、不毛玻璃） -->
          <div class="seo-access__kpis">
            <UiStatTile
              v-for="card in kpiCards"
              :key="card.key"
              class="seo-access-kpi"
              :label="card.label"
              :value="numText(card.value)"
              :hint="card.hint"
              :tone="card.tone"
            >
              <template #icon>
                <component :is="kpiIcons[card.key]" />
              </template>
            </UiStatTile>
          </div>

          <div class="seo-access__grid">
            <UiCard padding="none" class="seo-access__card">
              <template #header>
                <div class="seo-block-head">
                  <h3>SEO 文件抓取</h3>
                  <span>爬虫是否真的来取过 robots / sitemap / llms 文件</span>
                </div>
              </template>
              <div class="seo-table-wrap">
                <table class="seo-plain-table">
                  <thead>
                    <tr>
                      <th>文件</th>
                      <th style="width: 90px">访问次数</th>
                      <th>作用</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in seoFileRows" :key="row.key">
                      <td><code class="seo-code">{{ row.label }}</code></td>
                      <td><strong>{{ numText(row.value) }}</strong></td>
                      <td class="seo-plain-table__hint">{{ row.hint }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </UiCard>

            <UiCard padding="none" class="seo-access__card">
              <template #header>
                <div class="seo-block-head">
                  <h3>爬虫来源分布</h3>
                  <span>按 UA 分类统计；搜索引擎与 AI 爬虫的访问量反映收录与引用活跃度</span>
                </div>
              </template>
              <StateBlock
                v-if="!data.botByCategory.length"
                state="empty"
                title="周期内没有爬虫访问"
                detail="可能尚未被搜索引擎收录，或访问日志里没有匹配到爬虫 UA"
                next="优先确认 robots.txt 允许抓取、sitemap 可访问，再把站点提交到搜索平台"
              />
              <div v-else class="seo-bot-list">
                <div v-for="row in data.botByCategory" :key="row.category" class="seo-bot-row">
                  <div class="seo-bot-row__head">
                    <span>{{ row.label }}</span>
                    <strong>{{ numText(row.hits) }}</strong>
                  </div>
                  <div class="seo-bar">
                    <div class="seo-bar__fill" :style="{ width: `${barPct(row.hits, botCategoryMax)}%` }" />
                  </div>
                </div>
              </div>
            </UiCard>
          </div>

          <div class="seo-access__grid">
            <UiCard padding="none" class="seo-access__card">
              <template #header>
                <div class="seo-block-head">
                  <h3>被爬虫访问最多的页面</h3>
                  <span>高频抓取页面通常是站点入口与核心内容，优先保证它们可抓取、内容完整</span>
                </div>
              </template>
              <StateBlock
                v-if="!topBotPages.length"
                state="empty"
                title="暂无页面级爬虫访问记录"
                detail="访问日志里还没有带页面地址的爬虫请求"
                next="等待下一次爬虫抓取后回来刷新"
              />
              <div v-else class="seo-table-wrap">
                <table class="seo-plain-table">
                  <thead>
                    <tr>
                      <th>页面地址</th>
                      <th style="width: 110px">爬虫分类</th>
                      <th style="width: 110px">爬虫名称</th>
                      <th style="width: 90px">访问次数</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, idx) in topBotPages" :key="`${row.pageUrl}-${row.botCategory}-${idx}`">
                      <td><span class="seo-break">{{ row.pageUrl }}</span></td>
                      <td>{{ row.botCategory }}</td>
                      <td>{{ row.botLabel }}</td>
                      <td><strong>{{ numText(row.hits) }}</strong></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </UiCard>

            <UiCard padding="none" class="seo-access__card">
              <template #header>
                <div class="seo-block-head">
                  <h3>每日访问趋势</h3>
                  <span>真人访问与爬虫访问分开看：真人增长代表内容有效，爬虫波动代表抓取频率变化</span>
                </div>
              </template>
              <StateBlock
                v-if="!trendRows.length"
                state="empty"
                title="暂无每日趋势数据"
                detail="统计周期内没有按天聚合的访问记录"
                next="等待站点产生访问后回来刷新"
              />
              <div v-else class="seo-trend">
                <div class="seo-trend__legend">
                  <span><i class="dot dot--human" />真人访问</span>
                  <span><i class="dot dot--bot" />爬虫访问</span>
                </div>
                <a-collapse ghost :default-active-key="['trend']" class="seo-trend-collapse">
                  <a-collapse-panel key="trend" :header="`每日访问趋势明细（${trendRows.length} 天）`">
                    <div class="seo-table-wrap seo-trend__scroll">
                      <table class="seo-plain-table">
                        <thead>
                          <tr>
                            <th style="width: 104px">日期</th>
                            <th style="width: 80px">真人</th>
                            <th style="width: 80px">爬虫</th>
                            <th>对比</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="row in trendRows" :key="row.date">
                            <td>{{ dateText(row.date) }}</td>
                            <td>{{ numText(row.humanPageviews) }}</td>
                            <td>{{ numText(row.botHits) }}</td>
                            <td>
                              <div class="seo-trend-bars">
                                <div
                                  class="seo-trend-bars__item seo-trend-bars__item--human"
                                  :style="{ width: `${barPct(row.humanPageviews, trendMax)}%` }"
                                />
                                <div
                                  class="seo-trend-bars__item seo-trend-bars__item--bot"
                                  :style="{ width: `${barPct(row.botHits, trendMax)}%` }"
                                />
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </a-collapse-panel>
                </a-collapse>
              </div>
            </UiCard>
          </div>
        </template>
      </div>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
.seo-access {
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.ant-spin-container) {
    min-width: 0;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: var(--ui-gap);
    min-width: 0;
  }

  /* 玻璃工具条：玻璃只在这一条与页内刷新控件上，下面内容卡仍是纯白不透明 */
  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 8px 10px;
    background: var(--ui-glass-popover-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
    backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 12px;
    min-width: 0;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: var(--ui-gap);
    align-items: start;
    min-width: 0;
  }

  &__card {
    min-width: 0;
  }
}

/* 内容卡（UiCard）：纯白不透明、细描边、一级投影、卡片圆角；绝不加毛玻璃 */
.seo-access__card {
  min-width: 0;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition: box-shadow var(--ui-dur-fast) ease;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 12px 16px 10px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    min-width: 0;
    padding: 14px 16px 16px;
  }
}

.seo-access-kpi {
  min-width: 0;
}

/* 玻璃控件（页内刷新）：只出现在玻璃工具条里 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  svg {
    color: var(--ui-label-2);
  }

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-spinning svg {
    animation: seo-access-spin 0.9s linear infinite;
  }
}

@keyframes seo-access-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 统计周期筹码：纯文字信息，不抢主操作 */
.scope-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-pill);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease;
}

.seo-block-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin: 0;
  min-width: 0;

  h3 {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  span {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.seo-table-wrap {
  overflow-x: auto;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.seo-trend__scroll {
  max-height: 320px;
  overflow-y: auto;

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}

.seo-plain-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--ui-font-body);
  font-variant-numeric: tabular-nums;

  th,
  td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--ui-hairline);
    text-align: left;
    vertical-align: middle;
    color: var(--ui-label);
  }

  td {
    transition: background var(--ui-dur-fast) ease;
  }

  th {
    background: var(--ui-surface-subtle);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    white-space: nowrap;
  }

  tbody tr:hover td {
    background: var(--ui-fill-hover);
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  &__hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.seo-code {
  padding: 1px 6px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface-subtle);
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
}

.seo-break {
  word-break: break-all;
}

.seo-bot-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.seo-bot-row {
  &__head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 4px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);

    strong {
      font-variant-numeric: tabular-nums;
    }
  }
}

.seo-bar {
  height: 8px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill);
  overflow: hidden;

  &__fill {
    height: 100%;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-accent);
    transition: width var(--ui-dur-popover) var(--ui-ease-spring);
  }
}

.seo-trend {
  &__legend {
    display: flex;
    gap: 16px;
    margin-bottom: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;

      &--human {
        background: var(--ui-accent);
      }

      &--bot {
        background: var(--ui-orange-text);
      }
    }
  }
}

/* 每日趋势明细折叠收纳（与搜索表现面板同一套折叠头样式） */
.seo-trend-collapse {
  :deep(.ant-collapse-header) {
    align-items: center !important;
    padding: 0 2px 8px !important;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 500;
  }

  :deep(.ant-collapse-content-box) {
    padding: 0 2px !important;
  }
}

.seo-trend-bars {
  display: flex;
  flex-direction: column;
  gap: 4px;

  &__item {
    height: 6px;
    border-radius: var(--ui-radius-pill);
    min-width: 2px;
    transition: width var(--ui-dur-popover) var(--ui-ease-spring);

    &--human {
      background: var(--ui-accent);
    }

    &--bot {
      background: var(--ui-orange-text);
    }
  }
}

@media (prefers-reduced-transparency: reduce) {
  .seo-access__bar,
  .glass-control {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .seo-access__card,
  .glass-control,
  .scope-chip,
  .seo-plain-table td,
  .seo-bar__fill,
  .seo-trend-bars__item {
    transition: none;
  }

  .glass-control.is-spinning svg {
    animation: none;
  }
}
</style>
