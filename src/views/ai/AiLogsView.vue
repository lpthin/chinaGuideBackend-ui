<template>
  <div class="ai-logs-page">
    <!-- GEN-18 / Q7：轻量只读页——列表 + 时间/模型/状态筛选 + 顶部汇总，不做任何写操作 -->
    <!-- 「这一页看什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <!-- 汇总：与列表吃同一份筛选；读失败摆「—」，不拿 0 冒充结果。
         六格纯白指标卡（不透明、不做毛玻璃）——上面三格是调用汇总，下面三格是 W-11 质量度量。 -->
    <div class="metric-grid">
      <div class="metric-card">
        <a-statistic title="调用数" :value="statsReadable ? stats.totalCalls : '—'" />
      </div>
      <div class="metric-card">
        <a-statistic
          title="失败率"
          :value="statsReadable ? stats.failureRate : '—'"
          :value-style="statsReadable && failedRateHigh ? { color: 'var(--ui-danger-text)' } : undefined"
        />
      </div>
      <div class="metric-card">
        <a-statistic title="平均耗时" :value="statsReadable ? stats.avgDurationMs : '—'" suffix="ms" />
      </div>
    </div>
    <p v-if="statsReadFailed" class="stats-hint">
      上面三格这一发读失败：{{ statsReadFailed }}。因此不摆成 0。
    </p>

    <!-- W-11 质量与交付：候选一次成功率 / 交付率 / 审核拦截率 + 命中最多的规则；读失败摆「—」 -->
    <div class="metric-grid">
      <div class="metric-card">
        <a-statistic title="候选一次成功率" :value="quality ? (quality.candidates.successRate ?? '未出过候选') : '—'" />
      </div>
      <div class="metric-card">
        <a-statistic title="候选交付率" :value="quality ? (quality.briefs.deliveryRate ?? '还没有可交付的需求') : '—'" />
      </div>
      <div class="metric-card">
        <a-statistic title="发布审核拦截率" :value="quality ? (quality.publishReview.blockRate ?? '未审过页面') : '—'" />
      </div>
    </div>
    <p v-if="qualityReadFailed" class="stats-hint">
      质量度量这一发读失败：{{ qualityReadFailed }}。上面三格因此不摆成 0。
    </p>
    <p v-else-if="quality && quality.publishReview.rules.length" class="quality-rules">
      <b>审核命中最多：</b>
      <span v-for="rule in quality.publishReview.rules.slice(0, 3)" :key="rule.ruleId" class="quality-rule">
        {{ rule.ruleId }} ×{{ rule.hits }}<template v-if="rule.blockingHits">（拦截 {{ rule.blockingHits }}）</template>
      </span>
    </p>

    <!-- 玻璃工具条：时间 / 模型 / 状态三格就在工具条上，右侧唯一蓝色主按钮是「查询」；
         其余次要动作（刷新）收进「更多」弹层。玻璃只在这条工具条与弹层上，内容卡仍是纯白。 -->
    <div class="logs-toolbar">
      <div class="logs-toolbar__row">
        <a-range-picker
          v-model:value="filterForm.dateRange"
          value-format="YYYY-MM-DD"
          :allow-empty="[true, true]"
          class="logs-range"
          style="width: 240px"
        />
        <a-input
          v-model:value="filterForm.model"
          placeholder="模型名（精确匹配）"
          allow-clear
          class="logs-model"
          style="width: 190px"
        />
        <a-select
          v-model:value="filterForm.status"
          placeholder="全部状态"
          allow-clear
          class="logs-status"
          style="width: 130px"
        >
          <a-select-option value="success">成功</a-select-option>
          <a-select-option value="failed">失败</a-select-option>
        </a-select>

        <span class="logs-toolbar__spacer"></span>

        <a-button type="primary" @click="handleSearch"><SearchOutlined /> 查询</a-button>
        <a-button @click="handleReset"><ReloadOutlined /> 重置</a-button>

        <UiPopover v-model:open="moreOpen" placement="bottom-end" :width="220">
          <template #trigger>
            <button type="button" class="glass-control" aria-label="更多操作" :aria-expanded="moreOpen">
              <EllipsisOutlined />
              <span>更多</span>
            </button>
          </template>
          <div class="more-menu" role="menu">
            <button type="button" class="more-menu__item" @click="refreshFromMenu">刷新列表</button>
          </div>
        </UiPopover>
      </div>
    </div>

    <!-- 纯白日志卡：列压到关键几列；点任意一行在右侧抽屉里看请求参数、响应摘要与完整错误 -->
    <UiCard class="logs-card" padding="none">
      <template #header>
        <div class="logs-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">调用记录</h3>
            <p class="panel-sub">点击任意一行打开右侧抽屉，看请求参数、响应摘要与完整错误。</p>
          </div>
          <span class="logs-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <!-- 筛选变了换一次 key，整块淡入重放（只做视觉，不动任何请求口径） -->
      <div :key="tableFadeKey" class="logs-table-wrap">
        <DataTable
          row-key="id"
          :columns="columns"
          :data-source="logList"
          :loading="loading"
          :error="readFailed"
          :retry="fetchAll"
          :pagination="pagination"
          :stale-key="contextKey"
          :custom-row="logRow"
          :scroll="{ x: 'max-content' }"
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
    </UiCard>

    <!-- 480px 右侧玻璃抽屉：完整错误、响应摘要、请求参数都在这里看；长内容在抽屉内滚动 -->
    <UiDrawer
      v-model:open="detailOpen"
      :width="480"
      title="调用详情"
      :subtitle="activeLog ? formatDateTime(activeLog.createdAt) : ''"
    >
      <div v-if="activeLog" class="log-detail">
        <div class="log-hero">
          <div class="log-hero__main">
            <strong class="log-hero__model">{{ activeLog.model || '—' }}</strong>
            <span class="log-hero__meta">{{ aiCallPurposeLabel(activeLog.purpose) || '—' }}</span>
          </div>
          <a-tag :color="logStatusColor(activeLog)">{{ logStatusText(activeLog) }}</a-tag>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">请求参数</h4>
          <dl class="detail-list">
            <div class="detail-list__row"><dt>租户</dt><dd>{{ logText(activeLog.tenantId) }}</dd></div>
            <div class="detail-list__row"><dt>站点</dt><dd>{{ logText(activeLog.siteId) }}</dd></div>
            <div class="detail-list__row"><dt>模型</dt><dd>{{ logText(activeLog.model) }}</dd></div>
            <div class="detail-list__row"><dt>供应方</dt><dd>{{ logText(activeLog.provider) }}</dd></div>
            <div class="detail-list__row"><dt>场景</dt><dd>{{ logText(aiCallPurposeLabel(activeLog.purpose)) }}</dd></div>
            <div class="detail-list__row"><dt>用途代码</dt><dd>{{ logText(activeLog.purpose) }}</dd></div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">调用结果</h4>
          <dl class="detail-list">
            <div class="detail-list__row"><dt>状态</dt><dd>{{ logStatusText(activeLog) }}</dd></div>
            <div class="detail-list__row"><dt>耗时</dt><dd>{{ logDurationText(activeLog.callDurationMs) }}</dd></div>
            <div class="detail-list__row"><dt>Token 估算</dt><dd>{{ logText(activeLog.tokenEstimate) }}</dd></div>
            <div class="detail-list__row"><dt>成本估算</dt><dd>{{ logText(activeLog.costEstimate) }}</dd></div>
            <div class="detail-list__row"><dt>记录编号</dt><dd>{{ logText(activeLog.id) }}</dd></div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">响应摘要</h4>
          <p v-if="activeLog.outputSummary" class="detail-block">{{ activeLog.outputSummary }}</p>
          <p v-else class="detail-empty">这条记录没有回写响应摘要。</p>
          <p v-if="activeLog.inputHash" class="detail-caption">
            输入指纹：<code class="detail-code">{{ activeLog.inputHash }}</code>
          </p>
          <p class="detail-caption">日志表只落输入指纹与响应摘要，完整 prompt / response 不在这张表里。</p>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">错误信息</h4>
          <p v-if="activeLog.errorMessage" class="detail-block detail-block--error">{{ activeLog.errorMessage }}</p>
          <p v-else class="detail-empty">这条调用没有错误信息。</p>
        </section>
      </div>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { SearchOutlined, ReloadOutlined, EllipsisOutlined } from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { adminApi, type AiCallLogQuery, type AiCallLogStats } from '../../api/workspace'
