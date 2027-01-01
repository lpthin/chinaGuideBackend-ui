<template>
  <div class="data-report-page">
    <PageTitle :summary="pageSummary" />
    <a-spin :spinning="loading">
      <div class="report-content">
        <!-- 报表按客户分开记：没选客户时前置条件只占一行灰字（SPEC-UI-11 B 类） -->
        <p v-if="requestedTenantId === null" class="scope-hint">
          当前没有选定客户：这一屏的报表按客户分开记，请在右上角选一家客户再回来看，现在不会去读任何一家的数。
        </p>

        <!-- 顶部工具条：时间范围 / 站点档位 / 统计范围 + 导出。玻璃只用于工具栏控件 -->
        <div class="report-toolbar">
          <div class="toolbar-main">
            <span class="toolbar-label">时间范围</span>
            <a-range-picker
              v-model:value="queryParams.dateRange"
              value-format="YYYY-MM-DD"
              class="range-control"
              style="width: 264px"
              :placeholder="['开始日期', '结束日期']"
              @change="loadData"
            />
            <!-- 多站客户才有站点档位；单站客户由后端 defaultScope 落到该站，不出现选择器（V260 §5.4） -->
            <a-select
              v-if="reportScopes.multiSite"
              v-model:value="siteFilter"
              :options="reportSiteOptions"
              class="report-site-select"
              style="width: 190px"
              aria-label="统计站点"
              @change="handleSiteChange"
            />
            <span v-if="requestedTenantId !== null" class="report-scope">统计范围：{{ reportScopeText }}</span>
          </div>
          <div class="toolbar-actions">
            <!-- 这一格只决定「导出哪一份」，点它不该重新拉一遍页面上的图表 -->
            <a-select
              v-model:value="queryParams.reportType"
              class="export-type-select"
              style="width: 150px"
              aria-label="导出内容"
            >
              <a-select-option value="article">导出：文章数据</a-select-option>
              <a-select-option value="knowledge">导出：知识库文档</a-select-option>
              <a-select-option value="user">导出：用户数据</a-select-option>
              <a-select-option value="traffic">导出：流量数据</a-select-option>
            </a-select>
            <a-button
              class="export-btn"
              :loading="exporting"
              :disabled="requestedTenantId === null"
              @click="exportReport"
            >
              <template #icon><DownloadOutlined /></template>
              导出报表
            </a-button>
          </div>
        </div>

        <!-- 指标条：四张纯白指标卡，读不到就摆「—」 -->
        <div class="kpi-grid">
          <UiCard radius="tile" padding="sm" class="stat-card stat-card--blue">
            <div class="stat-content">
              <span class="stat-icon"><FileTextOutlined /></span>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : fmtCount(stats.totalArticles) }}</div>
                <div class="stat-title">文章总数</div>
              </div>
            </div>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="stat-card stat-card--green">
            <div class="stat-content">
              <span class="stat-icon"><EyeOutlined /></span>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : fmtCount(stats.totalViews) }}</div>
                <div class="stat-title">总浏览量</div>
              </div>
            </div>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="stat-card stat-card--indigo">
            <div class="stat-content">
              <span class="stat-icon"><UserOutlined /></span>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : fmtCount(stats.totalUsers) }}</div>
                <div class="stat-title">活跃用户</div>
              </div>
            </div>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="stat-card stat-card--orange">
            <div class="stat-content">
              <span class="stat-icon"><LikeOutlined /></span>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : fmtCount(stats.totalLikes) }}</div>
                <div class="stat-title">总互动量</div>
              </div>
            </div>
          </UiCard>
        </div>

        <!-- 主区：左侧 2/3 流量趋势，右侧 1/3 栏目占比排行 -->
        <div class="report-main">
          <UiCard class="trend-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">流量趋势</h3>
                <p class="panel-sub">按所选时间范围统计浏览量</p>
              </div>
            </template>
            <div class="chart-container">
              <template v-if="chartData.length > 0">
                <div class="chart-bar-group">
                  <div
                    v-for="(item, index) in chartData"
                    :key="index"
                    class="chart-bar-item"
                  >
                    <div class="bar-value">{{ item.value }}</div>
                    <div
                      class="bar"
                      :style="{ height: `${(item.value / maxValue) * 200}px` }"
                    ></div>
                    <div class="bar-label">{{ item.date }}</div>
                  </div>
                </div>
              </template>
              <a-empty v-else :description="emptyText('trend')" />
            </div>
          </UiCard>

          <UiCard class="category-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">栏目占比</h3>
                <p class="panel-sub">各栏目文章数与占比排行</p>
              </div>
            </template>
            <div class="pie-chart-container">
              <template v-if="categoryData.length > 0">
                <div class="pie-legend">
                  <div
                    v-for="(item, index) in categoryData"
                    :key="index"
                    class="legend-item"
                  >
                    <span
                      class="legend-color"
                      :style="{ background: item.color }"
                    ></span>
                    <span class="legend-name">{{ item.name }}</span>
                    <span class="legend-value">{{ item.value }}篇</span>
                    <span class="legend-percent">{{ item.percent }}%</span>
                  </div>
                </div>
              </template>
              <a-empty v-else :description="emptyText('category')" />
            </div>
          </UiCard>
        </div>

        <!-- 下方明细卡：用户分析 / 来源分析 -->
        <UiCard class="detail-card" padding="md">
          <template #header>
            <div class="panel-title-group">
              <h3 class="panel-title">明细分析</h3>
              <p class="panel-sub">用户增长、活跃度与来源、设备分布</p>
            </div>
            <UiSegmented v-model="detailView" :options="detailOptions" aria-label="明细分析视图" />
          </template>

          <div v-show="detailView === 'user'" class="detail-pane">
            <div class="detail-grid">
              <div class="detail-block">
                <div class="detail-block__head">
                  <h4 class="detail-block__title">用户增长趋势</h4>
                  <span class="detail-block__sub">近 6 个月新增用户</span>
                </div>
                <div class="chart-container chart-container--compact">
                  <template v-if="userGrowthData.length > 0">
                    <div class="chart-line">
                      <div
                        v-for="(item, index) in userGrowthData"
                        :key="index"
                        class="line-point"
                        :style="{ left: `${(index / (userGrowthData.length - 1)) * 100}%`, bottom: `${(item.value / 500) * 100}%` }"
                      >
                        <div class="point-tooltip">{{ item.value }}人</div>
                      </div>
                    </div>
                  </template>
                  <a-empty v-else :description="emptyText('growth')" />
                </div>
              </div>
              <div class="detail-block">
                <div class="detail-block__head">
                  <h4 class="detail-block__title">用户活跃度</h4>
                </div>
                <template v-if="userActivityData.length > 0">
                  <a-list size="small" :data-source="userActivityData">
                    <template #renderItem="{ item }">
                      <a-list-item class="activity-item">
                        <span class="activity-name">{{ item.name }}</span>
                        <a-progress
                          :percent="item.value"
                          :stroke-color="item.color"
                          size="small"
                          class="activity-progress"
                        />
                        <span class="activity-percent">{{ item.value }}%</span>
                      </a-list-item>
                    </template>
                  </a-list>
                </template>
                <a-empty v-else :description="emptyText('activity')" />
              </div>
            </div>
          </div>

          <div v-show="detailView === 'source'" class="detail-pane">
            <div class="detail-grid">
              <div class="detail-block">
                <div class="detail-block__head">
                  <h4 class="detail-block__title">流量来源</h4>
                </div>
                <div class="source-list">
                  <template v-if="sourceData.length > 0">
                    <div
                      v-for="(item, index) in sourceData"
                      :key="index"
                      class="source-item"
                    >
                      <div class="source-header">
                        <span class="source-name">{{ item.name }}</span>
                        <span class="source-percent">{{ item.percent }}%</span>
                      </div>
                      <a-progress
                        :percent="item.percent"
                        :stroke-color="item.color"
                        size="small"
                        :show-info="false"
                      />
                      <div class="source-detail">
                        <span>访问量：{{ item.visits.toLocaleString() }}</span>
                        <span>占比：{{ item.percent }}%</span>
                      </div>
                    </div>
                  </template>
                  <a-empty v-else :description="emptyText('source')" />
                </div>
              </div>
              <div class="detail-block">
                <div class="detail-block__head">
                  <h4 class="detail-block__title">设备分布</h4>
                </div>
                <div class="device-list">
                  <template v-if="deviceData.length > 0">
                    <div
                      v-for="(item, index) in deviceData"
                      :key="index"
                      class="device-item"
                    >
                      <div class="device-icon" :style="{ background: item.color }">
                        <component :is="item.icon" />
                      </div>
                      <div class="device-info">
                        <div class="device-name">{{ item.name }}</div>
                        <div class="device-stats">
                          <span>访问：{{ item.visits.toLocaleString() }}</span>
                          <span>占比：{{ item.percent }}%</span>
                        </div>
                      </div>
                    </div>
                  </template>
                  <a-empty v-else :description="emptyText('device')" />
                </div>
              </div>
            </div>
          </div>
        </UiCard>
      </div>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  FileTextOutlined,
  EyeOutlined,
  UserOutlined,
  LikeOutlined,
  DownloadOutlined,
  MobileOutlined,
  TabletOutlined,
  DesktopOutlined,
} from '@ant-design/icons-vue'
import { operationApi } from '../../api/operation'
import { analyticsApi, type AnalyticsScopes, type AnalyticsSiteScope } from '../../api/analytics'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import type {
  TrafficTrendItem,
  CategoryDistributionItem,
  UserGrowthItem,
  UserActivityItem,
  TrafficSourceItem,
  DeviceDistributionItem
} from '../../types/operation'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented } from '../../components/ui'

