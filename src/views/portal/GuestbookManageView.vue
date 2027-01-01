<template>
  <div class="guestbook-manage-page">
    <record-list-page
      description="管理门户站点的用户留言和回复"
      :loading="loading"
      :rows="messageList"
      :columns="columns"
      :read-failed="readFailed"
      :retry="loadData"
      :empty-line="emptyLine"
      :empty-reason="emptyReason"
      :not-sent="notSentLine"
      :empty-guide="EMPTY_GUIDE"
    >
      <template #notice>
        <!-- 这一屏属于哪一家：改前超管没选客户时，界面拿 auth.tenantId 兜底偷偷去问 1 号（M-P100 现测 (b)）
             前置条件改成一行灰字，不占色块（SPEC-UI-11 B 类） -->
        <p v-if="scopeNotice" class="scope-hint">{{ scopeNotice }}</p>
        <a-alert
          v-if="statsState === 'failed'"
          class="scope-alert"
          type="error"
          show-icon
          :message="statsFailNotice"
        />
        <!-- 读数那一行搬到 FilterBar 上方（批 2 UI 收敛）：行尾那句口径说明收进 ⓘ；
             原话整句挂载（守卫测试按 textContent 取整句核对后端 stats），括号注释视觉上隐藏 -->
        <div v-if="countBase" class="count-row">
          <p class="record-list-page__count"><span>{{ countBase }}</span><span class="count-row__paren">{{ COUNT_PAREN }}</span></p>
          <ExplainHint label="口径" :text="COUNT_PAREN" />
        </div>
      </template>

      <template #filters>
        <!-- 顶部搜索 + 状态分段（全部 / 待回复 / 已回复 / 已关闭）：发出去的值仍是后端口径的 status -->
        <a-input-search
          v-model:value="queryParams.keyword"
          class="toolbar-search"
          placeholder="搜索留言内容/用户"
          enter-button
          @search="loadData"
        />
        <UiSegmented
          v-model="statusTab"
          class="toolbar-segmented"
          :options="statusOptions"
          size="md"
          aria-label="留言状态"
        />
        <!-- 类型名一个都不写在这里：这份词表后端有，抄一份就会跟它分家（I-1） -->
        <a-select
          v-model:value="queryParams.type"
          class="toolbar-select"
          style="width: 140px"
          placeholder="类型筛选"
          allowClear
          @change="loadData"
        >
          <a-select-option v-for="(label, code) in typeLabels" :key="code" :value="code">
            {{ label }}
          </a-select-option>
        </a-select>
      </template>

      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'content'">
          <div class="message-content">{{ record.content }}</div>
          <div v-if="record.replyContent" class="reply-content">
            <span class="reply-label">回复：</span>{{ record.replyContent }}
          </div>
        </template>
        <template v-if="column.key === 'type'">
          <a-tag>{{ typeLabelOf(record.type) }}</a-tag>
        </template>
        <template v-if="column.key === 'status'">
          <span class="status-pill" :class="`status-pill--${record.status}`">
            <i class="status-pill__dot" aria-hidden="true"></i>{{ getStatusName(record.status) }}
          </span>
        </template>
        <template v-if="column.key === 'company'">
          {{ record.companyName || '—' }}
        </template>
        <template v-if="column.key === 'budget'">
          {{ budgetLabelOf(record.budgetCode) }}
        </template>
        <template v-if="column.key === 'createTime'">
          {{ formatDateTime(record.createTime) }}
        </template>
        <template v-if="column.key === 'replyTime'">
          {{ formatDateTime(record.replyTime) }}
        </template>
        <template v-if="column.key === 'actions'">
          <a-space>
            <a-button type="link" size="small" @click="handleReply(record)">
              {{ record.replyContent ? '查看回复' : '回复' }}
            </a-button>
            <a-popconfirm
              title="确定要删除这条留言吗？"
              @confirm="handleDelete(record.id)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>

      <template #footer>
        <!-- 没发出去 / 读失败时连翻页条一起收掉：那条「共 0 条」会把「没查过」说成「查过了」 -->
        <a-pagination
          v-if="showPager"
          v-model:current="pagination.page"
          v-model:page-size="pagination.size"
          :total="pagination.total"
          :show-size-changer="true"
          :show-quick-jumper="true"
          :page-size-options="['10', '20', '50']"
          @change="loadData"
          @showSizeChange="handleSizeChange"
          :show-total="(total: number) => `共 ${total} 条`"
        />
      </template>
    </record-list-page>

    <!-- Spec-R Q10：这一屏原来用弹窗回留言，与「读者互动」那三个抽屉不一个形状；
         换成右侧抽屉只为统一壳——读写口、软删语义、正文两行封顶一个字都没动。
         详情与回复框都收在这一个右侧抽屉里（列表留作左侧清单），样式走 --ui-* 令牌。 -->
    <a-drawer
      v-model:open="replyModalVisible"
      root-class-name="guestbook-reply-drawer"
      :title="currentRecord?.replyContent ? '查看回复' : '回复留言'"
      :width="560"
      placement="right"
    >
      <a-descriptions bordered :column="1" size="small" class="detail-table">
        <a-descriptions-item label="留言用户">
          {{ currentRecord?.userName || '—' }}
        </a-descriptions-item>
        <a-descriptions-item label="联系方式">
          <span v-if="currentRecord?.phone">电话：{{ currentRecord?.phone }}</span>
          <span v-if="currentRecord?.email" style="margin-left: 16px">邮箱：{{ currentRecord?.email }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="公司">
          {{ currentRecord?.companyName || '—' }}
        </a-descriptions-item>
        <a-descriptions-item label="预算范围">
          {{ budgetLabelOf(currentRecord?.budgetCode) }}
        </a-descriptions-item>
        <a-descriptions-item label="留言内容">
          <div style="white-space: pre-wrap">{{ currentRecord?.content }}</div>
        </a-descriptions-item>
        <a-descriptions-item label="留言时间">
          {{ formatDateTime(currentRecord?.createTime) }}
        </a-descriptions-item>
        <!-- 隐私告知留痕（Spec v3 §5.6 / V223）：只对留资线索有意义，普通留言没有这一格 -->
        <a-descriptions-item v-if="currentRecord?.consentAt" label="隐私告知同意">
          {{ formatDateTime(currentRecord?.consentAt) }}
          <span v-if="currentRecord?.consentVersion" class="consent-version">
            （版本 {{ currentRecord?.consentVersion }}）
          </span>
        </a-descriptions-item>
        <a-descriptions-item v-if="currentRecord?.replyContent" label="回复内容">
          <div style="white-space: pre-wrap">{{ currentRecord?.replyContent }}</div>
        </a-descriptions-item>
        <a-descriptions-item v-if="currentRecord?.replyTime" label="回复时间">
          {{ formatDateTime(currentRecord?.replyTime) }}
        </a-descriptions-item>
      </a-descriptions>

      <template v-if="!currentRecord?.replyContent">
        <!-- 回复模板收进抽屉：一键填进回复框，发送前仍可改 -->
        <div class="reply-tpl">
          <span class="reply-tpl__label">回复模板</span>
          <div class="reply-tpl__list">
            <button
              v-for="tpl in REPLY_TEMPLATES"
              :key="tpl"
              type="button"
              class="reply-tpl__chip"
              @click="applyReplyTemplate(tpl)"
            >{{ tpl }}</button>
          </div>
        </div>
        <a-divider orientation="left">回复内容</a-divider>
        <a-form layout="vertical" class="reply-form">
          <a-form-item label="回复内容">
            <a-textarea
              v-model:value="replyForm.content"
              :rows="4"
              placeholder="请输入回复内容"
              :maxlength="500"
              show-count
            />
          </a-form-item>
        </a-form>
      </template>

      <template v-if="!currentRecord?.replyContent" #footer>
        <a-button
          id="guestbook-reply-submit"
          type="primary"
          :loading="saving"
          :disabled="saving"
          @click="handleReplyOk"
        >提交回复</a-button>
      </template>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import { guestbookApi } from '../../api/portal'
import type { Guestbook, GuestbookQuery, GuestbookStats } from '../../types/portal'
import { formatDateTime, formatNumber } from '../../utils/format'
import RecordListPage from '../../components/RecordListPage.vue'
import ExplainHint from '../../components/ExplainHint.vue'
import { UiSegmented } from '../../components/ui'
import { describeHttpError } from '../../api/http'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'

const auth = useAuthStore()
const loading = ref(false)
const saving = ref(false)
// 空态的那一句只认后端（N-05）：没发出去 / 读失败 / 后端答了成因 / 后端没答，四件事分开说
const notSentLine = ref('')
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const replyModalVisible = ref(false)
const currentRecord = ref<Guestbook | null>(null)

/**
 * 这一屏的数属于谁。超管没选定客户就是 null ⇒ 列表和统计一口都不发。
 * 改前是 `auth.selectedTenantId || auth.tenantId`，而 `auth.tenantId` 兜底成 1，
 * 所以超管没选客户时这一屏偷偷摆的是 1 号那一家（M-P100 现测 (b)：`selected_tenant_id=null` 仍发 `tenantId=1`）。
 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的数。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  const code = auth.selectedTenantCode
  const who = auth.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的留言数据。`
})

type StatsState = 'idle' | 'loading' | 'ok' | 'failed'

/** 后端 `GET /guestbook/stats` 一口回四个数；null 表示「这一口没读回来」，此时读数那一行一个字都不念 */
const stats = ref<GuestbookStats | null>(null)
const statsState = ref<StatsState>('idle')
const statsError = ref('')

/**
 * 读数那一行（Spec-Q §4.1 的 B 型：第一条是「等我处理」，不是总数）。
 * 原来这四件事是四张带渐变底色的卡，同一句话抄成了卡；口径那半句也从卡上面那行字挪了进来。
 * 读不到时这一行整条不发——上面那条带后端原文的错误条已经把话说全了，同屏两句「没读到」是重复。
 * 批 2：行尾的括号注释收进 ⓘ（COUNT_PAREN），数字本身仍在这一行，不另做卡。
 */
const COUNT_PAREN = '（这四个数数的是这一家全部留言，不随下面的状态、类型、关键词筛选变）'

/** 空态那一行下面的一句引导（批 2）：空表不再只有后端一句话孤零零居中 */
const EMPTY_GUIDE = '门户访客提交留言后会出现在这里；用上面的筛选可以按状态、类型、关键词查找。'

const countBase = computed(() => {
  if (statsState.value !== 'ok' || !stats.value) return ''
  return (
    `等我处理：待回复 ${formatNumber(stats.value.pendingCount)} 条。` +
    `这一家全部留言 ${formatNumber(stats.value.totalMessages)} 条、已回复 ${formatNumber(stats.value.repliedCount)} 条、` +
    `今日新增 ${formatNumber(stats.value.todayCount)} 条`
  )
})

/** 统计那一口读不到时的那句话：成因用后端原文，「不是 0」与「这一家没有留言」这两件界面上分开 */
const statsFailNotice = computed(
  () =>
    `等我处理、全部留言、已回复、今日新增：这四个数没读回来，不是 0。原因：${statsError.value}（读不到不是「这一家没有留言」）`
)

/** 没发出去、读失败这两种形状里都不摆翻页条：那条「共 0 条」会把「没查过」说成「查过了」 */
const showPager = computed(() => !notSentLine.value && !readFailed.value)

const queryParams = reactive({
  status: undefined as string | undefined,
  type: undefined as string | undefined,
  keyword: '',
})

/** 状态分段：全部 / 待回复 / 已回复 / 已关闭；发出去的值仍是后端口径的 status */
const statusOptions = [
  { label: '全部', value: 'all' },
  { label: '待回复', value: 'pending' },
  { label: '已回复', value: 'replied' },
  { label: '已关闭', value: 'closed' },
]

const statusTab = computed({
  get: () => queryParams.status || 'all',
  set: (value: string | number) => {
    const next = String(value)
    queryParams.status = next === 'all' ? undefined : next
    loadData()
  },
})

const pagination = reactive({
  page: 1,
  size: 10,
  total: 0,
})

const replyForm = reactive({
  content: '',
})

/** 回复模板：一键填进回复框，发送前仍可改；客套话只留这一份 */
const REPLY_TEMPLATES = [
  '已收到您的留言，我们会在 1 个工作日内与您联系。',
  '感谢关注，已安排销售同事与您联系，请留意来电。',
  '感谢您的咨询，相关资料稍后发送到您留的邮箱，请查收。',
]

function applyReplyTemplate(template: string) {
  replyForm.content = template
}

const messageList = ref<Guestbook[]>([])

const columns = [
  { title: '访客', dataIndex: 'userName', key: 'userName', width: 120 },
  { title: '类型', key: 'type', width: 110 },
  { title: '联系方式', dataIndex: 'phone', key: 'phone', width: 150 },
  // 拍板 2026-09-27 补的两格：销售看线索时第一眼要找的就是「哪家公司、单子多大」
  { title: '公司', key: 'company', width: 180 },
  { title: '预算范围', key: 'budget', width: 120 },
  { title: '留言内容', key: 'content', width: 300 },
  { title: '状态', key: 'status', width: 100 },
  { title: '留言时间', dataIndex: 'createTime', key: 'createTime', width: 180 },
  { title: '回复时间', dataIndex: 'replyTime', key: 'replyTime', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 },
]

/** 中文标签只有一个来源：GET /guestbook/types 与 GET /guestbook/budgets（I-1）。
 *  拉不到时原样显示代码，不自造一个「未知类型」「未知档位」——那等于假装系统认得这个值 */
const typeLabels = ref<Record<string, string>>({})
const budgetLabels = ref<Record<string, string>>({})

function typeLabelOf(type?: string | null): string {
  if (!type) return '—'
  return typeLabels.value[type] || type
}

function budgetLabelOf(code?: string | null): string {
  if (!code) return '—'
  return budgetLabels.value[code] || code
}

async function loadVocabulary() {
  try {
    typeLabels.value = await guestbookApi.types()
  } catch (error) {
    // 词表拉不到不该挡住列表：徽标退化成后端原话，仍然是可信信息
    logError('portal/guestbook-manage-view', '加载留言类型词表失败:', error)
  }
  try {
    budgetLabels.value = await guestbookApi.budgets()
  } catch (error) {
    logError('portal/guestbook-manage-view', '加载预算档位词表失败:', error)
  }
}

function getStatusName(status: string): string {
  const nameMap: Record<string, string> = {
    pending: '待回复',
    replied: '已回复',
    closed: '已关闭',
  }
  return nameMap[status] || status
}

function handleReply(record: Guestbook) {
  currentRecord.value = record
  replyForm.content = record.replyContent || ''
  replyModalVisible.value = true
}

async function handleReplyOk() {
  if (!replyForm.content.trim()) {
    message.error('请输入回复内容')
    return
  }

  saving.value = true
  try {
    if (!currentRecord.value) return
    await guestbookApi.reply(currentRecord.value.id, replyForm.content)
    message.success('回复成功')
    replyModalVisible.value = false
    await refreshAfterChange()
  } catch (error) {
    // 后端那句原因原文比「回复失败」有用：这一家读不到、这条已被别人回过，是两种不同的下一步
    message.error(`回复失败：${describeHttpError(error)}`)
    logError('portal/guestbook-manage-view', error)
  } finally {
    saving.value = false
  }
}

async function handleDelete(id: number) {
  try {
    await guestbookApi.delete(id)
    message.success('删除成功')
    // 删一条会同时挪动「留言总数」和「待回复/已回复」，两头都得重取一遍
    await refreshAfterChange()
  } catch (error) {
    message.error(`删除失败：${describeHttpError(error)}`)
    logError('portal/guestbook-manage-view', error)
  }
}

async function loadData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户时连请求都不发：发出去后端也只会回「请先选择客户」，而界面拿别人的家的数摆在这儿更糟
    loading.value = false
    notSentLine.value = '当前没有选定客户，这一发没发出去，所以这里的行一条都不是（不是「这一家没有留言」）。'
    readFailed.value = ''
    emptyLine.value = ''
    emptyReason.value = null
    messageList.value = []
    pagination.total = 0
    return
  }
  loading.value = true
  notSentLine.value = ''
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const params: GuestbookQuery = {
      tenantId,
      page: pagination.page,
      size: pagination.size,
      status: queryParams.status || undefined,
      type: queryParams.type || undefined,
      keyword: queryParams.keyword.trim() || undefined,
    }
    const result = await guestbookApi.list(params)
    messageList.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍（判据在 emptyPage，最多多发一发）
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.page)) {
      pagination.page = 1
      await loadData()
      message.info(JUMP_BACK_NOTICE)
      return
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
    messageList.value = []
    pagination.total = 0
    logError('portal/guestbook-manage-view', error)
  } finally {
    loading.value = false
  }
}

