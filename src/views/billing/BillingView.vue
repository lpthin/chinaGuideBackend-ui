<template>
  <div class="billing-page">
    <PageTitle />
    <!-- 这一屏每一张卡的数都是按客户分开记的。改前没选客户时它拿 `|| 1` 兜底，屏上摆的其实是
         admin 账号名下那一家的账，而界面一个字不提。现在先说清在看谁的账，没选定就不取数。 -->
    <div class="scope-line" data-testid="scope-line">{{ scopeSentence }}</div>

    <!-- 没选定客户时的聚焦卡（批 2 UI 收敛）：图标 + 一句引导 + 客户快选，进来第一眼就能把账摆出来。
         「还没有选定客户」是状态锚句，一字不动；两句长引导减成一句，去哪切答案直接摆在卡上。 -->
    <div v-if="requestedTenantId === null" class="pick-tenant">
      <div class="pick-tenant__icon"><TeamOutlined /></div>
      <StateBlock
        state="not-measured"
        title="还没有选定客户"
        detail="余额、账单、消费都是一户一本地记的，这一屏没有「全平台合计」这一格。"
        next="在下面选一家客户，这里就摆它自己的账。"
      >
        <a-select
          class="pick-tenant__select"
          show-search
          :value="undefined"
          :loading="tenantQuickLoading"
          :options="tenantQuickOptions"
          :filter-option="filterTenantOption"
          placeholder="选择客户后立即查看它的账"
          style="width: 280px"
          @change="pickTenant"
        />
      </StateBlock>
    </div>

    <a-spin v-else :spinning="loading">
      <!-- 顶部四张纯白轻指标卡（可用余额 / 账单总数 / 本月消费 / 冻结金额）：不透明、不模糊 -->
      <div class="metric-grid">
        <div class="metric-card">
          <div class="metric-card__main">
            <span class="metric-card__icon metric-card__icon--green"><WalletOutlined /></span>
            <div class="metric-card__info">
              <div class="stat-value">{{ walletStatText(accountBalance.availableBalance) }}</div>
              <div class="stat-title">可用余额</div>
            </div>
          </div>
          <div class="metric-card__actions">
            <a-button type="link" size="small" @click="showRechargeModal">充值</a-button>
            <a-button type="link" size="small" @click="showWithdrawModal">提现</a-button>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-card__main">
            <span class="metric-card__icon metric-card__icon--blue"><FileTextOutlined /></span>
            <div class="metric-card__info">
              <!-- 这一格以前读的是列表的 total：读失败时那个数被清成 0，屏上就念成「账单总数 0」。
                   现在没读到、或这家读不到，都不许摆 0 -->
              <div class="stat-value" data-testid="card-invoice-total">{{ invoiceTotalText }}</div>
              <div class="stat-title">{{ filterActive ? '筛选命中条数' : '账单总数' }}</div>
            </div>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-card__main">
            <span class="metric-card__icon metric-card__icon--orange"><DollarOutlined /></span>
            <div class="metric-card__info">
              <div class="stat-value" data-testid="card-month">{{ monthStatText }}</div>
              <div class="stat-title">本月消费</div>
            </div>
          </div>
          <!-- 改前这一格靠 v-if 在上月为 0 时整块不画，而接口那一发回的是编出来的 +100%：
               界面把它藏起来不等于后端没说过。现在「比不出」有三种成因，各说一句，都由
               后端那格 growthRate=null 触发，界面不再自己拿上月的数当分母去猜。 -->
          <div class="metric-card__extra">
            <span
              v-if="growthArrow"
              :class="growthArrow === 'up' ? 'growth-up' : 'growth-down'"
              data-testid="growth-arrow"
            >
              {{ growthArrow === 'up' ? '+' : '' }}{{ formatDecimal(consumptionStats.growthRate, 1) }}%
            </span>
            <span v-else class="growth-none" data-testid="growth-line">{{ growthSentence }}</span>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-card__main">
            <span class="metric-card__icon metric-card__icon--indigo"><BankOutlined /></span>
            <div class="metric-card__info">
              <!-- 这一张以前读的是「信用额度」：后端那一格写死 50000.00，库里没有这一列（M-P91 拍板 2）。
                   换成读真有的 frozen_balance，标题一并改口 -->
              <div class="stat-value">{{ walletStatText(accountBalance.frozenBalance) }}</div>
              <div class="stat-title">冻结金额</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 「这家还没有钱包」与「这一发没读到」分开念，四张卡不许用 ¥0.00 糊过去 -->
      <a-alert
        v-if="walletNotice"
        :message="walletNotice"
        type="warning"
        show-icon
        style="margin-bottom: 16px"
      >
        <template #action>
          <a-button size="small" :loading="loading" :disabled="loading" @click="reloadWalletAndStats">重新读取</a-button>
        </template>
      </a-alert>

      <!-- 「本月消费」这一张卡的成因：后端给了成因就原样念它那一句话，界面不抄第二份 -->
      <div v-if="overviewNotice" class="scope-line scope-line--warn" data-testid="backend-reason">
        {{ overviewNotice }}
      </div>
      <a-button
        v-if="overviewNotice"
        size="small"
        type="link"
        style="padding: 0; margin-bottom: 16px"
        @click="reloadWalletAndStats"
      >
        重新读取本月消费
      </a-button>

      <UiCard class="package-panel" padding="md">
        <template #header>
          <div class="panel-title-group">
            <h3 class="panel-title">充值套餐</h3>
            <p class="panel-sub">点一档套餐就按那一档的金额打开充值弹窗。</p>
          </div>
        </template>
        <div class="package-grid">
          <div
            v-for="pkg in rechargePackages"
            :key="pkg.id"
            :class="['package-card', { popular: pkg.isPopular, recommended: pkg.isRecommended }]"
          >
            <div v-if="pkg.isPopular" class="package-badge popular">热门</div>
            <div v-if="pkg.isRecommended" class="package-badge recommended">推荐</div>
            <div class="package-name">{{ pkg.name }}</div>
            <div class="package-price">
              <span class="price-symbol">¥</span>
              <span class="price-value">{{ pkg.discountAmount }}</span>
            </div>
            <div class="package-original" v-if="pkg.originalAmount > pkg.discountAmount">
              原价 ¥{{ pkg.originalAmount }}
            </div>
            <div class="package-bonus" v-if="pkg.bonusAmount > 0">
              赠送 ¥{{ pkg.bonusAmount }}
            </div>
            <div class="package-total">
              到账 ¥{{ pkg.totalAmount }}
            </div>
            <a-button block @click="handleRechargePackage(pkg.id)">立即购买</a-button>
          </div>
        </div>
      </UiCard>

      <!-- 玻璃工具栏：账期 Popover + 日期区间 + 状态 / 关键词筛选 + 导出 / 更多 -->
      <div class="billing-toolbar">
        <div class="billing-toolbar__row">
          <UiPopover v-model:open="periodOpen" placement="bottom-start" :width="240">
            <template #trigger>
              <button
                type="button"
                class="glass-control period-trigger"
                aria-label="账期"
                :aria-expanded="periodOpen"
              >
                <CalendarOutlined />
                <span class="period-trigger__label">账期</span>
                <span class="period-trigger__value">{{ periodLabel }}</span>
                <DownOutlined class="period-trigger__chev" />
              </button>
            </template>
            <div class="period-menu" role="menu">
              <button
                v-for="preset in periodPresets"
                :key="preset.key"
                type="button"
                role="menuitemradio"
                class="period-menu__item"
                :aria-checked="activePeriodKey === preset.key"
                @click="applyPeriodPreset(preset.key)"
              >
                <span>{{ preset.label }}</span>
                <CheckOutlined v-if="activePeriodKey === preset.key" class="period-menu__check" />
              </button>
              <p class="period-menu__note">也可以在右侧直接选具体日期区间。</p>
            </div>
          </UiPopover>

          <a-range-picker
            v-model:value="dateRange"
            value-format="YYYY-MM-DD"
            class="billing-range"
            @change="handleDateChange"
          />
          <a-select
            v-model:value="queryParams.status"
            class="billing-status"
            placeholder="状态"
            allowClear
            @change="loadInvoices"
          >
            <a-select-option :value="InvoiceStatus.PENDING">待支付</a-select-option>
            <a-select-option :value="InvoiceStatus.PAID">已支付</a-select-option>
            <a-select-option :value="InvoiceStatus.OVERDUE">已逾期</a-select-option>
            <a-select-option :value="InvoiceStatus.CANCELLED">已取消</a-select-option>
          </a-select>
          <a-input-search
            v-model:value="queryParams.keyword"
            class="billing-search"
            placeholder="搜索账单号"
            enter-button
            @search="loadInvoices"
          />
          <span class="billing-toolbar__spacer"></span>
          <a-button
            class="billing-tool"
            :loading="exportLoading"
            :disabled="exportLoading"
            @click="handleExport"
          >
            导出
          </a-button>
          <UiPopover v-model:open="moreOpen" placement="bottom-end" :width="220">
            <template #trigger>
              <button
                type="button"
                class="glass-control"
                aria-label="更多操作"
                :aria-expanded="moreOpen"
              >
                <EllipsisOutlined />
                更多
              </button>
            </template>
            <div class="more-menu" role="menu">
              <button type="button" class="more-menu__item" @click="reloadFromMenu">重新读取余额与统计</button>
              <button type="button" class="more-menu__item" @click="refreshListFromMenu">刷新账单列表</button>
            </div>
          </UiPopover>
        </div>
      </div>

      <!-- 纯白账单卡：卡片名跟着里面这批数据走 -->
      <UiCard class="billing-card" padding="none">
        <template #header>
          <div class="billing-card__head">
            <div class="panel-title-group">
              <h3 class="panel-title">账单列表</h3>
              <p class="panel-sub">点击任意一行打开右侧账单详情。</p>
            </div>
            <span class="billing-card__count">{{ listCountText }}</span>
          </div>
        </template>
        <div class="billing-table-wrap" :class="{ 'is-loading': tableLoading }">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="invoiceColumns"
          :data-source="invoiceList"
          :pagination="pagination"
          :row-key="(record: any) => record.id"
          :loading="tableLoading"
          :error="invoiceReadFailed"
          :retry="loadInvoices"
          :keep-stale-on-error="true"
          :stale-key="invoiceContextKey"
          :custom-row="invoiceRowAttrs"
        >
          <template #emptyText>
            <!-- 空列表有三种完全不同的成因（真的没有 / 这一家读不到 / 这一页翻过了头），
                 还有一种是这次压根没读回来；话由 EmptyListHint 按后端那份成因原文分开念 -->
            <empty-list-hint
              :loading="tableLoading"
              :read-failed="invoiceReadFailed"
              :retry="loadInvoices"
              :empty-line="invoiceEmptyLine"
              :empty-reason="invoiceEmptyReason"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'invoiceNo'">
              <a @click="viewInvoiceDetail(record)">{{ record.invoiceNo }}</a>
            </template>
            <template v-if="column.key === 'title'">
              <!-- 读口以前会把没填的抬头编成「账单」，现在原样回 null：没填就摆「—」，不替它起名 -->
              {{ record.title || '—' }}
            </template>
            <template v-if="column.key === 'amount'">
              <span class="amount">¥{{ formatAmount(record.amount) }}</span>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusName(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'paymentMethod'">
              {{ paymentMethodLabel(record.paymentMethod) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="viewInvoiceDetail(record)">
                  详情
                </a-button>
                <a-button
                  v-if="record.status === InvoiceStatus.PENDING"
                  type="link"
                  size="small"
                  @click="handlePay(record)"
                >
                  支付
                </a-button>
              </a-space>
            </template>
          </template>
        </DataTable>
        </div>
      </UiCard>
    </a-spin>

    <a-modal
      v-model:open="rechargeModalVisible"
      title="账户充值"
      width="520px"
      :confirm-loading="rechargeLoading"
      @ok="handleConfirmRecharge"
    >
      <a-form :model="rechargeForm" layout="vertical">
        <a-form-item label="充值金额">
          <a-input-number
            v-model:value="rechargeForm.amount"
            :min="1"
            :max="100000"
            :formatter="(value: number) => `¥ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')"
            :parser="(value: string) => value.replace(/\¥\s?|(,*)/g, '')"
            style="width: 100%"
            placeholder="请输入充值金额"
          />
        </a-form-item>
        <a-form-item label="支付方式">
          <!-- 值用库里那种大写代码，中文由 paymentMethod.ts 那张词表翻；
               充值方式不再预先选中，让点的人自己点名（后端会校验） -->
          <a-radio-group v-model:value="rechargeForm.paymentMethod">
            <a-radio v-for="code in RECHARGE_METHODS" :key="code" :value="code">
              <span>{{ paymentMethodLabel(code) }}</span>
            </a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      v-model:open="withdrawModalVisible"
      title="账户提现"
      width="520px"
      @ok="handleConfirmWithdraw"
    >
      <a-form :model="withdrawForm" layout="vertical">
        <a-form-item label="提现金额">
          <a-input-number
            v-model:value="withdrawForm.amount"
            :min="1"
            :max="accountBalance.availableBalance ?? undefined"
            :formatter="(value: number) => `¥ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')"
            :parser="(value: string) => value.replace(/\¥\s?|(,*)/g, '')"
            style="width: 100%"
            placeholder="请输入提现金额"
          />
        </a-form-item>
        <a-form-item label="提现账户">
          <a-select v-model:value="withdrawForm.accountId" placeholder="请选择提现账户">
            <a-select-option value="1">招商银行 ****8888</a-select-option>
            <a-select-option value="2">支付宝 138****8888</a-select-option>
          </a-select>
        </a-form-item>
      </a-form>
    </a-modal>

    <InvoiceDetailDrawer
      v-model:open="detailDrawerVisible"
      :invoice-id="currentInvoiceId"
      @paid="loadInvoices"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  WalletOutlined,
  FileTextOutlined,
  DollarOutlined,
  BankOutlined,
  TeamOutlined,
  CalendarOutlined,
  DownOutlined,
  CheckOutlined,
  EllipsisOutlined,
} from '@ant-design/icons-vue'
import { InvoiceStatus, Currency } from '../../types/billing'
import { invoiceStatusLabel, invoiceStatusColor } from '../../utils/invoiceStatus'
import type { Invoice, OverviewStats, RechargePackage } from '../../types/billing'
import type { Tenant } from '../../types/workspace'
import { tenantApi } from '../../api/workspace'
import { walletApi, packageApi, statsApi, invoiceApi, balanceApi } from '../../api/billing'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime, formatDecimal } from '../../utils/format'
import { paymentMethodLabel, type PaymentMethodCode } from '../../utils/paymentMethod'
import { walletIsActive } from '../../utils/walletState'
import { useAuthStore } from '../../stores/auth'
import InvoiceDetailDrawer from './InvoiceDetailDrawer.vue'
import DataTable from '../../components/DataTable.vue'
import StateBlock from '../../components/StateBlock.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { UiCard, UiPopover } from '../../components/ui'
import { asEmptyReason, shouldJumpBackToFirstPage, JUMP_BACK_NOTICE, type EmptyReason } from '../../utils/emptyPage'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

const loading = ref(false)
const tableLoading = ref(false)
const rechargeLoading = ref(false)
const exportLoading = ref(false)
const rechargeModalVisible = ref(false)
const withdrawModalVisible = ref(false)
const detailDrawerVisible = ref(false)
const currentInvoiceId = ref<number | null>(null)
const dateRange = ref<[string, string] | undefined>()
const periodOpen = ref(false)
const moreOpen = ref(false)

// 卡片上那两个金额是「读回来的」，读不到就是 null，不许用 0 冒充「查过了，就是零钱」
const accountBalance = reactive({
  balance: null as number | null,
  frozenBalance: null as number | null,
  availableBalance: null as number | null,
  currency: Currency.CNY,
  totalIncome: null as number | null,
  totalExpense: null as number | null,
})

// 「这家还没有钱包」与「这一发没读到」是两件事，分开记（见 utils/walletState.ts）
const walletMissing = ref(false)
const walletReadFailed = ref('')

/**
 * 「本月消费」那一张卡。三个数都是「读回来的」，读不到一律 null，界面上摆「—」或「没取到」，
 * 不许用 0 冒充「查过了，就是零」。`growthRate` 只认后端那一格：没有分母就是 null，
 * 界面不许自己拿上月的数去除（改前后端在上月为 0 时写死回 100，这一发实测就是 +100%）。
 */
const consumptionStats = reactive({
  monthAmount: null as number | null,
  lastMonthAmount: null as number | null,
  growthRate: null as number | null,
})

/** 这一张卡这一发是哪一种：还没取 / 取到了 / 这一发没读到 / 这一家在库里没有身份 */
const overviewState = ref<'idle' | 'ok' | 'failed' | 'unreadable'>('idle')
const overviewReadFailed = ref('')
/** 成因那句话只用后端那一份原文（`EmptyResultReasons`），界面不抄第二份 */
const overviewReason = ref('')

const queryParams = reactive({
  // 这里以前挂着一个 `tenantId: getTenantId()`：四个加载函数各取各的局部值，这一格没人读
  status: undefined as InvoiceStatus | undefined,
  keyword: '',
  startDate: undefined as string | undefined,
  endDate: undefined as string | undefined,
})

const pagination = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (page: number, pageSize: number) => {
    pagination.current = page
    pagination.pageSize = pageSize
    loadInvoices()
  },
})

