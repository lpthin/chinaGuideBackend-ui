<template>
  <div class="dashboard">
    <PageTitle />

    <!-- 平台档：超管未选客户，整页是跨客户的平台总览；点客户行后切租户，这里换成租户视角 -->
    <PlatformOverview v-if="isPlatformMode" />

    <template v-else>
      <!-- 数字带：窗口概览。窗口控件只影响趋势与窗口类读数，口径差异收在 ⓘ -->
      <section class="metric-band">
        <div class="mb-head">
          <div class="mb-title">
            站点流量 · 近 {{ trendDays }} 天概览
            <span class="mb-scope">{{ trafficScopeText }}</span>
            <span v-if="trendCard.data" class="mb-range">{{ trendCard.data.from }} ~ {{ trendCard.data.to }}</span>
          </div>
          <div class="mb-tools">
            <!-- 这里只管流量类数字；内容类卡仍是客户级，不跟这个选择器混读（V260 §5.3） -->
            <a-select
              v-if="trafficScopes.multiSite"
              v-model:value="siteFilter"
              :options="siteOptions"
              class="mb-site-select"
              size="small"
              aria-label="站点流量范围"
              @change="handleSiteChange"
            />
            <a-radio-group v-model:value="trendDays" size="small" button-style="solid" class="chart-toggle">
              <a-radio-button :value="7">7天</a-radio-button>
              <a-radio-button :value="30">30天</a-radio-button>
              <a-radio-button :value="180">半年</a-radio-button>
            </a-radio-group>
            <a-tooltip>
              <template #title>
                与「经营大盘」同一口径：PV 来自门户前端埋点；搜索爬虫只计搜索引擎分类（不含 AI 抓取），AI 抓取单列；人工浏览与抓取不可相加。默认窗口同为近 30 天、全部语言，同站点可直接对账
              </template>
              <span class="note-dot"><InfoCircleOutlined /></span>
            </a-tooltip>
          </div>
        </div>
        <div class="hero-metrics">
          <div class="hm"><b>{{ fmt(pvToday) }}</b><span>今日浏览</span></div>
          <div class="hm"><b>{{ fmt(pvWindow) }}</b><span>近 {{ trendDays }} 天浏览</span></div>
          <div class="hm"><b>{{ fmt(searchWindow) }}</b><span>搜索爬虫命中</span></div>
          <div class="hm hm--ai"><b>{{ fmt(aiWindow) }}</b><span>AI 爬虫命中</span></div>
        </div>
      </section>

      <!-- 趋势 + 待办并排：左边看效果，右边看今天要处理什么 -->
      <div class="main-grid">
        <section class="hero-card">
          <div class="card-head">
            <h3 class="card-title">访问趋势</h3>
            <span class="card-caption">{{ trafficScopeText }} · 埋点浏览与爬虫抓取分开算</span>
          </div>
          <div class="hero-body">
            <div v-if="trendCard.loading && !trendCard.data" class="chart-skeleton">
              <i></i><i></i><i></i>
            </div>
            <div v-else-if="trendCard.denied" class="hero-state hero-state--denied">当前账号没有访问趋势的查看权限</div>
            <div v-else-if="trendCard.error" class="hero-state hero-state--error" :title="trendCard.error">
              读取失败
              <a-button size="small" type="link" @click.stop="loadTrend">重试</a-button>
            </div>
            <template v-else>
              <div ref="trendChartRef" class="hero-chart"></div>
              <div v-if="trendCard.data && trendCard.data.empty" class="hero-empty">
                {{ trafficScopeText }} · 近 {{ trendDays }} 天没有采集到访问数据
              </div>
            </template>
          </div>
        </section>

        <aside class="todo-card">
          <div class="card-head">
            <h3 class="card-title">待办</h3>
            <span class="card-caption">审核优先 · 客户全部内容</span>
          </div>
          <div class="todo-main">
            <div class="todo-num">{{ statsCard.data ? formatMoney(statsCard.data.pendingReview) : '—' }}</div>
            <div class="todo-meta">
              <ClockCircleOutlined />
              <span>待审核</span>
            </div>
            <a-button type="primary" class="todo-btn" @click="goto('workspace-review')">
              去审核
            </a-button>
          </div>
          <div class="todo-links">
            <button class="todo-link" @click="goto('workspace-portal-analytics', { tab: 'citations' })">
              <span>引用与来源</span>
              <ArrowRightOutlined />
            </button>
            <button class="todo-link" @click="goto('workspace-geo-diagnostic', { tab: 'campaign' })">
              <span>GEO 战役</span>
              <ArrowRightOutlined />
            </button>
            <button class="todo-link" @click="goto('workspace-publish')">
              <span>发布记录</span>
              <ArrowRightOutlined />
            </button>
          </div>
        </aside>
      </div>

      <!-- 效果记分板：五块不等宽，主效果在前，语义色只走左侧细条 -->
      <section class="stat-row">
        <div class="stat-tile stat-tile--citation" @click="goto('workspace-portal-analytics', { tab: 'citations' })">
          <div class="st-head">
            <span class="st-icon"><RobotOutlined /></span>
            <span class="st-label">被 AI 引用</span>
            <a-tooltip v-if="citation.data">
              <template #title>
                <span>数据来自 GEO 诊断轮次（非全站埋点）<template v-if="citation.data.summary && citation.data.summary.probeCount > 0 && citation.data.summary.lastProbedAt">，截至 {{ formatDateTime(citation.data.summary.lastProbedAt) }}</template></span>
                <br v-if="citation.data.notice" />
                <span v-if="citation.data.notice">{{ citation.data.notice }}</span>
                <br v-if="citation.data.summary && citation.data.summary.lastProbeNotice" />
                <span v-if="citation.data.summary && citation.data.summary.lastProbeNotice">{{ citation.data.summary.lastProbeNotice }}</span>
              </template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="citation.loading && !citation.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="citation.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="citation.error" class="st-state st-state--error" :title="citation.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadCitation">重试</a-button>
          </div>
          <template v-else-if="citation.data">
            <template v-if="citation.data.summary">
              <div v-if="citation.data.summary.probeCount > 0" class="st-value">
                <span class="st-num">{{ formatMoney(citation.data.summary.citedCallCount) }}</span>
                <span class="st-unit">次</span>
              </div>
              <div v-else class="st-value"><span class="st-plain">未探测</span></div>
              <div class="st-sub" v-if="citation.data.summary.probeCount > 0">
                诊断 {{ citation.data.summary.probeCount }} 轮 · 对象 {{ citation.data.summary.citedTargets }}/{{ citation.data.summary.totalTargets }}
              </div>
              <div class="st-sub" v-else>还没发起过任何一轮引用探测</div>
            </template>
            <div v-else class="st-value">
              <span class="st-plain">{{ citation.data.notice || '当前客户还没有可统计的站点' }}</span>
            </div>
            <div v-if="citationDefaultSiteNote" class="st-sub st-sub--scope">{{ citationDefaultSiteNote }}</div>
          </template>
        </div>

        <div class="stat-tile stat-tile--bot" @click="goto('workspace-portal-analytics')">
          <div class="st-head">
            <span class="st-icon"><GlobalOutlined /></span>
            <span class="st-label">搜索引擎收录抓取</span>
            <a-tooltip>
              <template #title>服务端按 User-Agent 识别的搜索引擎抓取命中（只计 search-engine 分类），与经营大盘「AI 抓取与爬虫」里的搜索引擎收录同口径；不是页面浏览量，也不是搜索排名</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="botCard.loading && !botCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="botCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="botCard.error" class="st-state st-state--error" :title="botCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadBot">重试</a-button>
          </div>
          <template v-else-if="botCard.data">
            <div class="st-value">
              <span class="st-num">{{ formatMoney(searchEngineHits) }}</span>
              <span class="st-unit">次</span>
            </div>
            <div class="st-sub">近 {{ trendDays }} 天命中 · {{ trafficScopeText }}</div>
          </template>
        </div>

        <div class="stat-tile stat-tile--today" @click="goto('workspace-portal-analytics')">
          <div class="st-head">
            <span class="st-icon"><EyeOutlined /></span>
            <span class="st-label">今日访问</span>
            <i class="live-dot" title="每分钟自动刷新"></i>
            <a-tooltip v-if="todayCard.data">
              <template #title>门户前端埋点 · 今日 {{ todayCard.data.from }} · {{ trafficScopeText }} · 每分钟自动刷新</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="todayCard.loading && !todayCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="todayCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="todayCard.error" class="st-state st-state--error" :title="todayCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadToday">重试</a-button>
          </div>
          <template v-else-if="todayCard.data">
            <template v-if="!todayCard.data.empty">
              <div class="st-value">
                <span class="st-num">{{ formatMoney(todayCard.data.pageviews) }}</span>
                <span class="st-unit">次浏览</span>
              </div>
              <div class="st-sub">独立访客 {{ formatMoney(todayCard.data.uniqueVisitors) }}</div>
            </template>
            <div v-else class="st-value"><span class="st-plain">今日暂未采集到浏览</span></div>
          </template>
        </div>

        <div class="stat-tile stat-tile--geo" @click="goto('workspace-geo-diagnostic', { tab: 'campaign' })">
          <div class="st-head">
            <span class="st-icon"><ThunderboltOutlined /></span>
            <span class="st-label">GEO 诊断</span>
            <a-tooltip v-if="geoCard.data && geoCard.data.report">
              <template #title>截至轮次完成时刻 {{ formatDateTime(geoCard.data.report.generatedAt) }}；比率明细在报告页</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="geoCard.loading && !geoCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="geoCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="geoCard.error" class="st-state st-state--error" :title="geoCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadGeo">重试</a-button>
          </div>
          <template v-else-if="geoCard.data">
            <template v-if="geoCard.data.report">
              <div class="st-value">
                <span class="st-num">#{{ geoCard.data.runId }}</span>
              </div>
              <div class="st-sub">
                提问 {{ geoCard.data.report.callCount }} 次 · 失败 {{ geoCard.data.report.failedCallCount }}
                <a class="inline-link" @click.stop="goto('workspace-geo-campaign-report', { runId: String(geoCard.data.runId) })">看报告 →</a>
              </div>
            </template>
            <template v-else>
              <div class="st-value"><span class="st-plain">{{ geoCard.data.notice || '还没有跑完过 GEO 诊断' }}</span></div>
              <div class="st-sub">
                <a class="inline-link" @click.stop="goto('workspace-geo-diagnostic', { tab: 'campaign' })">去跑一轮 →</a>
              </div>
            </template>
          </template>
        </div>

        <div class="stat-tile stat-tile--seo" @click="goto('workspace-geo-diagnostic', { tab: 'seo', section: 'crawlability' })">
          <div class="st-head">
            <span class="st-icon"><SafetyCertificateOutlined /></span>
            <span class="st-label">SEO 体检</span>
            <a-tooltip v-if="seoCard.data && !seoCard.data.neverRun">
              <template #title>体检于 {{ formatDateTime(seoCard.data.measuredAt) }}；六项判据明细在体检页</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="seoCard.loading && !seoCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="seoCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="seoCard.error" class="st-state st-state--error" :title="seoCard.error">读取失败</div>
          <template v-else-if="seoCard.data">
            <div v-if="seoCard.data.neverRun" class="st-value">
              <span class="st-plain">没跑过体检</span>
            </div>
            <template v-else>
              <div class="st-value">
                <span class="st-num">{{ seoPass }}</span>
                <span class="st-unit">/ {{ seoCard.data.items.length }} 项通过</span>
              </div>
              <div class="seo-dots">
                <i
                  v-for="item in seoCard.data.items"
                  :key="item.checkKey"
                  class="seo-dot"
                  :class="`seo-dot--${(item.verdict || 'NOT_MEASURED').toLowerCase()}`"
                  :title="`${item.label || item.checkKey}：${item.verdictLabel || item.verdict}`"
                ></i>
              </div>
            </template>
          </template>
        </div>
      </section>

      <!-- 内容生产线：三段用箭头表达管线，而不是三个等分按钮 -->
      <section class="prod-line">
        <div class="card-head">
          <h3 class="card-title">内容生产线</h3>
          <span class="card-caption">热词 → 成文 → 发布 · 客户全部内容</span>
        </div>
        <div class="pl-body">
          <button class="pb-seg" @click="goto('workspace-content-studio', { tab: 'topics', view: 'keywords' })">
            <span class="pb-label">热词库</span>
            <span class="pb-num">{{ kwCard.data ? formatMoney(kwCard.data.total) : '—' }}</span>
            <span class="pb-sub" v-if="kwCard.data">已成文 {{ kwCard.data.stage_articled }}</span>
          </button>
          <span class="pl-arrow"><ArrowRightOutlined /></span>
          <button class="pb-seg" @click="goto('workspace-articles')">
            <span class="pb-label">篇文章</span>
            <span class="pb-num">{{ statsCard.data ? formatMoney(statsCard.data.totalArticles) : '—' }}</span>
            <span class="pb-sub" v-if="statsCard.data">今日 {{ statsCard.data.todayCount }} · 本月 {{ statsCard.data.monthCount }}</span>
          </button>
          <span class="pl-arrow"><ArrowRightOutlined /></span>
          <button class="pb-seg" @click="goto('workspace-publish')">
            <span class="pb-label">平台发布</span>
            <span class="pb-num">
              <span class="ok">{{ publishCard.data ? formatMoney(publishCard.data.successCount) : '—' }}</span>
              <span class="pb-unit">成</span>
              <span class="bad">{{ publishCard.data ? formatMoney(publishCard.data.failedCount) : '' }}</span>
              <span v-if="publishCard.data" class="pb-unit">败</span>
            </span>
            <span class="pb-sub" v-if="publishCard.data">按发布任务计数 · 累计 {{ publishCard.data.total }}</span>
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  RobotOutlined,
  GlobalOutlined,
  EyeOutlined,
  ThunderboltOutlined,
  SafetyCertificateOutlined,
  InfoCircleOutlined,
  ClockCircleOutlined,
  ArrowRightOutlined,
} from '@ant-design/icons-vue'
import { dashboardApi, keywordApi, publishApi } from '../../api'
import { citationApi, type CitationLatestSummary } from '../../api/citation'
import { analyticsApi, type AnalyticsBotSummary, type AnalyticsOverview, type AnalyticsScopes, type AnalyticsSiteScope, type AnalyticsTrendResult } from '../../api/analytics'
import { geoCrawlabilityApi, type CrawlabilitySnapshot } from '../../api/geoCrawlability'
import { geoCampaignApi, type GeoLatestReport } from '../../api/geoCampaign'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { useAdminSkinStore } from '../../stores/adminSkin'
import type { DashboardStats } from '../../types/workspace'
import { formatDateTime, formatMoney } from '@/utils/format'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import PlatformOverview from './PlatformOverview.vue'