/**
 * 四个数一口取回来。改前这里发四口 `list?page=1&size=1` 只为各拿一个 `total`，
 * 且四发挤在同一个 `try` 里 —— 中间一发断了后面几发根本不发，卡照旧摆 0（M-P100 现测 (c)）。
 * 它也不再挂在 `loadData()` 的尾巴上：列表与统计各读各的，一边断不影响另一边说真话。
 */
async function loadStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    stats.value = null
    statsState.value = 'idle'
    statsError.value = ''
    return
  }
  statsState.value = 'loading'
  statsError.value = ''
  try {
    stats.value = await guestbookApi.stats(tenantId)
    statsState.value = 'ok'
  } catch (error) {
    stats.value = null
    statsState.value = 'failed'
    statsError.value = describeHttpError(error)
    logError('portal/guestbook-manage-view', '加载统计数据失败:', error)
  }
}

function loadAll() {
  // 词表与这一家的数互不依赖：一处断不该把另外两处拖成摆 0
  loadVocabulary()
  loadStats()
  loadData()
}

/** 回完/删完要两头一起重取：待回复与已回复那两张卡跟这两个动作直接相关 */
function refreshAfterChange() {
  return Promise.all([loadData(), loadStats()])
}

function handleSizeChange(_current: number, size: number) {
  pagination.page = 1
  pagination.size = size
  loadData()
}

