<template>
  <div class="knowledge-dashboard-container admin-page">
    <PageTitle description="企业知识资产管理与数据分析">
      <template #extra>
        <div class="header-tools">
          <a-select
            v-if="requestedTenantId !== null && knowledgeScopes.multiSite"
            v-model:value="siteFilter"
            :options="knowledgeSiteOptions"
            class="knowledge-site-select"
            aria-label="知识统计站点"
            @change="handleSiteChange"
          />
          <span v-if="requestedTenantId !== null" class="scope-text">统计范围：{{ knowledgeScopeText }}</span>
          <span v-if="siteFilter > 0" class="scope-note">只统计归到该站的文档；未标注站点的存量文档不计入。</span>
          <a-button
            type="text"
            class="refresh-link"
            :loading="loading"
            :disabled="loading"
            @click="refreshData"
          >
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
        </div>
      </template>
    </PageTitle>

    <div class="dashboard-content">
      <!-- 平台档前置条件：未选客户就读不了、也不摆数。轻量内联，不交给机器人（SPEC-UI-11 B 类）。
           下面「读不到这一家 / 读失败」两条是错误态（C 类），保留原 a-alert。 -->
      <p v-if="scopeNotice" class="scope-hint">{{ scopeNotice }}</p>
      <!-- 「读不到这一家」与「读失败」分开念：这两种都不能摆成一屏 0 -->
      <a-alert
        v-if="dashboardState === 'unreadable'"
        class="scope-alert"
        type="error"
        show-icon
        :message="emptyLine"
      />
      <a-alert
        v-if="dashboardState === 'failed'"
        class="scope-alert"
        type="error"
        show-icon
        :message="`这一屏没读上来：${readError}`"
      />

      <!-- 指标：一行纯文字，不是卡片 -->
      <div class="kpis">
        <div v-for="(stat, index) in statsCards" :key="stat.key" class="kpi">
          <span class="kpi-name">{{ stat.label }}</span>
          <b class="stat-value">{{ countText(stat.value) }}</b>
          <em v-if="index === 0 && trendAddedText">{{ trendAddedText }}</em>
          <em v-else-if="index === 1 && percentText(parseStats.success, parseStats.total)">
            {{ percentText(parseStats.success, parseStats.total) }}
          </em>
          <em v-else-if="index === 2 && percentText(parseStats.vectorized, parseStats.total)">
            {{ percentText(parseStats.vectorized, parseStats.total) }}
          </em>
        </div>
        <div class="kpi">
          <span class="kpi-name">知识分块</span>
          <b class="kpi-value">{{ countText(parseStats.chunks) }}</b>
        </div>
        <span class="scope-line">卡片：客户级</span>
      </div>

      <!-- 主角：问答 -->
      <main class="qa-stage">
        <div class="qa-intro">
          <h2 class="qa-title">今天想从知识库里找什么？</h2>
          <p v-if="qaHistory.length === 0 && !qaLoading" class="qa-sub qa-empty">{{ qaHint }}</p>
          <p v-else class="qa-sub">回答只引用当前客户的知识内容，并标注来源</p>
        </div>

        <div v-if="qaHistory.length > 0 || qaLoading" class="qa-history" ref="qaHistoryRef">
          <div v-for="(item, index) in qaHistory" :key="index" class="qa-item">
            <div class="qa-question">
              <UserOutlined class="qa-avatar" />
              <span>{{ item.question }}</span>
            </div>
            <div class="qa-answer">
              <span class="qa-badge">AI</span>
              <div class="qa-answer-content">
                <span class="qa-answer-text">{{ item.answer }}</span>
                <div v-if="item.references && item.references.length > 0" class="qa-references">
                  <span
                    v-for="(ref, refIndex) in item.references"
                    :key="refIndex"
                    class="qa-reference-chip"
                  >
                    [{{ refIndex + 1 }}] {{ ref.title }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="qa-input-wrapper">
          <a-input-search
            v-model:value="currentQuestion"
            :placeholder="qaPlaceholder"
            enter-button="提问"
            size="large"
            @search="askQuestion"
            :loading="qaLoading"
            :disabled="qaDisabled"
          />
          <a-button v-if="qaLoading" size="small" danger class="qa-stop-btn" @click="stopQA">
            停止生成
          </a-button>
        </div>

        <!-- 示例问题只从这一家客户真实内容里生成；后面的虚线圈是快捷入口 -->
        <div class="qa-chips">
          <template v-if="!qaBlockedLine">
            <button
              v-for="(example, index) in qaExamples"
              :key="index"
              type="button"
              class="qa-example"
              :disabled="qaLoading"
              @click="askExample(example)"
            >
              {{ example }}
            </button>
          </template>
          <button type="button" class="qa-chip-ghost" @click="goToUpload">＋ 上传文档</button>
          <button type="button" class="qa-chip-ghost" @click="goToDocuments">资料库</button>
          <button type="button" class="qa-chip-ghost" @click="goToGraph">知识图谱</button>
          <button type="button" class="qa-chip-ghost" @click="goToCards">知识卡片</button>
        </div>
      </main>

      <!-- 最近活动做成底部一条动态；趋势/分类收进右侧「趋势与分类分析」入口 -->
      <footer class="activity-card">
        <span class="activity-label">最近活动</span>
        <div v-if="activityNotice" class="activity-state">{{ activityNotice }}</div>
        <div v-else-if="activities.length > 0" class="activity-ticker">
          <span v-for="activity in activities" :key="activity.id" class="ticker-item">
            <b>{{ activity.userName }}</b> {{ activity.title }} · {{ formatTime(activity.time) }}
          </span>
        </div>
        <span v-else class="activity-empty">最近没有新动态</span>
        <button type="button" class="analytics-toggle" @click="toggleAnalytics">
          {{ showAnalytics ? '收起数据分析 ↑' : '趋势与分类分析 →' }}
        </button>
      </footer>

      <!-- 趋势 / 分类 / 处理状态：点开再看，首屏不用往下划 -->
      <section v-show="showAnalytics" class="analytics-panel">
        <div class="analytics-grid">
          <div class="panel-card chart-card">
            <div class="panel-head">
              <h3>增长趋势<span class="card-sub">近 7 天（含今天）· 文档：{{ knowledgeScopeText }} · 卡片：客户级</span></h3>
            </div>
            <div v-if="trendNotice" class="chart-empty chart-state">{{ trendNotice }}</div>
            <div v-else-if="trendData.length > 0" ref="trendChartRef" class="chart-container"></div>
            <a-empty v-else :description="trendEmptyText" class="chart-empty" />
          </div>
          <div class="panel-card chart-card">
            <div class="panel-head">
              <h3>分类分布<span class="card-sub">客户级</span></h3>
            </div>
            <div v-if="pieNotice" class="chart-empty chart-state">{{ pieNotice }}</div>
            <div v-else-if="categories.length > 0" ref="categoryChartRef" class="chart-container pie-chart"></div>
            <a-empty v-else description="这一家还没有分过类的知识内容" class="chart-empty" />
          </div>
          <div class="panel-card status-card">
            <div class="panel-head">
              <h3>处理状态概览<span class="card-sub">文档三项：{{ knowledgeScopeText }} · 知识分块：客户级</span></h3>
            </div>
            <div class="status-grid">
              <div class="status-item">
                <div class="status-icon parsing">
                  <FileTextOutlined />
                </div>
                <div class="status-info">
                  <div class="status-value">{{ countText(parseStats.total) }}</div>
                  <div class="status-label">总文档数</div>
                </div>
              </div>
              <div class="status-item">
                <div class="status-icon success">
                  <CheckCircleOutlined />
                </div>
                <div class="status-info">
                  <div class="status-value">{{ countText(parseStats.success) }}</div>
                  <div class="status-label">已解析</div>
                </div>
              </div>
              <div class="status-item">
                <div class="status-icon vectorized">
                  <DatabaseOutlined />
                </div>
                <div class="status-info">
                  <div class="status-value">{{ countText(parseStats.vectorized) }}</div>
                  <div class="status-label">已向量化</div>
                </div>
              </div>
              <div class="status-item">
                <div class="status-icon storage">
                  <CloudServerOutlined />
                </div>
                <div class="status-info">
                  <div class="status-value">{{ countText(parseStats.chunks) }}</div>
                  <div class="status-label">知识分块</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch, markRaw } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  ReloadOutlined,
  FileTextOutlined,
  DatabaseOutlined,
  CloudUploadOutlined,
  CloudServerOutlined,
  CheckCircleOutlined,
  FileSearchOutlined,
  ShareAltOutlined,
  UserOutlined,
  RobotOutlined,
  MessageOutlined
} from '@ant-design/icons-vue'
import { knowledgeStatsApi, knowledgeCategoryApi, knowledgeDocumentApi, smartQAApi } from '../../api/knowledge'
import type { StreamQAReference, KnowledgeCategoryStats } from '../../api/knowledge'
import { analyticsApi, type AnalyticsScopes, type AnalyticsSiteScope } from '../../api/analytics'
import { useAuthStore } from '../../stores/auth'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'

