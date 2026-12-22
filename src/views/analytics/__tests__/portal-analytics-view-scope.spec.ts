import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import PortalAnalyticsView from '../PortalAnalyticsView.vue'
import { analyticsApi } from '../../../api/analytics'
import { operationApi } from '../../../api/operation'
import type { AnalyticsScope, AnalyticsSiteScope } from '../../../api/analytics'

/**
 * 门户访问统计这一屏的两种档（M-P106 拍板 Q1 的 B 类）。
 *
 * 埋点数与抓取数都按客户分开记，所以：
 * 1. 平台档（超管没选客户）四个读口一个都不发，四张卡摆 `—`，屏上明说去哪儿选客户；
 *    也不许把「这一档没读」念成「该区间没有采到埋点数据」；
 * 2. 选了客户之后，四个读口带的都是那一家选中的编号，卡片念后端回的数。
 *
 * 统计范围（V260）再加一层：多站客户默认「全部站点」，此时四个读口都不带 siteId；
 * 单站客户直接落在他那套站上，读口都带 siteId。语言筛选只刷人工三条线，抓取不跟语言。
 */

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
  }
})

vi.mock('../../../api/analytics', () => ({
  analyticsApi: {
    scopes: vi.fn(),
    overview: vi.fn(),
    pages: vi.fn(),
    bot: vi.fn(),
    trend: vi.fn()
  },
  botCategoryLabel: (category: string) => category,
  pageTypeLabel: (pageType: string | null) => pageType ?? '未标注'
}))

vi.mock('../../../utils/errorLog', () => ({
  logError: vi.fn()
}))

vi.mock('echarts', () => ({
  init: vi.fn()
}))

vi.mock('../../../api/operation', () => ({
  operationApi: {
    getCategoryDistribution: vi.fn()
  }
}))

const authState = reactive({
  selectedTenantId: null as number | null,
  tenantId: 1 as number | undefined,
  isSuperAdmin: true
})

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => authState
}))

const SITE_MAIN: AnalyticsSiteScope = {
  id: 1024,
  name: '主站',
  primary: true,
  delivered: true,
  status: 'enabled',
  defaultLocale: 'zh-CN',
  enabledLocales: ['zh-CN', 'en'],
  locales: [
    { code: 'zh-CN', label: '中文', isDefault: true },
    { code: 'en', label: 'English', isDefault: false },
  ],
}

const SITE_SECOND: AnalyticsSiteScope = { ...SITE_MAIN, id: 1025, name: '第二站', primary: false }

function scopeOf(overrides: Partial<AnalyticsScope> = {}): AnalyticsScope {
  return {
    siteId: null, siteName: null, locale: null, allSites: true, siteCount: 1,
    localeApplied: false, localeIgnored: false, localeIgnoreReason: null,
    ...overrides,
  }
}

const PASS_THROUGH = (name: string) => ({
  name,
  template: `<div class="${name.toLowerCase()}-stub"><slot /><slot name="extra" /><slot name="message" /><slot name="description" /></div>`
})

const STUBS = {
  PageTitle: { name: 'PageTitle', template: '<h1 class="page-title-stub"><slot name="extra" /></h1>' },
  DataTable: {
    name: 'DataTable',
    props: ['dataSource'],
    template: '<div class="data-table-stub">{{ (dataSource || []).length }} 行</div>'
  },
  StateBlock: {
    name: 'StateBlock',
    props: ['state', 'title', 'detail'],
    template: '<div class="state-stub">{{ title }}{{ detail }}<slot /></div>'
  },
  'a-alert': {
    name: 'AAlert',
    props: ['type', 'showIcon'],
    template: '<div class="alert-stub"><slot /><slot name="message" /><slot name="description" /></div>'
  },
  'a-form': PASS_THROUGH('AForm'),
  'a-form-item': PASS_THROUGH('AFormItem'),
  'a-range-picker': { name: 'ARangePicker', template: '<input class="range-stub" />' },
  'a-select': { name: 'ASelect', props: ['value', 'options', 'disabled'], template: '<select class="select-stub"></select>' },
  'a-button': { name: 'AButton', props: ['loading', 'size'], template: '<button class="button-stub"><slot /></button>' },
  'a-spin': PASS_THROUGH('ASpin'),
  'a-card': PASS_THROUGH('ACard'),
  'a-row': PASS_THROUGH('ARow'),
  'a-col': PASS_THROUGH('ACol'),
  'a-statistic': {
    name: 'AStatistic',
    props: ['title', 'value', 'suffix'],
    template: '<div class="statistic-stub">{{ title }}|{{ value }}|{{ suffix }}</div>'
  }
}

