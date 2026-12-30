// Workspace 模块类型定义
import type { ArticleStatus, JobStatus, QueueStatus } from '../utils/contentStatus'
import type { EmptyCauseFields } from './emptyResult'

// 租户信息
export interface Tenant {
  id: number
  name: string
  code: string
  status: number
  logoUrl?: string
  contactEmail?: string
  contactPhone?: string
  website?: string
  description?: string
  createdAt?: string
  updatedAt?: string
}

// 仪表盘统计数据
export interface DashboardStats {
  totalArticles: number
  publishedCount: number
  draftCount: number
  totalViews: number
  todayCount: number
  monthCount: number
  pendingReview: number
  totalKeywords: number
  totalClusters: number
  articlesWeek: number
  keywordsWeek: number
  viewsWeek: number
  pendingWeek: number
}

export interface DashboardTrend {
  dates: string[]
  articles: number[]
  keywords: number[]
  views: number[]
  days: number
}

export interface DashboardCharts {
  articleTrend: DashboardTrend
  categoryDistribution: { name: string; value: number }[]
}

// 关键词聚类
export interface KeywordCluster {
  id: number
  name: string
  keywordCount: number
  avgSearchVolume: number
  avgCompetition: number
  status: 'active' | 'inactive'
  priority?: number
  searchIntent?: string
  articleDirection?: string
  articleTitle?: string
  contentPrompt?: string
  suggestedCategory?: string
  keywords?: string[]
  contentSuggestions?: KeywordContentSuggestion[]
  createdAt: string
  updatedAt: string
}

// 关键词内容建议
export interface KeywordContentSuggestion {
  id: number
  clusterId: number
  keyword?: string
  title: string
  outline?: string
  suggestion?: string
  contentPrompt?: string
  score?: number
  reason?: string
  priority?: 'high' | 'medium' | 'low'
  status: string
  createdAt: string
}

// 生成的文章内容
export interface GeneratedContent {
  id: number
  title: string
  content: string
  summary: string
  keywords: string
  /** 所属栏目页（页面即栏目，V218 起文章分类已删除） */
  columnPageId?: number | null
  status: ArticleStatus
  createdAt: string
  createdBy: string
  source?: string
  author?: string
  isTop?: boolean
  isRecommend?: boolean
  tags?: string[]
  seoTitle?: string
  seoDescription?: string
  seoKeywords?: string
  /** 头图地址；为空且未发布时文章列表与编辑页标「待补封面」（GEN-09） */
  coverImage?: string
  // 编辑页「GEO & SEO 设置」面板的四个字段，后端读写都在 /api/workspace/articles 上
  llmsSummary?: string | null
  geoCitationSummary?: string | null
  schemaJson?: string | null
  faqJson?: string | null
  /** 后端按 ArticleVersions 选中的那一版正文字数算出来的读数（列表与详情同一个出处） */
  wordCount?: number
}

// 审核项目（GET /workspace/reviews/pending 返回的就是文章，字段与后端一致）
export interface ReviewItem {
  localeStatuses?: Record<string, string>
  id: number
  articleId: number
  title: string
  summary?: string
  status: ArticleStatus
  reviewer?: string
  reviewedAt?: string
  createdAt: string
  /** 以下来自最新一条 article_ai_review，未预审时后端不返回 */
  originalScore?: number | null
  qualityScore?: number | null
  aiVerdict?: string | null
  aiOpinion?: string | null
  aiRiskFlags?: string[]
  aiReviewedAt?: string
  /** 主题相关性：relevant 放行 / off_topic 禁止通过 / unknown（含空值）需人工确认 */
  relevanceScore?: number | null
  relevanceVerdict?: 'relevant' | 'off_topic' | 'unknown' | string | null
  relevanceReason?: string | null
  /** 源稿语言码（如 zh-CN / en），列表区分语言与按语言筛选用 */
  sourceLocale?: string | null
  /** 发布前体检摘要：审核阶段就标出还有几项不达标，不等发布时才报错 */
  readiness?: ReviewReadinessSummary
}

// 待审列表的发布前体检摘要（PublishReadinessService.summary）
export interface ReviewReadinessSummary {
  ready: boolean
  missingCount: number
  messages?: string[]
}

// 审核弹窗的发布前体检（GET /workspace/reviews/{articleId}/preflight）
export interface ReadinessItem {
  code: string
  /** 发布口会报的那句人话 */
  message: string
  /** 修改建议 */
  suggestion: string
  /** 手动修改落点：content / faq / cover / seo / verify / column / translation / preReview */
  target: string
  /** 是否可由 AI 自动补齐 */
  aiFixable: boolean
}

export interface ReadinessResult {
  ready: boolean
  missingCount: number
  items: ReadinessItem[]
}

// AI 修改结果（POST /workspace/reviews/{articleId}/ai-fix）
export interface ReadinessFixResult {
  applied: Array<{ code: string; message: string }>
  failed: Array<{ code: string; reason: string }>
  title?: string
  seoTitle?: string
  seoDescription?: string
  contentMd?: string
  faqJson?: string
  coverImage?: string
  readiness: ReadinessResult
}

