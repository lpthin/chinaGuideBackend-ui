<template>
  <a-drawer
    :open="open"
    title="账单详情"
    placement="right"
    :width="720"
    class="invoice-detail-drawer"
    root-class-name="invoice-detail-drawer"
    @update:open="emit('update:open', $event)"
    @close="handleClose"
  >
    <a-spin :spinning="loading">
      <div v-if="invoice" class="invoice-detail">
        <!-- 账单头部摘要：账单号、抬头与状态一眼可见，完整字段留在下面「基本信息」那一块 -->
        <div class="invoice-hero">
          <div class="invoice-hero__main">
            <strong class="invoice-hero__no">{{ invoice.invoiceNo || '—' }}</strong>
            <span class="invoice-hero__title">{{ invoice.title || '—' }}</span>
          </div>
          <div class="invoice-hero__side">
            <a-tag :color="getStatusColor(invoice.status)">
              {{ getStatusName(invoice.status) }}
            </a-tag>
          </div>
        </div>

        <!-- 账单头部信息（纯白明细块，不做毛玻璃） -->
        <section class="invoice-card">
          <a-descriptions title="基本信息" :column="2" bordered>
            <a-descriptions-item label="账单号">{{ invoice.invoiceNo }}</a-descriptions-item>
            <a-descriptions-item label="状态">
              <a-tag :color="getStatusColor(invoice.status)">
                {{ getStatusName(invoice.status) }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="账单标题">{{ invoice.title }}</a-descriptions-item>
            <a-descriptions-item label="账期">{{ formatDate(invoice.billingStartDate) }} ~ {{ formatDate(invoice.billingEndDate) }}</a-descriptions-item>
            <a-descriptions-item label="应付金额">
              <span class="amount-highlight">¥{{ formatAmount(invoice.amount) }}</span>
            </a-descriptions-item>
            <a-descriptions-item label="实付金额">
              <span v-if="invoice.paidAmount" class="amount-paid">¥{{ formatAmount(invoice.paidAmount) }}</span>
              <span v-else>-</span>
            </a-descriptions-item>
            <a-descriptions-item label="支付方式">{{ paymentMethodLabel(invoice.paymentMethod) }}</a-descriptions-item>
            <a-descriptions-item label="到期日">{{ formatDate(invoice.dueDate) }}</a-descriptions-item>
            <a-descriptions-item label="支付时间" :span="1">{{ invoice.paidAt ? formatDateTime(invoice.paidAt, true) : '-' }}</a-descriptions-item>
            <a-descriptions-item label="创建时间" :span="1">{{ formatDateTime(invoice.createdAt, true) }}</a-descriptions-item>
          </a-descriptions>
        </section>

        <!-- 账单明细 -->
        <section class="invoice-card">
          <h4 class="invoice-card__title">账单明细</h4>
          <!-- 上一版这里摆的是后端编的三行（999 / 39 / 100），无论哪张账单都念这三个数。
               库里没有存明细的地方，所以没有明细就直说，不再借三行假数填这一格。 -->
          <p v-if="!(invoice.items || []).length" class="no-items-hint">
            这一张账单只记了应付总额，系统里没有逐条明细可读。
          </p>
          <DataTable
            v-else
            :scroll="{ x: 'max-content' }"
            :columns="itemColumns"
            :data-source="invoice.items || []"
            :pagination="false"
            :row-key="(record: any) => record.id"
            empty-line="这一栏还没有内容。"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'amount'">
                ¥{{ formatAmount(record.amount) }}
              </template>
              <template v-if="column.key === 'unitPrice'">
                ¥{{ formatAmount(record.unitPrice) }}
              </template>
            </template>
          </DataTable>
        </section>

        <!-- 金额汇总 -->
        <div class="amount-summary">
          <div class="summary-row">
            <span class="label">小计：</span>
            <span class="value">¥{{ formatAmount(invoice.amount) }}</span>
          </div>
          <div class="summary-row" v-if="invoice.discountAmount">
            <span class="label">折扣：</span>
            <span class="value discount">-¥{{ formatAmount(invoice.discountAmount) }}</span>
          </div>
          <div class="summary-row total">
            <span class="label">应付总额：</span>
            <span class="value">¥{{ formatAmount(invoice.amount - (invoice.discountAmount || 0)) }}</span>
          </div>
        </div>

        <!-- 操作按钮 -->
        <!-- 后端 /billing/invoices/{id}/download 只返回一个拼出来的文件路径、不产出任何文件，
             账单/发票下载没有真实接口，故此处只保留可用的支付动作，不再放假按钮 -->
        <div class="action-buttons" v-if="invoice.status === InvoiceStatus.PENDING">
          <a-button type="primary" size="large" :loading="paying" :disabled="paying" @click="handlePay">
            立即支付
          </a-button>
        </div>
      </div>
    </a-spin>
  </a-drawer>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import DataTable from '../../components/DataTable.vue'
import { InvoiceStatus, Currency, ProductType } from '../../types/billing'
import type { Invoice, InvoiceItem } from '../../types/billing'
import { paymentMethodLabel } from '../../utils/paymentMethod'
import { foldInvoiceStatus, invoiceStatusLabel, invoiceStatusColor } from '../../utils/invoiceStatus'
import { invoiceApi } from '../../api/billing'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'

const props = defineProps<{
  open: boolean
  invoiceId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'paid'): void
}>()

