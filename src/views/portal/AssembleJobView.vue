<template>
  <div class="assemble-job-page">
    <!-- 标题只认路由 meta.title 那一份（Spec-M UIB-3）：这一页从前一进来只有三块编号卡，没有人知道自己站在哪 -->
    <!-- 「哪一步花钱、哪一步亲手点」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle class="assemble-job-page__title" />
    <!-- PLAT-01/Q8：组装开关默认关。未启用时先把「能建任务/看预估、但确认也不调模型 + 怎么开」摆在页头，
         不等到人勾完确认点下去才从报错里读到 -->
    <a-alert
      v-if="capability?.enableHint"
      class="assemble-job-page__capability"
      type="info"
      show-icon
      :message="capability.enableHint"
    />
    <!-- 「整站组装跑两步模型、没有一键上线」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
         首访说一句，全文留在页头问号里。 -->

    <!-- 玻璃工具栏（Spec v1.1 §14）：搜索 + 状态分段 + 右上唯一蓝色主操作「新建组装任务」 -->
    <div class="assemble-job-page__toolbar">
      <div class="assemble-toolbar__row">
        <a-input-search
          v-model:value="keyword"
          class="toolbar-search"
          placeholder="搜索任务编号 / 骨架 / 站点 / 结果"
          allow-clear
        />
        <UiSegmented
          :model-value="statusFilter"
          :options="statusFilterOptions"
          size="md"
          aria-label="任务状态"
          @update:model-value="onStatusFilterChange"
        />
        <span class="toolbar-spacer"></span>
        <a-button class="toolbar-btn" :loading="loadingBase" :disabled="loadingBase" @click="loadBaseData">
          刷新站点与骨架
        </a-button>
        <a-button type="primary" class="create-primary" :disabled="!canCreate" :loading="creating" @click="submitCreate">
          新建组装任务
        </a-button>
      </div>
    </div>

    <!-- ---------------- 第 1 步：建任务（不花钱） ---------------- -->
    <UiCard class="assemble-job-page__panel" padding="md">
      <template #header>
        <div class="panel-head">
          <h3 class="panel-head__title">1 建一个组装任务（只存快照，不调模型）</h3>
        </div>
      </template>
      <div class="assemble-job-page__create">
        <a-form-item label="站点" class="create-field">
          <a-select
            v-model:value="siteId"
            class="create-select create-select--site"
            :options="siteOptions"
            placeholder="选一个要组装的站点"
            @change="onSiteChange"
          />
        </a-form-item>
        <a-form-item label="按哪套骨架" class="create-field">
          <a-select
            v-model:value="createForm.skeletonKey"
            class="create-select create-select--set"
            :options="publishedSkeletonOptions"
            placeholder="只列已发布的骨架"
          />
        </a-form-item>
        <a-form-item label="参考站（可留空）" class="create-field">
          <a-select
            v-model:value="createForm.referenceSiteId"
            class="create-select create-select--reference"
            allow-clear
            :options="referenceOptions"
            placeholder="不用参考站"
          />
        </a-form-item>
      </div>
      <p v-if="referencesError" class="assemble-job-page__muted">{{ referencesError }}</p>
      <p v-if="preselectedSiteNotice" class="assemble-job-page__muted">{{ preselectedSiteNotice }}</p>
      <p class="assemble-job-page__muted">
        建任务只是把「当时的站点画像 + 骨架页面清单」拍成快照存下来，一次模型都不调；花钱的是下面第 3 步。
      </p>
      <!-- 批 2 UI 收敛：口径那半句折进 FoldNote（原话一字未动，靠 v-show 保挂载） -->
      <FoldNote summary="为什么有的骨架不在下拉里">
        <p class="assemble-job-page__muted">
          没发布的骨架不进下拉——最终裁判是后端的 requirePublished，这里只是不把注定失败的选项摆出来。
        </p>
      </FoldNote>
      <p v-if="sitesError" class="assemble-job-page__error">{{ sitesError }}</p>
      <p v-else-if="!loadingBase && !sites.length" class="assemble-job-page__error">
        一个站点都取不到：这个账号名下没有站点，先去「平台管理 → 站点与客户 → 站点清单」建一个。
      </p>
      <p v-if="skeletonsError" class="assemble-job-page__error">{{ skeletonsError }}</p>
      <p v-else-if="!loadingBase && sites.length && !publishedSkeletonOptions.length" class="assemble-job-page__error">
        骨架库里现在没有可组装的骨架——整站组装必须按一套骨架来，先去骨架库确认它的状态。
      </p>
    </UiCard>

    <!-- ---------------- 第 2 步：这个站点的任务历史（一行一卡） ---------------- -->
    <UiCard class="assemble-job-page__panel" padding="md">
      <template #header>
        <div class="panel-head">
          <h3 class="panel-head__title">2 本站的组装任务</h3>
          <span class="panel-head__meta">共 {{ jobs.length }} 条</span>
        </div>
      </template>
      <DataTable
        class="assemble-job-page__jobs-table"
        :data-source="visibleJobs"
        :columns="jobColumns"
        :loading="loadingJobs"
        :error="jobsError"
        :retry="loadJobs"
        :pagination="false"
        row-key="id"
        size="small"
        :scroll="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'card'">
            <article
              class="job-row"
              :class="{ 'is-active': selectedJobId === record.id }"
              tabindex="0"
              @click="openJobDrawer(record.id)"
              @keydown.enter.prevent="openJobDrawer(record.id)"
            >
              <div class="job-row__main">
                <div class="job-row__line">
                  <span class="job-row__id">#{{ record.id }}</span>
                  <span class="job-row__site">{{ siteNameOf(record.siteId) }}</span>
                  <span class="job-row__template">{{ skeletonNameOf(record.skeletonKey) }}</span>
                  <span class="job-row__key">{{ record.skeletonKey }} · v{{ record.skeletonVersion ?? '?' }}</span>
                </div>
                <div
                  class="job-progress"
                  :class="`is-${statusGroupOf(record.status)}`"
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuenow="statusProgress(record.status)"
                  :aria-valuetext="statusText(record.status)"
                  :title="`阶段进度按状态估算：${statusText(record.status)}`"
                >
                  <span class="job-progress__track">
                    <i class="job-progress__bar" :style="{ width: `${statusProgress(record.status)}%` }"></i>
                  </span>
                  <span class="job-progress__text">{{ statusProgress(record.status) }}%</span>
                </div>
                <div class="job-row__meta">
                  <span>预估 {{ record.estimatedTokens ?? '—' }}</span>
                  <span>实耗 {{ tokensUsedOf(record) }}</span>
                  <span>创建人 {{ record.createdBy || '—' }}</span>
                  <span>{{ formatDateTime(record.createdAt) }}</span>
                </div>
                <a-tooltip v-if="record.errorMessage" :title="record.errorMessage">
                  <span class="job-row__error">{{ record.errorMessage }}</span>
                </a-tooltip>
              </div>
              <div class="job-row__side">
                <a-tag :color="statusColor(record.status)">{{ statusText(record.status) }}</a-tag>
                <a-button size="small" type="link" @click.stop="openJobDrawer(record.id)">看产出与操作</a-button>
              </div>
            </article>
          </template>
        </template>
        <template #emptyText>
          <!-- 读失败时不说「还没有任务」：那是把一次 403 说成「这站干净」，是骗人的空状态 -->
          <a-empty v-if="!jobsError" :description="jobsEmptyText" />
        </template>
      </DataTable>
    </UiCard>

    <!-- ---------------- 第 3 步：出价 → 确认 → 逐页草稿 ---------------- -->
    <UiCard v-if="job" class="assemble-job-page__panel" padding="md">
      <template #header>
        <div class="panel-head">
          <h3 class="panel-head__title">3 任务 #{{ job.id }}：出价、组装、逐页应用</h3>
          <span class="panel-head__meta">{{ siteNameOf(job.siteId) }} · {{ skeletonNameOf(job.skeletonKey) }}</span>
        </div>
      </template>
      <a-spin :spinning="detailLoading">
        <a-descriptions :column="3" size="small" bordered>
          <a-descriptions-item label="状态">
            <a-tag :color="statusColor(job.status)">{{ statusText(job.status) }}</a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="骨架">{{ job.skeletonKey }} v{{ job.skeletonVersion ?? '?' }}</a-descriptions-item>
          <a-descriptions-item label="参考站">{{ referenceText(job.referenceSiteId) }}</a-descriptions-item>
          <a-descriptions-item label="预估 Token">{{ job.estimatedTokens ?? '—' }}</a-descriptions-item>
          <a-descriptions-item label="实耗 Token">{{ tokensUsedOf(job) }}</a-descriptions-item>
          <a-descriptions-item label="创建人">{{ job.createdBy || '—' }}</a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ formatDateTime(job.createdAt) }}</a-descriptions-item>
          <a-descriptions-item v-if="job.errorMessage" label="最近一次结果" :span="3">
            <span class="assemble-job-page__error">{{ job.errorMessage }}</span>
          </a-descriptions-item>
        </a-descriptions>

        <a-space wrap class="assemble-job-page__actions">
          <a-button :disabled="!canEstimate" :loading="estimating" @click="runEstimate">先估算消耗</a-button>
          <a-checkbox
            v-model:checked="confirmChecked"
            class="assemble-job-page__confirm"
            :disabled="!canConfirm"
          >
            我已看过这次预估，确认整站组装{{ costOwnerShort }}
          </a-checkbox>
          <a-button class="assemble-job-page__run" :disabled="!canRun" :loading="running" @click="runAssemble">
            开始整站组装
          </a-button>
          <a-popconfirm
            :title="`确认回滚本任务应用过的 ${appliedCount} 页？访客会退回这些页组装前的版本`"
            :disabled="!canRollback"
            @confirm="rollbackAll"
          >
            <a-button danger :disabled="!canRollback" :loading="rollingBack">回滚本任务应用过的页面</a-button>
          </a-popconfirm>
          <a-button :loading="detailLoading" :disabled="detailLoading" @click="refreshDetail">刷新产出</a-button>
        </a-space>
        <p class="assemble-job-page__muted">
          「先估算消耗」只算不调模型；「开始整站组装」会真的跑两步、{{ costOwnerShort }}，所以必须先看过预估、再亲手勾选上面那个确认框。
        </p>
        <!-- 批 2 UI 收敛：同步/无轮询那半句折进 FoldNote（原话一字未动，靠 v-show 保挂载） -->
        <FoldNote summary="为什么不用轮询进度">
          <p class="assemble-job-page__muted">
            组装是同步的：这一发请求回来就是结果，没有轮询，也不需要有人在这儿替它「推进状态」。
          </p>
        </FoldNote>
        <p v-if="!estimate && !settled" class="assemble-job-page__muted">
          还没有预估，「开始整站组装」是灭的——别让一次点击在没人看过价格的情况下发生。
        </p>
        <p v-if="settled" class="assemble-job-page__error">
          这个任务已经落定（{{ statusText(job.status) }}），这一轮不能再按组装：要重来请回第 1 步新建一个任务，
          因为一笔账按任务 id 记，复用旧任务会把两次的钱记成一笔。
        </p>
        <p v-else-if="confirmChecked" class="assemble-job-page__error">
          确认框已经勾上了：再点「开始整站组装」就会真的调用模型并扣配额。要收手就先把勾去掉。
        </p>

        <a-alert v-if="estimate" type="info" show-icon class="assemble-job-page__notice" :message="estimateMessage" />
        <!-- 这一个数怎么算出来的（后端 TokenYardstick 一处给），不塞进上面那条 notice：
             那条按「不受理」染警告色，混进去就成了宣布这一轮不跑 -->
        <TokenBasisNote v-if="estimate" :text="estimate.tokenBasis" />
        <a-alert
          v-if="estimate && !estimate.aiEnabled"
          type="warning"
          show-icon
          class="assemble-job-page__notice"
          :message="estimate.notice || '后端没有说明这一路为什么没开'"
          description="这不是一个可以花的报价：开关没开的时候，点下去只会拿回一条中文错误，模型一次都不会调。所以「开始整站组装」在这里是灭的。"
        />

        <!-- 「草稿不会自己见客 / 逐页应用」这条口径已由引导机器人讲（portal.assemble.intro），不再常驻一条警告 -->
        <p class="assemble-job-page__muted">
          已应用 {{ appliedCount }} 页（回滚只退回这 {{ appliedCount }} 页）；
          可应用 {{ applicableCount }} 页；被门禁拒 {{ rejectedCount }} 页；没产出草稿 {{ noDraftCount }} 页。
        </p>

        <DataTable
          :data-source="drafts"
          :columns="draftColumns"
          :error="detailError"
          :retry="refreshDetail"
          keep-stale-on-error
          :stale-key="siteId ?? ''"
          :pagination="false"
          row-key="pageKey"
          size="small"
          :scroll="{ x: 1080 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'page'">
              <div>{{ record.title || '（后端没给标题）' }}</div>
              <div class="assemble-job-page__muted">
                {{ record.pageKey }}<span v-if="record.pageId !== null"> · 页面 {{ record.pageId }}</span>
                <span v-else> · 站点上已经没有这一页</span>
              </div>
            </template>
            <template v-else-if="column.key === 'state'">
              <a-tag :color="draftStateColor(stateOf(record))">{{ draftStateText(stateOf(record)) }}</a-tag>
            </template>
            <template v-else-if="column.key === 'notes'">
              <p v-if="record.error" class="assemble-job-page__error">{{ record.error }}</p>
              <ul v-if="record.warnings && record.warnings.length" class="assemble-job-page__warnings">
                <li v-for="warning in record.warnings" :key="warning">{{ warning }}</li>
              </ul>
              <span v-if="!record.error && !(record.warnings && record.warnings.length)" class="assemble-job-page__muted">
                没有门禁原因，也没有素材来源提示
              </span>
            </template>
            <template v-else-if="column.key === 'op'">
              <a-button
                size="small"
                type="link"
                :disabled="!canApplyRow(record)"
                :loading="applyingPageId === record.pageId"
                @click="applyRow(record)"
              >
                应用这一页
              </a-button>
            </template>
          </template>
          <template #emptyText>
            <a-empty description="这一轮还没有产出：先把第 3 步的「先估算消耗 → 勾选确认 → 开始整站组装」走完" />
          </template>
        </DataTable>
      </a-spin>
    </UiCard>

    <a-alert
      v-else-if="selectedJobId"
      type="error"
      show-icon
      class="assemble-job-page__panel"
      :message="detailError || '这个任务读不出来'"
    />
    <UiCard v-else class="assemble-job-page__panel" padding="md">
      <template #header>
        <div class="panel-head">
          <h3 class="panel-head__title">3 出价、组装、逐页应用</h3>
        </div>
      </template>
      <p class="assemble-job-page__muted">还没选中任务。上面第 2 步点「看产出与操作」才会展开第 3 步。</p>
      <!-- 批 2 UI 收敛：为什么不默认展开那半句折进 FoldNote（原话一字未动，靠 v-show 保挂载） -->
      <FoldNote summary="为什么第 3 步不默认展开">
        <p class="assemble-job-page__muted">这一段刻意不做成默认展开：一进来就摆出一堆烧钱按钮不是好设计。</p>
      </FoldNote>
    </UiCard>

    <!-- 右侧 480px 玻璃抽屉：点任务卡看阶段步骤与日志（操作仍在第 3 步，抽屉里只读） -->
    <UiDrawer
      v-model:open="detailDrawerOpen"
      :title="drawerTitle"
      :subtitle="drawerSubtitle"
      :width="480"
    >
      <div v-if="job" class="job-drawer">
        <section class="job-drawer__block">
          <h4 class="job-drawer__label">阶段步骤</h4>
          <div
            class="job-progress job-drawer__progress"
            :class="`is-${statusGroupOf(job.status)}`"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="statusProgress(job.status)"
            :aria-valuetext="statusText(job.status)"
          >
            <span class="job-progress__track">
              <i class="job-progress__bar" :style="{ width: `${statusProgress(job.status)}%` }"></i>
            </span>
            <span class="job-progress__text">{{ statusProgress(job.status) }}%</span>
          </div>
          <ol class="job-steps">
            <li
              v-for="(step, index) in DRAWER_STEPS"
              :key="step.key"
              class="job-step"
              :class="`is-${stepStateOf(index)}`"
            >
              <span class="job-step__dot" aria-hidden="true">{{ index + 1 }}</span>
              <div class="job-step__body">
                <b class="job-step__title">{{ step.title }}</b>
                <span class="job-step__desc">{{ step.desc }}</span>
              </div>
            </li>
          </ol>
        </section>

        <section class="job-drawer__block">
          <h4 class="job-drawer__label">任务信息</h4>
          <dl class="job-drawer__meta">
            <div><dt>状态</dt><dd>{{ statusText(job.status) }}</dd></div>
            <div><dt>站点</dt><dd>{{ siteNameOf(job.siteId) }}（#{{ job.siteId }}）</dd></div>
            <div><dt>骨架</dt><dd>{{ skeletonNameOf(job.skeletonKey) }}（{{ job.skeletonKey }} · v{{ job.skeletonVersion ?? '?' }}）</dd></div>
            <div><dt>参考站</dt><dd>{{ referenceText(job.referenceSiteId) }}</dd></div>
            <div><dt>预估 Token</dt><dd>{{ job.estimatedTokens ?? '—' }}</dd></div>
            <div><dt>实耗 Token</dt><dd>{{ tokensUsedOf(job) }}</dd></div>
            <div><dt>创建人</dt><dd>{{ job.createdBy || '—' }}</dd></div>
            <div><dt>创建时间</dt><dd>{{ formatDateTime(job.createdAt) }}</dd></div>
          </dl>
        </section>

        <!-- 日志放在抽屉底部：这一页没有轮询，日志就是这一轮真实落过的状态与计费读数 -->
        <section class="job-drawer__block job-drawer__logs">
          <h4 class="job-drawer__label">日志</h4>
          <ul class="job-drawer__log">
            <li>任务 #{{ job.id }} 由 {{ job.createdBy || '—' }} 建于 {{ formatDateTime(job.createdAt) }}</li>
            <li>状态：{{ statusText(job.status) }}</li>
            <li>骨架：{{ job.skeletonKey }} · v{{ job.skeletonVersion ?? '?' }}；参考站：{{ referenceText(job.referenceSiteId) }}</li>
            <li>预估 Token：{{ job.estimatedTokens ?? '—' }}；实耗 Token：{{ tokensUsedOf(job) }}</li>
          </ul>
          <template v-if="job.errorMessage">
            <h4 class="job-drawer__label">失败信息</h4>
            <p class="job-drawer__error">{{ job.errorMessage }}</p>
          </template>
          <p v-else class="job-drawer__note">这一轮没有失败记录。</p>
        </section>
      </div>
      <p v-else class="job-drawer__note">{{ detailError || '这个任务读不出来' }}</p>
      <template #footer>
        <p class="job-drawer__foot-note">出价、组装、逐页应用都在页面第 3 步里点，抽屉里只读。</p>
      </template>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  assembleIsSettled,
  assembleTokensUsed,
  draftRowState,
  portalAssembleApi,
  type AssembleCapability,
  type AssembleDraftRow,
  type AssembleDraftState,
  type AssembleEstimate,
  type AssembleTokenTally,
  type PortalAssembleJob
} from '../../api/portalAssemble'
import { portalSkeletonsApi, type SkeletonView } from '../../api/portalSkeletons'
import { portalReferenceApi, type ReferenceSite } from '../../api/referenceSites'
import { siteApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'
import FoldNote from '../../components/FoldNote.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiSegmented } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * AI 整站组装任务视图（Spec §6.3，Q3；N4：只有平台能发起）。
 *
 * 这一页把后端的三道闸原样摆出来，一道都不合并：
 * 1. 建任务不花钱（只存快照），所以它放在最上面且没有任何 confirm 概念；
 * 2. 出价（estimate）与组装（run）是两次请求：没看过预估就点不动组装，勾了确认框才点得动，
 *    界面上的 confirmChecked 只可能是超管亲手勾的，任何一次请求都不许默认带 true；
 * 3. 组装产出的只是逐页草稿——应用一页是一次点击，页面里刻意不提供批量应用；
 *    回滚要 popconfirm 再确认一次，且只退回本任务应用过的那几页。
 *
 * 状态的中文说法全部来自 `/admin/portal/assemble-jobs/statuses`（I-1：前端不抄第二份词表）。
 * 组装是同步跑完的动作，所以这里没有轮询：请求回来读 detail 就是真相，
 * 「已应用/被门禁拒/没产出草稿」这三种落点各自一句话，不把「白烧了 token」说成「没干活」。
 */

const DRAFT_STATE_TEXT: Record<AssembleDraftState, string> = {
  'no-draft': '没产出草稿',
  rejected: '被门禁拒',
  applied: '已应用',
  'rolled-back': '已回滚',
  applicable: '可应用'
}

const DRAFT_STATE_COLOR: Record<AssembleDraftState, string> = {
  'no-draft': 'default',
  rejected: 'orange',
  applied: 'green',
  'rolled-back': 'purple',
  applicable: 'blue'
}

/**
 * 任务列表在 Spec v1.1 §14 里是「一行一卡」：站点、模板、进度条、阶段与时间都在这一行里。
 * 表壳（DataTable）留着的理由是加载 / 空 / 读失败三态只认这一处，卡片走 bodyCell 渲染。
 */
const jobColumns = [{ title: '组装任务', key: 'card' }]

const draftColumns = [
  { title: '页面', key: 'page', width: 240 },
  { title: '这一页的落点', key: 'state', width: 120 },
  { title: '门禁原因 / 素材来源提示', key: 'notes', width: 380 },
  { title: '操作', key: 'op', width: 120, fixed: 'right' as const }
]

const sites = ref<Array<{ id: number; name: string }>>([])
const auth = useAuthStore()
// 这一页按 portal:build:assemble 放行，但它要读的三份底数据各属不同域：
// 站点是 manage、骨架是 preset、参考站是 reference。缺哪个码就不发那个请求，
// 并把「这一格为什么是空的」写在明处——不写就等于让用户以为站点/骨架真的不存在。
const canReadSites = computed(() => auth.hasPermission('portal:build:manage'))
const canReadSkeletons = computed(() => auth.hasPermission('portal:build:preset'))
const canReadReferences = computed(() => auth.hasPermission('portal:build:reference'))
const route = useRoute()
/** 从需求单详情带 `?siteId=` 过来时的那句话：站点是地址给的，不是用户在下拉里挑的 */
const preselectedSiteNotice = ref('')
const skeletons = ref<SkeletonView[]>([])
const references = ref<ReferenceSite[]>([])
const statusLabels = ref<Record<string, string>>({})
/** 能力现状：读不到就 null（不猜「未启用」，也不拦页面），读到了才按 enableHint 摆说明 */
const capability = ref<AssembleCapability | null>(null)
const jobs = ref<PortalAssembleJob[]>([])

/** 工具栏那两个筛子只作用在「已经读回来的任务」上：一个请求都不多发，也不改后端的分页口径 */
const keyword = ref('')
const statusFilter = ref('all')
const statusFilterOptions = [
  { label: '全部任务', value: 'all' },
  { label: '运行中', value: 'running' },
  { label: '已完成', value: 'done' },
  { label: '失败', value: 'failed' }
]

const siteId = ref<number | null>(null)
const loadingBase = ref(false)
const loadingJobs = ref(false)
const creating = ref(false)
const sitesError = ref('')
const skeletonsError = ref('')
const referencesError = ref('')
const jobsError = ref<string | null>(null)

/** 建任务表单里没有 confirm 这个东西：这一步不花钱，花钱的确认归第 3 步 */
const createForm = reactive<{ skeletonKey: string | undefined; referenceSiteId: number | null }>({
  skeletonKey: undefined,
  referenceSiteId: null
})

const selectedJobId = ref<number | null>(null)
const job = ref<PortalAssembleJob | null>(null)
const drafts = ref<AssembleDraftRow[]>([])
const detailLoading = ref(false)
const detailError = ref<string | null>(null)

const estimate = ref<AssembleEstimate | null>(null)
const estimating = ref(false)
const running = ref(false)
const rollingBack = ref(false)
/** 应用是逐页的动作，一次只可能有一页在路上：这个 id 就是那一行的 loading 依据 */
const applyingPageId = ref<number | null>(null)
const confirmChecked = ref(false)
/** 右侧详情抽屉：点任务卡打开，里面只读（阶段步骤 + 任务信息 + 日志/失败信息） */
const detailDrawerOpen = ref(false)

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

/**
 * 只有已发布的骨架能当组装的底本。这里筛的是后端的原始状态 key（显示名仍来自词表/骨架列表），
 * 目的是不把注定被 requirePublished 拒掉的选项摆出来；能不能组装仍然由后端说了算。
 */
const publishedSkeletonOptions = computed(() =>
  skeletons.value
    .filter(item => item.status === 'published')
    .map(item => ({ value: item.skeletonKey, label: `${item.name}（${item.pages?.length ?? 0} 页）` }))
)

const referenceOptions = computed(() =>
  references.value.map(item => ({
    value: item.id,
    label: `#${item.id} ${item.sourceUrl || '（截图任务，没有网址）'}`
  }))
)

/** 任何一个花钱或写数据的请求在路上，其他写动作一律先灭掉：连点两次就是两次扣费 */
const busy = computed(
  () => estimating.value || running.value || creating.value || rollingBack.value || applyingPageId.value !== null
)

const settled = computed(() => assembleIsSettled(job.value?.status))

/**
 * 状态归组（工具栏分段筛选用）只认后端原始 key：
 * 词表换成别的说法时，这里的归组与进度条不跟着变。
 */
function statusGroupOf(status: string): 'running' | 'done' | 'failed' | 'other' {
  if (status === 'done') return 'done'
  if (status === 'failed') return 'failed'
  if (status === 'pending' || status === 'estimating' || status === 'running') return 'running'
  return 'other'
}

/** 进度条只按状态推一个阶段位置，不假装后端给了精确百分比；不认识的状态就是 0 */
function statusProgress(status: string): number {
  if (status === 'pending') return 12
  if (status === 'estimating') return 35
  if (status === 'running') return 60
  if (status === 'needs_human') return 82
  if (status === 'done' || status === 'failed') return 100
  return 0
}

/** 工具栏分段：点一下只改本地筛选，不重新读接口 */
function onStatusFilterChange(value: string | number) {
  statusFilter.value = String(value)
}

const visibleJobs = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  return jobs.value.filter(item => {
    const group = statusGroupOf(item.status)
    if (statusFilter.value === 'running' && group !== 'running') return false
    if (statusFilter.value === 'done' && group !== 'done') return false
    if (statusFilter.value === 'failed' && group !== 'failed') return false
    if (!needle) return true
    const haystack = [
      String(item.id),
      siteNameOf(item.siteId),
      item.skeletonKey,
      skeletonNameOf(item.skeletonKey),
      statusText(item.status),
      item.createdBy || '',
      item.errorMessage || ''
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
})

const jobsEmptyText = computed(() =>
  jobs.value.length
    ? '没有符合当前搜索与状态筛选的组装任务：把搜索词清掉，或切回「全部任务」'
    : '这个站点还没有组装任务：上面第 1 步建一个（建任务不花钱）'
)

/** 抽屉里的四步：与第 3 步里的按钮一字对应，不新造流程名 */
const DRAWER_STEPS = [
  { key: 'create', title: '建任务', desc: '只把站点画像 + 骨架页面清单拍成快照存下来，一次模型都不调' },
  { key: 'estimate', title: '出价', desc: '「先估算消耗」只算不调模型' },
  { key: 'assemble', title: '组装', desc: '「开始整站组装」会真的跑两步模型' },
  { key: 'apply', title: '逐页应用', desc: '「应用这一页」一页一次，没有批量应用' }
]

/** 当前走到第几步：只由后端状态推，pending 已建好等出价、estimating/running 在组装、其余到逐页应用 */
const drawerStepIndex = computed(() => {
  const status = job.value?.status
  if (status === 'pending') return 1
  if (status === 'running' || status === 'estimating') return 2
  return 3
})

function stepStateOf(index: number): 'done' | 'current' | 'todo' {
  if (index < drawerStepIndex.value) return 'done'
  if (index === drawerStepIndex.value) return 'current'
  return 'todo'
}

const drawerTitle = computed(() => (job.value ? `任务 #${job.value.id}：阶段步骤与日志` : '任务详情'))
const drawerSubtitle = computed(() =>
  job.value ? `${siteNameOf(job.value.siteId)} · ${skeletonNameOf(job.value.skeletonKey)} · ${statusText(job.value.status)}` : ''
)

const canCreate = computed(
  () => !!siteId.value && !!createForm.skeletonKey && !busy.value && !loadingBase.value
)

const canEstimate = computed(() => !!job.value && !settled.value && !busy.value)

/** 预估必须属于当前这个任务：换过任务之后的旧报价不能拿来确认 */
const estimateMatches = computed(() => !!estimate.value && !!job.value && estimate.value.jobId === job.value.id)

/**
 * 确认框能勾的前提是「手里有一份属于当前任务、而且真的能花的报价」：
 * aiEnabled 为 false 时那份预估不是报价（后端明确说了确认也不会调用），
 * 所以连确认都不给勾——别让超管按下去才知道这一路没开。
 */
const canConfirm = computed(
  () => estimateMatches.value && estimate.value?.aiEnabled === true && !settled.value && !busy.value
)

const canRun = computed(
  () =>
    !!job.value &&
    !busy.value &&
    !settled.value &&
    estimateMatches.value &&
    // 后端没开这一路时给的是「未开启」的说明而不是报价，界面不该假装能下单
    estimate.value?.aiEnabled === true &&
    confirmChecked.value
)

const appliedRows = computed(() => drafts.value.filter(row => draftRowState(row) === 'applied'))
const appliedCount = computed(() => appliedRows.value.length)
const applicableCount = computed(() => drafts.value.filter(row => draftRowState(row) === 'applicable').length)
const rejectedCount = computed(() => drafts.value.filter(row => draftRowState(row) === 'rejected').length)
const noDraftCount = computed(() => drafts.value.filter(row => draftRowState(row) === 'no-draft').length)

/** 回滚要真的退回过东西才有意义：一页都没应用过时灭着，省一次 ASSEMBLE_NOTHING_APPLIED */
const canRollback = computed(() => !!job.value && appliedCount.value > 0 && !busy.value)

/** 钱算不算在租户头上只认后端 V142 的读数；后端没给字段时按「算他的」说，宁可多警告一句 */
const tenantBearsCost = computed(() => estimate.value?.tenantBearsCost !== false)

const costOwnerShort = computed(() => {
  if (!estimate.value) return '按第 2 步的价签记账'
  return tenantBearsCost.value ? '扣这个客户的配额' : '由平台承担、不进他的账单'
})

const estimateMessage = computed(() => {
  const current = estimate.value
  if (!current) return ''
  const base = tenantBearsCost.value
    ? `预计 ${current.estimatedTokens} Token，该客户剩余配额 ${current.remainingTokens} Token`
    : `预计 ${current.estimatedTokens} Token，这一趟由平台承担、不进该客户的账单`
  return current.notice ? `${base}。${current.notice}` : base
})

function statusText(status: string | null | undefined): string {
  if (!status) return '—'
  // 词表里没有的状态原样写出来：前端不替后端编一个中文名
  return statusLabels.value[status] || status
}

function statusColor(status: string): string {
  // 批 2 UI 收敛：四档语义色——绿=完成、红=失败、蓝=在跑（running/estimating）、橙=等待（pending/needs_human）
  if (status === 'done') return 'green'
  if (status === 'failed') return 'red'
  if (status === 'running' || status === 'estimating') return 'blue'
  if (status === 'pending' || status === 'needs_human') return 'orange'
  return 'default'
}

function stateOf(row: AssembleDraftRow): AssembleDraftState {
  return draftRowState(row)
}

function draftStateText(state: AssembleDraftState): string {
  return DRAFT_STATE_TEXT[state]
}

function draftStateColor(state: AssembleDraftState): string {
  return DRAFT_STATE_COLOR[state]
}

function canApplyRow(row: AssembleDraftRow): boolean {
  // 一次一页：被门禁拒的、压根没草稿的行永远点不动
  return !busy.value && draftRowState(row) === 'applicable'
}

function tokensUsedOf(row: AssembleTokenTally): string {
  const used = assembleTokensUsed(row)
  return used === null ? '还没跑' : `${used}`
}

function skeletonNameOf(skeletonKey: string): string {
  const found = skeletons.value.find(item => item.skeletonKey === skeletonKey)
  // 查不到就只报 key：骨架可能已经退役，这里不替它编名字
  return found ? found.name : skeletonKey
}

function siteNameOf(id: number): string {
  const found = sites.value.find(site => site.id === id)
  // 查不到站点就只报号：站点可能不在这个账号取得到的清单里，不替它编名字
  return found ? found.name : `#${id}`
}

function referenceText(id: number | null): string {
  if (id === null || id === undefined) return '不用参考站'
  const found = references.value.find(item => item.id === id)
  return found ? `#${id} ${found.sourceUrl || '（截图任务）'}` : `#${id}`
}

function fail(fallback: string, error: unknown): string {
  return describeHttpError(error) || fallback
}

async function loadBaseData() {
  loadingBase.value = true
  sitesError.value = ''
  await Promise.all([loadSites(), loadSkeletons()])
  loadingBase.value = false
  await loadReferences()
}

async function loadSites() {
  if (!canReadSites.value) {
    sites.value = []
    sitesError.value = '这个账号没有 portal:build:manage，站点清单读不出来：读不到站点就建不了组装任务，这一步要找有该码的同事执行'
    return
  }
  try {
    const siteList = await siteApi.list({ scope: 'content' })
    sites.value = (siteList || []).map((site: { id: number; name: string }) => ({ id: site.id, name: site.name }))
  } catch (error) {
    sites.value = []
    sitesError.value = fail('站点列表加载失败', error)
  }
}

async function loadSkeletons() {
  if (!canReadSkeletons.value) {
    skeletons.value = []
    skeletonsError.value = '这个账号没有 portal:build:preset，骨架库读不出来：下拉为空是因为没读到，不是因为骨架库真的没有骨架'
    return
  }
  try {
    skeletons.value = (await portalSkeletonsApi.list()) || []
  } catch (error) {
    skeletons.value = []
    skeletonsError.value = fail('骨架列表加载失败', error)
  }
}

/** 参考站只是可选语料：它读不到不该把整页变成错误页，只在提示里说一句 */
async function loadReferences() {
  referencesError.value = ''
  if (!canReadReferences.value) {
    references.value = []
    referencesError.value = '这个账号没有 portal:build:reference，参考站清单读不出来：留空「不用参考站」照样能建任务'
    return
  }
  try {
    references.value = await portalReferenceApi.list()
  } catch (error) {
    references.value = []
    referencesError.value = `参考站列表没取到（${fail('未知原因', error)}）：不影响建任务，可以先不用参考站组装`
  }
}

async function loadJobs() {
  jobsError.value = null
  if (!siteId.value) {
    jobs.value = []
    return
  }
  loadingJobs.value = true
  try {
    jobs.value = await portalAssembleApi.list(siteId.value)
  } catch (error) {
    jobs.value = []
    jobsError.value = fail('组装任务列表加载失败', error)
  } finally {
    loadingJobs.value = false
  }
}

/** 换站点等于换了一批任务：详情、预估、勾都跟着作废，不能把上一站的确认带到这一站 */
async function onSiteChange() {
  closeDetail()
  await loadJobs()
}

function closeDetail() {
  selectedJobId.value = null
  job.value = null
  drafts.value = []
  detailError.value = ''
  estimate.value = null
  confirmChecked.value = false
  detailDrawerOpen.value = false
}

/** 点任务卡：先开右侧抽屉看阶段步骤与日志，同时照旧把第 3 步的详情读出来 */
async function openJobDrawer(id: number) {
  detailDrawerOpen.value = true
  await openDetail(id)
}

async function submitCreate() {
  if (!canCreate.value || !siteId.value || !createForm.skeletonKey) return
  creating.value = true
  try {
    const created = await portalAssembleApi.create({
      siteId: siteId.value,
      skeletonKey: createForm.skeletonKey,
      referenceSiteId: createForm.referenceSiteId ?? null
    })
    message.success('任务已建好：这一步只存了快照，一次模型都没调。要看产出请先在第 3 步出价')
    await loadJobs()
    await openDetail(created.id)
  } catch (error) {
    message.error(fail('建任务失败', error))
  } finally {
    creating.value = false
  }
}

async function openDetail(id: number) {
  selectedJobId.value = id
  job.value = null
  drafts.value = []
  detailError.value = ''
  estimate.value = null
  confirmChecked.value = false
  await refreshDetail()
}

async function refreshDetail() {
  if (!selectedJobId.value) return
  detailError.value = null
  detailLoading.value = true
  try {
    const view = await portalAssembleApi.detail(selectedJobId.value)
    job.value = view.job
    drafts.value = view.drafts || []
    detailError.value = ''
  } catch (error) {
    job.value = null
    drafts.value = []
    detailError.value = fail('任务详情加载失败', error)
  } finally {
    detailLoading.value = false
  }
}

async function runEstimate() {
  if (!canEstimate.value || !job.value) return
  estimating.value = true
  // 出价之前先把旧的确认收回：新价格没看过，勾就不该还留着
  confirmChecked.value = false
  estimate.value = null
  try {
    estimate.value = await portalAssembleApi.estimate(job.value.id)
  } catch (error) {
    estimate.value = null
    message.error(fail('预估失败', error))
  } finally {
    estimating.value = false
  }
}

async function runAssemble() {
  const current = job.value
  // 二次守卫：这一发的语义是「花钱」，调用方没勾确认也不许替它勾上
  if (!current || !canRun.value) return
  running.value = true
  try {
    const updated = await portalAssembleApi.run(current.id, true)
    job.value = updated
    confirmChecked.value = false
    message.success('这一轮组装已经跑完（同步执行）：产出是逐页草稿，访客还看不到，请在下面逐页核对后点「应用这一页」')
    await Promise.all([refreshDetail(), loadJobs()])
  } catch (error) {
    message.error(fail('组装启动失败', error))
    await Promise.all([refreshDetail(), loadJobs()])
  } finally {
    running.value = false
  }
}

async function applyRow(row: AssembleDraftRow) {
  const current = job.value
  if (!current || !canApplyRow(row) || row.pageId === null) return
  applyingPageId.value = row.pageId
  try {
    const page = await portalAssembleApi.applyPage(current.id, row.pageId)
    message.success(
      `「${page?.title || row.pageKey}」已应用，访客现在看到的就是这一版；` +
        '要撤回去用上面的「回滚本任务应用过的页面」'
    )
    await Promise.all([refreshDetail(), loadJobs()])
  } catch (error) {
    message.error(fail('应用这一页失败', error))
  } finally {
    applyingPageId.value = null
  }
}

/** 这一步只在 popconfirm 里确认过一次之后才执行——回滚会把访客正在看的内容换回去 */
async function rollbackAll() {
  const current = job.value
  if (!current || !canRollback.value) return
  rollingBack.value = true
  try {
    const count = await portalAssembleApi.rollbackAll(current.id)
    message.success(`已回滚 ${count} 页：只退回本任务应用过的那几页，别的改动一律没动`)
    await Promise.all([refreshDetail(), loadJobs()])
  } catch (error) {
    message.error(fail('回滚失败', error))
  } finally {
    rollingBack.value = false
  }
}

onMounted(async () => {
  // 组装口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.assemble.intro']
  robot.announce(
    { key: 'portal.assemble.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  try {
    capability.value = await portalAssembleApi.capability()
  } catch {
    // 能力状态读不到不猜：宁可少一条说明，也不摆一句可能过期的「未启用」
    capability.value = null
  }
  try {
    statusLabels.value = await portalAssembleApi.statusLabels()
  } catch (error) {
    // 词表读不到时不猜中文：状态标签退回原样显示 key，界面照样能用
    message.error(fail('状态词表加载失败', error))
  }
  await loadBaseData()
  await applySiteFromQuery()
})

/**
 * 需求单详情页那句「这一站的组装任务」带来的 `?siteId=`：
 * 站点存在且在这个账号取得到的列表里才替它选中并把任务拉出来，否则原话说为什么不选——
 * 默默停在「没选站点」的样子会让人以为这一站没有任务。
 */
function querySiteId(): number | null {
  const query = (route.query ?? {}) as Record<string, unknown>
  const parsed = Number(query.siteId)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

async function applySiteFromQuery() {
  const wanted = querySiteId()
  if (wanted === null) return
  const found = sites.value.find(site => site.id === wanted)
  if (!found) {
    preselectedSiteNotice.value = `地址里要看的站点 #${wanted} 不在这个账号取到的站点列表里（没取到、或它不属于你）：站点下拉没有替它选，请在上面自己选一个。`
    return
  }
  siteId.value = wanted
  preselectedSiteNotice.value = `站点是从需求单详情带过来的（${found.name}），本站的组装任务已经按它拉好。`
  await loadJobs()
}
</script>

<style scoped lang="less">
.assemble-job-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  &__title {
    margin-bottom: 0;
  }

  &__notice {
    margin-bottom: 12px;
  }

  &__actions {
    margin-top: 16px;
  }

  &__confirm {
    margin: 0 4px;
  }

  &__muted {
    margin: 8px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__error {
    margin: 8px 0 0;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__warnings {
    margin: 4px 0 0;
    padding-left: 18px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ---------- 玻璃工具栏：玻璃只用在工具条 / 抽屉 / 弹层，内容卡一律纯白 ---------- */
.assemble-job-page__toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.assemble-toolbar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.toolbar-search {
  width: min(260px, 100%);

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-input::placeholder) {
    color: var(--ui-placeholder);
  }
}

.toolbar-spacer {
  flex: 1;
  min-width: 0;
}

.toolbar-btn.ant-btn,
.create-primary.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

/* ---------- 白卡里的标题行 ---------- */
.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-width: 0;
}

.panel-head__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.panel-head__meta {
  flex: none;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

/* ---------- 第 1 步：建任务表单（三个真字段照旧） ---------- */
.assemble-job-page__create {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--ui-gap);
  width: 100%;
}

.create-field {
  margin-bottom: 8px;

  :deep(.ant-form-item-label) {
    padding-bottom: 4px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

.create-select--site {
  width: 220px;
}

.create-select--set {
  width: 240px;
}

.create-select--reference {
  width: 220px;
}

.create-select--site :deep(.ant-select-selector),
.create-select--set :deep(.ant-select-selector),
.create-select--reference :deep(.ant-select-selector) {
  min-height: var(--ui-control-height-md);
  font-size: var(--ui-font-caption);
  background: var(--ui-control-bg) !important;
  border-color: var(--ui-control-border) !important;
  border-radius: var(--ui-radius-btn) !important;
}

/* ---------- 第 2 步：任务卡（纯白、一行一卡；表壳只提供三态） ---------- */
.assemble-job-page__jobs-table {
  :deep(.ant-table) {
    background: transparent;
  }

  :deep(.ant-table-container) {
    border: none;
  }

  /* 表头在卡片列表里是多余的：每张卡自己带站点 / 模板 / 阶段 */
  :deep(.ant-table-thead) {
    display: none;
  }

  :deep(.ant-table-content) {
    overflow: visible;
  }

  :deep(table) {
    width: 100%;
    border-collapse: separate;
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 0 0 10px;
    background: transparent;
    border-bottom: none;
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    padding-bottom: 0;
  }

  :deep(.ant-table-tbody > tr:hover > td),
  :deep(.ant-table-tbody > tr > td.ant-table-cell-row-hover) {
    background: transparent !important;
  }

  :deep(.ant-table-cell::before) {
    display: none !important;
  }
}

.job-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: var(--ui-row-height);
  padding: 11px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  animation: job-row-in var(--ui-dur-popover) var(--ui-ease-spring) both;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    border-color: var(--ui-control-border);
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-1px);
  }

  &.is-active {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }

  &__main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  &__line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    min-width: 0;
  }

  &__id {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }

  &__site {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__template {
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
  }

  &__key {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    font-variant-numeric: tabular-nums;
  }

  &__error {
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__side {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
  }
}

@keyframes job-row-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 进度条：状态一变宽度平滑过去，不跳 */
.job-progress {
  display: flex;
  align-items: center;
  gap: 8px;

  &__track {
    display: block;
    flex: 1;
    min-width: 0;
    height: 6px;
    overflow: hidden;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);
  }

  &__bar {
    display: block;
    height: 100%;
    background: var(--ui-accent);
    border-radius: inherit;
    transition: width 0.55s var(--ui-ease-spring);
  }

  &__text {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &.is-done &__bar {
    background: var(--ui-green-text);
  }

  &.is-failed &__bar {
    background: var(--ui-danger-text);
  }

  &.is-other &__bar {
    background: var(--ui-orange-text);
  }
}

/* 第 3 步的「开始整站组装」：花大钱的动作给强调，但这一屏唯一的蓝色实心主按钮留给「新建组装任务」 */
.assemble-job-page__run.ant-btn:not(:disabled) {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
  border-color: transparent;
  font-weight: 600;

  &:hover,
  &:focus-visible {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }
}

/* ---------- 右侧抽屉：阶段步骤 + 任务信息 + 日志 ---------- */
.job-drawer {
  display: flex;
  flex-direction: column;
  gap: 18px;

  &__block {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__label {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  &__progress {
    margin-bottom: 2px;
  }

  &__meta {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;

    > div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--ui-hairline);
    }

    > div:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }

    dt {
      flex: none;
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
    }

    dd {
      margin: 0;
      min-width: 0;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      text-align: right;
      word-break: break-word;
    }
  }

  &__logs {
    padding-top: 14px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__log {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 10px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface-subtle);
    border-radius: var(--ui-radius-sm);
    list-style: none;
    word-break: break-word;
  }

  &__error {
    margin: 0;
    padding: 10px 12px;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface-subtle);
    border-radius: var(--ui-radius-sm);
    word-break: break-word;
  }

  &__note {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__foot-note {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: var(--ui-font-caption-line);
  }
}

.job-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.job-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__dot {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  &__title {
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__desc {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &.is-done &__dot {
    color: var(--ui-green-text);
    background: var(--ui-fill);
  }

  &.is-current {
    border-color: var(--ui-accent);
  }

  &.is-current &__dot {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &.is-current &__title {
    color: var(--ui-label);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .assemble-job-page__toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .job-row {
    animation: none;
    transition: none;

    &:hover {
      transform: none;
    }
  }

  .job-progress__bar {
    transition: none;
  }
}
</style>
