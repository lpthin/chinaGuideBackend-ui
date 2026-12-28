// 知识库模块 API
import http, { currentAuthToken, tenantScopeHeaders } from './http'
import type {
  KnowledgeCategory,
  KnowledgeCard,
  KnowledgeTag,
  KnowledgeDocument,
  KnowledgeEntity,
  KnowledgeRelation,
  KnowledgeStats,
  KnowledgeGraphData,
  KnowledgeCategoryQuery,
  KnowledgeCardQuery,
  KnowledgeTagQuery,
  KnowledgeDocumentQuery,
  KnowledgeEntityQuery,
  KnowledgeRelationQuery,
  KnowledgeCategoryForm,
  KnowledgeCardForm,
  KnowledgeTagForm,
  KnowledgeDocumentForm,
  DocumentParseConfig,
  VectorSearchQuery,
  VectorSearchResult,
  KnowledgeTask,
  KnowledgeTaskQuery,
  PageResult,
  KnowledgeSearchQuery,
  KnowledgeSearchResult
} from '../types/knowledge'

export interface KnowledgeCategoryStats {
  id: number
  name: string
  documentCount: number
  cardCount: number
  totalCount: number
}

/**
 * 文档上传口的真实回包形状：受理回执 = 任务状态 + 任务 id + 文档行。
 *
 * <p>以前这里把返回类型写成扁平的 {@link KnowledgeDocument}，上传成功后 `result.id`
 * 永远是 undefined；当前调用方只弹「上传成功」并重列表所以没露出来，但任何想用
 * 文档 id 去继续解析/向量化的调用都会拿到 undefined。类型以这个回包为准，
 * 需要文档 id 请读 `result.document.id`。</p>
 */
export interface KnowledgeDocumentUploadResult {
  taskStatus: string
  taskId: number
  document: KnowledgeDocument
}

/** /knowledge/categories 与 /all 返回的是树（子分类在 children 里），下拉框需要平铺列表 */
export function flattenCategories(list: KnowledgeCategory[]): KnowledgeCategory[] {
  const flat: KnowledgeCategory[] = []
  const walk = (nodes: KnowledgeCategory[]) => {
    for (const node of nodes) {
      flat.push(node)
      const children = (node as any).children as KnowledgeCategory[] | undefined
      if (children && children.length) walk(children)
    }
  }
  walk(list || [])
  return flat
}

// 知识分类 API
export const knowledgeCategoryApi = {
  // 获取分类列表（分页）
  list: (params: KnowledgeCategoryQuery) =>
    http.get<PageResult<KnowledgeCategory>>('/knowledge/categories', { params }),

  // 获取全部分类（不分页，但回的是带「这一档为什么空」的分页读形：项目面板要分得开「没建过」与「读不到」）
  all: (tenantId: number) =>
    http.get<PageResult<KnowledgeCategory>>('/knowledge/categories/all', { params: { tenantId } }),

  // 获取分类统计
  stats: (tenantId: number, status?: string) =>
    http.get<KnowledgeCategoryStats[]>('/knowledge/categories/stats', { params: { tenantId, status } }),

  // 获取分类详情
  get: (id: number) =>
    http.get<KnowledgeCategory>(`/knowledge/categories/${id}`),

  // 创建分类（后端实体字段是 sortOrder）
  create: (data: KnowledgeCategoryForm) =>
    http.post<KnowledgeCategory>('/knowledge/categories', { ...data, sortOrder: data.sort }),

  // 更新分类
  update: (id: number, data: KnowledgeCategoryForm) =>
    http.put<KnowledgeCategory>(`/knowledge/categories/${id}`, { ...data, sortOrder: data.sort }),

  // 删除分类
  delete: (id: number) =>
    http.delete(`/knowledge/categories/${id}`)
}

