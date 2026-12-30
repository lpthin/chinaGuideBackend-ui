import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { Router } from 'vue-router'
import WorkspaceView from '../WorkspaceView.vue'
import { useAuthStore } from '../../../stores/auth'
import { portalSectionsApi } from '../../../api/portalSections'
import { portalSitesApi } from '../../../api/portalSites'
import { interactionApi } from '../../../api/interaction'
import { routes } from '../../../router'
import { MENU_GROUPS, collectMenuLeaves } from '../../../navigation/workspaceMenu'

/**
 * 侧边菜单（Spec-C §3.1）。
 *
 * 这个视图以前手写 19 个 portal 菜单项 + 两张中文映射表，视图与路由各写一份真相，
 * 于是改一处忘另一处。现在它只渲染 `navigation/workspaceMenu.ts` 生成的段，
 * 用例要钉的是**渲染结果真的按身份分了家**（模块级的规则在 workspace-menu.spec.ts 里钉）：
 * 超管看到两段、租户只看到自己那段，而且界面上不再有「两个栏目管理」。
 */

vi.mock('../../../api/portalSections', () => ({
  portalSectionsApi: { list: vi.fn(), summary: vi.fn(), adminList: vi.fn(), adminUpdate: vi.fn() }
}))

vi.mock('../../../api/portalSites', () => ({
  portalSitesApi: { listMine: vi.fn() }
}))

vi.mock('../../../api/notifications', () => ({
  notificationsApi: { unreadCount: vi.fn().mockResolvedValue({ total: 0 }) }
}))

vi.mock('../../../api/portal', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/portal')>()
  return {
    ...actual,
    portalMessageApi: { ...actual.portalMessageApi, stats: vi.fn().mockResolvedValue({ unread: 0 }) },
    guestbookApi: { ...actual.guestbookApi, stats: vi.fn().mockResolvedValue({ pendingCount: 0 }) }
  }
})

vi.mock('../../../api/interaction', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/interaction')>()
  return {
    ...actual,
    interactionApi: {
      config: vi.fn(),
      saveConfig: vi.fn(),
      comments: vi.fn(),
      moderate: vi.fn(),
      moderateBatch: vi.fn(),
      stats: vi.fn(),
      seedTasks: vi.fn()
    }
  }
})

// 布局类 stub 必须渲染默认插槽并带上组件名，否则嵌套的 header/sider/content/breadcrumb 既不会出现在 wrapper 里，也无法按名称查找到
const layoutStub = (name: string) => ({ name, template: '<div><slot /></div>' })

const MENU_STUBS = {
  // Spec-H H-1b：视图把「哪几组开着」按段喂给两个 `<a-menu>`，所以 stub 要把 openKeys 收成 prop
  // 并落到 data-open 上——这样用例能直接读出「租户段开了哪几组」，而不是靠整页文字猜。
  'a-menu': {
    name: 'AMenu',
    props: ['openKeys', 'selectedKeys'],
    template: '<div class="menu-stub" :data-open="(openKeys || []).join(\',\')"><slot /></div>'
  },
  'a-menu-item': { name: 'AMenuItem', template: '<div class="menu-item-stub"><slot /></div>' },
  // Spec-H H-1a：组从 `<a-menu-item-group>`（静态标题）换成 `<a-sub-menu>`（可收合）。
  // stub 同样要渲染 title 槽 + 默认槽，否则组名与组里的项在这份用例里一起消失。
  'a-sub-menu': {
    name: 'ASubMenu',
    props: ['title'],
    template: '<div class="menu-group-stub ant-submenu-stub"><div class="menu-group-title"><slot name="title" /></div><slot /></div>'
  },
  // Spec-H Q6-a / Q5-a：组头小字与「热词库（搜索联想）」那半句都换成 tooltip。
  // stub 必须把默认槽渲出来（否则界面上的组名与项名在这份用例里直接消失），
  // 并把 title 落到 data-tip 上，好让用例能判「说明确实还在，只是换了地方」。
  'a-tooltip': {
    name: 'ATooltip',
    props: ['title', 'placement'],
    template: '<span class="tooltip-stub" :data-tip="title"><slot /></span>'
  },
  // Spec-H H-2：搜索框要能**真打字**。stub 用原生 `<input>` 并把 input 事件转成 antd 那条
  // `update:value`，这样 `setValue()` 走的仍是浏览器的事件链，父组件的 v-model 是真被驱动的，
  // 不是把查询串当 prop 塞进去（那等于用例替界面造假数据）。
  'a-input': {
    name: 'AInput',
    props: ['value', 'placeholder'],
    emits: ['update:value'],
    template: '<input class="menu-search-stub" :value="value" :placeholder="placeholder" @input="$emit(\'update:value\', $event.target.value)" />'
  },
}