/**
 * M2：账单明细允许「刷新失败留上一次」，但客户 / 状态 / 关键词 / 时间档 / 页码一变就作废。
 * 跨档留行 = 把另一档的钱端到这一档，比白屏更坏。
 */
const invoiceContextKey = computed(() =>
  [
    authStore.selectedTenantId ?? '',
    queryParams.status ?? '',
    queryParams.keyword,
    queryParams.startDate ?? '',
    queryParams.endDate ?? '',
    pagination.current,
    pagination.pageSize
  ].join('|')
)

const rechargePackages = ref<RechargePackage[]>([])

const invoiceList = ref<Invoice[]>([])

// 账单列表这一发是哪一种：读失败 / 后端答了成因 / 后端没答（null），三件事分开记
const invoiceReadFailed = ref('')
const invoiceEmptyLine = ref('')
const invoiceEmptyReason = ref<EmptyReason>(null)

const invoiceColumns = [
  { title: '账单号', dataIndex: 'invoiceNo', key: 'invoiceNo', width: 180 },
  { title: '账单标题', dataIndex: 'title', key: 'title', width: 200 },
  { title: '金额', key: 'amount', width: 120 },
  { title: '状态', key: 'status', width: 100 },
  { title: '支付方式', key: 'paymentMethod', width: 100 },
  { title: '到期日', dataIndex: 'dueDate', key: 'dueDate', width: 120, customRender: ({ text }: { text?: string }) => formatDate(text) },
  { title: '支付时间', dataIndex: 'paidAt', key: 'paidAt', width: 180, customRender: ({ text }: { text?: string }) => formatDateTime(text) },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180, customRender: ({ text }: { text?: string }) => formatDateTime(text) },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 },
]