// 知识卡片 API
export const knowledgeCardApi = {
  // 获取卡片列表（分页）
  list: (params: KnowledgeCardQuery) =>
    http.get<PageResult<KnowledgeCard>>('/knowledge/cards', { params }),

  // 获取卡片详情
  get: (id: number) =>
    http.get<KnowledgeCard>(`/knowledge/cards/${id}`),

  // 创建卡片
  create: (data: KnowledgeCardForm) =>
    http.post<KnowledgeCard>('/knowledge/cards', data),

  // 更新卡片
  update: (id: number, data: KnowledgeCardForm) =>
    http.put<KnowledgeCard>(`/knowledge/cards/${id}`, data),

  // 删除卡片
  delete: (id: number) =>
    http.delete(`/knowledge/cards/${id}`),

  // 批量删除
  batchDelete: (ids: number[]) =>
    http.post<{ success: boolean; count: number }>('/knowledge/cards/batch/delete', { ids }),

  // 批量设置分类
  batchSetCategory: (ids: number[], categoryId: number | null) =>
    http.post<{ success: boolean; count: number }>('/knowledge/cards/batch/category', { ids, categoryId }),

  // 批量设置标签
  batchSetTags: (ids: number[], tags: string) =>
    http.post<{ success: boolean; count: number }>('/knowledge/cards/batch/tags', { ids, tags })
}

// 知识标签 API
export const knowledgeTagApi = {
  // 获取标签列表（后端回的是不分页的全量读，空态那一句由它答）
  list: (params: KnowledgeTagQuery) =>
    http.get<PageResult<KnowledgeTag>>('/knowledge/tags', { params }),

  // 创建标签
  create: (data: KnowledgeTagForm) =>
    http.post<KnowledgeTag>('/knowledge/tags', data),

  // 更新标签
  update: (id: number, data: KnowledgeTagForm) =>
    http.put<KnowledgeTag>(`/knowledge/tags/${id}`, data),

  // 删除标签
  delete: (id: number) =>
    http.delete(`/knowledge/tags/${id}`)
}

// 知识文档 API
export const knowledgeDocumentApi = {
  // 获取文档列表
  list: (params: KnowledgeDocumentQuery) =>
    http.get<PageResult<KnowledgeDocument>>('/knowledge/documents', { params }),

  // 获取文档详情
  get: (id: number) =>
    http.get<KnowledgeDocument>(`/knowledge/documents/${id}`),

  /**
   * 上传文档。`categoryId` 必须跟着走——后端的写口是 `@RequestParam(required = false) Long categoryId`
   * 并把它落进 `knowledge_document.category_id`，而这一头以前只发 `tenantId`：
   * 现场跑过一次「新建项目 → 进项目 → 批量上传」，回包 200、toast 报「上传成功」、库里也确实多了一行
   * （doc id 8、taskId 17），但那一行 `category_id` 是 NULL，于是项目列表按 categoryId 过滤永远滤不到它——
   * 用户看见的是「上传成功了，项目里却还是暂无数据」，资料实际成了无主行。
   * 不给人家项目（没选项目那一格本就进不来）时整个键都不带，别发 `categoryId=`：空串会被后端绑成 400。
   */
  upload: (
    tenantId: number,
    formData: FormData,
    onUploadProgress?: (progressEvent: any) => void,
    categoryId?: number | null,
    siteId?: number | null
  ) =>
    http.post<KnowledgeDocumentUploadResult>('/knowledge/documents/upload', formData, {
      params: {
        tenantId,
        ...(categoryId == null ? {} : { categoryId }),
        ...(siteId == null ? {} : { siteId }),
      },
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress
    }),

  // 更新文档信息
  update: (id: number, data: Partial<KnowledgeDocumentForm>) =>
    http.put<KnowledgeDocument>(`/knowledge/documents/${id}`, data),

  // 删除文档
  delete: (id: number) =>
    http.delete(`/knowledge/documents/${id}`),

  // 批量删除
  batchDelete: (ids: number[]) =>
    http.post<{ success: boolean; count: number }>('/knowledge/documents/batch/delete', { ids }),

  // 批量设置分类
  batchSetCategory: (ids: number[], categoryId: number | null) =>
    http.post<{ success: boolean; count: number }>('/knowledge/documents/batch/category', { ids, categoryId }),

  // 解析文档
  parse: (id: number, config?: DocumentParseConfig) =>
    http.post<KnowledgeDocument>(`/knowledge/documents/${id}/parse`, config),

  // 向量化文档
  vectorize: (id: number, model?: string) =>
    http.post<KnowledgeDocument>(`/knowledge/documents/${id}/vectorize`, { model }),

  // 预览文档
  preview: (id: number) =>
    http.get<{
      id: number
      title: string
      fileName: string
      originalName: string
      fileUrl: string
      fileSize: number
      fileType: string
      docType: string
      parseStatus: string
      content: string
      summary: string
      createdAt: string
      fileDownloadUrl: string
      previewType: 'image' | 'pdf' | 'text' | 'office' | 'other'
    }>(`/knowledge/documents/${id}/preview`),

  // 文件下载地址
  fileUrl: (id: number) =>
    `/api/knowledge/documents/${id}/file`,

  // 批量设置标签
  batchSetTags: (ids: number[], tags: string) =>
    http.post<{ success: boolean; count: number }>('/knowledge/documents/batch/tags', { ids, tags }),

  // 获取文档关联的卡片列表
  getCards: (id: number) =>
    http.get<KnowledgeCard[]>(`/knowledge/documents/${id}/cards`),

  // 生成知识卡片：提交异步任务，前端轮询任务状态（同步接口会超时）
  generateCards: (id: number) =>
    http.post<{ taskId: number; status: string }>(`/knowledge/documents/${id}/generate-cards`)
}

