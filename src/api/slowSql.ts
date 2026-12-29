import http from './http'
import type { EmptyCauseFields } from '../types/emptyResult'

/** 慢 SQL 观测记录（平台级，仅超级管理员可见） */
export interface SlowSqlRecord {
  id: number
  fingerprint: string
  mapperId: string
  sqlText: string | null
  elapsedMs: number
  occurrences: number
  traceId: string | null
  httpMethod: string | null
  requestUri: string | null
  userId: number | null
  tenantId: number | null
  status: string
  note: string | null
  handledBy: number | null
  handledAt: string | null
  notified: number
  firstSeenAt: string | null
  lastSeenAt: string | null
  createdAt: string | null
}

export interface SlowSqlPage extends EmptyCauseFields {
  records: SlowSqlRecord[]
  total: number
  page: number
  size: number
  pages?: number
}

export interface SlowSqlTopMapper {
  mapperId: string
  records: number
  occurrences: number
  maxElapsedMs: number
  avgElapsedMs: number
}

export interface SlowSqlStats {
  windowHours: number
  totalRecords: number
  totalOccurrences: number
  maxElapsedMs: number
  avgElapsedMs: number
  openCount: number
  ackedCount: number
  ignoredCount: number
  thresholdMs: number
  topMappers: SlowSqlTopMapper[]
}

export interface SlowSqlFilters {
  page?: number
  size?: number
  status?: string
  mapperId?: string
  traceId?: string
  keyword?: string
  startDate?: string
  endDate?: string
}

export const slowSqlApi = {
  list: (filters: SlowSqlFilters = {}) =>
    http.get<SlowSqlPage>('/admin/perf/slow-sql', {
      params: {
        page: filters.page ?? 1,
        size: filters.size ?? 20,
        status: filters.status || undefined,
        mapperId: filters.mapperId?.trim() || undefined,
        traceId: filters.traceId?.trim() || undefined,
        keyword: filters.keyword?.trim() || undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined
      }
    }),

  stats: () => http.get<SlowSqlStats>('/admin/perf/slow-sql/stats'),

  detail: (id: number) => http.get<SlowSqlRecord>(`/admin/perf/slow-sql/${id}`),

  updateStatus: (id: number, status: string, note?: string) =>
    http.put<SlowSqlRecord>(`/admin/perf/slow-sql/${id}/status`, undefined, {
      params: { status, note: note?.trim() || undefined }
    }),

  batchStatus: (ids: number[], status: string, note?: string) =>
    http.put<number>('/admin/perf/slow-sql/batch-status', undefined, {
      params: { ids: ids.join(','), status, note: note?.trim() || undefined }
    })
}
