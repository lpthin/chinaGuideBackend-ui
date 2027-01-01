<template>
  <div class="portal-analytics-page">
    <PageTitle :summary="pageSummary">
      <template #extra>
        <div v-if="activeView === 'visits'" class="header-tools">
          <span class="updated-at">{{ lastUpdatedText }}</span>
          <a-select
            v-if="scopes.multiSite"
            v-model:value="siteFilter"
            :options="siteOptions"
            class="header-select site-select"
            aria-label="统计站点"
            @change="handleSiteChange"
          />
          <a-select
            v-if="showLocaleFilter"
            v-model:value="localeFilter"
            :options="localeOptions"
            :disabled="allSites"
            class="header-select locale-select"
            aria-label="统计语言"
            @change="handleLocaleChange"
          />
          <a-range-picker v-model:value="dateRange" :allow-clear="false" class="range-picker" />
          <button
            type="button"
            class="glass-control refresh-control"
            :disabled="loading"
            aria-label="刷新数据"
            @click="retryLoad"
          >
            <ReloadOutlined :spin="loading" />
            刷新
          </button>
        </div>
      </template>
    </PageTitle>

    <!-- 2026-12-26：「引用与来源」并入本页，原独立菜单退场；顶部切两套口径，旧地址 redirect 到 citations -->
    <div class="view-switch-row">
      <UiSegmented v-model="activeView" :options="viewOptions" size="md" aria-label="统计口径" />
    </div>

    <div v-show="activeView === 'visits'" class="analytics-content">
      <!-- 平台档的前置条件：挡着读数，留在屏上；口径全文在页头问号（ROBOT_PAGE_CARDS） -->
      <p v-if="missingTenant" class="scope-banner">
        <span class="scope-banner__dot"></span>
        经营大盘按站点记、站内再按语言分：请先在右上角切到「客户」并选一家，再读。平台档这里不发业务请求。
      </p>
      <div v-else class="scope-bar">
        <div class="scope-bar__main">
          <span class="scope-bar__dot"></span>
          <span class="scope-bar__label">统计范围</span>
          <span class="scope-bar__value">{{ scopeText }}</span>
        </div>
        <span v-if="allSites" class="scope-bar__note">PV 与 Top 页面按站相加；UV 是跨站去重后的合计</span>
        <span v-else-if="localeFilter" class="scope-bar__note">分语言 UV 各自去重，不能相加</span>
      </div>

      <a-spin :spinning="loading && loaded">
        <state-block v-if="loadError" state="error" :detail="loadError" class="block-card">
          <a-button size="small" :loading="loading" :disabled="loading" @click="retryLoad">重试</a-button>
        </state-block>

        <!-- 核心指标：首屏读数未到先摆骨架，别把默认 0 摆成结果 -->
        <div v-if="initialLoading" class="kpi-grid" aria-hidden="true">
          <div v-for="n in 4" :key="n" class="kpi-card kpi-card--skeleton">
            <i class="sk-line sk-line--title"></i>
            <i class="sk-line sk-line--value"></i>
          </div>
        </div>
        <div v-else class="kpi-grid">
          <div class="kpi-card">
            <a-statistic title="页面浏览量 PV" :value="showDash ? '—' : overview.pageviews" />
          </div>
          <div class="kpi-card">
            <a-statistic :title="uvTitle" :value="showDash ? '—' : overview.uniqueVisitors" />
          </div>
          <div class="kpi-card">
            <a-statistic title="平均停留时长" :value="avgDurationText" />
          </div>
          <div class="kpi-card">
            <a-statistic title="有时长上报的页面数" :value="showDash ? '—' : overview.durationEvents" />
          </div>
        </div>

        <state-block
          v-if="!missingTenant && loaded && !loading && !loadError && overview.empty"
          state="empty"
          class="empty-hint"
          :title="`该范围（${scopeText}）在所选区间暂无埋点上报：请确认门户已被访问，且埋点脚本已随本次发布上线`"
        />

        <!-- 主区两列：左侧趋势图（2fr），右侧栏目分布 Top 5 分解列表（1fr） -->
        <div class="dash-grid">
          <UiCard class="panel-card trend-card" padding="md">
            <template #header>
              <div class="panel-title">
                <h3 class="panel-title__text">按天趋势</h3>
                <span
                  class="info-dot"
                  title="数据来自访客浏览器上报，爬虫不执行脚本，不会计入人工浏览；四条线来自两套采集口径，不做合计"
                >?</span>
              </div>
              <span class="card-sub">人工浏览与服务端抓取分线展示</span>
            </template>
            <div v-if="initialLoading" class="chart-skeleton" aria-hidden="true">
              <i v-for="n in 6" :key="n"></i>
            </div>
            <template v-else>
              <div v-show="!missingTenant && !trend.empty" ref="trendRef" class="trend-chart" />
              <div v-if="missingTenant" class="chart-placeholder">选择客户后查看按天趋势</div>
              <state-block
                v-else-if="loaded && !loading && !loadError && trend.empty"
                state="empty"
                class="empty-hint"
                :title="`该范围（${scopeText}）在所选区间没有可绘制的数据`"
              />
              <div v-else-if="!loaded && !loading" class="chart-placeholder">暂未读到趋势数据</div>
            </template>
          </UiCard>

          <UiCard class="panel-card rank-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title__text">栏目分布 Top 5</h3>
                <p class="card-sub">按已挂栏目的文章统计</p>
              </div>
            </template>
            <div v-if="initialLoading" class="rank-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <p v-else-if="missingTenant" class="rank-placeholder">选择客户后查看栏目分布</p>
            <p v-else-if="categoryError" class="rank-placeholder">{{ categoryError }}</p>
            <div v-else-if="categoryLoading && !categoryData.length" class="rank-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <p v-else-if="loadError && !loaded" class="rank-placeholder">暂未读到栏目分布</p>
            <p v-else-if="!categoryData.length" class="rank-placeholder">这一家还没有发布过带栏目的文章</p>
            <ul v-else class="rank-list">
              <li v-for="(item, index) in topCategories" :key="item.name" class="rank-item">
                <span class="rank-index" :class="{ 'rank-index--top': index < 3 }">{{ index + 1 }}</span>
                <div class="rank-body">
                  <div class="rank-line">
                    <span class="rank-name" :title="item.name">{{ item.name }}</span>
                    <span class="rank-count">{{ item.value }}</span>
                  </div>
                  <div class="rank-bar">
                    <i :style="{ width: categoryShare(item.value), background: item.color }"></i>
                  </div>
                </div>
              </li>
            </ul>
          </UiCard>
        </div>

        <!-- 明细：热门页面、栏目分布与 AI 抓取收进同一张卡，用页签切换 -->
        <UiCard class="panel-card detail-card" padding="md">
          <template #header>
            <div class="panel-head detail-head">
              <div class="tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activePanel === 'pages'"
                  :class="['tab', { active: activePanel === 'pages' }]"
                  @click="activePanel = 'pages'"
                >
                  热门页面
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activePanel === 'categories'"
                  :class="['tab', { active: activePanel === 'categories' }]"
                  @click="activePanel = 'categories'"
                >
                  栏目分布
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activePanel === 'bots'"
                  :class="['tab', { active: activePanel === 'bots' }]"
                  @click="activePanel = 'bots'"
                >
                  AI 抓取与爬虫
                </button>
              </div>
              <div v-if="activePanel === 'pages'" class="panel-tools">
                <span class="tool-label">显示</span>
                <a-select v-model:value="topSize" class="top-select" :options="TOP_OPTIONS" />
              </div>
              <span v-else-if="activePanel === 'categories'" class="card-sub">按已挂栏目的文章统计</span>
              <span v-else class="card-sub">SEO 文件与门户接口抓取不受语言筛选影响</span>
            </div>
          </template>

          <div v-show="activePanel === 'pages'" class="tab-pane">
            <div v-if="initialLoading" class="detail-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <data-table
              v-else-if="!missingTenant && loaded && !overview.empty"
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
          </div>

          <div v-show="activePanel === 'categories'" class="tab-pane">
            <div v-if="initialLoading" class="detail-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <div v-else-if="missingTenant" class="chart-placeholder">选择客户后查看栏目分布</div>
            <state-block v-else-if="categoryError" state="error" :detail="categoryError" />
            <div v-else-if="categoryLoading && !categoryData.length" class="detail-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <div v-else-if="!categoryData.length" class="chart-placeholder">这一家还没有发布过带栏目的文章</div>
            <div v-else class="category-body">
              <div class="pie-chart" :style="{ background: pieGradient }">
                <div class="pie-center">
                  <div class="pie-total">{{ categoryTotal }}</div>
                  <div class="pie-label">已挂栏目的文章</div>
                </div>
              </div>
              <div class="pie-legend">
                <div v-for="item in categoryData" :key="item.name" class="legend-item">
                  <span class="legend-color" :style="{ background: item.color }"></span>
                  <span class="legend-name">{{ item.name }}</span>
                  <span class="legend-value">{{ item.value }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-show="activePanel === 'bots'" class="tab-pane">
            <div v-if="initialLoading" class="detail-skeleton" aria-hidden="true">
              <i v-for="n in 5" :key="n"></i>
            </div>
            <state-block
              v-else-if="!missingTenant && loaded && !loading && !loadError && botSummary.empty"
              state="empty"
              :title="`该范围（${scopeText}）内没有识别到爬虫抓取`"
            />
            <div v-else-if="!missingTenant && loaded" class="bot-grid">
              <div v-for="slice in botSummary.slices" :key="slice.botCategory" class="bot-slice">
                <div class="bot-slice-head">
                  <span class="bot-name">{{ botCategoryLabel(slice.botCategory) }}</span>
                  <b class="bot-hits">{{ slice.hits }}<em>次</em></b>
                </div>
                <ul class="top-list">
                  <li v-for="item in slice.topPages" :key="item.pageUrl">
                    <span class="top-url">{{ item.pageUrl }}</span>
                    <span class="top-count">{{ item.count }} 次</span>
                  </li>
                </ul>
              </div>
            </div>
            <p v-if="!missingTenant && loaded && botSummary.scope?.localeIgnored" class="stat-hint">
              语言筛选对抓取不生效：{{ botSummary.scope.localeIgnoreReason }}
            </p>
          </div>
        </UiCard>
      </a-spin>
    </div>

    <div v-if="activeView === 'citations'" class="analytics-content">
      <PortalCitationView embedded />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import dayjs, { type Dayjs } from 'dayjs'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { useAuthStore } from '../../stores/auth'
import { operationApi } from '../../api/operation'
import type { CategoryDistributionItem } from '../../types/operation'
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
import PortalCitationView from './PortalCitationView.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { UiCard, UiSegmented } from '../../components/ui'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const robot = useRobotNotices()

/** 顶部口径：访问与抓取（原经营大盘）/ 引用与来源（原独立页，2026-12-26 并入） */
const activeView = ref<'visits' | 'citations'>(
  route.query.tab === 'citations' ? 'citations' : 'visits',
)
const viewOptions = [
  { label: '访问与抓取', value: 'visits' },
  { label: '引用与来源', value: 'citations' },
]
const pageSummary = computed(() =>
  activeView.value === 'citations' ? '流量来源与 AI 引用明细' : '门户访问与抓取情况',
)

const TOP_OPTIONS = [
  { label: '前 10', value: 10 },
  { label: '前 20', value: 20 },
  { label: '前 50', value: 50 },
]

const loading = ref(false)
/** 当前客户的首屏数据是否已经成功读到过；没读到前摆骨架屏，不把默认的 0 / 空态当成结果 */
const loaded = ref(false)
/** 统计范围是否已读到：区分「范围本身还没回来」与「站点名就是当前站点」 */
const scopesReady = ref(false)
/** 最近一次成功读到数据的时间，只在右上角做「最近更新」提示 */
const lastUpdatedAt = ref<Dayjs | null>(null)
const lastUpdatedText = computed(() =>
  lastUpdatedAt.value ? `最近更新 ${lastUpdatedAt.value.format('MM-DD HH:mm')}` : '最近更新 —',
)
// 这一页原来只有「弹一下 toast 就把上一轮的数留在屏上」：加一个真的错误态（§9.2-4 三态）
const loadError = ref<string | null>(null)
const dateRange = ref<[Dayjs, Dayjs]>([
  dayjs().subtract(29, 'day'),
  dayjs(),
])
const topSize = ref(10)
/** 明细区页签：热门页面 / 栏目分布 / AI 抓取与爬虫，合并成一张卡 */
const activePanel = ref<'pages' | 'categories' | 'bots'>('pages')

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
let chart: ECharts | null = null
/** 请求序号：站点/客户切换时丢弃还在路上的旧回包，避免旧范围的数字盖在新范围上 */
let requestSeq = 0

/** 栏目分布：按客户/站点/日期取已挂栏目的文章数，失败不清空其它卡片 */
const categoryLoading = ref(false)
const categoryError = ref<string | null>(null)
const categoryData = ref<{ name: string; value: number; color: string }[]>([])
let categorySeq = 0
const chartColors = [
  '#1890ff', '#52c41a', '#faad14', '#722ed1',
  '#eb2f96', '#13c2c2', '#fa8c16', '#2f54eb',
]

const categoryTotal = computed(() => categoryData.value.reduce((sum, item) => sum + item.value, 0))
const pieGradient = computed(() => {
  const total = categoryTotal.value
  if (total <= 0) return ''
  let passed = 0
  const stops = categoryData.value.map((item) => {
    const from = (passed / total) * 360
    passed += item.value
    const to = (passed / total) * 360
    return `${item.color} ${from}deg ${to}deg`
  })
  return `conic-gradient(${stops.join(', ')})`
})
/** 右侧分解列表只取前 5 名，完整分布在下方明细卡的「栏目分布」页签 */
const topCategories = computed(() => categoryData.value.slice(0, 5))
function categoryShare(value: number): string {
  const total = categoryTotal.value
  if (total <= 0) return '0%'
  return `${Math.max(2, Math.round((value / total) * 100))}%`
}

const missingTenant = computed(
  () => authStore.isSuperAdmin && authStore.selectedTenantId === null,
)
/** 首屏还没读到数据：骨架屏占位，禁止先闪一屏「0 / 暂无埋点上报」 */
const initialLoading = computed(() => !missingTenant.value && !loaded.value && loading.value)
/** 没有可念的数时摆横杠：平台档、首屏未完成、首屏失败都一样，0 只在真有 0 时出现 */
const showDash = computed(() => missingTenant.value || !loaded.value)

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
  if (!scopesReady.value) return '读取统计范围…'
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
  if (showDash.value) return '—'
  const value = overview.value.avgDurationMs
  if (!value) return '暂无时长上报'
  const seconds = Math.round(value / 1000)
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
})

