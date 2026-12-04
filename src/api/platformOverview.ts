import http from './http'

/** 平台总览（超管未选客户时的首页读数，口径是全部客户合计） */
export interface PlatformMetrics {
  activeTenants: number
  newTenantsThisMonth: number
  onlineSites: number
  /** 已上线 / 全部站点 */
  onlineRatio: number
  outputArticles: number
  outputPublished: number
  /** 窗口内 AI 花费；null 表示这一窗有调用但没有配价，不能念成 0 元 */
  aiCost: number | null
  aiUnpricedCalls: number
}

export interface PlatformTenantRow {
  tenantId: number
  tenantCode: string | null
  tenantName: string
  siteCount: number
  pageViews: number
  pendingReviews: number
  /** normal / attention */
  status: string
  alerts: string[]
}

export interface PlatformTodo {
  key: string
  label: string
  count: number
  route: string
}

export interface PlatformPipelineStage {
  key: string
  label: string
  count: number
  route: string
}

export interface PlatformRecentAudit {
  id: string
  time: string
  username: string
  tenantName: string
  action: string
  result: string
}

export interface PlatformOverview {
  windowDays: number
  metrics: PlatformMetrics
  tenants: PlatformTenantRow[]
  todos: PlatformTodo[]
  pipeline: PlatformPipelineStage[]
  recentAudits: PlatformRecentAudit[]
  aiFailures: number
}

export const platformOverviewApi = {
  get: (days: number) =>
    http.get<PlatformOverview>('/admin/platform-overview', { params: { days } })
}
