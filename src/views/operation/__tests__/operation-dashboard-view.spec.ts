import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import OperationDashboardView from '../OperationDashboardView.vue'
import { operationApi } from '../../../api/operation'

/**
 * 内容经营面板（原「运营总览」并入访问统计页后的「内容经营」tab）。
 *
 * 流量类指标（浏览量、按天趋势）已归「流量分析」，这里只钉内容与用户指标：
 * 1. 超管按选定客户取数、租户按自己那一家取数，没选定客户不发请求且摆「—」；
 * 2. 「客户案例」读后端那一格，不再是界面写死的 0；
 * 3. 读不到这一家与真没数据分开念，读不到时不再去问栏目分布；
 * 4. 饼图按这一家的栏目真比例画，不是模板写死的固定角度；
 * 5. 不再发浏览趋势请求（避免与流量分析重复、口径打架）。
 */

vi.mock('../../../api/operation', () => ({
  operationApi: {
    getDashboard: vi.fn(),
    getTrafficTrend: vi.fn(),
    getCategoryDistribution: vi.fn()
  }
}))

const authMock: Record<string, any> = {
  isSuperAdmin: true,
  selectedTenantId: 15 as number | null,
  selectedTenantCode: 'demo' as string | null,
  user: { tenantId: 15 as number | null }
}

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => authMock
}))

const PASS_THROUGH = (name: string) => ({
  name,
  props: ['gutter', 'span', 'bordered'],
  template: `<div class="${name}-stub"><slot /></div>`
})

const CARD_STUB = {
  name: 'ACard',
  props: ['title', 'bordered'],
  template: `<div class="card-stub"><slot name="title" /><slot name="extra" /><slot /></div>`
}

const EMPTY_STUB = {
  name: 'AEmpty',
  props: ['description', 'image'],
  template: `<div class="empty-stub">{{ description }}</div>`
}

const ALERT_STUB = {
  name: 'AAlert',
  props: ['message', 'description', 'type', 'showIcon'],
  template: `<div class="alert-stub"><span class="alert-msg">{{ message }}</span></div>`
}

function mountView() {
  return mount(OperationDashboardView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-spin': PASS_THROUGH('ASpin'),
        'a-row': PASS_THROUGH('ARow'),
        'a-col': PASS_THROUGH('ACol'),
        'a-card': CARD_STUB,
        'a-empty': EMPTY_STUB,
        'a-alert': ALERT_STUB
      }
    }
  })
}

function dashboardOf(overrides: Record<string, any> = {}) {
  return {
    today: { views: 12, articles: 2, activeUsers: 3 },
    weeklyTrend: [],
    keyMetrics: {
      totalArticles: 41,
      totalViews: 1234,
      totalComments: 5,
      totalLikes: 6,
      totalUsers: 7,
      totalCases: 9
    },
    ...overrides
  }
}

function mockAllOk() {
  vi.mocked(operationApi.getDashboard).mockResolvedValue(dashboardOf() as any)
  vi.mocked(operationApi.getTrafficTrend).mockResolvedValue([] as any)
  vi.mocked(operationApi.getCategoryDistribution).mockResolvedValue([] as any)
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.isSuperAdmin = true
  authMock.selectedTenantId = 15
  authMock.selectedTenantCode = 'demo'
  authMock.user = { tenantId: 15 }
  mockAllOk()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('这一屏的数属于谁', () => {
  it('超管选定了客户：按那一家取数，屏上写明看的是谁，不再重复问浏览趋势', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(vi.mocked(operationApi.getDashboard)).toHaveBeenCalledWith(15)
    expect(vi.mocked(operationApi.getTrafficTrend)).not.toHaveBeenCalled()
    expect(vi.mocked(operationApi.getCategoryDistribution)).toHaveBeenCalledWith(15)
    expect(wrapper.find('.alert-msg').text()).toContain('客户「demo」（编号 #15）')
  })

  it('租户管理员没有「选中态」也按自己那一家取数，不再永远 0', async () => {
    authMock.isSuperAdmin = false
    authMock.selectedTenantId = null
    authMock.selectedTenantCode = null
    authMock.user = { tenantId: 558 }

    const wrapper = mountView()
    await flushPromises()

    expect(vi.mocked(operationApi.getDashboard)).toHaveBeenCalledWith(558)
    expect(vi.mocked(operationApi.getCategoryDistribution)).toHaveBeenCalledWith(558)
    expect(wrapper.find('.alert-msg').text()).toContain('你所在客户（编号 #558）')
    expect(wrapper.findAll('.stat-value').map(node => node.text())).toEqual(['41', '9', '3'])
  })

  it('超管还没选定客户：一句话说清，一发请求都不发，三张卡不摆 0 摆「—」', async () => {
    authMock.selectedTenantId = null
    authMock.selectedTenantCode = null

    const wrapper = mountView()
    await flushPromises()

    expect(vi.mocked(operationApi.getDashboard)).not.toHaveBeenCalled()
    expect(vi.mocked(operationApi.getCategoryDistribution)).not.toHaveBeenCalled()
    expect(wrapper.find('.alert-msg').text()).toContain('没有选定客户')
    expect(wrapper.findAll('.stat-value').map(node => node.text())).toEqual(['—', '—', '—'])
  })
})

