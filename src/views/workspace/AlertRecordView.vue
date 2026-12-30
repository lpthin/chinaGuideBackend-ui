<template>
  <div class="admin-page alert-record">
    <div class="admin-card">
      <div class="admin-sec">报警记录</div>

      <!-- SEC-05：这组数得先说自己是谁的数，否则平台合计会被念成「本客户」 -->
      <p v-if="statsScope" class="stats-scope">
        <template v-if="statsScope === 'platform'">
          这五张卡是所有客户的合计（平台全局视角），不是某一家的数；点卡片可快速筛选。
        </template>
        <template v-else>
          这五张卡只算当前选中的客户{{ statsScopeTenantId ? `（编号 ${statsScopeTenantId}）` : '' }}；点卡片可快速筛选。
        </template>
      </p>

      <!-- 统计卡片：一行五张，可点击当快捷筛选；当前生效的卡片高亮 -->
      <div class="alert-record__stats">
        <button
          v-for="card in statCards"
          :key="card.key"
          type="button"
          class="stat-card"
          :class="[`stat-card--${card.tone}`, { 'is-active': activeStatKey === card.key }]"
          :title="card.tip"
          :aria-pressed="activeStatKey === card.key"
          @click="applyStatFilter(card.key)"
        >
          <span class="stat-card__title">
            <component :is="card.icon" class="stat-card__icon" />
            {{ card.title }}
          </span>
          <span class="stat-card__value">{{ card.value }}</span>
        </button>
      </div>

      <!-- 筛选区：四个条件与搜索/重置保持同一行，控件随容器宽度自适应 -->
      <FilterBar class="filter-form" style="flex-wrap: nowrap">
        <a-select
          v-model:value="filterForm.severity"
          class="filter-control"
          placeholder="严重级别"
          allowClear
        >
          <a-select-option value="info">提示</a-select-option>
          <a-select-option value="low">低</a-select-option>
          <a-select-option value="medium">中</a-select-option>
          <a-select-option value="warning">警告</a-select-option>
          <a-select-option value="high">高</a-select-option>
          <a-select-option value="critical">严重</a-select-option>
        </a-select>
        <a-select
          v-model:value="filterForm.status"
          class="filter-control"
          placeholder="状态"
          allowClear
        >
          <a-select-option value="pending">待处理</a-select-option>
          <a-select-option value="processing">处理中</a-select-option>
          <a-select-option value="resolved">已解决</a-select-option>
          <a-select-option value="ignored">已忽略</a-select-option>
          <a-select-option value="unread">未读</a-select-option>
          <a-select-option value="read">已读</a-select-option>
        </a-select>
        <a-select
          v-model:value="filterForm.alertType"
          class="filter-control"
          placeholder="类型"
          allowClear
          showSearch
          option-filter-prop="label"
        >
          <a-select-option v-for="type in alertTypeOptions" :key="type" :value="type">
            {{ type }}
          </a-select-option>
        </a-select>
        <a-range-picker
          v-model:value="filterForm.dateRange"
          class="filter-range"
          :placeholder="['开始日期', '结束日期']"
          value-format="YYYY-MM-DD"
        />
        <template #actions>
          <a-space :size="8">
            <a-button type="primary" :loading="loading" :disabled="loading" @click="handleSearch">
              <template #icon><SearchOutlined /></template>
              搜索
            </a-button>
            <a-button @click="handleReset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </template>
      </FilterBar>

      <!-- 批量处理：报警行标已解决，待办行标已读；全选包含当前页所有行，两类分别计数 -->
      <div class="alert-record__batch-bar">
        <span v-if="selectedRowKeys.length" class="alert-record__batch-hint">
          已选 {{ selectedRowKeys.length }} 条
          <template v-if="selectedCounts.alert || selectedCounts.todo">
            （报警 {{ selectedCounts.alert }} / 待办 {{ selectedCounts.todo }}）
          </template>
        </span>
        <span v-else class="alert-record__batch-hint alert-record__batch-hint--muted">
          勾选下方行后可批量处理（表头复选框可全选本页）
        </span>
        <a-space :size="8">
          <a-button
            type="primary"
            :disabled="!selectedTodoIds.length || batchLoading"
            :loading="batchLoading && batchAction === 'read'"
            @click="handleBatchRead"
          >
            批量标为已读
          </a-button>
          <a-button
            :disabled="!selectedAlertIds.length || batchLoading"
            :loading="batchLoading && batchAction === 'resolve'"
            @click="handleBatchResolve"
          >
            批量标记已解决
          </a-button>
        </a-space>
      </div>

      <!-- 表格 -->
      <DataTable
        :scroll="{ x: 'max-content' }"
        :columns="columns"
        :data-source="recordList"
        :pagination="pagination"
        :loading="loading"
        row-key="id"
        :row-selection="rowSelection"
        @change="handleTableChange"
      >
        <!--
          这一页没行的那一句只认后端（M-P50 拍板 ④，M-P53 按「只保人会看错的屏」收进共用组件）。
          antd 默认那句「暂无数据」是把几种不同的空混成一种的万能词：真没有、这一档读不到、
          这一页翻过了头——后两种说成「没有」都是谎报。话术与那三种摆法在 EmptyListHint 一份。
          「这一页翻过了头」那一档界面还会多做一件事：自己翻回第一页再读一遍，见 fetchRecords。
          报警记录是系统产生的，这一屏没有新建动作，所以不传 canCreate。
        -->
        <template #emptyText>
          <empty-list-hint
            :loading="loading"
            :read-failed="readFailed"
            :retry="fetchRecords"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
          />
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'severity'">
            <a-tag :color="getSeverityColor(record.severity)">
              {{ getSeverityName(record.severity) }}
            </a-tag>
          </template>
          <template v-if="column.key === 'status'">
            <a-tag :color="getStatusColor(record.status)">
              {{ getStatusName(record.status) }}
            </a-tag>
          </template>
          <template v-if="column.key === 'actions'">
            <a-space>
              <template v-if="record.kind === 'TODO'">
                <a-button
                  v-if="record.status === 'unread'"
                  type="link"
                  size="small"
                  @click="handleMarkRead(record)"
                >
                  标为已读
                </a-button>
                <a-button type="link" size="small" @click="viewDetail(record)">
                  查看
                </a-button>
              </template>
              <template v-else>
                <a-button type="link" size="small" @click="viewDetail(record)">
                  详情
                </a-button>
                <a-dropdown>
                  <a-button type="link" size="small">
                    更新状态
                    <template #icon><DownOutlined /></template>
                  </a-button>
                  <template #overlay>
                    <a-menu @click="({ key }: { key: string }) => handleUpdateStatus(record, key)">
                      <a-menu-item key="pending">待处理</a-menu-item>
                      <a-menu-item key="processing">处理中</a-menu-item>
                      <a-menu-item key="resolved">已解决</a-menu-item>
                      <a-menu-item key="ignored">已忽略</a-menu-item>
                    </a-menu>
                  </template>
                </a-dropdown>
              </template>
            </a-space>
          </template>
        </template>
      </DataTable>
    </div>

    <!-- 详情抽屉 -->
    <a-drawer
      v-model:open="detailDrawerVisible"
      :title="currentRecord?.kind === 'TODO' ? '待办详情' : '报警详情'"
      placement="right"
      :width="600"
    >
      <a-descriptions v-if="currentRecord" :column="1" bordered>
        <a-descriptions-item label="归属">
          {{ currentRecord.tenantLabel || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="类别">
          {{ currentRecord.kind === 'TODO' ? '待办' : '报警' }}
        </a-descriptions-item>
        <a-descriptions-item label="标题">
          {{ currentRecord.title }}
        </a-descriptions-item>
        <a-descriptions-item label="严重级别">
          <a-tag :color="getSeverityColor(currentRecord.severity)">
            {{ getSeverityName(currentRecord.severity) }}
          </a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="状态">
          <a-tag :color="getStatusColor(currentRecord.status)">
            {{ getStatusName(currentRecord.status) }}
          </a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="类型">
          {{ currentRecord.alertType || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="规则ID">
          {{ currentRecord.ruleId || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="站点" v-if="currentRecord.kind === 'TODO'">
          {{ currentRecord.siteId ?? '不绑站点' }}
        </a-descriptions-item>
        <a-descriptions-item label="请求路径">
          {{ currentRecord.requestPath || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="Trace ID">
          <a-typography-text v-if="currentRecord.traceId" copyable>
            {{ currentRecord.traceId }}
          </a-typography-text>
          <span v-else>-</span>
        </a-descriptions-item>
        <a-descriptions-item label="用户ID">
          {{ currentRecord.userId || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="触发时间">
          {{ formatDateTime(currentRecord.triggeredAt) }}
        </a-descriptions-item>
        <a-descriptions-item label="已读时间" v-if="currentRecord.kind === 'TODO'">
          {{ formatDateTime(currentRecord.readAt) }}
        </a-descriptions-item>
        <a-descriptions-item label="解决时间" v-if="currentRecord.kind !== 'TODO'">
          {{ formatDateTime(currentRecord.resolvedAt) }}
        </a-descriptions-item>
        <a-descriptions-item :label="currentRecord.kind === 'TODO' ? '待办内容' : '报警内容'">
          <div style="white-space: pre-wrap; word-break: break-all;">
            {{ currentRecord.content }}
          </div>
        </a-descriptions-item>
        <a-descriptions-item label="元数据" v-if="currentRecord.metadata">
          <div style="white-space: pre-wrap; word-break: break-all;">
            {{ formatMetadata(currentRecord.metadata) }}
          </div>
        </a-descriptions-item>
        <a-descriptions-item label="创建时间">
          {{ formatDateTime(currentRecord.createdAt) }}
        </a-descriptions-item>
      </a-descriptions>
      <div v-if="currentRecord" style="margin-top: 24px">
        <a-space wrap>
          <template v-if="currentRecord.kind === 'TODO'">
            <a-select
              v-model:value="updateStatusValue"
              placeholder="更新状态"
              style="width: 150px"
            >
              <a-select-option value="unread">未读</a-select-option>
              <a-select-option value="read">已读</a-select-option>
            </a-select>
            <a-button type="primary" :loading="statusUpdateLoading" :disabled="statusUpdateLoading" @click="handleStatusUpdate">
              确认更新
            </a-button>
            <a-button v-if="detailTarget" type="primary" @click="goSolve">
              {{ detailTarget.action }}
            </a-button>
            <span v-else-if="detailUnreachable" class="alert-record__unreachable">
              这条待办对应平台侧页面，当前账号没有处理权限，请转交平台管理员处理。
            </span>
          </template>
          <template v-else>
            <a-select
              v-model:value="updateStatusValue"
              placeholder="更新状态"
              style="width: 150px"
            >
              <a-select-option value="pending">待处理</a-select-option>
              <a-select-option value="processing">处理中</a-select-option>
              <a-select-option value="resolved">已解决</a-select-option>
              <a-select-option value="ignored">已忽略</a-select-option>
            </a-select>
            <a-button type="primary" :loading="statusUpdateLoading" :disabled="statusUpdateLoading" @click="handleStatusUpdate">
              确认更新
            </a-button>
          </template>
        </a-space>
      </div>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  SearchOutlined,
  ReloadOutlined,
  FileTextOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  AlertOutlined,
  DownOutlined
} from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { alertApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { notificationTargetKind, notificationTargetOf } from '../../utils/notificationTarget'
import { useAuthStore } from '../../stores/auth'
import type { AlertRecord } from '../../types/workspace'

/**
 * 报警记录（2026-12-30 起含待办通知）：后端统一事件表 alert_event 一张表，
 * 两类一起列（不设「类别」列与筛选，靠状态/操作区分）。
 * 状态筛选默认落在「待处理」；`initialStatus` 由报警中心外壳从路由 `?status=` 带进来。
 */
const props = defineProps<{ initialStatus?: string }>()

const authStore = useAuthStore()

const loading = ref(false)
const statusUpdateLoading = ref(false)
const batchLoading = ref(false)
const selectedRowKeys = ref<number[]>([])
const detailDrawerVisible = ref(false)
const currentRecord = ref<AlertRecord | null>(null)
const recordList = ref<AlertRecord[]>([])
const batchAction = ref<'read' | 'resolve' | ''>('')
// 所有行都可勾选（表头全选才能覆盖整页）；两类分别走各自的批量动作
const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: (string | number)[]) => { selectedRowKeys.value = keys.map(Number) }
}))
const selectedRecords = computed(() =>
  recordList.value.filter(record => selectedRowKeys.value.includes(record.id))
)
const selectedTodoIds = computed(() =>
  selectedRecords.value.filter(record => record.kind === 'TODO').map(record => record.id)
)
const selectedAlertIds = computed(() =>
  selectedRecords.value.filter(record => record.kind !== 'TODO').map(record => record.id)
)
const selectedCounts = computed(() => ({
  todo: selectedTodoIds.value.length,
  alert: selectedAlertIds.value.length
}))
const updateStatusValue = ref<string>('')
/** 空态那句成因：只存后端回的那一格，界面不拼第二份 */
const emptyLine = ref('')
/** 后端答的是哪一种空；null = 这一发它没答，界面不许替它猜 */
const emptyReason = ref<EmptyReason>(null)
/** 这一发读失败了（它和「没有行」是两件事，混在一起就是谎报） */
const readFailed = ref('')

/** 状态筛选默认「待处理」；路由带了显式状态（如铃铛跳 `?status=unread`）时用路由值 */
const DEFAULT_STATUS = 'pending'

const filterForm = reactive({
  severity: undefined as string | undefined,
  status: (props.initialStatus || DEFAULT_STATUS) as string | undefined,
  alertType: undefined as string | undefined,
  dateRange: [] as string[]
})

/** 报警类型下拉选项：按记录里实际出现的类型去重，不再列各家重复的规则名 */
const alertTypeOptions = ref<string[]>([])

const stats = reactive({
  total: 0,
  todayCount: 0,
  pendingCount: 0,
  processingCount: 0,
  criticalCount: 0
})

/** SEC-05：后端显式标了这组统计的视角（platform=全站合计 / tenant=单一客户），没标时界面不猜 */
const statsScope = ref<'platform' | 'tenant' | ''>('')
const statsScopeTenantId = ref<number | null>(null)

/** 本地日期 YYYY-MM-DD：今日事件卡片筛选用，不转 UTC 免得凌晨跨天 */
const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const isTodayRange = () =>
  filterForm.dateRange?.length === 2
  && filterForm.dateRange[0] === todayStr()
  && filterForm.dateRange[1] === todayStr()

const statCards = computed(() => [
  { key: 'all', title: '事件总数', value: stats.total, tone: 'primary', icon: FileTextOutlined, tip: '查看全部事件（清除状态/严重级别/时间/类型筛选）' },
  { key: 'today', title: '今日事件', value: stats.todayCount, tone: 'warning', icon: ClockCircleOutlined, tip: '只看今天新增的事件' },
  { key: 'pending', title: '待处理', value: stats.pendingCount, tone: 'danger', icon: ExclamationCircleOutlined, tip: '只看待处理（报警 pending + 待办未读）' },
  { key: 'processing', title: '处理中', value: stats.processingCount, tone: 'primary', icon: SyncOutlined, tip: '只看处理中的报警' },
  { key: 'critical', title: '严重', value: stats.criticalCount, tone: 'danger', icon: AlertOutlined, tip: '只看严重级别为「严重」的事件' }
])

/** 当前筛选落在那张卡上：只给对应卡片加高亮 */
const activeStatKey = computed(() => {
  if (isTodayRange() && !filterForm.status && !filterForm.severity) return 'today'
  if (filterForm.status === 'pending' && !filterForm.severity) return 'pending'
  if (filterForm.status === 'processing' && !filterForm.severity) return 'processing'
  if (filterForm.severity === 'critical' && !filterForm.status) return 'critical'
  if (!filterForm.status && !filterForm.severity && !filterForm.alertType && !isTodayRange()) return 'all'
  return ''
})

/** 点统计卡 = 套一套快捷筛选（保留类型筛选，方便先选慢SQL再点待处理） */
const applyStatFilter = (key: string) => {
  filterForm.status = undefined
  filterForm.severity = undefined
  filterForm.dateRange = []
  if (key === 'all') {
    filterForm.alertType = undefined
  } else if (key === 'today') {
    filterForm.dateRange = [todayStr(), todayStr()]
  } else if (key === 'pending') {
    filterForm.status = 'pending'
  } else if (key === 'processing') {
    filterForm.status = 'processing'
  } else if (key === 'critical') {
    filterForm.severity = 'critical'
  }
  pagination.current = 1
  fetchRecords()
}

const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total) => `共 ${total} 条`
})

const columns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 70 },
  {
    title: '归属',
    dataIndex: 'tenantLabel',
    key: 'tenantLabel',
    width: 140,
    customRender: ({ text }: { text: string }) => text || '-'
  },
  { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true },
  { title: '类型', dataIndex: 'alertType', key: 'alertType', width: 140, customRender: ({ text }: { text: string }) => text || '-' },
  { title: '严重级别', key: 'severity', dataIndex: 'severity', width: 100 },
  { title: '状态', key: 'status', dataIndex: 'status', width: 100 },
  { title: '请求路径', dataIndex: 'requestPath', key: 'requestPath', ellipsis: true },
  { title: '触发时间', dataIndex: 'triggeredAt', key: 'triggeredAt', width: 180, customRender: ({ text }: { text: string }) => formatDateTime(text) },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 180 }
]

