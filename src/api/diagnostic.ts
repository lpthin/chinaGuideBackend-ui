import http from './http'

/**
 * 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）。
 *
 * 管理端全部走 `/api/diagnostic/**`（登录 + 权限码 `diagnostic:view` / `diagnostic:manage`）；
 * 公开外链只走 `/api/diagnostic/public/{token}` 的只读 GET——令牌本身是凭证，不传任何身份。
 */
export interface ApiResult<T = any> {
  [key: string]: T
}

export interface DiagnosticSiteOption {
  id: number
  name: string
  code?: string
  domain?: string | null
  brandName?: string | null
  industry?: string | null
  status?: string | null
  statusLabel?: string | null
}

export interface DiagnosticTaskSummary {
  taskType: string
  label: string
  id: number | null
  status: string
  statusLabel: string
  errorMessage?: string | null
  startedAt?: string | null
  finishedAt?: string | null
  triggerType?: string | null
  digest?: Record<string, any> | null
}

export interface DiagnosticReportMeta {
  id: number
  version: number
  templateType: string
  status: string
  generatedAt?: string | null
  publishedAt?: string | null
  createdByName?: string | null
}

export interface DiagnosticProjectRow {
  id: number
  name: string
  brandName: string
  websiteUrl?: string | null
  websitePending: boolean
  siteId: number
  siteName?: string
  industry?: string | null
  status: string
  statusLabel: string
  leadStatus?: string | null
  followUpStatus?: string | null
  followUpStatusLabel?: string | null
  followUpNote?: string | null
  nextFollowUpAt?: string | null
  followUpOverdue?: boolean
  followUpDueSoon?: boolean
  whiteLabelOverride?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  createdByName?: string | null
  latestReport?: DiagnosticReportMeta | null
}

/** 销售跟进阶段（P1 F-17）：后端值 -> 中文标签与展示色。 */
export interface DiagnosticFollowUpStatusOption {
  value: string
  label: string
  color: string
  closed?: boolean
}

export const DIAGNOSTIC_FOLLOW_UP_STATUSES: DiagnosticFollowUpStatusOption[] = [
  { value: 'new', label: '待跟进', color: 'default' },
  { value: 'contacted', label: '已联系', color: 'blue' },
  { value: 'meeting', label: '已约会议', color: 'cyan' },
  { value: 'proposal', label: '已发方案', color: 'purple' },
  { value: 'negotiating', label: '商务谈判', color: 'orange' },
  { value: 'won', label: '已签约', color: 'green', closed: true },
  { value: 'lost', label: '已流失', color: 'red', closed: true },
  { value: 'paused', label: '暂缓跟进', color: 'default' }
]

export function followUpStatusMeta(value?: string | null): DiagnosticFollowUpStatusOption {
  return DIAGNOSTIC_FOLLOW_UP_STATUSES.find((item) => item.value === value) || DIAGNOSTIC_FOLLOW_UP_STATUSES[0]
}

/** 单项目白标覆盖选项：value 供下拉展示，override 传给后端（null 跟随租户配置）。 */
export const DIAGNOSTIC_WHITE_LABEL_OPTIONS: Array<{ value: string; label: string; override: number | null }> = [
  { value: 'inherit', label: '跟随品牌配置（默认）', override: null },
  { value: 'white', label: '强制白标（隐藏我方品牌）', override: 1 },
  { value: 'brand', label: '强制露出我方品牌', override: 0 }
]

export function whiteLabelOverrideValue(override?: number | null): string {
  if (override === 1) return 'white'
  if (override === 0) return 'brand'
  return 'inherit'
}

export interface DiagnosticFollowUpLog {
  id: number
  followUpStatus: string
  followUpStatusLabel: string
  leadStatus?: string | null
  note?: string | null
  nextFollowUpAt?: string | null
  createdByName?: string | null
  createdAt?: string | null
}

export interface DiagnosticFollowUpDueItem {
  id: number
  name: string
  brandName?: string
  siteId?: number
  status?: string
  leadStatus?: string | null
  followUpStatus: string
  followUpStatusLabel: string
  followUpNote?: string | null
  nextFollowUpAt: string
  overdue: boolean
}

export interface DiagnosticProjectDetail {
  project: {
    id: number
    tenantId: number
    siteId: number
    name: string
    brandName: string
    websiteUrl?: string | null
    websitePending: boolean
    industry?: string | null
    region?: string | null
    targetMarket?: string | null
    sourceLocale?: string | null
    keywords: string[]
    questions: string[]
    competitors: string[]
    platformIds: number[]
    contactInfo?: string | null
    internalNote?: string | null
    status: string
    statusLabel: string
    leadStatus?: string | null
    followUpStatus?: string | null
    followUpStatusLabel?: string | null
    followUpNote?: string | null
    nextFollowUpAt?: string | null
    followUpOverdue?: boolean
    followUpDueSoon?: boolean
    whiteLabelOverride?: number | null
    createdBy?: number | null
    createdByName?: string | null
    createdAt?: string | null
    updatedAt?: string | null
  }
  site: Partial<DiagnosticSiteOption>
  websitePending: boolean
  running: boolean
  tasks: DiagnosticTaskSummary[]
  reports: DiagnosticReportMeta[]
  followUps?: DiagnosticFollowUpLog[]
  platformOptions: DiagnosticPlatformOption[]
}

