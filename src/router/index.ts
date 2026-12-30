import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router'
import type { RouteComponent } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import message from 'ant-design-vue/es/message'
import { slugOfPath } from '../portal/portalPath'
import { PORTAL_LOCALE_ROUTE_PARAM } from '../portal/localePath'
import { isPortalPath, withSitePreviewToken } from '../portal/previewNavigation'
import { useReviewMode } from '../portal/useReviewMode'
import { safeInternalPath } from '../utils/redirect'
import { recordPageView } from '../utils/errorMetrics'
import { markNavigationEnd, markNavigationStart } from '../utils/perfMetrics'

// 🔐 主布局
const WorkspaceView = () => import('../views/workspace/WorkspaceView.vue')
// 类型定义
type LazyComponent = () => Promise<{ default: RouteComponent }>

// 路由懒加载
const createRoute = (path: string, component: LazyComponent, name?: string) => ({
  path,
  name,
  component
})

// 🔐 登录页面
const LoginView = () => import('../views/LoginView.vue')

// 🔓 客户选择页（Spec-C §7 新增页 / §5 的公开两口）：免鉴权、令牌即准入（拍板 10），
// 与登录页同属「管理端外壳之外」的那一小撮路由。刻意不挂进 /workspace 的 children：
// 侧边菜单是从那组 children 单源生成的（navigation/workspaceMenu.ts 的 collectMenuLeaves），
// 挂进去就等于往租户/超管导航里塞一个客户页入口 —— 路由那份用例钉着这一条。
const ClientDecisionView = () => import('../views/portal/ClientDecisionView.vue')

// 📚 知识库模块
const KnowledgeDashboardView = () => import('../views/knowledge/KnowledgeDashboardView.vue')
const KnowledgeDocumentView = () => import('../views/knowledge/KnowledgeDocumentView.vue')
const KnowledgeGraphView = () => import('../views/knowledge/KnowledgeGraphView.vue')
const KnowledgeCategoryView = () => import('../views/knowledge/KnowledgeCategoryView.vue')
const KnowledgeCardListView = () => import('../views/knowledge/KnowledgeCardListView.vue')
const KnowledgeCardDetailView = () => import('../views/knowledge/KnowledgeCardDetailView.vue')
const KnowledgeCardEditView = () => import('../views/knowledge/KnowledgeCardEditView.vue')
const KnowledgeTagView = () => import('../views/knowledge/KnowledgeTagView.vue')

// ✍️ 文章系统模块
const ArticleDetailView = () => import('../views/article/ArticleDetailView.vue')
const ArticleEditView = () => import('../views/article/ArticleEditView.vue')
const ImageLibraryView = () => import('../views/article/ImageLibraryView.vue')

// 📚 热词库模块（原热词管理→企业关键词生产体系，统一走 keyword SOT）
// 菜单标签叫「热词库（搜索联想）」（Spec-F Q11-A）：这一页装的是百度联想抓来的真词，
// 与 GEO 向导里那列「核心词」（人给 AI 出的题定锚点用的）不是同一个东西，一个词只指一个东西。
const ContentStudioView = () => import('../views/workspace/ContentStudioView.vue')

// 💰 计费系统模块
const BillingView = () => import('../views/billing/BillingView.vue')
const BillingStatsView = () => import('../views/billing/BillingStatsView.vue')
const WalletView = () => import('../views/billing/WalletView.vue')
const InvoiceView = () => import('../views/billing/InvoiceView.vue')
const OrdersView = () => import('../views/billing/OrdersView.vue')

// 🏢 门户网站模块
const PortalDynamicPage = () => import('../portal/PortalDynamicPage.vue')
const PortalArticleDetail = () => import('../portal/PortalArticleDetail.vue')
const PortalCaseDetail = () => import('../portal/PortalCaseDetail.vue')
const BannerManageView = () => import('../views/portal/BannerManageView.vue')
const ShowcaseManageView = () => import('../views/portal/ShowcaseManageView.vue')
const StoreManageView = () => import('../views/portal/StoreManageView.vue')
const JobManageView = () => import('../views/portal/JobManageView.vue')
const MessageManageView = () => import('../views/portal/MessageManageView.vue')
const GuestbookManageView = () => import('../views/portal/GuestbookManageView.vue')
const CompanyInfoView = () => import('../views/portal/CompanyInfoView.vue')
// 法务页（隐私政策 / 服务条款）：系统按本租户企业信息默认生成，租户可改正文四格
const LegalPageView = () => import('../views/portal/LegalPageView.vue')
const PortalSiteInfoView = () => import('../views/portal/PortalSiteInfoView.vue')
const PortalContentWorkbenchView = () => import('../views/portal/PortalContentWorkbenchView.vue')
// 站点资料（2026-12 导航收口）：展示内容 / 门店 / 企业信息 / 法务文本四条菜单收进这一页四个 tab
const PortalMaterialsView = () => import('../views/portal/PortalMaterialsView.vue')
const SectionManageView = () => import('../views/portal/SectionManageView.vue')
const BlockShowcaseView = () => import('../views/portal/BlockShowcaseView.vue')
const TemplateCenterView = () => import('../views/portal/TemplateCenterView.vue')
// b4 配方质量看板：与配方库同两枚权限码、同样只给平台超管
const RecipeQualityView = () => import('../views/portal/RecipeQualityView.vue')
const AssembleJobView = () => import('../views/portal/AssembleJobView.vue')
const SiteBriefsView = () => import('../views/portal/SiteBriefsView.vue')
const SiteWizardView = () => import('../views/portal/SiteWizardView.vue')
const BriefIntakeView = () => import('../views/portal/BriefIntakeView.vue')
const BriefDetailView = () => import('../views/portal/BriefDetailView.vue')
const CandidateGalleryView = () => import('../views/portal/CandidateGalleryView.vue')
const SpecDocumentView = () => import('../views/portal/SpecDocumentView.vue')
// 提示词模板（2026-12-14 合并入口）：原来「建站 → 建站提示词」与「系统与告警 → 提示词」
// 两页读写同一张 prompt_template 表，现在只剩这一页：一张清单，顶部切「建站那一族 / 其它用途」。
const PromptTemplatesView = () => import('../views/admin/PromptTemplatesView.vue')
const PageBuilderView = () => import('../views/portal/PageBuilderView.vue')
// 发布前体检（W-05）：站点级阻塞项一屏读完，修法只给两个幂等动作
const PublishReadinessView = () => import('../views/portal/PublishReadinessView.vue')
const RevisionTicketView = () => import('../views/portal/RevisionTicketView.vue')
const PortalHealthView = () => import('../views/portal/PortalHealthView.vue')
const PortalAnalyticsView = () => import('../views/analytics/PortalAnalyticsView.vue')
const PortalLaunchView = () => import('../views/onboarding/PortalLaunchView.vue')
const SupportTicketView = () => import('../views/portal/SupportTicketView.vue')

// 🔍 SEO & GEO 模块
// Spec-C §7 P5：站点级 SEO/GEO 那两页（GeoSeoConfigView、GeoSeoCompanyView）已并入「网站信息」
// （portal/site-info，租户可读可写），这两个视图与其路由一起删除；企业信息只剩 portal/company 一处。
const GeoSeoDashboardView = () => import('../views/geoseo/GeoSeoDashboardView.vue')

// 🧭 GEO 品牌诊断（Spec-F §11.2 P1）：品牌档案/竞品组/两类题池 + 五步向导（第⑤步 P2 才落地）
const GeoBrandProfileView = () => import('../views/geobrand/GeoBrandProfileView.vue')
const GeoBrandDiagnosisWizardView = () => import('../views/geobrand/GeoBrandDiagnosisWizardView.vue')
const GeoCampaignWorkbenchView = () => import('../views/geocampaign/GeoCampaignWorkbenchView.vue')
const GeoDiagnosticWorkbenchView = () => import('../views/geocampaign/GeoDiagnosticWorkbenchView.vue')
const GeoCampaignReportView = () => import('../views/geocampaign/GeoCampaignReportView.vue')
const GeoV2RunView = () => import('../views/geoV2/GeoV2RunView.vue')
// 🔓 诊断报告的只读外链（Spec-G G6）：令牌就在地址里，形状跟 /brief/:token 同一条路 ——
// 顶层路由 + requiresAuth:false，刻意不挂进 /workspace 的 children（侧边菜单由那组 children 单源生成）。
const GeoReportPublicView = () => import('../views/geocampaign/GeoReportPublicView.vue')

// 📋 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）：项目列表 / 工作台 / 报告品牌设置 + 公开只读报告页
const DiagnosticProjectsView = () => import('../views/diagnostic/DiagnosticProjectsView.vue')
const DiagnosticProjectDetailView = () => import('../views/diagnostic/DiagnosticProjectDetailView.vue')
const DiagnosticBrandConfigView = () => import('../views/diagnostic/DiagnosticBrandConfigView.vue')
const DiagnosticPublicReportView = () => import('../views/diagnostic/DiagnosticPublicReportView.vue')

