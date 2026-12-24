import http from './http'

/**
 * 租户侧「引用与来源」的只读接口。
 *
 * 引用明细现在由新的 GEO 诊断轮次供数；响应字段名保持兼容（Summary / TargetStat / Evidence
 * 字段不变，语义变为 GEO 诊断数据），答案与证据由 GEO 诊断回答重新匹配生成。
 * `/api/portal/citations` 全是只读口径，回答「我的哪些页、哪篇文章被 AI 引用了几次」＋流量来源；
 * 旧的超管「品牌引用探测」独立接口已随入口下线。
 *
 * 状态与命中强度的中文说法都来自后端（响应里的 `matchLabel`、`traffic-sources` 的 `label`），
 * TS 里不抄一份——抄了就是下一次对不上的开始。
 */

/** 一屏概览。citedTargets/totalTargets 是同一轮的分母，诊断得越少比率越不可信，所以两个都给 */
export interface CitationSummary {
  siteId: number
  siteName: string | null
  /** GEO 诊断轮数（字段名 probeCount 保留兼容） */
  probeCount: number
  /** GEO 诊断成功外呼数（字段名 callCount 保留兼容） */
  callCount: number
  /** 其中提到我们的次数 */
  citedCallCount: number
  /** 同 callCount（保留兼容；不再区分独立探测与战役） */
  campaignCallCount: number
  /** 同 citedCallCount（保留兼容；不再区分独立探测与战役） */
  campaignCitedCallCount: number
  distinctModels: number
  citedTargets: number
  totalTargets: number
  /**
   * 这一轮的判定真的覆盖到几个对象（轮次跑完时它已经对外可见才算被覆盖）。
   *
   * totalTargets 是「现在有多少个对外对象」，coveredTargets 是「这里头有几个真的被问过」，
   * 两者的差就是「新发了内容、还没进过任何一轮 GEO 诊断」。少了这一列，界面就没法把
   * 「查过，没提到」和「压根没查过」摆在同一句话里说清。
   */
  coveredTargets: number
  citedPageCount: number
  citedArticleCount: number
  citedCaseCount: number
  lastProbedAt: string | null
  lastProbeStatus: string | null
  /** 最近一轮的中文说明（比如「AI 开关没开，这一轮一条都没问」），界面原样显示 */
  lastProbeNotice: string | null
}

/** 工作台便捷口的信封（后端 `CitationStatsController.LatestSummary`）：先说「这是哪一家站的数」 */
export interface CitationLatestSummary {
  siteId: number | null
  siteName: string | null
  siteCount: number
  /** 「该租户有 N 个站点，这里展示的是「X」」；单站且非空态时为 null */
  notice: string | null
  /** null = 当前租户还没有可统计的站点，此时只有 notice 可读 */
  summary: CitationSummary | null
}

/** 问题三裁决要的那张表：每个页面、每篇文章各有几条引用。没被引用过 citeCount=0，行照样在 */
export interface CitationTargetStat {
  targetType: string
  targetId: number | null
  label: string | null
  url: string | null
  citeCount: number
  probeCount: number
  lastMatchKind: string | null
  lastMatchLabel: string | null
  lastProbedAt: string | null
}

/** 证据：可以指着某段字面串说「模型就是说了这几个字」，这是判定能被复核的唯一前提 */
export interface CitationEvidence {
  hitId: number
  probedAt: string | null
  provider: string | null
  modelName: string | null
  questionText: string | null
  matchKind: string
  matchLabel: string | null
  matchedText: string | null
  /** 回答里命中处的前后文片段 */
  snippet: string | null
}

/** 流量来源（问题七）：一个桶 = 一类入口，topDomains 是该桶下最具体的几个来路域名 */
export interface TrafficBucket {
  key: string
  /** 后端给的中文桶名 */
  label: string
  views: number
  visitors: number
  topDomains: string[]
}

export interface TrafficSourceResult {
  tenantId: number
  siteId: number | null
  from: string
  to: string
  totalViews: number
  buckets: TrafficBucket[]
  empty: boolean
  notice: string | null
}

/**
 * 中文词表：状态 / 对象类型 / 命中强度 / 流量来源桶名。
 *
 * 界面显示任何英文 key 之前先来这里查，查不到就把原 key 显示出来——
 * 编一个中文说法比显示英文更容易骗人。
 */
export interface CitationVocabulary {
  statuses: Record<string, string>
  targetTypes: Record<string, string>
  matchKinds: Record<string, string>
  trafficBuckets: Record<string, string>
}

export interface CitationRangeParams {
  siteId?: number | null
  from?: string
  to?: string
  /** V272：按站内语言筛（空=不分语言） */
  locale?: string
}

export const citationApi = {
  // ---------------- 租户侧：只读，回答「我被引用了几次、人从哪来」 ----------------

  /** 中文词表（租户侧） */
  labels: () => http.get<CitationVocabulary>('/portal/citations/labels'),

  summary: (params: CitationRangeParams) =>
    http.get<CitationSummary>('/portal/citations/summary', { params }),

  /**
   * 工作台便捷口（Spec-I Q3a）：不用自备 siteId，后端按当前租户自动取站点。
   *
   * summary=null 表示这家租户还没有可统计的站，notice 是那一句实话；
   * 多站点租户看的是哪一家由 notice 念出来，界面不许替它挑。
   * 平台档（没选租户）会明确报错——工作台在平台档根本不调这一口。
   *
   * V260 §5.3：工作台「站点流量」分区切到单站后，传 siteId 让引用卡跟随该站
   * （后端用与访问统计同一套归属校验）；不传仍是默认站。
   */
  summaryLatest: (params: { siteId?: number; from?: string; to?: string } = {}) =>
    http.get<CitationLatestSummary>('/portal/citations/summary/latest', { params }),

  /** targetType 传 page / article / case / site；不传给全部（词表在后端 CitationTargetTypes） */
  targets: (params: CitationRangeParams & { targetType?: string; limit?: number }) =>
    http.get<CitationTargetStat[]>('/portal/citations/targets', { params }),

  /** 某一条引用的证据：targetType + targetId 定位到页或文章 */
  evidence: (params: { siteId?: number | null; targetType: string; targetId?: number | null; limit?: number; locale?: string }) =>
    http.get<CitationEvidence[]>('/portal/citations/evidence', { params }),

  trafficSources: (params: CitationRangeParams) =>
    http.get<TrafficSourceResult>('/portal/citations/traffic-sources', { params })
}
