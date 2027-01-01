<template>
  <div class="knowledge-dashboard-container">
    <div class="kd-content">
      <PageTitle :summary="pageSummary">
        <template #extra>
          <div class="header-tools">
            <UiPopover
              v-if="requestedTenantId !== null && knowledgeScopes.multiSite"
              v-model:open="scopeOpen"
              placement="bottom-end"
              :width="250"
              aria-label="知识统计站点"
            >
              <template #trigger>
                <button type="button" class="glass-control scope-trigger" :aria-expanded="scopeOpen">
                  <span class="scope-trigger__label">{{ knowledgeScopeText }}</span>
                  <DownOutlined class="scope-trigger__chev" />
                </button>
              </template>
              <div class="scope-menu" role="menu">
                <button
                  v-for="option in knowledgeSiteOptions"
                  :key="option.value"
                  type="button"
                  role="menuitemradio"
                  class="scope-menu__item"
                  :aria-checked="siteFilter === option.value"
                  @click="selectSite(option.value)"
                >
                  <span>{{ option.label }}</span>
                  <CheckOutlined v-if="siteFilter === option.value" class="scope-menu__check" />
                </button>
                <p v-if="siteFilter > 0" class="scope-menu__note scope-note">
                  只统计归到该站的文档；未标注站点的存量文档不计入。
                </p>
              </div>
            </UiPopover>
            <a-button
              type="text"
              class="refresh-link ant-btn"
              :loading="loading"
              :disabled="loading"
              @click="refreshData"
            >
              <template #icon><ReloadOutlined /></template>
              刷新
            </a-button>
            <button type="button" class="glass-control sheet-trigger" @click="sheetOpen = true">
              <ClockCircleOutlined />
              动态与说明
              <span v-if="activities.length > 0" class="glass-control__count">{{ activities.length }}</span>
            </button>
          </div>
        </template>
      </PageTitle>

      <!-- 统计范围：一行轻量归属说明，详细口径收进「动态与说明」Sheet -->
      <div class="scope-line">
        <div class="scope-line__main">
          <span class="scope-dot"></span>
          <span class="scope-label">统计范围</span>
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

      <!-- 四张纯白指标卡：文档总数 / 已解析 / 已向量化 / 知识实体 -->
      <div class="kpi-grid">
        <UiStatTile
          v-for="(stat, index) in statsCards"
          :key="stat.key"
          :label="stat.label"
          :value="countText(stat.value)"
          :tone="stat.tone"
          :trend="statTrend(index)"
          :trend-tone="statTrendTone(index)"
        >
          <template #icon><component :is="stat.icon" /></template>
        </UiStatTile>
      </div>

      <!-- 主体：左侧问答主卡，右侧内容分析卡 -->
      <div class="workbench-grid">
        <UiCard class="qa-card" padding="md">
          <template #header>
            <div class="panel-title-group">
              <h3 class="panel-title">向知识库提问</h3>
              <p class="panel-sub">用日常说法提问，回答会标明来自哪份文档。</p>
            </div>
            <button type="button" class="ghost-control" @click="goToUpload">
              <PlusOutlined />
              上传文档
            </button>
          </template>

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

          <template v-if="!qaBlockedLine && qaExamples.length > 0">
            <div class="suggest-label">试试这样问</div>
            <div class="qa-chips">
              <button
                v-for="(example, index) in qaExamples"
                :key="index"
                type="button"
                class="qa-example"
                :disabled="qaLoading"
                @click="askExample(example)"
              >
                <span>{{ example }}</span>
                <RightOutlined class="qa-example__arrow" />
              </button>
            </div>
          </template>

          <div class="answer-line">
            <div v-if="qaHistory.length === 0 && !qaLoading" class="qa-intro">
              <MessageOutlined class="qa-intro__icon" />
              <strong class="qa-intro__title">回答和引用出处会显示在这里</strong>
              <p class="qa-empty">{{ qaHint }}</p>
            </div>

            <div v-else class="qa-history" ref="qaHistoryRef">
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
          </div>

          <div class="qa-links">
            <button type="button" class="link-btn" @click="goToDocuments">资料库</button>
            <button type="button" class="link-btn" @click="goToGraph">知识图谱</button>
            <button type="button" class="link-btn" @click="goToCards">知识卡片</button>
          </div>
        </UiCard>

        <UiCard class="analysis-card" padding="md">
          <template #header>
            <div class="analysis-head">
              <div class="panel-title-group">
                <h3 class="panel-title">内容分析</h3>
                <p class="panel-sub">趋势与分类分布</p>
              </div>
              <UiSegmented v-model="analysisView" :options="analysisOptions" aria-label="分析视图" />
            </div>
          </template>

          <div class="analysis-panes">
            <div class="chart-pane" :class="{ 'is-active': analysisView === 'trend' }" data-pane="trend">
              <div v-if="trendNotice" class="chart-state">{{ trendNotice }}</div>
              <div v-else-if="trendData.length > 0" ref="trendChartRef" class="chart-container"></div>
              <UiEmpty v-else size="sm" :title="trendEmptyText" description="上传文档或生成卡片后会出现在这里">
                <template #icon><LineChartOutlined /></template>
              </UiEmpty>
            </div>

            <div class="chart-pane" :class="{ 'is-active': analysisView === 'category' }" data-pane="category">
              <div v-if="pieNotice" class="chart-state">{{ pieNotice }}</div>
              <div v-else-if="categories.length > 0" ref="categoryChartRef" class="chart-container"></div>
              <UiEmpty v-else size="sm" title="这一家还没有分过类的知识内容" description="给文档或卡片指定分类后会显示分布">
                <template #icon><PieChartOutlined /></template>
              </UiEmpty>
            </div>
          </div>

          <template #footer>
            <div class="analysis-foot">
              <small>{{ lastUpdatedText }}</small>
              <button type="button" class="link-btn sheet-trigger" @click="sheetOpen = true">
                动态与说明
                <RightOutlined class="link-btn__chev" />
              </button>
            </div>
          </template>
        </UiCard>
      </div>
    </div>

    <!-- 动态与说明：最近活动 / 处理状态 / 数据口径全部收进居中玻璃 Sheet -->
    <UiSheet v-model:open="sheetOpen" title="动态与说明" :width="468" confirm-text="完成" @confirm="sheetOpen = false">
      <section class="sheet-section">
        <h4 class="sheet-section__label">最近活动</h4>
        <div class="sheet-list activity-card">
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
        </div>
      </section>

      <section class="sheet-section">
        <h4 class="sheet-section__label">处理状态</h4>
        <div class="sheet-list status-grid">
          <div class="status-cell">
            <strong class="status-value">{{ countText(parseStats.total) }}</strong>
            <small class="status-label">总文档数</small>
          </div>
          <div class="status-cell">
            <strong class="status-value">{{ countText(parseStats.success) }}</strong>
            <small class="status-label">已解析</small>
          </div>
          <div class="status-cell">
            <strong class="status-value">{{ countText(parseStats.vectorized) }}</strong>
            <small class="status-label">已向量化</small>
          </div>
          <div class="status-cell">
            <strong class="status-value">{{ countText(parseStats.chunks) }}</strong>
            <small class="status-label">知识分块</small>
          </div>
        </div>
      </section>

      <section class="sheet-section">
        <h4 class="sheet-section__label">数据口径与说明</h4>
        <div class="help-text">
          <p>{{ scopeNotice }}</p>
          <p>文档三项（总数、已解析、已向量化）按当前统计范围统计；知识分块为整个客户级共享。</p>
          <p>近 7 天趋势按自然日统计（含今天），知识卡片为整个客户级数据。</p>
          <p>问答应引用当前客户的知识内容，并标注来源文档；未选定客户时不会发起请求。</p>
        </div>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch, markRaw } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import type { ECharts } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  ReloadOutlined,
  FileTextOutlined,
  DatabaseOutlined,
  CheckCircleOutlined,
  ShareAltOutlined,
  UserOutlined,
  PlusOutlined,
  RightOutlined,
  DownOutlined,
  CheckOutlined,
  MessageOutlined,
  ClockCircleOutlined,
  LineChartOutlined,
  PieChartOutlined
} from '@ant-design/icons-vue'
import { knowledgeStatsApi, knowledgeCategoryApi, knowledgeDocumentApi, smartQAApi } from '../../api/knowledge'
import type { StreamQAReference, KnowledgeCategoryStats } from '../../api/knowledge'
import { analyticsApi, type AnalyticsScopes, type AnalyticsSiteScope } from '../../api/analytics'
import { useAuthStore } from '../../stores/auth'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiStatTile, UiSegmented, UiSheet, UiPopover, UiEmpty } from '../../components/ui'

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
const scopeOpen = ref(false)
const sheetOpen = ref(false)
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

