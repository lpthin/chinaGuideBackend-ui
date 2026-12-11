<template>
  <div class="portal-workbench">
    <!-- 「这里只维护内容」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
      <template #extra>
        <a-space :size="8">
          <a-tooltip placement="left">
            <template #title>
              <p>缺图那一格：几条内容没配图，门户上摆图的位置就是空的。</p>
              <p>栏目本身开不开、叫什么名字、排在第几位，由平台侧决定（拍板 N2/N5），这里改不了，要改走「联系平台」。</p>
              <p>这一页按「最该补」排序，和访客导航里的栏目顺序不是一回事。</p>
            </template>
            <a-button class="portal-workbench__why"><InfoCircleOutlined /><span>口径说明</span></a-button>
          </a-tooltip>
          <a-button @click="router.push({ name: 'workspace-portal-support' })">联系平台</a-button>
        </a-space>
      </template>
    </PageTitle>

    <!--
      2026-12 导航收口（方案 B 的后续）：横幅不再单占一条菜单，也不再单占一个 tab——
      它就是下面内容概览列表的第一行，与「服务」「客户案例」同一张列表、同一个「去维护」；
      点「去维护」在这一页展开编辑器，不另切一段。
    -->
    <a-alert v-if="loadError" type="error" show-icon class="portal-workbench__error" :message="loadError" />

    <!--
      上线完成度带（Spec-Q §4.4 / Q7）：租户原来要进「门户上线」才能看到「还差什么才能上线」，
      而那一屏对租户只剩读、且后端那几个口是超管专用（进去只拿到一串 403）。
      这一条带用的判定与门户上线那一屏是同一份（useLaunchReadings + launchChecklist），
      两处不许各写一套「读不到算什么」。
    -->
    <div class="portal-workbench__launch" data-launch-band>
      <p class="portal-workbench__launch-head">
        <span class="portal-workbench__launch-label">上线自检</span>
        <b class="portal-workbench__launch-num" data-launch-progress>{{ launchProgressText }}</b>
        <span v-if="launchPendingText" class="portal-workbench__launch-gap" data-launch-pending>{{ launchPendingText }}</span>
        <span v-if="launchUnknownText" class="portal-workbench__launch-unknown" data-launch-unknown>{{ launchUnknownText }}</span>
        <a-button
          class="portal-workbench__launch-refresh"
          size="small"
          :loading="launchLoading" :disabled="launchLoading"
          data-launch-refresh
          @click="refreshLaunch"
        >重新读取</a-button>
      </p>
      <ul class="portal-workbench__launch-steps">
        <li
          v-for="(step, index) in launchSteps"
          :key="step.key"
          class="portal-workbench__launch-step"
          :data-launch-step="step.key"
        >
          <span class="portal-workbench__launch-index">{{ index + 1 }}</span>
          <span class="portal-workbench__launch-title">{{ step.title }}</span>
          <a-tag :color="launchLevelColor(step.level)" class="portal-workbench__launch-state">{{ step.stateText }}</a-tag>
          <template v-for="link in step.links" :key="link.label">
            <router-link v-if="link.to" :to="link.to" class="portal-workbench__launch-link">{{ link.label }}</router-link>
            <a v-else-if="link.href" :href="link.href" target="_blank" rel="noopener" class="portal-workbench__launch-link">{{ link.label }}</a>
            <span v-else class="portal-workbench__launch-link-plain">{{ link.label }}</span>
          </template>
        </li>
      </ul>
    </div>

    <!-- 首次加载摆三行骨架占位，而不是让整页空白转圈：这一页最多六行，跳一下比转圈更难看 -->
    <div v-if="loading && rows.length === 0" class="portal-workbench__skeletons">
      <div v-for="n in 3" :key="n" class="portal-workbench__skeleton" />
    </div>

    <!--
      流程未就绪，不是「读挂了」：这套站还没有租户可见的站点（候选站/未启用），
      `/portal/sections` 必然回 SITE_NOT_FOUND。以前这句直接落进 loadError，
      红条下面一片空白；现在单独给一档空态，说清缺的是哪一步、谁能做。
    -->
    <section v-else-if="siteNotReady" class="portal-workbench__no-site" data-no-site>
      <p class="portal-workbench__no-site-title">这个客户还没有已启用的站点</p>
      <p class="portal-workbench__no-site-desc">
        站点清单里的站还是候选站，候选站不对租户生效，所以这里还没有栏目可看。启用站点后再回来看这一页。
      </p>
      <a-space :size="8" align="center">
        <a-button v-if="authStore.isSuperAdmin" type="primary" @click="router.push({ name: 'workspace-sites' })">去站点清单启用</a-button>
        <span v-else class="portal-workbench__no-site-note">站点由平台开通与启用，点页头的「联系平台」即可。</span>
        <a-button :loading="loading" @click="load">重新读取栏目</a-button>
      </a-space>
    </section>

    <template v-else-if="rows.length">
      <div class="portal-workbench__band">
        <div class="portal-workbench__cell">
          <span class="portal-workbench__cell-label">内容齐了的栏目</span>
          <b class="portal-workbench__cell-num">{{ readyText }}</b>
          <span class="portal-workbench__cell-note">{{ readyNote }}</span>
        </div>
        <div class="portal-workbench__cell">
          <span class="portal-workbench__cell-label">还差配图的条数</span>
          <b class="portal-workbench__cell-num" :class="{ 'portal-workbench__cell-num--warn': (imageGapTotal ?? 0) > 0 }">{{ imageGapText }}</b>
          <span class="portal-workbench__cell-note">{{ imageGapNote }}</span>
        </div>
        <div class="portal-workbench__cell">
          <span class="portal-workbench__cell-label">最该先补</span>
          <b class="portal-workbench__cell-name">{{ urgentName }}</b>
          <span class="portal-workbench__cell-note">{{ urgentNote }}</span>
        </div>
      </div>

      <!--
        入口卡只剩两张：横幅已经下楼变成列表第一行，不再摆一张点开自己页内另一段的卡。
        栏目页与站点资料跳各自的页，动作词与列表里的「去维护」同一口径。
      -->
      <div class="portal-workbench__places" data-content-places>
        <div v-if="canManageColumns" class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-name">栏目页</span>
            <span class="portal-workbench__place-note">访客点进来的栏目页：标题与上下线</span>
          </div>
          <a-button size="small" @click="router.push({ name: 'workspace-portal-columns' })">管理栏目页</a-button>
        </div>
        <div class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-name">站点资料</span>
            <span class="portal-workbench__place-note">展示内容、门店、企业信息与法务文本</span>
          </div>
          <a-button size="small" @click="router.push({ name: 'workspace-portal-materials' })">管理站点资料</a-button>
        </div>
      </div>

      <div class="portal-workbench__rows">
        <!--
          首页首屏与「服务」「客户案例」是同一件事（访客最先看到的展示面），所以排在同一张列表的第一行。
          横幅是版位不是内容类型：这里不编造 contentCount，只报「启用了几条」；
          点「去维护」跳去独立的横幅管理页（菜单隐藏，地址仍在），不在本页展开。
        -->
        <div class="portal-workbench__banner-row" data-banner-row :style="{ '--row-color': bannerRowColor }">
          <div class="portal-workbench__main">
            <p class="portal-workbench__head">
              <span class="portal-workbench__badge"><PictureOutlined /></span>
              <span class="portal-workbench__name">首页横幅</span>
              <a-tag v-if="bannerStatusKnown" :color="bannerEnabledCount && bannerEnabledCount > 0 ? 'green' : 'default'">
                {{ bannerEnabledCount && bannerEnabledCount > 0 ? '展示中' : '未启用' }}
              </a-tag>
            </p>
            <p class="portal-workbench__meta">
              <span>门户首页第一屏</span>
              <span class="portal-workbench__dot">·</span>
              <span>访客打开站点的第一眼</span>
            </p>
            <p class="portal-workbench__hint">{{ bannerHint }}</p>
          </div>

          <div class="portal-workbench__count">
            <b>{{ bannerCountText }}</b>
            <i v-if="bannerStatusKnown">条</i>
          </div>

          <div class="portal-workbench__acts">
            <a class="portal-workbench__maintain" @click="openBannerManage">去维护</a>
            <a :href="homePreviewHref" target="_blank" rel="noopener" class="portal-workbench__open">打开访客页</a>
          </div>
        </div>

        <div
          v-for="(row, index) in rows"
          :key="row.state.key"
          class="portal-workbench__row"
          :class="{ 'portal-workbench__row--unknown': !row.summary }"
          :style="{ '--row-color': rowColor(row), animationDelay: `${0.04 * index}s` }"
        >
          <div class="portal-workbench__main">
            <p class="portal-workbench__head">
              <span class="portal-workbench__badge"><component :is="entryIcon(row)" /></span>
              <span class="portal-workbench__name">{{ row.state.displayName }}</span>
              <a-tag v-if="row.summary?.completeness" :color="completenessColor(row)">{{ completenessLabel(row) }}</a-tag>
            </p>
            <p class="portal-workbench__meta">
              <span>{{ row.state.publicPath }}</span>
              <template v-if="row.state.navVisible">
                <span class="portal-workbench__dot">·</span>
                <span>导航第 {{ row.state.navSort }} 位</span>
              </template>
              <span class="portal-workbench__dot">·</span>
              <span>{{ landingText(row) }}</span>
            </p>
            <p class="portal-workbench__hint">{{ hintText(row) }}</p>
          </div>

          <div class="portal-workbench__count">
            <b>{{ countText(row) }}</b>
            <i v-if="showUnit(row)">条</i>
          </div>

          <div class="portal-workbench__acts">
            <a v-if="maintainRoute(row)" class="portal-workbench__maintain" @click="goMaintain(row)">去维护</a>
            <span v-if="maintainLabel(row)" class="portal-workbench__go">→ {{ maintainLabel(row) }}</span>
            <a :href="previewHref(row)" target="_blank" rel="noopener" class="portal-workbench__open">打开访客页</a>
          </div>
        </div>
      </div>
    </template>

    <!-- 「联系平台」只在页头摆一次：这一屏再摆一个同名按钮，等于让人确认两遍点的是不是同一个地方 -->
    <a-empty v-else-if="!loadError" description="还没有为这个站点开通任何栏目，可在页头的「联系平台」提工单">
      <template #image><span /></template>
    </a-empty>
    <!-- 读失败时别只留红条 + 一片白：给一句「按什么顺序自查」和重读入口 -->
    <section v-else class="portal-workbench__error-state">
      <p class="portal-workbench__no-site-title">这一屏没读到内容</p>
      <p class="portal-workbench__no-site-desc">
        栏目、完整度与上线自检都按客户和站点分开。先确认右上角已选定客户，站点也已在「站点清单」里启用，
        再点下面的按钮重读一次。
      </p>
      <a-button :loading="loading" @click="load">重新读取栏目</a-button>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import {
  ApartmentOutlined,
  FileTextOutlined,
  IdcardOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  TeamOutlined,
} from '@ant-design/icons-vue'
import { portalSectionsApi, type SectionState, type SectionSummary } from '../../api/portalSections'
import { portalPagesApi } from '../../api/portalPages'
import { bannerApi } from '../../api/portal'
import { useAuthStore } from '../../stores/auth'
import { collectMenuLeaves, findLeaf } from '../../navigation/workspaceMenu'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import {
  CHECKLIST_LEVEL_COLOR,
  checklistNotMeasuredText,
  checklistPendingText,
  checklistProgress,
  checklistProgressText,
  type ChecklistLevel
} from '../../components/checklistPageModel'
import { useLaunchReadings } from '../onboarding/useLaunchReadings'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 租户「门户内容工作台」（Spec §7.1，2026-11-06 整页重做，方案见 docs/内容工作台页面重构_方案.md）。
 *
 * 这一页只回答三件事：齐了几块、最该补哪块、点哪里补。三条纪律没变：
 * 1. 行集合与所有中文（栏目名、档位话、状态词）都来自后端词表，前端不抄第二份（I-1）；
 * 2. 整页没有任何开关、发布、搭建入口（N1/N2），要改栏目只能走「联系平台」；
 * 3. 「没读到」和「没有」是两件事——统计未就绪的行不进概览带的分母、不演成 0（I-8 点名的假绿）。
 */

