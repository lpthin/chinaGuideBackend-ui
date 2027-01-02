import { describe, it, expect } from 'vitest'
import { routes } from '../../router'
import {
  MENU_BOTTOM_ROUTES,
  MENU_EXCLUDED,
  MENU_GROUPS,
  MENU_GROUP_BY_ROUTE,
  MENU_ITEM_ORDER,
  bottomMenuLeaf,
  buildMenuSections,
  collectMenuLeaves,
  findMenuOrphanRoutes,
  leafVisible,
  menuCrumb,
  menuIcon,
  selectedMenuKey
} from '../workspaceMenu'
import { menuGroupGlyph } from '../menuGroupGlyphs'
import { isInteractionOpen } from '../../api/interaction'

/**
 * 菜单唯一真相（Spec-C §3.1）。
 *
 * 这个文件要钉的不是「今天有哪几项」，而是那三条会让菜单再次烂掉的路径：
 * 1. 第二份菜单清单（视图手抄一遍 → 改名只改一处）；
 * 2. 菜单显隐判的权限码与路由守卫判的不是同一个（看得见、点进去 403）；
 * 3. 建设项与租户内容项混排在同一组（用户不知道哪一步、哪个入口）。
 *
 * 断言全部从**路由表**出发反推，不写死「应当有哪几项」的清单：加了页面就必然进菜单，
 * 忘了分组会被「漏挂」用例判红（问题八裁决：视图做完了得有人进得去）。
 */

const leaves = collectMenuLeaves(routes)
const grouped = leaves.filter(leaf => leaf.group)

/**
 * 「词表说这些栏目都开着」那一份读到的结果。
 *
 * 组表里的每一项都要能真的点进去，所以凡声明了 contentEntry 的项都得给上对应的开通值；
 * 故意不留 null——null 现在表示「没读到」，而没读到是要少摆几项的（另一条用例单独钉）。
 */
const ALL_OPEN = new Set(grouped.flatMap(leaf => (leaf.contentEntry ? [leaf.contentEntry] : [])))

/** 超管：全部码都有 */
const SUPER = {
  isSuperAdmin: true,
  hasPermission: () => true,
  openContentEntries: ALL_OPEN,
  readerInteractionOpen: true
}

/**
 * 租户侧角色：只给「内容与日常维护」那一组码，故意一个 portal:build:* 都不给。
 *
 * 这里不抄库里那份权限表（抄了就是第二份真相，库里加一个建设码这里还得改），
 * 只列「租户确实有的那几码」——建设/站点/系统/AI 的码一律不在名单里，
 * 用例判的正是「缺码的人看不见、也进不去」这条边界。
 *
 * `portal:page:manage` 在这一串里：V93 曾把它连同另外三码从 SITE_ADMIN 收回，
 * Q-P7-3 拆完权限码后由 V161 只恢复这一码（读页/改信息/发布/下线），实测现网 SITE_ADMIN 确实持它。
 *
 * `operation:case:view` 是 M-P37 拍板 1 新加的：这一族接口在此之前一支权限注解都没有，
 * V191 把读码发给 SITE_ADMIN ⇒ 客户案例这颗对租户照旧在，但它从此有一道闸。
 */
const TENANT_CODES = ['portal:siteinfo:manage', 'portal:page:manage', 'media:manage', 'analytics:view', 'portal:ticket:submit', 'operation:case:view']
const TENANT = {
  isSuperAdmin: false,
  hasPermission: (code: string) => TENANT_CODES.includes(code),
  openContentEntries: ALL_OPEN,
  readerInteractionOpen: true
}