const router = useRouter()
const auth = useAuthStore()

/**
 * 这一屏的数属于谁。超管没选定客户就是 null ⇒ 一发 `/api/knowledge/*` 都不发。
 *
 * 改前这里是 `auth.selectedTenantId || 1`：超管没选客户时悄悄去问 1 号客户，
 * 租户管理员则永远拿 1（自己的客户编号根本不参与），屏幕照样摆一屏数。
 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的数。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不摆数。'
  }
  const code = auth.selectedTenantCode
  const who = auth.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的知识库数据。`
})

/**
 * 站点档位（V260 §5.4）：知识文档带 site_id，可按站收窄；分块/实体/关系/卡片没有这个字段，
 * 只能保持客户级（AC-15）。与访问统计页共用同一个 `analytics/scopes` 口，取不到就退回客户全量。
 *
 * <p>默认停在「客户全部」，单站客户也不按站收窄：上传页并不带 siteId，存量文档的 site_id
 * 大多为 NULL，一进来就按站筛会把整屏文档数变成 0。只有用户显式点了一个站才收窄。</p>
 */
function emptyKnowledgeScopes(): AnalyticsScopes {
  return { sites: [], defaultSiteId: null, defaultScope: 'all', multiSite: false, allSitesLabel: '全部站点' }
}
const knowledgeScopes = ref<AnalyticsScopes>(emptyKnowledgeScopes())
const siteFilter = ref(0)
const siteIdParam = computed(() => (siteFilter.value > 0 ? siteFilter.value : undefined))
const selectedKnowledgeSite = computed<AnalyticsSiteScope | null>(
  () => knowledgeScopes.value.sites.find(site => site.id === siteFilter.value) ?? null
)
const knowledgeSiteOptions = computed(() => [
  { label: knowledgeScopes.value.allSitesLabel || '全部站点', value: 0 },
  ...knowledgeScopes.value.sites.map(site => ({
    label: site.primary ? `${site.name}（主站）` : site.name,
    value: site.id
  }))
])
const knowledgeScopeText = computed(() => {
  if (requestedTenantId.value === null) return ''
  if (siteFilter.value > 0) return selectedKnowledgeSite.value?.name || '指定站点'
  if (knowledgeScopes.value.sites.length === 0) return '客户全部站点'
  return knowledgeScopes.value.allSitesLabel
    || `全部站点（合计 ${knowledgeScopes.value.sites.length} 个站）`
})
const trendEmptyText = computed(
  () => `${knowledgeScopeText.value ? `「${knowledgeScopeText.value}」` : ''}近 7 天里没有新增文档或卡片`
)

