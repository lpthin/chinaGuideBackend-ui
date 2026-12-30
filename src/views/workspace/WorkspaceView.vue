<template>
  <a-layout class="workspace-layout">
    
    <!-- 顶部导航栏 -->
    <a-layout-header class="header">
      <div class="header-left">
        <a-button type="text" @click="toggleCollapse" class="collapse-btn">
          <component :is="siderCollapsed ? MenuUnfoldOutlined : MenuFoldOutlined" />
        </a-button>
        <!-- 面包屑从侧栏挪到顶栏：深色侧栏只留品牌与导航，层级信息交给顶栏的浅色面 -->
        <div v-if="crumb.current" class="header-crumb">
          <span v-if="crumb.parent" class="header-crumb__parent" @click="router.push('/workspace/dashboard')">
            {{ crumb.parent }}
          </span>
          <span v-if="crumb.parent" class="header-crumb__sep">/</span>
          <b>{{ crumb.current }}</b>
        </div>
      </div>
      <div class="header-right">
        <a-space>
          <!-- 引导机器人的页头问号挂在这里（SPEC-UI-11 R-5）；插槽常驻，内容由 RobotHost 决定 -->
          <span id="robot-help-entry" class="header-robot-help" />
          <TenantSwitcher v-if="auth.isSuperAdmin" />
          <a-button
            v-if="auth.isSuperAdmin"
            type="primary"
            size="small"
            @click="handleReturnToAdmin"
          >
            返回管理员端
          </a-button>
          <a-tooltip :title="bellTooltip">
            <a-badge :count="bellCount" :overflow-count="99" :offset="[-6, 4]">
              <a-button type="text" class="header-bell" aria-label="消息通知" @click="openBell">
                <BellOutlined />
              </a-button>
            </a-badge>
          </a-tooltip>
          <a-tooltip title="统计面板">
            <a-button type="text" @click="openDashboard">
              <BarChartOutlined />
            </a-button>
          </a-tooltip>
          <a-divider type="vertical" />
          <a @click="openPortalHome" style="margin-right: 12px; color: var(--admin-primary); font-weight: 500; cursor: pointer;">
            查看前端
          </a>
          <AdminSkinSwitcher />
          <a-dropdown>
            <a-button type="text" class="user-dropdown-btn">
              <a-avatar
                :size="28"
                :src="auth.user?.avatar"
                :icon="!auth.user?.avatar ? h(UserOutlined) : undefined"
                class="header-avatar"
              />
              <span class="username-text">{{ auth.nickname || auth.username || '管理员' }}</span>
              <DownOutlined />
            </a-button>
            <template #overlay>
              <a-menu @click="handleUserMenuClick">
                <a-menu-item key="profile">个人中心</a-menu-item>
                <a-menu-divider />
                <a-menu-item key="logout">退出登录</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </a-space>
      </div>
    </a-layout-header>

    <!-- 主体内容区 -->
    <a-layout class="main-layout">
      <!--
        左侧侧边栏：整棵菜单由 `src/navigation/workspaceMenu.ts` 从路由表生成（Spec「建站重构」§3.1）。
        这一层只渲染，不再抄标签、图标、权限码——以前这里手写 19 个 portal 菜单项，外加 menuLabels 与
        currentParentMenu 两张表：路由改了这里不改，于是「文章分类」在菜单里仍叫「栏目管理」；
        区块画廊这里判 preset 码而路由要 manage 码，看得见、点进去 403。
      -->
      <a-layout-sider width="240" :collapsed-width="narrow ? 56 : 80" class="side-menu"
        :collapsed="siderCollapsed" collapsible :trigger="null">
        <nav class="sidebar-nav">
          <!-- 品牌块：深色侧栏的视觉锚点，收起时只留一枚字标 -->
          <div class="sidebar-brand" :class="{ 'sidebar-brand--rail': siderCollapsed }">
            <span class="sidebar-brand__mark">G</span>
            <span v-if="!siderCollapsed" class="sidebar-brand__text">
              <b>{{ APP_SHORT_NAME }}</b>
              <span>AI 内容增长中台</span>
            </span>
          </div>

          <!--
            Spec-H H-2（Q10-a）：菜单搜索框。
            P1 现场量到最大那组展开后整栏要滚 1.57 屏，「知道要找什么但不想一屏屏翻」得有解法。
            折叠成图标轨（80 / 窄屏 56 宽）时整块搜索 UI 都不出现：那个宽度放不下输入框，
            而折叠态的找法本来就是 hover 弹层，不是过滤。
          -->
          <div v-if="showMenuSearch" class="menu-search">
            <a-input
              v-model:value="menuQuery"
              class="menu-search__input"
              placeholder="搜索栏目"
              allow-clear
              data-testid="menu-search"
            >
              <template #prefix><SearchOutlined /></template>
            </a-input>
          </div>

          <template v-if="isSearching">
            <a-menu
              v-if="menuHits.length"
              mode="inline"
              :selected-keys="selectedKeys"
              class="sidebar-menu sidebar-menu--hits"
              @click="handleMenuClick"
            >
              <a-menu-item v-for="hit in menuHits" :key="hit.key">
                <template #icon><component :is="hit.icon" /></template>
                <span class="menu-leaf__label">{{ hit.label }}</span>
                <span class="menu-hit__group">{{ hit.groupLabel || '固定入口' }}</span>
              </a-menu-item>
            </a-menu>
            <!-- H-2 判据的后半句：没有命中要明说，不许留一片空白让人以为菜单坏了 -->
            <div v-else class="menu-search__empty" data-testid="menu-search-empty">
              没有「{{ menuQuery.trim() }}」这一项
            </div>
          </template>

          <template v-else>
          <a-menu
            v-if="topLeaf"
            mode="inline"
            :selected-keys="selectedKeys"
            class="sidebar-menu sidebar-menu--single"
            @click="handleMenuClick"
          >
            <a-menu-item :key="topLeaf.key">
              <template #icon><component :is="topLeaf.icon" /></template>
              {{ topLeaf.label }}
            </a-menu-item>
          </a-menu>

          <section v-for="section in filteredMenuSections" :key="section.domain" class="menu-domain">
            <!--
              Spec-H Q7-a：段标题一行说完，第二行说明进 tooltip（Q6-a 同一条纪律：说明不许消失，只许换地方）。
              租户档的段标题（「租户日常」）按拍板删掉：顶栏已经有「平台/租户」那颗切换，菜单里不再重复念一遍。
            -->
            <a-tooltip v-if="!siderCollapsed && section.domain === 'platform'" :title="section.hint" placement="right">
              <div class="menu-domain__label">{{ section.label }}</div>
            </a-tooltip>
            <div v-else-if="siderCollapsed" class="menu-domain__rule" aria-hidden="true"></div>

            <a-menu
              mode="inline"
              :data-domain="section.domain"
              :selected-keys="selectedKeys"
              :open-keys="openKeysFor(section.domain)"
              class="sidebar-menu"
              @update:open-keys="(keys: (string | number)[]) => onOpenKeysChange(section.domain, keys)"
              @click="handleMenuClick"
            >
              <!--
                Spec-H H-1a：组从 `<a-menu-item-group>`（静态标题，收不了）换成 `<a-sub-menu>`。
                换完这三件事一起成立：标题带箭头可点收（H-1a）、折叠轨收成 11 颗分类图标 + hover 弹层
                （H-1d，那条给组标题打的 height:0 补丁随之删掉）、开合能被记住（H-1b，见 navState.ts）。
                组图标取 `MENU_GROUPS[].icon`，与项图标同一个注册表，视图里不写死第二份。
              -->
              <a-sub-menu v-for="group in section.groups" :key="group.def.key">
                <!--
                  2026-11-11：组图标本身是彩色的——`menuGroupGlyphs.ts` 里手绘的多色 SVG
                  直接注入 glyph（图标自带颜色，不是底色染出来的）。组漏注册时回落单色
                  antd 图标，用例会揪出漏网的那一组。
                -->
                <template #icon>
                  <svg
                    v-if="groupGlyph(group.def.key)"
                    class="menu-group__glyph"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    v-html="groupGlyph(group.def.key)"
                  />
                  <component :is="menuIcon(group.def.icon)" v-else />
                </template>
                <template #title>
                  <a-tooltip v-if="!siderCollapsed" :title="group.def.hint" placement="right">
                    <span class="menu-group__label">{{ group.def.label }}</span>
                  </a-tooltip>
                  <span v-else class="menu-group__label">{{ group.def.label }}</span>
                </template>
                <a-menu-item v-for="leaf in group.items" :key="leaf.key">
                  <!-- 2026-11-11：子项图标也上色——色上在图标笔画自己身上（currentColor），不加底色 -->
                  <template #icon>
                    <component :is="leaf.icon" :style="leaf.color ? { color: leaf.color } : undefined" />
                  </template>
                  <a-tooltip v-if="leaf.tip" :title="leaf.tip" placement="right">
                    <span class="menu-leaf__label">{{ leaf.label }}</span>
                  </a-tooltip>
                  <span v-else>{{ leaf.label }}</span>
                </a-menu-item>
              </a-sub-menu>
            </a-menu>
          </section>

          <a-menu
            v-if="bottomLeaf"
            mode="inline"
            :selected-keys="selectedKeys"
            class="sidebar-menu sidebar-menu--bottom"
            @click="handleMenuClick"
          >
            <a-menu-item :key="bottomLeaf.key">
              <template #icon><component :is="bottomLeaf.icon" /></template>
              <a-tooltip v-if="bottomLeaf.tip" :title="bottomLeaf.tip" placement="right">
                <span class="menu-leaf__label">{{ bottomLeaf.label }}</span>
              </a-tooltip>
              <span v-else>{{ bottomLeaf.label }}</span>
            </a-menu-item>
          </a-menu>
          </template>
        </nav>
      </a-layout-sider>

      <!-- 主要工作区 -->
      <a-layout-content class="workspace-content">
        <!-- 工作区 -->
        <div class="workspace-area">
          <!-- 路由切换超过 120ms（routeLoading 由 perfMetrics 延迟置位）时在内容区盖一层骨架屏，
               保留当前页不闪烁、不整页白屏，切换完成立即撤掉 -->
          <div
            v-if="routeLoading"
            class="workspace-skeleton"
            aria-busy="true"
            aria-label="页面加载中"
            data-testid="content-skeleton"
          >
            <div class="workspace-skeleton__title"></div>
            <div class="workspace-skeleton__stats">
              <span v-for="n in 4" :key="`stat-${n}`" class="workspace-skeleton__card"></span>
            </div>
            <div class="workspace-skeleton__panel">
              <span v-for="n in 6" :key="`row-${n}`" class="workspace-skeleton__row"></span>
            </div>
          </div>
          <router-view v-slot="{ Component }">
            <transition name="fade" mode="out-in">
              <component :is="Component" :key="pageKey" />
            </transition>
          </router-view>
        </div>
      </a-layout-content>
    </a-layout>

    <!-- 引导机器人：只挂后台壳这一处（SPEC-UI-11 §4.4），登录页与门户访客页没有它 -->
    <RobotHost />

    <!--
      站点停用挡住「查看前端」时不再只闪一条 toast：弹出说明 + 一个能直接去启用的去处。
      启用入口只在平台侧「站点与客户 → 站点清单」，租户账号到不了那里，文案里说清找平台。
    -->
    <a-modal
      :open="disabledSite !== null"
      title="站点已停用"
      :mask-closable="true"
      @cancel="closeDisabledSite"
    >
      <p class="site-disabled-line">
        站点「{{ disabledSite?.name }}」现在是停用状态，门户对外整站 404。
      </p>
      <p class="site-disabled-line">
        <template v-if="auth.isSuperAdmin">启用入口在「站点与客户 → 站点清单」：找到这一行，点「启用」。</template>
        <template v-else>启用与停用由平台管理员操作，请联系平台侧。</template>
      </p>
      <template #footer>
        <a-button @click="closeDisabledSite">关闭</a-button>
        <a-button v-if="auth.isSuperAdmin" type="primary" @click="goEnableSite">去站点清单启用</a-button>
      </template>
    </a-modal>
  </a-layout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, provide, watch, h } from 'vue'
