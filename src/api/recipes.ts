import http from './http'

/**
 * 模板配方（SPEC-T T-07）的管理端接口。
 *
 * <p>配方是建站的上游约束，不是渲染真相：页面结构仍以骨架的 layout 为准，皮肤仍以主题预设为准。
 * 这里只搬后端在 {@code /api/admin/portal/recipes} 上暴露的那几口，不另造一套请求封装。</p>
 *
 * <p>状态取值：draft / published / disabled；类别取值：industry / style / scene。
 * 中文说法由本页展示层给（后端没有词表端点），遇到不认识的值一律原样显示，不替后端编名字。</p>
 */

/** 列表行（后端 TemplateRecipeService.Summary） */
export interface RecipeSummary {
  id: number
  recipeKey: string
  name: string
  /** industry / style / scene */
  category: string
  industryCode: string | null
  /** 负责人三项（SPEC-T b2）：产品、设计、前端各一人，空串表示未指定 */
  ownerProduct: string | null
  ownerDesign: string | null
  ownerFrontend: string | null
  styleCode: string | null
  /** 引用的骨架 key，不复制 layout */
  skeletonKey: string
  /** draft / published / disabled */
  status: string
  version: number
  publicVisible: boolean | null
  updatedAt: string | null
}

/** 详情（后端 PortalTemplateRecipe）：在列表行之上多出三段 JSON、许可与审核留痕 */
export interface RecipeDetail extends RecipeSummary {
  /** 引用的皮肤预设 ID；空 = 不用预设皮肤 */
  themePresetId: number | null
  designSystemJson: string | null
  pageBlueprintJson: string | null
  variablesSchemaJson: string | null
  promptBindingJson: string | null
  assetManifestJson: string | null
  licenseCode: string | null
  attributionText: string | null
  approvedBy: string | null
  approvedAt: string | null
  createdAt: string | null
}

/** 发布前的机器判据：errors 是后端写好的中文，界面逐条原样列出 */
export interface RecipeValidation {
  ok: boolean
  errors: string[]
}

/** 一行配方使用记录（后端 TemplateRecipeService.UsageRow） */
export interface RecipeUsageRow {
  id: number
  /** generated / selected / delivered */
  stage: string
  briefId: number | null
  siteId: number | null
  candidateId: number | null
  aiTokens: number | null
  passed: boolean | null
  revisionRounds: number | null
  /** 人工抽检分 1–5（b4）：只有 delivered 行能评；null = 还没抽检 */
  rating: number | null
  createdAt: string | null
}

/**
 * 一行配方质量（后端 RecipeQualityService.QualityRow，SPEC-T b4）。
 *
 * <p>数值型指标为 null 一律表示「样本不足」，界面显示「—」而不是 0；
 * passRate 已经是百分数（如 83.3 = 83.3%），不是 0–1 的小数。</p>
 */
export interface RecipeQualityRow {
  recipeKey: string
  name: string
  /** draft / published / disabled */
  status: string
  generatedCount: number
  passedCount: number
  failedCount: number
  /** 一次通过率（百分数，保留一位小数）；没有可判样本时 null */
  passRate: number | null
  /** 生成阶段平均返工轮次 */
  autoRevisionRounds: number | null
  /** 交付阶段平均人工返工轮次 */
  manualRevisionRounds: number | null
  /** 这套配方用过的站点上当前仍 open 的站内死链数 */
  deadLinks: number
  ratingCount: number
  /** 人工抽检均分 1–5；没评过时 null */
  avgRating: number | null
  lastUsedAt: string | null
}

/** 创建 / 更新共用的表单（P0 界面只读，类型先按后端契约备好） */
export interface RecipeForm {
  recipeKey: string
  name: string
  category: string
  industryCode?: string | null
  ownerProduct?: string | null
  ownerDesign?: string | null
  ownerFrontend?: string | null
  styleCode?: string | null
  skeletonKey: string
  themePresetId?: number | null
  designSystemJson?: string | null
  pageBlueprintJson?: string | null
  variablesSchemaJson?: string | null
  promptBindingJson?: string | null
  assetManifestJson?: string | null
  licenseCode?: string | null
  attributionText?: string | null
  publicVisible?: boolean | null
}

/** 发布快照行（后端 TemplateRecipeService.VersionRow）：只有发布成功过的版本才有 */
export interface RecipeVersionRow {
  id: number
  version: number
  changeNote: string | null
  createdBy: string | null
  createdAt: string | null
}

