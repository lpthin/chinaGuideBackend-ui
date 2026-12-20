import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Button, Tag, message } from 'ant-design-vue'
import ReviewPanel from '../ReviewPanel.vue'
import { reviewApi } from '../../../api'
import { vocabularyApi } from '../../../api/siteBriefs'

/**
 * 审核阶段「发布前体检」：发布口会拦下的缺项在审核时就露出，
 * 给出修改建议与 AI 修改 / 手动修改入口，未达标时不能直接通过审核。
 */

vi.hoisted(() => {
  ;(globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

const routerPush = vi.hoisted(() => vi.fn())

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    Modal: { confirm: vi.fn() },
  }
})

vi.mock('../../../api', () => ({
  reviewApi: {
    pendingList: vi.fn(),
    getReviewStats: vi.fn(),
    preReview: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    batchApprove: vi.fn(),
    batchReject: vi.fn(),
    preflight: vi.fn(),
    aiFix: vi.fn(),
  },
}))

// 审核弹窗会拉栏目页；这一支与体检无关，直接给空列表免得真发请求
vi.mock('../../../api/portalPages', () => ({
  portalPagesApi: { list: vi.fn().mockResolvedValue([]) },
}))

vi.mock('../../../api/siteBriefs', async importOriginal => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    vocabularyApi: { adminVocabulary: vi.fn(), portalVocabulary: vi.fn() },
  }
})

vi.mock('vue-router', async importOriginal => {
  const actual = await importOriginal<Record<string, any>>()
  return { ...actual, useRouter: () => ({ push: routerPush }) }
})

const store = vi.hoisted(() => ({ current: null as any }))
vi.mock('../../../stores/auth', async () => {
  const { reactive } = await import('vue')
  const viewStore = reactive({
    selectedTenantId: 1 as number | null,
    tenantId: 1,
    user: { id: 1, tenantId: 1 },
    isSuperAdmin: true,
    hasPermission: () => true,
  })
  store.current = viewStore
  return { useAuthStore: () => viewStore }
})

vi.mock('echarts', () => ({
  getInstanceByDom: () => null,
  init: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
}))

const PASS_THROUGH = (name: string, tag = 'div') => ({
  name,
  template: `<${tag} class="${name.toLowerCase()}-stub"><slot /><slot name="overlay" /></${tag}>`,
})

const MODAL_STUB = {
  name: 'AModal',
  template: '<div class="modal-stub"><slot /><slot name="footer" /></div>',
}

const ALERT_STUB = {
  name: 'AAlert',
  props: ['message', 'description', 'type'],
  template: '<div class="alert-stub"><span class="alert-message">{{ message }}</span><slot name="description" /><slot /></div>',
}

const SELECT_STUB = {
  name: 'ASelect',
  props: ['value', 'options'],
  emits: ['update:value', 'change'],
  template: '<select class="select-stub"></select>',
}

function row(id: number, extra: Record<string, any> = {}) {
  return {
    id,
    articleId: id,
    title: `待审文章${id}`,
    status: 'pending_review',
    priority: 60,
    reviewer: '审核人甲',
    wordCount: 800,
    sourceLocale: 'zh-CN',
    createdAt: '2026-10-27T09:00:00',
    relevanceVerdict: 'relevant',
    relevanceScore: 90,
    relevanceReason: '与站点业务相关',
    ...extra,
  }
}

const PENDING_ITEM = {
  code: 'FAQ_JSON_TOO_FEW',
  message: 'FAQ 结构化数据少于 3 条（当前 0 条）',
  suggestion: '点「AI 修改」补齐 FAQ 问答并写入结构化数据，或到文章编辑页「GEO & SEO 设置 → FAQ 问答结构化数据」手动填写。',
  target: 'faq',
  aiFixable: true,
}

let mounted: any = null

async function mountPanel(records: any[]) {
  mounted?.unmount()
  vi.mocked(reviewApi.pendingList).mockResolvedValue({
    records,
    total: records.length,
    page: 1,
    size: 20,
    pages: records.length ? 1 : 0,
  } as any)
  vi.mocked(reviewApi.getReviewStats).mockResolvedValue({
    pendingCount: records.length,
    approvedCount: 0,
    rejectedCount: 0,
    rejectDistribution: [],
  } as any)
  const wrapper = mount(ReviewPanel, {
    global: {
      stubs: {
        'a-spin': PASS_THROUGH('ASpin'),
        'a-row': PASS_THROUGH('ARow'),
        'a-col': PASS_THROUGH('ACol'),
        'a-space': PASS_THROUGH('ASpace'),
        'a-tooltip': PASS_THROUGH('ATooltip'),
        'a-checkbox': PASS_THROUGH('ACheckbox'),
        'a-tag': Tag,
        'a-button': Button,
        'a-modal': MODAL_STUB,
        'a-alert': ALERT_STUB,
        'a-select': SELECT_STUB,
        'a-textarea': { name: 'ATextarea', template: '<textarea class="textarea-stub"></textarea>' },
        'a-progress': { name: 'AProgress', template: '<div class="progress-stub"></div>' },
        'a-empty': PASS_THROUGH('AEmpty'),
        'a-pagination': PASS_THROUGH('APagination'),
        'a-input-search': { name: 'AInputSearch', template: '<input class="search-stub" />' },
      },
    },
  })
  await flushPromises()
  mounted = wrapper
  return wrapper
}

