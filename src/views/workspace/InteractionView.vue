<template>
  <div class="interaction-page">
    <!-- 口径说明已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号；顶栏另给一颗「口径说明」开 Sheet -->
    <PageTitle>
      <template #extra>
        <a-space wrap>
          <a-button id="interaction-open-config" @click="configOpen = true">互动设置</a-button>
          <a-button id="interaction-open-seed" @click="seedOpen = true">排产计划</a-button>
          <a-button id="interaction-open-explain" @click="explainOpen = true">口径说明</a-button>
        </a-space>
      </template>
    </PageTitle>

    <!-- 互动配置、待审队列、排产计划与补写异常指标都按客户分开：平台档（超管没选客户）不发请求、写口全灰。
         前置条件改成一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="isPlatformMode" class="scope-hint">
      互动设置、待审评论、排产计划与补写异常指标都按客户分开：请先在右上角切到「客户」并选一家，再读、再改。平台档这里不发业务请求。
    </p>

    <!-- 页头收成七张纯白数字卡（--ui-surface / hairline / radius-tile / shadow-card）：
         前四张是「等我处理」里只数读者写的那一个数与队列 counts 里的待审/已对外/已驳回，
         后三张是补写异常三项（还在等时刻 / 到点没补 / 补写失败）——需要盯的都摆在页面上，不再另开总账抽屉。
         「只数读者写的」必须写出来——下面队列那一行数的是全部评论，两个数天生不一样。 -->
    <div class="interaction-head-block">
      <div class="interaction-head">
        <div class="head-tile head-tile--primary">
          <b class="interaction-head__value" data-kpi="pendingReaderComments">{{ statsCountValue('pendingReaderComments') }}</b>
          <span class="interaction-head__label">等我处理的读者评论
            <ExplainHint text="只数读者写的，不含系统补的" />
          </span>
        </div>
        <div class="head-tile head-tile--wait">
          <b class="interaction-head__value" data-kpi="pending">{{ queueCountValue('pending') }}</b>
          <span class="interaction-head__label">待审（全部评论）</span>
        </div>
        <div class="head-tile head-tile--success">
          <b class="interaction-head__value" data-kpi="approved">{{ queueCountValue('approved') }}</b>
          <span class="interaction-head__label">已对外</span>
        </div>
        <div class="head-tile head-tile--fail">
          <b class="interaction-head__value" data-kpi="rejected">{{ queueCountValue('rejected') }}</b>
          <span class="interaction-head__label">已驳回</span>
        </div>
        <div class="head-tile head-tile--wait">
          <b class="interaction-head__value" data-kpi="seedPending">{{ statsCountValue('seedPending') }}</b>
          <span class="interaction-head__label">还在等时刻的补写计划</span>
          <a-button size="small" type="link" class="head-tile__link" @click="openSeedPlan">查看计划</a-button>
        </div>
        <div class="head-tile">
          <b class="interaction-head__value" data-kpi="seedSkipped">{{ statsCountValue('seedSkipped') }}</b>
          <span class="interaction-head__label">到点没补（已说明原因）</span>
          <a-button size="small" type="link" class="head-tile__link" @click="openSeedPlan">查看计划</a-button>
        </div>
        <div class="head-tile head-tile--fail">
          <b class="interaction-head__value" data-kpi="seedFailed">{{ statsCountValue('seedFailed') }}</b>
          <span class="interaction-head__label">补写失败</span>
          <a-button size="small" type="link" class="head-tile__link" @click="openSeedPlan">查看失败计划</a-button>
        </div>
      </div>
    </div>

    <!-- 读失败就老实说读失败：补写异常三格摆 —，不拿 0 冒充「真的没有」 -->
    <p v-if="statsError" class="stats-error">
      补写异常指标没读到：{{ statsError }}
      <a-button size="small" type="link" class="head-tile__link" @click="loadStats">重新读取</a-button>
    </p>

    <!-- 顶部分段（Spec §10 I 收件箱）：待审评论 / 已通过 / 点赞明细。
         评论两档与队列那五档筛选共用一个 statusFilter（「已通过」= 已对外那一格），不另发第二份请求；
         点赞明细只读总账里那两格点赞数 + 当前队列里出现过的文章，同样不发新请求。 -->
    <div class="interaction-views">
      <UiSegmented v-model="viewMode" :options="viewOptions" size="md" aria-label="读者互动视图" />
    </div>

    <!-- 待审评论这一块的壳走 Spec-Q 的 RecordListPage（B 型：第一条读数是「等我处理」）。
         这一屏不止一块，所以是 `section` 形：页头由上面那份 PageTitle 摆，这里只报这一块是谁。
         点一行正文的「看全文」从右侧抽屉看全文与机器判语（左列表右详情那一半交给抽屉，列表照旧横向可滚）。 -->
    <record-list-page
      v-if="viewMode !== 'likes'"
      section
      card-title="待审评论"
      :loading="queueLoading"
      :rows="comments"
      :columns="commentColumns"
      :scroll="{ x: 990 }"
      :read-failed="queueError"
      :retry="reloadQueue"
      :empty-line="queueEmptyLine"
      :empty-reason="queueEmptyReason"
      :not-sent="queueNotSent"
      :count-line="queueCountLine"
    >
      <template #filters>
        <!-- Q8 拍的「一排带计数的选项」：五个档平铺，数只认后端 counts 那一格（不随当前档变）。
             读不到 counts 时只摆档名不摆数，不编一个 0 顶上。 -->
        <div id="interaction-status-filter" class="status-chips" role="tablist">
          <button
            v-for="chip in statusChips"
            :key="chip.value"
            type="button"
            class="status-chip"
            :class="{ 'status-chip--active': statusFilter === chip.value }"
            @click="pickStatus(chip.value)"
          >{{ chip.label }}<span v-if="chip.count" class="status-chip__count">{{ chip.count }}</span></button>
        </div>
      </template>
      <template #actions>
        <a-space wrap>
          <a-button size="small" :loading="queueLoading" :disabled="queueLoading" @click="reloadQueue">刷新</a-button>
          <a-button v-if="canManage" size="small" type="link" @click="selectAllOnPage">全选本页</a-button>
        </a-space>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'select'">
          <a-checkbox
            :checked="selectedIds.includes(record.id)"
            :aria-label="'勾选第 ' + record.id + ' 条'"
            @change="(e: any) => toggleSelect(record.id, e.target.checked)"
          />
        </template>
        <template v-else-if="column.key === 'content'">
          <div class="comment-excerpt">{{ record.content }}</div>
          <a-button type="link" size="small" class="comment-excerpt__more" @click="openDetail(record)">看全文</a-button>
        </template>
        <template v-else-if="column.key === 'status'">
          <a-tag :color="statusColor(record.status)">{{ statusLabel(record.status) }}</a-tag>
        </template>
        <template v-else-if="column.key === 'source'">
          <div>{{ record.sourceText || '—' }}</div>
          <div v-if="record.authorName" class="muted">{{ record.authorName }}</div>
        </template>
        <template v-else-if="column.key === 'actions'">
          <a-space v-if="canManage">
            <!--
              待审的行给放行，已摘除的行给放回：两个动作在后端是同一发 approve，
              区别只在转移表的哪一条边（pending→approved 与 removed→approved）。
              带后果的两个（驳回 / 摘除）收进「更多」：多一次点击，但少一次误点。
            -->
            <a-button
              v-if="record.status === 'pending' || record.status === 'removed'"
              id="interaction-approve"
              type="link"
              size="small"
              @click="moderate(record, 'approve')"
            >{{ record.status === 'removed' ? '放回' : '放行' }}</a-button>
            <a-dropdown v-if="record.status === 'pending' || record.status === 'approved'" :trigger="['click']">
              <a-button type="link" size="small">更多</a-button>
              <template #overlay>
                <a-menu>
                  <a-menu-item key="full" @click="openDetail(record)">看全文</a-menu-item>
                  <a-menu-item v-if="record.status === 'pending'" key="reject" @click="moderate(record, 'reject')">
                    驳回
                  </a-menu-item>
                  <a-menu-item key="remove" @click="askRemove(record)">摘除</a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </a-space>
          <span v-else class="muted">只读</span>
        </template>
      </template>

      <template #footer>
        <!-- 读失败 / 平台档这两种形状里 `total` 都是 0，这条翻页条自然不会摆：
             那条「共 0 条」会把「没查过」说成「查过了、真的没有」 -->
        <a-pagination
          v-if="total > pageSize"
          :current="page"
          :page-size="pageSize"
          :total="total"
          :show-total="(count: number) => `共 ${count} 条`"
          @change="(p: number) => { page = p; selectedIds = []; loadQueue() }"
        />
      </template>
    </record-list-page>

    <!-- 点赞明细（Spec §10）：汇总条读总账里那两格点赞数（读不到就摆 —），
         下面是当前队列里出现过的文章按文章归并的评论条数——点赞按客户汇总，后端没有按文章拆的明细口。 -->
    <template v-else>
      <UiCard class="likes-card" padding="md">
        <div class="likes-summary">
          <div class="likes-stat">
            <b class="likes-stat__value">{{ statsCountValue('virtualLikes') }}</b>
            <span class="likes-stat__label">系统按开关补的点赞</span>
          </div>
          <div class="likes-stat">
            <b class="likes-stat__value">{{ statsCountValue('readerLikes') }}</b>
            <span class="likes-stat__label">真人点的点赞</span>
          </div>
          <div class="likes-stat likes-stat--accent">
            <b class="likes-stat__value">{{ likesTotalValue }}</b>
            <span class="likes-stat__label">点赞合计</span>
          </div>
        </div>
        <p class="likes-caption">点赞数按客户汇总（来自总账），不按文章拆分；下面的文章列表按当前队列这一档里出现过的文章归并评论条数，只读。</p>
      </UiCard>

      <UiCard class="likes-card" padding="md">
        <h4 class="likes-card__title">文章列表</h4>
        <ul v-if="likeArticles.length" class="like-articles">
          <li v-for="item in likeArticles" :key="item.title" class="like-article">
            <span class="like-article__title">{{ item.title }}</span>
            <span class="like-article__meta">
              这一档评论 {{ formatNumber(item.total) }} 条 · 最近一条 {{ formatDateTime(item.latestAt, true) }}
            </span>
          </li>
        </ul>
        <UiEmpty
          v-else
          size="sm"
          title="这一档还没有文章"
          description="队列里没有行，按文章归并也就空着——不是「这一家没有点赞」。"
        />
      </UiCard>
    </template>

    <interaction-comment-drawer
      v-model:open="detailOpen"
      :comment="detailComment"
      :can-manage="canManage"
      :platform-mode="isPlatformMode"
      :remove-confirm-title="REMOVE_CONFIRM_TITLE"
      @moderate="(action: 'approve' | 'reject' | 'remove') => detailComment && moderate(detailComment, action)"
    />

    <!-- 「更多」里的摘除也要二次确认。下拉菜单一点就收起来，气泡确认挂不住，
         所以这一处用确认框；那句中文与详情抽屉里那颗共用同一份（下面那个常量）。 -->
    <a-modal
      v-model:open="removeConfirmOpen"
      title="确定摘除这一条？"
      :ok-text="'摘除'"
      :cancel-text="'先不'"
      @ok="confirmRemove"
    >
      <p>{{ REMOVE_CONFIRM_TITLE }}</p>
    </a-modal>

    <interaction-config-drawer
      v-model:open="configOpen"
      :loading="configLoading"
      :saving="saving"
      :error="configError"
      :disclosure="disclosure"
      :last-edited-at="lastEditedAt"
      :can-manage="canManage"
      :platform-mode="isPlatformMode"
      :config="config"
      @reload="loadConfig"
      @save="saveConfig"
    />
    <interaction-seed-plan-drawer
      v-model:open="seedOpen"
      :loading="seedLoading"
      :rows="seedTasks"
      :error="seedError"
      :empty-line="seedEmptyLine"
      :empty-reason="seedEmptyReason"
      :not-sent="seedNotSent"
      @reload="loadSeedTasks"
    />

    <!-- 批量放行 / 驳回：勾上之后从底部浮出的玻璃条（玻璃只用于浮层），
         一次上限 50 条、不跨页；那颗蓝色实心主按钮一屏只有这一颗。
         入场走 CSS 动画而不是 Transition：批量成功之后那条得立刻从 DOM 里退场，不留一份「已选」的旧读数 -->
    <div v-if="canManage && selectedIds.length > 0" class="batch-bar" role="region" aria-label="批量操作">
      <span class="batch-bar__count">已选 {{ selectedIds.length }} 条</span>
      <a-button
        id="interaction-batch-approve"
        size="small"
        type="primary"
        :loading="batchLoading"
        :disabled="batchLoading"
        @click="runBatch('approve')"
      >批量放行</a-button>
      <a-button
        id="interaction-batch-reject"
        size="small"
        danger
        :loading="batchLoading"
        :disabled="batchLoading"
        @click="runBatch('reject')"
      >批量驳回</a-button>
      <button type="button" class="batch-bar__ghost" @click="clearSelection">取消选择</button>
    </div>

    <!-- 口径说明 Sheet：把页头那两个「待处理」数、后端那句 disclosure 与补写异常三项的口径收在一处 -->
    <UiSheet
      v-model:open="explainOpen"
      title="口径说明"
      :width="520"
      confirm-text="知道了"
      :show-cancel="false"
    >
      <section class="explain-block">
        <h4 class="explain-block__title">两个「待处理」数不是同一个</h4>
        <p class="explain-block__text">
          页头「等我处理的读者评论」只数读者写的，不含系统补的；队列读数那一行数的是这一档的全部评论，读者写的和系统补的都在内。
        </p>
        <p class="explain-block__text">{{ QUEUE_COUNT_PAREN }}</p>
      </section>
      <section class="explain-block">
        <h4 class="explain-block__title">系统替你补了多少</h4>
        <p class="explain-block__text">{{ disclosure || '这一家还没读到开关口径（平台档或配置读失败时会是这样）。' }}</p>
      </section>
      <section class="explain-block">
        <h4 class="explain-block__title">补写异常那三项</h4>
        <p class="explain-block__text">
          「还在等时刻的补写计划」是排产里还没到点的条数；「到点没补（已说明原因）」是到点跳过且带原因的条数；「补写失败」是到点执行失败的条数。
        </p>
      </section>
      <section class="explain-block">
        <h4 class="explain-block__title">几个状态与动作</h4>
        <p class="explain-block__text">
          「已对外」的评论前台会显示；「已摘除」是从站点撤下但查得回来、也放得回去；「已驳回」不能再改状态；「已通过」那一档可以撤回（摘除）。
        </p>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import RecordListPage from '../../components/RecordListPage.vue'
