import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import {
  AccountBookOutlined,
  AimOutlined,
  AlertOutlined,
  ApartmentOutlined,
  ApiOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BarChartOutlined,
  BellOutlined,
  BgColorsOutlined,
  BookOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  EditOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FieldTimeOutlined,
  FolderOutlined,
  FormOutlined,
  FunnelPlotOutlined,
  GlobalOutlined,
  IdcardOutlined,
  MessageOutlined,
  NotificationOutlined,
  PictureOutlined,
  PieChartOutlined,
  ProfileOutlined,
  PropertySafetyOutlined,
  RobotOutlined,
  RocketOutlined,
  SafetyOutlined,
  SearchOutlined,
  SettingOutlined,
  ShareAltOutlined,
  ShopOutlined,
  ShoppingOutlined,
  TagsOutlined,
  TeamOutlined,
  UploadOutlined,
  UserAddOutlined,
  UserOutlined,
  WalletOutlined
} from '@ant-design/icons-vue'

/**
 * 侧边菜单的唯一真相。
 *
 * 为什么要收成一个模块（Spec「建站流程重构」§3.1 硬规则 3）：这一页以前是**手写**的
 * `a-menu-item` 清单，与 `router/index.ts` 各写一份，于是长期养出三类真缺陷——
 * 1. 「栏目管理」「企业信息」各有两个同名异物入口（一个是超管栏目开通，一个是文章分类）；
 * 2. 区块画廊菜单判 `portal:build:preset`、路由守卫要 `portal:build:manage`，看得见点进去 403；
 * 3. 建站项与租户内容维护项并排在一起，用户不知道哪一步、哪个入口。
 *
 * 现在的分工：
 * - **标签、图标、权限码**只来自路由 meta（与守卫读的是同一条 `meta.requiredPermission`，
 *   结构上不可能再分家）；被砍掉的补充说明走 `meta.desc` → `MenuLeaf.tip`（Spec-H §4.2 规则 3/4）；
 * - **分组**是菜单独有的关注点，留在本文件那张表里（一个路由名只出现一次，用例钉住）；
 * - **域**（客户日常 / 平台管理）挂在组上，用来把两拨东西物理分开。
 */

export type MenuDomain = 'tenant' | 'platform'

export interface MenuGroupDef {
  key: string
  label: string
  domain: MenuDomain
  /** 组标题的图标；取不到不报错，但用例要求它必须是注册表里的键 */
  icon: string
  /**
   * 这一组是干什么的。Spec-H §4.2 规则 6 + Q6-a：这句话**不再摊在导航上占第二行**，
   * 只作为组标题的 tooltip 存在（说明不许消失，只许换地方）。
   */
  hint?: string
  /**
   * 整组只给超级管理员看（2026-11-11 拍板）：「搭建与设置」收的是建站参数与上线闸口，
   * 租户管理员从菜单上整个不见——不是把组挪进平台段（租户段的组序、段名都是按使用频率排的），
   * 而是组上挂这面闸，`buildMenuSections` 对非超管整组滤掉。
   * 组内各项自己的叶子闸（权限码 / contentEntry）照旧生效，敲地址进不进得去仍由路由守卫说了算。
   *
   * <p>2026-12-11 W-10 修正：超管切进客户档（viewingAsTenant）时这面**组闸**不再整组退场，
   * 否则「页面搭建」在客户档点不到，六屏验收只能靠直达地址（SYS-J13 的 N-04）。
   * 组内各项仍按叶子闸判：`requiresSuperAdmin` 的项（如门户上线）照旧退场，
   * 只有站点设置、页面搭建这类租户也持码的项留下来。非超管仍然整组不见。</p>
   */
  superAdminOnly?: boolean
}

/**
 * 组的唯一真相：顺序 = 菜单里的上下顺序。
 *
 * Spec-H（后台左侧导航整理）L1 的归组表：16 组 → 11 组，**这一期一项页面都没动、一项都没删**，
 * 只把「一个组名包一个入口」（C-1）和「组名与项名同一句话」（C-2）这两种形状消掉。
 * 硬规则由 `workspace-menu.spec.ts` 钉住：组名 ≤5 字、每组 ≥2 项、组名不与组内项名相同。
 *
 * P3（L2）往下才动入口：H-6 摘掉重复的工单队列（`build-quality` 5 → 4），
 * H-5 把报警三件收成一颗「报警中心」，H-4 把 GEO 三入口收成一颗「诊断工作台」。
 * 每一次摘都在**这里**留一行理由、并在 `MENU_EXCLUDED` 留一条——地址不断，菜单不再重复。
 */
