import http from './http'

export interface GeoV2Brand {
  id: number
  brand_name: string
  brand_intro?: string | null
  brand_aliases?: string | null
  official_url?: string | null
  region?: string | null
  industry?: string | null
  aliases?: string[]
  competitors?: GeoV2Competitor[]
  questions?: GeoV2Pools
}

export interface GeoV2Competitor {
  id?: number
  name: string
  aliases?: string[] | null
  official_url?: string | null
  enabled?: boolean
  origin?: string
}

export interface GeoV2Question {
  id?: number
  pool?: string
  coreKeyword: string
  questionType: string
  questionText: string
}

export interface GeoV2Pools {
  mention: GeoV2Question[]
  reputation: GeoV2Question[]
  maxPerPool?: number
}

export interface GeoV2Platform {
  key: string
  name: string
  group: string
  groupLabel: string
  channels: string[]
  overseas: boolean
  fastPoints: number
  expertPoints: number
  modelConfigId: number | null
  modelName: string | null
  available: boolean
  reason: string | null
}

export interface GeoV2MatrixInput {
  platformKey: string
  channels: string[]
  mode: string
}

export interface GeoV2RunSummary {
  id: number
  brandProfileId: number
  brandName: string
  status: string
  stage: string
  planCount: number
  returnedCount: number
  analyzedCount: number
  failedCount: number
  callCount: number
  spentPoints: number
  createdAt: string | null
  finishedAt: string | null
  errorSummary: string | null
  reportReady: boolean
}

export const geoV2Api = {
  platforms: () => http.get<{ enabled: boolean; platforms: GeoV2Platform[] }>('/geo/v2/platforms'),
  brands: () => http.get<GeoV2Brand[]>('/geo/v2/brands'),
  brand: (id: number) => http.get<GeoV2Brand>(`/geo/v2/brands/${id}`),
  createBrand: (form: any) => http.post<GeoV2Brand>('/geo/v2/brands', form),
  updateBrand: (id: number, form: any) => http.put<GeoV2Brand>(`/geo/v2/brands/${id}`, form),
  research: (form: any) => http.post<any>('/geo/v2/brands/research', form),
  competitors: (id: number) => http.get<GeoV2Competitor[]>(`/geo/v2/brands/${id}/competitors`),
  saveCompetitors: (id: number, list: GeoV2Competitor[]) => http.put<GeoV2Competitor[]>(`/geo/v2/brands/${id}/competitors`, list),
  suggestCompetitors: (id: number, existing: GeoV2Competitor[]) => http.post<GeoV2Competitor[]>(`/geo/v2/brands/${id}/competitors/suggest`, existing),
  questions: (id: number) => http.get<GeoV2Pools>(`/geo/v2/brands/${id}/questions`),
  saveQuestions: (id: number, form: GeoV2Pools) => http.put<GeoV2Pools>(`/geo/v2/brands/${id}/questions`, form),
  generateQuestions: (id: number, form: any) => http.post<GeoV2Question[]>(`/geo/v2/brands/${id}/questions/generate`, form),
  regenerateQuestion: (id: number, form: any) => http.post<GeoV2Question>(`/geo/v2/brands/${id}/questions/regenerate`, form),
  estimate: (form: any) => http.post<any>('/geo/v2/runs/estimate', form),
  createRun: (form: any) => http.post<any>('/geo/v2/runs', form),
  runs: (limit = 20) => http.get<GeoV2RunSummary[]>('/geo/v2/runs', { params: { limit } }),
  run: (id: number) => http.get<any>(`/geo/v2/runs/${id}`),
  report: (id: number, cells?: string) => http.get<any>(`/geo/v2/runs/${id}/report`, { params: cells ? { cells } : {} }),
  cancelRun: (id: number) => http.post<any>(`/geo/v2/runs/${id}/cancel`),
  retryRun: (id: number, replyIds: number[]) => http.post<any>(`/geo/v2/runs/${id}/retry`, { replyIds }),
  shares: (id: number) => http.get<any[]>(`/geo/v2/runs/${id}/shares`),
  createShare: (id: number, form: any) => http.post<any>(`/geo/v2/runs/${id}/shares`, form),
  revokeShare: (id: number, shareId: number) => http.delete<any>(`/geo/v2/runs/${id}/shares/${shareId}`),
  /** 用 blob 取回独立 HTML，用于在线页 iframe srcdoc 预览（同源鉴权走 axios 头） */
  previewHtml: (id: number) => http.get(`/geo/v2/runs/${id}/download`, { responseType: 'text', transformResponse: [(d: any) => d] })
}
