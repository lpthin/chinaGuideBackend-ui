import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Button } from 'ant-design-vue'
import PageBuilderView from '../PageBuilderView.vue'
import { portalPagesApi, type PortalPage } from '../../../api/portalPages'
import { portalSitesApi } from '../../../api/portalSites'
import { themePresetsApi } from '../../../api/themePresets'
import { siteThemeApi } from '../../../api/siteTheme'
import { pagedResult } from '../../../test-utils/pagedResult'

/**
 * 页面搭建视图的两档权限形状（Q-P7-3）。
 *
 * 后端把 `/api/portal/pages` 拆成两码之后，这一页同时服务两种人：
 * - 只持 `portal:page:manage` 的租户管理员：读页、改页面信息、发布、下线；
 * - 另持 `portal:build:manage` 的平台侧：再加新建页、区块装配、结构检查、保存布局、回滚。
 *
 * 这里钉三件事，都是「不钉就会静默变回谎报」的那类：
 * 1. 建站那半的入口对缺码账号**不出现**（出现就是点了收 403）；
 * 2. 读口的请求按码发：缺建设码时 `/portal/blocks` 与 `/portal/theme-presets/tokens` 一次都不发，
 *    而页面清单照发——旧版把五个读口塞进同一个 `Promise.all`，任一 403 会让整页连列表都不加载；
 * 3. 发布/下线/版本历史对租户仍然可用（这条链的最后一拍本来就该合在客户手里）。
 */

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
  }
})

vi.mock('../../../api/portalPages', () => ({
  portalPagesApi: {
    list: vi.fn(),
    get: vi.fn(),
    blocks: vi.fn(),
    statusLabels: vi.fn(),
    changeSourceLabels: vi.fn(),
    preview: vi.fn(),
    publish: vi.fn(),
    translationFreshness: vi.fn(),
    offline: vi.fn(),
    versions: vi.fn(),
    versionsDiff: vi.fn(),
    validate: vi.fn(),
    updateLayout: vi.fn(),
    updateMeta: vi.fn(),
    create: vi.fn(),
    rollback: vi.fn(),
    remove: vi.fn()
  }
}))
vi.mock('../../../api/portalSites', () => ({ portalSitesApi: { listMine: vi.fn() } }))
vi.mock('../../../api/themePresets', () => ({ themePresetsApi: { tokens: vi.fn(), list: vi.fn() } }))
// 站点主题面板挂在同一列（canBuild 才渲），不桩住它就直接拿真 http 去请 /admin/sites/{id}
vi.mock('../../../api/siteTheme', () => ({
  siteThemeApi: { get: vi.fn(), update: vi.fn(), saveSkin: vi.fn(), applySkin: vi.fn() }
}))

const authState = { permissions: [] as string[] }

vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => ({
    get permissions() {
      return authState.permissions
    },
    isSuperAdmin: false,
    hasPermission: (code: string) => authState.permissions.includes(code)
  })
}))

/**
 * 纯透传壳：把 props 里的文案原样吐回文本节点，否则「缺的是哪个码写在明处」
 * 这类断言测的是空气（a-alert 的 message 走 props 而不是 slot）。
 * 按模板里的写法用连字符名注册：`a-drawer` 注册成 `ADrawer` 时 stub 不生效，
 * 组件会当成未知元素渲成 `<a-drawer>`，`findAll('button')` 一条都抓不到。
 */
const PASS_THROUGH = (name: string) => ({
  name,
  props: ['title', 'message', 'type', 'description', 'label', 'size', 'spinning', 'dataSource'],
  template: `<div class="${name}-stub">{{ title }}{{ message }}{{ description }}{{ label }}`
    + '<slot /><slot name="extra" /><slot name="overlay" /></div>'
})

