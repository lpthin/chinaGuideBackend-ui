import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Button } from 'ant-design-vue'
import PortalContentWorkbenchView from '../PortalContentWorkbenchView.vue'
import { portalSectionsApi } from '../../../api/portalSections'
import { companyInfoApi } from '../../../api'
import { portalSitesApi } from '../../../api/portalSites'
import { bannerApi } from '../../../api/portal'
import { demoSiteApi, portalVisibilityApi } from '../../../api/onboarding'
import {
  checklistNotMeasuredText,
  checklistPendingText,
  checklistProgress
} from '../../../components/checklistPageModel'

/**
 * 租户「内容工作台」（Spec §7.1；2026-12 口径收口：行集与访客导航逐项对齐）。
 *
 * 这一页要守的还是那两件事，都是以前踩过的那类：
 * 1. 行集合与名字**只能**来自 `/api/portal/sections/nav-rows`——它与 `/api/portal/public/nav`
 *    同一份查询，前端一旦抄一份栏目词表，超管改完显示名这里还写着老字（I-1）；
 * 2. 页面上不许长出任何开关（N1/N2）。租户能做的只有「去看这一栏的访客视角」和「去填内容」。
 *
 * 收口后多守一条：列表按**访客导航顺序**摆，行与导航逐项对应；
 * 「最该先补」是另外算的一格读数，不许再把「按紧急度排完的第一行」当成导航顺序。
 *
 * 顶部那三格仍是**派生读数**：不按条数统计的行（自定义页，completeness 为 null）
 * 既不进分母、也不许被算成 0（I-8 点名的假绿）。
 */

const pushSpy = vi.fn()

/** 与真 store 同形状：只给 hasPermission 一个判据，用例改 permissions 数组就能换档 */
const authState = {
  isSuperAdmin: false,
  selectedTenantId: null as number | null,
  tenantId: 15,
  permissions: [] as string[],
  hasPermission(code: string) {
    return this.permissions.includes(code)
  },
}

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => authState,
}))

/**
 * 「去维护」旁边那句去向读的是左侧菜单自己那份标签，所以桩件要给一份真路由表：
 * 用例据此证明那句中文是从菜单来的，不是这一页又抄了一遍。
 */
const ROUTES_FIXTURE = [{
  name: 'workspace',
  path: '/workspace',
  children: [
    { path: 'articles', name: 'workspace-articles', meta: { title: '文章管理' } },
    { path: 'operation/cases', name: 'workspace-operation-cases', meta: { title: '客户案例' } },
    { path: 'portal/jobs', name: 'workspace-portal-jobs', meta: { title: '招聘' } },
    { path: 'portal/company', name: 'workspace-portal-company', meta: { title: '企业信息' } },
  ],
}]

// PageTitle 读 route.meta.title 拿屏名，桩件不给这一口就是 TypeError。
// 工作台现在嵌入了横幅管理页，它的导入链会走到 src/router/index.ts（那里要 createRouter），
// 所以只替换 useRouter/useRoute，其余导出保持真身
vi.mock('vue-router', async importOriginal => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: pushSpy, options: { routes: ROUTES_FIXTURE } }),
  useRoute: () => ({ params: {}, query: {}, meta: { title: '内容工作台' } })
}))

vi.mock('../../../api/portalSections', () => ({
  portalSectionsApi: { navRows: vi.fn() }
}))
// 首页横幅那一行的读数：它现在与栏目行同列，但不借栏目统计那张表
vi.mock('../../../api/portal', () => ({
  bannerApi: { list: vi.fn() }
}))

// 上线自检那一条带的三个口（Q7：租户在这一屏读「还差什么才能上线」，不再进门户上线那一屏）
vi.mock('../../../api', () => ({
  companyInfoApi: { get: vi.fn() }
}))
vi.mock('../../../api/portalSites', () => ({
  portalSitesApi: { listMine: vi.fn() }
}))
vi.mock('../../../api/onboarding', () => ({
  backendFileUrl: (path: string) => `https://backend.example${path}`,
  demoSiteApi: { status: vi.fn(), bootstrap: vi.fn(), publish: vi.fn() },
  portalVisibilityApi: { publishedArticles: vi.fn(), publishedCases: vi.fn() }
}))

const PASS_THROUGH = (name: string, extraSlots: string[] = []) => ({
  name,
  props: ['title', 'message', 'type', 'description', 'label', 'size', 'column', 'checked', 'disabled', 'color', 'placement'],
  template: `<div class="${name.toLowerCase()}-stub"><span>${'{{ description }}'}</span><slot name="title" />${extraSlots
    .map(slot => `<slot name="${slot}" />`)
    .join('')}<slot /></div>`
})