type ReadState = 'idle' | 'loading' | 'ok' | 'unreadable' | 'failed'

const loading = ref(false)
const dashboardState = ref<ReadState>('idle')
const emptyLine = ref('')
const readError = ref('')

const trendState = ref<ReadState>('idle')
const trendError = ref('')
const categoryState = ref<ReadState>('idle')
const categoryError = ref('')
const activityState = ref<ReadState>('idle')
const activityError = ref('')
const activityEmptyLine = ref('')

function countText(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return value.toLocaleString()
}

const trendChartRef = ref<HTMLDivElement>()
const categoryChartRef = ref<HTMLDivElement>()
let trendChart: ECharts | null = null
let categoryChart: ECharts | null = null

// 统计数据接口返回结构（tenantUnreadable 与成因只有「读不到这一家」时才有）
interface StatsData {
  totalDocuments: number
  parsedDocuments: number
  vectorizedDocuments: number
  totalChunks: number
  totalEntities: number
  totalRelations: number
  tenantUnreadable?: boolean
  emptyReason?: string
  emptyLine?: string
}

interface TrendItem {
  date: string
  documents: number
  cards: number
}

interface CategoryItem {
  id: number
  name: string
  documentCount?: number
  cardCount?: number
  totalCount?: number
}

interface Activity {
  id: number
  type: string
  status?: string
  title: string
  time: string
  userName: string
}

const trendData = ref<TrendItem[]>([])
const categories = ref<CategoryItem[]>([])
const activities = ref<Activity[]>([])

const parseStats = reactive({
  total: null as number | null,
  success: null as number | null,
  vectorized: null as number | null,
  chunks: null as number | null
})

const statsCards = ref([
  { key: 'documents', label: '文档总数', value: null as number | null, bg: 'var(--admin-primary-soft)', tone: 'var(--admin-primary)', icon: markRaw(FileTextOutlined) },
  { key: 'parsed', label: '已解析', value: null as number | null, bg: 'var(--admin-success-bg)', tone: 'var(--admin-success-text)', icon: markRaw(CheckCircleOutlined) },
  { key: 'vectorized', label: '已向量化', value: null as number | null, bg: 'var(--admin-ai-bg)', tone: 'var(--admin-ai-text)', icon: markRaw(DatabaseOutlined) },
  { key: 'entities', label: '知识实体', value: null as number | null, bg: 'var(--admin-wait-bg)', tone: 'var(--admin-burn-text)', icon: markRaw(ShareAltOutlined) }
])

/** 近 7 天新增文档数，挂在「文档总数」后面当变化量；没有趋势数据就不显示 */
const trendAddedText = computed(() => {
  if (trendData.value.length === 0) return ''
  const added = trendData.value.reduce((sum, item) => sum + (item.documents || 0), 0)
  return `+${added} · 7天`
})

function percentText(part: number | null | undefined, total: number | null | undefined): string {
  if (part === null || part === undefined || !total || total <= 0) return ''
  return `${Math.round((part / total) * 100)}%`
}

const currentQuestion = ref('')
const qaLoading = ref(false)
const qaHistoryRef = ref<HTMLDivElement>()
let stopStream: (() => void) | null = null

interface QAItem {
  question: string
  answer: string
  references: StreamQAReference[]
  streaming?: boolean
}

const qaHistory = ref<QAItem[]>([])

const resetAll = () => {
  dashboardState.value = 'idle'
  emptyLine.value = ''
  readError.value = ''
  statsCards.value.forEach(card => {
    card.value = null
  })
  parseStats.total = null
  parseStats.success = null
  parseStats.vectorized = null
  parseStats.chunks = null
  trendData.value = []
  trendState.value = 'idle'
  trendError.value = ''
  trendChart?.dispose()
  trendChart = null
  categories.value = []
  categoryState.value = 'idle'
  categoryError.value = ''
  categoryChart?.dispose()
  categoryChart = null
  activities.value = []
  activityState.value = 'idle'
  activityError.value = ''
  activityEmptyLine.value = ''
  qaSuggestionPool.value = []
  qaExamples.value = []
  knowledgeScopes.value = emptyKnowledgeScopes()
  siteFilter.value = 0
}

// 「读不到这一家」与「这一家真没有」是两件事：前者七个数全是 0，不能当真数摆出去
const loadStats = async (tenantId: number, siteId?: number) => {
  dashboardState.value = 'loading'
  readError.value = ''
  try {
    const res: any = await knowledgeStatsApi.getStats(tenantId, siteId)
    const result: StatsData | null = res?.data ?? res ?? null
    if (!result) {
      dashboardState.value = 'failed'
      readError.value = '后端一个字没回'
      return
    }
    if (result.tenantUnreadable) {
      dashboardState.value = 'unreadable'
      emptyLine.value = result.emptyLine || '知识库总览读不到这一家：这个编号不存在或已被删除。这不代表这一家「没有内容」。'
      return
    }
    dashboardState.value = 'ok'

    statsCards.value[0].value = result.totalDocuments ?? 0
    statsCards.value[1].value = result.parsedDocuments ?? 0
    statsCards.value[2].value = result.vectorizedDocuments ?? 0
    statsCards.value[3].value = result.totalEntities ?? 0

    parseStats.total = result.totalDocuments ?? 0
    parseStats.success = result.parsedDocuments ?? 0
    parseStats.vectorized = result.vectorizedDocuments ?? 0
    parseStats.chunks = result.totalChunks ?? 0
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '加载统计数据失败:', error)
    dashboardState.value = 'failed'
    readError.value = describeHttpError(error)
  }
}