const router = useRouter()
const authStore = useAuthStore()

/** 读状态词表要的那一码：与这一页路由的 `portal:siteinfo:manage` 不是同一条线 */
const STATUS_LABELS_PERMISSION = 'portal:page:manage'

interface Row {
  state: SectionState;
  summary: SectionSummary | null;
}

const rows = ref<Row[]>([])
const statusLabels = ref<Record<string, string>>({})
const loading = ref(false)
const loadError = ref('')
/** 流程未就绪（还没有租户可见的站点）：是「缺一步」，不是「读挂了」，单独一档空态 */
const siteNotReady = ref(false)

/**
 * 上线自检那一条带（Spec-Q §4.4 / Q7）。
 *
 * 判定与取数全在 useLaunchReadings / launchChecklist 那一处，这一页只负责摆成一条带；
 * 传进去的那句「怎么重新读取」是这一页自己的按钮，因为这一屏页头没有「刷新」那颗——
 * 指一个这一页没有的按钮，比不指更容易把人带偏。
 */
const {
  loading: launchLoading,
  steps: launchSteps,
  reload: reloadLaunch,
  site: launchSite
} = useLaunchReadings('点这一条右边的「重新读取」')

/** 栏目页那一页的读码；没有它的人不摆这张卡，免得点进去 403 */
const canManageColumns = computed(() => authStore.hasPermission(STATUS_LABELS_PERMISSION))