/**
 * 一行的桩，形状就是后端 `SectionSummaryService.NavRow`（与 `/portal/public/nav` 同源）：
 * 默认是导航第 1 位、有 5 条、内容完整的资讯。
 *
 * <p>标题、路径、位次、内容入口都是后端给的字段——用例改哪一项，就断言界面照哪一项摆，
 * 这样才钉得住「工作台不再自己排一遍」。</p>
 */
function navRow(overrides: Record<string, unknown> = {}) {
  return {
    pageId: 11,
    pageKind: 'news',
    title: '资讯',
    publicPath: '/news',
    previewUrl: 'https://acme.example/news',
    navSort: 1,
    contentEntry: 'article',
    contentCount: 5,
    completeness: completeness(),
    ...overrides
  }
}

/**
 * 完整度那一句的桩：默认给一档「内容完整」。
 *
 * <p>label/hint 故意写成后端原话的形状而不由界面拼——用例要证的就是这里只照抄，
 * 数字与中文都是后端 `SectionCompleteness` 数出来、说出来的。</p>
 */
function completeness(overrides: Record<string, unknown> = {}) {
  return {
    level: 'complete',
    label: '内容完整',
    hint: '5 条内容都配了封面图',
    missingImageCount: 0,
    unlistedCount: null,
    ...overrides
  }
}

/** 一档「一条内容都没有」：它最该先补，但列表里仍排在导航给它的位次上 */
function emptyCompleteness() {
  return completeness({ level: 'empty', label: '还没有内容', hint: '访客在这一栏目里看不到任何内容，从「去维护」里发一条就有', missingImageCount: 0 })
}

async function mountView(rows: ReturnType<typeof navRow>[], navRowsError?: string) {
  // 传了 navRowsError 就让这一发真挂：不能在调用方先 mockRejectedValue，这里会把桩覆盖掉
  if (navRowsError) {
    vi.mocked(portalSectionsApi.navRows).mockRejectedValue(new Error(navRowsError))
  } else {
    vi.mocked(portalSectionsApi.navRows).mockResolvedValue(rows as any)
  }
  const wrapper = mount(PortalContentWorkbenchView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-button': Button,
        'a-space': PASS_THROUGH('ASpace'),
        'a-tooltip': PASS_THROUGH('ATooltip', ['title']),
        'a-alert': PASS_THROUGH('AAlert'),
        'a-empty': PASS_THROUGH('AEmpty'),
        'a-tag': PASS_THROUGH('ATag'),
        // 2026-12 后续：横幅不再单占一个 tab，而是列表第一行；点去维护跳独立页，不在本页展开
        // 键写成模板里那个标签名，写 'RouterLink' 覆盖不到 setup.ts 里那条 `'router-link': true`
        'router-link': {
          name: 'RouterLink',
          props: ['to'],
          template: '<a class="rl-stub" :data-route="to && to.name"><slot /></a>'
        }
      }
    }
  })
  await flushPromises()
  return wrapper
}

/** 行级断言用的读数：一行的文字、档位标签、左色条颜色 */
function rowTexts(wrapper: Awaited<ReturnType<typeof mountView>>) {
  return wrapper.findAll('.portal-workbench__row').map(row => ({
    text: row.text(),
    color: row.attributes('style') || ''
  }))
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  // 身份每次重置：上一档用例把 authState 改成超管，下一档不重置就会带着「没选客户、未取数」跑
  authState.isSuperAdmin = false
  authState.selectedTenantId = null
  // 默认按「平台侧账号」测：它两个码都有。租户档那一档在下面单独摆
  authState.permissions = ['portal:siteinfo:manage', 'portal:page:manage']
  // 上线自检那条带的默认读数：站点已绑域名、企业信息齐了、门户公开口读得到内容
  vi.mocked(portalSitesApi.listMine).mockResolvedValue([
    { id: 611, code: 'acme-dental', name: '安米口腔', domain: 'acme.example' }
  ] as any)
  vi.mocked(companyInfoApi.get).mockResolvedValue({
    companyName: '安米口腔', introduction: '一家诊所', phone: '0571-8'
  } as any)
  vi.mocked(portalVisibilityApi.publishedArticles).mockResolvedValue({ total: 3 } as any)
  vi.mocked(portalVisibilityApi.publishedCases).mockResolvedValue({ total: 1 } as any)
  // 首页横幅的默认读数：启用 2 条；未启用那一档由下面的用例改
  vi.mocked(bannerApi.list).mockImplementation(async (query: any) => ({
    records: [],
    total: query?.status === 'ENABLED' ? 2 : 3,
    page: query?.page ?? 1,
    size: query?.size ?? 1
  }) as any)
  vi.mocked(demoSiteApi.status).mockResolvedValue({
    tenantId: 15, siteCount: 1, siteId: 611, siteCode: 'acme-dental', siteName: '安米口腔', domain: 'acme.example',
    demo: { columns: 12, articles: 60, cases: 18, banners: 3, jobs: 3 }, published: { articles: 3, cases: 1 }
  } as any)
})

