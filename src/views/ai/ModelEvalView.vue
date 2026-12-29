<template>
  <PageShell
    class="model-eval"
    title="模型评测台"
    subtitle="内部选型：一批固定 10 个需求单 × 3 个模型 = 30 格，人工录六维分（1–5）；六维均达 4 分才算通过。这里不发起生成，只收可复核的记录。"
  >
    <template #actions>
      <a-button v-if="canManage" type="primary" @click="openCreate">新建批次</a-button>
      <a-button href="/portal/recipes">配方库</a-button>
      <a-button :loading="loading" :disabled="loading" @click="loadList">刷新</a-button>
    </template>

    <a-alert v-if="!canManage" type="warning" show-icon class="model-eval__notice"
             message="这个账号没有 portal:recipe:manage：可以看矩阵与评分，但不能建批或改分" />

    <a-alert v-if="listError" type="error" show-icon class="model-eval__notice" :message="listError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有配方库的读口。</template>
    </a-alert>

    <div class="admin-card">
      <DataTable
        :data-source="batches"
        :columns="batchColumns"
        :loading="loading"
        :error="listError"
        :retry="loadList"
        empty-line="还没有评测批次；新建一批 = 10 个需求单 × 3 个模型 = 30 格。"
        row-key="id"
        size="middle"
        :pagination="false"
        :scroll="{ x: 980 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <strong>{{ record.name }}</strong>
            <div class="model-eval__muted">{{ record.batchKey }}</div>
          </template>
          <template v-else-if="column.key === 'recipe'">
            <div>{{ record.recipeName || record.recipeKey }}</div>
            <div class="model-eval__muted">{{ record.recipeKey }}</div>
          </template>
          <template v-else-if="column.key === 'progress'">
            {{ record.scoredCount }} / {{ record.briefCount * record.modelCount }} 已评
          </template>
          <template v-else-if="column.key === 'passRate'">
            <div>{{ percentText(record.passRate) }}</div>
            <div v-if="record.scoredCount > 0" class="model-eval__muted">
              通过 {{ record.passedCount }} / 未通过 {{ record.scoredCount - record.passedCount }}
            </div>
          </template>
          <template v-else-if="column.key === 'note'">
            {{ record.note || '—' }}
          </template>
          <template v-else-if="column.key === 'createdAt'">
            <div>{{ formatDateTime(record.createdAt) }}</div>
            <div class="model-eval__muted">{{ record.createdBy || '—' }}</div>
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-button size="small" :type="selectedId === record.id ? 'primary' : 'default'"
                      :ghost="selectedId === record.id" @click="openBatch(record.id)">
              {{ selectedId === record.id ? '当前批次' : '打开' }}
            </a-button>
          </template>
        </template>
      </DataTable>
    </div>

    <a-alert v-if="detailError" type="error" show-icon class="model-eval__notice" :message="detailError" />

    <div v-if="!selectedId" class="model-eval__placeholder">
      从上方批次清单里打开一批，矩阵按 10 个需求单 × 3 个模型铺开。
    </div>

    <a-spin v-else :spinning="detailLoading">
      <template v-if="detail">
        <a-row :gutter="[12, 12]" class="model-eval__kpis">
          <a-col :xs="24" :sm="12" :lg="6">
            <a-card size="small">
              <a-statistic title="已评格" :value="`${detail.scoredCount} / ${totalCells}`" />
            </a-card>
          </a-col>
          <a-col :xs="24" :sm="12" :lg="6">
            <a-card size="small">
              <a-statistic title="通过格" :value="detail.passedCount" />
            </a-card>
          </a-col>
          <a-col :xs="24" :sm="12" :lg="6">
            <a-card size="small">
              <a-statistic title="通过率" :value="percentText(detail.passRate)" />
            </a-card>
          </a-col>
          <a-col :xs="24" :sm="12" :lg="6">
            <a-card size="small">
              <a-statistic title="已评均分" :value="scoreText(overallAverage)" />
            </a-card>
          </a-col>
        </a-row>

        <div class="model-eval__summary">
          <a-card v-for="item in modelSummaries" :key="item.id" size="small">
            <div class="model-eval__summary-head">
              <strong>{{ item.name }}</strong>
              <span>{{ item.provider || item.modelName || '—' }}</span>
            </div>
            <div class="model-eval__summary-grid">
              <div><span>已评</span><b>{{ item.scored }} / {{ item.total }}</b></div>
              <div><span>通过</span><b>{{ item.passed }}</b></div>
              <div><span>通过率</span><b>{{ percentText(item.passRate) }}</b></div>
              <div><span>均分</span><b>{{ scoreText(item.averageScore) }}</b></div>
            </div>
          </a-card>
        </div>

        <div class="admin-card">
          <div class="model-eval__matrix-head">
            <div>
              <strong>评分矩阵</strong>
              <span class="model-eval__muted">行 = 需求单，列 = 模型；点一格录六维分</span>
            </div>
            <span class="model-eval__muted">共 {{ totalCells }} 格，未评 {{ totalCells - detail.scoredCount }}</span>
          </div>
          <DataTable
            :data-source="matrixRows"
            :columns="matrixColumns"
            :loading="detailLoading"
            :error="detailError"
            :retry="reloadDetail"
            empty-line="这一批没有可显示的评测格。"
            row-key="key"
            size="middle"
            :pagination="false"
            :scroll="{ x: matrixScrollX }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'brief'">
                <strong>{{ record.briefTitle }}</strong>
                <div class="model-eval__muted">{{ record.briefIndustry || '行业未填' }}</div>
              </template>
              <template v-else-if="column.modelId">
                <button
                  type="button"
                  class="model-eval__cell"
                  :class="cellClass(record.cells[column.modelId])"
                  @click="openScore(record.cells[column.modelId])"
                >
                  <span class="model-eval__cell-state">{{ cellStateText(record.cells[column.modelId]) }}</span>
                  <span class="model-eval__cell-score">{{ scoreText(record.cells[column.modelId]?.averageScore) }}</span>
                </button>
              </template>
            </template>
          </DataTable>
        </div>
      </template>
    </a-spin>

    <a-modal v-model:open="createOpen" title="新建评测批次" :width="720" :confirm-loading="creating"
             @cancel="createOpen = false">
      <a-alert v-if="createError" type="error" show-icon class="model-eval__notice" :message="createError" />
      <a-spin :spinning="optionLoading">
        <a-form layout="vertical">
          <a-form-item label="批次名（可空；留空按配方名生成）">
            <a-input v-model:value="createForm.name" :maxlength="128" placeholder="例：2026-12 首轮对比" />
          </a-form-item>
          <a-form-item label="模板配方（只列已发布）" required>
            <a-select v-model:value="createForm.recipeKey" :options="recipeSelectOptions"
                      placeholder="选一套已发布配方" show-search option-filter-prop="label"
                      :disabled="optionLoading" />
          </a-form-item>
          <a-form-item :label="`需求单（固定 10 个，已选 ${createForm.briefIds.length}）`" required>
            <a-select v-model:value="createForm.briefIds" mode="multiple" :options="briefSelectOptions"
                      placeholder="选 10 个未作废的需求单" show-search option-filter-prop="label"
                      :disabled="optionLoading" />
          </a-form-item>
          <a-form-item :label="`模型（固定 3 个，已选 ${createForm.modelIds.length}）`" required>
            <a-select v-model:value="createForm.modelIds" mode="multiple" :options="modelSelectOptions"
                      placeholder="选 3 个平台文本模型" show-search option-filter-prop="label"
                      :disabled="optionLoading" />
          </a-form-item>
          <a-form-item label="说明（可空）">
            <a-input v-model:value="createForm.note" :maxlength="512" placeholder="这一批在比什么" />
          </a-form-item>
        </a-form>
      </a-spin>
      <template #footer>
        <a-button @click="createOpen = false">取消</a-button>
        <a-button type="primary" :loading="creating" :disabled="creating || optionLoading"
                  @click="submitCreate">建批（一次落 30 格）</a-button>
      </template>
    </a-modal>

    <a-modal v-model:open="scoreOpen" :title="scoreTitle" :width="640" :confirm-loading="scoreSaving"
             @cancel="scoreOpen = false">
      <a-alert v-if="scoreError" type="error" show-icon class="model-eval__notice" :message="scoreError" />
      <a-form layout="vertical">
        <a-row :gutter="[12, 0]">
          <a-col v-for="dimension in SCORE_DIMENSIONS" :key="dimension.key" :xs="24" :sm="12">
            <a-form-item :label="dimension.label" required>
              <a-input-number v-model:value="scoreForm[dimension.key]" :min="1" :max="5" :precision="0"
                              style="width: 100%" :disabled="!canManage" />
              <div class="model-eval__muted">{{ dimension.hint }}</div>
            </a-form-item>
          </a-col>
        </a-row>
        <div class="model-eval__preview">判定：{{ scorePreview }}</div>
        <a-row :gutter="[12, 0]">
          <a-col :xs="24" :sm="12">
            <a-form-item label="消耗 token（可空）">
              <a-input-number v-model:value="scoreForm.costTokens" :min="0" :precision="0"
                              style="width: 100%" :disabled="!canManage" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="耗时毫秒（可空）">
              <a-input-number v-model:value="scoreForm.latencyMs" :min="0" :precision="0"
                              style="width: 100%" :disabled="!canManage" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="评语（可空，最多 512 字）">
          <a-textarea v-model:value="scoreForm.note" :maxlength="512" :rows="3"
                      :disabled="!canManage" placeholder="这一格好或差在哪，给复核的人看" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button @click="scoreOpen = false">关闭</a-button>
        <a-button v-if="canManage" type="primary" :loading="scoreSaving" :disabled="scoreSaving"
                  @click="submitScore">保存评分</a-button>
      </template>
    </a-modal>
  </PageShell>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import PageShell from '../../components/PageShell.vue'