// 充值这一档只开三种方式（与钱包屏那一档保持一致）；中文与大写代码都出自 paymentMethod.ts 那张词表。
// 后端接受词表里的五种，这里只摆这三种是界面选择，不是后端闸。
const RECHARGE_METHODS: PaymentMethodCode[] = ['ALIPAY', 'WECHAT', 'BANK_TRANSFER']

const rechargeForm = reactive({
  amount: 100,
  paymentMethod: '' as PaymentMethodCode | '',
})

const withdrawForm = reactive({
  amount: 100,
  accountId: undefined as string | undefined,
})

/**
 * 这一屏的账属于谁。
 *
 * 改前这里写的是 `selectedTenantId || tenantId || 1`：`tenantId` 那个 getter 在没人选客户时回的是
 * 登录账号名下那一家，最后那个 `|| 1` 更会把人指到第一家去。超管打开这一屏、还没点租户切换时，
 * 屏上摆的其实是 admin 名下那一家的余额、账单和消费，而界面一个字不提。
 * 现在没选定客户就是 null：一发 `/api/billing/*` 都不发，屏上只说「还没有选定客户」。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeSentence = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，下面不发请求、也不摆任何一家的账。'
      : '登录信息里没有客户编号，下面不摆数。'
  }
  const code = authStore.selectedTenantCode
  const who = authStore.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的账，余额、账单、消费都按这一家分开记。`
})

function formatAmount(amount?: number | null): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '-'
  return Number(amount).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function getStatusName(status: InvoiceStatus): string {
  return invoiceStatusLabel(status)
}

function getStatusColor(status: InvoiceStatus): string {
  return invoiceStatusColor(status)
}

/** 第二张卡的数就是列表的总数：一有筛选它就不是「账单总数」了，标题跟着改口 */
const filterActive = computed(() =>
  Boolean(queryParams.status || queryParams.keyword || queryParams.startDate || queryParams.endDate)
)