describe('栏目行集合只来自接口，且与访客导航逐项对齐', () => {
  it('行上的名字与行数就是导航回的那几个，前端不拿栏目词表自己排', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 11, title: '平台改过的名字' }),
      navRow({ pageId: 22, pageKind: 'cases', title: '客户案例', publicPath: '/cases', contentEntry: 'case', navSort: 2 }),
      navRow({
        pageId: 233, pageKind: 'column', title: '种植指南', publicPath: '/column/planting', contentEntry: 'article', navSort: 3,
        completeness: completeness({ level: 'missingImage', label: '有内容缺图', hint: '2 条没配图', missingImageCount: 2 })
      })
    ])
    const names = rowTexts(wrapper).map(row => row.text)
    expect(names).toHaveLength(3)
    expect(names[0]).toContain('平台改过的名字')
    expect(names[1]).toContain('客户案例')
    expect(names[2]).toContain('种植指南')
    expect(wrapper.text()).toContain('/column/planting')
  })

  it('行按后端给的导航顺序摆，不按紧急度重排', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 11, title: '资讯', navSort: 1 }),
      navRow({
        pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
        contentEntry: 'page', contentCount: null, completeness: null, navSort: 2
      }),
      navRow({
        pageId: 22, pageKind: 'cases', title: '客户案例', publicPath: '/cases', contentEntry: 'case', navSort: 3,
        contentCount: 0, completeness: emptyCompleteness()
      })
    ])
    const names = rowTexts(wrapper).map(row => row.text)
    // 「客户案例」最紧急，但列表第一位仍是导航第一位那条
    expect(names[0]).toContain('资讯')
    expect(names[1]).toContain('走进安米')
    expect(names[2]).toContain('客户案例')
  })

  it('这一页只跟一个口取行，且按上线自检读到的站点取', async () => {
    await mountView([navRow()])
    expect(portalSectionsApi.navRows).toHaveBeenCalledTimes(1)
    expect(portalSectionsApi.navRows).toHaveBeenCalledWith(611)
  })

  it('导航里一栏都没有时说明白，「联系平台」全屏只有页头那一个', async () => {
    const wrapper = await mountView([])
    expect(wrapper.find('.aempty-stub').exists()).toBe(true)
    expect(wrapper.text()).toContain('访客导航里还没有栏目')
    const actions = [...document.querySelectorAll('a, button')].map(node => (node.textContent || '').trim())
    // 空态块里再摆一个同名按钮，等于让人确认两遍点的是不是同一个地方
    expect(actions.filter(text => text === '联系平台')).toHaveLength(1)
    // 空态时概览带不摆，免得出现一片「—」看着像坏了
    expect(wrapper.find('.portal-workbench__band').exists()).toBe(false)
  })
})

/**
 * 流程未就绪（P6）：这套站还没有租户可见的站点，`/api/portal/sections/nav-rows` 回 SITE_NOT_FOUND。
 * 这是「缺一步」，不是「读挂了」——以前它落进 loadError，红条下面什么都不摆，看着就像页面坏了。
 */
describe('还没有已启用的站点时给的是空态，不是一片空白', () => {
  const NO_SITE = '该客户尚未创建站点，请先在「站点清单」中新增'

  it('SITE_NOT_FOUND 走空态：说清缺哪一步，且不再演成读取失败', async () => {
    const wrapper = await mountView([], NO_SITE)
    expect(wrapper.find('[data-no-site]').exists()).toBe(true)
    expect(wrapper.text()).toContain('还没有已启用的站点')
    expect(wrapper.text()).toContain('候选站')
    // 流程问题不许演成「读取失败」的红条
    expect(wrapper.findAllComponents({ name: 'AAlert' })).toHaveLength(0)
    // 租户侧不再摆第二个「联系平台」按钮，只指向页头那一个
    expect(wrapper.text()).toContain('点页头的「联系平台」')
    const actions = [...document.querySelectorAll('a, button')].map(node => (node.textContent || '').trim())
    expect(actions.filter(text => text === '联系平台')).toHaveLength(1)
  })

  it('超管这一档给的是「去站点清单启用」，点它跳站点清单', async () => {
    authState.isSuperAdmin = true
    authState.selectedTenantId = 15
    vi.mocked(portalSitesApi.listMine).mockResolvedValue([] as any)
    const wrapper = await mountView([], NO_SITE)
    const btn = wrapper.findAll('button').find(node => node.text().includes('去站点清单启用'))
    expect(btn, '超管在这条空态上没有开到站点清单的入口').toBeTruthy()
    await btn!.trigger('click')
    expect(pushSpy).toHaveBeenCalledWith({ name: 'workspace-sites' })
    expect(wrapper.text()).not.toContain('点页头的「联系平台」')
  })
})

