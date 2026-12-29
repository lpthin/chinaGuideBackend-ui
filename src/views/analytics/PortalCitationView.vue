<template>
  <div class="portal-citation-page">
    <PageTitle v-if="!embedded" />
    <a-form layout="inline" class="filter-bar">
      <a-form-item label="站点">
        <a-select v-model:value="siteId" style="width: 220px" :options="siteOptions" @change="loadAll" />
      </a-form-item>
      <a-form-item label="语言">
        <a-select v-model:value="localeFilter" style="width: 140px" :options="localeOptions" @change="loadAll" />
      </a-form-item>
      <a-form-item label="区间">
        <a-range-picker v-model:value="dateRange" :allow-clear="false" @change="loadAll" />
      </a-form-item>
      <a-form-item class="toolbar-actions">
        <a-button type="primary" :loading="loading" :disabled="loading" @click="loadAll">刷新</a-button>
      </a-form-item>
    </a-form>

    <!-- 「没查过」不等于「没人提」：空区间口径只占一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="summary && summary.probeCount === 0" class="scope-hint">
      {{ summary.lastProbeNotice || '这个区间还没有跑过 GEO 诊断：引用数为 0 表示「没查过」，不是「没人提」。' }}
    </p>

    <!--
      2026-12-19 重构：流量来源与引用明细收进同一块展示区，靠顶部分段切换。
      流量来源排在首位（默认），回答「人从哪来」；引用明细排在其后，回答「AI 有没有提到我」。
      现在只有一张卡：头部切换口径，卡内按所选口径只展示一套内容。
    -->
    <section class="cite-panel">
      <header class="cite-panel__head">
        <a-radio-group v-model:value="view" button-style="solid" class="view-switch">
          <a-radio-button value="traffic">流量来源</a-radio-button>
          <a-radio-button value="citation">引用明细</a-radio-button>
        </a-radio-group>
        <span class="cite-panel__caption">
          {{
            view === 'traffic'
              ? '人工浏览，与爬虫抓取不相加'
              : '按已发布对象统计；「查过，没提到」与「未覆盖」分开记'
          }}
        </span>
      </header>

      <div class="cite-panel__body">
        <state-block v-if="loadError" state="error" :detail="loadError">
          <a-button @click="initPage">重试</a-button>
        </state-block>

        <template v-else-if="view === 'citation'">
          <!-- 汇总：4 格主数字 + 一行覆盖明细；窄屏按 auto-fit 自动折行，不再写死 4 列 -->
          <div v-if="summary" class="summary">
            <div class="summary-grid">
              <div class="summary-tile">
                <span class="summary-tile__label">诊断轮数</span>
                <span class="summary-tile__value">{{ summary.probeCount }}</span>
              </div>
              <div class="summary-tile">
                <span class="summary-tile__label">外呼 / 提到我们</span>
                <span class="summary-tile__value">
                  {{ summary.callCount }}<i>/</i>{{ summary.citedCallCount }}
                </span>
                <span class="summary-tile__sub">GEO 诊断</span>
              </div>
              <div class="summary-tile">
                <span class="summary-tile__label">问过几家模型</span>
                <span class="summary-tile__value">{{ summary.distinctModels }}</span>
              </div>
              <div class="summary-tile">
                <span class="summary-tile__label">最近一轮</span>
                <span class="summary-tile__value summary-tile__value--time">
                  {{ summary.lastProbedAt ? formatDateTime(summary.lastProbedAt) : PH_NOT_RUN }}
                </span>
                <span v-if="summary.lastProbeStatus" class="summary-tile__sub">
                  {{ statusLabel(summary.lastProbeStatus) }}
                </span>
              </div>
            </div>

            <div class="summary-meta">
              <span class="summary-meta__item">
                被引用的页面 <b>{{ summary.citedPageCount }} / 已发布页 {{ typeCount('page') }}</b>
              </span>
              <span class="summary-meta__item">
                被引用的文章 <b>{{ summary.citedArticleCount }} / 已发布文 {{ typeCount('article') }}</b>
              </span>
              <span class="summary-meta__item">
                被引用的案例 <b>{{ summary.citedCaseCount }} / 已发布案例 {{ typeCount('case') }}</b>
              </span>
              <span class="summary-meta__item">
                问过 / 应判定 <b>{{ summary.coveredTargets }} / {{ summary.totalTargets }}</b>
                <span class="summary-meta__hint">（差值是发布得比最后一轮晚、还没进过诊断的对象）</span>
              </span>
            </div>

            <p class="summary-note">最近一轮说明：{{ summary.lastProbeNotice || PH_DASH }}</p>
          </div>

          <div class="type-bar">
            <a-radio-group v-model:value="tab" button-style="solid">
              <a-radio-button v-for="key in targetTabs" :key="key" :value="key">
                {{ typeLabel(key) }}（{{ typeCount(key) }}）
              </a-radio-button>
            </a-radio-group>
          </div>

          <state-block v-if="!loading && visibleTargets.length === 0" state="empty" :title="targetEmptyTitle" />
          <data-table
            v-else
            :data-source="visibleTargets"
            :columns="targetColumns"
            :loading="loading"
            :pagination="{ pageSize: 20 }"
            row-key="rowKey"
            size="middle"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'label'">
                <div>{{ record.label || PH_DASH }}</div>
                <div class="portal-citation-page__muted">{{ record.url || PH_DASH }}</div>
              </template>
              <template v-else-if="column.key === 'citeCount'">
                <a-tag v-if="record.citeCount > 0" color="green">{{ record.citeCount }} 次</a-tag>
                <a-tag v-else-if="record.probeCount > 0">查过，没提到</a-tag>
                <a-tag v-else>{{ PH_NOT_COVERED }}</a-tag>
              </template>
              <template v-else-if="column.key === 'strength'">
                <div>{{ record.lastMatchLabel || matchKindLabel(record.lastMatchKind) || PH_DASH }}</div>
                <div class="portal-citation-page__muted">
                  {{ record.lastProbedAt ? formatDateTime(record.lastProbedAt) : '这个区间内没有查过它' }}
                </div>
              </template>
              <template v-else-if="column.key === 'op'">
                <a-button size="small" type="link" :disabled="!record.citeCount" @click="openEvidence(record)">
                  看证据
                </a-button>
              </template>
            </template>
          </data-table>
        </template>

        <template v-else>
          <!-- 流量来源首选一张横向条形图：来源桶少、中文名长、量级差得大，横条比饼图更容易读出谁多谁少 -->
          <div v-if="!trafficError && trafficChartRows.length" class="traffic-chart">
            <div class="traffic-chart__head">
              <span class="traffic-chart__title">各来源浏览量与访客</span>
              <span class="traffic-chart__hint">按浏览量从高到低；访客在来源内去重</span>
            </div>
            <div
              ref="trafficChartRef"
              class="traffic-chart__canvas"
              :style="{ height: trafficChartHeight + 'px' }"
            ></div>
          </div>
          <data-table
            :data-source="traffic.buckets || []"
            :columns="trafficColumns"
            :loading="trafficLoading"
            :error="trafficError"
            :retry="loadTraffic"
            row-key="key"
            size="middle"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'domains'">
                <a-space wrap>
                  <a-tag v-for="domain in record.topDomains" :key="domain">{{ domain }}</a-tag>
                </a-space>
              </template>
            </template>
          </data-table>
          <a-alert v-if="traffic.notice" type="warning" show-icon :message="traffic.notice" />
          <div v-if="traffic.totalViews" class="traffic-foot">
            {{ traffic.from }} ~ {{ traffic.to }} 合计 {{ traffic.totalViews }} 次浏览。
            「直接访问」里也包含从聊天工具里复制网址打开的那一类——那种访问没有 referer，界面如实合并显示。
          </div>
        </template>
      </div>
    </section>

    <a-drawer v-model:open="evidenceOpen" :title="evidenceTitle" width="820" placement="right">
      <a-spin :spinning="evidenceLoading">
        <state-block v-if="evidenceError" state="error" :detail="evidenceError" />
        <state-block
          v-else-if="!evidence.length"
          state="empty"
          title="这条对象当前没有可展示的命中记录"
        />
        <div v-for="item in evidence" :key="item.hitId" class="portal-citation-page__evidence">
          <div class="portal-citation-page__head">
            <a-tag color="green">{{ item.matchLabel || matchKindLabel(item.matchKind) }}</a-tag>
            <span>{{ item.provider }} / {{ item.modelName }}</span>
            <span class="portal-citation-page__muted">{{ item.probedAt ? formatDateTime(item.probedAt) : '' }}</span>
          </div>
          <div class="portal-citation-page__question">问：{{ item.questionText }}</div>
          <div class="portal-citation-page__snippet">
            答：……{{ item.snippet || '（没有可展示的上下文）' }}……
          </div>
          <div class="portal-citation-page__muted">命中的字面串：{{ item.matchedText }}</div>
        </div>
      </a-spin>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import dayjs, { type Dayjs } from 'dayjs'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import { portalSitesApi } from '../../api/portalSites'
