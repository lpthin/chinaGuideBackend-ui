<template>
  <div class="admin-page alert-record">
    <div class="admin-card">
      <div class="admin-sec">报警记录</div>

      <!-- SEC-05：这组数得先说自己是谁的数，否则平台合计会被念成「本客户」 -->
      <p v-if="statsScope" class="stats-scope">
        <template v-if="statsScope === 'platform'">
          这四张卡是所有客户的合计（平台全局视角），不是某一家的数。
        </template>
        <template v-else>
          这四张卡只算当前选中的客户{{ statsScopeTenantId ? `（编号 ${statsScopeTenantId}）` : '' }}。
        </template>
      </p>

      <!-- 统计卡片 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-statistic
            title="事件总数"
            :value="stats.total"
            :value-style="{ color: 'var(--admin-primary)' }"
          >
            <template #prefix><FileTextOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="今日事件"
            :value="stats.todayCount"
            :value-style="{ color: 'var(--admin-warning-text)' }"
          >
            <template #prefix><ClockCircleOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="待处理"
            :value="stats.pendingCount"
            :value-style="{ color: 'var(--admin-danger-text)' }"
          >
            <template #prefix><ExclamationCircleOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="处理中"
            :value="stats.processingCount"
            :value-style="{ color: 'var(--admin-primary)' }"
          >
            <template #prefix><SyncOutlined /></template>
          </a-statistic>
        </a-col>
      </a-row>

      <!-- 严重级别统计 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-statistic
            title="严重"
            :value="stats.criticalCount"
            :value-style="{ color: 'var(--admin-danger-text)' }"
          />
        </a-col>
      </a-row>

      <!-- 筛选区 -->
      <FilterBar class="filter-form">
        <a-form-item label="类别">
          <a-select
            v-model:value="filterForm.kind"
            placeholder="全部类别"
            style="width: 130px"
            allowClear
          >
            <a-select-option value="ALERT">报警</a-select-option>
            <a-select-option value="TODO">待办</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="严重级别">
          <a-select
            v-model:value="filterForm.severity"
            placeholder="请选择严重级别"
            style="width: 150px"
            allowClear
          >
            <a-select-option value="info">提示</a-select-option>
            <a-select-option value="low">低</a-select-option>
            <a-select-option value="medium">中</a-select-option>
            <a-select-option value="warning">警告</a-select-option>
            <a-select-option value="high">高</a-select-option>
            <a-select-option value="critical">严重</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="状态">
          <a-select
            v-model:value="filterForm.status"
            placeholder="请选择状态"
            style="width: 150px"
            allowClear
          >
            <a-select-option value="pending">待处理</a-select-option>
            <a-select-option value="processing">处理中</a-select-option>
            <a-select-option value="resolved">已解决</a-select-option>
            <a-select-option value="ignored">已忽略</a-select-option>
            <a-select-option value="unread">未读</a-select-option>
            <a-select-option value="read">已读</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="类型">
          <a-select
            v-model:value="filterForm.alertType"
            placeholder="请选择类型"
            style="width: 180px"
            allowClear
            showSearch
            option-filter-prop="label"
          >
            <a-select-option v-for="type in alertTypeOptions" :key="type" :value="type">
              {{ type }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="时间范围">
          <a-range-picker
            v-model:value="filterForm.dateRange"
            style="width: 280px"
            value-format="YYYY-MM-DD"
          />
        </a-form-item>
        <template #actions>
          <a-space>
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

      <!-- 批量处理：报警中心积压 145 条时逐条点不现实；租户管理员同样可用，后端按归属闸逐条收口 -->
      <div class="alert-record__batch-bar" style="margin-bottom: 12px">
        <a-space>
          <a-button
            type="primary"
            :disabled="!selectedRowKeys.length || batchLoading"
            :loading="batchLoading"
            @click="handleBatchResolve"
          >
            批量标记已解决
          </a-button>
          <span v-if="selectedRowKeys.length" class="alert-record__batch-hint">
            已选 {{ selectedRowKeys.length }} 条
          </span>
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
          <template v-if="column.key === 'kind'">
            <a-tag :color="record.kind === 'TODO' ? 'blue' : 'red'">
              {{ record.kind === 'TODO' ? '待办' : '报警' }}
            </a-tag>
          </template>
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
 * `kind=ALERT` 是报警、`kind=TODO` 是待办，本页默认两类一起列，可按类别筛。
 * `initialKind` 由报警中心外壳从 `?kind=TODO`（顶栏铃铛跳待办）带进来。
 */
const props = defineProps<{ initialKind?: string }>()

const authStore = useAuthStore()

const loading = ref(false)
const statusUpdateLoading = ref(false)
const batchLoading = ref(false)
const selectedRowKeys = ref<number[]>([])
const detailDrawerVisible = ref(false)
const currentRecord = ref<AlertRecord | null>(null)
const recordList = ref<AlertRecord[]>([])
const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: (string | number)[]) => { selectedRowKeys.value = keys.map(Number) },
  // 批量动作是「标记已解决」（报警词表）；待办行用行内的「标为已读」，不混进这一批
  getCheckboxProps: (record: AlertRecord) => ({ disabled: record.kind === 'TODO' })
}))
const updateStatusValue = ref<string>('')
/** 空态那句成因：只存后端回的那一格，界面不拼第二份 */
const emptyLine = ref('')
/** 后端答的是哪一种空；null = 这一发它没答，界面不许替它猜 */
const emptyReason = ref<EmptyReason>(null)
/** 这一发读失败了（它和「没有行」是两件事，混在一起就是谎报） */
const readFailed = ref('')

const normalizeKind = (value?: string): string | undefined =>
  value === 'ALERT' || value === 'TODO' ? value : undefined

const filterForm = reactive({
  kind: normalizeKind(props.initialKind),
  severity: undefined as string | undefined,
  status: undefined as string | undefined,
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
  { title: '类别', key: 'kind', dataIndex: 'kind', width: 80 },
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

    if (filterForm.kind) {
      params.kind = filterForm.kind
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
  filterForm.kind = undefined
  filterForm.severity = undefined
  filterForm.status = undefined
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
 * 批量标记已解决：逐条由后端做归属闸；返回里 skipped 是「不存在或无权限」的 id，
 * 不能吞掉——一页里混进一条别家的记录时，其余照常处理，但被跳过几条要当场说清。
 */
const handleBatchResolve = async () => {
  if (!selectedRowKeys.value.length) {
    message.warning('请先勾选要处理的报警记录')
    return
  }
  batchLoading.value = true
  try {
    const result = await alertApi.records.batchUpdateStatus(selectedRowKeys.value, 'resolved')
    const skipped = result?.skipped?.length ?? 0
    message.success(`已处理 ${result?.updated ?? 0} 条报警`
      + (skipped > 0 ? `，${skipped} 条无权处理或不存在，已跳过` : ''))
    selectedRowKeys.value = []
    fetchRecords()
    fetchStats()
  } catch (error) {
    message.error(`批量处理失败：${describeHttpError(error)}`)
  } finally {
    batchLoading.value = false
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

/** 顶栏铃铛跳 `?tab=records&kind=TODO`：页面已打开时 query 变了也要跟着收窄 */
watch(
  () => props.initialKind,
  (value) => {
    filterForm.kind = normalizeKind(value)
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
  .filter-form {
    margin-bottom: 16px;
  }

  .stats-scope {
    margin: -4px 0 12px;
    font-size: 12px;
    color: var(--admin-text-secondary, #8c8c8c);
  }

  &__unreachable {
    color: var(--admin-text-secondary);
    font-size: 12px;
  }
}

:deep(.ant-statistic-content) {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