describe('三个数字的口径', () => {
  it('零条时说「还没有内容」，不是冷冰冰的 0', async () => {
    const wrapper = await mountView([
      navRow({ contentCount: 0, completeness: emptyCompleteness() })
    ])
    expect(wrapper.text()).toContain('还没有内容')
    expect(wrapper.text()).toContain('从「去维护」里发一条')
  })

  it('不按条数统计的行报「—」，并说清为什么不判（不是 0，也不是读失败）', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
        contentEntry: 'page', contentCount: null, completeness: null, navSort: 2
      })
    ])
    const row = wrapper.find('.portal-workbench__row')
    expect(row.text()).toContain('—')
    expect(row.text()).toContain('这一页不按内容条数统计（自定义页）')
    // 没有完整度就不是「未知」，类名与档位标签都按「不适用」摆
    expect(row.classes()).toContain('portal-workbench__row--unknown')
    expect(row.findAll('.atag-stub')).toHaveLength(0)
  })

  it('标量栏目（关于我们）报「—」和词表那句「不计条数」', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 13, pageKind: 'about', title: '关于我们', publicPath: '/about', contentEntry: 'company', contentCount: null,
        completeness: completeness({ level: 'notList', label: '不计条数', hint: '这一栏目读的是企业信息那一组字段，没有「几条」这件事', missingImageCount: null })
      })
    ])
    expect(wrapper.text()).toContain('—')
    expect(wrapper.text()).toContain('不计条数')
    expect(wrapper.text()).not.toContain('还没有内容')
  })
})

describe('内容完整度那一格（问题十，含缺图）', () => {
  /**
   * 只看**栏目行**那几个档位标签的文字：行内其它字段名是界面自己的话，不参与「中文谁说的」这场判断。
   *
   * P4 往这一页加了上线自检那条带，带里也有 `a-tag`（那几句是后端 demo-status / 公开口的话，
   * 不是这一栏目完整度词表），所以定位收到 `.portal-workbench__row` 里面。
   */
  const tagTexts = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findAll('.portal-workbench__row .atag-stub').map(node => node.text())

  it('缺几条图照后端那句话原样说，界面自己不再数一遍', async () => {
    const wrapper = await mountView([
      navRow({
        contentCount: 8,
        completeness: completeness({ level: 'missingImage', label: '有内容缺图', hint: '8 条里 3 条没配封面图：门户上摆图的那一格是空的', missingImageCount: 3 })
      })
    ])
    expect(tagTexts(wrapper)).toEqual(['有内容缺图'])
    expect(wrapper.text()).toContain('8 条里 3 条没配封面图')
  })

  it('行上的档位与说明都来自接口：后端换成什么字，界面就照说什么', async () => {
    const wrapper = await mountView([
      navRow({
        completeness: completeness({ level: 'missingImage', label: '档位词表改过的字', hint: '后端说的完整度那句话' })
      })
    ])
    expect(wrapper.text()).toContain('档位词表改过的字')
    expect(wrapper.text()).toContain('后端说的完整度那句话')
    // 界面没有把这一档硬编码成自己认识的那几种说法
    expect(tagTexts(wrapper)).not.toContain('内容完整')
  })

  it('没有封面图位的栏目（招聘）照后端说「不判缺图」，不被演成完整', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 17, pageKind: 'jobs', title: '招聘', publicPath: '/jobs', contentEntry: 'job', contentCount: 11,
        completeness: completeness({ level: 'noCoverSlot', label: '已有内容', hint: '访客能看到 11 条；这一栏目在门户上没有封面图位，不判缺图', missingImageCount: null })
      })
    ])
    expect(wrapper.text()).toContain('没有封面图位，不判缺图')
    expect(tagTexts(wrapper)).not.toContain('内容完整')
  })

  it('后端新加一档陌生代码时，行上仍是后端那两句原话，不被演成认识的那几种', async () => {
    const wrapper = await mountView([
      navRow({
        completeness: completeness({ level: 'brandNewLevel', label: '后端新加的那一档', hint: '后端新加档位的说明原文', missingImageCount: null })
      })
    ])
    expect(wrapper.text()).toContain('后端新加的那一档')
    expect(wrapper.text()).toContain('后端新加档位的说明原文')
    expect(tagTexts(wrapper)).toEqual(['后端新加的那一档'])
  })
})

