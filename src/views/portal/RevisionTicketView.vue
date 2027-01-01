<template>
  <div class="revision-ticket-page">
    <!-- 「这一页做什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <!-- 玻璃工具条（玻璃只用在顶部工具条与浮层）：状态分段 = 全部 + 后端 /portal/tickets/options 的真实状态 -->
    <div class="ticket-toolbar">
      <UiSegmented v-model="statusTab" :options="statusTabOptions" size="md" aria-label="工单状态" />
      <a-select
        v-model:value="pageFilter"
        class="toolbar-select toolbar-select--page"
        allow-clear
        show-search
        option-filter-prop="label"
        placeholder="全部页面"
        :options="pageOptions"
        @change="loadTickets"
      />
      <span class="toolbar-spacer"></span>
      <a-button :loading="loading" :disabled="loading" @click="reload">刷新</a-button>
      <a-button @click="openSessionModal">预览链接</a-button>
    </div>

    <!-- 页面清单读不到只说明一行，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="pagesNote" class="scope-hint">{{ pagesNote }}</p>

    <!-- 空档：这一屏的空会被读成「这一家没提过改版」，三种空只认后端答（M-P73）；这一屏永不摆新建入口 -->
    <UiCard v-if="!tickets.length" class="ticket-empty-card" padding="md">
      <div v-if="loading" class="ticket-skeletons" aria-hidden="true">
        <div v-for="n in 4" :key="n" class="ticket-skeleton"></div>
      </div>
      <empty-list-hint
        v-else
        :loading="loading"
        :read-failed="readFailed"
        :retry="loadTickets"
        :empty-line="emptyLine"
        :empty-reason="emptyReason"
      />
    </UiCard>

    <!-- 收件箱式双栏：左 320px 工单清单，右工单详情与处理时间线 -->
    <a-spin v-else :spinning="loading">
      <div class="ticket-board">
        <UiCard class="ticket-list-card" padding="none">
          <div ref="listRef" class="ticket-list">
            <!-- 选中高亮块：跟着选中的那一行迁移（与 UiSegmented 同一手法） -->
            <span
              class="ticket-list__thumb"
              :class="{ 'is-ready': highlight.ready }"
              :style="thumbStyle"
              aria-hidden="true"
            />
            <button
              v-for="record in tickets"
              :key="record.id"
              type="button"
              class="ticket-item"
              :class="{ 'is-active': selectedId === record.id }"
              :aria-pressed="selectedId === record.id"
              :aria-label="`审阅工单 #${record.id}`"
              @click="openTicket(record.id)"
            >
              <span class="ticket-item__dot" :class="`is-${statusTone(record.status)}`" aria-hidden="true" />
              <span class="ticket-item__main">
                <span class="ticket-item__row">
                  <span class="ticket-item__status" :class="`is-${statusTone(record.status)}`">
                    {{ options.statuses[record.status] || record.status }}
                  </span>
                  <span class="ticket-item__id">#{{ record.id }}</span>
                  <span class="ticket-item__time">{{ formatDateTime(record.createdAt) }}</span>
                </span>
                <span class="ticket-item__title">{{ record.clientText || '—' }}</span>
                <span class="ticket-item__meta">
                  <span class="ticket-item__site">{{ record.pageId != null ? pageTitle(record.pageId) : '—' }}</span>
                  <span v-if="record.blockInstanceId" class="ticket-item__block">{{ blockName(record.blockKey) }}</span>
                  <span v-else class="ticket-item__flag">未定位区块</span>
                  <span v-if="record.source === 'admin'" class="ticket-item__flag">运营代录</span>
                  <span v-if="intentOf(record)" class="ticket-item__intent">
                    动作：{{ options.intents[intentOf(record) as string] || intentOf(record) }}
                  </span>
                </span>
              </span>
            </button>
          </div>
        </UiCard>

        <UiCard class="ticket-detail-card" padding="md">
          <div v-if="ticketLoading" class="ticket-detail__loading" aria-hidden="true">
            <div class="ticket-skeleton ticket-skeleton--title"></div>
            <div class="ticket-skeleton"></div>
            <div class="ticket-skeleton"></div>
          </div>

          <template v-else-if="ticket">
            <header class="ticket-detail__head">
              <div class="ticket-detail__names">
                <h2 class="ticket-detail__title">{{ ticketTitle }}</h2>
                <p class="ticket-detail__sub">
                  {{ pageTitle(ticket.pageId) }} · {{ blockName(ticket.blockKey) }}（{{ ticket.blockInstanceId || '未定位' }}）
                </p>
              </div>
              <!-- 状态变化徽标淡入：换状态时旧徽标退场、新徽标淡入 -->
              <Transition name="status-badge" mode="out-in">
                <span :key="ticket.status" class="status-pill" :class="`is-${statusTone(ticket.status)}`">
                  <i class="status-pill__dot" aria-hidden="true"></i>
                  {{ options.statuses[ticket.status] || ticket.status }}
                </span>
              </Transition>
            </header>

            <div class="ticket-quote">
              <span class="ticket-quote__label">客户原话</span>
              <p class="ticket-quote__text">{{ ticket.clientText || '—' }}</p>
            </div>

            <a-alert
              v-if="!ticket.blockInstanceId"
              class="ticket-alert"
              type="warning"
              show-icon
              message="这条工单没有定位到具体区块，AI 起草会被后端直接拒掉（让模型猜「你说的是哪一块」，猜错的代价比不改高）"
            />

            <a-alert
              v-if="ticket.errorMessage"
              class="ticket-alert"
              type="error"
              show-icon
              :message="`上次处理结果：${ticket.errorMessage}`"
            />

            <!-- 处理时间线：只念工单里真实发生过的时刻（提交 / 上次处理 / 草稿），不另编事件 -->
            <section class="ticket-timeline" aria-label="处理时间线">
              <h3 class="ticket-section-title">处理时间线</h3>
              <ol class="ticket-timeline__list">
                <li v-for="item in timeline" :key="item.key" class="ticket-timeline__item" :class="`is-${item.tone}`">
                  <span class="ticket-timeline__dot" aria-hidden="true"></span>
                  <div class="ticket-timeline__body">
                    <div class="ticket-timeline__row">
                      <b class="ticket-timeline__name">{{ item.title }}</b>
                      <span class="ticket-timeline__time">{{ formatDateTime(item.time) }}</span>
                    </div>
                    <p v-if="item.desc" class="ticket-timeline__desc">{{ item.desc }}</p>
                  </div>
                </li>
              </ol>
            </section>

            <!-- AI 起草：先估算、再显式确认；整屏只留这一颗蓝色实心主按钮「让 AI 出草稿」 -->
            <section class="ticket-ai" aria-label="AI 起草">
              <h3 class="ticket-section-title">AI 起草</h3>
              <div class="ticket-ai__actions">
                <a-button :loading="estimating" :disabled="estimating" @click="runEstimate">先估算消耗</a-button>
                <a-button type="primary" :disabled="!estimate" :loading="drafting" @click="openDraftModal">
                  让 AI 出草稿
                </a-button>
                <a-button :loading="draftsLoading" :disabled="draftsLoading" @click="loadDrafts">刷新草稿</a-button>
              </div>
              <p class="ticket-ai__note">
                「先估算消耗」只算不调用模型；下一句按钮会真的产生一次 AI 调用、{{ costOwner }}，所以必须先看一眼预估。
              </p>

              <a-alert
                v-if="estimate"
                class="ticket-alert"
                type="info"
                show-icon
                :message="`预计 ${estimate.estimatedTokens} Token，${costOwner}`"
                :description="estimate.notice || (estimate.aiEnabled ? null : 'AI 起草当前未开启，确认也不会调用模型')"
              />
              <!-- 这一个数怎么量出来的（后端 TokenYardstick 一处给）：字数尺的下界，不是账单 -->
              <TokenBasisNote v-if="estimate" :text="estimate.tokenBasis" />

              <h4 class="ticket-ai__subtitle">AI 草稿</h4>
              <a-empty v-if="!drafts.length" description="这条工单还没有草稿" />
              <div v-for="draft in drafts" :key="draft.id" class="revision-ticket-page__draft">
                <DraftReviewCard :draft="draft" :page-id="ticket?.pageId" @changed="onDraftChanged" />
              </div>
            </section>

            <!-- 工单完整历史与附件收进折叠：首屏只留审阅要看的 -->
            <details class="ticket-fold">
              <summary class="ticket-fold__summary">完整历史与附件</summary>
              <dl class="ticket-facts">
                <div>
                  <dt>提交时间</dt>
                  <dd>{{ formatDateTime(ticket.createdAt) }}</dd>
                </div>
                <div>
                  <dt>处理时间</dt>
                  <dd>{{ formatDateTime(ticket.handledAt) }}</dd>
                </div>
                <div>
                  <dt>状态</dt>
                  <dd>{{ options.statuses[ticket.status] || ticket.status }}</dd>
                </div>
                <div>
                  <dt>视口</dt>
                  <dd>{{ ticket.viewport ? options.viewports[ticket.viewport] || ticket.viewport : '—' }}</dd>
                </div>
                <div>
                  <dt>访客路径</dt>
                  <dd>{{ ticket.path || '—' }}</dd>
                </div>
                <div>
                  <dt>预估 Token</dt>
                  <dd>{{ ticket.estimatedTokens ?? '—' }}</dd>
                </div>
                <div>
                  <dt>实际 Token</dt>
                  <dd>{{ ticket.actualTokens ?? '—' }}</dd>
                </div>
                <div>
                  <dt>配额</dt>
                  <dd>{{ ticket.quotaSkipped ? '配额未扣（草稿被门禁拦下）' : '—' }}</dd>
                </div>
                <div>
                  <dt>来源</dt>
                  <dd>{{ ticket.source === 'admin' ? '运营代录' : ticket.source || '—' }}</dd>
                </div>
                <div v-if="intentOf(ticket)">
                  <dt>动作</dt>
                  <dd>{{ options.intents[intentOf(ticket) as string] || intentOf(ticket) }}</dd>
                </div>
                <div v-if="ticket.errorMessage">
                  <dt>上次处理结果</dt>
                  <dd class="ticket-facts__error">{{ ticket.errorMessage }}</dd>
                </div>
              </dl>
              <p class="ticket-attach">
                <span class="ticket-attach__label">附件</span>
                <span v-if="ticket.screenshotMediaId">访客截图（媒体 #{{ ticket.screenshotMediaId }}）</span>
                <span v-else>这条工单没有附件</span>
              </p>
            </details>

            <!-- 底部：回复框（处理意见）+ 状态变更（Popover 小菜单） -->
            <footer class="ticket-foot">
              <div class="ticket-reply">
                <div class="ticket-reply__head">
                  <h3 class="ticket-section-title">回复与处理意见</h3>
                  <button type="button" class="ticket-control" @click="templateSheetOpen = true">处理模板</button>
                </div>
                <a-textarea
                  v-model:value="replyText"
                  class="ticket-reply__input"
                  :rows="3"
                  :maxlength="500"
                  placeholder="写下这次的处理意见（驳回时会作为驳回原因记进工单）"
                />
                <div class="ticket-reply__bar">
                  <p class="ticket-reply__hint">
                    运营这侧没有独立的留言接口：点「回复」会按驳回处理，框里的处理意见作为驳回原因记进工单。
                  </p>
                  <a-popconfirm title="驳回这条工单？" @confirm="submitReply">
                    <a-button class="ticket-reply__btn" :loading="replying" :disabled="replying">回复</a-button>
                  </a-popconfirm>
                </div>
              </div>

              <div class="ticket-state">
                <span class="ticket-state__label">状态变更</span>
                <UiPopover placement="top-end" :width="168" aria-label="状态变更">
                  <template #trigger>
                    <button type="button" class="ticket-control ticket-state__trigger" aria-label="状态变更">
                      <span>{{ options.statuses[ticket.status] || ticket.status }}</span>
                      <DownOutlined class="ticket-state__chev" />
                    </button>
                  </template>
                  <template #default="{ close }">
                    <div class="ticket-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        class="ticket-menu__item"
                        @click="close(); askState('reject')"
                      >
                        驳回
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        class="ticket-menu__item"
                        @click="close(); askState('reopen')"
                      >
                        重新打开
                      </button>
                    </div>
                  </template>
                </UiPopover>
              </div>
            </footer>
          </template>

          <UiEmpty
            v-else
            title="从左侧选一条工单开始审阅"
            description="点左侧列表里的任意一条，这里会显示客户原话、处理时间线与 AI 草稿。"
          />
        </UiCard>
      </div>
    </a-spin>

    <!-- ---------------- 处理模板：Sheet 里挑一条填进处理意见框，发送前仍可改 ---------------- -->
    <UiSheet
      v-model:open="templateSheetOpen"
      title="处理模板"
      :width="440"
      confirm-text="完成"
      :show-cancel="false"
      @confirm="templateSheetOpen = false"
    >
      <p class="sheet-note">点一条模板会填进处理意见框，发送前仍可修改。</p>
      <div v-if="REPLY_TEMPLATES.length" class="ticket-tpl">
        <button
          v-for="tpl in REPLY_TEMPLATES"
          :key="tpl"
          type="button"
          class="ticket-tpl__item"
          @click="applyTemplate(tpl)"
        >
          {{ tpl }}
        </button>
      </div>
      <UiEmpty
        v-else
        size="sm"
        title="没有可用的处理模板"
        description="这一页还没有固定话术，不从别处编一条出来。"
      />
    </UiSheet>

    <!-- ---------------- 状态变更确认 ---------------- -->
    <UiSheet
      v-model:open="stateSheet.open"
      :title="stateSheetTitle"
      :width="420"
      :confirm-text="stateSheetConfirmText"
      :loading="stateSheet.pending"
      @confirm="confirmState"
    >
      <p v-if="ticket" class="sheet-note">{{ stateSheetText }}</p>
    </UiSheet>

    <!-- ---------------- 预览链接 ---------------- -->
    <a-modal v-model:open="sessionOpen" title="预览链接与已发出的会话" width="760" :footer="null">
      <FilterBar>
        <a-form-item label="页面">
          <a-select
            v-model:value="sessionPageId"
            style="width: 220px"
            show-search
            option-filter-prop="label"
            placeholder="选择要发给客户的页面"
            :options="pageOptions"
          />
        </a-form-item>
        <a-form-item label="备注">
          <a-input v-model:value="sessionLabel" placeholder="例如：张总第二轮反馈" :maxlength="100" style="width: 200px" />
        </a-form-item>
        <template #actions>
          <a-form-item>
            <a-button type="primary" :loading="creatingSession" :disabled="creatingSession" @click="createSession">生成链接</a-button>
          </a-form-item>
        </template>
      </FilterBar>

      <a-alert
        v-if="createdPreviewUrl"
        class="ticket-alert"
        type="success"
        show-icon
        message="链接已生成，明文令牌只有这一次能看到，请立即复制"
      >
        <template #description>
          <div class="revision-ticket-page__token">{{ createdPreviewUrl }}</div>
          <a-button size="small" @click="copy(createdPreviewUrl)">复制</a-button>
        </template>
      </a-alert>

      <a-divider>已发出的会话</a-divider>
      <a-spin :spinning="sessionsLoading">
        <DataTable
          :data-source="sessions"
          :columns="sessionColumns"
          :error="sessionsError"
          :retry="loadSessions"
          :pagination="{ pageSize: 8, showTotal: (total: number) => `共 ${total} 条` }"
          row-key="id"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'pages'">
              <a-tag v-for="id in sessionPageIds(record)" :key="id">{{ pageTitle(id) }}</a-tag>
              <a-tag v-if="sessionAllowsTicketWrite(record)">可提反馈</a-tag>
            </template>
            <template v-else-if="column.key === 'state'">
              <a-tag v-if="record.revokedAt" color="red">已撤销</a-tag>
              <a-tag v-else-if="record.expiresAt && new Date(record.expiresAt) < new Date()" color="orange">已过期</a-tag>
              <a-tag v-else color="green">有效</a-tag>
            </template>
            <template v-else-if="column.key === 'expiresAt'">
              {{ formatDateTime(record.expiresAt) }}
            </template>
            <template v-else-if="column.key === 'op'">
              <a-popconfirm title="撤销后这条链接立刻打不开，确定吗？" @confirm="revokeSession(record.id)">
                <a-button size="small" :disabled="!!record.revokedAt">撤销</a-button>
              </a-popconfirm>
            </template>
          </template>
        </DataTable>
      </a-spin>
      <p class="revision-ticket-page__muted">
        令牌授权的是「这一页 + 提反馈」，有效期与次数由后端配置；撤销只让链接失效，客户已经提的工单照常保留。
      </p>
    </a-modal>

    <!-- ---------------- 起草确认：烧钱动作必须显式确认 ---------------- -->
    <a-modal
      v-model:open="draftModalOpen"
      title="确认让 AI 改这一版？"
      :ok-text="confirmChecked ? '确认并起草' : '请先勾选确认'"
      :ok-button-props="{ disabled: !confirmChecked, loading: drafting }"
      @ok="runDraft"
    >
      <p v-if="estimate">
        预计消耗 <b>{{ estimate.estimatedTokens }}</b> Token，{{ costOwner }}。
      </p>
      <!-- 点头之前要说清这一个数是怎么来的：它是字数尺的下界，真扣比它多 -->
      <TokenBasisNote v-if="estimate" :text="estimate.tokenBasis" />
      <p v-else class="revision-ticket-page__error">还没有取到预估，请先点「先估算消耗」。</p>
      <p class="revision-ticket-page__muted">
        产出的是草稿，要点「应用到页面」才会对访客生效；被门禁拦下的草稿只留档、不能应用，但 Token 已经花掉了。
      </p>
      <a-checkbox v-model:checked="confirmChecked">我已看过预估，确认这次调用{{ costOwner }}</a-checkbox>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { DownOutlined } from '@ant-design/icons-vue'