// 待发布队列记录（后端 PublishQueueDTO）
export interface PublishTask {
  id: number
  tenantId?: number
  siteId?: number
  articleId: number
  title: string
  platform: string
  priority?: number
  status: QueueStatus
  scheduledTime?: string
  publishTime?: string
  errorMessage?: string
  createdAt?: string
}

// 发布记录（后端 publish_job）
export interface PublishRecord {
  id: number
  tenantId?: number
  siteId?: number
  articleId: number
  title?: string
  dryRun?: boolean
  status: JobStatus
  outputPath?: string
  errorMessage?: string
  createdAt: string
  finishedAt?: string
}

// 媒体库资源
export interface Media {
  id: number
  tenantId: number
  name: string
  url: string
  thumbnail: string
  fileSize: number
  fileType: string
  width: number
  height: number
  category: string
  tags: string
  useCount: number
  ocrStatus?: string      // OCR分析状态: ANALYZING/COMPLETED/FAILED
  ocrText?: string        // OCR提取的文字
  aiDescription?: string  // AI生成的图片描述
  originalName?: string   // 原始文件名
  mimeType?: string       // MIME类型
  createdAt: string
  updatedAt: string
}

// 媒体库查询参数
export interface MediaQuery {
  tenantId: number
  category?: string
  keyword?: string
  fileType?: string
  page?: number
  size?: number
}

// 媒体库统计
export interface MediaStats {
  total: number
  totalSize: number
  imageCount: number
  videoCount: number
  documentCount: number
}

// 审核查询参数
export interface ReviewQuery {
  tenantId: number
  status?: string
  reviewer?: string
  page?: number
  size?: number
}

// 发布任务查询参数
export interface PublishQuery {
  tenantId: number
  status?: string
  platform?: string
  page?: number
  size?: number
}

// 内容生成参数
export interface GenerateContentParams {
  keyword: string
  columnPageId: number
  language: string
  tone: 'formal' | 'casual' | 'professional'
  wordCount: number
}

// 审核操作参数
export interface ReviewActionParams {
  id: number
  action: 'approve' | 'reject'
  comments?: string
}

// 分页结果
export interface PageResult<T> extends EmptyCauseFields {
  records: T[]
  total: number
  page: number
  size: number
  pages: number
}

// 审计日志
export interface AuditLog {
  id: number
  /** 这一发操作归属的客户；NULL = 没挂上任何一家（M-P109 起库里真有两种值） */
  tenantId: number | null
  /** 那个客户号怎么念（M-P110 拍板 Q-3 的四档），后端算好；界面不许自己拿号去猜名字 */
  tenantLabel?: string | null
  userId: number
  username: string
  action: string
  resource: string
  resourceId: string
  method: string
  ipAddress: string
  userAgent: string
  requestParams: string
  responseStatus: string
  errorMessage: string
  duration: number
  createdAt: string
}

// 审计日志查询参数
export interface AuditLogQuery {
  page?: number
  size?: number
  tenantId?: number
  /** 只筛「归属未知」那一档（后端 `tenantScope=unknown` → `tenant_id IS NULL`）；这一口没有 all/known 两档 */
  tenantScope?: 'unknown'
  action?: string
  resource?: string
  username?: string
  startDate?: string
  endDate?: string
}

// 审计日志统计
export interface AuditLogStats {
  total: number
  todayTotal: number
  errorCount: number
}

// ===== 超管专用「账号安全」那一屏（M-P110）=====

/** 屏内那个客户下拉的三档（拍板 Q-2）；`known` = 只看某一家，配合 `tenantId` 一起发 */
export type AccountSecurityTenantScope = 'all' | 'known' | 'unknown'

export interface AccountSecurityQuery {
  page?: number
  size?: number
  tenantScope?: AccountSecurityTenantScope
  tenantId?: number
  username?: string
  ip?: string
  startDate?: string
  endDate?: string
}

export interface LoginGuardQuery {
  page?: number
  size?: number
  guardType?: string
  keyword?: string
}

/** 登录风控记录（`login_guard`）：按账号/账号+IP 累计失败次数，阈值达成后锁定到 `lockedUntil` */
export interface LoginGuard {
  id: number
  guardType: string
  guardKey: string
  failCount: number
  windowStart: string | null
  lockedUntil: string | null
  lastFailAt: string | null
  updatedAt: string | null
}

/** 登录留痕（`login_log`）；`status` 的词表只有 success / failed 两档，出处是后端写入口 */
export interface LoginLog {
  id: number
  userId: number | null
  username: string
  loginIp: string
  userAgent: string
  loginType: string
  status: string
  failReason: string | null
  createTime: string
  tenantId: number | null
  /** 归属怎么念（后端算好）；客户空那一档按 user_id 分：平台账号那一发念「平台」，连 userId 都空念「账号查不到归属」 */
  tenantLabel?: string | null
}