describe('概览带那三格只算读回来的账', () => {
  it('齐了几栏只数有完整度的行，自定义页不进分母', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 11, title: '资讯' }),
      navRow({
        pageId: 22, pageKind: 'cases', title: '客户案例', publicPath: '/cases', contentEntry: 'case', navSort: 2,
        contentCount: 0, completeness: emptyCompleteness()
      }),
      navRow({
        pageId: 233, pageKind: 'column', title: '种植指南', publicPath: '/column/planting', navSort: 3,
        completeness: completeness({ level: 'missingImage', label: '有内容缺图', hint: '2 条没配图', missingImageCount: 2 })
      }),
      navRow({
        pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
        contentEntry: 'page', contentCount: null, completeness: null, navSort: 4
      })
    ])
    const cells = wrapper.findAll('.portal-workbench__cell')
    expect(cells[0].text()).toContain('1 / 3')
    expect(cells[0].text()).toContain('另有 1 页不按条数统计')
  })

  it('只有自定义页时不摆假的 0 / 0，三格都说「不按条数统计」', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
        contentEntry: 'page', contentCount: null, completeness: null
      })
    ])
    const cells = wrapper.findAll('.portal-workbench__cell')
    expect(cells[0].text()).toContain('—')
    expect(cells[0].text()).toContain('这一站没有按条数统计的栏目')
    expect(cells[1].text()).toContain('—')
    expect(cells[2].text()).toContain('—')
  })

  it('缺图条数只加后端给了数的那些行；全是「没有图位」时报「—」而不是 0', async () => {
    const wrapper = await mountView([
      navRow({
        contentCount: 8,
        completeness: completeness({ level: 'missingImage', label: '有内容缺图', hint: '3 条没配图', missingImageCount: 3 })
      }),
      navRow({
        pageId: 17, pageKind: 'jobs', title: '招聘', publicPath: '/jobs', contentEntry: 'job', navSort: 2,
        completeness: completeness({ level: 'noCoverSlot', label: '已有内容', hint: '没有封面图位，不判缺图', missingImageCount: null })
      })
    ])
    expect(wrapper.findAll('.portal-workbench__cell')[1].text()).toContain('3')

    const onlyNoSlot = await mountView([
      navRow({
        pageId: 17, pageKind: 'jobs', title: '招聘', publicPath: '/jobs', contentEntry: 'job',
        completeness: completeness({ level: 'noCoverSlot', label: '已有内容', hint: '没有封面图位，不判缺图', missingImageCount: null })
      })
    ])
    const gapCell = onlyNoSlot.findAll('.portal-workbench__cell')[1]
    expect(gapCell.text()).toContain('—')
    expect(gapCell.text()).not.toContain('0')
  })

  it('「最该先补」单独算：报的是最紧急的那一行，不是列表第一行', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 11, title: '资讯', navSort: 1 }),
      navRow({
        pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
        contentEntry: 'page', contentCount: null, completeness: null, navSort: 2
      }),
      navRow({
        pageId: 22, pageKind: 'cases', title: '客户案例', publicPath: '/cases', contentEntry: 'case', navSort: 3,
        contentCount: 0, completeness: emptyCompleteness()
      })
    ])
    const urgent = wrapper.findAll('.portal-workbench__cell')[2]
    expect(urgent.text()).toContain('客户案例')
    expect(urgent.text()).toContain('访客在这一栏目里看不到任何内容')
    // 列表本身仍是导航顺序，没有被这一格带着重排
    expect(rowTexts(wrapper)[0].text).toContain('资讯')
  })
})

