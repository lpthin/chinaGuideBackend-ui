// 门户网站模块 API
import http from './http'
import type {
  Banner,
  JobPost,
  PortalMessage,
  PortalMessageStats,
  PortalMessageGroupStat,
  PortalBroadcastReadRow,
  PortalMessageBroadcast,
  Guestbook,
  CompanyInfo,
  BannerQuery,
  JobPostQuery,
  PortalMessageQuery,
  GuestbookQuery,
  BannerForm,
  JobPostForm,
  GuestbookReply,
  GuestbookStats,
  CompanyInfoForm,
  PageResult
} from '../types/portal'

// Banner API
export const bannerApi = {
  // 获取Banner列表
  list: (params: BannerQuery) =>
    http.get<PageResult<Banner>>('/portal/banners', { params }),

  // 获取Banner详情
  get: (id: number) =>
    http.get<Banner>(`/portal/banners/${id}`),

  // 创建Banner
  create: (data: BannerForm) =>
    http.post<Banner>('/portal/banners', data),

  // 更新Banner
  update: (id: number, data: BannerForm) =>
    http.put<Banner>(`/portal/banners/${id}`, data),

  // 删除Banner
  delete: (id: number) =>
    http.delete(`/portal/banners/${id}`),

  // 上架/下架：门户只渲染 ENABLED 的 Banner，状态只能走这两个动作
  enable: (id: number) =>
    http.post<Banner>(`/portal/banners/${id}/enable`),

  disable: (id: number) =>
    http.post<Banner>(`/portal/banners/${id}/disable`)
}

// 职位管理 API
export const jobPostApi = {
  // 获取职位列表
  list: (params: JobPostQuery) =>
    http.get<PageResult<JobPost>>('/portal/jobs', { params }),

  // 获取职位详情
  get: (id: number) =>
    http.get<JobPost>(`/portal/jobs/${id}`),

  // 创建职位
  create: (data: JobPostForm) =>
    http.post<JobPost>('/portal/jobs', data),

  // 更新职位
  update: (id: number, data: JobPostForm) =>
    http.put<JobPost>(`/portal/jobs/${id}`, data),

  // 删除职位
  delete: (id: number) =>
    http.delete(`/portal/jobs/${id}`),

  // 上架/下架：门户招聘页只列 OPEN 职位
  publish: (id: number) =>
    http.post<JobPost>(`/portal/jobs/${id}/publish`),

  close: (id: number) =>
    http.post<JobPost>(`/portal/jobs/${id}/close`)
}

// 站内信 API
export const portalMessageApi = {
  // 获取消息列表（收件箱）
  list: (params: PortalMessageQuery) =>
    http.get<PageResult<PortalMessage>>('/messages', { params }),

  // 获取消息统计（超管切进某家客户时显式带 tenantId，与留言统计同一口径）
  stats: (tenantId?: number | null) =>
    http.get<PortalMessageStats>('/messages/stats', { params: tenantId ? { tenantId } : {} }),

  // 我收到的消息按类型分组（每组 total / unread），站内信页分组与分组已读用
  groupStats: (tenantId?: number | null) =>
    http.get<PortalMessageGroupStat[]>('/messages/group-stats', { params: tenantId ? { tenantId } : {} }),

  // 分组已读：不传 messageType 时把收件箱所有未读标已读，传了只动这一组；返回改动条数
  markGroupRead: (messageType?: string, tenantId?: number | null) =>
    http.put<number>('/messages/read-all', undefined, {
      params: {
        messageType: messageType?.trim() || undefined,
        tenantId: tenantId || undefined
      }
    }),

  // 获取发件箱列表
  outbox: (params: PortalMessageQuery) =>
    http.get<PageResult<PortalMessage>>('/messages/outbox', { params }),

  // 广播发送消息
  broadcast: (data: PortalMessageBroadcast) =>
    http.post<{ count: number }>('/messages/broadcast', data),

  // 平台档「我发的公告被读了多少」：跨租户按发送人收，只有超管读得到（后端 /messages/broadcast-summary）
  broadcastSummary: () =>
    http.get<PortalBroadcastReadRow[]>('/messages/broadcast-summary'),

  // 发送消息
  send: (data: { tenantId: number; receiverId: number; title: string; content: string }) =>
    http.post<PortalMessage>('/messages', data),

  // 标记已读
  markRead: (id: number) =>
    http.put(`/messages/${id}/read`),

  // 删除消息
  delete: (id: number) =>
    http.delete(`/messages/${id}`)
}

// 留言板 API
export const guestbookApi = {
  // 获取留言列表
  list: (params: GuestbookQuery) =>
    http.get<PageResult<Guestbook>>('/guestbook', { params }),

  // 获取留言详情
  get: (id: number) =>
    http.get<Guestbook>(`/guestbook/${id}`),

  // 提交留言
  submit: (data: Partial<Guestbook>) =>
    http.post<Guestbook>('/guestbook', data),

  /** 留言种类的中文标签（普通留言 / 留资线索）。列表页那个徽标只有这一个来源 */
  types: () =>
    http.get<Record<string, string>>('/guestbook/types'),

  /** 预算范围档位的中文标签：那一格库里存的是码，说法只有这一个来源（与 types 同一口径） */
  budgets: () =>
    http.get<Record<string, string>>('/guestbook/budgets'),

  /**
   * 四个统计数一口回完。后端 `GET /guestbook/stats` 早就在（`GuestbookController#stats`），
   * 改前这一屏没叫过它，改发四口 `list?page=1&size=1` 只为各拿一个 `total`（M-P100 现测：3/1/2/3 两边逐字相同）。
   */
  stats: (tenantId?: number | null) =>
    http.get<GuestbookStats>('/guestbook/stats', { params: tenantId ? { tenantId } : {} }),

  // 回复留言
  reply: (id: number, replyContent: string, replierName?: string) =>
    http.put<Guestbook>(`/guestbook/${id}/reply`, { replyContent, replierName }),

  // 删除留言
  delete: (id: number) =>
    http.delete(`/guestbook/${id}`)
}