// 🤖 AI 配置模块
const ModelConfigView = () => import('../views/ai/ModelConfigView.vue')
const EmbeddingConfigView = () => import('../views/ai/EmbeddingConfigView.vue')
const ModelUsageView = () => import('../views/ai/ModelUsageView.vue')
const AiLogsView = () => import('../views/ai/AiLogsView.vue')
// b5 模型评测台：内部选型记录（10 单 × 3 模型 × 6 维），读口沿用配方库
const ModelEvalView = () => import('../views/ai/ModelEvalView.vue')

// 📊 运营管理模块
const CaseManageView = () => import('../views/operation/CaseManageView.vue')
const DataReportView = () => import('../views/operation/DataReportView.vue')
const CustomerManageView = () => import('../views/admin/CustomerManageView.vue')

// 用户中心
const UserProfileView = () => import('../views/user/UserProfileView.vue')

// 工作流页面
const DashboardView = () => import('../views/workspace/DashboardView.vue')
const ReviewPanel = () => import('../views/workspace/ReviewPanel.vue')
const PublishCenterView = () => import('../views/workspace/PublishCenterView.vue')
const ArticlesPanel = () => import('../views/workspace/ArticlesPanel.vue')
const RolesPanel = () => import('../views/workspace/RolesPanel.vue')
const PermissionsPanel = () => import('../views/workspace/PermissionsPanel.vue')
const UsersPanel = () => import('../views/workspace/UsersPanel.vue')
// 平台账号管理（Spec FR-P4-1）：平台自己的人，与 users（客户账号）分屏
const PlatformAccountsPanel = () => import('../views/workspace/PlatformAccountsPanel.vue')
const AuditLogView = () => import('../views/workspace/AuditLogView.vue')
const AccountSecurityView = () => import('../views/workspace/AccountSecurityView.vue')
const MediaStorageView = () => import('../views/workspace/MediaStorageView.vue')
const ContractLedgerView = () => import('../views/workspace/ContractLedgerView.vue')
const SitesView = () => import('../views/workspace/SitesView.vue')
const TenantPanel = () => import('../views/workspace/TenantPanel.vue')
const AlertRuleManageView = () => import('../views/workspace/AlertRuleManageView.vue')
const AlertChannelView = () => import('../views/workspace/AlertChannelView.vue')
const AlertCenterView = () => import('../views/workspace/AlertCenterView.vue')
const NotificationInboxView = () => import('../views/workspace/NotificationInboxView.vue')
const SlowSqlView = () => import('../views/workspace/SlowSqlView.vue')
const InteractionView = () => import('../views/workspace/InteractionView.vue')
const NotFoundView = () => import('../views/NotFoundView.vue')
// Q3 对外行业展示页：匿名可读，不进客户后台；数据只来自公开端点
const IndustryShowcaseView = () => import('../views/public/IndustryShowcaseView.vue')
// 列表三态契约示例页（SPEC-UI-8 G3）：只在地址栏可达，不进菜单
const ListStateDemoView = () => import('../views/dev/ListStateDemoView.vue')
// 读失败度量看板（SPEC-UI-9 H4-2）：现场排障用，只在地址栏可达
const ErrorMetricsView = () => import('../views/dev/ErrorMetricsView.vue')

/**
 * 路由 meta 里那 80 条 `breadcrumb: ['首页', '…', '…']` 已整体删除（Spec-F Q10-A）。
 *
 * 删的理由不是「太长」，而是它没有任何读者：界面上那行面包屑由
 * `views/workspace/WorkspaceView.vue` 的 `menuCrumb(currentMenuKey, menuLeaves)` 现算，
 * 父级取自菜单组表、当前页取自 `meta.title`——这份 breadcrumb 数组是它的第二份真相，
 * 而且已经和菜单对不上（组改名、项挪组时没人回来改它）。
 * 于是「面包屑」这件事只有一个来源：路由 meta.title（标签）+ navigation/workspaceMenu.ts（分组）。
 * 用例见 navigation/__tests__/workspace-menu.spec.ts 里「面包屑仍然只从菜单树算出来」那一条。
 */
/**
 * 非默认语言的门户路由：默认语言不带前缀，其余语言 `/{canonical}`（en、zh-cn、ja…）。
 * 组件与取数逻辑完全复用默认语言那一套，语言由 `resolvePortalLocale()` 从路径读出来。
 * 这里用词表约束，而不是像过去那样只给 `/en` 写一套：切换默认语言后 /zh-cn 必须有路由。
 */
