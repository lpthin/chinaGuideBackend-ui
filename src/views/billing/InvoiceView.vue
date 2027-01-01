<template>
  <div class="invoice-view-page">
    <PageTitle />

    <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>

    <a-spin :spinning="loading">
      <!-- 开票统计四片（SPEC 批3）：纯白指标砖，.stat-value / .stat-title 是守卫测试的取数口 -->
      <div class="stat-grid">
        <UiCard radius="tile" padding="sm" class="stat-tile stat-tile--primary">
          <div class="stat-value">{{ statText(invoiceStats.total) }}</div>
          <div class="stat-title">账单总数</div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-tile stat-tile--success">
          <div class="stat-value">{{ statText(invoiceStats.paid) }}</div>
          <div class="stat-title">已收款</div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-tile stat-tile--wait">
          <div class="stat-value">{{ statText(invoiceStats.unpaid) }}</div>
          <div class="stat-title">未收款</div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-tile stat-tile--amount">
          <div class="stat-value">{{ amountText(invoiceStats.totalAmount) }}</div>
          <div class="stat-title">账单总额</div>
        </UiCard>
      </div>

      <!-- 顶部玻璃工具条：左状态分段（只摆库里真有的那几档）、中搜索、右操作。
           每屏只留一颗蓝色实心主按钮：「申请开票」，其余一律默认按钮。 -->
      <div class="invoice-toolbar">
        <UiSegmented v-model="statusFilter" :options="statusOptions" size="md" aria-label="按账单状态筛选" />
        <div class="invoice-toolbar__search">
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索账单号/抬头/税号"
            allow-clear
            enter-button
            @search="handleSearch"
          />
        </div>
        <div class="invoice-toolbar__actions">
          <a-button :disabled="requestedTenantId === null" @click="openTitleSheet">抬头管理</a-button>
          <a-button :loading="exportLoading" :disabled="requestedTenantId === null" @click="handleExport">
            <template #icon><ExportOutlined /></template>
            导出列表
          </a-button>
          <a-button type="primary" :disabled="requestedTenantId === null" @click="showApplyModal">
            <template #icon><PlusOutlined /></template>
            申请开票
          </a-button>
        </div>
      </div>

      <!-- 账单列表：纯白内容卡（不透明、不做玻璃） -->
      <UiCard radius="card" padding="md" class="invoice-card">
        <template #header>
          <div class="invoice-card__head">
            <div class="invoice-card__titles">
              <h2 class="invoice-card__title">账单列表</h2>
              <p class="invoice-card__caption">金额以人民币计；状态按收款情况折算成一档</p>
            </div>
            <Transition name="invoice-fade">
              <span v-if="applyFlash" class="invoice-flash">开票申请已提交</span>
            </Transition>
          </div>
        </template>

        <div class="invoice-table">
          <DataTable
            v-bind="rowAttrs"
            :scroll="{ x: 'max-content' }"
            :columns="columns"
            :data-source="invoiceListData"
            :pagination="paginationConfig"
            :loading="loading"
            :row-key="(record: any) => record.id"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'title'">
                <div class="title-cell">
                  <!-- 抬头没填就摆「—」。以前后端读口替它编一个「账单」，界面永远看不出这家还没填 -->
                  <div class="title-name">{{ record.title || PH_DASH }}</div>
                  <div class="title-type">
                    <a-tag :color="invoiceTypeColor(record.invoiceType)" size="small">
                      {{ invoiceTypeLabel(record.invoiceType) }}
                    </a-tag>
                  </div>
                </div>
              </template>
              <template v-if="column.key === 'taxNo'">
                {{ record.taxNo || PH_DASH }}
              </template>
              <template v-if="column.key === 'amount'">
                <span class="amount">{{ amountText(record.amount) }}</span>
              </template>
              <template v-if="column.key === 'status'">
                <a-tag :color="invoiceStatusColor(record.status)">
                  {{ invoiceStatusLabel(record.status) }}
                </a-tag>
              </template>
              <template v-if="column.key === 'createdAt'">
                {{ formatDate(record.createdAt) }}
              </template>
              <template v-if="column.key === 'actions'">
                <a-space>
                  <a-button type="link" size="small" @click.stop="viewInvoice(record)">
                    详情
                  </a-button>
                </a-space>
              </template>
            </template>
            <template #emptyText>
              <empty-list-hint
                :loading="loading"
                :not-sent="notSentLine"
                :read-failed="readFailed"
                :retry="loadInvoiceList"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
              />
            </template>
          </DataTable>
        </div>
      </UiCard>
    </a-spin>

    <!-- 申请开票弹窗（保留 a-modal：守卫测试按 .modal-stub / .modal-title 认这一格） -->
    <a-modal
      v-model:open="applyModalVisible"
      title="申请开票"
      width="520px"
      :confirm-loading="applyLoading"
      @ok="handleConfirmApply"
    >
      <a-form class="apply-form" :model="applyForm" layout="vertical">
        <a-form-item label="发票类型" required>
          <!-- 这一组值用的是库里那一列的代码（ENTERPRISE/PERSONAL），不再是界面自造的 company/personal -->
          <a-radio-group v-model:value="applyForm.invoiceType">
            <a-radio :value="InvoiceType.ENTERPRISE">企业发票</a-radio>
            <a-radio :value="InvoiceType.PERSONAL">个人发票</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="发票抬头" required>
          <a-input v-model:value="applyForm.title" placeholder="请输入发票抬头" />
        </a-form-item>
        <a-form-item v-if="invoiceTypeNeedsTaxNo(applyForm.invoiceType)" label="税号" required>
          <a-input v-model:value="applyForm.taxNo" placeholder="请输入税号" />
        </a-form-item>
        <a-form-item label="开票金额" required>
          <a-input-number
            v-model:value="applyForm.totalAmount"
            :min="0.01"
            :max="1000000"
            :formatter="(value: number) => `¥ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')"
            :parser="(value: string) => value.replace(/\¥\s?|(,*)/g, '')"
            style="width: 100%"
            placeholder="请输入开票金额"
          />
        </a-form-item>
        <a-form-item label="接收邮箱">
          <a-input v-model:value="applyForm.contactEmail" placeholder="请输入接收发票的邮箱" />
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model:value="applyForm.remark" placeholder="可选填写备注信息" :rows="3" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 账单详情弹窗（保留 a-modal：守卫测试按 .modal-stub / .desc-item 读这一张表的每一格） -->
    <a-modal
      v-model:open="detailModalVisible"
      title="账单详情"
      width="560px"
      :footer="null"
    >
      <div class="detail-body">
        <a-descriptions :column="2" bordered v-if="currentInvoice">
          <a-descriptions-item label="账单号" :span="2">{{ currentInvoice.invoiceNo || PH_DASH }}</a-descriptions-item>
          <a-descriptions-item label="发票类型">
            <a-tag :color="invoiceTypeColor(currentInvoice.invoiceType)">
              {{ invoiceTypeLabel(currentInvoice.invoiceType) }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="账单状态">
            <a-tag :color="invoiceStatusColor(currentInvoice.status)">
              {{ invoiceStatusLabel(currentInvoice.status) }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="发票抬头" :span="2">{{ currentInvoice.title || PH_DASH }}</a-descriptions-item>
          <a-descriptions-item label="税号" :span="2">{{ currentInvoice.taxNo || PH_DASH }}</a-descriptions-item>
          <a-descriptions-item label="账单金额" :span="2">
            <span class="amount">{{ amountText(currentInvoice.amount) }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="已收金额" :span="2">{{ amountText(currentInvoice.paidAmount) }}</a-descriptions-item>
          <a-descriptions-item label="未收金额" :span="2">{{ amountText(currentInvoice.unpaidAmount) }}</a-descriptions-item>
          <a-descriptions-item label="支付方式" :span="2">{{ paymentMethodLabel(currentInvoice.paymentMethod) }}</a-descriptions-item>
          <a-descriptions-item label="接收邮箱" :span="2">{{ currentInvoice.contactEmail || PH_DASH }}</a-descriptions-item>
          <a-descriptions-item label="开票日期" :span="2">{{ formatDate(currentInvoice.billingDate) }}</a-descriptions-item>
          <a-descriptions-item label="到期日" :span="2">{{ formatDate(currentInvoice.dueDate) }}</a-descriptions-item>
          <a-descriptions-item label="创建时间" :span="2">{{ formatDateTime(currentInvoice.createdAt) }}</a-descriptions-item>
          <a-descriptions-item v-if="currentInvoice.remark" label="备注" :span="2">{{ currentInvoice.remark }}</a-descriptions-item>
        </a-descriptions>
      </div>
    </a-modal>

    <!-- 抬头管理：收进居中玻璃 Sheet；列的是当前这一页账单里真出现过的抬头，不另编一份名单 -->
    <UiSheet
      v-model:open="titleSheetOpen"
      title="抬头管理"
      :width="480"
      confirm-text="完成"
      :show-cancel="false"
      @confirm="titleSheetOpen = false"
    >
      <div class="title-sheet">
        <p class="title-sheet__hint">从当前这一页账单里整理出的抬头，点「用这个开票」直接带进申请表单。</p>
        <ul v-if="titleBook.length" class="title-sheet__list">
          <li v-for="entry in titleBook" :key="entry.title" class="title-sheet__item">
            <div class="title-sheet__main">
              <b class="title-sheet__name">{{ entry.title }}</b>
              <div class="title-sheet__meta">
                <a-tag :color="invoiceTypeColor(entry.invoiceType)" size="small">
                  {{ invoiceTypeLabel(entry.invoiceType) }}
                </a-tag>
                <span class="title-sheet__tax">{{ entry.taxNo || PH_DASH }}</span>
                <span v-if="entry.contactEmail" class="title-sheet__mail">{{ entry.contactEmail }}</span>
              </div>
            </div>
            <a-button type="link" size="small" @click="applyWithTitle(entry)">用这个开票</a-button>
          </li>
        </ul>
        <UiEmpty
          v-else
          size="sm"
          title="这一页还没有抬头"
          description="申请开票时填过抬头，这里就会列出可复用的那一条。"
        />
      </div>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  ExportOutlined,
} from '@ant-design/icons-vue'
import { invoiceApi } from '../../api/billing'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { asEmptyReason, shouldJumpBackToFirstPage, JUMP_BACK_NOTICE, type EmptyReason } from '../../utils/emptyPage'
import { PH_DASH } from '../../utils/display'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { UiCard, UiEmpty, UiSegmented, UiSheet } from '../../components/ui'
import { InvoiceStatus } from '../../types/billing'
import { foldInvoiceStatus, invoiceStatusLabel, invoiceStatusColor } from '../../utils/invoiceStatus'
import { InvoiceType, invoiceTypeLabel, invoiceTypeColor, invoiceTypeNeedsTaxNo } from '../../utils/invoiceType'
import { paymentMethodLabel } from '../../utils/paymentMethod'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

/**
 * 这一屏的账单属于谁。超管没选定客户就是 null ⇒ 一发请求都不发。
 * 改前四个取数口都是 `selectedTenantId || tenantId`：没选定客户时被 getter 悄悄带回
 * 登录账号名下那一家（超管是 1 号家），读的是别人家的账，写的是别人家的开票单。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的账单。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的账单。`
})

const notSentLine = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

const loading = ref(false)
const exportLoading = ref(false)
const applyLoading = ref(false)
const applyModalVisible = ref(false)
const detailModalVisible = ref(false)
const currentInvoice = ref<any>(null)
const titleSheetOpen = ref(false)

/** 申请成功那一下：卡片头一行淡入，2.6 秒后自己退场（动效服务于反馈，不占位） */
const applyFlash = ref(false)
let applyFlashTimer: ReturnType<typeof setTimeout> | null = null

function flashApplied() {
  applyFlash.value = true
  if (applyFlashTimer) clearTimeout(applyFlashTimer)
  applyFlashTimer = setTimeout(() => {
    applyFlash.value = false
    applyFlashTimer = null
  }, 2600)
}

onBeforeUnmount(() => {
  if (applyFlashTimer) clearTimeout(applyFlashTimer)
})

/** null = 这一格没取到，界面上摆「—」；以前是拿本页十条求和冒充全量总额，还恒 0 地摆「已开票/已驳回」 */
const invoiceStats = reactive({
  total: null as number | null,
  paid: null as number | null,
  unpaid: null as number | null,
  totalAmount: null as number | null,
})

const queryParams = reactive({
  keyword: '',
})

/**
 * 状态分段只摆库里真有的那几档（InvoiceStatus 枚举 + 后端列表口的折法），
 * 不再把 Spec 举例里的「待开票 / 已开票 / 已寄出」当状态词——那是系统里没有的一列。
 */
const STATUS_ALL = 'all'
const statusOptions = [
  { label: '全部', value: STATUS_ALL },
  { label: invoiceStatusLabel(InvoiceStatus.DRAFT), value: InvoiceStatus.DRAFT },
  { label: invoiceStatusLabel(InvoiceStatus.PENDING), value: InvoiceStatus.PENDING },
  { label: invoiceStatusLabel(InvoiceStatus.PAID), value: InvoiceStatus.PAID },
  { label: invoiceStatusLabel(InvoiceStatus.OVERDUE), value: InvoiceStatus.OVERDUE },
  { label: invoiceStatusLabel(InvoiceStatus.CANCELLED), value: InvoiceStatus.CANCELLED },
  { label: invoiceStatusLabel(InvoiceStatus.REFUNDED), value: InvoiceStatus.REFUNDED },
]
const statusFilter = ref<string>(STATUS_ALL)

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
    loadInvoiceList()
  },
})