// 企业信息 API
/**
 * 站点归属只认查询参数 `siteId`（2026-12-28 拍板：写口统一显式携带，
 * 不再依赖后端「不传就取默认站」——多站租户默认站漂移会把资料写到别站）。
 */
function companyScopeParams(tenantId?: number | null, siteId?: number | null): Record<string, number> {
  return {
    ...(tenantId ? { tenantId } : {}),
    ...(siteId ? { siteId } : {}),
  }
}

export const companyInfoApi = {
  get: (tenantId?: number | null, siteId?: number | null) =>
    http.get<CompanyInfo>('/company/info', { params: companyScopeParams(tenantId, siteId) }),

  update: (data: CompanyInfoForm, tenantId?: number | null, siteId?: number | null) =>
    http.put<CompanyInfo>('/company/info', data, { params: companyScopeParams(tenantId, siteId) }),

  /** P1 语言档：按查看语言取企业信息（非默认语言优先返回译文，缺译回退源文并带四态） */
  getLocalized: (tenantId: number | null | undefined, locale: string, siteId?: number | null) =>
    http.get<any>('/company/info', {
      params: { ...companyScopeParams(tenantId, siteId), locale, translationState: 'all' },
    }),

  /** 保存某一非默认语言的企业信息译文（portal_company_info_translation，一行一语言） */
  saveTranslation: (
    locale: string,
    data: {
      companyName?: string
      shortName?: string
      address?: string
      cityName?: string
      provinceName?: string
      introduction?: string
      business?: string
      culture?: string
      copyrightText?: string
    },
    tenantId?: number | null,
    siteId?: number | null
  ) => http.put<any>('/company/info/translation', data, {
    params: { locale, ...companyScopeParams(tenantId, siteId) },
  }),

  /**
   * 省份清单（Spec-Q P3）：唯一出处是后端 `CompanyProvinceOptions`，界面一格省名都不抄。
   * 与 `get` 不同，这一发不分租户——它是代码资产，不是哪家企业的 data。
   */
  provinces: () => http.get<string[]>('/company/provinces'),

  // 品牌标识图片上传，返回 { url }
  uploadImage: (
    kind: 'logo' | 'favicon' | 'certificate',
    file: File,
    tenantId?: number | null,
    siteId?: number | null
  ) => {
    const formData = new FormData()
    formData.append('file', file)
    return http.post<{ url: string }>(`/company/${kind}`, formData, {
      params: companyScopeParams(tenantId, siteId),
      headers: { 'Content-Type': 'multipart/form-data' }
    })
  }
}


/**
 * 系统默认法务页（隐私政策 / 服务条款）：后端按本租户的企业信息生成，
 * 租户只能改「标题 / 生效日期与版本 / 正文小标题 / 正文」四格，版式不开放。
 */
export interface LegalPage {
  slug: 'privacy' | 'terms'
  title: string
  /** 生效日期与版本，例如「生效日期：2026-11-24　版本 1.0」 */
  subtitle: string | null
  heading: string | null
  text: string | null
  version: number
  /** 公开地址，页脚写死的就是 /p/privacy 与 /p/terms */
  path: string
  updatedAt: string | null
  /** P1 语言档：法务页在 portal_page_translation 里的译文状态 */
  pageId?: number
  locale?: string
  sourceLocale?: string
  translationState?: string
  localeStatuses?: Record<string, string>
}

export interface LegalPageForm {
  title?: string
  subtitle?: string
  heading: string
  text: string
  /** 乐观锁基线；页面被别人改过时后端会拒，界面据此提示刷新 */
  baseVersion?: number
}

export const legalPageApi = {
  list: (tenantId?: number | null) =>
    http.get<LegalPage[]>('/portal/legal', { params: tenantId ? { tenantId } : {} }),

  /** P1：按查看语言读法务页（非默认语言取 portal_page_translation 译文，缺译回退源文并带四态） */
  listLocalized: (tenantId: number | null | undefined, locale: string, translationState = 'all') =>
    http.get<LegalPage[]>('/portal/legal', {
      params: { ...(tenantId ? { tenantId } : {}), locale, translationState },
    }),

  /** P1：保存某一非默认语言的法务页译文四格（写 portal_page_translation，不碰源页） */
  saveTranslation: (slug: string, locale: string, data: LegalPageForm, tenantId?: number | null) =>
    http.put<LegalPage>(`/portal/legal/${slug}/translation`, data, {
      params: { locale, ...(tenantId ? { tenantId } : {}) },
    }),

  save: (slug: string, data: LegalPageForm, tenantId?: number | null) =>
    http.put<LegalPage>(`/portal/legal/${slug}`, data, { params: tenantId ? { tenantId } : {} }),

  reset: (slug: string, baseVersion?: number | null, tenantId?: number | null) =>
    http.post<LegalPage>(`/portal/legal/${slug}/reset`, null, {
      params: {
        ...(tenantId ? { tenantId } : {}),
        ...(baseVersion != null ? { baseVersion } : {})
      }
    })
}

export default {
  banner: bannerApi,
  jobPost: jobPostApi,
  message: portalMessageApi,
  guestbook: guestbookApi,
}