import { prefetchRoutes } from '../../utils/routePrefetch'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import TenantSwitcher from '../../components/TenantSwitcher.vue'
import AdminSkinSwitcher from '../../components/AdminSkinSwitcher.vue'
import RobotHost from '../../components/robot/RobotHost.vue'
import { moduleNotice } from '../../components/robot/robotRegistry'
import { useRobotNotices } from '../../composables/useRobotNotices'
import {
  BarChartOutlined,
  BellOutlined,
  DownOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
  UserOutlined
} from '@ant-design/icons-vue'
import { routes } from '../../router'
import {
  MENU_TOP_ROUTE,
  bottomMenuLeaf,
  buildMenuSections,
  collectMenuLeaves,
  findLeaf,
  leafVisible,
  menuCrumb,
  menuIcon,
  selectedMenuKey,
  type MenuDomain
} from '../../navigation/workspaceMenu'
import {
  applyOpenKeysChange,
  flattenMenuEntries,
  initialOpenGroups,
  normalizeMenuQuery,
  openKeysForDomain,
  readStoredOpenGroups,
  readStoredSiderCollapsed,
  searchMenuHits,
  withGroupOpen,
  writeStoredOpenGroups,
  writeStoredSiderCollapsed
} from '../../navigation/navState'
import { menuGroupGlyph as groupGlyph } from '../../navigation/menuGroupGlyphs'
import { portalSectionsApi } from '../../api/portalSections'
import { portalSitesApi } from '../../api/portalSites'
import { guestbookApi, portalMessageApi } from '../../api/portal'
import { notificationsApi } from '../../api/notifications'
import { useReaderInteractionOpen } from '../../composables/useReaderInteractionOpen'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import { logError, logWarn } from '../../utils/errorLog'
import { routeLoading } from '../../utils/perfMetrics'
import { APP_SHORT_NAME } from '../../copy/brand'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