const columns = [
  { title: '发票抬头', key: 'title', width: 200 },
  { title: '税号', key: 'taxNo', width: 180 },
  { title: '账单金额', key: 'amount', width: 120 },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 120 },
]

const invoiceListData = ref<any[]>([])

/** 点行开详情（customRow 经 DataTable 原样透传给 a-table） */
const rowAttrs = {
  customRow: (record: any) => ({
    class: 'invoice-row',
    onClick: () => viewInvoice(record),
  }),
}

/** 抬头管理 Sheet 里的名单：当前这一页账单里真出现过的抬头（库里已有的数据，不另编字段） */
interface TitleEntry {
  title: string
  taxNo: string
  contactEmail: string
  invoiceType: string
}

const titleBook = computed<TitleEntry[]>(() => {
  const seen = new Map<string, TitleEntry>()
  for (const row of invoiceListData.value) {
    const title = String(row?.title || '').trim()
    if (!title || seen.has(title)) continue
    seen.set(title, {
      title,
      taxNo: row?.taxNo || '',
      contactEmail: row?.contactEmail || '',
      invoiceType: row?.invoiceType || InvoiceType.ENTERPRISE,
    })
  }
  return Array.from(seen.values())
})

function openTitleSheet() {
  titleSheetOpen.value = true
}