const authStore = useAuthStore()
const loading = ref(false)
const paying = ref(false)
const invoice = ref<Invoice | null>(null)

const itemColumns = [
  { title: '产品类型', dataIndex: 'productType', key: 'productType', width: 120 },
  { title: '产品名称', dataIndex: 'productName', key: 'productName', width: 150 },
  { title: '描述', dataIndex: 'description', key: 'description', ellipsis: true },
  { title: '数量', dataIndex: 'quantity', key: 'quantity', width: 80, align: 'center' as const },
  { title: '单价', key: 'unitPrice', width: 100, align: 'right' as const },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
]

watch(() => [props.open, props.invoiceId], ([newOpen, newInvoiceId]) => {
  if (newOpen && newInvoiceId !== null && typeof newInvoiceId === 'number') {
    loadInvoiceDetail(newInvoiceId)
  }
})

// 详情口回的是 billing_invoice 那两个原始列：status（ISSUED/PAID/CANCELLED/OVERDUE）
// 与 payment_status（UNPAID/PAID/PARTIAL），都是库里的大写代码。
// 折成一档 + 中文念法的词表只有一个出处，见 utils/invoiceStatus.ts
//（以前这里、费用页、开票详情各抄一份，同一张账单三屏三种说法）

function mapProductType(type?: string): ProductType {
  if (!type) return ProductType.SUBSCRIPTION
  const typeMap: Record<string, ProductType> = {
    SERVICE: ProductType.SUBSCRIPTION,
    USAGE: ProductType.API_CALL,
    AI_MODEL: ProductType.AI_MODEL,
    STORAGE: ProductType.STORAGE,
    BANDWIDTH: ProductType.BANDWIDTH,
    SUBSCRIPTION: ProductType.SUBSCRIPTION,
  }
  return typeMap[type.toUpperCase()] || ProductType.SUBSCRIPTION
}

function adaptItems(items: any[], invoiceId: number): InvoiceItem[] {
  if (!items || !items.length) return []
  return items.map((item: any, index: number) => ({
    id: item.id ?? index + 1,
    invoiceId,
    productType: mapProductType(item.type || item.productType),
    productName: item.name || item.productName || '',
    description: item.description || '',
    quantity: item.quantity || 0,
    unitPrice: item.unitPrice ? Number(item.unitPrice) : 0,
    amount: item.amount ? Number(item.amount) : 0,
    currency: Currency.CNY,
  }))
}