const analysisView = ref<'trend' | 'category'>('trend')
const analysisOptions = [
  { label: '趋势', value: 'trend' },
  { label: '分类', value: 'category' }
]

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
  { key: 'documents', label: '文档总数', value: null as number | null, tone: 'blue' as const, icon: markRaw(FileTextOutlined) },
  { key: 'parsed', label: '已解析', value: null as number | null, tone: 'green' as const, icon: markRaw(CheckCircleOutlined) },
  { key: 'vectorized', label: '已向量化', value: null as number | null, tone: 'indigo' as const, icon: markRaw(DatabaseOutlined) },
  { key: 'entities', label: '知识实体', value: null as number | null, tone: 'orange' as const, icon: markRaw(ShareAltOutlined) }
])

/** 近 7 天新增文档数，挂在「文档总数」后面当变化量；没有趋势数据就不显示 */
const trendAddedText = computed(() => {
  if (trendData.value.length === 0) return ''
  const added = trendData.value.reduce((sum, item) => sum + (item.documents || 0), 0)
  return `+${added} · 7天`
})

const trendAddedTone = computed<'up' | 'neutral'>(() => {
  if (trendData.value.length === 0) return 'neutral'
  const added = trendData.value.reduce((sum, item) => sum + (item.documents || 0), 0)
  return added > 0 ? 'up' : 'neutral'
})