describe('菜单从路由单源生成', () => {
  it('待办通知并入报警中心后不再占菜单项，但路由与通知权限仍在，租户账号仍可直达自己的待办', () => {
    const notifications = leaves.find(leaf => leaf.routeName === 'workspace-notifications')
    expect(notifications, '路由表里缺待办通知').toBeTruthy()
    expect(notifications!.group, '平台菜单不再单列待办通知').toBe('')
    expect(grouped.some(leaf => leaf.routeName === 'workspace-notifications')).toBe(false)
    expect(notifications!.superAdminOnly).toBe(false)
    expect(notifications!.permission).toBe('notification:view')
    expect(leafVisible(notifications!, {
      isSuperAdmin: false,
      hasPermission: code => code === 'notification:view',
      openContentEntries: ALL_OPEN
    })).toBe(true)
  })

  it('每一条分组都真的存在于组表，且一个路由只属于一个组', () => {
    const groupKeys = new Set(MENU_GROUPS.map(group => group.key))
    Object.entries(MENU_GROUP_BY_ROUTE).forEach(([routeName, group]) => {
      expect(groupKeys.has(group), `${routeName} 挂在不存在的组 ${group}`).toBe(true)
      // 名字必须能在路由里找到：路由改名而组表没跟着改，就是「菜单少一项」
      const exists = leaves.some(leaf => leaf.routeName === routeName)
      expect(exists, `组表里的 ${routeName} 在路由表里找不到`).toBe(true)
    })
  })

  it('没有「做完页面却进不去」的漏挂路由', () => {
    expect(findMenuOrphanRoutes(routes)).toEqual([])
  })

  it('被摘掉菜单的路由仍然存在于路由表里（下线不等于删了地址）', () => {
    Object.keys(MENU_EXCLUDED).forEach(routeName => {
      const workspace = routes.find(route => route.name === 'workspace')
      const child = (workspace?.children ?? []).find(item => item.name === routeName)
      expect(child, `${routeName} 既不进菜单也不存在，就是纯 404`).toBeTruthy()
    })
  })

  it('每一项要渲染的图标都登记了：不许静默丢图标', () => {
    grouped.forEach(leaf => {
      expect(leaf.icon, `${leaf.label} 的图标键「${leaf.iconKey}」没在注册表里`).not.toBeNull()
    })
    MENU_GROUPS.forEach(group => {
      expect(menuIcon(group.icon), `组「${group.label}」的图标键没登记`).not.toBeNull()
    })
  })

  /**
   * 2026-11-11 组图标彩色化（第二版）：颜色画在图形自己身上——每组必须有一枚
   * 注册好的多色 SVG glyph（`menuGroupGlyphs.ts`），而不是靠背景色染出来的徽章。
   * 「至少两种 fill 色」钉住「彩色」这个要求本身：漏注册回落单色 antd 图标、
   * 或只写了一个颜色的伪彩色，都会在这一条判红。
   */
  it('每组都有彩色 glyph 且颜色画在图形上（不是背景染色）', () => {
    MENU_GROUPS.forEach(group => {
      const glyph = menuGroupGlyph(group.key)
      expect(glyph, `组「${group.label}」没有注册 glyph`).toBeTruthy()
      const fills = String(glyph).match(/fill="#[0-9a-fA-F]{3,8}"/g) ?? []
      expect(fills.length, `组「${group.label}」的 glyph 只有单色，谈不上彩色`).toBeGreaterThanOrEqual(2)
    })
  })

  /**
   * 2026-11-11 子项图标上色：每一项都有色、同组不撞色、展示顺序相邻两项
   * （含跨组边界）也岔开。色板十六色大于任何一组项数，撞色即分配逻辑坏了。
   */
  it('子项图标有颜色且不撞色（同组不重，相邻项也岔开）', () => {
    const ordered = MENU_GROUPS.flatMap(group => grouped.filter(leaf => leaf.group === group.key))
    ordered.forEach(leaf => {
      expect(leaf.color, `「${leaf.label}」没配上图标色`).toMatch(/^#[0-9a-fA-F]{6}$/)
    })
    MENU_GROUPS.forEach(group => {
      const seen = new Map<string, string>()
      ordered.filter(leaf => leaf.group === group.key).forEach(leaf => {
        const previous = seen.get(leaf.color!)
        expect(previous, `组「${group.label}」里「${previous}」与「${leaf.label}」撞色 ${leaf.color}`).toBeUndefined()
        seen.set(leaf.color!, leaf.label)
      })
    })
    for (let index = 1; index < ordered.length; index += 1) {
      expect(ordered[index].color, `「${ordered[index - 1].label}」与「${ordered[index].label}」相邻撞色 ${ordered[index].color}`).not.toBe(ordered[index - 1].color)
    }
  })

  it('菜单项名字不重名（曾有「栏目管理」两个、「企业信息」两个）', () => {
    const seen = new Map<string, string>()
    grouped.forEach(leaf => {
      const previous = seen.get(leaf.label)
      expect(previous, `「${leaf.label}」出现在 ${previous} 与 ${leaf.routeName} 两项上`).toBeUndefined()
      seen.set(leaf.label, leaf.routeName)
    })
  })

  it('「文章分类」已下线、「栏目开通」仍在：栏目不再有两个入口互相冒充', () => {
    const labels = grouped.map(leaf => leaf.label)
    // 页面即栏目（2026-11-16）：文章分类副本不再进菜单，栏目只在「页面搭建」的栏目页里维护
    expect(labels).not.toContain('文章分类')
    expect(labels).toContain('栏目开通')
    expect(labels).not.toContain('栏目管理')
    expect(labels).not.toContain('建站工作台')
  })

  it('P5 合并：旧的两处 SEO/GEO 页面路由绝迹，「站点设置」取代它们且成租户可见入口', () => {
    // §7 那张表：GeoSeoConfigView + GeoSeoCompanyView 并入这一页，企业信息只剩 portal/company 一处。
    // 断言的是「同一件事不再有两个入口」这条行为，不是旧的菜单字符串（拍板 13：改断言不删断言）。
    const workspace = routes.find(route => route.name === 'workspace')
    const childNames = (workspace?.children ?? []).map(child => child.name)
    expect(childNames).not.toContain('workspace-geoseo-config')
    expect(childNames).not.toContain('workspace-geoseo-company')
    // 替代它的那一页在，且落在「搭建与设置」组（Spec-Q §4.3 拆组：企业信息与站点设置属于
    // 「站点是怎么搭起来的、参数定在哪里」，不属于「访客看得见的摆出去的东西」），
    // 租户读得到（portal:siteinfo:manage 在租户码名单里）
    const siteInfo = grouped.find(leaf => leaf.routeName === 'workspace-portal-site-info')
    expect(siteInfo, '「站点设置」没进菜单，做完的页面没人进得去').toBeTruthy()
    expect(siteInfo?.label).toBe('站点设置')
    expect(siteInfo?.group).toBe('site-setup')
    expect(siteInfo?.permission).toBe('portal:siteinfo:manage')
    expect(leafVisible(siteInfo!, TENANT)).toBe(true)
    // 2026-12 导航收口：企业信息不再单列菜单，并进「站点资料」的企业信息 tab；
    // 路由与地址保留（老收藏夹还能翻开），摘菜单要留理由
    expect(grouped.filter(leaf => leaf.label === '企业信息')).toEqual([])
    expect(MENU_EXCLUDED['workspace-portal-company'], '企业信息摘掉菜单项必须留理由').toBeTruthy()
    const materials = grouped.find(leaf => leaf.routeName === 'workspace-portal-materials')
    expect(materials?.label).toBe('站点资料')
    expect(materials?.group).toBe('site-content')
    // geoseo 那两条「假数据」页已从路由表绝迹（Spec-F Q6/Q7-A）：菜单不用摘，因为地址本身没了。
    // 排除表里也不留记录——留一条指向不存在路由的理由，本身就是第二份假真相。
    expect(childNames).not.toContain('workspace-geoseo-competitors')
    expect(childNames).not.toContain('workspace-geoseo-keywords')
    expect(MENU_EXCLUDED['workspace-geoseo-competitors']).toBeUndefined()
    expect(MENU_EXCLUDED['workspace-geoseo-keywords']).toBeUndefined()
  })
})

describe('平台段与租户段分家', () => {
  it('平台段每一项都带闸：要么超管专属，要么挂着权限码', () => {
    const platformGroups = new Set(MENU_GROUPS.filter(g => g.domain === 'platform').map(g => g.key))
    grouped
      .filter(leaf => platformGroups.has(leaf.group))
      .forEach(leaf => {
        const gated = leaf.superAdminOnly || Boolean(leaf.permission)
        expect(gated, `平台项「${leaf.label}」既没有权限码也不是超管专属`).toBe(true)
      })
  })

  it('租户视角：平台段一项都不出现，建设七码一项都不出现', () => {
    const sections = buildMenuSections(leaves, TENANT)
    expect(sections.map(section => section.domain)).toEqual(['tenant'])
    const visibleNames = sections.flatMap(section => section.groups.flatMap(g => g.items.map(i => i.label)))
    expect(visibleNames).not.toContain('新建站点')
    expect(visibleNames).not.toContain('栏目开通')
    expect(visibleNames).not.toContain('站点清单')
    // Q-P7-3 的叶子闸不动：租户管理员持 portal:page:manage，页面这一页路由层仍进得去。
    // 2026-11-11 拍板改的是菜单组的显隐：页面搭建随「搭建与设置」整组退出租户菜单（下一条钉）
    const buildPages = grouped.find(leaf => leaf.routeName === 'workspace-portal-pages')
    expect(buildPages?.permission).toBe('portal:page:manage')
    expect(leafVisible(buildPages!, TENANT)).toBe(true)
    expect(visibleNames).not.toContain('页面搭建')
    // 2026-12 导航收口：栏目页不再单列菜单，从内容工作台的「栏目页」卡片进入（持 portal:page:manage 可见）；
    // 路由与权限码照旧，摘菜单要留理由
    expect(visibleNames).not.toContain('栏目页')
    const columns = leaves.find(leaf => leaf.routeName === 'workspace-portal-columns')
    expect(columns?.permission).toBe('portal:page:manage')
    expect(MENU_EXCLUDED['workspace-portal-columns'], '栏目页摘掉菜单项必须留理由').toBeTruthy()
    expect(visibleNames).not.toContain('站点设置')
    const buildLeaves = grouped.filter(leaf => leaf.permission?.startsWith('portal:build:'))
    expect(buildLeaves.length).toBeGreaterThan(0)
    buildLeaves.forEach(leaf => {
      expect(visibleNames, `建设项「${leaf.label}」漏给租户`).not.toContain(leaf.label)
    })
  })

  /**
   * Q-P7-3 那一刀的菜单侧形状：一条路由、两档能力。
   *
   * 页面搭建的闸是 portal:page:manage（读页/改信息/发布/下线），组是「搭建与设置」（Spec-Q §4.3 拆组）；
   * 建站那半（新建页、区块装配、检查结构、保存布局、回滚）由视图按 portal:build:manage 守卫。
   * 这里钉的是「租户进得来这一页」，同时「只有建设码、没有读页码」的账号不能从菜单进——
   * 那条组合在库里不存在，但它正是「菜单与后端两档各挂一头」会长出假入口的地方。
   */
  it('页面搭建挂在读页码上，租户进得来，组在「搭建与设置」', () => {
    const pages = grouped.find(leaf => leaf.routeName === 'workspace-portal-pages')
    expect(pages, '「页面搭建」必须还在菜单里').toBeTruthy()
    expect(pages?.permission).toBe('portal:page:manage')
    expect(pages?.group).toBe('site-setup')
    expect(leafVisible(pages!, TENANT)).toBe(true)
    const buildOnly = { isSuperAdmin: false, hasPermission: (code: string) => code === 'portal:build:manage', openContentEntries: ALL_OPEN }
    expect(leafVisible(pages!, buildOnly)).toBe(false)
  })

  /**
   * 2026-10-18 拍板 1：客户案例这一族「三处同源」里的菜单那一处。
   *
   * 后端五支写口挂 manage、四支读口落在类级 view，路由 meta 也必须是同一个 view——
   * 这一项从前没有闸（meta 里没有 requiredPermission），任何登录用户从菜单点进去都能增删改。
   * 断言写成「只有 manage 没有 view 的账号进不来」是为了钉住两码不互相顶替：
   * 库里 SITE_ADMIN 两码都有，这一组合不存在，但它正是「菜单挂写码、守卫读码」会长出假入口的地方。
   */
  it('客户案例挂在读码 operation:case:view 上：有写码没读码的人菜单里不摆这一颗', () => {
    const cases = grouped.find(leaf => leaf.routeName === 'workspace-operation-cases')
    expect(cases, '「客户案例」必须还在菜单里').toBeTruthy()
    expect(cases?.permission).toBe('operation:case:view')
    expect(cases?.superAdminOnly).toBe(false)
    expect(leafVisible(cases!, TENANT)).toBe(true)

    const manageOnly = { isSuperAdmin: false, hasPermission: (code: string) => code === 'operation:case:manage', openContentEntries: ALL_OPEN }
    expect(leafVisible(cases!, manageOnly)).toBe(false)

    const none = { isSuperAdmin: false, hasPermission: () => false, openContentEntries: ALL_OPEN }
    expect(leafVisible(cases!, none)).toBe(false)
  })

  /**
   * Spec-M §7.1：超管侧从「新建站点」这一个入口走五步，需求单列表不再是菜单项。
   *
   * 列表的路由必须留着——老收藏夹、文档里的链接、以及从别的页面跳过来都指着它；
   * 从菜单摘掉要求 `hidden: true` 与组表删除**同时**改，只改一边要么留下孤儿要么留下假入口。
   *
   * 2026-12-14：原「建站」组整个删除，向导归「站点与客户」——建站点本来就是这一组的事
   * （客户 → 站点 → 栏目 → 新站向导是一条真实依赖链）。
   */
  it('「新建站点」向导归「站点与客户」，排在栏目开通之后；需求单列表退出菜单但路由不断', () => {
    const wizard = grouped.find(leaf => leaf.routeName === 'workspace-portal-wizard')
    expect(wizard?.label).toBe('新建站点')
    expect(wizard?.group).toBe('build-assets')
    expect(wizard?.superAdminOnly).toBe(true)
    expect(wizard?.permission).toBe('portal:build:manage')
    expect(leafVisible(wizard!, TENANT)).toBe(false)

    const briefs = leaves.find(leaf => leaf.routeName === 'workspace-portal-briefs')
    expect(briefs, '需求单列表的路由必须还在，老地址与文档链接不断').toBeTruthy()
    expect(briefs!.group).toBe('')
    expect(briefs!.superAdminOnly).toBe(true)
    expect(briefs!.permission).toBe('portal:build:manage')
    // 新建/录入页藏在向导后面：不进菜单（group 为空串），但闸与向导同一条——敲地址也不给过
    ;['workspace-portal-brief-new', 'workspace-portal-brief-intake'].forEach(routeName => {
      const leaf = leaves.find(item => item.routeName === routeName)
      expect(leaf, `${routeName} 必须还在路由表里`).toBeTruthy()
      expect(leaf!.group).toBe('')
      expect(leaf!.superAdminOnly).toBe(true)
      expect(leaf!.permission).toBe('portal:build:manage')
    })
  })

  it('P3 降级与删除：整站组装留在「平台质量」组，建站流水线整页从路由绝迹', () => {
    // §7 那行「不再是一级菜单入口（建站段）」+ N-2「能力留着给已上线站改版」：组要挪、码不许动
    const assemble = grouped.find(leaf => leaf.routeName === 'workspace-portal-assemble-jobs')
    expect(assemble?.group).toBe('build-quality')
    expect(assemble?.permission).toBe('portal:build:assemble')
    // 「建站流水线」被需求单详情替代：路由删了就要删干净，留着菜单项就是点了 404 的假入口
    expect(leaves.some(leaf => leaf.routeName === 'workspace-portal-build')).toBe(false)
    // 候选画廊是详情页的下钻页：meta.hidden，不占一级菜单（入口太多的病灶不许复发）
    const gallery = leaves.find(leaf => leaf.routeName === 'workspace-portal-brief-candidates')
    expect(gallery, '候选画廊路由必须存在').toBeTruthy()
    expect(gallery!.group).toBe('')
    expect(gallery!.superAdminOnly).toBe(true)
    expect(gallery!.permission).toBe('portal:build:manage')
    // 详情页同样 hidden：一行需求单的落点从列表进，不额外占一个菜单位
    const detail = leaves.find(leaf => leaf.routeName === 'workspace-portal-brief-detail')
    expect(detail?.group).toBe('')
  })

  /**
   * 2026-11-11 拍板：「搭建与设置」整组只给超级管理员看（组级 superAdminOnly，不是逐项判）。
   *
   * 判据用 buildMenuSections 而不是 leafVisible：后者是叶子闸（权限码层面租户仍持码），
   * 这一面闸在组上——对租户整组消失，连组标题都不留；对超管原样渲染、一颗不少。
   */
  it('「搭建与设置」整组租户不见、超管照旧：企业信息并进「站点资料」后不再单列', () => {
    const tenantGroups = buildMenuSections(leaves, TENANT).flatMap(section => section.groups.map(group => group.def.label))
    expect(tenantGroups).not.toContain('搭建与设置')
    const superGroups = buildMenuSections(leaves, SUPER).flatMap(section => section.groups.map(group => group.def.label))
    expect(superGroups).toContain('搭建与设置')
    // 组在租户段（domain 不因显隐换段）：这是给超管看的租户侧建站参数，不是平台段的东西
    expect(MENU_GROUPS.find(g => g.key === 'site-setup')?.superAdminOnly).toBe(true)
    expect(MENU_GROUPS.find(g => g.key === 'site-setup')?.domain).toBe('tenant')
    // 超管视角组里正是那三颗：门户上线、站点设置、页面搭建（企业信息并进「站点资料」，不在这里）
    const setupItems = buildMenuSections(leaves, SUPER)
      .flatMap(section => section.groups)
      .filter(group => group.def.key === 'site-setup')
      .flatMap(group => group.items.map(item => item.label))
    expect(setupItems).toEqual(['门户上线', '站点设置', '页面搭建'])
  })

  it('「诊断报告」整组仅超级管理员可见，归平台管理段：平台内部售前工具，不跟客户租户绑定', () => {
    const def = MENU_GROUPS.find(g => g.key === 'diagnosis')
    expect(def?.superAdminOnly).toBe(true)
    expect(def?.domain).toBe('platform')
    const groupLabels = (view: Parameters<typeof buildMenuSections>[1]) =>
      buildMenuSections(leaves, view).flatMap(section => section.groups.map(group => group.def.label))
    expect(groupLabels(TENANT)).not.toContain('诊断报告')
    expect(groupLabels(SUPER)).toContain('诊断报告')
    expect(groupLabels({ ...SUPER, viewingAsTenant: true })).toContain('诊断报告')
  })

  /**
   * 2026-11-11 拍板：超管切进某家租户（顶栏选了客户）= 租户视角。
   * 2026-12-11 W-10 修正：组级「搭建与设置」不再整组退场（否则页面搭建在客户档点不到），
   * 退场的只是 requiresSuperAdmin 的叶子项（门户上线）；站点设置/页面搭建照旧摆出来。
   * （不与 TENANT 逐项对齐：租户管理员可见集取决于他持的码，各家租户不一样，
   * 超管持全码、其余项照旧过闸，这不在这一条的判定范围。）
   */
  it('超管切租户视角：只退场超管专属叶子项，搭建与设置仍可见（W-10 页面搭建可达）', () => {
    // 只比租户段：视图在租户模式下只渲染 tenant 段（platform 段不出现），比它没有意义；
    // 平台段里的计费/AI 配置/系统告警等项自带 requiresSuperAdmin，租户视角下退场本来就是对的
    const tenantOf = (view: Parameters<typeof buildMenuSections>[1]) =>
      buildMenuSections(leaves, view).filter(section => section.domain === 'tenant')
    const superSections = tenantOf(SUPER)
    const asTenantSections = tenantOf({ ...SUPER, viewingAsTenant: true })
    const superGroups = superSections.flatMap(section => section.groups.map(group => group.def.label))
    const asTenantGroups = asTenantSections.flatMap(section => section.groups.map(group => group.def.label))
    const superItems = superSections.flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    const asTenantItems = asTenantSections.flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    // 组：全保留（含「搭建与设置」），一个组都不少
    expect(superGroups).toContain('搭建与设置')
    expect(asTenantGroups).toEqual(superGroups)
    // 项：退场的恰好是「叶子闸 requiresSuperAdmin 的项」（如门户上线、客户管理）
    const hiddenInTenantView = leaves.filter(leaf => leaf.superAdminOnly).map(leaf => leaf.label)
    expect(hiddenInTenantView.length).toBeGreaterThan(0)
    expect(superItems.filter(label => !hiddenInTenantView.includes(label))).toEqual(asTenantItems)
    // W-10 的验收点：客户档里页面搭建与站点设置点得到，门户上线仍不摆
    expect(asTenantItems).toContain('页面搭建')
    expect(asTenantItems).toContain('站点设置')
    expect(asTenantItems).not.toContain('门户上线')
    // 下方固定的「联系平台/平台工单队列」照旧按码取颗，不因换视角消失
    expect(bottomMenuLeaf(leaves, { ...SUPER, viewingAsTenant: true })).toEqual(bottomMenuLeaf(leaves, SUPER))
  })

  it('租户视角仍看得见自己该做的事：内容、站点资料与联系平台', () => {
    const visible = buildMenuSections(leaves, TENANT)
      .flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect(visible).toContain('文章列表')
    expect(visible).toContain('站点资料')
    expect(visible).toContain('内容工作台')
    // 「联系平台」不在分组里：它是视图按 `bottomMenuLeaf` 固定在菜单最下方那一项（所以单独判）
    const support = bottomMenuLeaf(leaves, TENANT)
    expect(support, '租户下方那一颗没了：他唯一的平台沟通口被摘掉了').not.toBeNull()
    expect(support!.routeName).toBe('workspace-portal-support')
    expect(support!.label).toBe('联系平台')
    expect(visible).not.toContain('联系平台')
  })

  it('超管视角两个段都在，且平台段排在租户段之后', () => {
    const sections = buildMenuSections(leaves, SUPER)
    expect(sections.map(section => section.domain)).toEqual(['tenant', 'platform'])
  })

  /**
   * 2026-10-26 拍板：平台段里「站点与客户」是建站那条链的第一站，组内五项按
   * 租户 → 站点 → 栏目 → 新建站点 → 合同台账。
   *
   * 判据是真实依赖，不是名字像不像：建站点之前必须先有租户（后端没有租户就直接拒），
   * 栏目又挂在站点上，向导排在它们后面（栏目都有了才轮到「再造一个新站」），合同台账是收尾。
   * 2026-12-14 原「建站」组整个删除：向导并进本组，建站提示词并入「系统与告警 → 提示词模板」。
   */
  it('平台段组顺序与「站点与客户」组内顺序都按真实依赖排（向导排第四）', () => {
    const renderOrder = (groupKey: string) =>
      buildMenuSections(leaves, SUPER)
        .flatMap(section => section.groups)
        .find(group => group.def.key === groupKey)
        ?.items.map(item => item.label) ?? []
    const platformGroups = buildMenuSections(leaves, SUPER)
      .find(section => section.domain === 'platform')
      ?.groups.map(group => group.def.key) ?? []
    // 2026-12-14 起平台段第一组就是「站点与客户」（原「建站」组已删除），资产链紧跟其后
    expect(platformGroups.slice(0, 2), '「站点与客户」没有排在「建站资产」前面')
      .toEqual(['build-assets', 'build-library'])
    expect(platformGroups, '平台段 7 组：原「搜索可见度」组随旧 GEO 总览页下线，诊断报告归平台管理段末尾')
      .toEqual(['build-assets', 'build-library', 'build-quality', 'billing', 'ai', 'system', 'diagnosis'])
    expect(renderOrder('build-library'), '资产链顺序被路由声明顺序带乱了')
      .toEqual(['模板中心', '组件库'])
    // W-12：合同台账与站点/客户同组；2026-12-14 向导并进后排在栏目之后
    expect(renderOrder('build-assets'), '组内应当是 客户 → 站点 → 栏目 → 新建站点 → 合同台账')
      .toEqual(['客户开通', '站点清单', '栏目开通', '新建站点', '合同台账'])
    // 路由定义顺序给的是反的那一份 ⇒ 这一条能钉住「顺序是写出来的，不是碰出来的」
    expect(renderOrder('build-assets')[3], '「新建站点」被挤出建站依赖链的位置').toBe('新建站点')
    // 建站提示词不再是一颗菜单项：同一张 prompt_template 表只留「系统与告警 → 提示词模板」一个入口
    expect(grouped.map(leaf => leaf.routeName)).not.toContain('workspace-portal-prompts')
    expect(grouped.find(leaf => leaf.routeName === 'workspace-system-prompt')?.group).toBe('system')
  })

  it('超管一项都不该漏：组表里的每一项对他都渲染', () => {
    const visible = buildMenuSections(leaves, SUPER)
      .flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect([...visible].sort()).toEqual(grouped.map(leaf => leaf.label).sort())
  })

  it('没有可点项的组不留标题（空标题比没有标题更让人困惑）', () => {
    const noCodes = { isSuperAdmin: false, hasPermission: () => false, openContentEntries: null }
    buildMenuSections(leaves, noCodes).forEach(section => {
      section.groups.forEach(group => {
        expect(group.items.length, `组「${group.def.label}」空了还留着标题`).toBeGreaterThan(0)
      })
    })
  })
})

describe('栏目开通态只影响显隐，不影响权限', () => {
  const jobs = grouped.find(leaf => leaf.routeName === 'workspace-portal-jobs')

  it('招聘管理的门控值来自后端词表的 contentEntry，不是前端常量', () => {
    expect(jobs?.contentEntry).toBe('job')
  })

  it('取到了就按词表隐藏没开的', () => {
    const open = { ...SUPER, openContentEntries: new Set(['article', 'case']) }
    const labels = buildMenuSections(leaves, open)
      .flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect(labels).not.toContain('招聘管理')
    expect(labels).toContain('站点资料')
  })

  it('取不到开通态（null）时宁可少摆：声明了 contentEntry 的一律不摆，其余照旧（D4）', () => {
    const labels = buildMenuSections(leaves, { ...SUPER, openContentEntries: null })
      .flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect(labels).not.toContain('招聘管理')
    // 没声明 contentEntry 的项不受这次读取影响：它们的可见性只由码决定，不该被连坐
    expect(labels).toContain('站点资料')
    expect(labels).toContain('内容工作台')
  })
})

describe('读者互动按租户开通态显隐，分组改名「消息与互动」', () => {
  const leaf = leaves.find(item => item.routeName === 'workspace-interaction')
  const openTenant = {
    isSuperAdmin: false,
    hasPermission: (code: string) => code === 'interaction:view',
    openContentEntries: ALL_OPEN,
    readerInteractionOpen: true
  }

  it('路由 meta 挂着 requiresReaderInteraction，菜单项从路由单源带出', () => {
    expect(leaf?.requiresReaderInteraction).toBe(true)
    expect(leaf?.permission).toBe('interaction:view')
  })

  it('分组仍用内部 key visitor-interaction，显示名改成「消息与互动」', () => {
    const group = MENU_GROUPS.find(item => item.key === 'visitor-interaction')
    expect(group?.label).toBe('消息与互动')
    expect(leaf?.group).toBe('visitor-interaction')
  })

  it('未开通 / 开通态没取到都隐藏，开通且有 interaction:view 才显示', () => {
    expect(leafVisible(leaf!, { ...openTenant, readerInteractionOpen: false })).toBe(false)
    expect(leafVisible(leaf!, { ...openTenant, readerInteractionOpen: undefined })).toBe(false)
    expect(leafVisible(leaf!, openTenant)).toBe(true)
    // 开通了但缺 interaction:view 仍然看不见
    expect(leafVisible(leaf!, { ...openTenant, hasPermission: () => false })).toBe(false)
  })

  it('未开通只少「读者互动」这一项，同组的站内信与留言管理照旧在', () => {
    const closed = buildMenuSections(leaves, { ...SUPER, readerInteractionOpen: false })
    const closedLabels = closed.flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect(closedLabels).not.toContain('读者互动')
    expect(closedLabels).toContain('站内信')
    expect(closedLabels).toContain('留言管理')
    expect(
      closed.some(section => section.groups.some(group => group.def.key === 'visitor-interaction' && group.def.label === '消息与互动')),
      '分组名没改成「消息与互动」'
    ).toBe(true)
    const openLabels = buildMenuSections(leaves, { ...SUPER, readerInteractionOpen: true })
      .flatMap(section => section.groups.flatMap(group => group.items.map(item => item.label)))
    expect(openLabels).toContain('读者互动')
  })

  it('开通判据：两个开关任一开启即开通，全关或无配置行都算未开通', () => {
    expect(isInteractionOpen(null)).toBe(false)
    expect(isInteractionOpen(undefined)).toBe(false)
    expect(isInteractionOpen({ aiCommentEnabled: 0, virtualLikeEnabled: 0 })).toBe(false)
    expect(isInteractionOpen({ aiCommentEnabled: 1, virtualLikeEnabled: 0 })).toBe(true)
    expect(isInteractionOpen({ aiCommentEnabled: 0, virtualLikeEnabled: 1 })).toBe(true)
    expect(isInteractionOpen({ aiCommentEnabled: 1, virtualLikeEnabled: 1 })).toBe(true)
  })
})

describe('选中态与面包屑', () => {
  it('最长前缀匹配：图片库与素材存储不再抢同一个 key', () => {
    expect(selectedMenuKey('/workspace/media/library', leaves)).toBe('media/library')
    expect(selectedMenuKey('/workspace/media-storage', leaves)).toBe('media-storage')
  })

  it('详情页归到它的列表项，不需要再抄一份映射', () => {
    expect(selectedMenuKey('/workspace/articles/12', leaves)).toBe('articles')
    expect(selectedMenuKey('/workspace/knowledge/cards/3', leaves)).toBe('knowledge/cards')
    expect(selectedMenuKey('/workspace/portal/pages/7/blocks', leaves)).toBe('portal/pages')
  })

  it('面包屑的两级来自组与项本身（不再有第二份 parent 表）', () => {
    // P3 后拿「整站组装」验这条：它换了组（build-quality），面包屑父级跟着换——
    // 正好证明父级是从组表现算的，不是哪里手抄的第二份（原来这条用的是已删除的建站流水线）
    const crumb = menuCrumb('portal/assemble-jobs', leaves)
    expect(crumb.current).toBe('整站组装')
    expect(crumb.parent).toBe('平台质量')
  })

  it('Spec-H C-2：两级面包屑永远是两句不同的话（撞名的补丁已经删掉，靠归组表保证）', () => {
    // 以前这里有一条「组名 == 项名时把父级藏掉」的补丁，专门给「文章管理组里有一项也叫文章管理」
    // 「网站信息组里有一项也叫网站信息」擦屁股。Spec-H §4.2 规则 2 把这两个撞名都修掉了，
    // 补丁跟着删——留着它等于允许撞名继续发生，还会把该显示的父级一起藏掉。
    grouped.forEach(leaf => {
      const crumb = menuCrumb(leaf.key, leaves)
      expect(crumb.current, `${leaf.routeName} 的当前级应当是它的菜单标签`).toBe(leaf.label)
      expect(crumb.parent, `「${leaf.label}」这一项算不出父级组名`).toBeTruthy()
      expect(crumb.parent, `组名与项名又撞车了：${crumb.parent}`).not.toBe(leaf.label)
    })
    // 反向对照：不同名时父级照留，别把这条修成「永远没有父级」
    expect(menuCrumb('knowledge/dashboard', leaves).parent).toBe('知识库')
  })

  it('Q10-A：路由 meta 里那批死面包屑删干净了，面包屑仍然只从菜单树算出来', () => {
    const workspace = routes.find(route => route.name === 'workspace')
    const children = workspace?.children ?? []
    expect(children.length).toBeGreaterThan(0)
    // 逐条判 meta，而不是拿源码字符串数：以后谁再往 meta 里塞 breadcrumb 就直接红
    children.forEach(child => {
      const meta = (child.meta ?? {}) as Record<string, unknown>
      expect(meta, `${String(child.name)} 的 meta 又长出 breadcrumb`).not.toHaveProperty('breadcrumb')
    })
    // 删了那批字符串之后，界面那一行还是算得出来：当前级 = meta.title，父级 = 组表
    expect(menuCrumb('content-studio', leaves)).toEqual({ parent: 'AI 写稿', current: '写稿工作台' })
    expect(menuCrumb('knowledge/dashboard', leaves)).toEqual({ parent: '知识库', current: '知识总览' })
    // 跨组再验一条（巡检项挪过组）：父级跟着组表走，不是跟着某个写死的数组走
    expect(menuCrumb('portal/health', leaves).parent).toBe('平台质量')
  })

  it('导航收口：AI 写稿组正是三颗（写稿工作台 / 审核管理 / 发布中心），旧五颗栏目连路由一起下线', () => {
    const contentLabels = grouped.filter(leaf => leaf.group === 'content').map(leaf => leaf.label)
    expect(contentLabels).toEqual(['写稿工作台', '审核管理', '发布中心'])
    const studio = grouped.find(leaf => leaf.routeName === 'workspace-content-studio')
    expect(studio, '写稿工作台没进菜单').toBeTruthy()
    // 收进页内 tab 的三块（找选题/写文章/自动写稿）只在说明里说；说明不许消失，只许换地方（§4.2 规则 6）
    expect(studio?.tip, '「找选题」那半句被删掉了，界面开始说谎').toContain('找选题')
    // 旧五颗栏目（热词库/聚类选题/AI生成/每日产出/发布配置）连同路由一并下线：
    // 栏目都没了，不再保留旧地址（2026-11-25 拍板「旧地址不保留」）
    const workspace = routes.find(route => route.name === 'workspace')
    const childNames = (workspace?.children ?? []).map(child => child.name)
    ;['workspace-keywords', 'workspace-cluster', 'workspace-article-generate', 'workspace-daily-output', 'workspace-publish-config'].forEach(name => {
      expect(childNames, `${name} 的旧地址还留着，但栏目已经没了`).not.toContain(name)
    })
    expect(grouped.map(leaf => leaf.label)).not.toContain('热词库')
    // 全仓菜单标签里不再有任何带括号的项（规则 3）
    expect(grouped.filter(leaf => /[（）()]/.test(leaf.label))).toEqual([])
  })

  it('G1：SEO/GEO 这一族每一项都带读码——「看得见、点进去 403」不再可能发生', () => {
    const geoFamily = grouped.filter(leaf =>
      /^(workspace-geoseo-|workspace-geo-)/.test(leaf.routeName))
    // H-4 把品牌档案/诊断向导/诊断工作台三颗收成一颗「诊断工作台」，所以从 ≥6 降到 ≥4；
    // 可抓取性体检收编进 SEO 诊断台（独立菜单项摘掉）后再从 ≥4 降到 ≥3；
    // 2026-12-26 GEO 单次诊断并入诊断工作台后再从 ≥3 降到 ≥2（只剩 GEO 总览 + 诊断工作台）；
    // 2027-01-02 旧 GEO 总览页下线，这一族只剩「诊断工作台」一颗
    expect(geoFamily.length).toBeGreaterThanOrEqual(1)
    geoFamily.forEach(leaf => {
      // 这一族一项都不靠「没写权限要求 = 人人可见」兜底：
      // 之前 geoseo/dashboard 正是因为 meta 里没有 requiredPermission，被 collectMenuLeaves
      // 当成公开项渲染进租户菜单，而后端 GeoDashboardController 要 geo:overview:view（V143 只授超管）。
      expect(leaf.permission, `${leaf.label}（${leaf.routeName}）的 meta 没有 requiredPermission`).toBeTruthy()
    })

    // SITE_ADMIN 的真实权限形状：库里除 SUPER_ADMIN 之外没有任何一档授过 geo:overview:view
    const siteAdmin = {
      isSuperAdmin: false,
      hasPermission: (code: string) =>
        ['seo:audit:view', 'geo:brand:view', 'geo:campaign:view', 'geo:report:view', 'analytics:view'].includes(code),
      openContentEntries: null
    }
    const dashboard = leaves.find(leaf => leaf.routeName === 'workspace-geoseo-dashboard')
    expect(dashboard, '旧地址保留一条 redirect，收藏夹与文档链接不断').toBeTruthy()
    expect(dashboard!.group, '旧 GEO 总览已从菜单摘除，不许再挂回任何一组').toBe('')
    expect(MENU_EXCLUDED['workspace-geoseo-dashboard'], '摘掉菜单项必须留理由').toBeTruthy()
    expect(grouped.some(leaf => leaf.routeName === 'workspace-geoseo-dashboard')).toBe(false)
    // 反向对照：同一份视图下真授了码的项照常可见，别把这条修成「整族都藏」
    // H-4 后诊断工作台是 workspace-geo-diagnostic（读码 geo:brand:view）
    const diagnostic = grouped.find(leaf => leaf.routeName === 'workspace-geo-diagnostic')!
    expect(leafVisible(diagnostic, siteAdmin)).toBe(true)
    // 2026-12-20：可抓取性体检收编进诊断工作台的 SEO 诊断台页签，不再单占菜单项
    expect(grouped.find(leaf => leaf.routeName === 'workspace-geoseo-crawlability')).toBeUndefined()
  })
})

/**
 * Spec-H（后台左侧导航整理）§4.2 / §4.3 的硬规则。
 *
 * 这些不是「今天长这样」的快照，而是**下一轮加页面时必须遵守的规则**（Q4-a 拍的是「写进用例」）：
 * 项名超长、括号语、一个组只包一个入口、组名与项名撞车——这四件事以前是靠人盯，现在靠用例。
 * 判据用 `grouped`（组表里定义过的全部项），不用「某人视角可见项」：
 * 归组合规性与登录者是谁无关，用可见集合会让平台段在租户视角下自动免检。
 */
describe('Spec-H 硬规则：组数、字数、不成单项组、不撞名', () => {
  const itemsOf = (key: string) => grouped.filter(leaf => leaf.group === key)

  it('组数 = 14：租户 7 组 + 平台 7 组（2026-12-13 拆出建站资产，2026-12-14 删「建站」；2026-12-24 加「诊断报告」；2027-01-02 删「搜索可见度」）', () => {
    expect(MENU_GROUPS).toHaveLength(14)
    expect(MENU_GROUPS.filter(g => g.domain === 'tenant')).toHaveLength(7)
    expect(MENU_GROUPS.filter(g => g.domain === 'platform')).toHaveLength(7)
    // 顺序 = 界面上的上下顺序：租户段整体在前，平台段整体在后（两段分家这条不许被插队打破）
    const domains = MENU_GROUPS.map(g => g.domain)
    expect(domains.slice(0, 7).every(d => d === 'tenant')).toBe(true)
    expect(domains.slice(7).every(d => d === 'platform')).toBe(true)
  })

  it('项数账：引用与来源、GEO 单次诊断并入后 60 项（租户 26 + 平台 34）', () => {
    // 16 组时是 39 + 34 = 73 项（再加固定两项 = 75）。P0 归组一个页面都没动；
    // P3 往下每摘一颗都要在这里减一个数，并且 `MENU_EXCLUDED` 里要多一行理由——
    // 以后谁借着「合并栏目」把页面从菜单里摘掉却不留地址、不留理由，这条会直接问他要。
    // Q-P7-3a 把「页面搭建」从建站组挪进内容与维护组：总数不变，只是同一颗换了桶（37/31 → 38/30）。
    // P9-B 加的是新页「每日产出」（G-04 那条自动链的设置与留痕），挂 content:output:view，
    // V166 已把这一码发给 SITE_ADMIN ⇒ 它是租户段的新项，不是平台段多出来的入口。
    // P9-C 再加一颗「读者互动」（G-08：评论队列 + 两个开关），挂 interaction:view（V169 发给
    // SITE_ADMIN/SUPER_ADMIN，是可分配码）⇒ 同样是租户段的新项，进的是「站点内容」那一组。
    // M-P1 加的是「建站提示词」（Spec-M D2 那半张「读得到也写得到」的平台默认写口），
    // 挂 prompt:template:manage，V173 只发给 SUPER_ADMIN ⇒ 多的是平台段那一颗，不是租户多一个入口。
    // M-P4 把「新建站点」向导放进建站组、同时把「前采需求单」从菜单摘掉（路由留着，见上那条用例）：
    // 一加一减，总数照旧 71。这一条钉的就是「收入口不等于删页面」——摘掉的那颗必须仍有地址可达。
    // M-P33-D 在同一个组里多加一颗「建站任务总览」（拍板 ⑩ 那块全平台在跑读数）：
    // 它挂的是与向导逐字相同的 portal:build:manage + requiresSuperAdmin，多的是平台段那一颗，
    // 租户段一个入口都没多。
    // M-P110 加的是「账号安全」（拍板 Q-1：一个菜单项、页内两个标签，两张留痕表一口菜单进）。
    // 它和 media-storage 同一族：只有 requiresSuperAdmin、没有权限码，多的是平台段那一颗，
    // 租户段一个入口都没多——「租户侧看不到这一屏」正是上一批拍板的那一条。
    // FR-P4-1（2026-11-12）加的是「平台账号」：平台自己的人（admin_user.tenant_id 为空），
    // 与 users（客户账号）同组两颗；只有 requiresSuperAdmin、没有权限码，
    // 多的仍是平台段那一颗（33 → 34），租户段一个入口都没多。
    // 2026-11-16「页面即栏目」：文章分类下线（页面即栏目，栏目在页面搭建里维护），租户段 40 → 39，总数 73
    // 2026-11-16（同日）：补上租户「栏目页」入口（`portal/columns`，复用页面搭建、只列 column 页），
    // 归「站点内容」组 ⇒ 租户段 39 → 40，总数 73 → 74。它挂的是 portal:page:manage，SITE_ADMIN 已持有。
    // 2026-11-24：补上租户「法务页面」入口（`portal/legal`，隐私政策/服务条款默认生成 + 受控改正文），
    // 归「站点内容」组 ⇒ 租户段 40 → 41，总数 74 → 75。它挂的是 portal:siteinfo:manage，与企业信息同一道闸。
    // 2026-11-25 导航收口：AI 写稿 7 颗 → 3 颗（热词库/聚类选题/AI生成 收进「写稿工作台」页内 tab，
    // 每日产出收进「自动写稿」tab，发布配置收进「发布中心」的「发布设置」tab），
    // 旧五颗连路由一并下线 ⇒ 租户段 41 → 37，总数 75 → 71。这里是唯一一处允许项数下降的地方：
    // 降下去的是同一条流水线的重复入口，能力一个都没少（都在新外壳的 tab 里）。
    // 2026-11-27 加的是「模板配方库」（SPEC-T T-07 的读口页面）：挂 portal:recipe:read + requiresSuperAdmin，
    // V224 只把两枚配方码发给 SUPER_ADMIN ⇒ 多的是平台段那一颗，租户段一个入口都没多。
    // 2026-12-02 加的是「配方质量看板」（SPEC-T b4）：同样是配方码 + 超管，进「平台质量」组
    // ⇒ 平台段 35 → 36，总数 72 → 73；租户段还是 37。
    // 同日再加「模型评测台」（SPEC-T b5）：也是配方码 + 超管、也归「平台质量」
    // ⇒ 平台段 36 → 37，总数 73 → 74；租户段不变。
    // 2026-12 站点内容收口（方案 B）：横幅并进「内容工作台」tab、展示内容/门店/企业信息/法务并进
    // 新页「站点资料」、栏目页改为工作台卡片进入 ⇒ 摘掉 6 颗菜单项、加回 1 颗「站点资料」，
    // 租户段 37 → 32，总数 74 → 69。页面与地址一颗没删，`MENU_EXCLUDED` 里逐条留了理由。
    // 2026-12-10 批次 4 加的是「AI 日志」（GEN-18 的只读调用记录页）：platform 码 + 超管，进「AI 配置」组
    // ⇒ 平台段 37 → 38，总数 69 → 70；租户段还是 32。项名按 Q4-a 收在 6 个字以内（「AI 日志」）。
    // 2026-12-11 W-05 加的是「发布前体检」：portal:page:manage，进「站点内容」组
    // ⇒ 租户段 32 → 33，总数 70 → 71；平台段不变。
    // 2026-12-16 该页收归超管（路由 meta 改 requiresSuperAdmin，后端读口同收到 build 码）：
    // 它在组里的位置与总数不变（超管默认视角仍读得到它），但租户视角整条退场 —— 见下面那组用例。
    // 同日 W-12 加的是「合同台账」：requiresSuperAdmin，进「站点与客户」组
    // ⇒ 平台段 38 → 39，总数 71 → 72；租户段不变。
    // 2026-12-12 摘掉「系统设置」：该页写的 system_settings 0 行、无任何消费方（早期 V2 脚手架遗留的死页），
    // 路由、视图、接口与后端 Controller 一并下线 ⇒ 平台段 39 → 38，总数 72 → 71；租户段不变。
    // 2026-12-13 摘掉「建站任务总览」：收进「新建站点」页顶上的按钮，点开是抽屉；
    // 旧地址 redirect 到向导 ⇒ 平台段 38 → 37，总数 71 → 70；租户段不变。
    // 2026-12-14 合并提示词入口 + 删掉「建站」组：建站提示词并进「系统与告警 → 提示词模板」
    // （同一张 prompt_template 表不再有两个入口），向导挪进「站点与客户」
    // ⇒ 平台段 37 → 36，总数 70 → 69；租户段不变。地址与守卫都不变（prompts 改 redirect）。
    // 2026-12-14 再切一刀：GEO/SEO 独立成组时，GEO 总览从租户段「效果与经营」迁到平台段
    // 「搜索可见度」⇒ 租户 33 → 32、平台 36 → 37，总数 69 不变（这是迁组，不是摘页）。
    // 2026-12-19 删掉「知识搜索」栏目：资料库 / 知识卡片 / 知识分类 / 知识图谱 / 标签各自已带搜索，
    // 独立搜索页入口与路由一并下线 ⇒ 租户段 32 → 31，总数 69 → 68；平台段不变。
    // 2026-12-20 「运营总览」并入访问统计页（栏目分布提前到热门页面前）：旧地址改 redirect，菜单摘掉一颗
    // ⇒ 租户段 31 → 30，总数 68 → 67；平台段不变。
    // 2026-12-20 同日「可抓取性体检」收编进「诊断工作台 → SEO 诊断台」的「抓取与索引」页签：
    // 旧地址改无名 redirect，菜单再摘一颗 ⇒ 租户段 30 → 29，总数 67 → 66；平台段不变。
    // 2026-12-20 删掉旧「内容案例」（case_info 平行表，门户不读）：路由改无名 redirect 并迁入客户案例
    // ⇒ 租户段 29 → 28，总数 66 → 65；平台段不变。
    // 2026-12-23 清理模板入口：摘掉「软文模板」与超管「生成模板」两颗（主生成链路均不读这两张表）
    // ⇒ 租户段 28 → 27、平台段 37 → 36，总数 65 → 63。
    // 2026-12-24 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）：加「诊断报告」组，
    // 组内固定两颗「诊断项目」「报告品牌」⇒ 总数 63 → 65；同日按验收反馈整组迁入平台管理段
    // ⇒ 租户段保持 27、平台段 36 → 38（总数不变）。
    // 2026-12-24 下线超管「品牌引用探测」独立入口（路由与视图一并删除）：
    // 「搜索可见度」组只剩 GEO 总览 ⇒ 平台段 38 → 37，总数 65 → 64；租户段不变。
    // 2026-12-25 建站资产收敛：骨架库/样式库/配方库/参考站摄取四个一级入口
    // 合并为「模板中心」一个入口（净减 3 项）⇒ 平台段 37 → 35、总数 64 → 62；租户段不变。
    // 2026-12-26 引用与来源并入经营大盘的「引用与来源」页签，独立菜单摘掉一颗
    // （旧地址 redirect 保留，见 MENU_EXCLUDED）⇒ 租户段 28 → 27、总数 62 → 61；平台段不变（34）。
    // 2026-12-26 GEO 单次诊断并入诊断工作台的 GEO 诊断台 → 单次诊断分段，独立菜单再摘一颗
    // （旧地址 redirect 与路由名保留，见 MENU_EXCLUDED）⇒ 租户段 27 → 26、总数 61 → 60；平台段不变（34）。
    // 2026-12-30 全站性能优化：系统与告警组新增「慢SQL」超管治理页 ⇒ 平台段 34 → 35、总数 60 → 61；租户段不变（26）。
    // 2026-12-30 待办通知并入报警中心页签，平台菜单不再单列 ⇒ 平台段 35 → 34、总数 61 → 60；租户段不变（26）。
    // 2026-12-31 慢SQL 入口收进报警记录（按类型筛），平台菜单不再单列 ⇒ 平台段 34 → 33、总数 60 → 59；租户段不变（26）。
    // 2027-01-02 下线旧「GEO 总览」页并整组摘掉「搜索可见度」（组里只剩这一项）⇒ 平台段 33 → 32、总数 59 → 58；租户段不变（26）。
    expect(grouped).toHaveLength(58)
    expect(grouped.filter(leaf => MENU_GROUPS.some(g => g.domain === 'tenant' && g.key === leaf.group))).toHaveLength(26)
    expect(grouped.filter(leaf => MENU_GROUPS.some(g => g.domain === 'platform' && g.key === leaf.group))).toHaveLength(32)
  })

  /**
   * Spec-Q §4.3（Q1 拆 3 组 + Q8 归组）钉这一刀的形状：12 项分成 5 / 3 / 4，一项没删、一项没并页。
   *
   * 判据用「这一组里正好是哪几颗」而不是数量：数量相同但装错了桶（比如把站内信留在站点内容里）
   * 正是当初要拆组要治的病。
   */
  it('站点内容收口成 4 项：内容工作台、站点资料、客户案例、招聘管理（其余进了页内 tab）；发布前体检垫底', () => {
    const labelsOf = (key: string) => {
      const declared = MENU_ITEM_ORDER[key] ?? []
      return [...itemsOf(key)]
        .sort((left, right) => {
          const li = declared.indexOf(left.routeName)
          const ri = declared.indexOf(right.routeName)
          return (li < 0 ? declared.length : li) - (ri < 0 ? declared.length : ri)
        })
        .map(leaf => leaf.label)
    }
    // grouped 是路由声明顺序，界面上的组内顺序以 MENU_ITEM_ORDER 为准（sortGroupItems），这里按后者念
    // 2026-12 方案 B：横幅是「内容工作台」内容概览的第一行（首页首屏），点去维护跳独立页；展示内容/门店/企业信息/法务并进
    // 「站点资料」的四个 tab；栏目页从工作台的内容位卡片进入。菜单只留三段入口。
    // 2026-12-20：客户案例（operation_case，门户案例栏唯一数据源）从「效果与经营」迁入本组，紧挨站点资料。
    // W-05：发布前体检仍是最后一项（超管专属，租户视角整体退场）。
    expect(labelsOf('site-content')).toEqual(['内容工作台', '站点资料', '客户案例', '招聘管理', '发布前体检'])
    // 2026-12-16：发布前体检收归超管 —— 租户视角整条退场（租户自己的上线缺口看工作台顶上那条完成度带），
    // 超管切客户档也退场（视角切过去看到的东西要与租户管理员一模一样）
    const readiness = grouped.find(leaf => leaf.routeName === 'workspace-portal-readiness')
    expect(readiness?.superAdminOnly).toBe(true)
    expect(leafVisible(readiness!, TENANT)).toBe(false)
    expect(leafVisible(readiness!, { ...SUPER, viewingAsTenant: true })).toBe(false)
    expect(leafVisible(readiness!, SUPER)).toBe(true)
    expect(labelsOf('visitor-interaction')).toEqual(['站内信', '留言管理', '读者互动'])
    expect(labelsOf('site-setup')).toEqual(['门户上线', '站点设置', '页面搭建'])
    // 拆组不许改域名归属：三组都还在租户段，租户视角才谈得上「看不到门户上线」这一说
    const tenantKeys = MENU_GROUPS.filter(g => g.domain === 'tenant').map(g => g.key)
    expect(['site-content', 'visitor-interaction', 'site-setup'].every(k => tenantKeys.includes(k))).toBe(true)
    // 「门户上线」这一颗在租户视角确实不出现在组里（Q7：那一屏的写口是后端 checkSuperAdmin）
    const launch = grouped.find(leaf => leaf.routeName === 'workspace-portal-launch')
    expect(launch?.group).toBe('site-setup')
    expect(leafVisible(launch!, TENANT)).toBe(false)
  })

  it('项名 ≤6 个字：超一个字就是导航在替页面写说明书（Q4-a）', () => {
    // 按字符数算，中英混排同理：「Banner管理」是 8 个字符，所以它必须改叫「横幅」。
    // 旧实现取路径首段并手抄白名单那类问题与此无关，这一条只管标签长度。
    const tooLong = grouped.filter(leaf => leaf.label.length > 6)
    expect(tooLong.map(leaf => `${leaf.label}(${leaf.label.length}) ${leaf.routeName}`), '有菜单项超过 6 个字').toEqual([])
  })

  it('组名 ≤5 个字，且组名与项名都不带括号补充语（规则 1/3）', () => {
    const longGroups = MENU_GROUPS.filter(g => g.label.length > 5)
    expect(longGroups.map(g => `${g.label}(${g.label.length})`), '有组名超过 5 个字').toEqual([])
    const withParen = [...MENU_GROUPS.map(g => g.label), ...grouped.map(leaf => leaf.label)]
      .filter(text => /[（）()]/.test(text))
    expect(withParen, '括号补充语该进 tooltip，不该进菜单').toEqual([])
  })

  it('没有单项组（C-1）：每组至少两项', () => {
    MENU_GROUPS.forEach(group => {
      expect(itemsOf(group.key).length, `组「${group.label}」只剩一项，应该并到隔壁去`).toBeGreaterThanOrEqual(2)
    })
  })

  it('组名不与组内任何项名撞车（C-2：菜单里不许连着两行同一句话）', () => {
    MENU_GROUPS.forEach(group => {
      const sameName = itemsOf(group.key).filter(leaf => leaf.label === group.label)
      expect(sameName.map(leaf => leaf.routeName), `组「${group.label}」里又出现同名的项`).toEqual([])
    })
  })

  it('说明不许消失，只许换地方（规则 6）：每组一句 hint 给 tooltip，被砍掉的那半句在 leaf.tip 里', () => {
    MENU_GROUPS.forEach(group => {
      expect(group.hint, `组「${group.label}」没有说明：折叠后用户只能猜这一组是干什么的`).toBeTruthy()
    })
    // 名字被砍短的那些项，砍掉的信息必须还在（否则界面就开始说谎：看得见的名词认不出是哪个页面）
    // H-4 把品牌档案/诊断向导/诊断工作台三颗收成一颗「诊断工作台」，所以只保留 workspace-geo-diagnostic
    const renamed = ['workspace-content-studio', 'workspace-portal-site-info',
      'workspace-system-prompt', 'workspace-geo-diagnostic',
      'workspace-knowledge-dashboard', 'workspace-operation-cases']
    renamed.forEach(routeName => {
      const leaf = grouped.find(item => item.routeName === routeName)
      expect(leaf, `${routeName} 不在菜单里了`).toBeTruthy()
      expect(leaf!.tip, `「${leaf!.label}」是被改短的名字，但说明没地方去了`).toBeTruthy()
    })
  })

  it('两段的标题是一行话（Q7-a：「内容与维护 / 日常：…」那种两行域标题不再出现）', () => {
    const sections = buildMenuSections(leaves, SUPER)
    expect(sections.map(section => section.label)).toEqual(['客户日常', '平台管理'])
    // 一行 = 标签本身不含换行，且长度 ≤4；说明句还在（走 tooltip）
    sections.forEach(section => {
      expect(section.label).not.toMatch(/\n/)
      expect(section.label.length).toBeLessThanOrEqual(4)
      expect(section.hint).toBeTruthy()
    })
  })
})

/**
 * Spec-H P3 / H-6：`portal/support` 与 `portal/support-queue` 是同一个视图
 * （`SupportTicketView`，只差 `props.mode`）的两颗入口，以前一颗固定在菜单最下方、
 * 一颗挂在「平台质量」组里 ⇒ 超管在同一侧边栏看到两个名字、点进去是同一张表。
 *
 * 拍板是「租户看到联系平台、超管看到工单队列、同一颗位置」（§4.1 H-6），所以这里判的是：
 * 组里那一颗真的没了（项数 −1）、下方那一颗按角色取到的正是该给他的那颗、
 * 两条老地址都还在（摘的是入口，不是页面）、隔壁那颗「改版工单」没被顺手一起收
 * （它是另一个视图 `RevisionTicketView`，收进来就是把两个东西当同一个）。
 */
describe('Spec-H P3 / H-6：工单两颗收成一颗，按角色显示不同标题', () => {
  const queue = leaves.find(leaf => leaf.routeName === 'workspace-portal-support-queue')
  const support = leaves.find(leaf => leaf.routeName === 'workspace-portal-support')

  it('队列摘出分组，且在排除表里留了理由（地址没断，只是不再单列一颗）', () => {
    expect(queue, '队列那条路由不能删：收藏夹与文档里的链接要还能翻开').toBeTruthy()
    expect(queue!.group, '队列还挂在某个组里，超管就还是看到两颗').toBe('')
    expect(MENU_GROUP_BY_ROUTE['workspace-portal-support-queue']).toBeUndefined()
    expect(MENU_EXCLUDED['workspace-portal-support-queue'], '摘掉菜单项必须留理由').toBeTruthy()
    expect(MENU_BOTTOM_ROUTES).toContain('workspace-portal-support-queue')
    // 一个词只指一个东西：菜单里「工单」两颗只剩一颗，另一颗是改版工单
    expect(grouped.filter(leaf => leaf.label.includes('工单')).map(leaf => leaf.label)).toEqual(['改版工单'])
  })

  it('同一颗位置按角色取标题：超管 = 平台工单队列，租户 = 联系平台', () => {
    // V93 的授权形状：portal:build:review 只授 SUPER_ADMIN，portal:ticket:submit 授 SUPER_ADMIN + SITE_ADMIN
    expect(bottomMenuLeaf(leaves, SUPER)?.label).toBe('平台工单队列')
    expect(bottomMenuLeaf(leaves, SUPER)?.routeName).toBe('workspace-portal-support-queue')
    expect(bottomMenuLeaf(leaves, TENANT)?.routeName).toBe('workspace-portal-support')
    // 两码都没有的人（CONTENT_EDITOR：V93 写明「编辑不代提」）：那一行整颗不渲染，
    // 而不是留一行点了 403 的假入口
    const nobody = { isSuperAdmin: false, hasPermission: () => false, openContentEntries: null }
    expect(bottomMenuLeaf(leaves, nobody)).toBeNull()
  })

  it('判权仍走同一条 meta：可见性与守卫不会分家', () => {
    // 队列只认 portal:build:review，联系平台只认 portal:ticket:submit——
    // 万一以后有人把下方那颗改成「isSuperAdmin 硬判」，这条会红：那是第二份真相。
    expect(queue!.permission).toBe('portal:build:review')
    expect(support!.permission).toBe('portal:ticket:submit')
    const submitOnly = { isSuperAdmin: false, hasPermission: (code: string) => code === 'portal:ticket:submit', openContentEntries: null }
    expect(leafVisible(queue!, submitOnly)).toBe(false)
    expect(bottomMenuLeaf(leaves, submitOnly)?.routeName).toBe('workspace-portal-support')
  })

  it('「改版工单」没被跟着一起收：它是另一个视图，不是同一件事的另一个 mode', () => {
    const revision = grouped.find(leaf => leaf.routeName === 'workspace-portal-tickets')
    expect(revision, '改版工单是独立一页，仍在平台质量组里').toBeTruthy()
    expect(revision!.label).toBe('改版工单')
    expect(revision!.permission).toBe('portal:build:review')
  })
})

/**
 * Spec-H P3 / H-5：报警三件收成一颗「报警中心」。
 *
 * `alert/rules`、`alert/records`、`alert/channels` 三个路由以前各自占一颗菜单项，
 * 但它们是同一主题（报警这件事的 CRUD / 列表 / 配置）的不同面。现在：
 * - 容器 `alert/center` 挂一颗「报警中心」，页内三 tab；
 * - 三个老地址变成无名 redirect，带 `?tab=…` 落到对应 tab（收藏夹与文档链接不断）；
 * - 系统与告警 10 → 8（−2）。
 *
 * 判据：
 * - 老三个路由名不在分组里（它们是无名 redirect，collectMenuLeaves 跳过）；
 * - 新的 `workspace-alert-center` 在「系统与告警」组里，requiresSuperAdmin；报警中心只服务平台，不向租户开放；
 * - 老三个地址在路由表里还在（redirect 也是路由定义），但没名字 ⇒ 不进菜单。
 */
describe('Spec-H P3 / H-5：报警三件收成一颗「报警中心」', () => {
  it('老三个路由名不在分组里，新的「报警中心」在「系统与告警」组', () => {
    const center = grouped.find(leaf => leaf.routeName === 'workspace-alert-center')
    expect(center, '报警中心没进菜单').toBeTruthy()
    expect(center!.label).toBe('报警中心')
    expect(center!.group).toBe('system')
    expect(center!.superAdminOnly).toBe(true)
    expect(center!.tip, '「报警中心」是被改短的名字，说明该进 tooltip').toBeTruthy()
    // 老三个路由名不在 grouped 里（它们是无名 redirect，collectMenuLeaves 跳过）
    const oldNames = ['workspace-alert-rules', 'workspace-alert-records', 'workspace-alert-channels']
    oldNames.forEach(name => {
      expect(grouped.find(leaf => leaf.routeName === name), `${name} 还在菜单里`).toBeUndefined()
    })
  })

  it('老三个地址在路由表里还在（redirect），收藏夹与文档链接不断', () => {
    const workspace = routes.find(route => route.name === 'workspace')
    const childPaths = (workspace?.children ?? []).map(child => child.path)
    expect(childPaths).toContain('alert/rules')
    expect(childPaths).toContain('alert/records')
    expect(childPaths).toContain('alert/channels')
    expect(childPaths).toContain('alert/center')
    // 老三个没名字（无名 redirect）
    const childNames = (workspace?.children ?? []).map(child => child.name)
    expect(childNames).not.toContain('workspace-alert-rules')
    expect(childNames).not.toContain('workspace-alert-records')
    expect(childNames).not.toContain('workspace-alert-channels')
    expect(childNames).toContain('workspace-alert-center')
  })

  it('系统与告警组：待办通知与慢SQL 都不单列，菜单只留各既有入口', () => {
    const systemItems = grouped.filter(leaf => leaf.group === 'system')
    // H-5 那一步是 11 → 9（报警三件收一颗）；M-P110 拍板 Q-1 在这组里新加一颗「账号安全」⇒ 10。
    // 这一颗是一个菜单项带页内两个标签（照上面「报警中心」一口三项的先例），不新开第二颗。
    // FR-P4-1（2026-11-12）再加一颗「平台账号」⇒ 11：平台自己的人单独一屏，不挤进用户管理。
    // 2026-12-12 摘掉「系统设置」（写 system_settings 死配置、无消费方）⇒ 11 → 10。
    // 2026-12-30 全站性能优化新增「慢SQL」⇒ 10 → 11。
    // 2026-12-30「待办通知」并入「报警中心 → 待办通知」页签，平台菜单不再单列 ⇒ 11 → 10。
    // 2026-12-31「慢SQL」收进报警记录按类型筛选，平台菜单不再单列 ⇒ 10 → 9。
    expect(systemItems).toHaveLength(9)
    const labels = systemItems.map(leaf => leaf.label)
    expect(labels).toContain('报警中心')
    expect(labels).toContain('账号安全')
    expect(labels).not.toContain('慢SQL')
    expect(labels).not.toContain('待办通知')
    expect(labels).not.toContain('报警规则')
    expect(labels).not.toContain('报警记录')
    expect(labels).not.toContain('通知渠道')
  })
})

/**
 * Spec-H P3 / H-4：GEO 诊断工作台三收一。
 *
 * `geo/brand`、`geo/diagnosis`、`geo/campaign` 三个路由以前各自占一颗菜单项，
 * 但它们是同一主题（GEO 品牌诊断的档案 / 向导 / 计划与轮次）的不同面。现在：
 * - 容器 `geo/diagnostic` 挂一颗「诊断工作台」，页内三 tab；
 * - 三个老地址变成无名 redirect，带 `?tab=…` 落到对应 tab（收藏夹与文档链接不断）；
 * - 效果与经营 11 → 8（−3：诊断三收一 −2，GEO 总览迁平台段 −1）。
 *
 * 判据：
 * - 老三个路由名不在分组里（它们是无名 redirect，collectMenuLeaves 跳过）；
 * - 新的 `workspace-geo-diagnostic` 在「效果与经营」组里，requiresPermission: geo:brand:view；
 * - 老三个地址在路由表里还在（redirect 也是路由定义），但没名字 ⇒ 不进菜单。
 */
describe('Spec-H P3 / H-4：GEO 诊断工作台三收一', () => {
  it('老三个路由名不在分组里，新的「诊断工作台」在「效果与经营」组', () => {
    const diagnostic = grouped.find(leaf => leaf.routeName === 'workspace-geo-diagnostic')
    expect(diagnostic, '诊断工作台没进菜单').toBeTruthy()
    expect(diagnostic!.label).toBe('诊断工作台')
    expect(diagnostic!.group).toBe('site-effect')
    expect(diagnostic!.permission).toBe('geo:brand:view')
    expect(diagnostic!.tip, '「诊断工作台」是被改短的名字，说明该进 tooltip').toBeTruthy()
    // 老三个路由名不在 grouped 里（它们是无名 redirect，collectMenuLeaves 跳过）
    const oldNames = ['workspace-geo-brand', 'workspace-geo-brand-wizard', 'workspace-geo-campaign']
    oldNames.forEach(name => {
      expect(grouped.find(leaf => leaf.routeName === name), `${name} 还在菜单里`).toBeUndefined()
    })
  })

  it('老地址在路由表里还在（redirect），收藏夹与文档链接不断', () => {
    const workspace = routes.find(route => route.name === 'workspace')
    const childPaths = (workspace?.children ?? []).map(child => child.path)
    expect(childPaths).toContain('geo/brand')
    expect(childPaths).toContain('geo/diagnosis')
    expect(childPaths).toContain('geo/campaign')
    expect(childPaths).toContain('geo/v2')
    expect(childPaths).toContain('geo/diagnostic')
    // 老三个没名字（无名 redirect）；geo/v2 保留路由名（GEO 诊断结果页的「返回/再跑一次」按名字跳回单次诊断分段）
    const childNames = (workspace?.children ?? []).map(child => child.name)
    expect(childNames).not.toContain('workspace-geo-brand')
    expect(childNames).not.toContain('workspace-geo-brand-wizard')
    expect(childNames).not.toContain('workspace-geo-campaign')
    expect(childNames).toContain('workspace-geo-v2')
    expect(childNames).toContain('workspace-geo-diagnostic')
  })

  it('效果与经营组只剩 4 项：经营大盘、诊断工作台、客户管理、数据报表', () => {
    const siteEffectItems = grouped.filter(leaf => leaf.group === 'site-effect')
    expect(siteEffectItems).toHaveLength(4)
    const labels = siteEffectItems.map(leaf => leaf.label)
    expect(labels).not.toContain('GEO 总览')
    expect(labels).not.toContain('运营总览')
    // 2026-12-20：可抓取性体检收编进「诊断工作台 → SEO 诊断台」，不再单占菜单项
    expect(labels).not.toContain('可抓取性体检')
    // 2026-12-20：客户案例迁去「站点内容」——它维护的是门户访客读到的内容，不是经营分析
    expect(labels).not.toContain('客户案例')
    expect(labels).toContain('诊断工作台')
    // 2026-12-26：品牌档案 / 诊断向导 / GEO 单次诊断全部并进诊断工作台的 GEO 诊断台，不再单占菜单项
    expect(labels).not.toContain('品牌档案')
    expect(labels).not.toContain('诊断向导')
    expect(labels).not.toContain('GEO 单次诊断')
    // 2026-12-20 拍板：原「访问统计」改叫「经营大盘」（访问统计不够大气）
    expect(labels).toContain('经营大盘')
    expect(labels).not.toContain('访问统计')
  })

  it('2026-12-20 拍板：「诊断工作台」排在「效果与经营」第二位', () => {
    const sections = buildMenuSections(leaves, SUPER)
    const group = sections.flatMap(section => section.groups).find(item => item.def.key === 'site-effect')
    expect(group, '效果与经营组不在菜单里').toBeTruthy()
    const labels = group!.items.map(item => item.label)
    expect(labels).toHaveLength(4)
    expect(labels[0]).toBe('经营大盘')
    expect(group!.items[1].routeName).toBe('workspace-geo-diagnostic')
    expect(labels[1]).toBe('诊断工作台')
  })
})

/**
 * M-P103 拍板（2026-11-01 八道题）：菜单上印出来的名字统一按 docs/全站叫法对照表-M-P103.md §4 那张词表。
 *
 * 这一条是整个叫法统一的**唯一自动化闸**：屏上正文（几千处）靠人工逐处过，菜单名只有几十处，
 * 而且它同时是页面大标题、面包屑、浏览器标签三处的唯一出处（#606 之后），改错一处三处一起错。
 * 所以这里不写「今天有哪几个名字」的清单，只写「不许再出现左列那些词」——加新页面照样拦。
 */
describe('M-P103：菜单上的名字不许用定稿词表的左列', () => {
  /** 词表左列（会印到屏上的写法）；右列与客户开通/模型配置/横幅/总览这些合规写法不在这里 */
  const BANNED = [
    '租户', '该租户', '当前租户', '租户管理',
    '大模型配置', '向量数据库连接',
    '网站', '仪表板', '仪表盘', '运营概览', '总览仪表盘', '概览',
    'Banner', 'banner', 'BANNER', '轮播图',
    '超管', 'token', 'Token', 'Prompt', 'prompt'
  ]

  /** 菜单上会印出来的每一句：项名、项名后面的说明、组名、组说明、段名、段说明 */
  const menuStrings = (): Array<{ where: string; text: string }> => {
    const items = leaves.flatMap(leaf => [
      { where: `菜单项「${leaf.label}」`, text: leaf.label },
      { where: `菜单项「${leaf.label}」的说明`, text: leaf.tip ?? '' }
    ])
    const groups = MENU_GROUPS.flatMap(def => [
      { where: `组名「${def.label}」`, text: def.label },
      { where: `组名「${def.label}」的说明`, text: def.hint ?? '' }
    ])
    const sections = buildMenuSections(leaves, SUPER).flatMap(section => [
      { where: `段名「${section.label}」`, text: section.label },
      { where: `段名「${section.label}」的说明`, text: section.hint ?? '' }
    ])
    return [...items, ...groups, ...sections]
  }

  it('项名、组名、段名与它们的说明里，一个左列词都没有', () => {
    const hits = menuStrings()
      .map(entry => ({ ...entry, words: BANNED.filter(word => entry.text.includes(word)) }))
      .filter(entry => entry.words.length > 0)
    expect(hits.map(h => `${h.where} 含「${h.words.join('、')}」`), '菜单上还有词表左列的写法').toEqual([])
  })

  it('这把尺不是空跑的：段/组/项三层都真扫到了东西', () => {
    const all = menuStrings()
    // 项名 + 项说明 + 组名 + 组说明 + 段名 + 段说明，菜单上会印的字全在这六类里
    expect(all.length, '一条都没扫到，尺子等于没挂').toBeGreaterThan(0)
    expect(all.filter(e => e.text).length, '扫到的全是空串').toBeGreaterThan(50)
    // 底部固定项（联系平台/工单队列）也在 leaves 里，不靠单独再扫一遍
    const bottom = bottomMenuLeaf(leaves, SUPER)
    expect(bottom, '超管底部那一项取不到，这条尺漏了一层').toBeTruthy()
    expect(all.some(e => e.where.includes(bottom!.label)), `底部项「${bottom!.label}」没进这把尺`).toBe(true)
  })

  /**
   * 六处改名逐字钉住：这一条红了只有两种可能——名字被改回去，或改的时候少改了一处。
   * 上面那条只拦「不许用左列」，拦不住「今天叫『站点总览』明天叫『站点情况』」这种来回换。
   */
  it('2026-11-01 拍板改的那六处菜单名逐字对得上', () => {
    const label = (routeName: string) => leaves.find(leaf => leaf.routeName === routeName)?.label
    expect(label('workspace-tenant')).toBe('客户开通') // 拍板 ⑤，与「客户管理」分开
    expect(label('workspace-ai-models')).toBe('模型配置') // 拍板 ②
    expect(label('workspace-ai-embedding')).toBe('向量化配置') // 拍板 ②
    expect(label('workspace-knowledge-dashboard')).toBe('知识总览') // 拍板 ⑦
    // 原拍板 ⑦ 的「GEO 总览」已随旧页下线（2027-01-02，路由 redirect 到工作台），不再是菜单项
    // 原拍板 ⑦ 的「运营总览」已并入经营大盘页，不再是菜单项（旧地址 redirect 保留）
    expect(label('workspace-portal-wizard')).toBe('新建站点') // 拍板 ⑥
    expect(label('workspace-portal-banners')).toBe('横幅') // 拍板 ⑧
  })

  it('三张「总览」名字互不相同，且都带上所属域（拍板 ⑦ 的「看数的叫总览」不能撞名）', () => {
    const overviewLabels = leaves.map(leaf => leaf.label).filter(label => label.endsWith('总览'))
    expect(new Set(overviewLabels).size, `总览名字有重复：${overviewLabels.join('/')}`).toBe(overviewLabels.length)
    // 「工作台」那一类（干活的屏）不在这次改名范围内，这里只保证「总览」不是一句光秃秃的「总览」
    overviewLabels.forEach(label => expect(label.length, `${label} 只写了「总览」两字，看不出是哪一域`).toBeGreaterThan(2))
  })
})

/**
 * SEC-01 / TEST-FE-04：普通成员看不到「用户管理」。
 * 路由 meta 与菜单显隐读同一个码（user:manage），这里三件一起钉：
 * 路由确实挂着码、缺码的人看不见、持码的人（超管 / 租户管理员模板）看得见。
 */
describe('用户管理入口只发给持 user:manage 的账号', () => {
  const usersLeaf = leaves.find(leaf => leaf.routeName === 'workspace-users')

  it('路由 meta 挂的是 user:manage（不是「已登录就行」）', () => {
    expect(usersLeaf?.permission).toBe('user:manage')
    expect(usersLeaf?.superAdminOnly).toBe(false)
  })

  it('租户普通成员（缺 user:manage）在菜单里看不到这一项', () => {
    expect(usersLeaf).toBeTruthy()
    expect(leafVisible(usersLeaf!, TENANT)).toBe(false)
  })

  it('超管（与租户管理员模板）看得见这一项', () => {
    expect(leafVisible(usersLeaf!, SUPER)).toBe(true)
    const tenantAdmin = {
      isSuperAdmin: false,
      hasPermission: (code: string) => code === 'user:manage',
      openContentEntries: ALL_OPEN
    }
    expect(leafVisible(usersLeaf!, tenantAdmin)).toBe(true)
  })
})