const authStore = useAuthStore()
const loading = ref(false)
const detailView = ref<string | number>('user')
const detailOptions = [
  { label: '用户分析', value: 'user' },
  { label: '来源分析', value: 'source' },
]

/** 读不到就是 null、界面摆「—」：这四格以前恒 0，读失败和「真的是 0」长得一模一样 */
const stats = reactive<{
  totalArticles: number | null
  totalViews: number | null
  totalUsers: number | null
  totalLikes: number | null
}>({
  totalArticles: null,
  totalViews: null,
  totalUsers: null,
  totalLikes: null,
})

type SectionKey = 'trend' | 'category' | 'growth' | 'activity' | 'source' | 'device'

const sectionNames: Record<SectionKey, string> = {
  trend: '流量趋势',
  category: '栏目占比',
  growth: '用户增长趋势',
  activity: '用户活跃度',
  source: '流量来源',
  device: '设备分布',
}

/** 哪一块是「这次没取到」，而不是「这段时间真的没有数据」——这两件事不许写成同一句话 */
const failed = reactive<Record<SectionKey, boolean>>({
  trend: false,
  category: false,
  growth: false,
  activity: false,
  source: false,
  device: false,
})

const queryParams = reactive({
  /** 只决定导出哪一份，不参与页面取数 */
  reportType: 'article',
  /** 先头 a-range-picker 的 value-format 已把它变成 ['YYYY-MM-DD','YYYY-MM-DD'] 字符串；清空时是 null */
  dateRange: null as string[] | null,
})