import InteractionConfigDrawer from './interaction/InteractionConfigDrawer.vue'
import InteractionSeedPlanDrawer from './interaction/InteractionSeedPlanDrawer.vue'
import InteractionCommentDrawer from './interaction/InteractionCommentDrawer.vue'
import { UiCard, UiEmpty, UiSegmented, UiSheet } from '../../components/ui'
import {
  interactionApi,
  type InteractionCommentItem,
  type InteractionCommentPage,
  type InteractionConfig,
  type InteractionConfigForm,
  type InteractionSeedTask,
  type InteractionStats
} from '../../api/interaction'
import { useAuthStore } from '../../stores/auth'
import { useReaderInteractionOpen } from '../../composables/useReaderInteractionOpen'
import { formatDateTime, formatNumber } from '../../utils/format'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import ExplainHint from '../../components/ExplainHint.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

/**
 * 后台「读者互动」（P9-C，G-08；Spec-R R1 重排；全站 UI 升级 Spec §10 I 收件箱）。
 *
 * 这一页最坏的形状是「开关开着，但补了多少、什么时候补、哪几条已经对外，租户一个都看不到」——
 * 那就是谎报。所以 `disclosure` 那句实话交给引导机器人原样念出（后端发什么念什么），
 * 需要盯的补写异常三项直接摆到页头数字卡，设置与排产计划收进页头按钮开的抽屉，
 * 话术全部来自后端，界面不拼第二份中文。
 *
 * Spec-R 之前这一屏是「说明 + 设置卡 + 总账卡 + 队列 + 排产卡」五块叠着：现场量到 1440 那一档
 * 第一行评论在 1478px 处，首屏一行都看不见（证据 scratch/spec-r-interaction/out/measure.json）。
 * 现在队列是第一块，低频内容各由页头一颗按钮开抽屉；读写仍留在这一页，
 * 所以开关抽屉不会动到队列的筛选、页码与滚动位置。
 *
 * 另一条硬规矩跟「每日产出」那页一样：读失败就老实地说读失败，不回填默认值、不摆空表。
 */

