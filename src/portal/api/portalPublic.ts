/**
 * 门户公开接口封装（访客侧，不带任何登录态）。
 *
 * 与后台的 src/api/http.ts 严格分开：这里用裸 axios，不带 Authorization、不带租户头。
 * 站点身份只由访问域名决定，本地预览用 ?site={租户代码} 显式指定，
 * 该参数只在后端打开 app.portal.allow-site-param 时生效（生产关闭）。
 */
import axios from 'axios'
import { resolvePortalLocale, resolveSiteCode } from './portalData'

const BASE = '/api/portal/public'

/**
 * 预览令牌在地址栏里的那一个参数名，前端一侧的唯一出处。
 * 后端对应的是 {@code SiteVisibilityGuard.PREVIEW_TOKEN_PARAM}（查询参数）与
 * {@code PREVIEW_TOKEN_HEADER}（请求头）；换名字等于把已发出去的链接集体作废。
 */
export const PREVIEW_TOKEN_PARAM = 'reviewToken'

/**
 * 地址栏里现在有没有预览令牌（只读地址栏，不落 sessionStorage——纪律见 useReviewMode 顶部）。
 * 整站级预览能在翻页之后还带着它，是因为路由那一层把参数一直挂在 URL 上（previewNavigation.ts），
 * 不是因为这里存了一份。
 */
export function previewTokenOfUrl(): string {
  const value = new URLSearchParams(window.location.search).get(PREVIEW_TOKEN_PARAM)
  return value && value.trim() ? value.trim() : ''
}

export interface PortalSeo {
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string | null
  canonicalUrl: string | null
  robotsMeta: string | null
  ogTitle: string | null
  ogDescription: string | null
  ogImage: string | null
  schemaJson: string | null
  faqJson: string | null
}

export interface PortalCompanyBrief {
  name: string | null
  logo: string | null
  description: string | null
  copyright: string | null
  phone: string | null
  email: string | null
  address: string | null
  /**
   * ICP 备案号（V132 起在 `portal_company_info` 上有列了）。
   *
   * <p>标成可选是因为后端**今天**还没把它放进壳里：`PortalContentDTO.CompanyBrief` 至今没有这一格，
   * 备案号的真源目前只在门户数据那份（`companyInfo.icpNumber`，页脚区块经 $data 绑定拿到）。
   * 壳哪天补上同名的一格，页脚不用改就读得到——写成必填就是照着一份不存在的契约写类型，
   * 而这份仓库为这类字段名流过不止一次的红。</p>
   */
  icpNumber?: string | null
  /** 站点图标（企业资料 favicon_url，没填回落到租户那一格）：访客页 head 的 icon 直接读它 */
  favicon?: string | null
}

export interface PortalNavItem {
  title: string
  url: string
  articleCount: number | null
  /** 导航分组稳定键（guides / cities / about）；为空表示这一条直接摆在一级。后端只给标记，不改条数与组内顺序 */
  group?: string | null
  /** 分组显示名（按当前语言）：中文站「指南 / 城市 / 关于」，英文站 Guides / Cities / About */
  groupLabel?: string | null
}

export interface PortalLocaleOption {
  code: string
  label: string
  isDefault: boolean
}

/** 可切换语言：目标语言码、显示名、那一语言下的地址、是否存在译文 */
export interface PortalAlternate {
  locale: string
  label: string
  path: string
  available: boolean
}

export interface PortalSiteShell {
  siteId: number
  siteName: string | null
  siteCode: string | null
  /** 这次实际出内容的语言（可能因缺译稿回落到默认语言） */
  locale?: string | null
  defaultLocale?: string | null
  enabledLocales?: PortalLocaleOption[] | null
  localeFallback?: boolean
  baseUrl: string | null
  company: PortalCompanyBrief
  seo: PortalSeo | null
  nav: PortalNavItem[]
  /** 这一份壳是预览令牌翻出来的（只有候选站那一档为 true）：界面上会写库的区块据此关掉操作 */
  previewAuthorized?: boolean
  /** Q3 对外行业演示站（site_type=demo_showcase 且 enabled）：页头据此挂「演示站」标识 */
  demoShowcase?: boolean
  /** 留资隐私告知正文（站点设置里配）；null 时留资表单用默认文案兜底（同意勾选始终必选） */
  privacyNotice?: string | null
  /** 隐私告知版本号：访客勾选同意后随线索一起留痕 */
  privacyVersion?: string | null
}

