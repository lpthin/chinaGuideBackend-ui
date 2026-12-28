// 运营管理模块类型定义

// 运营统计相关类型
export interface OperationStats {
  totalArticles: number
  totalViews: number
  totalUsers: number
  totalLikes: number
}

export interface TrafficTrendItem {
  date: string
  views: number
  articles: number
}

/**
 * 运营总览（`GET /operation/dashboard`）。
 * `tenantUnreadable` 为真表示这一家读不到——此时两个空态字段带着后端给的成因，
 * 界面摆「—」并念那一句，不能把读不到摆成 0。
 */
export interface OperationDashboard {
  today: { views: number; articles: number; activeUsers: number }
  weeklyTrend: TrafficTrendItem[]
  keyMetrics: {
    totalArticles: number
    totalViews: number
    totalComments: number
    totalLikes: number
    totalUsers: number
    totalCases: number
  }
  tenantUnreadable?: boolean
  emptyReason?: string
  emptyLine?: string
}

export interface CategoryDistributionItem {
  categoryId: number
  categoryName: string
  count: number
}

export interface UserStats {
  totalUsers: number
  activeUsers: number
  newUsers: number
}

export interface UserGrowthItem {
  month: string
  newUsers: number
  activeUsers: number
}

export interface UserActivityItem {
  level: number
  levelKey: string
  description: string
  count: number
}

export interface TrafficSourceItem {
  source: string
  sourceKey: string
  count: number
}

export interface DeviceDistributionItem {
  device: string
  deviceKey: string
  count: number
}

// 客户案例
export interface CustomerCase {
  id: number
  tenantId: number
  siteId?: number | null
  customerName: string
  customerLogo: string
  industry: string
  title: string
  summary: string
  content: string
  coverImage: string
  tags: string
  tagList?: string[]
  viewCount: number
  sort: number
  /** DRAFT / PUBLISHED，后端存储与返回都是大写 */
  status: string
  /**
   * 对外 SEO 三件套与详情页首包的结构化数据。空着时门户退回这一条的标题与摘要，
   * schema 没有退回（库里没填就是不填）。
   */
  seoTitle?: string | null
  seoDescription?: string | null
  seoKeywords?: string | null
  schemaJson?: string | null
  /** 演示内容包生成的行：门户只列 PUBLISHED 且非演示 */
  isDemo?: boolean
  createdAt: string
  updatedAt: string
  /** 语言模式（P1）：源语言、实际展示语言、按语言标题与四态 */
  sourceLocale?: string
  displayLocale?: string
  titleInLocale?: string
  translationState?: string
  localeStatuses?: Record<string, string>
}

// 数据报表
export interface DataReport {
  id: number
  tenantId: number
  reportType: string
  reportName: string
  reportData: string
  parsedData?: ReportData
  startDate: string
  endDate: string
  status: string
  createdAt: string
  updatedAt: string
}

export interface ReportData {
  totalViews?: number
  totalLikes?: number
  totalShares?: number
  articleCount?: number
  keywordCount?: number
  topArticles?: ArticleRank[]
  topKeywords?: KeywordRank[]
  dailyStats?: DailyStat[]
}

export interface ArticleRank {
  id: number
  title: string
  views: number
}

export interface KeywordRank {
  keyword: string
  count: number
}

export interface DailyStat {
  date: string
  views: number
  likes: number
  shares: number
}

// 查询参数
export interface CustomerCaseQuery {
  tenantId: number
  industry?: string
  status?: string
  keyword?: string
  siteId?: number
  locale?: string
  translationState?: string
  page?: number
  size?: number
}

export interface DataReportQuery {
  tenantId: number
  reportType?: string
  page?: number
  size?: number
}

// 创建/更新表单
export interface CustomerCaseForm {
  id?: number
  tenantId: number
  /** 所属站点：多站租户必须绑定，避免内容落到所有站点 */
  siteId?: number
  customerName: string
  customerLogo?: string
  industry?: string
  title: string
  summary?: string
  content: string
  coverImage?: string
  tags?: string
  sort?: number
  status?: string
}

export interface DataReportForm {
  id?: number
  tenantId: number
  reportType: string
  reportName: string
  reportData?: string
  startDate?: string
  endDate?: string
  status?: string
}

// 分页结果
export interface PageResult<T> {
  records: T[]
  total: number
  page: number
  size: number
  pages: number
  /**
   * 这一页没行时是哪一种空（`NONE` / `NOT_VISIBLE` / `OUT_OF_RANGE`，出处是后端 `EmptyResultReasons`）。
   * 后端 `/api/operation/cases` 从 M-P53 起真答这一格；null 或没有这一格 = 这一发后端没答是哪一种空，
   * 界面不许自己补一个（话术的唯一出处在后端，界面逐字念 `emptyLine`）。
   */
  emptyReason?: string | null
  /** 与 `emptyReason` 同源的整句中文 */
  emptyLine?: string | null
}
