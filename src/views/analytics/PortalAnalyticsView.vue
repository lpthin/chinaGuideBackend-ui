<template>
  <div class="portal-analytics-page">
    <PageTitle />
    <!--
      两块口径的说明已搬进引导机器人（SPEC-UI-11 R-5）：首访讲一句，全文留在页头问号里。
      留下的这一条是平台档的前置条件——它挡着读数，属于「不解释就不能读」的那一类，不交给机器人。
    -->
    <p v-if="missingTenant" class="scope-hint">
      访问统计按站点记、站内再按语言分：请先在右上角切到「客户」并选一家，再读。平台档这里不发业务请求。
    </p>

    <a-form layout="inline" class="filter-bar">
      <a-form-item v-if="scopes.multiSite" label="站点">
        <a-select
          v-model:value="siteFilter"
          :options="siteOptions"
          style="width: 220px"
          @change="handleSiteChange"
        />
      </a-form-item>
      <a-form-item v-if="showLocaleFilter" label="语言">
        <a-select
          v-model:value="localeFilter"
          :options="localeOptions"
          :disabled="allSites"
          style="width: 160px"
          @change="handleLocaleChange"
        />
      </a-form-item>
      <a-form-item label="统计区间">
        <a-range-picker v-model:value="dateRange" :allow-clear="false" style="width: 260px" />
      </a-form-item>
      <a-form-item label="Top 页面">
        <a-select v-model:value="topSize" style="width: 110px" :options="TOP_OPTIONS" />
      </a-form-item>
      <a-form-item class="toolbar-fill" />
      <a-form-item class="toolbar-actions">
        <a-button type="primary" :loading="loading" :disabled="loading" @click="loadAll">刷新</a-button>
      </a-form-item>
    </a-form>

    <a-spin :spinning="loading">
      <state-block v-if="loadError" state="error" :detail="loadError" class="block-card" />
      <a-card title="门户人工浏览（埋点）" :bordered="false" class="block-card">
        <template #extra>
          <span class="block-hint">数据来自访客浏览器上报，爬虫不执行脚本，不会计入这里</span>
        </template>
        <a-row :gutter="16">
          <a-col :span="6">
            <a-statistic title="页面浏览量 PV" :value="missingTenant ? '—' : overview.pageviews" />
          </a-col>
          <a-col :span="6">
            <a-statistic :title="uvTitle" :value="missingTenant ? '—' : overview.uniqueVisitors" />
          </a-col>
          <a-col :span="6">
            <a-statistic title="平均停留时长" :value="avgDurationText" />
          </a-col>
          <a-col :span="6">
            <a-statistic title="有时长上报的页面数" :value="missingTenant ? '—' : overview.durationEvents" />
          </a-col>
        </a-row>
        <p v-if="allSites" class="stat-hint">
          PV 与 Top 页面按站相加；UV 是跨站去重后的合计，各站 UV 之和会 ≥ 合计。
        </p>
        <p v-else-if="localeFilter" class="stat-hint">
          分语言 UV 是各自去重，不能相加成总 UV。
        </p>
        <state-block
          v-if="!missingTenant && overview.empty"
          state="empty"
          class="empty-hint"
          :title="`该范围（${scopeText}）在所选区间没有采到埋点数据（不等于 0 次浏览）：请确认门户已被访问，且访客侧埋点脚本已随本次发布上线`"
        />
        <data-table
          v-else-if="!missingTenant"
          class="inner-table"
          :columns="pageColumns"
          :data-source="pages.pages"
          :row-key="pageRowKey"
          size="small"
          :scroll="{ x: 'max-content' }"
        >
          <!-- 第一行中文名、第二行小字原始路径：客户看得懂，运维还能对着日志核对 -->
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'pageName'">
              <div class="page-cell">
                <div class="page-cell__name" :title="pageNameOf(record)">{{ pageNameOf(record) }}</div>
                <div class="page-cell__path" :title="record.pageUrl">{{ record.pageUrl }}</div>
              </div>
            </template>
            <template v-else-if="column.key === 'siteName'">{{ record.siteName || '—' }}</template>
            <template v-else-if="column.key === 'locale'">{{ localeText(record) }}</template>
            <template v-else-if="column.key === 'pageType'">{{ pageTypeLabel(record.pageType) }}</template>
            <template v-else-if="column.key === 'count'">{{ record.count }}</template>
            <template v-else-if="column.key === 'visitors'">{{ record.visitors }}</template>
          </template>
        </data-table>
        <p v-if="!missingTenant && !overview.empty" class="stat-hint">
          页面名取自站点里的页面标题与文章标题；第二行是原始路径，用于和技术核对。
        </p>
      </a-card>

      <a-card title="AI 抓取与爬虫（服务端识别）" :bordered="false" class="block-card">
        <template #extra>
          <span class="block-hint">按站点统计；SEO 文件与门户 API 抓取不受语言筛选影响</span>
        </template>
        <state-block
          v-if="!missingTenant && botSummary.empty"
          state="empty"
          :title="`该范围（${scopeText}）内没有识别到爬虫抓取（SEO 文件、门户接口与页面首包都没有机器人请求）`"
        />
        <a-row v-else-if="!missingTenant" :gutter="16">
          <a-col v-for="slice in botSummary.slices" :key="slice.botCategory" :span="8">
            <a-card size="small" :title="botCategoryLabel(slice.botCategory)" class="slice-card">
              <a-statistic :value="slice.hits" suffix="次" />
              <ul class="top-list">
                <li v-for="item in slice.topPages" :key="item.pageUrl">
                  <span class="top-url">{{ item.pageUrl }}</span>
                  <span class="top-count">{{ item.count }} 次</span>
                </li>
              </ul>
            </a-card>
          </a-col>
        </a-row>
        <p v-if="!missingTenant && botSummary.scope?.localeIgnored" class="stat-hint">
          语言筛选对抓取不生效：{{ botSummary.scope.localeIgnoreReason }}
        </p>
      </a-card>

      <a-card title="按天趋势" :bordered="false" class="block-card">
        <template #extra>
          <span class="block-hint">四条线来自两套采集口径，不做合计；语言筛选只影响人工浏览与页面首包两条线</span>
        </template>
        <div v-show="!missingTenant && !trend.empty" ref="trendRef" class="trend-chart" />
        <state-block
          v-if="!missingTenant && trend.empty"
          class="empty-hint"
          state="empty"
          :title="`该范围（${scopeText}）在所选区间没有任何可绘制的数据`"
        />
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import dayjs, { type Dayjs } from 'dayjs'
import { useAuthStore } from '../../stores/auth'
import DataTable from '../../components/DataTable.vue'
import StateBlock from '../../components/StateBlock.vue'
import { logError } from '../../utils/errorLog'
import { analyticsApi, botCategoryLabel, pageTypeLabel } from '../../api/analytics'
import type {
  AnalyticsBotSummary,
  AnalyticsOverview,
  AnalyticsPageHit,
  AnalyticsPagesResult,
  AnalyticsScope,
  AnalyticsScopes,
  AnalyticsSiteScope,
  AnalyticsTrendResult,
} from '../../api/analytics'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const authStore = useAuthStore()
const robot = useRobotNotices()