/**
 * 内容类菜单项按栏目开通态显隐（Spec §7.1）。判据是后端词表里每个栏目的 contentEntry 字段，
 * 不是在前端再抄一份栏目清单（I-1）。拉取失败就按「不知道」处理：声明了 contentEntry 的项
 * 一律先不摆（宁可少摆一项，也不摆一条点进去必然空白的路），其余项照旧按码判定。
 * 权限从来不由这里判，三个只读端点各自挂着 @RequirePermission。
 */
const openContentEntries = ref<Set<string> | null>(null)

/**
 * 「开通」要两条同时成立：栏目开关开着，且本站这一栏目确有已发布页（后端实时算，不看会过期的
 * landing_page_id）。新站默认六栏全开，但页没发布时租户点进内容入口是空的——这不算开通，菜单里不摆。
 */
async function loadSectionEntries() {
  // 栏目开通态接口要 portal:siteinfo:manage；无此权限的角色直接视为未开通，避免每页发一次必败的 403
  if (!(auth.isSuperAdmin || auth.hasPermission('portal:siteinfo:manage'))) {
    openContentEntries.value = null
    return
  }
  try {
    const states = await portalSectionsApi.list()
    openContentEntries.value = new Set(
      states.filter(state => state.enabled && state.hasPublishedPage).map(state => state.contentEntry))
  } catch {
    openContentEntries.value = null
  }
}

const { readerInteractionOpen, refreshReaderInteraction } = useReaderInteractionOpen()

/** 读者互动开通态按当前正在看的租户取：超管看选中的客户，租户看自己；平台档没有租户 */
const readerInteractionTenantId = computed(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.tenantId > 0 ? auth.tenantId : null
})

async function loadReaderInteraction() {
  // 读者互动开通态接口要 interaction:view；无权限角色直接按未开通，避免每页一次 403 噪音
  const allowed = auth.isSuperAdmin || auth.hasPermission('interaction:view')
  await refreshReaderInteraction(readerInteractionTenantId.value, allowed)
}

/** 路由定义顺序 = 界面上的上下顺序；`router.getRoutes()` 按路径权重排过序，不能用它 */
const menuLeaves = computed(() => collectMenuLeaves(routes))

const visibility = computed(() => ({
  isSuperAdmin: auth.isSuperAdmin,
  // 超管切进某家租户（顶栏选了客户）= 租户视角：看到的必须与租户管理员一模一样，
  // 超管专属的组/项（搭建与设置等）整批退场——「平台模式」只留给没选客户的超管
  viewingAsTenant: auth.isSuperAdmin && auth.selectedTenantId !== null,
  hasPermission: (code: string) => auth.hasPermission(code),
  openContentEntries: openContentEntries.value,
  readerInteractionOpen: readerInteractionOpen.value
}))

const menuSections = computed(() => buildMenuSections(menuLeaves.value, visibility.value))

/**
 * 平台模式：当超管切换到「平台」时，只显示平台段，隐藏所有租户相关内容。
 * 平台模式下：
 * - 不显示租户段（租户日常）
 * - 只显示平台段（平台管理）
 * - 不显示固定项（工作台、联系平台/平台工单队列）
 *
 * 租户模式反过来：只显示租户段——平台管理与租户是相互独立的两种范围，
 * 选中了哪家租户就不该在侧栏里看见建站、计费、AI 配置这些平台动作。
 */
const isPlatformMode = computed(() => {
  // 超管且没有选中任何租户 = 平台模式
  return auth.isSuperAdmin && auth.selectedTenantId === null
})

const filteredMenuSections = computed(() => {
  const wanted = isPlatformMode.value ? 'platform' : 'tenant'
  return menuSections.value.filter(section => section.domain === wanted)
})

/** 菜单最上方那颗固定项（工作台）：标签与图标同样来自那条路由，视图里不写死中文 */
function visibleFixedLeaf(routeName: string) {
  const leaf = findLeaf(routeName, menuLeaves.value)
  return leaf && leafVisible(leaf, visibility.value) ? leaf : null
}

// 平台模式下也要有「工作台」这颗固定入口：平台档首页就是跨客户的平台总览（DashboardView 的平台分支），
// 藏掉它等于让超管只能靠顶栏那颗统计图标才找得到自己的首页。下方那颗工单入口仍不在平台档出现。
const topLeaf = computed(() => visibleFixedLeaf(MENU_TOP_ROUTE))

// 下方那一颗按角色取（Spec-H H-6）：超管 = 平台工单队列，租户 = 联系平台，同一个位置只留一颗
const bottomLeaf = computed(() => {
  if (isPlatformMode.value) return null
  return bottomMenuLeaf(menuLeaves.value, visibility.value)
})

