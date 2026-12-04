import http from './http'

/**
 * 模型评测台（SPEC-T b5）的管理端接口。
 *
 * <p>一批固定 1 个已发布配方 × 10 个需求单 × 3 个模型 = 30 格；建批时服务端一次落 30 个空格，
 * 人工逐格录六维分（1–5），通过与否由服务端按「六维均达 4 分」判定。
 * 本页不发起 AI 生成，只收 30 条可审计的记录。数值为 null = 还没评，不是 0。</p>
 */

/** 批次列表行（后端 AiModelEvalService.BatchRow） */
export interface ModelEvalBatchRow {
  id: number
  batchKey: string
  name: string
  recipeKey: string
  recipeName: string | null
  briefCount: number
  modelCount: number
  /** 已评格数（pass 非 null） */
  scoredCount: number
  passedCount: number
  /** 百分数（如 66.7 = 66.7%）；一格未评时 null */
  passRate: number | null
  note: string | null
  createdBy: string | null
  createdAt: string | null
}

export interface ModelEvalBriefRef {
  id: number
  title: string
  industry: string | null
}

export interface ModelEvalModelRef {
  id: number
  name: string
  provider: string | null
  modelName: string | null
}

/** 矩阵里的一格（后端 AiModelEvalService.CellRow） */
export interface ModelEvalCellRow {
  id: number
  briefId: number
  briefTitle: string
  briefIndustry: string | null
  modelId: number
  modelName: string
  modelProvider: string | null
  structureScore: number | null
  variableScore: number | null
  copyScore: number | null
  visualScore: number | null
  performanceScore: number | null
  complianceScore: number | null
  /** 服务端按六维均≥4 算；null = 还没评 */
  pass: boolean | null
  costTokens: number | null
  latencyMs: number | null
  note: string | null
  /** 六维均分（一位小数）；没评时 null */
  averageScore: number | null
  updatedAt: string | null
}

/** 批次详情：briefs 的行序与 models 的列序就是建批时选的顺序 */
export interface ModelEvalDetail {
  id: number
  batchKey: string
  name: string
  recipeKey: string
  recipeName: string | null
  briefCount: number
  modelCount: number
  scoredCount: number
  passedCount: number
  passRate: number | null
  note: string | null
  createdBy: string | null
  createdAt: string | null
  briefs: ModelEvalBriefRef[]
  models: ModelEvalModelRef[]
  cells: ModelEvalCellRow[]
}

export interface ModelEvalBriefOption {
  id: number
  title: string
  industry: string | null
  status: string
  createdAt: string | null
}

export interface ModelEvalModelOption {
  id: number
  name: string
  provider: string | null
  modelName: string | null
  modelType: string
}

export interface ModelEvalCreateForm {
  name?: string | null
  recipeKey: string
  briefIds: number[]
  modelIds: number[]
  note?: string | null
}

/** 六维评分：六维必填 1–5；token / 耗时 / 评语可空 */
export interface ModelEvalScoreForm {
  structureScore: number
  variableScore: number
  copyScore: number
  visualScore: number
  performanceScore: number
  complianceScore: number
  costTokens?: number | null
  latencyMs?: number | null
  note?: string | null
}

export const modelEvalsApi = {
  list: () => http.get<ModelEvalBatchRow[]>('/admin/ai/model-evals'),

  detail: (id: number) => http.get<ModelEvalDetail>(`/admin/ai/model-evals/${id}`),

  /** 只回未作废的需求单（最多 200 条，最新在前） */
  briefOptions: () => http.get<ModelEvalBriefOption[]>('/admin/ai/model-evals/brief-options'),

  /** 只回平台在用的文本补全模型；向量/生图/语音已由服务端排除 */
  modelOptions: () => http.get<ModelEvalModelOption[]>('/admin/ai/model-evals/model-options'),

  /** 建批：固定 10 单 × 3 模型，回批次 ID */
  create: (data: ModelEvalCreateForm) => http.post<number>('/admin/ai/model-evals', data),

  /** 录一格六维评分；pass 由服务端算，界面不传 */
  score: (resultId: number, data: ModelEvalScoreForm) =>
    http.put<ModelEvalCellRow>(`/admin/ai/model-evals/results/${resultId}`, data)
}
