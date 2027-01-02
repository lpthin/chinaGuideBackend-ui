<template>
  <div class="wallet-view-page">
    <PageTitle />
    <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading && !tableLoading">
      <!-- 两列主体：左侧大号纯白余额卡（唯一蓝色主操作「充值」），右侧最近流水卡 -->
      <div class="wallet-grid">
        <UiCard class="balance-card" padding="lg">
          <template #header>
            <div class="balance-card__head">
              <div class="panel-title-group">
                <h3 class="panel-title">账户余额</h3>
                <p class="panel-sub">可用余额与冻结金额都取自这一家的钱包记录</p>
              </div>
              <a-button
                type="primary"
                size="large"
                class="wallet-recharge-btn"
                :disabled="requestedTenantId === null"
                @click="showRechargeModal"
              >
                <template #icon><DollarOutlined /></template>
                充值
              </a-button>
            </div>
          </template>

          <!-- .stat-title/.stat-value 类名与 DOM 顺序保留（当前余额 / 总充值 / 可用余额 / 冻结金额），
               「可用余额」用 CSS order 提到首行做 32px 主读数 -->
          <div class="balance-stats" :class="{ 'is-refreshed': balanceJustUpdated }">
            <div class="balance-stat balance-stat--total">
              <div class="stat-title">当前余额</div>
              <div class="stat-value">{{ statText(walletInfo.balance) }}</div>
            </div>
            <div class="balance-stat">
              <div class="stat-title">总充值</div>
              <div class="stat-value">{{ statText(walletInfo.totalRecharge) }}</div>
            </div>
            <div class="balance-stat balance-stat--hero">
              <!-- 这一张原来读的是 creditLimit：后端那一格是写死的 50000.00，库里那一列没人读
                   （M-P90 拍板：改成读真有的 available_balance，标题一并换成「可用余额」） -->
              <div class="stat-title">可用余额</div>
              <div class="stat-value">{{ statText(walletInfo.availableBalance) }}</div>
            </div>
            <div class="balance-stat balance-stat--frozen">
              <div class="stat-title">冻结金额</div>
              <div class="stat-value">{{ statText(walletInfo.frozenBalance) }}</div>
            </div>
          </div>

          <p class="balance-meta">最近充值时间：{{ latestRechargeText }}</p>
        </UiCard>

        <UiCard class="activity-card" padding="md">
          <template #header>
            <div class="panel-title-group">
              <h3 class="panel-title">最近流水</h3>
              <p class="panel-sub">最近 {{ recentTransactions.length }} 条 · 共 {{ paginationConfig.total }} 条消费明细</p>
            </div>
            <button type="button" class="ghost-control" @click="transactionsDrawerOpen = true">
              全部流水
              <RightOutlined class="ghost-control__chev" />
            </button>
          </template>

          <ul v-if="recentTransactions.length" class="recent-feed">
            <li v-for="record in recentTransactions" :key="record.id" class="feed-item">
              <span class="feed-item__dot" :class="isOutflow(record) ? 'is-out' : 'is-in'" aria-hidden="true"></span>
              <div class="feed-item__main">
                <span class="feed-item__desc">{{ record.description || typeOf(record.type).name }}</span>
                <span class="feed-item__meta">
                  {{ typeOf(record.type).name }} · {{ formatDateTime(record.createdAt) }}
                </span>
              </div>
              <span class="feed-item__amount" :class="isOutflow(record) ? 'is-out' : 'is-in'">
                {{ amountLabel(record) }}
              </span>
            </li>
          </ul>
          <p v-else class="recent-empty">{{ recentEmptyText }}</p>

          <!-- 自动续费设置折叠：钱包接口没有返回续费字段，这里只说明口径、不摆假开关 -->
          <details class="wallet-fold">
            <summary class="wallet-fold__summary">自动续费设置</summary>
            <p class="wallet-fold__body">
              当前钱包接口没有返回自动续费相关字段，这一屏不提供可修改的自动续费设置，也不会凭空改掉这一家的续费状态。
            </p>
          </details>
        </UiCard>
      </div>

      <!-- 套餐 / 代金券摘要：现有钱包接口只回余额四格，没有套餐或代金券字段，这里不虚构摘要 -->

      <!-- 「还没有钱包」与「这一发没读到」是两件事，都不许被四张 ¥0.00 的卡糊过去 -->
      <a-alert
        v-if="walletNotice"
        :message="walletNotice"
        type="warning"
        show-icon
        class="wallet-notice"
      />

      <!-- 全部流水：440px 玻璃抽屉。抽屉常驻 DOM、关闭时不可见，筛选与表格状态不跟着开关丢 -->
      <div class="wallet-drawer-layer" :class="{ 'is-open': transactionsDrawerOpen }">
        <div class="wallet-drawer-backdrop" @click="transactionsDrawerOpen = false"></div>
        <aside class="wallet-drawer" role="dialog" aria-modal="true" aria-label="全部流水" tabindex="-1">
          <header class="wallet-drawer__head">
            <div class="wallet-drawer__heading">
              <h2 class="wallet-drawer__title">全部流水</h2>
              <p class="wallet-drawer__subtitle">共 {{ paginationConfig.total }} 条消费明细，可按类型、日期与关键词筛选</p>
            </div>
            <button type="button" class="wallet-drawer__close" aria-label="关闭抽屉" title="关闭" @click="transactionsDrawerOpen = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
          <div class="wallet-drawer__body">
        <!-- 充值/导出原占独立卡片、筛选又挤在 #extra，合并进一个 FilterBar（筛选靠左、按钮靠右） -->
        <filter-bar>
          <a-select
            v-model:value="queryParams.type"
            style="width: 120px"
            placeholder="类型"
            allowClear
            @change="handleFilterChange"
          >
            <a-select-option v-for="t in TRANSACTION_TYPES" :key="t.code" :value="t.code">
              {{ t.name }}
            </a-select-option>
          </a-select>
          <a-range-picker
            v-model:value="dateRange"
            value-format="YYYY-MM-DD"
            style="width: 240px"
            @change="handleDateChange"
          />
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索描述"
            style="width: 200px"
            enter-button
            @search="handleFilterChange"
          />
          <template #actions>
            <a-space>
              <a-button
                size="large"
                :loading="exportLoading"
                :disabled="requestedTenantId === null"
                @click="handleExport"
              >
                <template #icon><ExportOutlined /></template>
                导出明细
              </a-button>
              <a-button
                size="large"
                :disabled="requestedTenantId === null"
                @click="showRechargeModal"
              >
                <template #icon><DollarOutlined /></template>
                充值
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="transactionListData"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'type'">
              <a-tag :color="typeOf(record.type).color">
                {{ typeOf(record.type).name }}
              </a-tag>
            </template>
            <template v-if="column.key === 'amount'">
              <span :class="amountClass(record)">
                {{ amountLabel(record) }}
              </span>
            </template>
            <template v-if="column.key === 'balanceAfter'">
              <span class="balance-text">¥{{ formatAmount(record.balanceAfter) }}</span>
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDateTime(record.createdAt) }}
            </template>
          </template>
          <template #emptyText>
            <!-- 这一屏的空原本是 antd 的默认「暂无数据」：「这一档真的没消费过」「这一页翻过了头」
                 「选中的那一家读不到」「这一发读失败」四种念法长成一个样（M-P90）。
                 这里不摆「新建」入口：这一屏没有能造出流水行的人手工（写入另开一批）。 -->
            <empty-list-hint
              :loading="tableLoading"
              :read-failed="readFailed"
              :retry="loadTransactionList"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :not-sent="notSentLine"
            />
          </template>
        </DataTable>
          </div>
        </aside>
      </div>
    </a-spin>

    <!-- 充值表单与支付方式：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="rechargeModalVisible"
      title="账户充值"
      :width="480"
      confirm-text="确认充值"
      :loading="rechargeLoading"
      @confirm="handleConfirmRecharge"
    >
      <a-form :model="rechargeForm" layout="vertical" class="recharge-form">
        <a-form-item label="充值金额" required>
          <a-input-number
            v-model:value="rechargeForm.amount"
            :min="1"
            :max="1000000"
            :formatter="(value: number) => `¥ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')"
            :parser="(value: string) => value.replace(/\¥\s?|(,*)/g, '')"
            style="width: 100%"
            placeholder="请输入充值金额"
            size="large"
          />
        </a-form-item>
        <a-form-item label="支付方式" required>
          <!-- 值用库里那种大写代码，中文由 paymentMethod.ts 那张词表翻；
               这一档只开三种（余额支付拿来自充余额没有意义），名字与后端词表同源 -->
          <a-radio-group v-model:value="rechargeForm.paymentMethod">
            <a-radio v-for="code in RECHARGE_METHODS" :key="code" :value="code">
              <span>{{ paymentMethodLabel(code) }}</span>
            </a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model:value="rechargeForm.remark" placeholder="可选填写备注信息" :rows="3" />
        </a-form-item>
      </a-form>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  DollarOutlined,
  ExportOutlined,
  RightOutlined,
} from '@ant-design/icons-vue'
import { walletApi } from '../../api/billing'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { walletIsActive } from '../../utils/walletState'
import { paymentMethodLabel, type PaymentMethodCode } from '../../utils/paymentMethod'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  asEmptyReason,
  shouldJumpBackToFirstPage,
  JUMP_BACK_NOTICE,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSheet } from '../../components/ui'

