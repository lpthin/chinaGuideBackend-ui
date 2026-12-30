// Workspace 模块 API - 统一工作台接口
import http, { AI_REQUEST_TIMEOUT } from './http'
import { createAuthEventSource } from '../utils/authEventSource'
import type { ArticleKnowledgeSource } from '../types/article'
import type {
  DashboardStats,
  DashboardCharts,
  KeywordCluster,
  KeywordContentSuggestion,
  GeneratedContent,
  ReviewItem,
  ReadinessResult,
  ReadinessFixResult,
  PublishTask,
  PublishRecord,
  ReviewQuery,
  PublishQuery,
  GenerateContentParams,
  ReviewActionParams,
  PageResult,
  Tenant,
  AuditLog,
  AuditLogQuery,
  AuditLogStats,
  AccountSecurityQuery,
  LoginGuard,
  LoginGuardQuery,
  LoginLog,
  TenantSwitchLog,
  AlertRule,
  AlertRuleQuery,
  AlertRecord,
  AlertRecordQuery,
  AlertRecordStats,
  AlertChannelConfig,
  AlertChannelQuery,
  AlertChannelStatus,
  AlertChannelTestResult,
} from '../types/workspace'

// ==================== 仪表盘 API ====================
export const dashboardApi = {
  // 获取统计数据
  getStats: (tenantId?: number) =>
    http.get<DashboardStats>('/workspace/dashboard/stats', tenantId !== undefined ? { params: { tenantId } } : {}),

  // 获取图表数据（days: 7 / 30 / 180）
  getCharts: (tenantId?: number, days = 7) =>
    http.get<DashboardCharts>('/workspace/dashboard/charts', {
      params: tenantId !== undefined ? { tenantId, days } : { days }
    }),

  // 获取最近文章
  getRecentArticles: () =>
    http.get<PageResult<any>>('/workspace/articles?page=1&size=10'),
}

// ==================== 关键词采集 API ====================
export const keywordApi = {
  // 获取关键词列表
  list: (params: { page?: number; size?: number; status?: string; keyword?: string; tenantId?: number; siteId?: number }) =>
    http.get<PageResult<{ id: number; rawKeyword: string; normalizedKeyword: string; status: string; createdAt: string }>>('/workspace/keywords', { params }),

  // 导入关键词
  importKeywords: (data: { keywords: string[] }, tenantId?: number) =>
    http.post<{ imported: number; total: number }>('/workspace/keywords/import', data, { params: { tenantId } }),

  // 采集关键词
  collect: (data: { sourceCodes: string[] }, tenantId?: number) =>
    http.post<{ collected: number; sourcesUsed: number; message: string }>('/workspace/keywords/collect', data, { params: { tenantId } }),

  // 删除关键词
  delete: (id: number, tenantId?: number) =>
    http.delete<void>(`/workspace/keywords/${id}`, { params: { tenantId } }),

  // 批量删除
  batchDelete: (ids: number[], tenantId?: number) =>
    http.post<{ deleted: number }>('/workspace/keywords/batch-delete', { ids }, { params: { tenantId } }),

  // 确认「相关性待确认」关键词：放回正常排产池（后端只动 pending_relevance）
  confirmRelevance: (ids: number[], tenantId?: number) =>
    http.post<{ confirmed: number }>('/workspace/keywords/confirm-relevance', { ids }, { params: { tenantId } }),

  // 获取关键词图表数据（趋势图和来源分布）
  getKeywordStats: (tenantId?: number) =>
    http.get<{
      trendData: { dates: string[]; counts: number[] }
      sourceDistribution: { name: string; value: number }[]
    }>('/workspace/keywords/stats', { params: { tenantId } }),

  // 批量更新优先级（priority 参与蒸馏选词排序，不是展示字段）
  batchUpdatePriority: (ids: number[], priority: number, tenantId?: number) =>
    http.post<{ updated: number }>('/workspace/keywords/batch-priority', { ids, priority }, { params: { tenantId } }),

  // 关键词库 SOT 总览：词量绝对值 / 转化漏斗分布 / 生产进度（FR-4 FR-6）
  getLibraryStats: (tenantId?: number) =>
    http.get<{
      total: number
      cat_price: number; cat_choice: number; cat_effect: number; cat_guide: number
      cat_basic: number; cat_local: number; cat_news: number
      stage_new: number; stage_suggested: number; stage_articled: number
    }>('/workspace/keywords/library-stats', { params: { tenantId } }),

  // 读取当前租户每周关键词扩展配置（FR-11）
  getExpandConfig: (tenantId?: number) =>
    http.get<{ tenantId: number; enabled: number; weekday: string; runTime: string }>(
      '/workspace/keywords/expand-config', { params: { tenantId } }),

  // 管理员修改每周扩展配置
  updateExpandConfig: (
    data: { enabled?: boolean | number; weekday?: string; runTime?: string },
    tenantId?: number
  ) =>
    http.put<{ tenantId: number; enabled: number; weekday: string; runTime: string }>(
      '/workspace/keywords/expand-config', data, { params: { tenantId } }),

  // 管理员立即触发关键词扩展（默认 3 源白名单，可传 sourceCodes 覆盖）
  expand: (data?: { sourceCodes?: string[] }, tenantId?: number) =>
    http.post<{ message: string; libraryStats?: any }>('/workspace/keywords/expand', data ?? {}, { params: { tenantId } }),
}