/** 素材许可台账一行（后端 PortalAssetLicense）；发布闸门按 assetCode 逐项核对 */
export interface RecipeAssetLicense {
  id?: number | null
  recipeKey?: string
  assetCode: string
  assetName?: string | null
  assetType?: string | null
  sourceUrl?: string | null
  licenseCode: string
  attributionText?: string | null
  proofUrl?: string | null
  status: string
  createdBy?: string | null
  createdAt?: string | null
  updatedAt?: string | null
}

/** 负责人三项（后端 RecipeForm.OwnerForm）：null 与空串都表示未指定 */
export interface RecipeOwnerForm {
  ownerProduct?: string | null
  ownerDesign?: string | null
  ownerFrontend?: string | null
}

export interface RecipeListQuery {
  category?: string
  status?: string
  keyword?: string
}

/** recipeKey 一律 URL 编码：后端虽然限定小写字母/数字/连字符，但这里不靠那条约束兜底 */
const recipePath = (recipeKey: string) => `/admin/portal/recipes/${encodeURIComponent(recipeKey)}`

export const recipesApi = {
  /** 配方清单：三个筛选都交给后端（它按名称/recipeKey/行业代码做模糊匹配） */
  list: (query: RecipeListQuery = {}) =>
    http.get<RecipeSummary[]>('/admin/portal/recipes', {
      params: {
        category: query.category || undefined,
        status: query.status || undefined,
        keyword: query.keyword || undefined
      }
    }),

  /** 已发布配方：给建站向导选配方用（这一页不消费，接口契约先备齐） */
  options: () => http.get<RecipeSummary[]>('/admin/portal/recipes/options'),

  detail: (recipeKey: string) => http.get<RecipeDetail>(recipePath(recipeKey)),

  /** 发布前校验：只读，不写库，也不改变状态 */
  validation: (recipeKey: string) =>
    http.get<RecipeValidation>(`${recipePath(recipeKey)}/validation`),

  /** 这套配方的使用与质量记录（后端最多回 100 行） */
  usage: (recipeKey: string) => http.get<RecipeUsageRow[]>(`${recipePath(recipeKey)}/usage`),

  /** b4 质量看板：全部配方的通过率/返工/死链/抽检分（只读，服务端现算） */
  quality: () => http.get<RecipeQualityRow[]>('/admin/portal/recipes/quality'),

  /** b4 人工抽检：只对 delivered 使用记录有效；rating=null 撤销评分 */
  rateUsage: (usageId: number, rating: number | null) =>
    http.put<void>(`/admin/portal/recipes/usage/${usageId}/rating`, { rating }),

  /** 新建：P0 界面不提供入口，方法先按后端契约备好 */
  create: (data: RecipeForm) => http.post<RecipeDetail>('/admin/portal/recipes', data),

  update: (recipeKey: string, data: RecipeForm) =>
    http.put<RecipeDetail>(recipePath(recipeKey), data),

  /** 发布：后端会先在服务端再校验一遍，不通过时回中文原因；界面必须先自己校验一次 */
  publish: (recipeKey: string) =>
    http.post<RecipeDetail>(`${recipePath(recipeKey)}/publish`),

  /** 停用：只让新站点选不到它，已经按它建出来的站点不动 */
  disable: (recipeKey: string) =>
    http.post<RecipeDetail>(`${recipePath(recipeKey)}/disable`),

  /** 克隆成新草稿：配置与素材台账一起复制，新 recipeKey 必须未被占用 */
  clone: (recipeKey: string, data: { recipeKey: string; name?: string | null }) =>
    http.post<RecipeDetail>(`${recipePath(recipeKey)}/clone`, data),

  /** 版本快照列表：只含发布成功过的版本 */
  versions: (recipeKey: string) =>
    http.get<RecipeVersionRow[]>(`${recipePath(recipeKey)}/versions`),

  /** 回滚：把该版本快照恢复成草稿（当前 version + 1），需要重新发布 */
  rollback: (recipeKey: string, version: number) =>
    http.post<RecipeDetail>(`${recipePath(recipeKey)}/versions/${version}/rollback`),

  /** 负责人三项只改归属，不改配方内容与版本 */
  updateOwner: (recipeKey: string, data: RecipeOwnerForm) =>
    http.put<RecipeDetail>(`${recipePath(recipeKey)}/owner`, data),

  /** 素材许可台账：整表替换，items 为空表示清空 */
  licenses: (recipeKey: string) =>
    http.get<RecipeAssetLicense[]>(`${recipePath(recipeKey)}/licenses`),

  saveLicenses: (recipeKey: string, items: RecipeAssetLicense[]) =>
    http.put<RecipeAssetLicense[]>(`${recipePath(recipeKey)}/licenses`, { items })
}