// 加载增长趋势数据
const loadTrend = async (tenantId: number, siteId?: number) => {
  trendState.value = 'loading'
  trendError.value = ''
  try {
    const res: any = await knowledgeStatsApi.getTrend(tenantId, 7, siteId)
    const result: TrendItem[] | null = res?.data ?? res ?? null
    const list = Array.isArray(result) ? result : []
    trendData.value = list
    trendState.value = 'ok'

    if (list.length === 0) {
      trendChart?.dispose()
      trendChart = null
      return
    }

    // 分析区收起时容器没有尺寸，等展开时再初始化图表
    if (!showAnalytics.value) return
    await nextTick()
    initTrendChart()
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '加载趋势数据失败:', error)
    trendData.value = []
    trendState.value = 'failed'
    trendError.value = describeHttpError(error)
    trendChart?.dispose()
    trendChart = null
  }
}

// 加载分类数据
const loadCategories = async (tenantId: number) => {
  categoryState.value = 'loading'
  categoryError.value = ''
  try {
    const res: any = await knowledgeCategoryApi.stats(tenantId)
    const result: KnowledgeCategoryStats[] | null = res?.data ?? res ?? null
    const list = Array.isArray(result) ? result : []
    categories.value = list.filter(item => (item.totalCount || 0) > 0).map(item => ({
      id: item.id,
      name: item.name,
      documentCount: item.documentCount,
      cardCount: item.cardCount,
      totalCount: item.totalCount
    }))
    categoryState.value = 'ok'
    refreshQaExamples()

    if (categories.value.length === 0) {
      categoryChart?.dispose()
      categoryChart = null
      return
    }

    if (!showAnalytics.value) return
    await nextTick()
    initCategoryChart()
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '加载分类数据失败:', error)
    categories.value = []
    categoryState.value = 'failed'
    categoryError.value = describeHttpError(error)
    categoryChart?.dispose()
    categoryChart = null
  }
}

// 加载最近活动（从最近上传的文档获取，空时原样念后端给的成因）
const loadActivities = async (tenantId: number, siteId?: number) => {
  activityState.value = 'loading'
  activityError.value = ''
  activityEmptyLine.value = ''
  try {
    const res: any = await knowledgeDocumentApi.list({
      tenantId,
      page: 1,
      size: 5,
      ...(siteId != null ? { siteId } : {})
    } as any)
    const result = res?.data ?? res
    const records = result?.records || []
    activities.value = records.map((doc: any) => {
      const status = doc.parseStatus || doc.status || 'pending'
      return {
        id: doc.id,
        type: inferActivityType(status),
        status,
        title: `上传了文档 "${doc.title || doc.originalName || doc.fileName || '未命名文档'}"`,
        time: doc.createdAt || '',
        userName: doc.uploadedByName || '未知'
      }
    })
    if (records.length === 0) {
      activityEmptyLine.value = result?.emptyLine || ''
    }
    activityState.value = 'ok'
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '加载活动数据失败:', error)
    activities.value = []
    activityState.value = 'failed'
    activityError.value = describeHttpError(error)
  }
}

// 初始化趋势图
const initTrendChart = async () => {
  if (!showAnalytics.value || !trendChartRef.value) return
  const echarts = await loadECharts()
  if (!showAnalytics.value || !trendChartRef.value) return

  if (trendChart) {
    trendChart.dispose()
  }

  trendChart = echarts.init(trendChartRef.value)

  const dates = trendData.value.map(item => item.date)
  const documents = trendData.value.map(item => item.documents)
  const cards = trendData.value.map(item => item.cards)

  trendChart.setOption({
    tooltip: {
      trigger: 'axis'
    },
    legend: {
      data: ['文档', '卡片'],
      top: 0,
      left: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16
    },
    grid: {
      left: 8,
      right: 12,
      top: 36,
      bottom: 4,
      containLabel: true
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dates
    },
    yAxis: {
      type: 'value'
    },
    series: [
      {
        name: '文档',
        type: 'line',
        smooth: true,
        data: documents,
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(24, 144, 255, 0.3)' },
            { offset: 1, color: 'rgba(24, 144, 255, 0.05)' }
          ])
        },
        itemStyle: { color: '#1890ff' }
      },
      {
        name: '卡片',
        type: 'line',
        smooth: true,
        data: cards,
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(82, 196, 26, 0.3)' },
            { offset: 1, color: 'rgba(82, 196, 26, 0.05)' }
          ])
        },
        itemStyle: { color: '#52c41a' }
      }
    ]
  })
}

// 初始化分类饼图
const initCategoryChart = async () => {
  if (!showAnalytics.value || !categoryChartRef.value) return
  const echarts = await loadECharts()
  if (!showAnalytics.value || !categoryChartRef.value) return

  if (categoryChart) {
    categoryChart.dispose()
  }

  categoryChart = echarts.init(categoryChartRef.value)

  const data = categories.value.map(cat => ({
    value: cat.totalCount || 0,
    name: cat.name
  }))

  categoryChart.setOption({
    tooltip: {
      trigger: 'item'
    },
    legend: {
      orient: 'vertical',
      right: 10,
      top: 'center'
    },
    series: [
      {
        name: '分类分布',
        type: 'pie',
        center: ['38%', '50%'],
        radius: ['36%', '62%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 10,
          borderColor: '#fff',
          borderWidth: 2
        },
        label: {
          show: false,
          position: 'center'
        },
        emphasis: {
          label: {
            show: true,
            fontSize: 16,
            fontWeight: 'bold'
          }
        },
        labelLine: {
          show: false
        },
        data: data
      }
    ]
  })
}

const trendNotice = computed(() => {
  // 没选定客户时这三段根本没发请求，不能念成「查过了、没有」
  if (requestedTenantId.value === null) return '没有选定客户，这一段还没查过。'
  if (dashboardState.value === 'unreadable') return emptyLine.value
  if (dashboardState.value === 'failed') return `这一屏没读上来：${readError.value}`
  if (trendState.value === 'failed') return `增长趋势没读上来：${trendError.value}`
  return ''
})

const pieNotice = computed(() => {
  if (requestedTenantId.value === null) return '没有选定客户，这一段还没查过。'
  if (dashboardState.value === 'unreadable') return emptyLine.value
  if (dashboardState.value === 'failed') return `这一屏没读上来：${readError.value}`
  if (categoryState.value === 'failed') return `分类分布没读上来：${categoryError.value}`
  return ''
})