function applyWithTitle(entry: TitleEntry) {
  titleSheetOpen.value = false
  showApplyModal()
  applyForm.invoiceType = entry.invoiceType || InvoiceType.ENTERPRISE
  applyForm.title = entry.title
  applyForm.taxNo = entry.taxNo
  if (entry.contactEmail) applyForm.contactEmail = entry.contactEmail
}

function statText(value: number | null): string {
  return value === null ? PH_DASH : String(value)
}

function formatAmount(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 钱没读到就说没读到，不许念成 ¥0.00（同一个租户真金白银的账单，被一个 undefined 报成零元） */
function amountText(amount?: number | null): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return PH_DASH
  return `¥${formatAmount(Number(amount))}`
}

/**
 * 详情那一口回的是实体自己的键（totalAmount / invoiceType / taxNo / contactEmail），
 * 列表那一口回的是投影过的键（amount / 已折过小写档的 status）。以前这一屏不管来的是哪种
 * 都直接按 amount/type/taxNumber/email 去读，四个键一个也对不上：金额格让 undefined
 * 把整张弹窗的渲染炸掉，类型每行硬念「个人」，税号恒空。这里一次折成界面自己的形状。
 */
function toViewInvoice(raw: any): any {
  if (!raw) return null
  return {
    ...raw,
    amount: raw.amount !== undefined && raw.amount !== null ? raw.amount : raw.totalAmount,
    invoiceType: raw.invoiceType ?? raw.type,
    taxNo: raw.taxNo ?? raw.taxNumber,
    contactEmail: raw.contactEmail ?? raw.email,
    status: foldInvoiceStatus(raw.status, raw.paymentStatus),
  }
}