const TENANT_CODES = ['portal:siteinfo:manage', 'portal:page:manage', 'media:manage', 'analytics:view', 'portal:ticket:submit', 'case:manage', 'content:output:view']

/**
 * 租户档（超管选中租户 / 租户管理员）看得见的组。
 * 2026-12-11 W-10 修正：超管切进租户视角时「搭建与设置」组不再整组退场（页面搭建要能点到），
 * 组内只有 requiresSuperAdmin 的叶子（门户上线）退场；真正的租户管理员（非超管）仍看不到这一组。
 * 这里按「超管选中租户」这一档取全租户段组名。
 */
const TENANT_VISIBLE_GROUPS = MENU_GROUPS.filter(group => group.domain === 'tenant')

/**
 * 「满权限」那份码表：从路由 meta 现取，不手抄。
 * 用来把 11 个组全部渲出来数一颗不少的 SubMenu（Spec-H H-1a 的判据是「组数 = 轨道图标数」）。
 */
const ALL_CODES = Array.from(
  new Set(collectMenuLeaves(routes).map(leaf => leaf.permission).filter(Boolean) as string[])
)

const SUPER_USER = { username: 'admin', roles: ['SUPER_ADMIN'], permissions: ALL_CODES }

function mountView(user: Record<string, any>, selectedTenantId: number | null = null) {
  const auth = useAuthStore()
  auth.accessToken = 'token'
  auth.user = user as any
  // 默认不设置租户 ID，进入平台模式（只显示平台段）
  auth.selectedTenantId = selectedTenantId
  return mount(WorkspaceView, {
    global: {
      stubs: {
        'a-layout': layoutStub('ALayout'),
        'a-layout-header': layoutStub('ALayoutHeader'),
        'a-layout-content': layoutStub('ALayoutContent'),
        'a-layout-sider': layoutStub('ALayoutSider'),
        'a-breadcrumb': layoutStub('ABreadcrumb'),
        'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
        ...MENU_STUBS,
        'a-dropdown': true,
        'a-divider': true,
        'a-avatar': true,
        'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
        'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
        // 站点停用弹窗：antd 的 Modal 会 Teleport，用例里换成「open 才渲染」的替身；
        // 按钮也要渲出默认槽，否则弹窗里那颗「去站点清单启用」在用例里没有字
        'a-modal': {
          name: 'AModal',
          props: ['open', 'title'],
          template: '<div v-if="open" class="modal-stub"><div class="modal-title">{{ title }}</div><slot /><slot name="footer" /></div>'
        },
        'a-button': { name: 'AButton', template: '<button class="btn-stub"><slot /></button>' },
        'router-view': true,
        'router-link': true,
        TenantSwitcher: true
      }
    }
  })
}

