import http from './http'

/** SEO 诊断台返回结构（与后端 SeoDiagnosticService / SeoHealthScore / SeoAccessService 一一对应） */

export interface SeoRule {
  code: string
  title: string
  dimension: string
  severity: 'high' | 'medium' | 'low' | string
  weight: number
  measured: boolean
  score: number | null
  verdict: 'PASS' | 'WARN' | 'FAIL' | 'NOT_MEASURED' | string
  observed: string
  target: string | null
  suggestion: string
  count: number | null
  total: number | null
}

export interface SeoDimension {
  key: string
  label: string
  weight: number
  description: string
  score: number | null
  status: 'measured' | 'not_measured' | string
  measuredRules: number
  totalRules: number
}

export interface SeoHealth {
  score: number | null
  grade: 'excellent' | 'good' | 'fair' | 'poor' | 'unknown' | string
  gradeLabel: string
  dimensions: SeoDimension[]
  rules: SeoRule[]
  measuredRules: number
  totalRules: number
  formula: string
}

export interface SeoCrawlabilityItem {
  checkKey: string
  label: string
  groupCode: string
  verdict: string
  verdictLabel: string
  observedValue: string | null
  passCriteria: string | null
  whyItMatters: string | null
  howMeasured: string | null
  measuredAt: string | null
  numerator?: number | null
  denominator?: number | null
}

export interface SeoCrawlabilitySummary {
  neverRun: boolean
  measuredAt: string | null
  pass: number
  warn: number
  fail: number
  notMeasured: number
  items: SeoCrawlabilityItem[]
}

export interface SeoFunnelStep {
  key: string
  label: string
  description: string
  value: number | null
  total: number | null
  rate: number | null
  status: 'ok' | 'warn' | 'fail' | 'unknown' | string
  note: string
}

export interface SeoCrawlableFiles {
  passed: number
  measured: number
  total: number
}

export interface SeoKpis {
  indexableUrls: number
  pages: number
  articles: number
  cases: number
  seoCompleteRate: number | null
  healthyRate: number | null
  crawlableFiles: SeoCrawlableFiles
  botVisits: number
  searchClicks: number | null
  externalConnected: number
}

export interface SeoIssueRow {
  code: string
  title: string
  severity: 'high' | 'medium' | 'low' | string
  category: 'page' | 'content' | 'tech' | 'structure' | string
  suggestion: string
  count: number
  samples?: string[]
}

export interface SeoProviderBrief {
  provider: string
  label: string
  shortLabel?: string
  connected: boolean
  status: string | null
  lastSyncAt: string | null
  lastError: string | null
}

export interface SeoExternalSummary {
  connectedCount: number
  providers: SeoProviderBrief[]
}

export interface SeoSiteBrief {
  id: number
  name: string | null
  brandName: string | null
  domain: string | null
  baseUrl: string | null
}

export interface SeoOverview {
  hasSite: boolean
  site: SeoSiteBrief | null
  message: string | null
  generatedAt: string
  days: number
  health: SeoHealth | null
  dimensions: SeoDimension[]
  rules: SeoRule[]
  crawlability: SeoCrawlabilitySummary | null
  funnel: SeoFunnelStep[]
  kpis: SeoKpis | null
  topIssues: SeoIssueRow[]
  counts: {
    pages: number
    articles: number
    cases: number
    urls: number
    issues: number
  }
  external: SeoExternalSummary
}

export interface SeoPageIssue {
  code: string
  title: string
  severity: string
  category: string
  suggestion: string
}

export interface SeoPageRow {
  kind: 'page' | 'article' | 'case' | string
  id: number
  title: string | null
  path: string
  url: string
  seoTitle: string | null
  seoTitleLength: number
  rawSeoTitle: string | null
  seoDescription: string | null
  seoDescriptionLength: number
  rawSeoDescription: string | null
  keywords: string | null
  contentLength: number
  schemaPresent: boolean
  faqPresent: boolean
  llmsSummaryPresent: boolean
  internalLinkPresent: boolean
  internalLinkCount: number
  score: number
  issues: SeoPageIssue[]
  updatedAt: string | null
}

