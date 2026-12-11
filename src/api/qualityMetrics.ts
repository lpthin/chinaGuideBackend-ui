import http from './http'

/** W-11 质量与交付度量：与「AI 调用日志」并排显示，数从既有流水表现算（/admin/quality/stats） */
export interface QualityRule {
  ruleId: string
  hits: number
  blockingHits: number
}

export interface QualityStats {
  candidates: { total: number; succeeded: number; failed: number; running: number; successRate: string | null }
  briefs: { total: number; byStatus: Record<string, number>; deliveryRate: string | null }
  publishReview: { total: number; pass: number; block: number; error: number; blockRate: string | null; rules: QualityRule[] }
}

export const qualityMetricsApi = {
  stats: () => http.get<QualityStats>('/admin/quality/stats')
}