// 向量搜索 API
export const vectorSearchApi = {
  // 语义搜索
  search: (params: VectorSearchQuery) =>
    http.post<VectorSearchResult[]>('/knowledge/vector-search', params)
}

export interface StreamQAReference {
  chunkId: number
  documentId: number
  title: string
  snippet: string
  similarity: number
}

export interface StreamQACallbacks {
  onMessage?: (content: string) => void
  onDone?: (references: StreamQAReference[]) => void
  onError?: (error: Error) => void
}

export const smartQAApi = {
  streamQA: (tenantId: number, question: string, topK: number = 5, callbacks: StreamQACallbacks = {}): () => void => {
    // 这条 SSE 走原生 fetch，绕开了 axios 拦截器，所以令牌与租户范围都要自己拼——
    // 一律从 auth store 取（#233），不再手读 geocms_tenant_id，免得切了租户后仍发旧号读到别家的数据。
    const token = currentAuthToken()
    const tenantHeaders = tenantScopeHeaders()

    const params = new URLSearchParams()
    params.append('question', question)
    params.append('tenantId', String(tenantId))
    params.append('topK', String(topK))

    const url = `/api/knowledge/smart-qa/stream?${params.toString()}`

    const abortController = new AbortController()
    let isCancelled = false
    let completed = false
    let fullContent = ''
    let references: StreamQAReference[] = []

    // GEN-08：30 秒收不到任何事件就结束等待 —— 后端卡住或链路中断时界面不能永久转圈
    const STREAM_IDLE_TIMEOUT_MS = 30000
    let idleTimer: ReturnType<typeof setTimeout> | null = null

    const clearIdleTimer = () => {
      if (idleTimer) {
        clearTimeout(idleTimer)
        idleTimer = null
      }
    }

    const finishWithError = (reason: string, reader?: ReadableStreamDefaultReader<Uint8Array>) => {
      if (completed) return
      completed = true
      clearIdleTimer()
      isCancelled = true
      // 先回告再取消读流：读流被 abort 时 read() 抛 AbortError，那条路径刻意静默
      callbacks.onError?.(new Error(reason))
      if (reader) {
        try {
          void reader.cancel()
        } catch {
          // 流已关闭，无所谓
        }
      }
      abortController.abort()
    }

    const armIdleTimer = () => {
      clearIdleTimer()
      idleTimer = setTimeout(() => {
        if (isCancelled || completed) return
        finishWithError('30 秒未收到服务器响应，已停止生成，请稍后重试')
      }, STREAM_IDLE_TIMEOUT_MS)
    }

    armIdleTimer()

    const headers: Record<string, string> = {
      'Accept': 'text/event-stream'
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }
    // 租户头一律由 store 推导（tenantScopeHeaders），这里不再自己读 geocms_tenant_id
    Object.assign(headers, tenantHeaders)

    fetch(url, {
      method: 'GET',
      headers,
      signal: abortController.signal
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`问答服务请求失败（HTTP ${response.status}）`)
        }

        const reader = response.body?.getReader()
        if (!reader) {
          throw new Error('问答服务未返回内容')
        }

        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done || isCancelled) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed || !trimmed.startsWith('data:')) continue

            const dataStr = trimmed.slice(5).trim()
            if (!dataStr) continue

            // 每收到一条事件就重置空转计时：只有真正长时间无事件才算卡住
            armIdleTimer()

            let event: any
            try {
              event = JSON.parse(dataStr)
            } catch {
              console.warn('Failed to parse SSE event:', dataStr)
              continue
            }

            if (event.type === 'content') {
              fullContent += event.content
              callbacks.onMessage?.(event.content)
            } else if (event.type === 'references') {
              references = event.data || []
            } else if (event.type === 'error') {
              // GEN-08：此前 error 事件被静默丢弃 —— 空问题/初始化失败时界面永久 loading
              finishWithError(event.message || '回答生成失败', reader)
              return
            } else if (event.type === 'done') {
              if (!completed) {
                completed = true
                clearIdleTimer()
                callbacks.onDone?.(references)
              }
              isCancelled = true
              try {
                await reader.cancel()
              } catch {
                // 流已关闭，忽略
              }
              return
            }
          }
        }

        // 服务端直接关流、既没 error 也没 done：收到过内容就当正常结束，什么都没收到才算失败
        if (!completed && !isCancelled) {
          if (fullContent) {
            completed = true
            clearIdleTimer()
            callbacks.onDone?.(references)
          } else {
            finishWithError('问答服务未返回任何内容，请稍后重试')
          }
        }
      })
      .catch((error) => {
        if (error?.name === 'AbortError') {
          clearIdleTimer()
          return
        }
        console.error('Stream QA error:', error)
        const raw = error instanceof Error ? error.message : ''
        const reason = raw && !/^Failed to fetch|NetworkError|Load failed/i.test(raw)
          ? raw
          : '问答服务连接失败，请稍后重试'
        finishWithError(reason)
      })

    return () => {
      isCancelled = true
      clearIdleTimer()
      abortController.abort()
    }
  },

  /** 按当前客户知识库内容生成提问示例（主题型问题，不针对具体文件） */
  suggestions: async (tenantId: number, siteId?: number | null, refresh = false): Promise<string[]> => {
    const params: Record<string, any> = { tenantId }
    if (siteId != null) params.siteId = siteId
    if (refresh) params.refresh = true
    // 首次需要等模型根据知识内容出题，耗时可能超过默认 30 秒，单独放宽超时
    const res: any = await http.get('/knowledge/smart-qa/suggestions', { params, timeout: 120000 })
    const data = res?.data ?? res
    const list = data?.questions
    if (!Array.isArray(list)) return []
    return list
      .map((item: any) => (typeof item === 'string' ? item.trim() : ''))
      .filter((item: string) => item.length > 0)
  }
}