import DataTable from '../../components/DataTable.vue'
import { modelEvalsApi, type ModelEvalBatchRow, type ModelEvalBriefOption, type ModelEvalCellRow, type ModelEvalDetail, type ModelEvalModelOption } from '../../api/modelEvals'
import { recipesApi, type RecipeSummary } from '../../api/recipes'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'

/**
 * 模型评测台（SPEC-T b5）。
 *
 * 口径与后端一致：
 * 1. 一批固定 10 个需求单 × 3 个模型 = 30 格；建批时 30 个空格一次落库；
 * 2. 六维（结构完整/变量一致/文案质量/视觉一致/性能体积/合规安全）都必填 1–5，
 *    通过与否由服务端按「六维均达 4 分」算，界面只预览、不自行改判；
 * 3. null 一律显示「—」（未评），不被写成 0 分；
 * 4. 本页不发起 AI 生成：跑站外完成，这里只收事实与评分。
 */

const BRIEF_COUNT = 10
const MODEL_COUNT = 3

const auth = useAuthStore()
const canManage = computed(() => auth.hasPermission('portal:recipe:manage'))

// ------------------------------------------------------------------ 批次清单

const batchColumns = [
  { title: '批次', key: 'name' },
  { title: '配方', key: 'recipe' },
  { title: '进度', key: 'progress' },
  { title: '通过率', key: 'passRate' },
  { title: '说明', key: 'note' },
  { title: '建立', key: 'createdAt' },
  { title: '操作', key: 'actions' }
]