export const MENU_GROUPS: MenuGroupDef[] = [
  // ===== 客户日常（7 组 27 项）=====
  // 2026-12-22：把「AI 增长」再提到「AI 写稿」上方，先看经营结果再进写稿流水线。
  // 2026-12-21 拍板：原「效果与经营」改名「AI 增长」（更贴 AI 业务、不像传统报表）。
  // 组 key 仍是 site-effect（路由归组、折叠状态、图标都按 key 走，不随显示名变动）。
  { key: 'site-effect', label: 'AI 增长', domain: 'tenant', icon: 'chart', hint: 'AI 时代的流量、引用与经营：经营大盘（含引用与来源）、诊断工作台、客户管理与数据报表' },
  { key: 'content', label: 'AI 写稿', domain: 'tenant', icon: 'funnel', hint: '从热词到发布的一条流水线' },
  { key: 'article', label: '文章与素材', domain: 'tenant', icon: 'file-text', hint: '文章、模板与素材库' },
  { key: 'knowledge', label: '知识库', domain: 'tenant', icon: 'book', hint: 'AI 写作与答疑的资料来源' },
  // Spec-Q Q1/Q8（§4.3）：原来 12 项全塞在「站点内容」一组里，「外面进来的东西要处理」
  // 与「我站点上摆出去的东西」与「把站点搭起来改设置」三件事共用一个名字，翻到第三屏才找到招聘。
  // 组名按 Spec-H §4.2 规则 1 不许超 5 个字（`workspace-menu.spec.ts:497` 钉着），
  // 所以 §4.3 表里那句「站点搭建与设置」在这里是「搭建与设置」。
  { key: 'site-content', label: '站点内容', domain: 'tenant', icon: 'global', hint: '你站点上访客看得见的东西：内容工作台（首页横幅与栏目页入口）、站点资料（展示内容、门店、企业信息、法务）、客户案例与招聘管理' },
  { key: 'visitor-interaction', label: '消息与互动', domain: 'tenant', icon: 'message', hint: '站内信、留言管理，以及开通后才显示的读者互动' },
  // 2026-11-11 拍板：这一组收的是建站参数与上线闸口，整组只给超级管理员看；
  // 企业信息（租户自己的内容底稿）已挪去「站点内容」，租户要填的东西不该锁在超管专属的组里。
  // 2026-12-11 W-10：超管切客户档时这一组仍摆出来（页面搭建必须点得到），组内超管专属项照旧退场。
  { key: 'site-setup', label: '搭建与设置', domain: 'tenant', superAdminOnly: true, icon: 'template', hint: '门户上线、站点设置、页面搭建：站点怎么搭起来、参数定在哪里（仅超级管理员可见）' },
  // ===== 平台管理（7 组 32 项）=====
  // 「站点与客户」是**真实依赖**：建站点之前必须先有客户（后端 TenantGuard.requireTenantId
  // 没有租户就直接拒），栏目又是挂在站点上的，所以「新建站点」向导也归这一组。
  // 2026-12-14：原「建站」组整个删除——向导挪进本组，平台提示词并入「系统与告警 → 提示词模板」；
  // 不再留一个只包两颗入口的组（Spec-H C-1）。
  { key: 'build-assets', label: '站点与客户', domain: 'platform', icon: 'database', hint: '先开客户，再用「新建站点」向导建站，然后给站点开栏目；合同台账跟在后面' },
  // 建站资产（2026-12-25 收敛）：五个一级入口收成两个——模板中心（模板库/风格主题/行业配置/参考站导入）
  // 与组件库。旧的一级入口地址全部 redirect 到模板中心对应 tab，菜单不再重复。
  { key: 'build-library', label: '建站资产', domain: 'platform', icon: 'template', hint: '模板中心（模板/风格/行业配置/参考站导入）与组件库：建站资产只留这两个入口' },
  // 2027-01-02：「搜索可见度」组整组删除——组里只剩旧「GEO 总览」一项，而它的跨租户大盘口径
  // 从未实现（未选客户时后端全 0 + 通用建议），租户侧「AI 增长 → 诊断工作台（SEO 诊断台 / GEO 诊断台）」
  // 已有更完整口径。旧地址 redirect 到工作台，见 MENU_EXCLUDED。
  { key: 'build-quality', label: '平台质量', domain: 'platform', icon: 'safety', hint: '页面巡检、整站组装、改版工单、配方质量与模型评测' },
  { key: 'billing', label: '计费', domain: 'platform', icon: 'account-book', hint: '账单、订单、钱包与发票' },
  { key: 'ai', label: 'AI 配置', domain: 'platform', icon: 'robot', hint: '模型、向量化与用量监控' },
  { key: 'system', label: '系统与告警', domain: 'platform', icon: 'setting', hint: '账号权限、审计留痕、报警与待办' },
  // 2026-12-24 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）：平台内部售前前置筛选工具，
  // 面向尚未建租户的意向线索，数据归平台作用域、不跟客户租户绑定，因此直接归平台管理段末尾；
  // 仅超级管理员可见（superAdminOnly），普通租户管理员不暴露，平台模式无需选择客户即可使用。
  { key: 'diagnosis', label: '诊断报告', domain: 'platform', superAdminOnly: true, icon: 'file-search', hint: '售前诊断：基于公开信息采集官网 SEO 与 AI 可见度，生成并分享诊断报告，以及对外报告的品牌设置（平台内部工具，仅超级管理员可见）' }
]

/**
 * 路由名 → 组。菜单只渲染出现在这里的路由；没在这里、也没写进 `MENU_EXCLUDED`、也不是
 * `meta.hidden` 的可见路由会被用例判为「漏挂菜单」（那等于页面做完了但没人进得去）。
 */