export interface ExtractedEntity {
  name: string
  type: string
  description?: string
  confidence: number
  tenantId?: number
}

export interface ExtractedRelation {
  sourceName: string
  targetName: string
  relationType: string
  description?: string
  confidence: number
  tenantId?: number
}

export interface ExtractionResult {
  documentId: number
  entities: ExtractedEntity[]
  relations: ExtractedRelation[]
  status: string
}

export interface ConfirmExtractionResult {
  documentId: number
  createdEntities: number
  createdRelations: number
  skippedEntities: number
  skippedRelations: number
  status: string
}

export interface RebuildTaskStatus {
  status: string
  progress?: number
  totalDocuments?: number
  processedDocuments?: number
  extractedEntities?: number
  extractedRelations?: number
  message?: string
  error?: string
  startTime?: number
  endTime?: number
}

// 知识实体 API
export const knowledgeEntityApi = {
  // 获取实体列表
  list: (params: KnowledgeEntityQuery) =>
    http.get<PageResult<KnowledgeEntity>>('/knowledge/entities', { params }),

  // 获取实体详情
  get: (id: number) =>
    http.get<KnowledgeEntity>(`/knowledge/entities/${id}`),

  // 创建实体
  create: (data: Partial<KnowledgeEntity>) =>
    http.post<KnowledgeEntity>('/knowledge/entities', data),

  // 更新实体
  update: (id: number, data: Partial<KnowledgeEntity>) =>
    http.put<KnowledgeEntity>(`/knowledge/entities/${id}`, data),

  // 删除实体
  delete: (id: number) =>
    http.delete(`/knowledge/entities/${id}`),

  // 合并实体
  merge: (sourceIds: number[], targetId: number) =>
    http.post('/knowledge/entities/merge', { sourceIds, targetId }),

  // 从文档提取实体和关系
  extractFromDocument: (documentId: number) =>
    http.post<ExtractionResult>('/knowledge/entities/extract', { documentId }),

  // 确认提取结果并入库
  confirmExtraction: (documentId: number, entities: ExtractedEntity[], relations: ExtractedRelation[]) =>
    http.post<ConfirmExtractionResult>('/knowledge/entities/confirm-extraction', { documentId, entities, relations })
}