/**
 * 选中态用最长前缀匹配。旧实现取「路径首段」+ 手抄一份前缀白名单，于是 `media/library`（图片库）
 * 与 `media-storage`（素材存储）抢同一个 key，图片库的高亮跑到素材存储上；
 * 详情页（`articles/12`、`knowledge/cards/3`）也不用再抄映射，自动归到它的列表项。
 */
const currentMenuKey = computed(() => selectedMenuKey(route.path, menuLeaves.value))

const selectedKeys = computed(() => (currentMenuKey.value ? [currentMenuKey.value] : []))

/** 面包屑两级来自组与项本身：那张 60 行的 currentParentMenu 手抄表删掉了 */
const crumb = computed(() => menuCrumb(currentMenuKey.value, menuLeaves.value))

/**
 * 组的开合表（Spec-H H-1b/H-1c）。规则只有一条：**用户的手比默认值大**。
 * - 第一次进来（localStorage 没记过）→ 只展开当前路由所在那一组，其余收起；
 * - 记过 → 原样还给他，连「当前这一组也被他收过」都不例外（判据：收起三组刷新仍是收起态）；
 * - 换到一个收起的组里的页面 → 那一组自动开，不然会出现「菜单选中了但那一行看不见」。
 * 合并、顺序、旧键清洗这些都在 `navigation/navState.ts`，用例直接钉那几支纯函数。
 */
const currentGroupKey = computed(() => {
  const leaf = menuLeaves.value.find(item => item.key === currentMenuKey.value)
  return leaf?.group ?? ''
})

/**
 * 进页主动说话（2026-11-11）：换到一个菜单组就投那张模块卡。
 *
 * - 卡片的「每次进来说不说」由机器人中枢统一判（session 去重、每周提醒、静音……这里不重复判）；
 * - 挂在 onMounted + watch 而不是 setup 立即投：RobotHost 是子组件，它进页（enterPage 重置本页状态）
 *   在子组件 setup 里发生，早于父组件 onMounted——立即投的卡会被那次重置清掉，等于从来没说过。
 */
const robot = useRobotNotices()

function announceModuleCard(groupKey: string): void {
  if (!groupKey) return
  const notice = moduleNotice(groupKey, Date.now())
  if (notice) robot.announce(notice)
}

onMounted(() => announceModuleCard(currentGroupKey.value))
watch(currentGroupKey, announceModuleCard)

const openGroups = ref<string[]>(initialOpenGroups(readStoredOpenGroups(), currentGroupKey.value))

watch(openGroups, keys => writeStoredOpenGroups(keys))
watch(currentGroupKey, key => {
  if (key) openGroups.value = withGroupOpen(openGroups.value, key)
})

/** 两段各一个 `<a-menu>`，antd 每次只吐自己那段的键 ⇒ 这里按段取、按段并回去 */
function openKeysFor(domain: MenuDomain) {
  return openKeysForDomain(openGroups.value, domain)
}

function onOpenKeysChange(domain: MenuDomain, keys: Array<string | number>) {
  openGroups.value = applyOpenKeysChange(openGroups.value, domain, keys.map(String))
}

/**
 * 整栏折叠（Q3-a）：这一位是「人按了那下折叠键」的偏好，所以进 localStorage。
 * 窄屏那位（`narrow`）不进——那是窗口宽度决定的，记下来等于替用户做了他没做过的选择。
 */
const collapsed = ref(readStoredSiderCollapsed())
const pageKey = ref(0)
const refreshing = ref(false)
const importCallback = ref<(() => void) | null>(null)

/**
 * 窄屏（手机那一档）另算一位，不跟 `collapsed` 混在一起。
 *
 * 为什么不能直接改 `collapsed`：那是「人按了那下折叠键」的偏好，窗口一宽就该还回来。
 * 混用会变成「手机上展开过菜单，回到电脑前菜单还是折叠的」——用户没做过这个选择。
 * 判据只有 768 这一道，跟 antd 自己的 `breakpoint="md"` 同口径；这里没用组件的
 * breakpoint 属性，是因为菜单标签那一排 `v-if="!collapsed"` 也要跟着同一位走。
 */
const NARROW_QUERY = '(max-width: 768px)'
const narrow = ref(typeof window !== 'undefined' && !!window.matchMedia?.(NARROW_QUERY).matches)
let narrowListener: ((e: MediaQueryListEvent) => void) | null = null

onMounted(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return
  const mq = window.matchMedia(NARROW_QUERY)
  narrowListener = (e: MediaQueryListEvent) => {
    narrow.value = e.matches
  }
  mq.addEventListener('change', narrowListener)
})

onUnmounted(() => {
  if (narrowListener && typeof window !== 'undefined' && window.matchMedia) {
    window.matchMedia(NARROW_QUERY).removeEventListener('change', narrowListener)
    narrowListener = null
  }
})

/** 侧栏实际给不给宽度：窄屏一律收成图标那一列，否则 240 的菜单会把内容挤成一列一个字 */
const siderCollapsed = computed(() => collapsed.value || narrow.value)

/**
 * 菜单搜索（Spec-H H-2 / Q10-a）：输入即过滤，命中项不必先展开组就看得见。
 *
 * 判据与实现的一处有意偏离，写清楚（拍板原话是「命中项展开」）：
 * 这里**不去改树里的开合表**。展开要把那一组写进 `openGroups`，而 `openGroups` 是要落盘的
 * 用户偏好（H-1b）——一次搜索就改掉这个人记住的那份开合，清空搜索框之后那些组还收不回去，
 * 「我搜了个东西」变成了「程序替我改了菜单偏好」。
 * 换成扁平命中列表之后，「看得见命中项 + 它属于哪一组」这个效果一样达到，偏好一个字不动。
 * 命中面（项名 / 项说明 / 组名）与「组说明为什么不参与命中」写在 `navState.searchMenuHits` 上，
 * 用例直接钉那支纯函数。
 */
const menuQuery = ref('')
const showMenuSearch = computed(() => !siderCollapsed.value)
const menuEntries = computed(() => flattenMenuEntries(filteredMenuSections.value, topLeaf.value, bottomLeaf.value))
const isSearching = computed(() => showMenuSearch.value && normalizeMenuQuery(menuQuery.value).length > 0)
const menuHits = computed(() => (isSearching.value ? searchMenuHits(menuEntries.value, menuQuery.value) : []))