async function loadStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    invoiceStats.total = null
    invoiceStats.paid = null
    invoiceStats.unpaid = null
    invoiceStats.totalAmount = null
    return
  }
  try {
    const res = await invoiceApi.statistics({ tenantId })
    invoiceStats.total = res.totalCount ?? null
    invoiceStats.paid = res.paidCount ?? null
    invoiceStats.unpaid = res.unpaidCount ?? null
    invoiceStats.totalAmount = res.totalAmount ?? null
  } catch (error) {
    logError('billing/invoice-view', 'Failed to load invoice statistics:', error)
    invoiceStats.total = null
    invoiceStats.paid = null
    invoiceStats.unpaid = null
    invoiceStats.totalAmount = null
  }
}

function handleSearch() {
  paginationConfig.current = 1
  loadInvoiceList()
}

watch(statusFilter, () => {
  paginationConfig.current = 1
  loadInvoiceList()
})

const applyForm = reactive({
  invoiceType: InvoiceType.ENTERPRISE as string,
  title: '',
  taxNo: '',
  totalAmount: 0,
  contactEmail: '',
  remark: '',
})

async function loadInvoiceList() {
  loading.value = true
  notSentLine.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    invoiceListData.value = []
    paginationConfig.total = 0
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，这一发没发出去，所以这里的账单一条都不是（不是「这一家没有账单」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一发没发出去，所以这里的账单一条都不是。'
    loading.value = false
    return
  }
  try {
    const params: any = {
      tenantId,
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    if (queryParams.keyword) params.keyword = queryParams.keyword
    // status 是列表口本来就认的筛选列（库里的 status / payment_status 按界面那一档折算）
    if (statusFilter.value !== STATUS_ALL) params.status = statusFilter.value

    const res: any = await invoiceApi.list(params)
    invoiceListData.value = (res.records || []).map(toViewInvoice)
    paginationConfig.total = res.total || 0
    // 后端已经答了这一页为什么空，界面照念，不许自己再编一句「后端没回」
    emptyLine.value = res.emptyLine || ''
    emptyReason.value = asEmptyReason(res.emptyReason)
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadInvoiceList()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    logError('billing/invoice-view', 'Failed to load invoices:', error)
    readFailed.value = describeHttpError(error)
    invoiceListData.value = []
    paginationConfig.total = 0
  } finally {
    loading.value = false
  }
}

