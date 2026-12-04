import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ModelEvalView from '../ModelEvalView.vue'
import { modelEvalsApi, type ModelEvalBatchRow, type ModelEvalCellRow, type ModelEvalDetail } from '../../../api/modelEvals'
import { useAuthStore } from '../../../stores/auth'

/**
 * 模型评测台（SPEC-T b5）的最小前端用例。
 *
 * 钉四件事：
 * 1. 批次清单来自 GET /admin/ai/model-evals，点「打开」才读详情；
 * 2. 矩阵按 detail.briefs × detail.models 铺开（10 行 × 3 列 = 30 格），不按 cells 的返回顺序；
 * 3. 各模型汇总与顶部 KPI 都从同一份 cells 聚合，null 样本（未评）不进分母；
 * 4. 未评一律显示「未评 / —」，不能被写成「未通过 / 0.0 分」。
 */

vi.mock('../../../api/modelEvals', () => ({
  modelEvalsApi: {
    list: vi.fn(),
    detail: vi.fn(),
    briefOptions: vi.fn(),
    modelOptions: vi.fn(),
    create: vi.fn(),
    score: vi.fn()
  }
}))

vi.mock('../../../api/recipes', () => ({
  recipesApi: {
    options: vi.fn()
  }
}))

/** 按 dataSource 逐行走 bodyCell 插槽的表壳：真 a-table 在这个环境里渲不出表体 */
const TABLE_STUB = {
  name: 'ATable',
  props: {
    dataSource: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] },
    emptyLine: { type: String, default: '' }
  },
  template: `
    <div class="table-stub">
      <div v-for="(record, rowIndex) in dataSource" :key="rowIndex" class="row">
        <template v-for="column in columns" :key="column.key">
          <slot v-if="$slots.bodyCell" name="bodyCell" :column="column" :record="record" />
        </template>
      </div>
    </div>`
}

const BUTTON_STUB = {
  name: 'AButton',
  props: ['type', 'size', 'loading', 'disabled', 'href', 'ghost', 'target', 'rel'],
  emits: ['click'],
  template: `<button class="a-button-stub" :disabled="disabled" @click="$emit('click')"><slot /></button>`
}

const PASS_THROUGH = (name: string) => ({
  name,
  props: ['title', 'message', 'description', 'type', 'label', 'size', 'loading', 'disabled', 'value', 'precision', 'suffix', 'spinning'],
  template: `<div class="${name}-stub"><span>{{ message }}{{ description }}</span><slot /><slot name="description" /></div>`
})

const STAT_STUB = {
  name: 'AStatisticStub',
  props: ['title', 'value', 'precision', 'suffix'],
  template: '<div class="a-statistic-stub">{{ title }}={{ value }}</div>'
}

const MODAL_STUB = {
  name: 'AModal',
  props: ['open', 'title', 'width', 'confirmLoading'],
  template: `<div v-if="open" class="modal-stub"><div class="modal-title">{{ title }}</div><slot /><slot name="footer" /></div>`
}

function cell(briefId: number, modelId: number, overrides: Partial<ModelEvalCellRow> = {}): ModelEvalCellRow {
  return {
    id: briefId * 100 + modelId,
    briefId,
    briefTitle: `需求单 ${briefId}`,
    briefIndustry: '餐饮',
    modelId,
    modelName: `模型${modelId}`,
    modelProvider: '测试供应商',
    structureScore: null,
    variableScore: null,
    copyScore: null,
    visualScore: null,
    performanceScore: null,
    complianceScore: null,
    pass: null,
    costTokens: null,
    latencyMs: null,
    note: null,
    averageScore: null,
    updatedAt: null,
    ...overrides
  }
}

