import http from './http'

/** 产出之后怎么办：只有这两档，别的一个都不认（判据在后端 `TenantDailyOutputConfig`） */
export type DailyOutputPublishMode = 'review' | 'auto_publish'

/**
 * 「每天自动产出」的两口，对应后端 `DailyOutputController`（P9-B）。
 *
 * 这一页只有四项可填，而且一项都不许界面自己发明第五项：开关、每天哪几个时刻起跑、每天几篇、产出之后怎么办。
 * 判据（1~20、HH:mm、时间点个数不超过每天篇数且最多 12 个、发布方式只有两档）全在后端 `DailyOutputService.saveConfig` 一处，
 * 界面上的 min/max 只是「别让人白点一次」的提前提示——存不存得下以接口返回为准，
 * 后端拒绝时回的那句中文原样念出来，不在前端抄第二份话术。
 *
 * 留痕那一口的 `skipReasonText` 也是后端发的：闸是哪一道、为什么今天没出字，
 * 数据库 / 站内信 / 界面三处念的是同一句话。前端不再按 `skipReason` 拼一份中文。
 */
export interface DailyOutputConfig {
  id: number | null
  tenantId: number
  /** 1 = 开，0 = 关。后端只存这两个数，别的形状它不认 */
  enabled: number
  /**
   * 每天起跑时间点，逗号分隔的 HH:mm（后端已排序去重）。
   * dailyCount 是当天总篇数，按这些时间点分摊、余数给靠前的时间点（5 篇 3 个点 → 2/2/1）。
   */
  runTimes?: string
  /** 第一个起跑时间点（HH:mm）；保留给只认单时刻的旧读法，写入时与 runTimes 同步 */
  runTime: string
  dailyCount: number
  publishMode: DailyOutputPublishMode | string
  /** 最后一次改这行的人；系统开通时写的是 null，那一行不是谁改的 */
  updatedBy: number | null
  updatedAt: string | null
}

/** 一轮的留痕（同一天多个时间点各一行）。null 在这里全都有含义：`skipReason` 为 null 是「没有被闸拦」，不是「不知道」 */
export interface DailyOutputRun {
  runDate: string
  /** 这一轮的起跑时刻（HH:mm）；旧留痕迁移时按配置第一个时间点回填 */
  runTime?: string
  status: string
  planned: number | null
  produced: number | null
  autoPublished: number | null
  skipReason: string | null
  skipReasonText: string | null
  note: string | null
  updatedAt: string | null
}

export interface DailyOutputForm {
  enabled?: number
  /** 每天起跑时间点列表（HH:mm）；后端兼容旧的 runTime 单时刻入参 */
  runTimes?: string[]
  dailyCount?: number
  publishMode?: string
}

/** 四道闸里现在会拦住今天这一轮的那一道；`message` 由后端按 DailyOutputSkipReason 同源发出 */
export interface DailyOutputBlocker {
  code: string
  message: string
}

/** 到点前的就绪判读：与「开始那一轮」同一套判据，不排产、不写留痕 */
export interface DailyOutputReadiness {
  enabled: boolean
  /** 第一个起跑时间点，保留兼容 */
  runTime: string | null
  /** 全部起跑时间点（HH:mm，排序去重） */
  runTimes: string[]
  dailyCount: number
  publishMode: string
  delivered: boolean
  siteId: number | null
  columnPageCount: number
  keywordAvailable: boolean
  autoExpandOnEmpty: boolean
  quotaEnough: boolean
  ready: boolean
  blockers: DailyOutputBlocker[]
}

export const dailyOutputApi = {
  /** 读这一家的配置（没配过时后端补一行「关着」的默认值，不会回 null） */
  config: (tenantId?: number) =>
    http.get<DailyOutputConfig>('/workspace/daily-output/config', { params: { tenantId } }),

  /** 只提交改过的那几项：后端对没带的字段一律不动 */
  save: (form: DailyOutputForm, tenantId?: number) =>
    http.put<DailyOutputConfig>('/workspace/daily-output/config', form, { params: { tenantId } }),

  /** 最近几天的留痕，默认 14 天 */
  runs: (tenantId?: number, limit = 14) =>
    http.get<DailyOutputRun[]>('/workspace/daily-output/runs', { params: { tenantId, limit } }),

  /** 到点前的就绪判读：开着但四道闸没过时，配置卡上要提前说清是哪一道 */
  readiness: (tenantId?: number) =>
    http.get<DailyOutputReadiness>('/workspace/daily-output/readiness', { params: { tenantId } })
}
