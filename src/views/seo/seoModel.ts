import { PH_DASH, PH_NOT_MEASURED } from '../../utils/display'

export interface Meta {
  label: string
  color: string
}

/** 百分比文案：后端 rate 已是 0-100 的数；null 表示未测量，不伪装成 0 */
export function pctText(v: number | null | undefined): string {
  if (v === null || v === undefined) return PH_NOT_MEASURED
  const n = Number(v)
  if (!Number.isFinite(n)) return PH_NOT_MEASURED
  return `${Math.round(n * 10) / 10}%`
}

/** 进度条百分比：null 按 0 画条，但旁边文案仍用 pctText 表达「未取到」 */
export function pctOrZero(v: number | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0
}

/** 比率文案：GSC/Bing 的 ctr 是 0-1 的小数 */
export function ratioText(v: number | null | undefined): string {
  if (v === null || v === undefined) return PH_NOT_MEASURED
  const n = Number(v)
  if (!Number.isFinite(n)) return PH_NOT_MEASURED
  return `${(n * 100).toFixed(2)}%`
}

export function numText(v: number | null | undefined): string {
  if (v === null || v === undefined) return PH_DASH
  const n = Number(v)
  if (!Number.isFinite(n)) return PH_DASH
  return n.toLocaleString('zh-CN')
}

export function posText(v: number | null | undefined): string {
  if (v === null || v === undefined) return PH_DASH
  const n = Number(v)
  if (!Number.isFinite(n)) return PH_DASH
  return n.toFixed(1)
}

export function scoreText(v: number | null | undefined): string {
  if (v === null || v === undefined) return PH_NOT_MEASURED
  const n = Number(v)
  if (!Number.isFinite(n)) return PH_NOT_MEASURED
  return String(Math.round(n * 10) / 10)
}

export function dateTimeText(v?: string | null): string {
  if (!v) return PH_DASH
  const s = String(v).replace('T', ' ')
  return s.length >= 16 ? s.slice(0, 16) : s
}

export function dateText(v?: string | null): string {
  if (!v) return PH_DASH
  return String(v).slice(0, 10)
}

export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'var(--admin-text-muted, #8c99ae)'
  if (score >= 80) return 'var(--admin-success-text, #52c41a)'
  if (score >= 60) return 'var(--admin-warning-text, #faad14)'
  return 'var(--admin-danger-text, #ff4d4f)'
}

export function progressColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'var(--admin-border-soft, #e4e9f2)'
  if (score >= 80) return 'var(--admin-success-text, #52c41a)'
  if (score >= 60) return 'var(--admin-warning-text, #faad14)'
  return 'var(--admin-danger-text, #ff4d4f)'
}

export function scoreClass(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'is-muted'
  if (score >= 80) return 'is-good'
  if (score >= 60) return 'is-fair'
  return 'is-poor'
}

export const GRADE_META: Record<string, Meta> = {
  excellent: { label: '优秀', color: 'green' },
  good: { label: '良好', color: 'blue' },
  fair: { label: '一般', color: 'gold' },
  poor: { label: '需改进', color: 'red' },
  unknown: { label: '未测', color: 'default' }
}

export function gradeMeta(grade: string | null | undefined, label?: string | null): Meta {
  const hit = GRADE_META[String(grade || 'unknown')] || GRADE_META.unknown
  return label ? { ...hit, label } : hit
}

export const SEVERITY_META: Record<string, Meta> = {
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'default' }
}

export function severityMeta(severity: string | null | undefined): Meta {
  return SEVERITY_META[String(severity || '').toLowerCase()] || { label: severity || PH_DASH, color: 'default' }
}

export const CATEGORY_META: Record<string, Meta> = {
  page: { label: '页面优化', color: 'blue' },
  content: { label: '内容质量', color: 'purple' },
  tech: { label: '抓取与索引', color: 'red' },
  structure: { label: '站内结构', color: 'cyan' }
}

export function categoryMeta(category: string | null | undefined): Meta {
  return CATEGORY_META[String(category || '')] || { label: category || '其他', color: 'default' }
}

export const FUNNEL_META: Record<string, Meta & { stroke: string }> = {
  ok: { label: '正常', color: 'green', stroke: '#52c41a' },
  warn: { label: '需关注', color: 'gold', stroke: '#faad14' },
  fail: { label: '未通过', color: 'red', stroke: '#ff4d4f' },
  unknown: { label: '未知', color: 'default', stroke: '#bfbfbf' }
}

export function funnelMeta(status: string | null | undefined): Meta & { stroke: string } {
  return FUNNEL_META[String(status || 'unknown')] || FUNNEL_META.unknown
}

export const KIND_META: Record<string, Meta> = {
  page: { label: '页面', color: 'blue' },
  article: { label: '文章', color: 'purple' },
  case: { label: '案例', color: 'cyan' }
}

export function kindMeta(kind: string | null | undefined): Meta {
  return KIND_META[String(kind || '')] || { label: kind || '其他', color: 'default' }
}

export const VERDICT_META: Record<string, Meta> = {
  PASS: { label: '通过', color: 'green' },
  WARN: { label: '部分通过', color: 'gold' },
  FAIL: { label: '未通过', color: 'red' },
  NOT_MEASURED: { label: '未测量', color: 'default' }
}

export function verdictMeta(verdict: string | null | undefined, label?: string | null): Meta {
  const hit = VERDICT_META[String(verdict || 'NOT_MEASURED')] || VERDICT_META.NOT_MEASURED
  return label ? { ...hit, label } : hit
}

export const PROVIDER_STATUS_META: Record<string, Meta> = {
  connected: { label: '已接入', color: 'green' },
  error: { label: '同步异常', color: 'red' },
  disconnected: { label: '未接入', color: 'default' }
}

export function providerStatusMeta(provider: { connected?: boolean; status?: string | null }): Meta {
  if (provider.connected && provider.status === 'error') return PROVIDER_STATUS_META.error
  if (provider.connected) return PROVIDER_STATUS_META.connected
  return PROVIDER_STATUS_META.disconnected
}

export const CRUX_RATING_META: Record<string, Meta> = {
  good: { label: '良好', color: 'green' },
  'needs-improvement': { label: '需改进', color: 'gold' },
  poor: { label: '差', color: 'red' }
}

export function cruxRatingMeta(rating: string | null | undefined): Meta {
  return CRUX_RATING_META[String(rating || '').toLowerCase()] || { label: rating || PH_NOT_MEASURED, color: 'default' }
}

/** SEO 标题建议长度：30–60 字符 */
export function titleLengthOk(len: number): boolean {
  return len >= 30 && len <= 60
}

/** SEO 描述建议长度：60–160 字符 */
export function descLengthOk(len: number): boolean {
  return len >= 60 && len <= 160
}

/** 内容正文过短阈值：300 字（与后端 shortContent 口径一致） */
export const SHORT_CONTENT_THRESHOLD = 300