const exporting = ref(false)

const hasDateRange = computed(
  () => Array.isArray(queryParams.dateRange) && queryParams.dateRange.length === 2
)

/**
 * 超管看右上角选中的那一家，普通用户看自己登录态里那家。
 * 超管没选客户就是「没选」——以前这里兜到 1 号家，于是平台模式静默读了一家客户的数据。
 */
const requestedTenantId = computed<number | null>(() =>
  authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId
)

/**
 * 站点档位（V260 §5.4）：0=客户全部站点，>0=指定站；单站客户由后端 defaultScope 落到该站。
 * 取数与访问统计页同一个 `analytics/scopes` 口；取不到就退回客户全量（与改造前一致）。
 * 本页没有分语言的阅读/流量指标，所以不出现语言筛选。
 */
function emptyReportScopes(): AnalyticsScopes {
  return { sites: [], defaultSiteId: null, defaultScope: 'all', multiSite: false, allSitesLabel: '全部站点' }
}
const reportScopes = ref<AnalyticsScopes>(emptyReportScopes())
const siteFilter = ref(0)
const siteIdParam = computed(() => (siteFilter.value > 0 ? siteFilter.value : undefined))
const selectedReportSite = computed<AnalyticsSiteScope | null>(
  () => reportScopes.value.sites.find(site => site.id === siteFilter.value) ?? null,
)
const reportSiteOptions = computed(() => [
  { label: reportScopes.value.allSitesLabel || '全部站点', value: 0 },
  ...reportScopes.value.sites.map(site => ({
    label: site.primary ? `${site.name}（主站）` : site.name,
    value: site.id,
  })),
])
/** 数字旁必须写清范围；没拿到范围清单时说「客户全部站点」，不假装是某一家 */
const reportScopeText = computed(() => {
  if (requestedTenantId.value === null) return ''
  if (reportScopes.value.sites.length === 0) return '客户全部站点'
  if (reportScopes.value.multiSite && siteFilter.value === 0) {
    return reportScopes.value.allSitesLabel
      || `全部站点（合计 ${reportScopes.value.sites.length} 个站）`
  }
  return selectedReportSite.value?.name || reportScopes.value.allSitesLabel || '客户全部站点'
})
/** 导出文件名要跟屏上同一口径：文件离开界面后只剩文件名能说明看的是哪一站 */
const scopeFileSuffix = computed(() => {
  if (requestedTenantId.value === null) return ''
  if (siteFilter.value > 0) return `_site-${siteFilter.value}`
  return reportScopes.value.multiSite ? '_all-sites' : ''
})