export interface SeoPagesResponse {
  hasSite: boolean
  site: SeoSiteBrief | null
  message: string | null
  total: number
  page: number
  size: number
  items: SeoPageRow[]
  summary: {
    total: number
    withIssues: number
    missingTitle: number
    missingDesc: number
    avgScore: number
    seoCompleteRate: number | null
  }
}

export interface SeoContentStats {
  total: number
  seoTitleCoverage: number | null
  seoDescriptionCoverage: number | null
  schemaCoverage: number | null
  faqCoverage: number | null
  llmsSummaryCoverage: number | null
  avgContentLength: number
  shortCount: number
}

export interface SeoStructure {
  pages: number
  navVisiblePages: number
  urls: number
  totalInternalLinks: number
  articlesWithInternalLink: number
  articlesWithoutInternalLink: number
  duplicateTitles: number
  duplicateDescriptions: number
  shortContent: number
}

export interface SeoContentResponse {
  hasSite: boolean
  site: SeoSiteBrief | null
  message: string | null
  articles: SeoContentStats
  cases: SeoContentStats
  structure: SeoStructure
  issues: SeoIssueRow[]
  items: SeoPageRow[]
}

export interface SeoBotCategoryRow {
  category: string
  label: string
  hits: number
}

export interface SeoTopBotPageRow {
  pageUrl: string
  botCategory: string
  botLabel: string
  hits: number
}

export interface SeoTrendRow {
  date: string
  humanPageviews: number
  botHits: number
}

export interface SeoAccessResponse {
  hasSite: boolean
  site: SeoSiteBrief | null
  message: string | null
  periodStart: string
  periodEnd: string
  hasData: boolean
  pageviews: number
  humanPageviews: number
  botHits: number
  searchEngineHits: number
  aiCrawlerHits: number
  seoFileTotal: number
  seoFileHits: {
    robots: number
    sitemap: number
    llms: number
    llmsFull: number
  }
  botByCategory: SeoBotCategoryRow[]
  topBotPages: SeoTopBotPageRow[]
  trend: SeoTrendRow[]
}

export interface SeoProviderField {
  key: string
  label: string
  secret: boolean
  required: boolean
  placeholder: string
  hint: string
  value: string | null
  hasValue?: boolean
  masked?: string | null
}

export interface SeoProviderDetail extends SeoProviderBrief {
  description: string
  helpUrl: string | null
  fields: SeoProviderField[]
  lastErrorAt?: string | null
  connectedBy?: string | null
  updatedAt?: string | null
}

export interface SeoProvidersResponse {
  hasSite: boolean
  site: SeoSiteBrief | null
  message?: string | null
  providers: SeoProviderDetail[]
  connectedCount: number
}