import { qualityMetricsApi, type QualityStats } from '../../api/qualityMetrics'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { aiCallPurposeLabel } from '../../utils/aiCallPurpose'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiPopover } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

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

// 列按 Spec v1.1 的紧凑日志表收：时间、场景（用途）、模型、耗时、Token、状态、租户，
// 错误信息仍留在表里（只压成一行省略），完整内容进右侧抽屉
const columns = [
  { title: '调用时间', dataIndex: 'createdAt', key: 'createdAt', width: 170 },
  { title: '用途', dataIndex: 'purpose', key: 'purpose', width: 150 },
  { title: '模型', dataIndex: 'model', key: 'model', width: 160 },
  { title: '耗时', dataIndex: 'callDurationMs', key: 'callDurationMs', width: 90 },
  { title: 'Token', dataIndex: 'tokenEstimate', key: 'tokenEstimate', width: 90 },
  { title: '状态', dataIndex: 'success', key: 'success', width: 90 },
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

// 工具条「更多」弹层开合；筛选后表格淡入重放用的 key（纯视觉）
const moreOpen = ref(false)
const tableFadeKey = ref(0)

// 右侧详情抽屉：只读，展示当前这一行的完整字段
const detailOpen = ref(false)
const activeLog = ref<any | null>(null)

const openLogDetail = (record: any) => {
  activeLog.value = record
  detailOpen.value = true
}

/** 点整行进右侧抽屉；表里那几格只读，不带跳转 */
const logRow = (record: any) => ({
  class: 'ai-log-row',
  onClick: () => openLogDetail(record)
})

/** 抽屉里的状态口径与表格那一格同一套：success 有值就念成功/失败，否则退回后端状态码 */
const logStatusText = (record: any) =>
  record?.success === true ? '成功' : record?.success === false ? '失败' : (record?.status || '-')
const logStatusColor = (record: any) =>
  record?.success === true ? 'green' : record?.success === false ? 'red' : 'default'

/** 抽屉里空着一律摆「—」，不替后端编值 */
const logText = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value))
const logDurationText = (value: unknown) =>
  value === null || value === undefined ? '—' : `${value} ms`