function makeDetail(cells: ModelEvalCellRow[]): ModelEvalDetail {
  const scored = cells.filter(item => item.pass != null)
  const passed = scored.filter(item => item.pass === true)
  return {
    id: 7,
    batchKey: 'EV20261202100000ABCD',
    name: '2026-12 首轮对比',
    recipeKey: 'dental-clinic-v1',
    recipeName: '牙科诊所·信任型',
    briefCount: 10,
    modelCount: 3,
    scoredCount: scored.length,
    passedCount: passed.length,
    passRate: scored.length ? Math.round(passed.length * 1000 / scored.length) / 10 : null,
    note: '首轮对比',
    createdBy: 'tester',
    createdAt: '2026-12-02T10:00:00',
    briefs: Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      title: `需求单 ${index + 1}`,
      industry: '餐饮'
    })),
    models: [
      { id: 101, name: '模型甲', provider: '测试供应商', modelName: 'test-101' },
      { id: 102, name: '模型乙', provider: '测试供应商', modelName: 'test-102' },
      { id: 103, name: '模型丙', provider: '测试供应商', modelName: 'test-103' }
    ],
    cells
  }
}

function batchRow(): ModelEvalBatchRow {
  return {
    id: 7,
    batchKey: 'EV20261202100000ABCD',
    name: '2026-12 首轮对比',
    recipeKey: 'dental-clinic-v1',
    recipeName: '牙科诊所·信任型',
    briefCount: 10,
    modelCount: 3,
    scoredCount: 2,
    passedCount: 1,
    passRate: 50,
    note: '首轮对比',
    createdBy: 'tester',
    createdAt: '2026-12-02T10:00:00'
  }
}

/** 30 个空格，模型甲的前两格已评（一过一否），其余全部未评 */
function sampleCells(): ModelEvalCellRow[] {
  const cells: ModelEvalCellRow[] = []
  for (const modelId of [101, 102, 103]) {
    for (let briefId = 1; briefId <= 10; briefId++) {
      let overrides: Partial<ModelEvalCellRow> = {}
      if (modelId === 101 && briefId === 1) {
        overrides = { pass: true, averageScore: 4.2, structureScore: 5, variableScore: 4, copyScore: 4, visualScore: 4, performanceScore: 4, complianceScore: 4 }
      }
      if (modelId === 101 && briefId === 2) {
        overrides = { pass: false, averageScore: 3.5, structureScore: 3, variableScore: 4, copyScore: 4, visualScore: 3, performanceScore: 4, complianceScore: 3 }
      }
      cells.push(cell(briefId, modelId, overrides))
    }
  }
  return cells
}

async function mountView(detail: ModelEvalDetail | null, error?: Error) {
  // 清单行与详情保持同一份事实：否则「未评」用例会被清单里上一批的「未通过」串味
  const row = batchRow()
  if (detail) {
    row.scoredCount = detail.scoredCount
    row.passedCount = detail.passedCount
    row.passRate = detail.passRate
  }
  vi.mocked(modelEvalsApi.list).mockResolvedValue([row])
  if (error) {
    vi.mocked(modelEvalsApi.detail).mockRejectedValue(error)
  } else if (detail) {
    vi.mocked(modelEvalsApi.detail).mockResolvedValue(detail)
  }

  const wrapper = mount(ModelEvalView, {
    global: {
      stubs: {
        'a-table': TABLE_STUB,
        'a-row': PASS_THROUGH('ARow'),
        'a-col': PASS_THROUGH('ACol'),
        'a-card': PASS_THROUGH('ACard'),
        'a-statistic': STAT_STUB,
        'a-button': BUTTON_STUB,
        'a-alert': PASS_THROUGH('AAlert'),
        'a-tag': PASS_THROUGH('ATag'),
        'a-spin': PASS_THROUGH('ASpin'),
        'a-modal': MODAL_STUB,
        'a-form': PASS_THROUGH('AForm'),
        'a-form-item': PASS_THROUGH('AFormItem'),
        'a-select': PASS_THROUGH('ASelect'),
        'a-input': PASS_THROUGH('AInput'),
        'a-input-number': PASS_THROUGH('AInputNumber'),
        'a-textarea': PASS_THROUGH('ATextarea')
      }
    }
  })
  await flushPromises()
  return wrapper
}