onMounted(() => {
  loadAll()
})
</script>

<style scoped lang="less">
.guestbook-manage-page {
  width: 100%;
  padding: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  /* 内容卡片一律纯白：RecordListPage 的 a-card 收成 --ui-surface 不透明卡（无模糊） */
  :deep(.record-list-page .ant-card) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.record-list-page .ant-card-head) {
    border-bottom-color: var(--ui-hairline);
  }

  :deep(.record-list-page__notice) {
    margin-bottom: var(--ui-gap);
  }

  :deep(.admin-filter-bar) {
    margin-bottom: var(--ui-gap);
  }

  /* 空态：纯白卡里的浅底块，一句话 + 指引 */
  :deep(.empty-line) {
    padding: 16px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface-subtle);
    border: 1px dashed var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  /* 一张表仍由 DataTable 管三态与横向滚动；这里把表头退成浅底、行间换成 hairline */
  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: transparent;
  }

  :deep(.ant-table-thead > tr > th) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 500;
    background: var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    color: var(--ui-label);
    border-bottom: 1px solid var(--ui-hairline);
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.ant-table-row) {
    animation: guestbook-row-in 0.26s var(--ui-ease-spring);
  }

  :deep(.ant-table-tbody > tr.ant-table-row:hover > td) {
    background: var(--ui-fill-hover);
  }

  :deep(.ant-table-tbody > tr.ant-table-placeholder > td) {
    background: transparent;
    border-bottom: 0;
  }

  /* 类型徽标：a-tag 的统一收口（文字仍由后端词表给） */
  :deep(.ant-tag) {
    height: 20px;
    margin: 0;
    padding: 0 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 20px;
    background: var(--ui-fill);
    border-color: transparent;
    border-radius: var(--ui-radius-pill);
  }
}

