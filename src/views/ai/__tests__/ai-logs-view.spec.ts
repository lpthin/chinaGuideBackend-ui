import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import AiLogsView from '../AiLogsView.vue'
import { adminApi } from '../../../api/workspace'

/**
 * GEN-18 / Q7：AI 调用日志只读页。
 *
 * 钉三件：
 * 1. 首屏按空筛选读列表与汇总，三格汇总（调用数 / 失败率 / 平均耗时）读的是后端那份；
 * 2. 时间/模型/状态筛选一起带进列表与汇总，结束日期按「次日 00:00」开区间，不丢最后一天；
 * 3. 汇总读失败摆「—」，不把 0 冒充成「没调过」。
 */

vi.mock('../../../api/workspace', () => ({
  adminApi: {
    ai: {
      getLogs: vi.fn(),
      getStats: vi.fn()
    }
  }
}))

// W-11：质量度量与调用日志一起读；这一条用例只判调用日志三格，质量三格给一份固定回值
vi.mock('../../../api/qualityMetrics', () => ({
  qualityMetricsApi: {
    stats: vi.fn().mockResolvedValue({
      candidates: { total: 0, succeeded: 0, failed: 0, running: 0, successRate: null },
      briefs: { total: 0, byStatus: {}, deliveryRate: null },
      publishReview: { total: 0, pass: 0, block: 0, error: 0, blockRate: null, rules: [] }
    })
  }
}))

const TABLE_STUB = {
  name: 'ATable',
  props: {
    dataSource: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    pagination: { type: Object, default: () => ({}) }
  },
  emits: ['change'],
  setup(props: any, { slots, emit }: any) {
    return () => {
      const rows = props.dataSource as any[]
      return h('div', { class: 'table-stub' }, [
        h('button', { class: 'go-page', onClick: () => emit('change', { current: 2, pageSize: 20 }) }, '到第 2 页'),
        rows.length === 0
          ? h('div', { class: 'empty' }, slots.emptyText ? slots.emptyText({}) : '暂无数据')
          : rows.map((record: any) =>
              h(
                'div',
                { class: 'row', 'data-row': record.id },
                (props.columns as any[]).map((column: any) =>
                  h(
                    'span',
                    { class: ['cell', `cell-${column.key}`] },
                    slots.bodyCell ? slots.bodyCell({ column, record }) : String(record[column.dataIndex] ?? '')
                  )
                )
              )
            )
      ])
    }
  }
}

const PASS_THROUGH = (name: string) => ({
  name,
  template: `<div class="${name}-stub"><slot /></div>`
})

const ROW = {
  id: 7001,
  tenantId: 3,
  model: 'deepseek-chat',
  purpose: 'article_generate',
  success: false,
  status: 'FAILED',
  callDurationMs: 2310,
  tokenEstimate: 512,
  errorMessage: '模型返回超时',
  createdAt: '2026-12-09T10:20:30'
}

async function mountView(rows: any[] = [ROW], statsFail?: Error) {
  vi.mocked(adminApi.ai.getLogs).mockResolvedValue({ records: rows, total: rows.length, current: 1, size: 20 } as any)
  if (statsFail) {
    vi.mocked(adminApi.ai.getStats).mockRejectedValue(statsFail)
  } else {
    vi.mocked(adminApi.ai.getStats).mockResolvedValue({
      totalCalls: 128,
      todayCalls: 9,
      successCalls: 120,
      successRate: '93.8%',
      failureRate: '6.3%',
      avgDurationMs: 1840
    } as any)
  }

  const wrapper = mount(AiLogsView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-table': TABLE_STUB,
        'a-row': PASS_THROUGH('ARow'),
        'a-col': PASS_THROUGH('ACol'),
        'a-statistic': {
          name: 'AStatistic',
          props: ['title', 'value', 'suffix'],
          template: '<div class="stat-stub">{{ title }}:{{ value }}{{ suffix || "" }}</div>'
        },
        'a-range-picker': {
          name: 'ARangePicker',
          props: ['value'],
          emits: ['update:value'],
          setup(_props: any, { emit }: any) {
            return () => h('button', {
              class: 'pick-range',
              onClick: () => emit('update:value', ['2026-12-01', '2026-12-02'])
            }, '选时间')
          }
        },
        'a-input': {
          name: 'AInput',
          props: ['value'],
          emits: ['update:value'],
          setup(props: any, { emit }: any) {
            return () => h('input', {
              class: 'model-input',
              value: props.value,
              onInput: (event: any) => emit('update:value', event.target.value)
            })
          }
        },
        'a-select': {
          name: 'ASelect',
          props: ['value'],
          emits: ['update:value'],
          setup(props: any, { emit, slots }: any) {
            return () => h('select', {
              class: 'status-select',
              value: props.value ?? '',
              onChange: (event: any) => emit('update:value', event.target.value || undefined)
            }, slots.default ? slots.default() : [])
          }
        },
        'a-select-option': {
          name: 'ASelectOption',
          props: ['value'],
          template: '<option :value="value"><slot /></option>'
        },
        'a-button': {
          name: 'AButton',
          emits: ['click'],
          setup(_props: any, { emit, slots }: any) {
            return () => h('button', { class: 'btn', onClick: () => emit('click') }, slots.default ? slots.default() : [])
          }
        },
        'a-tag': { name: 'ATag', props: ['color'], template: '<span class="tag-stub"><slot /></span>' },
        'a-tooltip': PASS_THROUGH('ATooltip')
      }
    }
  })
  await flushPromises()
  return wrapper
}