/**
 * 首页横幅这一行的读数。
 *
 * 它和服务、客户案例同属「访客第一眼看到的展示面」，所以排在同一张列表里；
 * 但它不是内容类型，读的是 `/portal/banners` 的启用条数，不借栏目统计那套 contentCount。
 */
const bannerStatus = ref<{ total: number; enabled: number } | null>(null)
const bannerStatusLoading = ref(false)
const bannerStatusFailed = ref(false)

const bannerEnabledCount = computed<number | null>(() => bannerStatus.value?.enabled ?? null)
const bannerStatusKnown = computed(() =>
  !bannerStatusLoading.value && !bannerStatusFailed.value && bannerEnabledCount.value !== null)
const bannerCountText = computed(() => bannerStatusKnown.value ? String(bannerEnabledCount.value) : '—')
const homePreviewHref = computed(() => `${window.location.origin}/`)

const bannerRowColor = computed(() => {
  if (!bannerStatusKnown.value) return '#cbd5e1'
  return (bannerEnabledCount.value ?? 0) > 0 ? '#10b981' : '#f59e0b'
})

const bannerHint = computed(() => {
  if (bannerStatusLoading.value) return '正在读取首页横幅的展示状态'
  if (bannerStatusFailed.value) return '横幅状态没读到，点「去维护」可以进去查看和调整'
  if ((bannerEnabledCount.value ?? 0) === 0) {
    return '还没有启用中的横幅，首页会先显示企业信息里的首屏介绍'
  }
  return `门户首页正在展示 ${bannerEnabledCount.value} 条，按排序轮播；改完保存回首页刷新可见`
})