const formatMetadata = (metadata: unknown) => {
  if (!metadata) return '-'
  if (typeof metadata === 'string') {
    try {
      return JSON.stringify(JSON.parse(metadata), null, 2)
    } catch {
      return metadata
    }
  }
  return JSON.stringify(metadata, null, 2)
}

const severityMap: Record<string, { name: string; color: string }> = {
  info: { name: '提示', color: 'cyan' },
  low: { name: '低', color: 'green' },
  medium: { name: '中', color: 'blue' },
  warning: { name: '警告', color: 'gold' },
  high: { name: '高', color: 'orange' },
  critical: { name: '严重', color: 'red' }
}

const statusMap: Record<string, { name: string; color: string }> = {
  pending: { name: '待处理', color: 'red' },
  processing: { name: '处理中', color: 'blue' },
  resolved: { name: '已解决', color: 'green' },
  ignored: { name: '已忽略', color: 'default' },
  unread: { name: '未读', color: 'red' },
  read: { name: '已读', color: 'green' }
}

const getSeverityName = (severity: string) => {
  return severityMap[severity]?.name || severity
}

const getSeverityColor = (severity: string) => {
  return severityMap[severity]?.color || 'default'
}

const getStatusName = (status: string) => {
  return statusMap[status]?.name || status
}