function mountView() {
  return mount(PortalAnalyticsView, { global: { stubs: STUBS } })
}

function statsText(wrapper: any): string[] {
  return wrapper.findAll('.statistic-stub').map((node: any) => node.text())
}

/** 那个读口最后一次调用带的参数（目标 lib 不支持 Array.at） */
function lastParams(api: any): any {
  const calls = vi.mocked(api).mock.calls
  return calls[calls.length - 1]?.[0]
}

let scopesState: { multiSite: boolean; sites: AnalyticsSiteScope[] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(operationApi.getCategoryDistribution).mockResolvedValue([])
  authState.isSuperAdmin = true
  authState.selectedTenantId = null
  authState.tenantId = 1
  scopesState = { multiSite: false, sites: [SITE_MAIN] }
  vi.mocked(analyticsApi.scopes).mockImplementation(async () => ({
    sites: scopesState.sites,
    defaultSiteId: scopesState.sites[0]?.id ?? null,
    defaultScope: scopesState.multiSite ? 'all' : `site:${scopesState.sites[0]?.id}`,
    multiSite: scopesState.multiSite,
    allSitesLabel: scopesState.multiSite
      ? `全部站点（合计 ${scopesState.sites.length} 个站）`
      : `${scopesState.sites[0]?.name ?? ''}（主站）`,
  }))
  vi.mocked(analyticsApi.overview).mockResolvedValue({
    tenantId: 558, from: '', to: '', pageviews: 123, uniqueVisitors: 45,
    durationEvents: 6, avgDurationMs: 65000, empty: false, scope: scopeOf()
  })
  vi.mocked(analyticsApi.pages).mockResolvedValue({
    from: '', to: '', pages: [], empty: false, scope: scopeOf()
  })
  vi.mocked(analyticsApi.bot).mockResolvedValue({
    from: '', to: '', slices: [], empty: true, scope: scopeOf()
  })
  vi.mocked(analyticsApi.trend).mockResolvedValue({
    from: '', to: '', points: [], empty: true, scope: scopeOf()
  })
})

describe('门户访问统计 · 平台档与选客户两档', () => {
  it('平台档：四个读口一个都不发，四张卡摆 `—`，屏上明说请先选客户，也不念成「该区间没有数据」', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(analyticsApi.scopes).not.toHaveBeenCalled()
    expect(analyticsApi.overview).not.toHaveBeenCalled()
    expect(analyticsApi.pages).not.toHaveBeenCalled()
    expect(analyticsApi.bot).not.toHaveBeenCalled()
    expect(analyticsApi.trend).not.toHaveBeenCalled()

    const text = wrapper.text()
    expect(text).toContain('请先在右上角切到「客户」并选一家')
    expect(text).toContain('平台档这里不发业务请求')
    expect(text).not.toContain('该区间没有采到埋点数据')
    expect(text).not.toContain('该区间没有任何可绘制的数据')

    const stats = statsText(wrapper)
    expect(stats).toHaveLength(4)
    stats.forEach((line) => expect(line).toContain('|—|'))
  })

  it('选客户 558 后：四个读口都带 558，卡片念后端回的数', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(analyticsApi.overview).not.toHaveBeenCalled()

    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()

    for (const api of [analyticsApi.overview, analyticsApi.pages, analyticsApi.bot, analyticsApi.trend]) {
      const calls = vi.mocked(api).mock.calls
      expect(calls.length).toBeGreaterThan(0)
      expect((calls[calls.length - 1][0] as any).tenantId).toBe(558)
    }

    const text = wrapper.text()
    expect(text).not.toContain('平台档这里不发业务请求')
    expect(statsText(wrapper)).toContain('页面浏览量 PV|123|')
    expect(statsText(wrapper)).toContain('独立访客 UV（按天去重）|45|')
    expect(statsText(wrapper)).toContain('平均停留时长|1 分 5 秒|')
    expect(statsText(wrapper)).toContain('有时长上报的页面数|6|')
  })
})