async function openFirstBatch(wrapper: ReturnType<typeof mount>) {
  const openButton = wrapper.findAll('button.a-button-stub').find(button => button.text().includes('打开'))
  expect(openButton, '批次清单里没有「打开」按钮').toBeTruthy()
  await openButton!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  const auth = useAuthStore()
  auth.user = { username: 'tester', permissions: ['portal:recipe:read', 'portal:recipe:manage'], roles: [] } as any
})

describe('模型评测台', () => {
  it('读批次清单，打开后按 10 个需求单 × 3 个模型铺矩阵并显示汇总', async () => {
    const wrapper = await mountView(makeDetail(sampleCells()))
    expect(modelEvalsApi.list).toHaveBeenCalledTimes(1)
    await openFirstBatch(wrapper)
    expect(modelEvalsApi.detail).toHaveBeenCalledWith(7)

    const tables = wrapper.findAll('.table-stub')
    expect(tables).toHaveLength(2)
    const matrixRows = tables[1].findAll('.row')
    expect(matrixRows).toHaveLength(10)
    expect(matrixRows[0].text()).toContain('需求单 1')

    const firstRowCells = matrixRows[0].findAll('.model-eval__cell')
    expect(firstRowCells).toHaveLength(3)
    expect(firstRowCells[0].find('.model-eval__cell-state').text()).toBe('通过')
    expect(firstRowCells[0].find('.model-eval__cell-score').text()).toBe('4.2 分')
    expect(firstRowCells[1].find('.model-eval__cell-state').text()).toBe('未评')
    expect(firstRowCells[1].find('.model-eval__cell-score').text()).toBe('—')

    // 顶部 KPI：2/30 已评、1 过、50%、均分 (4.2+3.5)/2 = 3.85 → 3.9
    expect(wrapper.text()).toContain('已评格=2 / 30')
    expect(wrapper.text()).toContain('通过格=1')
    expect(wrapper.text()).toContain('通过率=50.0%')
    expect(wrapper.text()).toContain('已评均分=3.9 分')

    const summaryText = wrapper.find('.model-eval__summary').text().replace(/\s+/g, '')
    expect(summaryText).toContain('模型甲')
    expect(summaryText).toContain('已评2/10')
    expect(summaryText).toContain('通过1')
    expect(summaryText).toContain('通过率50.0%')
    expect(summaryText).toContain('均分3.9分')
    expect(summaryText).toContain('模型乙')
    expect(summaryText).toContain('已评0/10')
    expect(summaryText).toContain('均分—')
  })

  it('一格未评时显示未评 / —，不写成未通过 / 0.0 分', async () => {
    const wrapper = await mountView(makeDetail(sampleCells().map(item => cell(item.briefId, item.modelId))))
    await openFirstBatch(wrapper)

    expect(wrapper.text()).toContain('已评格=0 / 30')
    expect(wrapper.text()).toContain('通过率=—')
    expect(wrapper.text()).toContain('已评均分=—')

    const matrixRows = wrapper.findAll('.table-stub')[1].findAll('.row')
    expect(matrixRows[0].findAll('.model-eval__cell-state')[0].text()).toBe('未评')
    expect(matrixRows[0].findAll('.model-eval__cell-score')[0].text()).toBe('—')
    expect(wrapper.text()).not.toContain('未通过')
    expect(wrapper.text()).not.toContain('0.0 分')

    const summaryText = wrapper.find('.model-eval__summary').text().replace(/\s+/g, '')
    expect(summaryText).toContain('通过率—')
    expect(summaryText).toContain('均分—')
  })

  it('详情读失败时给错误提示，不留一张看起来像「全未评」的空矩阵', async () => {
    const wrapper = await mountView(null, new Error('没有配方读权限'))
    await openFirstBatch(wrapper)

    expect(wrapper.text()).toContain('没有配方读权限')
    // 详情没读到时矩阵不渲染：不能把一次失败画成 30 格「未评」
    expect(wrapper.findAll('.table-stub')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('评分矩阵')
  })
})