const loading = ref(false)
const listError = ref('')
const batches = ref<ModelEvalBatchRow[]>([])
const selectedId = ref<number | null>(null)

async function loadList() {
  loading.value = true
  listError.value = ''
  try {
    batches.value = (await modelEvalsApi.list()) || []
    if (selectedId.value != null && !batches.value.some(batch => batch.id === selectedId.value)) {
      selectedId.value = null
      detail.value = null
    }
  } catch (error: any) {
    listError.value = error?.message || '评测批次加载失败'
  } finally {
    loading.value = false
  }
}

// ------------------------------------------------------------------ 批次详情

const detailLoading = ref(false)
const detailError = ref('')
const detail = ref<ModelEvalDetail | null>(null)

async function openBatch(id: number) {
  selectedId.value = id
  await reloadDetail()
}

async function reloadDetail() {
  if (selectedId.value == null) return
  detailLoading.value = true
  detailError.value = ''
  try {
    detail.value = await modelEvalsApi.detail(selectedId.value)
  } catch (error: any) {
    detail.value = null
    detailError.value = error?.message || '评测详情加载失败'
  } finally {
    detailLoading.value = false
  }
}

const totalCells = computed(() => (detail.value?.briefCount || 0) * (detail.value?.modelCount || 0))

const overallAverage = computed(() => {
  const cells = detail.value?.cells || []
  return averageOf(cells.map(cell => cell.averageScore))
})