function resetData(): void {
  loaded.value = false
  scopesReady.value = false
  lastUpdatedAt.value = null
  categorySeq++
  categoryData.value = []
  categoryError.value = null
  categoryLoading.value = false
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

async function loadScopes(seq: number): Promise<boolean> {
  if (missingTenant.value) return false
  try {
    const result = await analyticsApi.scopes({ tenantId: authStore.selectedTenantId ?? undefined })
    if (seq !== requestSeq) return false
    scopes.value = result
    applyDefaultScope(result)
    return true
  } catch (error: any) {
    if (seq !== requestSeq) return false
    loadError.value = error?.message || '统计范围加载失败'
    logError('portal-analytics-scopes', error)
    return false
  }
}

async function loadCategory(): Promise<void> {
  const seq = ++categorySeq
  const tenantId = authStore.selectedTenantId
  categoryError.value = null
  if (missingTenant.value || !tenantId) {
    categoryData.value = []
    categoryLoading.value = false
    return
  }
  categoryLoading.value = true
  try {
    // 栏目分布看的是「已挂栏目的文章」这一内容存量，不随访问日期区间变化；只按客户与站点过滤
    const res = await operationApi.getCategoryDistribution(
      tenantId,
      undefined,
      undefined,
      siteFilter.value > 0 ? siteFilter.value : undefined,
    )
    if (seq !== categorySeq) return
    categoryData.value = (res || []).map((item: CategoryDistributionItem, index: number) => ({
      name: item.categoryName,
      value: item.count,
      color: chartColors[index % chartColors.length],
    }))
  } catch (error: any) {
    if (seq !== categorySeq) return
    categoryData.value = []
    categoryError.value = error?.message || '栏目分布加载失败'
    logError('portal-analytics-category', error)
  } finally {
    if (seq === categorySeq) categoryLoading.value = false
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
  void loadCategory()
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
    loaded.value = true
    lastUpdatedAt.value = dayjs()
    await nextTick()
    renderTrend()
  } catch (error: any) {
    if (seq !== requestSeq) return
    loadError.value = `${error?.message || '经营大盘加载失败'}（范围：${scopeText.value}）`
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
    loaded.value = true
    lastUpdatedAt.value = dayjs()
    await nextTick()
    renderTrend()
  } catch (error: any) {
    if (seq !== requestSeq) return
    loadError.value = `${error?.message || '经营大盘加载失败'}（范围：${scopeText.value}）`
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

async function renderTrend(): Promise<void> {
  if (trend.value.empty || !trendRef.value) return
  const echarts = await loadECharts()
  if (trend.value.empty || !trendRef.value) return
  if (!chart) {
    chart = echarts.init(trendRef.value)
  }
  const dates = trend.value.points.map((point) => point.date)
  chart.setOption({
    tooltip: { trigger: 'axis' },
    // 图例放顶部，避免压住底部日期轴或被卡片裁切
    legend: {
      data: ['人工浏览 PV', '独立访客', '服务端抓取', '其中 AI 抓取'],
      top: 0,
      left: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16,
    },
    grid: { left: 8, right: 16, top: 40, bottom: 4, containLabel: true },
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
    loading.value = false
    return
  }
  // 从挂载起就算加载中：等统计范围这一步也要盖住，不能先露一屏默认空态
  const seq = ++requestSeq
  loading.value = true
  loadError.value = null
  scopesReady.value = false
  const ready = await loadScopes(seq)
  if (seq !== requestSeq) return
  if (!ready) {
    loading.value = false
    return
  }
  scopesReady.value = true
  await loadAll()
}

function retryLoad(): void {
  if (scopesReady.value) {
    void loadAll()
  } else {
    void bootstrap()
  }
}

/** 把当前口径写回地址栏，刷新/分享后还停在同一页签；siteId 等其它参数原样保留 */
function syncViewQuery(view: 'visits' | 'citations'): void {
  if (view === 'citations') {
    if (route.query.tab === 'citations') return
    router.replace({ query: { ...route.query, tab: 'citations' } })
    return
  }
  if (route.query.tab === undefined) return
  const rest = { ...route.query }
  delete rest.tab
  router.replace({ query: rest })
}

watch(activeView, async (next) => {
  syncViewQuery(next)
  if (next === 'citations') return
  // 从引用页签切回访问口径：之前没拉过就补拉；拉过则把图表按当前容器宽度重画
  if (!loaded.value && !loading.value) {
    await bootstrap()
    return
  }
  await nextTick()
  if (chart) {
    chart.resize()
    renderTrend()
  } else {
    renderTrend()
  }
})

// 地址栏 query 被外部改（旧地址 redirect、通知链接）时，页签跟着切
watch(() => route.query.tab, (tab) => {
  const next = tab === 'citations' ? 'citations' : 'visits'
  if (next !== activeView.value) activeView.value = next
})

onMounted(() => {
  // 口径卡与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['analytics.scope']
  robot.announce(
    { key: 'analytics.scope', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true },
  )
  // 引用页签自带取数，访问口径留到切回来时再拉
  if (activeView.value === 'visits') bootstrap()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  chart = null
})

watch(dateRange, () => {
  if (activeView.value === 'visits') loadAll()
})
watch(topSize, () => {
  if (activeView.value === 'visits') loadHuman()
})
watch(() => authStore.selectedTenantId, async () => {
  requestSeq++
  loading.value = false
  scopes.value = emptyScopes()
  siteFilter.value = 0
  localeFilter.value = ''
  loadError.value = null
  resetData()
  if (activeView.value === 'visits') await bootstrap()
})
</script>

<style lang="less" scoped>
.portal-analytics-page {
  min-height: 100%;
  background: transparent;
}

/* 顶栏右侧：站点 / 语言 / 区间 / 刷新，玻璃控件收成一行小工具 */
.header-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;

  :deep(.header-select) {
    width: 168px;
  }

  :deep(.header-select .ant-select-selector) {
    height: var(--ui-control-height-sm) !important;
    padding: 0 24px 0 10px !important;
    border-radius: var(--ui-radius-btn) !important;
    border-color: var(--ui-glass-border) !important;
    background: var(--ui-glass-nav-bg) !important;
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    font-size: var(--ui-font-caption);
    color: var(--ui-label);
  }

  :deep(.header-select .ant-select-selection-item) {
    line-height: 26px !important;
    font-size: var(--ui-font-caption);
    color: var(--ui-label);
  }

  :deep(.header-select .ant-select-arrow) {
    color: var(--ui-label-3);
  }

  :deep(.range-picker) {
    width: 232px;
    height: var(--ui-control-height-sm);
    padding: 0 8px;
    border-radius: var(--ui-radius-btn);
    border-color: var(--ui-glass-border);
    background: var(--ui-glass-nav-bg);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    font-size: var(--ui-font-caption);
  }

  :deep(.range-picker .ant-picker-input > input) {
    font-size: var(--ui-font-caption);
    color: var(--ui-label);
  }

  :deep(.range-picker .ant-picker-separator),
  :deep(.range-picker .ant-picker-suffix) {
    color: var(--ui-label-3);
  }
}

.updated-at {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 玻璃控件：只用于工具栏 / 浮层触发器，不用于内容卡片 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

/* 顶部口径切换：访问与抓取 / 引用与来源 */
.view-switch-row {
  margin: 0 0 var(--ui-gap);
}

.analytics-content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  margin: 0;
  padding: 0 0 var(--ui-gap);
}

/* 统计范围：一条轻量玻璃工具条，范围在左、口径提醒在右 */
.scope-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 16px;
  padding: 8px 12px;
  border: 1px solid var(--ui-glass-border);
  border-radius: 12px;
  background: var(--ui-glass-nav-bg);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.scope-bar__main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.scope-bar__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--ui-accent);
}

.scope-bar__label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
  white-space: nowrap;
}

