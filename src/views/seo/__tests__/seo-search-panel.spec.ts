import { beforeEach, describe, it, expect, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import SeoSearchPanel from '../SeoSearchPanel.vue'
import type { SeoProviderDetail, SeoSearchResponse } from '../../../api/seoDiagnostic'

/**
 * 搜索表现面板（SEO 诊断台里的「外部平台」一块）：
 * 1. 同屏只有一颗蓝色实心主按钮 —— 先指向第一处还没打通的口（搜索表现 → 主动推送 → CrUX），
 *    三类都通了指向首个未接入平台的「接入配置」，全接入后指向首个平台的「立即同步」；
 * 2. 没有 seo:external:manage 权限时只读：念一句为什么按钮是灰的，按钮确实点不动；
 * 3. 每日搜索趋势收在折叠里，标题念出天数，展开是逐日表；没数据时换成状态块而不是空表。
 */

const { messageMock } = vi.hoisted(() => ({
  messageMock: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

vi.mock('ant-design-vue', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, message: messageMock }
})

vi.mock('../../../api/http', () => ({
  describeHttpError: (e: unknown) => String(e instanceof Error ? e.message : e)
}))

const { searchMock, providersMock } = vi.hoisted(() => ({
  searchMock: vi.fn(),
  providersMock: vi.fn()
}))

vi.mock('../../../api/seoDiagnostic', () => ({
  default: {
    search: searchMock,
    providers: providersMock,
    saveConnection: vi.fn(),
    sync: vi.fn(),
    disconnect: vi.fn()
  }
}))

const { authState } = vi.hoisted(() => ({
  authState: { hasPermission: vi.fn(() => true) }
}))

vi.mock('../../../stores/auth', () => ({ useAuthStore: () => authState }))

/** a-button 替件要回填 type / disabled：主按钮计数与只读态都靠它量 */
const BUTTON_STUB = {
  name: 'AButton',
  props: ['type', 'size', 'disabled', 'loading', 'danger'],
  emits: ['click'],
  template:
    '<button type="button" class="button-stub" :data-type="type || \'default\'" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>'
}

function stubs() {
  return {
    'a-button': BUTTON_STUB,
    'a-spin': { template: '<div class="spin-stub"><slot /></div>' },
    'a-tag': { props: ['color'], template: '<span class="tag-stub" :data-color="color"><slot /></span>' },
    'a-tooltip': { props: ['title'], template: '<span class="tooltip-stub"><slot /></span>' },
    'a-popconfirm': { props: ['title'], emits: ['confirm'], template: '<span class="popconfirm-stub"><slot /></span>' },
    'a-collapse': { template: '<div class="collapse-stub"><slot /></div>' },
    // 接入配置弹窗这一族用例不打开；里面的表单控件给轻替件，免得解析告警盖住断言
    'a-modal': { props: ['open', 'title'], template: '<div class="modal-stub" />' },
    'a-input': { props: ['value', 'placeholder'], template: '<input class="input-stub" />' },
    'a-input-password': { props: ['value', 'placeholder'], template: '<input class="input-password-stub" type="password" />' },
    'a-alert': { props: ['type', 'message'], template: '<div class="alert-stub">{{ message }}</div>' },
    'a-collapse-panel': {
      props: ['header'],
      template:
        '<div class="collapse-panel-stub"><div class="collapse-panel-header">{{ header }}</div><div class="collapse-panel-body"><slot /></div></div>'
    }
  }
}

function provider(over: Partial<SeoProviderDetail> = {}): SeoProviderDetail {
  return {
    provider: 'gsc',
    label: 'Google Search Console',
    shortLabel: 'GSC',
    connected: false,
    status: 'disconnected',
    lastSyncAt: null,
    lastError: null,
    description: '拉取真实点击、展示与热门查询词',
    helpUrl: 'https://example.com/gsc-help',
    fields: [],
    ...over
  }
}

function searchBlock(over: Record<string, any> = {}) {
  return {
    available: true,
    provider: 'gsc',
    providerLabel: 'Google Search Console',
    periodStart: '2026-10-01',
    periodEnd: '2026-10-30',
    syncedAt: '2026-10-30T08:00:00',
    clicks: 120,
    impressions: 3000,
    ctr: 0.04,
    position: 3.2,
    topQueries: [{ query: '宁波口腔医院', clicks: 30, impressions: 900, ctr: 0.033, position: 2.1 }],
    topPages: [{ page: '/cases', clicks: 12, impressions: 400, ctr: 0.03, position: 4.4 }],
    trend: [
      { date: '2026-10-01', clicks: 40, impressions: 1000, ctr: 0.04, position: 3.1 },
      { date: '2026-10-02', clicks: 80, impressions: 2000, ctr: 0.04, position: 3.3 }
    ],
    ...over
  }
}

function searchResponse(over: Partial<SeoSearchResponse> = {}): SeoSearchResponse {
  return {
    hasSite: true,
    site: { id: 1, name: '纳欣口腔', brandName: '纳欣口腔', domain: 'naxin.example', baseUrl: 'https://naxin.example' },
    message: null,
    days: 30,
    providers: [],
    connectedCount: 0,
    search: { available: false, reason: '尚未接入 Google Search Console、Bing Webmaster 或百度搜索资源平台并完成同步' },
    push: { available: false, reason: '尚未接入百度搜索资源平台并同步' },
    crux: { available: false, reason: '尚未接入 Chrome UX Report 并同步' },
    ...over
  }
}

function providersResponse(list: SeoProviderDetail[]) {
  return {
    hasSite: true,
    site: null,
    providers: list,
    connectedCount: list.filter((p) => p.connected).length
  }
}

async function mountPanel() {
  const wrapper = mount(SeoSearchPanel, { global: { stubs: stubs() } })
  await flushPromises()
  await flushPromises()
  return wrapper
}

function buttons(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.button-stub')
}

function primaryButtons(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.button-stub[data-type="primary"]')
}

function buttonByText(wrapper: ReturnType<typeof mount>, text: string) {
  const target = text.replace(/\s+/g, '')
  return buttons(wrapper).filter((b) => b.text().replace(/\s+/g, '') === target)
}

beforeEach(() => {
  vi.clearAllMocks()
  authState.hasPermission.mockReturnValue(true)
})

describe('同屏只有一颗蓝色主按钮', () => {
  it('三个口径都没打通：主按钮指向「去接入/同步搜索平台」，其余两颗灰着', async () => {
    vi.mocked(searchMock).mockResolvedValue(searchResponse())
    vi.mocked(providersMock).mockResolvedValue(
      providersResponse([
        provider(),
        provider({ provider: 'baidu', label: '百度搜索资源平台' }),
        provider({ provider: 'crux', label: 'Chrome UX Report' })
      ])
    )
    const wrapper = await mountPanel()

    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text()).toContain('去接入/同步搜索平台')

    const pushCta = buttonByText(wrapper, '去接入/同步百度平台')
    const cruxCta = buttonByText(wrapper, '去接入/同步 CrUX')
    expect(pushCta).toHaveLength(1)
    expect(pushCta[0].attributes('data-type')).toBe('default')
    expect(cruxCta[0].attributes('data-type')).toBe('default')
  })

  it('搜索表现已通、主动推送没通：主按钮挪到百度那一块', async () => {
    vi.mocked(searchMock).mockResolvedValue(
      searchResponse({
        search: searchBlock(),
        push: { available: false, reason: '尚未接入百度搜索资源平台并同步' }
      })
    )
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider({ connected: true, status: 'connected' })]))
    const wrapper = await mountPanel()

    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text()).toContain('去接入/同步百度平台')
    expect(buttonByText(wrapper, '去接入/同步 CrUX')[0].attributes('data-type')).toBe('default')
  })

  it('三类都通了：主按钮落到首个未接入平台的「接入配置」', async () => {
    vi.mocked(searchMock).mockResolvedValue(
      searchResponse({
        search: searchBlock(),
        push: { available: true, providerLabel: '百度搜索资源平台', success: 10, submitted: 12, remain: 90 },
        crux: {
          available: true,
          providerLabel: 'Chrome UX Report',
          origin: 'https://naxin.example',
          metrics: [{ key: 'LCP', label: 'LCP', value: 2100, unit: 'ms', rating: 'good', thresholdGood: 2500, thresholdPoor: 4000 }]
        }
      })
    )
    vi.mocked(providersMock).mockResolvedValue(
      providersResponse([
        provider({ connected: true, status: 'connected', lastSyncAt: '2026-10-30T08:00:00' }),
        provider({ provider: 'baidu', label: '百度搜索资源平台' })
      ])
    )
    const wrapper = await mountPanel()

    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text().replace(/\s+/g, '')).toBe('接入配置')
    // 已接入那一家摆的是「立即同步」，但不是主按钮
    expect(buttonByText(wrapper, '立即同步')[0].attributes('data-type')).toBe('default')
  })

  it('全部接入之后：主按钮落到首个已接入平台的「立即同步」，第二家不是蓝的', async () => {
    vi.mocked(searchMock).mockResolvedValue(
      searchResponse({
        search: searchBlock(),
        push: { available: true, providerLabel: '百度搜索资源平台', success: 10, submitted: 12, remain: 90 },
        crux: { available: true, providerLabel: 'Chrome UX Report', origin: 'https://naxin.example', metrics: [] }
      })
    )
    vi.mocked(providersMock).mockResolvedValue(
      providersResponse([
        provider({ connected: true, status: 'connected' }),
        provider({ provider: 'baidu', label: '百度搜索资源平台', connected: true, status: 'connected' })
      ])
    )
    const wrapper = await mountPanel()

    const syncButtons = buttonByText(wrapper, '立即同步')
    expect(syncButtons).toHaveLength(2)
    expect(syncButtons[0].attributes('data-type')).toBe('primary')
    expect(syncButtons[1].attributes('data-type')).toBe('default')
    expect(primaryButtons(wrapper)).toHaveLength(1)
  })

  it('没有 seo:external:manage 权限：念一句为什么按钮是灰的，主按钮也只剩「查看接入状态」', async () => {
    authState.hasPermission.mockReturnValue(false)
    vi.mocked(searchMock).mockResolvedValue(searchResponse())
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider()]))
    const wrapper = await mountPanel()

    expect(wrapper.find('.seo-search__notice').text()).toContain('seo:external:manage')
    expect(buttonByText(wrapper, '查看接入状态')).toHaveLength(3)
    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text()).toContain('查看接入状态')
    // 接入 / 同步这类写动作按钮全灰
    const connect = buttonByText(wrapper, '接入配置')
    expect(connect).toHaveLength(1)
    expect(connect[0].attributes('disabled')).toBeDefined()
  })
})