export interface PortalArticleItem {
  id: number
  slug: string | null
  title: string | null
  summary: string | null
  coverImage: string | null
  publishedAt: string | null
  categoryName: string | null
  categorySlug: string | null
  tags: string[]
  link: string
}

export interface PortalArticleRef {
  id: number
  slug: string | null
  title: string | null
  link: string
}

export interface PortalArticleDetail {
  id: number
  slug: string | null
  title: string | null
  summary: string | null
  contentMd: string | null
  coverImage: string | null
  publishedAt: string | null
  /** 5.1 第 8 项：最后一次人工核对日期；老文章没有就为 null，界面不占位 */
  verifiedAt: string | null
  categoryName: string | null
  categorySlug: string | null
  tags: string[]
  source: string | null
  authorName: string | null
  /** AI 引用要点（article_version.geo_citation_summary），没有则为 null，界面不占位 */
  citationSummary: string | null
  seo: PortalSeo | null
  prev: PortalArticleRef | null
  next: PortalArticleRef | null
  link: string
  locale?: string | null
  defaultLocale?: string | null
  alternates?: PortalAlternate[] | null
}

export interface PortalCaseDetail {
  id: number
  title: string | null
  summary: string | null
  content: string | null
  coverImage: string | null
  customerName: string | null
  industry: string | null
  tags: string[]
  publishedAt: string | null
  seo: PortalSeo | null
  link: string
  locale?: string | null
  defaultLocale?: string | null
  alternates?: PortalAlternate[] | null
}

export interface PortalCategoryNode {
  id: number
  name: string
  slug: string | null
  description: string | null
  parentId: number | null
  sortOrder: number | null
  articleCount: number
  link: string
  children: PortalCategoryNode[]
}

export interface PortalJobItem {
  id: number
  title: string
  department: string | null
  jobType: string | null
  location: string | null
  salaryText: string | null
  experienceReq: string | null
  educationReq: string | null
  description: string | null
  requirements: string | null
  benefits: string | null
  publishAt: string | null
}

export interface PortalPage<T> {
  records: T[]
  total: number
  page: number
  size: number
}

/**
 * 页面模型：访客拿到的区块序列（后端 RenderedPage）。
 *
 * props 里的 {"$data":...} 已在服务端解析完，前端拿不到也不需要知道数据从哪来；
 * rendererKey 只允许命中 src/portal/blocks/registry.ts 里登记的组件，命不中就整块不渲染。
 */
export interface RenderedBlock {
  instanceId: string
  blockKey: string
  rendererKey: string
  props: Record<string, unknown>
}

export interface RenderedPageSeo {
  title: string | null
  description: string | null
  keywords: string | null
}

export interface RenderedPage {
  id: number
  slug: string | null
  path: string | null
  title: string | null
  pageKind: string | null
  locale?: string | null
  defaultLocale?: string | null
  localeFallback?: boolean
  alternates?: PortalAlternate[] | null
  theme: Record<string, string | number> | null
  seo: RenderedPageSeo | null
  blocks: RenderedBlock[] | null
  skippedBlocks: string[] | null
  /** 只有预览令牌那条路会填；访客正常访问永远是 undefined，界面据此显示「这是预览页」提示条 */
  reviewLabel?: string | null
}