import { contentSitesOf } from '../../utils/portalSites'
import DataTable from '../../components/DataTable.vue'
import StateBlock from '../../components/StateBlock.vue'
import { formatDateTime } from '../../utils/format'
import { PH_DASH, PH_NOT_COVERED, PH_NOT_RUN } from '../../utils/display'
import { logError } from '../../utils/errorLog'
import { useAdminSkinStore } from '../../stores/adminSkin'
import {
  citationApi,
  type CitationEvidence,
  type CitationSummary,
  type CitationTargetStat,
  type CitationVocabulary,
  type TrafficSourceResult
} from '../../api/citation'
import PageTitle from '../../components/PageTitle.vue'

/**
 * 租户侧的「我被 AI 引用了几次、人是从哪来的」（问题三 + 问题七）。
 *
 * 三条刻意：
 * 1. 0 与「没查过」是两件事：分母用的是当前已发布清单，所以一条引用都没有的行照样在，
 *    只是显示「查过，没提到」；压根没诊断过才显示「未覆盖」——把两者混成一个 0，
 *    租户就会以为自己做错了什么；
 * 2. 所有中文词（状态、强度、来源桶名）都来自 `/portal/citations/labels` 与响应里的 label 字段，
 *    TS 里不翻译（I-1）；
 * 3. 这一页全是 GET：租户侧没有任何改内容、改诊断的口子，能做的只有看和复核证据。
 */