export const MENU_GROUP_BY_ROUTE: Record<string, string> = {
  // AI 写稿（2026-11 导航收口：7 颗 → 3 颗）。热词库 / 聚类选题 / AI生成 收进「写稿工作台」的页内 tab
  // （?tab=topics|writing），每日产出收进「自动写稿」tab（?tab=auto）；发布配置收进「发布中心」的
  // 「发布设置」tab。旧五颗栏目连同路由一并下线，不再保留旧地址（栏目都没了，地址也就没有存在的意义）。
  'workspace-content-studio': 'content',
  'workspace-review': 'content',
  'workspace-publish': 'content',
  // 文章与素材（2026-12-20：旧的「内容案例」是门户不读的平行表，整体下线；
  // 门户真正的案例数据源是 operation_case，已归入「站点内容 → 客户案例」）
  'workspace-articles': 'article',
  // 2026-11-16「页面即栏目」：文章分类这份副本已整体下线——`category` 表与 `article.category_id`
  // 都已删除（V218），租户侧的分类页、路由与接口一并移除；栏目只在「站点内容 → 栏目页」维护。
  'workspace-media-library': 'article',
  // 知识库
  'workspace-knowledge-dashboard': 'knowledge',
  'workspace-knowledge-documents': 'knowledge',
  'workspace-knowledge-cards': 'knowledge',
  'workspace-knowledge-categories': 'knowledge',
  'workspace-knowledge-tags': 'knowledge',
  'workspace-knowledge-graph': 'knowledge',
  // ===== 站点内容组拆成三组（Spec-Q Q1 拆 3 组 + Q8 归组，§4.3）=====
  // 2026-12 导航收口（方案 B）：站点内容从 8 项收成 3 项。
  // 横幅作为「内容工作台」内容概览的第一行（首页首屏），点去维护跳独立的横幅管理页；展示内容/门店/企业信息/法务并进「站点资料」的四个 tab；
  // 栏目页从内容工作台的内容位卡片进入。六条旧路由全部保留（见 `MENU_EXCLUDED`），地址、深链与守卫不变。
  // 这一组回答的是「我站点上摆出去的东西」：租户自己填、访客在门户上读。
  'workspace-portal-content': 'site-content',
  'workspace-portal-materials': 'site-content',
  // 客户案例（operation_case）是门户「案例」栏与案例详情页的唯一数据源，属于「访客在站上读到的内容」；
  // 2026-12-20 从「效果与经营」迁来，与内容工作台/站点资料同组维护。
  'workspace-operation-cases': 'site-content',
  'workspace-portal-jobs': 'site-content',
  // 发布前体检（W-05；2026-12-16 收归超管）：回答的是「这站能不能发」，扫的是建站阻塞项，
  // 两个修复动作也都在 build 码上 —— 租户档整条退场（路由 meta.requiresSuperAdmin），
  // 租户自己的上线完成度在工作台上方那条带里看，不再在这里重复摆一个只能读的入口。
  'workspace-portal-readiness': 'site-content',
  // 这一组收的是站内沟通与读者互动：站内信、留言管理，以及开通后才显示的读者互动。
  'workspace-portal-guestbook': 'visitor-interaction',
  // P9-C（G-08）：文章底下的读者评论与点赞。租户没开通（两个开关都关/没有配置行）时
  // 菜单不摆这一项，路由守卫也拦直达地址；判据在 meta.requiresReaderInteraction。
  'workspace-interaction': 'visitor-interaction',
  'workspace-portal-messages': 'visitor-interaction',
  // 这一组回答的是「站点是怎么搭起来的、参数定在哪里」。
  // 「门户上线」在这里而不是在平台段：视图两条分支都在（超管灌演示包、租户看还差什么），
  // 但按 Q7 那一屏的写口是超管专用（后端 checkSuperAdmin），租户侧的「还差什么」走内容工作台的完成度带。
  'workspace-portal-launch': 'site-setup',
  'workspace-portal-site-info': 'site-setup',
  // Q-P7-3：页面搭建对 SITE_ADMIN 是「读自己的页、改页面信息、发布/下线」，建站那半
  // （新建页、区块装配、检查结构、回滚）在视图里按 `portal:build:manage` 守卫。
  // 同一视图两种分支的先例是上面的「门户上线」：一项入口按谁能用它归组，不按名字像不像建站归组
  // （Spec-C §2.1 记过「建站项与租户内容混排」的老病，把它留在 build 组才是复发）。
  'workspace-portal-pages': 'site-setup',
  // 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）：诊断项目列表/工作台、报告品牌设置
  'workspace-diagnosis': 'diagnosis',
  'workspace-diagnosis-brand': 'diagnosis',
  // AI 增长（原「效果与经营」：原「效果与引用」7 项 + 原「运营管理」4 项，都是看结果、跟客户）
  'workspace-portal-analytics': 'site-effect',
  // 2026-12-26：「引用与来源」并入经营大盘的「引用与来源」页签，旧地址 redirect（见 MENU_EXCLUDED）
  // 2027-01-02：旧「GEO 总览」页下线，路由 redirect 到工作台（见 MENU_EXCLUDED）
  // 可抓取性体检（Spec-F §8）：2026-12-20 收编进「诊断工作台 → SEO 诊断台」的「抓取与索引」页签，
  // 不再单占菜单项；旧地址在 router 里用无名 redirect 落到
  // /workspace/geo/diagnostic?tab=seo&section=crawlability（收藏夹与文档链接不断）。
  // GEO 诊断工作台（Spec-H P3 / H-4）：品牌档案/诊断向导/诊断工作台三颗收成一颗，页内三 tab
  // 2026-12-26：GEO 单次诊断并入诊断工作台的 GEO 诊断台 → 单次诊断分段，独立菜单退场（见 MENU_EXCLUDED）
  'workspace-geo-diagnostic': 'site-effect',
  // 原「运营总览」已并入经营大盘（原访问统计）页（栏目分布提前到热门页面前），旧地址在 router 里重定向，不再占菜单项
  'workspace-operation-reports': 'site-effect',
  'workspace-operation-customers': 'site-effect',
  // 新建站点（Spec-M §7.1 / M-P4：五步向导，回答「没找到入口」）。
  // 「前采需求单」这一项从组表里摘出来、路由改成 hidden——地址不断，只是入口收进向导第一步。
  // 2026-12-14：向导从已删除的「建站」组挪进「站点与客户」——建站点本来就是这一组的事，
  // 客户 → 站点 → 栏目 → 新站向导是一条真实依赖链。
  'workspace-portal-wizard': 'build-assets',
  // 2026-12-13：原「建站任务总览」不再单占菜单——收进「新建站点」页顶上的按钮，点开是抽屉；
  // 路线由 `portal/proposal-overview` 永久重定向到向导，旧地址不断。
  // 平台默认提示词（Spec-M D2/P1）2026-12-14 并入「系统与告警 → 提示词模板」：
  // 与 artical 那条链的提示词本来就写同一张 `prompt_template` 表，两页两个入口读同一批行
  // 才是真正的重复。`workspace-portal-prompts` 路由改 redirect 到 system-prompt，见 `MENU_EXCLUDED`。
  // 建站资产（2026-12-25 收敛）：骨架库、样式库、配方库、参考站摄取合并为「模板中心」的四个 tab，
  // 菜单只留模板中心与组件库两个入口；旧路由在 router 里 redirect，并在 MENU_EXCLUDED 留理由。
  'workspace-portal-templates': 'build-library',
  'workspace-portal-blocks': 'build-library',
  // 站点与客户（治理三件）
  'workspace-sites': 'build-assets',
  'workspace-tenant': 'build-assets',
  'workspace-portal-sections': 'build-assets',
  // W-12 To B 台账：回答「谁快到期、谁欠续费、谁还没交付」，与站点/客户同组
  'workspace-contracts': 'build-assets',
  // 2027-01-02：旧「GEO 总览」随「搜索可见度」组整组摘除（平台侧跨租户口径从未实现；
  // 能力在租户「AI 增长 → 诊断工作台」），旧地址 redirect 到工作台，见 MENU_EXCLUDED。
  // 平台质量（原样保留；**「整站组装」不挪回建站**——Spec-C N-2 已定它服务的是已上线站改版，
  // 挪回去等于推翻拍板）
  'workspace-portal-health': 'build-quality',
  'workspace-portal-assemble-jobs': 'build-quality',
  'workspace-portal-tickets': 'build-quality',
  // 配方质量看板（SPEC-T b4）：它是配方库的读数页，与配方库一样只给平台超管，
  // 归「平台质量」——这一组回答的正是「做出来的东西现在质量怎么样」。
  'workspace-portal-recipe-quality': 'build-quality',
  // 模型评测台（SPEC-T b5）：同样是配方族读口 + 平台超管，回答的也是「这套做法现在质量怎么样」，
  // 归「平台质量」而不进「AI 配置」——它不是配模型的地方，是拿 30 格事实挑模型的地方。
  'workspace-ai-model-evals': 'build-quality',
  // Spec-H P3 的 H-6：「平台工单队列」原来在这一组、菜单最下方又有一颗「联系平台」，
  // 两项是同一个视图 `SupportTicketView` 的两个 mode ⇒ 超管在同一侧边栏里看到两个入口、
  // 点进去是同一张表。现在队列挪去下方那一颗（按角色取标题），这里摘掉。
  // 「改版工单」`portal/tickets` 是另一个视图（`RevisionTicketView`），**不许跟着一起收**。
  // 计费
  'workspace-billing-manage': 'billing',
  'workspace-billing-stats': 'billing',
  'workspace-billing-wallet': 'billing',
  'workspace-billing-invoices': 'billing',
  'workspace-billing-orders': 'billing',
  // AI 配置
  'workspace-ai-models': 'ai',
  'workspace-ai-embedding': 'ai',
  'workspace-ai-usage': 'ai',
  // AI 调用日志（GEN-18）：与「用量监控」同族，都是 AI 配置中心里的只读页
  'workspace-ai-logs': 'ai',
  // 系统与告警（原「系统管理」7 + 原「报警与待办」4）
  // Spec-H P3 / H-5：报警三件收成一颗「报警中心」（页内三 tab），10 → 8
  'workspace-system-prompt': 'system',
  'workspace-roles': 'system',
  'workspace-permissions': 'system',
  'workspace-users': 'system',
  // Spec FR-P4-1：平台账号管理——平台自己的人（不挂客户），与 users（客户账号）同一组两颗
  'workspace-platform-accounts': 'system',
  // 2026-12-12：系统设置（写 system_settings 死配置、无消费方）整体下线，路由与后端 Controller 一并移除
  'workspace-audit-log': 'system',
  'workspace-account-security': 'system',
  'workspace-media-storage': 'system',
  'workspace-alert-center': 'system'
}