describe('未测就是未测：没接入时摆原因，不摆 0', () => {
  it('三块都未接入：摆各自的未测块与原因，指标卡一块都不出现', async () => {
    vi.mocked(searchMock).mockResolvedValue(searchResponse())
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider()]))
    const wrapper = await mountPanel()

    const text = wrapper.text()
    expect(text).toContain('暂无自然搜索表现数据')
    expect(text).toContain('尚未接入 Google Search Console、Bing Webmaster 或百度搜索资源平台并完成同步')
    expect(text).toContain('百度主动推送未运行')
    expect(text).toContain('暂无 Core Web Vitals 数据')
    expect(wrapper.findAll('.seo-search-kpi')).toHaveLength(0)
    expect(wrapper.find('.seo-search__chips').text()).toContain('自然搜索 未同步')
    expect(wrapper.find('.seo-search__chips').text()).toContain('已接入平台 0 / 1')
  })

  it('客户还没有站点：只念那句「暂无可以诊断的站点」，不再去问平台清单', async () => {
    vi.mocked(searchMock).mockResolvedValue(
      searchResponse({ hasSite: false, message: '当前客户还没有对公众开放的门户站点' })
    )
    const wrapper = await mountPanel()

    expect(providersMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('暂无可以诊断的站点')
    expect(wrapper.text()).toContain('当前客户还没有对公众开放的门户站点')
    expect(wrapper.find('.seo-search__body').exists()).toBe(false)
  })

  it('读口失败：原样念原因，并给「重试」那一发', async () => {
    vi.mocked(searchMock).mockRejectedValue(new Error('搜索表现接口超时'))
    const wrapper = await mountPanel()

    expect(wrapper.text()).toContain('搜索表现接口超时')
    expect(buttonByText(wrapper, '重试')).toHaveLength(1)
    expect(wrapper.find('.seo-search__body').exists()).toBe(false)
  })
})