.scope-alert {
  margin-bottom: 8px;
}

/* 前置条件与清单说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 读数那一行（批 2 搬进 notice 槽）：数字在前，口径 ⓘ 在后；括号注释只留在 DOM 里给守卫测试取 */
.count-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.count-row .record-list-page__count {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px;
  margin: 0;
  padding: 5px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.count-row__paren {
  display: none;
}

.toolbar-search {
  width: min(240px, 100%);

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

  :deep(.ant-input-group-addon .ant-btn) {
    height: var(--ui-control-height-md);
    font-size: var(--ui-font-caption);
    border-radius: 0 var(--ui-radius-btn) var(--ui-radius-btn) 0;
  }
}

.toolbar-select {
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

.message-content {
  margin-bottom: 4px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.reply-content {
  padding: 5px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  background: var(--ui-accent-soft);
  border-left: 3px solid var(--ui-accent);
  border-radius: var(--ui-radius-sm);

  .reply-label {
    color: var(--ui-accent-text);
    font-weight: 500;
  }
}

/* 状态胶囊：橙 = 待回复、绿 = 已回复、灰 = 已关闭（色值只走 --ui-* 语义色） */
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &__dot {
    flex: none;
    width: 6px;
    height: 6px;
    background: currentColor;
    border-radius: 50%;
  }

  &--pending {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 10%, transparent);
  }

  &--replied {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 10%, transparent);
  }

  &--closed {
    color: var(--ui-label-3);
    background: var(--ui-fill);
  }
}

