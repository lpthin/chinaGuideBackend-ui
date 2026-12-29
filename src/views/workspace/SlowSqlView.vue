<template>
  <div class="admin-page slow-sql-page">
    <PageTitle />

    <div class="admin-card">
      <a-row :gutter="16">
        <a-col :xs="12" :md="6">
          <a-statistic
            title="近 24 小时慢 SQL 次数"
            :value="stats.totalOccurrences"
            :value-style="{ color: 'var(--admin-primary)' }"
          >
            <template #prefix><ThunderboltOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-statistic
            title="近 24 小时最大耗时"
            :value="stats.maxElapsedMs"
            suffix="ms"
            :value-style="{ color: 'var(--admin-danger-text)' }"
          >
            <template #prefix><ClockCircleOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-statistic
            title="待处理记录"
            :value="stats.openCount"
            :value-style="{ color: 'var(--admin-warning-text)' }"
          >
            <template #prefix><ExclamationCircleOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-statistic title="当前阈值" :value="stats.thresholdMs" suffix="ms">
            <template #prefix><DatabaseOutlined /></template>
          </a-statistic>
        </a-col>
      </a-row>
      <p class="slow-sql-page__hint">
        {{ traceHint }}
      </p>
    </div>

    <div class="admin-card">
      <FilterBar>
        <a-select
          v-model:value="filters.status"
          style="width: 140px"
          placeholder="处理状态"
          allow-clear
          :options="statusOptions"
          @change="handleSearch"
        />
        <a-input
          v-model:value="filters.mapperId"
          style="width: 220px"
          placeholder="Mapper 关键字"
          allow-clear
          @press-enter="handleSearch"
        />
        <a-input
          v-model:value="filters.traceId"
          style="width: 240px"
          placeholder="trace_id（精确）"
          allow-clear
          @press-enter="handleSearch"
        />
        <a-input
          v-model:value="filters.keyword"
          style="width: 220px"
          placeholder="SQL / 接口关键字"
          allow-clear
          @press-enter="handleSearch"
        />
        <a-range-picker
          v-model:value="filters.dateRange"
          value-format="YYYY-MM-DD"
          style="width: 250px"
        />
        <template #actions>
          <a-button type="primary" :loading="loading" @click="handleSearch">
            <template #icon><SearchOutlined /></template>
            查询
          </a-button>
          <a-button @click="handleReset">
            <template #icon><ReloadOutlined /></template>
            重置
          </a-button>
        </template>
      </FilterBar>

      <div class="slow-sql-page__batch">
        <a-space>
          <a-button
            :disabled="!selectedRowKeys.length || batchLoading"
            :loading="batchLoading"
            @click="handleBatch('acked')"
          >
            批量确认
          </a-button>
          <a-button
            :disabled="!selectedRowKeys.length || batchLoading"
            :loading="batchLoading"
            @click="handleBatch('ignored')"
          >
            批量忽略
          </a-button>
          <span v-if="selectedRowKeys.length" class="slow-sql-page__batch-hint">
            已选 {{ selectedRowKeys.length }} 条
          </span>
        </a-space>
      </div>

      <DataTable
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :error="readFailed"
        :retry="load"
        :pagination="pagination"
        :row-selection="rowSelection"
        row-key="id"
        empty-line="当前筛选下还没有慢 SQL 记录；检查慢 SQL 开关与阈值是否已开启。"
        @change="handleTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'mapper'">
            <a-tooltip :title="record.mapperId">
              <span class="slow-sql-page__mapper">{{ shortMapper(record.mapperId) }}</span>
            </a-tooltip>
          </template>
          <template v-else-if="column.key === 'sql'">
            <span class="slow-sql-page__sql">{{ record.sqlText || '（未取到 SQL 文本）' }}</span>
          </template>
          <template v-else-if="column.key === 'elapsed'">
            <b :class="elapsedClass(record.elapsedMs)">{{ record.elapsedMs }} ms</b>
            <span v-if="record.occurrences > 1" class="slow-sql-page__times">×{{ record.occurrences }}</span>
          </template>
          <template v-else-if="column.key === 'traceId'">
            <a-typography-text v-if="record.traceId" copyable>{{ record.traceId }}</a-typography-text>
            <span v-else>-</span>
          </template>
          <template v-else-if="column.key === 'request'">
            <span v-if="record.requestUri">{{ record.httpMethod }} {{ record.requestUri }}</span>
            <span v-else>-</span>
          </template>
          <template v-else-if="column.key === 'lastSeenAt'">
            {{ formatDateTime(record.lastSeenAt) }}
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ statusText(record.status) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-space>
              <a-button size="small" type="link" @click="openDetail(record)">详情</a-button>
              <a-button
                v-if="record.status !== 'acked'"
                size="small"
                @click="changeStatus(record, 'acked')"
              >
                确认
              </a-button>
              <a-button
                v-if="record.status !== 'ignored'"
                size="small"
                @click="changeStatus(record, 'ignored')"
              >
                忽略
              </a-button>
            </a-space>
          </template>
        </template>
      </DataTable>
    </div>

    <a-modal
      v-model:open="detailOpen"
      title="慢 SQL 详情"
      width="820px"
      :footer="null"
    >
      <div v-if="activeRecord" class="slow-sql-detail">
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item label="Mapper" :span="2">{{ activeRecord.mapperId }}</a-descriptions-item>
          <a-descriptions-item label="最大耗时">{{ activeRecord.elapsedMs }} ms</a-descriptions-item>
          <a-descriptions-item label="发生次数">{{ activeRecord.occurrences }}</a-descriptions-item>
          <a-descriptions-item label="首次发生">{{ formatDateTime(activeRecord.firstSeenAt) }}</a-descriptions-item>
          <a-descriptions-item label="最近发生">{{ formatDateTime(activeRecord.lastSeenAt) }}</a-descriptions-item>
          <a-descriptions-item label="请求接口" :span="2">
            <span v-if="activeRecord.requestUri">{{ activeRecord.httpMethod }} {{ activeRecord.requestUri }}</span>
            <span v-else>-</span>
          </a-descriptions-item>
          <a-descriptions-item label="trace_id" :span="2">
            <a-typography-text v-if="activeRecord.traceId" copyable>{{ activeRecord.traceId }}</a-typography-text>
            <span v-else>-</span>
          </a-descriptions-item>
          <a-descriptions-item label="用户 / 租户">
            {{ activeRecord.userId ?? '-' }} / {{ activeRecord.tenantId ?? '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="处理状态">
            <a-tag :color="statusColor(activeRecord.status)">{{ statusText(activeRecord.status) }}</a-tag>
          </a-descriptions-item>
        </a-descriptions>

        <div class="slow-sql-detail__block">
          <div class="slow-sql-detail__label">SQL（占位符形式，不含参数值）</div>
          <pre class="slow-sql-detail__sql">{{ activeRecord.sqlText || '（未取到 SQL 文本）' }}</pre>
        </div>

        <div class="slow-sql-detail__block">
          <div class="slow-sql-detail__label">处理备注</div>
          <a-textarea
            v-model:value="detailNote"
            :rows="2"
            :maxlength="500"
            show-count
            placeholder="例如：缺少组合索引 / 待分批查询 / 已知可接受"
          />
        </div>

        <div class="slow-sql-detail__actions">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-button v-if="activeRecord.status !== 'acked'" @click="updateFromDetail('acked')">
            标记已确认
          </a-button>
          <a-button v-if="activeRecord.status !== 'ignored'" @click="updateFromDetail('ignored')">
            忽略
          </a-button>
          <a-button v-if="activeRecord.status !== 'open'" type="primary" @click="updateFromDetail('open')">
            重新打开
          </a-button>
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  ClockCircleOutlined,
  DatabaseOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  ThunderboltOutlined
} from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { describeHttpError } from '../../api/http'
import { slowSqlApi, type SlowSqlRecord, type SlowSqlStats } from '../../api/slowSql'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import PageTitle from '../../components/PageTitle.vue'
import { formatDateTime } from '../../utils/format'

const loading = ref(false)
const batchLoading = ref(false)
const readFailed = ref('')
const records = ref<SlowSqlRecord[]>([])
const total = ref(0)
const selectedRowKeys = ref<number[]>([])
const detailOpen = ref(false)
const activeRecord = ref<SlowSqlRecord | null>(null)
const detailNote = ref('')

const stats = reactive<SlowSqlStats>({
  windowHours: 24,
  totalRecords: 0,
  totalOccurrences: 0,
  maxElapsedMs: 0,
  avgElapsedMs: 0,
  openCount: 0,
  ackedCount: 0,
  ignoredCount: 0,
  thresholdMs: 300,
  topMappers: []
})

const filters = reactive({
  status: undefined as string | undefined,
  mapperId: '',
  traceId: '',
  keyword: '',
  dateRange: [] as string[]
})

const pageState = reactive({ current: 1, pageSize: 20 })

const statusOptions = [
  { value: 'open', label: '待处理' },
  { value: 'acked', label: '已确认' },
  { value: 'ignored', label: '已忽略' }
]

const columns = [
  { title: '最近发生', key: 'lastSeenAt', width: 170 },
  { title: 'Mapper', key: 'mapper', width: 190, ellipsis: true },
  { title: 'SQL', key: 'sql', ellipsis: true },
  { title: '耗时', key: 'elapsed', width: 130 },
  { title: 'trace_id', key: 'traceId', width: 190 },
  { title: '请求接口', key: 'request', width: 200, ellipsis: true },
  { title: '状态', key: 'status', width: 90 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 190 }
]

const pagination = computed<TablePaginationConfig>(() => ({
  current: pageState.current,
  pageSize: pageState.pageSize,
  total: total.value,
  showSizeChanger: true,
  showTotal: (count: number) => `共 ${count} 条`
}))

const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: (string | number)[]) => {
    selectedRowKeys.value = keys.map(Number)
  }
}))