/** 页头一句摘要：当前看的是谁、哪段时间 */
const pageSummary = computed(() => {
  if (requestedTenantId.value === null) return '尚未选定客户 · 暂不读取任何数据'
  const range = hasDateRange.value
    ? `${queryParams.dateRange![0]} 至 ${queryParams.dateRange![1]}`
    : '默认时间范围'
  return `统计范围：${reportScopeText.value} · ${range}`
})

function emptyText(key: SectionKey): string {
  return failed[key]
    ? `${sectionNames[key]}这次没取到，把日期改一下再试`
    : `「${reportScopeText.value}」这段时间没有数据`
}

function fmtCount(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : value.toLocaleString()
}

function asCount(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

/** 选了区间就按区间查；没选就让后端按各自默认口径（最近 7 天 / 6 个月 / 30 天） */
function dateParams(): { startDate?: string; endDate?: string } {
  if (!hasDateRange.value) return {}
  return { startDate: queryParams.dateRange![0], endDate: queryParams.dateRange![1] }
}

const chartData = ref<{ date: string; value: number }[]>([])
const maxValue = computed(() => {
  if (chartData.value.length === 0) return 0
  return Math.max(...chartData.value.map(d => d.value))
})

const categoryData = ref<{ name: string; value: number; color: string; percent: number }[]>([])

const userGrowthData = ref<{ date: string; value: number }[]>([])
const userActivityData = ref<{ name: string; value: number; color: string }[]>([])
const sourceData = ref<{ name: string; visits: number; percent: number; color: string }[]>([])
const deviceData = ref<{ name: string; visits: number; percent: number; color: string; icon: any }[]>([])

const iconMap: Record<string, any> = {
  mobile: MobileOutlined,
  tablet: TabletOutlined,
  desktop: DesktopOutlined,
  MobileOutlined,
  TabletOutlined,
  DesktopOutlined,
}

const chartColors = [
  '#1890ff',
  '#52c41a',
  '#faad14',
  '#722ed1',
  '#eb2f96',
  '#13c2c2',
  '#fa8c16',
  '#2f54eb',
]

function mapTrafficTrend(data: TrafficTrendItem[]): { date: string; value: number }[] {
  return data.map(item => ({
    date: item.date,
    value: item.views
  }))
}

function mapCategoryDistribution(data: CategoryDistributionItem[]): { name: string; value: number; color: string; percent: number }[] {
  const total = data.reduce((sum, item) => sum + item.count, 0) || 1
  return data.map((item, index) => ({
    name: item.categoryName,
    value: item.count,
    color: chartColors[index % chartColors.length],
    percent: Math.round((item.count / total) * 100)
  }))
}

function mapUserGrowth(data: UserGrowthItem[]): { date: string; value: number }[] {
  return data.map(item => ({
    date: item.month,
    value: item.newUsers
  }))
}

function mapUserActivity(data: UserActivityItem[]): { name: string; value: number; color: string }[] {
  return data.map((item, index) => ({
    name: item.description,
    value: item.count,
    color: chartColors[index % chartColors.length]
  }))
}

function mapTrafficSource(data: TrafficSourceItem[]): { name: string; visits: number; percent: number; color: string }[] {
  const total = data.reduce((sum, item) => sum + item.count, 0) || 1
  return data.map((item, index) => ({
    name: item.source,
    visits: item.count,
    percent: Math.round((item.count / total) * 100),
    color: chartColors[index % chartColors.length]
  }))
}

function mapDeviceDistribution(data: DeviceDistributionItem[]): { name: string; visits: number; percent: number; color: string; icon: any }[] {
  const total = data.reduce((sum, item) => sum + item.count, 0) || 1
  return data.map((item, index) => ({
    name: item.device,
    visits: item.count,
    percent: Math.round((item.count / total) * 100),
    color: chartColors[index % chartColors.length],
    icon: iconMap[item.deviceKey] || DesktopOutlined
  }))
}

function errText(error: unknown): string {
  return (error as Error | null)?.message || '未知原因'
}

function clearStats() {
  stats.totalArticles = null
  stats.totalViews = null
  stats.totalUsers = null
  stats.totalLikes = null
}

async function loadStats() {
  if (requestedTenantId.value === null) {
    clearStats()
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getStats(requestedTenantId.value, startDate, endDate, siteIdParam.value)
    stats.totalArticles = asCount(res?.totalArticles)
    stats.totalViews = asCount(res?.totalViews)
    stats.totalUsers = asCount(res?.totalUsers)
    stats.totalLikes = asCount(res?.totalLikes)
  } catch (error) {
    clearStats()
    logError('operation/data-report-view', '加载统计数据失败', error)
    message.error(`四张统计卡这次没取到：${errText(error)}`)
  }
}

async function loadTrafficTrend() {
  if (requestedTenantId.value === null) {
    chartData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getTrafficTrend(requestedTenantId.value, 7, startDate, endDate, siteIdParam.value)
    chartData.value = mapTrafficTrend(res || [])
    failed.trend = false
  } catch (error) {
    chartData.value = []
    failed.trend = true
    logError('operation/data-report-view', '加载流量趋势失败', error)
  }
}

async function loadCategoryDistribution() {
  if (requestedTenantId.value === null) {
    categoryData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getCategoryDistribution(requestedTenantId.value, startDate, endDate, siteIdParam.value)
    categoryData.value = mapCategoryDistribution(res || [])
    failed.category = false
  } catch (error) {
    categoryData.value = []
    failed.category = true
    logError('operation/data-report-view', '加载分类分布失败', error)
  }
}

async function loadUserGrowth() {
  if (requestedTenantId.value === null) {
    userGrowthData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getUserGrowth(requestedTenantId.value, 6, startDate, endDate, siteIdParam.value)
    userGrowthData.value = mapUserGrowth(res || [])
    failed.growth = false
  } catch (error) {
    userGrowthData.value = []
    failed.growth = true
    logError('operation/data-report-view', '加载用户增长失败', error)
  }
}

async function loadUserActivity() {
  if (requestedTenantId.value === null) {
    userActivityData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getUserActivity(requestedTenantId.value, startDate, endDate, siteIdParam.value)
    userActivityData.value = mapUserActivity(res || [])
    failed.activity = false
  } catch (error) {
    userActivityData.value = []
    failed.activity = true
    logError('operation/data-report-view', '加载用户活跃度失败', error)
  }
}

async function loadTrafficSource() {
  if (requestedTenantId.value === null) {
    sourceData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getTrafficSource(requestedTenantId.value, startDate, endDate, siteIdParam.value)
    sourceData.value = mapTrafficSource(res || [])
    failed.source = false
  } catch (error) {
    sourceData.value = []
    failed.source = true
    logError('operation/data-report-view', '加载流量来源失败', error)
  }
}

async function loadDeviceDistribution() {
  if (requestedTenantId.value === null) {
    deviceData.value = []
    return
  }
  try {
    const { startDate, endDate } = dateParams()
    const res: any = await operationApi.getDeviceDistribution(requestedTenantId.value, startDate, endDate, siteIdParam.value)
    deviceData.value = mapDeviceDistribution(res || [])
    failed.device = false
  } catch (error) {
    deviceData.value = []
    failed.device = true
    logError('operation/data-report-view', '加载设备分布失败', error)
  }
}

async function loadPageData() {
  // 七个口各自把失败原因说出来，这里不再叠一句笼统的「数据加载失败」
  await Promise.all([
    loadStats(),
    loadTrafficTrend(),
    loadCategoryDistribution(),
    loadUserGrowth(),
    loadUserActivity(),
    loadTrafficSource(),
    loadDeviceDistribution(),
  ])
}

/** 取站点范围清单：只影响「统计范围」那一档，取不到就退回客户全量，别拦住整页 */
async function loadReportScopes() {
  if (requestedTenantId.value === null) {
    reportScopes.value = emptyReportScopes()
    siteFilter.value = 0
    return
  }
  if (!authStore.isSuperAdmin && !authStore.hasPermission('analytics:view')) {
    reportScopes.value = emptyReportScopes()
    siteFilter.value = 0
    return
  }
  try {
    const result = await analyticsApi.scopes({ tenantId: requestedTenantId.value })
    reportScopes.value = result
    siteFilter.value = result.multiSite ? 0 : (result.defaultSiteId ?? result.sites[0]?.id ?? 0)
  } catch (error) {
    logError('operation/data-report-view', '加载站点范围失败', error)
    reportScopes.value = emptyReportScopes()
    siteFilter.value = 0
  }
}

async function loadAllData() {
  if (requestedTenantId.value === null) {
    clearStats()
    chartData.value = []
    categoryData.value = []
    userGrowthData.value = []
    userActivityData.value = []
    sourceData.value = []
    deviceData.value = []
    reportScopes.value = emptyReportScopes()
    siteFilter.value = 0
    return
  }
  loading.value = true
  try {
    // 先落站点档位，七个口才带得对 siteId
    await loadReportScopes()
    await loadPageData()
  } finally {
    loading.value = false
  }
}

/** 切站重取整页：本页文章/用户/流量都按站点口径，卡片不混读 */
async function handleSiteChange() {
  if (requestedTenantId.value === null) return
  loading.value = true
  try {
    await loadPageData()
  } finally {
    loading.value = false
  }
}

function loadData() {
  if (hasDateRange.value && queryParams.dateRange![0] > queryParams.dateRange![1]) {
    message.warning('开始日期不能晚于结束日期：把日期改一下，页面留着上一份读数不动')
    return
  }
  loadAllData()
}

function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
}