const router = useRouter()
const auth = useAuthStore()
const skinStore = useAdminSkinStore()

interface Card<T> { loading: boolean; error: string | null; data: T | null; denied: boolean }
const newCard = <T>(): Card<T> => reactive({ loading: false, error: null, data: null, denied: false })

async function loadCard<T>(card: Card<T>, fn: () => Promise<T>) {
  card.loading = true
  card.error = null
  card.denied = false
  try {
    card.data = await fn()
  } catch (error) {
    logError('workspace/dashboard-view', '卡片数据加载失败:', error)
    card.error = describeHttpError(error)
    card.data = null
  } finally {
    card.loading = false
  }
}

/**
 * 这一块的接口后端按权限码执法（analytics:view / seo:audit:view / geo:report:view）。
 * 明知这个账号进不来还去发请求，换来的是一屏「读取失败」：租户以为系统坏了，
 * 真实原因只是「没有这块权限」。所以先按码判定，不给权限就不发请求、也不谎报失败。
 * 码与后端 @RequirePermission 对齐，超管照旧直接放行。
 */
function loadIfAllowed<T>(card: Card<T>, permissionCode: string, fn: () => Promise<T>) {
  if (auth.isSuperAdmin || auth.hasPermission(permissionCode)) return loadCard(card, fn)
  card.loading = false
  card.error = null
  card.data = null
  card.denied = true
  return Promise.resolve()
}