const authStore = useAuthStore()

// 超管要选定一家客户才发请求；原来这里用「没选就退回 1 号家」，读的和充值的都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的余额和流水。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的钱包与流水。`
})

const notSentLine = ref('')

const loading = ref(false)
const tableLoading = ref(false)
const rechargeModalVisible = ref(false)
const dateRange = ref<[string, string] | undefined>()

/**
 * 流水类型的唯一词表（M-P90）：`billing_transaction.type` 那一列存的是 RECHARGE/CONSUME/REFUND/TRANSFER
 * （见 schema 那行列注释「类型:RECHARGE-充值,CONSUME-消费,REFUND-退款,TRANSFER-转账」）。
 * 上一版界面往下发的是 recharge/charge/refund 三个小写值，库里一个大写、且消费写的是 CONSUME，
 * 所以「消费」那一档永远筛不出行；下拉选项、行里的标签、金额正负号现在都读这一份。
 */
const TRANSACTION_TYPES: readonly { code: string; name: string; color: string; inflow: boolean }[] = [
  { code: 'RECHARGE', name: '充值', color: 'green', inflow: true },
  { code: 'CONSUME', name: '消费', color: 'red', inflow: false },
  { code: 'REFUND', name: '退款', color: 'blue', inflow: true },
  { code: 'TRANSFER', name: '转账', color: 'orange', inflow: true },
]