watch(
  requestedTenantId,
  () => {
    loadInvoiceList()
    loadStats()
  }
)

function showApplyModal() {
  applyForm.invoiceType = InvoiceType.ENTERPRISE
  applyForm.title = ''
  applyForm.taxNo = ''
  applyForm.totalAmount = 0
  applyForm.contactEmail = ''
  applyForm.remark = ''
  applyModalVisible.value = true
}

async function handleConfirmApply() {
  if (!applyForm.title) {
    message.error('请输入发票抬头')
    return
  }
  if (invoiceTypeNeedsTaxNo(applyForm.invoiceType) && !applyForm.taxNo) {
    message.error('请输入税号')
    return
  }
  if (!applyForm.totalAmount || applyForm.totalAmount <= 0) {
    message.error('请输入正确的开票金额')
    return
  }

  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，这一发没发出去，开票申请没有提交。请在右上角选一家客户。')
    return
  }
  applyLoading.value = true
  try {
    // 这一发以前发的是 {type, taxNumber, amount, email}，后端那个写口一个键都不认，
    // 人填的金额、税号、类型、邮箱整段丢掉，库里落一条空的账单行。键名改成实体自己那四列。
    await invoiceApi.create({
      tenantId,
      title: applyForm.title,
      invoiceType: applyForm.invoiceType,
      taxNo: applyForm.taxNo || undefined,
      totalAmount: applyForm.totalAmount,
      contactEmail: applyForm.contactEmail || undefined,
      remark: applyForm.remark || undefined,
    })
    applyModalVisible.value = false
    message.success('开票申请已提交')
    flashApplied()
    paginationConfig.current = 1
    await Promise.all([loadInvoiceList(), loadStats()])
  } catch (error) {
    logError('billing/invoice-view', 'Failed to create invoice:', error)
    message.error('申请开票失败')
  } finally {
    applyLoading.value = false
  }
}