const citation = newCard<CitationLatestSummary>()
const botCard = newCard<AnalyticsBotSummary>()
const todayCard = newCard<AnalyticsOverview>()
const seoCard = newCard<CrawlabilitySnapshot>()
const geoCard = newCard<GeoLatestReport>()
const kwCard = newCard<{ total: number; stage_new: number; stage_suggested: number; stage_articled: number }>()
const statsCard = newCard<DashboardStats>()
const publishCard = newCard<{ total: number; successCount: number; failedCount: number }>()
const trendCard = newCard<AnalyticsTrendResult>()

/**
 * 「站点流量」分区的范围（V260 §5.3）：与访问统计页同一个 `analytics/scopes` 口。
 * 0 = 全部站点；多站客户由后端 `defaultScope` 给 all，单站客户落到该站。
 * 加载失败时退回 all（与改造前的客户全量口径一致），不拦住其它卡片。
 */
function emptyScopes(): AnalyticsScopes {
  return { sites: [], defaultSiteId: null, defaultScope: 'all', multiSite: false, allSitesLabel: '全部站点' }
}
const trafficScopes = ref<AnalyticsScopes>(emptyScopes())
const siteFilter = ref(0)
/** 默认窗口与「经营大盘」一致（近 30 天，含今天），同站点同区间默认读数可直接对账 */
const trendDays = ref(30)
const siteIdParam = computed(() => (siteFilter.value > 0 ? siteFilter.value : undefined))
const selectedTrafficSite = computed<AnalyticsSiteScope | null>(
  () => trafficScopes.value.sites.find(site => site.id === siteFilter.value) ?? null,
)
const siteOptions = computed(() => [
  { label: trafficScopes.value.allSitesLabel || '全部站点', value: 0 },
  ...trafficScopes.value.sites.map(site => ({
    label: site.primary ? `${site.name}（主站）` : site.name,
    value: site.id,
  })),
])
/** 数字旁必须写清范围：all 档写「合计 N 个站」，单站档写站名（与访问统计页同一句话） */
const trafficScopeText = computed(() => {
  if (trafficScopes.value.multiSite && siteFilter.value === 0) {
    return trafficScopes.value.allSitesLabel
      || `全部站点（合计 ${trafficScopes.value.sites.length} 个站）`
  }
  return selectedTrafficSite.value?.name || trafficScopes.value.allSitesLabel || '全部站点'
})
/** 引用探测按站记录，all 档没法合计：固定默认站，并把「看的是哪家」写在卡片上 */
const citationDefaultSiteNote = computed(() => {
  if (!trafficScopes.value.multiSite || siteFilter.value !== 0) return ''
  const name = citation.data?.siteName
  return name ? `引用监测按站记录，当前显示默认站「${name}」` : ''
})