import {
  portalTicketsApi,
  sessionAllowsTicketWrite,
  sessionPageIds,
  ticketIntent,
  type CreatedSession,
  type RevisionDraft,
  type RevisionTicket,
  type ReviewSession,
  type TicketEstimate,
  type TicketOptions
} from '../../api/portalTickets'
import { portalPagesApi, type PortalPage } from '../../api/portalPages'
import EmptyListHint from '../../components/EmptyListHint.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import PageTitle from '../../components/PageTitle.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import DraftReviewCard from './builder/DraftReviewCard.vue'
import { UiCard, UiEmpty, UiPopover, UiSegmented, UiSheet } from '../../components/ui'
import { describeHttpError } from '../../api/http'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

/**
 * 改版工单审阅页：客户原话 → 预估 → AI 草稿 → 人工看字段级 diff → 应用/丢弃。
 *
 * 三条不能松的线：
 * 1. 状态/视口/动作标签全部来自后端 /portal/tickets/options，这里一个字都不抄；
 * 2. 起草按钮之前必须先取到 estimate，且弹窗要显式勾选确认——决策 D4 要求执行前给租户看预计消耗；
 * 3. validation_error 非空的草稿只显原因、应用按钮禁用：门禁拦下的内容一旦被点应用，白名单就白做了。
 *
 * 草稿的「改前/改后」渲的是后端 LayoutDiff 的字段级结果，不做整页视觉预览：
 * 候选 layout 里的 {"$data":"services"} 只有服务端能解析，在前端渲出来必然是假的。
 * 要按像素看效果，就应用后用页面搭建器的预览（那条路取的是已保存版本）。
 *
 * Spec v1.1「改版工单」收件箱形态：左 320px 工单清单，右详情 + 处理时间线，底部回复框与状态变更（Popover 小菜单），
 * 完整历史与附件进详情折叠，处理模板进 Sheet；样式只引 --ui-* 令牌。
 */