describe('WorkspaceView 侧边菜单', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // 开合与整栏折叠现在会读写 localStorage（H-1b / Q3-a）：不清的话，上一条留下的偏好会决定这一条的默认态
    localStorage.removeItem('nav_open_groups')
    localStorage.removeItem('nav_sider_collapsed')
    ;(portalSectionsApi.list as any).mockResolvedValue([
      { key: 'news', contentEntry: 'article', enabled: true, hasPublishedPage: true },
      { key: 'cases', contentEntry: 'case', enabled: true, hasPublishedPage: true },
      { key: 'about', contentEntry: 'company', enabled: true, hasPublishedPage: true },
      { key: 'jobs', contentEntry: 'job', enabled: true, hasPublishedPage: true }
    ])
    // 默认按「读者互动未开通」返回；需要验证菜单出现时单独覆盖
    ;(interactionApi.config as any).mockResolvedValue({ aiCommentEnabled: 0, virtualLikeEnabled: 0 })
  })

  it('平台模式（默认状态）：显示平台段与「工作台」固定入口，不显示租户段和下方工单入口', async () => {
    const wrapper = mountView({
      username: 'admin',
      roles: ['SUPER_ADMIN'],
      permissions: ['portal:build:manage', 'portal:build:section', 'portal:siteinfo:manage', 'media:manage', 'analytics:view']
    })
    await flushPromises()
    const text = wrapper.text()
    // 平台模式：只显示平台段
    expect(text).not.toContain('客户日常')
    expect(text).toContain('平台管理')
    // 平台档的首页就是跨客户总览，固定项「工作台」必须留着；下方那颗工单入口仍在平台档退场。
    // 判菜单项而不是整页文字：顶栏品牌名是「内容工作台」（APP_SHORT_NAME），整页 text 里天然带着「工作台」三个字
    const menuItemTexts = wrapper.findAll('.menu-item-stub').map(node => node.text())
    expect(menuItemTexts).toContain('工作台')
    expect(text).not.toContain('联系平台')
    expect(text).not.toContain('平台工单队列')
    // 平台段的项应该还在
    // M-P4：建站主线的一级入口换成了「新建站点」向导，「前采需求单」从菜单退出（路由还在）
    expect(text).toContain('新建站点')
    expect(text).not.toContain('前采需求单')
    expect(text).toContain('站点清单')
    expect(text).not.toContain('建站流水线')
    expect(text).not.toContain('栏目管理')
    expect(text).not.toContain('建站工作台')
  })

  it('顶栏消息铃铛：平台模式只数平台待办未读', async () => {
    const { notificationsApi } = await import('../../../api/notifications')
    const { portalMessageApi } = await import('../../../api/portal')
    ;(notificationsApi.unreadCount as any).mockResolvedValue({ total: 5 })
    ;(portalMessageApi.stats as any).mockResolvedValue({ unread: 9 })
    const wrapper = mountView(SUPER_USER)
    await flushPromises()
    expect(wrapper.find('.badge-stub').attributes('data-count')).toBe('5')
    expect(portalMessageApi.stats).not.toHaveBeenCalled()
  })

  it('顶栏消息铃铛：租户视角合计站内信未读与留言待回复', async () => {
    const { notificationsApi } = await import('../../../api/notifications')
    const { portalMessageApi, guestbookApi } = await import('../../../api/portal')
    ;(notificationsApi.unreadCount as any).mockResolvedValue({ total: 99 })
    ;(portalMessageApi.stats as any).mockResolvedValue({ unread: 2 })
    ;(guestbookApi.stats as any).mockResolvedValue({ pendingCount: 3 })
    const wrapper = mountView(SUPER_USER, 15)
    await flushPromises()
    expect(wrapper.find('.badge-stub').attributes('data-count')).toBe('5')
    expect(notificationsApi.unreadCount).not.toHaveBeenCalled()
    expect(portalMessageApi.stats).toHaveBeenCalledWith(15)
    expect(guestbookApi.stats).toHaveBeenCalledWith(15)
  })

  it('租户模式（超管选中租户）：只看租户段，平台段一项不出现', async () => {
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = {
      username: 'admin',
      roles: ['SUPER_ADMIN'],
      permissions: ['portal:build:manage', 'portal:build:section', 'portal:siteinfo:manage', 'media:manage', 'analytics:view']
    } as any
    auth.selectedTenantId = 15  // 选中租户，进入租户模式
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const text = wrapper.text()
    // 段标题「租户日常」已删（拍板：顶栏那颗「平台/租户」切换就是范围声明，菜单里不重复念）
    expect(text).not.toContain('客户日常')
    // 平台段整块退场
    expect(text).not.toContain('平台管理')
    expect(wrapper.find('[data-tip="日常：填内容、看效果"]').exists()).toBe(false)
    expect(wrapper.find('[data-tip="超级管理员动作：建站、开栏目、改样式、跑探测"]').exists()).toBe(false)
    // Spec-C P3：「建站流水线」整页删除（主线收进需求单详情），菜单里它必须随之绝迹——
    // 留着就是一条点了 404 的假入口
    expect(text).not.toContain('建站流水线')
    expect(text).not.toContain('新建站点')
    // 2026-11-16 拍板：文章分类这一层删掉（页面即栏目），菜单里它必须随之绝迹
    expect(text).not.toContain('文章分类')
    expect(text).toContain('文章列表')
    // 2026-12-11 W-10：超管选中租户时保留「搭建与设置」组（页面搭建/站点设置要能点到），
    // 只有 requiresSuperAdmin 的叶子（门户上线）与未登记的旧入口退场
    expect(text).toContain('搭建与设置')
    expect(text).toContain('站点设置')
    expect(text).toContain('页面搭建')
    expect(text).not.toContain('门户上线')
    expect(text).not.toContain('栏目管理')
    expect(text).not.toContain('建站工作台')
  })

  it('租户只看到自己那一段：建设项与系统项一项都不出现', async () => {
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const text = wrapper.text()
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(text).not.toContain('平台管理')
    expect(items).not.toContain('新建站点')
    expect(items).not.toContain('栏目开通')
    expect(items).not.toContain('页面搭建')
    // 2026-12 导航收口：栏目页不再单列，从内容工作台的「栏目页」卡片进入
    expect(items).not.toContain('栏目页')
    expect(items).not.toContain('站点清单')
    expect(items).not.toContain('模型配置')
    // 该看的还在：AI 写稿那组、站点资料、以及固定在菜单最下方的「联系平台」
    expect(text).toContain('AI 写稿')
    expect(items).toContain('站点资料')
    expect(items).toContain('联系平台')
  })

  it('栏目没开通时，招聘管理从菜单里退场（词表驱动，不是前端常量）', async () => {
    ;(portalSectionsApi.list as any).mockResolvedValue([
      { key: 'news', contentEntry: 'article', enabled: true, hasPublishedPage: true }
    ])
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(items).not.toContain('招聘管理')
    expect(items).toContain('文章列表')
    // 2026-12 导航收口：站点资料不声明 contentEntry，可见性只由码决定，不被词表读取连坐
    expect(items).toContain('站点资料')
    // 2026-11 导航收口（7 颗 → 3 颗）：热词库已收进「写稿工作台」的页内 tab，菜单里只剩合并后的入口
    expect(items).not.toContain('热词库')
    expect(items).toContain('写稿工作台')
  })

  it('栏目开关开着但本站没有已发布页时，招聘管理同样不显示（开着 ≠ 真开通）', async () => {
    // 新站默认六栏全开，但招聘页一直没发布：租户点进招聘管理也是空的，菜单里不该摆这一项
    ;(portalSectionsApi.list as any).mockResolvedValue([
      { key: 'news', contentEntry: 'article', enabled: true, hasPublishedPage: true },
      { key: 'jobs', contentEntry: 'job', enabled: true, hasPublishedPage: false }
    ])
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(items).not.toContain('招聘管理')
    expect(items).toContain('文章列表')
    expect(items).toContain('站点资料')
  })

  it('栏目开着且本站已有已发布页时，招聘管理正常显示', async () => {
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(items).toContain('招聘管理')
  })

  it('每一项只渲染一次，且渲染出来的项数等于可见叶子数（视图不再手抄第二份清单）', async () => {
    // 设置租户 ID，让超管进入租户模式（这样才有固定项）
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    // 租户档：平台段的项（新建网站、栏目开通）一项不许出现；租户段的项各只渲染一次（视图不手抄第二份清单）
    expect(items).not.toContain('新建站点')
    expect(items).not.toContain('栏目开通')
    expect(items.filter(label => label === '文章列表')).toHaveLength(1)
    expect(items.filter(label => label === '站点资料')).toHaveLength(1)
    expect(new Set(items).size).toBe(items.length)
    // 工作台（固定在最上方）+ 平台工单队列（超管固定在最下方）也在同一批渲染里。
    // 超管跳过权限检查，所以能看到需要 `portal:build:review` 的「平台工单队列」。
    expect(items).toContain('工作台')
    expect(items).toContain('平台工单队列')
  })

  it('Spec-H H-6：同一颗位置按角色换标题，超管那一屏不再有两个通向同一张表的入口', async () => {
    // 设置租户 ID，让超管进入租户模式（这样才有底部固定项）
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const superWrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const superItems = superWrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(superItems).toContain('平台工单队列')
    expect(superItems).not.toContain('联系平台')
    // 队列以前同时在「平台质量」组和菜单最下方各挂一颗（同一个 SupportTicketView 的两个 mode）；
    // 现在只剩下方那一颗。租户档下平台段整块退场，「改版工单」（平台段）也不出现，
    // 「工单」这一族在租户档界面上就是「平台工单队列」一颗。
    expect(superItems.filter(label => label.includes('工单'))).toEqual(['平台工单队列'])
    expect(superItems[superItems.length - 1]).toBe('平台工单队列')

    const tenantWrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const tenantItems = tenantWrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    expect(tenantItems[tenantItems.length - 1]).toBe('联系平台')
    expect(tenantItems).not.toContain('平台工单队列')
    // H-6 给这一颗补的那句 desc 是在界面上说得出话的（tooltip），不是只写进路由没人看：
    // 它同时是「租户搜『工单』能找到这一项」的命中面。
    expect(tenantWrapper.find('[data-tip*="提交工单"]').exists()).toBe(true)
  })

  it('Spec-H H-1a：组渲成可收合的 SubMenu；租户档轨道只有租户段的组，平台档只有平台段的', async () => {
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const tenantLabels = TENANT_VISIBLE_GROUPS.map(group => group.label)
    expect(wrapper.findAll('.menu-group-title').map(node => node.text().trim())).toEqual(tenantLabels)
    // 收起只藏子项，组名一颗不许少；顺序 = 组表里租户段的顺序
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(tenantLabels.length)

    // 平台档（不选租户）：轨道换成平台段那 6 组，租户段的组一颗不许在
    const platformWrapper = mountView(SUPER_USER)
    await flushPromises()
    const platformLabels = MENU_GROUPS.filter(group => group.domain === 'platform').map(group => group.label)
    expect(platformWrapper.findAll('.menu-group-title').map(node => node.text().trim())).toEqual(platformLabels)

    // 租户这一侧：真实那份码表（TENANT_CODES）判完权限后只剩租户段的组。
    // 这里不写死「5」：组数随栏目开通态与授权而变（上一档用例已经在钉「平台项一项都不出现」），
    // 这一条要钉的是「租户看到的每一组都属于租户段」+「一颗组名都不许是平台段的」。
    const tenantOnlyWrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const rendered = tenantOnlyWrapper.findAll('.menu-group-title').map(node => node.text().trim())
    expect(rendered.length).toBeGreaterThan(0)
    expect(rendered.filter(label => !tenantLabels.includes(label))).toEqual([])
    expect(tenantOnlyWrapper.text()).not.toContain('平台管理')
  })

  it('Spec-H H-1b：开合按段喂给菜单；租户档只渲染租户段，但平台段已存的开合键不被抹掉', async () => {
    localStorage.setItem('nav_open_groups', JSON.stringify(['article', 'billing']))
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const menus = wrapper.findAllComponents({ name: 'AMenu' })
    const tenant = menus.find(node => node.attributes('data-domain') === 'tenant')!
    // 租户档：平台段整块不渲染，但开合表里它那一键还得留着（切回平台档时要还原）
    expect(menus.find(node => node.attributes('data-domain') === 'platform')).toBeUndefined()
    expect(tenant.attributes('data-open')).toBe('article')

    // antd 的 update:openKeys 只带**这一个菜单**认识的键。直接拿它覆盖全局开合表 = 平台段那键被抹掉。
    tenant.vm.$emit('update:openKeys', ['content'])
    await nextTick()
    expect(tenant.attributes('data-open')).toBe('content')
    // 落盘那份按组表顺序，不按点击顺序（否则用例钉不住、刷新后顺序还会漂）
    expect(JSON.parse(localStorage.getItem('nav_open_groups') as string)).toEqual(['content', 'billing'])
  })

  it('Spec-H Q3-a：整栏折叠是偏好，按一下就记住；组开合没存过时才用默认策略', async () => {
    const wrapper = mountView(SUPER_USER)
    await flushPromises()
    // 没存过 → 首屏一组都不开（路由是 '/'，不在任何组里；进了某一组才会开那一组）
    expect(wrapper.findAllComponents({ name: 'AMenu' })
      .filter(node => node.attributes('data-domain'))
      .every(node => node.attributes('data-open') === '')).toBe(true)

    await wrapper.find('.collapse-btn').trigger('click')
    expect(localStorage.getItem('nav_sider_collapsed')).toBe('1')
    await wrapper.find('.collapse-btn').trigger('click')
    expect(localStorage.getItem('nav_sider_collapsed')).toBe('0')
  })

  // ══════════════ Spec-H P2：菜单搜索框（H-2 / Q10-a）══════════════
  // 命中规则本身（哪些文字参与命中、组说明为什么不参与）在 navigation/__tests__/nav-state.spec.ts
  // 里钉纯函数；这一档只钉界面这三件事：真打字能换成命中列表、没命中要明说、命中项点得进去。

  /** 从 stub 的 input 真输入；setValue 走的是 DOM 的 input 事件 ⇒ 父组件 v-model 真被驱动 */
  async function typeIntoMenuSearch(wrapper: ReturnType<typeof mountView>, text: string) {
    await wrapper.find('input.menu-search-stub').setValue(text)
    await nextTick()
  }

  /** 读输入框里显示的那串字（判的是界面上的值，不是组件内部状态） */
  function menuSearchValue(wrapper: ReturnType<typeof mountView>): string {
    return (wrapper.find('input.menu-search-stub').element as HTMLInputElement).value
  }

  it('Spec-H H-2：输入「引用」→ 只剩含「引用」的项 + 其组名，树与别的组一起退场', async () => {
    // 设置租户 ID，让超管进入租户模式（这样菜单才有租户段）
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    expect(wrapper.find('input.menu-search-stub').exists()).toBe(true)
    expect(wrapper.find('input.menu-search-stub').attributes('placeholder')).toBe('搜索栏目')
    // 搜之前是完整的树：租户档只有租户段里租户视角看得见的组（超管专属组整组退场）
    const tenantGroupCount = TENANT_VISIBLE_GROUPS.length
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(tenantGroupCount)

    await typeIntoMenuSearch(wrapper, '引用')
    const items = wrapper.findAll('.menu-item-stub').map(node => node.text().trim())
    // 命中面跟着档走：「品牌引用探测」在平台段，租户档搜不到它；
    // 2026-12-26 引用与来源并入经营大盘后，靠项说明里的「引用与来源」命中经营大盘
    expect(items).toHaveLength(1)
    // 判据的后半句：每一项都带着它属于哪一组（不然命中两条看不出来源）
    // 命中面含项说明：经营大盘的项名不含「引用」，靠说明里的「引用与来源」命中
    expect(items).toContain('经营大盘AI 增长')
    // 「只剩」：两段树这时一项都不该在（组、组标题、段标题全部退场）
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(0)
    expect(wrapper.findAll('.menu-group-title')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('客户日常')
  })

  it('Spec-H H-2：没有命中要明说「没有这一项」，不许留一片空白', async () => {
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    await typeIntoMenuSearch(wrapper, '一定不存在的栏目名字')
    expect(wrapper.findAll('.menu-item-stub')).toHaveLength(0)
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(0)
    const empty = wrapper.find('[data-testid="menu-search-empty"]')
    expect(empty.exists()).toBe(true)
    expect(empty.text()).toBe('没有「一定不存在的栏目名字」这一项')
  })

  it('Spec-H H-2：清空搜索回到树，而且开合表一个字没被搜索改过', async () => {
    localStorage.setItem('nav_open_groups', JSON.stringify(['article']))
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    await typeIntoMenuSearch(wrapper, '引用')
    await typeIntoMenuSearch(wrapper, '   ')
    // 只剩空格 = 没在搜（否则用户清了字却对着一片空白）
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(TENANT_VISIBLE_GROUPS.length)
    // 命中列表走的是「不展开组」那条路（见 WorkspaceView 里那段偏离说明）：偏好不该被一次搜索改掉
    expect(JSON.parse(localStorage.getItem('nav_open_groups') as string)).toEqual(['article'])
  })

  it('Spec-H H-2：点命中项跳得过去，跳完回到树并且把目标那一组开着', async () => {
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    await typeIntoMenuSearch(wrapper, '引用')

    // setup.ts 里那份路由是空表（`routes: []`），直接 push 会 reject；
    // 也不能再装第二只 router（vue-router 的 install 定义 `$route` 是不可重定义的，第二次 use 直接抛）。
    // 所以拿**视图正在用的那一只**补一条能吃 /workspace/** 的路由：跳的仍是组件里那条 push。
    const testRouter = (wrapper.vm as unknown as { $router: Router }).$router
    testRouter.addRoute({ path: '/workspace/:pathMatch(.*)*', name: 'spec-workspace', component: { template: '<div />' } })

    const hitsMenu = wrapper.findAllComponents({ name: 'AMenu' })
      .find(node => (node.attributes('class') || '').includes('sidebar-menu--hits'))!
    // antd 的菜单点击事件带的是那一项的 key，这里发的是真实形状（不是替界面猜一个）
    hitsMenu.vm.$emit('click', { key: 'portal/analytics' })
    await flushPromises()

    expect(testRouter.currentRoute.value.path).toBe('/workspace/portal/analytics')
    // 跳完不留搜索态：树回来了，而且「选中了却看不见」不能发生 ⇒ 目标组被打开
    expect(wrapper.findAll('.ant-submenu-stub').length).toBeGreaterThan(0)
    const tenant = wrapper.findAllComponents({ name: 'AMenu' })
      .find(node => node.attributes('data-domain') === 'tenant')!
    expect(tenant.attributes('data-open')).toBe('site-effect')
    expect(menuSearchValue(wrapper)).toBe('')
    testRouter.removeRoute('spec-workspace')
  })

  it('Spec-H H-2：折叠成图标轨时搜索框与命中列表一起退场（窄轨放不下输入框）', async () => {
    // 设置租户 ID，让超管进入租户模式
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    await typeIntoMenuSearch(wrapper, '引用')
    expect(wrapper.findAll('.menu-item-stub')).toHaveLength(1)

    await wrapper.find('.collapse-btn').trigger('click')
    expect(wrapper.find('input.menu-search-stub').exists()).toBe(false)
    // 折叠态回到树（图标轨 + hover 弹层才是那一档的找法）：命中列表那一整块窄轨里放不下，
    // 连「没有这一项」那行也不该留在窄轨里（`.menu-item-stub` 两种形状都在用，判不出是谁，
    // 所以这里钉的是命中列表那个菜单本身退场 + 组重新数得出租户段那一整排）。
    expect(wrapper.find('.sidebar-menu--hits').exists()).toBe(false)
    expect(wrapper.find('[data-testid="menu-search-empty"]').exists()).toBe(false)
    expect(wrapper.findAll('.ant-submenu-stub')).toHaveLength(TENANT_VISIBLE_GROUPS.length)

    await wrapper.find('.collapse-btn').trigger('click')
    // 展开后那份输入还在，用户没被折叠那一下清掉搜索
    expect(menuSearchValue(wrapper)).toBe('引用')
    expect(wrapper.findAll('.menu-item-stub')).toHaveLength(1)
  })

  // ══════════════ 平台模式 vs 租户模式 ═══════════════
  // 平台模式（selectedTenantId = null）：只显示平台段
  // 租户模式（selectedTenantId 有值）：只显示租户段 + 固定项

  it('平台模式：显示平台段与「工作台」入口，不显示租户段和下方工单入口', async () => {
    // mountView 默认 selectedTenantId = null，即平台模式
    const wrapper = mountView(SUPER_USER)
    await flushPromises()
    const text = wrapper.text()
    // 平台模式：只显示平台段
    expect(text).not.toContain('客户日常')
    expect(text).toContain('平台管理')
    // 平台档首页就是跨客户总览，「工作台」固定入口必须留着；下方工单那颗仍退场
    expect(wrapper.findAll('.menu-item-stub').map(node => node.text())).toContain('工作台')
    expect(text).not.toContain('联系平台')
    expect(text).not.toContain('平台工单队列')
  })

  it('租户模式：只显示租户段 + 固定项，平台段不显示', async () => {
    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = SUPER_USER as any
    auth.selectedTenantId = 15
    
    const wrapper = mount(WorkspaceView, {
      global: {
        stubs: {
          'a-layout': layoutStub('ALayout'),
          'a-layout-header': layoutStub('ALayoutHeader'),
          'a-layout-content': layoutStub('ALayoutContent'),
          'a-layout-sider': layoutStub('ALayoutSider'),
          'a-breadcrumb': layoutStub('ABreadcrumb'),
          'a-breadcrumb-item': { name: 'ABreadcrumbItem', template: '<span><slot /></span>' },
          ...MENU_STUBS,
          'a-button': true,
          'a-dropdown': true,
          'a-divider': true,
          'a-avatar': true,
          'a-badge': { name: 'ABadge', props: ['count'], template: '<span class="badge-stub" :data-count="count"><slot /></span>' },
          'a-space': { name: 'ASpace', template: '<div class="a-space-stub"><slot /></div>' },
          'router-view': true,
          'router-link': true,
          TenantSwitcher: true
        }
      }
    })
    await flushPromises()
    const text = wrapper.text()
    // 租户模式：只显示租户段（段标题「租户日常」已删），平台段整块退场
    expect(text).not.toContain('客户日常')
    expect(text).not.toContain('平台管理')
    // 固定项也显示
    expect(text).toContain('工作台')
    expect(text).toContain('平台工单队列')
  })
})