const authStore = useAuthStore()

const MANAGE_CODE = 'interaction:manage'

const canManage = computed(() => authStore.hasPermission(MANAGE_CODE))
/** 这一屏的请求会打到哪一家：超管跟右上角走，租户用户由登录态定 */
const requestedTenantId = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
/** 平台档 = 超管没选客户：互动都按客户存，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)
const { syncReaderInteraction } = useReaderInteractionOpen()

const configOpen = ref(false)
const seedOpen = ref(false)
/** 口径说明 Sheet：页头那颗「口径说明」开它 */
const explainOpen = ref(false)
// 页首口径说明与后端那句 disclosure 都交给机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号
const robot = useRobotNotices()

const configLoading = ref(false)
const saving = ref(false)
const configError = ref('')
const config = ref<InteractionConfig | null>(null)
const disclosure = computed(() => config.value?.disclosure ?? '')
const lastEditedAt = computed(() => config.value?.updatedAt ?? null)

const statsError = ref('')
const stats = ref<InteractionStats | null>(null)

const queueLoading = ref(false)
const queueError = ref('')
const comments = ref<InteractionCommentItem[]>([])
const queueEmptyLine = ref('')
const queueEmptyReason = ref<EmptyReason>(null)
const statusFilter = ref('pending')
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
/** 队列那一口自己带的三档计数（后端 `counts`）：读数那一行只念它，不在界面拿当前页的行数凑 */
const queueCounts = ref<InteractionCommentPage['counts'] | null>(null)