/** 抽屉与模态都要如实按 open 渲：版本历史那一格（回滚按钮）只有渲出来才测得到它在不在 */
const OVERLAY = (name: string) => ({
  name,
  props: ['open', 'title'],
  template: `<div v-if="open" class="${name}-stub">{{ title }}<slot /><slot name="footer" /></div>`
})

const TABLE_STUB = {
  name: 'ATable',
  props: {
    dataSource: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] }
  },
  template:
    '<div class="table-stub"><div v-for="(record, index) in dataSource" :key="index" class="row">'
    + '<template v-for="column in columns" :key="column.key">'
    + '<slot v-if="$slots.bodyCell" name="bodyCell" :column="column" :record="record" /></template></div></div>'
}

const LIST_STUB = {
  name: 'AList',
  props: { dataSource: { type: Array, default: () => [] } },
  template: '<div class="list-stub"><div v-for="(item, index) in dataSource" :key="index" class="list-item">'
    + '<slot name="renderItem" :item="item" /></div></div>'
}

const stubs = {
  'a-button': Button,
  BlockPropsForm: { name: 'BlockPropsForm', props: ['schema', 'model'], template: '<div class="props-stub" />' },
  PortalViewportPreview: { name: 'PortalViewportPreview', props: ['blocks', 'theme'], template: '<div class="preview-stub" />' },
  'a-form': PASS_THROUGH('a-form'),
  'a-form-item': PASS_THROUGH('a-form-item'),
  'a-select': PASS_THROUGH('a-select'),
  'a-spin': PASS_THROUGH('a-spin'),
  'a-empty': PASS_THROUGH('a-empty'),
  'a-alert': PASS_THROUGH('a-alert'),
  'a-card': PASS_THROUGH('a-card'),
  'a-list': LIST_STUB,
  'a-list-item': PASS_THROUGH('a-list-item'),
  'a-tag': PASS_THROUGH('a-tag'),
  'a-space': PASS_THROUGH('a-space'),
  'a-dropdown': PASS_THROUGH('a-dropdown'),
  'a-menu': PASS_THROUGH('a-menu'),
  'a-menu-item': PASS_THROUGH('a-menu-item'),
  'a-divider': PASS_THROUGH('a-divider'),
  'a-input': PASS_THROUGH('a-input'),
  'a-textarea': PASS_THROUGH('a-textarea'),
  'a-input-number': PASS_THROUGH('a-input-number'),
  'a-switch': PASS_THROUGH('a-switch'),
  'a-row': PASS_THROUGH('a-row'),
  'a-col': PASS_THROUGH('a-col'),
  'a-modal': OVERLAY('a-modal'),
  'a-drawer': OVERLAY('a-drawer'),
  'a-table': TABLE_STUB,
  'a-popconfirm': {
    name: 'APopconfirm',
    props: ['title', 'disabled'],
    emits: ['confirm'],
    template: '<span class="popconfirm-stub"><slot /></span>'
  }
}

const PAGE: PortalPage = {
  id: 77,
  siteId: 9,
  title: '常见问题',
  slug: 'geo-q-1',
  pageKind: 'custom',
  status: 'draft',
  version: 3,
  layoutJson: '{"blocks":[{"instanceId":"faq-1","blockKey":"faq-grid","props":{}}]}',
  themeJson: null,
  navVisible: false,
  navSort: 0
} as unknown as PortalPage

async function mountView(permissions: string[]) {
  authState.permissions = permissions
  const wrapper = mount(PageBuilderView, { global: { stubs } })
  await flushPromises()
  return wrapper
}

function buttonMap(wrapper: Awaited<ReturnType<typeof mountView>>) {
  const map = new Map<string, boolean>()
  for (const node of wrapper.findAll('button')) {
    // a-button 会给两字中文按钮插一个空格（「保 存」），比对前先抹掉空白
    map.set(node.text().replace(/\s+/g, ''), node.attributes('disabled') !== undefined)
  }
  return map
}