const activityNotice = computed(() => {
  if (requestedTenantId.value === null) return '没有选定客户，这一段还没查过。'
  if (dashboardState.value === 'unreadable') return emptyLine.value
  if (dashboardState.value === 'failed') return `这一屏没读上来：${readError.value}`
  if (activityState.value === 'failed') return `最近活动没读上来：${activityError.value}`
  if (activityState.value === 'ok' && activities.value.length === 0) return activityEmptyLine.value
  return ''
})

const qaBlockedLine = computed(() => {
  if (requestedTenantId.value === null) return '没有选定客户，问答不发请求。'
  if (dashboardState.value === 'unreadable') return '这一家读不到，问答不发请求。'
  if (dashboardState.value === 'failed') return '知识库统计没读上来，问答先不发请求。'
  return ''
})

const qaHint = computed(
  () => qaBlockedLine.value || '开始提问，AI 将基于当前客户的知识内容作答，并标注来源'
)
const qaDisabled = computed(() => qaLoading.value || qaBlockedLine.value !== '')

/**
 * 示例问题：由后端按这一家客户知识库的真实内容生成「主题型」问题（不围绕某份文件/文件名），
 * 接口没回来或没配模型时，用这一家的分类名兜底；每次进入页面换一组。
 */
const QA_EXAMPLE_COUNT = 4
const qaSuggestionPool = ref<string[]>([])

function shuffleList<T>(list: T[]): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function buildCategoryQuestions(categoryNames: string[]): string[] {
  return shuffleList(
    Array.from(new Set(categoryNames.map(name => name.trim()).filter(Boolean))).flatMap(name => [
      `「${name}」相关的资料里有哪些要点？`,
      `关于「${name}」，知识库里是怎么说的？`,
      `请总结一下「${name}」的核心内容`,
      `「${name}」有哪些需要注意的地方？`
    ])
  )
}

function buildQaCandidates(aiQuestions: string[], categoryNames: string[]): string[] {
  // 模型按内容生成的题优先，分类题补位
  const ai = shuffleList(aiQuestions.map(question => question.trim()).filter(Boolean))
  return [...ai, ...buildCategoryQuestions(categoryNames)]
}

function sameQuestionSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sortedA = [...a].sort()
  const sortedB = [...b].sort()
  return sortedA.every((item, index) => item === sortedB[index])
}

function pickQaExamples(tenantId: number, candidates: string[]): string[] {
  const pool = Array.from(new Set(candidates))
  if (pool.length === 0) return []
  if (pool.length <= QA_EXAMPLE_COUNT) return pool

  let picked = pool.slice(0, QA_EXAMPLE_COUNT)
  try {
    const key = `knowledge-qa-examples-last-${tenantId}`
    const lastRaw = sessionStorage.getItem(key)
    const last = lastRaw ? lastRaw.split('|') : []
    // 和上次那一组题目完全一样时往后挪一条，保证每次进来看到的不同
    let offset = 0
    while (sameQuestionSet(last, picked) && offset < pool.length) {
      offset += 1
      picked = Array.from({ length: QA_EXAMPLE_COUNT }, (_, index) => pool[(index + offset) % pool.length])
    }
    sessionStorage.setItem(key, picked.join('|'))
  } catch {
    // 存储不可用时忽略，随机结果照常用
  }
  return picked
}

const qaExamples = ref<string[]>([])

function refreshQaExamples() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    qaExamples.value = []
    return
  }
  const candidates = buildQaCandidates(
    qaSuggestionPool.value,
    categories.value.map(item => item.name)
  )
  qaExamples.value = pickQaExamples(tenantId, candidates)
}

/** 拉取按客户内容生成的示例问题池；不阻塞主数据渲染，失败就用分类题兜底 */
async function loadQaSuggestionPool(force = false) {
  const tenantId = requestedTenantId.value
  const siteId = siteFilter.value > 0 ? siteFilter.value : null
  if (tenantId === null || dashboardState.value !== 'ok') {
    qaSuggestionPool.value = []
    refreshQaExamples()
    return
  }
  try {
    const list = await smartQAApi.suggestions(tenantId, siteId, force)
    // 切换客户/站点后旧请求才回来就丢掉，别把上一家的题安到这一家头上
    const currentSiteId = siteFilter.value > 0 ? siteFilter.value : null
    if (requestedTenantId.value !== tenantId || currentSiteId !== siteId) return
    qaSuggestionPool.value = Array.isArray(list) ? list : []
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '生成提问示例失败:', error)
    if (requestedTenantId.value !== tenantId) return
    qaSuggestionPool.value = []
  }
  refreshQaExamples()
}

const qaPlaceholder = computed(() =>
  qaExamples.value.length > 0 ? `输入您的问题，例如：${qaExamples.value[0]}` : '输入您的问题...'
)

const askExample = (question: string) => {
  if (qaDisabled.value) return
  currentQuestion.value = question
  askQuestion()
}

/** 数据分析区默认收起，保持首屏只有问答主角，不让人一进来就得往下划 */
const showAnalytics = ref(false)

const toggleAnalytics = async () => {
  showAnalytics.value = !showAnalytics.value
  if (!showAnalytics.value) return
  await nextTick()
  if (trendData.value.length > 0) initTrendChart()
  if (categories.value.length > 0) initCategoryChart()
}

/** 取站点范围清单：只影响「统计范围」那一档，取不到就退回客户全量，别拦住整页 */
const loadKnowledgeScopes = async (tenantId: number) => {
  siteFilter.value = 0
  if (!auth.isSuperAdmin && !auth.hasPermission('analytics:view')) {
    knowledgeScopes.value = emptyKnowledgeScopes()
    return
  }
  try {
    knowledgeScopes.value = await analyticsApi.scopes({ tenantId })
  } catch (error) {
    logError('knowledge/knowledge-dashboard-view', '加载站点范围失败:', error)
    knowledgeScopes.value = emptyKnowledgeScopes()
  }
}