/**
 * 这张卡以前永远念 `pagination.total`：读失败时那一格被清成 0，屏上就是「账单总数 0」；
 * 这一家读不到时也是 0。0 在这里只说一件事——查过了，真的没有——所以另外两种不许摆 0。
 */
const invoiceTotalText = computed(() => {
  if (invoiceReadFailed.value) return '没取到'
  if (invoiceEmptyReason.value === 'NOT_VISIBLE') return '—'
  return String(pagination.total)
})

/** 列表卡头那句条数：跟第二张卡同一个口径，读失败 / 读不到都不许念成 0 条 */
const listCountText = computed(() => {
  if (invoiceReadFailed.value) return '条数没取到'
  if (invoiceEmptyReason.value === 'NOT_VISIBLE') return '这一档读不到'
  return `共 ${pagination.total} 条`
})

/** 卡片上的钱：读失败说「没取到」，这家没开过钱包说「—」，都不许念成 ¥0.00 */
function walletStatText(amount: number | null): string {
  if (walletReadFailed.value) return '没取到'
  if (amount === null || amount === undefined) return '—'
  return `¥${formatAmount(amount)}`
}

/** 四张卡下面那句话：把「还没有钱包」与「这一发没读到」分开念 */
const walletNotice = computed(() => {
  if (walletReadFailed.value) return `钱包没读到：${walletReadFailed.value}`
  if (walletMissing.value) return '这一家还没有钱包，充值后这里会显示余额'
  return ''
})

