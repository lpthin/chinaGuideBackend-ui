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
              <p>这一页的行与访客导航逐项对齐：访客看得到什么栏目，这里就有什么行，顺序也一样。</p>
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

    <!-- 首次加载摆三行骨架占位，而不是让整页空白转圈：行数跟访客导航走（可能二十几行），跳一下比转圈更难看 -->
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
      <!--
        页头语言校样条（方案 A）：源语言一枚实章，每种已启用语言一枚状态章 + 三档计数。
        计数只用 navRows 里后端给的 localeStatuses（全量行、不过滤），不给就整条说明「还没读到」。
      -->
      <div class="portal-workbench__proof" data-proof-strip>
        <span class="portal-workbench__proof-kicker">校样 · 按访客导航逐页</span>
        <span v-if="proofSource" class="portal-workbench__proof-source">
          <span class="portal-workbench__stamp portal-workbench__stamp--src" :title="`源语言：${proofSource.label}`">{{ proofSource.code }}</span>
          源
        </span>
        <a-tooltip v-for="locale in localeProofs" :key="locale.code" :title="locale.tip">
          <span class="portal-workbench__proof-lang">
            <span class="portal-workbench__stamp" :class="`portal-workbench__stamp--${locale.level}`">{{ locale.code }}</span>
            <span class="portal-workbench__proof-count">
              已译 {{ locale.ok }}<i>·</i>过期 {{ locale.stale }}<i>·</i>缺译 {{ locale.miss }}
            </span>
          </span>
        </a-tooltip>
        <span v-if="!localeProofs.length" class="portal-workbench__proof-note">这一站的页面译文状态还没读到</span>
        <a
          v-if="localeProofs.length"
          class="portal-workbench__proof-toggle"
          :class="{ 'portal-workbench__proof-toggle--on': onlyGap }"
          data-stale-toggle
          @click="onlyGap = !onlyGap"
        >{{ onlyGap ? '看全部栏目' : `只看缺译 / 过期（${gapRowCount}）` }}</a>
      </div>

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
        <div v-if="!onlyGap" class="portal-workbench__banner-row" :class="`portal-workbench__row--${bannerRowClass}`" data-banner-row>
          <div class="portal-workbench__main">
            <p class="portal-workbench__head">
              <span class="portal-workbench__ordinal portal-workbench__ordinal--banner">首屏</span>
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
          v-for="(row, index) in visibleRows"
          :key="row.pageId"
          class="portal-workbench__row"
          :class="[
            `portal-workbench__row--${rowLevelClass(row)}`,
            { 'portal-workbench__row--unknown': !row.completeness }
          ]"
          :style="{ animationDelay: `${Math.min(index, 9) * 0.04}s` }"
        >
          <div class="portal-workbench__main">
            <p class="portal-workbench__head">
              <span class="portal-workbench__ordinal">{{ navOrdinal(row) }}</span>
              <span class="portal-workbench__badge"><component :is="entryIcon(row)" /></span>
              <span class="portal-workbench__name">{{ row.title }}</span>
              <a-tag v-if="row.completeness" :color="completenessColor(row)">{{ completenessLabel(row) }}</a-tag>
              <!-- 行级语言印章：只画后端真给了状态的页；后端这版没带状态时整排不出现，不拿占位章撑门面 -->
              <span v-if="rowStamps(row).length" class="portal-workbench__stamps">
                <a-tooltip v-for="stamp in rowStamps(row)" :key="stamp.locale" :title="stamp.tip">
                  <span class="portal-workbench__stamp" :class="`portal-workbench__stamp--${stamp.level}`">{{ stamp.code }}</span>
                </a-tooltip>
              </span>
            </p>
            <p class="portal-workbench__meta">
              <span>{{ row.publicPath }}</span>
              <span class="portal-workbench__dot">·</span>
              <span>导航第 {{ row.navSort }} 位</span>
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
      <p v-if="onlyGap && !visibleRows.length" class="portal-workbench__filter-empty" data-stale-empty>
        这一站的栏目译文都齐了，没有缺译或过期的行。点上面的「看全部栏目」回到全量。
      </p>
    </template>

    <!-- 「联系平台」只在页头摆一次：这一屏再摆一个同名按钮，等于让人确认两遍点的是不是同一个地方 -->
    <a-empty v-else-if="!loadError" description="访客导航里还没有栏目，可在页头的「联系平台」提工单">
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
  AppstoreOutlined,
  FileTextOutlined,
  IdcardOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  TeamOutlined,
} from '@ant-design/icons-vue'
import { portalSectionsApi, type SectionNavRow } from '../../api/portalSections'
import { bannerApi } from '../../api/portal'
import { useAuthStore } from '../../stores/auth'
import { collectMenuLeaves, findLeaf } from '../../navigation/workspaceMenu'
import PageTitle from '../../components/PageTitle.vue'
import { langCode, langName, stampLevel, stampTip, type StampLevel } from '../../utils/localeStamps'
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
 * 1. 行集合与访客导航逐项对齐（2026-12 口径收口）：一行 = `/api/portal/public/nav` 里的一个栏目，
 *    标题、顺序、显隐都由后端同一份查询决定，前端不拿栏目词表自己排一遍；
 * 2. 整页没有任何开关、发布、搭建入口（N1/N2），要改栏目只能走「联系平台」；
 * 3. 「没读到」和「没有」是两件事——不按条数统计的行不进概览带的分母、不演成 0（I-8 点名的假绿）。
 */