/** 切站只重取跟站的三块：统计、趋势的文档线、最近活动；分类与分块/实体是客户级，不重取 */
const handleSiteChange = async () => {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  loading.value = true
  try {
    await loadStats(tenantId, siteIdParam.value)
    if (dashboardState.value !== 'ok') return
    await Promise.all([
      loadTrend(tenantId, siteIdParam.value),
      loadActivities(tenantId, siteIdParam.value)
    ])
    void loadQaSuggestionPool()
  } finally {
    loading.value = false
  }
}

// 加载全部数据
const loadAll = async (forceSuggestions = false) => {
  const tenantId = requestedTenantId.value
  resetAll()
  if (tenantId === null) return

  loading.value = true
  try {
    // 先落站点档位，跟站的四口才带得对 siteId（分类分布是客户级，不带）
    await loadKnowledgeScopes(tenantId)
    await loadStats(tenantId, siteIdParam.value)
    // 这一家读不到就别再往下问：后三口只会回空，摆出来的「没有数据」是假的
    if (dashboardState.value !== 'ok') return
    await Promise.all([
      loadTrend(tenantId, siteIdParam.value),
      loadCategories(tenantId),
      loadActivities(tenantId, siteIdParam.value)
    ])
    void loadQaSuggestionPool(forceSuggestions)
  } finally {
    loading.value = false
  }
}

// 刷新数据：只有四口都读成时才说「已刷新」，否则把没读上来的名字念出来
const refreshData = async () => {
  if (requestedTenantId.value === null) {
    message.warning('先在右上角选定客户，再刷新')
    return
  }
  message.loading({ content: '正在刷新数据...', key: 'refresh' })
  await loadAll(true)
  if (dashboardState.value === 'unreadable') {
    message.warning({ content: '这一家读不到，屏幕上的数不能当真', key: 'refresh' })
    return
  }
  // 统计这一口整屏失败时，后三口根本没发过请求（loadAll 到这就返回了），不能说「其余部分照旧」
  if (dashboardState.value === 'failed') {
    message.warning({ content: `这一屏一个数都没读到：${readError.value}`, key: 'refresh' })
    return
  }
  const failed: string[] = []
  if (trendState.value === 'failed') failed.push('增长趋势')
  if (categoryState.value === 'failed') failed.push('分类分布')
  if (activityState.value === 'failed') failed.push('最近活动')
  if (failed.length > 0) {
    message.warning({ content: `没读上来：${failed.join('、')}。其余部分照旧`, key: 'refresh' })
    return
  }
  message.success({ content: '数据已刷新', key: 'refresh' })
}

// 根据文档状态推断活动类型（用于时间轴颜色区分）
const inferActivityType = (status: string): string => {
  switch (status) {
    case 'success':
      return 'parsed'
    case 'processing':
      return 'parsing'
    case 'failed':
      return 'failed'
    case 'pending':
      return 'pending'
    default:
      return 'upload'
  }
}

const getActivityColor = (type: string) => {
  const colors: Record<string, string> = {
    upload: 'blue',
    parse: 'green',
    vectorize: 'purple',
    create: 'orange',
    extract: 'cyan',
    parsed: 'green',
    parsing: 'blue',
    failed: 'red',
    pending: 'gray'
  }
  return colors[type] || 'gray'
}

const formatTime = (time: string) => {
  if (!time) return ''
  const date = new Date(time)
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const hours = Math.floor(diff / (1000 * 60 * 60))

  if (hours < 1) return '刚刚'
  if (hours < 24) return `${hours}小时前`
  return `${Math.floor(hours / 24)}天前`
}

const scrollToBottom = () => {
  nextTick(() => {
    if (qaHistoryRef.value) {
      qaHistoryRef.value.scrollTop = qaHistoryRef.value.scrollHeight
    }
  })
}

// AI 智能问答
const askQuestion = () => {
  const tenantId = requestedTenantId.value
  if (!tenantId || !currentQuestion.value.trim() || qaLoading.value) return

  const question = currentQuestion.value.trim()
  currentQuestion.value = ''
  qaLoading.value = true

  const newItem: QAItem = {
    question,
    answer: '',
    references: [],
    streaming: true
  }
  qaHistory.value.push(newItem)
  scrollToBottom()

  const currentIndex = qaHistory.value.length - 1

  stopStream = smartQAApi.streamQA(tenantId, question, 5, {
    onMessage: (content: string) => {
      if (qaHistory.value[currentIndex]) {
        qaHistory.value[currentIndex].answer += content
        scrollToBottom()
      }
    },
    onDone: (references: StreamQAReference[]) => {
      if (qaHistory.value[currentIndex]) {
        qaHistory.value[currentIndex].references = references
        qaHistory.value[currentIndex].streaming = false
      }
      qaLoading.value = false
      stopStream = null
      scrollToBottom()
    },
    onError: (error: Error) => {
      logError('knowledge/knowledge-dashboard-view', '提问失败:', error)
      // GEN-08：后端 error 事件带的是中文原因（问题不能为空/系统异常…），原样展示，别再吞成一句「请稍后重试」
      const reason = error?.message?.trim() || '回答过程中出现错误，请稍后重试'
      if (qaHistory.value[currentIndex]) {
        const item = qaHistory.value[currentIndex]
        item.answer += (item.answer ? '\n\n' : '') + reason
        item.streaming = false
      }
      qaLoading.value = false
      stopStream = null
      message.error(reason)
    }
  })
}

// GEN-08：除了 30 秒空转超时，用户也可以随时手动停止生成，不再只能等
const stopQA = () => {
  if (!stopStream) return
  stopStream()
  stopStream = null
  qaLoading.value = false
  const last = qaHistory.value[qaHistory.value.length - 1]
  if (last && last.streaming) {
    last.streaming = false
    if (!last.answer) {
      last.answer = '已停止生成'
    }
  }
}