const getStatusColor = (status: string) => {
  return statusMap[status]?.color || 'default'
}

const fetchRecords = async () => {
  loading.value = true
  // 每一发先把自己擦干净：留着上一轮那句成因，失败的那一发就会念成上一轮的空态
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: any = {
      page: pagination.current,
      size: pagination.pageSize
    }

    if (authStore.selectedTenantId) {
      params.tenantId = authStore.selectedTenantId
    }

    if (filterForm.severity) {
      params.severity = filterForm.severity
    }
    if (filterForm.status) {
      params.status = filterForm.status
    }
    if (filterForm.alertType) {
      params.alertType = filterForm.alertType
    }
    if (filterForm.dateRange && filterForm.dateRange.length === 2) {
      params.startDate = filterForm.dateRange[0]
      params.endDate = filterForm.dateRange[1]
    }

    const result = await alertApi.records.list(params) as any
    recordList.value = result.records || []
    selectedRowKeys.value = []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：人多半是要看这一档的行，所以界面自己翻回第一页再读一遍。
    // 判据要 current>1，所以回到第一页那一发不可能再触发它——最多多发一发，不会来回跳。
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current ?? 1)) {
      pagination.current = 1
      await fetchRecords()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

const fetchStats = async () => {
  try {
    const result = await alertApi.records.getStats(authStore.selectedTenantId || undefined) as any
    Object.assign(stats, result)
    statsScope.value = result?.scope === 'platform' || result?.scope === 'tenant' ? result.scope : ''
    statsScopeTenantId.value = typeof result?.tenantId === 'number' ? result.tenantId : null
  } catch (error) {
    message.error(`获取统计数据失败：${describeHttpError(error)}`)
  }
}

const handleSearch = () => {
  pagination.current = 1
  fetchRecords()
}

const handleReset = () => {
  filterForm.severity = undefined
  filterForm.status = DEFAULT_STATUS
  filterForm.alertType = undefined
  filterForm.dateRange = []
  pagination.current = 1
  fetchRecords()
}

const loadAlertTypes = async () => {
  try {
    const types = await alertApi.records.alertTypes()
    alertTypeOptions.value = Array.isArray(types) ? types : []
  } catch {
    alertTypeOptions.value = []
  }
}

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchRecords()
}

