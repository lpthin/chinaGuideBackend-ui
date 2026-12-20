<script setup lang="ts">
/**
 * 抓取与访问：读 page_view_log 聚合，回答「搜索引擎与 AI 爬虫有没有来、来过哪些页面」。
 * 没有访问日志时显示未测量，不把空日志说成 0 次访问。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { describeHttpError } from '../../api/http'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type { SeoAccessResponse } from '../../api/seoDiagnostic'
import StateBlock from '../../components/StateBlock.vue'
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

const kpiCards = computed(() => {
  const d = data.value
  if (!d) return []
  return [
    { key: 'pageviews', label: '总访问次数', value: d.pageviews, hint: '真人与爬虫请求合计' },
    { key: 'humanPageviews', label: '真人访问', value: d.humanPageviews, hint: '已排除识别出的爬虫 UA' },
    { key: 'botHits', label: '爬虫访问', value: d.botHits, hint: '识别为搜索引擎 / AI / 其他爬虫的请求' },
    { key: 'searchEngineHits', label: '搜索引擎爬虫', value: d.searchEngineHits, hint: 'Googlebot、Bingbot、Baiduspider 等' },
    { key: 'aiCrawlerHits', label: 'AI 爬虫', value: d.aiCrawlerHits, hint: 'GPTBot、ClaudeBot、PerplexityBot 等' },
    { key: 'seoFileTotal', label: 'SEO 文件访问', value: d.seoFileTotal, hint: 'robots.txt / sitemap / llms.txt 被抓取次数' }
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
      <template v-if="data">
        <div class="seo-access__period">
          统计周期：{{ dateText(data.periodStart) }} ~ {{ dateText(data.periodEnd) }}（近 {{ days }} 天）
        </div>

        <StateBlock
          v-if="!data.hasData"
          state="not-measured"
          title="还没有访问日志"
          :detail="`统计周期 ${dateText(data.periodStart)} ~ ${dateText(data.periodEnd)} 内 page_view_log 没有本站记录`"
          next="站点对外发布并被真人访问、被搜索引擎或 AI 爬虫抓取后，这里才会出现数据；空着不代表是 0"
        />

        <template v-else>
          <div class="seo-access__kpis">
            <div v-for="card in kpiCards" :key="card.key" class="seo-access-kpi">
              <div class="seo-access-kpi__label">{{ card.label }}</div>
              <div class="seo-access-kpi__value">{{ numText(card.value) }}</div>
              <div class="seo-access-kpi__hint">{{ card.hint }}</div>
            </div>
          </div>

          <div class="seo-access__grid">
            <div class="seo-access__card">
              <div class="seo-block-head">
                <h3>SEO 文件抓取</h3>
                <span>爬虫是否真的来取过 robots / sitemap / llms 文件</span>
              </div>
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

            <div class="seo-access__card">
              <div class="seo-block-head">
                <h3>爬虫来源分布</h3>
                <span>按 UA 分类统计；搜索引擎与 AI 爬虫的访问量反映收录与引用活跃度</span>
              </div>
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
            </div>
          </div>

          <div class="seo-access__grid">
            <div class="seo-access__card">
              <div class="seo-block-head">
                <h3>被爬虫访问最多的页面</h3>
                <span>高频抓取页面通常是站点入口与核心内容，优先保证它们可抓取、内容完整</span>
              </div>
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
            </div>

            <div class="seo-access__card">
              <div class="seo-block-head">
                <h3>每日访问趋势</h3>
                <span>真人访问与爬虫访问分开看：真人增长代表内容有效，爬虫波动代表抓取频率变化</span>
              </div>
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
              </div>
            </div>
          </div>
        </template>
      </template>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
.seo-access {
  &__period {
    margin-bottom: 12px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: 16px;
    margin-bottom: 16px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  &__card {
    padding: 14px 16px;
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface, #fff);
    min-width: 0;
  }
}

.seo-access-kpi {
  padding: 12px 14px;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
  background: var(--admin-surface, #fff);

  &__label {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__value {
    margin: 4px 0;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-display, 24px);
    font-weight: 700;
    line-height: 1.2;
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}

.seo-block-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-bottom: 10px;

  h3 {
    margin: 0;
    font-size: var(--admin-font-size-title, 16px);
    color: var(--admin-text-primary);
  }

  span {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }
}

.seo-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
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
  font-size: var(--admin-font-size-dense, 13px);

  th,
  td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--admin-border-soft, #e4e9f2);
    text-align: left;
    vertical-align: middle;
    color: var(--admin-text-primary);
  }

  th {
    background: var(--admin-surface-subtle, #f6f8fc);
    color: var(--admin-text-secondary);
    font-weight: 600;
    white-space: nowrap;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}

.seo-code {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--admin-surface-subtle, #f6f8fc);
  color: var(--admin-text-primary);
  font-size: var(--admin-font-size-caption);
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
    font-size: var(--admin-font-size-dense, 13px);
    color: var(--admin-text-primary);
  }
}

.seo-bar {
  height: 8px;
  border-radius: 999px;
  background: var(--admin-surface-subtle, #f6f8fc);
  overflow: hidden;

  &__fill {
    height: 100%;
    border-radius: 999px;
    background: var(--admin-primary, #245bff);
  }
}

.seo-trend {
  &__legend {
    display: flex;
    gap: 16px;
    margin-bottom: 8px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);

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
        background: var(--admin-primary, #245bff);
      }

      &--bot {
        background: var(--admin-warning-text, #faad14);
      }
    }
  }
}

.seo-trend-bars {
  display: flex;
  flex-direction: column;
  gap: 4px;

  &__item {
    height: 6px;
    border-radius: 999px;
    min-width: 2px;

    &--human {
      background: var(--admin-primary, #245bff);
    }

    &--bot {
      background: var(--admin-warning-text, #faad14);
    }
  }
}
</style>