const goToUpload = () => {
  router.push('/workspace/knowledge/documents?action=upload')
}

const goToDocuments = () => {
  router.push('/workspace/knowledge/documents')
}

const goToGraph = () => {
  router.push('/workspace/knowledge/graph')
}

const goToCards = () => {
  router.push('/workspace/knowledge/cards')
}

const handleResize = () => {
  trendChart?.resize()
  categoryChart?.resize()
}

watch(requestedTenantId, () => {
  loadAll()
})

onMounted(() => {
  loadAll()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  trendChart?.dispose()
  categoryChart?.dispose()
  if (stopStream) {
    stopStream()
    stopStream = null
  }
})
</script>

<style lang="less" scoped>
.knowledge-dashboard-container {
  background-image: radial-gradient(
    900px 420px at 50% -8%,
    color-mix(in srgb, var(--admin-primary) 6%, transparent),
    transparent 70%
  );

  :deep(.page-title) {
    max-width: 1200px;
    margin: 0 auto 6px;
  }

  :deep(.page-title__text) {
    font-family: var(--admin-font-serif);
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 1px;
  }

  :deep(.page-title__desc) {
    margin-top: 2px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  /* 顶栏右侧：站点选择 + 统计范围 + 刷新，都收成一行小字 */
  .header-tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 10px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);

    .scope-text,
    .scope-note {
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
      white-space: nowrap;
    }

    .scope-note {
      font-size: 11px;
    }

    :deep(.knowledge-site-select) {
      width: 200px;
    }

    :deep(.knowledge-site-select .ant-select-selector) {
      height: 28px !important;
      padding: 0 24px 0 10px !important;
      border-radius: 99px !important;
      border-color: var(--admin-border-soft) !important;
      background: var(--admin-surface) !important;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-secondary);
    }

    :deep(.knowledge-site-select .ant-select-selection-item) {
      line-height: 26px !important;
      font-size: var(--admin-font-size-caption);
    }

    :deep(.refresh-link) {
      height: 28px;
      padding: 0 6px;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
      background: transparent;
      border: none;
      box-shadow: none;

      &:hover:not(:disabled) {
        color: var(--admin-text-primary);
        background: var(--admin-fill-hover);
      }
    }
  }

  .dashboard-content {
    display: flex;
    flex-direction: column;
    max-width: 1200px;
    min-height: calc(100vh - 150px);
    margin: 0 auto;
    padding: 4px 0 8px;
  }

  .scope-hint {
    margin: 0 0 8px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  .scope-alert {
    margin-bottom: 10px;
  }

  /* 指标：一行纯文字，上下细线，不是卡片 */
  .kpis {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    padding: 10px 0 14px;
    border-top: 1px solid var(--admin-border-soft);
    border-bottom: 1px solid var(--admin-border-soft);
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  .kpi {
    display: flex;
    align-items: baseline;
    gap: 7px;
    padding: 0 22px;
    border-right: 1px solid var(--admin-border-soft);

    &:first-child {
      padding-left: 0;
    }

    &:nth-last-child(2) {
      border-right: none;
    }
  }

  .kpi-name {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
  }

  .stat-value,
  .kpi-value {
    font-family: var(--admin-font-serif);
    font-size: 21px;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.3px;
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }

  .kpi em {
    font-style: normal;
    font-size: 11px;
    color: var(--admin-primary);
    white-space: nowrap;
  }

  .scope-line {
    margin-left: auto;
    padding-left: 12px;
    font-size: 11px;
    color: var(--admin-text-muted);
    white-space: nowrap;
  }

  /* 中央问答：整页主角 */
  .qa-stage {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 300px;
    padding: 24px 0 16px;
    text-align: center;
  }

  .qa-intro {
    text-align: center;
    margin-bottom: 22px;
  }

  .qa-title {
    margin: 0 0 6px;
    font-family: var(--admin-font-serif);
    font-size: 30px;
    font-weight: 700;
    letter-spacing: 1px;
    line-height: 1.3;
    color: var(--admin-text-primary);
  }

  .qa-sub {
    margin: 0;
    font-size: var(--admin-font-size-dense);
    line-height: 1.6;
    color: var(--admin-text-muted);
  }

  .qa-empty {
    color: var(--admin-text-muted);
  }

  .qa-history {
    width: 100%;
    max-width: 760px;
    max-height: 34vh;
    overflow-y: auto;
    margin-bottom: 14px;
    padding: 2px 4px 2px 0;
    text-align: left;
  }

  .qa-item {
    margin-bottom: 12px;
    padding: 14px 18px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
    box-shadow: var(--admin-shadow-soft);

    &:last-child {
      margin-bottom: 0;
    }
  }

  .qa-question {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: var(--admin-font-size-caption);
    line-height: 1.6;
    color: var(--admin-text-muted);

    .qa-avatar {
      flex-shrink: 0;
      font-size: 12px;
      color: var(--admin-text-muted);
    }
  }

  .qa-answer {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .qa-badge {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    font-size: 11px;
    font-weight: 600;
    color: var(--admin-primary);
    background: var(--admin-primary-soft);
    border-radius: 8px;
  }

  .qa-answer-content {
    flex: 1;
    min-width: 0;
  }

  .qa-answer-text {
    display: block;
    font-size: var(--admin-font-size-dense);
    line-height: 1.7;
    color: var(--admin-text-secondary);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .qa-references {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }

  .qa-reference-chip {
    padding: 1px 7px;
    font-size: 11px;
    color: var(--admin-primary);
    background: var(--admin-primary-soft);
    border-radius: 5px;
  }

  /* 提问框：白底大圆角，输入与按钮同在一个壳里 */
  .qa-input-wrapper {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 760px;
    padding: 8px 8px 8px 18px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: 16px;
    box-shadow: var(--admin-shadow-soft);
    text-align: left;
    transition: border-color 0.2s, box-shadow 0.2s;

    &:focus-within {
      border-color: var(--admin-primary);
      box-shadow: var(--admin-shadow-hover);
    }

    :deep(.ant-input-search) {
      flex: 1;
      min-width: 0;
    }

    :deep(.ant-input-search .ant-input) {
      height: 40px;
      padding: 0 4px;
      font-size: 15px;
      color: var(--admin-text-primary);
      background: transparent;
      border: none;
      box-shadow: none;
    }

    :deep(.ant-input-search .ant-input::placeholder) {
      color: var(--admin-text-muted);
    }

    :deep(.ant-input-search .ant-input-group-addon) {
      padding: 0;
      background: transparent;
      border: none;
    }

    :deep(.ant-input-search .ant-input-group-addon .ant-btn) {
      height: 40px;
      padding: 0 20px;
      border-radius: 10px;
      font-size: var(--admin-font-size-dense);
      font-weight: 500;
    }

    .qa-stop-btn {
      flex-shrink: 0;
    }
  }

  /* 示例问题与快捷入口：实线是这一家内容生成的提问，虚线是入口 */
  .qa-chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    width: 100%;
    max-width: 760px;
    margin-top: 14px;
  }

  .qa-example {
    padding: 5px 12px;
    font: inherit;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-secondary);
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: 999px;
    cursor: pointer;
    transition: color 0.2s, border-color 0.2s, background 0.2s;

    &:hover:not(:disabled) {
      color: var(--admin-primary);
      border-color: var(--admin-primary-line);
      background: var(--admin-primary-soft);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  .qa-chip-ghost {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 12px;
    font: inherit;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-muted);
    background: transparent;
    border: 1px dashed var(--admin-border-soft);
    border-radius: 999px;
    cursor: pointer;
    transition: color 0.2s, border-color 0.2s;

    &:hover {
      color: var(--admin-primary);
      border-color: var(--admin-primary-line);
    }
  }

  /* 底部动态细条 */
  .activity-card {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    margin-top: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--admin-border-soft);
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
    overflow: hidden;
  }

  .activity-label {
    flex-shrink: 0;
    font-weight: 500;
    color: var(--admin-text-secondary);
  }

  .activity-state,
  .activity-empty {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .activity-ticker {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 22px;
    overflow: hidden;

    .ticker-item {
      overflow: hidden;
      text-overflow: ellipsis;

      b {
        margin-right: 4px;
        font-weight: 500;
        color: var(--admin-text-secondary);
      }
    }
  }

  .analytics-toggle {
    flex-shrink: 0;
    padding: 2px 0;
    font: inherit;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-primary);
    background: transparent;
    border: none;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  /* 数据分析区：默认收起，点开才出现 */
  .analytics-panel {
    margin-top: 14px;
  }

  .analytics-grid {
    display: grid;
    grid-template-columns: 1.4fr 1fr 1fr;
    gap: 14px;
  }

  .panel-card {
    min-width: 0;
    padding: 14px 18px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
    box-shadow: var(--admin-shadow-soft);
  }

  .panel-head h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    margin: 0 0 10px;
    font-size: var(--admin-font-size-body);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  .card-sub {
    font-size: var(--admin-font-size-caption);
    font-weight: 400;
    color: var(--admin-text-muted);
  }

  .chart-container {
    width: 100%;
    height: 260px;

    &.pie-chart {
      height: 260px;
    }
  }

  .chart-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 260px;
    padding: 0;
  }

  .chart-state {
    min-height: 160px;
    padding: 16px;
    font-size: var(--admin-font-size-dense);
    line-height: 1.6;
    color: var(--admin-text-muted);
    text-align: center;
  }

  .status-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;

    .status-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      background: var(--admin-surface-subtle);
      border: 1px solid var(--admin-border-soft);
      border-radius: 10px;
    }

    .status-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      flex-shrink: 0;
      font-size: 16px;
      border-radius: 8px;

      &.parsing {
        color: var(--admin-primary);
        background: var(--admin-primary-soft);
      }

      &.success {
        color: var(--admin-success-text);
        background: var(--admin-success-bg);
      }

      &.vectorized {
        color: var(--admin-ai-text);
        background: var(--admin-ai-bg);
      }

      &.storage {
        color: var(--admin-burn-text);
        background: var(--admin-wait-bg);
      }
    }

    .status-info {
      min-width: 0;
    }

    .status-value {
      font-size: var(--admin-font-size-body);
      font-weight: 600;
      line-height: 1.2;
      color: var(--admin-text-primary);
      font-variant-numeric: var(--admin-font-nums);
    }

    .status-label {
      margin-top: 1px;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
    }
  }
}

@media (max-width: 1100px) {
  .knowledge-dashboard-container {
    .analytics-grid {
      grid-template-columns: 1fr 1fr;
    }

    .status-card {
      grid-column: 1 / -1;
    }

    .status-grid {
      grid-template-columns: 1fr 1fr !important;
    }
  }
}

@media (max-width: 768px) {
  .knowledge-dashboard-container {
    .dashboard-content {
      min-height: 0;
    }

    .kpis {
      gap: 10px 0;
    }

    .kpi {
      flex: 1 1 33%;
      border-right: none;
      padding: 0 10px 0 0;
    }

    .scope-line {
      width: 100%;
      margin-left: 0;
      padding-left: 0;
    }

    .qa-stage {
      padding: 20px 0 8px;
    }

    .qa-title {
      font-size: 22px;
    }

    .qa-history {
      max-height: 42vh;
    }

    .qa-input-wrapper {
      padding-left: 12px;
    }

    .analytics-grid {
      grid-template-columns: 1fr;
    }

    .status-grid {
      grid-template-columns: 1fr !important;
    }
  }
}
</style>