function adaptInvoice(invoiceData: any, items: any[]): Invoice {
  const id = Number(invoiceData.id)
  const amount = invoiceData.totalAmount !== undefined ? Number(invoiceData.totalAmount) : Number(invoiceData.amount) || 0
  const paidAmount = invoiceData.paidAmount !== undefined ? Number(invoiceData.paidAmount) : undefined
  const status = foldInvoiceStatus(invoiceData.status, invoiceData.paymentStatus)
  const billingDate = formatDate(invoiceData.billingDate)
  const billingStartDate = invoiceData.billingStartDate ? formatDate(invoiceData.billingStartDate) : billingDate
  const billingEndDate = invoiceData.billingEndDate ? formatDate(invoiceData.billingEndDate) : billingDate

  return {
    id,
    tenantId: Number(invoiceData.tenantId) || 0,
    invoiceNo: invoiceData.invoiceNo || '',
    title: invoiceData.title || '',
    amount,
    discountAmount: invoiceData.discountAmount ? Number(invoiceData.discountAmount) : 0,
    currency: Currency.CNY,
    status,
    billingCycle: invoiceData.billingCycle as any,
    billingStartDate,
    billingEndDate,
    dueDate: formatDate(invoiceData.dueDate),
    paidAt: paidAmount ? formatDateTime(invoiceData.paidAt) : undefined,
    paidAmount,
    paymentMethod: invoiceData.paymentMethod,
    paymentTransactionId: invoiceData.paymentTransactionId,
    remark: invoiceData.remark,
    invoiceUrl: invoiceData.pdfUrl || invoiceData.invoiceUrl,
    createdAt: formatDateTime(invoiceData.createdAt),
    updatedAt: formatDateTime(invoiceData.updatedAt),
    items: adaptItems(items, id),
  }
}

async function loadInvoiceDetail(id: number) {
  loading.value = true
  try {
    const res = await invoiceApi.getDetail(id)
    invoice.value = adaptInvoice(res.invoice, res.items || [])
  } catch (error) {
    message.error('账单详情加载失败')
    logError('billing/invoice-detail-drawer', error)
    invoice.value = null
  } finally {
    loading.value = false
  }
}

function handleClose() {
  emit('update:open', false)
}

/**
 * 真实调用 POST /billing/invoices/{id}/pay。
 * 后端请求体只有一个可选 paymentMethod，缺省即按余额支付（BALANCE）落库，
 * 这里不替用户编造支付方式，交给后端默认值。
 */
function handlePay() {
  const target = invoice.value
  if (!target) return
  Modal.confirm({
    title: '确认支付',
    content: `确认支付账单「${target.invoiceNo}」¥${formatAmount(target.amount - (target.discountAmount || 0))}？后端将按余额支付方式记为已支付。`,
    onOk: async () => {
      paying.value = true
      try {
        await invoiceApi.pay(target.id)
        message.success('支付成功')
        emit('paid')
        await loadInvoiceDetail(target.id)
      } catch (error) {
        message.error(`支付失败：${describeHttpError(error)}`)
      } finally {
        paying.value = false
      }
    },
  })
}

function formatAmount(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function getStatusName(status: InvoiceStatus): string {
  return invoiceStatusLabel(status)
}

function getStatusColor(status: InvoiceStatus): string {
  return invoiceStatusColor(status)
}
</script>

<style scoped lang="less">
/* 抽屉里的内容：纯白明细块（--ui-surface + 发丝线 + 轻投影），不跟抽屉外层的玻璃叠在一起。 */
.invoice-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  animation: invoice-detail-in var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

@keyframes invoice-detail-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* 头部摘要卡：账单号、抬头、状态 */
.invoice-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.invoice-hero__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.invoice-hero__no {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  font-variant-numeric: tabular-nums;
  word-break: break-all;
}

.invoice-hero__title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.invoice-hero__side {
  flex: none;
}

/* 内容明细块：纯白不透明 */
.invoice-card {
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  &__title {
    margin: 0 0 10px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
  }
}

/* 基本信息：描述表跟着令牌走 */
.invoice-card :deep(.ant-descriptions-title) {
  margin-bottom: 10px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-view) {
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-row) {
  border-bottom: 1px solid var(--ui-hairline);
}

.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-row > th),
.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-row > td) {
  padding: 9px 12px;
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  border-right: 1px solid var(--ui-hairline);
}

