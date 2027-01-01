<template>
  <div class="model-eval">
    <!-- 「这一页做什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle title="模型评测台">
      <template #extra>
        <div class="model-eval__actions">
          <button type="button" class="glass-control" @click="standardOpen = true">评分标准</button>
          <a-button href="/portal/recipes">配方库</a-button>
          <a-button :loading="loading" :disabled="loading" @click="loadList">刷新</a-button>
          <a-button v-if="canManage" type="primary" @click="openCreate">新建批次</a-button>
        </div>
      </template>
    </PageTitle>

    <a-alert
      v-if="!canManage"
      type="warning"
      show-icon
      class="model-eval__notice"
      message="这个账号没有 portal:recipe:manage：可以看矩阵与评分，但不能建批或改分"
    />

    <a-alert v-if="listError" type="error" show-icon class="model-eval__notice" :message="listError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有配方库的读口。</template>
    </a-alert>

    <UiCard class="model-eval__batches" padding="sm">
      <template #header>
        <div class="model-eval__panel-head">
          <h3 class="model-eval__panel-title">批次清单</h3>
          <p class="model-eval__panel-sub">一批 = 10 个需求单 × 3 个模型；点「打开」读这一批的矩阵</p>
        </div>
      </template>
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
            <a-button
              size="small"
              class="model-eval__open-btn"
              :class="{ 'is-current': selectedId === record.id }"
              @click="openBatch(record.id)"
            >
              {{ selectedId === record.id ? '当前批次' : '打开' }}
            </a-button>
          </template>
        </template>
      </DataTable>
    </UiCard>

    <a-alert v-if="detailError" type="error" show-icon class="model-eval__notice" :message="detailError" />

    <UiCard v-if="!selectedId" class="model-eval__placeholder" padding="md">
      <UiEmpty
        size="sm"
        title="还没有打开评测批次"
        description="从上方批次清单里打开一批，矩阵按 10 个需求单 × 3 个模型铺开。"
      />
    </UiCard>

    <a-spin v-else :spinning="detailLoading">
      <template v-if="detail">
        <div class="model-eval__overview">
          <div class="model-eval__summary">
            <UiStatTile
              v-for="(item, index) in modelSummaries"
              :key="item.id"
              :label="`${item.name} · 均分`"
              :value="scoreText(item.averageScore)"
              :hint="modelHint(item)"
              :trend="item.provider || item.modelName || '—'"
              trend-tone="neutral"
              :tone="tileTone(index)"
            >
              <template #icon><ExperimentOutlined /></template>
            </UiStatTile>
          </div>
          <div class="model-eval__band">
            <div class="model-eval__band-cell">
              <a-statistic title="已评格" :value="`${detail.scoredCount} / ${totalCells}`" />
            </div>
            <div class="model-eval__band-cell">
              <a-statistic title="通过格" :value="detail.passedCount" />
            </div>
            <div class="model-eval__band-cell model-eval__band-cell--accent">
              <a-statistic title="通过率" :value="percentText(detail.passRate)" />
            </div>
            <div class="model-eval__band-cell">
              <a-statistic title="已评均分" :value="scoreText(overallAverage)" />
            </div>
          </div>
        </div>

        <UiCard class="model-eval__matrix" padding="none">
          <template #header>
            <div class="model-eval__matrix-head">
              <div>
                <h3 class="model-eval__panel-title">评分矩阵</h3>
                <p class="model-eval__panel-sub">行 = 需求单，列 = 模型；点一格录六维分</p>
              </div>
              <span class="model-eval__muted">共 {{ totalCells }} 格，未评 {{ totalCells - detail.scoredCount }}</span>
            </div>
          </template>

          <div class="model-eval__toolbar">
            <input
              v-model="briefKeyword"
              type="search"
              class="model-eval__search"
              placeholder="搜索需求单 / 行业"
              aria-label="搜索需求单"
            />
            <div class="model-eval__chips" role="group" aria-label="模型筛选">
              <button
                type="button"
                class="model-eval__chip"
                :class="{ 'is-on': modelFilter === 0 }"
                :aria-pressed="modelFilter === 0"
                @click="setModelFilter(0)"
              >
                全部模型
              </button>
              <button
                v-for="model in detail.models"
                :key="model.id"
                type="button"
                class="model-eval__chip"
                :class="{ 'is-on': modelFilter === model.id }"
                :aria-pressed="modelFilter === model.id"
                @click="setModelFilter(model.id)"
              >
                {{ model.name }}
              </button>
            </div>
            <span v-if="filtersActive" class="model-eval__muted model-eval__toolbar-note">
              筛出 {{ visibleMatrixRows.length }} / {{ matrixRows.length }} 行
            </span>
          </div>

          <div class="model-eval__matrix-body" :class="{ 'is-fading': matrixFading }">
            <DataTable
              :data-source="visibleMatrixRows"
              :columns="matrixColumns"
              :loading="detailLoading"
              :error="detailError"
              :retry="reloadDetail"
              :empty-line="matrixEmptyLine"
              row-key="key"
              size="middle"
              :pagination="false"
              :scroll="{ x: matrixScrollX }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'brief'">
                  <div class="model-eval__brief">
                    <strong class="model-eval__brief-title">{{ record.briefTitle }}</strong>
                    <span class="model-eval__muted">{{ record.briefIndustry || '行业未填' }}</span>
                  </div>
                </template>
                <template v-else-if="column.modelId">
                  <button
                    type="button"
                    class="model-eval__cell"
                    :class="[
                      cellClass(record.cells[column.modelId]),
                      { 'is-pulse': isPulsingCell(record.cells[column.modelId]) }
                    ]"
                    @click="openScore(record.cells[column.modelId])"
                  >
                    <span class="model-eval__cell-state">{{ cellStateText(record.cells[column.modelId]) }}</span>
                    <span class="model-eval__cell-score">{{ scoreText(record.cells[column.modelId]?.averageScore) }}</span>
                  </button>
                </template>
              </template>
            </DataTable>
          </div>
        </UiCard>
      </template>
    </a-spin>
    <a-modal
      v-model:open="createOpen"
      title="新建评测批次"
      :width="720"
      :confirm-loading="creating"
      @cancel="createOpen = false"
    >
      <a-alert v-if="createError" type="error" show-icon class="model-eval__notice" :message="createError" />
      <a-spin :spinning="optionLoading">
        <a-form layout="vertical">
          <a-form-item label="批次名（可空；留空按配方名生成）">
            <a-input v-model:value="createForm.name" :maxlength="128" placeholder="例：2026-12 首轮对比" />
          </a-form-item>
          <a-form-item label="模板配方（只列已发布）" required>
            <a-select
              v-model:value="createForm.recipeKey"
              :options="recipeSelectOptions"
              placeholder="选一套已发布配方"
              show-search
              option-filter-prop="label"
              :disabled="optionLoading"
            />
          </a-form-item>
          <a-form-item :label="`需求单（固定 10 个，已选 ${createForm.briefIds.length}）`" required>
            <a-select
              v-model:value="createForm.briefIds"
              mode="multiple"
              :options="briefSelectOptions"
              placeholder="选 10 个未作废的需求单"
              show-search
              option-filter-prop="label"
              :disabled="optionLoading"
            />
          </a-form-item>
          <a-form-item :label="`模型（固定 3 个，已选 ${createForm.modelIds.length}）`" required>
            <a-select
              v-model:value="createForm.modelIds"
              mode="multiple"
              :options="modelSelectOptions"
              placeholder="选 3 个平台文本模型"
              show-search
              option-filter-prop="label"
              :disabled="optionLoading"
            />
          </a-form-item>
          <a-form-item label="说明（可空）">
            <a-input v-model:value="createForm.note" :maxlength="512" placeholder="这一批在比什么" />
          </a-form-item>
        </a-form>
      </a-spin>
      <template #footer>
        <a-button @click="createOpen = false">取消</a-button>
        <a-button type="primary" :loading="creating" :disabled="creating || optionLoading" @click="submitCreate">
          建批（一次落 30 格）
        </a-button>
      </template>
    </a-modal>

    <!-- 六维打分与备注：统一进右侧玻璃抽屉，矩阵格只留总分与通过标记 -->
    <UiDrawer
      v-model:open="scoreOpen"
      :title="scoreTitle"
      subtitle="六维各 1–5 分 · 六维均达 4 分才算通过"
      :width="480"
    >
      <div class="score-panel">
        <a-alert v-if="scoreError" type="error" show-icon class="model-eval__notice" :message="scoreError" />
        <a-form layout="vertical">
          <div class="score-dims">
            <div v-for="dimension in SCORE_DIMENSIONS" :key="dimension.key" class="score-dim">
              <a-form-item :label="dimension.label" required>
                <a-input-number
                  v-model:value="scoreForm[dimension.key]"
                  :min="1"
                  :max="5"
                  :precision="0"
                  style="width: 100%"
                  :disabled="!canManage"
                />
                <div class="model-eval__muted">{{ dimension.hint }}</div>
              </a-form-item>
            </div>
          </div>
          <div class="model-eval__preview" :class="`model-eval__preview--${scoreVerdict}`">
            判定：{{ scorePreview }}
          </div>
          <div class="score-meta">
            <a-form-item label="消耗 token（可空）">
              <a-input-number
                v-model:value="scoreForm.costTokens"
                :min="0"
                :precision="0"
                style="width: 100%"
                :disabled="!canManage"
              />
            </a-form-item>
            <a-form-item label="耗时毫秒（可空）">
              <a-input-number
                v-model:value="scoreForm.latencyMs"
                :min="0"
                :precision="0"
                style="width: 100%"
                :disabled="!canManage"
              />
            </a-form-item>
          </div>
          <a-form-item label="评语（可空，最多 512 字）">
            <a-textarea
              v-model:value="scoreForm.note"
              :maxlength="512"
              :rows="3"
              :disabled="!canManage"
              placeholder="这一格好或差在哪，给复核的人看"
            />
          </a-form-item>
        </a-form>
      </div>
      <template #footer>
        <a-button @click="scoreOpen = false">关闭</a-button>
        <a-button
          v-if="canManage"
          type="primary"
          :loading="scoreSaving"
          :disabled="scoreSaving"
          @click="submitScore"
        >
          保存评分
        </a-button>
      </template>
    </UiDrawer>

    <!-- 评分标准：口径收进居中玻璃 Sheet -->
    <UiSheet
      v-model:open="standardOpen"
      title="评分标准"
      :width="480"
      confirm-text="知道了"
      :show-cancel="false"
      @confirm="standardOpen = false"
    >
      <section class="standard-section">
        <h4 class="standard-section__label">六维怎么打分</h4>
        <ul class="standard-list">
          <li v-for="dimension in SCORE_DIMENSIONS" :key="dimension.key" class="standard-list__item">
            <strong>{{ dimension.label }}</strong>
            <span>{{ dimension.hint }}</span>
          </li>
        </ul>
      </section>
      <section class="standard-section">
        <h4 class="standard-section__label">判定规则</h4>
        <p class="standard-text">六维各给 1–5 的整数分；六维均达 4 分才算通过，判定由服务端算，界面这一行只是预览。</p>
        <p class="standard-text">还没评的格一律显示「未评 / —」，不会被当成 0 分，也不进通过率的分母。</p>
      </section>
      <section class="standard-section">
        <h4 class="standard-section__label">这一页的边界</h4>
        <p class="standard-text">这里不发起 AI 生成：跑站在站外完成，本页只收六维评分、消耗与耗时，留给复核的人核对。</p>
      </section>
    </UiSheet>

  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { ExperimentOutlined } from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiEmpty, UiSheet, UiStatTile } from '../../components/ui'