// ==================== 聚类蒸馏 API ====================
export const clusterApi = {
  // 获取聚类列表
  list: (params: { tenantId?: number; page?: number; size?: number }) =>
    http.get<PageResult<KeywordCluster>>('/workspace/clusters', { params }),

  // 获取聚类详情
  get: (id: number, params?: { tenantId?: number }) =>
    http.get<KeywordCluster>(`/workspace/clusters/${id}`, { params }),

  // 执行聚类蒸馏（默认 preview=false 直接入库；preview=true 返回预览，不落库）
  distill: (params?: { tenantId?: number; preview?: boolean }) =>
    http.post<{
      clusterCount: number
      clusters: KeywordCluster[]
      preview?: boolean
      distillSource?: 'ai_model' | 'rule_fallback' | 'empty'
      usedRuleFallback?: boolean
      processedKeywords?: number
      remainingKeywords?: number
    }>('/workspace/clusters/distill', null, { params, timeout: AI_REQUEST_TIMEOUT }),

  // 两阶段蒸馏：确认 preview 中选中的聚类，落库
  confirmDistill: (body: { clusters: KeywordCluster[] }, params?: { tenantId?: number }) =>
    http.post<{ clusterCount: number; clusters: KeywordCluster[] }>('/workspace/clusters/confirm', body, { params }),

  // 生成聚类内容建议
  generateSuggestions: (clusterId: number, params?: { tenantId?: number }) =>
    http.post<KeywordContentSuggestion[]>('/workspace/clusters/' + clusterId + '/generate-suggestions', null, { params, timeout: AI_REQUEST_TIMEOUT }),
}

// ==================== 内容建议 API ====================
export const suggestionApi = {
  // 获取内容建议列表
  list: (params: { tenantId?: number; page?: number; size?: number; status?: string }) =>
    http.get<PageResult<KeywordContentSuggestion>>('/workspace/suggestions', { params }),

  // 更新内容建议
  update: (id: number, data: { title: string; contentPrompt: string; score: number; reason: string; status: string }) =>
    http.put<KeywordContentSuggestion>(`/workspace/suggestions/${id}`, data),
}

// ==================== 文章生成 API ====================
/**
 * 一趟生成任务给界面的投影：单趟状态口与最近任务列表口同一个形状
 * （后端一处拼：WorkspaceController.generationTaskView）。
 */
export type GenerationTaskView = {
  taskId: number
  status: string
  progress: number
  stage: string
  articleId?: number
  errorMessage?: string
  createdAt?: string
  startedAt?: string
  finishedAt?: string
  totalTimeMs?: number
  modelName?: string
  title?: string
  content?: string
  summary?: string
  wordCount?: number
  qualityNotes?: string[]
  /** 判拒那一档也念得出了（M-P15：状态口以前只在 COMPLETED 才合并 result_json） */
  safetyCategories?: string[]
  safetyReason?: string
  /** 位次与留痕表 quote_index 同一个算法，界面不许自己排序 */
  knowledgeReferences?: ArticleKnowledgeSource[]
  /** GEN-09：封面没落成时后端把终态标成「需补图」，不再等到发布才暴露 */
  coverMissing?: boolean
  /** READY=可发布；NEEDS_COVER=需补封面（与后端 resultJson 同字） */
  publishReadiness?: 'READY' | 'NEEDS_COVER' | string
  coverMissingReason?: string
  /** 只有最近任务列表口给：提交时那一趟走的哪个生成入口、人填的是什么 */
  mode?: string
  driver?: string
  topic?: string
}

