<template>
  <div class="portal-analytics-page">
    <PageTitle />
    <!--
      两块口径的说明已搬进引导机器人（SPEC-UI-11 R-5）：首访讲一句，全文留在页头问号里。
      留下的这一条是平台档的前置条件——它挡着读数，属于「不解释就不能读」的那一类，不交给机器人。
    -->
    <p v-if="missingTenant" class="scope-hint">
      访问统计按客户分开记：请先在右上角切到「客户」并选一家，再读。平台档这里不发业务请求。
    </p>

    <a-form layout="inline" class="filter-bar">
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
            <a-statistic title="独立访客 UV（按天去重）" :value="missingTenant ? '—' : overview.uniqueVisitors" />
          </a-col>
          <a-col :span="6">
            <a-statistic title="平均停留时长" :value="avgDurationText" />
          </a-col>
          <a-col :span="6">
            <a-statistic title="有时长上报的页面数" :value="missingTenant ? '—' : overview.durationEvents" />
          </a-col>
        </a-row>
        <state-block
          v-if="!missingTenant && overview.empty"
          state="empty"
          class="empty-hint"
          title="该区间没有采到埋点数据（不等于 0 次浏览）：请确认门户已被访问，且访客侧埋点脚本已随本次发布上线"
        />
        <data-table
          v-else-if="!missingTenant"
          class="inner-table"
          :columns="pageColumns"
          :data-source="pages.pages"
          row-key="pageUrl"
          size="small"
          :scroll="{ x: 'max-content' }"
        />
      </a-card>

      <a-card title="AI 抓取与爬虫（服务端识别）" :bordered="false" class="block-card">
        <template #extra>
          <span class="block-hint">按 User-Agent 分类：SEO 文件、门户接口，以及壳开启时的页面首包</span>
        </template>
        <state-block
          v-if="!missingTenant && botSummary.empty"
          state="empty"
          title="该区间服务端没有识别到爬虫抓取（SEO 文件、门户接口与页面首包都没有机器人请求）"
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
      </a-card>

      <a-card title="按天趋势" :bordered="false" class="block-card">
        <template #extra>
          <span class="block-hint">四条线分别对应两套采集口径，所以不做合计</span>
        </template>
        <div v-show="!missingTenant && !trend.empty" ref="trendRef" class="trend-chart" />
        <state-block v-if="!missingTenant && trend.empty" class="empty-hint" state="empty" title="该区间没有任何可绘制的数据" />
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
  AnalyticsPagesResult,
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

const pageColumns = [
  { title: '页面', dataIndex: 'pageUrl', key: 'pageUrl' },
  { title: '类型', key: 'pageType', width: 120, customRender: ({ record }: any) => pageTypeLabel(record.pageType) },
  { title: '浏览量', dataIndex: 'count', key: 'count', width: 100 },
  { title: '独立访客', dataIndex: 'visitors', key: 'visitors', width: 110 },
]

const overview = ref<AnalyticsOverview>({
  tenantId: 0, from: '', to: '', pageviews: 0, uniqueVisitors: 0,
  durationEvents: 0, avgDurationMs: null, empty: true,
})
const pages = ref<AnalyticsPagesResult>({ from: '', to: '', pages: [], empty: true })
const botSummary = ref<AnalyticsBotSummary>({ from: '', to: '', slices: [], empty: true })
const trend = ref<AnalyticsTrendResult>({ from: '', to: '', points: [], empty: true })

const trendRef = ref<HTMLDivElement>()
let chart: echarts.ECharts | null = null

const missingTenant = computed(
  () => authStore.isSuperAdmin && authStore.selectedTenantId === null,
)

const rangeParams = computed(() => ({
  tenantId: authStore.selectedTenantId ?? undefined,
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

async function loadAll(): Promise<void> {
  if (missingTenant.value) {
    loading.value = false
    return
  }
  loading.value = true
  loadError.value = null
  try {
    const [overviewResult, pagesResult, botResult, trendResult] = await Promise.all([
      analyticsApi.overview(rangeParams.value),
      analyticsApi.pages({ ...rangeParams.value, limit: topSize.value }),
      analyticsApi.bot({ ...rangeParams.value, top: 5 }),
      analyticsApi.trend(rangeParams.value),
    ])
    overview.value = overviewResult
    pages.value = pagesResult
    botSummary.value = botResult
    trend.value = trendResult
    await nextTick()
    renderTrend()
  } catch (error: any) {
    loadError.value = error?.message || '门户访问统计加载失败'
    logError('portal-analytics-load', error)
  } finally {
    loading.value = false
  }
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

onMounted(() => {
  // 口径卡与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['analytics.scope']
  robot.announce(
    { key: 'analytics.scope', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true },
  )
  loadAll()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  chart = null
})

watch(dateRange, () => loadAll())
watch(topSize, () => loadAll())
watch(() => authStore.selectedTenantId, () => loadAll())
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

.trend-chart {
  height: 280px;
}
</style>