describe('每日搜索趋势明细：收在折叠里，展开就是逐日表', () => {
  it('折叠标题念出天数，表体逐行给日期、点击、展示、CTR 与平均排名', async () => {
    vi.mocked(searchMock).mockResolvedValue(searchResponse({ search: searchBlock() }))
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider({ connected: true, status: 'connected' })]))
    const wrapper = await mountPanel()

    expect(wrapper.findAll('.collapse-panel-header').map((n) => n.text())).toEqual(['每日搜索趋势明细（2 天）'])
    const rows = wrapper.findAll('.seo-search__trend tbody tr')
    expect(rows).toHaveLength(2)
    const first = rows[0].findAll('td').map((td) => td.text())
    expect(first).toEqual(['2026-10-01', '40', '1,000', '4.00%', '3.1'])
    const second = rows[1].findAll('td').map((td) => td.text())
    expect(second).toEqual(['2026-10-02', '80', '2,000', '4.00%', '3.3'])
  })

  it('趋势没数据：折叠整块不摆，换成「该周期没有每日趋势」的状态块', async () => {
    vi.mocked(searchMock).mockResolvedValue(searchResponse({ search: searchBlock({ trend: [] }) }))
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider({ connected: true, status: 'connected' })]))
    const wrapper = await mountPanel()

    expect(wrapper.find('.collapse-panel-stub').exists()).toBe(false)
    expect(wrapper.text()).toContain('该周期没有每日趋势')
    expect(wrapper.findAll('.seo-search__trend tbody tr')).toHaveLength(0)
  })

  it('自然搜索通了：KPI 读数按周期给，热门查询词与页面各成一张表', async () => {
    vi.mocked(searchMock).mockResolvedValue(searchResponse({ search: searchBlock() }))
    vi.mocked(providersMock).mockResolvedValue(providersResponse([provider({ connected: true, status: 'connected' })]))
    const wrapper = await mountPanel()

    const kpis = wrapper.findAll('.seo-search-kpi')
    expect(kpis).toHaveLength(4)
    expect(kpis[0].text()).toContain('120')
    expect(kpis[1].text()).toContain('3,000')
    expect(kpis[2].text()).toContain('4.00%')
    expect(kpis[3].text()).toContain('3.2')
    expect(wrapper.text()).toContain('宁波口腔医院')
    expect(wrapper.text()).toContain('/cases')
    expect(wrapper.find('.seo-search__chips').text()).toContain('自然搜索 已同步')
  })
})