beforeEach(() => {
  store.current.selectedTenantId = 1
  routerPush.mockReset()
  vi.mocked(reviewApi.pendingList).mockReset()
  vi.mocked(reviewApi.getReviewStats).mockReset()
  vi.mocked(reviewApi.preflight).mockReset()
  vi.mocked(reviewApi.aiFix).mockReset()
  vi.mocked(reviewApi.approve).mockReset()
  vi.mocked(vocabularyApi.portalVocabulary).mockReset()
  vi.mocked(vocabularyApi.portalVocabulary).mockResolvedValue({ questions: [], siteProfile: [] } as any)
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
})

describe('审核阶段发布前体检', () => {
  it('列表上提前标出待补齐项数', async () => {
    const wrapper = await mountPanel([
      row(1, { readiness: { ready: false, missingCount: 2, messages: ['未挂栏目', 'FAQ 不足'] } } as any),
      row(2, { readiness: { ready: true, missingCount: 0, messages: [] } } as any),
    ])

    const rows = wrapper.findAll('.article-card-item')
    expect(rows[0].text()).toContain('发布前待补齐 2 项')
    expect(rows[1].text()).not.toContain('发布前待补齐')
  })

  it('打开审核弹窗即体检，展示缺项与修改建议，并拦住直接通过', async () => {
    vi.mocked(reviewApi.preflight).mockResolvedValue({
      ready: false,
      missingCount: 1,
      items: [PENDING_ITEM],
    } as any)
    const wrapper = await mountPanel([row(1)])

    await wrapper.find('.col-action button').trigger('click')
    await flushPromises()

    expect(reviewApi.preflight).toHaveBeenCalledWith(1, 1)
    const card = wrapper.find('.readiness-card')
    expect(card.text()).toContain('待补齐 1 项')
    expect(card.text()).toContain(PENDING_ITEM.message)
    expect(card.text()).toContain(PENDING_ITEM.suggestion)
    expect(card.text()).toContain('AI 修改')
    expect(card.text()).toContain('手动修改')
    expect(wrapper.find('.pass-btn').attributes('disabled')).toBeDefined()

    // 手动修改：带缺项落点跳到文章编辑页
    const manualBtn = card.findAll('button').find(btn => btn.text().includes('手动修改'))!
    await manualBtn.trigger('click')
    expect(routerPush).toHaveBeenCalledWith({
      name: 'workspace-article-edit',
      params: { id: 1 },
      query: { focus: 'faq' },
    })
  })

  it('点「AI 修改」只修该项，补齐后体检变为达标、通过按钮放开', async () => {
    vi.mocked(reviewApi.preflight).mockResolvedValue({
      ready: false,
      missingCount: 1,
      items: [PENDING_ITEM],
    } as any)
    vi.mocked(reviewApi.aiFix).mockResolvedValue({
      applied: [{ code: PENDING_ITEM.code, message: PENDING_ITEM.message }],
      failed: [],
      title: '待审文章1',
      contentMd: '# 正文\n\n补齐后的内容',
      faqJson: '{"@type":"FAQPage","mainEntity":[]}',
      readiness: { ready: true, missingCount: 0, items: [] },
    } as any)
    const wrapper = await mountPanel([row(1)])

    await wrapper.find('.col-action button').trigger('click')
    await flushPromises()

    const aiBtn = wrapper.find('.readiness-card').findAll('button').find(btn => btn.text().includes('AI 修改'))!
    await aiBtn.trigger('click')
    await flushPromises()

    expect(reviewApi.aiFix).toHaveBeenCalledWith(1, ['FAQ_JSON_TOO_FEW'], 1)
    expect(message.success).toHaveBeenCalledWith('AI 已补齐 1 项')
    expect(wrapper.find('.readiness-card').text()).toContain('已达标')
    expect(wrapper.find('.pass-btn').attributes('disabled')).toBeUndefined()
  })
})