.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-item-label) {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: var(--ui-surface-subtle);
}

.invoice-card :deep(.ant-descriptions-bordered .ant-descriptions-item-content) {
  color: var(--ui-label);
  background: var(--ui-surface);
}

.invoice-card :deep(.ant-descriptions-item-content) {
  font-variant-numeric: tabular-nums;
}

/* 明细表：表头浅灰底、行间发丝线，金额等宽数字 */
.invoice-card :deep(.ant-table) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  background: var(--ui-surface);
}

.invoice-card :deep(.ant-table-thead > tr > th) {
  padding: 9px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.invoice-card :deep(.ant-table-tbody > tr > td) {
  padding: 8px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
  transition: background var(--ui-dur-fast) ease;
}

.invoice-card :deep(.ant-table-tbody > tr:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.invoice-card :deep(.ant-table-cell) {
  font-variant-numeric: tabular-nums;
}

.no-items-hint {
  margin: 0;
  padding: 10px 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

.amount-highlight {
  color: var(--ui-danger-text);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.amount-paid {
  color: var(--ui-green-text);
  font-size: var(--ui-font-body);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 金额汇总：纯白卡，总额一行用大号等宽数字 */
.amount-summary {
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  .summary-row {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    margin-bottom: 8px;

    &:last-child {
      margin-bottom: 0;
    }

    .label {
      margin-right: 12px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-body);
    }

    .value {
      min-width: 100px;
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
      text-align: right;
      font-variant-numeric: tabular-nums;

      &.discount {
        color: var(--ui-green-text);
      }
    }

    &.total {
      padding-top: 12px;
      border-top: 1px solid var(--ui-hairline);

      .label {
        color: var(--ui-label);
        font-size: var(--ui-font-body);
        font-weight: 600;
      }

      .value {
        color: var(--ui-danger-text);
        font-size: var(--ui-font-metric);
        font-weight: var(--ui-font-metric-weight);
        line-height: var(--ui-font-metric-line);
        letter-spacing: -0.02em;
      }
    }
  }
}

/* 唯一的主操作（蓝色实心）收在内容底部右侧 */
.action-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .invoice-detail {
    animation: none;
  }

  .invoice-card :deep(.ant-table-tbody > tr > td) {
    transition: none;
  }
}
</style>

<style lang="less">
/* 账单详情抽屉：antd 抽屉挂在 body 下，本页 scoped 作用域够不着它的内层，这里按本页独有的类名收口。
   外层是玻璃浮层（--ui-glass-popover-*），抽屉里的内容卡仍压在纯白（--ui-surface）上。 */
.invoice-detail-drawer {
  .ant-drawer-content-wrapper {
    max-width: calc(100vw - 12px);
  }

  .ant-drawer-content {
    background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
    border-left: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
    border-radius: var(--ui-radius-sheet, 16px) 0 0 var(--ui-radius-sheet, 16px);
    box-shadow: var(--ui-shadow-overlay);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
    backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  }

  .ant-drawer-mask {
    background: var(--ui-backdrop, rgba(20, 30, 50, 0.2));
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .ant-drawer-header {
    padding: 14px 18px;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .ant-drawer-title {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  .ant-drawer-body {
    padding: 16px 18px 20px;
  }

  .ant-drawer-close {
    color: var(--ui-label-2);
    border-radius: var(--ui-radius-btn);
    transition:
      background var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease;
  }

  .ant-drawer-close:hover {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .invoice-detail-drawer .ant-drawer-content {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .invoice-detail-drawer .ant-drawer-close {
    transition: none;
  }
}
</style>