/**
 * 组内的上下顺序：只对「顺序本身有意义」的组显式写死，没写到的组仍取路由定义顺序。
 *
 * 为什么「站点与客户」这一组必须写死：客户 → 站点 → 栏目是真实依赖（建站点之前先要有客户，
 * 栏目又挂在站点上），而那三条路由在 `router/index.ts` 里隔了五百行（栏目开通在 `portal/sections`，
 * 站点清单与客户开通在文件末尾）。靠定义先后排出来的顺序正好是反的：栏目 → 站点 → 客户。
 * 名单里没写的项排在最后，仍按路由定义顺序。
 */
export const MENU_ITEM_ORDER: Record<string, string[]> = {
  // 客户 → 站点 → 栏目 → 新站向导 → 合同台账：前四步是建站的真实依赖链（2026-12-14 向导并入），
  // 台账是「谁快到期」的收尾。
  'build-assets': [
    'workspace-tenant',
    'workspace-sites',
    'workspace-portal-sections',
    'workspace-portal-wizard'
  ],
  // 建站资产（2026-12-25 收敛）：模板中心在前，组件库在后。
  'build-library': [
    'workspace-portal-templates',
    'workspace-portal-blocks'
  ],
  // 站点内容：内容工作台 → 站点资料 → 客户案例 → 招聘管理 → 发布前体检。
  // 客户案例 2026-12-20 迁入本组，紧挨站点资料（同属访客在站上看到的内容）。
  'site-content': [
    'workspace-portal-content',
    'workspace-portal-materials',
    'workspace-operation-cases',
    'workspace-portal-jobs',
    'workspace-portal-readiness'
  ],
  // 效果与经营：经营大盘看结果，诊断工作台紧跟其后（2026-12-20 拍板：诊断工作台放第二位；
  // 同日「可抓取性体检」收编进诊断工作台的 SEO 诊断台页签，客户案例迁去「站点内容」），
  // 其余保持路由声明顺序——客户管理 → 数据报表（引用与来源并入经营大盘、单次诊断并入诊断工作台）。
  'site-effect': [
    'workspace-portal-analytics',
    'workspace-geo-diagnostic',
    'workspace-operation-customers',
    'workspace-operation-reports'
  ],
  // 诊断报告：先看/建诊断项目（含工作台），再配对外报告品牌。
  diagnosis: ['workspace-diagnosis', 'workspace-diagnosis-brand']
  // 2027-01-02：「搜索可见度」组随旧「GEO 总览」页一起下线（见 MENU_EXCLUDED）
}

/**
 * 有路由但故意不进分组的，逐条写理由（`findMenuOrphanRoutes` 拿这张表放行）。
 * 固定渲染在菜单上/下两端的那些项（工作台、联系平台 / 平台工单队列）也在这里——
 * 它们不是漏挂，是别处渲染。
 */