function percentText(part: number | null | undefined, total: number | null | undefined): string {
  if (part === null || part === undefined || !total || total <= 0) return ''
  return `${Math.round((part / total) * 100)}%`
}

function statTrend(index: number): string {
  if (index === 0) return trendAddedText.value
  if (index === 1) return percentText(parseStats.success, parseStats.total)
  if (index === 2) return percentText(parseStats.vectorized, parseStats.total)
  return ''
}

function statTrendTone(index: number): 'up' | 'neutral' {
  if (index === 0) return trendAddedTone.value
  return statTrend(index) ? 'up' : 'neutral'
}

/** 页头一句状态摘要：让用户不读数字卡也知道这一家现在什么状态 */
const pageSummary = computed(() => {
  if (requestedTenantId.value === null) {
    return auth.isSuperAdmin ? '尚未选定客户 · 暂不读取任何数据' : '登录信息缺少客户编号 · 暂不读取数据'
  }
  if (dashboardState.value === 'unreadable') return '这一家的知识库数据暂时读不到'
  if (dashboardState.value === 'failed') return '知识库读数未完成，可刷新重试'
  if (dashboardState.value === 'loading' || dashboardState.value === 'idle') return '正在读取知识库数据…'
  const total = parseStats.total ?? 0
  if (total <= 0) return '还没有文档 · 上传资料后即可开始提问与分类'
  const parts = [`${countText(total)} 份文档`]
  if (parseStats.success === total) parts.push('全部解析完成')
  else parts.push(`已解析 ${countText(parseStats.success)}`)
  if (parseStats.vectorized === total) parts.push('全部向量化完成')
  else parts.push(`已向量化 ${countText(parseStats.vectorized)}`)
  if (activities.value.length > 0) parts.push(lastUpdatedText.value)
  return parts.join(' · ')
})

const lastUpdatedText = computed(() => {
  const latest = activities.value.find(item => item.time)
  if (!latest) return '暂无最近更新'
  return `最近更新 ${formatTime(latest.time)}`
})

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
      itemGap: 16,
      textStyle: { color: 'rgba(60, 60, 67, 0.73)', fontSize: 11.5 }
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
      data: dates,
      axisLine: { lineStyle: { color: 'rgba(60, 60, 67, 0.18)' } },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(60, 60, 67, 0.1)' } }
    },
    series: [
      {
        name: '文档',
        type: 'line',
        smooth: true,
        data: documents,
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(0, 113, 236, 0.24)' },
            { offset: 1, color: 'rgba(0, 113, 236, 0.03)' }
          ])
        },
        itemStyle: { color: '#0071ec' }
      },
      {
        name: '卡片',
        type: 'line',
        smooth: true,
        data: cards,
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(48, 161, 78, 0.24)' },
            { offset: 1, color: 'rgba(48, 161, 78, 0.03)' }
          ])
        },
        itemStyle: { color: '#30a14e' }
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
    color: ['#0071ec', '#5856d6', '#30a14e', '#b76300', '#00a3a3', '#d6457a'],
    tooltip: {
      trigger: 'item'
    },
    legend: {
      orient: 'vertical',
      right: 10,
      top: 'center',
      textStyle: { color: 'rgba(60, 60, 67, 0.73)', fontSize: 11.5 }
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
          borderColor: '#ffffff',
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

const selectSite = (value: number) => {
  scopeOpen.value = false
  if (siteFilter.value === value) return
  siteFilter.value = value
  void handleSiteChange()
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

watch(analysisView, async () => {
  await nextTick()
  handleResize()
})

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
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 124px);
  padding: 0;
  background: transparent;
  overflow: visible;
}