async function loadBannerStatus() {
  bannerStatusLoading.value = true
  bannerStatusFailed.value = false
  try {
    const siteId = launchSite.value?.id
    const [all, enabled] = await Promise.all([
      bannerApi.list({ page: 1, size: 1, siteId }),
      bannerApi.list({ page: 1, size: 1, status: 'ENABLED', siteId })
    ])
    bannerStatus.value = { total: all.total || 0, enabled: enabled.total || 0 }
  } catch {
    // 横幅读数读不到只影响这一行，不许把已经读好的栏目与服务/案例行一起说成失败
    bannerStatus.value = null
    bannerStatusFailed.value = true
  } finally {
    bannerStatusLoading.value = false
  }
}

function openBannerManage() {
  // 横幅走独立页：列表那行的「去维护」只负责跳过去，不在这里展开编辑器。
  // 带上上线自检读到的站点，落地页的横幅口径与这一行报的条数一致。
  const siteId = launchSite.value?.id
  router.push({
    name: 'workspace-portal-banners',
    query: siteId ? { site: String(siteId) } : {}
  })
}

/**
 * 页头那条「重新读取」同时照顾两组读数：先把站点读回来，再按读到的站点读横幅。
 * 只刷上线自检的话，换站点或刚建站后横幅那一行会停在旧站点的条数上。
 */
async function refreshLaunch() {
  await reloadLaunch()
  await loadBannerStatus()
}

const launchProgress = computed(() => checklistProgress(launchSteps.value))
const launchProgressText = computed(() => checklistProgressText(launchProgress.value))
const launchPendingText = computed(() => checklistPendingText(launchProgress.value))
const launchUnknownText = computed(() => checklistNotMeasuredText(launchProgress.value))

function launchLevelColor(level: ChecklistLevel): string {
  return CHECKLIST_LEVEL_COLOR[level]
}

