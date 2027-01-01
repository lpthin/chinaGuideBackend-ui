<template>
  <div class="portal-citation-page">
    <PageTitle v-if="!embedded" summary="流量来源与 AI 引用明细" />

    <!-- 玻璃工具条：站点 / 语言 / 区间 + 刷新；玻璃只出现在工具条、抽屉与弹层，下面的内容卡仍是纯白 -->
    <div class="citation-toolbar filter-bar">
      <div class="citation-toolbar__fields">
        <div class="toolbar-field">
          <span class="toolbar-field__label">站点</span>
          <a-select
            v-model:value="siteId"
            class="toolbar-select"
            style="width: 220px"
            :options="siteOptions"
            @change="loadAll"
          />
        </div>
        <div class="toolbar-field">
          <span class="toolbar-field__label">语言</span>
          <a-select
            v-model:value="localeFilter"
            class="toolbar-select"
            style="width: 140px"
            :options="localeOptions"
            @change="loadAll"
          />
        </div>
        <div class="toolbar-field">
          <span class="toolbar-field__label">区间</span>
          <a-range-picker v-model:value="dateRange" class="toolbar-range" :allow-clear="false" @change="loadAll" />
        </div>
      </div>
      <div class="toolbar-actions">
        <a-button :loading="loading" :disabled="loading" @click="loadAll">刷新</a-button>
      </div>
    </div>

    <!-- 「没查过」不等于「没人提」：空区间口径只占一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="summary && summary.probeCount === 0" class="scope-hint">
      {{ summary.lastProbeNotice || '这个区间还没有跑过 GEO 诊断：引用数为 0 表示「没查过」，不是「没人提」。' }}
    </p>

    <!-- 引用明细第一行：4 张纯白指标卡（不透明、不模糊），汇总口径紧跟在下面 -->
    <div v-if="!loadError && view === 'citation' && summary" class="summary">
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

    <!--
      2026-12-19 重构：流量来源与引用明细收进同一块展示区，靠顶部分段切换。
      流量来源排在首位（默认），回答「人从哪来」；引用明细排在其后，回答「AI 有没有提到我」。
      现在只有一张纯白卡片：头部切换口径，卡内按所选口径只展示一套内容。
    -->
    <UiCard class="cite-panel" padding="none">
      <template #header>
        <div class="cite-panel__head">
          <UiSegmented v-model="view" :options="viewOptions" size="md" class="view-switch" aria-label="流量来源与引用明细" />
          <span class="cite-panel__caption">
            {{
              view === 'traffic'
                ? '人工浏览，与爬虫抓取不相加'
                : '按已发布对象统计；「查过，没提到」与「未覆盖」分开记'
            }}
          </span>
        </div>
      </template>

      <div class="cite-panel__body">
        <state-block v-if="loadError" state="error" :detail="loadError">
          <a-button @click="initPage">重试</a-button>
        </state-block>

        <template v-else-if="view === 'citation'">
          <div class="type-bar">
            <UiSegmented v-model="tab" :options="typeTabOptions" aria-label="对象类型" />
          </div>

          <state-block v-if="!loading && visibleTargets.length === 0" state="empty" :title="targetEmptyTitle" />
          <div v-else class="citation-table-wrap">
            <data-table
              :data-source="visibleTargets"
              :columns="targetColumns"
              :loading="loading"
              :pagination="{ pageSize: 20 }"
              row-key="rowKey"
              size="middle"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'label'">
                  <div class="portal-citation-page__name">{{ record.label || PH_DASH }}</div>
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
          </div>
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
          <div class="citation-table-wrap">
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
          </div>
          <a-alert v-if="traffic.notice" type="warning" show-icon :message="traffic.notice" />
          <div v-if="traffic.totalViews" class="traffic-foot">
            {{ traffic.from }} ~ {{ traffic.to }} 合计 {{ traffic.totalViews }} 次浏览。
            「直接访问」里也包含从聊天工具里复制网址打开的那一类——那种访问没有 referer，界面如实合并显示。
          </div>
        </template>
      </div>
    </UiCard>

    <!-- 证据详情：右侧玻璃抽屉；每条证据是一张纯白小卡，问 / 答 / 命中字面串照旧 -->
    <UiDrawer v-model:open="evidenceOpen" :title="evidenceTitle" :width="480">
      <a-spin :spinning="evidenceLoading">
        <state-block v-if="evidenceError" state="error" :detail="evidenceError" />
        <state-block
          v-else-if="!evidence.length"
          state="empty"
          title="这条对象当前没有可展示的命中记录"
        />
        <div v-else class="evidence-list">
          <div v-for="item in evidence" :key="item.hitId" class="portal-citation-page__evidence">
            <div class="portal-citation-page__head">
              <a-tag color="green">{{ item.matchLabel || matchKindLabel(item.matchKind) }}</a-tag>
              <span class="portal-citation-page__provider">{{ item.provider }} / {{ item.modelName }}</span>
              <span class="portal-citation-page__muted">{{ item.probedAt ? formatDateTime(item.probedAt) : '' }}</span>
            </div>
            <div class="portal-citation-page__question">问：{{ item.questionText }}</div>
            <div class="portal-citation-page__snippet">
              答：……{{ item.snippet || '（没有可展示的上下文）' }}……
            </div>
            <div class="portal-citation-page__muted">命中的字面串：{{ item.matchedText }}</div>
          </div>
        </div>
      </a-spin>
    </UiDrawer>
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
import { UiCard, UiDrawer, UiSegmented } from '../../components/ui'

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
const viewOptions = [
  { label: '流量来源', value: 'traffic' },
  { label: '引用明细', value: 'citation' }
]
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