/** 嵌入经营大盘的「引用与来源」页签时隐藏自己的页头，筛选与两块明细照旧 */
defineProps<{ embedded?: boolean }>()

const route = useRoute()
const siteId = ref<number | null>(null)
const sites = ref<Array<{ id: number; name: string }>>([])
const dateRange = ref<[Dayjs, Dayjs]>([dayjs().subtract(89, 'day'), dayjs()])
/** V272：按站内语言筛（all=不区分语言） */
const localeFilter = ref<string>('all')
const localeOptions = [
  { value: 'all', label: '全部语言' },
  { value: 'zh-CN', label: '中文' },
  { value: 'en', label: 'English' }
]
/** 展示区口径：流量来源（首位默认）/ 引用明细，同一张卡里切换，不再分成两块 */
const view = ref<'citation' | 'traffic'>('traffic')
const tab = ref('page')
const loading = ref(false)
const trafficLoading = ref(false)
// 这一页今天第一次有「读失败了」这一态：以前失败只弹一句 toast，屏幕留在上一轮的数上，
// 租户看不出自己看的是旧的还是空的（§9.2-4 三态）
const loadError = ref<string | null>(null)
const trafficError = ref<string | null>(null)
const evidenceError = ref<string | null>(null)
const targetEmptyTitle = '这个站点还没有已发布对象：诊断的分母来自已发布、非演示的页面与文章'

const vocabulary = ref<CitationVocabulary | null>(null)
const summary = ref<CitationSummary | null>(null)
const targets = ref<Array<CitationTargetStat & { rowKey: string }>>([])
const evidence = ref<CitationEvidence[]>([])
const traffic = ref<TrafficSourceResult>({
  tenantId: 0, siteId: null, from: '', to: '', totalViews: 0, buckets: [], empty: true, notice: null
})