export class PortalApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request<T>(method: 'get' | 'post', path: string, payload: Record<string, unknown> = {},
  sendPreviewToken = false): Promise<T> {
  const site = resolveSiteCode()
  const locale = resolvePortalLocale()
  const params = { ...(site ? { site } : {}), ...(locale ? { locale } : {}) }
  // 预览令牌走请求头这一条通道（后端 SiteVisibilityGuard.PREVIEW_TOKEN_HEADER）：
  // 站级令牌（候选站那一档）认的就是「这一整站」，公开取数口的每一条——站点壳、导航、
  // 文章列表、案例详情——都必须带着同一枚令牌才拿得到内容。只在少数几条口上带，
  // 结果就是「首屏有内容、一点导航就变成别的租户或 404」，那种串台最难看出来。
  // 地址栏里没有令牌时一个头都不加：匿名访客的请求不该多一次会话表查询的机会。
  const previewToken = previewTokenOfUrl()
  const tokenHeader = (previewToken && (method === 'get' || sendPreviewToken))
    ? { headers: { 'X-Review-Token': previewToken } }
    : {}
  try {
    const response = method === 'get'
      ? await axios.get(path, { params: { ...params, ...payload }, ...tokenHeader })
      // 公开写口默认不带令牌：/track 按域名归属，/inquiry 在预览视图连提交按钮都不给
      // （后端 InquiryService 里还有同一口径的一道闸），带上只是给一套还没交付的站多开一条写入口。
      // 唯一的例外是评论与点赞这两条（见 submitArticleComment），它们必须让后端知道
      // 「这一页是被令牌翻开的」，否则访客看到的会是「无法定位站点」而不是那句真话。
      : await axios.post(path, payload, { params, ...tokenHeader })
    const body = response.data
    if (body && typeof body.success === 'boolean') {
      // 判成功的唯一依据是 success：/tickets 这类无返回值端点的 data 就是 null，
      // 拿 data!==undefined 当成功条件会把一次正常的提交报成失败。
      if (body.success) return body.data as T
      throw new PortalApiError(body.message || '门户数据获取失败', response.status, body.code || 'ERROR')
    }
    throw new PortalApiError('门户返回了无法识别的数据结构', response.status, 'BAD_PAYLOAD')
  } catch (error) {
    if (error instanceof PortalApiError) {
      throw error
    }
    const status = axios.isAxiosError(error) ? error.response?.status ?? 0 : 0
    const code = axios.isAxiosError(error) ? error.response?.data?.code ?? 'ERROR' : 'ERROR'
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined
    throw new PortalApiError(message || '门户数据获取失败', status, code)
  }
}

function get<T>(path: string, params: Record<string, unknown> = {}): Promise<T> {
  return request<T>('get', path, params)
}

/**
 * 预览令牌下的改版工单。
 *
 * 后端对「令牌无效」也返回 success:true 且什么都不落库（不给探测者区分无效/过期/内容非法的信号），
 * 所以调用方不能只看状态码判断「已提交」，必须带一句「已收到，运营会处理」这种不承诺结果的文案。
 *
 * @param withPreviewToken 仅评论与点赞这两条置 true，理由见 request 里那段注释；
 *   工单那条令牌本来就在路径里，留资与埋点则一律不带。
 */
function post<T>(path: string, payload: Record<string, unknown> = {}, withPreviewToken = false): Promise<T> {
  return request<T>('post', path, payload, withPreviewToken)
}

export function fetchSiteShell(): Promise<PortalSiteShell> {
  return get<PortalSiteShell>(`${BASE}/site`)
}

/**
 * Q3 对外行业展示页的一条：后端只回已上线演示站 + 已发布且 public_visible 的配方，
 * 不含设计系统/提示词/变量契约。`url` 在本地是 `/?site=code`，生产按演示站域名拼绝对地址。
 */
export interface IndustryShowcaseItem {
  recipeKey: string
  recipeName: string
  industryCode: string
  industryLabel: string
  tagline: string
  siteCode: string | null
  siteName: string | null
  brandName: string | null
  url: string | null
  demoLabel: string
}

/** 展示页不依赖访问域名：这一口是平台公开面，不是某个租户的门户 */
export function fetchIndustryShowcase(): Promise<IndustryShowcaseItem[]> {
  return get<IndustryShowcaseItem[]>(`${BASE}/industry-showcase`)
}

export function fetchArticles(params: { category?: string; page?: number; size?: number } = {}) {
  return get<PortalPage<PortalArticleItem>>(`${BASE}/articles`, params)
}

/** 详情 key 可能是中文 slug：这里统一编码，路由参数拿到的是已解码值 */
export function fetchArticle(idOrSlug: string | number): Promise<PortalArticleDetail> {
  return get<PortalArticleDetail>(`${BASE}/articles/${encodeURIComponent(String(idOrSlug))}`)
}

/**
 * 评论区（P9-C / G-08）：这一组三条口是门户第二条匿名写口，形状跟留资不一样，界面话术也就不一样。
 *
 * 留资对「真收了 / 被限流了 / 命中蜜罐」一律回同一句已收到，而评论这边：
 * ① 格式不合规与限流回<b>真错</b>（PortalApiError，带 code），界面必须把那句原样念出来——
 *    对着输入框的人等的是结果，告诉他「已提交」再把话丢掉，等于教他明天再来写一遍；
 * ② 蜜罐与重复内容仍然回成功形状，但 accepted:false，界面照 message 念，不多承诺一句。
 * 所以这里唯一的规则是：<b>message 只从后端拿，前端一个字都不抄</b>（含「等待审核」那句）。
 */