const TOP_OPTIONS = [
  { label: '前 10', value: 10 },
  { label: '前 20', value: 20 },
  { label: '前 50', value: 50 },
]

const loading = ref(false)
// 这一页原来只有「弹一下 toast 就把上一轮的数留在屏上」：加一个真的错误态（§9.2-4 三态）
const loadError = ref<string | null>(null)
const dateRange = ref<[Dayjs, Dayjs]>([
  dayjs().subtract(29, 'day'),
  dayjs(),
])
const topSize = ref(10)

const emptyScopes = (): AnalyticsScopes => ({
  sites: [],
  defaultSiteId: null,
  defaultScope: 'all',
  multiSite: false,
  allSitesLabel: '全部站点',
})
const emptyScope = (): AnalyticsScope => ({
  siteId: null, siteName: null, locale: null, allSites: true, siteCount: 0,
  localeApplied: false, localeIgnored: false, localeIgnoreReason: null,
})

const scopes = ref<AnalyticsScopes>(emptyScopes())
/** 0 = 全部站点（多站客户的默认档），>0 = 指定站点 id */
const siteFilter = ref(0)
/** '' = 全部语言；其余是该站启用语言的代码 */
const localeFilter = ref('')

const overview = ref<AnalyticsOverview>({
  tenantId: 0, from: '', to: '', pageviews: 0, uniqueVisitors: 0,
  durationEvents: 0, avgDurationMs: null, empty: true, scope: emptyScope(),
})
const pages = ref<AnalyticsPagesResult>({ from: '', to: '', pages: [], empty: true, scope: emptyScope() })
const botSummary = ref<AnalyticsBotSummary>({ from: '', to: '', slices: [], empty: true, scope: emptyScope() })
const trend = ref<AnalyticsTrendResult>({ from: '', to: '', points: [], empty: true, scope: emptyScope() })