export const articleApi = {
  // 异步生成文章
  generateAsync: (params: any, query?: { tenantId?: number }) =>
    http.post<{ taskId: number; status: string; message: string }>('/workspace/articles/generate-async', params, { params: query }),

  // 获取生成任务状态
  getGenerationStatus: (taskId: number) =>
    http.get<GenerationTaskView>(`/workspace/articles/generate/${taskId}/status`),

  /**
   * 生成面板的写作模板选项（GEN-02）：article_draft 用途、当前客户可见的模板，
   * 顺序即命中顺序（站点覆盖 → 客户自定义 → 平台默认）；只回名称与来源，不回模板正文。
   */
  listGenerationTemplates: (query?: { tenantId?: number }) =>
    http.get<{ id: number; name: string; purpose: string; version?: number; scope: string }[]>(
      '/workspace/articles/generate/templates',
      { params: query },
    ),

  /**
   * 最近几趟生成任务（M-P16 #249）：那张表原先只活在当前会话里，导航离开再回来就念「共 0 个任务」。
   */
  getGenerationTasks: (query?: { tenantId?: number; days?: number; limit?: number }) =>
    http.get<GenerationTaskView[]>('/workspace/articles/generate/tasks', { params: query }),

  // SSE 流式获取生成任务进度（JWT 走 Authorization 头，不再拼进 URL）
  streamGenerationStatus: (taskId: number) => {
    return createAuthEventSource(`/api/workspace/articles/generate/${taskId}/stream`)
  },

  // 取消生成任务
  cancelGeneration: (taskId: number) =>
    http.post<{ taskId: number; status: string; message: string }>(`/workspace/articles/generate/${taskId}/cancel`),

  // 版本对比
  compareVersions: (articleId: number, versionId1: number, versionId2: number) =>
    http.get<{
      articleId: number
      version1: any
      version2: any
      titleChanged: boolean
      summaryChanged: boolean
      contentChanged: boolean
      seoTitleChanged: boolean
      seoDescriptionChanged: boolean
      keywordsChanged: boolean
      llmsSummaryChanged: boolean
      geoCitationSummaryChanged: boolean
    }>(`/workspace/articles/${articleId}/versions/compare`, { params: { versionId1, versionId2 } }),

  // Token 消耗统计
  getTokenStats: (days?: number, tenantId?: number) =>
    http.get<{
      totalTasks: number
      completedTasks: number
      failedTasks: number
      totalPromptTokens: number
      totalCompletionTokens: number
      totalTokens: number
      days: number
      modelStats: Array<{
        modelName: string
        taskCount: number
        promptTokens: number
        completionTokens: number
        totalTokens: number
      }>
    }>('/workspace/articles/generate/token-stats', { params: { days, tenantId } }),

  // 获取文章列表
  list: (params: { page?: number; size?: number; status?: string; category?: string; tenantId?: number }) =>
    http.get<PageResult<GeneratedContent>>('/workspace/articles', { params }),

  // 获取文章详情
  get: (id: number, tenantId?: number) =>
    http.get<GeneratedContent>(`/workspace/articles/${id}`, { params: { tenantId } }),

  // 更新文章
  update: (id: number, data: any, tenantId?: number) =>
    http.put<GeneratedContent>(`/workspace/articles/${id}`, data, { params: { tenantId } }),

  /**
   * 给已有文章补正文配图（生成链路之外的入口）。
   * 与自动生成用同一套判据：素材库优先、缺则生图并落进素材库；已有图的文章回 added=0。
   */
  backfillInlineImages: (id: number, tenantId?: number) =>
    http.post<{ added: number; contentMd: string }>(`/workspace/articles/${id}/inline-images`, {}, { params: { tenantId } }),

  /**
   * 一键补封面（GEN-09）：生成链路之外的第二入口，与自动生成共用 CoverImageStep 的判据。
   * 已有封面原样回；失败把中文原因回给界面，稿上同时留「待补封面」。
   */
  backfillCoverImage: (id: number, tenantId?: number) =>
    http.post<{ coverImage: string; coverMissing: boolean }>(`/workspace/articles/${id}/cover-image`, {}, { params: { tenantId } }),

  // 删除文章
  delete: (id: number, tenantId?: number) =>
    http.delete<void>(`/workspace/articles/${id}`, { params: { tenantId } }),

  // 提交审核
  submitReview: (id: number, tenantId?: number) =>
    http.post<{ articleId: number; status: string }>(`/workspace/articles/${id}/submit-review`, null, { params: { tenantId } }),

  // 批量发布：不传 scheduledTime 就是逐条立即发布，传未来的时间则逐条入队
  batchPublish: (ids: number[], options?: { scheduledTime?: string; priority?: number }, tenantId?: number) =>
    http.post<{ published: number; scheduled: number; failed: number; total: number; errors: { articleId: number; message: string }[] }>(
      '/workspace/articles/batch-publish',
      { ids, ...options },
      { params: { tenantId } }
    ),
}