export interface DiagnosticPlatformOption {
  platformId: number
  platformName: string
  modelName: string
  provider: string
  isDefault?: boolean
}

export interface DiagnosticGeoEstimate {
  platforms: Array<{ platformId: number; platformName: string; modelName: string; provider: string }>
  platformCount: number
  questions: string[]
  questionCount: number
  competitors: string[]
  competitorCount: number
  calls: number
  estimatedTokensPerCall: number
  estimatedTokens: number
  quota: {
    usageType: string
    poolLabel: string
    chargesTenant: boolean
    unlimited: boolean
    remaining: number | null
    sufficient: boolean
    note: string
  }
  blockers: string[]
  readyToRun: boolean
  note: string
}

export interface DiagnosticReportViewResult {
  report: DiagnosticReportMeta & { id: number; projectId?: number; version: number; templateType: string; status: string }
  snapshot: Record<string, any>
  editable: Record<string, any>
  view: Record<string, any>
}

export interface DiagnosticShareRow {
  id: number
  reportId: number
  projectId: number
  label?: string | null
  expiresAt?: string | null
  revokedAt?: string | null
  viewCount: number
  downloadCount: number
  firstViewedAt?: string | null
  lastViewedAt?: string | null
  createdByName?: string | null
  createdAt?: string | null
  expired?: boolean
  revoked?: boolean
  status?: string
  token?: string
  urlPath?: string
  recentViews?: Array<Record<string, any>>
}

export interface DiagnosticBrandConfig {
  logoUrl?: string | null
  companyName?: string | null
  contactName?: string | null
  phone?: string | null
  email?: string | null
  wechatQrUrl?: string | null
  footerDisclaimer?: string | null
  watermarkText?: string | null
  whiteLabelEnabled?: boolean
}

export interface DiagnosticDeltaRow {
  base: number | null
  target: number | null
  delta: number | null
  improved?: boolean | null
}

export interface DiagnosticIssueBrief {
  key: string
  title: string
  severity: string
  severityLabel: string
  dimensionLabel: string
  observed: string
  suggestion: string
  baseSeverity?: string
  severityChanged?: boolean
}

export interface DiagnosticCompareResult {
  base: DiagnosticReportMeta
  target: DiagnosticReportMeta
  templateChanged: boolean
  seo: {
    baseMeasured: boolean
    targetMeasured: boolean
    score: DiagnosticDeltaRow
    grade: { base: string; baseLabel: string; target: string; targetLabel: string }
    issues: {
      baseCount: number
      targetCount: number
      addedCount: number
      resolvedCount: number
      persistedCount: number
      added: DiagnosticIssueBrief[]
      resolved: DiagnosticIssueBrief[]
      persisted: DiagnosticIssueBrief[]
    }
  }
  geo: {
    baseMeasured: boolean
    targetMeasured: boolean
    grade: { base: string; baseLabel: string; target: string; targetLabel: string }
    metrics: Array<DiagnosticDeltaRow & { key: string; label: string; unit: string; baseDisplay: string; targetDisplay: string }>
    calls: {
      base: Record<string, number | null>
      target: Record<string, number | null>
    }
    questionCount: DiagnosticDeltaRow
  }
  competitors: {
    baseMeasured: boolean
    targetMeasured: boolean
    rows: Array<{
      name: string
      own: boolean
      mentionRate: DiagnosticDeltaRow
      recommendRate: DiagnosticDeltaRow
      sov: DiagnosticDeltaRow
    }>
  }
  summary: {
    anyChanged: boolean
    headline: { base: string; target: string; changed: boolean }
    verdict: { base: string; target: string; changed: boolean }
    findings: { base: string[]; target: string[]; changed: boolean }
    opportunities: { base: string[]; target: string[]; changed: boolean }
    actions: { base: string[]; target: string[]; changed: boolean }
  }
}

export interface DiagnosticPublicPayload {
  meta: {
    version: number
    templateType: string
    generatedAt?: string | null
    reportDate?: string | null
    expiresAt?: string | null
    viewCount: number
  }
  view: Record<string, any>
}