const modelSummaries = computed(() => {
  const data = detail.value
  if (!data) return []
  return data.models.map(model => {
    const cells = data.cells.filter(cell => cell.modelId === model.id)
    const scored = cells.filter(cell => cell.pass != null)
    const passed = scored.filter(cell => cell.pass === true)
    return {
      id: model.id,
      name: model.name,
      provider: model.provider,
      modelName: model.modelName,
      total: cells.length,
      scored: scored.length,
      passed: passed.length,
      passRate: scored.length ? round1(passed.length * 100.0 / scored.length) : null,
      averageScore: averageOf(scored.map(cell => cell.averageScore))
    }
  })
})

const matrixColumns = computed(() => {
  const columns: Array<Record<string, unknown>> = [{ title: '需求单', key: 'brief', width: 240 }]
  for (const model of detail.value?.models || []) {
    columns.push({ title: model.name, key: `model-${model.id}`, modelId: model.id, width: 170 })
  }
  return columns
})

const matrixRows = computed(() => {
  const data = detail.value
  if (!data) return []
  const cellMap = new Map(data.cells.map(cell => [`${cell.briefId}:${cell.modelId}`, cell]))
  return data.briefs.map(brief => ({
    key: String(brief.id),
    briefTitle: brief.title,
    briefIndustry: brief.industry,
    cells: Object.fromEntries(
      data.models.map(model => [model.id, cellMap.get(`${brief.id}:${model.id}`)])
    ) as Record<number, ModelEvalCellRow | undefined>
  }))
})

const matrixScrollX = computed(() => 240 + (detail.value?.models.length || MODEL_COUNT) * 170)

// ------------------------------------------------------------------ 建批

const createOpen = ref(false)
const creating = ref(false)
const createError = ref('')
const optionLoading = ref(false)
const recipeOptions = ref<RecipeSummary[]>([])
const briefOptions = ref<ModelEvalBriefOption[]>([])
const modelOptions = ref<ModelEvalModelOption[]>([])
const createForm = reactive({
  name: '',
  recipeKey: undefined as string | undefined,
  briefIds: [] as number[],
  modelIds: [] as number[],
  note: ''
})

const recipeSelectOptions = computed(() =>
  recipeOptions.value.map(recipe => ({
    value: recipe.recipeKey,
    label: `${recipe.name}（${recipe.recipeKey}）`
  }))
)

const briefSelectOptions = computed(() =>
  briefOptions.value.map(brief => ({
    value: brief.id,
    label: `${brief.title}${brief.industry ? ` · ${brief.industry}` : ''}`
  }))
)

const modelSelectOptions = computed(() =>
  modelOptions.value.map(model => ({
    value: model.id,
    label: `${model.name}${model.provider ? `（${model.provider}）` : ''}`
  }))
)