const exportLabels: Record<string, string> = {
  article: '文章数据',
  knowledge: '知识库文档',
  user: '用户数据',
  traffic: '流量数据',
}

/** 后端把单元格里的换行压成了空格，所以一行就是一条记录；第一行是表头 */
function countCsvRows(csv: string): number {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim() !== '')
  return Math.max(0, lines.length - 1)
}

function jsonReason(text: string): string {
  try {
    const body = JSON.parse(text)
    return body?.message || body?.msg || String(body?.code ?? '') || '后端拒绝了这次导出'
  } catch {
    return text.slice(0, 200) || '后端拒绝了这次导出'
  }
}

async function exportReport() {
  if (requestedTenantId.value === null) {
    message.warning('先在页面顶部选一家客户，再导出这一家的报表')
    return
  }
  if (hasDateRange.value && queryParams.dateRange![0] > queryParams.dateRange![1]) {
    message.warning('开始日期不能晚于结束日期，先改日期再导出')
    return
  }
  const type = queryParams.reportType
  const label = exportLabels[type] || type
  exporting.value = true
  message.loading({ content: `正在导出${label}…`, key: 'export' })
  try {
    const { startDate, endDate } = dateParams()
    const payload: any = await operationApi.exportStats(
      requestedTenantId.value,
      type as 'article' | 'knowledge' | 'user' | 'traffic',
      startDate,
      endDate,
      siteIdParam.value
    )
    // responseType:'blob' 下，后端拒绝时回来的也是 Blob（内容其实是 JSON）；
    // 不看形状就 downloadBlob，等于把一句错误原因存成 .csv 还念「导出成功」
    if (!(payload instanceof Blob)) {
      message.error({ content: '没导出：后端回的既不是文件也不是错误说明', key: 'export' })
      return
    }
    // 成功那一支后端一定回 text/csv；导到一半炸掉时后端回的是 500 + 一句「导出失败: …」，
    // 不看类型就存盘，等于把报错正文存成 .csv 还念「已导出」
    const bodyType = (payload.type || '').toLowerCase()
    if (bodyType.includes('json') || !bodyType.includes('csv')) {
      message.error({ content: `没导出：${jsonReason(await payload.text())}`, key: 'export' })
      return
    }
    if (payload.size === 0) {
      message.error({ content: '没导出：拿到的是空文件', key: 'export' })
      return
    }
    const rows = countCsvRows(await payload.text())
    const range = hasDateRange.value ? `_${queryParams.dateRange![0]}_${queryParams.dateRange![1]}` : ''
    downloadBlob(payload, `${label}${scopeFileSuffix.value}${range}.csv`)
    message.success({ content: `已导出${label}，共 ${rows} 行`, key: 'export' })
  } catch (error) {
    logError('operation/data-report-view', '导出失败', error)
    message.error({ content: `没导出：${errText(error)}`, key: 'export' })
  } finally {
    exporting.value = false
  }
}

