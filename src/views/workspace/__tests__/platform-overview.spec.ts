import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import PlatformOverview from '../PlatformOverview.vue'
import { platformOverviewApi } from '../../../api/platformOverview'

/**
 * 平台总览这一屏的四条契约：
 * 1. **合计口径**：数字带是跨客户合计，AI 成本没配价时不许念成 0 元；
 * 2. **一家一行**：矩阵每客户一行，异常客户有左侧标记，能切「仅异常」；
 * 3. **点行切客户**：点一行只做 switchTenant，随后由父级换租户视角；
 * 4. **空态可走**：没有客户时给「新建第一家」，不是一张空表。
 */

const authState = reactive({
  isSuperAdmin: true,
  selectedTenantId: null as number | null,
  switchTenant: vi.fn(),
})

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => authState,
}))

const routerPush = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush }),
}))

vi.mock('../../../utils/errorLog', () => ({
  logError: vi.fn(),
}))

vi.mock('../../../api/http', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  describeHttpError: (e: unknown) => String(e),
}))

vi.mock('../../../api/platformOverview', () => ({
  platformOverviewApi: { get: vi.fn() },
}))

const DATA = {
  windowDays: 7,
  metrics: {
    activeTenants: 3,
    newTenantsThisMonth: 1,
    onlineSites: 5,
    onlineRatio: 0.625,
    outputArticles: 12,
    outputPublished: 8,
    aiCost: 3.5,
    aiUnpricedCalls: 0,
  },
  tenants: [
    {
      tenantId: 1, tenantCode: 't1', tenantName: '云栖科技', siteCount: 3, pageViews: 1280,
      pendingReviews: 2, status: 'normal', alerts: [],
    },
    {
      tenantId: 2, tenantCode: 't2', tenantName: '南山文旅', siteCount: 2, pageViews: 96,
      pendingReviews: 4, status: 'attention', alerts: ['页面巡检不通过', '欠费/额度不足'],
    },
    {
      tenantId: 3, tenantCode: 't3', tenantName: '海角制造', siteCount: 1, pageViews: 30,
      pendingReviews: 0, status: 'normal', alerts: [],
    },
  ],
  todos: [
    { key: 'briefs', label: '待审建站提案', count: 2, route: 'workspace-portal-briefs' },
    { key: 'validation', label: '页面巡检不通过', count: 1, route: 'workspace-portal-health' },
    { key: 'citation', label: '引用探测异常', count: 0, route: 'workspace-portal-citation-probes' },
    { key: 'wallet', label: '欠费/额度不足', count: 1, route: 'workspace-billing-wallet' },
    { key: 'ai', label: '模型调用失败', count: 0, route: 'workspace-ai-usage' },
  ],
  pipeline: [
    { key: 'brief', label: '需求单', count: 3, route: 'workspace-portal-briefs' },
    { key: 'spec', label: '说明书', count: 4, route: 'workspace-portal-briefs' },
    { key: 'proposal', label: '方案', count: 1, route: 'workspace-portal-proposal-overview' },
    { key: 'candidate', label: '候选', count: 2, route: 'workspace-portal-brief-candidates' },
    { key: 'promoted', label: '转正', count: 5, route: 'workspace-sites' },
  ],
  recentAudits: [
    { id: '99', time: '11-22 09:30', username: 'admin', tenantName: '云栖科技', action: 'POST /api/admin/site-briefs', result: '成功' },
    { id: '98', time: '11-22 09:20', username: 'ops', tenantName: '', action: 'POST /api/admin/wallets/recharge', result: '失败' },
  ],
  aiFailures: 0,
}

function mountOverview() {
  return mount(PlatformOverview, {
    global: {
      stubs: {
        'a-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
        'a-radio-group': { template: '<div><slot /></div>' },
        'a-radio-button': { template: '<span><slot /></span>' },
      },
    },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  ;(platformOverviewApi.get as ReturnType<typeof vi.fn>).mockResolvedValue(DATA)
})

describe('平台总览', () => {
  it('数字带四格、五类待办、五段流水线与审计流都出', async () => {
    const wrapper = mountOverview()
    await flushPromises()

    expect(wrapper.text()).toContain('平台口径：全部客户合计，不与单客户相加')
    expect(wrapper.findAll('.po-kpi')).toHaveLength(4)
    expect(wrapper.text()).toContain('在用客户')
    expect(wrapper.text()).toContain('在线站点')
    expect(wrapper.text()).toContain('近 7 天内容产出')
    expect(wrapper.text()).toContain('近 7 天 AI 成本')
    expect(wrapper.text()).toContain('¥3.50')

    expect(wrapper.findAll('.po-todo')).toHaveLength(5)
    expect(wrapper.findAll('.po-stage')).toHaveLength(5)
    expect(wrapper.findAll('.po-domain')).toHaveLength(6)
    expect(wrapper.findAll('.po-audit-row')).toHaveLength(2)
    expect(platformOverviewApi.get).toHaveBeenCalledWith(7)
  })

  it('矩阵一家一行，异常客户带标记；切「仅异常」只剩异常行', async () => {
    const wrapper = mountOverview()
    await flushPromises()

    expect(wrapper.findAll('.po-row')).toHaveLength(3)
    expect(wrapper.find('.po-row--attention').text()).toContain('南山文旅')
    expect(wrapper.text()).toContain('仅异常 1')

    ;(wrapper.vm as any).filter = 'abnormal'
    await flushPromises()

    expect(wrapper.findAll('.po-row')).toHaveLength(1)
    expect(wrapper.find('.po-row').text()).toContain('南山文旅')
  })

  it('点客户行只切租户，不在这里改当前页', async () => {
    const wrapper = mountOverview()
    await flushPromises()

    await wrapper.findAll('.po-row')[1].trigger('click')

    expect(authState.switchTenant).toHaveBeenCalledWith(2, 't2')
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('空客户给「新建第一家」，不是一张空表', async () => {
    ;(platformOverviewApi.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...DATA,
      metrics: { ...DATA.metrics, activeTenants: 0 },
      tenants: [],
      todos: [],
      pipeline: [],
      recentAudits: [],
    })
    const wrapper = mountOverview()
    await flushPromises()

    expect(wrapper.text()).toContain('还没有客户')
    await wrapper.find('.po-empty a').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ name: 'workspace-tenant' })
  })

  it('没配价时 AI 成本显示「未配价」，不显示 ¥0.00', async () => {
    ;(platformOverviewApi.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...DATA,
      metrics: { ...DATA.metrics, aiCost: null, aiUnpricedCalls: 5 },
    })
    const wrapper = mountOverview()
    await flushPromises()

    expect(wrapper.find('.po-kpi--cost').text()).toContain('未配价')
    expect(wrapper.find('.po-kpi--cost').text()).not.toContain('¥0.00')
  })

  it('切窗口会按新天数重取；读取失败给重试', async () => {
    const wrapper = mountOverview()
    await flushPromises()

    ;(wrapper.vm as any).days = 30
    await flushPromises()
    expect(platformOverviewApi.get).toHaveBeenLastCalledWith(30)

    ;(platformOverviewApi.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('502'))
    ;(wrapper.vm as any).days = 180
    await flushPromises()
    expect(wrapper.text()).toContain('读取失败')
  })
})