const evidenceOpen = ref(false)
const evidenceLoading = ref(false)
const evidenceTitle = ref('引用证据')

const targetColumns = [
  { title: '对象', key: 'label' },
  { title: '被引用', key: 'citeCount', width: 140 },
  { title: '最强判定', key: 'strength', width: 200 },
  { title: '操作', key: 'op', width: 100 }
]

const trafficColumns = [
  { title: '来源', dataIndex: 'label', key: 'label', width: 140 },
  { title: '浏览量', dataIndex: 'views', key: 'views', width: 100 },
  { title: '访客（来源内去重）', dataIndex: 'visitors', key: 'visitors', width: 150 },
  { title: '具体来路', key: 'domains' }
]

/** 图表用的来源桶：按浏览量从高到低；全 0 的桶不画 */
const trafficChartRows = computed(() =>
  [...(traffic.value.buckets || [])]
    .filter((bucket) => bucket.views > 0 || bucket.visitors > 0)
    .sort((a, b) => b.views - a.views)
)
const trafficChartHeight = computed(() => Math.max(180, trafficChartRows.value.length * 58 + 56))

const skinStore = useAdminSkinStore()
const trafficChartRef = ref<HTMLElement>()
let trafficChart: ECharts | null = null
let trafficObserver: ResizeObserver | null = null

/** 图表颜色从令牌读，换肤后跟着重画；令牌没加载时用兜底值 */
function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function withAlpha(hex: string, alpha: number): string {
  const matched = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!matched) return hex
  const n = parseInt(matched[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

async function renderTrafficChart(): Promise<void> {
  const el = trafficChartRef.value
  const rows = trafficChartRows.value
  if (!el || !rows.length) return
  const echarts = await loadECharts()
  if (!trafficChartRef.value || !trafficChartRows.value.length) return
  // 容器可能因错误态/空态被卸载后重建，旧实例绑在旧节点上，这里换新
  if (trafficChart && trafficChart.getDom() !== el) {
    trafficObserver?.disconnect()
    trafficObserver = null
    trafficChart.dispose()
    trafficChart = null
  }
  if (!trafficChart) {
    trafficChart = echarts.init(el)
    if (typeof ResizeObserver !== 'undefined') {
      trafficObserver = new ResizeObserver(() => trafficChart?.resize())
      trafficObserver.observe(el)
    }
  }
  const cPrimary = cssVar('--admin-primary', '#245bff')
  const cText = cssVar('--admin-text-secondary', '#8c8c8c')
  const cTextPrimary = cssVar('--admin-text-primary', '#1a1a1a')
  const cLine = cssVar('--admin-border-soft', '#f0f0f0')
  const cSurface = cssVar('--admin-surface', '#ffffff')
  const option: EChartsOption = {
    animationDuration: 500,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: withAlpha(cPrimary, 0.06) } },
      backgroundColor: cSurface,
      borderColor: cLine,
      borderWidth: 1,
      textStyle: { color: cTextPrimary, fontSize: 12 },
      padding: [10, 14],
      extraCssText: 'box-shadow: 0 6px 18px rgba(0, 0, 0, 0.08); border-radius: 8px;'
    },
    legend: {
      data: ['浏览量', '访客'],
      right: 0,
      top: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 16,
      textStyle: { color: cText, fontSize: 12 }
    },
    grid: { left: 8, right: 24, top: 36, bottom: 4, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: cLine, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cText, fontSize: 12 }
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((row) => row.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cTextPrimary, fontSize: 12 }
    },
    series: [
      {
        name: '浏览量',
        type: 'bar',
        barWidth: 10,
        barGap: '30%',
        itemStyle: { color: cPrimary, borderRadius: [0, 4, 4, 0] },
        data: rows.map((row) => row.views)
      },
      {
        name: '访客',
        type: 'bar',
        barWidth: 10,
        itemStyle: { color: withAlpha(cPrimary, 0.32), borderRadius: [0, 4, 4, 0] },
        data: rows.map((row) => row.visitors)
      }
    ]
  }
  trafficChart.setOption(option, { notMerge: true })
}