// 知识关系 API
export const knowledgeRelationApi = {
  // 获取关系列表
  list: (params: KnowledgeRelationQuery) =>
    http.get<PageResult<KnowledgeRelation>>('/knowledge/relations', { params }),

  // 获取关系详情
  get: (id: number) =>
    http.get<KnowledgeRelation>(`/knowledge/relations/${id}`),

  // 创建关系
  create: (data: Partial<KnowledgeRelation>) =>
    http.post<KnowledgeRelation>('/knowledge/relations', data),

  // 更新关系
  update: (id: number, data: Partial<KnowledgeRelation>) =>
    http.put<KnowledgeRelation>(`/knowledge/relations/${id}`, data),

  // 删除关系
  delete: (id: number) =>
    http.delete(`/knowledge/relations/${id}`)
}

// 知识图谱 API
export const knowledgeGraphApi = {
  // 获取图谱数据（三个筛选都必须真发出去：后端 GET /knowledge/graph 认 types/relationTypes/minConfidence）
  getGraph: (query: {
    limit?: number
    types?: string[]
    relationTypes?: string[]
    minConfidence?: number
  } = {}) =>
    http.get<KnowledgeGraphData>('/knowledge/graph', {
      params: {
        limit: query.limit,
        types: query.types && query.types.length ? query.types.join(',') : undefined,
        relationTypes: query.relationTypes && query.relationTypes.length ? query.relationTypes.join(',') : undefined,
        minConfidence: query.minConfidence
      }
    }),

  // 获取实体邻接关系
  getNeighbors: (entityId: number, depth?: number) =>
    http.get<KnowledgeGraphData>(`/knowledge/graph/entities/${entityId}/neighbors`, { params: { depth } }),

  // 搜索图谱
  search: (keyword: string, limit?: number) =>
    http.get<KnowledgeGraphData>('/knowledge/graph/search', { params: { keyword, limit } }),

  // 重建图谱
  rebuild: () =>
    http.post<RebuildTaskStatus>('/knowledge/graph/rebuild'),

  // 获取重建状态
  getRebuildStatus: () =>
    http.get<RebuildTaskStatus>('/knowledge/graph/rebuild-status')
}

// 知识库统计 API
export const knowledgeStatsApi = {
  /**
   * 获取完整统计。
   *
   * <p>{@code siteId} 只在「只看某一个站」时带上：不带 = 客户级，存量文档里
   * {@code site_id} 为 NULL 的那些也算进来（与改造前一致）。带上 = 三支文档计数
   * 按 {@code site_id} 收窄，分块/实体/关系/卡片仍由后端按客户级回。</p>
   */
  getStats: (tenantId: number, siteId?: number) =>
    http.get<KnowledgeStats>('/knowledge/stats', { params: { tenantId, siteId } }),

  // 获取增长趋势（siteId 只收窄「文档」那一线，分块那一线仍是客户级）
  getTrend: (tenantId: number, days?: number, siteId?: number) =>
    http.get<{ date: string; documents: number; cards: number }[]>('/knowledge/stats/trend', { params: { tenantId, days, siteId } })
}

// 知识任务 API
export const knowledgeTaskApi = {
  list: (params: KnowledgeTaskQuery) =>
    http.get<PageResult<KnowledgeTask>>('/knowledge/tasks', { params }),

  get: (id: number) =>
    http.get<KnowledgeTask>(`/knowledge/tasks/${id}`),

  retry: (id: number) =>
    http.post<KnowledgeTask>(`/knowledge/tasks/${id}/retry`),

  recent: (limit: number = 10, taskType?: string) =>
    http.get<KnowledgeTask[]>('/knowledge/tasks/recent', { params: { limit, taskType } })
}

// 统一搜索 API
export const knowledgeSearchApi = {
  search: (params: KnowledgeSearchQuery) =>
    http.post<KnowledgeSearchResult>('/knowledge/search', params)
}

export default {
  category: knowledgeCategoryApi,
  card: knowledgeCardApi,
  tag: knowledgeTagApi,
  document: knowledgeDocumentApi,
  vectorSearch: vectorSearchApi,
  smartQA: smartQAApi,
  entity: knowledgeEntityApi,
  relation: knowledgeRelationApi,
  graph: knowledgeGraphApi,
  stats: knowledgeStatsApi,
  task: knowledgeTaskApi,
  search: knowledgeSearchApi
}