const traceHint = computed(
  () => `慢 SQL 由后端「超过 ${stats.thresholdMs}ms」的 Mapper 执行聚合落库（每 5 秒一批），`
    + '同一指纹 10 分钟内只通知一次超级管理员。拿一条记录的 trace_id 去后端日志里按 trace_id 检索，'
    + '能串起这次请求的入口、慢 SQL 与返回状态，再据此决定加索引、拆 SQL 或调整分页。'
)

function shortMapper(mapperId: string): string {
  if (!mapperId) return 'unknown'
  const parts = mapperId.split('.')
  const simple = parts.length >= 2 ? parts.slice(-2).join('.') : mapperId
  return simple.replace('Mapper.', '.')
}

function statusText(status: string): string {
  if (status === 'open') return '待处理'
  if (status === 'acked') return '已确认'
  if (status === 'ignored') return '已忽略'
  return status
}

function statusColor(status: string): string {
  if (status === 'open') return 'red'
  if (status === 'acked') return 'green'
  if (status === 'ignored') return 'default'
  return 'blue'
}

function elapsedClass(elapsedMs: number): string {
  return elapsedMs >= 1000 ? 'slow-sql-page__elapsed--danger' : 'slow-sql-page__elapsed--warn'
}

function buildQuery() {
  const range = filters.dateRange || []
  return {
    page: pageState.current,
    size: pageState.pageSize,
    status: filters.status || undefined,
    mapperId: filters.mapperId || undefined,
    traceId: filters.traceId || undefined,
    keyword: filters.keyword || undefined,
    startDate: range[0] || undefined,
    endDate: range[1] || undefined
  }
}