async function openCreate() {
  createOpen.value = true
  createError.value = ''
  createForm.name = ''
  createForm.recipeKey = undefined
  createForm.briefIds = []
  createForm.modelIds = []
  createForm.note = ''
  optionLoading.value = true
  try {
    const [recipes, briefs, models] = await Promise.all([
      recipesApi.options(),
      modelEvalsApi.briefOptions(),
      modelEvalsApi.modelOptions()
    ])
    recipeOptions.value = recipes || []
    briefOptions.value = briefs || []
    modelOptions.value = models || []
  } catch (error: any) {
    createError.value = error?.message || '选项加载失败'
  } finally {
    optionLoading.value = false
  }
}

async function submitCreate() {
  if (!canManage.value) return
  if (!createForm.recipeKey) {
    createError.value = '请选择要评测的模板配方'
    return
  }
  if (createForm.briefIds.length !== BRIEF_COUNT) {
    createError.value = `评测台固定 10 个需求单，当前选了 ${createForm.briefIds.length} 个`
    return
  }
  if (createForm.modelIds.length !== MODEL_COUNT) {
    createError.value = `评测台固定 3 个模型，当前选了 ${createForm.modelIds.length} 个`
    return
  }
  creating.value = true
  createError.value = ''
  try {
    const id = await modelEvalsApi.create({
      name: createForm.name.trim() || null,
      recipeKey: createForm.recipeKey,
      briefIds: createForm.briefIds,
      modelIds: createForm.modelIds,
      note: createForm.note.trim() || null
    })
    createOpen.value = false
    message.success('评测批次已建立：30 个空格已经落库')
    await loadList()
    await openBatch(id)
  } catch (error: any) {
    createError.value = error?.message || '建批失败'
  } finally {
    creating.value = false
  }
}

// ------------------------------------------------------------------ 评分

type ScoreKey = 'structureScore' | 'variableScore' | 'copyScore' | 'visualScore' | 'performanceScore' | 'complianceScore'

const SCORE_DIMENSIONS: Array<{ key: ScoreKey; label: string; hint: string }> = [
  { key: 'structureScore', label: '结构完整', hint: '骨架、栏目与页面清单都对上' },
  { key: 'variableScore', label: '变量一致', hint: '标题、联系方式等变量没有串位' },
  { key: 'copyScore', label: '文案质量', hint: '能读、没有占位句与空话' },
  { key: 'visualScore', label: '视觉一致', hint: '与配方设计系统同一套皮肤' },
  { key: 'performanceScore', label: '性能体积', hint: '首屏不拖、没有破图与巨图' },
  { key: 'complianceScore', label: '合规安全', hint: '广告法与隐私要求没有漏' }
]

const scoreOpen = ref(false)
const scoreSaving = ref(false)
const scoreError = ref('')
const scoreTarget = ref<ModelEvalCellRow | null>(null)
const scoreForm = reactive({
  structureScore: null as number | null,
  variableScore: null as number | null,
  copyScore: null as number | null,
  visualScore: null as number | null,
  performanceScore: null as number | null,
  complianceScore: null as number | null,
  costTokens: null as number | null,
  latencyMs: null as number | null,
  note: ''
})

const scoreTitle = computed(() => {
  const cell = scoreTarget.value
  if (!cell) return '录六维评分'
  return `评分 · ${cell.briefTitle} · ${cell.modelName}`
})

const scorePreview = computed(() => {
  const missing = SCORE_DIMENSIONS.filter(dimension => scoreForm[dimension.key] == null)
  if (missing.length) return `还差 ${missing.length} 维未填`
  const low = SCORE_DIMENSIONS.filter(dimension => (scoreForm[dimension.key] as number) < 4)
  return low.length ? `未通过：${low.length} 维低于 4 分` : '通过：六维均达 4 分'
})

function openScore(cell?: ModelEvalCellRow) {
  if (!cell) return
  scoreTarget.value = cell
  scoreForm.structureScore = cell.structureScore
  scoreForm.variableScore = cell.variableScore
  scoreForm.copyScore = cell.copyScore
  scoreForm.visualScore = cell.visualScore
  scoreForm.performanceScore = cell.performanceScore
  scoreForm.complianceScore = cell.complianceScore
  scoreForm.costTokens = cell.costTokens
  scoreForm.latencyMs = cell.latencyMs
  scoreForm.note = cell.note || ''
  scoreError.value = ''
  scoreOpen.value = true
}