const refreshFromMenu = () => {
  moreOpen.value = false
  fetchAll()
}

const handleSearch = () => {
  pagination.current = 1
  tableFadeKey.value += 1
  fetchAll()
}

const handleReset = () => {
  filterForm.dateRange = []
  filterForm.model = ''
  filterForm.status = undefined
  pagination.current = 1
  tableFadeKey.value += 1
  fetchAll()
}

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchLogs()
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['ai.logs.intro']
  robot.announce(
    { key: 'ai.logs.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  fetchAll()
})
</script>

<style scoped lang="less">
.ai-logs-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* ── 六格纯白指标卡：不透明、不做毛玻璃，读数位沿用 a-statistic 那份取数口 ── */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.metric-card {
  min-width: 0;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  :deep(.ant-statistic-title) {
    margin-bottom: 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  :deep(.ant-statistic-content) {
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  :deep(.ant-statistic-content-suffix) {
    margin-left: 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 400;
  }
}

.stats-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.quality-rules {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.quality-rule {
  margin-right: 12px;
}

/* ── 玻璃工具条：玻璃只在这条工具条与弹层/抽屉上，内容卡仍是纯白 ── */
.logs-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }

  &__spacer {
    flex: 1 1 auto;
    min-width: 0;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

/* 工具条上的玻璃控件按钮（「更多」触发器） */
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

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.more-menu {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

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

/* ── 纯白内容卡：日志表 ── */
.logs-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.logs-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.logs-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* 筛选后表格淡入（换一次 key 重放一次） */
.logs-table-wrap {
  min-width: 0;
  animation: ai-logs-list-in var(--ui-dur-popover) ease both;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 12px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height-compact);
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
  }

  /* 行 hover：整行可点开右侧抽屉 */
  :deep(.ant-table-tbody > tr.ai-log-row) {
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.ai-log-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

@keyframes ai-logs-list-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.ellipsis-cell {
  display: inline-block;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
  color: var(--ui-label-2);
}

/* ── 右侧抽屉里的内容（内容由本页模板渲染，作用域样式照常命中） ── */
.log-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.log-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.log-hero__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.log-hero__model {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  word-break: break-all;
}

.log-hero__meta {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.detail-section__title {
  margin: 0 0 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.detail-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  overflow: hidden;
}

.detail-list__row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 8px 12px;

  &:not(:last-child) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  dt {
    flex: none;
    width: 76px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  dd {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }
}

/* 长内容（响应摘要 / 错误原文）在抽屉内滚动，不撑破版面 */
.detail-block {
  margin: 0;
  max-height: 240px;
  padding: 10px 12px;
  overflow: auto;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);

  &--error {
    color: var(--ui-danger-text);
  }
}

.detail-empty {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.detail-caption {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: var(--ui-font-caption-line);
  word-break: break-all;
}

.detail-code {
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-micro);
  color: var(--ui-label);
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .metric-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .logs-table-wrap {
    animation: none;
  }

  .glass-control,
  .logs-table-wrap :deep(.ant-table-tbody > tr.ai-log-row) {
    transition: none;
  }

  .glass-control:active {
    transform: none;
  }
}
</style>
