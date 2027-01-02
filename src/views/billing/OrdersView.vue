<template>
  <div class="orders-view-page">
    <PageTitle />
    <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading && !tableLoading">
      <div class="orders-body">
        <!-- 订单统计四片（SPEC 批3）：纯白指标卡；待付橙（等待）、已付绿（成功）、退款灰（中性）；
             .stat-value 类名保留，守卫测试按它取读数 -->
        <div class="orders-stats">
          <div class="stat-tile stat-tile--primary">
            <div class="stat-title">全部订单</div>
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.total }}</div>
          </div>
          <div class="stat-tile stat-tile--wait">
            <div class="stat-title">待支付</div>
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.pending }}</div>
          </div>
          <div class="stat-tile stat-tile--success">
            <div class="stat-title">已支付</div>
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.paid }}</div>
          </div>
          <div class="stat-tile">
            <div class="stat-title">已退款</div>
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.refunded }}</div>
          </div>
        </div>

        <!-- 统一玻璃工具条：搜索 + 状态分段 + 时间 Popover，导出收进右侧 Popover -->
        <div class="orders-toolbar">
          <div class="orders-toolbar__row">
            <a-input-search
              v-model:value="queryParams.keyword"
              class="orders-search"
              placeholder="搜索订单号/流水号"
              enter-button
              @search="handleSearch"
            />

            <!-- 状态值与库里那一列同形（大写代码），中文由 orderStatus.ts 那张词表翻；
                 仍用 a-radio-group 承载（视觉按 Spec v1.1 分段控件走），交互与请求参数一字未改 -->
            <a-radio-group
              v-model:value="queryParams.status"
              class="status-segmented"
              aria-label="订单状态"
              @change="handleStatusChange"
            >
              <a-radio-button value="">全部</a-radio-button>
              <a-radio-button v-for="code in ORDER_STATUS_ORDER" :key="code" :value="code">
                {{ orderStatusLabel(code) }}
              </a-radio-button>
            </a-radio-group>

            <!-- 时间范围 Popover：走后端已有的 startDate / endDate -->
            <UiPopover v-model:open="timeOpen" placement="bottom-start" :width="264" aria-label="按下单时间筛选">
              <template #trigger>
                <button type="button" class="glass-control" :class="{ 'is-active': hasTimeFilter }" :aria-expanded="timeOpen">
                  <CalendarOutlined />
                  <span>{{ timeFilterLabel }}</span>
                </button>
              </template>
              <div class="time-panel">
                <strong class="time-panel__title">下单时间</strong>
                <div class="time-panel__quick">
                  <button
                    type="button"
                    class="time-chip"
                    :class="{ 'is-active': activeTimePreset === 'all' }"
                    @click="applyQuickRange(null)"
                  >
                    全部时间
                  </button>
                  <button
                    type="button"
                    class="time-chip"
                    :class="{ 'is-active': activeTimePreset === '7d' }"
                    @click="applyQuickRange(7)"
                  >
                    近 7 天
                  </button>
                  <button
                    type="button"
                    class="time-chip"
                    :class="{ 'is-active': activeTimePreset === '30d' }"
                    @click="applyQuickRange(30)"
                  >
                    近 30 天
                  </button>
                </div>
                <label class="time-panel__field">
                  <span class="time-panel__label">开始日期</span>
                  <a-date-picker
                    v-model:value="queryParams.startDate"
                    value-format="YYYY-MM-DD"
                    placeholder="不限"
                    style="width: 100%"
                    @change="applyTimeFilter"
                  />
                </label>
                <label class="time-panel__field">
                  <span class="time-panel__label">结束日期</span>
                  <a-date-picker
                    v-model:value="queryParams.endDate"
                    value-format="YYYY-MM-DD"
                    placeholder="不限"
                    style="width: 100%"
                    @change="applyTimeFilter"
                  />
                </label>
              </div>
            </UiPopover>

            <span class="orders-toolbar__spacer"></span>

            <!-- 导出收进 Popover：触发按钮仍是「导出」，没选定客户时是灰的 -->
            <UiPopover
              v-model:open="exportOpen"
              placement="bottom-end"
              :width="284"
              :disabled="requestedTenantId === null"
              aria-label="导出订单"
            >
              <template #trigger>
                <button
                  type="button"
                  class="glass-control"
                  :disabled="requestedTenantId === null"
                  :aria-expanded="exportOpen"
                >
                  <ExportOutlined />
                  <span>导出</span>
                </button>
              </template>
              <div class="export-panel">
                <strong class="export-panel__title">导出订单</strong>
                <p class="export-panel__desc">
                  按{{ exportScopeText }}导出 CSV；关键词搜索不参与导出。
                </p>
                <a-button
                  type="primary"
                  block
                  :loading="exportLoading"
                  :disabled="requestedTenantId === null"
                  @click="handleExport"
                >
                  导出 CSV
                </a-button>
              </div>
            </UiPopover>
          </div>
        </div>

        <!-- 订单列表：纯白内容卡；列压到关键几列，点行开右侧抽屉看明细 -->
        <UiCard class="orders-card" padding="none">
          <template #header>
            <div class="orders-card__head">
              <div class="panel-title-group">
                <h3 class="panel-title">订单列表</h3>
                <p class="panel-sub">点击任意一行查看商品明细、支付记录与备注</p>
              </div>
              <span class="orders-card__count">共 {{ paginationConfig.total }} 条</span>
            </div>
          </template>

          <div :key="statusFadeKey" class="orders-table-wrap">
            <DataTable
              :columns="columns"
              :data-source="orderListData"
              :pagination="paginationConfig"
              :loading="tableLoading"
              :row-key="(record: any) => record.id"
              :custom-row="orderRow"
              :error="orderError"
              :retry="loadOrderList"
              :keep-stale-on-error="true"
              :stale-key="orderContextKey"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'orderNo'">
                  <div class="order-no-cell">
                    <a class="order-no" @click.stop="showOrderDetail(record)">{{ record.orderNo }}</a>
                    <span class="order-product">{{ productNameOf(record) }}</span>
                  </div>
                </template>
                <template v-if="column.key === 'customer'">
                  <span class="order-customer">{{ customerLabel(record) }}</span>
                </template>
                <template v-if="column.key === 'amount'">
                  <span class="amount">¥{{ formatAmount(record.amount) }}</span>
                </template>
                <template v-if="column.key === 'status'">
                  <a-tag :color="orderStatusColor(record.status)">
                    {{ orderStatusLabel(record.status) }}
                  </a-tag>
                </template>
                <template v-if="column.key === 'createdAt'">
                  {{ formatDateTime(record.createdAt) }}
                </template>
                <template v-if="column.key === 'actions'">
                  <a-space>
                    <a-button type="link" size="small" @click.stop="showOrderDetail(record)">
                      详情
                    </a-button>
                  </a-space>
                </template>
              </template>
              <template #emptyText>
                <empty-list-hint :loading="tableLoading" :not-sent="notSentLine" />
              </template>
            </DataTable>
          </div>
        </UiCard>
      </div>
    </a-spin>

    <!-- 订单详情：沿用 a-modal 的挂载点（测试与 DOM 钩子不变），视觉上按 Spec 改成右侧玻璃抽屉 -->
    <a-modal
      v-model:open="detailModalVisible"
      title="订单详情"
      width="480px"
      :footer="null"
      wrap-class-name="orders-detail-drawer"
    >
      <div v-if="currentOrder" class="order-detail">
        <div class="order-hero">
          <div class="order-hero__main">
            <strong class="order-hero__no">{{ currentOrder.orderNo }}</strong>
            <span class="order-hero__time">{{ formatDateTime(currentOrder.createdAt) }}</span>
          </div>
          <a-tag :color="orderStatusColor(currentOrder.status)">
            {{ orderStatusLabel(currentOrder.status) }}
          </a-tag>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">商品明细</h4>
          <a-descriptions :column="2" bordered>
            <a-descriptions-item label="商品名称" :span="2">{{ productNameOf(currentOrder) }}</a-descriptions-item>
            <a-descriptions-item label="订单金额">
              <span class="amount">¥{{ formatAmount(currentOrder.amount) }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="实付金额">
              <!-- 以前读的是 paidAmount：后端那一列叫 actualAmount，这个键根本不存在，
                   于是一律折成 0，界面念「实付金额 ¥0.00」，而库里那一行实付 200。 -->
              <span class="amount">¥{{ formatAmount(Number(currentOrder.actualAmount ?? 0)) }}</span>
            </a-descriptions-item>
          </a-descriptions>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">支付记录</h4>
          <a-descriptions :column="2" bordered>
            <a-descriptions-item label="订单编号">{{ currentOrder.orderNo }}</a-descriptions-item>
            <a-descriptions-item label="订单状态">
              <a-tag :color="orderStatusColor(currentOrder.status)">
                {{ orderStatusLabel(currentOrder.status) }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="支付方式">{{ paymentMethodLabel(currentOrder.paymentMethod) }}</a-descriptions-item>
            <a-descriptions-item label="交易流水号">{{ currentOrder.transactionId || '—' }}</a-descriptions-item>
            <a-descriptions-item label="创建时间">{{ formatDateTime(currentOrder.createdAt) }}</a-descriptions-item>
            <a-descriptions-item label="支付时间">{{ formatDateTime(currentOrder.paidAt) }}</a-descriptions-item>
          </a-descriptions>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">备注</h4>
          <a-descriptions :column="1" bordered>
            <a-descriptions-item label="备注" :span="2">{{ currentOrder.remark || '-' }}</a-descriptions-item>
          </a-descriptions>
        </section>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  CalendarOutlined,
  ExportOutlined,
} from '@ant-design/icons-vue'
import { orderApi } from '../../api/billing'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { describeHttpError } from '../../api/http'
import { ORDER_STATUS_ORDER, orderStatusColor, orderStatusLabel, countByStatus, foldOrderStatus } from '../../utils/orderStatus'
import { paymentMethodLabel } from '../../utils/paymentMethod'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiPopover } from '../../components/ui'