async function load() {
  loading.value = true
  readFailed.value = ''
  try {
    const result = await slowSqlApi.list(buildQuery())
    records.value = result.records || []
    total.value = result.total || 0
  } catch (err) {
    records.value = []
    total.value = 0
    readFailed.value = describeHttpError(err)
  } finally {
    loading.value = false
  }
}

async function loadStats() {
  try {
    const result = await slowSqlApi.stats()
    if (result) Object.assign(stats, result)
  } catch {
    // 统计读失败不覆盖列表，下一次刷新会自动重取
  }
}

function refreshAll() {
  void load()
  void loadStats()
}

function handleSearch() {
  pageState.current = 1
  refreshAll()
}

function handleReset() {
  filters.status = undefined
  filters.mapperId = ''
  filters.traceId = ''
  filters.keyword = ''
  filters.dateRange = []
  handleSearch()
}

function handleTableChange(pag: TablePaginationConfig) {
  pageState.current = pag.current || 1
  pageState.pageSize = pag.pageSize || 20
  selectedRowKeys.value = []
  void load()
}

async function changeStatus(record: SlowSqlRecord, status: string) {
  try {
    await slowSqlApi.updateStatus(record.id, status)
    message.success(`已标记为${statusText(status)}`)
    refreshAll()
  } catch (err) {
    message.error(`操作失败：${describeHttpError(err)}`)
  }
}

async function handleBatch(status: string) {
  if (!selectedRowKeys.value.length) return
  batchLoading.value = true
  try {
    const changed = await slowSqlApi.batchStatus(selectedRowKeys.value, status)
    message.success(`已更新 ${typeof changed === 'number' ? changed : selectedRowKeys.value.length} 条为${statusText(status)}`)
    selectedRowKeys.value = []
    refreshAll()
  } catch (err) {
    message.error(`批量操作失败：${describeHttpError(err)}`)
  } finally {
    batchLoading.value = false
  }
}

function openDetail(record: SlowSqlRecord) {
  activeRecord.value = record
  detailNote.value = record.note || ''
  detailOpen.value = true
}

async function updateFromDetail(status: string) {
  if (!activeRecord.value) return
  try {
    const updated = await slowSqlApi.updateStatus(activeRecord.value.id, status, detailNote.value)
    if (updated) activeRecord.value = updated
    message.success(`已标记为${statusText(status)}`)
    refreshAll()
  } catch (err) {
    message.error(`操作失败：${describeHttpError(err)}`)
  }
}

onMounted(() => {
  refreshAll()
})
</script>

<style scoped lang="less">
.slow-sql-page {
  &__hint {
    margin: 12px 0 0;
    color: var(--admin-text-secondary, #6b7280);
    font-size: 13px;
    line-height: 1.6;
  }

  &__batch {
    margin-bottom: 12px;
  }

  &__batch-hint {
    color: var(--admin-text-secondary, #6b7280);
    font-size: 13px;
  }

  &__mapper {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
  }

  &__sql {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
  }

  &__times {
    margin-left: 6px;
    color: var(--admin-text-secondary, #6b7280);
    font-size: 12px;
  }

  &__elapsed--danger {
    color: var(--admin-danger-text, #cf1322);
  }

  &__elapsed--warn {
    color: var(--admin-warning-text, #d48806);
  }
}

.slow-sql-detail {
  &__block {
    margin-top: 16px;
  }

  &__label {
    margin-bottom: 6px;
    font-weight: 600;
  }

  &__sql {
    margin: 0;
    padding: 12px;
    max-height: 260px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--admin-fill-secondary, #f5f5f5);
    border-radius: 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.6;
  }

  &__actions {
    margin-top: 20px;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}
</style>