export interface PortalCommentItem {
  id: number
  authorName: string | null
  content: string
  createdAt: string | null
}

export interface PortalArticleComments {
  items: PortalCommentItem[]
  total: number
  likeCount: number
}

export function fetchArticleComments(idOrSlug: string | number, page = 1, size = 10): Promise<PortalArticleComments> {
  return get<PortalArticleComments>(`${BASE}/articles/${encodeURIComponent(String(idOrSlug))}/comments`, { page, size })
}

/** 访客写评论：authorName 留空后端会填「匿名读者」，所以这里不做必填 */
export interface PortalCommentPayload {
  authorName?: string | null
  content: string
  /** 蜜罐：正常表单里隐藏且永不初值 */
  website?: string
}

/** 后端的 CommentReceipt；前端只念 message，不拿 needsReview 去自造一句文案 */
export interface PortalCommentReceipt {
  accepted: boolean
  needsReview: boolean
  message: string
}

export function submitArticleComment(idOrSlug: string | number, payload: PortalCommentPayload): Promise<PortalCommentReceipt> {
  // withPreviewToken=true：预览视图后端回的是那句真话「这个页面还在预览阶段，暂不接收评论」，
  // 不带令牌的话 access() 直接为空，访客看到的会是「无法定位站点」——那是我们的 bug，不是答案。
  return post<PortalCommentReceipt>(`${BASE}/articles/${encodeURIComponent(String(idOrSlug))}/comments`,
    { ...payload }, true)
}

/**
 * 访客点赞：按 IP 去重，重复点不报错也不减，回的是当前总数。
 * 界面必须以返回值为准刷新数字，绝不本地 +1——那样一个人连点五下，页面上就多了五个赞。
 */
export interface PortalLikeReceipt {
  likeCount: number
  recorded: boolean
}

export function likeArticle(idOrSlug: string | number): Promise<PortalLikeReceipt> {
  return post<PortalLikeReceipt>(`${BASE}/articles/${encodeURIComponent(String(idOrSlug))}/like`, {}, true)
}

/**
 * 案例取数：industry 走后端精确匹配（PortalContentService.cases 的 eq 口径），
 * 值必须原样取自 fetchCaseFacets()，自己拼「制造类」这种近似词只会筛出空。
 */
export function fetchCases(params: { industry?: string; page?: number; size?: number } = {}) {
  return get<PortalPage<PortalCaseItem>>(`${BASE}/cases`, params)
}

export interface PortalCaseItem {
  id: number
  title: string | null
  customerName: string | null
  industry: string | null
  summary: string | null
  coverImage: string | null
  link: string
}

/**
 * 案例的可选行业（/cases/facets）。与 /cases 共用同一份可见性 wrapper，
 * 所以筛选行里绝不会多出一个点开为空的行业；一条都没有时后端回空列表而不是 null。
 */
export interface PortalCaseFacets {
  industries: string[]
}

export function fetchCaseFacets(): Promise<PortalCaseFacets> {
  return get<PortalCaseFacets>(`${BASE}/cases/facets`)
}

export function fetchCase(id: number | string): Promise<PortalCaseDetail> {
  return get<PortalCaseDetail>(`${BASE}/cases/${id}`)
}

export function fetchCategories(): Promise<PortalCategoryNode[]> {
  return get<PortalCategoryNode[]>(`${BASE}/categories`)
}

export function fetchJobs(params: { page?: number; size?: number } = {}) {
  return get<PortalPage<PortalJobItem>>(`${BASE}/jobs`, params)
}

/**
 * 取一个已发布页面的区块序列。slug 用 PortalUrls.slugOfPath 从访客地址反推：
 * / → home、/about → about、/p/my-page → my-page。
 * 未发布或不存在的页面后端返回 404 + 中文消息，这里原样抛 PortalApiError，不做「返回首页」的降级
 * ——把 404 变成首页会让爬虫以为站点内容错位，也会掩盖站点没建页面这个真实问题。
 */
export function fetchPublicPage(slug: string): Promise<RenderedPage> {
  return get<RenderedPage>(`${BASE}/p/${encodeURIComponent(slug)}`)
}