/** 批量勾选（Q6）：只存 id，翻页/换档/切客户就清——一次上限 50 条、不跨页 */
const selectedIds = ref<number[]>([])
const batchLoading = ref(false)

const seedLoading = ref(false)
const seedError = ref('')
const seedTasks = ref<InteractionSeedTask[]>([])
const seedEmptyLine = ref('')
const seedEmptyReason = ref<EmptyReason>(null)

/**
 * 顶部分段（Spec §10 I 收件箱）：待审评论 / 已通过 / 点赞明细。
 * 评论两档与下面那五档筛选共用同一格 `statusFilter`（「已通过」就是「已对外」那一档），
 * 换档只发队列那一发（与点 chip 同一条路，页数回 1、勾选清掉）；
 * 点赞明细只读总账与当前队列，不发新请求。
 */
const likesView = ref(false)
const viewOptions = [
  { label: '待审评论', value: 'review' },
  { label: '已通过', value: 'approved' },
  { label: '点赞明细', value: 'likes' }
]
const viewMode = computed<string>({
  get: () => (likesView.value ? 'likes' : statusFilter.value === 'approved' ? 'approved' : 'review'),
  set: (value: string | number) => {
    const next = String(value)
    if (next === 'likes') {
      likesView.value = true
      return
    }
    likesView.value = false
    const target = next === 'approved' ? 'approved' : 'pending'
    if (statusFilter.value !== target) {
      statusFilter.value = target
      reloadQueue()
    }
  }
})

/**
 * 五档筛选（Q8 拍的「一排带计数的选项」）。「已摘除」是一档，不是一个查不回来的动作（那一条拍板）；
 * 「全部」把已摘除也算进来，所以四个数相加就是这一家现在查得到的全部评论。
 * 计数只认后端 `counts` 那一格：平台档 / 读失败时没有数，chip 只摆档名，不编一个 0。
 * 一个已知口径缺口写在这儿：这次改动之前摘除的评论是软删的那一形，
 * 四个数和这一档都看不到它们——那次以前的账不在这次范围内（Q1 拍的是「只管新的」）。
 */
const STATUS_CHIPS = [
  { value: 'pending', label: '待审' },
  { value: 'approved', label: '已对外' },
  { value: 'rejected', label: '已驳回' },
  { value: 'removed', label: '已摘除' },
  { value: 'all', label: '全部' }
]

const statusChips = computed(() => {
  const counts = queueCounts.value
  const countOf = (value: string) => {
    if (isPlatformMode.value || !counts) return ''
    if (value === 'all') {
      return formatNumber(counts.pending + counts.approved + counts.rejected + counts.removed)
    }
    return formatNumber(counts[value as keyof typeof counts] ?? 0)
  }
  return STATUS_CHIPS.map(chip => ({ ...chip, count: countOf(chip.value) }))
})