export const MENU_EXCLUDED: Record<string, string> = {
  'workspace-dashboard': '它是面包屑的「首页」与登录落点，固定在菜单最上方单独渲染，不分组',
  'workspace-portal-support': '租户的「联系平台」：与内容/建站两域都不属于，固定在菜单最下方单独渲染',
  'workspace-portal-support-queue':
    '超管的「平台工单队列」：与上面那颗是同一个视图的另一个 mode，同一颗位置按角色取其一，不再单列一组',
  'workspace-user-profile': '从右上角头像进，不占侧边栏',
  // 2026-12 导航收口（方案 B）：站点内容 8 项 → 3 项。下面六条路由全部保留，地址与守卫不变；
  // 只是入口收进「内容工作台」/「站点资料」的页内 tab，菜单不再单列。
  'workspace-portal-banners': '横幅是「内容工作台」内容概览的第一行（首页首屏），点去维护跳独立页，不单独占一段菜单',
  'workspace-portal-showcase': '展示内容并进「站点资料」的「展示内容」tab，仍在租户自己维护',
  'workspace-portal-stores': '门店并进「站点资料」的「门店」tab；门店按公司归属，不按站点',
  'workspace-portal-company': '企业信息并进「站点资料」的「企业信息」tab，与展示内容同一工作面',
  'workspace-portal-legal': '法务页面并进「站点资料」的「法务文本」tab，与企业信息是同一家企业的对外文本',
  'workspace-portal-columns': '栏目页从内容工作台的内容位卡片进入（持 portal:page:manage 可见），菜单不再单列',
  // 2026-12-14 合并提示词入口：建站提示词页与系统与告警那颗「提示词」读写同一张 prompt_template 表，
  // 统一成「提示词模板」一页（system-prompt）——那一页既有建站那一族，也有其它用途。
  // 旧地址改成 redirect 到它，收藏夹与文档链接不断。
  'workspace-portal-prompts': '建站提示词并入「系统与告警 → 提示词模板」：同一张 prompt_template 表不再有两个入口；旧地址 redirect 到 system-prompt',
  // 2026-12-30 待办通知并入报警记录（统一事件表 alert_event + 同一张列表）：平台菜单只留「报警中心」，
  // 待办在报警记录页按类别筛出（?tab=records&kind=TODO）；旧地址保留（租户账号没有报警中心，仍从这里直达自己的待办）。
  'workspace-notifications': '待办通知并入「系统与告警 → 报警中心 → 报警记录」列表（类别筛待办），平台菜单不再单列；旧地址保留给租户直达与外部链接',
  // 2026-12-31 慢 SQL 记录已并入「报警中心 → 报警记录」按类型筛出，不再单独占一颗菜单入口；
  // 原治理页地址与路由保留（通知跳转 / 收藏链接仍可达）。
  'workspace-slow-sql': '慢 SQL 记录并入「报警中心 → 报警记录」按类型筛选，菜单不再单列；治理页地址与路由保留',
  // 2026-12-25 建站资产收敛：四个旧一级入口并入「模板中心」对应 tab，地址全部 redirect 并带 tab 参数。
  'workspace-portal-skeletons': '模板库并入「模板中心 → 模板库」tab；旧地址 redirect 到 workspace-portal-templates?tab=skeletons',
  'workspace-portal-presets': '样式库并入「模板中心 → 风格主题」tab；旧地址 redirect 到 workspace-portal-templates?tab=presets',
  'workspace-portal-recipes': '配方库并入「模板中心 → 行业配置」tab；旧地址 redirect 到 workspace-portal-templates?tab=recipes',
  'workspace-portal-reference-sites': '参考站摄取收进「模板中心 → 参考站导入（实验）」tab；旧地址 redirect 到 workspace-portal-templates?tab=reference',
  // 2026-12-26 引用与来源并入经营大盘：流量来源与引用明细收进经营大盘顶部「引用与来源」页签，
  // 独立菜单退场；旧地址 redirect 到 workspace-portal-analytics?tab=citations（siteId 等参数保留）。
  'workspace-portal-citations': '流量来源与引用明细并入「经营大盘 → 引用与来源」页签；旧地址 redirect 到 workspace-portal-analytics?tab=citations',
  // 2026-12-26 GEO 单次诊断并入诊断工作台：收进「GEO 诊断台 → 单次诊断」分段，独立菜单退场；
  // 旧地址 redirect 到 workspace-geo-diagnostic?tab=campaign&section=v2（路由名保留，结果页返回不断）。
  'workspace-geo-v2': 'GEO 单次诊断并入「诊断工作台 → GEO 诊断台 → 单次诊断」分段；旧地址 redirect 到 workspace-geo-diagnostic?tab=campaign&section=v2',
  // 2027-01-02 旧「GEO 总览」页下线：平台侧跨租户大盘口径从未实现（未选客户时后端全 0 + 通用建议，
  // 一键修复直接 TENANT_REQUIRED）；租户侧「诊断工作台 → SEO 诊断台 / GEO 诊断台」与经营大盘已覆盖更完整口径。
  // 「搜索可见度」组随之整组退场（组里只剩这一项）；旧地址 redirect 到工作台，收藏夹与文档链接不断。
  'workspace-geoseo-dashboard': '旧「GEO 总览」页已下线（平台侧跨租户口径从未实现）：能力在租户「AI 增长 → 诊断工作台」的 SEO 诊断台 / GEO 诊断台；旧地址 redirect 到工作台',
  // geoseo/competitors 与 geoseo/keywords 那两条不再需要排除理由——路由与视图整体删除了
  // （Spec-F Q6/Q7-A：排名与竞品数字全是人工抄录，`/keywords/{id}/check` 现在返回 501）。
  // 排除表里留一条指向不存在路由的记录，本身就是第二份假真相（与上面 geoseo/company 同一判据）。
}

