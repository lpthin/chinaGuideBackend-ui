import http from './http'

/** 结构项/渲染项统一问题：severity=blocking 的必须修，warn 只是提醒 */
export type ReviewIssue = {
  ruleId: string
  severity: 'blocking' | 'warn'
  title: string
  detail: string
  source: 'structure' | 'render'
  evidence?: {
    check?: string
    result?: string
    selectors?: string[]
    bandLeft?: number
    contactLeft?: number
    diff?: number
    tolerance?: number
    metric?: string
    screenshot?: string
  } | null
}

/** 发布闸里的同步检查项：P0 有版式/主题/SEO/正文/整档译文/译文时效六项 */
export type ReviewStructuralCheck = {
  code: string
  label: string
  status: 'pass' | 'warn' | 'block' | 'skip'
  detail: string
}

export type ReviewSummary = {
  id: number
  pageId: number
  siteId: number
  revisionHash: string
  status: 'running' | 'completed' | 'error'
  decision: 'pass' | 'block' | null
  issueCount: number
  blockingCount: number
  issues: ReviewIssue[]
  checks: ReviewStructuralCheck[]
  failureReason: string | null
  previewUrl: string | null
  renderEnabled: boolean
  requestedBy: string | null
  createdAt: string | null
  startedAt: string | null
  finishedAt: string | null
}

export type ReviewDisplay = {
  review: ReviewSummary | null
  currentRevisionHash: string
  /** false = 审核后页面又改过，这份结论已经不能代表当前草稿 */
  matchesCurrentRevision: boolean
}

/**
 * 渲染审核服务（7071）状态。
 * unknown 只由前端合成：状态接口自身失败时按「状态未知」处理，不拦审核。
 */
export type ReviewServiceStatus = {
  enabled: boolean
  status: 'ok' | 'disabled' | 'unreachable' | 'misconfigured' | 'unknown'
  baseUrlHost: string
  httpStatus: number | null
  latencyMs: number
  tokenConfigured: boolean
  tokenRequired: boolean
  ruleCount: number
  checkedAt: string
  detail: string
}

/**
 * 发布前审核（P0）：点发布时发起/复用一轮审核，渲染项由 sidecar 真浏览器异步跑。
 * 同一份修订默认复用已有结论；force=true 才是「重新审核」。
 */
export const portalPageReviewApi = {
  latest: (pageId: number) => http.get<ReviewDisplay>(`/portal/pages/${pageId}/review/latest`),

  start: (pageId: number, force = false) =>
    http.post<ReviewSummary>(`/portal/pages/${pageId}/review/start`, { force }),

  previewLink: (pageId: number) =>
    http.get<{ url: string }>(`/portal/pages/${pageId}/review/preview-link`),

  /** 审核服务状态：refresh=true 绕过后端 10s 缓存（抽屉打开与「重新检测」都走它） */
  serviceStatus: (refresh = false) =>
    http.get<ReviewServiceStatus>(`/portal/review-service/status?refresh=${refresh}`)
}
