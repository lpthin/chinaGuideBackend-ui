/**
 * 前端链路编号（SPEC 全站性能优化）：每次请求带一枚 `X-Trace-Id` 给后端，
 * 后端 TraceIdFilter 沿用并回带同名响应头，同时写进日志 MDC 与慢 SQL 记录。
 *
 * 出错时把同一个编号摆进「错误原文」与浏览器控制台，用户/运维拿它就能
 * 在后端日志里按 `trace_id=<编号>` 检索到这一发的完整链路。
 */
const TRACE_HEADER = 'X-Trace-Id'
const RECENT_LIMIT = 50

export interface TraceRecord {
  traceId: string
  method: string
  url: string
  at: number
}

const recentTraces: TraceRecord[] = []
let lastTraceId = ''

export function generateTraceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '')
    }
  } catch {
    // 非安全上下文（http 访问非 localhost）可能没有 randomUUID，走下面的兜底
  }
  let hex = ''
  for (let i = 0; i < 32; i += 1) {
    hex += Math.floor(Math.random() * 16).toString(16)
  }
  return `${hex}${Date.now().toString(16)}`.slice(0, 32)
}

/** 从响应头读后端回带的 trace_id（axios 会把响应头转小写） */
export function traceFromHeaders(headers: unknown): string | null {
  const bag = headers as Record<string, unknown> | undefined
  if (!bag) return null
  const raw = bag['x-trace-id'] ?? bag['X-Trace-Id'] ?? bag['trace_id'] ?? bag['Trace_id']
  if (raw === undefined || raw === null) return null
  const text = String(raw).trim()
  return text ? text : null
}

export function rememberTrace(record: TraceRecord): void {
  lastTraceId = record.traceId
  recentTraces.push(record)
  if (recentTraces.length > RECENT_LIMIT) recentTraces.shift()
}

export function getLastTraceId(): string {
  return lastTraceId
}

export function getRecentTraces(): TraceRecord[] {
  return recentTraces.slice()
}

export function traceHeaderName(): string {
  return TRACE_HEADER
}
