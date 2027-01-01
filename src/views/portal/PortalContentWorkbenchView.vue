<template>
  <div class="portal-workbench">
    <!-- 「这里只维护内容」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
      <template #extra>
        <div class="wb-head-tools">
          <UiPopover v-model:open="scopeOpen" placement="bottom-end" :width="288" aria-label="站点范围与完成度明细">
            <template #trigger>
              <button type="button" class="wb-glass-control" :aria-expanded="scopeOpen">
                <GlobalOutlined />
                <span>{{ siteScopeLabel }}</span>
                <DownOutlined class="wb-glass-control__chev" />
              </button>
            </template>
            <div class="wb-scope-panel">
              <p class="wb-scope-panel__label">站点范围</p>
              <p class="wb-scope-panel__value">{{ siteScopeLabel }}</p>
              <p class="wb-scope-panel__note">站点范围跟随当前客户与「站点清单」里启用的站，切换客户后这一页会按新站点重新读取。</p>
              <div class="wb-scope-panel__divider"></div>
              <p class="wb-scope-panel__label">内容完成度</p>
              <p class="wb-scope-panel__value">{{ readyText }}</p>
              <p class="wb-scope-panel__note">{{ readyNote || '栏目读取后在这一格显示完成度' }}</p>
              <button type="button" class="wb-link-btn" @click="detailSheetOpen = true">查看完成度明细</button>
            </div>
          </UiPopover>
          <button type="button" class="wb-glass-control" @click="detailSheetOpen = true">
            <InfoCircleOutlined />
            <span>检查说明</span>
          </button>
          <a-tooltip placement="left">
            <template #title>
              <p>缺图那一格：几条内容没配图，门户上摆图的位置就是空的。</p>
              <p>栏目本身开不开、叫什么名字、排在第几位，由平台侧决定（拍板 N2/N5），这里改不了，要改走「联系平台」。</p>
              <p>这一页的行与访客导航逐项对齐：访客看得到什么栏目，这里就有什么行，顺序也一样。</p>
            </template>
            <a-button class="portal-workbench__why"><InfoCircleOutlined /><span>口径说明</span></a-button>
          </a-tooltip>
          <a-button @click="router.push({ name: 'workspace-portal-support' })">联系平台</a-button>
        </div>
      </template>
    </PageTitle>

    <!--
      2026-12 导航收口（方案 B 的后续）：横幅不再单占一条菜单，也不再单占一个 tab——
      它就是下面内容概览列表的第一行，与「服务」「客户案例」同一张列表、同一个「去维护」；
      点「去维护」在这一页展开编辑器，不另切一段。
    -->
    <a-alert v-if="loadError" type="error" show-icon class="portal-workbench__error" :message="loadError" />

    <!-- 顶部纯白摘要条：门户状态 / 完成度（环形填一次）/ 最近更新 -->
    <div class="wb-summary">
      <div class="wb-summary__item">
        <span class="wb-summary__label">门户状态</span>
        <b class="wb-summary__value" :class="`is-${portalStatusTone}`">{{ portalStatusText }}</b>
        <span class="wb-summary__note">{{ siteScopeLabel }}</span>
      </div>
      <div class="wb-summary__item wb-summary__item--ring">
        <span class="wb-ring" aria-hidden="true">
          <svg viewBox="0 0 44 44">
            <circle class="wb-ring__track" cx="22" cy="22" r="18" />
            <circle
              class="wb-ring__fill"
              cx="22"
              cy="22"
              r="18"
              pathLength="100"
              :style="{ '--wb-ring-offset': 100 - readyPercent }"
            />
          </svg>
          <span class="wb-ring__text">{{ readyPercentText }}</span>
        </span>
        <div class="wb-summary__stack">
          <span class="wb-summary__label">内容完成度</span>
          <b class="wb-summary__value">{{ readyText }}</b>
          <span class="wb-summary__note">{{ readyNote || '读取栏目后显示这一站纳入了几个栏目' }}</span>
        </div>
      </div>
      <div class="wb-summary__item">
        <span class="wb-summary__label">最近更新</span>
        <b class="wb-summary__value">{{ lastUpdatedText }}</b>
        <span class="wb-summary__note">{{ loading ? '正在重新读取这一站的内容与上线自检' : '按当前站点读取栏目、横幅与上线自检' }}</span>
      </div>
    </div>

    <div class="wb-main">
      <div class="wb-left">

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
        <a-button :loading="loading" :disabled="loading" @click="load">重新读取栏目</a-button>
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
        <div class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-icon"><PictureOutlined /></span>
            <div class="portal-workbench__place-titles">
              <span class="portal-workbench__place-name">首页横幅</span>
              <span class="portal-workbench__place-note">门户首页第一屏的轮播图</span>
            </div>
            <span class="portal-workbench__place-state" :class="`is-${bannerRowClass}`">
              {{ bannerStatusKnown ? (bannerEnabledCount && bannerEnabledCount > 0 ? '展示中' : '未启用') : '读取中' }}
            </span>
          </div>
          <div class="portal-workbench__place-foot">
            <span class="portal-workbench__place-meta">{{ bannerStatusKnown ? `正在展示 ${bannerEnabledCount} 条` : '横幅状态未读到' }}</span>
            <a class="portal-workbench__maintain" @click="openBannerManage">去维护</a>
          </div>
        </div>

        <div v-if="canManageColumns" class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-icon"><AppstoreOutlined /></span>
            <div class="portal-workbench__place-titles">
              <span class="portal-workbench__place-name">栏目页</span>
              <span class="portal-workbench__place-note">访客点进来的栏目页：标题与上下线</span>
            </div>
            <span class="portal-workbench__place-state">页面</span>
          </div>
          <div class="portal-workbench__place-foot">
            <span class="portal-workbench__place-meta">标题、顺序与发布状态</span>
            <a-button size="small" @click="router.push({ name: 'workspace-portal-columns' })">管理栏目页</a-button>
          </div>
        </div>

        <div class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-icon"><AppstoreOutlined /></span>
            <div class="portal-workbench__place-titles">
              <span class="portal-workbench__place-name">展示内容</span>
              <span class="portal-workbench__place-note">首页与服务页上的卖点卡片</span>
            </div>
            <span class="portal-workbench__place-state">资料</span>
          </div>
          <div class="portal-workbench__place-foot">
            <span class="portal-workbench__place-meta">展示条目、图标与排序</span>
            <a class="portal-workbench__maintain" @click="goMaterials('showcase')">去维护</a>
          </div>
        </div>

        <div class="portal-workbench__place">
          <div class="portal-workbench__place-head">
            <span class="portal-workbench__place-icon"><TeamOutlined /></span>
            <div class="portal-workbench__place-titles">
              <span class="portal-workbench__place-name">门店与企业信息</span>
              <span class="portal-workbench__place-note">门店地址、联系方式与法务文本</span>
            </div>
            <span class="portal-workbench__place-state">资料</span>
          </div>
          <div class="portal-workbench__place-foot">
            <span class="portal-workbench__place-meta portal-workbench__place-links">
              <a class="wb-place-link" @click="goMaterials('stores')">门店</a>
              <a class="wb-place-link" @click="goMaterials('company')">企业信息</a>
              <a class="wb-place-link" @click="goMaterials('legal')">法务文本</a>
            </span>
          </div>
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
      <a-button :loading="loading" :disabled="loading" @click="load">重新读取栏目</a-button>
    </section>
      </div>

      <aside class="wb-right">
        <!--
          上线完成度带（Spec-Q §4.4 / Q7）：租户原来要进「门户上线」才能看到「还差什么才能上线」，
          而那一屏对租户只剩读、且后端那几个口是超管专用（进去只拿到一串 403）。
          这一条带用的判定与门户上线那一屏是同一份（useLaunchReadings + launchChecklist），
          两处不许各写一套「读不到算什么」。
        -->
        <UiCard class="portal-workbench__launch wb-readiness-card" data-launch-band padding="md">
          <template #header>
            <div class="wb-card-head">
              <div>
                <h3 class="wb-card-title">上线准备度</h3>
                <p class="wb-card-sub">按门户上线同一份判定，逐项说清还差什么</p>
              </div>
              <a-button
                class="portal-workbench__launch-refresh"
                size="small"
                :loading="launchLoading" :disabled="launchLoading"
                data-launch-refresh
                @click="refreshLaunch"
              >重新读取</a-button>
            </div>
          </template>

          <p class="portal-workbench__launch-head">
            <b class="portal-workbench__launch-num" data-launch-progress>{{ launchProgressText }}</b>
            <span v-if="launchPendingText" class="portal-workbench__launch-gap" data-launch-pending>{{ launchPendingText }}</span>
            <span v-if="launchUnknownText" class="portal-workbench__launch-unknown" data-launch-unknown>{{ launchUnknownText }}</span>
          </p>
          <div class="wb-readiness-bar" aria-hidden="true">
            <i :style="{ width: `${launchReadyPercent}%` }"></i>
          </div>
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

          <template #footer>
            <div class="wb-readiness-foot">
              <span class="wb-readiness-foot__note">这一屏只读；站点级阻塞由平台侧处理</span>
              <a-button v-if="authStore.isSuperAdmin" size="small" @click="goReadiness">去体检</a-button>
            </div>
          </template>
        </UiCard>

        <UiCard class="wb-recent-card" radius="tile" padding="md">
          <template #header>
            <h3 class="wb-card-title">最近更新</h3>
          </template>
          <ul class="wb-recent-list">
            <li><span>上次读取</span><b>{{ lastUpdatedText }}</b></li>
            <li><span>当前站点</span><b>{{ siteScopeLabel }}</b></li>
            <li><span>内容栏目</span><b>{{ rows.length }} 行</b></li>
            <li>
              <span>首页横幅</span>
              <b>{{ bannerStatusKnown ? `${bannerEnabledCount} 条展示中` : '未读到' }}</b>
            </li>
          </ul>
        </UiCard>
      </aside>
    </div>

    <!-- 完成度明细与内容检查口径收进居中玻璃 Sheet，首屏只留一条摘要 -->
    <UiSheet v-model:open="detailSheetOpen" title="完成度明细与检查说明" :width="520">
      <section class="wb-sheet-section">
        <h4 class="wb-sheet-label">内容完成度</h4>
        <div class="wb-sheet-grid">
          <div class="wb-sheet-cell">
            <small>内容齐了的栏目</small>
            <b>{{ readyText }}</b>
            <span>{{ readyNote || '栏目读取后显示这一站纳入了几个栏目' }}</span>
          </div>
          <div class="wb-sheet-cell">
            <small>还差配图的条数</small>
            <b>{{ imageGapText }}</b>
            <span>{{ imageGapNote }}</span>
          </div>
          <div class="wb-sheet-cell">
            <small>最该先补</small>
            <b>{{ urgentName }}</b>
            <span>{{ urgentNote || '这一站没有按条数统计的栏目' }}</span>
          </div>
        </div>
      </section>
      <section class="wb-sheet-section">
        <h4 class="wb-sheet-label">内容检查说明</h4>
        <p class="wb-sheet-text">
          这一页的栏目行与访客导航逐项对齐：访客看得到什么栏目，这里就有什么行，顺序也一样。
          完整度与缺图说明照后端原话显示，不按条数统计的栏目报「—」，不演成 0。
        </p>
        <p class="wb-sheet-text">
          缺图那一格：几条内容没配图，门户上摆图的位置就是空的。
          栏目本身开不开、叫什么名字、排在第几位，由平台侧决定，这里改不了，要改走「联系平台」。
        </p>
      </section>
      <section class="wb-sheet-section">
        <h4 class="wb-sheet-label">站点范围</h4>
        <p class="wb-sheet-text">{{ siteScopeLabel }}：站点范围跟随当前客户与站点清单里启用的站，切换客户后这一页会按新站点重新读取。</p>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import {
  ApartmentOutlined,
  AppstoreOutlined,
  DownOutlined,
  FileTextOutlined,
  GlobalOutlined,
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
import { UiCard, UiPopover, UiSheet } from '../../components/ui'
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
/** 页头站点范围 / Popover 与完成度明细 Sheet 的开合 */
const scopeOpen = ref(false)
const detailSheetOpen = ref(false)
/** 上一次把栏目与上线自检都读完的时间，摘要条与最近更新都念这一份 */
const lastRefreshedAt = ref<Date | null>(null)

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
  lastRefreshedAt.value = new Date()
}