/**
 * 顶栏「查看前端」（2026-11-17 现场：租户点开看到的是空壳占位站）。
 *
 * 一次交付在同一租户下会留下占位站 + 选中站两类 enabled 行：占位站 id 更小、域名带
 * `placeholder.`，按 id 最小或第一条 enabled 取都会打开它。主站判序在后端，
 * `/api/portal/sites` 的 `primary` 就是客户点头交付的那一套；这一档钉前端真的按它打开。
 */
describe('顶栏「查看前端」打开客户自己那一套站', () => {
  const PLACEHOLDER_SITE = {
    id: 1132, code: 'china-survival-guide', name: 'China Survival Guide',
    domain: 'placeholder.chinasurevivalguide.com', status: 'enabled', primary: false
  }
  const DELIVERY_SITE = {
    id: 1146, code: 'brief-1690-a2-c2', name: 'China Survival Guide',
    domain: 'chinasurevivalguide.com', status: 'enabled', primary: true
  }

  let openSpy: ReturnType<typeof vi.spyOn>
  let tab: { close: ReturnType<typeof vi.fn>, location: { href: string } }

  beforeEach(() => {
    tab = { close: vi.fn(), location: { href: '' } }
    openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    ;(portalSitesApi.listMine as any).mockResolvedValue([PLACEHOLDER_SITE, DELIVERY_SITE])
  })

  afterEach(() => {
    openSpy.mockRestore()
  })

  async function clickViewPortal() {
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    await flushPromises()
    const link = wrapper.findAll('a').find(node => node.text() === '查看前端')
    expect(link).toBeTruthy()
    await link!.trigger('click')
    await flushPromises()
    wrapper.unmount()
  }

  it('按 primary 打开交付站，本地带 ?site= 让门户认得出是哪一家', async () => {
    await clickViewPortal()
    expect(openSpy).toHaveBeenCalledWith('about:blank', '_blank')
    expect(tab.location.href).toBe(`${window.location.origin}/?site=brief-1690-a2-c2`)
    // 占位站那一行 id 更小，但这一次不许落在它上面
    expect(tab.location.href).not.toContain('china-survival-guide')
    expect(tab.close).not.toHaveBeenCalled()
  })

  it('这家没有站点时关掉空窗口并给出中文提示，而不是把人丢进后台上', async () => {
    ;(portalSitesApi.listMine as any).mockResolvedValue([])
    await clickViewPortal()
    expect(tab.close).toHaveBeenCalled()
    expect(tab.location.href).toBe('')
  })

  it('站点停用时弹窗说明整站 404，并给出去站点清单启用的入口', async () => {
    ;(portalSitesApi.listMine as any).mockResolvedValue([
      { id: 9001, code: 'henan-xifei', name: '河南析飞', domain: '', status: 'disabled', primary: true }
    ])
    const wrapper = mountView(SUPER_USER)
    // 平台档（没选客户）会在读到站点之前就退回；这一条要验的是「选客户后遇到停用站」
    useAuthStore().selectedTenantId = 1
    await flushPromises()
    const link = wrapper.findAll('a').find(node => node.text() === '查看前端')
    await link!.trigger('click')
    await flushPromises()

    expect(tab.close).toHaveBeenCalled()
    const modal = wrapper.find('.modal-stub')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('站点已停用')
    expect(modal.text()).toContain('河南析飞')
    expect(modal.text()).toContain('整站 404')
    expect(modal.text()).toContain('去站点清单启用')
    wrapper.unmount()
  })
})

/**
 * #233：超管那把「换租户」的把手，挂在所有后台页共用的这个外壳顶栏上。
 * 因为每一个鉴权后台页都是 /workspace 的 children（见 router/__tests__/tenant-scope-reachability.spec.ts
 * 钉住的那条不变式），所以「外壳有把手」就等于「每一个后台页都够得着把手」。这里直接按身份验渲染结果。
 */
describe('换租户把手按身份出现在外壳顶栏', () => {
  it('超管：外壳渲染 TenantSwitcher（他才有换租户看数据的资格）', () => {
    const wrapper = mountView({ username: 'admin', roles: ['SUPER_ADMIN'], permissions: TENANT_CODES })
    expect(wrapper.findComponent({ name: 'TenantSwitcher' }).exists()).toBe(true)
  })

  it('普通租户：这把把手不出现（他的租户由登录态定，不该被界面上的下拉改动）', () => {
    const wrapper = mountView({ username: 'siteadmin', roles: ['SITE_ADMIN'], permissions: TENANT_CODES })
    expect(wrapper.findComponent({ name: 'TenantSwitcher' }).exists()).toBe(false)
  })
})