.kd-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  min-height: 0;

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

.header-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

/* 玻璃控件：只用于工具栏 / 浮层触发器，不用于内容卡片 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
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

  &:hover {
    background: var(--ui-control-bg);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &__count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
    font-variant-numeric: tabular-nums;
  }
}

.scope-trigger {
  max-width: 240px;

  &__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__chev {
    flex: none;
    font-size: 10px;
    color: var(--ui-label-3);
  }
}

.refresh-link.ant-btn {
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg);
  }
}

.scope-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px;

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: 12.5px;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-fill);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: -1px;
    }
  }

  &__check {
    flex: none;
    font-size: 12px;
    color: var(--ui-accent-text);
  }

  &__note {
    margin: 4px 8px 4px;
    padding-top: 6px;
    font-size: 11.5px;
    line-height: 1.5;
    color: var(--ui-label-2);
    border-top: 1px solid var(--ui-hairline);
  }
}

/* 统计范围：一行归属说明 */
.scope-line {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 0 2px;

  &__main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
}

.scope-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-accent);
}

.scope-label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
  white-space: nowrap;
}

.scope-text {
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label);
}

.scope-note {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.scope-hint {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  color: var(--ui-label-2);
}

.scope-alert {
  margin: 0;
  border-radius: 12px;
}

/* 四张纯白指标卡 */
.kpi-grid {
  display: grid;
  flex: none;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

/* 主体：左问答，右内容分析 */
.workbench-grid {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1.45fr) minmax(310px, 0.82fr);
  gap: 14px;
  align-items: stretch;
  min-height: 0;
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

.ghost-control {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

/* 智能问答主卡 */
.qa-card {
  min-height: 420px;

  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
}

.qa-input-wrapper {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;

  :deep(.ant-input-search) {
    flex: 1;
    min-width: 0;
  }

  :deep(.ant-input-search .ant-input) {
    height: 36px;
    padding: 0 12px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field) 0 0 var(--ui-radius-field);
    box-shadow: none;
  }

  :deep(.ant-input-search .ant-input:hover) {
    border-color: var(--ui-accent);
  }

  :deep(.ant-input-search .ant-input:focus),
  :deep(.ant-input-search .ant-input-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }

  :deep(.ant-input-search .ant-input::placeholder) {
    color: var(--ui-placeholder);
  }

  :deep(.ant-input-search .ant-input-group-addon) {
    background: transparent;
  }

  :deep(.ant-input-search .ant-input-group-addon .ant-btn) {
    height: 36px;
    padding: 0 14px;
    color: #ffffff;
    font-size: var(--ui-font-body);
    font-weight: 500;
    background: var(--ui-accent-fill);
    border: 0;
    border-radius: 0 var(--ui-radius-field) var(--ui-radius-field) 0;
    box-shadow: none;
  }

  :deep(.ant-input-search .ant-input-group-addon .ant-btn:hover) {
    background: var(--ui-accent-hover);
  }

  .qa-stop-btn {
    flex: none;
  }
}

.suggest-label {
  margin: 14px 2px 7px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.qa-chips {
  display: grid;
  flex: none;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.qa-example {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 8px 11px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1.4;
  text-align: left;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 10px;
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__arrow {
    flex: none;
    color: var(--ui-label-3);
    font-size: 11px;
  }

  &:hover:not(:disabled) {
    background: var(--ui-surface-subtle);
    box-shadow: var(--ui-shadow-card);
  }

  &:active:not(:disabled) {
    transform: scale(0.975);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

/* 回答区：纯白底上的浅灰分组，不做玻璃 */
.answer-line {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 120px;
  margin-top: 14px;
  padding: 12px 13px;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
}

.qa-intro {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 0;
  padding: 8px;
  text-align: center;

  &__icon {
    margin-bottom: 4px;
    color: var(--ui-label-3);
    font-size: 18px;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }
}

.qa-empty {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.55;
}

.qa-history {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding-right: 4px;
  overflow-y: auto;
}

.qa-item {
  padding: 12px 13px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
  animation: kd-answer-in 0.34s var(--ui-ease-spring) both;
}

@keyframes kd-answer-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.99);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.qa-question {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  line-height: 1.55;
}

.qa-avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  color: var(--ui-label-2);
  font-size: 11px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 50%;
}

.qa-answer {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.qa-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  color: var(--ui-accent-text);
  font-size: 11px;
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 8px;
}

.qa-answer-content {
  flex: 1;
  min-width: 0;
}

.qa-answer-text {
  display: block;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: 1.65;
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
  padding: 2px 8px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  background: var(--ui-accent-soft);
  border-radius: 6px;
}

.qa-links {
  display: flex;
  flex: none;
  align-items: center;
  gap: 14px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 24px;
  padding: 0 2px;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 4px;
  }

  &__chev {
    color: var(--ui-label-3);
    font-size: 10px;
  }
}

/* 内容分析卡 */
.analysis-card {
  min-height: 420px;

  :deep(.ui-card__header) {
    align-items: center;
  }

  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  :deep(.ui-card__footer) {
    margin-top: 10px;
  }
}

.analysis-head {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.analysis-panes {
  position: relative;
  flex: 1;
  min-height: 240px;
}

.chart-pane {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  opacity: 0;
  pointer-events: none;
  transform: translateY(6px) scale(0.99);
  transition:
    opacity 0.22s ease,
    transform 0.3s var(--ui-ease-spring);

  &.is-active {
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
}

.chart-container {
  flex: 1;
  width: 100%;
  min-height: 200px;
}

.chart-state {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  text-align: center;
}

.analysis-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  small {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }
}

/* Sheet 内分组 */
.sheet-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sheet-section__label {
  margin: 0 0 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.sheet-list {
  overflow: hidden;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid var(--ui-glass-border);
  border-radius: 12px;
  box-shadow: inset 0 1px 0 var(--ui-glass-highlight);
}

/* 最近活动 */
.activity-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 76px;
  padding: 12px 14px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  text-align: center;
}

.activity-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.activity-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 7px 11px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }
}

.activity-dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--ui-label-3);

  &.dot-blue,
  &.dot-cyan {
    background: var(--ui-accent);
  }

  &.dot-green {
    background: var(--ui-green-text);
  }

  &.dot-red {
    background: var(--ui-danger-text);
  }

  &.dot-orange {
    background: var(--ui-orange-text);
  }

  &.dot-purple {
    background: #5856d6;
  }

  &.dot-gray {
    background: var(--ui-label-3);
  }
}

.activity-body {
  flex: 1;
  min-width: 0;
}

.activity-title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  word-break: break-word;

  b {
    margin-right: 2px;
    color: var(--ui-label);
    font-weight: 600;
  }
}

.activity-time {
  margin-top: 1px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.activity-empty {
  display: block;
  padding: 18px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  text-align: center;
}

/* 处理状态 2×2 */
.status-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.status-cell {
  padding: 9px 11px;

  &:nth-child(even) {
    border-left: 1px solid var(--ui-hairline);
  }

  &:nth-child(n + 3) {
    border-top: 1px solid var(--ui-hairline);
  }
}

.status-value {
  display: block;
  color: var(--ui-label);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.status-label {
  display: block;
  margin-top: 1px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
}

.help-text {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;

  p {
    margin: 0 0 6px;
  }

  p:last-child {
    margin-bottom: 0;
  }
}

@media (max-width: 1100px) {
  .knowledge-dashboard-container {
    min-height: 0;
  }

  .workbench-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .qa-card,
  .analysis-card {
    min-height: 0;
  }

  .analysis-panes {
    min-height: 220px;
  }
}

@media (max-width: 768px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .qa-chips {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .qa-item {
    animation: none;
  }

  .chart-pane {
    transition: none;
  }
}
</style>