/** 菜单上下两端各固定一项：路由名写死在这里，视图只认这两个名字，不再手抄标签 */
export const MENU_TOP_ROUTE = 'workspace-dashboard'

/**
 * 菜单最下方那一颗（Spec-H H-6：两颗工单入口收成一颗，按角色显示不同标题）。
 *
 * **顺序即优先级**，取这条名单里第一个「这个人看得见」的项：
 * - `portal:build:review` 只授 SUPER_ADMIN（V93），队列排在前面 ⇒ 超管拿到「平台工单队列」，
 *   他是处理方，同一侧边栏里不再有两个通向同一张表的入口；
 * - `portal:ticket:submit` 授 SUPER_ADMIN + SITE_ADMIN ⇒ 租户拿到的还是「联系平台」。
 * 两条地址都还在路由表里（`MENU_EXCLUDED` 那两行），老收藏夹与文档链接不断。
 */
export const MENU_BOTTOM_ROUTES: string[] = ['workspace-portal-support-queue', 'workspace-portal-support']

/**
 * 图标注册表：路由 meta 里那个字符串 → 组件。
 *
 * 只登记界面上真的会出现的键：以前视图里各处直接 import 组件，加一项就改一次文件；
 * 现在标签来自路由，图标也来自路由（一个字符串），所以这张表必须齐——
 * 缺一个键的后果是「菜单项没了图标但没人报错」，`workspace-menu.spec.ts` 逐条钉住。
 */
const ICONS: Record<string, Component> = {
  'account-book': AccountBookOutlined,
  ai: RobotOutlined,
  aim: AimOutlined,
  alert: AlertOutlined,
  apartment: ApartmentOutlined,
  api: ApiOutlined,
  appstore: AppstoreOutlined,
  article: FileTextOutlined,
  audit: AuditOutlined,
  bell: BellOutlined,
  'bg-colors': BgColorsOutlined,
  book: BookOutlined,
  building: BankOutlined,
  card: IdcardOutlined,
  case: ProfileOutlined,
  category: FolderOutlined,
  chart: BarChartOutlined,
  /** 「每日产出」那颗：到点跑一次的语义用时钟，不用 calendar（这一页管的是自动排产，不是日历） */
  clock: FieldTimeOutlined,
  cloud: CloudServerOutlined,
  cluster: ClusterOutlined,
  dashboard: DashboardOutlined,
  database: DatabaseOutlined,
  edit: EditOutlined,
  file: FileTextOutlined,
  'file-invoice': FileTextOutlined,
  'file-search': FileSearchOutlined,
  'file-text': FileTextOutlined,
  folder: FolderOutlined,
  form: FormOutlined,
  funnel: FunnelPlotOutlined,
  global: GlobalOutlined,
  grid: AppstoreOutlined,
  guestbook: FormOutlined,
  image: PictureOutlined,
  job: UserAddOutlined,
  message: MessageOutlined,
  notification: NotificationOutlined,
  permission: PropertySafetyOutlined,
  'pie-chart': PieChartOutlined,
  profile: ProfileOutlined,
  prompt: EditOutlined,
  report: FileSearchOutlined,
  robot: RobotOutlined,
  rocket: RocketOutlined,
  role: TeamOutlined,
  safety: SafetyOutlined,
  search: SearchOutlined,
  setting: SettingOutlined,
  share: ShareAltOutlined,
  shop: ShopOutlined,
  shopping: ShoppingOutlined,
  tag: TagsOutlined,
  team: TeamOutlined,
  /**
   * 骨架库/页面搭建/样式库那条用 'template'：ant-design-vue 没有「模板」这颗图标，形态上最接近的是 appstore。
   * 单列一行而不是直接把 meta 改成 appstore，是为了让路由里那个字符串读得出语义（皮肤 vs 栅格不是一回事）。
   */
  template: AppstoreOutlined,
  upload: UploadOutlined,
  user: UserOutlined,
  wallet: WalletOutlined
}

export function menuIcon(key: string | undefined): Component | null {
  if (!key) return null
  return ICONS[key] ?? null
}

export interface MenuLeaf {
  routeName: string
  /** 相对 `/workspace` 的路径：点击跳转与选中态都用它，与路由定义同源 */
  key: string
  label: string
  /** 组键；'' = 不进分组（固定项、被摘掉的、meta.hidden 的都是它） */
  group: string
  icon: Component | null
  /** 原始图标键，仅给用例报错时能指出「是哪个字符串没注册」 */
  iconKey: string
  permission?: string
  superAdminOnly: boolean
  /** 栏目开通态门控（Spec-A §7.1）：后端词表里 contentEntry 的取值 */
  contentEntry?: string
  /** 读者互动开通态门控：租户开通（示例评论或虚拟点赞任一开关开启）后才显示与放行 */
  requiresReaderInteraction?: boolean
  /**
   * 这一项的补充说明（来自路由 `meta.desc`）。Spec-H §4.2 规则 3/4：菜单标签只留 ≤6 个字，
   * 被砍掉的那半句（括号语、中英混排的全称）换到 tooltip 里说，不许直接消失。
   */
  tip?: string
  /** 路由定义顺序；`MENU_ITEM_ORDER` 写死过的组以那份名单为准，这里只当兜底 */
  order: number
  /**
   * 这一项的图标色（2026-11-11）：子项图标跟组图标一样要有颜色，颜色上在图标
   * 笔画自己身上（currentColor），不加底色。色由 `assignLeafColors` 按展示顺序
   * 从 `LEAF_PALETTE` 轮转分配——同组必不撞色，相邻项（含跨组边界）也岔开；
   * 分配只看全量叶子，与权限过滤无关，同一项的颜色永远稳定。
   */
  color?: string
}

interface MenuRouteMeta {
  title?: string
  icon?: string
  hidden?: boolean
  requiresSuperAdmin?: boolean
  requiredPermission?: string
  contentEntry?: string
  /** 读者互动：租户开通（示例评论或虚拟点赞任一开关开启）后才显示与放行 */
  requiresReaderInteraction?: boolean
  desc?: string
}