/** 栏目缺口（页面即栏目）：每个已发布栏目页已有几篇，出稿前按缺口挑默认栏目 */
export interface ColumnGapItem {
  id: number
  title: string
  publishedCount: number
}

export const columnGapApi = {
  list: (tenantId?: number) =>
    http.get<ColumnGapItem[]>('/workspace/column-gaps', { params: { tenantId } }),
}

// ==================== 内容审核 API ====================
export const reviewApi = {
  // 获取待审核列表；relevance='unjudged' 筛「相关性未判定」；
  // 带 siteId/sourceLocale 时审核以站点默认语言（中文源）为主，否则沿用旧 locale（展示版本语言）
  pendingList: (params: {
    page?: number
    size?: number
    tenantId?: number
    relevance?: string
    locale?: string
    siteId?: number
    sourceLocale?: string
  }) => http.get<PageResult<ReviewItem>>('/workspace/reviews/pending', { params }),

  // 提交审核
  submitForReview: (articleId: number, tenantId?: number) =>
    http.post<{ articleId: number; status: string; submittedAt: string }>(`/workspace/articles/${articleId}/submit-review`, null, { params: { tenantId } }),

  // 通过审核；未知相关性（unknown）时由界面带上 confirmRelevance=true 表示人已确认与站点业务相关
  // 中文源通过后若有缺译/过期，后端会返回 translationTask（异步自动补译）
  approve: (articleId: number, comment?: string, tenantId?: number, confirmRelevance?: boolean) =>
    http.post<{
      articleId: number
      status: string
      approvedAt?: string
      reviewedAt?: string
      comment: string
      translationTask?: { status: string; targetLocales?: string[]; reason?: string; message?: string }
    }>(`/workspace/reviews/${articleId}/approve`, {
      comment: comment || '',
      confirmRelevance: confirmRelevance === true,
    }, { params: { tenantId } }),

  // 拒绝审核
  reject: (articleId: number, reason?: string, tenantId?: number) =>
    http.post<{ articleId: number; status: string; rejectedAt: string; reason: string }>(`/workspace/reviews/${articleId}/reject`, {
      reason: reason || ''
    }, { params: { tenantId } }),

  // 获取审核统计；带 siteId/sourceLocale 时按站点源语言口径统计
  getReviewStats: (tenantId?: number, options?: { siteId?: number; sourceLocale?: string }) =>
    http.get<{
      rejectDistribution: { name: string; value: number }[]
      pendingCount: number
      rejectedCount: number
      approvedCount: number
      sourceLocale?: string
    }>('/workspace/reviews/stats', (tenantId != null || options)
      ? {
          params: {
            ...(tenantId != null ? { tenantId } : {}),
            ...(options?.siteId ? { siteId: options.siteId } : {}),
            ...(options?.sourceLocale ? { sourceLocale: options.sourceLocale } : {}),
          }
        }
      : {}),

  // 某篇文章当前各语言译文状态与最近一次自动补译任务
  translationStatus: (articleId: number, tenantId?: number) =>
    http.get<{
      articleId: number
      sourceLocale?: string
      enabledLocales?: string[]
      localeStatuses?: Record<string, string>
      pendingLocales?: string[]
      lastTask?: { status?: string; targetLocales?: string[]; message?: string }
    }>(`/workspace/reviews/${articleId}/translation-status`, {
      params: tenantId != null ? { tenantId } : undefined,
    }),

  // 单篇 AI 预审：模型给出原创度/质量分与风险点，结果落库后由待审列表返回
  preReview: (articleId: number, tenantId?: number) =>
    http.post<{
      articleId: number
      versionId: number
      originalScore: number | null
      qualityScore: number | null
      aiVerdict: string | null
      aiOpinion: string | null
      aiRiskFlags: string[]
      aiReviewedAt: string
      relevanceScore?: number | null
      relevanceVerdict?: string | null
      relevanceReason?: string | null
      provider?: string
      model?: string
    }>(`/workspace/articles/${articleId}/ai-prereview`, null, { params: { tenantId }, timeout: AI_REQUEST_TIMEOUT }),

  // 审核阶段发布前体检：提前列出发布口会拦下的缺项、修改建议与手动修改落点
  preflight: (articleId: number, tenantId?: number) =>
    http.get<ReadinessResult>(`/workspace/reviews/${articleId}/preflight`, { params: { tenantId } }),

  // 审核阶段「AI 修改」：按缺项 code 让 AI 补齐（codes 为空则修所有可由 AI 补齐的缺项）
  aiFix: (articleId: number, codes?: string[], tenantId?: number) =>
    http.post<ReadinessFixResult>(
      `/workspace/reviews/${articleId}/ai-fix`,
      codes && codes.length ? { codes } : {},
      { params: { tenantId }, timeout: AI_REQUEST_TIMEOUT }
    ),

  // 存量文章批量重审：逐篇重跑相关性预审并按三值分流处置（SPEC 拍板③）
  // 单次同步处理上限 30 篇，默认 10 篇；dryRun=true 只判定不动状态
  reaudit: (options?: { tenantId?: number; siteId?: number; limit?: number; dryRun?: boolean }) =>
    http.post<{
      dryRun: boolean
      limit: number
      scanned: number
      kept: number
      offTopic: number
      unknown: number
      offlined: number
      rejected: number
      toReview: number
      failed: number
      items: Array<Record<string, unknown>>
    }>('/workspace/reviews/reaudit', {
      siteId: options?.siteId ?? null,
      limit: options?.limit ?? 10,
      dryRun: options?.dryRun === true,
    }, { params: { tenantId: options?.tenantId }, timeout: 600000 }),
}

