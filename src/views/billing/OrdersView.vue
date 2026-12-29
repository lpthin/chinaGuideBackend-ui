<template>
  <div class="orders-view-page admin-page">
    <PageTitle />
    <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading">
      <!-- 订单统计四片（SPEC 批3）：统计卡统一 .admin-kpi——全部蓝（主）、待付橙（等待）、
           已付绿（成功）、退款灰（中性）；.stat-value 类名保留，守卫测试按它取读数 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--primary">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.total }}</div>
            <div class="stat-title">全部订单</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--wait">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.pending }}</div>
            <div class="stat-title">待支付</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--success">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.paid }}</div>
            <div class="stat-title">已支付</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : orderStats.refunded }}</div>
            <div class="stat-title">已退款</div>
          </div>
        </a-col>
      </a-row>

      <!-- 订单列表 -->
      <a-card title="订单列表" :bordered="false">
        <!-- 状态筛选原占独立卡片、导出又挤在 #extra，合并进一个 FilterBar（筛选靠左、导出靠右） -->
        <filter-bar>
          <!-- 状态值与库里那一列同形（大写代码），中文由 orderStatus.ts 那张词表翻 -->
          <a-radio-group v-model:value="queryParams.status" @change="handleStatusChange">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="code in ORDER_STATUS_ORDER" :key="code" :value="code">
              {{ orderStatusLabel(code) }}
            </a-radio-button>
          </a-radio-group>
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索订单号/流水号"
            style="width: 250px"
            enter-button
            @search="handleSearch"
          />
          <template #actions>
            <a-space>
              <a-button
                :loading="exportLoading"
                :disabled="requestedTenantId === null"
                @click="handleExport"
              >
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <DataTable
          :columns="columns"
          :data-source="orderListData"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
          :error="orderError"
          :retry="loadOrderList"
          :keep-stale-on-error="true"
          :stale-key="orderContextKey"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'orderNo'">
              <a @click="showOrderDetail(record)">{{ record.orderNo }}</a>
            </template>
            <template v-if="column.key === 'amount'">
              <span class="amount">¥{{ formatAmount(record.amount) }}</span>
            </template>
            <template v-if="column.key === 'productName'">
              {{ productNameOf(record) }}
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="orderStatusColor(record.status)">
                {{ orderStatusLabel(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'paymentMethod'">
              {{ paymentMethodLabel(record.paymentMethod) }}
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDateTime(record.createdAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="showOrderDetail(record)">
                  详情
                </a-button>
              </a-space>
            </template>
          </template>
          <template #emptyText>
            <empty-list-hint :loading="tableLoading" :not-sent="notSentLine" />
          </template>
        </DataTable>
      </a-card>
    </a-spin>

    <!-- 订单详情弹窗 -->
    <a-modal
      v-model:open="detailModalVisible"
      title="订单详情"
      width="600px"
      :footer="null"
    >
      <a-descriptions :column="2" bordered v-if="currentOrder">
        <a-descriptions-item label="订单编号">{{ currentOrder.orderNo }}</a-descriptions-item>
        <a-descriptions-item label="订单状态">
          <a-tag :color="orderStatusColor(currentOrder.status)">
            {{ orderStatusLabel(currentOrder.status) }}
          </a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="商品名称" :span="2">{{ productNameOf(currentOrder) }}</a-descriptions-item>
        <a-descriptions-item label="订单金额">
          <span class="amount">¥{{ formatAmount(currentOrder.amount) }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="实付金额">
          <!-- 以前读的是 paidAmount：后端那一列叫 actualAmount，这个键根本不存在，
               于是一律折成 0，界面念「实付金额 ¥0.00」，而库里那一行实付 200。 -->
          <span class="amount">¥{{ formatAmount(Number(currentOrder.actualAmount ?? 0)) }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="交易流水号">{{ currentOrder.transactionId || '—' }}</a-descriptions-item>
        <a-descriptions-item label="支付方式">{{ paymentMethodLabel(currentOrder.paymentMethod) }}</a-descriptions-item>
        <a-descriptions-item label="创建时间">{{ formatDateTime(currentOrder.createdAt) }}</a-descriptions-item>
        <a-descriptions-item label="支付时间" :span="2">{{ formatDateTime(currentOrder.paidAt) }}</a-descriptions-item>
        <a-descriptions-item label="备注" :span="2">{{ currentOrder.remark || '-' }}</a-descriptions-item>
      </a-descriptions>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  ExportOutlined,
} from '@ant-design/icons-vue'
import { orderApi } from '../../api/billing'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { describeHttpError } from '../../api/http'
import { ORDER_STATUS_ORDER, orderStatusColor, orderStatusLabel, countByStatus, foldOrderStatus } from '../../utils/orderStatus'
import { paymentMethodLabel } from '../../utils/paymentMethod'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import PageTitle from '../../components/PageTitle.vue'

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
 * 客户 / 状态 / 关键词 / 页码一变就作废，绝不把另一档的订单端上来。
 */
const orderContextKey = computed(() =>
  [
    authStore.selectedTenantId ?? '',
    queryParams.status,
    queryParams.keyword,
    paginationConfig.current,
    paginationConfig.pageSize
  ].join('|')
)

const columns = [
  { title: '订单编号', key: 'orderNo', width: 180 },
  { title: '商品名称', dataIndex: 'productName', key: 'productName', width: 200 },
  { title: '订单金额', key: 'amount', width: 120 },
  { title: '状态', key: 'status', width: 100 },
  { title: '支付方式', key: 'paymentMethod', width: 100 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 },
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

function handleStatusChange() {
  paginationConfig.current = 1
  loadOrderList()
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
  width: 100%;

  /* 卡片骨架（SPEC 批3）：订单列表那张 a-card 收进 .admin-card 的圆角 + 描边 */
  :deep(.ant-card) {
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
  }

  /* .admin-kpi 的数字位由 .stat-value 承担（类名是守卫测试的取数口） */
  .admin-kpi .stat-value {
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);
  }

  .admin-kpi--primary .stat-value {
    color: var(--admin-primary);
  }

  .admin-kpi--success .stat-value {
    color: var(--admin-success-text);
  }

  .admin-kpi--wait .stat-value {
    color: var(--admin-warning-text);
  }
}

.scope-alert {
  margin-bottom: 16px;
}

/* 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类）；灰阶走 tokens */
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.stat-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-top: 4px;
}

/* 金额数字统一费用橙（SPEC 批3：--admin-burn-text） */
.amount {
  font-weight: 500;
  color: var(--admin-burn-text);
  font-variant-numeric: var(--admin-font-nums);
}
</style>