/** contentEntry → 维护这一栏目内容的页面。值是后端词表给的，不是我们自己数栏目 */
const MAINTAIN_ROUTES: Record<string, string> = {
  article: 'workspace-articles',
  case: 'workspace-case-list',
  job: 'workspace-portal-jobs',
  // 企业信息已并进「站点资料」的企业信息 tab（2026-12 收口），不再指向单列的旧页
  company: 'workspace-portal-materials'
}

/** 「去维护」旁边那句去向，读的是左侧菜单自己那份名字（同一字符串，不再抄第二份） */
const menuLeaves = collectMenuLeaves(router.options.routes)

/** contentEntry → 行首图标。按内容类型给形，与中文无关，后端加一档时这里只多一个陌生 key（落到默认形） */
const ENTRY_ICONS: Record<string, Component> = {
  article: FileTextOutlined,
  case: PictureOutlined,
  job: IdcardOutlined,
  company: TeamOutlined
}

/**
 * 档位代码 → 排序权重与配色。这里只认代码：那两句中文照后端 `SectionCompleteness` 原样渲染。
 * 后端新加一档时这一映射落到「陌生档」那一组（排在已判完的之后、齐了的之前），
 * 界面上仍是后端那句话，不会把新档演成我们认识的某一句（I-1）。
 */
const URGENCY: Record<string, number> = {
  empty: 0,
  missingImage: 1,
  noCoverSlot: 2,
  complete: 3,
  notList: 4
}
const UNKNOWN_URGENCY = 2.5

const COMPLETENESS_COLORS: Record<string, string> = {
  complete: 'green',
  missingImage: 'orange',
  empty: 'red',
  noCoverSlot: 'blue',
  notList: 'default'
}

/** 行左边的色条：档位代码 → 一个色值，只用来上色，不承载文案 */
const ROW_COLORS: Record<string, string> = {
  empty: '#ef4444',
  missingImage: '#f59e0b',
  noCoverSlot: '#0ea5e9',
  complete: '#10b981',
  notList: '#cbd5e1'
}

function levelOf(row: Row): string {
  return row.summary?.completeness?.level ?? ''
}

function urgencyOf(row: Row): number {
  if (!row.summary) return UNKNOWN_URGENCY
  return URGENCY[levelOf(row)] ?? UNKNOWN_URGENCY
}

/** 后端把「没有租户可见站点」包成 SITE_NOT_FOUND；前端只有 message 可读，按那两句认 */
function isNoSiteMessage(message: string): boolean {
  return /尚未创建站点|尚未启用站点/.test(message)
}

async function load() {
  loading.value = true
  loadError.value = ''
  siteNotReady.value = false
  try {
    const states = await portalSectionsApi.list()
    const open = states.filter(state => state.enabled)
    const summaries = await Promise.all(open.map(state =>
      portalSectionsApi.summary(state.key).catch(() => null)))
    rows.value = open
      .map((state, index) => ({ state, summary: summaries[index] }))
      .sort((a, b) => urgencyOf(a) - urgencyOf(b) || a.state.navSort - b.state.navSort)
  } catch (error: any) {
    const message = error?.message || '栏目读取失败'
    if (isNoSiteMessage(String(message))) siteNotReady.value = true
    else loadError.value = message
  } finally {
    loading.value = false
  }
  // 状态词表是另一码管的口（见 loadStatusLabels），它读不到只影响「栏目页」那一行的用词，
  // 不许把已经加载好的整页一起说成「读取失败」
  await loadStatusLabels()
}

/**
 * `/portal/pages/statuses` 挂 `portal:page:manage`，而这一页的路由只要 `portal:siteinfo:manage`——
 * 只有编辑码的账号（CONTENT_EDITOR）打过来必吃 403。所以先按码决定发不发：不发就没有控制台那条红字，
 * 「栏目页」那一行退化成露状态原码，而不是整页报「缺少权限」。
 */
async function loadStatusLabels() {
  if (!authStore.hasPermission(STATUS_LABELS_PERMISSION) || Object.keys(statusLabels.value).length > 0) {
    return
  }
  try {
    statusLabels.value = await portalPagesApi.statusLabels()
  } catch {
    // 留着空表：那一行露原码，不谎称读到过
  }
}

/** 统计回来的行才进概览带的账 */
const scoredRows = computed(() => rows.value.filter(row => row.summary))
const pendingRows = computed(() => rows.value.length - scoredRows.value.length)

