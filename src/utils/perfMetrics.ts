import { ref } from 'vue'
import { getLastTraceId } from './trace'

/**
 * 前端性能观测（SPEC 全站性能优化 P1-3）：只做内存采集与轻量日志，不上报服务端。
 *
 * 指标口径：
 * - 路由切换耗时：beforeEach 开始 → afterEach 结束，包含路由守卫与页面 chunk 加载；
 * - 慢接口：单次 API 耗时 ≥ 300ms 记一条（保留最近 100 条）；
 * - 控制台随时可读：`__uiPerfMetrics.getSummary()`。
 */

export interface NavigationRecord {
  path: string
  ms: number
  at: number
}

export interface SlowApiRecord {
  method: string
  url: string
  ms: number
  status: number
  at: number
  /** 后端回带/前端生成的 trace_id，可直接去后端日志检索这一发 */
  traceId?: string
}

const MAX_NAVIGATIONS = 100
const MAX_SLOW_APIS = 100
const SLOW_NAVIGATION_MS = 1500
const SLOW_API_MS = 300
/** 切换很快时不闪进度条，超过这个时长才显示顶部进度条 */
const PROGRESS_SHOW_DELAY_MS = 120

export const navigations: NavigationRecord[] = []
export const slowApis: SlowApiRecord[] = []
let apiCount = 0
let apiTotalMs = 0

/** 顶部路由进度条状态：只用于切换较慢时的反馈，不阻塞内容区 */
export const routeLoading = ref(false)

let navigationStart = 0
let navigationPath = ''
let progressTimer: ReturnType<typeof setTimeout> | null = null

function clearProgressTimer() {
  if (progressTimer !== null) {
    clearTimeout(progressTimer)
    progressTimer = null
  }
}

export function markNavigationStart(path: string): void {
  navigationStart = performance.now()
  navigationPath = path
  clearProgressTimer()
  progressTimer = setTimeout(() => {
    if (navigationStart > 0) routeLoading.value = true
  }, PROGRESS_SHOW_DELAY_MS)
}

export function markNavigationEnd(path?: string): void {
  if (navigationStart <= 0) return
  const ms = Math.round(performance.now() - navigationStart)
  const finalPath = path || navigationPath
  navigationStart = 0
  navigationPath = ''
  clearProgressTimer()
  routeLoading.value = false
  navigations.push({ path: finalPath, ms, at: Date.now() })
  if (navigations.length > MAX_NAVIGATIONS) navigations.shift()
  if (ms >= SLOW_NAVIGATION_MS && typeof console !== 'undefined') {
    console.warn(`[perf] 路由切换较慢: ${finalPath} ${ms}ms`)
  }
}

export function markNavigationFailed(): void {
  navigationStart = 0
  navigationPath = ''
  clearProgressTimer()
  routeLoading.value = false
}

export function recordApiTiming(method: string, url: string, ms: number, status = 0, traceId = ''): void {
  apiCount += 1
  apiTotalMs += ms
  if (ms < SLOW_API_MS) return
  slowApis.push({
    method: (method || 'GET').toUpperCase(),
    url: url || '',
    ms: Math.round(ms),
    status,
    at: Date.now(),
    traceId: traceId || undefined
  })
  if (traceId && ms >= 800 && typeof console !== 'undefined') {
    console.warn(`[perf] 慢接口 ${method.toUpperCase()} ${url} ${Math.round(ms)}ms trace_id=${traceId}`)
  }
  if (slowApis.length > MAX_SLOW_APIS) slowApis.shift()
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

export function getPerfSummary() {
  const routeMs = navigations.map(item => item.ms)
  const slowestRoutes = [...navigations].sort((a, b) => b.ms - a.ms).slice(0, 10)
  const slowestApis = [...slowApis].sort((a, b) => b.ms - a.ms).slice(0, 15)
  return {
    navigationCount: navigations.length,
    navigationP50Ms: percentile(routeMs, 50),
    navigationP95Ms: percentile(routeMs, 95),
    slowestRoutes,
    recentNavigations: navigations.slice(-20),
    apiCount,
    apiAvgMs: apiCount ? Math.round(apiTotalMs / apiCount) : 0,
    slowApiCount: slowApis.length,
    slowestApis,
    lastTraceId: getLastTraceId()
  }
}

export function resetPerfMetrics(): void {
  navigations.length = 0
  slowApis.length = 0
  apiCount = 0
  apiTotalMs = 0
  markNavigationFailed()
}

declare global {
  interface Window {
    /** 控制台直接 `__uiPerfMetrics.getSummary()` 看路由耗时与慢接口 */
    __uiPerfMetrics?: {
      getSummary: typeof getPerfSummary
      reset: typeof resetPerfMetrics
      getLastTraceId?: () => string
      getRecentTraces?: () => Array<{ traceId: string; method: string; url: string; at: number }>
    }
  }
}