describe('租户在这一页没有任何写口', () => {
  it('没有开关，也没有进搭建器的入口', async () => {
    const wrapper = await mountView([navRow(), navRow({ pageId: 17, pageKind: 'jobs', title: '招聘', contentEntry: 'job', navSort: 2 })])
    expect(wrapper.findAll('.ant-switch').length).toBe(0)
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    const actions = [...document.querySelectorAll('a, button')].map(node => (node.textContent || '').trim())
    expect(actions.filter(text => /搭建|发布|下线|新增栏目|删除/.test(text))).toEqual([])
    expect(actions).toContain('去维护')
    // 自定义页那一行只给到「页面搭建」这个维护页，本页仍不摆编辑器
    expect(actions.filter(text => text === '页面搭建')).toHaveLength(0)
    expect(wrapper.text()).toContain('口径说明')
  })

  it('去维护跳到这一内容入口对应的模块，跳的不是栏目 key', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 17, pageKind: 'jobs', title: '招聘', publicPath: '/jobs', contentEntry: 'job', completeness: completeness({ level: 'noCoverSlot', label: '已有内容', hint: '没有封面图位', missingImageCount: null }) })
    ])
    const link = [...wrapper.element.querySelectorAll('.portal-workbench__row a')]
      .find(node => (node.textContent || '').includes('去维护'))
    expect(link).toBeTruthy()
    link!.click()
    await flushPromises()
    expect(pushSpy).toHaveBeenCalledWith({ name: 'workspace-portal-jobs' })
  })

  it('企业信息那一行落到站点资料的企业信息 tab', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 13, pageKind: 'about', title: '关于我们', publicPath: '/about', contentEntry: 'company', contentCount: null,
        completeness: completeness({ level: 'notList', label: '不计条数', hint: '读企业信息字段', missingImageCount: null })
      })
    ])
    const link = [...wrapper.element.querySelectorAll('.portal-workbench__row a')]
      .find(node => (node.textContent || '').includes('去维护'))
    link!.click()
    await flushPromises()
    expect(pushSpy).toHaveBeenCalledWith({ name: 'workspace-portal-materials', query: { tab: 'company' } })
  })

  it('指南栏目页那一行去维护跳文章管理，并带上这一页的 id 预置栏目筛选', async () => {
    const wrapper = await mountView([
      navRow({
        pageId: 233, pageKind: 'column', title: '种植指南', publicPath: '/column/planting', contentEntry: 'article', navSort: 5
      })
    ])
    const link = [...wrapper.element.querySelectorAll('.portal-workbench__row a')]
      .find(node => (node.textContent || '').includes('去维护'))
    link!.click()
    await flushPromises()
    expect(pushSpy).toHaveBeenCalledWith({ name: 'workspace-articles', query: { columnPageId: '233' } })
  })

  it('自定义页那一行维护的是页面本身；没有页面管理那一码时不摆这颗链接', async () => {
    const custom = {
      pageId: 41, pageKind: 'custom', title: '走进安米', publicPath: '/about-us',
      contentEntry: 'page', contentCount: null, completeness: null
    }
    const allowed = await mountView([navRow(custom)])
    const link = [...allowed.element.querySelectorAll('.portal-workbench__row a')]
      .find(node => (node.textContent || '').includes('去维护'))
    expect(link).toBeTruthy()
    link!.click()
    await flushPromises()
    expect(pushSpy).toHaveBeenCalledWith({ name: 'workspace-portal-pages' })

    // 只有站点资料那一码：点进去必 403，所以这一行不摆「去维护」，入口卡里的「栏目页」也不摆
    authState.permissions = ['portal:siteinfo:manage']
    const denied = await mountView([navRow(custom)])
    expect([...denied.element.querySelectorAll('.portal-workbench__row a')]
      .some(node => (node.textContent || '').includes('去维护'))).toBe(false)
    expect(denied.find('[data-content-places]').text()).not.toContain('栏目页')
  })

  it('「去维护」旁边那句去向用的是菜单自己那份标签，不是这一页抄的', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 17, pageKind: 'jobs', title: '招聘', contentEntry: 'job', navSort: 2 })
    ])
    expect(wrapper.text()).toContain('→ 招聘')
  })

  it('访客页那条链到的是后端给的对外地址', async () => {
    const wrapper = await mountView([navRow()])
    const link = [...wrapper.element.querySelectorAll('.portal-workbench__row a')]
      .find(node => (node.textContent || '').trim() === '打开访客页')
    expect(link).toBeTruthy()
    expect(link!.getAttribute('href')).toBe('https://acme.example/news')
    expect(link!.getAttribute('target')).toBe('_blank')
    // 对外路径这一行只是文字，不再是一条看不出区别的裸链接
    expect(wrapper.text()).toContain('/news')
  })
})

/**
 * 上线自检那条带（Spec-Q §4.4 / Q7，P4）。
 *
 * Q7 拍的是「租户不该进门户上线那一屏，但他真正要的『还差什么才能上线』得留在他自己那一侧」，
 * 读数因此搬进这一页。四件事要钉：
 *
 * 1. 那句「5 步里齐了几步」用的是门户上线那一屏同一份算法与同一份步骤清单——两处各写一个数，
 *    迟早一个说齐了、另一个说还差。
 * 2. 「还差」（取到了确实缺）和「还不知道」（没取到数）是两句话，不并成一格。
 * 3. 演示内容那一格对租户不发请求：后端那一口是 checkSuperAdmin，发一次就在控制台留一条红字，
 *    而这一格要说的是「这一屏没有这个动作」。
 * 4. 这一带自己的口挂了不许拖累栏目行（栏目那一发挂了也不拖累这一带）；
 *    「怎么重新读取」说的是这一条右边的按钮——这一页页头没有「刷新」那颗，指过去就是指一个不存在的东西。
 */