const router = useRouter()
const authStore = useAuthStore()

/** 页面管理那一码：栏目页入口卡与自定义页的「去维护」都按它守卫，没有的人不摆链接免得点进去 403 */
const PAGE_MANAGE_PERMISSION = 'portal:page:manage'

const rows = ref<SectionNavRow[]>([])
const loading = ref(false)
const loadError = ref('')
/** 流程未就绪（还没有租户可见的站点）：是「缺一步」，不是「读挂了」，单独给一档空态 */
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

/** 栏目页那一页的读码；没有它的人不摆这张卡，自定义页那一行的「去维护」也按它守卫，免得点进去 403 */
const canManageColumns = computed(() => authStore.hasPermission(PAGE_MANAGE_PERMISSION))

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

const bannerRowClass = computed(() => {
  if (!bannerStatusKnown.value) return 'unknown'
  return (bannerEnabledCount.value ?? 0) > 0 ? 'complete' : 'not-list'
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
 * 页头那条「重新读取」同时照顾三组读数：先把站点读回来，再按读到的站点读栏目行与横幅。
 * 只刷上线自检的话，换站点或刚建站后这一页会停在旧站点的行与条数上。
 */
async function refreshLaunch() {
  await reloadLaunch()
  await Promise.all([load(), loadBannerStatus()])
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
  case: 'workspace-operation-cases',
  job: 'workspace-portal-jobs',
  // 企业信息已并进「站点资料」的企业信息 tab（2026-12 收口），不再指向单列的旧页
  company: 'workspace-portal-materials',
  // 自定义页没有列表数据，维护的是页面本身（与「页面搭建」同一页）
  page: 'workspace-portal-pages'
}

/** 「去维护」旁边那句去向，读的是左侧菜单自己那份名字（同一字符串，不再抄第二份） */
const menuLeaves = collectMenuLeaves(router.options.routes)

/** contentEntry → 行首图标。按内容类型给形，与中文无关，后端加一档时这里只多一个陌生 key（落到默认形） */
const ENTRY_ICONS: Record<string, Component> = {
  article: FileTextOutlined,
  case: PictureOutlined,
  job: IdcardOutlined,
  company: TeamOutlined,
  page: AppstoreOutlined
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

/**
 * 行左边的细线：档位代码 → 类名后缀，具体颜色写在样式的语义槽里，这里不落色值。
 * 只用来上色，不承载文案；陌生档落到 unknown，与「不按条数统计」同一档灰线。
 */
const ROW_LEVEL_CLASS: Record<string, string> = {
  empty: 'empty',
  missingImage: 'missing-image',
  noCoverSlot: 'no-cover',
  complete: 'complete',
  notList: 'not-list'
}

function levelOf(row: SectionNavRow): string {
  return row.completeness?.level ?? ''
}

function urgencyOf(row: SectionNavRow): number {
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
    // 行集与访客导航同源，也必须按同一个站点取：前端不拿栏目词表自己排「有几行、叫什么」，
    // 否则就会出现「工作台六行、访客导航二十几行」这种两张脸
    rows.value = await portalSectionsApi.navRows(launchSite.value?.id)
  } catch (error: any) {
    const message = error?.message || '栏目读取失败'
    if (isNoSiteMessage(String(message))) siteNotReady.value = true
    else loadError.value = message
  } finally {
    loading.value = false
  }
}

/** 只有后端给了完整度的行才进概览带的账；自定义页没有列表数据，是「不适用」不是「没回来」 */
const scoredRows = computed(() => rows.value.filter(row => row.completeness))
const unscoredRows = computed(() => rows.value.length - scoredRows.value.length)

const readyCount = computed(() =>
  scoredRows.value.filter(row => levelOf(row) === 'complete').length
)

const readyText = computed(() =>
  scoredRows.value.length ? `${readyCount.value} / ${scoredRows.value.length}` : '—'
)

const readyNote = computed(() => {
  if (!rows.value.length) return ''
  if (!scoredRows.value.length) return '这一站没有按条数统计的栏目'
  return unscoredRows.value > 0
    ? `另有 ${unscoredRows.value} 页不按条数统计`
    : `这一站纳入了 ${scoredRows.value.length} 个栏目`
})

/** 只有后端真给了 `missingImageCount` 的行才求和：null 是「这一类内容没有图位」，不是 0 */
const imageGapTotal = computed<number | null>(() => {
  const judged = scoredRows.value.filter(row => row.completeness!.missingImageCount !== null)
  if (!judged.length) return null
  return judged.reduce((sum, row) => sum + (row.completeness!.missingImageCount || 0), 0)
})

const imageGapText = computed(() => (imageGapTotal.value === null ? '—' : String(imageGapTotal.value)))

const imageGapNote = computed(() => {
  if (imageGapTotal.value === null) return '这一站的内容里没有判缺图的栏目'
  if (imageGapTotal.value === 0) return '没有内容缺配图'
  return unscoredRows.value > 0
    ? `不按条数统计的 ${unscoredRows.value} 页没算进来`
    : '门户上摆图的位置还空着'
})

/**
 * 「最该先补」单独算：列表按访客导航顺序排（行与导航逐项对齐），
 * 不能像以前那样把「按紧急度排完的第一行」也当成导航顺序。
 */
const urgentRow = computed(() => {
  if (!scoredRows.value.length) return null
  return [...scoredRows.value].sort((a, b) => urgencyOf(a) - urgencyOf(b) || a.navSort - b.navSort)[0]
})

const urgentName = computed(() => urgentRow.value?.title ?? '—')

const urgentNote = computed(() => {
  if (!urgentRow.value) return '这一站没有按条数统计的栏目'
  return urgentRow.value.completeness?.hint || ''
})

function rowLevelClass(row: SectionNavRow): string {
  return ROW_LEVEL_CLASS[levelOf(row)] || 'unknown'
}

/** 行号取访客导航位次（后端 navSort）；两位补零只为对齐观感，不改顺序、不补造位次 */
function navOrdinal(row: SectionNavRow): string {
  return String(row.navSort).padStart(2, '0')
}

/** 行级印章：只画后端真给了 localeStatuses 的行；没有状态的行整排不出现 */
function rowStamps(row: SectionNavRow) {
  const statuses = row.localeStatuses ?? {}
  return Object.keys(statuses).map(locale => {
    const level = stampLevel(statuses[locale])
    return { locale, code: langCode(locale), level, tip: stampTip(locale, level) }
  })
}

/** 只看缺译 / 过期：一行里任一语言不是「已译」就算缺口；后端没给状态的行不算缺口 */
const onlyGap = ref(false)

const gapRowCount = computed(() =>
  rows.value.filter(row => rowStamps(row).some(stamp => stamp.level !== 'ok')).length
)

const visibleRows = computed(() =>
  onlyGap.value ? rows.value.filter(row => rowStamps(row).some(stamp => stamp.level !== 'ok')) : rows.value
)

/** 页头校样条的源语言取自行数据本身（后端 navRows 给的 sourceLocale），不另猜一个 */
const proofSource = computed(() => {
  const locale = rows.value.find(row => row.sourceLocale)?.sourceLocale
  return locale ? { code: langCode(locale), label: langName(locale) } : null
})

/**
 * 每种已启用语言的三档计数：分母是 navRows 全量行（过滤只影响下面的列表，不改这里的账）。
 * 一个语言都没有状态（后端这版没带）时返回空数组，页头改说「还没读到」。
 */
const localeProofs = computed(() => {
  const locales = new Set<string>()
  for (const row of rows.value) {
    for (const locale of Object.keys(row.localeStatuses ?? {})) locales.add(locale)
  }
  const total = rows.value.length
  return [...locales].sort().map(locale => {
    let ok = 0
    let stale = 0
    let miss = 0
    for (const row of rows.value) {
      const level = stampLevel((row.localeStatuses ?? {})[locale])
      if (level === 'ok') ok += 1
      else if (level === 'stale') stale += 1
      else miss += 1
    }
    const worst: StampLevel = miss > 0 ? 'miss' : stale > 0 ? 'stale' : 'ok'
    return {
      code: langCode(locale),
      ok,
      stale,
      miss,
      level: worst,
      tip: `${langName(locale)}：${total} 个栏目里 ${ok} 页已译、${stale} 页过期、${miss} 页缺译`
    }
  })
})

function entryIcon(row: SectionNavRow) {
  return ENTRY_ICONS[row.contentEntry] ?? ApartmentOutlined
}

function countText(row: SectionNavRow): string {
  // null 是「这一行没有列表」（企业信息页、自定义页），报 0 会被读成内容丢了
  return row.contentCount === null ? '—' : String(row.contentCount)
}

function showUnit(row: SectionNavRow): boolean {
  return row.contentCount !== null
}

function completenessColor(row: SectionNavRow): string {
  return COMPLETENESS_COLORS[levelOf(row)] || 'default'
}

function completenessLabel(row: SectionNavRow): string {
  return row.completeness?.label ?? ''
}

/** 「这一页不按条数统计」与「统计说这一栏空着」是两件事；自定义页没有完整度，要说不判的理由 */
function hintText(row: SectionNavRow): string {
  return row.completeness?.hint ?? '这一页不按内容条数统计（自定义页）'
}

function maintainRoute(row: SectionNavRow): string | undefined {
  const name = MAINTAIN_ROUTES[row.contentEntry]
  // 「页面搭建」挂 portal:page:manage：没有那一码的人点进去必 403，所以不摆这颗链接
  if (name === 'workspace-portal-pages' && !canManageColumns.value) return undefined
  return name
}

/** 那句去向用的是菜单自己那份标签：改菜单名时这里跟着变，不会两处不一致 */
function maintainLabel(row: SectionNavRow): string {
  const name = maintainRoute(row)
  if (!name) return ''
  return findLeaf(name, menuLeaves)?.label ?? ''
}

function goMaintain(row: SectionNavRow) {
  const name = maintainRoute(row)
  if (!name) return
  if (name === 'workspace-portal-materials') {
    router.push({ name, query: { tab: 'company' } })
  } else if (name === 'workspace-articles' && row.pageKind === 'column') {
    // 指南栏目页那一行维护的是「这个栏目下的文章」：跳文章列表并预置栏目筛选与查看语言
    const query: Record<string, string> = { columnPageId: String(row.pageId) }
    const workbenchLocale = rows.value.find(item => item.sourceLocale)?.sourceLocale
    if (workbenchLocale) {
      query.locale = workbenchLocale
      if (launchSite.value?.id) query.site = String(launchSite.value.id)
    }
    router.push({ name, query })
  } else {
    router.push({ name })
  }
}

function previewHref(row: SectionNavRow): string {
  const url = row.previewUrl || row.publicPath
  return url.startsWith('http') ? url : `${window.location.origin}${url}`
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.portal-content.intro']
  robot.announce(
    { key: 'page.portal-content.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  // 先读站点、再按同一个站点读行与横幅：行集要和访客导航逐项对齐，站点不能各取各的。
  // 三条读数仍各读各的口：上线自检挂了不影响栏目行，栏目读失败也不影响这一条带与横幅行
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
    background: var(--admin-surface);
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
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-dense);
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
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
    color: var(--admin-surface);
    font-size: var(--admin-font-size-body);
    display: inline-flex;
    align-items: center;

    &:hover {
      background: var(--admin-primary-2);
      color: var(--admin-surface);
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
    background: var(--admin-surface-subtle);
    animation: wbPulse 1.4s ease-in-out infinite;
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

/* 编辑台这一版不再扫光（扫光靠渐变），骨架只留一口气的明暗呼吸 */
@keyframes wbPulse {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

@keyframes wbFade {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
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

/**
 * ===== 方案 A · 编辑台视觉层（2026-12）=====
 *
 * 这一版要的是「一张校样纸」而不是四张浮起的卡：层级交给字号与细线，
 * 不靠阴影、圆角、渐变。暖纸底不在这里写死——换肤到宣纸（html[data-admin-skin='xuan']）时，
 * page-bg / surface / border 三档令牌自己就是暖色；其余肤质下这一页也照样成立。
 * 本层排在上面结构层之后，只覆盖形状与字面，不动栅格与断点。
 */
.portal-workbench {
  /* 页头大标题走衬线：这是内容页的「刊头」，不是全站标题换字体 */
  :deep(.page-title__text) {
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-display-lg);
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  /**
   * 上线自检：从一张白卡改成页眉下方的一条批注——
   * 上下各一条细线，标签回到衬线小字，步骤序号改成空心圈。
   */
  &__launch {
    background: transparent;
    border: 0;
    border-top: 1px solid var(--admin-border-soft);
    border-bottom: 1px solid var(--admin-border-soft);
    border-radius: 0;
    box-shadow: none;
    padding: 12px 0 14px;
    margin-bottom: var(--admin-space-2, 16px);
  }

  &__launch-label {
    font-family: var(--admin-font-serif);
    letter-spacing: 0.12em;
    color: var(--admin-text-secondary);
  }

  &__launch-num {
    font-family: var(--admin-font-serif);
    font-weight: 600;
  }

  &__launch-index {
    border: 1px solid var(--admin-border-soft);
    border-radius: 50%;
    background: transparent;
    color: var(--admin-text-muted);
  }

  &__launch-state {
    margin-inline-end: 0;
    padding: 0 6px;
    font-size: var(--admin-font-size-caption);
    line-height: 18px;
    border-radius: 2px;
  }

  /**
   * 语言校样条：源语言一枚实章，每种已启用语言一枚状态章 + 三档计数。
   * 计数来自 navRows 的 localeStatuses（全量行）；没读到就只留一句说明，不摆空章。
   */
  &__proof {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin: var(--admin-space-1, 8px) 0 var(--admin-space-2, 16px);
    padding: 10px 0 12px;
    border-top: 1px solid var(--admin-border-soft);
    border-bottom: 1px solid var(--admin-border-soft);
  }

  &__proof-kicker {
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-dense);
    letter-spacing: 0.12em;
    color: var(--admin-text-secondary);
  }

  &__proof-source {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &__proof-lang {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: default;
  }

  &__proof-count {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    font-variant-numeric: var(--admin-font-nums);

    i {
      font-style: normal;
      margin: 0 2px;
      color: var(--admin-text-muted);
    }
  }

  &__proof-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  /**
   * 「只看缺译 / 过期」不做成开关（测试与这一页的口径都不允许 checkbox/switch），
   * 就是一条带下划线的批注链接；打开时下划线换成主色，字数换成「看全部栏目」。
   */
  &__proof-toggle {
    margin-left: auto;
    padding-bottom: 1px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
    border-bottom: 1px solid var(--admin-border-soft);
    white-space: nowrap;
    cursor: pointer;

    &:hover {
      color: var(--admin-primary);
      border-bottom-color: var(--admin-primary);
    }

    &--on {
      color: var(--admin-primary);
      border-bottom-color: var(--admin-primary);
    }
  }

  /**
   * 三格读数：三张白卡并成一条账簿横栏——只留竖细线分栏，首格顶到左边线。
   */
  &__band {
    gap: 0;
    margin-bottom: var(--admin-space-2, 16px);
    border-top: 1px solid var(--admin-text-primary);
    border-bottom: 1px solid var(--admin-border-soft);
  }

  &__cell {
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    padding: 14px 20px;
    border-right: 1px solid var(--admin-border-soft);

    &:first-child {
      padding-left: 0;
    }

    &:last-child {
      border-right: 0;
    }
  }

  &__cell-label {
    font-size: var(--admin-font-size-caption);
    letter-spacing: 0.08em;
    color: var(--admin-text-muted);
  }

  &__cell-num {
    font-family: var(--admin-font-serif);
    font-weight: 600;
    font-size: var(--admin-font-size-display-lg);
    line-height: 1.15;
  }

  &__cell-name {
    font-family: var(--admin-font-serif);
    font-weight: 600;
  }

  /**
   * 两个入口从两张卡改成一行索引：左名右注，动作按钮压成细框，整行只留一条底线。
   */
  &__places {
    gap: 0;
    margin-bottom: var(--admin-space-2, 16px);
    border-bottom: 1px solid var(--admin-border-soft);
  }

  &__place {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    padding: 10px 0;

    &:not(:last-child) {
      padding-right: 20px;
      border-right: 1px solid var(--admin-border-soft);
    }
  }

  &__place-head {
    gap: 2px;
  }

  &__place-name {
    font-family: var(--admin-font-serif);
    font-weight: 600;
  }

  /**
   * 行集：卡片改成账簿行。每行一条底线，档位只由左侧 2px 色条说明；
   * hover 不再浮起，只把纸面压深一格——在纸上是「手指按下」，不是「卡片飞起」。
   */
  &__rows {
    gap: 0;
    border-top: 1px solid var(--admin-border-soft);
  }

  &__row,
  &__banner-row {
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    padding: 16px 8px 16px 18px;
    border-bottom: 1px solid var(--admin-border-soft);
    animation: wbFade 0.3s ease both;
    transition: background-color 0.18s ease;

    &::before {
      width: 2px;
      background: var(--wb-tone, var(--admin-border-soft));
    }

    &:hover {
      transform: none;
      border-color: var(--admin-border-soft);
      box-shadow: none;
      background: var(--admin-fill-hover);

      &::before {
        width: 3px;
      }
    }
  }

  /* 横幅行是列表第一行，但它是首屏版位：底色比栏目行深一格，色条固定主色 */
  &__banner-row {
    --wb-tone: var(--admin-primary);
    background: var(--admin-surface-subtle);

    &:hover {
      background: var(--admin-fill-hover);
    }
  }

  /* 档位 → 左侧色条。都走语义槽，不新增色值；色条只负责「先看哪一行」，不是状态灯 */
  &__row--empty {
    --wb-tone: var(--admin-danger-text);
  }

  &__row--missing-image {
    --wb-tone: var(--admin-warning-text);
  }

  &__row--no-cover {
    --wb-tone: var(--admin-burn-text);
  }

  &__row--complete {
    --wb-tone: var(--admin-success-text);
  }

  &__row--not-list {
    --wb-tone: var(--admin-text-muted);
  }

  &__row--unknown {
    --wb-tone: var(--admin-border-soft);
    background: var(--admin-surface-subtle);
  }

  /* 行首序号与横幅的「首屏」章：数字用等宽，右侧一条短竖线把序号与正文分开 */
  &__ordinal {
    flex: none;
    min-width: 24px;
    padding-right: 8px;
    font-family: var(--admin-font-nums);
    font-size: var(--admin-font-size-caption);
    letter-spacing: 0.06em;
    color: var(--admin-text-muted);
    border-right: 1px solid var(--admin-border-soft);

    &--banner {
      font-family: var(--admin-font-serif);
      color: var(--admin-text-secondary);
      border-right-color: transparent;
    }
  }

  &__badge {
    width: 26px;
    height: 26px;
    border-radius: 2px;
    background: transparent;
    border: 1px solid var(--admin-border-soft);
    color: var(--admin-text-secondary);
  }

  &__name {
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  /* 行里的状态标签压成小方章：形状同印章，颜色仍由 a-tag 的语义色负责 */
  &__head :deep(.ant-tag) {
    margin-inline-end: 0;
    padding: 0 6px;
    font-size: var(--admin-font-size-caption);
    line-height: 18px;
    border-radius: 2px;
  }

  /**
   * 语言印章：一枚 22×20 的小方章，字母是语言码，边框与底色说明状态。
   * 不把文字也染成琥珀/绿——12px 的彩字在浅底上读不清，状态交给边框与浅底承担。
   */
  &__stamps {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding-left: 8px;
  }

  &__stamp {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 20px;
    padding: 0 4px;
    font-size: var(--admin-font-size-caption);
    line-height: 1;
    letter-spacing: 0.08em;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);
    background: transparent;
    border: 1px solid var(--admin-border-soft);
    border-radius: 2px;

    &--src {
      color: var(--admin-surface);
      background: var(--admin-text-primary);
      border-color: var(--admin-text-primary);
    }

    &--ok {
      background: var(--admin-success-bg);
      border-color: var(--admin-success-text);
    }

    &--stale {
      background: var(--admin-wait-bg);
      border-color: var(--admin-warning-text);
    }

    &--miss {
      background: var(--admin-fail-bg);
      border-color: var(--admin-danger-text);
    }
  }

  &__count {
    width: 92px;

    b {
      font-family: var(--admin-font-serif);
      font-weight: 600;
      font-size: var(--admin-font-size-display-lg);
    }
  }

  /**
   * 动作：主动作从实心蓝按钮降为细框（在账本行里，它是唯一还带框的东西），
   * 「打开访客页」退回一条会变色的下划批注。
   */
  &__maintain {
    height: 28px;
    padding: 0 10px;
    border-radius: 2px;
    background: transparent;
    border: 1px solid var(--admin-primary-line);
    color: var(--admin-primary);
    font-size: var(--admin-font-size-dense);
    cursor: pointer;

    &:hover {
      background: var(--admin-primary-soft);
      color: var(--admin-primary);
    }
  }

  &__open {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
    border-bottom: 1px solid transparent;

    &:hover {
      color: var(--admin-primary);
      border-bottom-color: var(--admin-primary);
      text-decoration: none;
    }
  }

  /* 过滤后一行不剩：这里不是空白，是一句「都齐了」的回话 */
  &__filter-empty {
    margin: 0;
    padding: 18px 0;
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
    border-bottom: 1px solid var(--admin-border-soft);
  }

  &__no-site,
  &__error-state {
    border-radius: 2px;
    box-shadow: none;
  }

  &__skeleton {
    border-radius: 2px;
  }
}

@media (max-width: 768px) {
  /* 三格读数在窄屏改成三行，竖线换成横线；入口索引同样叠成一列 */
  .portal-workbench__cell,
  .portal-workbench__place {
    padding: 12px 0;
    border-right: 0;
    border-bottom: 1px solid var(--admin-border-soft);

    &:last-child {
      border-bottom: 0;
    }
  }

  .portal-workbench__place:not(:last-child) {
    padding-right: 0;
    border-right: 0;
  }

  .portal-workbench__proof-toggle {
    margin-left: 0;
  }

  .portal-workbench__row,
  .portal-workbench__banner-row {
    padding: 14px 4px 14px 14px;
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