/** 系统开了「减少动态效果」时图表不做入场动画（Apple HIG） */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
  const cPrimary = cssVar('--ui-accent', '#0071ec')
  const cText = cssVar('--ui-label-2', 'rgba(60, 60, 67, 0.73)')
  const cTextPrimary = cssVar('--ui-label', '#1d1d1f')
  const cLine = cssVar('--ui-hairline', 'rgba(60, 60, 67, 0.14)')
  const cSurface = cssVar('--ui-surface', '#ffffff')
  const option: EChartsOption = {
    animationDuration: prefersReducedMotion() ? 0 : 500,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: withAlpha(cPrimary, 0.06) } },
      backgroundColor: cSurface,
      borderColor: cLine,
      borderWidth: 1,
      textStyle: { color: cTextPrimary, fontSize: 12 },
      padding: [10, 14],
      extraCssText: 'box-shadow: var(--ui-shadow-card); border-radius: var(--ui-radius-popper);'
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
/** 对象类型分段：文案与原单选按钮一致（中文名 +（数量）） */
const typeTabOptions = computed(() =>
  targetTabs.value.map((key) => ({
    label: `${typeLabel(key)}（${typeCount(key)}）`,
    value: key
  }))
)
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

<style scoped lang="less">
.portal-citation-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
}

/* ── 玻璃工具条：站点 / 语言 / 区间 + 刷新；玻璃只出现在工具条、抽屉与弹层 ── */
.citation-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 7px 10px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-popper);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.citation-toolbar__fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  min-width: 0;
}

.toolbar-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;

  &__label {
    flex: none;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    white-space: nowrap;
  }
}

:deep(.toolbar-select .ant-select-selector) {
  height: var(--ui-control-height-md) !important;
  padding: 0 26px 0 10px !important;
  border-radius: var(--ui-radius-btn) !important;
  border-color: var(--ui-control-border) !important;
  background: var(--ui-control-bg) !important;
  font-size: var(--ui-font-caption);
  box-shadow: none !important;
}

:deep(.toolbar-select .ant-select-selection-item) {
  line-height: 30px !important;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
}

:deep(.toolbar-select .ant-select-arrow) {
  color: var(--ui-label-3);
}