import {
  modelEvalsApi,
  type ModelEvalBatchRow,
  type ModelEvalBriefOption,
  type ModelEvalCellRow,
  type ModelEvalDetail,
  type ModelEvalModelOption
} from '../../api/modelEvals'
import { recipesApi, type RecipeSummary } from '../../api/recipes'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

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

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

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
  resetMatrixFilters()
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

/** 模型概览卡的第二行：已评 / 通过 / 通过率，全部从同一份 cells 聚合 */
function modelHint(item: { scored: number; total: number; passed: number; passRate: number | null }): string {
  return `已评 ${item.scored} / ${item.total} · 通过 ${item.passed} · 通过率 ${percentText(item.passRate)}`
}

const TILE_TONES = ['blue', 'indigo', 'orange'] as const

function tileTone(index: number): 'blue' | 'indigo' | 'orange' {
  return TILE_TONES[index % TILE_TONES.length]
}

// ------------------------------------------------------------------ 矩阵筛选

const briefKeyword = ref('')
const modelFilter = ref(0)
const matrixFading = ref(false)
let matrixFadeTimer: ReturnType<typeof setTimeout> | null = null

const filtersActive = computed(() => briefKeyword.value.trim() !== '' || modelFilter.value !== 0)

function resetMatrixFilters() {
  briefKeyword.value = ''
  modelFilter.value = 0
}