const auth = useAuthStore()
const canReadPages = computed(() => auth.hasPermission('portal:page:manage'))

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const EMPTY_OPTIONS: TicketOptions = { statuses: {}, viewports: {}, intents: {} }

const options = ref<TicketOptions>({ ...EMPTY_OPTIONS })
const pages = ref<PortalPage[]>([])
const pagesNote = ref('')
const tickets = ref<RevisionTicket[]>([])
const loading = ref(false)
/** 空的那一发后端答了哪一种空：读不到 / 查过了没有（M-P73） */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

const statusFilter = ref<string | undefined>(undefined)
const pageFilter = ref<number | null>(null)

const sessionColumns = [
  { title: '编号', dataIndex: 'id', key: 'id', width: 72 },
  { title: '备注', dataIndex: 'label', key: 'label', width: 170 },
  { title: '授权页面', key: 'pages', width: 220 },
  { title: '状态', key: 'state', width: 100 },
  { title: '过期时间', key: 'expiresAt', width: 170 },
  { title: '操作', key: 'op', width: 90 }
]

// ---------------- 右栏：工单详情 ----------------
const selectedId = ref<number | null>(null)
const ticketLoading = ref(false)
const ticket = ref<RevisionTicket | null>(null)
const estimate = ref<TicketEstimate | null>(null)
const estimating = ref(false)
const drafting = ref(false)
const draftsLoading = ref(false)
const drafts = ref<RevisionDraft[]>([])
const draftModalOpen = ref(false)
const confirmChecked = ref(false)