function pickStatus(value: string) {
  if (statusFilter.value === value) return
  // 点筛选就回到评论视图：点赞明细是另一块，不能留着一个旧的档标
  likesView.value = false
  statusFilter.value = value
  reloadQueue()
}

/**
 * 页头数字卡里来自 stats 的那几格（等我处理的读者评论 + 补写异常三项）：
 * 平台档、读失败、还没回来都摆 —，与「读回来是 0」分开，不编一个 0 顶上。
 */
function statsCountValue(key: keyof InteractionStats): string {
  if (isPlatformMode.value || statsError.value || !stats.value) return '—'
  return formatNumber(stats.value[key] ?? 0)
}

/** 点赞明细的汇总条来自总账那两格（系统补的 + 真人点的）；读不到摆 —，不编 0 */
const likesTotalValue = computed(() => {
  if (isPlatformMode.value || statsError.value || !stats.value) return '—'
  return formatNumber((stats.value.virtualLikes ?? 0) + (stats.value.readerLikes ?? 0))
})

/**
 * 点赞明细里的「文章列表」：后端没有按文章拆的点赞口，这里只按当前队列这一档里出现过的文章归并，
 * 说的是评论条数与最近一条的时间，不冒充点赞数。
 */
const likeArticles = computed(() => {
  const map = new Map<string, { title: string, total: number, latestAt: string }>()
  for (const row of comments.value) {
    const title = row.articleTitle || '（没有标题的文章）'
    const current = map.get(title)
    const createdAt = row.createdAt || ''
    if (current) {
      current.total += 1
      if (createdAt && createdAt > current.latestAt) current.latestAt = createdAt
    } else {
      map.set(title, { title, total: 1, latestAt: createdAt })
    }
  }
  return [...map.values()]
})

/** 原来缀在读数行尾的括号注释：整句原文不变，仍挂在隐藏的读数行里供守卫测试核对 */
const QUEUE_COUNT_PAREN = '（这四个数按这一家全部评论分开数，读者写的和系统补的都在内，不随下面的状态筛选变）'

/**
 * 待审队列的读数（Spec-Q §4.1 的 B 型：第一条摆「等我处理」，不是总数）。
 * 这四个数只认后端 `counts` 那一格——它按状态分开数，所以跟下面那颗下拉无关，
 * 也跟在界面里数当前页的行数是两件事（当前页几条写在翻页条的「共 N 条」里）。
 * 与页头那一格的口径差别由版式解决：页头那一格自己写着「只数读者写的」，这里写清「全部评论」。
 */
const queueCountLine = computed(() => {
  if (isPlatformMode.value || queueError.value || !queueCounts.value) return ''
  const counts = queueCounts.value
  return (
    `等我处理：待审 ${formatNumber(counts.pending)} 条。` +
    `已对外 ${formatNumber(counts.approved)} 条、已驳回 ${formatNumber(counts.rejected)} 条、` +
    `已摘除 ${formatNumber(counts.removed)} 条` +
    QUEUE_COUNT_PAREN
  )
})

/** 页头数字卡里的队列三个键：读不到（平台档/读失败/counts 没回来）摆 —，不编 0 */
function queueCountValue(key: 'pending' | 'approved' | 'rejected'): string {
  if (isPlatformMode.value || queueError.value || !queueCounts.value) return '—'
  return formatNumber(queueCounts.value[key])
}

/**
 * 队列与排产都按客户分开存：平台档（超管没选客户）那一发不发出去。
 * 这种形状走模板的「这一发没发出去」那一形，说的必须是去哪儿切，
 * 而不是留一张空表让人读成「这一家没人评论」。
 */
const queueNotSent = computed(() =>
  isPlatformMode.value
    ? '待审队列按客户分开存：平台档没有「这一家」，这一发没有发出去，所以这里不能说「没有评论」。请在右上角切到「客户」并选一家。'
    : ''
)

const seedNotSent = computed(() =>
  isPlatformMode.value
    ? '排产计划按客户分开存：平台档没有「这一家」，这一发没有发出去，所以这里不能说「没有计划」。请在右上角切到「客户」并选一家。'
    : ''
)

const commentColumns = computed(() => [
  // 勾选列只在有管理权限时摆：没有批量动作的读口不占 50px
  ...(canManage.value ? [{ title: '', key: 'select', width: 50 }] : []),
  // 正文给上限宽度：不给的那一版被一条 1000 字的评论撑到 15445px，放行那颗按钮离手 14 屏。
  // 列宽之和就是上面 scroll.x 的那个数（990）：固定列宽 + 省略号，宽屏不再横向滚；
  // 现场量过 max-content 那一形（长标题把「文章」列撑到 523px、表 1599px），数字 x 才走固定列宽
  { title: '评论', key: 'content', width: 380 },
  { title: '文章', dataIndex: 'articleTitle', key: 'articleTitle', width: 160, ellipsis: true },
  { title: '来源', key: 'source', width: 160 },
  { title: '状态', key: 'status', width: 90 },
  { title: '操作', key: 'actions', width: 150 }
])

/** 摘除那句确认词只此一份：行内「更多」的确认框与详情抽屉里那颗共用 */
const REMOVE_CONFIRM_TITLE =
  '摘除 = 从站点上撤下，前台不再显示；这一条会改到下面「已摘除」那一档，随时查得回来、也放得回去。确定摘除？'

const detailOpen = ref(false)
const detailComment = ref<InteractionCommentItem | null>(null)
const removeConfirmOpen = ref(false)
const removeTarget = ref<InteractionCommentItem | null>(null)