watch(view, async (next) => {
  if (next !== 'traffic') return
  await nextTick()
  renderTrafficChart()
})
// 换肤后图表跟着新令牌重画（图表颜色只在 renderTrafficChart 里读一次 CSS 变量）
watch(() => skinStore.skin, () => nextTick(renderTrafficChart))

onBeforeUnmount(() => {
  trafficObserver?.disconnect()
  trafficObserver = null
  trafficChart?.dispose()
  trafficChart = null
})

const siteOptions = computed(() => sites.value.map((site) => ({ value: site.id, label: site.name })))
// 有哪几类对象、叫什么，全随后端词表（I-1）：这里只按「这批行里真出现了哪些类型」出 tab
const targetTabs = computed(() => {
  const present = [...new Set(targets.value.map((row) => row.targetType))]
  const order = vocabulary.value ? Object.keys(vocabulary.value.targetTypes) : present
  return order.filter((key) => key !== 'site' && present.includes(key))
})

function typeLabel(key: string): string {
  return vocabulary.value?.targetTypes?.[key] || key
}

function typeCount(key: string): number {
  return targets.value.filter((row) => row.targetType === key).length
}
const visibleTargets = computed(() => {
  const active = targetTabs.value.includes(tab.value) ? tab.value : targetTabs.value[0]
  return targets.value.filter((row) => row.targetType === active)
})

function statusLabel(status: string): string {
  return vocabulary.value?.statuses?.[status] || status
}

function matchKindLabel(kind: string | null): string {
  if (!kind) return ''
  return vocabulary.value?.matchKinds?.[kind] || kind
}

function rangeParams(): { siteId: number; from?: string; to?: string; locale?: string } {
  const params: { siteId: number; from?: string; to?: string; locale?: string } = {
    siteId: siteId.value as number,
    from: dateRange.value[0]?.format('YYYY-MM-DD'),
    to: dateRange.value[1]?.format('YYYY-MM-DD')
  }
  if (localeFilter.value && localeFilter.value !== 'all') params.locale = localeFilter.value
  return params
}

async function loadAll(): Promise<void> {
  if (!siteId.value) return
  loading.value = true
  loadError.value = null
  try {
    // 一次取全部对象（不传 targetType）：页面/文章/案例来自同一个 /targets 端点，
    // 分三次发请求只是把「有哪几类」抄在了前端（I-1）
    const [summaryResult, rows] = await Promise.all([
      citationApi.summary(rangeParams()),
      citationApi.targets(rangeParams())
    ])
    summary.value = summaryResult
    targets.value = rows.map((row) => ({
      ...row,
      rowKey: `${row.targetType}-${row.targetId ?? 'site'}`
    }))
  } catch (error) {
    loadError.value = (error as Error).message || '引用统计加载失败'
    logError('portal-citation-summary', error)
  } finally {
    loading.value = false
  }
  await loadTraffic()
}

async function loadTraffic(): Promise<void> {
  if (!siteId.value) return
  trafficLoading.value = true
  trafficError.value = null
  try {
    traffic.value = await citationApi.trafficSources(rangeParams())
  } catch (error) {
    trafficError.value = (error as Error).message || '流量来源加载失败'
    logError('portal-citation-traffic', error)
  } finally {
    trafficLoading.value = false
  }
  await nextTick()
  renderTrafficChart()
}

async function openEvidence(record: CitationTargetStat): Promise<void> {
  evidenceOpen.value = true
  evidenceLoading.value = true
  evidenceError.value = null
  evidenceTitle.value = `引用证据：${record.label || record.url || ''}`
  evidence.value = []
  try {
    const evidenceParams: { siteId: number | null; targetType: string; targetId?: number | null; locale?: string } = {
      siteId: siteId.value,
      targetType: record.targetType,
      targetId: record.targetId
    }
    if (localeFilter.value && localeFilter.value !== 'all') evidenceParams.locale = localeFilter.value
    evidence.value = await citationApi.evidence(evidenceParams)
  } catch (error) {
    evidenceError.value = (error as Error).message || '证据加载失败'
    logError('portal-citation-evidence', error)
  } finally {
    evidenceLoading.value = false
  }
}