/**
 * 从路由表收集菜单叶子。
 *
 * 参数是 `/workspace` 的那组 children（原样传 `routes` 也行，内部自己找）。
 * 只看**定义顺序**，不用 `router.getRoutes()`：后者按路径权重排过序，组的上下顺序会变成谜。
 * 没名字的纯 redirect 项（`publish-queue`、`ai/vector-db`）被跳过——它们不是入口，是旧地址。
 */
export function collectMenuLeaves(input: readonly RouteRecordRaw[]): MenuLeaf[] {
  const children = workspaceChildren(input)
  const leaves: MenuLeaf[] = []
  children.forEach((child, index) => {
    const name = typeof child.name === 'string' ? child.name : ''
    if (!name || !child.path) return
    const meta = (child.meta ?? {}) as MenuRouteMeta
    leaves.push({
      routeName: name,
      key: child.path,
      label: meta.title || name,
      group: MENU_GROUP_BY_ROUTE[name] ?? '',
      icon: menuIcon(meta.icon),
      iconKey: meta.icon || '',
      permission: meta.requiredPermission,
      superAdminOnly: meta.requiresSuperAdmin === true,
      contentEntry: meta.contentEntry,
      requiresReaderInteraction: meta.requiresReaderInteraction === true,
      tip: meta.desc,
      order: index
    })
  })
  const sorted = leaves.sort((left, right) => left.order - right.order)
  assignLeafColors(sorted)
  return sorted
}

/**
 * 子项图标色板（2026-11-11）：十六色，取 Tailwind -600 档（白底上看得清）。
 * 排列顺序就是把色相拉远——按展示顺序轮转时，相邻两项永远不会是近亲色
 * （蓝→琥珀→青→玫红→紫→黄绿→橙→青蓝→品红→翠绿→靛→红→紫红→金黄→天蓝→绿→回到蓝）。
 * 十六大于任何一组的项数，所以「同组不撞色」是排出来的，不是靠用例祈祷。
 */
export const LEAF_PALETTE: string[] = [
  '#2563eb',
  '#d97706',
  '#0d9488',
  '#e11d48',
  '#7c3aed',
  '#65a30d',
  '#ea580c',
  '#0891b2',
  '#c026d3',
  '#059669',
  '#4f46e5',
  '#dc2626',
  '#9333ea',
  '#ca8a04',
  '#0284c7',
  '#16a34a'
]

/**
 * 按菜单展示顺序（组序 = `MENU_GROUPS`，组内 = 展示顺序）给分组叶子轮转上色。
 * 一个游标走完整个菜单：组与组之间游标不清零，跨组边界也就近岔开；
 * 没分组的（工作台、联系平台）不上色，保持它们「固定项」的中性样子。
 */
function assignLeafColors(leaves: MenuLeaf[]): void {
  let cursor = 0
  MENU_GROUPS.forEach(def => {
    leaves.filter(leaf => leaf.group === def.key).forEach(leaf => {
      leaf.color = LEAF_PALETTE[cursor % LEAF_PALETTE.length]
      cursor += 1
    })
  })
}

function workspaceChildren(input: readonly RouteRecordRaw[]): readonly RouteRecordRaw[] {
  const workspace = input.find(route => route.name === 'workspace')
  return workspace?.children ?? input
}

export interface MenuVisibility {
  isSuperAdmin: boolean
  /**
   * 超管切进某家租户的视角（2026-11-11）：此刻他看到的东西必须与租户管理员
   * 一模一样——超管专属的组/项整批退场，不因「他是超管」而多摆。
   * 只有超管才可能带这个标记（非超管没有租户切换这回事）；不填 = 不在租户视角。
   */
  viewingAsTenant?: boolean
  hasPermission: (code: string) => boolean
  /**
   * 已开通栏目的 contentEntry 集合；`null` = 还没取到或取失败。
   * 没取到时**照样藏**那些声明了 contentEntry 的项（这一项的存在依据就是那份开通态，
   * 依据拿不到就宁可少摆一项）——以前 null 时全摆，用户点到的是必然空白的一页。
   */
  openContentEntries: Set<string> | null
  /**
   * 当前租户是否开通了读者互动（示例评论或虚拟点赞任一开关开启）。
   * 不填 / false 一律按没开通处理：没取到开通态就不摆这一项。
   */
  readerInteractionOpen?: boolean
}

/**
 * 这一项给不给这个人看。
 *
 * 判据全部来自路由 meta，和路由守卫读的是同一份：菜单里没有的项，敲地址也进不去（守卫挡）；
 * 菜单里有的项，点进去必然不 403（同一条码）。这一句就是 §2.1 那两处「看得见点不着」的根治。
 */
export function leafVisible(leaf: MenuLeaf, view: MenuVisibility): boolean {
  // 超管专属的项只在「平台模式」摆出来：非超管当然不见，超管切进租户视角也不见——
  // 视角一旦切过去，看到的东西就要跟租户管理员一模一样
  if (leaf.superAdminOnly && (!view.isSuperAdmin || view.viewingAsTenant === true)) return false
  // 超管跳过细粒度权限检查（超管默认有所有权限，但 permissions 数组可能没列全）
  if (!view.isSuperAdmin && leaf.permission && !view.hasPermission(leaf.permission)) return false
  // 栏目没开通就藏这一项；读不到开通态（null）也藏——依据不在，就不摆这一项
  if (leaf.contentEntry && !view.openContentEntries?.has(leaf.contentEntry)) return false
  // 读者互动没开通（两个开关都关/无配置行/没取到）就藏这一项，与路由守卫同判据
  if (leaf.requiresReaderInteraction && view.readerInteractionOpen !== true) return false
  return true
}

export interface MenuSection {
  domain: MenuDomain
  label: string
  hint: string
  groups: Array<{ def: MenuGroupDef; items: MenuLeaf[] }>
}