export const diagnosticApi = {
  // ---------- 站点 ----------
  sites: () => http.get<DiagnosticSiteOption[]>('/diagnostic/sites'),
  createSite: (payload: { name: string; domain?: string; brandName?: string; industry?: string }) =>
    http.post<DiagnosticSiteOption>('/diagnostic/sites', payload),

  // ---------- 项目 ----------
  projects: (params: { page?: number; size?: number; status?: string; keyword?: string; followUp?: string }) =>
    http.get<{ records: DiagnosticProjectRow[]; total: number; page: number; size: number }>('/diagnostic/projects', { params }),
  createProject: (payload: Record<string, any>) =>
    http.post<DiagnosticProjectDetail>('/diagnostic/projects', payload),
  project: (id: number) => http.get<DiagnosticProjectDetail>(`/diagnostic/projects/${id}`),
  updateProject: (id: number, payload: Record<string, any>) =>
    http.put<DiagnosticProjectDetail>(`/diagnostic/projects/${id}`, payload),
  deleteProject: (id: number) => http.delete<void>(`/diagnostic/projects/${id}`),
  archiveProject: (id: number) => http.post<DiagnosticProjectDetail>(`/diagnostic/projects/${id}/archive`),
  projectStatus: (id: number) => http.get<any>(`/diagnostic/projects/${id}/status`),
  collect: (id: number, payload: { taskType?: string; confirmed?: boolean; estimatedTokens?: number | null }) =>
    http.post<any>(`/diagnostic/projects/${id}/collect`, payload),
  geoEstimate: (id: number) => http.get<DiagnosticGeoEstimate>(`/diagnostic/projects/${id}/geo-estimate`),

  // ---------- 销售跟进与提醒（P1 F-17） ----------
  recordFollowUp: (
    id: number,
    payload: { followUpStatus?: string; note?: string; nextFollowUpAt?: string | null; leadStatus?: string }
  ) => http.post<DiagnosticProjectDetail>(`/diagnostic/projects/${id}/follow-ups`, payload),
  followUps: (id: number) => http.get<DiagnosticFollowUpLog[]>(`/diagnostic/projects/${id}/follow-ups`),
  dueFollowUps: (days = 7) =>
    http.get<DiagnosticFollowUpDueItem[]>('/diagnostic/follow-ups/due', { params: { days } }),
  setWhiteLabelOverride: (id: number, whiteLabelOverride: number | null) =>
    http.put<DiagnosticProjectDetail>(`/diagnostic/projects/${id}/white-label`, { whiteLabelOverride }),

  // ---------- 报告 ----------
  projectReports: (projectId: number) => http.get<DiagnosticReportMeta[]>(`/diagnostic/projects/${projectId}/reports`),
  generateReport: (projectId: number, templateType: string) =>
    http.post<DiagnosticReportViewResult>(`/diagnostic/projects/${projectId}/reports`, { templateType }),
  report: (reportId: number) => http.get<DiagnosticReportViewResult>(`/diagnostic/reports/${reportId}`),
  updateReport: (reportId: number, payload: Record<string, any>) =>
    http.put<DiagnosticReportViewResult>(`/diagnostic/reports/${reportId}`, payload),
  exportReportPdf: (reportId: number) =>
    http.get<Blob>(`/diagnostic/reports/${reportId}/export.pdf`, { responseType: 'blob' }),
  compareReport: (reportId: number, baseReportId?: number) =>
    http.get<DiagnosticCompareResult>(`/diagnostic/reports/${reportId}/compare`, {
      params: baseReportId ? { baseReportId } : {}
    }),

  // ---------- 分享 ----------
  createShare: (reportId: number, payload: { expiresInDays?: number; label?: string }) =>
    http.post<DiagnosticShareRow>(`/diagnostic/reports/${reportId}/shares`, payload),
  shares: (reportId: number) => http.get<DiagnosticShareRow[]>(`/diagnostic/reports/${reportId}/shares`),
  revokeShare: (shareId: number) => http.post<DiagnosticShareRow>(`/diagnostic/shares/${shareId}/revoke`),

  // ---------- 品牌配置 ----------
  brandConfig: () => http.get<DiagnosticBrandConfig>('/diagnostic/brand-config'),
  saveBrandConfig: (payload: DiagnosticBrandConfig) =>
    http.put<DiagnosticBrandConfig>('/diagnostic/brand-config', payload),

  // ---------- 公开只读 ----------
  publicReport: (token: string) =>
    http.get<DiagnosticPublicPayload>(`/diagnostic/public/${encodeURIComponent(token)}`)
}

/** 公开 PDF 导出地址（走当前源 Vite 代理 / 生产同源）。 */
export function diagnosticPublicPdfUrl(token: string): string {
  return `/api/diagnostic/public/${encodeURIComponent(token)}/export.pdf`
}

/** 把相对 urlPath 拼成完整外链地址，便于复制给客户与生成二维码。 */
export function diagnosticShareUrl(urlPath: string | null | undefined, origin?: string): string {
  const path = (urlPath ?? '').trim()
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  const base = (origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`
}

/**
 * PDF 导出接口在业务失败时仍会回 HTTP 200 + JSON（全局异常处理约定），
 * 前端拿到的是 Blob，这里把「其实是 JSON 报错」的那一形读回成可读文案。
 */
export async function blobErrorMessage(blob: Blob): Promise<string | null> {
  if (!blob || !/json/i.test(String(blob.type || ''))) return null
  try {
    const parsed = JSON.parse(await blob.text())
    return String(parsed?.message || parsed?.code || '导出失败')
  } catch (e) {
    return '导出失败，请稍后重试'
  }
}

/** 触发浏览器下载一个 Blob（PDF 导出与公开页下载共用）。 */
export function saveBlobAsFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