const readyCount = computed(() =>
  scoredRows.value.filter(row => levelOf(row) === 'complete').length
)

const readyText = computed(() =>
  scoredRows.value.length ? `${readyCount.value} / ${scoredRows.value.length}` : '—'
)

const readyNote = computed(() => {
  if (!rows.value.length) return ''
  if (!scoredRows.value.length) return '统计还没回来'
  return pendingRows.value > 0 ? `另有 ${pendingRows.value} 栏统计未就绪` : `这一站开了 ${scoredRows.value.length} 个栏目`
})

/** 只有后端真给了 `missingImageCount` 的行才求和：null 是「这一类内容没有图位」，不是 0 */
const imageGapTotal = computed<number | null>(() => {
  const judged = scoredRows.value.filter(row => row.summary!.completeness.missingImageCount !== null)
  if (!judged.length) return null
  return judged.reduce((sum, row) => sum + (row.summary!.completeness.missingImageCount || 0), 0)
})

const imageGapText = computed(() => (imageGapTotal.value === null ? '—' : String(imageGapTotal.value)))

const imageGapNote = computed(() => {
  if (imageGapTotal.value === null) return '这一站的内容里没有判缺图的栏目'
  if (imageGapTotal.value === 0) return '没有内容缺配图'
  return pendingRows.value > 0 ? `统计未就绪的 ${pendingRows.value} 栏没算进来` : '门户上摆图的位置还空着'
})

const urgentRow = computed(() => (scoredRows.value.length ? scoredRows.value[0] : null))

const urgentName = computed(() => urgentRow.value?.state.displayName ?? '—')

const urgentNote = computed(() => {
  if (!urgentRow.value) {
    return scoredRows.value.length ? '' : '统计还没回来，说不了该补哪块'
  }
  return urgentRow.value.summary!.completeness.hint || ''
})

function rowColor(row: Row): string {
  return ROW_COLORS[levelOf(row)] || '#cbd5e1'
}

function entryIcon(row: Row) {
  return ENTRY_ICONS[row.state.contentEntry] ?? ApartmentOutlined
}

function countText(row: Row): string {
  if (!row.summary) {
    return '—'
  }
  // null 是「这一栏目不是列表」（关于我们/联系我们读标量），报 0 会被读成内容丢了
  return row.summary.contentCount === null ? '—' : String(row.summary.contentCount)
}

function showUnit(row: Row): boolean {
  return !!row.summary && row.summary.contentCount !== null
}

function completenessColor(row: Row): string {
  return COMPLETENESS_COLORS[levelOf(row)] || 'default'
}

function completenessLabel(row: Row): string {
  return row.summary?.completeness?.label ?? ''
}

/** 「统计没回来」与「统计说这一栏空着」是两件事，后者才有档位话 */
function hintText(row: Row): string {
  return row.summary?.completeness?.hint ?? '完整度统计未就绪'
}

function landingText(row: Row): string {
  const summary = row.summary
  if (!summary) {
    return '状态未知'
  }
  if (summary.landingPageStatus === null) {
    return '平台还没为这一栏目建页'
  }
  // 词表没读到（没有那一码，或那次读失败）就露状态原码并说清楚，不编一个中文
  const label = statusLabels.value[summary.landingPageStatus]
    || `${summary.landingPageStatus}（状态原码，中文词表未取到）`
  if (summary.landingPageId) {
    return `栏目页已发布：${summary.landingPageTitle || '未命名'}`
  }
  return `栏目页有但未发布（${label}）`
}

function maintainRoute(row: Row): string | undefined {
  return MAINTAIN_ROUTES[row.state.contentEntry]
}

/** 那句去向用的是菜单自己那份标签：改菜单名时这里跟着变，不会两处不一致 */
function maintainLabel(row: Row): string {
  const name = maintainRoute(row)
  if (!name) return ''
  return findLeaf(name, menuLeaves)?.label ?? ''
}

function goMaintain(row: Row) {
  const name = maintainRoute(row)
  if (!name) return
  if (name === 'workspace-portal-materials') {
    router.push({ name, query: { tab: 'company' } })
  } else {
    router.push({ name })
  }
}