/** 平台档 = 超管且没选租户：/portal、/analytics、/geoseo 口在这一档全部调不动（Spec-I Q2a） */
const isPlatformMode = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

function currentTenantId(): number | undefined {
  return auth.selectedTenantId ?? undefined
}

function toDayParam(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function windowDays(days: number): { from: string; to: string } {
  const to = new Date()
  // 按日历日回退（与经营大盘 dayjs().subtract(days-1,'day') 同一算法），跨夏令时也不会少一天
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1))
  return { from: toDayParam(from), to: toDayParam(to) }
}

const searchEngineHits = computed(() => {
  const slice = botCard.data?.slices?.find(s => s.botCategory === 'search-engine')
  return slice ? slice.hits : 0
})

const seoPass = computed(() =>
  (seoCard.data?.items || []).filter(i => i.verdict === 'PASS').length
)

function fmt(v: number | null): string {
  return v === null ? '—' : formatMoney(v)
}

const pvToday = computed(() =>
  todayCard.data && !todayCard.data.empty ? todayCard.data.pageviews : null
)

function trendSum(key: 'pageviews' | 'uniqueVisitors' | 'botHits' | 'aiCrawlerHits' | 'searchEngineHits'): number | null {
  const points = trendCard.data?.points
  if (!points) return null
  return points.reduce((acc, p) => acc + (p[key] || 0), 0)
}
const pvWindow = computed(() => trendSum('pageviews'))
const searchWindow = computed(() => trendSum('searchEngineHits'))
const aiWindow = computed(() => trendSum('aiCrawlerHits'))