/** 点了命中项就回到正常的树：选中的那一组由上面 `watch(currentGroupKey)` 负责开，不留搜索态 */
watch(currentMenuKey, () => {
  menuQuery.value = ''
})

const toggleCollapse = () => {
  collapsed.value = !collapsed.value
  writeStoredSiderCollapsed(collapsed.value)
}

const handleMenuClick = ({ key }: { key: string }) => {
  router.push(`/workspace/${key}`)
}

const openDashboard = () => {
  router.push('/workspace/dashboard')
}

/**
 * 顶栏消息铃铛。
 * - 平台模式（超管未选客户）：只数平台待办通知未读，平台消息与租户数据互不可见；
 * - 租户视角（含超管选中客户）：数「我的站内信未读 + 留言待回复」，两个数都按当前租户与当前账号收口，不混入平台消息；
 * - 点铃铛：租户去站内信，平台去报警中心（待办通知已并入报警中心的待办通知页签）。
 */
const bellCount = ref(0)
const bellMessages = ref(0)
const bellGuestbook = ref(0)
const bellPlatform = ref(0)
let bellSeq = 0

const bellTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId
  return auth.tenantId > 0 ? auth.tenantId : null
})

const bellTooltip = computed(() => {
  if (isPlatformMode.value) {
    return bellPlatform.value > 0
      ? `待办通知未读 ${bellPlatform.value} 条，点击去报警中心处理`
      : '暂无新待办'
  }
  const parts: string[] = []
  if (bellMessages.value > 0) parts.push(`站内信未读 ${bellMessages.value} 条`)
  if (bellGuestbook.value > 0) parts.push(`留言待回复 ${bellGuestbook.value} 条`)
  return parts.length ? `${parts.join(' · ')}，点击查看站内信` : '暂无新消息'
})

async function loadBellCount() {
  if (!auth.accessToken) {
    bellCount.value = 0
    return
  }
  const seq = ++bellSeq
  if (isPlatformMode.value) {
    try {
      const result = await notificationsApi.unreadCount()
      if (seq !== bellSeq) return
      bellPlatform.value = Number((result as any)?.total) || 0
    } catch {
      if (seq !== bellSeq) return
      bellPlatform.value = 0
    }
    bellMessages.value = 0
    bellGuestbook.value = 0
    bellCount.value = bellPlatform.value
    return
  }
  const tenantId = bellTenantId.value
  if (!tenantId) {
    if (seq !== bellSeq) return
    bellMessages.value = 0
    bellGuestbook.value = 0
    bellPlatform.value = 0
    bellCount.value = 0
    return
  }
  // 没有留言管理权限的租户账号不申请这一口，避免每 30 秒一条必败的 403
  const canSeeGuestbook = auth.isSuperAdmin || auth.hasPermission('portal:siteinfo:manage')
  const [msgResult, guestResult] = await Promise.all([
    portalMessageApi.stats(tenantId).catch(() => null),
    canSeeGuestbook ? guestbookApi.stats(tenantId).catch(() => null) : Promise.resolve(null)
  ])
  if (seq !== bellSeq) return
  bellPlatform.value = 0
  bellMessages.value = Number((msgResult as any)?.unread) || 0
  bellGuestbook.value = Number((guestResult as any)?.pendingCount) || 0
  bellCount.value = bellMessages.value + bellGuestbook.value
}

function openBell() {
  if (isPlatformMode.value) {
    // 待办通知已并入报警记录：落报警记录页并只看未读（待办未读）
    router.push({ path: '/workspace/alert/center', query: { tab: 'records', status: 'unread' } })
    return
  }
  router.push('/workspace/portal/messages')
}

let bellTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  loadBellCount()
  bellTimer = setInterval(loadBellCount, 30000)
  window.addEventListener('app:refresh-bell', loadBellCount)
})
onUnmounted(() => {
  if (bellTimer) {
    clearInterval(bellTimer)
    bellTimer = null
  }
  window.removeEventListener('app:refresh-bell', loadBellCount)
})
watch(
  () => [isPlatformMode.value, bellTenantId.value, auth.accessToken].join(':'),
  loadBellCount
)
watch(() => route.fullPath, loadBellCount)

/**
 * 刷新要能报错：以前只是 router.replace(同一路径) 再无条件弹「已刷新」，
 * 后端整体 502 时用户看到的仍是成功提示。现在先探活，再重挂载当前页让子组件重新拉数据。
 */
const refresh = async () => {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await auth.fetchCurrentUser(true)
  } catch (e) {
    message.error(`刷新失败：${describeHttpError(e)}`)
    refreshing.value = false
    return
  }
  // 栏目开通态一并重取：超管刚开的栏目不该等用户换入口才发现菜单里多了那一项
  loadSectionEntries()
  loadReaderInteraction()
  loadBellCount()
  pageKey.value += 1
  message.success('已刷新')
  refreshing.value = false
}

const handleImport = () => {
  if (importCallback.value) {
    importCallback.value()
  }
}

const handleUserMenuClick = ({ key }: { key: string }) => {
  if (key === 'profile') {
    router.push('/workspace/user/profile')
  } else if (key === 'logout') {
    handleLogout()
  }
}

const handleReturnToAdmin = () => {
  auth.switchTenant(null)
  message.success('已切换到管理员视角')
}

/** 站点停用挡住「查看前端」时的弹窗内容；null = 不显示 */
const disabledSite = ref<{ name: string } | null>(null)

function closeDisabledSite() {
  disabledSite.value = null
}

/** 启用入口只在平台侧的站点清单：弹窗上那颗主按钮把超管直接送过去 */
function goEnableSite() {
  disabledSite.value = null
  router.push({ name: 'workspace-sites' })
}

