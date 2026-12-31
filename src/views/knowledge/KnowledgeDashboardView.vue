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
      <!-- 统计范围：一条轻量工具条，范围在左、归属说明在右 -->
      <div class="scope-bar">
        <div class="scope-bar__main">
          <span class="scope-bar__dot"></span>
          <span class="scope-bar__label">统计范围</span>
          <span v-if="requestedTenantId !== null" class="scope-text">{{ knowledgeScopeText }}</span>
          <span v-if="siteFilter > 0" class="scope-note">只统计归到该站的文档；未标注站点的存量文档不计入。</span>
        </div>
        <p class="scope-hint">{{ scopeNotice }}</p>
      </div>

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

      <!-- 四张 KPI 白卡：顺序固定为 文档总数 / 已解析 / 已向量化 / 知识实体 -->
      <div class="kpi-grid">
        <div v-for="(stat, index) in statsCards" :key="stat.key" class="kpi-card">
          <div class="kpi-head">
            <span class="kpi-icon" :style="{ color: stat.tone, background: stat.bg }">
              <component :is="stat.icon" />
            </span>
            <span class="kpi-name">{{ stat.label }}</span>
          </div>
          <div class="kpi-value-row">
            <b class="stat-value">{{ countText(stat.value) }}</b>
            <span v-if="index === 0 && trendAddedText" class="kpi-extra">{{ trendAddedText }}</span>
            <span
              v-else-if="index === 1 && percentText(parseStats.success, parseStats.total)"
              class="kpi-extra"
            >
              解析率 {{ percentText(parseStats.success, parseStats.total) }}
            </span>
            <span
              v-else-if="index === 2 && percentText(parseStats.vectorized, parseStats.total)"
              class="kpi-extra"
            >
              向量化率 {{ percentText(parseStats.vectorized, parseStats.total) }}
            </span>
          </div>
          <div v-if="index === 1 || index === 2" class="kpi-progress">
            <i
              :style="{
                width: (index === 1
                  ? percentText(parseStats.success, parseStats.total)
                  : percentText(parseStats.vectorized, parseStats.total)) || '0%',
                background: stat.tone
              }"
            ></i>
          </div>
        </div>
      </div>

      <!-- 主体：左问答主区，右侧最近活动 + 处理状态 -->
      <div class="workbench-grid">
        <section class="panel-card qa-card">
          <div class="panel-head">
            <div class="panel-title-group">
              <h3 class="panel-title"><RobotOutlined class="title-icon" />智能问答</h3>
              <p class="panel-sub">回答只引用当前客户的知识内容，并标注来源</p>
            </div>
          </div>

          <div v-if="qaHistory.length === 0 && !qaLoading" class="qa-intro">
            <h4 class="qa-title">今天想从知识库里找什么？</h4>
            <p class="qa-empty">{{ qaHint }}</p>
          </div>

          <div v-if="qaHistory.length > 0 || qaLoading" class="qa-history" ref="qaHistoryRef">
            <div v-for="(item, index) in qaHistory" :key="index" class="qa-item">
              <div class="qa-question">
                <span class="qa-avatar"><UserOutlined /></span>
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

          <!-- 示例问题只从这一家客户真实内容里生成；虚线 chip 是快捷入口 -->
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
        </section>

        <!-- 中间列：趋势与分类上下叠放，与左右两列同高，避免页中空出一块 -->
        <div class="middle-stack">
          <section class="panel-card chart-card">
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">增长趋势</h3>
                <p class="panel-sub">
                  近 7 天（含今天）· 文档：{{ knowledgeScopeText }} · 卡片：客户级
                </p>
              </div>
            </div>
            <div v-if="trendNotice" class="chart-empty chart-state">{{ trendNotice }}</div>
            <div v-else-if="trendData.length > 0" ref="trendChartRef" class="chart-container"></div>
            <a-empty v-else :description="trendEmptyText" class="chart-empty" />
          </section>

          <section class="panel-card chart-card">
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">分类分布</h3>
                <p class="panel-sub">客户级</p>
              </div>
            </div>
            <div v-if="pieNotice" class="chart-empty chart-state">{{ pieNotice }}</div>
            <div v-else-if="categories.length > 0" ref="categoryChartRef" class="chart-container pie-chart"></div>
            <a-empty v-else description="这一家还没有分过类的知识内容" class="chart-empty" />
          </section>
        </div>

        <div class="side-stack">
          <section class="panel-card activity-card">
            <div class="panel-head activity-head">
              <h3 class="panel-title">最近活动</h3>
              <span class="panel-sub">最近上传的文档</span>
            </div>
            <div v-if="activityNotice" class="activity-state">{{ activityNotice }}</div>
            <ul v-else-if="activities.length > 0" class="activity-list">
              <li v-for="activity in activities" :key="activity.id" class="activity-item">
                <span class="activity-dot" :class="`dot-${getActivityColor(activity.type)}`"></span>
                <div class="activity-body">
                  <div class="activity-title">
                    <b>{{ activity.userName }}</b> {{ activity.title }}
                  </div>
                  <div class="activity-time">{{ formatTime(activity.time) }}</div>
                </div>
              </li>
            </ul>
            <span v-else class="activity-empty">最近没有新动态</span>
          </section>

          <section class="panel-card status-card">
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">处理状态概览</h3>
                <p class="panel-sub">文档三项：{{ knowledgeScopeText }} · 知识分块：客户级</p>
              </div>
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
          </section>
        </div>
      </div>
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
  if (!trendChartRef.value) return
  const echarts = await loadECharts()
  if (!trendChartRef.value) return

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
            { offset: 0, color: 'rgba(36, 91, 255, 0.28)' },
            { offset: 1, color: 'rgba(36, 91, 255, 0.04)' }
          ])
        },
        itemStyle: { color: '#245bff' }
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
  if (!categoryChartRef.value) return
  const echarts = await loadECharts()
  if (!categoryChartRef.value) return

  if (categoryChart) {
    categoryChart.dispose()
  }

  categoryChart = echarts.init(categoryChartRef.value)

  const data = categories.value.map(cat => ({
    value: cat.totalCount || 0,
    name: cat.name
  }))

  categoryChart.setOption({
    color: ['#245bff', '#7c3aed', '#52c41a', '#fa8c16', '#13c2c2', '#eb2f96'],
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
  padding: 0;
  display: flex;
  flex-direction: column;
  height: calc(100vh - 124px);
  min-height: 660px;

  :deep(.page-title) {
    flex: none;
  }

  /* 顶栏右侧：站点选择 + 刷新，收成一行小工具 */
  .header-tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;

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
      padding: 0 8px;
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
    flex: 1;
    flex-direction: column;
    gap: 12px;
    margin: 0;
    padding: 0;
    min-height: 0;
  }

  /* 统计范围：一条轻量工具条，范围在左、归属说明在右 */
  .scope-bar {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 16px;
    padding: 6px 12px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: 10px;
  }

  .scope-bar__main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }

  .scope-bar__dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--admin-primary);
  }

  .scope-bar__label {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
  }

  .scope-text {
    font-size: var(--admin-font-size-dense);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  .scope-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  .scope-hint {
    margin: 0;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-muted);
  }

  .scope-alert {
    margin: 0;
  }

  /* 核心指标：四张等宽白卡 */
  .kpi-grid {
    display: grid;
    flex: none;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }

  .kpi-card {
    min-width: 0;
    padding: 10px 14px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
    box-shadow: var(--admin-shadow-soft);
    transition: box-shadow 0.18s ease;

    &:hover {
      box-shadow: var(--admin-shadow-hover);
    }
  }

  .kpi-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;
  }

  .kpi-icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    font-size: 13px;
    border-radius: 7px;
  }

  .kpi-name {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
  }

  .kpi-value-row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
  }

  .stat-value {
    font-family: var(--admin-font-family);
    font-size: 22px;
    font-weight: 600;
    line-height: 1.15;
    letter-spacing: -0.2px;
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }

  .kpi-extra {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
    font-variant-numeric: var(--admin-font-nums);
    white-space: nowrap;
  }

  .kpi-progress {
    height: 3px;
    margin-top: 6px;
    border-radius: 999px;
    background: var(--admin-surface-subtle);
    overflow: hidden;

    i {
      display: block;
      height: 100%;
      border-radius: inherit;
      transition: width 0.3s ease;
    }
  }

  /* 通用白卡 */
  .panel-card {
    min-width: 0;
    padding: 13px 16px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
    box-shadow: var(--admin-shadow-soft);
  }

  .panel-head {
    display: flex;
    flex: none;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 10px;
  }

  .panel-title-group {
    min-width: 0;
  }

  .panel-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    line-height: 1.5;
    color: var(--admin-text-primary);
  }

  .title-icon {
    font-size: 14px;
    color: var(--admin-primary);
  }

  .panel-sub {
    margin: 4px 0 0;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-muted);
  }

  /* 主体三列：问答 / 趋势+分类 / 活动+状态，三列同高铺满剩余一屏 */
  .workbench-grid {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1.45fr) minmax(0, 1.05fr) minmax(0, 0.95fr);
    gap: 12px;
    align-items: stretch;
    min-height: 0;
  }

  .middle-stack,
  .side-stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    min-height: 0;
  }

  /* 智能问答卡 */
  .qa-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow: hidden;

    .panel-head {
      margin-bottom: 0;
    }
  }

  .qa-intro {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 12px 16px;
    text-align: center;
    background: var(--admin-surface-subtle);
    border: 1px dashed var(--admin-border-soft);
    border-radius: 12px;
    overflow: auto;
  }

  .qa-title {
    margin: 0 0 8px;
    font-family: var(--admin-font-family);
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    line-height: 1.5;
    color: var(--admin-text-primary);
  }

  .qa-empty {
    margin: 0;
    font-size: var(--admin-font-size-dense);
    line-height: 1.6;
    color: var(--admin-text-secondary);
  }

  .qa-history {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    padding-right: 4px;
  }

  .qa-item {
    padding: 14px 16px;
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
    border-radius: 12px;
  }

  .qa-question {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 10px;
    font-size: var(--admin-font-size-dense);
    font-weight: 500;
    line-height: 1.6;
    color: var(--admin-text-primary);
  }

  .qa-avatar {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    margin-top: 1px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: 50%;
  }

  .qa-answer {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .qa-badge {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    font-size: var(--admin-font-size-caption);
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
    line-height: 1.75;
    color: var(--admin-text-secondary);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .qa-references {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }

  .qa-reference-chip {
    padding: 2px 8px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-primary);
    background: var(--admin-primary-soft);
    border-radius: 6px;
  }

  .qa-input-wrapper {
    display: flex;
    align-items: center;
    gap: 8px;

    :deep(.ant-input-search) {
      flex: 1;
      min-width: 0;
    }

    :deep(.ant-input-search .ant-input) {
      height: 38px;
      padding: 0 12px;
      font-size: var(--admin-font-size-body);
      color: var(--admin-text-primary);
      background: var(--admin-surface-subtle);
      border-color: var(--admin-border-soft);
    }

    :deep(.ant-input-search .ant-input:focus),
    :deep(.ant-input-search .ant-input-focused) {
      background: var(--admin-surface);
      border-color: var(--admin-primary);
      box-shadow: 0 0 0 2px var(--admin-primary-soft);
    }

    :deep(.ant-input-search .ant-input::placeholder) {
      color: var(--admin-text-muted);
    }

    :deep(.ant-input-search .ant-input-group-addon) {
      background: transparent;
    }

    :deep(.ant-input-search .ant-input-group-addon .ant-btn) {
      height: 38px;
      padding: 0 16px;
      font-size: var(--admin-font-size-body);
      font-weight: 500;
    }

    .qa-stop-btn {
      flex: none;
    }
  }

  /* 示例问题与快捷入口：实线是这一家内容生成的提问，虚线是入口 */
  .qa-chips {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 0;
  }

  .qa-example {
    padding: 4px 10px;
    font: inherit;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-secondary);
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
    border-radius: 999px;
    cursor: pointer;
    transition: color 0.18s, border-color 0.18s, background 0.18s;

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
    padding: 4px 10px;
    font: inherit;
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    color: var(--admin-text-muted);
    background: transparent;
    border: 1px dashed var(--admin-border-soft);
    border-radius: 999px;
    cursor: pointer;
    transition: color 0.18s, border-color 0.18s;

    &:hover {
      color: var(--admin-primary);
      border-color: var(--admin-primary-line);
    }
  }

  /* 最近活动：清单位置，不做底部滚动 */
  .activity-card {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .activity-head {
    align-items: baseline;
    margin-bottom: 8px;

    .panel-sub {
      margin: 0;
    }
  }

  .activity-list {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    margin: 0;
    padding: 0 4px 0 0;
    overflow-y: auto;
    list-style: none;
  }

  .activity-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 7px 0;
    border-bottom: 1px dashed var(--admin-border-soft);

    &:first-child {
      padding-top: 0;
    }

    &:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
  }

  .activity-dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--admin-text-muted);

    &.dot-blue,
    &.dot-cyan {
      background: var(--admin-primary);
    }

    &.dot-green {
      background: var(--admin-success-text);
    }

    &.dot-red {
      background: var(--admin-danger-text);
    }

    &.dot-orange {
      background: var(--admin-burn-text);
    }

    &.dot-purple {
      background: var(--admin-ai-text);
    }

    &.dot-gray {
      background: var(--admin-text-muted);
    }
  }

  .activity-body {
    flex: 1;
    min-width: 0;
  }

  .activity-title {
    font-size: var(--admin-font-size-dense);
    line-height: 1.5;
    color: var(--admin-text-secondary);
    word-break: break-word;

    b {
      margin-right: 2px;
      font-weight: 600;
      color: var(--admin-text-primary);
    }
  }

  .activity-time {
    margin-top: 2px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    font-variant-numeric: var(--admin-font-nums);
  }

  .activity-state {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 12px 14px;
    text-align: center;
    font-size: var(--admin-font-size-dense);
    line-height: 1.6;
    color: var(--admin-text-secondary);
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
    border-radius: 10px;
  }

  .activity-empty {
    display: block;
    padding: 16px 0;
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-muted);
    text-align: center;
  }

  /* 处理状态概览 */
  .status-card {
    flex: none;
    padding: 11px 14px;
  }

  .status-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .status-item {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 7px 8px;
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
    border-radius: 10px;
  }

  .status-icon {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    font-size: 13px;
    border-radius: 7px;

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
    font-family: var(--admin-font-family);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }

  .status-label {
    margin-top: 2px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  /* 趋势与分类：上下叠在中间列，卡片随视口拉伸 */
  .chart-card {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: 12px 14px;
    overflow: hidden;

    .panel-head {
      margin-bottom: 6px;
    }
  }

  .chart-container {
    flex: 1;
    width: 100%;
    min-height: 110px;
  }

  .chart-empty {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 0;
  }

  .chart-state {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 12px;
    font-size: var(--admin-font-size-dense);
    line-height: 1.6;
    color: var(--admin-text-muted);
    text-align: center;
  }
}

@media (max-width: 1100px) {
  .knowledge-dashboard-container {
    height: auto;
    min-height: 0;

    .workbench-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .middle-stack {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .chart-container,
    .chart-empty,
    .chart-state {
      min-height: 190px;
    }

    .side-stack {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .qa-intro {
      min-height: 140px;
    }
  }
}

@media (max-width: 768px) {
  .knowledge-dashboard-container {
    .kpi-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .middle-stack,
    .side-stack {
      grid-template-columns: 1fr;
    }

    .scope-bar {
      align-items: flex-start;
    }
  }
}

@media (max-width: 560px) {
  .knowledge-dashboard-container {
    .kpi-grid {
      grid-template-columns: 1fr;
    }
  }
}
</style>