// ==================== 发布 API ====================
// 三个后端入口共用 PublishExecutor：立即发布 / 排期入队都走 publish()，
// 队列的增删改查走 publishQueueApi，历史记录走 publishApi.records。
export const publishApi = {
  // 发布单篇：不传 scheduledTime 即立即发布，传未来时间即入队
  publish: (articleId: number, options?: { scheduledTime?: string; priority?: number; confirmStaleTranslations?: boolean }, tenantId?: number) =>
    http.post<{ articleId: number; jobId?: number; queueId?: number; status: string; scheduledAt: string }>(
      `/workspace/publish/${articleId}`, options ?? {}, { params: { tenantId } }),

  // 发布记录列表（publish_job）
  records: (params: { page?: number; size?: number; status?: string; siteId?: number; tenantId?: number }) =>
    http.get<PageResult<PublishRecord>>('/publish-records', { params }),

  // 发布记录统计
  recordStats: (params?: { siteId?: number; tenantId?: number }) =>
    http.get<{
      total: number
      successCount: number
      failedCount: number
      cancelledCount: number
      todayCount: number
      successRate: number
    }>('/publish-records/stats', { params }),
}

// ==================== 发布队列 API ====================
export const publishQueueApi = {
  // 获取队列列表
  list: (params: { page?: number; size?: number; siteId?: number; status?: string; keyword?: string; tenantId?: number }) =>
    http.get<PageResult<PublishTask>>('/publish-queue', { params }),

  // 入队定时发布
  create: (body: { articleId: number; scheduledTime: string; priority?: number }, tenantId?: number) =>
    http.post<PublishTask>('/publish-queue', body, { params: { tenantId } }),

  // 立即发布这条队列记录
  publishNow: (id: number, tenantId?: number) =>
    http.post<{ id: number; status: string; publishTime: string; errorMessage: string }>(
      `/publish-queue/${id}/publish-now`, null, { params: { tenantId } }),

  // 调整优先级
  adjustPriority: (id: number, priority: number, tenantId?: number) =>
    http.put<PublishTask>(`/publish-queue/${id}/priority`, { priority }, { params: { tenantId } }),

  // 取消发布
  cancel: (id: number, tenantId?: number) =>
    http.put<PublishTask>(`/publish-queue/${id}/cancel`, null, { params: { tenantId } }),

  // 删除队列记录
  remove: (id: number, tenantId?: number) =>
    http.delete<void>(`/publish-queue/${id}`, { params: { tenantId } }),

  // 获取队列统计
  getStats: (tenantId?: number) =>
    http.get<{ pending: number; publishing: number; todayPublished: number; failed: number }>(
      '/publish-queue/stats', { params: { tenantId } }),
}