const viewDetail = async (record: AlertRecord) => {
  currentRecord.value = record
  updateStatusValue.value = record.status
  detailDrawerVisible.value = true
  // 待办被点开即已读（与老通知详情接口一致）；报警记录没有「查看即读」的语义
  if (record.kind === 'TODO' && record.status === 'unread') {
    try {
      const fresh = await alertApi.records.get(record.id)
      if (fresh) currentRecord.value = fresh
      updateStatusValue.value = 'read'
      fetchRecords()
      fetchStats()
      window.dispatchEvent(new Event('app:refresh-bell'))
    } catch {
      // 详情没读完整不挡住查看，列表照旧
    }
  }
}

/** 待办行「标为已读」：统一表里待办状态是 unread/read，走同一支状态接口 */
const handleMarkRead = async (record: AlertRecord) => {
  try {
    await alertApi.records.updateStatus(record.id, 'read')
    message.success('已标为已读')
    fetchRecords()
    fetchStats()
    window.dispatchEvent(new Event('app:refresh-bell'))
  } catch (error) {
    message.error(`标为已读失败：${describeHttpError(error)}`)
  }
}

/** 待办详情的「去处理」目标：与老待办页共用 utils/notificationTarget 的权限判断 */
const detailTarget = computed(() => {
  const record = currentRecord.value
  if (!record || record.kind !== 'TODO') return null
  return notificationTargetOf({ type: record.triggerType, triggerType: record.triggerType, targetType: record.targetType }, authStore)
})
const detailUnreachable = computed(() => {
  const record = currentRecord.value
  if (!record || record.kind !== 'TODO' || detailTarget.value) return false
  return notificationTargetKind({ type: record.triggerType, triggerType: record.triggerType, targetType: record.targetType }) !== null
})