const authStore = useAuthStore()

// 超管要选定一家客户才发请求；原来这里用「没选就退回 1 号家」，读的和导出的都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的订单。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的订单。`
})

const notSentLine = ref('')

const loading = ref(false)
const tableLoading = ref(false)
const exportLoading = ref(false)
const detailModalVisible = ref(false)
const currentOrder = ref<any>(null)

// 工具条上的两个 Popover 开合
const timeOpen = ref(false)
const exportOpen = ref(false)

// 状态切换后列表淡入：key 一变整块重挂，重放一次淡入动效
const statusFadeKey = ref(0)

const orderStats = reactive({
  total: 0,
  pending: 0,
  paid: 0,
  cancelled: 0,
  refunded: 0,
})

const queryParams = reactive({
  status: '' as string,
  keyword: '',
  // 后端 /billing/orders 与 /billing/orders/export 早就收 startDate / endDate（YYYY-MM-DD）
  startDate: null as string | null,
  endDate: null as string | null,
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
    loadOrderList()
  },
})

/**
 * M2：订单是「同一档里值钱的只读重数据」，刷新失败允许留上一次；
 * 客户 / 状态 / 关键词 / 时间 / 页码一变就作废，绝不把另一档的订单端上来。
 */
const orderContextKey = computed(() =>
  [
    authStore.selectedTenantId ?? '',
    queryParams.status,
    queryParams.keyword,
    queryParams.startDate ?? '',
    queryParams.endDate ?? '',
    paginationConfig.current,
    paginationConfig.pageSize
  ].join('|')
)

