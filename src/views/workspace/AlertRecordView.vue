<template>
  <div class="alert-record">
    <!-- SEC-05：这组数得先说自己是谁的数，否则平台合计会被念成「本客户」 -->
    <p v-if="statsScope" class="stats-scope">
      <template v-if="statsScope === 'platform'">
        这五张卡是所有客户的合计（平台全局视角），不是某一家的数；点卡片可快速筛选。
      </template>
      <template v-else>
        这五张卡只算当前选中的客户{{ statsScopeTenantId ? `（编号 ${statsScopeTenantId}）` : '' }}；点卡片可快速筛选。
      </template>
    </p>

    <!-- 统计卡：一行五块纯白指标卡，全部可点击当快捷筛选；当前生效的那块描蓝边 -->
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
        <span class="stat-card__icon" aria-hidden="true">
          <component :is="card.icon" />
        </span>
        <span class="stat-card__body">
          <span class="stat-card__title">{{ card.title }}</span>
          <span class="stat-card__value">{{ card.value }}</span>
        </span>
      </button>
    </div>

    <!-- 玻璃工具条：级别 / 状态 / 类型 / 时间四格收进「筛选」Popover，右侧唯一蓝色主按钮是「搜索」；
         玻璃只在这条工具条、弹层与抽屉上，下面的内容卡仍是纯白不透明 -->
    <div class="record-toolbar">
      <div class="record-toolbar__row">
        <UiFilterPopover
          label="筛选"
          title="筛选报警记录"
          :active-count="activeFilterCount"
          :width="320"
          :show-reset="false"
          @apply="handleSearch"
        >
          <div class="filter-field">
            <span class="filter-field__label">严重级别</span>
            <a-select
              v-model:value="filterForm.severity"
              placeholder="严重级别"
              allowClear
              style="width: 100%"
            >
              <a-select-option value="info">提示</a-select-option>
              <a-select-option value="low">低</a-select-option>
              <a-select-option value="medium">中</a-select-option>
              <a-select-option value="warning">警告</a-select-option>
              <a-select-option value="high">高</a-select-option>
              <a-select-option value="critical">严重</a-select-option>
            </a-select>
          </div>
          <div class="filter-field">
            <span class="filter-field__label">状态</span>
            <a-select
              v-model:value="filterForm.status"
              placeholder="状态"
              allowClear
              style="width: 100%"
            >
              <a-select-option value="pending">待处理</a-select-option>
              <a-select-option value="processing">处理中</a-select-option>
              <a-select-option value="resolved">已解决</a-select-option>
              <a-select-option value="ignored">已忽略</a-select-option>
              <a-select-option value="unread">未读</a-select-option>
              <a-select-option value="read">已读</a-select-option>
            </a-select>
          </div>
          <div class="filter-field">
            <span class="filter-field__label">类型</span>
            <a-select
              v-model:value="filterForm.alertType"
              placeholder="类型"
              allowClear
              showSearch
              option-filter-prop="label"
              style="width: 100%"
            >
              <a-select-option v-for="type in alertTypeOptions" :key="type" :value="type">
                {{ type }}
              </a-select-option>
            </a-select>
          </div>
          <div class="filter-field">
            <span class="filter-field__label">触发时间</span>
            <a-range-picker
              v-model:value="filterForm.dateRange"
              :placeholder="['开始日期', '结束日期']"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
          </div>
        </UiFilterPopover>
        <a-button @click="handleReset">
          <template #icon><ReloadOutlined /></template>
          重置
        </a-button>
        <span class="record-toolbar__spacer"></span>
        <a-button type="primary" :loading="loading" :disabled="loading" @click="handleSearch">
          <template #icon><SearchOutlined /></template>
          搜索
        </a-button>
      </div>
    </div>

    <!-- 批量处理：报警行标已解决，待办行标已读；全选包含当前页所有行，两类分别计数。
         选中行之后底部悬浮条上滑出现（Spec v1.1 §17 动效），没选中时不占版面 -->
    <transition name="batch-rise">
      <div v-if="selectedRowKeys.length" class="batch-bar" role="region" aria-label="批量处理">
        <span class="batch-bar__hint">
          已选 {{ selectedRowKeys.length }} 条
          <template v-if="selectedCounts.alert || selectedCounts.todo">
            （报警 {{ selectedCounts.alert }} / 待办 {{ selectedCounts.todo }}）
          </template>
        </span>
        <a-space :size="8">
          <a-button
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
    </transition>

    <!-- 纯白内容卡：紧凑记录表；点任意一行开右侧抽屉看详情与处理记录 -->
    <UiCard class="record-card" padding="none">
      <template #header>
        <div class="record-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">报警记录</h3>
            <p class="panel-sub">
              点击任意一行打开右侧抽屉看详情与处理记录；勾选下方行后可批量处理（表头复选框可全选本页）
            </p>
          </div>
          <span class="record-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <div class="record-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="recordList"
          :pagination="pagination"
          :loading="loading"
          row-key="id"
          :row-selection="rowSelection"
          :custom-row="recordRow"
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
    </UiCard>

    <!-- 右侧玻璃抽屉（480px）：报警 / 待办的完整字段、正文、元数据与处理动作都收在这一层 -->
    <a-drawer
      v-model:open="detailDrawerVisible"
      :title="currentRecord?.kind === 'TODO' ? '待办详情' : '报警详情'"
      placement="right"
      :width="480"
      class="alert-detail-drawer"
      root-class-name="alert-detail-drawer"
    >
      <div v-if="currentRecord" class="record-detail">
        <div class="record-hero">
          <strong class="record-hero__title">{{ currentRecord.title }}</strong>
          <div class="record-hero__tags">
            <a-tag :color="getSeverityColor(currentRecord.severity)">
              {{ getSeverityName(currentRecord.severity) }}
            </a-tag>
            <a-tag :color="getStatusColor(currentRecord.status)">
              {{ getStatusName(currentRecord.status) }}
            </a-tag>
          </div>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">详情</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>归属</dt>
              <dd>{{ currentRecord.tenantLabel || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>类别</dt>
              <dd>{{ currentRecord.kind === 'TODO' ? '待办' : '报警' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>类型</dt>
              <dd>{{ currentRecord.alertType || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>规则ID</dt>
              <dd>{{ currentRecord.ruleId || '-' }}</dd>
            </div>
            <div v-if="currentRecord.kind === 'TODO'" class="detail-list__row">
              <dt>站点</dt>
              <dd>{{ currentRecord.siteId ?? '不绑站点' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>请求路径</dt>
              <dd>{{ currentRecord.requestPath || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>Trace ID</dt>
              <dd>
                <a-typography-text v-if="currentRecord.traceId" copyable>
                  {{ currentRecord.traceId }}
                </a-typography-text>
                <span v-else>-</span>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>用户ID</dt>
              <dd>{{ currentRecord.userId || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>触发时间</dt>
              <dd>{{ formatDateTime(currentRecord.triggeredAt) }}</dd>
            </div>
            <div v-if="currentRecord.kind === 'TODO'" class="detail-list__row">
              <dt>已读时间</dt>
              <dd>{{ formatDateTime(currentRecord.readAt) }}</dd>
            </div>
            <div v-if="currentRecord.kind !== 'TODO'" class="detail-list__row">
              <dt>解决时间</dt>
              <dd>{{ formatDateTime(currentRecord.resolvedAt) }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>创建时间</dt>
              <dd>{{ formatDateTime(currentRecord.createdAt) }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>ID</dt>
              <dd>{{ currentRecord.id }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">{{ currentRecord.kind === 'TODO' ? '待办内容' : '报警内容' }}</h4>
          <div class="detail-block">{{ currentRecord.content }}</div>
        </section>

        <section v-if="currentRecord.metadata" class="detail-section">
          <h4 class="detail-section__title">元数据</h4>
          <div class="detail-block">{{ formatMetadata(currentRecord.metadata) }}</div>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">处理</h4>
          <div class="detail-actions">
            <template v-if="currentRecord.kind === 'TODO'">
              <a-select
                v-model:value="updateStatusValue"
                placeholder="更新状态"
                style="width: 150px"
              >
                <a-select-option value="unread">未读</a-select-option>
                <a-select-option value="read">已读</a-select-option>
              </a-select>
              <a-button :loading="statusUpdateLoading" :disabled="statusUpdateLoading" @click="handleStatusUpdate">
                确认更新
              </a-button>
              <a-button v-if="detailTarget" @click="goSolve">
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
              <a-button :loading="statusUpdateLoading" :disabled="statusUpdateLoading" @click="handleStatusUpdate">
                确认更新
              </a-button>
            </template>
          </div>
        </section>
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
import { UiCard, UiFilterPopover } from '../../components/ui'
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

/** 筛选 Popover 的角标：级别 / 状态 / 类型 / 时间四格里有几格正在生效（纯展示） */
const activeFilterCount = computed(() => {
  let count = 0
  if (filterForm.severity) count += 1
  if (filterForm.status && filterForm.status !== DEFAULT_STATUS) count += 1
  if (filterForm.alertType) count += 1
  if (filterForm.dateRange && filterForm.dateRange.length === 2) count += 1
  return count
})

// 紧凑记录表（Spec v1.1 §17 报警记录）：时间 / 归属 / 标题（一行省略）/ 类型 / 级别 / 状态 / 操作；
// 完整字段（请求路径、Trace、元数据、正文）都在右侧抽屉里看，不再摊在表里
const columns = [
  { title: '触发时间', dataIndex: 'triggeredAt', key: 'triggeredAt', width: 170, customRender: ({ text }: { text: string }) => formatDateTime(text) },
  {
    title: '归属',
    dataIndex: 'tenantLabel',
    key: 'tenantLabel',
    width: 130,
    customRender: ({ text }: { text: string }) => text || '-'
  },
  { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true, width: 260 },
  { title: '类型', dataIndex: 'alertType', key: 'alertType', width: 130, customRender: ({ text }: { text: string }) => text || '-' },
  { title: '严重级别', key: 'severity', dataIndex: 'severity', width: 92 },
  { title: '状态', key: 'status', dataIndex: 'status', width: 88 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 }
]

/** 点整行开右侧详情抽屉；行内按钮 / 下拉 / 勾选框不算点行（它们各有各的动作） */
const recordRow = (record: AlertRecord) => ({
  class: `alert-record-row${record.kind === 'TODO' && record.status === 'read' ? ' is-read' : ''}`,
  onClick: (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('button, a, input, label, .ant-tag, .ant-checkbox-wrapper, .ant-table-selection-column')) return
    viewDetail(record)
  }
})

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
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  /* SEC-05 的口径说明：一行 12.5px 次级字，不占版面也不抢读数 */
  .stats-scope {
    margin: 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-3);
  }

  /* 五张统计卡一行摆开：纯白、1px hairline、card 投影（内容层不模糊），全部可点击当快捷筛选 */
  &__stats {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--ui-gap);
  }

  .stat-card {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 11px 13px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    background: var(--ui-surface);
    box-shadow: var(--ui-shadow-card);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      box-shadow var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease,
      transform var(--ui-dur-popover) var(--ui-ease-spring);

    &:hover {
      box-shadow: var(--ui-shadow-card-hover);
      transform: translateY(-1px);
    }

    &:active {
      transform: translateY(0) scale(0.995);
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(--ui-shadow-card), var(--ui-shadow-focus);
    }

    &.is-active {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-card), var(--ui-shadow-focus);
    }

    &__icon {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: var(--ui-radius-field);
      background: var(--ui-accent-soft);
      color: var(--ui-accent-text);
      font-size: 15px;
      line-height: 1;
    }

    &__body {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    &__title {
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      color: var(--ui-label-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__value {
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      font-variant-numeric: tabular-nums;
      color: var(--ui-label);
    }

    &--warning {
      .stat-card__icon {
        background: var(--ui-fill);
        color: var(--ui-orange-text);
      }

      .stat-card__value {
        color: var(--ui-orange-text);
      }
    }

    &--danger {
      .stat-card__icon {
        background: var(--ui-fill);
        color: var(--ui-danger-text);
      }

      .stat-card__value {
        color: var(--ui-danger-text);
      }
    }
  }

  /* 玻璃工具条：全页只此一条玻璃（外加弹层 / 抽屉 / 底部批量悬浮条），内容卡仍是纯白不透明 */
  .record-toolbar {
    position: sticky;
    top: 0;
    z-index: 5;
    padding: 7px 10px;
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-card);
    background: var(--ui-glass-nav-bg);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    box-shadow: var(--ui-shadow-control);

    &__row {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: calc(var(--ui-control-height-md) + 2px);
    }

    &__spacer {
      flex: 1 1 auto;
    }
  }

  .filter-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;

    &__label {
      font-size: var(--ui-font-micro);
      color: var(--ui-label-3);
      letter-spacing: 0.01em;
    }
  }

  /* 底部悬浮批量条：选中行之后才上滑出现（没选中时连占位都没有） */
  .batch-bar {
    position: fixed;
    left: 50%;
    bottom: 20px;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: calc(100vw - 48px);
    padding: 10px 14px 10px 18px;
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-sheet);
    background: var(--ui-glass-sheet-bg);
    -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
    backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
    box-shadow: var(--ui-shadow-overlay);
    transform: translateX(-50%);

    &__hint {
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      color: var(--ui-label-2);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  }

  .batch-rise-enter-active,
  .batch-rise-leave-active {
    transition:
      transform var(--ui-dur-sheet) var(--ui-ease-spring),
      opacity var(--ui-dur-fast) ease;
  }

  .batch-rise-enter-from,
  .batch-rise-leave-to {
    transform: translate(-50%, 18px);
    opacity: 0;
  }

  /* 纯白内容卡：报警记录表 */
  .record-card {
    min-width: 0;
    overflow: hidden;
  }

  .record-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .panel-title-group {
    display: flex;
    flex-direction: column;
    gap: 3px;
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
    color: var(--ui-label-3);
  }

  .record-card__count {
    flex: none;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
    font-variant-numeric: tabular-nums;
  }

  .record-table-wrap {
    min-width: 0;

    /* 紧凑行：36px 行高口径，12px 左右内边距；表头底色沿用全站那支浅灰（与 --ui-surface-subtle 同值） */
    :deep(.ant-table-tbody > tr > td) {
      padding: 9px 12px;
      font-size: var(--ui-font-body);
      line-height: var(--ui-font-body-line);
      color: var(--ui-label);
      transition: color var(--ui-dur-fast) ease, background var(--ui-dur-fast) ease;
    }

    :deep(.ant-table-thead > tr > th) {
      padding: 9px 12px;
      font-size: var(--ui-font-caption);
      border-bottom: 1px solid var(--ui-hairline);
    }

    /* 整行可点：点一下就在右侧抽屉里看详情与处理记录 */
    :deep(.ant-table-tbody > tr.alert-record-row) {
      cursor: pointer;
    }

    /* 已读的待办行淡一档：状态一变，字色跟着淡变 */
    :deep(.ant-table-tbody > tr.is-read > td) {
      color: var(--ui-label-2);
    }

    :deep(.ant-pagination) {
      padding: 0 12px;
    }
  }

  &__unreachable {
    display: inline-block;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  /* 抽屉里的正文（插槽内容仍带本组件作用域，材质另见下方全局块） */
  .record-detail {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .record-hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    background: var(--ui-surface);
    box-shadow: var(--ui-shadow-card);

    &__title {
      font-size: var(--ui-font-section-title);
      font-weight: 600;
      line-height: 1.35;
      color: var(--ui-label);
      word-break: break-word;
    }

    &__tags {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
  }

  .detail-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;

    &__title {
      margin: 0;
      font-size: var(--ui-font-micro);
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--ui-label-3);
    }
  }

  .detail-list {
    display: flex;
    flex-direction: column;
    margin: 0;

    &__row {
      display: grid;
      grid-template-columns: 78px minmax(0, 1fr);
      gap: 10px;
      padding: 7px 0;
      border-bottom: 1px solid var(--ui-hairline);
      font-size: var(--ui-font-body);
      line-height: var(--ui-font-body-line);

      &:last-child {
        border-bottom: 0;
      }

      dt {
        color: var(--ui-label-3);
      }

      dd {
        margin: 0;
        color: var(--ui-label);
        word-break: break-all;
      }
    }
  }

  .detail-block {
    max-height: 220px;
    overflow: auto;
    padding: 10px 12px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
    background: var(--ui-fill-hover);
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    white-space: pre-wrap;
    word-break: break-all;
  }

  .detail-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
}

@media (max-width: 1180px) {
  .alert-record__stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .alert-record__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 系统要求减少透明度时，工具条与批量条退回纯色（内容本来就不透明，这里只补两处玻璃） */
@media (prefers-reduced-transparency: reduce) {
  .alert-record {
    .record-toolbar,
    .batch-bar {
      background: var(--ui-surface);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .alert-record {
    .stat-card,
    .batch-rise-enter-active,
    .batch-rise-leave-active {
      transition: none;
    }

    .batch-rise-enter-from,
    .batch-rise-leave-to {
      transform: translate(-50%, 0);
    }
  }
}
</style>

<style lang="less">
/* 详情抽屉：antd 抽屉挂在 body 下，本页的 scoped 作用域够不着它的内层，这里按本页独有的类名收口。
   材质走 --ui-glass-sheet-* 那一套「中等玻璃」，与 UiDrawer 同一口径——玻璃只用在抽屉这一层，
   抽屉里的详情列表仍压在纯白（--ui-surface）的卡面上。 */
.alert-detail-drawer {
  .ant-drawer-content {
    background: var(--ui-glass-sheet-bg);
    border-left: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-sheet) 0 0 var(--ui-radius-sheet);
    box-shadow: var(--ui-shadow-overlay);
    -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
    backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  }

  .ant-drawer-mask {
    background: var(--ui-backdrop);
  }

  .ant-drawer-header {
    padding: 14px 18px;
    border-bottom: 1px solid var(--ui-hairline);
    background: transparent;
  }

  .ant-drawer-title {
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    color: var(--ui-label);
  }

  .ant-drawer-body {
    padding: 16px 18px 20px;
  }

  .ant-drawer-close {
    border-radius: var(--ui-radius-btn);
    color: var(--ui-label-2);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .alert-detail-drawer .ant-drawer-content {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
