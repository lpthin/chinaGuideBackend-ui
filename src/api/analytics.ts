import http from './http'

/**
 * 门户访问统计（后台报表）。
 *
 * 两个口径来自两套采集，接口层面就是两组字段，前端不得把它们加成一个数字：
 * - 人工浏览（pageviews / uniqueVisitors / avgDurationMs / pages）＝门户前端埋点；
 * - 抓取（bot 分组、trend.aiCrawlerHits）＝服务端按 User-Agent 识别，
 *   后端只能看到 /robots.txt、/sitemap.xml、/llms.txt 与门户公开 API，
 *   所以它表示「抓了 SEO 文件 / 抓了门户接口」，不是页面浏览量。
 */
export interface AnalyticsRangeParams {
  tenantId?: number | null
  /** 不传 = 全部已交付站；语言筛选必须同时传 siteId */
  siteId?: number
  locale?: string
  from?: string
  to?: string
}

/** 本次统计的有效范围，由后端回显；allSites=true 时语言选择器禁用 */
export interface AnalyticsScope {
  siteId: number | null
  siteName: string | null
  locale: string | null
  allSites: boolean
  siteCount: number
  localeApplied: boolean
  localeIgnored: boolean
  localeIgnoreReason: string | null
}

export interface AnalyticsLocaleOption {
  code: string
  label: string
  isDefault: boolean
}

/** 统计范围接口：只含已交付站，单站客户 multiSite=false，不显示站点选择器 */
export interface AnalyticsSiteScope {
  id: number
  name: string
  primary: boolean
  delivered: boolean
  status: string
  defaultLocale: string
  enabledLocales: string[]
  locales: AnalyticsLocaleOption[]
}

export interface AnalyticsScopes {
  sites: AnalyticsSiteScope[]
  defaultSiteId: number | null
  defaultScope: string
  multiSite: boolean
  allSitesLabel: string
}

export interface AnalyticsOverview {
  tenantId: number
  from: string
  to: string
  pageviews: number
  uniqueVisitors: number
  durationEvents: number
  avgDurationMs: number | null
  /** true = 该区间一条埋点都没采到，界面要显示「未采集到数据」而不是 0 */
  empty: boolean
  scope: AnalyticsScope
}

export interface AnalyticsPageHit {
  pageUrl: string
  /**
   * 页面中文名：站点页面标题 / 文章标题 / 案例标题，由后端翻译；
   * 查不到为 null（页面已删、slug 改过），界面回退成类型中文名。
   */
  pageName?: string | null
  pageType: string | null
  count: number
  visitors: number
  /** 全部站点档下每一行属于哪个站 */
  siteId: number | null
  siteName: string | null
  locale: string | null
}

export interface AnalyticsBotSlice {
  botCategory: string
  hits: number
  topPages: AnalyticsPageHit[]
}

export interface AnalyticsBotSummary {
  from: string
  to: string
  slices: AnalyticsBotSlice[]
  empty: boolean
  scope: AnalyticsScope
}

export interface AnalyticsPagesResult {
  from: string
  to: string
  pages: AnalyticsPageHit[]
  empty: boolean
  scope: AnalyticsScope
}

export interface AnalyticsTrendPoint {
  date: string
  pageviews: number
  uniqueVisitors: number
  botHits: number
  aiCrawlerHits: number
  /** 只计搜索引擎分类，和经营大盘「搜索引擎收录」同一口径；AI 抓取单独列在 aiCrawlerHits */
  searchEngineHits?: number
}

export interface AnalyticsTrendResult {
  from: string
  to: string
  points: AnalyticsTrendPoint[]
  empty: boolean
  scope: AnalyticsScope
}

function rangeParams({ tenantId, siteId, locale, from, to }: AnalyticsRangeParams) {
  return {
    tenantId: tenantId ?? undefined,
    siteId: siteId ?? undefined,
    locale: locale || undefined,
    from: from || undefined,
    to: to || undefined,
  }
}

export const analyticsApi = {
  /** 统计范围：只回已交付站与语言清单，不复用门户站点接口（权限不同） */
  scopes: (params: { tenantId?: number | null } = {}) =>
    http.get<AnalyticsScopes>('/analytics/scopes', {
      params: { tenantId: params.tenantId ?? undefined },
    }),
  overview: (params: AnalyticsRangeParams = {}) =>
    http.get<AnalyticsOverview>('/analytics/overview', { params: rangeParams(params) }),
  bot: (params: AnalyticsRangeParams & { top?: number } = {}) =>
    http.get<AnalyticsBotSummary>('/analytics/bot', {
      params: { ...rangeParams(params), top: params.top ?? 5 },
    }),
  pages: (params: AnalyticsRangeParams & { limit?: number } = {}) =>
    http.get<AnalyticsPagesResult>('/analytics/pages', {
      params: { ...rangeParams(params), limit: params.limit ?? 10 },
    }),
  trend: (params: AnalyticsRangeParams = {}) =>
    http.get<AnalyticsTrendResult>('/analytics/trend', { params: rangeParams(params) }),
}

/** bot_category 的中文显示名：报表上必须写清每类是什么，unknown 不能冒充爬虫 */
export const BOT_CATEGORY_LABELS: Record<string, string> = {
  'ai-crawler': 'AI 抓取（服务端识别）',
  'search-engine': '搜索引擎收录',
  feed: 'RSS/订阅抓取',
  monitor: '可用性监测',
  unknown: '未标识来源（空 UA）',
  human: '真人浏览（埋点）',
}

export function botCategoryLabel(category: string): string {
  return BOT_CATEGORY_LABELS[category] || category
}

/** page_view_log.page_type 的中文显示名；portal-api / seo-file 是服务端口径，必须和门户页面区分开 */
export const PAGE_TYPE_LABELS: Record<string, string> = {
  home: '首页',
  article: '文章详情',
  case: '案例详情',
  list: '列表页',
  category: '栏目页',
  page: '自定义页面',
  about: '关于我们',
  services: '服务页',
  contact: '联系页',
  jobs: '招聘页',
  'portal-api': '门户接口（服务端）',
  'seo-file': 'SEO 文件（服务端）',
  other: '其他',
}

export function pageTypeLabel(pageType: string | null): string {
  if (!pageType) return '未标注'
  return PAGE_TYPE_LABELS[pageType] || pageType
}