const trendRef = ref<HTMLDivElement>()
let chart: echarts.ECharts | null = null
/** 请求序号：站点/客户切换时丢弃还在路上的旧回包，避免旧范围的数字盖在新范围上 */
let requestSeq = 0

const missingTenant = computed(
  () => authStore.isSuperAdmin && authStore.selectedTenantId === null,
)

const allSites = computed(() => scopes.value.multiSite && siteFilter.value === 0)
const selectedSite = computed<AnalyticsSiteScope | null>(
  () => scopes.value.sites.find((site) => site.id === siteFilter.value) ?? null,
)
const siteCount = computed(() => overview.value.scope?.siteCount ?? scopes.value.sites.length)

const siteOptions = computed(() => [
  { label: scopes.value.allSitesLabel || '全部站点', value: 0 },
  ...scopes.value.sites.map((site) => ({
    label: site.primary ? `${site.name}（主站）` : site.name,
    value: site.id,
  })),
])

const showLocaleFilter = computed(() => {
  if (allSites.value) {
    return scopes.value.sites.some((site) => site.locales.length > 1)
  }
  return (selectedSite.value?.locales.length ?? 0) > 1
})
const localeOptions = computed(() => {
  if (!selectedSite.value) return [{ label: '全部语言', value: '' }]
  return [
    { label: '全部语言', value: '' },
    ...selectedSite.value.locales.map((option) => ({ label: option.label, value: option.code })),
  ]
})

const scopeText = computed(() => {
  if (missingTenant.value) return '未选择客户'
  if (allSites.value) {
    return scopes.value.allSitesLabel || `全部站点（合计 ${scopes.value.sites.length} 个站）`
  }
  const siteName = selectedSite.value?.name || '当前站点'
  return localeFilter.value ? `${siteName} · ${localeLabel(localeFilter.value)}` : siteName
})

const uvTitle = computed(() => {
  if (allSites.value) return `独立访客 UV（合计 ${siteCount.value} 个站，跨站已去重）`
  if (localeFilter.value) return '独立访客 UV（该语言各自去重，不可相加）'
  return '独立访客 UV（按天去重）'
})

const pageColumns = computed(() => {
  const columns: any[] = [{ title: '页面', key: 'pageName', width: 340 }]
  if (allSites.value) {
    columns.push({ title: '站点', key: 'siteName', width: 180 })
  }
  if (allSites.value || showLocaleFilter.value) {
    columns.push({ title: '语言', key: 'locale', width: 110 })
  }
  columns.push(
    { title: '类型', key: 'pageType', width: 120 },
    { title: '浏览量', key: 'count', width: 100 },
    { title: '独立访客', key: 'visitors', width: 110 },
  )
  return columns
})

