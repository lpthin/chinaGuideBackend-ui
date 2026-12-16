<template>
  <div class="ai-logs-page">
    <!-- GEN-18 / Q7：轻量只读页——列表 + 时间/模型/状态筛选 + 顶部汇总，不做任何写操作 -->
    <PageTitle description="逐条 AI 外呼记录：哪个模型、花在哪、耗时多久、成没成。顶部三个数随下面的筛选一起变。" />

    <!-- 汇总：与列表吃同一份筛选；读失败摆「—」，不拿 0 冒充结果 -->
    <a-row :gutter="16" class="stat-row">
      <a-col :xs="8" :sm="8">
        <div class="stat-card">
          <a-statistic title="调用数" :value="statsReadable ? stats.totalCalls : '—'" />
        </div>
      </a-col>
      <a-col :xs="8" :sm="8">
        <div class="stat-card">
          <a-statistic
            title="失败率"
            :value="statsReadable ? stats.failureRate : '—'"
            :value-style="statsReadable && failedRateHigh ? { color: 'var(--admin-danger, #cf1322)' } : undefined"
          />
        </div>
      </a-col>
      <a-col :xs="8" :sm="8">
        <div class="stat-card">
          <a-statistic title="平均耗时" :value="statsReadable ? stats.avgDurationMs : '—'" suffix="ms" />
        </div>
      </a-col>
    </a-row>
    <p v-if="statsReadFailed" class="stats-hint">
      上面三格这一发读失败：{{ statsReadFailed }}。因此不摆成 0。
    </p>

    <!-- W-11 质量与交付：候选一次成功率 / 交付率 / 审核拦截率 + 命中最多的规则；读失败摆「—」 -->
    <a-row :gutter="16" class="stat-row">
      <a-col :xs="8">
        <div class="stat-card">
          <a-statistic title="候选一次成功率" :value="quality ? (quality.candidates.successRate ?? '未出过候选') : '—'" />
        </div>
      </a-col>
      <a-col :xs="8">
        <div class="stat-card">
          <a-statistic title="候选交付率" :value="quality ? (quality.briefs.deliveryRate ?? '还没有可交付的需求') : '—'" />
        </div>
      </a-col>
      <a-col :xs="8">
        <div class="stat-card">
          <a-statistic title="发布审核拦截率" :value="quality ? (quality.publishReview.blockRate ?? '未审过页面') : '—'" />
        </div>
      </a-col>
    </a-row>
    <p v-if="qualityReadFailed" class="stats-hint">
      质量度量这一发读失败：{{ qualityReadFailed }}。上面三格因此不摆成 0。
    </p>
    <p v-else-if="quality && quality.publishReview.rules.length" class="quality-rules">
      <b>审核命中最多：</b>
      <span v-for="rule in quality.publishReview.rules.slice(0, 3)" :key="rule.ruleId" class="quality-rule">
        {{ rule.ruleId }} ×{{ rule.hits }}<template v-if="rule.blockingHits">（拦截 {{ rule.blockingHits }}）</template>
      </span>
    </p>

    <FilterBar>
      <a-range-picker
        v-model:value="filterForm.dateRange"
        value-format="YYYY-MM-DD"
        :allow-empty="[true, true]"
        style="width: 240px"
      />
      <a-input
        v-model:value="filterForm.model"
        placeholder="模型名（精确匹配）"
        allow-clear
        style="width: 190px"
      />
      <a-select
        v-model:value="filterForm.status"
        placeholder="全部状态"
        allow-clear
        style="width: 130px"
      >
        <a-select-option value="success">成功</a-select-option>
        <a-select-option value="failed">失败</a-select-option>
      </a-select>
      <template #actions>
        <a-button type="primary" @click="handleSearch"><SearchOutlined /> 查询</a-button>
        <a-button @click="handleReset"><ReloadOutlined /> 重置</a-button>
      </template>
    </FilterBar>

    <DataTable
      row-key="id"
      :columns="columns"
      :data-source="logList"
      :loading="loading"
      :error="readFailed"
      :retry="fetchAll"
      :pagination="pagination"
      :stale-key="contextKey"
      empty-line="当前筛选下没有调用记录"
      @change="handleTableChange"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'createdAt'">
          {{ formatDateTime(record.createdAt) }}
        </template>
        <template v-else-if="column.key === 'purpose'">
          {{ aiCallPurposeLabel(record.purpose) }}
        </template>
        <template v-else-if="column.key === 'success'">
          <a-tag :color="record.success === true ? 'green' : record.success === false ? 'red' : 'default'">
            {{ record.success === true ? '成功' : record.success === false ? '失败' : (record.status || '-') }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'callDurationMs'">
          {{ record.callDurationMs === null || record.callDurationMs === undefined ? '-' : record.callDurationMs + ' ms' }}
        </template>
        <template v-else-if="column.key === 'errorMessage'">
          <a-tooltip :title="record.errorMessage || ''">
            <span class="ellipsis-cell">{{ record.errorMessage || '-' }}</span>
          </a-tooltip>
        </template>
      </template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { adminApi, type AiCallLogQuery, type AiCallLogStats } from '../../api/workspace'
import { qualityMetricsApi, type QualityStats } from '../../api/qualityMetrics'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { aiCallPurposeLabel } from '../../utils/aiCallPurpose'
import PageTitle from '../../components/PageTitle.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'

const loading = ref(false)
const readFailed = ref('')
const logList = ref<any[]>([])
const statsReadFailed = ref('')

const stats = reactive<AiCallLogStats>({
  totalCalls: 0,
  todayCalls: 0,
  successCalls: 0,
  successRate: '0.0%',
  failureRate: '0.0%',
  avgDurationMs: 0
})

const statsReadable = computed(() => statsReadFailed.value === '')
const failedRateHigh = computed(() => parseFloat(stats.failureRate || '0') >= 10)

const filterForm = reactive({
  dateRange: [] as string[],
  model: '',
  status: undefined as string | undefined
})

const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 20,
  total: 0,
  showSizeChanger: true,
  showTotal: (total) => `共 ${total} 条`
})