const loadCitation = () => loadIfAllowed(citation, 'analytics:view', () =>
  citationApi.summaryLatest(siteIdParam.value ? { siteId: siteIdParam.value } : {}))
const loadBot = () => loadIfAllowed(botCard, 'analytics:view', () =>
  analyticsApi.bot({ tenantId: currentTenantId(), siteId: siteIdParam.value, ...windowDays(trendDays.value) }))
const loadToday = () => {
  const day = toDayParam(new Date())
  return loadIfAllowed(todayCard, 'analytics:view', () =>
    analyticsApi.overview({ tenantId: currentTenantId(), siteId: siteIdParam.value, from: day, to: day }))
}
const loadSeo = () => loadIfAllowed(seoCard, 'seo:audit:view', () => geoCrawlabilityApi.latest())
const loadGeo = () => loadIfAllowed(geoCard, 'geo:report:view', () => geoCampaignApi.latestReport())
const loadKeywords = () => loadCard(kwCard, () => keywordApi.getLibraryStats(currentTenantId()))
const loadStats = () => loadCard(statsCard, () => dashboardApi.getStats(currentTenantId()))
const loadPublish = () => loadCard(publishCard, () => publishApi.recordStats({ tenantId: currentTenantId() }))
const loadTrend = () => loadIfAllowed(trendCard, 'analytics:view', () =>
  analyticsApi.trend({ tenantId: currentTenantId(), siteId: siteIdParam.value, ...windowDays(trendDays.value) }))

/** 先取站点范围再发流量请求：siteId 由所选档位决定，不能等页面画完才补 */
async function loadTrafficScopes(): Promise<void> {
  if (!auth.isSuperAdmin && !auth.hasPermission('analytics:view')) {
    trafficScopes.value = emptyScopes()
    siteFilter.value = 0
    return
  }
  try {
    const result = await analyticsApi.scopes({ tenantId: currentTenantId() })
    trafficScopes.value = result
    siteFilter.value = result.multiSite ? 0 : (result.defaultSiteId ?? result.sites[0]?.id ?? 0)
  } catch (error) {
    logError('workspace/dashboard-view', '统计范围加载失败:', error)
    trafficScopes.value = emptyScopes()
    siteFilter.value = 0
  }
}

/** 切站只换流量类四块（今日/爬虫/趋势/引用）；内容类与诊断卡不跟着动 */
async function handleSiteChange() {
  await Promise.all([loadCitation(), loadBot(), loadToday(), loadTrend()])
  nextTick(renderTrendChart)
}

const trendChartRef = ref<HTMLElement>()
let trendChart: ECharts | null = null
let trendObserver: ResizeObserver | null = null

/** 图表颜色也从令牌读，页面与图不再各挑一支蓝；令牌没加载时用兜底值（单测环境无 getComputedStyle 取值） */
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