/** 处理意见的默认那句（原先写死在 rejectTicket 里的驳回原因）；不动它时发出去的值与改前逐字一致 */
const DEFAULT_REPLY = '人工审阅后判定不改'
const replyText = ref(DEFAULT_REPLY)
const replying = ref(false)
const templateSheetOpen = ref(false)

/**
 * 处理模板：这一页当前唯一的固定话术就是那句驳回原因，后端还没有工单模板接口，不另编话术；
 * 数组为空时 Sheet 里走空态。
 */
const REPLY_TEMPLATES = [DEFAULT_REPLY]

/**
 * 这一趟的钱算不算在该租户头上：只认后端 V142 交付态的读数（{@code tenantBearsCost}）。
 * 客户在 demo 预览里提的工单发生在转正之前，由平台承担；没出价时不猜，按「算他的」这句更保守的话说。
 */
const costOwner = computed(() => {
  if (!estimate.value) return '扣客户配额（以预估为准）'
  return estimate.value.tenantBearsCost === false ? '由平台承担、不进该客户的账单' : '扣该客户的配额'
})

// ---------------- 预览链接 ----------------
const sessionOpen = ref(false)
const sessionsLoading = ref(false)
const creatingSession = ref(false)
const sessions = ref<ReviewSession[]>([])
const sessionsError = ref<string | null>(null)
const sessionPageId = ref<number | null>(null)
const sessionLabel = ref('')
const createdPreviewUrl = ref('')