/** 屏幕上这一组筛选拼成的参数：列表与汇总只从这里取，不许两处各拼一套 */
const buildQuery = (): AiCallLogQuery => {
  const query: AiCallLogQuery = {}
  if (filterForm.model.trim()) {
    query.model = filterForm.model.trim()
  }
  if (filterForm.status) {
    query.status = filterForm.status
  }
  const [start, end] = filterForm.dateRange || []
  if (start) {
    query.startTime = `${start}T00:00:00`
  }
  if (end) {
    // 右端开区间：含「结束那天」的全天，别把 23:59:59 之后写成查不到
    const next = new Date(`${end}T00:00:00`)
    next.setDate(next.getDate() + 1)
    const y = next.getFullYear()
    const m = String(next.getMonth() + 1).padStart(2, '0')
    const d = String(next.getDate()).padStart(2, '0')
    query.endTime = `${y}-${m}-${d}T00:00:00`
  }
  return query
}

const contextKey = computed(() => JSON.stringify({ query: buildQuery(), page: pagination.current ?? 1, size: pagination.pageSize ?? 20 }))

const columns = [
  { title: '调用时间', dataIndex: 'createdAt', key: 'createdAt', width: 170 },
  { title: '模型', dataIndex: 'model', key: 'model', width: 150 },
  { title: '用途', dataIndex: 'purpose', key: 'purpose', width: 160 },
  { title: '状态', dataIndex: 'success', key: 'success', width: 90 },
  { title: '耗时', dataIndex: 'callDurationMs', key: 'callDurationMs', width: 90 },
  { title: 'Token', dataIndex: 'tokenEstimate', key: 'tokenEstimate', width: 90 },
  { title: '客户', dataIndex: 'tenantId', key: 'tenantId', width: 80 },
  { title: '错误信息', dataIndex: 'errorMessage', key: 'errorMessage', width: 240 }
]

const fetchLogs = async () => {
  loading.value = true
  readFailed.value = ''
  try {
    const result = await adminApi.ai.getLogs({
      page: pagination.current ?? 1,
      size: pagination.pageSize ?? 20,
      ...buildQuery()
    }) as any
    logList.value = result.records || []
    pagination.total = result.total || 0
  } catch (error: any) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

const fetchStats = async () => {
  statsReadFailed.value = ''
  try {
    const result = await adminApi.ai.getStats(buildQuery()) as any
    Object.assign(stats, result)
  } catch (error: any) {
    statsReadFailed.value = describeHttpError(error)
  }
}

/** W-11：质量度量是全量流水，不跟下面的筛选走；读失败只影响这三格 */
const quality = ref<QualityStats | null>(null)
const qualityReadFailed = ref('')

const fetchQuality = async () => {
  qualityReadFailed.value = ''
  try {
    quality.value = await qualityMetricsApi.stats()
  } catch (error: any) {
    qualityReadFailed.value = describeHttpError(error)
    quality.value = null
  }
}

const fetchAll = () => Promise.all([fetchLogs(), fetchStats(), fetchQuality()])

const handleSearch = () => {
  pagination.current = 1
  fetchAll()
}

const handleReset = () => {
  filterForm.dateRange = []
  filterForm.model = ''
  filterForm.status = undefined
  pagination.current = 1
  fetchAll()
}

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchLogs()
}

onMounted(fetchAll)
</script>

<style scoped lang="less">
.stat-row {
  margin-bottom: 16px;
}

.stat-card {
  padding: 16px;
  background: var(--admin-bg-container, #fff);
  border-radius: var(--admin-radius, 8px);
  box-shadow: var(--admin-shadow, 0 1px 2px rgba(0, 0, 0, 0.03));
}

.stats-hint {
  margin: 0 0 16px;
  color: var(--admin-text-secondary, #8c8c8c);
  font-size: var(--admin-font-size-caption, 12px);
}

.quality-rules {
  margin: 0 0 16px;
  color: var(--admin-text-secondary, #8c8c8c);
  font-size: var(--admin-font-size-caption, 12px);
}

.quality-rule {
  margin-right: 12px;
}

.ellipsis-cell {
  display: inline-block;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
</style>