/** 懒引入 router：只在真正点「去处理」时用，避免本页单测挂载时依赖路由实例 */
const goSolve = async () => {
  const target = detailTarget.value
  const record = currentRecord.value
  if (!target || !record) return
  const query: Record<string, string> = { ...(target.query ?? {}) }
  if (record.siteId !== null && record.siteId !== undefined) query.siteId = String(record.siteId)
  if (record.targetId !== null && record.targetId !== undefined) query.targetId = String(record.targetId)
  detailDrawerVisible.value = false
  const { default: router } = await import('../../router')
  void router.push({ path: target.path, query })
}

const handleUpdateStatus = async (record: AlertRecord, status: string) => {
  try {
    await alertApi.records.updateStatus(record.id, status)
    message.success('状态更新成功')
    record.status = status as AlertRecord['status']
    fetchStats()
  } catch (error) {
    message.error(`状态更新失败：${describeHttpError(error)}`)
  }
}

const handleStatusUpdate = async () => {
  if (!currentRecord.value || !updateStatusValue.value) {
    message.warning('请选择状态')
    return
  }
  statusUpdateLoading.value = true
  try {
    await alertApi.records.updateStatus(currentRecord.value.id, updateStatusValue.value)
    message.success('状态更新成功')
    currentRecord.value.status = updateStatusValue.value as AlertRecord['status']
    fetchRecords()
    fetchStats()
  } catch (error) {
    message.error(`状态更新失败：${describeHttpError(error)}`)
  } finally {
    statusUpdateLoading.value = false
  }
}