describe('栏目分布并入访问统计页', () => {
  it('页内不再有「流量分析 / 内容经营」分区按钮', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('.page-tabs').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('流量分析')
    expect(wrapper.text()).not.toContain('内容经营')
  })

  it('栏目分布和热门页面、AI 抓取做成同一排 tab，按客户与站点取数且不受日期区间限制', async () => {
    vi.mocked(operationApi.getCategoryDistribution).mockResolvedValue([
      { categoryId: 1, categoryName: '种牙', count: 3 },
      { categoryId: 2, categoryName: '正畸', count: 1 }
    ] as any)

    const wrapper = mountView()
    await flushPromises()
    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()

    const tabs = wrapper.findAll('.detail-card .tabs .tab')
    expect(tabs.map(node => node.text())).toEqual(['热门页面', '栏目分布', 'AI 抓取与爬虫'])
    expect(tabs[0].classes()).toContain('active')
    expect(tabs[1].classes()).not.toContain('active')

    const categoryPane = wrapper.findAll('.detail-card .tab-pane')[1]
    expect(categoryPane.attributes('style') || '').toContain('display: none')
    await tabs[1].trigger('click')
    expect(tabs[1].classes()).toContain('active')
    expect(categoryPane.attributes('style') || '').not.toContain('display: none')

    const calls = vi.mocked(operationApi.getCategoryDistribution).mock.calls
    expect(calls.length).toBeGreaterThan(0)
    const [tenantId, startDate, endDate, siteId] = calls[calls.length - 1]
    expect(tenantId).toBe(558)
    expect(startDate).toBeUndefined()
    expect(endDate).toBeUndefined()
    expect(siteId).toBe(SITE_MAIN.id)

    expect(wrapper.find('.pie-total').text()).toBe('4')
    expect(wrapper.findAll('.legend-value').map(node => node.text())).toEqual(['3', '1'])
  })

  it('栏目分布读失败只在卡片里报错，主统计照常显示', async () => {
    vi.mocked(operationApi.getCategoryDistribution).mockRejectedValue(new Error('栏目接口 500'))

    const wrapper = mountView()
    await flushPromises()
    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('栏目接口 500')
    expect(statsText(wrapper)).toContain('页面浏览量 PV|123|')
  })

  it('平台档未选客户：栏目分布不发请求，提示先选客户', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(operationApi.getCategoryDistribution).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('选择客户后查看栏目分布')
  })
})

