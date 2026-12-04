import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import RecipeQualityView from '../RecipeQualityView.vue'
import { recipesApi, type RecipeQualityRow } from '../../../api/recipes'

/**
 * 配方质量看板（SPEC-T b4）的最小前端用例。
 *
 * 钉三件事：
 * 1. 指标来自 GET /recipes/quality，页面自己不再拿使用记录二次推算；
 * 2. 表行把通过/未通过、返工、死链、抽检样本数按接口原值摆出来；
 * 3. 样本不足的 null 显示「—」，不被写成 0——0 分与没抽检必须能分开看。
 */

vi.mock('../../../api/recipes', () => ({
  recipesApi: {
    quality: vi.fn()
  }
}))

/** 按 dataSource 逐行走 bodyCell 插槽的表壳：真 a-table 在这个环境里渲不出表体 */
const TABLE_STUB = {
  name: 'ATable',
  props: { dataSource: { type: Array, default: () => [] }, columns: { type: Array, default: () => [] } },
  template: `
    <div class="table-stub">
      <div v-for="(record, rowIndex) in dataSource" :key="rowIndex" class="row">
        <template v-for="column in columns" :key="column.key">
          <slot v-if="$slots.bodyCell" name="bodyCell" :column="column" :record="record" />
        </template>
      </div>
    </div>`
}

const PASS_THROUGH = (name: string) => ({
  name,
  props: ['title', 'message', 'description', 'type', 'label', 'size', 'loading', 'disabled', 'href', 'target', 'rel', 'value', 'precision', 'suffix'],
  template: `<div class="${name}-stub"><span>{{ message }}{{ description }}</span><slot /><slot name="description" /></div>`
})

const STAT_STUB = {
  name: 'AStatisticStub',
  props: ['title', 'value', 'precision', 'suffix'],
  template: '<div class="a-statistic-stub">{{ title }}={{ value }}</div>'
}

function qualityRow(overrides: Partial<RecipeQualityRow> = {}): RecipeQualityRow {
  return {
    recipeKey: 'dental-clinic-v1',
    name: '牙科诊所·信任型',
    status: 'published',
    generatedCount: 4,
    passedCount: 3,
    failedCount: 1,
    passRate: 75,
    autoRevisionRounds: 1.5,
    manualRevisionRounds: 0,
    deadLinks: 2,
    ratingCount: 2,
    avgRating: 4.5,
    lastUsedAt: '2026-11-30T10:00:00',
    ...overrides
  }
}

async function mountView(rows: RecipeQualityRow[], error?: Error) {
  if (error) {
    vi.mocked(recipesApi.quality).mockRejectedValue(error)
  } else {
    vi.mocked(recipesApi.quality).mockResolvedValue(rows)
  }
  const wrapper = mount(RecipeQualityView, {
    global: {
      stubs: {
        'a-table': TABLE_STUB,
        'a-row': PASS_THROUGH('ARow'),
        'a-col': PASS_THROUGH('ACol'),
        'a-card': PASS_THROUGH('ACard'),
        'a-statistic': STAT_STUB,
        'a-button': PASS_THROUGH('AButton'),
        'a-alert': PASS_THROUGH('AAlert'),
        'a-tag': PASS_THROUGH('ATag')
      }
    }
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('配方质量看板', () => {
  it('读 quality 接口，表行摆出通过/未通过、死链与抽检样本', async () => {
    const wrapper = await mountView([qualityRow()])
    expect(recipesApi.quality).toHaveBeenCalledTimes(1)

    const rows = wrapper.findAll('.table-stub .row')
    expect(rows).toHaveLength(1)
    const row = rows[0].element
    expect(row, '看板里没有行').toBeTruthy()
    expect(row.textContent || '').toContain('牙科诊所·信任型')
    expect(row.textContent || '').toContain('dental-clinic-v1')
    expect(row.textContent || '').toContain('已发布')
    expect(row.textContent || '').toContain('75.0%')
    expect(row.textContent || '').toContain('通过 3 / 未通过 1')
    expect(row.textContent || '').toContain('1.5 轮')
    expect(row.textContent || '').toContain('0.0 轮')
    expect(row.textContent || '').toContain('4.5 分')
    expect(row.textContent || '').toContain('抽检 2 份')
    expect(row.textContent || '').toContain('2026-11-30 10:00')
  })

  it('顶部 KPI 按样本合并计算：通过率不按行再平均，抽检分按样本加权', async () => {
    const wrapper = await mountView([
      qualityRow(),
      qualityRow({
        recipeKey: 'legal-firm-v1',
        name: '律所·专业型',
        generatedCount: 2,
        passedCount: 2,
        failedCount: 0,
        passRate: 100,
        autoRevisionRounds: 0.5,
        manualRevisionRounds: null,
        deadLinks: 0,
        ratingCount: 1,
        avgRating: 3
      })
    ])
    // 通过率 = (3+2)/(3+1+2+0) = 83.3%，不是 (75+100)/2
    expect(wrapper.text()).toContain('整体一次通过率=83.3%')
    expect(wrapper.text()).toContain('平均自动返工（按配方简单平均）=1.0 轮')
    // 只有第一行有人工返工样本：0 轮是真实值，不是 null
    expect(wrapper.text()).toContain('平均人工返工（按配方简单平均）=0.0 轮')
    expect(wrapper.text()).toContain('当前死链合计=2')
    expect(wrapper.text()).toContain('人工抽检均分（按样本加权）=4.0 分')
    expect(wrapper.text()).toContain('生成总数（次）=6')
  })

  it('样本不足的 null 一律显示 —，不当 0', async () => {
    const wrapper = await mountView([
      qualityRow({
        passedCount: 0,
        failedCount: 0,
        passRate: null,
        autoRevisionRounds: null,
        manualRevisionRounds: null,
        ratingCount: 0,
        avgRating: null
      })
    ])
    const rows = wrapper.findAll('.table-stub .row')
    expect(rows).toHaveLength(1)
    const row = rows[0].element
    expect(row.textContent || '').not.toContain('通过 0 / 未通过 0')
    expect(wrapper.text()).toContain('整体一次通过率=—')
    expect(wrapper.text()).toContain('平均自动返工（按配方简单平均）=—')
    expect(wrapper.text()).toContain('人工抽检均分（按样本加权）=—')
    const rowText = (row.textContent || '').replace(/\s+/g, '')
    expect(rowText).toContain('—')
    expect(rowText).not.toContain('0.0轮')
    expect(rowText).not.toContain('抽检0份')
  })

  it('读失败时给错误提示，不留一张空表', async () => {
    const wrapper = await mountView([], new Error('没有配方读权限'))
    expect(wrapper.text()).toContain('没有配方读权限')
  })
})