watch(requestedTenantId, () => {
  loadAllData()
})

onMounted(() => {
  loadAllData()
})
</script>

<style scoped lang="less">
.data-report-page {
  width: 100%;
}

.report-content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

/* 前置条件说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

/* 顶部工具条：细玻璃条只承载控件，内容卡片仍是纯白 */
.report-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 10px 12px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  :deep(.ant-picker) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-picker-input > input) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);

    &::placeholder {
      color: var(--ui-placeholder);
    }
  }

  :deep(.ant-picker-suffix),
  :deep(.ant-picker-separator) {
    color: var(--ui-label-3);
  }

  :deep(.ant-select) {
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-select:not(.ant-select-customize-input) .ant-select-selector) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-select-selection-item) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: calc(var(--ui-control-height-md) - 2px);
  }

  :deep(.ant-select-arrow) {
    color: var(--ui-label-3);
  }

  :deep(.ant-btn) {
    height: var(--ui-control-height-md);
    padding: 0 14px;
    font-size: var(--ui-font-caption);
    border-radius: var(--ui-radius-btn);
  }
}

.toolbar-main,
.toolbar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  min-width: 0;
}

.toolbar-label {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  white-space: nowrap;
}

/* 统计范围回显：同一档灰字，不抢筛选的注意力 */
.report-scope {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  white-space: nowrap;
}