async function renderTrendChart() {
  const result = trendCard.data
  if (!trendChartRef.value || !result) return
  const echarts = await loadECharts()
  if (!trendChartRef.value || !trendCard.data) return
  if (!trendChart) {
    trendChart = echarts.init(trendChartRef.value)
    // 卡片列宽由 grid 决定，进页那一下量到的宽度可能还不是最终值：跟着容器尺寸走，避免画布比内容区宽出去把末位刻度裁掉
    if (typeof ResizeObserver !== 'undefined') {
      trendObserver = new ResizeObserver(() => trendChart?.resize())
      trendObserver.observe(trendChartRef.value)
    }
  }
  const points = result.points || []
  const dates = points.map(p => p.date.slice(5))
  const cPrimary = cssVar('--admin-primary', '#1890ff')
  const cText2 = cssVar('--admin-text-secondary', '#8c8c8c')
  const cMuted = cssVar('--admin-text-muted', '#bfbfbf')
  const cAi = cssVar('--admin-ai-text', '#7c3aed')
  const cLine = cssVar('--admin-border-soft', '#f0f0f0')
  const cSurface = cssVar('--admin-surface', '#ffffff')
  const area = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: withAlpha(cPrimary, 0.14) },
    { offset: 1, color: withAlpha(cPrimary, 0) },
  ])
  const option: EChartsOption = {
    animationDuration: 500,
    tooltip: {
      trigger: 'axis',
      backgroundColor: cSurface,
      borderColor: cLine,
      borderWidth: 1,
      textStyle: { color: cssVar('--admin-text-primary', '#1a1a1a'), fontSize: 12 },
      padding: [10, 14],
      extraCssText: 'box-shadow: 0 6px 18px rgba(0, 0, 0, 0.08); border-radius: 8px;',
    },
    legend: {
      data: ['浏览量', '独立访客', 'bot 抓取', 'AI 抓取'],
      right: 0,
      top: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 18,
      textStyle: { color: cText2, fontSize: 12 },
    },
    grid: { left: 8, right: 8, top: 40, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dates,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cText2, fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: cLine, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cText2, fontSize: 12 },
    },
    series: [
      {
        name: '浏览量', type: 'line', smooth: 0.35, data: points.map(p => p.pageviews),
        lineStyle: { color: cPrimary, width: 2 }, itemStyle: { color: cPrimary },
        showSymbol: false, areaStyle: { color: area },
      },
      {
        name: '独立访客', type: 'line', smooth: 0.35, data: points.map(p => p.uniqueVisitors),
        lineStyle: { color: cText2, width: 1.5 }, itemStyle: { color: cText2 },
        showSymbol: false,
      },
      {
        name: 'bot 抓取', type: 'line', smooth: 0.35, data: points.map(p => p.botHits),
        lineStyle: { color: cMuted, width: 1.5, type: 'dashed' }, itemStyle: { color: cMuted },
        showSymbol: false,
      },
      {
        name: 'AI 抓取', type: 'line', smooth: 0.35, data: points.map(p => p.aiCrawlerHits),
        lineStyle: { color: cAi, width: 1.5, type: 'dashed' }, itemStyle: { color: cAi },
        showSymbol: false,
      },
    ],
  }
  trendChart.setOption(option, { notMerge: true })
}

watch(trendDays, async () => {
  await Promise.all([loadTrend(), loadBot()])
  nextTick(renderTrendChart)
})

const handleResize = () => trendChart?.resize()

function goto(name: string, params?: Record<string, string>) {
  if (name === 'workspace-geo-campaign-report' && params?.runId) {
    router.push({ name, params: { runId: params.runId } })
    return
  }
  router.push({ name, query: params })
}