describe('门户访问统计 · 统计范围（站点与语言）', () => {
  it('单站客户：不显示站点选择器，四个读口都带他那套站的编号', async () => {
    scopesState = { multiSite: false, sites: [SITE_MAIN] }
    const wrapper = mountView()
    await flushPromises()

    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()

    const selects = wrapper.findAll('.select-stub')
    // 只有「Top 页面」与语言两个选择器；站点选择器不出现（单站客户没有换站的必要）
    expect(selects).toHaveLength(2)

    for (const api of [analyticsApi.overview, analyticsApi.pages, analyticsApi.bot, analyticsApi.trend]) {
      const calls = vi.mocked(api).mock.calls
      expect((calls[calls.length - 1][0] as any).siteId).toBe(SITE_MAIN.id)
    }
  })

  it('多站客户默认「全部站点」：读口不带 siteId，UV 标题写清合计几个站，语言选择器禁用', async () => {
    scopesState = { multiSite: true, sites: [SITE_MAIN, SITE_SECOND] }
    vi.mocked(analyticsApi.overview).mockResolvedValue({
      tenantId: 558, from: '', to: '', pageviews: 123, uniqueVisitors: 45,
      durationEvents: 6, avgDurationMs: 65000, empty: false,
      scope: scopeOf({ allSites: true, siteCount: 2 }),
    })
    const wrapper = mountView()
    await flushPromises()

    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()

    for (const api of [analyticsApi.overview, analyticsApi.pages, analyticsApi.bot, analyticsApi.trend]) {
      const calls = vi.mocked(api).mock.calls
      expect((calls[calls.length - 1][0] as any).siteId).toBeUndefined()
      expect((calls[calls.length - 1][0] as any).locale).toBeUndefined()
    }

    expect(statsText(wrapper)).toContain('独立访客 UV（合计 2 个站，跨站已去重）|45|')
    expect(wrapper.text()).toContain('PV 与 Top 页面按站相加')
    // 全部站点档下语言筛选没有意义（语言只属于某一套站），选择器禁用
    expect(wrapper.findAllComponents({ name: 'ASelect' })[1].props('disabled')).toBe(true)
  })

  it('切到某一套站后，语言筛选只刷人工三条线，抓取不重取', async () => {
    scopesState = { multiSite: true, sites: [SITE_MAIN, SITE_SECOND] }
    const wrapper = mountView()
    await flushPromises()

    authState.selectedTenantId = 558
    await flushPromises()
    await flushPromises()
    const botCallsAfterLoad = vi.mocked(analyticsApi.bot).mock.calls.length

    // 站点选择器选第二套站 → 语言先复位为空，四个读口重取一次
    // （a-select 的 v-model:value 走 update:value，change 才触发本组的复位与重取）
    const siteSelect = wrapper.findAllComponents({ name: 'ASelect' })[0]
    siteSelect.vm.$emit('update:value', SITE_SECOND.id)
    siteSelect.vm.$emit('change', SITE_SECOND.id)
    await flushPromises()
    expect(lastParams(analyticsApi.overview).siteId).toBe(SITE_SECOND.id)

    // 语言选择器选 en → 只刷人工三条线
    const botCallsBeforeLocale = vi.mocked(analyticsApi.bot).mock.calls.length
    const localeSelectStub = wrapper.findAllComponents({ name: 'ASelect' })[1]
    localeSelectStub.vm.$emit('update:value', 'en')
    localeSelectStub.vm.$emit('change', 'en')
    await flushPromises()

    expect(lastParams(analyticsApi.overview).locale).toBe('en')
    expect(lastParams(analyticsApi.pages).locale).toBe('en')
    expect(vi.mocked(analyticsApi.bot).mock.calls.length).toBe(botCallsBeforeLocale)
    expect(botCallsBeforeLocale).toBe(botCallsAfterLoad + 1)
  })
})

describe('门户访问统计 · 首屏加载态与失败重试', () => {
  it('统计范围还没回来时摆骨架屏，不闪「0 / 暂无埋点上报」', async () => {
    authState.selectedTenantId = 558
    vi.mocked(analyticsApi.scopes).mockImplementationOnce(() => new Promise(() => {}))
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.kpi-card--skeleton').length).toBe(4)
    expect(wrapper.find('.chart-skeleton').exists()).toBe(true)
    expect(wrapper.find('.detail-skeleton').exists()).toBe(true)
    expect(statsText(wrapper)).toEqual([])
    expect(wrapper.text()).not.toContain('暂无埋点上报')
    expect(wrapper.text()).not.toContain('暂无时长上报')
  })

  it('统计范围已回来但读数未到时仍是骨架屏，空态文案等读数回来再出现', async () => {
    authState.selectedTenantId = 558
    vi.mocked(analyticsApi.overview).mockImplementationOnce(() => new Promise(() => {}))
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.kpi-card--skeleton').length).toBe(4)
    expect(wrapper.find('.chart-skeleton').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('暂无埋点上报')
    expect(wrapper.text()).not.toContain('该范围')
    expect(wrapper.text()).not.toContain('暂无时长上报')
  })

  it('首屏读数失败时显示错误和重试，不摆默认 0，重点后恢复数据', async () => {
    authState.selectedTenantId = 558
    vi.mocked(analyticsApi.overview).mockRejectedValueOnce(new Error('经营大盘 500'))
    const wrapper = mountView()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('经营大盘 500')
    expect(wrapper.text()).not.toContain('暂无时长上报')
    // 没读到数就摆横杠，不能把默认 0 当结果
    expect(statsText(wrapper)).toContain('页面浏览量 PV|—|')

    const retry = wrapper.find('.state-stub button')
    expect(retry.exists()).toBe(true)
    await retry.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(statsText(wrapper)).toContain('页面浏览量 PV|123|')
    expect(wrapper.find('.kpi-card--skeleton').exists()).toBe(false)
  })
})

