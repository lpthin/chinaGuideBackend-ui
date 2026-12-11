import http from './http'
import type { PageResult } from '../types/portal'

/**
 * 门户页面巡检（Spec §8.2）的管理端接口。
 *
 * 三条与工单/参考站一致的纪律：
 * 1. 类型名、状态名、以及「这条能不能让 AI 出手」全部取自 `GET /portal/health/options`，
 *    这里不抄第二份词表——抄了就不会跟着后端变，按钮也会在被禁的类型上照样亮着；
 * 2. 烧钱的动作先 estimate 再 confirm:true，而 estimate 一次模型都不调；
 * 3. 界面绝不替后端推进状态：dismiss/reopen/ai-fix 的响应行才是真相。
 *    「建议」与「页面已经被改了」之间只隔着后端那两个 apply/undo 端点——这一页自己仍然
 *    不调用页面更新接口，写 portal_page 的入口在后端只有一处（I-6）。
 */

/** 一行 portal_health_finding。注意没有「修复中」这类中间态：只有 open / dismissed / resolved */
export interface HealthFinding {
  id: number
  tenantId?: number | null
  siteId: number
  /** 站点级问题（比如两个页面抢同一个地址）没有对应的单页，这里是 null */
  pageId: number | null
  /** 取值见 options().types 的键；不认识的值原样显示 */
  findingType: string
  /** 判重键，同一处问题反复扫只会推进 lastSeenAt，不会长出新行 */
  dedupKey: string
  message: string
  status: string
  firstSeenAt: string | null
  lastSeenAt: string | null
  resolvedAt: string | null
  dismissReason: string | null
  /** AI_DRAFT 那一档产出的待审阅草稿 id；null 表示还没出手 */
  draftId: number | null
  /** AI_SUGGESTION 那一档产出的建议原文（JSON）；写进页面之后同一份 JSON 上会多一个 applied 节点 */
  suggestionJson: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** 一种 finding 的中文说法与处置口径 */
export interface HealthType {
  key: string
  label: string
  /** none 不出手；suggestion 只给一段 SEO 建议；draft 走页面改版草稿那条流水线 */
  aiFixMode: string
  hint: string
}

/**
 * 定时巡检三项开关的现状（PLAT-01/Q8）。三项默认全关，但手动扫描与逐条 AI 出手不受影响；
 * `enableHint` 是后端拼好的「哪几项关着 + 开启方式」，全开时为 null，页面只在非 null 时摆那张说明条。
 */
export interface HealthCapability {
  scanEnabled: boolean
  patrolEnabled: boolean
  aiFixEnabled: boolean
  enableHint: string | null
}

export interface HealthOptions {
  types: Record<string, HealthType>
  statuses: Record<string, string>
  capability?: HealthCapability
}

export interface HealthScanResult {
  siteId: number
  siteName: string
  pagesScanned: number
  opened: number
  reconfirmed: number
  resolved: number
  dismissed: number
  scannedAt: string | null
}

/**
 * 一轮闭环（Spec §13.3-6）：扫描 → AI 逐条先出草稿 → 写成一条待办。
 * 计数与中文原因都来自后端，界面只负责把它们列出来，不自己归纳成「成功/失败」。
 */
export interface HealthPatrolResult {
  siteId: number
  siteName: string
  opened: number
  reconfirmed: number
  resolved: number
  /** 本轮真的出了几条草稿/建议 */
  drafted: number
  failed: number
  /** 上限截掉、排在下一轮的条数：这不是失败，别和 failed 混成一个数 */
  queued: number
  failures: string[]
  /** 这一轮没写出待办时是 null（后端：一切正常不该挤进待办列表） */
  notificationId: number | null
  finishedAt: string | null
}

export interface HealthEstimate {
  findingId: number
  findingType: string
  aiFixMode: string
  estimatedTokens: number
  remainingTokens: number
  /** 后端那个总开关。关掉时这里就是 false，界面上按钮直接灰掉而不是点了报中文错 */
  aiFixEnabled: boolean
  notice: string | null
  /**
   * 这一个数是怎么量出来的（后端 `TokenYardstick` 一处给）：字数除以 4 的下界，不是账单。
   * 真给不出数的那一支（走改版草稿 / 不是让 AI 写一句的那两类）这里是 null，界面不该念。
   */
  tokenBasis?: string | null
}

/**
 * AI_SUGGESTION 的载荷形状。键名逐个对着后端 HealthFixService 写建议的那几行抄：
 * 四个可贴回页面的字段 + pageKind（读的时候认得出这是哪类页）+ warnings。
 */
export interface SeoSuggestion {
  seoTitle?: string
  seoDescription?: string
  seoKeywords?: string
  /** 模型自己说这段是从页面哪部分文字归纳来的 */
  reason?: string
  pageKind?: string
  /** 门禁 4 的提示（疑似照抄参考站文案）。warn 档不拦，但必须让人看见，不能吞掉 */
  warnings?: string[]
  [key: string]: unknown
}

/** 「让 AI 出手」那三种模式。字面量与后端 HealthFindingTypes.AI_* 同名 */
export const HEALTH_AI_NONE = 'none'
export const HEALTH_AI_SUGGESTION = 'suggestion'
export const HEALTH_AI_DRAFT = 'draft'

export const portalHealthApi = {
  /** 词表：类型（含中文名、修法说明、AI 能不能出手）+ 状态标签 */
  options: () => http.get<HealthOptions>('/portal/health/options'),

  /**
   * 默认只看待处理：status 不传时后端按 open 查，翻历史要显式给值。
   *
   * <p>M-P83：后端这一口从裸数组换成有名字的分页读壳（`records` + 两格成因）。这一屏原本写死一句
   * 「没有待处理的巡检结果」，于是「这一档读不到」和「那一发读失败」都被念成「这个站是健康的」。
   * 现在那一格由后端答是哪一种空，界面逐字念。</p>
   */
  findings: (params?: { siteId?: number | null; status?: string | null; type?: string | null }) =>
    http.get<PageResult<HealthFinding>>('/portal/health/findings', {
      params: {
        siteId: params?.siteId ?? undefined,
        status: params?.status || undefined,
        type: params?.type || undefined
      }
    }),

  finding: (id: number) => http.get<HealthFinding>(`/portal/health/findings/${id}`),

  /** 手动扫描：只读页面与内容表，不改任何内容，也不调模型 */
  scan: (siteId?: number | null) =>
    http.post<HealthScanResult>('/portal/health/scan', null, { params: { siteId: siteId ?? undefined } }),

  /**
   * 闭环一轮（Spec §13.3-6）：扫描 + 让 AI 逐条先出草稿 + 写成超管待办。
   * confirm 必须是 true——这一步按条数花配额，没确认后端直接拒。
   * 出的仍然是草稿：把草稿变成线上内容仍然是巡检页上那两条 apply 动作，由人点。
   */
  patrol: (siteId: number | null | undefined, confirm: boolean) =>
    http.post<HealthPatrolResult>('/portal/health/patrol', { confirm }, {
      params: { siteId: siteId ?? undefined }
    }),

  /** reason 必填：不写理由的忽略等于把问题藏起来，后端同样判 */
  dismiss: (id: number, reason: string) =>
    http.post<HealthFinding>(`/portal/health/findings/${id}/dismiss`, { reason }),

  reopen: (id: number) => http.post<HealthFinding>(`/portal/health/findings/${id}/reopen`),

  estimate: (id: number) => http.post<HealthEstimate>(`/portal/health/findings/${id}/ai-fix-estimate`),

  aiFix: (id: number, confirm: boolean) =>
    http.post<HealthFinding>(`/portal/health/findings/${id}/ai-fix`, { confirm }),

  /**
   * 把那一段 SEO 建议写进页面元信息（Q5 出口条件「零复制粘贴」的落点）。
   * 这一步不烧 token：钱在出建议那一刻已经花过，这里只是人替自己点一下确认。
   * 后端方法级另挂 portal:build:manage，因为它真的改 portal_page。
   */
  applySuggestion: (id: number, confirm: boolean) =>
    http.post<HealthFinding>(`/portal/health/findings/${id}/apply-suggestion`, { confirm }),

  /** 换回应用前的那三个值；页面在中间被人工改过时后端会拒，不会拿旧快照盖掉别人的改动 */
  undoApply: (id: number, confirm: boolean) =>
    http.post<HealthFinding>(`/portal/health/findings/${id}/undo-apply`, { confirm })
}

/**
 * 读出一段 SEO 建议。解析不了返回 null，界面显「建议内容读取失败」并把原文显示出来。
 * 不能返回空对象充数——那会让「模型没给描述」和「这段 JSON 坏了」看起来一样。
 */
export function seoSuggestionOf(finding: Pick<HealthFinding, 'suggestionJson'>): SeoSuggestion | null {
  if (!finding.suggestionJson) return null
  try {
    const parsed: unknown = JSON.parse(finding.suggestionJson)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SeoSuggestion) : null
  } catch {
    return null
  }
}

/**
 * 那次应用留下的痕迹：什么时候、谁、覆盖前的三个值。后端把它写在同一份建议 JSON 上，
 * 所以「可不可撤销」这件事只有一个依据——这个节点在不在。
 */
export interface SuggestionApplied {
  at: string
  by: string | null
  before: { seoTitle: string; seoDescription: string; seoKeywords: string }
}

export function suggestionAppliedOf(finding: Pick<HealthFinding, 'suggestionJson'>): SuggestionApplied | null {
  const applied = seoSuggestionOf(finding)?.applied
  if (!applied || typeof applied !== 'object' || Array.isArray(applied)) return null
  const candidate = applied as Partial<SuggestionApplied>
  if (typeof candidate.at !== 'string' || !candidate.before || typeof candidate.before !== 'object') return null
  return candidate as SuggestionApplied
}

/**
 * 这里从前有一个 `healthStatusColor()`：状态 → 颜色的第二份表。
 * Spec-F §9.2 之后颜色只有一个出处（utils/statusTokens.ts 的 healthFinding 域，
 * 红/绿/灰三档原样搬过去），由 <StatusTag> 渲染；中文标签仍旧只认后端 /options.statuses 那一份。
 */