.toolbar-range {
  width: 244px;
  height: var(--ui-control-height-md);
  padding: 0 8px;
  border-radius: var(--ui-radius-btn);
  border-color: var(--ui-control-border);
  background: var(--ui-control-bg);
  box-shadow: none;
  font-size: var(--ui-font-caption);
}

:deep(.toolbar-range .ant-picker-input > input) {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
}

:deep(.toolbar-range .ant-picker-separator),
:deep(.toolbar-range .ant-picker-suffix) {
  color: var(--ui-label-3);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

/* 空区间口径：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  padding: 0 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 引用明细读数：4 张纯白指标卡，不透明、不模糊 ── */
.summary {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.summary-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.summary-tile__label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
}

.summary-tile__value {
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

.summary-tile__value i {
  margin: 0 4px;
  font-style: normal;
  font-weight: 400;
  color: var(--ui-label-3);
}

.summary-tile__value--time {
  font-size: var(--ui-font-section-title);
  line-height: var(--ui-font-metric-line);
  white-space: nowrap;
}

.summary-tile__sub {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  padding: 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.summary-meta__item b {
  color: var(--ui-label);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.summary-meta__hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.summary-note {
  margin: 0;
  padding: 0 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 唯一展示区：一张纯白卡片装下两套明细，口径靠头部段控切换 ── */
.cite-panel {
  min-width: 0;
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 0;
  }
}

.cite-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  width: 100%;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ui-hairline);
}

.cite-panel__caption {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  text-align: right;
}

.cite-panel__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 16px 18px 18px;
}

.type-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

/* 表格化：纯白表体 + 细描边，表头浅灰，行 hover 跟令牌走 */
.citation-table-wrap {
  min-width: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  animation: citation-fade-in var(--ui-dur-popover) ease both;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 14px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 10px 14px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    background: var(--ui-surface);
    border-bottom: 1px solid var(--ui-hairline);
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: none;
  }

  :deep(.ant-pagination) {
    padding: 0 12px;
  }

  :deep(.admin-data-table__stale) {
    margin: 12px 12px 0;
  }
}

.traffic-chart {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px 16px 10px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  animation: citation-fade-in var(--ui-dur-popover) ease both;
}

.traffic-chart__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.traffic-chart__title {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.traffic-chart__hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.traffic-chart__canvas {
  width: 100%;
  min-width: 0;
}

.traffic-foot {
  padding: 0 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.portal-citation-page__name {
  color: var(--ui-label);
  overflow-wrap: anywhere;
}

.portal-citation-page__muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  overflow-wrap: anywhere;
}

/* ── 证据抽屉内容：每条证据一张纯白小卡 ── */
.evidence-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.portal-citation-page__evidence {
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.portal-citation-page__head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.portal-citation-page__provider {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.portal-citation-page__question {
  margin-bottom: 6px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  line-height: var(--ui-font-body-line);
}

.portal-citation-page__snippet {
  margin-bottom: 6px;
  padding: 8px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: 1.7;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

@keyframes citation-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 1024px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .citation-toolbar {
    padding: 8px;
  }

  .citation-toolbar__fields {
    width: 100%;
  }

  .toolbar-field {
    flex: 1 1 100%;
  }

  .toolbar-field :deep(.ant-select) {
    flex: 1;
    width: auto !important;
    min-width: 0;
  }

  .toolbar-range {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .toolbar-actions {
    width: 100%;
    margin-left: 0;
  }

  .cite-panel__head {
    flex-direction: column;
    align-items: flex-start;
    padding: 12px 14px;
  }

  .cite-panel__caption {
    text-align: left;
  }

  .cite-panel__body {
    padding: 14px;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .summary-tile {
    padding: 12px 14px;
  }

  .summary-tile__value {
    font-size: 20px;
  }

  .summary-tile__value--time {
    font-size: var(--ui-font-body);
  }
}

@media (prefers-reduced-motion: reduce) {
  .citation-table-wrap,
  .traffic-chart {
    animation: none;
  }
}
</style>