const openPortalHome = () => {  // 超管没选客户时 /api/portal/sites 不带租户谓词，会返回全平台的站；
  // 这时候没有「客户自己那一套」可开，先让他把客户选好
  if (auth.isSuperAdmin && auth.selectedTenantId === null) {
    message.warning('请先在右上角选择客户，再查看这一家的前端')
    return
  }
  // 先把窗口抓在手里：await 之后再 open 会被浏览器当成非用户手势，直接拦掉
  const tab = window.open('about:blank', '_blank')
  if (!tab) {
    message.warning('浏览器拦住了新窗口，请允许本站弹窗后再点「查看前端」')
    return
  }
  void (async () => {
    try {
      const rows = await portalSitesApi.listMine()
      const sites = (Array.isArray(rows) ? rows : []).filter(row => row && row.code)
      // 站点判序不在前端再抄一份：`primary` 就是后端 PrimarySitePicker 判出来的
      // 「客户点头交付的那一套」。按 id 最小或第一条 enabled 取，多站租户会打开占位站
      const site = sites.find(row => row.primary)
        ?? sites.find(row => row.status === 'enabled' || row.status === 'active')
      if (!site) {
        tab.close()
        message.warning('这家还没有站点，先去「站点设置」建一站再回来查看前端')
        return
      }
      if (site.status !== 'enabled' && site.status !== 'active') {
        tab.close()
        disabledSite.value = { name: site.name || site.code }
        return
      }
      const domain = (site.domain || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
      if (isLocalPreviewHost(window.location.hostname)) {
        // 本地/内网：门户与后台同一台 Vite，站点身份只能靠 ?site= 带过去
        tab.location.href = `${window.location.origin}/?site=${encodeURIComponent(site.code)}`
      } else if (domain) {
        // 线上：门户由域名认站，?site= 在后端是关掉的
        tab.location.href = `https://${domain}/`
      } else {
        tab.close()
        message.warning(`站点「${site.name || site.code}」还没绑定域名，线上打不开；请先在站点设置里绑定域名`)
      }
    } catch (error) {
      tab.close()
      logError('workspace/workspace-view', '打开前端失败:', error)
      message.error(`打不开前端：${describeHttpError(error)}`)
    }
  })()
}

/** 本地/内网预览：门户只能靠 ?site= 认站；线上由域名认站，这个参数在后端不生效 */
function isLocalPreviewHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0'
    || host.endsWith('.local')
    || host.startsWith('192.168.') || host.startsWith('10.')
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
}

const handleLogout = async () => {
  try {
    await auth.logout()
    message.success('已退出登录')
    router.push('/login')
  } catch (error) {
    logError('workspace/workspace-view', '退出登录失败:', error)
    message.error('退出登录失败')
  }
}

// 提供给子组件的方法
provide('setImportCallback', (callback: () => void) => {
  importCallback.value = callback
})

// 监听租户切换，刷新当前页面
watch(
  () => auth.selectedTenantId,
  () => {
    refresh()
  }
)

// 清除回调，避免内存泄漏
onMounted(() => {
  // 路由变化时清除回调
  router.afterEach(() => {
    importCallback.value = null
  })

  // 拉取一次最新的当前用户信息，确保头像/角色是最新的
  if (auth.accessToken) {
    auth.fetchCurrentUser().catch((e) => {
      logWarn('workspace/workspace-view', '刷新当前用户信息失败:', e)
    })
  }
})

// 超管切换站点上下文之后，栏目开通态是另一个站点的，菜单得跟着重算。
// 首屏由这一条 immediate 负责，避免 onMounted + watch 各打一次 /portal/sections。
watch(() => [auth.selectedTenantId, auth.selectedTenantCode].join(':'), loadSectionEntries, { immediate: true })
// 读者互动按租户开通：换客户、当前用户信息晚到（tenantId 从 0 变成真实值）都要重取
watch(readerInteractionTenantId, loadReaderInteraction, { immediate: true })
// 空闲时预取当前可见菜单的路由 chunk：点菜单不再等 chunk 下载（P1-2，限流 2 并发 / 最多 6 条）
watch(
  () => menuEntries.value.map(entry => `/workspace/${entry.key}`),
  paths => {
    if (paths.length) prefetchRoutes(router, paths, 6)
  },
  { immediate: true }
)
</script>

<style scoped>
.site-disabled-line {
  margin: 0 0 8px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-body);
  line-height: 1.7;
}

.site-disabled-line:last-child {
  margin-bottom: 0;
}
.workspace-layout {
  height: 100vh;
  background: var(--admin-page-bg);
  overflow: hidden;
}

.welcome-alert {
  margin: 16px 16px 0;
}

.header {
  /* 顶栏不再是一块死白板：半透明 + 毛玻璃，让画布的冷灰透上来一层，和深侧栏拉开材质差 */
  background: var(--admin-shell-header-bg);
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: 0 1px 0 rgba(16, 32, 58, 0.03);
  height: 60px;
  line-height: 60px;
  border-bottom: 1px solid var(--admin-border-soft);
  backdrop-filter: saturate(180%) blur(16px);
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-muted);
  line-height: 1.5;
}

.header-crumb__parent {
  cursor: pointer;
  transition: color 0.15s ease;
}

.header-crumb__parent:hover {
  color: var(--admin-primary);
}

.header-crumb__sep {
  opacity: 0.55;
}

.header-crumb b {
  color: var(--admin-text-primary);
  font-weight: 600;
}

.collapse-btn {
  font-size: var(--admin-font-size-title);
  /* 现场量出来这一颗是 38 高，而后台所有按钮是 32：padding 8 + 16 号图标把方形撑大了。
     钉成 32 之后顶栏那一排才是同一条基线（Spec-F §9.2 控件高度一处口径） */
  height: 32px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  color: var(--admin-text-secondary);
}

.header-right {
  display: flex;
  align-items: center;
}

/* 机器人问号的插槽：按钮由 RobotHost teleport 进来，这里只保证垂直居中 */
.header-robot-help {
  display: inline-flex;
  align-items: center;
}

.header-bell {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.main-layout {
  display: flex;
  /* 顶栏在窄屏会换成两行，64 那个写死的高度就把这一列顶歪了；父级已经是 100vh 的纵向 flex，
     这里改成「占满剩下的、并且允许被压」，两种宽度都不用再抄一个 64 出来 */
  flex: 1;
  min-height: 0;
}

.side-menu {
  background: var(--admin-shell-sidebar-bg);
  border-right: none;
  box-shadow: inset -1px 0 0 var(--admin-shell-sidebar-border);
  overflow-y: auto;
  overflow-x: hidden;
  height: 100%;
  position: sticky;
  top: 0;
  left: 0;
}

.sidebar-nav {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  padding-bottom: 8px;
}

/* 品牌块：深侧栏的第一眼落点，也是「这不是模板」最便宜的一处差异化 */
.sidebar-brand {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 16px 14px;
}

.sidebar-brand--rail {
  justify-content: center;
  padding: 18px 0 14px;
}

.sidebar-brand__mark {
  width: 32px;
  height: 32px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--admin-primary-2), var(--admin-primary));
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.5px;
  box-shadow: 0 8px 18px -8px rgba(36, 91, 255, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.sidebar-brand__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.sidebar-brand__text b {
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-shell-sidebar-brand);
  letter-spacing: 0.3px;
  white-space: nowrap;
}