/**
 * 两段的标题（Spec-H Q7-a：一行，不再摊出第二行说明）。
 * `hint` 留着当 tooltip——「说明不许消失，只许换地方」（§4.2 规则 6）。
 */
const DOMAINS: Array<{ domain: MenuDomain; label: string; hint: string }> = [
  { domain: 'tenant', label: '客户日常', hint: '日常：填内容、看效果' },
  { domain: 'platform', label: '平台管理', hint: '超级管理员动作：建站、开栏目、改样式、跑诊断' }
]

/**
 * 生成给模板渲染的两段菜单。空的组不留标题（一个标题下没有可点的项，比没有这个标题更让人困惑）。
 *
 * 「平台」段整体不渲染给没有建设权限的人：不是藏起来，而是它的组逐项判完权限/超管之后必然为空。
 */
export function buildMenuSections(leaves: MenuLeaf[], view: MenuVisibility): MenuSection[] {
  return DOMAINS.flatMap(entry => {
    const groups = MENU_GROUPS
      // 整组超管专属的（搭建与设置）整组只滤非超管；超管切进客户档时仍保留这一组，
      // 组内「页面搭建/站点设置」要能点到（W-10），requiresSuperAdmin 的叶子（门户上线）由 leafVisible 退场
      .filter(def => def.domain === entry.domain && !(def.superAdminOnly && !view.isSuperAdmin))
      .map(def => ({ def, items: sortGroupItems(def, leaves.filter(leaf => leaf.group === def.key && leafVisible(leaf, view))) }))
      .filter(group => group.items.length > 0)
    if (!groups.length) return []
    return [{ ...entry, groups }]
  })
}

/** 组内顺序：`MENU_ITEM_ORDER` 写死过的组按那份名单排，没写到的项排最后、仍按路由定义顺序 */
function sortGroupItems(def: MenuGroupDef, items: MenuLeaf[]): MenuLeaf[] {
  const declared = MENU_ITEM_ORDER[def.key]
  if (!declared) return items
  const rank = (leaf: MenuLeaf) => {
    const index = declared.indexOf(leaf.routeName)
    return index < 0 ? declared.length : index
  }
  return [...items].sort((left, right) => rank(left) - rank(right) || left.order - right.order)
}

/**
 * 当前路径该点亮哪一项。
 *
 * 旧实现取「路径首段」并手抄一份前缀白名单，于是 `media/library` 与 `media-storage`
 * 抢同一个 key（图片库高亮跑到素材存储上）。这里改成**最长前缀匹配**：
 * 详情页（`articles/12`、`knowledge/cards/3`）自动归到它的列表项，不需要再抄一份映射。
 */
export function selectedMenuKey(path: string, leaves: MenuLeaf[]): string {
  const relative = path.replace(/^\/workspace\/?/, '').split('?')[0]
  if (!relative) return ''
  const segments = relative.split('/')
  for (let take = segments.length; take > 0; take -= 1) {
    const candidate = segments.slice(0, take).join('/')
    if (leaves.some(leaf => leaf.key === candidate)) return candidate
  }
  return ''
}

/** 面包屑要的两级：组标题与项标题。都不再手抄第二份（`currentParentMenu` 那张 60 行的表就是这么烂掉的） */
export function menuCrumb(key: string, leaves: MenuLeaf[]): { parent?: string; current?: string } {
  const leaf = leaves.find(item => item.key === key)
  if (!leaf) return {}
  // 固定项（工作台、联系平台）没有组：面包屑只留它自己那一级，不硬凑一个「父级」。
  //
  // Spec-H C-2 收口：以前这里打过一条补丁——组名与项名相同时把父级藏掉，免得面包屑连着两格
  // 写同一句话。那是给「文章管理组里有一项也叫文章管理」这种归组错误擦屁股。现在组表与项名
  // 都不许撞车（`workspace-menu.spec.ts` 有硬断言），补丁没有存在的病人，删掉；
  // 留着它反而会把「父级真的该显示」的那些档一起藏掉。
  const def = MENU_GROUPS.find(group => group.key === leaf.group)
  return { parent: def?.label, current: leaf.label }
}

/** 按路由名取叶子（视图用它渲染菜单上下两端，标签与图标仍不抄第二份） */
export function findLeaf(routeName: string, leaves: MenuLeaf[]): MenuLeaf | null {
  return leaves.find(leaf => leaf.routeName === routeName) ?? null
}

/**
 * 菜单最下方那一项该给这个人看哪一颗（Spec-H H-6）。
 *
 * 判据还是 `leafVisible`，也就是路由 meta 上那一条权限码 —— 与守卫同一份，
 * 所以「队列给拿不到 review 码的人露出来」这种形状不可能再出现。
 * 全都不可见时返回 null（比如 CONTENT_EDITOR 两码都没有，V93 明确「编辑不代提」）：
 * 下方那一格整行不渲染，而不是留一行点了 403 的假入口。
 */
export function bottomMenuLeaf(leaves: MenuLeaf[], view: MenuVisibility): MenuLeaf | null {
  for (const routeName of MENU_BOTTOM_ROUTES) {
    const leaf = findLeaf(routeName, leaves)
    if (leaf && leafVisible(leaf, view)) return leaf
  }
  return null
}

/**
 * 「做完页面却进不去」的漏网路由（Spec §3.1 硬规则 7）。
 *
 * 返回应当出现在菜单里却既没分组、也没写排除理由、也不是 meta.hidden 的路由名。
 * 视图不 call 它，它只给用例用——把它放在本文件里是为了让「三张表」在同一处对账。
 */
export function findMenuOrphanRoutes(input: readonly RouteRecordRaw[]): string[] {
  return workspaceChildren(input)
    .filter(child => {
      const name = typeof child.name === 'string' ? child.name : ''
      if (!name) return false
      const meta = (child.meta ?? {}) as MenuRouteMeta
      if (meta.hidden) return false
      return !MENU_GROUP_BY_ROUTE[name] && !MENU_EXCLUDED[name]
    })
    .map(child => String(child.name))
}