/** 版本历史要点开才渲：抽屉里只留最新那一格的按钮文案 */
async function openVersionsDrawer(wrapper: Awaited<ReturnType<typeof mountView>>) {
  const trigger = wrapper.findAll('button').find(node => node.text().replace(/\s+/g, '') === '版本历史')
  if (!trigger) throw new Error('版本历史按钮没渲出来')
  await trigger.trigger('click')
  await flushPromises()
  return wrapper.get('.a-drawer-stub')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(portalPagesApi.list).mockResolvedValue(pagedResult([PAGE]))
  vi.mocked(portalPagesApi.get).mockResolvedValue(PAGE)
  vi.mocked(portalPagesApi.statusLabels).mockResolvedValue({ draft: '草稿', published: '已发布' })
  vi.mocked(portalPagesApi.changeSourceLabels).mockResolvedValue({ manual: '人工' })
  vi.mocked(portalPagesApi.preview).mockResolvedValue({ blocks: [], theme: null, path: '/p/geo-q-1', skippedBlocks: [] } as never)
  // 两版才给 diffFrom：单版时「与 X 对比」的 X 是空的，那样这条断言测不到真文案
  vi.mocked(portalPagesApi.versions).mockResolvedValue([
    { versionNo: 3, changeSource: 'manual', note: '搭建器保存', createdAt: '2026-10-04 10:00:00' },
    { versionNo: 2, changeSource: 'manual', note: '搭建器保存', createdAt: '2026-10-03 10:00:00' }
  ] as never)
  vi.mocked(portalPagesApi.blocks).mockResolvedValue([])
  // 给一行真旋钮：清空语义那条用例要点到「清」按钮，字段清单为空时那一行根本不渲
  vi.mocked(themePresetsApi.tokens).mockResolvedValue([{ key: 'colorPrimary', kind: 'COLOR', min: 0, max: 0 }] as never)
  vi.mocked(siteThemeApi.get).mockResolvedValue(
    { id: 9, name: '演示站', themeJson: null, themePresetId: null, themeUpdatedAt: null } as never
  )
  vi.mocked(portalSitesApi.listMine).mockResolvedValue([{ id: 9, code: 'site-9', name: '演示站', domain: null, status: 'enabled', primary: true }])
})

describe('页面搭建：只持读页码的租户管理员', () => {
  it('读口的请求按码发：页面清单照发，建设域那两条一次都不发', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    expect(portalPagesApi.list).toHaveBeenCalledTimes(1)
    expect(portalSitesApi.listMine).toHaveBeenCalledTimes(1)
    expect(portalPagesApi.blocks).not.toHaveBeenCalled()
    expect(themePresetsApi.tokens).not.toHaveBeenCalled()
    // 旧版这里是一个五发 Promise.all：blocks 403 会让整页连列表都不加载，界面就成了「没有页面」
    expect(wrapper.text()).toContain('常见问题')
    wrapper.unmount()
  })

  it('建站那半的入口不出现，缺的是哪个码写在明处', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    const labels = [...buttonMap(wrapper).keys()]
    expect(labels).not.toContain('新建页面')
    expect(labels).not.toContain('添加区块')
    expect(wrapper.text()).not.toContain('↑')
    expect(wrapper.text()).toContain('portal:build:manage')
    expect(wrapper.text()).toContain('这一页对你只到')
    wrapper.unmount()
  })

  it('搭建台的四栏整块不摆，页面信息改成常驻表单；发布/下线/版本历史照常能点', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    const byLabel = buttonMap(wrapper)
    // 缺建设码的人这一屏只该有「页面清单 + 页面信息 + 发布/下线」：区块序列、内容、预览三栏连同
    // 永远禁用的保存/检查结构都不出现（摆一颗点不动的灰按钮只会让人猜为什么点不了）
    expect(byLabel.has('保存')).toBe(false)
    expect(byLabel.has('检查结构')).toBe(false)
    expect(wrapper.find('.preview-stub').exists()).toBe(false)
    expect(byLabel.get('保存页面信息')).toBe(false)
    expect(byLabel.get('发布')).toBe(false)
    expect(byLabel.get('下线')).toBe(false)
    expect(byLabel.get('版本历史')).toBe(false)
    wrapper.unmount()
  })

  it('版本历史里没有「回滚到此版」，对比仍然给', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    const drawer = await openVersionsDrawer(wrapper)
    expect(drawer.text()).toContain('与 3 对比')
    expect(drawer.text()).not.toContain('回滚到此版')
    wrapper.unmount()
  })
})