.sidebar-brand__text span {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-shell-sidebar-title);
  letter-spacing: 0.6px;
  white-space: nowrap;
}

.sidebar-menu {
  border-right: none;
}

/*
 * 深墨蓝侧栏上的菜单（2026-11-25 墨蓝仪表台）：
 * 浅色文字 + 药丸底 + 左侧 3px 光条；组标题只做字重区分，不另加底色。
 * antd 的 light 菜单主题在这些选择器上被压掉（scoped 属性选择器 + !important 只用于底色与关键色）。
 */
.side-menu :deep(.ant-menu) {
  background: transparent;
  color: var(--admin-shell-sidebar-text);
  border-inline-end: none;
}

.side-menu :deep(.ant-menu-item),
.side-menu :deep(.ant-menu-submenu-title) {
  width: calc(100% - 16px);
  margin: 2px 8px;
  border-radius: var(--admin-radius-control);
  color: var(--admin-shell-sidebar-text);
  transition: background-color 0.15s ease, color 0.15s ease;
}

.side-menu :deep(.ant-menu-item) {
  height: 38px;
  line-height: 38px;
}

.side-menu :deep(.ant-menu-submenu-title) {
  height: 36px;
  line-height: 36px;
}

.side-menu :deep(.ant-menu-item:hover),
.side-menu :deep(.ant-menu-submenu-title:hover) {
  background: var(--admin-shell-sidebar-hover) !important;
  color: var(--admin-shell-sidebar-brand) !important;
}

.side-menu :deep(.ant-menu-item-selected) {
  background: var(--admin-shell-sidebar-active-bg) !important;
  color: var(--admin-shell-sidebar-active-text) !important;
  font-weight: 600;
  box-shadow: inset 3px 0 0 var(--admin-shell-sidebar-active-line),
    inset 0 0 0 1px var(--admin-shell-sidebar-active-ring);
}

/* antd 会在选中项右侧再画一条 3px 主色条；药丸底上那一条是「另一个系统的选中态」 */
.side-menu :deep(.ant-menu-item-selected::after) {
  display: none;
}

.side-menu :deep(.ant-menu-item .anticon) {
  color: var(--admin-shell-sidebar-icon);
}

.side-menu :deep(.ant-menu-item-selected .anticon) {
  color: var(--admin-shell-sidebar-active-text);
}

.side-menu :deep(.ant-menu-submenu-arrow) {
  color: var(--admin-shell-sidebar-title);
}

/*
 * 菜单搜索框（Spec-H H-2）：贴在菜单最上方、固定项「工作台」之上。
 * 下边框跟段分隔线同一个色，视觉上属于同一条竖排层级，不是一块浮在菜单上的卡片。
 */
.menu-search {
  flex: none;
  padding: 4px 16px 10px;
  border-bottom: 1px solid var(--admin-shell-sidebar-border);
  margin-bottom: 4px;
}

.menu-search :deep(.ant-input-affix-wrapper) {
  background: var(--admin-shell-sidebar-input-bg);
  border-color: var(--admin-shell-sidebar-border);
  border-radius: var(--admin-radius-control);
}

.menu-search :deep(.ant-input-affix-wrapper:hover),
.menu-search :deep(.ant-input-affix-wrapper-focused) {
  border-color: var(--admin-primary);
}

.menu-search :deep(.ant-input) {
  background: transparent;
  color: var(--admin-shell-sidebar-brand);
}

.menu-search :deep(.ant-input::placeholder),
.menu-search :deep(.ant-input-prefix) {
  color: var(--admin-shell-sidebar-title);
}

/* 命中项右侧那 little 组名：让用户知道这一项从哪一组来（H-2 判据「只剩含"引用"的项 + 其组名」） */
.menu-hit__group {
  margin-left: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-shell-sidebar-title);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 无结果那一行是明说的，不是留白 */
.menu-search__empty {
  padding: 16px;
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
  color: var(--admin-shell-sidebar-title);
}

.sidebar-menu--single {
  flex: none;
}

/* 菜单最下方那一颗（租户 = 联系平台，超管 = 平台工单队列）：压在最后，不该混在内容项中间 */
.sidebar-menu--bottom {
  margin-top: auto;
  border-top: 1px solid var(--admin-shell-sidebar-border);
}

.menu-domain {
  flex: none;
}

.menu-domain + .menu-domain {
  border-top: 1px solid var(--admin-shell-sidebar-border);
  margin-top: 4px;
  padding-top: 4px;
}

/*
 * 两段标题把「租户日常」与「平台建站动作」分家（Spec「建站重构」R-1 的第一半：先分开）。
 * Spec-H Q7-a：段标题只有一行（「日常：填内容…」那句挪进 tooltip，见模板上的 a-tooltip）；
 * 折叠成窄栏时连这一行也收掉，只留一条分隔线——窄栏里塞说明会把菜单挤成一团。
 */
.menu-domain__label {
  padding: 12px 16px 4px;
  font-size: var(--admin-font-size-caption);
  font-weight: 500;
  color: var(--admin-shell-sidebar-title);
  letter-spacing: 1.2px;
  line-height: 18px;
}

.menu-domain__rule {
  margin: 10px 12px 4px;
  border-top: 1px solid var(--admin-shell-sidebar-border);
}

/*
 * 组标题（Spec-H Q6-a）：一行、不带第二行小字。
 * 小字以前摊在这里（11 条 180 字 = 组头 803px 里的一大半），现在只作为 tooltip 存在。
 *
 * H-1a 之后组是 `SubMenu`：这一行落在 `.ant-menu-submenu-title` 里，比菜单项重一点，
 * 让「一组」与「一项」在视觉上还分得开（以前靠字号小、颜色浅的 ItemGroup 标题区分，
 * 换成可收合的行之后只能靠字重，不然 11 个组名跟 73 个项名混成一片）。
 */
