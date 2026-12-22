// 文章系统模块类型定义
import type { EmptyCauseFields } from './emptyResult'

// 文章模板
export interface ArticleTemplate {
  id: number
  tenantId: number
  name: string
  description: string
  contentTemplate: string
  variables: string
  variableList?: TemplateVariable[]
  useCount: number
  status: string
  version?: string
  createdAt: string
  updatedAt: string
}

export interface TemplateVariable {
  name: string
  label: string
  type: 'text' | 'textarea' | 'select' | 'number'
  required: boolean
  defaultValue?: string
  options?: string[]
}

// 文章
export interface Article {
  id: number
  tenantId: number
  /** tenant_id 念成人话：平台档（没选客户）也能看出这一篇属哪家 */
  tenantName?: string
  /** 所属栏目页（页面即栏目，V218 起文章分类已删除） */
  columnPageId?: number | null
  columnName?: string
  categoryName?: string
  templateId?: number | null
  title: string
  subtitle?: string
  summary: string
  content: string
  contentMd?: string
  coverImage: string
  featuredMediaId?: number
  keywords: string
  keywordList?: string[]
  tags?: string[]
  source: string
  authorId?: number
  authorName?: string
  viewCount: number
  likeCount: number
  /** 演示内容包生成的行：门户、sitemap 与统计都不算它 */
  isDemo?: boolean
  status: string
  isTop?: boolean
  isRecommend?: boolean
  publishedAt?: string
  createdAt?: string
  updatedAt?: string
}

/**
 * 这一篇 AI 稿引用过的一份企业资料（M-P13 走查 #232）。
 *
 * <p>{@code quoteIndex} 从 1 起，就是当初注入提示词时的先后，界面照它排、别再自己排一遍。
 * {@code documentTitle} 是生成那一刻抄下的快照：资料后来被删也仍然念得出这一行，
 * 所以「这一篇用了 3 份」不会因为删资料变成「用了 2 份」。</p>
 */
export interface ArticleKnowledgeSource {
  documentId: number
  documentTitle?: string | null
  chunkId?: number | null
  chunkIndex?: number | null
  quoteIndex: number
  /** vector（向量命中的分块）/ like（向量不可用时降级按整份文档检索） */
  sourceType: string
}

/**
 * 一档语言（article_version 的一行）。源语言与译稿是同一张表里的不同行，
 * 靠 locale 分家；Q-P3 定稿 (a) 让租户在后台看得见并改得动译稿那一档。
 */
export interface ArticleLocaleVersion {
  id: number
  tenantId: number
  articleId: number
  locale: string
  title?: string
  summary?: string
  contentMd?: string
  /** source（源语言）/ translated（机器译过）/ 空 */
  translationStatus?: string
  aiModel?: string
  createdAt?: string
  updatedAt?: string
}

/** 改一档语言时提交体里出现的字段——键名沿用 ArticleVersionFields 那一份 */
export interface ArticleLocaleEdit {
  title?: string
  summary?: string
  contentMd?: string
}

// 图片库
export interface ImageLibrary {
  id: number
  tenantId: number
  category: string
  name: string
  url: string
  thumbnail: string
  fileSize: number
  fileType: string
  width: number
  height: number
  tags: string
  useCount: number
  createdAt: string
  updatedAt: string
}

/** 素材分类聚合（GEN-17：旧 /workspace/media/projects 并入素材库，点卡片筛该类别） */
export interface ImageLibraryProject {
  name: string
  displayName?: string
  count: number
  totalSize: number
  coverUrl: string | null
  imageCount: number
  videoCount: number
}

/** 素材类型统计（全档聚合，不是当前页累加；totalUsed 与列表 useCount 同一算数） */
export interface ImageLibraryStats {
  total: number
  totalSize: number
  images: number
  videos: number
  audios: number
  documents: number
  totalUsed: number
}

// 查询参数
export interface ArticleQuery {
  tenantId: number
  /** 按站点筛选（后台列表站点维度过滤） */
  siteId?: number
  /** 按栏目页筛选（页面即栏目） */
  columnPageId?: number | null
  status?: string
  keyword?: string
  page?: number
  size?: number
}

export interface ArticleTemplateQuery {
  tenantId: number
  status?: string
  page?: number
  size?: number
}

export interface ImageLibraryQuery {
  tenantId: number
  category?: string
  keyword?: string
  page?: number
  size?: number
}

// 创建/更新表单
export interface ArticleTemplateForm {
  id?: number
  tenantId: number
  name: string
  description?: string
  contentTemplate: string
  variables?: string
  status?: string
  version?: string
}

export interface ArticleForm {
  id?: number
  tenantId?: number
  columnPageId?: number | null
  templateId?: number
  title: string
  subtitle?: string
  summary?: string
  content?: string
  contentMd?: string
  coverImage?: string
  featuredMediaId?: number
  keywords?: string
  tags?: string[]
  source?: string
  authorId?: number
  status?: string
  isTop?: boolean
  isRecommend?: boolean
}

/** 发布参数：后端只认 scheduledTime/priority，给了未来时间即入队，否则立即发布 */
export interface ArticlePublish {
  scheduledTime?: string
  priority?: number
  /** 译文过期时，确认「按旧译文发布」才带这一格；不带后端会拦一次 */
  confirmStaleTranslations?: boolean
}

/** 一档语言的译文新鲜度：present=有译文，stale=源稿比译文新 */
export interface ArticleTranslationFreshnessEntry {
  locale: string
  label: string
  present: boolean
  stale: boolean
  sourceUpdatedAt?: string | null
  translatedAt?: string | null
}

export interface ArticleTranslationFreshness {
  articleId: number
  sourceLocale: string
  staleLocales: string[]
  staleLabels: string
  entries: ArticleTranslationFreshnessEntry[]
}

/** 批量口的一档语言：比逐篇口多一个译稿标题，界面只在印章提示里用，不改列表字段 */
export interface ArticleLocaleStatusEntry extends ArticleTranslationFreshnessEntry {
  /** 该语言最新一条可用译稿的标题；缺译时为 null */
  title?: string | null
}

/** 批量译文状态口的一行（GET /articles/locale-statuses） */
export interface ArticleLocaleStatus {
  articleId: number
  sourceLocale: string
  entries: ArticleLocaleStatusEntry[]
}

/** 撤回发布的返回：jobId 指向那条被撤回的发布记录 */
export interface ArticleUnpublishResult {
  articleId: number
  jobId: number
  status: string
  unpublishedAt: string
}

// 分页结果
export interface PageResult<T> extends EmptyCauseFields {
  records: T[]
  total: number
  page: number
  size: number
  pages: number
}