function typeOf(code: string) {
  return (
    TRANSACTION_TYPES.find(t => t.code === code) ?? {
      code,
      name: code || '-',
      color: 'default',
      inflow: true,
    }
  )
}

function amountClass(record: any): string {
  return isOutflow(record) ? 'amount-out' : 'amount-in'
}

function amountLabel(record: any): string {
  return `${isOutflow(record) ? '-' : '+'}¥${formatAmount(Number(record.amount))}`
}

/**
 * 这一行是钱进来还是出去，认它自己的余额链（balanceBefore → balanceAfter）。
 * 改前是拿类型猜的：转账那档写死 inflow:true，于是「余额提现出账」那一行
 * 在界面上念成「+¥120.00」并染成进来那种颜色——一笔往外走的钱看着像进账。
 * 行里没带这两个数（老数据/读不到）才退回按类型猜。
 */
function isOutflow(record: any): boolean {
  const before = Number(record?.balanceBefore)
  const after = Number(record?.balanceAfter)
  if (Number.isFinite(before) && Number.isFinite(after)) return after < before
  return !typeOf(String(record?.type ?? '')).inflow
}

/** 钱包那一发读失败时四张卡都不许念 0：0 是「查过了、余额是零」的结论 */
const walletReadFailed = ref('')

/** 后端答的 walletState=NONE：这家确实还没有钱包行。这与「没读到」是两件事，念法也不同 */
const walletMissing = ref(false)