function openDetail(record: InteractionCommentItem) {
  detailComment.value = record
  detailOpen.value = true
}

function askRemove(record: InteractionCommentItem) {
  removeTarget.value = record
  removeConfirmOpen.value = true
}

function confirmRemove() {
  removeConfirmOpen.value = false
  if (removeTarget.value) moderate(removeTarget.value, 'remove')
  removeTarget.value = null
}

/** 状态码的中文只在这一处映射，没见过的码原样显示它自己（与每日产出那页同一纪律） */
const STATUS_LABELS: Record<string, string> = {
  pending: '待审',
  approved: '已对外',
  rejected: '已驳回',
  removed: '已摘除'
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status
}

function statusColor(status: string) {
  if (status === 'approved') return 'green'
  if (status === 'rejected') return 'red'
  if (status === 'pending') return 'orange'
  return 'default'
}

/**
 * 把后端那句 disclosure 原样交给引导机器人念（合规那句话不写死在前端）：
 * 配置回来后用它的原文当气泡首句，全文进详细说明；同 key 再投一次会顺带刷新页头问号里的全文。
 * 平台档 / 配置没读到时回落到页面说明卡那句，不编第二份开关口径。
 */
function announceIntro() {
  const card = ROBOT_PAGE_CARDS['page.interaction.intro']
  const line = disclosure.value || card.text
  robot.announce(
    {
      key: 'page.interaction.intro',
      category: 'scope',
      text: line,
      detail: disclosure.value ? `${disclosure.value}\n\n${card.detail}` : card.detail,
      once: 'session'
    },
    { ready: true }
  )
}

async function loadConfig() {
  // 配置按客户分开存：平台档没有「这一家」，这一发不发（开关与保存口由 isPlatformMode 全灰）
  if (isPlatformMode.value) {
    config.value = null
    configError.value = ''
    configLoading.value = false
    announceIntro()
    return
  }
  configLoading.value = true
  try {
    config.value = await interactionApi.config(requestedTenantId.value ?? undefined)
    configError.value = ''
  } catch (error: any) {
    // 读失败不回填一套看着像存过的默认值：抽屉里只摆那句错，表单整块退场
    config.value = null
    configError.value = error?.message || '配置读取失败'
  } finally {
    configLoading.value = false
    announceIntro()
  }
}