describe('读不到这一家 ≠ 这一家没有数据', () => {
  it('后端说这一家读不到：三张卡摆「—」，原样念后端那句成因，也不再去问栏目分布', async () => {
    vi.mocked(operationApi.getDashboard).mockResolvedValue(
      dashboardOf({
        tenantUnreadable: true,
        emptyReason: 'NOT_VISIBLE',
        emptyLine: '这一档读不到（选中的那个身份在这张表里没有行），所以这里不能说「没有」。'
      }) as any
    )

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.stat-value').map(node => node.text())).toEqual(['—', '—', '—'])
    const alerts = wrapper.findAll('.alert-msg').map(node => node.text()).join(' | ')
    expect(alerts).toContain('这一档读不到')
    expect(vi.mocked(operationApi.getCategoryDistribution)).not.toHaveBeenCalled()
  })

  it('整个面板没读上来：三张卡摆「—」，念出原因，不摆一屏 0', async () => {
    vi.mocked(operationApi.getDashboard).mockRejectedValue(new Error('网关 502'))

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.stat-value').map(node => node.text())).toEqual(['—', '—', '—'])
    const alerts = wrapper.findAll('.alert-msg').map(node => node.text()).join(' | ')
    expect(alerts).toContain('这一屏没读上来：网关 502')
  })

  it('栏目分布读失败时单独念，不和「真没有」同一句', async () => {
    vi.mocked(operationApi.getCategoryDistribution).mockRejectedValue(new Error('服务暂时不可用'))

    const wrapper = mountView()
    await flushPromises()

    const says = wrapper.findAll('.chart-state').map(node => node.text())
    expect(says[0]).toContain('栏目分布没读上来：服务暂时不可用')
    expect(wrapper.findAll('.empty-stub')).toHaveLength(0)
  })

  it('真没有数据时念「这一家还没有发布过带栏目的文章」', async () => {
    const wrapper = mountView()
    await flushPromises()

    const says = wrapper.findAll('.empty-stub').map(node => node.text())
    expect(says).toContain('这一家还没有发布过带栏目的文章')
  })
})

describe('摆出来的数是真的', () => {
  it('三张卡依次是文章总数、客户案例、今日活跃用户', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.stat-title').map(node => node.text())).toEqual(['文章总数', '客户案例', '今日活跃用户'])
    expect(wrapper.findAll('.stat-value').map(node => node.text())).toEqual(['41', '9', '3'])
  })

  it('饼图按这一家的栏目真比例画，不是模板写死的固定角度', async () => {
    vi.mocked(operationApi.getCategoryDistribution).mockResolvedValue([
      { categoryId: 1, categoryName: '种牙', count: 3 },
      { categoryId: 2, categoryName: '正畸', count: 1 }
    ] as any)

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('.pie-total').text()).toBe('4')
    const style = wrapper.find('.pie-chart').attributes('style') || ''
    expect(style).toContain('conic-gradient')
    expect(style).toContain('270deg 360deg')
    expect(wrapper.findAll('.legend-value').map(node => node.text())).toEqual(['3', '1'])
  })
})