function goMaterials(tab: 'showcase' | 'stores' | 'company' | 'legal') {
  router.push({ name: 'workspace-portal-materials', query: { tab } })
}

function goReadiness() {
  if (!authStore.isSuperAdmin) return
  router.push({ name: 'workspace-portal-readiness' })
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

/** 页头站点范围 Popover 与摘要条读的当前站点：来自上线自检读到的站点，不另取一份 */
const siteScopeLabel = computed(() => {
  const site = launchSite.value
  if (!site) return '当前站点未读到'
  return site.id ? `${site.name}（#${site.id}）` : site.name
})

/** 门户状态直接念站点那一步的后端状态词，不另造「已上线 / 未上线」 */
const portalStatusStep = computed(() => launchSteps.value.find(step => step.key === 'site') ?? null)
const portalStatusText = computed(() => portalStatusStep.value?.stateText || '未取到')
const portalStatusTone = computed(() => portalStatusStep.value?.level || 'unknown')

/** 完成度环形：只按有完整度的行算，没纳入统计的栏目不进分母 */
const readyPercent = computed(() => {
  if (!scoredRows.value.length) return 0
  return Math.round((readyCount.value / scoredRows.value.length) * 100)
})
const readyPercentText = computed(() => (scoredRows.value.length ? `${readyPercent.value}%` : '—'))
const launchReadyPercent = computed(() => {
  const total = launchProgress.value.total
  return total ? Math.round((launchProgress.value.ready / total) * 100) : 0
})

const lastUpdatedText = computed(() => {
  const at = lastRefreshedAt.value
  if (!at) return '尚未读取'
  return at.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
})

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
  --wb-radius-card: var(--ui-radius-card, 16px);
  --wb-radius-tile: var(--ui-radius-tile, 14px);
  --wb-gap: var(--ui-gap, 14px);
  width: 100%;

  &__why {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__error {
    margin-bottom: var(--wb-gap);
  }
}

/* ── 页头工具：玻璃只用于工具控件与浮层触发 ── */
.wb-head-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.wb-glass-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md, 32px);
  padding: 0 12px;
  font-family: inherit;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  line-height: 1;
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
  border: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: var(--ui-radius-pill, 999px);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

  &:hover {
    background: var(--ui-control-bg-hover, #f7f8fb);
  }

  &:active {
    transform: scale(0.97);
  }

  &__chev {
    font-size: 10px;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }
}