/** 状态词表只认后端 /portal/tickets/options，界面不抄第二份中文 */
const statusOptions = computed(() =>
  Object.entries(options.value.statuses).map(([value, label]) => ({ value, label }))
)

/** 顶部状态分段：全部 + 后端真实状态（词表顺序即界面顺序） */
const statusTabOptions = computed(() => [{ label: '全部', value: 'all' }, ...statusOptions.value])

const statusTab = computed({
  get: () => statusFilter.value || 'all',
  set: (value: string | number) => {
    const next = String(value)
    statusFilter.value = next === 'all' ? undefined : next
    loadTickets()
  }
})

const pageOptions = computed(() =>
  pages.value.map(page => ({ value: page.id, label: page.title || page.slug || `页面 ${page.id}` }))
)

const ticketTitle = computed(() => (ticket.value ? `工单 #${ticket.value.id}` : '工单'))

/** 状态到色调的映射（只给视觉用；中文标签一律取后端词表） */
type StatusTone = 'accent' | 'green' | 'orange' | 'danger' | 'muted'

function statusTone(status: string): StatusTone {
  if (status === 'applied') return 'green'
  if (status === 'rejected' || status === 'expired') return 'danger'
  if (status === 'needs_human') return 'orange'
  if (status === 'ai_drafted') return 'accent'
  return 'muted'
}

interface TimelineItem {
  key: string
  title: string
  time: string | null
  desc: string
  tone: StatusTone
}

/** 处理时间线只念工单里真实有过的时刻：提交 → 上次处理 → 草稿生成/应用；不另编事件 */
const timeline = computed<TimelineItem[]>(() => {
  const current = ticket.value
  if (!current) return []
  const items: TimelineItem[] = [
    { key: 'created', title: '客户提交工单', time: current.createdAt, desc: current.clientText || '', tone: 'accent' }
  ]
  if (current.handledAt || current.errorMessage) {
    items.push({
      key: 'handled',
      title: current.errorMessage ? '上次处理结果' : '上次处理',
      time: current.handledAt,
      desc: current.errorMessage || '',
      tone: current.errorMessage ? 'danger' : 'muted'
    })
  }
  drafts.value.forEach(draft => {
    items.push({
      key: `draft-${draft.id}`,
      title: `AI 草稿 #${draft.id}${draft.appliedAt ? '（已应用）' : ''}`,
      time: draft.appliedAt || draft.createdAt,
      desc: draft.validationError ? `被门禁拦下：${draft.validationError}` : draft.reason || '',
      tone: draft.appliedAt ? 'green' : 'orange'
    })
  })
  return items
})

// ---------------- 选中迁移：高亮块跟着选中的那一行走 ----------------
const listRef = ref<HTMLElement | null>(null)
const highlight = reactive({ ready: false, top: 0, height: 0 })
const thumbStyle = computed(() => ({
  transform: `translateY(${highlight.top}px)`,
  height: `${highlight.height}px`
}))

function measureHighlight() {
  const root = listRef.value
  if (!root) return
  const active = root.querySelector<HTMLElement>('.ticket-item.is-active')
  if (!active || !active.offsetHeight) {
    highlight.ready = false
    return
  }
  highlight.top = active.offsetTop
  highlight.height = active.offsetHeight
  highlight.ready = true
}

watch([selectedId, () => tickets.value.length], () => {
  nextTick(measureHighlight)
})

function onListResize() {
  measureHighlight()
}

// ---------------- 状态变更：Popover 小菜单 → 居中玻璃 Sheet 确认 ----------------
const stateSheet = reactive<{ open: boolean; action: 'reject' | 'reopen'; pending: boolean }>({
  open: false,
  action: 'reject',
  pending: false
})

const stateSheetTitle = computed(() => (stateSheet.action === 'reject' ? '驳回这条工单？' : '重新打开这条工单？'))
const stateSheetConfirmText = computed(() => (stateSheet.action === 'reject' ? '驳回' : '重新打开'))
const stateSheetText = computed(() => {
  const current = ticket.value
  if (!current) return ''
  return stateSheet.action === 'reject'
    ? `工单 #${current.id} 会记为驳回，处理意见「${replyReason()}」会一起记进工单。`
    : `工单 #${current.id} 会重新打开。`
})

function askState(action: 'reject' | 'reopen') {
  stateSheet.action = action
  stateSheet.open = true
}

async function confirmState() {
  if (stateSheet.pending) return
  stateSheet.pending = true
  try {
    const done = stateSheet.action === 'reject' ? await rejectTicket() : await reopenTicket()
    if (done) stateSheet.open = false
  } finally {
    stateSheet.pending = false
  }
}