const walletInfo = reactive({
  balance: 0,
  totalRecharge: 0,
  availableBalance: 0,
  frozenBalance: 0,
})

/** 这一页为什么是空的（M-P90）：读失败 / 后端答的成因两句，各占一格 */
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)

const queryParams = reactive({
  type: undefined as string | undefined,
  keyword: '',
  startDate: undefined as string | undefined,
  endDate: undefined as string | undefined,
})

const paginationConfig = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (page: number, pageSize: number) => {
    paginationConfig.current = page
    paginationConfig.pageSize = pageSize
    loadTransactionList()
  },
})

const columns = [
  { title: '交易单号', dataIndex: 'transactionNo', key: 'transactionNo', width: 200 },
  { title: '类型', key: 'type', width: 100 },
  { title: '金额', key: 'amount', width: 150 },
  { title: '余额', key: 'balanceAfter', width: 150 },
  { title: '描述', dataIndex: 'description', key: 'description', width: 200 },
  { title: '时间', key: 'createdAt', width: 180 },
]

const transactionListData = ref<any[]>([])

/** 全部流水抽屉：常驻 DOM，关闭时不可见（筛选与表格状态不跟着开关丢） */
const transactionsDrawerOpen = ref(false)

/** 右侧卡片只摆最近 4 条流水，完整列表在 440px 抽屉里 */
const recentTransactions = computed(() => transactionListData.value.slice(0, 4))

/** 最近充值时间：从当前读到的流水里取最新一笔 RECHARGE，取不到就照实说没有 */
const latestRechargeAt = computed(() => {
  let latest = ''
  let latestTime = -Infinity
  for (const row of transactionListData.value) {
    if (String(row?.type ?? '') !== 'RECHARGE') continue
    const time = new Date(String(row?.createdAt ?? '')).getTime()
    if (Number.isFinite(time) && time > latestTime) {
      latestTime = time
      latest = String(row?.createdAt ?? '')
    }
  }
  return latest
})

const latestRechargeText = computed(() => {
  if (requestedTenantId.value === null) return '—'
  if (walletReadFailed.value) return '没取到'
  if (walletMissing.value) return '—'
  if (readFailed.value) return '没取到'
  if (!latestRechargeAt.value) return '当前页没有充值记录'
  return formatDateTime(latestRechargeAt.value)
})

/** 最近流水那一格的空话：读失败 / 没选定客户 / 后端成因各说各的，不混成「没有」 */
const recentEmptyText = computed(() => {
  if (requestedTenantId.value === null) return '当前没有选定客户，未读取流水。'
  if (readFailed.value) return '这一发读失败，流水没取到。'
  if (tableLoading.value) return '正在读取流水…'
  if (emptyLine.value) return emptyLine.value
  return '这一档还没有流水。'
})

/** 充值成功后余额数字淡入更新一次（动效见样式 is-refreshed） */
const balanceJustUpdated = ref(false)
let balanceFlashTimer: ReturnType<typeof setTimeout> | null = null

function flashBalance() {
  if (balanceFlashTimer) clearTimeout(balanceFlashTimer)
  balanceJustUpdated.value = false
  nextTick(() => {
    balanceJustUpdated.value = true
    balanceFlashTimer = setTimeout(() => {
      balanceJustUpdated.value = false
      balanceFlashTimer = null
    }, 1200)
  })
}

function onWalletKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && transactionsDrawerOpen.value) {
    transactionsDrawerOpen.value = false
  }
}