/** 超管进客户视角的留痕（`tenant_switch_log`）；库里只有超管这一个账号会写这一张表 */
export interface TenantSwitchLog {
  id: number
  userId: number | null
  username: string
  fromTenantId: number | null
  fromTenantCode: string | null
  toTenantId: number | null
  toTenantCode: string | null
  ipAddress: string
  userAgent: string
  createdAt: string
  tenantId: number | null
  /** 出发的那一家怎么念；NULL 那行念「切换前在全局视角」 */
  fromTenantLabel?: string | null
  /** 进的那一家怎么念；NULL 那行念「退回全局视角」 */
  toTenantLabel?: string | null
}

// 报警规则
// 与后端 AlertRule 实体一致：channels/receivers 为逗号分隔字符串，triggerCondition 为 JSON 字符串，isActive 为 0/1
export interface AlertRule {
  id: number
  tenantId: number
  /** 归属的人话名字，后端读路径拼出来的：认不出来（含已注销）的号念「未知客户 #号」 */
  tenantLabel?: string
  name: string
  /** 报警类型（展示分类，如「每日产出未完成」） */
  alertType?: string
  triggerType: 'api_error' | 'exception' | 'ai_model_unreachable' | 'ai_model_missing' | 'custom'
  triggerCondition: string | null
  severity: 'low' | 'medium' | 'high' | 'critical'
  channels: string
  receivers: string
  isActive: number
  createdAt: string
  updatedAt: string
}

// 弹窗表单使用的形态（多选/开关/JSON 编辑器）
export interface AlertRuleForm {
  id?: number
  tenantId?: number
  name: string
  alertType: string
  triggerType: AlertRule['triggerType']
  triggerCondition: Record<string, any>
  severity: AlertRule['severity']
  channels: string[]
  receivers: string[]
  isActive: boolean
}

// 报警规则查询参数
export interface AlertRuleQuery {
  page?: number
  size?: number
  tenantId?: number
  name?: string
  alertType?: string
  triggerType?: string
  severity?: string
  isActive?: number
}

// 报警记录
export interface AlertRecord {
  id: number
  tenantId: number
  /** 归属的人话名字，后端读路径拼出来的：0 念「平台级」，认不出来的号念「未知租户 #号」 */
  tenantLabel?: string
  /** 事件类别：ALERT=报警记录，TODO=待办通知（统一事件表 alert_event，旧数据可能缺省） */
  kind?: 'ALERT' | 'TODO'
  siteId?: number | null
  targetType?: string | null
  targetId?: number | null
  ruleId: number | null
  title: string
  /** 展示分类（报警类型 / 待办类型，如「每日产出未完成」「慢SQL报警」） */
  alertType?: string
  content: string
  severity: 'info' | 'low' | 'medium' | 'warning' | 'high' | 'critical'
  /** 报警：pending/processing/resolved/ignored；待办：unread/read */
  status: string
  triggerType?: string
  traceId?: string
  requestPath?: string
  userId?: number
  metadata?: Record<string, any>
  triggeredAt?: string
  readAt?: string | null
  resolvedAt?: string
  createdAt: string
  updatedAt: string
}

// 报警记录查询参数
export interface AlertRecordQuery {
  page?: number
  size?: number
  tenantId?: number
  severity?: string
  status?: string
  ruleId?: number
  alertType?: string
  /** ALERT=只看报警，TODO=只看待办；不传两类一起列 */
  kind?: 'ALERT' | 'TODO'
  startDate?: string
  endDate?: string
}

// 报警记录统计
export interface AlertRecordStats {
  total: number
  todayCount: number
  pendingCount: number
  processingCount: number
  lowCount: number
  mediumCount: number
  highCount: number
  criticalCount: number
  /** SEC-05：这组数的视角；platform=全站合计，tenant=只算 tenantId 那一家 */
  scope?: 'platform' | 'tenant'
  tenantId?: number | null
}

// 通知渠道配置
export interface AlertChannelConfig {
  id: number
  tenantId: number
  /** 归属的人话名字，后端读路径拼出来的：认不出来（含已注销）的号念「未知客户 #号」 */
  tenantLabel?: string
  channelType: 'webhook' | 'sms' | 'email'
  name: string
  config: Record<string, any>
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

// 通知渠道查询参数
export interface AlertChannelQuery {
  page?: number
  size?: number
  tenantId?: number
  channelType?: string
}

/**
 * 告警中心顶部的通道状态（PLAT-03）：total/enabled 是这一档的渠道条数，
 * notice 非空时是「告警只入库不外发 + 怎么开」的后端原话；有任一默认启用渠道时为 null。
 */
export interface AlertChannelStatus {
  total: number
  enabled: number
  notice: string | null
}

/** 单条渠道「测试发送」的结果：真发一条测试消息，不写通知日志 */
export interface AlertChannelTestResult {
  channelType: string
  target: string
  success: boolean
  message: string
}