// AC-4：轮询只打「今日访问」这一个口；平台档与离页即停
let pollTimer: ReturnType<typeof setInterval> | null = null
function startPolling() {
  stopPolling()
  if (isPlatformMode.value) return
  pollTimer = setInterval(() => {
    loadToday()
  }, 60_000)
}
function stopPolling() {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function refreshAll() {
  stopPolling()
  if (isPlatformMode.value) return
  // 站点范围先落定再发流量口，否则第一屏会按上一家的档位读数
  await loadTrafficScopes()
  await Promise.all([
    loadCitation(),
    loadBot(),
    loadToday(),
    loadSeo(),
    loadGeo(),
    loadKeywords(),
    loadStats(),
    loadPublish(),
    loadTrend(),
  ])
  nextTick(renderTrendChart)
  startPolling()
}

watch(() => auth.selectedTenantId, refreshAll)
// 换肤后趋势图跟着新令牌重画：图表颜色只在 renderTrendChart 里读一次 CSS 变量
watch(() => skinStore.skin, () => nextTick(renderTrendChart))

onMounted(() => {
  refreshAll()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  stopPolling()
  window.removeEventListener('resize', handleResize)
  trendObserver?.disconnect()
  trendObserver = null
  trendChart?.dispose()
  trendChart = null
})
</script>

<style lang="less" scoped>
.dashboard {
  width: 100%;
  min-height: 100%;
}

/* ---------- 通用卡头 ---------- */

.card-head {
  display: flex;
  align-items: baseline;
  gap: var(--admin-space-1);
  margin-bottom: var(--admin-space-2);
}

.card-title {
  margin: 0;
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.card-caption {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.note-dot {
  color: var(--admin-text-muted);
  cursor: help;
  font-size: var(--admin-font-size-caption);
  line-height: 1;

  &:hover { color: var(--admin-primary); }
}

/* ---------- 数字带 ---------- */

.metric-band {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  padding: var(--admin-space-2) var(--admin-space-3) 14px;
  margin-bottom: var(--admin-space-2);
  animation: enter 0.4s ease both;
  animation-delay: 0s;
}

.mb-head {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
  flex-wrap: wrap;
  padding-bottom: 12px;
}

.mb-title {
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  color: var(--admin-text-primary);
  display: flex;
  align-items: baseline;
  gap: var(--admin-space-1);
  flex: 1;
  min-width: 0;

  .mb-range {
    font-size: var(--admin-font-size-caption);
    font-weight: 400;
    color: var(--admin-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mb-scope {
    font-size: var(--admin-font-size-caption);
    font-weight: 400;
    color: var(--admin-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

:deep(.mb-site-select) {
  width: 200px;

  .ant-select-selection-item {
    font-size: var(--admin-font-size-caption);
  }
}

.mb-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hero-metrics {
  display: flex;
  align-items: stretch;

  .hm {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding-left: var(--admin-space-3);

    & + .hm { border-left: 1px solid var(--admin-border-soft); }

    b {
      font-size: var(--admin-font-size-display-xl);
      line-height: 1.1;
      font-weight: 700;
      color: var(--admin-text-primary);
      font-variant-numeric: var(--admin-font-nums);
    }

    span {
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-secondary);
    }

    &--ai b { color: var(--admin-ai-text); }
  }
}

:deep(.chart-toggle) {
  .ant-radio-button-wrapper {
    background: var(--admin-surface);
    border-color: var(--admin-border-soft);
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);

    &:not(.ant-radio-button-wrapper-checked):hover { color: var(--admin-primary); }
  }

  .ant-radio-button-wrapper-checked {
    background: var(--admin-primary);
    border-color: var(--admin-primary);
    color: #fff;
  }
}

/* ---------- 趋势 + 待办 ---------- */

.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: var(--admin-space-2);
  margin-bottom: var(--admin-space-2);
  align-items: stretch;
}

.hero-card,
.todo-card {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  padding: var(--admin-space-2) var(--admin-space-3);
  min-width: 0;
  animation: enter 0.4s ease both;
}

.hero-card {
  animation-delay: 0.05s;
  display: flex;
  flex-direction: column;
}

.todo-card {
  animation-delay: 0.1s;
  display: flex;
  flex-direction: column;
}

.hero-body {
  position: relative;
  flex: 1;
  min-height: 0;
}

.hero-chart {
  height: 264px;
  width: 100%;
}

.hero-state {
  height: 264px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);

  &--error { color: var(--admin-danger-text); }
  /* 没有权限不是坏了：灰色说「这块不给这个账号看」，别用报错的红去骗运营 */
  &--denied { color: var(--admin-text-muted); }
}

.hero-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  background: var(--admin-surface);
}

/* 骨架屏：数据没到也不摆一句「加载中…」 */
.chart-skeleton {
  height: 264px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--admin-space-2);
  padding: var(--admin-space-2) 0;

  i {
    display: block;
    height: 10px;
    border-radius: 4px;
    background: var(--admin-surface-subtle);
    animation: shimmer 1.4s ease-in-out infinite;
  }

  i:nth-child(1) { width: 62%; }
  i:nth-child(2) { width: 88%; }
  i:nth-child(3) { width: 46%; }
}

/* 待办卡 */
.todo-main {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
  padding-bottom: var(--admin-space-2);
  border-bottom: 1px solid var(--admin-border-soft);
}

.todo-num {
  font-size: var(--admin-font-size-display-xl);
  line-height: 1;
  font-weight: 700;
  color: var(--admin-warning-text);
  font-variant-numeric: var(--admin-font-nums);
}

.todo-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-right: auto;
}

.todo-btn {
  border-radius: 6px;
}

.todo-links {
  display: flex;
  flex-direction: column;
  padding-top: var(--admin-space-1);
}

.todo-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-1);
  border: none;
  background: transparent;
  padding: 10px 4px;
  border-radius: 6px;
  font-family: inherit;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;

  & + .todo-link { border-top: 1px solid var(--admin-border-soft); }

  :deep(.anticon) { color: var(--admin-text-muted); font-size: 12px; }

  &:hover {
    background: var(--admin-surface-subtle);
    color: var(--admin-primary);

    :deep(.anticon) { color: var(--admin-primary); }
  }
}

/* ---------- 效果记分板 ---------- */

.stat-row {
  display: grid;
  grid-template-columns: 1.35fr 1fr 1fr 1.15fr 1.15fr;
  gap: var(--admin-space-2);
  margin-bottom: var(--admin-space-2);
}