function setModelFilter(modelId: number) {
  if (modelFilter.value === modelId) return
  modelFilter.value = modelId
}

/** 筛选一改，表体淡入一次（Spec v1.1 动效：筛选切换淡入） */
function playMatrixFade() {
  matrixFading.value = false
  if (matrixFadeTimer) clearTimeout(matrixFadeTimer)
  nextTick(() => {
    matrixFading.value = true
    matrixFadeTimer = setTimeout(() => {
      matrixFading.value = false
    }, 280)
  })
}

watch([briefKeyword, modelFilter], playMatrixFade)

const visibleModels = computed(() => {
  const models = detail.value?.models || []
  return modelFilter.value ? models.filter(model => model.id === modelFilter.value) : models
})

const matrixColumns = computed(() => {
  const columns: Array<Record<string, unknown>> = [{ title: '需求单', key: 'brief', width: 240, fixed: 'left' }]
  for (const model of visibleModels.value) {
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

const visibleMatrixRows = computed(() => {
  const keyword = briefKeyword.value.trim().toLowerCase()
  if (!keyword) return matrixRows.value
  return matrixRows.value.filter(row =>
    `${row.briefTitle} ${row.briefIndustry || ''}`.toLowerCase().includes(keyword)
  )
})

const matrixEmptyLine = computed(() =>
  filtersActive.value ? '没有匹配当前筛选的需求单；换个关键词或切回「全部模型」。' : '这一批没有可显示的评测格。'
)

const matrixScrollX = computed(() => 240 + (visibleModels.value.length || MODEL_COUNT) * 170)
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

const scoreVerdict = computed<'pending' | 'pass' | 'fail'>(() => {
  if (SCORE_DIMENSIONS.some(dimension => scoreForm[dimension.key] == null)) return 'pending'
  return SCORE_DIMENSIONS.some(dimension => (scoreForm[dimension.key] as number) < 4) ? 'fail' : 'pass'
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

/** 保存成功后那一格轻轻弹一下，提醒「这一格刚被改过」 */
const pulseCellId = ref<number | null>(null)
let pulseTimer: ReturnType<typeof setTimeout> | null = null

function markCellPulse(cellId: number) {
  pulseCellId.value = cellId
  if (pulseTimer) clearTimeout(pulseTimer)
  pulseTimer = setTimeout(() => {
    pulseCellId.value = null
  }, 620)
}

function isPulsingCell(cell?: ModelEvalCellRow): boolean {
  return !!cell && pulseCellId.value === cell.id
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
  const targetId = scoreTarget.value.id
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
    markCellPulse(targetId)
  } catch (error: any) {
    scoreError.value = error?.message || '评分保存失败'
  } finally {
    scoreSaving.value = false
  }
}

// ------------------------------------------------------------------ 评分标准

const standardOpen = ref(false)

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
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['ai.model-eval.intro']
  robot.announce(
    { key: 'ai.model-eval.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadList()
})

onBeforeUnmount(() => {
  if (matrixFadeTimer) clearTimeout(matrixFadeTimer)
  if (pulseTimer) clearTimeout(pulseTimer)
})
</script>

<style scoped lang="less">
.model-eval {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;

  &__notice {
    margin: 0;
    border-radius: 12px;
  }

  &__muted {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  /* ---------- 页头右侧工具条 ---------- */
  &__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }

  /* ---------- 卡片内小标题 ---------- */
  &__panel-head {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__panel-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  &__panel-sub {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__batches {
    :deep(.ui-card__header) {
      margin-bottom: 6px;
    }

    :deep(.ant-table-thead > tr > th) {
      background: var(--ui-surface-subtle) !important;
      color: var(--ui-label-2) !important;
      font-size: var(--ui-font-caption);
      font-weight: 600;
    }

    :deep(.ant-table-tbody > tr > td) {
      font-size: var(--ui-font-body);
      font-variant-numeric: tabular-nums;
    }

    :deep(.ant-table-tbody > tr:hover > td) {
      background: var(--ui-fill-hover) !important;
    }
  }

  &__open-btn.is-current {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }

  &__placeholder {
    :deep(.ui-empty) {
      padding: 12px 8px;
    }
  }

  /* ---------- 顶部概览：三张模型卡 + 批次读数条 ---------- */
  &__overview {
    display: flex;
    flex-direction: column;
    gap: var(--ui-gap);
    min-width: 0;
  }

  &__summary {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-gap);
    min-width: 0;
  }

  /* 纯白读数条：不透明、不模糊、无玻璃 */
  &__band {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-card);
  }

  &__band-cell {
    min-width: 0;
    padding: 11px 14px;

    & + & {
      border-left: 1px solid var(--ui-hairline);
    }

    :deep(.ant-statistic-title) {
      margin-bottom: 2px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: 1.35;
    }

    :deep(.ant-statistic-content) {
      color: var(--ui-label);
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      letter-spacing: -0.025em;
      font-variant-numeric: tabular-nums;
    }

    &--accent :deep(.ant-statistic-content) {
      color: var(--ui-accent-text);
    }
  }

  /* ---------- 评分矩阵卡 ---------- */
  &__matrix {
    :deep(.ui-card__header) {
      align-items: center;
      margin-bottom: 0;
      padding: 14px 16px 10px;
    }

    :deep(.ui-card__body) {
      padding: 0;
    }
  }

  &__matrix-head {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
    min-width: 0;
  }

  &__toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__search {
    width: 220px;
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-field);
    outline: none;
    transition:
      border-color var(--ui-dur-fast) ease,
      box-shadow var(--ui-dur-fast) ease;

    &::placeholder {
      color: var(--ui-placeholder);
    }

    &:hover {
      background: var(--ui-control-bg-hover);
    }

    &:focus {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__chip {
    height: var(--ui-control-height-sm);
    padding: 0 10px;
    color: var(--ui-label-2);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1;
    white-space: nowrap;
    background: var(--ui-surface);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-pill);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-label);
      background: var(--ui-control-bg-hover);
    }

    &.is-on {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
      border-color: var(--ui-accent);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 1px;
    }
  }

  &__toolbar-note {
    margin-left: auto;
  }

  /* 横向滚动只发生在表格容器里；需求单列吸在容器左侧 */
  &__matrix-body {
    overflow: hidden;
    border-top: 1px solid var(--ui-hairline);
    border-radius: 0 0 var(--ui-radius-card) var(--ui-radius-card);

    &.is-fading {
      animation: model-eval-fade 0.28s var(--ui-ease-spring) both;
    }

    :deep(.ant-table) {
      background: var(--ui-surface);
      font-size: var(--ui-font-body);
    }

    :deep(.ant-table-thead > tr > th) {
      background: var(--ui-surface-subtle) !important;
      color: var(--ui-label-2) !important;
      font-size: var(--ui-font-caption);
      font-weight: 600;
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ant-table-tbody > tr > td) {
      height: var(--ui-row-height);
      padding: 6px 12px;
      color: var(--ui-label);
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ant-table-tbody > tr:last-child > td) {
      border-bottom: 0;
    }

    :deep(.ant-table-tbody > tr:hover > td) {
      background: var(--ui-fill-hover) !important;
    }

    :deep(.ant-table-cell-fix-left) {
      background: var(--ui-surface);
    }

    :deep(.ant-table-cell-fix-left-last::after) {
      box-shadow: inset -10px 0 10px -10px var(--ui-hairline);
    }
  }

  &__brief {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  &__brief-title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
  }

  /* 矩阵格：只放总分 + 通过标记，六维不铺在表里 */
  &__cell {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 32px;
    padding: 5px 10px;
    font-family: inherit;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-btn);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      background: var(--ui-control-bg-hover);
      border-color: var(--ui-control-border);
    }

    &:active {
      transform: scale(0.985);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 1px;
    }

    &--pass .model-eval__cell-state {
      color: var(--ui-green-text);
    }

    &--fail .model-eval__cell-state {
      color: var(--ui-danger-text);
    }

    &--pending {
      background: var(--ui-surface-subtle);
      border-color: transparent;

      .model-eval__cell-state,
      .model-eval__cell-score {
        color: var(--ui-label-3);
      }
    }

    /* 评分保存后：这一格的数字轻轻弹入 */
    &.is-pulse {
      animation: model-eval-pop 0.5s var(--ui-ease-spring) both;
    }
  }

  &__cell-state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 1.2;

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
  }

  &__cell-score {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  /* ---------- 评分抽屉 ---------- */
  &__preview {
    margin-bottom: 12px;
    padding: 8px 11px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;

    &--pass {
      color: var(--ui-green-text);
    }

    &--fail {
      color: var(--ui-danger-text);
    }
  }
}