.menu-group__label {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(.ant-menu-submenu-title .menu-group__label) {
  font-weight: 500;
  color: var(--admin-shell-sidebar-text);
}

/*
 * 组图标本体（2026-11-11）：多色 SVG glyph，颜色画在图形自己身上（fill 内联在
 * `menuGroupGlyphs.ts` 的 markup 里），这里只管尺寸——不加底色、不做徽章。
 */
.menu-group__glyph {
  display: block;
  width: 18px;
  height: 18px;
}

/*
 * H-1d：折叠轨不再需要给分组标题打 `height:0` 的补丁。
 * 那条补丁针对的病灶（antd 折叠时只藏菜单项文字、不藏组标题，于是 55px 的轨道上浮着一列
 * 没有归属的组名）随 `<a-menu-item-group>` 一起消失了——`SubMenu` 在折叠态原生收成
 * 一颗图标 + hover 弹层，弹层里才是组名与子项。
 */

/*
 * 内容区留白只有这一处（Spec-UI-1 §3.3）：原来是 content 16px + area 20/16 两层叠成 32/36，
 * PageShell 再叠 24 就变成 56 —— 同一产品三档左边界。现在只由 .workspace-area 给一次，
 * 页面型模板（PageTitle / PageShell / 列表 / 设置）全部继承同一个 32。
 */
.workspace-content {
  flex: 1;
  padding: 0;
  height: 100%;
  overflow-y: auto;
  overflow-x: visible;
  box-sizing: border-box;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  background: var(--admin-surface);
  padding: 12px 16px;
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

/* 白纸只留在「卡片」这一级：容器改回画布色，页面之间的留白才能透出来 */
.workspace-area {
  position: relative;
  background: transparent;
  border-radius: 0;
  padding: var(--admin-space-3) var(--admin-space-3) var(--admin-space-5);
  box-shadow: none;
  overflow: visible;
  box-sizing: border-box;
}

/* 内容区骨架屏（P1-2）：只在路由切换超过 120ms 时出现，不改变既有布局尺寸 */
.workspace-skeleton {
  position: absolute;
  inset: var(--admin-space-3) var(--admin-space-3) var(--admin-space-5);
  z-index: 20;
  padding: 4px 0;
  background: var(--admin-bg-page, #f5f7fa);
  pointer-events: none;

  &__title,
  &__card,
  &__row {
    display: block;
    border-radius: 8px;
    background: linear-gradient(90deg, rgba(15, 23, 42, 0.05) 25%, rgba(15, 23, 42, 0.1) 37%, rgba(15, 23, 42, 0.05) 63%);
    background-size: 400% 100%;
    animation: workspace-skeleton-shimmer 1.4s ease infinite;
  }

  &__title {
    width: 180px;
    height: 24px;
    margin-bottom: 16px;
  }

  &__stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
    margin-bottom: 16px;
  }

  &__card {
    height: 88px;
  }

  &__panel {
    padding: 20px;
    border-radius: 12px;
    background: var(--admin-bg-card, #fff);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }

  &__row {
    height: 36px;
    margin-bottom: 12px;

    &:last-child {
      margin-bottom: 0;
    }
  }
}

@media (max-width: 768px) {
  .workspace-skeleton__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@keyframes workspace-skeleton-shimmer {
  0% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0 50%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .workspace-skeleton__title,
  .workspace-skeleton__card,
  .workspace-skeleton__row {
    animation: none;
  }
}

/* TenantSwitcher 样式适配浅色玻璃顶栏 */
:deep(.tenant-switcher__mode) {
  background-color: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
}

:deep(.tenant-switcher__mode .ant-segmented-item-selected) {
  background-color: var(--admin-primary);
  color: #fff;
}

:deep(.tenant-switcher) {
  width: 160px;
}

:deep(.tenant-switcher .ant-select-selector) {
  background-color: var(--admin-surface-subtle) !important;
  border: 1px solid var(--admin-border-soft) !important;
  color: var(--admin-text-primary) !important;
  border-radius: var(--admin-radius-control);
  height: 32px !important;
}

:deep(.tenant-switcher .ant-select-arrow) {
  color: var(--admin-text-secondary) !important;
}

:deep(.tenant-switcher .ant-select-selection-placeholder) {
  color: var(--admin-text-muted) !important;
}

:deep(.tenant-switcher .ant-select-selection-item) {
  color: var(--admin-text-primary) !important;
  line-height: 32px !important;
}

:deep(.tenant-switcher:hover .ant-select-selector) {
  background-color: var(--admin-primary-soft) !important;
  border-color: var(--admin-primary) !important;
}

/* 页面切换动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease-in-out;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 用户下拉按钮 */
.user-dropdown-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  height: auto;
}

.user-dropdown-btn :deep(.ant-btn-icon) {
  margin-inline-end: 0 !important;
}

.header-avatar {
  flex-shrink: 0;
  border: 1px solid var(--admin-border-soft);
}

.username-text {
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── 窄屏那一档（≤768，与侧栏收成图标列同一个判据）────────────────────────
   现场病（截图 p6o-shots/01-dashboard-m.png，375 宽）：顶栏右侧那排动作一路排到
   x=455，被 header 裁在屏幕外——「返回管理员端 / 统计 / 查看前端」在手机上点不到；
   同时侧栏还占着 240，内容列被挤成 23 宽，一行一个字。菜单收成图标列解决内容那一半，
   这一段解决顶栏那一半：文字让位、允许换行，按钮一颗都不许藏。 */
@media (max-width: 768px) {
  .header {
    padding: 4px 8px;
    height: auto;
    min-height: 56px;
    line-height: 1.5;
    flex-wrap: wrap;
    row-gap: 2px;
  }

  .header-left {
    gap: 6px;
  }

  .header-right {
    margin-left: auto;
    min-width: 0;
  }

  .header-right :deep(.ant-space) {
    flex-wrap: wrap;
    column-gap: 4px;
  }

  .logo-text,
  .username-text {
    display: none;
  }

  .header-crumb__parent,
  .header-crumb__sep {
    display: none;
  }

  :deep(.tenant-switcher) {
    width: 112px;
  }

  .workspace-area {
    padding: var(--admin-space-2);
  }
}
</style>