.scope-bar__value {
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scope-bar__note {
  font-size: var(--ui-font-micro);
  color: var(--ui-label-2);
}

/* 平台档的前置条件：挡着读数，单独一条提示条 */
.scope-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 14px;
  border: 1px solid color-mix(in srgb, var(--ui-accent) 18%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--ui-accent) 5%, var(--ui-surface));
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.scope-banner__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--ui-accent);
}

.block-card {
  margin-bottom: 12px;
}

/* 核心指标：四张等宽纯白卡 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.kpi-card {
  position: relative;
  padding: 14px 16px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-card);
  overflow: hidden;

  :deep(.ant-statistic-title) {
    margin-bottom: 6px;
    font-size: var(--ui-font-micro);
    line-height: 1.35;
    color: var(--ui-label-2);
  }

  :deep(.ant-statistic-content) {
    font-family: var(--ui-font-family);
    font-size: 24px;
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.025em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

.empty-hint {
  margin-top: var(--ui-gap);
}

/* 主区两列：左趋势 2fr，右栏目分布 Top 5 1fr */
.dash-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.panel-card {
  min-width: 0;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  width: 100%;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.panel-title-group {
  min-width: 0;
}

.panel-title__text {
  margin: 0;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  color: var(--ui-label);
}

/* 口径提示收在一个小问号里，点开看，不摊在卡面上 */
.info-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  border: 1px solid var(--ui-hairline);
  border-radius: 50%;
  font-size: 10px;
  line-height: 1;
  color: var(--ui-label-3);
  cursor: help;
  user-select: none;

  &:hover {
    color: var(--ui-label);
    border-color: var(--ui-separator);
  }
}