/**
 * 批量标为已读（只动选中的待办行）：逐条由后端做归属闸；skipped 要点名，
 * 不能吞掉——一页里混进一条别家的记录时，其余照常处理，但被跳过几条要当场说清。
 */
const handleBatchRead = async () => {
  const ids = selectedTodoIds.value
  if (!ids.length) {
    message.warning('请先勾选要标记已读的待办')
    return
  }
  batchLoading.value = true
  batchAction.value = 'read'
  try {
    const result = await alertApi.records.batchUpdateStatus(ids, 'read')
    const skipped = result?.skipped?.length ?? 0
    message.success(`已标为已读 ${result?.updated ?? 0} 条待办`
      + (skipped > 0 ? `，${skipped} 条无权处理或不存在，已跳过` : ''))
    selectedRowKeys.value = []
    fetchRecords()
    fetchStats()
    window.dispatchEvent(new Event('app:refresh-bell'))
  } catch (error) {
    message.error(`批量标为已读失败：${describeHttpError(error)}`)
  } finally {
    batchLoading.value = false
    batchAction.value = ''
  }
}

/**
 * 批量标记已解决（只动选中的报警行）：逐条由后端做归属闸；返回里 skipped 是「不存在或无权限」的 id，
 * 不能吞掉——一页里混进一条别家的记录时，其余照常处理，但被跳过几条要当场说清。
 */