/** 页面列第一行：后端按站点页面/文章标题翻译好的中文名；查不到时退回类型中文名，不编 */
function pageNameOf(record: AnalyticsPageHit): string {
  return record.pageName || pageTypeLabel(record.pageType)
}

function pageRowKey(record: AnalyticsPageHit): string {
  return `${record.siteId ?? 'none'}-${record.locale ?? 'none'}-${record.pageUrl}`
}

function canonicalLocale(code: string): string {
  const value = code.trim().toLowerCase().replace(/_/g, '-')
  if (value.startsWith('zh')) return 'zh-cn'
  if (value.startsWith('en')) return 'en'
  return value
}

function localeLabel(code: string): string {
  const option = selectedSite.value?.locales.find(
    (item) => canonicalLocale(item.code) === canonicalLocale(code),
  )
  return option?.label || code
}

function localeText(record: AnalyticsPageHit): string {
  if (!record.locale) return '—'
  const site = scopes.value.sites.find((item) => item.id === record.siteId)
  const option = site?.locales.find(
    (item) => canonicalLocale(item.code) === canonicalLocale(record.locale as string),
  )
  return option?.label || record.locale
}

const rangeParams = computed(() => ({
  tenantId: authStore.selectedTenantId ?? undefined,
  siteId: siteFilter.value > 0 ? siteFilter.value : undefined,
  locale: localeFilter.value || undefined,
  from: dateRange.value[0]?.format('YYYY-MM-DD'),
  to: dateRange.value[1]?.format('YYYY-MM-DD'),
}))

const avgDurationText = computed(() => {
  if (missingTenant.value) return '—'
  const value = overview.value.avgDurationMs
  if (!value) return '暂无时长上报'
  const seconds = Math.round(value / 1000)
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
})

function resetData(): void {
  overview.value = { ...overview.value, pageviews: 0, uniqueVisitors: 0, durationEvents: 0, avgDurationMs: null, empty: true, scope: emptyScope() }
  pages.value = { from: '', to: '', pages: [], empty: true, scope: emptyScope() }
  botSummary.value = { from: '', to: '', slices: [], empty: true, scope: emptyScope() }
  trend.value = { from: '', to: '', points: [], empty: true, scope: emptyScope() }
}

/** 默认档由后端给：多站 all，单站该站；语言一律清空，不持久化 */
function applyDefaultScope(result: AnalyticsScopes): void {
  localeFilter.value = ''
  if (result.multiSite) {
    siteFilter.value = 0
    return
  }
  const id = result.defaultSiteId ?? result.sites[0]?.id ?? 0
  siteFilter.value = id
}

async function loadScopes(): Promise<boolean> {
  if (missingTenant.value) return false
  try {
    const result = await analyticsApi.scopes({ tenantId: authStore.selectedTenantId ?? undefined })
    scopes.value = result
    applyDefaultScope(result)
    return true
  } catch (error: any) {
    loadError.value = error?.message || '统计范围加载失败'
    logError('portal-analytics-scopes', error)
    return false
  }
}