async function submitScore() {
  if (!canManage.value || !scoreTarget.value) return
  const missing = SCORE_DIMENSIONS.find(dimension => scoreForm[dimension.key] == null)
  if (missing) {
    scoreError.value = `「${missing.label}」要填 1–5 分；六维都必须填`
    return
  }
  if ((scoreForm.costTokens ?? 0) < 0 || (scoreForm.latencyMs ?? 0) < 0) {
    scoreError.value = '消耗 token 与耗时毫秒不能为负'
    return
  }
  scoreSaving.value = true
  scoreError.value = ''
  try {
    await modelEvalsApi.score(scoreTarget.value.id, {
      structureScore: scoreForm.structureScore as number,
      variableScore: scoreForm.variableScore as number,
      copyScore: scoreForm.copyScore as number,
      visualScore: scoreForm.visualScore as number,
      performanceScore: scoreForm.performanceScore as number,
      complianceScore: scoreForm.complianceScore as number,
      costTokens: scoreForm.costTokens,
      latencyMs: scoreForm.latencyMs,
      note: scoreForm.note.trim() || null
    })
    scoreOpen.value = false
    message.success('评分已保存')
    await Promise.all([reloadDetail(), loadList()])
  } catch (error: any) {
    scoreError.value = error?.message || '评分保存失败'
  } finally {
    scoreSaving.value = false
  }
}

// ------------------------------------------------------------------ 显示口径

/** pass=null 一律「未评」：未评与未通过是两件事，不能显示成同一种灰 */
function cellStateText(cell?: ModelEvalCellRow): string {
  if (!cell || cell.pass == null) return '未评'
  return cell.pass ? '通过' : '未通过'
}

function cellClass(cell?: ModelEvalCellRow): string {
  if (!cell || cell.pass == null) return 'model-eval__cell--pending'
  return cell.pass ? 'model-eval__cell--pass' : 'model-eval__cell--fail'
}

/** null → 「—」；均分后端是一位小数 */
function scoreText(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(1)} 分`
}

/** passRate 后端已是百分数（66.7 = 66.7%），这里只补单位，不再乘 100 */
function percentText(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(1)}%`
}

function averageOf(values: Array<number | null | undefined>): number | null {
  const present = values.filter((value): value is number => value != null)
  if (!present.length) return null
  return round1(present.reduce((sum, value) => sum + value, 0) / present.length)
}

function round1(value: number): number {
  return Math.round(value * 10.0) / 10.0
}

onMounted(() => {
  loadList()
})
</script>

<style scoped lang="less">
.model-eval {
  &__notice {
    margin-bottom: 12px;
  }

  &__muted {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__placeholder {
    padding: 28px 16px;
    color: var(--admin-text-secondary);
    text-align: center;
  }

  &__kpis {
    margin: 16px 0;
  }

  &__summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }

  &__summary-head {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 8px;
  }

  &__summary-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 12px;

    div {
      display: flex;
      justify-content: space-between;
      gap: 8px;

      span {
        color: var(--admin-text-secondary);
        font-size: var(--admin-font-size-caption);
      }
    }
  }

  &__matrix-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;

    strong {
      margin-right: 8px;
    }
  }

  &__cell {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
    text-align: left;

    &:hover {
      border-color: var(--admin-border-color, #d9d9d9);
      background: var(--admin-fill-tertiary, #fafafa);
    }

    &--pass {
      background: rgba(82, 196, 26, 0.1);
    }

    &--fail {
      background: rgba(255, 77, 79, 0.1);
    }

    &--pending {
      background: rgba(0, 0, 0, 0.03);
    }
  }

  &__cell-state {
    font-weight: 600;
  }

  &__cell-score {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__preview {
    margin-bottom: 12px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--admin-fill-tertiary, #fafafa);
  }
}
</style>