/* 抽屉里的留言详情 */
.detail-table {
  margin-bottom: var(--ui-gap);

  :deep(.ant-descriptions-view) {
    border-color: var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  :deep(.ant-descriptions-row > th),
  :deep(.ant-descriptions-row > td) {
    padding: 8px 12px;
    border-color: var(--ui-hairline);
  }

  :deep(.ant-descriptions-item-label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface-subtle);
  }

  :deep(.ant-descriptions-item-content) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }
}

.consent-version {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

/* 回复模板：胶囊按钮，一键填进回复框 */
.reply-tpl {
  margin-bottom: var(--ui-gap);

  &__label {
    display: block;
    margin-bottom: 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__chip {
    max-width: 100%;
    padding: 5px 10px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1.45;
    text-align: left;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-pill);
    box-shadow: var(--ui-shadow-control);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
      border-color: color-mix(in srgb, var(--ui-accent) 36%, transparent);
    }

    &:active {
      transform: scale(0.97);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }
}

.reply-form {
  :deep(.ant-form-item) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label) {
    padding-bottom: 4px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(textarea.ant-input) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(textarea.ant-input:focus) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

/* 列表新行淡入（Diff 后重取的新留言） */
@keyframes guestbook-row-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .guestbook-manage-page :deep(.ant-table-tbody > tr.ant-table-row) {
    animation: none;
  }

  .guestbook-manage-page :deep(.ant-table-tbody > tr > td) {
    transition: none;
  }

  .reply-tpl__chip {
    transition: none;
  }
}

/* 回复抽屉：a-drawer 的壳仍由 antd 管（测试钉着 open/title/width/placement），纸面跟 --ui-* 令牌走 */
:global(.guestbook-reply-drawer .ant-drawer-content) {
  background: var(--ui-surface);
}

:global(.guestbook-reply-drawer .ant-drawer-header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--ui-hairline);
}

:global(.guestbook-reply-drawer .ant-drawer-title) {
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.012em;
}

:global(.guestbook-reply-drawer .ant-drawer-body) {
  padding: 16px 18px 20px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
}

:global(.guestbook-reply-drawer .ant-drawer-footer) {
  padding: 12px 18px;
  border-top: 1px solid var(--ui-hairline);
}
</style>