/** 回复框里的那句处理意见就是驳回原因；空着不写时退回原来那句默认话术 */
function replyReason() {
  return replyText.value.trim() || DEFAULT_REPLY
}

function applyTemplate(template: string) {
  replyText.value = template
  templateSheetOpen.value = false
}

function pageTitle(id: number) {
  const page = pages.value.find(item => item.id === id)
  return page ? page.title || page.slug || `页面 ${id}` : `页面 ${id}`
}

function blockName(blockKey: string | null | undefined) {
  return blockKey || '—'
}

function intentOf(record: RevisionTicket) {
  return ticketIntent(record)
}

async function reload() {
  await Promise.all([loadTickets(), loadPages()])
}

async function loadPages() {
  // 页面列表是 portal:page:manage 的口（Q-P7-3 拆档后读页不再要建设码），这一页按 portal:build:review 放行：
  // 两个码都不在名单里的账号不发这个请求，发了只会得到一条「页面列表加载失败」的红字，那是谎报。
  if (!canReadPages.value) {
    pages.value = []
    pagesNote.value = '这个账号没有 portal:page:manage，读不到页面清单：按页面筛选和生成预览链接用不了，工单本身照常能审'
    return
  }
  try {
    pages.value = (await portalPagesApi.list()).records || []
    pagesNote.value = ''
  } catch (error) {
    message.error((error as Error).message || '页面列表加载失败')
  }
}

async function loadTickets() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result: any = await portalTicketsApi.list({ status: statusFilter.value, pageId: pageFilter.value })
    tickets.value = Array.isArray(result) ? result : (result?.records || [])
    emptyLine.value = result?.emptyLine || ''
    emptyReason.value = asEmptyReason(result?.emptyReason)
  } catch (error) {
    tickets.value = []
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function openTicket(id: number) {
  selectedId.value = id
  replyText.value = DEFAULT_REPLY
  ticketLoading.value = true
  ticket.value = null
  estimate.value = null
  drafts.value = []
  try {
    ticket.value = await portalTicketsApi.get(id)
    await loadDrafts()
  } catch (error) {
    message.error((error as Error).message || '工单加载失败')
  } finally {
    ticketLoading.value = false
  }
}

async function runEstimate() {
  if (!ticket.value) return
  estimating.value = true
  try {
    estimate.value = await portalTicketsApi.estimate(ticket.value.id)
  } catch (error) {
    estimate.value = null
    message.error((error as Error).message || '预估失败')
  } finally {
    estimating.value = false
  }
}

function openDraftModal() {
  if (!estimate.value) {
    // 决策 D4 的界面落点：没有预估就不给确认框，避免运营闭着眼睛点掉一次付费调用
    message.warning('请先点「先估算消耗」，看过预估 Token 再起草')
    return
  }
  confirmChecked.value = false
  draftModalOpen.value = true
}

async function runDraft() {
  if (!ticket.value || !confirmChecked.value) return
  drafting.value = true
  try {
    const draft = await portalTicketsApi.aiDraft(ticket.value.id, true)
    draftModalOpen.value = false
    message.success('草稿已生成，请对照字段级差异后再决定是否应用')
    ticket.value = await portalTicketsApi.get(ticket.value.id)
    drafts.value = [draft, ...drafts.value]
  } catch (error) {
    message.error((error as Error).message || 'AI 起草失败')
  } finally {
    drafting.value = false
  }
}

async function loadDrafts() {
  if (!ticket.value) return
  draftsLoading.value = true
  try {
    drafts.value = await portalTicketsApi.draftsOfTicket(ticket.value.id)
  } catch (error) {
    drafts.value = []
    message.error((error as Error).message || '草稿列表加载失败')
  } finally {
    draftsLoading.value = false
  }
}

/** 草稿的 diff、应用与丢弃都在 DraftReviewCard 里；这两件事做完要把工单状态和页面版本一起刷回来 */
async function onDraftChanged() {
  await Promise.all([loadDrafts(), loadPages(), loadTickets()])
  if (ticket.value) {
    ticket.value = await portalTicketsApi.get(ticket.value.id)
  }
}

async function rejectTicket(): Promise<boolean> {
  if (!ticket.value) return false
  try {
    ticket.value = await portalTicketsApi.reject(ticket.value.id, replyReason())
    message.success('已驳回')
    loadTickets()
    return true
  } catch (error) {
    message.error((error as Error).message || '驳回失败')
    return false
  }
}

/** 底部「回复」按钮：后端只有 reject 这一口能带上处理意见，所以回复即带意见的驳回（确认框沿用原来的那句） */
async function submitReply() {
  if (replying.value || !ticket.value) return
  replying.value = true
  try {
    await rejectTicket()
  } finally {
    replying.value = false
  }
}

async function reopenTicket(): Promise<boolean> {
  if (!ticket.value) return false
  try {
    ticket.value = await portalTicketsApi.reopen(ticket.value.id)
    message.success('已重新打开')
    loadTickets()
    return true
  } catch (error) {
    message.error((error as Error).message || '重新打开失败')
    return false
  }
}

function openSessionModal() {
  sessionOpen.value = true
  createdPreviewUrl.value = ''
  sessionPageId.value = pageFilter.value ?? pages.value[0]?.id ?? null
  loadSessions()
}

async function loadSessions() {
  sessionsError.value = null
  sessionsLoading.value = true
  try {
    sessions.value = await portalTicketsApi.listSessions()
  } catch (error) {
    sessions.value = []
    sessionsError.value = (error as { message?: string })?.message || '会话列表加载失败'
  } finally {
    sessionsLoading.value = false
  }
}

async function createSession() {
  if (!sessionPageId.value) {
    message.warning('请先选择页面')
    return
  }
  creatingSession.value = true
  try {
    const created: CreatedSession = await portalTicketsApi.createSession({
      pageId: sessionPageId.value,
      label: sessionLabel.value || null
    })
    createdPreviewUrl.value = created.previewUrl
    message.success('预览链接已生成')
    await loadSessions()
  } catch (error) {
    message.error((error as Error).message || '生成失败')
  } finally {
    creatingSession.value = false
  }
}

async function revokeSession(id: number) {
  try {
    await portalTicketsApi.revokeSession(id)
    message.success('已撤销')
    await loadSessions()
  } catch (error) {
    message.error((error as Error).message || '撤销失败')
  }
}

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    message.success('已复制到剪贴板')
  } catch (error) {
    // 非安全上下文（http 域名下直接访问管理端）Clipboard API 不可用，这时只能靠选中文本手抄
    message.warning('浏览器拒绝了剪贴板写入，请手动选中上面的文本复制')
  }
}