describe('上线自检那条带（Q7 并进内容工作台）', () => {
  function band(wrapper: Awaited<ReturnType<typeof mountView>>) {
    const node = wrapper.find('[data-launch-band]')
    if (!node.exists()) {
      throw new Error('内容工作台没摆出上线自检那条带')
    }
    return node
  }

  function stepText(wrapper: Awaited<ReturnType<typeof mountView>>, key: string): string {
    const node = wrapper.find(`[data-launch-step="${key}"]`)
    if (!node.exists()) {
      throw new Error(`带里找不到第「${key}」步`)
    }
    return node.text()
  }

  it('五步都在带里，读数那句和门户上线那一屏出自同一个函数', async () => {
    const wrapper = await mountView([navRow()])
    expect(band(wrapper).findAll('[data-launch-step]')).toHaveLength(5)
    // 默认那一份读数：站点齐、企业齐、演示对租户读不到、门户有内容、出口齐
    expect(band(wrapper).find('[data-launch-progress]').text()).toBe('5 步里齐了 4 步')
    expect(band(wrapper).find('[data-launch-unknown]').text())
      .toContain(checklistNotMeasuredText(checklistProgress(
        [{ key: 'demo', title: '演示内容', level: 'unknown', stateText: '超级管理员功能' }]
      )))
    // 一步都不缺时不摆「还差：（空）」那种句子
    expect(band(wrapper).find('[data-launch-pending]').exists()).toBe(false)
  })

  it('还差哪一格，那一步就给一条跳到该去那页的链：说的是菜单里那一条路由', async () => {
    vi.mocked(companyInfoApi.get).mockResolvedValue({ companyName: '安米口腔' } as any)
    const wrapper = await mountView([navRow()])
    expect(band(wrapper).find('[data-launch-progress]').text()).toBe('5 步里齐了 3 步')
    expect(band(wrapper).find('[data-launch-pending]').text())
      .toBe(checklistPendingText(checklistProgress(
        [{ key: 'company', title: '企业信息', level: 'todo', stateText: '信息不完整' }]
      )))
    expect(stepText(wrapper, 'company')).toContain('去填写企业信息')
    const routes = wrapper.findAll('.rl-stub').map(node => node.attributes('data-route'))
    expect(routes).toContain('workspace-portal-company')
    // 「还差」只说真缺的那一步，演示内容那一格是没取到数，不许混进来
    expect(band(wrapper).find('[data-launch-pending]').text()).not.toContain('演示内容')
  })

  it('租户这一侧不发演示包那一发：带里说的是「超级管理员功能」，不是「还没灌」', async () => {
    const wrapper = await mountView([navRow()])
    expect(demoSiteApi.status).not.toHaveBeenCalled()
    expect(stepText(wrapper, 'demo')).toContain('超级管理员功能')
    expect(stepText(wrapper, 'demo')).toContain('演示内容找平台')
    expect(wrapper.findAll('.rl-stub').map(node => node.attributes('data-route'))).toContain('workspace-portal-support')
    // 这一格对租户不是「还没做」，「还差」那句里不许出现它
    expect(band(wrapper).text()).not.toContain('还差：演示内容')
  })

  it('超管选了客户才读演示包，读到了就念「已有演示内容」', async () => {
    authState.isSuperAdmin = true
    authState.selectedTenantId = 15
    const wrapper = await mountView([navRow()])
    expect(demoSiteApi.status).toHaveBeenCalledTimes(1)
    expect(demoSiteApi.status).toHaveBeenCalledWith(15)
    expect(stepText(wrapper, 'demo')).toContain('已有演示内容')
    expect(band(wrapper).find('[data-launch-progress]').text()).toBe('5 步里齐了 5 步')
  })

  it('超管没选客户时五个口一个都不发，带里说「未取数」而不是凭空报一个缺', async () => {
    authState.isSuperAdmin = true
    authState.selectedTenantId = null
    const wrapper = await mountView([navRow()])
    expect(portalSitesApi.listMine).not.toHaveBeenCalled()
    expect(companyInfoApi.get).not.toHaveBeenCalled()
    expect(demoSiteApi.status).not.toHaveBeenCalled()
    expect(band(wrapper).find('[data-launch-unknown]').text()).toContain('还不知道')
    expect(band(wrapper).text()).not.toContain('该客户还没有站点')
  })

  it('没有站点那一码时不发那一发，带里那一行只说「无查看权限」并给出找平台那一个链接', async () => {
    authState.permissions = ['portal:page:manage']
    const wrapper = await mountView([navRow()])
    expect(portalSitesApi.listMine).not.toHaveBeenCalled()
    expect(stepText(wrapper, 'site')).toContain('无查看权限')
    expect(stepText(wrapper, 'site')).toContain('找平台确认')
    // 这一行没读到数，只进「还不知道」那句，不许混进「还差」（那是「取到了、确实缺」那一类）
    expect(band(wrapper).find('[data-launch-pending]').exists()).toBe(false)
    expect(band(wrapper).find('[data-launch-unknown]').text()).toContain('站点与访问域名')
  })

  it('带里的口挂了：栏目行照旧，那一步说读取失败并指这一条右边的「重新读取」', async () => {
    vi.mocked(portalSitesApi.listMine).mockRejectedValue(new Error('缺少权限: portal:build:manage'))
    const wrapper = await mountView([navRow()])
    expect(wrapper.findAll('.portal-workbench__row')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('栏目读取失败')
    expect(stepText(wrapper, 'site')).toContain('读取失败')
    expect(stepText(wrapper, 'site')).toContain('点这一条右边的「重新读取」')
    // 整页没有「刷新」那颗按钮，这一句不许指它
    expect(stepText(wrapper, 'site')).not.toContain('页头')
  })

  it('「重新读取」点一次，带里那几个口各再来一次，栏目行也跟着重读', async () => {
    const wrapper = await mountView([navRow()])
    expect(portalSitesApi.listMine).toHaveBeenCalledTimes(1)
    expect(portalSectionsApi.navRows).toHaveBeenCalledTimes(1)
    await band(wrapper).find('[data-launch-refresh]').trigger('click')
    await flushPromises()
    expect(portalSitesApi.listMine).toHaveBeenCalledTimes(2)
    expect(companyInfoApi.get).toHaveBeenCalledTimes(2)
    expect(portalVisibilityApi.publishedArticles).toHaveBeenCalledTimes(2)
    expect(portalSectionsApi.navRows).toHaveBeenCalledTimes(2)
  })

  it('栏目那一发挂了也不影响这一条带收尾（三态各说各的）', async () => {
    const wrapper = await mountView([], '栏目接口挂了')
    // 那句失败走的是 a-alert 的 message 属性，这一页的桩件不把 message 渲进文本，只能按属性读
    const alerts = wrapper.findAllComponents({ name: 'AAlert' }).map(node => String(node.props('message')))
    expect(alerts.join(' ')).toContain('栏目接口挂了')
    expect(band(wrapper).find('[data-launch-progress]').text()).toBe('5 步里齐了 4 步')
  })
})

/**
 * 首页横幅的归置（2026-12 方案 B 的后续）：用户说「单独放出来感觉好尴尬」，
 * 所以它不再单占一个 tab，而是内容概览列表的第一行，和服务、客户案例同列、同一个「去维护」；
 * 维护仍是跳去独立的横幅管理页（菜单隐藏、地址仍在），不做页内展开/收起。
 * 但它仍是版位不是内容类型：读数读横幅自己的启用条数，不借栏目统计那套 contentCount。
 */
describe('首页横幅成为内容概览的第一行', () => {
  it('横幅与服务、客户案例在同一张列表里，排第一行', async () => {
    const wrapper = await mountView([
      navRow({ pageId: 12, title: '服务' }),
      navRow({ pageId: 22, pageKind: 'cases', title: '客户案例', publicPath: '/cases', contentEntry: 'case', navSort: 2 })
    ])
    const banner = wrapper.find('[data-banner-row]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('首页横幅')
    expect(banner.text()).toContain('门户首页第一屏')
    expect(banner.text()).toContain('展示中')
    // 同一张列表：横幅是第一行，第二行起才是服务与客户案例
    const children = [...wrapper.find('.portal-workbench__rows').element.children]
    expect(children[0].hasAttribute('data-banner-row')).toBe(true)
    expect(children[1].className).toContain('portal-workbench__row')
    // 独立的「首页横幅」段已经不存在
    expect(wrapper.find('.portal-workbench__tabs').exists()).toBe(false)
  })

  it('点「去维护」跳去独立的横幅管理页，不在本页展开', async () => {
    const wrapper = await mountView([navRow()])
    await wrapper.find('[data-banner-row] .portal-workbench__maintain').trigger('click')
    // 带上当前站点：落地页的口径与这一行报的条数一致，而不到「全站横幅」
    expect(pushSpy).toHaveBeenCalledWith({
      name: 'workspace-portal-banners',
      query: { site: '611' }
    })
    // 「收起/打开」那套页内编辑器不再存在
    expect(wrapper.find('[data-banner-editor]').exists()).toBe(false)
  })

  it('一条都没启用时不说「展示中」，说清首页会退回企业信息首屏', async () => {
    vi.mocked(bannerApi.list).mockImplementation(async (query: any) => ({
      records: [], total: query?.status === 'ENABLED' ? 0 : 2
    }) as any)
    const wrapper = await mountView([navRow()])
    const banner = wrapper.find('[data-banner-row]')
    expect(banner.text()).toContain('未启用')
    expect(banner.text()).not.toContain('展示中')
    expect(banner.text()).toContain('还没有启用中的横幅')
    expect(banner.text()).toContain('企业信息里的首屏介绍')
  })

  it('横幅读数按上线自检读到的站点去读，不跨站点报数', async () => {
    await mountView([navRow()])
    expect(bannerApi.list).toHaveBeenCalledWith(expect.objectContaining({ siteId: 611, status: 'ENABLED' }))
    expect(bannerApi.list).toHaveBeenCalledWith(expect.objectContaining({ siteId: 611 }))
  })
})