const handleBatchResolve = async () => {
  const ids = selectedAlertIds.value
  if (!ids.length) {
    message.warning('请先勾选要处理的报警记录')
    return
  }
  batchLoading.value = true
  batchAction.value = 'resolve'
  try {
    const result = await alertApi.records.batchUpdateStatus(ids, 'resolved')
    const skipped = result?.skipped?.length ?? 0
    message.success(`已标记已解决 ${result?.updated ?? 0} 条报警`
      + (skipped > 0 ? `，${skipped} 条无权处理或不存在，已跳过` : ''))
    selectedRowKeys.value = []
    fetchRecords()
    fetchStats()
  } catch (error) {
    message.error(`批量处理失败：${describeHttpError(error)}`)
  } finally {
    batchLoading.value = false
    batchAction.value = ''
  }
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    filterForm.alertType = undefined
    loadAlertTypes()
    fetchRecords()
    fetchStats()
  }
)

/** 顶栏铃铛跳 `?tab=records&status=unread`：页面已打开时 query 变了也要跟着收窄 */
watch(
  () => props.initialStatus,
  (value) => {
    filterForm.status = value || DEFAULT_STATUS
    pagination.current = 1
    fetchRecords()
  }
)

onMounted(() => {
  loadAlertTypes()
  fetchRecords()
  fetchStats()
})
</script>

<style scoped lang="less">
.alert-record {

  /* 卡片里不再垫灰底：.admin-card 已经是白卡（Spec-Q 那支 var(--admin-surface-subtle) 收进 --admin-table-header-bg） */
  .stats-scope {
    margin: -4px 0 12px;
    font-size: 12px;
    color: var(--admin-text-secondary, #8c8c8c);
  }

  /* 五张统计卡一行摆开，全部可点击当快捷筛选 */
  &__stats {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }

  .stat-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px;
    border: 1px solid var(--admin-border-soft, #e8e8e8);
    border-radius: 10px;
    background: var(--admin-surface, #fff);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;

    &:hover {
      border-color: var(--admin-primary, #1677ff);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
      transform: translateY(-1px);
    }

    &:focus-visible {
      outline: 2px solid var(--admin-primary, #1677ff);
      outline-offset: 2px;
    }

    &.is-active {
      border-color: var(--admin-primary, #1677ff);
      box-shadow: inset 0 0 0 1px var(--admin-primary, #1677ff);
      background: var(--admin-primary-bg, rgba(22, 119, 255, 0.05));
    }

    &__title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      color: var(--admin-text-secondary, #8c8c8c);
    }

    &__icon {
      font-size: 14px;
      color: var(--admin-primary, #1677ff);
    }

    &__value {
      font-size: 26px;
      font-weight: 600;
      line-height: 1.2;
    }

    &--warning {
      .stat-card__icon,
      .stat-card__value {
        color: var(--admin-warning-text, #d48806);
      }
    }

    &--danger {
      .stat-card__icon,
      .stat-card__value {
        color: var(--admin-danger-text, #cf1322);
      }
    }
  }

  /* 筛选条件与搜索/重置必须同一行：用网格把宽度按比例摊开，控件随容器收缩 */
  .filter-form {
    margin-bottom: 12px;

    :deep(.admin-filter-bar__fields) {
      flex: 1 1 auto;
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(88px, 1fr) minmax(88px, 1fr) minmax(104px, 1.1fr) minmax(180px, 1.9fr);
      gap: 8px;
      flex-wrap: nowrap;

      > * {
        width: 100%;
        min-width: 0;
      }

      :deep(.ant-select),
      :deep(.ant-picker) {
        width: 100%;
      }
    }

    :deep(.admin-filter-bar__actions) {
      flex: 0 0 auto;
    }
  }

  &__batch-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 32px;
    margin-bottom: 12px;
  }

  &__batch-hint {
    font-size: 12px;
    color: var(--admin-text-secondary, #8c8c8c);
  }

  &__unreachable {
    color: var(--admin-text-secondary);
    font-size: 12px;
  }
}
</style>