.score-panel {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.score-dims,
.score-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.score-dims :deep(.ant-form-item),
.score-meta :deep(.ant-form-item) {
  margin-bottom: 12px;
}

.score-dims :deep(.ant-form-item-label > label),
.score-meta :deep(.ant-form-item-label > label) {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 评分标准 Sheet 内文 */
.standard-section {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    margin: 0 0 0 2px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 500;
  }
}

.standard-list {
  margin: 0;
  padding: 2px 0;
  overflow: hidden;
  list-style: none;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;

  &__item {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 8px 11px;

    & + & {
      border-top: 1px solid var(--ui-hairline);
    }

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
    }

    span {
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
    }
  }
}

.standard-text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

/* 玻璃控件：只用于页头工具条，不用于内容卡片 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

@keyframes model-eval-fade {
  from {
    opacity: 0.35;
  }

  to {
    opacity: 1;
  }
}

@keyframes model-eval-pop {
  0% {
    transform: scale(0.94);
  }

  55% {
    transform: scale(1.04);
  }

  100% {
    transform: none;
  }
}

@media (max-width: 1024px) {
  .model-eval {
    &__summary {
      grid-template-columns: minmax(0, 1fr);
    }

    &__band {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    &__band-cell:nth-child(3) {
      border-left: 0;
    }

    &__band-cell:nth-child(n + 3) {
      border-top: 1px solid var(--ui-hairline);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .model-eval {
    &__matrix-body.is-fading,
    &__cell.is-pulse {
      animation: none;
    }
  }
}
</style>