// 充值这一档只开三种方式；名字与大写代码都出自 paymentMethod.ts 那张词表。
// 缺省值以前写死成 alipay：客户没点、界面也照样记一笔「支付宝」，后端现已改成点名才落账（M-P91 拍板 4）。
const RECHARGE_METHODS: PaymentMethodCode[] = ['ALIPAY', 'WECHAT', 'BANK_TRANSFER']

const rechargeForm = reactive({
  amount: 100,
  paymentMethod: '' as PaymentMethodCode | '',
  remark: '',
})

function formatAmount(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 四张卡上的钱：钱包那一发读失败就说「没取到」，不许念成 ¥0.00 */
function statText(amount: number): string {
  if (requestedTenantId.value === null) return '—'
  if (walletReadFailed.value) return '没取到'
  // 这家还没开过钱包时后端那一格回的是 null，不是零钱——摆 ¥0.00 会让人以为「查过了，就是零」
  if (walletMissing.value) return '—'
  return `¥${formatAmount(amount)}`
}

/** 四张卡下面那句话：把「还没有钱包」与「这一发没读到」分开念 */
const walletNotice = computed(() => {
  if (walletReadFailed.value) return `钱包没读到：${walletReadFailed.value}`
  if (walletMissing.value) return '这一家还没有钱包，充值后这里会显示余额'
  return ''
})

/** 筛选项一变就回第一页：否则「第 9 页 + 新条件」读回来的空页会被念成「这一档没有」 */
function handleFilterChange() {
  paginationConfig.current = 1
  loadTransactionList()
}

function handleDateChange(dates: [string, string] | undefined) {
  if (dates && dates[0] && dates[1]) {
    queryParams.startDate = dates[0]
    queryParams.endDate = dates[1]
  } else {
    queryParams.startDate = undefined
    queryParams.endDate = undefined
  }
  handleFilterChange()
}

async function loadWalletInfo() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户：不发这一发，也不摆上一家的旧数字
    walletInfo.balance = 0
    walletInfo.totalRecharge = 0
    walletInfo.availableBalance = 0
    walletInfo.frozenBalance = 0
    walletReadFailed.value = ''
    walletMissing.value = false
    loading.value = false
    return
  }
  loading.value = true
  walletReadFailed.value = ''
  walletMissing.value = false
  try {
    const res = await walletApi.getInfo(tenantId)
    if (res) {
      // walletState 的两个字面串出自后端 BillingWalletController（utils/walletState.ts 是唯一出处）
      walletMissing.value = !walletIsActive(res)
      walletInfo.balance = res.balance || 0
      walletInfo.totalRecharge = res.totalRecharge || 0
      walletInfo.availableBalance = res.availableBalance || 0
      walletInfo.frozenBalance = res.frozenBalance || 0
    }
  } catch (error) {
    // 读失败不把上一轮的旧数字继续摆着：那一眼看上去像「余额还是这些」
    logError('billing/wallet-view', error)
    walletInfo.balance = 0
    walletInfo.totalRecharge = 0
    walletInfo.availableBalance = 0
    walletInfo.frozenBalance = 0
    walletMissing.value = false
    walletReadFailed.value = describeHttpError(error)
    message.error(`加载钱包信息失败：${describeHttpError(error)}`)
  } finally {
    loading.value = false
  }
}

async function loadTransactionList() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户：不发这一发，把上一家的行、总条数一起清掉，并说清「一条都不是」
    transactionListData.value = []
    paginationConfig.total = 0
    readFailed.value = ''
    emptyLine.value = ''
    emptyReason.value = null
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，流水这一发没发出去，所以这里一条都不是（不是「这一家没有流水」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，流水这一发没发出去，所以这里一条都不是。'
    tableLoading.value = false
    return
  }
  notSentLine.value = ''
  tableLoading.value = true
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const params: any = {
      tenantId,
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    if (queryParams.type) params.type = queryParams.type
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate

    const res = await walletApi.getTransactions(params)
    transactionListData.value = res.records || []
    paginationConfig.total = res.total || 0
    emptyLine.value = res.emptyLine || ''
    emptyReason.value = asEmptyReason(res.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadTransactionList()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    logError('billing/wallet-view', 'Failed to load transactions:', error)
    // 读失败不是「一分钱都没花过」：旧行与总条数一起清掉，让这一格念出失败那一句
    transactionListData.value = []
    paginationConfig.total = 0
    readFailed.value = describeHttpError(error)
  } finally {
    tableLoading.value = false
  }
}