/** 「本月消费」那一格的钱：没取到念「没取到」，读不到或没数摆「—」，都不摆 ¥0.00 */
const monthStatText = computed(() => {
  if (overviewState.value === 'failed') return '没取到'
  const amount = consumptionStats.monthAmount
  if (amount === null || amount === undefined) return '—'
  return `¥${formatAmount(amount)}`
})

/** 只有后端真给了一个百分比才画涨跌；界面不拿上月那一格自己算 */
const growthArrow = computed<'up' | 'down' | null>(() => {
  const rate = consumptionStats.growthRate
  if (rate === null || rate === undefined) return null
  return rate >= 0 ? 'up' : 'down'
})

/** 比不出涨跌有三种成因，各说一句；改前那一形是靠 v-if 整块不画，谁也不知道为什么没有 */
const growthSentence = computed(() => {
  if (overviewState.value === 'unreadable') return '这一家读不到，比不出涨跌'
  if (overviewState.value === 'failed') return '这次没取到，比不出涨跌'
  return '上月没有消费，比不出涨跌'
})

/** 「本月消费」那张卡下面的成因：后端那句话原样念 */
const overviewNotice = computed(() => {
  if (overviewState.value === 'unreadable') return overviewReason.value
  if (overviewState.value === 'failed') return `本月消费没取到：${overviewReadFailed.value}`
  return ''
})

/**
 * 没选定客户时把上一家的数抹掉。
 *
 * 留着不抹，屏上看上去像「这一家的余额还是这些」，而那一串数其实是刚才另一家的。
 */
function clearDisplayedNumbers() {
  accountBalance.balance = null
  accountBalance.frozenBalance = null
  accountBalance.availableBalance = null
  accountBalance.totalIncome = null
  accountBalance.totalExpense = null
  walletMissing.value = false
  walletReadFailed.value = ''
  consumptionStats.monthAmount = null
  consumptionStats.lastMonthAmount = null
  consumptionStats.growthRate = null
  overviewState.value = 'idle'
  overviewReadFailed.value = ''
  overviewReason.value = ''
  rechargePackages.value = []
  invoiceList.value = []
  invoiceReadFailed.value = ''
  invoiceEmptyLine.value = ''
  invoiceEmptyReason.value = null
  pagination.total = 0
}

async function reloadWalletAndStats() {
  await Promise.all([loadWalletInfo(), loadStats()])
  loadInvoices()
}

async function loadWalletInfo() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  walletReadFailed.value = ''
  walletMissing.value = false
  try {
    const res = await walletApi.getInfo(tenantId)
    if (res) {
      // walletState 的两个字面串出自后端 BillingWalletController（utils/walletState.ts 是唯一出处）
      walletMissing.value = !walletIsActive(res)
      accountBalance.balance = res.balance ?? null
      accountBalance.frozenBalance = walletMissing.value ? null : (res.frozenAmount ?? res.frozenBalance ?? 0)
      accountBalance.availableBalance = walletMissing.value ? null : (res.availableBalance ?? 0)
      accountBalance.totalIncome = res.totalRecharge ?? res.totalIncome ?? null
      accountBalance.totalExpense = res.totalConsume ?? res.totalExpense ?? null
    }
  } catch (error: any) {
    logError('billing/billing-view', '加载钱包信息失败:', error)
    // 读失败不把上一轮的旧数字继续摆着：那一眼看上去像「余额还是这些」
    accountBalance.balance = null
    accountBalance.frozenBalance = null
    accountBalance.availableBalance = null
    accountBalance.totalIncome = null
    accountBalance.totalExpense = null
    walletMissing.value = false
    walletReadFailed.value = describeHttpError(error)
    message.error(`加载钱包信息失败：${describeHttpError(error)}`)
  }
}

async function loadPackages() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  try {
    const res = await packageApi.list(tenantId)
    rechargePackages.value = res as unknown as RechargePackage[]
  } catch (error: any) {
    logError('billing/billing-view', '加载充值套餐失败:', error)
    message.error(`加载充值套餐失败：${describeHttpError(error)}`)
    rechargePackages.value = []
  }
}