async function loadAll(): Promise<void> {
  if (missingTenant.value) {
    loading.value = false
    return
  }
  const seq = ++requestSeq
  loading.value = true
  loadError.value = null
  try {
    const [overviewResult, pagesResult, botResult, trendResult] = await Promise.all([
      analyticsApi.overview(rangeParams.value),
      analyticsApi.pages({ ...rangeParams.value, limit: topSize.value }),
      analyticsApi.bot({ ...rangeParams.value, top: 5 }),
      analyticsApi.trend(rangeParams.value),
    ])
    if (seq !== requestSeq) return
    overview.value = overviewResult
    pages.value = pagesResult
    botSummary.value = botResult
    trend.value = trendResult
    await nextTick()
    renderTrend()
  } catch (error: any) {
    if (seq !== requestSeq) return
    loadError.value = `${error?.message || '门户访问统计加载失败'}（范围：${scopeText.value}）`
    logError('portal-analytics-load', error)
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

/** 只换语言时刷新人工浏览三条线；抓取卡不跟语言，不重取 */
async function loadHuman(): Promise<void> {
  if (missingTenant.value) return
  const seq = ++requestSeq
  loading.value = true
  loadError.value = null
  try {
    const [overviewResult, pagesResult, trendResult] = await Promise.all([
      analyticsApi.overview(rangeParams.value),
      analyticsApi.pages({ ...rangeParams.value, limit: topSize.value }),
      analyticsApi.trend(rangeParams.value),
    ])
    if (seq !== requestSeq) return
    overview.value = overviewResult
    pages.value = pagesResult
    trend.value = trendResult
    await nextTick()
    renderTrend()
  } catch (error: any) {
    if (seq !== requestSeq) return
    loadError.value = `${error?.message || '门户访问统计加载失败'}（范围：${scopeText.value}）`
    logError('portal-analytics-load', error)
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function handleSiteChange(): void {
  localeFilter.value = ''
  loadAll()
}

function handleLocaleChange(): void {
  loadHuman()
}

function renderTrend(): void {
  if (trend.value.empty || !trendRef.value) return
  if (!chart) {
    chart = echarts.init(trendRef.value)
  }
  const dates = trend.value.points.map((point) => point.date)
  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['人工浏览 PV', '独立访客', '服务端抓取', '其中 AI 抓取'] },
    grid: { left: 45, right: 20, top: 40, bottom: 30 },
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      { name: '人工浏览 PV', type: 'line', smooth: true, data: trend.value.points.map((p) => p.pageviews) },
      { name: '独立访客', type: 'line', smooth: true, data: trend.value.points.map((p) => p.uniqueVisitors) },
      { name: '服务端抓取', type: 'line', smooth: true, data: trend.value.points.map((p) => p.botHits) },
      {
        name: '其中 AI 抓取',
        type: 'line',
        smooth: true,
        lineStyle: { type: 'dashed' },
        data: trend.value.points.map((p) => p.aiCrawlerHits),
      },
    ],
  })
}

function handleResize(): void {
  chart?.resize()
}

async function bootstrap(): Promise<void> {
  if (missingTenant.value) {
    resetData()
    return
  }
  const ready = await loadScopes()
  if (!ready) return
  await loadAll()
}

onMounted(() => {
  // 口径卡与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['analytics.scope']
  robot.announce(
    { key: 'analytics.scope', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true },
  )
  bootstrap()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  chart = null
})

watch(dateRange, () => loadAll())
watch(topSize, () => loadHuman())
watch(() => authStore.selectedTenantId, async () => {
  requestSeq++
  scopes.value = emptyScopes()
  siteFilter.value = 0
  localeFilter.value = ''
  loadError.value = null
  resetData()
  await bootstrap()
})
</script>

<style scoped>
.portal-analytics-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.filter-bar {
  row-gap: 12px;
}

.toolbar-fill {
  flex: 1;
}

.toolbar-actions {
  margin-right: 0;
}

.block-card {
  margin-bottom: 16px;
}

/* 平台档的前置条件：一行小字，不占一张告警条的版面 */
.scope-hint {
  margin: 0 0 12px;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary, rgba(0, 0, 0, 0.55));
}

.block-hint {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.stat-hint {
  margin: 12px 0 0;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.inner-table {
  margin-top: 16px;
}

.empty-hint {
  margin-top: 16px;
}

.slice-card {
  margin-bottom: 16px;
}

.top-list {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.top-list li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--admin-font-size-caption);
  line-height: 22px;
}

.top-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--admin-text-secondary);
}

.top-count {
  flex: none;
  color: var(--admin-text-muted);
}

/* Top 页面两行：中文名在上、原始路径在下（路径不删，用来对着日志核对） */
.page-cell {
  display: flex;
  flex-direction: column;
  max-width: 340px;
}

.page-cell__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--admin-text-primary);
}

.page-cell__path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--admin-font-size-caption);
  line-height: 1.5;
  color: var(--admin-text-muted);
}

.trend-chart {
  height: 280px;
}
</style>