.export-btn.ant-btn {
  color: var(--ui-label);
  background: var(--ui-control-bg);
  border-color: var(--ui-control-border);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
    border-color: var(--ui-control-border);
  }
}

/* 四张纯白指标卡 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.stat-card {
  :deep(.ui-card__body) {
    display: flex;
    align-items: center;
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.stat-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  font-size: 16px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85);
}

.stat-card--blue .stat-icon {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
}

.stat-card--green .stat-icon {
  color: var(--ui-green-text);
  background: rgba(48, 161, 78, 0.12);
}

.stat-card--indigo .stat-icon {
  color: #5856d6;
  background: rgba(94, 92, 230, 0.14);
}

.stat-card--orange .stat-icon {
  color: var(--ui-orange-text);
  background: rgba(255, 159, 10, 0.14);
}

.stat-info {
  min-width: 0;
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stat-title {
  margin-top: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.35;
}

/* 主区：左 2/3 趋势，右 1/3 排行 */
.report-main {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.trend-card,
.category-card {
  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
}

.chart-container {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  height: 300px;
  padding: 8px 0;
}

.chart-bar-group {
  display: flex;
  justify-content: space-around;
  align-items: flex-end;
  height: 100%;
  width: 100%;
  padding: 0 4px 36px;
  position: relative;
  box-sizing: border-box;
}

.chart-bar-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  min-width: 0;
  position: relative;
}

