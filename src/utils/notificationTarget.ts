/**
 * 待办通知 → 「去处理」页面。
 *
 * 报警记录与待办通知合并成统一事件表后，待办行也在报警记录页里出现，所以这段映射从
 * NotificationInboxView 提到这里，旧待办页与统一列表共用同一份权限判断，不许两处各写一套。
 *
 * 跳转目标要按当前账号的权限选：
 * - 页面巡检只对超管开放（路由 requiresSuperAdmin + portal:build:health）；
 * - 旧品牌引用探测通知改跳 GEO 诊断台（requiredPermission 是 geo:brand:view，超管跳过细粒度检查）；
 *   租户有 analytics:view 时去租户侧的「引用与来源」；
 * - 慢 SQL 治理只对超管开放。
 * 没有任何可去页面时不显示处理按钮，并说明原因。
 */
export type NotificationTarget = { path: string; query?: Record<string, string>; action: string }

export interface NotificationTargetRecord {
  /** 待办通知接口的字段名 */
  type?: string | null
  /** 统一事件接口（报警记录）里的触发类型字段名 */
  triggerType?: string | null
  targetType?: string | null
}

export interface TargetAuth {
  isSuperAdmin: boolean
  hasPermission: (code: string) => boolean
}

const PLATFORM_HEALTH: NotificationTarget = { path: '/workspace/portal/health', action: '去页面巡检处理' }
// GEO 诊断台是诊断工作台容器里的第二颗 tab（key=campaign），不带 tab 会默认落到排第一的 SEO 诊断台
const PLATFORM_CITATION: NotificationTarget = {
  path: '/workspace/geo/diagnostic',
  query: { tab: 'campaign' },
  action: '去 GEO 诊断台查看'
}
// 2026-12-26：引用与来源并入经营大盘的「引用与来源」页签（?tab=citations）
const TENANT_CITATION: NotificationTarget = {
  path: '/workspace/portal/analytics',
  query: { tab: 'citations' },
  action: '去引用与来源查看'
}
const PLATFORM_SLOW_SQL: NotificationTarget = {
  path: '/workspace/system/slow-sql',
  action: '去慢 SQL 治理查看'
}

const HEALTH_TARGETS = new Set(['portal_health', 'health:patrol'])
const CITATION_TARGETS = new Set(['portal_citation', 'citation:probe'])
const SLOW_SQL_TARGETS = new Set(['slow_sql', 'SLOW_SQL'])

export type NotificationTargetKind = 'health' | 'citation' | 'slow_sql' | null

export function notificationTargetKind(record: NotificationTargetRecord): NotificationTargetKind {
  const type = record.type || record.triggerType || ''
  if (HEALTH_TARGETS.has(record.targetType || '') || HEALTH_TARGETS.has(type)) return 'health'
  if (CITATION_TARGETS.has(record.targetType || '') || CITATION_TARGETS.has(type)) return 'citation'
  if (SLOW_SQL_TARGETS.has(record.targetType || '') || SLOW_SQL_TARGETS.has(type)) return 'slow_sql'
  return null
}

export function notificationTargetOf(record: NotificationTargetRecord | null, auth: TargetAuth): NotificationTarget | null {
  if (!record) return null
  const kind = notificationTargetKind(record)
  if (kind === 'health') {
    return auth.isSuperAdmin && auth.hasPermission('portal:build:health') ? PLATFORM_HEALTH : null
  }
  if (kind === 'citation') {
    if (auth.isSuperAdmin || auth.hasPermission('geo:brand:view')) return PLATFORM_CITATION
    return auth.hasPermission('analytics:view') ? TENANT_CITATION : null
  }
  if (kind === 'slow_sql') {
    return auth.isSuperAdmin ? PLATFORM_SLOW_SQL : null
  }
  return null
}