.card-sub {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.trend-card {
  :deep(.ui-card__header) {
    align-items: center;
  }

  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
}

.trend-chart {
  flex: 1;
  height: 300px;
}

.chart-placeholder {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  height: 220px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

/* 右侧：栏目分布 Top 5 分解列表 */
.rank-card {
  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
}

.rank-placeholder {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  color: var(--ui-label-3);
  text-align: center;
}

.rank-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 2px 0 0;
  list-style: none;
}

.rank-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.rank-index {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  color: var(--ui-label-2);
  font-variant-numeric: tabular-nums;

  &--top {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }
}

.rank-body {
  flex: 1;
  min-width: 0;
}

.rank-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.rank-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  color: var(--ui-label);
}

.rank-count {
  flex: none;
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

.rank-bar {
  margin-top: 5px;
  height: 5px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill);
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: inherit;
  }
}

/* 明细页签：分段控件样式 */
.tabs {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-fill);
}

.tab {
  height: 26px;
  padding: 0 12px;
  border: none;
  border-radius: var(--ui-radius-sm);
  background: transparent;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease, color var(--ui-dur-fast) ease;

  &:hover {
    color: var(--ui-label);
  }

  &.active {
    font-weight: 600;
    color: var(--ui-accent-text);
    background: var(--ui-surface);
    box-shadow: 0 1px 2px rgba(31, 64, 120, 0.14), 0 2px 6px rgba(31, 64, 120, 0.07);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.panel-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tool-label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
  white-space: nowrap;
}

:deep(.top-select) {
  width: 100px;
}

:deep(.top-select .ant-select-selector) {
  height: var(--ui-control-height-sm) !important;
  border-radius: var(--ui-radius-btn) !important;
  border-color: var(--ui-control-border) !important;
  background: var(--ui-control-bg) !important;
  font-size: var(--ui-font-caption);
}

:deep(.top-select .ant-select-selection-item) {
  line-height: 26px !important;
  font-size: var(--ui-font-caption);
  color: var(--ui-label);
}

.stat-hint {
  margin: 10px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.tab-pane {
  padding-top: 8px;
}

.inner-table {
  margin-top: 2px;
}

/* 栏目分布：沿用原运营总览的饼图 */
.category-body {
  display: flex;
  align-items: center;
  gap: 32px;
  padding: 18px 8px 14px;
  min-height: 220px;
}

.pie-chart {
  width: 156px;
  height: 156px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--ui-fill);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;

  &::before {
    content: '';
    position: absolute;
    width: 104px;
    height: 104px;
    background: var(--ui-surface);
    border-radius: 50%;
  }
}

.pie-center {
  position: relative;
  z-index: 1;
  text-align: center;
}

.pie-total {
  font-family: var(--ui-font-family);
  font-size: 28px;
  font-weight: var(--ui-font-metric-weight);
  line-height: 1.15;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

.pie-label {
  margin-top: 2px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.pie-legend {
  flex: 1;
  min-width: 0;
  max-width: 420px;
}

.legend-item {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
  font-size: var(--ui-font-body);

  &:last-child {
    margin-bottom: 0;
  }
}

.legend-color {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 10px;
  flex: none;
}

.legend-name {
  flex: 1;
  color: var(--ui-label-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-value {
  font-weight: 600;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

/* AI 抓取与爬虫：三列卡片，数字优先 */
.bot-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
  padding-top: 4px;
}

.bot-slice {
  padding: 14px 16px;
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
  background: var(--ui-surface-subtle);
}

.bot-slice-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.bot-name {
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label-2);
}

.bot-hits {
  font-family: var(--ui-font-family);
  font-size: 22px;
  font-weight: var(--ui-font-metric-weight);
  line-height: 1.2;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;

  em {
    margin-left: 2px;
    font-style: normal;
    font-size: var(--ui-font-micro);
    font-weight: 400;
    color: var(--ui-label-3);
  }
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
  font-size: var(--ui-font-caption);
  line-height: 24px;
}

.top-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-label-2);
}

.top-count {
  flex: none;
  color: var(--ui-label-3);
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
  color: var(--ui-label);
}

.page-cell__path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  color: var(--ui-label-3);
}

/* 首屏骨架：数据没到之前摆形状，不摆一屏假的 0 与空态 */
.kpi-card--skeleton {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  min-height: 86px;
}

.sk-line,
.chart-skeleton i,
.detail-skeleton i,
.rank-skeleton i {
  display: block;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--ui-label) 5%, transparent) 25%,
    color-mix(in srgb, var(--ui-label) 11%, transparent) 37%,
    color-mix(in srgb, var(--ui-label) 5%, transparent) 63%
  );
  background-size: 400% 100%;
  animation: analytics-skeleton-shimmer 1.4s ease infinite;
}

.sk-line--title {
  width: 42%;
  height: 12px;
}

.sk-line--value {
  width: 62%;
  height: 28px;
}

.chart-skeleton {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  height: 300px;
  padding: 24px 10px 12px;
  box-sizing: border-box;

  i {
    flex: 1;
    border-radius: 8px 8px 4px 4px;
  }

  i:nth-child(1) { height: 38%; }
  i:nth-child(2) { height: 62%; }
  i:nth-child(3) { height: 48%; }
  i:nth-child(4) { height: 78%; }
  i:nth-child(5) { height: 55%; }
  i:nth-child(6) { height: 68%; }
}

.detail-skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 2px;

  i {
    height: 30px;
    border-radius: 8px;
  }
}

.rank-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 6px 0;

  i {
    height: 18px;
    border-radius: 6px;
  }
}

@keyframes analytics-skeleton-shimmer {
  0% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0 50%;
  }
}

@media (max-width: 1024px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dash-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .bot-grid {
    grid-template-columns: 1fr;
  }

  .category-body {
    flex-direction: column;
    align-items: flex-start;
    gap: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sk-line,
  .chart-skeleton i,
  .detail-skeleton i,
  .rank-skeleton i {
    animation: none;
  }
}
</style>