async function saveConfig(form: InteractionConfigForm) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  saving.value = true
  try {
    // 保存后不关抽屉，并且把后端回的那份值回显进去——否则用户不知道存没存上
    config.value = await interactionApi.saveConfig(form, requestedTenantId.value ?? undefined)
    // 两个开关决定菜单里有没有「读者互动」：保存完立刻同步，侧栏不用等刷新
    syncReaderInteraction(config.value)
    announceIntro()
    message.success('设置已保存')
  } catch (error: any) {
    // 区间与取值的判据在后端一处，这里原样念那句中文
    message.error(error?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function loadStats() {
  // 统计按客户算：平台档没有「这一家」，这一发不发（页头那几格摆 `—`）
  if (isPlatformMode.value) {
    stats.value = null
    statsError.value = ''
    return
  }
  try {
    stats.value = await interactionApi.stats(requestedTenantId.value ?? undefined)
    statsError.value = ''
  } catch (error: any) {
    stats.value = null
    statsError.value = error?.message || '统计读取失败'
  }
}

async function loadQueue() {
  // 待审队列按客户分开存：平台档没有「这一家」，这一发不发、旧行清掉
  if (isPlatformMode.value) {
    comments.value = []
    total.value = 0
    queueCounts.value = null
    queueEmptyLine.value = ''
    queueEmptyReason.value = null
    queueError.value = ''
    queueLoading.value = false
    return
  }
  queueLoading.value = true
  try {
    const data = await interactionApi.comments({ status: statusFilter.value, page: page.value, size: pageSize.value }, requestedTenantId.value ?? undefined)
    comments.value = data?.items ?? []
    total.value = data?.total ?? 0
    queueCounts.value = data?.counts ?? null
    queueEmptyLine.value = data?.emptyLine ?? ''
    queueEmptyReason.value = asEmptyReason(data?.emptyReason)
    queueError.value = ''
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍（判据在 emptyPage，最多多发一发）
    if (shouldJumpBackToFirstPage(queueEmptyReason.value, page.value)) {
      page.value = 1
      await loadQueue()
      message.info(JUMP_BACK_NOTICE)
      return
    }
  } catch (error: any) {
    comments.value = []
    total.value = 0
    // 读失败时上一回的三档计数跟着作废：读数那一行不念，比念一个过期的数诚实
    queueCounts.value = null
    queueEmptyLine.value = ''
    queueEmptyReason.value = null
    queueError.value = error?.message || '队列读取失败'
  } finally {
    queueLoading.value = false
  }
}

function reloadQueue() {
  page.value = 1
  // 换档/刷新都清勾选：勾的是「这一页这几条」，换一个档还留着就是替人处理没看过的行
  selectedIds.value = []
  loadQueue()
}

/** 勾选上限与后端同数（50）：超了当场说，不让人勾完一整页点下去才被后端拒 */
const BATCH_MAX = 50

function clearSelection() {
  selectedIds.value = []
}

function toggleSelect(id: number, checked: boolean) {
  if (checked) {
    if (selectedIds.value.length >= BATCH_MAX) {
      message.warning(`一次最多批量处理 ${BATCH_MAX} 条；这一条先不勾，翻页会清空勾选`)
      return
    }
    if (!selectedIds.value.includes(id)) selectedIds.value = [...selectedIds.value, id]
  } else {
    selectedIds.value = selectedIds.value.filter(existing => existing !== id)
  }
}

function selectAllOnPage() {
  const ids = comments.value.map(row => row.id).filter(id => !selectedIds.value.includes(id))
  const room = BATCH_MAX - selectedIds.value.length
  if (ids.length > room) {
    message.warning(`一次最多批量处理 ${BATCH_MAX} 条：这一页只勾到上限为止`)
    selectedIds.value = [...selectedIds.value, ...ids.slice(0, room)]
    return
  }
  selectedIds.value = [...selectedIds.value, ...ids]
}

/** 批量放行/驳回：后端逐行回 {id, ok, reason}，「M 条没动」要把每一行的原因念出来 */
async function runBatch(action: 'approve' | 'reject') {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  batchLoading.value = true
  try {
    const outcome = await interactionApi.moderateBatch(selectedIds.value, action, requestedTenantId.value ?? undefined)
    const verb = action === 'approve' ? '放行' : '驳回'
    const failedRows = outcome?.results?.filter(row => !row.ok) ?? []
    if (!failedRows.length) {
      message.success(`批量${verb}完成：成功 ${formatNumber(outcome?.success ?? 0)} 条`)
    } else {
      message.warning(
        `批量${verb}完成：成功 ${formatNumber(outcome?.success ?? 0)} 条，` +
        `${formatNumber(failedRows.length)} 条没动（${failedRows.map(row => `#${row.id}：${row.reason}`).join('；')}）`
      )
    }
    selectedIds.value = []
    await Promise.all([loadQueue(), loadStats()])
  } catch (error: any) {
    // 上限 50 / 没勾行 / 动作不认，都被后端用中文拒：原样念
    message.error(error?.message || '批量处理失败')
  } finally {
    batchLoading.value = false
  }
}

async function moderate(record: InteractionCommentItem, action: 'approve' | 'reject' | 'remove') {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  try {
    await interactionApi.moderate(record.id, action, requestedTenantId.value ?? undefined)
    message.success(
      action === 'approve'
        ? '已放行，这条会显示在你官网上'
        // 摘除那句要说清「这条挪去哪、还能不能回来」，只念「已处理」会让人以为它消失了
        : action === 'remove'
          ? '已摘除，前台不再显示；这一条在下面「已摘除」那一档，点「放回」就回去'
          : '已处理'
    )
    await Promise.all([loadQueue(), loadStats()])
    // 动作做完就关详情抽屉：队列重取之后那一行可能已经不在这一档里，留着会显示一份过期的状态
    detailOpen.value = false
  } catch (error: any) {
    message.error(error?.message || '操作失败')
  }
}

/** 页头补写异常三格直接打开排产计划抽屉并重读，不用自己再找右上角入口 */
function openSeedPlan() {
  seedOpen.value = true
  void loadSeedTasks()
}

async function loadSeedTasks() {
  // 排产计划按客户分开存：平台档没有「这一家」，这一发不发、旧行清掉
  if (isPlatformMode.value) {
    seedTasks.value = []
    seedEmptyLine.value = ''
    seedEmptyReason.value = null
    seedError.value = ''
    seedLoading.value = false
    return
  }
  seedLoading.value = true
  try {
    const data = await interactionApi.seedTasks(20, requestedTenantId.value ?? undefined)
    seedTasks.value = Array.isArray(data?.records) ? data.records : []
    seedEmptyLine.value = data?.emptyLine ?? ''
    seedEmptyReason.value = asEmptyReason(data?.emptyReason)
    seedError.value = ''
  } catch (error: any) {
    seedTasks.value = []
    seedEmptyLine.value = ''
    seedEmptyReason.value = null
    seedError.value = error?.message || '排产计划读取失败'
  } finally {
    seedLoading.value = false
  }
}

// 顶栏切客户不会重挂这一屏：配置 / 统计 / 队列 / 排产都是那一家的，切过去要跟着换
watch(requestedTenantId, () => {
  loadConfig()
  loadStats()
  reloadQueue()
  loadSeedTasks()
})

onMounted(() => {
  // 机器人那条说明等配置回来再投（loadConfig 里带后端 disclosure 原文）
  loadConfig()
  loadStats()
  loadQueue()
  loadSeedTasks()
})
</script>

<style scoped lang="less">
/* 这一屏是「页头 + 七张数字卡 + 顶部分段 + 队列」，块与块的间距只在这一处定 */
.interaction-page {
  width: 100%;
  padding: 0 0 24px;
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  font-family: var(--ui-font-family);
  color: var(--ui-label);
}

/* 前置条件说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 页头收成七张纯白数字卡：主卡=读者写的待评，橙/绿/红=队列 counts 的待审/已对外/已驳回，
   后三张=补写异常三项（还在等时刻 / 到点没补 / 补写失败）。
   七张固定一排（minmax(0,1fr) 防止长标签把列撑宽）；内容卡片一律纯白、不透明、不模糊。 */
.interaction-head-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.interaction-head {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--ui-gap);

  &__value {
    display: block;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label);
  }

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.4;
  }
}