function previewHref(row: Row): string {
  const url = row.summary?.previewUrl || row.state.publicPath
  return url.startsWith('http') ? url : `${window.location.origin}${url}`
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.portal-content.intro']
  robot.announce(
    { key: 'page.portal-content.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  load()
  // 三条读数各读各的口：上线自检那几发挂了不影响栏目行，栏目读失败也不影响这一条带与横幅行
  refreshLaunch()
})
</script>

<style scoped lang="less">
.portal-workbench {
  --wb-radius: var(--admin-radius-card);

  &__why {
    color: var(--admin-text-muted);
  }

  &__error {
    margin-bottom: var(--admin-space-2, 16px);
  }

  /**
   * 流程未就绪的空态：跟「读取失败」的红条分开。
   * 这一档要回答的是「缺哪一步、谁能做」，所以标题 + 一句说明 + 动作，不再只留一片白。
   */
  &__no-site {
    background: var(--admin-surface);
    border: 1px dashed var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: 48px 24px;
    text-align: center;
    box-shadow: var(--admin-shadow-soft);
  }

  &__error-state {
    background: var(--admin-surface);
    border: 1px dashed var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: 40px 24px;
    text-align: center;
    box-shadow: var(--admin-shadow-soft);
  }

  &__no-site-title {
    margin: 0 0 8px;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__no-site-desc {
    max-width: 560px;
    margin: 0 auto 16px;
    font-size: var(--admin-font-size-dense);
    line-height: 1.7;
    color: var(--admin-text-secondary);
  }

  &__no-site-note {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
  }

  /**
   * 上线自检那一条带：一条读数 + 每步一小段（步骤名 · 后端那句话 · 去哪儿补）。
   * 这里不复用门户上线那一屏的 ChecklistPage——那一屏是一步一张卡的整页形状，
   * 这一页只需要一行读数带；两份共用的是 checklistPageModel 那几个算读数的函数与同一份步骤清单。
   */
  &__launch {
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: var(--admin-space-2, 16px) 20px;
    margin-bottom: var(--admin-space-2, 16px);
    box-shadow: var(--admin-shadow-soft);
  }

  &__launch-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--admin-space-1, 8px);
    margin: 0;
  }

  &__launch-label {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
  }

  &__launch-num {
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);
  }

  &__launch-gap {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-primary);
  }

  &__launch-unknown {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-warning-text);
  }

  &__launch-refresh {
    margin-left: auto;
  }

  &__launch-steps {
    display: flex;
    flex-wrap: wrap;
    gap: 6px var(--admin-space-2, 16px);
    margin: var(--admin-space-1, 8px) 0 0;
    padding: 0;
    list-style: none;
  }

  &__launch-step {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-primary);
  }

  &__launch-index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--admin-fill-hover);
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    font-variant-numeric: var(--admin-font-nums);
  }

  &__launch-title {
    white-space: nowrap;
  }

  &__launch-state {
    margin-inline-end: 0;
  }

  &__launch-link {
    font-size: var(--admin-font-size-caption);
  }

  &__launch-link-plain {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
  }

  &__band {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--admin-space-2, 16px);
    margin-bottom: var(--admin-space-2, 16px);
  }

  &__cell {
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: var(--admin-space-2, 16px) 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    box-shadow: var(--admin-shadow-soft);
  }

  &__cell-label {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &__cell-num {
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);

    &--warn {
      color: var(--admin-warning-text);
    }
  }

  &__cell-name {
    font-size: var(--admin-font-size-body);
    font-weight: 600;
    line-height: 1.4;
    color: var(--admin-text-primary);
  }

  &__cell-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  /**
   * 入口卡只剩栏目页与站点资料两张。横幅已经变成下面列表的第一行，
   * 不再摆一张点开自己页内另一段的卡。每张只留一句「这里管什么」和一颗动作按钮。
   */
  &__places {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: var(--admin-space-2, 16px);
    margin-bottom: var(--admin-space-2, 16px);
  }

  &__place {
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: var(--admin-space-2, 16px) 20px;
    box-shadow: var(--admin-shadow-soft);
  }

  &__place-head {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__place-name {
    font-size: var(--admin-font-size-body);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__place-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &__rows {
    display: flex;
    flex-direction: column;
    gap: var(--admin-space-1, 8px);
  }

  /**
   * 首页横幅行：与服务/案例同一张列表，但它是首屏版位不是内容类型，
   * 所以给一条淡靛蓝底衬 + 首屏色条，读数和动作排布与栏目行一致。
   */
  &__banner-row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 20px;
    background: linear-gradient(90deg, rgba(99, 102, 241, .06), var(--admin-surface) 32%);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: 14px 20px 14px 24px;
    overflow: hidden;
    box-shadow: var(--admin-shadow-soft);
    animation: wbIn .45s ease both;
    transition: box-shadow .2s ease, transform .2s ease, border-color .2s ease;

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 4px;
      background: var(--row-color, var(--admin-primary));
      transition: width .2s ease;
    }

    &:hover {
      transform: translateY(-2px);
      border-color: var(--row-color, var(--admin-border-soft));
      box-shadow: var(--admin-shadow-hover);

      &::before {
        width: 6px;
      }
    }
  }

  &__row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 20px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--wb-radius);
    padding: 14px 20px 14px 24px;
    overflow: hidden;
    box-shadow: var(--admin-shadow-soft);
    animation: wbIn .45s ease both;
    transition: box-shadow .2s ease, transform .2s ease, border-color .2s ease;

    // 档位色条：整行唯一的强调，hover 时加粗
    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 4px;
      background: var(--row-color, var(--admin-border-soft));
      transition: width .2s ease;
    }

    &:hover {
      transform: translateY(-2px);
      border-color: var(--row-color, var(--admin-border-soft));
      box-shadow: var(--admin-shadow-hover);

      &::before {
        width: 6px;
      }
    }

    &--unknown {
      background: var(--admin-surface-subtle);
    }
  }

  &__main {
    min-width: 0;
  }

  &__head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
  }

  &__badge {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: var(--admin-font-size-dense);
    background: var(--row-color, var(--admin-primary));
  }

  &__name {
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 6px 0 0;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &__dot {
    color: var(--admin-text-muted);
  }

  &__hint {
    margin: 4px 0 0;
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
  }

  &__count {
    text-align: right;
    width: 88px;
    flex: none;

    b {
      font-size: var(--admin-font-size-display);
      font-weight: 700;
      font-variant-numeric: var(--admin-font-nums);
      color: var(--admin-text-primary);
    }

    i {
      font-style: normal;
      font-size: var(--admin-font-size-caption);
      font-weight: 400;
      color: var(--admin-text-muted);
      margin-left: 2px;
    }
  }

  &__acts {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    flex: none;
  }

  &__maintain {
    height: 32px;
    padding: 0 14px;
    border-radius: var(--admin-radius-control);
    background: var(--admin-primary);
    color: #fff;
    font-size: var(--admin-font-size-body);
    display: inline-flex;
    align-items: center;

    &:hover {
      background: var(--admin-primary-2);
      color: #fff;
    }
  }

  &__go {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
  }

  &__open {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-primary);

    &:hover {
      text-decoration: underline;
    }
  }

  &__skeletons {
    display: flex;
    flex-direction: column;
    gap: var(--admin-space-1, 8px);
  }

  &__skeleton {
    height: 84px;
    border-radius: var(--wb-radius);
    background: linear-gradient(90deg, var(--admin-surface-subtle) 25%, var(--admin-border-soft) 37%, var(--admin-surface-subtle) 63%);
    background-size: 400% 100%;
    animation: wbShimmer 1.2s ease-in-out infinite;
  }
}

@keyframes wbIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes wbShimmer {
  from {
    background-position: 100% 50%;
  }
  to {
    background-position: 0 50%;
  }
}

@media (max-width: 1200px) {
  .portal-workbench__row,
  .portal-workbench__banner-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .portal-workbench__acts {
    grid-column: 2;
    grid-row: 1;
  }

  .portal-workbench__count {
    grid-column: 1;
    grid-row: 2;
    text-align: left;
    width: auto;
  }
}

@media (max-width: 768px) {
  .portal-workbench__band,
  .portal-workbench__places {
    grid-template-columns: minmax(0, 1fr);
  }

  .portal-workbench__row,
  .portal-workbench__banner-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .portal-workbench__acts,
  .portal-workbench__count {
    grid-column: 1;
    grid-row: auto;
    justify-content: flex-start;
    text-align: left;
  }
}

@media (prefers-reduced-motion: reduce) {
  .portal-workbench__row,
  .portal-workbench__banner-row,
  .portal-workbench__skeleton {
    animation: none;
  }

  .portal-workbench__row,
  .portal-workbench__banner-row {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}
</style>