watch(requestedTenantId, () => {
  loadWalletInfo()
  loadTransactionList()
})

function showRechargeModal() {
  rechargeForm.amount = 100
  rechargeForm.paymentMethod = ''
  rechargeForm.remark = ''
  rechargeModalVisible.value = true
}

const rechargeLoading = ref(false)

async function handleConfirmRecharge() {
  if (!rechargeForm.amount || rechargeForm.amount <= 0) {
    message.error('请输入正确的充值金额')
    return
  }
  if (!rechargeForm.paymentMethod) {
    message.error('请选择支付方式')
    return
  }
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，这一发没发出去，没有充值。请在右上角选一家客户。')
    return
  }
  rechargeLoading.value = true
  try {
    await walletApi.recharge(tenantId, rechargeForm.amount, rechargeForm.paymentMethod)
    message.success('充值请求已提交')
    rechargeModalVisible.value = false
    await loadWalletInfo()
    await loadTransactionList()
    flashBalance()
  } catch (error) {
    message.error(`充值失败：${describeHttpError(error)}`)
    logError('billing/wallet-view', error)
  } finally {
    rechargeLoading.value = false
  }
}

const exportLoading = ref(false)

async function handleExport() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，没有导出任何流水。请在右上角选一家客户。')
    return
  }
  exportLoading.value = true
  try {
    const params: any = { tenantId }
    if (queryParams.type) params.type = queryParams.type
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate

    const res = await walletApi.exportTransactions(params)
    const blob = res as unknown as Blob
    // 上一版后端那一口回的是 `ApiResponse.ok(new byte[0])`（一段 JSON，不是文件），界面照样念「导出成功」。
    // 现在认回包形状：不是 CSV 就不念成功，是 CSV 就把导出去了几行说清楚。
    if (!blob.type.toLowerCase().includes('csv')) {
      message.error(`导出没拿到文件（后端回的是 ${blob.type || '未知类型'}）`)
      return
    }
    const text = await blob.text()
    const rows = text.split('\n').filter(line => line.trim().length > 0).length - 1
    const url = window.URL.createObjectURL(new Blob([blob]))
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `交易记录_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    message.success(rows > 0 ? `已导出 ${rows} 行明细` : '按这些筛选条件一行都没导出，文件里只有表头')
  } catch (error) {
    message.error(`导出失败：${describeHttpError(error)}`)
    logError('billing/wallet-view', error)
  } finally {
    exportLoading.value = false
  }
}

onMounted(async () => {
  document.addEventListener('keydown', onWalletKeydown)
  await loadWalletInfo()
  await loadTransactionList()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onWalletKeydown)
  if (balanceFlashTimer) clearTimeout(balanceFlashTimer)
})
</script>

<style scoped lang="less">
.wallet-view-page {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

/* 前置条件：一行灰字，不占色块 */
.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 两列：左余额卡，右最近流水卡；窄屏落成一列 */
.wallet-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
  margin-bottom: var(--ui-gap);
}

@media (max-width: 1024px) {
  .wallet-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.balance-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.wallet-recharge-btn {
  flex: none;
  border-radius: var(--ui-radius-btn);
  transition: transform var(--ui-dur-press) var(--ui-ease-press);

  &:active:not(:disabled) {
    transform: scale(0.97);
  }
}

.balance-stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ui-gap);
}

.balance-stat {
  flex: 1 1 calc(33.333% - var(--ui-gap));
  min-width: 96px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* 可用余额提到首行当大号读数（DOM 顺序仍保留四张卡的原有次序） */
.balance-stat--hero {
  order: -1;
  flex: 1 1 100%;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-hairline);
}

.stat-title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.balance-stat--hero .stat-value {
  font-size: 32px;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.03em;
}

.balance-meta {
  margin: var(--ui-gap) 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

/* 充值成功：余额数字淡入更新一次 */
.balance-stats.is-refreshed .stat-value {
  animation: wallet-balance-fade var(--ui-dur-sheet) var(--ui-ease-spring);
}

@keyframes wallet-balance-fade {
  from {
    opacity: 0.35;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.wallet-notice {
  margin-bottom: var(--ui-gap);
  border-radius: var(--ui-radius-tile);
}

/* 全部流水按钮：默认样式的小控件，不抢唯一蓝色主操作 */
.ghost-control {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
  color: var(--ui-accent-text);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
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
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }

  &__chev {
    font-size: 10px;
  }
}

/* 最近流水：44px 行高，hover 亮起 */
.recent-feed {
  list-style: none;
  margin: 0;
  padding: 0;
}

.feed-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--ui-row-height);
  padding: 0 8px;
  margin: 0 -8px;
  border-radius: var(--ui-radius-sm);
  transition: background var(--ui-dur-fast) ease;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  &:hover {
    background: var(--ui-fill-hover);
  }
}

.feed-item__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ui-fill-strong);

  &.is-in {
    background: var(--ui-green-text);
  }

  &.is-out {
    background: var(--ui-orange-text);
  }
}

.feed-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.feed-item__desc {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.feed-item__meta {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

.feed-item__amount {
  flex: none;
  font-size: var(--ui-font-body);
  font-weight: 600;
  font-variant-numeric: tabular-nums;

  &.is-in {
    color: var(--ui-green-text);
  }

  &.is-out {
    color: var(--ui-orange-text);
  }
}

.recent-empty {
  margin: 0;
  padding: 12px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 自动续费设置折叠 */
.wallet-fold {
  margin-top: var(--ui-gap);
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  &__summary {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: var(--ui-font-caption-line);
    cursor: pointer;
  }

  &__body {
    margin: 8px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* 全部流水抽屉：玻璃只用于抽屉本体；关闭时整层 display:none，页面不占位 */
.wallet-drawer-layer {
  display: none;

  &.is-open {
    display: block;
  }
}

.wallet-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1900;
  background: var(--ui-backdrop);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}

.wallet-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 1901;
  display: flex;
  flex-direction: column;
  width: 440px;
  max-width: calc(100vw - 12px);
  color: var(--ui-label);
  background: var(--ui-glass-sheet-bg);
  border-left: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-sheet) 0 0 var(--ui-radius-sheet);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  font-family: var(--ui-font-family);
  animation: wallet-drawer-in var(--ui-dur-sheet) var(--ui-ease-spring);

  &:focus {
    outline: none;
  }

  &__head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    min-height: 50px;
    padding: 12px 14px 10px 18px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__heading {
    min-width: 0;
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  &__subtitle {
    margin: 2px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__close {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-control-height-sm);
    height: var(--ui-control-height-sm);
    color: var(--ui-label-2);
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      color: var(--ui-label);
      background: var(--ui-control-bg-hover);
    }

    &:active {
      transform: scale(0.96);
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__body {
    flex: 1;
    min-height: 0;
    padding: 14px 18px 20px;
    overflow-y: auto;
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
  }

  :deep(.ant-table) {
    background: var(--ui-surface);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height);
    font-size: var(--ui-font-body);
  }
}

@keyframes wallet-drawer-in {
  from {
    opacity: 0;
    transform: translateX(24px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

/* 表格里的金额与类型：等宽数字 + 统一进/出语义色 */
.amount-in {
  color: var(--ui-green-text);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.amount-out {
  color: var(--ui-orange-text);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.balance-text {
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

.recharge-form {
  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

@media (prefers-reduced-motion: reduce) {
  .balance-stats.is-refreshed .stat-value,
  .wallet-drawer {
    animation: none;
  }

  .wallet-recharge-btn,
  .ghost-control,
  .feed-item,
  .wallet-drawer__close {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .wallet-drawer {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