/**
 * 预览链接访客侧：用令牌取这一页（草稿状态也能看到，这正是令牌存在的理由）。
 * 令牌无效/过期时后端回 404 + 中文「预览链接无效或已过期」，这里原样抛错，界面显示一句人话即可。
 */
export function fetchReviewPage(token: string): Promise<RenderedPage> {
  return get<RenderedPage>(`${BASE}/review/${encodeURIComponent(token)}/page`)
}

/**
 * 这一条令牌到底是「开一页」还是「开一整站」，以及它能不能提改版工单。
 *
 * 为什么必须问后端而不是自己猜：猜的两种错法都真实发生过——
 * ① 见到 reviewToken 就当整站，于是逐页令牌去取公开取数口，客户看到的是「域名未绑定站点」；
 * ② 见到 reviewToken 就摆圈选工具条，而候选站那条按拍板 1A/R-3 根本没有写口，
 *    后端对无效写一律恒回 200 且一行不落（§9-7），界面那句「已收到」就成了
 *    把客户意见静默丢掉的那只手。作用域与写口这两件事只有库里那一行 scope 知道。
 */
export interface PortalReviewContext {
  /** 'site' = 整站级（候选站那一档）；'page' = 逐页预览 */
  scope: 'site' | 'page' | string
  ticketWritable: boolean
  label: string | null
  expiresAt: string | null
}

export function fetchReviewContext(token: string): Promise<PortalReviewContext> {
  return get<PortalReviewContext>(`${BASE}/review/${encodeURIComponent(token)}/context`)
}

/**
 * 提交一条改版工单。字段严格限制在后端白名单内：
 * blockInstanceId / blockKey / path / viewport / clientText / intent。
 * path 只是给人看的定位线索，后端认的是令牌里的页面 id，所以这里不传 pageId。
 */
export interface ReviewTicketPayload {
  blockInstanceId?: string | null
  blockKey?: string | null
  path?: string | null
  viewport?: string | null
  clientText?: string | null
  intent?: string | null
}

export function submitReviewTicket(token: string, payload: ReviewTicketPayload): Promise<void> {
  return post<void>(`${BASE}/review/${encodeURIComponent(token)}/tickets`, payload as Record<string, unknown>)
}

/**
 * 访客留资（inquiry-form 区块唯一的落库通道）：免鉴权公开写口，站点只由访问域名决定，
 * 所以这里没有任何 siteId 可填。
 *
 * 后端对「真收了 / 被限流了 / 命中蜜罐」回的是同一个 accepted:true，前端拿不到可分支的信息：
 * 调用方只在请求没抛错时按「已收到」提示，绝不去判返回值，也不因返回值多说一句承诺。
 */
export interface PortalInquiryPayload {
  name?: string
  /** 访客公司名（可空）：后端收进 portal_guestbook.company_name，超 100 字整条不收 */
  company?: string
  /** 预算范围档位码：取值只可能是 fetchInquiryBudgets() 的那几个键，词表外的值后端只丢这一格 */
  budget?: string
  phone?: string
  email?: string
  content?: string
  /** 蜜罐：正常表单里隐藏且永不初值 */
  website?: string
  /** 来源页路径，后端按门户地址白名单收，超范围的整条静默丢弃 */
  page?: string | null
  /** 隐私告知同意（必选）：缺省 / false 后端整条静默丢弃（Spec v3 §5.6） */
  consent: boolean
  /** 访客勾选时看到的那一版隐私告知版本号：空时后端按站点当前版本留痕 */
  consentVersion?: string | null
}

export function submitInquiry(payload: PortalInquiryPayload): Promise<void> {
  return post<void>(`${BASE}/inquiry`, { ...payload })
}

/**
 * 预算范围档位词表（码 → 中文），唯一出处是后端 InquiryBudgets。
 * 表单里那个下拉不许在 TS 抄第二份：档位是我们筛线索用的枚举，抄一份就会跟后端分家。
 */
export function fetchInquiryBudgets(): Promise<Record<string, string>> {
  return get<Record<string, string>>(`${BASE}/inquiry-budgets`)
}

/**
 * 采集器的动作枚举词表（值 → 中文标签），来自后端白名单。
 * 令牌无效时后端回空对象，界面就不显示下拉——不猜、不在 TS 里抄一份兜底。
 */
export function fetchReviewIntentOptions(token: string): Promise<Record<string, string>> {
  return get<Record<string, string>>(`${BASE}/review/${encodeURIComponent(token)}/options`)
}