.stat-tile {
  --tile-color: var(--admin-text-secondary);
  position: relative;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-left: 3px solid var(--tile-color);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  padding: 14px var(--admin-space-2) var(--admin-space-2);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  cursor: pointer;
  animation: enter 0.4s ease both;
  transition: border-color 0.18s ease, background 0.18s ease;

  &:hover {
    background: var(--admin-surface-subtle);

    .st-arrow { opacity: 1; transform: translateX(0); }
  }

  .st-head {
    display: flex;
    align-items: center;
    gap: 6px;

    .st-icon {
      font-size: 15px;
      color: var(--tile-color);
      display: flex;
      align-items: center;
    }

    .st-label {
      font-size: var(--admin-font-size-caption);
      font-weight: 600;
      color: var(--admin-text-secondary);
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .st-note {
      color: var(--admin-text-muted);
      font-size: var(--admin-font-size-caption);
      cursor: help;

      &:hover { color: var(--tile-color); }
    }
  }

  .st-arrow {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    opacity: 0;
    transform: translateX(-4px);
    transition: opacity 0.18s ease, transform 0.18s ease;
  }

  .live-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--admin-success-text);
    animation: livePulse 1.8s ease-in-out infinite;
  }

  .st-value {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-height: 38px;

    .st-num {
      font-size: var(--admin-font-size-display-lg);
      font-weight: 700;
      color: var(--admin-text-primary);
      line-height: 1.1;
      font-variant-numeric: var(--admin-font-nums);
    }

    .st-unit {
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-secondary);
    }

    .st-plain {
      font-size: var(--admin-font-size-body);
      font-weight: 600;
      color: var(--admin-text-primary);
      line-height: 1.5;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
  }

  .st-sub {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
    line-height: 1.5;

    &--scope {
      color: var(--admin-text-muted);
    }

    .inline-link {
      color: var(--tile-color);
      font-weight: 600;
      cursor: pointer;
      margin-left: 4px;
      white-space: nowrap;
    }
  }

  .st-state {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
    padding: 14px 0;

    &--error { color: var(--admin-danger-text); }
    &--denied { color: var(--admin-text-muted); }
  }

  .st-loading {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 0 14px;

    i {
      display: block;
      height: 10px;
      border-radius: 4px;
      background: var(--admin-surface-subtle);
      animation: shimmer 1.4s ease-in-out infinite;
    }

    i:nth-child(1) { width: 46%; }
    i:nth-child(2) { width: 72%; }
  }

  .seo-dots {
    display: flex;
    gap: 6px;

    .seo-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--admin-text-muted);
      transition: transform 0.18s ease;
      cursor: help;

      &:hover { transform: scale(1.25); }

      &--pass { background: var(--admin-success-text); }
      &--warn { background: var(--admin-warning-text); }
      &--fail { background: var(--admin-danger-text); }
    }
  }

  &--citation { --tile-color: var(--admin-ai-text); animation-delay: 0.15s; }
  &--bot { --tile-color: var(--admin-primary); animation-delay: 0.18s; }
  &--today { --tile-color: var(--admin-success-text); animation-delay: 0.21s; }
  &--geo { --tile-color: var(--admin-warning-text); animation-delay: 0.24s; }
  &--seo { --tile-color: var(--admin-text-secondary); animation-delay: 0.27s; }
}

/* ---------- 内容生产线 ---------- */

.prod-line {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  padding: var(--admin-space-2) var(--admin-space-3);
  animation: enter 0.4s ease both;
  animation-delay: 0.3s;
}

.pl-body {
  display: grid;
  /* 箭头列加宽到 36px，给分段悬浮底色的左扩留出余量，不会顶到箭头 */
  grid-template-columns: 1fr 36px 1fr 36px 1fr;
  align-items: center;
}

.pl-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.pb-seg {
  border: none;
  background: transparent;
  /* 悬浮底色往左多探出去一截，文字仍与卡片标题左对齐，避免底色紧贴文字显得死板 */
  padding: var(--admin-space-1) var(--admin-space-2) var(--admin-space-1) 12px;
  margin-left: -12px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-family: inherit;
  border-radius: 10px;
  transition: background 0.18s ease;

  &:hover { background: var(--admin-surface-subtle); }

  .pb-label {
    font-size: var(--admin-font-size-caption);
    font-weight: 600;
    color: var(--admin-text-secondary);
  }

  .pb-num {
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    color: var(--admin-text-primary);
    line-height: 1.2;
    font-variant-numeric: var(--admin-font-nums);
    display: flex;
    align-items: baseline;
    gap: 3px;

    .pb-unit {
      font-size: var(--admin-font-size-caption);
      font-weight: 400;
      color: var(--admin-text-secondary);
    }

    .pb-unit + .bad { margin-left: var(--admin-space-1); }

    .ok { color: var(--admin-success-text); }
    .bad { color: var(--admin-danger-text); }
  }

  .pb-sub {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }
}

@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

@keyframes livePulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(82, 196, 26, 0.4); }
  55% { box-shadow: 0 0 0 5px rgba(82, 196, 26, 0); }
}

@media (max-width: 1280px) {
  .stat-row {
    grid-template-columns: repeat(3, 1fr);
  }

  .main-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero-metrics {
    flex-wrap: wrap;
    gap: var(--admin-space-2);

    .hm {
      flex: 1 1 40%;
      padding-left: 0;

      & + .hm { border-left: none; }
    }
  }
}

@media (max-width: 768px) {
  .stat-row {
    grid-template-columns: 1fr;
  }

  .pl-body {
    grid-template-columns: 1fr;
    gap: var(--admin-space-1);

    .pl-arrow { transform: rotate(90deg); }
  }

  .hero-metrics .hm b { font-size: var(--admin-font-size-display-lg); }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