async function loadStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  // 先把上一轮的数抹掉再发这一发：留着不抹，读失败时屏上看着像「数还是这些」
  consumptionStats.monthAmount = null
  consumptionStats.lastMonthAmount = null
  consumptionStats.growthRate = null
  overviewReadFailed.value = ''
  overviewReason.value = ''
  try {
    const res = (await statsApi.overview(tenantId)) as OverviewStats | null
    if (!res) {
      overviewState.value = 'failed'
      overviewReadFailed.value = '后端一个字没回'
      return
    }
    // 「这一家在这库里没有身份」与「这一家这个月没花钱」是两件事，后端分两格说，界面分开念
    if (res.tenantUnreadable) {
      overviewState.value = 'unreadable'
      overviewReason.value = res.emptyLine ?? '这一家读不到'
      return
    }
    overviewState.value = 'ok'
    consumptionStats.monthAmount = res.thisMonthConsume ?? res.monthAmount ?? null
    consumptionStats.lastMonthAmount = res.lastMonthConsume ?? null
    // 改前这里是 `res.growthRate || 0`：后端没有分母时回 null，这一句把「比不出」抹成「持平」
    consumptionStats.growthRate = res.growthRate ?? null
  } catch (error: any) {
    logError('billing/billing-view', '加载消费统计失败:', error)
    overviewState.value = 'failed'
    overviewReadFailed.value = describeHttpError(error)
    message.error(`加载消费统计失败：${describeHttpError(error)}`)
  }
}

async function loadInvoices() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  tableLoading.value = true
  invoiceReadFailed.value = ''
  invoiceEmptyLine.value = ''
  invoiceEmptyReason.value = null
  try {
    const params: any = {
      tenantId,
      page: pagination.current,
      size: pagination.pageSize,
    }
    if (queryParams.status) params.status = queryParams.status
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate

    const res = await invoiceApi.list(params)
    invoiceList.value = res.records || []
    pagination.total = res.total || 0
    invoiceEmptyLine.value = res.emptyLine || ''
    invoiceEmptyReason.value = asEmptyReason(res.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(invoiceEmptyReason.value, pagination.current)) {
      pagination.current = 1
      await loadInvoices()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error: any) {
    logError('billing/billing-view', '加载账单列表失败:', error)
    // 读失败不是「一张账单都没有」：行与总条数一起清掉，让这一格念出失败那一句
    invoiceList.value = []
    pagination.total = 0
    invoiceReadFailed.value = describeHttpError(error)
  } finally {
    tableLoading.value = false
  }
}

async function loadAllData() {
  if (requestedTenantId.value === null) {
    // 改前这一发照样出去，参数取的是 `|| 1`：超管没选客户时看的是别人家的账
    clearDisplayedNumbers()
    return
  }
  loading.value = true
  try {
    await Promise.all([
      loadWalletInfo(),
      loadPackages(),
      loadStats(),
      loadInvoices(),
    ])
  } finally {
    loading.value = false
  }
}

function handleDateChange(dates: [string, string] | undefined) {
  if (dates && dates[0] && dates[1]) {
    queryParams.startDate = dates[0]
    queryParams.endDate = dates[1]
  } else {
    queryParams.startDate = undefined
    queryParams.endDate = undefined
  }
  loadInvoices()
}

/** 账期快选：只是替人填起止日期，走的还是 handleDateChange 那一条路 */
const periodPresets = [
  { key: 'all', label: '全部账期' },
  { key: 'thisMonth', label: '本月' },
  { key: 'lastMonth', label: '上月' },
  { key: 'last30', label: '近 30 天' },
] as const

function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function presetRange(key: string): [string, string] | undefined {
  const now = new Date()
  if (key === 'thisMonth') {
    return [isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), isoDate(now)]
  }
  if (key === 'lastMonth') {
    return [
      isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
    ]
  }
  if (key === 'last30') {
    const start = new Date(now)
    start.setDate(start.getDate() - 29)
    return [isoDate(start), isoDate(now)]
  }
  return undefined
}

const activePeriodKey = computed(() => {
  const { startDate, endDate } = queryParams
  if (!startDate || !endDate) return 'all'
  const matched = periodPresets.find(preset => {
    const range = presetRange(preset.key)
    return Boolean(range) && range![0] === startDate && range![1] === endDate
  })
  return matched ? matched.key : 'custom'
})

const periodLabel = computed(() => {
  const key = activePeriodKey.value
  if (key === 'all') return '全部'
  if (key === 'custom') return `${queryParams.startDate} ~ ${queryParams.endDate}`
  return periodPresets.find(preset => preset.key === key)?.label ?? ''
})

function applyPeriodPreset(key: string) {
  periodOpen.value = false
  dateRange.value = presetRange(key)
  handleDateChange(dateRange.value)
}

function reloadFromMenu() {
  moreOpen.value = false
  reloadWalletAndStats()
}

function refreshListFromMenu() {
  moreOpen.value = false
  loadInvoices()
}