.wb-link-btn {
  padding: 0;
  font-family: inherit;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-accent-text, #0062ce);
  background: none;
  border: 0;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.wb-scope-panel {
  padding: 10px 12px 12px;

  &__label {
    margin: 0;
    font-size: var(--ui-font-micro, 11.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }

  &__value {
    margin: 3px 0 0;
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  &__note {
    margin: 4px 0 0;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.5;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__divider {
    height: 1px;
    margin: 10px 0;
    background: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  .wb-link-btn {
    margin-top: 8px;
  }
}

/* ── 顶部纯白摘要条 ── */
.wb-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--wb-gap);
  margin-bottom: var(--wb-gap);
}

.wb-summary__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-card);
  box-shadow: var(--ui-shadow-card);
  animation: wbFade 0.32s ease both;

  &--ring {
    flex-direction: row;
    align-items: center;
    gap: 12px;
  }
}

.wb-summary__stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.wb-summary__label {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.wb-summary__value {
  font-size: var(--ui-font-section-title, 16px);
  font-weight: 600;
  line-height: 1.3;
  color: var(--ui-label, #1d1d1f);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.is-ready {
    color: var(--ui-green-text, #1f7a36);
  }

  &.is-todo {
    color: var(--ui-orange-text, #b76300);
  }

  &.is-blocked {
    color: var(--ui-danger-text, #d70015);
  }

  &.is-unknown {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.wb-summary__note {
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-ring {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex: none;

  svg {
    width: 44px;
    height: 44px;
    transform: rotate(-90deg);
  }

  &__track {
    fill: none;
    stroke: var(--ui-fill, rgba(120, 120, 128, 0.12));
    stroke-width: 4;
  }

  &__fill {
    fill: none;
    stroke: var(--ui-accent, #0071ec);
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 100;
    stroke-dashoffset: var(--wb-ring-offset, 100);
    animation: wbRingFill 0.9s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
  }

  &__text {
    position: absolute;
    font-size: var(--ui-font-micro, 11.5px);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label, #1d1d1f);
  }
}

@keyframes wbRingFill {
  from {
    stroke-dashoffset: 100;
  }
  to {
    stroke-dashoffset: var(--wb-ring-offset, 100);
  }
}

/* ── 主区：左内容位 / 右上线准备度 ── */
.wb-main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: var(--wb-gap);
}

.wb-left {
  min-width: 0;
}

.wb-right {
  display: flex;
  flex-direction: column;
  gap: var(--wb-gap);
  min-width: 0;
}

.wb-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
}

.wb-card-title {
  margin: 0;
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.wb-card-sub {
  margin: 3px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.wb-readiness-bar {
  height: 5px;
  margin: 4px 0 12px;
  overflow: hidden;
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  border-radius: var(--ui-radius-pill, 999px);

  i {
    display: block;
    height: 100%;
    background: var(--ui-accent, #0071ec);
    border-radius: inherit;
    transition: width 0.45s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
    animation: wbFade 0.5s ease both;
  }
}

.wb-readiness-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  &__note {
    font-size: var(--ui-font-micro, 11.5px);
    line-height: 1.45;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }
}

.wb-recent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    font-size: var(--ui-font-caption, 12.5px);
  }

  span {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  b {
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* ── 流程未就绪 / 读失败 空态 ── */
.portal-workbench__no-site,
.portal-workbench__error-state {
  background: var(--ui-surface, #ffffff);
  border: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-card);
  padding: 40px 24px;
  text-align: center;
  box-shadow: var(--ui-shadow-card);
}

.portal-workbench__no-site-title {
  margin: 0 0 8px;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.portal-workbench__no-site-desc {
  max-width: 560px;
  margin: 0 auto 16px;
  font-size: var(--ui-font-body, 13px);
  line-height: 1.65;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.portal-workbench__no-site-note {
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

/* ── 语言校样条 ── */
.portal-workbench__proof {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: 0 0 var(--wb-gap);
  padding: 10px 14px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.portal-workbench__proof-kicker {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.portal-workbench__proof-source {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__proof-lang {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: default;
}

.portal-workbench__proof-count {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-variant-numeric: tabular-nums;

  i {
    font-style: normal;
    margin: 0 2px;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }
}

.portal-workbench__proof-note {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__proof-toggle {
  margin-left: auto;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-accent-text, #0062ce);
  white-space: nowrap;
  cursor: pointer;

  &:hover,
  &--on {
    text-decoration: underline;
  }
}

/* ── 三格完成度读数 ── */
.portal-workbench__band {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--wb-gap);
  margin-bottom: var(--wb-gap);
}

.portal-workbench__cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 13px 15px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.portal-workbench__cell-label {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__cell-num {
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  line-height: var(--ui-font-metric-line, 1.12);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label, #1d1d1f);

  &--warn {
    color: var(--ui-orange-text, #b76300);
  }
}

.portal-workbench__cell-name {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  line-height: 1.4;
  color: var(--ui-label, #1d1d1f);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.portal-workbench__cell-note {
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.45;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

/* ── 内容位：四张纯白卡片，hover 抬起 ── */
.portal-workbench__places {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--wb-gap);
  margin-bottom: var(--wb-gap);
}

.portal-workbench__place {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition:
    transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
    box-shadow var(--ui-dur-fast, 0.16s) ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &:active {
    transform: translateY(0) scale(0.995);
  }
}

.portal-workbench__place-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.portal-workbench__place-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  font-size: 14px;
  color: var(--ui-accent-text, #0062ce);
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border-radius: var(--ui-radius-field, 9px);
}

.portal-workbench__place-titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.portal-workbench__place-name {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.portal-workbench__place-note {
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.45;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.portal-workbench__place-state {
  flex: none;
  padding: 2px 8px;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 500;
  line-height: 1.6;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-pill, 999px);

  &.is-complete {
    color: var(--ui-green-text, #1f7a36);
    background: rgba(31, 122, 54, 0.1);
  }

  &.is-not-list {
    color: var(--ui-orange-text, #b76300);
    background: rgba(183, 99, 0, 0.1);
  }
}

.portal-workbench__place-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
}

.portal-workbench__place-meta {
  min-width: 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.portal-workbench__place-links {
  display: inline-flex;
  gap: 8px;
}

.wb-place-link {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-accent-text, #0062ce);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

/* ── 内容概览列表：第一行首页横幅，其后栏目行 ── */
.portal-workbench__rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.portal-workbench__row,
.portal-workbench__banner-row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 18px;
  padding: 14px 18px 14px 22px;
  overflow: hidden;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-tile);
  box-shadow: var(--ui-shadow-card);
  animation: wbIn 0.4s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
  transition:
    transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)),
    box-shadow var(--ui-dur-fast, 0.16s) ease;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 4px;
    background: var(--wb-tone, var(--ui-hairline, rgba(60, 60, 67, 0.14)));
    transition: width var(--ui-dur-fast, 0.16s) ease;
  }

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);

    &::before {
      width: 6px;
    }
  }
}

.portal-workbench__banner-row {
  --wb-tone: var(--ui-accent, #0071ec);
}

.portal-workbench__row--empty {
  --wb-tone: var(--ui-danger-text, #d70015);
}

.portal-workbench__row--missing-image {
  --wb-tone: var(--ui-orange-text, #b76300);
}

.portal-workbench__row--no-cover {
  --wb-tone: var(--ui-accent, #0071ec);
}

.portal-workbench__row--complete {
  --wb-tone: var(--ui-green-text, #1f7a36);
}

.portal-workbench__row--not-list {
  --wb-tone: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__row--unknown {
  --wb-tone: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  background: var(--ui-surface-subtle, #f7f8fb);
}

.portal-workbench__main {
  min-width: 0;
}

.portal-workbench__head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
}

.portal-workbench__ordinal {
  flex: none;
  min-width: 24px;
  padding-right: 8px;
  font-size: var(--ui-font-micro, 11.5px);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  border-right: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));

  &--banner {
    color: var(--ui-accent-text, #0062ce);
    border-right-color: transparent;
  }
}

.portal-workbench__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-field, 9px);
}

.portal-workbench__name {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.portal-workbench__head :deep(.ant-tag) {
  margin-inline-end: 0;
  padding: 0 7px;
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 19px;
  border-radius: var(--ui-radius-pill, 999px);
}

.portal-workbench__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 6px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__dot {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-workbench__hint {
  margin: 4px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.portal-workbench__count {
  width: 88px;
  flex: none;
  text-align: right;

  b {
    font-size: var(--ui-font-metric, 22px);
    font-weight: var(--ui-font-metric-weight, 650);
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label, #1d1d1f);
  }

  i {
    margin-left: 2px;
    font-style: normal;
    font-size: var(--ui-font-micro, 11.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }
}

.portal-workbench__acts {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex: none;
}

.portal-workbench__maintain {
  display: inline-flex;
  align-items: center;
  height: var(--ui-control-height-sm, 28px);
  padding: 0 12px;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-accent-text, #0062ce);
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border: 0;
  border-radius: var(--ui-radius-btn, 7px);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));

  &:hover {
    background: var(--ui-accent, #0071ec);
    color: #ffffff;
  }

  &:active {
    transform: scale(0.97);
  }
}

.portal-workbench__go {
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  white-space: nowrap;
}

.portal-workbench__open {
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));

  &:hover {
    color: var(--ui-accent-text, #0062ce);
    text-decoration: underline;
  }
}

.portal-workbench__stamps {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding-left: 8px;
}

.portal-workbench__stamp {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 4px;
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 1;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label, #1d1d1f);
  background: transparent;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-sm, 6px);

  &--src {
    color: #ffffff;
    background: var(--ui-label, #1d1d1f);
    border-color: var(--ui-label, #1d1d1f);
  }

  &--ok {
    background: rgba(31, 122, 54, 0.1);
    border-color: var(--ui-green-text, #1f7a36);
  }

  &--stale {
    background: rgba(183, 99, 0, 0.1);
    border-color: var(--ui-orange-text, #b76300);
  }

  &--miss {
    background: rgba(215, 0, 21, 0.08);
    border-color: var(--ui-danger-text, #d70015);
  }
}

.portal-workbench__filter-empty {
  margin: 10px 0 0;
  padding: 16px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-tile);
}

/* ── 骨架 ── */
.portal-workbench__skeletons {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.portal-workbench__skeleton {
  height: 84px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--wb-radius-tile);
  animation: wbPulse 1.4s ease-in-out infinite;
}

/* ── 上线准备度卡（原上线自检带，判定数据原样保留） ── */
.portal-workbench__launch {
  &-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    margin: 0 0 6px;
  }

  &-num {
    font-size: var(--ui-font-metric, 22px);
    font-weight: var(--ui-font-metric-weight, 650);
    line-height: 1.12;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label, #1d1d1f);
  }

  &-gap {
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-orange-text, #b76300);
  }

  &-unknown {
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &-steps {
    display: flex;
    flex-direction: column;
    gap: 9px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &-step {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.45;
    color: var(--ui-label, #1d1d1f);
  }

  &-index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    flex: none;
    font-size: var(--ui-font-micro, 11.5px);
    font-variant-numeric: tabular-nums;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
    border-radius: 50%;
  }

  &-title {
    font-weight: 500;
  }

  &-state {
    margin-inline-end: 0;
    padding: 0 6px;
    font-size: var(--ui-font-micro, 11.5px);
    line-height: 18px;
    border-radius: var(--ui-radius-pill, 999px);
  }

  &-link {
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-accent-text, #0062ce);
  }

  &-link-plain {
    font-size: var(--ui-font-micro, 11.5px);
    line-height: 1.45;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }
}

/* ── 完成度明细 Sheet ── */
.wb-sheet-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wb-sheet-label {
  margin: 0;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.wb-sheet-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.wb-sheet-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);

  small {
    font-size: var(--ui-font-micro, 11.5px);
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  }

  b {
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  span {
    font-size: var(--ui-font-micro, 11.5px);
    line-height: 1.45;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.wb-sheet-text {
  margin: 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.65;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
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

@keyframes wbPulse {
  0%,
  100% {
    opacity: 0.6;
  }
  50% {
    opacity: 1;
  }
}

@media (max-width: 1200px) {
  .wb-main {
    grid-template-columns: minmax(0, 1fr);
  }

  .wb-right {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
}

@media (max-width: 900px) {
  .wb-summary {
    grid-template-columns: minmax(0, 1fr);
  }

  .portal-workbench__band,
  .portal-workbench__places {
    grid-template-columns: minmax(0, 1fr);
  }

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
    width: auto;
    text-align: left;
  }
}

@media (max-width: 768px) {
  .wb-right {
    display: flex;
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

  .portal-workbench__proof-toggle {
    margin-left: 0;
  }

  .wb-sheet-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .portal-workbench__row,
  .portal-workbench__banner-row,
  .portal-workbench__skeleton,
  .wb-summary__item,
  .wb-ring__fill,
  .wb-readiness-bar i {
    animation: none;
  }

  .portal-workbench__row,
  .portal-workbench__banner-row,
  .portal-workbench__place {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}
</style>

