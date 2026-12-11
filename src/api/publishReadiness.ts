import http from './http'

/**
 * 发布前体检（W-05）：一个站点「现在能不能发、缺什么、点哪里修」。
 * 判定与发布口同源，界面只逐条念后端给的阻塞项与修复动作，不自己归纳成「体检通过」。
 */
export interface ReadinessBlocker {
  code: string
  message: string
  /** enable_site / ensure_pages / open_site_settings / open_articles / reaudit */
  fixAction: string
  fixHint: string
}

export interface SiteReadiness {
  siteId: number
  code: string
  name: string
  status: string
  enabled: boolean
  ready: boolean
  blockers: ReadinessBlocker[]
  facts: Record<string, unknown>
}

export interface ReadinessScan {
  sites: SiteReadiness[]
  summary: { total: number; ready: number; blocked: number }
}

export const publishReadinessApi = {
  scan: (siteId?: number) =>
    http.get<ReadinessScan>('/portal/publish-readiness', { params: siteId ? { siteId } : {} }),
  fix: (siteId: number, action: string) =>
    http.post<SiteReadiness>('/portal/publish-readiness/fix', { siteId, action })
}