onMounted(async () => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.revision-ticket.intro']
  robot.announce(
    { key: 'portal.revision-ticket.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  if (typeof window !== 'undefined') window.addEventListener('resize', onListResize)
  try {
    const [ticketOptions] = await Promise.all([portalTicketsApi.options(), loadPages()])
    options.value = { ...EMPTY_OPTIONS, ...ticketOptions }
  } catch (error) {
    message.error((error as Error).message || '词表加载失败')
  }
  loadTickets()
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('resize', onListResize)
})
</script>

<style scoped lang="less">
.revision-ticket-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 前置条件与清单说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 玻璃工具栏：玻璃只用于顶部工具条与浮层，内容卡片保持纯白 */
.ticket-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.toolbar-select {
  width: 150px;

  &--page {
    width: 220px;
  }

  :deep(.ant-select-selector) {
    height: var(--ui-control-height-md) !important;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-btn) !important;
    box-shadow: var(--ui-shadow-control);
  }
}

.toolbar-spacer {
  flex: 1;
  min-width: 0;
}

/* 内容卡片：纯白不透明（UiCard 自带 --ui-surface），空档也放在同一张白卡里 */
.ticket-empty-card {
  min-height: 200px;

  :deep(.ui-card__body) {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
}

.ticket-skeletons {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.ticket-skeleton {
  height: 42px;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-field);
  animation: ticket-skeleton-pulse 1.4s ease-in-out infinite;

  &--title {
    width: 40%;
    height: 22px;
  }
}

@keyframes ticket-skeleton-pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.45;
  }
}

/* 收件箱双栏：左 320px 工单清单，右详情 */
.ticket-board {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

.ticket-list-card {
  :deep(.ui-card__body) {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
}

.ticket-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  max-height: max(260px, calc(100vh - 300px));
  padding: 6px;
  overflow-y: auto;
}

/* 选中高亮块：量出选中那一行再迁移过去，不靠每一行各自闪一下 */
.ticket-list__thumb {
  position: absolute;
  top: 0;
  right: 6px;
  left: 6px;
  z-index: 0;
  height: 0;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-field);
  box-shadow: inset 3px 0 0 var(--ui-accent);
  opacity: 0;
  pointer-events: none;
  transition:
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    height var(--ui-dur-popover) var(--ui-ease-spring),
    opacity var(--ui-dur-fast) ease;

  &.is-ready {
    opacity: 1;
  }
}