const statsText = (wrapper: any, title: string) =>
  wrapper.findAll('.stat-stub').map((node: any) => node.text()).find((text: string) => text.startsWith(title)) || ''

describe('AiLogsView 只读调用日志', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('首屏读列表与汇总：三格汇总按后端那份摆出来', async () => {
    const wrapper = await mountView()

    expect(vi.mocked(adminApi.ai.getLogs)).toHaveBeenCalledWith({ page: 1, size: 20 })
    expect(statsText(wrapper, '调用数')).toBe('调用数:128')
    expect(statsText(wrapper, '失败率')).toContain('6.3%')
    expect(statsText(wrapper, '平均耗时')).toContain('1840ms')
  })

  it('行按只读口径渲染：失败状态、用途中文名、耗时与错误信息', async () => {
    const wrapper = await mountView()

    const row = wrapper.find('[data-row="7001"]')
    expect(row.find('.cell-success').text()).toBe('失败')
    expect(row.find('.cell-purpose').text()).toBe('文章生成')
    expect(row.find('.cell-callDurationMs').text()).toBe('2310 ms')
    expect(row.find('.cell-errorMessage').text()).toBe('模型返回超时')
  })

  it('时间/模型/状态一起带进列表与汇总，结束日期按次日 00:00 开区间', async () => {
    const wrapper = await mountView()

    await wrapper.find('.pick-range').trigger('click')
    await wrapper.find('.model-input').setValue('deepseek-chat')
    await wrapper.find('.status-select').setValue('failed')
    await flushPromises()

    const buttons = wrapper.findAll('.btn')
    await buttons[0].trigger('click')
    await flushPromises()

    const expected = {
      page: 1,
      size: 20,
      model: 'deepseek-chat',
      status: 'failed',
      startTime: '2026-12-01T00:00:00',
      endTime: '2026-12-03T00:00:00'
    }
    expect(vi.mocked(adminApi.ai.getLogs)).toHaveBeenLastCalledWith(expected)
    expect(vi.mocked(adminApi.ai.getStats)).toHaveBeenLastCalledWith({
      model: 'deepseek-chat',
      status: 'failed',
      startTime: '2026-12-01T00:00:00',
      endTime: '2026-12-03T00:00:00'
    })
  })

  it('翻页按新的页码重读，不改筛选', async () => {
    const wrapper = await mountView()

    await wrapper.find('.go-page').trigger('click')
    await flushPromises()

    expect(vi.mocked(adminApi.ai.getLogs)).toHaveBeenLastCalledWith({ page: 2, size: 20 })
  })

  it('汇总读失败摆「—」，不把 0 冒充成「没调过」', async () => {
    const wrapper = await mountView([ROW], new Error('网络断了'))

    expect(statsText(wrapper, '调用数')).toBe('调用数:—')
    expect(statsText(wrapper, '失败率')).toBe('失败率:—')
    expect(statsText(wrapper, '平均耗时')).toContain('—')
    expect(wrapper.html()).toContain('上面三格这一发读失败')
    // 列表这一发是成功的，行照常摆出来
    expect(wrapper.find('[data-row="7001"]').exists()).toBe(true)
  })
})