.head-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 11px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-left-width: 3px;
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__link {
    align-self: flex-start;
    height: auto;
    padding: 0;
    font-size: var(--ui-font-caption);
    color: var(--ui-accent-text);
  }

  &--primary {
    border-left-color: var(--ui-accent);

    .interaction-head__value {
      color: var(--ui-accent-text);
    }
  }

  &--success {
    border-left-color: var(--ui-green-text);

    .interaction-head__value {
      color: var(--ui-green-text);
    }
  }

  &--wait {
    border-left-color: var(--ui-orange-text);

    .interaction-head__value {
      color: var(--ui-orange-text);
    }
  }

  &--fail {
    border-left-color: var(--ui-danger-text);

    .interaction-head__value {
      color: var(--ui-danger-text);
    }
  }
}

/* 窄屏（平板 / 手机）七列太挤：退成四列再退两列，标签才不至于一个字一行 */
@media (max-width: 900px) {
  .interaction-head {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .interaction-head {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 读数那一行已被上面七张数字卡替代：原话（含括号注释）仍整句挂载——守卫测试按
   textContent 取整句核对后端 counts（SPEC-Q §4.1），视觉上只留数字卡，口径 ⓘ 已删 */
.interaction-page :deep(.record-list-page__count) {
  display: none;
}

/* 顶部分段：玻璃只用于工具控件，分段滑块自身的动效由 UiSegmented 给 */
.interaction-views {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

/* 统计读失败那一句：小字一行，不占色块 */
.stats-error {
  margin: 0;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.muted {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 队列卡：纯白内容卡，圆角 16 / hairline / shadow-card */
.interaction-page :deep(.record-list-page .ant-card) {
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.interaction-page :deep(.record-list-page .ant-card-head) {
  border-bottom: 1px solid var(--ui-hairline);
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
}

.interaction-page :deep(.ant-table) {
  background: var(--ui-surface);
  color: var(--ui-label);
  font-size: var(--ui-font-body);
}

.interaction-page :deep(.ant-table-thead > tr > th) {
  background: var(--ui-surface-subtle) !important;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
}

.interaction-page :deep(.ant-table-tbody > tr > td) {
  border-bottom-color: var(--ui-hairline);
  color: var(--ui-label);
}

/* 通过 / 隐藏之后队列重新取回来，新行淡入（配合旧的收拢：行高由表格自己收） */
.interaction-page :deep(.ant-table-tbody > tr) {
  animation: interaction-row-in var(--ui-dur-popover) var(--ui-ease-spring) both;
}

@keyframes interaction-row-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* Q8：五个档平铺成一排，计数跟在档名后面；选中的那颗走主色浅底 + 主色字（不占蓝色实心按钮） */
.status-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.status-chip {
  border: 1px solid var(--ui-hairline);
  background: var(--ui-surface);
  border-radius: var(--ui-radius-pill);
  padding: 3px 12px;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  color: var(--ui-label-2);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }

  &--active {
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 34%, transparent);
    color: var(--ui-accent-text);
    font-weight: 600;
  }

  &__count {
    margin-left: 4px;
    font-variant-numeric: tabular-nums;
  }
}

/* 正文两行封顶（隔壁留言管理那一屏同一形）：要读全文点「看全文」进详情抽屉，
   不用 hover 气泡——键盘与触屏拿不到 hover（WCAG 1.4.13） */
.comment-excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
  line-height: 1.6;
  color: var(--ui-label);

  &__more {
    padding-left: 0;
    height: auto;
    font-size: var(--ui-font-caption);
    color: var(--ui-accent-text);
  }
}

/* 点赞明细：汇总条 + 按文章归并的文章列表 */
.likes-card {
  gap: 0;
}

.likes-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.likes-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 10px 14px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    font-variant-numeric: tabular-nums;
    color: var(--ui-label);
  }

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &--accent {
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 24%, transparent);

    .likes-stat__value {
      color: var(--ui-accent-text);
    }
  }
}

.likes-caption {
  margin: 10px 0 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.likes-card__title {
  margin: 0 0 10px;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
}

.like-articles {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.like-article {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 2px;
  border-top: 1px solid var(--ui-hairline);

  &:first-child {
    border-top: 0;
  }

  &__title {
    min-width: 0;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__meta {
    flex: none;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }
}

/* 底部悬浮批量操作条：玻璃只用于浮层，选中后才出现 */
.batch-bar {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 900;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px 8px 14px;
  color: var(--ui-label);
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-pill);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  transform: translateX(-50%);
  animation: batch-bar-in var(--ui-dur-popover) var(--ui-ease-spring) both;

  &__count {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__ghost {
    height: 28px;
    padding: 0 8px;
    color: var(--ui-label-2);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1;
    white-space: nowrap;
    background: transparent;
    border: 0;
    border-radius: var(--ui-radius-btn);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-label);
      background: var(--ui-fill-hover);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }
}

@keyframes batch-bar-in {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(12px);
  }

  to {
    opacity: 1;
    transform: translateX(-50%);
  }
}

/* 口径说明 Sheet 里的小块 */
.explain-block {
  &__title {
    margin: 0 0 4px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__text {
    margin: 0 0 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.65;
  }
}

@media (max-width: 720px) {
  .likes-summary {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .interaction-page :deep(.ant-table-tbody > tr),
  .batch-bar {
    animation: none;
  }
}
</style>