async function viewInvoice(invoice: any) {
  try {
    const res = await invoiceApi.getDetail(invoice.id)
    currentInvoice.value = toViewInvoice(res.invoice || res)
    detailModalVisible.value = true
  } catch (error) {
    logError('billing/invoice-view', 'Failed to load invoice detail:', error)
    message.error('加载账单详情失败')
  }
}

async function handleExport() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，这一发没发出去，没有导出任何账单。请在右上角选一家客户。')
    return
  }
  exportLoading.value = true
  try {
    const params: any = { tenantId }
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (statusFilter.value !== STATUS_ALL) params.status = statusFilter.value

    const res = await invoiceApi.export(params)
    const blob = res as unknown as Blob
    // 这一屏漏了形状判断：后端那一口要是回 JSON 错误壳，界面也照样下出一个假文件并念「导出成功」
    if (!blob.type?.toLowerCase().includes('csv')) {
      message.error(`导出没拿到文件（后端回的是 ${blob.type || '未知类型'}）`)
      return
    }
    const text = await blob.text()
    const rows = text.split('\n').filter(line => line.trim().length > 0).length - 1
    const url = window.URL.createObjectURL(new Blob([blob]))
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `invoices_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    message.success(`已导出 ${rows} 条账单`)
  } catch (error) {
    logError('billing/invoice-view', 'Failed to export invoices:', error)
    message.error('导出失败')
  } finally {
    exportLoading.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadInvoiceList(), loadStats()])
})
</script>

<style scoped lang="less">
.invoice-view-page {
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

/* 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 顶部四张纯白指标砖（纯白、不透明、不做玻璃） ── */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
}

.stat-value {
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label);
}

.stat-title {
  margin-top: 4px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.stat-tile--primary .stat-value {
  color: var(--ui-accent-text);
}

.stat-tile--success .stat-value {
  color: var(--ui-green-text);
}

.stat-tile--wait .stat-value {
  color: var(--ui-orange-text);
}

/* ── 顶部玻璃工具条：玻璃只用在这一层（外壳/工具条），内容卡片仍是纯白 ── */
.invoice-toolbar {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 12px;
  min-height: var(--ui-toolbar-height);
  padding: 7px 10px;
  margin-bottom: var(--ui-gap);
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__search {
    flex: 0 1 260px;
    min-width: 200px;

    :deep(.ant-input-search) {
      width: 100%;
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-left: auto;
  }
}

/* ── 列表卡 ── */
.invoice-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.invoice-card__title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

.invoice-card__caption {
  margin: 3px 0 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.invoice-flash {
  flex: none;
  padding: 2px 9px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-green-text);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
}

.invoice-fade-enter-active,
.invoice-fade-leave-active {
  transition: opacity var(--ui-dur-popover) ease;
}

.invoice-fade-enter-from,
.invoice-fade-leave-to {
  opacity: 0;
}

/* 表格只做视觉收口，结构与插槽仍走 DataTable */
.invoice-table {
  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }

  :deep(.ant-table-tbody > tr) {
    cursor: pointer;
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height);
    font-size: var(--ui-font-body);
  }

  :deep(.ant-table-pagination) {
    font-size: var(--ui-font-caption);
  }
}

.title-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.title-name {
  font-weight: 500;
  color: var(--ui-label);
}

.title-type {
  display: flex;
}

/* 金额统一等宽数字（tabular-nums），读起来能上下对齐 */
.amount {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label);
}

/* ── 详情弹窗内的表：字色与行距走令牌 ── */
.detail-body {
  :deep(.ant-descriptions-item-label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-descriptions-item-content) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }
}

/* ── 抬头管理 Sheet ── */
.title-sheet {
  display: flex;
  flex-direction: column;
  gap: 10px;

  &__hint {
    margin: 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 11px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }

  &__main {
    min-width: 0;
  }

  &__name {
    display: block;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  &__tax,
  &__mail {
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

@media (max-width: 900px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .invoice-fade-enter-active,
  .invoice-fade-leave-active {
    transition: none;
  }
}
</style>