.bar-value {
  margin-bottom: 6px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.bar {
  width: 36px;
  max-width: 70%;
  min-height: 4px;
  background: linear-gradient(180deg, var(--ui-accent) 0%, rgba(0, 113, 236, 0.32) 100%);
  border-radius: 5px 5px 0 0;
  transition: height 0.3s var(--ui-ease-spring);
}

.bar-label {
  position: absolute;
  bottom: -24px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
}

.pie-chart-container {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  min-height: 0;
  padding: 4px 0;
}

.pie-legend {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.legend-color {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.legend-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.legend-value {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.legend-percent {
  min-width: 40px;
  text-align: right;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

/* 明细卡 */
.detail-card {
  :deep(.ui-card__header) {
    align-items: center;
  }
}

.detail-pane {
  display: block;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.detail-block {
  min-width: 0;
  padding: 14px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-block__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.detail-block__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.detail-block__sub {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.chart-container--compact {
  height: auto;
  min-height: 220px;
  padding: 0;
}

.chart-line {
  position: relative;
  width: 100%;
  height: 180px;
  margin: 20px 14px 16px;
  border-bottom: 1px solid var(--ui-hairline);
  border-left: 1px solid var(--ui-hairline);

  &::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--ui-hairline);
  }

  &::after {
    content: '';
    position: absolute;
    top: 25%;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--ui-hairline);
  }
}

.line-point {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ui-accent);
  border: 2px solid var(--ui-surface);
  box-shadow: 0 2px 6px rgba(0, 113, 236, 0.32);
  transform: translateX(-50%);

  &:hover .point-tooltip {
    opacity: 1;
    visibility: visible;
  }
}

.point-tooltip {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 8px;
  background: var(--ui-label);
  color: var(--ui-surface);
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  transition: all 0.2s ease;

  &::after {
    content: '';
    position: absolute;
    bottom: -4px;
    left: 50%;
    transform: translateX(-50%);
    border-width: 4px 4px 0;
    border-style: solid;
    border-color: var(--ui-label) transparent transparent;
  }
}

.activity-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0 !important;
  border-block-end: 1px solid var(--ui-hairline) !important;

  &:last-child {
    border-block-end: 0 !important;
  }
}

.activity-name {
  flex: none;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.activity-progress {
  flex: 1;
  min-width: 80px;
}

.activity-percent {
  flex: none;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.source-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.source-item {
  min-width: 0;
}

.source-header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.source-name {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 500;
}

.source-percent {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.source-detail {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.device-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.device-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.device-icon {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  color: #ffffff;
  font-size: 15px;
}

.device-info {
  flex: 1;
  min-width: 0;
}

.device-name {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1.4;
}

.device-stats {
  display: flex;
  gap: 14px;
  margin-top: 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

:deep(.ant-empty) {
  margin: 0;
}

@media (max-width: 1100px) {
  .report-main {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bar,
  .point-tooltip {
    transition: none;
  }
}
</style>