// ==================== 租户管理 API ====================
export const tenantApi = {
  list: () =>
    http.get<Tenant[]>('/admin/tenants'),
}

// ==================== 系统管理 API ====================
/** GEN-18：AI 调用日志页的筛选条件；时间走后端认的 ISO 格式（YYYY-MM-DDTHH:mm:ss） */
export interface AiCallLogQuery {
  model?: string
  /** success / failed 两档；后端给别的值会 400 */
  status?: string
  startTime?: string
  endTime?: string
}

export interface AiCallLogStats {
  totalCalls: number
  todayCalls: number
  successCalls: number
  successRate: string
  failureRate: string
  avgDurationMs: number
}

export const adminApi = {
  // 用户管理
  users: {
    list: (params: { page?: number; size?: number; keyword?: string; status?: string; tenantId?: number }) =>
      http.get<PageResult<any>>('/admin/users', { params }),
    get: (id: number) =>
      http.get<any>(`/admin/users/${id}`),
    create: (data: any) =>
      http.post<any>('/admin/users', data),
    update: (id: number, data: any) =>
      http.put<any>(`/admin/users/${id}`, data),
    delete: (id: number) =>
      http.delete<void>(`/admin/users/${id}`),
    updateStatus: (id: number, status: string) =>
      http.patch<void>(`/admin/users/${id}/status`, { status }),
    // 超管代别人重置密码：不需要也不接受「当前密码」。这一支只给平台超管用，改自己走 /user/password。
    resetPassword: (id: number, newPassword: string) =>
      http.put<void>(`/admin/users/${id}/password`, { newPassword }),
    getRoles: (id: number) =>
      http.get<number[]>(`/admin/users/${id}/roles`),
    assignRoles: (id: number, roleIds: number[]) =>
      http.post<void>(`/admin/users/${id}/roles`, { roleIds }),
  },

  // 平台账号管理（Spec FR-P4-1）：管「平台自己的人」——admin_user.tenant_id 为空的账号，
  // 与上面 users（客户账号）的分工写在 PlatformAccountController 的类注释里。
  // 每一口后端都先过 requireSuperAdmin；第一版角色固定 SUPER_ADMIN（OPS/SUPPORT 预留）。
  platformAccounts: {
    list: (params: { page?: number; size?: number; keyword?: string; status?: string }) =>
      http.get<PageResult<any>>('/admin/platform/accounts', { params }),
    create: (data: { username: string; nickname?: string; password: string }) =>
      http.post<any>('/admin/platform/accounts', data),
    updateStatus: (id: number, status: string) =>
      http.patch<void>(`/admin/platform/accounts/${id}/status`, { status }),
    resetPassword: (id: number, newPassword: string) =>
      http.put<void>(`/admin/platform/accounts/${id}/password`, { newPassword }),
  },

  // 站点管理
  sites: {
    // scope=content：只回对访客开放的正式站（候选/归档/停用不出现在内容管理下拉）
    list: (params?: { scope?: 'content' }) =>
      http.get<any[]>('/admin/sites', { params }),
    get: (id: number) =>
      http.get<any>(`/admin/sites/${id}`),
    create: (data: any) =>
      http.post<any>('/admin/sites', data),
    update: (id: number, data: any, params?: { confirmLocaleSwitch?: boolean }) =>
      http.put<any>(`/admin/sites/${id}`, data, { params }),
    domainCheck: (id: number, domain: string) =>
      http.get<{
        status: 'OK' | 'NOT_MATCHED' | 'INVALID' | 'ROOT_NOT_CONFIGURED' | 'ERROR'
        message: string
        domainIps: string[]
        platformIps: string[]
        platformRoot: string
      }>(`/admin/sites/${id}/domain-check`, { params: { domain } }),
  },

  // 角色管理
  roles: {
    list: (params: { page?: number; size?: number; keyword?: string; status?: string }) =>
      http.get<PageResult<any>>('/admin/roles', { params }),
    all: () =>
      http.get<any[]>('/admin/roles/all'),
    get: (id: number) =>
      http.get<any>(`/admin/roles/${id}`),
    create: (data: any) =>
      http.post<any>('/admin/roles', data),
    update: (id: number, data: any) =>
      http.put<any>(`/admin/roles/${id}`, data),
    delete: (id: number) =>
      http.delete<void>(`/admin/roles/${id}`),
    updateStatus: (id: number, status: string) =>
      http.patch<void>(`/admin/roles/${id}/status`, { status }),
    getPermissions: (id: number) =>
      http.get<number[]>(`/admin/roles/${id}/permissions`),
    assignPermissions: (id: number, permissionIds: number[]) =>
      http.put<void>(`/admin/roles/${id}/permissions`, permissionIds),
  },

  // 权限管理
  permissions: {
    list: (params?: { module?: string; keyword?: string }) =>
      http.get<any[]>('/admin/permissions', { params }),
    tree: (params?: { module?: string }) =>
      http.get<any[]>('/admin/permissions/tree', { params }),
    get: (id: number) =>
      http.get<any>(`/admin/permissions/${id}`),
    create: (data: any) =>
      http.post<any>('/admin/permissions', data),
    update: (id: number, data: any) =>
      http.put<any>(`/admin/permissions/${id}`, data),
    delete: (id: number) =>
      http.delete<void>(`/admin/permissions/${id}`),
  },

  // Prompt 模板管理
  prompts: {
    list: (params: { page?: number; size?: number; category?: string }) =>
      http.get<PageResult<any>>('/admin/prompts', { params }),
    get: (id: number) =>
      http.get<any>(`/admin/prompts/${id}`),
    create: (data: any) =>
      http.post<any>('/admin/prompts', data),
    update: (id: number, data: any) =>
      http.put<any>(`/admin/prompts/${id}`, data),
    delete: (id: number) =>
      http.delete<void>(`/admin/prompts/${id}`),
  },

  // AI 调用统计
  ai: {
    getStats: (params?: AiCallLogQuery) =>
      params
        ? http.get<AiCallLogStats>('/admin/ai/stats', { params })
        : http.get<AiCallLogStats>('/admin/ai/stats'),
    getLogs: (params: { page?: number; size?: number } & AiCallLogQuery) =>
      http.get<PageResult<any>>('/admin/ai/logs', { params }),
  },

  // 审计日志
  auditLogs: {
    list: (params: AuditLogQuery) =>
      http.get<PageResult<AuditLog>>('/admin/audit-logs', { params }),
    getStats: (tenantId?: number) =>
      http.get<AuditLogStats>('/admin/audit-logs/stats', tenantId ? { params: { tenantId } } : {}),
    export: (params: AuditLogQuery) => {
      const queryStr = new URLSearchParams()
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          queryStr.append(key, String(value))
        }
      })
      window.open(`/api/admin/audit-logs/export?${queryStr.toString()}`, '_blank')
    },
  },

  // 超管专用「账号安全」那一屏（M-P110 + P1 加固）：两张留痕表只读；风控记录可查、可手工解锁；
  // 另提供强制下线。客户范围走屏内自己那个下拉（`tenantScope`），不与右上角全局切换器共用参数链。
  accountSecurity: {
    loginLogs: (params: AccountSecurityQuery & { status?: string }) =>
      http.get<PageResult<LoginLog>>('/admin/account-security/login-logs', { params }),
    tenantSwitchLogs: (params: AccountSecurityQuery) =>
      http.get<PageResult<TenantSwitchLog>>('/admin/account-security/tenant-switch-logs', { params }),
    loginGuards: (params: LoginGuardQuery) =>
      http.get<PageResult<LoginGuard>>('/admin/account-security/login-guards', { params }),
    unlockLoginGuard: (data: { guardType: string; guardKey: string }) =>
      http.post<void>('/admin/account-security/login-guards/unlock', data),
    forceLogout: (userId: number) =>
      http.post<void>(`/admin/account-security/users/${userId}/force-logout`),
  },

  // 管理后台仪表盘
  dashboard: () =>
    http.get<any>('/admin/dashboard'),

  // 报警管理
  alert: {
    rules: {
      list: (params: AlertRuleQuery) =>
        http.get<PageResult<AlertRule>>('/admin/alert/rules', { params }),
      names: (tenantId?: number | null) =>
        http.get<string[]>('/admin/alert/rules/names', { params: tenantId ? { tenantId } : {} }),
      get: (id: number) =>
        http.get<AlertRule>(`/admin/alert/rules/${id}`),
      create: (data: Partial<AlertRule>) =>
        http.post<AlertRule>('/admin/alert/rules', data),
      update: (id: number, data: Partial<AlertRule>) =>
        http.put<AlertRule>(`/admin/alert/rules/${id}`, data),
      delete: (id: number) =>
        http.delete<void>(`/admin/alert/rules/${id}`),
    },
    records: {
      list: (params: AlertRecordQuery) =>
        http.get<PageResult<AlertRecord>>('/admin/alert/records', { params }),
      get: (id: number) =>
        http.get<AlertRecord>(`/admin/alert/records/${id}`),
      updateStatus: (id: number, status: string) =>
        // 后端这条口读的是查询串（审计拦截器只记查询串、不记请求体），原先前端发 body
        // 每次都是 400「缺少 status」——报警中心历史上 0 条被处理，一半原因在这里。
        http.put<AlertRecord>(`/admin/alert/records/${id}/status`, undefined, { params: { status } }),
      batchUpdateStatus: (ids: number[], status: string) =>
        http.put<{ requested: number; updated: number; status: string; skipped: number[] }>(
          '/admin/alert/records/batch-status', undefined,
          { params: { ids: ids.join(','), status } }),
      getStats: (tenantId?: number) =>
        http.get<AlertRecordStats>('/admin/alert/records/stats', tenantId ? { params: { tenantId } } : {}),
      alertTypes: () =>
        http.get<string[]>('/admin/alert/records/alert-types'),
    },
    channels: {
      list: (params: AlertChannelQuery) =>
        http.get<PageResult<AlertChannelConfig>>('/admin/alert/channels', { params }),
      /** 通道状态（PLAT-03）：没配 / 配了但没默认启用时，页面据此摆「只入库不外发 + 怎么开」 */
      status: (tenantId?: number) =>
        http.get<AlertChannelStatus>('/admin/alert/channels/status', tenantId ? { params: { tenantId } } : {}),
      get: (id: number) =>
        http.get<AlertChannelConfig>(`/admin/alert/channels/${id}`),
      create: (data: Partial<AlertChannelConfig>) =>
        http.post<AlertChannelConfig>('/admin/alert/channels', data),
      update: (id: number, data: Partial<AlertChannelConfig>) =>
        http.put<AlertChannelConfig>(`/admin/alert/channels/${id}`, data),
      delete: (id: number) =>
        http.delete<void>(`/admin/alert/channels/${id}`),
      /** 真发一条测试消息（webhook/邮件）；短信仍是预留接口，回执里会说清楚 */
      testSend: (id: number) =>
        http.post<AlertChannelTestResult>(`/admin/alert/channels/${id}/test`),
    }
  },
}

// ==================== 报警管理 API ====================
export const alertApi = adminApi.alert

// ==================== 站点管理 API ====================
export const siteApi = adminApi.sites

// ==================== 系统提示词 API ====================
export const systemPromptApi = adminApi.prompts

// 统一导出
export default {
  dashboard: dashboardApi,
  keyword: keywordApi,
  cluster: clusterApi,
  suggestion: suggestionApi,
  article: articleApi,
  review: reviewApi,
  publish: publishApi,
  publishQueue: publishQueueApi,
  tenant: tenantApi,
  admin: adminApi,
  site: siteApi,
  systemPrompt: systemPromptApi,
  alert: alertApi,
}