export interface SeoSearchQueryRow {
  query?: string
  page?: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export interface SeoSearchTrendRow {
  date: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export interface SeoSearchBlock {
  available: boolean
  provider?: string
  providerLabel?: string
  periodStart?: string
  periodEnd?: string
  syncedAt?: string | null
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
  topQueries?: SeoSearchQueryRow[]
  topPages?: SeoSearchQueryRow[]
  trend?: SeoSearchTrendRow[]
  reason?: string
}

export interface SeoPushBlock {
  available: boolean
  providerLabel?: string
  syncedAt?: string | null
  periodStart?: string
  periodEnd?: string
  success?: number
  submitted?: number
  remain?: number
  message?: string
  reason?: string
}

export interface SeoCruxMetric {
  key: string
  label: string
  value: number
  unit: string
  rating: string
  thresholdGood: number
  thresholdPoor: number
}

export interface SeoCruxBlock {
  available: boolean
  providerLabel?: string
  origin?: string
  syncedAt?: string | null
  metrics?: SeoCruxMetric[]
  reason?: string
}

export interface SeoSearchResponse {
  hasSite: boolean
  site: SeoSiteBrief | null
  message: string | null
  days: number
  providers: SeoProviderDetail[]
  connectedCount: number
  search: SeoSearchBlock
  push: SeoPushBlock
  crux: SeoCruxBlock
}

export interface SeoSaveConnectionResult {
  saved: boolean
  provider: string
  providerLabel: string
  status: string
  message: string
  updatedAt: string | null
}

export interface SeoSyncResult {
  provider: string
  providerLabel: string
  success: boolean
  syncedAt: string | null
  metricCount: number
  message: string
  lastError?: string | null
}

export interface SeoDisconnectResult {
  disconnected: boolean
  provider: string
  message: string
}

/** 一键修复回执：成功/失败/跳过三类，每类带明细，界面把原因念给用户 */
export interface SeoAutoFixResult {
  fixedCount: number
  failedCount: number
  skippedCount: number
  fixed: Array<{
    kind?: string
    id?: number
    title?: string | null
    path?: string | null
    fields?: string[]
    dimension?: string
    note?: string
  }>
  failed: Array<{ kind?: string; id?: number; title?: string | null; reason?: string }>
  skipped: Array<{ code?: string; title?: string | null; reason?: string }>
}

/** 一键修复任务的单条步骤日志（后端边修边写，前端实时展示） */
export interface SeoAutoFixJobLog {
  seq?: number
  time?: string
  message: string
}

/** 一键修复任务进度：RUNNING 期间轮询拿最新日志，DONE 后 result 带回修复回执 */
export interface SeoAutoFixJob {
  jobId: string
  status: 'RUNNING' | 'DONE' | 'FAILED'
  logs: SeoAutoFixJobLog[]
  result: SeoAutoFixResult | null
  error?: string | null
  elapsedMs?: number
}

export interface SeoAutoFixStartResult {
  jobId: string
}

const external = '/seo/external'

export const seoDiagnosticApi = {
  overview(params?: { siteId?: number; days?: number }) {
    return http.get<SeoOverview>('/seo/diagnostic/overview', { params })
  },
  pages(params?: {
    siteId?: number
    kind?: string
    issue?: string
    keyword?: string
    page?: number
    size?: number
  }) {
    return http.get<SeoPagesResponse>('/seo/diagnostic/pages', { params })
  },
  content(params?: { siteId?: number; days?: number }) {
    return http.get<SeoContentResponse>('/seo/diagnostic/content', { params })
  },
  access(params?: { siteId?: number; days?: number }) {
    return http.get<SeoAccessResponse>('/seo/diagnostic/access', { params })
  },
  search(params?: { siteId?: number; days?: number }) {
    return http.get<SeoSearchResponse>('/seo/diagnostic/search', { params })
  },
  providers(params?: { siteId?: number }) {
    return http.get<SeoProvidersResponse>(`${external}/providers`, { params })
  },
  saveConnection(provider: string, payload: Record<string, string>, params?: { siteId?: number }) {
    return http.put<SeoSaveConnectionResult>(`${external}/connections/${provider}`, payload, { params })
  },
  disconnect(provider: string, params?: { siteId?: number }) {
    return http.delete<SeoDisconnectResult>(`${external}/connections/${provider}`, { params })
  },
  sync(provider: string, params?: { siteId?: number; days?: number }) {
    return http.post<SeoSyncResult>(`${external}/connections/${provider}/sync`, undefined, { params })
  },
  /** 一键修复所选问题：受理后立刻返回 jobId，步骤日志与回执通过 autoFixJob 轮询 */
  autoFix(issueCodes: string[]) {
    return http.post<SeoAutoFixStartResult>('/seo/diagnostic/auto-fix', { issueCodes })
  },
  /** GEO 总览「待优化建议」一键修复：受理后立刻返回 jobId */
  autoFixDimensions(dimensions: string[]) {
    return http.post<SeoAutoFixStartResult>('/seo/diagnostic/auto-fix-dimensions', { dimensions })
  },
  /** 读取一键修复任务进度与后端步骤日志 */
  autoFixJob(jobId: string) {
    return http.get<SeoAutoFixJob>(`/seo/diagnostic/auto-fix/jobs/${encodeURIComponent(jobId)}`)
  }
}

export default seoDiagnosticApi