.ticket-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  width: 100%;
  padding: 9px 10px;
  color: var(--ui-label);
  font-family: inherit;
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-field);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover:not(.is-active) {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-focus-ring);
    outline-offset: -2px;
  }

  &.is-active {
    .ticket-item__title {
      font-weight: 600;
    }
  }

  &__dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
    background: var(--ui-label-3);

    &.is-accent {
      background: var(--ui-accent);
    }

    &.is-green {
      background: var(--ui-green-text);
    }

    &.is-orange {
      background: var(--ui-orange-text);
    }

    &.is-danger {
      background: var(--ui-danger-text);
    }
  }

  &__main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__status {
    flex: none;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    line-height: 1.3;

    &.is-accent {
      color: var(--ui-accent-text);
    }

    &.is-green {
      color: var(--ui-green-text);
    }

    &.is-orange {
      color: var(--ui-orange-text);
    }

    &.is-danger {
      color: var(--ui-danger-text);
    }
  }

  &__id {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__time {
    flex: none;
    margin-left: auto;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__title {
    display: -webkit-box;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    word-break: break-word;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  &__flag {
    color: var(--ui-orange-text);
  }
}

/* 工单详情卡 */
.ticket-detail-card {
  min-height: 420px;

  :deep(.ui-card__body) {
    display: flex;
    flex-direction: column;
  }
}

.ticket-detail__loading {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ticket-detail__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.ticket-detail__names {
  min-width: 0;
}

.ticket-detail__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.ticket-detail__sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  word-break: break-word;
}

.ticket-section-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

/* 状态徽标（中文标签一律来自后端词表，这里只管色调） */
.status-pill {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &__dot {
    width: 6px;
    height: 6px;
    background: currentColor;
    border-radius: 50%;
  }

  &.is-accent {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &.is-green {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &.is-orange {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 14%, transparent);
  }

  &.is-danger {
    color: var(--ui-danger-text);
    background: color-mix(in srgb, var(--ui-danger-text) 12%, transparent);
  }
}

/* 状态变化徽标淡入：旧徽标退场、新徽标淡入 */
.status-badge-enter-active,
.status-badge-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.status-badge-enter-from,
.status-badge-leave-to {
  opacity: 0;
  transform: scale(0.94);
}

.ticket-quote {
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

.ticket-quote__label {
  display: block;
  margin-bottom: 3px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.ticket-quote__text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.ticket-alert {
  margin-top: 10px;
}

/* 处理时间线 */
.ticket-timeline {
  margin-top: 14px;
}

.ticket-timeline__list {
  display: flex;
  flex-direction: column;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.ticket-timeline__item {
  position: relative;
  display: flex;
  gap: 10px;
  padding-bottom: 10px;

  &:last-child {
    padding-bottom: 0;
  }

  &:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 15px;
    bottom: -3px;
    left: 5px;
    width: 1px;
    background: var(--ui-hairline);
  }

  &.is-accent .ticket-timeline__dot {
    border-color: var(--ui-accent);
  }

  &.is-green .ticket-timeline__dot {
    border-color: var(--ui-green-text);
  }

  &.is-orange .ticket-timeline__dot {
    border-color: var(--ui-orange-text);
  }

  &.is-danger .ticket-timeline__dot {
    border-color: var(--ui-danger-text);
  }

  &.is-danger .ticket-timeline__desc {
    color: var(--ui-danger-text);
  }
}

.ticket-timeline__dot {
  position: relative;
  z-index: 1;
  flex: none;
  box-sizing: border-box;
  width: 11px;
  height: 11px;
  margin-top: 3px;
  background: var(--ui-surface);
  border: 2px solid var(--ui-label-3);
  border-radius: 50%;
}

.ticket-timeline__body {
  min-width: 0;
  flex: 1;
}

.ticket-timeline__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.ticket-timeline__name {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  line-height: var(--ui-font-caption-line);
}

.ticket-timeline__time {
  flex: none;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ticket-timeline__desc {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  white-space: pre-wrap;
  word-break: break-word;
}

/* AI 起草与草稿 */
.ticket-ai {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);
}

.ticket-ai__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.ticket-ai__note {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.ticket-ai__subtitle {
  margin: 14px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  line-height: var(--ui-font-caption-line);
}

/* 完整历史与附件：折叠在详情底部 */
.ticket-fold {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}

.ticket-fold__summary {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: var(--ui-font-caption-line);
  cursor: pointer;

  &:hover {
    color: var(--ui-label);
  }

  &:focus-visible {
    border-radius: var(--ui-radius-sm);
    outline: 3px solid var(--ui-focus-ring);
    outline-offset: 2px;
  }
}

.ticket-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 6px 18px;
  margin: 10px 0 0;
  padding: 0;

  > div {
    display: flex;
    gap: 8px;
    min-width: 0;
  }

  dt {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    word-break: break-word;
  }
}

.ticket-facts__error {
  color: var(--ui-danger-text);
}

.ticket-attach {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 10px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.ticket-attach__label {
  color: var(--ui-label-3);
}

/* 底部：回复框 + 状态变更 */
.ticket-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 16px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);
}

.ticket-reply {
  display: flex;
  flex: 1 1 320px;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.ticket-reply__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.ticket-reply__input {
  padding: 8px 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-body);
  line-height: 1.55;
  background: var(--ui-control-bg);
  border-color: var(--ui-control-border);
  border-radius: var(--ui-radius-field);
  resize: vertical;
  transition:
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease;

  &::placeholder {
    color: var(--ui-placeholder);
  }

  &:hover {
    border-color: var(--ui-separator);
  }

  &:focus {
    border-color: var(--ui-accent);
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }
}

.ticket-reply__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.ticket-reply__hint {
  flex: 1 1 220px;
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.45;
}

.ticket-reply__btn.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 14px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

.ticket-state {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.ticket-state__label {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.ticket-state__trigger {
  min-width: 112px;
  justify-content: space-between;
}

.ticket-state__chev {
  color: var(--ui-label-3);
  font-size: 10px;
}

/* 非玻璃控件（玻璃留给工具条与浮层） */
.ticket-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-focus-ring);
    outline-offset: 2px;
  }
}

/* 状态变更的 Popover 小菜单 */
.ticket-menu {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px;
}

.ticket-menu__item {
  display: block;
  width: 100%;
  padding: 6px 9px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1.4;
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    outline: none;
  }
}

/* Sheet 里的说明与处理模板 */
.sheet-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.ticket-tpl {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ticket-tpl__item {
  display: block;
  width: 100%;
  padding: 9px 11px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-body);
  line-height: 1.5;
  text-align: left;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-field);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-control-bg-hover);
    border-color: var(--ui-accent);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-focus-ring);
    outline-offset: 2px;
  }
}

/* 预览链接 / 起草确认两个弹窗里沿用的几个小件 */
.revision-ticket-page__muted {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.revision-ticket-page__error {
  margin: 8px 0 0;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.revision-ticket-page__token {
  margin-bottom: 8px;
  color: var(--ui-label);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ui-font-caption);
  word-break: break-all;
}

.revision-ticket-page__draft {
  padding: 10px 0 14px;
  border-bottom: 1px solid var(--ui-hairline);

  &:last-child {
    border-bottom: 0;
  }
}

@media (max-width: 1023px) {
  .ticket-board {
    grid-template-columns: minmax(0, 1fr);
  }

  .ticket-list {
    max-height: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ticket-list__thumb,
  .ticket-item,
  .ticket-control,
  .ticket-menu__item,
  .ticket-tpl__item {
    transition: none;
  }

  .status-badge-enter-active,
  .status-badge-leave-active {
    transition: none;
  }

  .ticket-skeleton {
    animation: none;
  }
}
</style>
