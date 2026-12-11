import http from './http'
import type { PageResult } from '../types/article'

/**
 * 门户「页面即数据」管理端接口（需登录）。
 *
 * 这里刻意没有万能 PUT：改结构与改元信息是两个接口，发布/下线/回滚是动作而不是字段。
 * 原因和文章状态机一样——把 status 塞进保存接口就等于允许绕过状态机（后端 PortalPageController:24-27 同口径）。
 * layout 保存必带 baseVersion，冲突时后端回 409，http.ts 已映射成「数据已被他人修改，请刷新后重试」。
 */

/** 一行 portal_page。layoutJson/themeJson 是 JSON 字符串，字段名与后端实体逐字对齐 */
export interface PortalPage {
  id: number
  tenantId?: number | null
  siteId?: number | null
  slug: string | null
  title: string | null
  pageKind: string | null
  layoutJson: string | null
  themeJson: string | null
  navVisible: boolean | null
  navSort: number | null
  status: string
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string | null
  isDemo?: boolean | null
  version: number | null
  publishedAt: string | null
  createdBy: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** 页面某语言的译文新鲜度：页面 updatedAt 比译文 translatedAt 新即过期 */
export interface PortalPageFreshnessEntry {
  locale: string
  label: string
  present: boolean
  stale: boolean
  sourceUpdatedAt?: string | null
  translatedAt?: string | null
}

export interface PortalPageFreshness {
  pageId: number
  sourceLocale: string
  staleLocales: string[]
  staleLabels: string
  entries: PortalPageFreshnessEntry[]
}

/** 页面版本快照：谁改的、改了什么、由哪张工单或哪个参考站任务引起 */
export interface PortalPageVersion {
  id: number
  pageId: number
  versionNo: number
  title: string | null
  layoutJson: string | null
  themeJson: string | null
  changeSource: string | null
  ticketId: number | null
  referenceId: number | null
  note: string | null
  createdBy: string | null
  createdAt: string | null
}

export interface LayoutForm {
  /** 乐观锁基线；不传则后端不做冲突检查，构建器必须始终传 */
  baseVersion?: number | null
  layoutJson?: string | null
  themeJson?: string | null
  changeSource?: string | null
  ticketId?: number | null
  referenceId?: number | null
  note?: string | null
}

export interface ValidateResult {
  errors: string[]
  knownBlocks: string[]
}

/** 批量建栏目页的一行结果：created=false 必须带中文原因（后端 PageCreation 同形） */
export interface ColumnCreateResult {
  slug: string
  created: boolean
  reason: string | null
}

export interface ColumnSpec {
  slug: string
  title: string
  description?: string
}

/** 区块元数据：面板列表与 props 表单的唯一数据源，和后端 LayoutValidator 同源 */
export interface PortalBlockMeta {
  blockKey: string
  name: string
  category: string
  maxInstances: number
  rendererKey: string
  /** props 的 JSON Schema，additionalProperties=false */
  dataSchema: Record<string, unknown> | null
  /** $data 绑定的允许来源清单 */
  bindingSchema: { allowedSources?: string[]; note?: string } | null
  themeSlots: string[] | null
  /**
   * 「区块注册了、渲染器也在，但数据源永远接不通」——判据是后端 `PortalBlockCatalogue.UNWIRED_BLOCKS`，
   * 由 `PortalBlockController` 逐行现算成这一格（落成表字段就会出现「表里没同步、界面照样让人拖空壳」）。
   * 前端绝不自己列一份 team-grid/stats-band/logo-wall：那份清单一变，画廊里的标签就成了假话。
   */
  notWired?: boolean | null
  /** 页面壳区块（页头/页脚/辅助条）：由服务端统一拼装，搭建器不把它放进正文区块库 */
  shellBlock?: boolean | null
}

/** PUB-03：发布响应里的首包快照结果；failed 时页面已发出去，但快照没更新 */
export type PublishSnapshotStatus = 'ok' | 'failed' | 'skipped'

export interface PublishSnapshotFailure {
  locale: string
  reason: string
}

export interface PublishResult {
  page: PortalPage
  snapshotStatus: PublishSnapshotStatus
  snapshotFailures: PublishSnapshotFailure[]
}

export const portalPagesApi = {
  /**
   * 页面状态词表：唯一真相在后端 PageStatuses.labels()。
   * 这里曾经抄过一份 draft/published/offline 的中文映射，抄出来的那份不会跟着后端变，
   * 于是筛选下拉能选到一个后端不认的状态——所有状态词表都只从接口取。
   */
  statusLabels: () => http.get<Record<string, string>>('/portal/pages/statuses'),

  changeSourceLabels: () => http.get<Record<string, string>>('/portal/pages/change-sources'),

  /**
   * 全站页面的一次性全量读（后端不分页）。M-P74：整页没行时后端会答是哪一种空，
   * 所以返回体从裸数组换成带成因的分页形状，取数用 `.records`。
   */
  list: (params: { siteId?: number | null; status?: string; pageKind?: string } = {}) =>
    http.get<PageResult<PortalPage>>('/portal/pages', {
      params: {
        siteId: params.siteId ?? undefined,
        status: params.status || undefined,
        pageKind: params.pageKind || undefined,
      },
    }),

  get: (id: number) => http.get<PortalPage>(`/portal/pages/${id}`),

  versions: (id: number) => http.get<PortalPageVersion[]>(`/portal/pages/${id}/versions`),

  versionsDiff: (id: number, fromVersion: number, toVersion: number) =>
    http.get<Record<string, unknown>>(`/portal/pages/${id}/versions/${fromVersion}/diff/${toVersion}`),

  blocks: () => http.get<PortalBlockMeta[]>('/portal/blocks'),

  create: (data: Partial<PortalPage>, siteId?: number | null) =>
    http.post<PortalPage>('/portal/pages', data, { params: { siteId: siteId ?? undefined } }),

  /**
   * 按内容栏目清单一次建出栏目页（2026-11-16「页面即栏目」）。
   * 后端逐行回 { slug, created, reason }：跳过的行必须带原因，界面逐条念，不合并成「部分成功」。
   */
  createColumns: (siteId: number | null, columns: ColumnSpec[]) =>
    http.post<ColumnCreateResult[]>('/portal/pages/columns', { columns }, { params: { siteId: siteId ?? undefined } }),

  /** 只改标题/slug/栏目/SEO/导航等元信息，结构不在这里动 */
  updateMeta: (id: number, data: Partial<PortalPage>) =>
    http.put<PortalPage>(`/portal/pages/${id}`, data),

  updateLayout: (id: number, data: LayoutForm) =>
    http.put<PortalPage>(`/portal/pages/${id}/layout`, data),

  validate: (data: LayoutForm) => http.post<ValidateResult>('/portal/pages/validate', data),

  publish: (id: number, options?: {
    confirmStaleTranslations?: boolean
    /** 审核服务故障下的超管例外发布；后端只认「服务真不可用」且原因必填 */
    overrideReviewServiceFailure?: boolean
    overrideReason?: string
  }) =>
    http.post<PublishResult>(`/portal/pages/${id}/publish`, options ?? {}),

  /** 页面译文过期状态：发布前提示与页面编辑页共用 */
  translationFreshness: (id: number) =>
    http.get<PortalPageFreshness>(`/portal/pages/${id}/translation-freshness`),

  offline: (id: number) => http.post<PortalPage>(`/portal/pages/${id}/offline`),

  rollback: (id: number, versionNo: number) =>
    http.post<PortalPage>(`/portal/pages/${id}/rollback/${versionNo}`),

  remove: (id: number) => http.delete<void>(`/portal/pages/${id}`),

  /** 后台预览：按当前（可能是草稿）版本渲染，数据槽位已解析 */
  preview: (id: number) => http.get<PreviewPage>(`/portal/pages/${id}/preview`),
}

export interface PreviewBlock {
  instanceId: string
  blockKey: string
  rendererKey: string
  props: Record<string, unknown>
}

export interface PreviewPage {
  id: number
  slug: string | null
  path: string | null
  title: string | null
  pageKind: string | null
  theme: Record<string, string | number> | null
  seo: { title: string | null; description: string | null; keywords: string | null } | null
  blocks: PreviewBlock[] | null
  skippedBlocks: string[] | null
  reviewLabel?: string | null
}