const localizedPortalRoutes: RouteRecordRaw[] = [
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}`,
    name: 'portal-home-localized',
    component: PortalDynamicPage,
    props: { slug: 'home' },
    meta: { title: 'Home', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/about`,
    name: 'portal-about-localized',
    component: PortalDynamicPage,
    props: { slug: 'about' },
    meta: { title: 'About Us', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/services`,
    name: 'portal-services-localized',
    component: PortalDynamicPage,
    props: { slug: 'services' },
    meta: { title: 'Services', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/cases`,
    name: 'portal-cases-localized',
    component: PortalDynamicPage,
    props: { slug: 'cases' },
    meta: { title: 'Case Studies', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/news`,
    name: 'portal-news-localized',
    component: PortalDynamicPage,
    props: { slug: 'news' },
    meta: { title: 'Articles', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/contact`,
    name: 'portal-contact-localized',
    component: PortalDynamicPage,
    props: { slug: 'contact' },
    meta: { title: 'Contact', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/jobs`,
    name: 'portal-jobs-localized',
    component: PortalDynamicPage,
    props: { slug: 'jobs' },
    meta: { title: 'Careers', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/p/:slug`,
    name: 'portal-page-localized',
    component: PortalDynamicPage,
    props: route => ({ slug: String(route.params.slug ?? '') }),
    meta: { title: 'Page', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/news/:idOrSlug`,
    name: 'portal-article-detail-localized',
    component: PortalArticleDetail,
    meta: { title: 'Article', requiresAuth: false }
  },
  {
    path: `/:lang${PORTAL_LOCALE_ROUTE_PARAM}/cases/:id`,
    name: 'portal-case-detail-localized',
    component: PortalCaseDetail,
    meta: { title: 'Case Study', requiresAuth: false }
  }
]

export const routes: RouteRecordRaw[] = [
  // Q3 对外行业展示页。放在门户路由之前：它是平台公开面，不解析访问域名，
  // 也不吃 ?site= 的站点身份；五个演示站从卡片点出去才是各自的站。
  {
    path: '/showcase',
    name: 'industry-showcase',
    component: IndustryShowcaseView,
    meta: { title: '行业样板间', requiresAuth: false }
  },
  // 🌐 门户网站前台页面。内置页的短路径都挂同一个组件：slug 由路径换算（见 portalPath.ts），
  // 取数与渲染只此一条路。这里曾经是「灰度闸门」PortalHome——站点没开页面模型就
  // 退回三套写死的旧模板，两条渲染路径并存；旧模板与那个开关已整条删除（Spec D3 / R8 的 sunset 项）。
  {
    path: '/',
    name: 'portal-home',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '首页', requiresAuth: false }
  },
  {
    path: '/about',
    name: 'portal-about',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '关于我们', requiresAuth: false }
  },
  {
    path: '/services',
    name: 'portal-services',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '服务项目', requiresAuth: false }
  },
  {
    path: '/cases',
    name: 'portal-cases',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '案例展示', requiresAuth: false }
  },
  {
    path: '/news',
    name: 'portal-news',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '新闻动态', requiresAuth: false }
  },
  {
    path: '/contact',
    name: 'portal-contact',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '联系我们', requiresAuth: false }
  },
  // 招聘页：内置页（后端 BuiltInPages 有它，PortalUrls.page 才发得出 /jobs 这个短地址），
  // 区块 job-list 绑 {"$data":"jobs"}。历史上 /jobs 只存在于后端清单里、前端没有这条路由，
  // 所以它是个打不开的门面；这次是地址、内置页、区块三者一起补上的。
  {
    path: '/jobs',
    name: 'portal-jobs',
    component: PortalDynamicPage,
    props: route => ({ slug: slugOfPath(route.path) }),
    meta: { title: '加入我们', requiresAuth: false }
  },
  // 租户自定义页：路径由后端 PortalUrls.page() 生成（内置页仍走上面那些原路径，不搬家）
  {
    path: '/p/:slug',
    name: 'portal-page',
    component: PortalDynamicPage,
    props: route => ({ slug: String(route.params.slug ?? '') }),
    meta: { title: '页面', requiresAuth: false }
  },
  // 法务页短地址兼容：历史链接与站外资料里写过 /privacy、/terms，正式地址是 /p/privacy、/p/terms。
  // 只对这两条做定向重定向并保留查询串（站点参数 ?site= 与预览令牌都在 query 上），其余未知路径仍走 404。
  {
    path: '/privacy',
    name: 'portal-privacy-alias',
    redirect: to => ({ path: '/p/privacy', query: to.query, hash: to.hash }),
    meta: { requiresAuth: false }
  },
  {
    path: '/terms',
    name: 'portal-terms-alias',
    redirect: to => ({ path: '/p/terms', query: to.query, hash: to.hash }),
    meta: { requiresAuth: false }
  },
  // 候选站 demo 页的直链兼容：候选站页面 slug 形如 demo-1/demo-2，正式地址是 /p/demo-1，
  // 但生成结果/人工拷贝里常把它写成 /demo-1。这里只对 demo-<数字> 做定向重定向并保留查询串
  // （预览令牌/站点参数都在 query 上），其余未知路径仍走 404，不把 404 一并吞成 200。
  {
    path: '/:slug(demo-\\d+)',
    name: 'portal-demo-alias',
    redirect: to => ({ path: `/p/${String(to.params.slug ?? '')}`, query: to.query, hash: to.hash }),
    meta: { requiresAuth: false }
  },
  // 详情页：路径与后端 PortalUrls（sitemap / llms.txt / 门户列表返回的 link）完全一致，
  // 少了这两条路由，爬虫按 sitemap 抓过来全是 404，访客点新闻列表也是 404。
  {
    path: '/news/:idOrSlug',
    name: 'portal-article-detail',
    component: PortalArticleDetail,
    meta: { title: '文章详情', requiresAuth: false }
  },
  {
    path: '/cases/:id',
    name: 'portal-case-detail',
    component: PortalCaseDetail,
    meta: { title: '案例详情', requiresAuth: false }
  },
  // 非默认语言门户：与上面同一批组件，只多一个语言前缀（中英双语改造）
  ...localizedPortalRoutes,
  // 登录页面
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { title: '登录', requiresAuth: false }
  },
  // 客户选择页：令牌就在地址里（拍板 10「打开链接即可看，零身份表单」），没有任何登录/权限要求。
  // 数据来自 Spec-C §5 的两行公开端点 `/api/portal/public/brief/{token}`（一读一写）。
  {
    path: '/brief/:token',
    name: 'portal-client-decision',
    component: ClientDecisionView,
    meta: { title: '建站方案确认', requiresAuth: false }
  },
  // 诊断报告只读外链（Spec-G G6）：拿着那条链接的人没有后台账号，也不需要。
  // 数据全部来自 `/api/geo/public/{令牌}/...` 那六个 GET，URL 上没有可换的轮次号（轮次由令牌作用域定）。
  {
    path: '/geo-report/:token',
    name: 'geo-report-public',
    component: GeoReportPublicView,
    meta: { title: 'GEO 诊断报告（只读）', requiresAuth: false }
  },
  // 售前诊断报告只读外链：令牌在地址里，无需登录；数据只来自 `/api/diagnostic/public/{令牌}` 两个 GET
  {
    path: '/diagnostic-report/:token',
    name: 'diagnostic-public-report',
    component: DiagnosticPublicReportView,
    meta: { title: '售前诊断报告（只读）', requiresAuth: false }
  },
  {
    path: '/workspace',
    name: 'workspace',
    component: WorkspaceView,
    redirect: '/workspace/dashboard',
    meta: { requiresAuth: true },
    children: [
      // ===== 📊 工作区仪表板 =====
      {
        path: 'dashboard',
        name: 'workspace-dashboard',
        component: DashboardView,
        meta: { title: '工作台', icon: 'dashboard' }
      },

      // ===== 📚 内容生产工作流 =====
      {
        // 2026-11-25 收口：热词库 / 聚类分析 / AI生成 / 每日产出 四颗菜单合并成这一颗（页内 tab）。
        // 旧地址（keywords / cluster / article-generate / daily-output）连同栏目一起下线，不保留跳转。
        // tab 与子视图进 query（tab=topics|writing|auto、view=keywords|clusters），页内跳转不丢上下文。
        path: 'content-studio',
        name: 'workspace-content-studio',
        component: ContentStudioView,
        meta: { title: '写稿工作台', desc: '找选题、写文章、自动写稿，一条流水线', icon: 'ai', requiredPermission: 'content:output:view' }
      },
      {
        path: 'review',
        name: 'workspace-review',
        component: ReviewPanel,
        meta: { title: '审核管理', icon: 'audit', requiredPermission: 'article:review' }
      },
      {
        path: 'publish',
        name: 'workspace-publish',
        component: PublishCenterView,
        meta: { title: '发布中心', icon: 'upload', requiredPermission: 'site:publish' }
      },
      {
        // 发布队列已合并进发布中心，保留旧地址可达
        path: 'publish-queue',
        redirect: { name: 'workspace-publish' }
      },

      // ===== ✍️ 文章与素材 =====
      {
        path: 'articles',
        name: 'workspace-articles',
        component: ArticlesPanel,
        // Spec-H C-2：这一项以前也叫「文章管理」，而它上面那个组标题同样叫「文章管理」，
        // 菜单里连着两行同一句话（面包屑还为此打过补丁）。组改名「文章与素材」，这一项改叫「文章列表」。
        meta: { title: '文章列表', icon: 'article' }
      },
      {
        path: 'articles/:id',
        name: 'workspace-article-detail',
        component: ArticleDetailView,
        meta: { title: '文章详情', hidden: true }
      },
      {
        path: 'articles/edit/:id?',
        name: 'workspace-article-edit',
        component: ArticleEditView,
        meta: { title: '编辑文章', hidden: true }
      },
      {
        path: 'media/library',
        name: 'workspace-media-library',
        component: ImageLibraryView,
        // 这个视图此前一直存在但没有路由：进不去的界面等于没有界面（问题八裁决「要挂路由的」）。
        // 它读的是 /api/media 那一族，素材的使用次数/标签/改动时间现在是真数据（V103 起）。
        // 权限码用库里既有且已授角色的 media:manage——后端的 /api/media 本身只吃 JWT + 租户归属，
        // 这里挂码只是不让没有码的角色看到一个点了必报错的入口。
        // Spec-J J3：改名「素材库」——它管的是发布侧素材（media），与知识库的语料文档不是一回事。
        meta: { title: '素材库', icon: 'image', requiredPermission: 'media:manage' }
      },

      // ===== 📚 知识库 =====
      {
        path: 'knowledge/dashboard',
        name: 'workspace-knowledge-dashboard',
        component: KnowledgeDashboardView,
        // 拍板⑦：看数的屏统一叫「总览」；整站有三张总览，项名带上所属域才分得开
        meta: { title: '知识总览', desc: '知识库的数据总览：资料、卡片与图谱的量', icon: 'dashboard', requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/documents',
        name: 'workspace-knowledge-documents',
        component: KnowledgeDocumentView,
        meta: { title: '资料库', icon: 'folder', requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/graph',
        name: 'workspace-knowledge-graph',
        component: KnowledgeGraphView,
        meta: { title: '知识图谱', icon: 'apartment', requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/categories',
        name: 'workspace-knowledge-categories',
        component: KnowledgeCategoryView,
        meta: { title: '知识分类', icon: 'category', requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/cards',
        name: 'workspace-knowledge-cards',
        component: KnowledgeCardListView,
        meta: { title: '知识卡片', icon: 'card', requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/cards/:id',
        name: 'workspace-knowledge-card-detail',
        component: KnowledgeCardDetailView,
        meta: { title: '卡片详情', hidden: true, requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/cards/edit/:id?',
        name: 'workspace-knowledge-card-edit',
        component: KnowledgeCardEditView,
        meta: { title: '编辑卡片', hidden: true, requiredPermission: 'knowledge:view' }
      },
      {
        path: 'knowledge/tags',
        name: 'workspace-knowledge-tags',
        component: KnowledgeTagView,
        meta: { title: '标签管理', icon: 'tag', requiredPermission: 'knowledge:view' }
      },

      // 旧「内容案例」已下线（V268）：它与「客户案例」是两张平行表，但门户只读 operation_case，
      // 旧表里全是演示与 E2E 残留。地址留 redirect 保持收藏夹可达，落到「站点内容 → 客户案例」。
      { path: 'case/list', redirect: to => ({ path: '/workspace/operation/cases', query: to.query }) },

      // ===== 💰 计费系统 =====
      {
        path: 'billing/manage',
        name: 'workspace-billing-manage',
        component: BillingView,
        meta: { title: '账单管理', icon: 'account-book', requiresSuperAdmin: true }
      },
      {
        path: 'billing/stats',
        name: 'workspace-billing-stats',
        component: BillingStatsView,
        meta: { title: '消费统计', icon: 'chart', requiresSuperAdmin: true }
      },
      {
        path: 'billing/wallet',
        name: 'workspace-billing-wallet',
        component: WalletView,
        meta: { title: '我的钱包', icon: 'wallet', requiresSuperAdmin: true }
      },
      {
        path: 'billing/invoices',
        name: 'workspace-billing-invoices',
        component: InvoiceView,
        meta: { title: '发票管理', icon: 'file-invoice', requiresSuperAdmin: true }
      },
      {
        path: 'billing/orders',
        name: 'workspace-billing-orders',
        component: OrdersView,
        meta: { title: '订单管理', icon: 'shopping', requiresSuperAdmin: true }
      },

      // ===== 🏢 门户网站 =====
      {
        path: 'portal/launch',
        name: 'workspace-portal-launch',
        component: PortalLaunchView,
        // Spec-Q Q7：这一屏收成超管专用。租户那一半真正要的「还差什么才能上线」已经并进
        // 内容工作台的完成度带（§4.4），而这一屏剩下的动作（灌演示包、转正式内容）后端本来就是
        // checkSuperAdmin（AdminTenantController），租户账号看得见点进去只拿到一串 403。
        meta: { title: '门户上线', icon: 'rocket', requiresSuperAdmin: true }
      },
      // 「模板管理」这一项随 portal_template 整条删除：挑了模板也不会改变访客看到的样子，
      // 换样式由「样式库」（portal/presets，皮肤 + 平台模板）承担。
      {
        path: 'portal/content',
        name: 'workspace-portal-content',
        component: PortalContentWorkbenchView,
        // 租户门户的落地页（Spec §7.1）：卡集合完全来自 /api/portal/sections，页面里一个开关都没有
        meta: {
          title: '内容工作台',
          icon: 'grid',
          requiredPermission: 'portal:siteinfo:manage'
        }
      },
      {
        path: 'portal/materials',
        name: 'workspace-portal-materials',
        component: PortalMaterialsView,
        // 2026-12 导航收口（方案 B）：展示内容 / 门店 / 企业信息 / 法务文本四条菜单收进这一页的四个 tab。
        // 四条旧地址全部保留（见 `workspaceMenu.ts` 的 `MENU_EXCLUDED`），深链与守卫不变。
        meta: {
          title: '站点资料',
          icon: 'database',
          requiredPermission: 'portal:siteinfo:manage'
        }
      },
      {
        path: 'portal/sections',
        name: 'workspace-portal-sections',
        component: SectionManageView,
        // 栏目开关是建设域（N5）：租户令牌打这条路径应当真 403，与后端 @RequirePermission 同一个码。
        // 改名「栏目开通」：这一项是超管开关站点栏目，与租户那一项「文章分类」（文章的分类）是两回事，
        // 以前两处都叫「栏目管理」，用户按名字找必然找错（Spec §2.1）。
        meta: {
          title: '栏目开通',
          icon: 'grid',
          requiredPermission: 'portal:build:section'
        }
      },
      {
        // 新建站点向导（Spec-M §3 五步 / §7.1，D3：入口只给超管）。
        // 它排在「建站」组第一项靠的是路由定义顺序（这一组没在 `MENU_ITEM_ORDER` 里写死顺序；
        // 「站点与租户」那一组写了，因为那三页的真实依赖跟它们在文件里的先后正好相反）。
        path: 'portal/wizard',
        name: 'workspace-portal-wizard',
        component: SiteWizardView,
        meta: {
          title: '新建站点',
          desc: '需求单 → 说明书 → 估价与出方案 → 候选比较 → 选定转正，五步一条线，每步只摆今天真能做的动作',
          icon: 'rocket',
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        // 建站任务总览已收进「新建站点」页的抽屉（2026-12-13，用户拍板不单占菜单）；
        // 旧地址不断，直接落到向导（页码入口在向导顶上那颗按钮）。
        path: 'portal/proposal-overview',
        redirect: { name: 'workspace-portal-wizard' },
      },
      {
        path: 'portal/briefs',
        name: 'workspace-portal-briefs',
        component: SiteBriefsView,
        // 前采需求单是建站主线的第一站（Spec §3.2）：超管录 13 题需求，后面才有候选站可出。
        // 闸与相邻建设页同码（菜单显隐、路由守卫、后端 @RequirePermission 三处一个码，Spec §3.1 硬规则 1/5）。
        // Spec-M §7.1（M-P4）：它从一级菜单退出，改由向导第一步进去——地址不断，
        // 收藏夹与文档里那些老链接照旧能进（守卫还是同一条 portal:build:manage）。
        meta: {
          title: '前采需求单',
          icon: 'form',
          hidden: true,
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/brief/new',
        name: 'workspace-portal-brief-new',
        component: BriefIntakeView,
        meta: {
          title: '录入前采需求单',
          icon: 'form',
          hidden: true,
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/brief/:id',
        name: 'workspace-portal-brief-detail',
        component: BriefDetailView,
        // 需求单详情 = 后链路的落点（Spec-C §3.2）：列表里点一行先落到这里，
        // 看答了什么、后端喂模型的是哪句话、名下列出了哪些站，再决定要不要回录入页改。
        meta: {
          title: '前采需求单详情',
          icon: 'form',
          hidden: true,
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/brief/:id/edit',
        name: 'workspace-portal-brief-intake',
        component: BriefIntakeView,
        meta: {
          title: '编辑前采需求单',
          icon: 'form',
          hidden: true,
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        // 建站说明书（Spec-M P0）：七段是出方案那一趟读的那一份，和「需求单勾选」分家。
        // 来路只有详情页那颗按钮，所以不占一级菜单；守卫码跟后端读口（site_spec:edit）一致，
        // 挂 portal:build:manage 会让「能出方案但没编辑说明书权限」的账号点进来看见一片 403。
        path: 'portal/brief/:brief/spec',
        name: 'workspace-portal-brief-spec',
        component: SpecDocumentView,
        meta: {
          title: '建站说明书',
          icon: 'file-text',
          hidden: true,
          requiredPermission: 'site_spec:edit',
          requiresSuperAdmin: true
        }
      },
      {
        // 2026-12-14 合并提示词入口：这一页与「系统与告警 → 提示词模板」读写同一张 prompt_template 表，
        // 两个入口读同一批行就是功能重复。正文、变量清单与闸都并到那一页的「建站那一族」区，
        // 这里只留旧地址的 redirect，收藏夹与文档链接不断；菜单里不再出现第二颗提示词入口。
        path: 'portal/prompts',
        name: 'workspace-portal-prompts',
        redirect: { name: 'workspace-system-prompt' },
        meta: {
          title: '建站提示词',
          desc: '已并入「系统与告警 → 提示词模板」',
          icon: 'prompt',
          requiredPermission: 'prompt:template:manage',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/brief/:id/candidates',
        name: 'workspace-portal-brief-candidates',
        component: CandidateGalleryView,
        // 候选画廊（Spec-C §7 新增页）：三套并排比较。它是需求单详情的下钻页，不占一级菜单——
        // 「不知道哪个入口好」的病灶就是入口太多，这一页的来路只有详情页那一颗按钮。
        meta: {
          title: '候选画廊',
          icon: 'grid',
          hidden: true,
          requiredPermission: 'portal:build:manage',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/templates',
        name: 'workspace-portal-templates',
        component: TemplateCenterView,
        // 建站资产收敛（2026-12-25）：骨架库、样式库、配方库、参考站摄取四个一级入口合并为模板中心的 tab；
        // 旧路由全部 redirect 过来并带 tab 参数，地址与收藏夹不断。
        meta: {
          title: '模板中心',
          desc: '建站资产唯一入口：模板库（整站结构）、风格主题、行业配置与参考站导入（实验）',
          icon: 'template',
          requiredPermission: 'portal:build:preset'
        }
      },
      {
        path: 'portal/skeletons',
        name: 'workspace-portal-skeletons',
        redirect: to => ({ name: 'workspace-portal-templates', query: { ...to.query, tab: 'skeletons' } })
      },
      {
        path: 'portal/recipes',
        name: 'workspace-portal-recipes',
        redirect: to => ({ name: 'workspace-portal-templates', query: { ...to.query, tab: 'recipes' } })
      },
      {
        // 配方质量看板（SPEC-T b4）：只算质量指标（一次通过率/自动与人工返工/死链/人工抽检分），
        // 读口与配方库同一枚 portal:recipe:read，后端 RecipeQualityService 同样只回平台超管。
        path: 'portal/recipe-quality',
        name: 'workspace-portal-recipe-quality',
        component: RecipeQualityView,
        meta: {
          title: '配方质量看板',
          desc: '配方质量指标：一次通过率、自动/人工返工、当前死链与人工抽检分；不做经营与毛利',
          icon: 'safety',
          requiredPermission: 'portal:recipe:read',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/blocks',
        name: 'workspace-portal-blocks',
        component: BlockShowcaseView,
        // 组件库（Spec-M §8 第 4 步）：这一页从「只读画廊」变成可写的了，读的是
        // `GET /api/admin/portal-blocks`——那个类整类挂 portal:block:manage（V177），守卫跟着换码。
        // 菜单标签与守卫读的是同一条 meta.requiredPermission，所以这里换码就等于菜单一起换；
        // 两枚码今天发的是同一批人（`AdminBlockDefPermissionTest` 钉着两枚的角色面不许分家）。
        meta: {
          title: '组件库',
          desc: '两族组件都在这一页：代码声明的只读，界面添加的可新建、可启用',
          icon: 'appstore',
          requiredPermission: 'portal:block:manage'
        }
      },
      {
        path: 'portal/assemble-jobs',
        name: 'workspace-portal-assemble-jobs',
        component: AssembleJobView,
        // 整站组装会替租户烧 token 配额、还会把整站内容重写成草稿，决策 N4 把它只留给平台侧：
        // 租户侧没有这条路。后端 PortalAssembleController 的类级 portal:build:assemble 是唯一的执法者
        // （租户令牌打过来是真 403），这里挂同一个码只是不让用户敲地址进来后对着一屏 403。
        // Spec-C §7 降级 + §10 N-2：它不挂「建站」那组（出方案的主线在需求单详情里），
        // 留在「平台质量」组做**已上线站改版**——需求只留能力，别把功能删掉（Spec-H §4.3 明确不许挪回去）。
        meta: {
          title: '整站组装',
          icon: 'rocket',
          requiredPermission: 'portal:build:assemble'
        }
      },
      {
        path: 'portal/banners',
        name: 'workspace-portal-banners',
        component: BannerManageView,
        // Spec-H §4.2 规则 4：中英混排按显示宽度算，「Banner管理」这一条被「横幅」替掉。
        // M-P103 拍板 ⑧：Banner 这个词从界面上清掉，desc 里也不再拿它当认路用。
        meta: { title: '横幅', desc: '门户首页顶部那一块：横幅的图片、文字、排序、跳转与上下架', icon: 'image', requiredPermission: 'portal:siteinfo:manage' }
      },
      {
        path: 'portal/showcase',
        name: 'workspace-portal-showcase',
        component: ShowcaseManageView,
        // Spec-D D2：租户侧「展示内容」（团队/历程/客户标志/指标/评价/资质/FAQ 七类一页签）。
        // 挂「网站内容」组（Spec-H 归组后组名收短）、绝不进建站组（Spec-C §2.1 的混排老病）；权限码与后端
        // PortalShowcaseItemController 类级同一条（菜单/守卫/后端一个码）。
        meta: { title: '展示内容', icon: 'profile', requiredPermission: 'portal:siteinfo:manage' }
      },
      {
        path: 'portal/stores',
        name: 'workspace-portal-stores',
        component: StoreManageView,
        // Spec-D 收尾：门户「联系我们」的地图有渲染、没人往里写行——这一页就是那个写口。
        // 权限码与后端 StoreController 类级同一条；门店按公司归属，不按站点，所以没有站点参数。
        meta: { title: '门店', icon: 'shop', requiredPermission: 'portal:siteinfo:manage' }
      },
      {
        path: 'portal/jobs',
        name: 'workspace-portal-jobs',
        component: JobManageView,
        // contentEntry = 后端栏目词表里那个内容入口名：这一栏没在本站开通时菜单不摆这一项
        // （Spec-A §7.1 的栏目门控；以前这个判断写在 WorkspaceView 里手抄的一份 entryOpen('job')）。
        meta: { title: '招聘管理', icon: 'job', requiredPermission: 'portal:siteinfo:manage', contentEntry: 'job' }
      },
      {
        path: 'portal/messages',
        name: 'workspace-portal-messages',
        component: MessageManageView,
        meta: { title: '站内信', icon: 'message' }
      },
      {
        path: 'portal/guestbook',
        name: 'workspace-portal-guestbook',
        component: GuestbookManageView,
        meta: { title: '留言管理', icon: 'guestbook', requiredPermission: 'portal:siteinfo:manage' }
      },
      {
        // P9-C（G-08）：文章底下的读者评论与点赞，跟「留言管理」同组。
        // 路由只拦 interaction:view（V169 发的可分配码），放行/驳回/改开关另要 interaction:manage，
        // 视图里按码把按钮摆出来。
        // 读者互动是租户开通项（示例评论或虚拟点赞任一开关开启）：没开通时菜单不摆、直达也被守卫拦回工作台。
        path: 'interaction',
        name: 'workspace-interaction',
        component: InteractionView,
        meta: {
          title: '读者互动',
          desc: '文章评论的待审队列、点赞数与系统补写的账',
          icon: 'message',
          requiredPermission: 'interaction:view',
          requiresReaderInteraction: true
        }
      },
      {
        path: 'portal/company',
        name: 'workspace-portal-company',
        component: CompanyInfoView,
        // 「关于我们/联系我们」这两栏读的是企业信息标量（无列表数据源），开通判断同上一条：来自后端词表
        meta: { title: '企业信息', icon: 'building', requiredPermission: 'portal:siteinfo:manage', contentEntry: 'company' }
      },
      {
        // 隐私政策 / 服务条款：系统的默认能力，每个站点建出来就带两页，公开页脚写死了 /p/privacy 与 /p/terms。
        // 权限码跟「企业信息」同一条：法务文本讲的就是这一家企业的主体、地址与联系方式；
        // 页面搭建器那扇门（portal:build:manage）不因此对租户打开——这里只改正文四格，不动版式。
        path: 'portal/legal',
        name: 'workspace-portal-legal',
        component: LegalPageView,
        meta: {
          title: '法务页面',
          desc: '隐私政策与服务条款：按企业信息默认生成，可自行修改',
          icon: 'safety',
          requiredPermission: 'portal:siteinfo:manage'
        }
      },
      {
        path: 'portal/site-info',
        name: 'workspace-portal-site-info',
        component: PortalSiteInfoView,
        // 租户侧「网站信息」（Spec-C §6.4 / §7：GeoSeoConfigView+GeoSeoCompanyView 并入这一页）。
        // 站点级 SEO/GEO 与 robots 形态一屏可见，每项带来源角标（AI 生成 / 人工修改 / 未记录）：
        // 读口与写口都只有一处（/api/portal/site-info），robots 真相是爬虫勾选、文本由后端推导，
        // 界面上不再摆一份 textarea 让人「从零填」。权限码与邻页同一条（菜单/守卫/后端一个码）。
        // Spec-H C-2：它的组曾经也叫「网站信息」，菜单里连着两行同一句话。组并进了「网站内容」，
        // 这一项改叫「站点设置」——它管的确实是站点级的 SEO/GEO 与 robots，不是页面内容。
        meta: {
          title: '站点设置',
          desc: '站点级 SEO/GEO、robots 与站点信息：AI 填好的可审可改',
          icon: 'building',
          requiredPermission: 'portal:siteinfo:manage'
        }
      },
      {
        // 菜单显隐与这里的判断用同一个权限码（后端 @RequirePermission 也是它）：
        // 只藏菜单不挡路由，等于「看不见但敲地址就能进」，那样权限只是装饰。
        // Q-P7-3：这一闸从 `portal:build:manage` 换成 `portal:page:manage`。后端把这条控制器拆成两档
        // （读页/改信息/发布/下线 = page:manage；新建页/区块装配/检查结构/回滚/删除 = build:manage），
        // 路由若还挂建设码，租户连「发布自己家那一页」的界面都进不来。
        // 建站那半在视图里按码守卫（`PageBuilderView` 的 `canBuild`），所以这一页对租户是
        // 「能读能发、动不了骨架」，而不是进来吃一串 403。
        path: 'portal/pages',
        name: 'workspace-portal-pages',
        component: PageBuilderView,
        meta: {
          title: '页面搭建',
          icon: 'template',
          requiredPermission: 'portal:page:manage'
        }
      },
      {
        // 「页面即栏目」的租户入口（2026-11-16）：复用页面搭建视图，只列 page_kind=column 的页。
        // 权限码与 portal/pages 同一条（portal:page:manage）：租户读、改信息、发布/下线自己的栏目页；
        // 新建页/区块装配那半仍由视图里的 portal:build:manage 拦住。
        path: 'portal/columns',
        name: 'workspace-portal-columns',
        component: PageBuilderView,
        meta: { title: '栏目页', icon: 'template', requiredPermission: 'portal:page:manage' }
      },
      {
        // 发布前体检（W-05；2026-12-16 收归超管）：这一屏扫的是站点级建站阻塞项（站点没启用、画像缺项、
        // 栏目页没发布、相关性没确认），两个一键修复动作又都在 portal:build:manage 上；
        // 租户要看的「还差什么才能上线」已经有内容工作台顶上那条完成度带（§4.4 / Q7），
        // 不必再给一个只读不能修的第二入口。租户菜单退场、直链由路由守卫拦，后端读口同步收到 build 码。
        path: 'portal/publish-readiness',
        name: 'workspace-portal-readiness',
        component: PublishReadinessView,
        meta: { title: '发布前体检', icon: 'safety', requiresSuperAdmin: true }
      },
      {
        path: 'portal/tickets',
        name: 'workspace-portal-tickets',
        component: RevisionTicketView,
        meta: {
          title: '改版工单',
          icon: 'message',
          requiredPermission: 'portal:build:review'
        }
      },
      {
        path: 'portal/reference-sites',
        name: 'workspace-portal-reference-sites',
        redirect: to => ({ name: 'workspace-portal-templates', query: { ...to.query, tab: 'reference' } })
      },
      {
        path: 'portal/presets',
        name: 'workspace-portal-presets',
        redirect: to => ({ name: 'workspace-portal-templates', query: { ...to.query, tab: 'presets' } })
      },
      {
        path: 'portal/health',
        name: 'workspace-portal-health',
        component: PortalHealthView,
        // 同一个码覆盖「看巡检结果」与「让 AI 出手」：出手只产出建议或待审阅草稿，
        // 真正把内容推给访客仍然是 portal:build:manage 的应用/发布动作。
        meta: {
          title: '页面巡检',
          icon: 'safety',
          requiredPermission: 'portal:build:health',
          // 2026-10-22 产品口径「租户那边不应该看到页面巡检」：这一屏查的是「我们给客户的站合不合格」，
          // 改它的人也是平台。只判权限码不够——角色管理那一屏能把任何码授给任何角色，
          // 一旦授了，租户敲地址就进得来。所以和「新建网站」向导同一条口径，档位也要判。
          requiresSuperAdmin: true
        }
      },
      {
        path: 'portal/analytics',
        name: 'workspace-portal-analytics',
        component: PortalAnalyticsView,
        // 补齐权限码（原来只有菜单在判、路由不判）：后端 AnalyticsController 的类级就是 analytics:view，
        // 菜单显隐、路由守卫、后端三处读同一个码才是「看不见的人也是进不去的人」。
        // 2026-12-26：「引用与来源」并入本页的「引用与来源」页签（?tab=citations），说明里保留这组词，
        // 菜单搜索输入「引用」仍能定位到本页。
        meta: {
          title: '经营大盘',
          desc: '门户访问与抓取、流量来源、AI 引用与来源明细',
          icon: 'chart',
          requiredPermission: 'analytics:view'
        }
      },
      {
        path: 'portal/citations',
        name: 'workspace-portal-citations',
        // 2026-12-26：引用与来源并入经营大盘的「引用与来源」页签，独立入口退场；旧地址保留 redirect，
        // 收藏夹、通知与工作台旧链接不断，siteId 等参数原样带过去。
        redirect: to => ({
          name: 'workspace-portal-analytics',
          query: { ...to.query, tab: 'citations' }
        }),
        // 问题七：「谁把我带来的、AI 有没有提到我」要交给租户自己看。这一屏背后只有 GET，
        // 挂的是后端 CitationStatsController 的类级 analytics:view——SITE_ADMIN 本来就有这一码。
        // 以前这条只有「菜单按码隐藏、路由不判」：拿不到码的账号敲地址仍能进来对着空数据猜，
        // 现在菜单与路由读同一个 meta.requiredPermission（与经营大盘同进同出，不另起新码）。
        meta: { title: '引用与来源', icon: 'share', requiredPermission: 'analytics:view' }
      },
      {
        path: 'portal/support',
        name: 'workspace-portal-support',
        component: SupportTicketView,
        // 拍板 N1：租户侧没有「申请建站」，唯一的平台沟通口就是这张通用工单
        props: { mode: 'mine' },
        meta: {
          title: '联系平台',
          icon: 'message',
          // Spec-H H-6：这一颗现在是「按角色换标题」的那一颗，标签只有四个字，
          // 而页面自己用的词是「提交工单」（`SupportTicketView` 的弹窗与 `supportTickets` 那套接口）。
          // desc 把这层关系说清楚，同时它是菜单搜索的命中面之一（§4.2 规则 4：说明只换地方，不许消失）。
          desc: '向平台提交工单：建站与内容上的疑问在这里说，处理结果回到这一页',
          requiredPermission: 'portal:ticket:submit'
        }
      },
      {
        path: 'portal/support-queue',
        name: 'workspace-portal-support-queue',
        component: SupportTicketView,
        props: { mode: 'queue' },
        meta: {
          title: '平台工单队列',
          icon: 'message',
          requiredPermission: 'portal:build:review'
        }
      },

      // ===== 🔍 SEO & GEO =====
      // GEO 总览仪表盘（Spec-G G1）：这一页的数据口径是平台侧跨租户汇总，后端
      // GeoDashboardController 挂的是 geo:overview:view，而 V143 那一档只把它授给 SUPER_ADMIN
      // （库里再没有第二处授码）。之前路由不挂码 = 菜单不做过滤 ⇒ 租户看得见、点进去必 403。
      // 拍板口径是「不授、只藏」：不摘页（平台侧仍要用），也不给 SITE_ADMIN 补码
      // （那会在「读给租户、跑给平台」的边界上再开一个口）。挂上读码后菜单与守卫读同一份。
      // 2026-12-14 归组：从租户段「AI 增长」（原「效果与经营」）迁到平台段「搜索可见度」——菜单里那一格本来就
      // 只有超管点得进去，留在租户段等于摆了一个谁都点不动的位子。
      {
        path: 'geoseo/dashboard',
        name: 'workspace-geoseo-dashboard',
        component: GeoSeoDashboardView,
        // 2026-12：V264 把 VIEWER 手里的 geo:overview:view 收回，只留 SUPER_ADMIN；
        // 路由再补一道 requiresSuperAdmin，权限码被误授给其他角色时也进不来。
        meta: { title: 'GEO 总览', icon: 'dashboard', requiredPermission: 'geo:overview:view', requiresSuperAdmin: true }
      },
      // 可抓取性体检（Spec-F §8、§10-7，P5）：2026-12-20 收编进「诊断工作台 → SEO 诊断台」的
      // 「抓取与索引」页签（组件仍是 GeoCrawlabilityView，以 embedded 方式内嵌，后端读码照旧
      // seo:audit:view、「跑一次」seo:audit:run）。旧地址改成无名 redirect，落到 SEO 诊断台并
      // 定位到抓取与索引段——收藏夹与文档链接不断，菜单里不再单占一颗。
      {
        path: 'geoseo/crawlability',
        redirect: {
          path: '/workspace/geo/diagnostic',
          query: { tab: 'seo', section: 'crawlability' }
        }
      },
      // ===== 🧭 GEO 诊断工作台（Spec-H P3 / H-4）=====
      // 2026-12-26 再收一层：顶部只剩「SEO 诊断台 / GEO 诊断台」两 tab；原「品牌档案」「诊断向导」
      // 与独立的「GEO 单次诊断」全部并进 GEO 诊断台，页内二级分段切
      // 「诊断计划 / 品牌档案 / 诊断向导 / 单次诊断」。老地址全部保留 redirect，
      // 落到对应 `tab=campaign&section=…`，收藏夹、文档与结果页返回不断。
      {
        path: 'geo/diagnostic',
        name: 'workspace-geo-diagnostic',
        component: GeoDiagnosticWorkbenchView,
        meta: {
          title: '诊断工作台',
          desc: 'SEO 与 GEO 诊断：GEO 诊断台内含诊断计划、品牌档案、诊断向导与单次诊断',
          icon: 'chart',
          requiredPermission: 'geo:brand:view'
        }
      },
      // redirect 的目标必须写绝对路径：vue-router 把不带前导斜杠的 path 当根级路径解析，
      // 写成 'geo/diagnostic' 会跳到 /geo/diagnostic 而落到 404（全站普查实测「页面未找到」）。
      {
        path: 'geo/brand',
        redirect: { path: '/workspace/geo/diagnostic', query: { tab: 'campaign', section: 'brand' } }
      },
      {
        path: 'geo/diagnosis',
        redirect: { path: '/workspace/geo/diagnostic', query: { tab: 'campaign', section: 'wizard' } }
      },
      {
        path: 'geo/campaign',
        redirect: { path: '/workspace/geo/diagnostic', query: { tab: 'campaign' } }
      },
      // ===== GEO v2 单次诊断（SPEC-GEO与SEO诊断模块对标升级-V2）=====
      // 2026-12-26 并入「诊断工作台 → GEO 诊断台 → 单次诊断」分段，独立菜单退场；
      // 保留路由名，GEO 诊断结果页的「返回/再跑一次」仍按名字跳回本分段。
      {
        path: 'geo/v2',
        name: 'workspace-geo-v2',
        redirect: {
          path: '/workspace/geo/diagnostic',
          query: { tab: 'campaign', section: 'v2' }
        },
        meta: {
          title: 'GEO 单次诊断',
          desc: '多平台 × 多端 × 多模式：可见度题/口碑题双轨、逐题证据、独立 HTML 报告与分享链接',
          icon: 'chart',
          requiredPermission: 'geo:brand:view'
        }
      },
      {
        path: 'geo/v2/runs/:runId',
        name: 'workspace-geo-v2-run',
        component: GeoV2RunView,
        meta: { title: 'GEO 诊断结果', hidden: true, requiredPermission: 'geo:brand:view' }
      },
      {
        path: 'geo/campaign/run/:runId/report',
        name: 'workspace-geo-campaign-report',
        component: GeoCampaignReportView,
        props: (route) => ({ runId: route.params.runId }),
        // hidden：从工作台/向导的轮次行进来的下一页，不重复占菜单格
        meta: { title: 'GEO 诊断报告', hidden: true, requiredPermission: 'geo:report:view' }
      },
      // 原 geoseo/config（站点配置）与 geoseo/company（重名的第二处企业信息）已随 P5 并入
      // 「网站信息」（portal/site-info）并删除路由与视图：站点级 SEO/GEO 从此只有一处入口、
      // 一份真相（I-6），企业信息只剩 portal/company 一处（§7 那张「删三份重复」的表）。
      // geoseo/competitors 与 geoseo/keywords 这两条路由与它们的视图已整体删除（Spec-F §0.4 Q6/Q7-A）：
      // 排名与竞品数字全是人工抄录，`/api/geoseo/keywords/{id}/check` 现在返回 501 NOT_IMPLEMENTED，
      // 留着地址等于留一个点了没反应、还会让人以为能接上的僵尸页。表保留，界面不保留。

      // ===== 📋 品牌 SEO 与 GEO 售前诊断（Spec-品牌SEO与GEO售前诊断报告-V1）=====
      {
        path: 'diagnosis',
        name: 'workspace-diagnosis',
        component: DiagnosticProjectsView,
        meta: {
          title: '诊断项目',
          desc: '售前诊断：公开信息采集官网 SEO 与 AI 可见度，生成并分享诊断报告',
          icon: 'file-search',
          requiredPermission: 'diagnostic:view'
        }
      },
      {
        path: 'diagnosis/brand-config',
        name: 'workspace-diagnosis-brand',
        component: DiagnosticBrandConfigView,
        meta: {
          title: '报告品牌',
          desc: '对外报告上露出的我方品牌、联系方式、二维码与声明',
          icon: 'edit',
          requiredPermission: 'diagnostic:view'
        }
      },
      {
        path: 'diagnosis/:id',
        name: 'workspace-diagnosis-detail',
        component: DiagnosticProjectDetailView,
        // hidden：从列表/新建结果进入的工作台，不占菜单格
        meta: { title: '诊断工作台', hidden: true, requiredPermission: 'diagnostic:view' }
      },

      // ===== 🤖 AI 配置中心 =====
      {
        path: 'ai/models',
        name: 'workspace-ai-models',
        component: ModelConfigView,
        meta: { title: '模型配置', icon: 'robot', requiresSuperAdmin: true }
      },
      {
        path: 'ai/vector-db',
        redirect: { name: 'workspace-ai-embedding' },
      },
      {
        path: 'ai/embedding',
        name: 'workspace-ai-embedding',
        component: EmbeddingConfigView,
        meta: { title: '向量化配置', icon: 'api', requiresSuperAdmin: true }
      },
      {
        path: 'ai/usage',
        name: 'workspace-ai-usage',
        component: ModelUsageView,
        meta: { title: '用量监控', icon: 'chart', requiresSuperAdmin: true }
      },
      {
        // AI 调用日志（GEN-18 / Q7）：轻量只读页——列表 + 时间/模型/状态筛选 + 顶部汇总，不做任何写操作。
        // 与上面的「用量监控」不是一回事：那屏看的是模型/成本走势，这屏查的是某一发的调用记录。
        path: 'ai/logs',
        name: 'workspace-ai-logs',
        component: AiLogsView,
        meta: { title: 'AI 日志', icon: 'audit', requiresSuperAdmin: true }
      },
      {
        // 模型评测台（SPEC-T b5）：一批固定 10 个需求单 × 3 个模型 = 30 格，
        // 人工录六维分；它只服务内部选型，不做对外售卖。读口与配方库同一枚 portal:recipe:read，
        // 后端 AiModelEvalController 每个方法也再判一次超管。
        path: 'ai/model-evals',
        name: 'workspace-ai-model-evals',
        component: ModelEvalView,
        meta: {
          title: '模型评测台',
          desc: '内部选型：10 个需求单 × 3 个模型 × 6 维人工评分；通过=六维均≥4 分，不做经营与毛利',
          icon: 'robot',
          requiredPermission: 'portal:recipe:read',
          requiresSuperAdmin: true
        }
      },

      // ===== 📊 运营管理 =====
      // 原「运营总览」已并入经营大盘页（栏目分布提前到热门页面前），这里只留旧地址重定向，菜单不再出第二入口
      {
        path: 'operation/dashboard',
        redirect: '/workspace/portal/analytics'
      },
      {
        path: 'operation/customers',
        name: 'workspace-operation-customers',
        component: CustomerManageView,
        meta: { title: '客户管理', icon: 'team', requiresSuperAdmin: true }
      },
      {
        path: 'operation/cases',
        name: 'workspace-operation-cases',
        component: CaseManageView,
        meta: { title: '客户案例', desc: '门户「案例」栏与客户案例页面的唯一数据源（operation_case 表）', icon: 'case', requiredPermission: 'operation:case:view' }
      },
      {
        path: 'operation/reports',
        name: 'workspace-operation-reports',
        component: DataReportView,
        meta: { title: '数据报表', icon: 'report', requiredPermission: 'analytics:view' }
      },

      // ===== 👤 用户中心 =====
      {
        path: 'user/profile',
        name: 'workspace-user-profile',
        component: UserProfileView,
        meta: { title: '个人中心', icon: 'user' }
      },

      // ===== ⚙️ 系统管理 =====
      {
        path: 'sites',
        name: 'workspace-sites',
        component: SitesView,
        // 菜单名从「站点管理」改叫「站点清单」（Spec-M §7.1 消命名撞车）：
        // 建站那条链里「站点/网站」指的是 AI 建出来的那一站，这一页管的是平台侧的站点行，
        // 两个词以前撞在同一屏上（现在向导叫「新建网站」）。页面内部的标题跟着一起改。
        meta: { title: '站点清单', icon: 'global', requiresSuperAdmin: true }
      },
      {
        // W-12 To B 运营台账：合同/交付/到期/续费状态，只给超管；不含支付
        path: 'contracts',
        name: 'workspace-contracts',
        component: ContractLedgerView,
        meta: { title: '合同台账', icon: 'account-book', requiresSuperAdmin: true }
      },
      {
        path: 'tenant',
        name: 'workspace-tenant',
        component: TenantPanel,
        meta: { title: '客户开通', icon: 'team', requiresSuperAdmin: true }
      },
      {
        path: 'system-prompt',
        name: 'workspace-system-prompt',
        component: PromptTemplatesView,
        // Spec-H §4.2 规则 4：「Prompt管理」按显示宽度是 8，改成「提示词」。
        // M-P103 拍板 ⑧：中文句子里不再夹英文单词，desc 里的「（Prompt）」一并去掉。
        // 2026-12-14：建站那一族并进来（原「建站 → 建站提示词」整体下线），
        // 所以标题从「提示词」改成「提示词模板」，desc 说明这一页覆盖全部用途。
        meta: {
          title: '提示词模板',
          desc: '平台级提示词模板：建站那一族与其它用途都在这一页改，改一处影响所有客户',
          icon: 'prompt',
          requiresSuperAdmin: true
        }
      },
      {
        path: 'roles',
        name: 'workspace-roles',
        component: RolesPanel,
        meta: { title: '角色管理', icon: 'role', requiresSuperAdmin: true }
      },
      {
        path: 'permissions',
        name: 'workspace-permissions',
        component: PermissionsPanel,
        meta: { title: '权限管理', icon: 'permission', requiresSuperAdmin: true }
      },
      {
        path: 'users',
        name: 'workspace-users',
        component: UsersPanel,
        // SEC-06 / Q10：这一屏从前是超管专属，但后端 SEC-01 起就允许租户管理员管本租户普通成员。
        // 菜单、守卫、后端读同一个码：有 user:manage 的（超管与租户管理员）进得来，普通成员进不来。
        meta: { title: '用户管理', icon: 'user', requiredPermission: 'user:manage' }
      },
      {
        // Spec FR-P4-1：平台账号管理。与 users 分屏——那边管客户账号（必须挂一家客户），
        // 这边管平台自己的人（不挂任何客户，登录直接进平台模式）。
        // 不挂 requiredPermission，同 account-security 那条规矩：后端只认超管身份，不编权限码。
        path: 'platform-accounts',
        name: 'workspace-platform-accounts',
        component: PlatformAccountsPanel,
        meta: { title: '平台账号', icon: 'team', requiresSuperAdmin: true }
      },
      {
        path: 'audit-log',
        name: 'workspace-audit-log',
        component: AuditLogView,
        meta: { title: '审计日志', icon: 'audit', requiresSuperAdmin: true }
      },
      {
        // M-P110：两张留痕表（谁登录过 / 超管进过哪一家）一屏两标签，一口菜单项（拍板 Q-1）。
        // 同 media-storage 那条的规矩：不挂 requiredPermission——后端两口只认超管身份，
        // 库里也没有「账号安全」这种权限码，编一个出来只会多一个永远授不出去的名词。
        path: 'account-security',
        name: 'workspace-account-security',
        component: AccountSecurityView,
        meta: { title: '账号安全', icon: 'safety', requiresSuperAdmin: true }
      },
      {
        path: 'media-storage',
        name: 'workspace-media-storage',
        component: MediaStorageView,
        // 问题六「图片迁去 OSS」的手在这里。放系统管理而不是文章管理的图片库旁边：
        // 这一次点会改所有租户的 media 行，租户侧连读都不该读到（后端两个口都是 checkSuperAdmin）。
        // 路径故意不用 media/ 前缀：getMenuKey 只按首段认菜单，media/library 会被认成 'media'
        // ——那是图片库的 key，两处会抢同一个高亮。
        // 不挂 requiredPermission：这一族端点只认超管身份，库里也没有「素材迁移」这种权限码，
        // 编一个出来只会多一个永远授不出去的名词。
        meta: { title: '素材存储', icon: 'cloud', requiresSuperAdmin: true }
      },

      // ===== 🔔 报警管理 =====
      // Spec-H P3 / H-5：三颗收成一颗「报警中心」，页内三 tab（规则 / 记录 / 渠道）。
      // 容器挂 `alert/center`，三个老地址变成无名 redirect，带 `?tab=…` 落到对应 tab ——
      // 收藏夹与文档链接不断，菜单项 3 → 1（系统与告警 10 → 8）。
      {
        path: 'alert/center',
        name: 'workspace-alert-center',
        component: AlertCenterView,
        meta: {
          title: '报警中心',
          icon: 'alert',
          desc: '报警记录（含待办通知）、报警规则与通知渠道：平台要盯的事都在这一页，不再分多颗入口',
          requiresSuperAdmin: true
        }
      },
      { path: 'alert/rules', redirect: { path: '/workspace/alert/center', query: { tab: 'rules' } } },
      { path: 'alert/records', redirect: { path: '/workspace/alert/center', query: { tab: 'records' } } },
      { path: 'alert/channels', redirect: { path: '/workspace/alert/center', query: { tab: 'channels' } } },
      // 站内待办：巡检闭环、引用探测与公开页留资写进来的行要有地方看得见（Spec §13.3-6）。
      // 后端 /api/notifications 按登录态收口：超管没选客户时看全平台、租户账号只看本租户；
      // 机器人待办信号也按同一枚权限码放行，所以这里跟着挂 notification:view，租户管理员点「去看」进得来。
      {
        path: 'notifications',
        name: 'workspace-notifications',
        component: NotificationInboxView,
        meta: {
          title: '待办通知',
          icon: 'notification',
          requiredPermission: 'notification:view'
        }
      },
      {
        // 慢 SQL 治理：慢 SQL 观测记录是平台级数据，后端 /api/admin/perf/slow-sql 只认超管身份，
        // 所以路由同样只对超级管理员开放（不编权限码）
        path: 'system/slow-sql',
        name: 'workspace-slow-sql',
        component: SlowSqlView,
        meta: {
          title: '慢SQL',
          icon: 'database',
          requiresSuperAdmin: true
        }
      },
      {
        // 列表三态契约的活例子（SPEC-UI-8 G3）：不进菜单（hidden），避免治理页变成业务入口
        path: 'dev/list-states',
        name: 'workspace-dev-list-states',
        component: ListStateDemoView,
        meta: { title: '列表状态示例', hidden: true }
      },
      {
        // 四阶段度量的现场看板（SPEC-UI-9 H4-2）：hidden 且不计入分母，纯治理工具。
        // 只有平台（超管）账号能进；其他人按 404 处理，不暴露这个入口（SPEC-UI-9 B2）。
        path: 'dev/metrics',
        name: 'workspace-dev-metrics',
        component: ErrorMetricsView,
        meta: { title: '读失败度量', hidden: true, requiresSuperAdmin: true, notFoundIfForbidden: true }
      }
    ]
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { title: '页面未找到', requiresAuth: false }
  }
]

/**
 * 锚点深链：目标区块要等页面数据回来才渲染（/services#s-geo 的 s-geo 在异步区块里），
 * scrollBehavior 执行时 DOM 里往往还没有它。直接返回 { el } 会被判成「找不到目标」而整段
 * 滚动丢失，所以这里给出有上限的等待：找到就滚到页头下方，超时退回页顶，不无限等。
 */
function scrollToHash(hash: string) {
  return new Promise<
    { el: string; top: number; behavior: 'smooth' | 'auto' } | { top: number }
  >(resolve => {
    const deadline = performance.now() + 2500
    const attempt = () => {
      // 用 getElementById 而不是 querySelector：地址栏里的 hash 可能不是合法选择器，不能让它把滚动抛崩
      if (document.getElementById(hash.slice(1))) {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        resolve({ el: hash, top: 88, behavior: reduce ? 'auto' : 'smooth' })
        return
      }
      if (performance.now() >= deadline) {
        resolve({ top: 0 })
        return
      }
      setTimeout(attempt, 80)
    }
    attempt()
  })
}

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to) {
    return to.hash ? scrollToHash(to.hash) : { top: 0 }
  }
})

// 路由守卫
router.beforeEach(async (to) => {
  markNavigationStart(to.fullPath)
  // 整站预览翻页时把同一枚站级令牌补回地址栏（只补已经确认过作用域是 site:{id} 的那一条）。
  // 不补的话客户点一下候选站的导航就变成「该域名未绑定站点」——候选站在转正之前没有域名，
  // 那一整套站能被认出来，全靠 URL 上这一段令牌。返回 undefined 时这次导航原样继续。
  const carried = withSitePreviewToken(to)
  if (carried) {
    return carried
  }
  const authStore = useAuthStore()
  const requiresAuth = to.matched.some(record => record.meta.requiresAuth !== false)

  if (requiresAuth && !authStore.isLoggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && authStore.isLoggedIn) {
    // 已登录却被带到登录页（例如点了错误块里的「重新登录」）：按 redirect 回原页（SPEC-UI-7 U2）
    return safeInternalPath(to.query.redirect)
  }
  const requiresSuperAdmin = to.matched.some(record => record.meta.requiresSuperAdmin === true)
  if (requiresSuperAdmin && !authStore.isSuperAdmin) {
    // 治理工具对非平台账号按「页面不存在」处理（SPEC-UI-9 B2）：
    // 弹「无权限」等于告诉对方这里有个内部看板，直接落 404 不暴露存在性
    if (to.matched.some(record => record.meta.notFoundIfForbidden === true)) {
      return { name: 'not-found', params: { pathMatch: to.path.split('/').filter(Boolean) }, replace: true }
    }
    message.error('无权限访问该页面')
    return { name: 'workspace-dashboard' }
  }
  // 细粒度权限：与菜单显隐、后端 @RequirePermission 用同一个 permission.code 字符串。
  // 后端仍是唯一的执法者，这里只是不让用户敲地址进了一个满屏 403 的页面。
  // 超管跳过细粒度检查（超管默认有所有权限，但 permissions 数组可能没列全）。
  if (!authStore.isSuperAdmin) {
    const permissionCodes = to.matched
      .map(record => record.meta.requiredPermission as string | undefined)
      .filter((code): code is string => !!code)
    if (permissionCodes.some(code => !authStore.hasPermission(code))) {
      message.error('无权限访问该页面')
      return { name: 'workspace-dashboard' }
    }
  }
  // 读者互动是租户开通项：两个开关都关、没有配置行、没选客户或读不到开通态，都不放行直达地址。
  // 判据与菜单显隐（workspaceMenu 的 leafVisible）共用 isInteractionOpen，避免一边看见一边进不去。
  if (to.matched.some(record => record.meta.requiresReaderInteraction === true)) {
    const tenantId = authStore.isSuperAdmin
      ? authStore.selectedTenantId
      : (authStore.tenantId > 0 ? authStore.tenantId : null)
    let open = false
    if (tenantId != null && tenantId > 0) {
      try {
        const { interactionApi, isInteractionOpen } = await import('../api/interaction')
        open = isInteractionOpen(await interactionApi.config(tenantId))
      } catch {
        open = false
      }
    }
    if (!open) {
      message.warning('该功能尚未开通')
      return { name: 'workspace-dashboard' }
    }
  }
  return true
})

// 离开门户（工作台/登录/客户选择页这些非门户路径）就整体退出预览态、把记住的令牌擦干净。
// 这一刀不能放在页面组件的 onUnmounted 里：切页时新页先挂载、旧页后卸载（2026-11-05 现场实测），
// 卸载钩子会把下一页刚激活的预览态连同记住的令牌一起抹掉——门户内部的去留由各页面自己看地址栏。
router.afterEach((to, from) => {
  markNavigationEnd(to.path)
  // 页面浏览是错误曝光率的分母（SPEC-UI-8 G1）：每落一页记一次。
  // 同一页内切 Tab 只改 query（`router.replace({ query: { tab } })`），那是一次新的浏览面
  // 而不是一次新的页面浏览——放进来会让分母每点一次 Tab 就涨一次（SPEC-UI-9 B1）。
  // hidden 治理页不进分母（SPEC-UI-9 H4-1），/workspace/dev/* 在 recordPageView 里已跳过。
  if (!to.meta.hidden && to.path !== from.path) recordPageView(to.path)
  if (!isPortalPath(to.path)) {
    useReviewMode().deactivate()
  }
})

export default router