describe('页面译文过期状态', () => {
  it('译文过期时在发布按钮上方给出提示，并说出是哪种语言', async () => {
    vi.mocked(portalPagesApi.translationFreshness).mockResolvedValue({
      pageId: 77,
      sourceLocale: 'zh-CN',
      staleLocales: ['en'],
      staleLabels: 'English（en）',
      entries: []
    } as never)
    const wrapper = await mountView(['portal:page:manage'])
    expect(wrapper.find('.page-builder__stale').exists()).toBe(true)
    expect(wrapper.text()).toContain('页面译文已过期：English（en）')
    wrapper.unmount()
  })

  it('没有过期语言时不摆提示', async () => {
    vi.mocked(portalPagesApi.translationFreshness).mockResolvedValue({
      pageId: 77,
      sourceLocale: 'zh-CN',
      staleLocales: [],
      staleLabels: '',
      entries: []
    } as never)
    const wrapper = await mountView(['portal:page:manage'])
    expect(wrapper.find('.page-builder__stale').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('页面搭建：另持建设码的平台侧', () => {
  it('区块白名单与样式变量都去取，新建页面与保存回来了', async () => {
    const wrapper = await mountView(['portal:page:manage', 'portal:build:manage'])
    expect(portalPagesApi.blocks).toHaveBeenCalledTimes(1)
    expect(themePresetsApi.tokens).toHaveBeenCalledTimes(1)
    const byLabel = buttonMap(wrapper)
    expect(byLabel.has('新建页面')).toBe(true)
    expect(byLabel.has('添加区块')).toBe(true)
    expect(byLabel.get('保存')).toBe(false)
    expect(byLabel.get('检查结构')).toBe(false)
    expect(wrapper.text()).not.toContain('这一页对你只到')

    const drawer = await openVersionsDrawer(wrapper)
    expect(drawer.text()).toContain('回滚到此版')
    wrapper.unmount()
  })

  it('区块编辑表单只在有建设码时出现', async () => {
    const withBuild = await mountView(['portal:page:manage', 'portal:build:manage'])
    // 表单挂在「选中某个区块」之后（activeBlock 为空时那一格本来就是提示语），先点区块再说
    await withBuild.get('.page-builder__block').trigger('click')
    expect(withBuild.find('.props-stub').exists()).toBe(true)
    withBuild.unmount()

    const readOnly = await mountView(['portal:page:manage'])
    // 缺建设码时区块序列这一栏整块不在屏上：没有可点的区块，也就没有「选中后不给编辑」的半成品面板
    expect(readOnly.find('.page-builder__block').exists()).toBe(false)
    expect(readOnly.find('.props-stub').exists()).toBe(false)
    expect(readOnly.text()).toContain('由平台侧统一维护')
    readOnly.unmount()
  })

  it('本页覆盖清干净后保存发的是空串：null 在那道口是「这一列不动」', async () => {
    vi.mocked(portalPagesApi.get).mockResolvedValue(
      { ...PAGE, themeJson: '{"colorPrimary":"#1B6EF3"}' } as never
    )
    vi.mocked(portalPagesApi.updateLayout).mockResolvedValue({ ...PAGE, version: 4 } as never)
    const wrapper = await mountView(['portal:page:manage', 'portal:build:manage'])
    const clearButton = wrapper.findAll('.page-builder__theme button').find(node => node.text().trim() === '清')
    if (!clearButton) throw new Error('本页主题覆盖那一行的「清」没渲出来')
    await clearButton.trigger('click')
    const saveButton = wrapper.findAll('button').find(node => node.text().replace(/\s+/g, '') === '保存')
    if (!saveButton) throw new Error('保存按钮没渲出来')
    await saveButton.trigger('click')
    await flushPromises()
    expect(portalPagesApi.updateLayout).toHaveBeenCalledWith(77, expect.objectContaining({ themeJson: '' }))
    wrapper.unmount()
  })
})

describe('页面搭建：「全部站点」那一档得说清每一行属于哪一家', () => {
  /**
   * 2026-10-16 走查第 11 条。
   *
   * 一个租户同时有开通站与交付站时，页面列表里两行的标题都叫「首页」，界面上又没有站点那一列——
   * 点错一行，保存下去改的就是另一座站的页。服务端已按站点列表那道闸把候选/归档站的页面圈掉
   * （`PortalPageListSiteScopeTest`），这一档钉的是剩下的那半：留在列表里的每一行要报得出站名。
   */
  const OPEN_SITE = { id: 339, code: 'site-339', name: '滨江开通站', domain: null, status: 'enabled', primary: true }
  const DELIVERY_SITE = { id: 343, code: 'site-343', name: 'walk1016 交付站', domain: null, status: 'enabled', primary: false }
  const DELETED_SITE_PAGE = {
    ...PAGE, id: 88, siteId: 341, title: '首页', slug: 'home'
  } as unknown as PortalPage
  const OPEN_HOME = { ...PAGE, id: 77, siteId: 339, title: '首页', slug: 'home' } as unknown as PortalPage
  const DELIVERY_HOME = { ...PAGE, id: 99, siteId: 343, title: '首页', slug: 'home' } as unknown as PortalPage

  beforeEach(() => {
    vi.mocked(portalSitesApi.listMine).mockResolvedValue([OPEN_SITE, DELIVERY_SITE])
    vi.mocked(portalPagesApi.list).mockResolvedValue(pagedResult([OPEN_HOME, DELIVERY_HOME, DELETED_SITE_PAGE]))
  })

  it('两行同名的「首页」各带自己的站名，且页面清单发的是不带 siteId 的那一发', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    // 两家站 ⇒ 下拉不自动选中，列表就是「全部站点」那一档
    expect(portalPagesApi.list).toHaveBeenCalledWith(expect.objectContaining({ siteId: null }))
    const rows = wrapper.findAll('.list-item').map(node => node.text())
    expect(rows).toHaveLength(3)
    expect(rows.filter(row => row.includes('站点：滨江开通站'))).toHaveLength(1)
    expect(rows.filter(row => row.includes('站点：walk1016 交付站'))).toHaveLength(1)
    wrapper.unmount()
  })

  it('站点行读不进下拉时摆 id，不摆空', async () => {
    const wrapper = await mountView(['portal:page:manage'])
    expect(wrapper.text()).toContain('站点：站点 #341')
    expect(wrapper.text()).not.toContain('站点：undefined')
    wrapper.unmount()
  })
})

/**
 * P4 那一刀（Spec-Q §6 的 P4 行 + Q4 剩下的最后一处裸筛选行）。
 *
 * 这一组钉的是形状，不是像素：像素在这台内置浏览器的后台标签页量不出来（ResizeObserver 不回调，
 * §1.4 那一节记过），所以定列那一条在这里只钉「名称 / 编号 / 动作各占一格、名称那一格说的是后端词表」，
 * 「39～52px 不再漂移」由独立 chromium 窗口的现场读数收（证据在 scratch/specq-p4/）。
 */
describe('页面搭建：筛选行、分区跳转与区块行定列（P4）', () => {
  const scrolled: Element[] = []

  async function mountAttached(permissions = ['portal:page:manage', 'portal:build:manage']) {
    authState.permissions = permissions
    document.body.innerHTML = ''
    const wrapper = mount(PageBuilderView, { attachTo: document.body, global: { stubs } })
    await flushPromises()
    return wrapper
  }

  async function selectFirstPage(wrapper: Awaited<ReturnType<typeof mountAttached>>) {
    const row = wrapper.findAll('.a-list-item-stub')[0]
    if (!row) throw new Error('页面列表那一行没渲出来')
    await row.trigger('click')
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    scrolled.length = 0
    Element.prototype.scrollIntoView = function record(this: Element) {
      scrolled.push(this)
    }
    vi.mocked(portalPagesApi.blocks).mockResolvedValue([
      { blockKey: 'faq-grid', name: '常见问题', category: 'content' }
    ] as never)
  })

  it('筛选与动作走共享组件那一条，不再自己拼一行 a-form', async () => {
    const wrapper = await mountAttached()
    const bar = wrapper.find('.admin-filter-bar')
    expect(bar.exists(), '筛选行没套 FilterBar：这一组里页面搭建是最后一处裸行').toBe(true)
    // 字段靠左、动作靠右是 FilterBar 自己那两个格子，位置不由这一页再写一遍
    expect(bar.findAll('.admin-filter-bar__fields .a-select-stub')).toHaveLength(2)
    const actions = bar.find('.admin-filter-bar__actions')
    // antd 给两字中文按钮自动插一个空格（「刷 新」），比对前先抹掉空白，同 buttonMap 那一处
    // 2026-11-16「页面即栏目」：持 portal:page:manage 的人多一颗「批量新建栏目页」，
    // 它跟建站那半的「新建页面」是两条码（canManagePages / canBuild）
    expect(actions.text().replace(/\s+/g, '')).toBe('刷新批量新建栏目页新建页面')
    wrapper.unmount()
  })

  it('跳转排那四条与四栏读同一份 id：改一栏的 id，跳转排跟着改，不会指到空气', async () => {
    const wrapper = await mountAttached()
    const columns = ['builder-section-pages', 'builder-section-blocks', 'builder-section-content', 'builder-section-preview']
    for (const id of columns) {
      expect(wrapper.find(`#${id}`).exists(), `栏上找不到锚点 ${id}`).toBe(true)
    }
    expect(wrapper.findAll('[data-builder-anchor]').map(node => (node.attributes('href') || '').slice(1)))
      .toEqual(columns)
    wrapper.unmount()
  })

  it('点「区块序列」真的滚到那一栏', async () => {
    const wrapper = await mountAttached()
    await wrapper.findAll('[data-builder-anchor]')[1].trigger('click')
    expect(scrolled).toHaveLength(1)
    expect(scrolled[0].id).toBe('builder-section-blocks')
    wrapper.unmount()
  })

  it('没有页面时跳转排不摆：那一屏四栏根本没渲，跳到哪儿都没定义', async () => {
    vi.mocked(portalPagesApi.list).mockResolvedValue(pagedResult([]))
    const wrapper = await mountAttached()
    expect(wrapper.find('[data-builder-anchors]').exists()).toBe(false)
    expect(wrapper.find('#builder-section-blocks').exists()).toBe(false)
    wrapper.unmount()
  })

  it('区块行三段各占一格：名称说后端词表那句，编号与动作不再跟着名称长短左右跳', async () => {
    const wrapper = await selectFirstPage(await mountAttached())
    const row = wrapper.find('.page-builder__block')
    expect(row.exists(), '选中页面后区块行没渲出来').toBe(true)
    expect(row.find('.page-builder__block-name').text()).toBe('常见问题')
    expect(row.find('.page-builder__block-id').text()).toBe('faq-1')
    expect(row.find('.page-builder__block-ops').text().replace(/\s+/g, '')).toBe('↑↓删')
    wrapper.unmount()
  })
})