onMounted(async () => {
  await initPage()
})

// 同一页签内从通知/工作台带着新的 ?siteId= 跳进来时，页面实例被复用，跟着换站重读
watch(() => route.query.siteId, (value) => {
  const wanted = Number(value)
  if (!wanted || wanted === siteId.value) return
  if (!sites.value.some((site) => site.id === wanted)) return
  siteId.value = wanted
  void loadAll()
})

/** 站点清单与词表是这一页所有数字的前置：读不到就没有 siteId，也就不发后面那几发 */
async function initPage(): Promise<void> {
  loadError.value = null
  try {
    // 站点下拉走租户侧读口（portal:siteinfo:manage）：/admin/sites 整棵挂 portal:build:manage，
    // 租户管理员没有建站码，一打就是 403（本页是租户侧的「引用与流量」）
    const [labels, list] = await Promise.all([citationApi.labels(), portalSitesApi.listMine()])
    vocabulary.value = labels
    sites.value = contentSitesOf(list).map((site) => ({ id: site.id, name: site.name }))
    // 从待办/通知跳进来会带 ?siteId=…：命中本租户清单就选它，否则退回第一站
    const wanted = Number(route.query.siteId)
    siteId.value = sites.value.find((site) => site.id === wanted)?.id ?? sites.value[0]?.id ?? null
  } catch (error) {
    loadError.value = (error as Error).message || '页面初始化失败'
    logError('portal-citation-init', error)
    return
  }
  await loadAll()
}
</script>

<style scoped>
.portal-citation-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.filter-bar {
  row-gap: 12px;
}

.toolbar-actions {
  margin-left: auto;
}

/* 空区间口径：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

/* 唯一展示区：一张卡里装下概览与两套明细，口径靠头部切换 */
.cite-panel {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  overflow: hidden;
}

.cite-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--admin-border-soft);
}

.cite-panel__caption {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
  text-align: right;
}

.cite-panel__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 20px 20px;
}

.summary {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.summary-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 12px 14px;
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
}

.summary-tile__label {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 18px;
}

.summary-tile__value {
  color: var(--admin-text-primary);
  font-size: 22px;
  font-weight: 600;
  line-height: 30px;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.summary-tile__value i {
  margin: 0 4px;
  font-style: normal;
  font-weight: 400;
  color: var(--admin-text-muted);
}

.summary-tile__value--time {
  font-size: 16px;
  line-height: 30px;
  white-space: nowrap;
}

.summary-tile__sub {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 18px;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.summary-meta__item b {
  color: var(--admin-text-primary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.summary-meta__hint {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.summary-note {
  margin: 0;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
}

.type-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px dashed var(--admin-border-soft);
}

.traffic-chart {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px 10px;
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
}

.traffic-chart__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.traffic-chart__title {
  color: var(--admin-text-primary);
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
}

.traffic-chart__hint {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.traffic-chart__canvas {
  width: 100%;
  min-width: 0;
}

.traffic-foot {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
}

.portal-citation-page__muted {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.portal-citation-page__evidence {
  padding: 12px 0;
  border-bottom: 1px solid var(--admin-border-soft);
}

.portal-citation-page__head {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 6px;
}

.portal-citation-page__question {
  margin-bottom: 6px;
}

.portal-citation-page__snippet {
  margin-bottom: 6px;
  padding: 8px 10px;
  background: var(--admin-surface-subtle);
  border-radius: 4px;
  line-height: 1.7;
}

@media (max-width: 640px) {
  .cite-panel__head {
    flex-direction: column;
    align-items: flex-start;
    padding: 12px 14px;
  }

  .cite-panel__caption {
    text-align: left;
  }

  .cite-panel__body {
    padding: 12px 14px 16px;
  }

  .summary-tile__value {
    font-size: 20px;
  }
}
</style>