async function handleExport() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  exportLoading.value = true
  try {
    const params: any = { tenantId }
    if (queryParams.status) params.status = queryParams.status
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate
    // 搜索框那一格以前不给导出：列表筛了关键词念 1 张、下载下来的文件里是全部 3 张，
    // 而导出那一口本来就认 keyword（三列一起 LIKE）。筛了什么就导出什么，两口同一份条件。
    if (queryParams.keyword) params.keyword = queryParams.keyword

    const res = await invoiceApi.export(params)
    const blob = res as unknown as Blob
    // 上一版不分形状就念「导出成功」：后端那一口要是回了 JSON（错误包），界面也会说导出好了。
    // 现在认回包形状：不是 CSV 就不念成功，是 CSV 就把导出去几行说清楚。
    if (!blob.type?.toLowerCase().includes('csv')) {
      message.error(`导出没拿到文件（后端回的是 ${blob.type || '未知类型'}）`)
      return
    }
    const text = await blob.text()
    const rows = text.split('\n').filter(line => line.trim().length > 0).length - 1
    const url = window.URL.createObjectURL(new Blob([blob]))
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `账单导出_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    message.success(rows > 0 ? `已导出 ${rows} 张账单` : '按这些筛选条件一张都没导出，文件里只有表头')
  } catch (error: any) {
    logError('billing/billing-view', '导出失败:', error)
    message.error(`导出失败：${describeHttpError(error)}`)
  } finally {
    exportLoading.value = false
  }
}

function showRechargeModal() {
  rechargeForm.amount = 100
  rechargeForm.paymentMethod = ''
  rechargeModalVisible.value = true
}

function showWithdrawModal() {
  withdrawForm.amount = 100
  withdrawForm.accountId = undefined
  withdrawModalVisible.value = true
}

async function handleConfirmRecharge() {
  if (!rechargeForm.amount || rechargeForm.amount <= 0) {
    message.warning('请输入充值金额')
    return
  }
  if (!rechargeForm.paymentMethod) {
    message.error('请选择支付方式')
    return
  }
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  rechargeLoading.value = true
  try {
    await walletApi.recharge(tenantId, rechargeForm.amount, rechargeForm.paymentMethod)
    message.success('充值成功')
    rechargeModalVisible.value = false
    await loadWalletInfo()
    await loadStats()
  } catch (error: any) {
    logError('billing/billing-view', '充值失败:', error)
    message.error(`充值失败：${describeHttpError(error)}`)
  } finally {
    rechargeLoading.value = false
  }
}

async function handleConfirmWithdraw() {
  if (!withdrawForm.amount || withdrawForm.amount <= 0) {
    message.warning('请输入提现金额')
    return
  }
  if (!withdrawForm.accountId) {
    message.warning('请选择提现账户')
    return
  }
  if (accountBalance.availableBalance === null) {
    // 余额没读到就不让点：这时候说什么「不能超过可用余额」都是空口保证，后端才是真正的闸
    message.warning('可用余额还没读到，请刷新页面后再提现')
    return
  }
  if (withdrawForm.amount > accountBalance.availableBalance) {
    message.warning('提现金额不能超过可用余额')
    return
  }

  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  try {
    // 后端 /billing/balance/withdraw 只认 amount，这两个「提现账户」是界面自己摆的、提交上去没人读
    // （M-P91 收口时登记为待拍板，不在这一批偷偷改口径）
    const accountInfo = {
      accountId: withdrawForm.accountId,
      accountType: withdrawForm.accountId === '1' ? 'bank' : 'alipay',
    }
    await balanceApi.withdraw(tenantId, withdrawForm.amount, accountInfo)
    message.success('提现申请已提交，预计1-3个工作日到账')
    withdrawModalVisible.value = false
    await loadWalletInfo()
  } catch (error: any) {
    logError('billing/billing-view', '提现失败:', error)
    message.error(`提现失败：${describeHttpError(error)}`)
  }
}

function handleRechargePackage(packageId: number) {
  const pkg = rechargePackages.value.find(p => p.id === packageId)
  if (pkg) {
    rechargeForm.amount = pkg.discountAmount
    rechargeForm.paymentMethod = ''
    rechargeModalVisible.value = true
  }
}

function viewInvoiceDetail(record: Invoice) {
  currentInvoiceId.value = record.id
  detailDrawerVisible.value = true
}

/** 点整行进右侧账单抽屉；行里的链接与按钮各管各的，不跟着再开一次 */
function invoiceRowAttrs(record: Invoice) {
  return {
    class: 'invoice-row',
    onClick: (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('a,button')) return
      viewInvoiceDetail(record)
    },
  }
}

/**
 * 客户快选（批 2 UI 收敛）：只在没选定客户时读一份租户清单给聚焦卡，选定客户后不读
 * （那一发是 /admin/tenants，读口本身是超管权限，跟这一页的门槛一致）。
 * 读失败不挡流程：快选空着，顶部右上角的客户切换还在。
 */
const tenantQuickList = ref<Tenant[]>([])
const tenantQuickLoading = ref(false)
const tenantQuickOptions = computed(() =>
  tenantQuickList.value.map(tenant => ({ value: tenant.id, label: tenant.name }))
)

async function loadTenantQuickOptions(): Promise<void> {
  if (requestedTenantId.value !== null || tenantQuickLoading.value) return
  tenantQuickLoading.value = true
  try {
    tenantQuickList.value = await tenantApi.list()
  } catch (error: any) {
    tenantQuickList.value = []
    logError('billing/billing-view', '客户快选的租户清单没读回来:', error)
  } finally {
    tenantQuickLoading.value = false
  }
}

function filterTenantOption(input: string, option: unknown): boolean {
  const label = (option as { label?: unknown } | undefined)?.label
  return typeof label === 'string' && label.toLowerCase().includes(input.trim().toLowerCase())
}

/** 快选里选定一家就走顶部切换的同一条路（switchTenant）：编号、代码、localStorage 都由它落 */
function pickTenant(value: unknown): void {
  if (typeof value !== 'number') return
  const tenant = tenantQuickList.value.find(item => item.id === value)
  authStore.switchTenant(value, tenant?.code ?? null)
}

async function handlePay(record: Invoice) {
  try {
    await invoiceApi.pay(record.id, { paymentMethod: 'BALANCE' })
    message.success('支付成功')
    await loadInvoices()
    await loadWalletInfo()
    await loadStats()
  } catch (error: any) {
    logError('billing/billing-view', '支付失败:', error)
    message.error(`支付失败：${describeHttpError(error)}`)
  }
}

watch(
  requestedTenantId,
  () => {
    // 换一家（或退回「没选定客户」）就回到第一页：上一家的翻页位置对这一家没有意义
    pagination.current = 1
    loadAllData()
    // 退回「没选定客户」时把快选清单备好；选定后不需要它
    if (requestedTenantId.value === null) void loadTenantQuickOptions()
  }
)

onMounted(() => {
  loadAllData()
  // 没选定客户时首屏就摆聚焦卡：租户清单跟业务读口一起备好
  if (requestedTenantId.value === null) void loadTenantQuickOptions()
})
</script>

<style scoped lang="less">
.billing-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

.scope-line {
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);

  &--warn {
    color: var(--ui-orange-text);
  }
}

/* 没选定客户时的聚焦卡：图标 + 一句引导 + 客户快选，纯白不透明 */
.pick-tenant {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 22px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  &__icon {
    font-size: 30px;
    line-height: 1;
    color: var(--ui-accent-text);
  }

  &__select {
    min-width: 280px;
  }
}

/* ── 顶部轻指标卡：纯白不透明、约 22px 等宽读数、14px 间距 ── */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.metric-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 13px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &__main {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
  }

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--ui-radius-pill);
    font-size: 17px;

    &--green {
      color: var(--ui-green-text);
      background: var(--ui-fill-hover);
    }

    &--blue {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
    }

    &--orange {
      color: var(--ui-orange-text);
      background: var(--ui-fill-hover);
    }

    &--indigo {
      color: var(--ui-accent-text);
      background: var(--ui-fill-hover);
    }
  }

  &__info {
    min-width: 0;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 4px;
    padding-top: 9px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__extra {
    padding-top: 9px;
    border-top: 1px solid var(--ui-hairline);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }
}

.stat-value {
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.02em;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-title {
  margin-top: 2px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.growth-up {
  color: var(--ui-green-text);
}

.growth-down {
  color: var(--ui-danger-text);
}

/* 比不出涨跌时那一句话：不给涨跌色，免得一句「比不出」被看成「跌」 */
.growth-none {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

/* ── 面板题（充值套餐 / 账单列表） ── */
.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

.panel-sub {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

/* ── 充值套餐：浅一档的小卡，热门/推荐只染描边与徽标 ── */
.package-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--ui-gap);
}

.package-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 16px 14px 14px;
  text-align: center;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  transition:
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    box-shadow var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &.popular {
    border-color: var(--ui-orange-text);
  }

  &.recommended {
    border-color: var(--ui-accent);
  }

  .ant-btn {
    margin-top: 8px;
    border-radius: var(--ui-radius-btn);
  }
}

.package-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 1px 8px;
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill-hover);

  &.popular {
    color: var(--ui-orange-text);
  }

  &.recommended {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }
}

.package-name {
  margin-top: 4px;
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
}

.package-price {
  display: flex;
  align-items: baseline;
  gap: 2px;
  font-variant-numeric: tabular-nums;

  .price-symbol {
    font-size: var(--ui-font-body);
    color: var(--ui-orange-text);
  }

  .price-value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    color: var(--ui-orange-text);
  }
}

.package-original {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
  text-decoration: line-through;
  font-variant-numeric: tabular-nums;
}

.package-bonus {
  font-size: var(--ui-font-caption);
  color: var(--ui-green-text);
  font-variant-numeric: tabular-nums;
}

.package-total {
  margin-bottom: 6px;
  font-size: var(--ui-font-body);
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

/* ── 玻璃工具栏：玻璃只在这一条工具条与弹层/抽屉上，内容卡仍是纯白 ── */
.billing-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 7px 8px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-popper);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__spacer {
    flex: 1 1 auto;
  }
}

.glass-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md);
  padding: 0 10px;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  color: var(--ui-label);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-field);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }
}

.period-trigger {
  &__label {
    color: var(--ui-label-2);
  }

  &__value {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  &__chev {
    font-size: 10px;
    color: var(--ui-label-3);
  }
}

.period-menu,
.more-menu {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.period-menu__item,
.more-menu__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  color: var(--ui-label);
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }
}

.period-menu__check {
  font-size: 11px;
  color: var(--ui-accent-text);
}

.period-menu__note {
  margin: 4px 6px 2px;
  padding-top: 6px;
  font-size: var(--ui-font-micro);
  color: var(--ui-label-3);
  border-top: 1px solid var(--ui-hairline);
}

.billing-range {
  width: 240px;
}

.billing-status {
  width: 124px;
}

.billing-search {
  width: 210px;
}

.billing-tool {
  border-radius: var(--ui-radius-field);
}

.billing-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }
}

.billing-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.billing-card__count {
  flex: none;
  padding: 2px 10px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.billing-table-wrap {
  transition: opacity var(--ui-dur-fast) ease;

  &.is-loading {
    opacity: 0.55;
  }

  :deep(.ant-table-tbody > tr.invoice-row) {
    cursor: pointer;
    animation: billing-row-in 0.22s var(--ui-ease-spring) both;
  }

  :deep(.ant-table-tbody > tr.invoice-row > td) {
    font-size: var(--ui-font-body);
  }
}

@keyframes billing-row-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}


.amount {
  font-weight: 600;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .metric-card,
  .package-card,
  .billing-table-wrap :deep(.ant-table-tbody > tr.invoice-row) {
    animation: none;
    transition: none;
  }

  .metric-card:hover,
  .package-card:hover {
    transform: none;
  }
}
</style>