// 列表压到关键列：订单编号（下面带商品名，读不到就摆「—」）、客户、金额、状态、创建时间；
// 商品明细 / 支付方式 / 支付时间 / 备注都收进右侧抽屉
const columns = [
  { title: '订单编号', key: 'orderNo', width: 220 },
  { title: '客户', key: 'customer', width: 140 },
  { title: '订单金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 90 },
]

const orderListData = ref<any[]>([])
const orderError = ref<string | null>(null)

// 四张统计卡以前按小写比对库里的状态：库里存的是大写代码，比不中，于是这三张卡恒为 0。
// 计数与比对统一走 orderStatus.ts 那张词表，折成大写再归类。
function updateStats(records: any[] = orderListData.value) {
  orderStats.total = paginationConfig.total
  const counts = countByStatus(records)
  orderStats.pending = counts.PENDING
  orderStats.paid = counts.PAID
  orderStats.cancelled = counts.CANCELLED
  orderStats.refunded = counts.REFUNDED
}

function handleSearch() {
  paginationConfig.current = 1
  loadOrderList()
}

function formatAmount(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * 充值订单这张表里没有「商品」这一列（库里只有金额、支付方式、状态、流水号、备注），
 * 界面上却摆了一格「商品名称」，每一行都空着，看不出是「没有商品」还是「数据没读到」。
 * 读不到就明摆「—」。
 */
function productNameOf(order: any): string {
  return order?.productName || '—'
}

/** 客户那一格：订单只认 tenantId 这一个真字段，不编客户名 */
function customerLabel(order: any): string {
  const id = order?.tenantId ?? requestedTenantId.value
  return id === null || id === undefined ? '—' : `客户 #${id}`
}

function handleStatusChange() {
  paginationConfig.current = 1
  statusFadeKey.value += 1
  loadOrderList()
}

function formatDateOnly(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const hasTimeFilter = computed(() => !!(queryParams.startDate || queryParams.endDate))

const timeFilterLabel = computed(() => {
  const { startDate, endDate } = queryParams
  if (startDate && endDate) return `${startDate} ~ ${endDate}`
  if (startDate) return `${startDate} 起`
  if (endDate) return `至 ${endDate}`
  return '时间'
})

const activeTimePreset = computed(() => {
  const { startDate, endDate } = queryParams
  if (!startDate && !endDate) return 'all'
  const today = new Date()
  const end = formatDateOnly(today)
  const startOf = (days: number) => {
    const d = new Date()
    d.setDate(today.getDate() - (days - 1))
    return formatDateOnly(d)
  }
  if (endDate === end && startDate === startOf(7)) return '7d'
  if (endDate === end && startDate === startOf(30)) return '30d'
  return 'custom'
})

// 导出 Popover 里那句「按什么导出」：与 handleExport 真发出去的参数同一份口径
const exportScopeText = computed(() => {
  const parts = ['当前客户']
  if (queryParams.status) parts.push(`状态「${orderStatusLabel(queryParams.status)}」`)
  if (hasTimeFilter.value) parts.push(`下单时间 ${timeFilterLabel.value}`)
  return parts.join('、')
})

function applyTimeFilter() {
  paginationConfig.current = 1
  loadOrderList()
  timeOpen.value = false
}

function applyQuickRange(days: number | null) {
  if (days === null) {
    queryParams.startDate = null
    queryParams.endDate = null
  } else {
    const today = new Date()
    const start = new Date()
    start.setDate(today.getDate() - (days - 1))
    queryParams.startDate = formatDateOnly(start)
    queryParams.endDate = formatDateOnly(today)
  }
  applyTimeFilter()
}

async function loadOrderList() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户：不发这一发，把上一家的行、总条数和四张卡一起清掉
    orderListData.value = []
    paginationConfig.total = 0
    orderStats.total = 0
    orderStats.pending = 0
    orderStats.paid = 0
    orderStats.cancelled = 0
    orderStats.refunded = 0
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，订单这一发没发出去，所以这里一条都不是（不是「这一家没有订单」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，订单这一发没发出去，所以这里一条都不是。'
    tableLoading.value = false
    orderError.value = null
    return
  }
  notSentLine.value = ''
  tableLoading.value = true
  orderError.value = null
  try {
    const params: any = {
      tenantId,
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    if (queryParams.status) params.status = queryParams.status
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate

    const res = await orderApi.list(params)
    orderListData.value = res.records || []
    paginationConfig.total = res.total || 0
    updateStats(res.records || [])
  } catch (error) {
    logError('billing/orders-view', 'Failed to load orders:', error)
    // 表内已经有错误块和重试了，再弹一句 toast 只是同一次故障说两遍（拍板 T7）
    orderError.value = (error as { message?: string })?.message || '加载订单列表失败'
    orderListData.value = []
  } finally {
    tableLoading.value = false
  }
}

watch(requestedTenantId, () => {
  loadOrderList()
})

async function showOrderDetail(order: any) {
  try {
    const res = await orderApi.get(order.id)
    currentOrder.value = res
    detailModalVisible.value = true
  } catch (error) {
    logError('billing/orders-view', 'Failed to load order detail:', error)
    message.error('加载订单详情失败')
  }
}

/** 点击整行打开右侧订单抽屉（行尾「详情」按钮走 @click.stop，不重复发请求） */
function orderRow(record: any) {
  return {
    class: 'orders-row',
    onClick: () => {
      void showOrderDetail(record)
    },
  }
}

async function handleExport() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，没有导出任何订单。请在右上角选一家客户。')
    return
  }
  exportLoading.value = true
  try {
    const params: any = { tenantId }
    if (queryParams.status) params.status = foldOrderStatus(queryParams.status) ?? undefined
    if (queryParams.startDate) params.startDate = queryParams.startDate
    if (queryParams.endDate) params.endDate = queryParams.endDate

    const res = await orderApi.export(params)
    const blob = res as unknown as Blob
    // 上一版无论后端回什么都念「导出成功」：回的是 JSON 错误壳也照样下出一个假文件。
    // 现在认载荷形状，不是 CSV 就明说没导出。
    if (!blob.type?.toLowerCase().includes('csv')) {
      message.error(`导出没拿到文件（后端回的是 ${blob.type || '未知类型'}）`)
      return
    }
    const text = await blob.text()
    const rows = text.split('\n').filter(line => line.trim().length > 0).length - 1
    const url = window.URL.createObjectURL(new Blob([blob]))
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `orders_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    message.success(rows > 0 ? `已导出 ${rows} 张订单` : '按这些筛选条件一张都没导出，文件里只有表头')
    exportOpen.value = false
  } catch (error) {
    logError('billing/orders-view', 'Failed to export orders:', error)
    message.error(`导出失败：${describeHttpError(error)}`)
  } finally {
    exportLoading.value = false
  }
}

onMounted(() => {
  loadOrderList()
})
</script>

<style scoped lang="less">
.orders-view-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.orders-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

/* 四张纯白指标卡 */
.orders-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.stat-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 11px 13px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.stat-title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1.35;
}

/* 读数位由 .stat-value 承担（类名是守卫测试的取数口） */
.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

.stat-tile--primary .stat-value {
  color: var(--ui-accent-text);
}

.stat-tile--wait .stat-value {
  color: var(--ui-orange-text);
}

.stat-tile--success .stat-value {
  color: var(--ui-green-text);
}

/* 玻璃工具条：只用于工具控件，不用于内容卡片 */
.orders-toolbar {
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.orders-toolbar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.orders-toolbar__spacer {
  flex: 1;
  min-width: 0;
}

.orders-search {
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

  :deep(.ant-input-group-addon) {
    background: transparent;
  }
}

/* 状态分段：a-radio-group 承载交互与参数，视觉按 Spec v1.1 的分段控件走 */
.status-segmented {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-field);

  :deep(.ant-radio-button-wrapper) {
    height: 26px;
    padding: 0 12px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 26px;
    background: transparent;
    border: 0;
    border-radius: var(--ui-radius-sm);
    box-shadow: none;
    transition:
      color var(--ui-dur-fast) ease,
      background var(--ui-dur-fast) ease;
  }

  :deep(.ant-radio-button-wrapper::before) {
    display: none;
  }

  :deep(.ant-radio-button-wrapper:hover:not(.ant-radio-button-wrapper-checked)) {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }

  :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) {
    color: var(--ui-label);
    font-weight: 500;
    background: var(--ui-surface);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-radio-button-wrapper:focus-within) {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

/* 工具条上的玻璃控件按钮（时间触发器、导出触发器） */
.glass-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  svg {
    color: var(--ui-label-2);
  }

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-active {
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);

    svg {
      color: var(--ui-accent-text);
    }
  }
}

/* 时间 Popover 面板 */
.time-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px 8px 8px;
}

.time-panel__title {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.time-panel__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.time-chip {
  height: 26px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  cursor: pointer;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-pill);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &.is-active {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.time-panel__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.time-panel__label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
}

/* 导出 Popover 面板 */
.export-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px 10px;
}

.export-panel__title {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.export-panel__desc {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 纯白内容卡 */
.orders-card {
  overflow: hidden;
}

.orders-card :deep(.ui-card__header) {
  margin-bottom: 0;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.orders-card :deep(.ui-card__body) {
  padding: 0;
}

.orders-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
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
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.orders-card__count {
  flex: none;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* 筛选 / 状态切换后列表淡入 */
.orders-table-wrap {
  min-width: 0;
  animation: orders-list-in var(--ui-dur-popover) ease both;
}

@keyframes orders-list-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.orders-table-wrap :deep(.ant-table) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  background: var(--ui-surface);
  border-radius: 0;
}

.orders-table-wrap :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.orders-table-wrap :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
}

/* 行 hover：整行可点开右侧抽屉 */
.orders-table-wrap :deep(.ant-table-tbody > tr.orders-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.orders-table-wrap :deep(.ant-table-tbody > tr.orders-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.order-no-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.order-no {
  color: var(--ui-accent-text);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.order-no:hover {
  text-decoration: underline;
}

.order-product {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.order-customer {
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

/* 金额：等宽数字，上下对齐 */
.amount {
  color: var(--ui-label);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 右侧订单抽屉里的内容（内容由本页模板渲染，作用域样式照常命中） */
.order-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.order-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.order-hero__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.order-hero__no {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  font-variant-numeric: tabular-nums;
  word-break: break-all;
}

.order-hero__time {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.detail-section__title {
  margin: 0 0 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.order-detail :deep(.ant-descriptions) {
  font-size: var(--ui-font-caption);
}

.order-detail :deep(.ant-descriptions-item-label) {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.order-detail :deep(.ant-descriptions-item-content) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
}

@media (max-width: 1100px) {
  .orders-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .orders-stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .orders-search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .orders-table-wrap {
    animation: none;
  }

  .orders-table-wrap :deep(.ant-table-tbody > tr.orders-row),
  .glass-control,
  .time-chip,
  .status-segmented :deep(.ant-radio-button-wrapper) {
    transition: none;
  }
}
</style>

<!-- 订单详情按 Spec v1.1 列表行交互做成右侧玻璃抽屉：挂载点仍是 a-modal（DOM 钩子与测试不变），
     这里只把它摆到右侧、换成 Sheet 材质。只命中本页 wrap-class-name，不外溢。 -->
<style lang="less">
.orders-detail-drawer {
  overflow: hidden;

  .ant-modal {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    left: auto;
    margin: 0;
    padding: 0;
    max-width: calc(100vw - 12px);
  }

  .ant-modal-content {
    display: flex;
    flex-direction: column;
    height: 100vh;
    padding: 0;
    overflow: hidden;
    background: var(--ui-glass-sheet-bg);
    border-left: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-sheet) 0 0 var(--ui-radius-sheet);
    box-shadow: var(--ui-shadow-overlay);
    -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
    backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  }

  .ant-modal-header {
    flex: none;
    margin: 0;
    padding: 14px 56px 12px 18px;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .ant-modal-title {
    color: var(--ui-label);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.012em;
  }

  .ant-modal-body {
    flex: 1;
    min-height: 0;
    padding: 16px 18px 20px;
    overflow-y: auto;
  }

  .ant-modal-close {
    top: 12px;
    right: 14px;
    color: var(--ui-label-2);
    border-radius: var(--ui-radius-btn);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .orders-detail-drawer .ant-modal-content {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>



