<template>
  <div class="admin-page slow-sql-page">
    <PageTitle />

    <!-- 顶部一句说明（Spec v1.1 §17）：菜单已移除，页面从通知跳转仍可达；记录已并入报警中心按类型筛选 -->
    <p class="slow-sql-page__notice">
      慢 SQL 记录已并入报警中心，按类型筛选查看；本页保留处理与治理入口。
    </p>

    <!-- 四张纯白指标卡：不透明、不做毛玻璃 -->
    <div class="slow-sql-page__stats">
      <UiStatTile label="近 24 小时慢 SQL 次数" :value="stats.totalOccurrences" tone="blue">
        <template #icon><ThunderboltOutlined /></template>
      </UiStatTile>
      <UiStatTile label="近 24 小时最大耗时" :value="stats.maxElapsedMs + ' ms'" tone="orange">
        <template #icon><ClockCircleOutlined /></template>
      </UiStatTile>
      <UiStatTile label="待处理记录" :value="stats.openCount" tone="orange">
        <template #icon><ExclamationCircleOutlined /></template>
      </UiStatTile>
      <UiStatTile label="当前阈值" :value="stats.thresholdMs + ' ms'" tone="blue">
        <template #icon><DatabaseOutlined /></template>
      </UiStatTile>
    </div>

    <!-- 玻璃工具条：顶部只留搜索与「时间」筛选 Popover（日期区间 / 状态 / Mapper / trace_id 都收进这一层），
         右侧唯一蓝色主按钮是「查询」；玻璃只在这条工具条、弹层与抽屉上，内容卡仍是纯白不透明 -->
    <div class="slow-sql-toolbar">
      <div class="slow-sql-toolbar__row">
        <a-input
          v-model:value="filters.keyword"
          class="slow-sql-toolbar__search"
          placeholder="SQL / 接口关键字"
          allow-clear
          @press-enter="handleSearch"
        >
          <template #prefix><SearchOutlined /></template>
        </a-input>

        <UiFilterPopover
          label="时间"
          title="时间与筛选"
          :active-count="activeFilterCount"
          :width="340"
          :show-reset="false"
          @apply="handleSearch"
        >
          <div class="filter-field">
            <span class="filter-field__label">发生时间</span>
            <a-range-picker
              v-model:value="filters.dateRange"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
          </div>
          <div class="filter-field">
            <span class="filter-field__label">处理状态</span>
            <a-select
              v-model:value="filters.status"
              style="width: 100%"
              placeholder="处理状态"
              allow-clear
              :options="statusOptions"
              @change="handleSearch"
            />
          </div>
          <div class="filter-field">
            <span class="filter-field__label">Mapper 关键字</span>
            <a-input
              v-model:value="filters.mapperId"
              placeholder="Mapper 关键字"
              allow-clear
              @press-enter="handleSearch"
            />
          </div>
          <div class="filter-field">
            <span class="filter-field__label">trace_id（精确）</span>
            <a-input
              v-model:value="filters.traceId"
              placeholder="trace_id（精确）"
              allow-clear
              @press-enter="handleSearch"
            />
          </div>
        </UiFilterPopover>

        <a-button @click="handleReset">
          <template #icon><ReloadOutlined /></template>
          重置
        </a-button>

        <a-button type="link" class="slow-sql-toolbar__trace" @click="traceSheetOpen = true">
          口径说明
        </a-button>

        <span class="slow-sql-toolbar__spacer"></span>

        <a-button type="primary" :loading="loading" :disabled="loading" @click="handleSearch">
          <template #icon><SearchOutlined /></template>
          查询
        </a-button>
      </div>
    </div>

    <!-- 批量处理：选中行之后底部悬浮条上滑出现（与报警记录一致），没选中时不占版面 -->
    <transition name="batch-rise">
      <div v-if="selectedRowKeys.length" class="slow-sql-batch" role="region" aria-label="批量处理">
        <span class="slow-sql-batch__hint">已选 {{ selectedRowKeys.length }} 条</span>
        <a-space :size="8">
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
        </a-space>
      </div>
    </transition>

    <!-- 纯白内容卡：紧凑记录表（耗时 / 库表 / 执行时间 / 来源 / 状态 / 操作），
         SQL 全文与执行计划收进右侧抽屉，表里不再堆长文本 -->
    <UiCard class="slow-sql-card" padding="none">
      <template #header>
        <div class="slow-sql-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">慢 SQL 记录</h3>
            <p class="panel-sub">点击任意一行打开右侧抽屉，看等宽 SQL 全文、执行计划与处理记录。</p>
          </div>
          <span class="slow-sql-card__count">共 {{ total }} 条</span>
        </div>
      </template>

      <div class="slow-sql-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="records"
          :loading="loading"
          :error="readFailed"
          :retry="load"
          :pagination="pagination"
          :row-selection="rowSelection"
          :custom-row="recordRow"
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
            <template v-else-if="column.key === 'elapsed'">
              <b :class="elapsedClass(record.elapsedMs)">{{ record.elapsedMs }} ms</b>
              <span v-if="record.occurrences > 1" class="slow-sql-page__times">×{{ record.occurrences }}</span>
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
    </UiCard>

    <!-- 480px 右侧玻璃抽屉：等宽 SQL 全文、执行计划、关联报警与处理备注都在这一层；滑入动效与报警记录一致 -->
    <UiDrawer
      v-model:open="detailOpen"
      :width="480"
      title="慢 SQL 详情"
      :subtitle="activeRecord ? formatDateTime(activeRecord.lastSeenAt) : ''"
    >
      <div v-if="activeRecord" class="slow-sql-detail">
        <div class="slow-sql-hero">
          <div class="slow-sql-hero__main">
            <strong class="slow-sql-hero__mapper">{{ shortMapper(activeRecord.mapperId) }}</strong>
            <span class="slow-sql-hero__meta">{{ activeRecord.mapperId }}</span>
          </div>
          <a-tag :color="statusColor(activeRecord.status)">{{ statusText(activeRecord.status) }}</a-tag>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">执行概览</h4>
          <dl class="detail-list">
            <div class="detail-list__row"><dt>Mapper</dt><dd>{{ activeRecord.mapperId }}</dd></div>
            <div class="detail-list__row"><dt>最大耗时</dt><dd>{{ activeRecord.elapsedMs }} ms</dd></div>
            <div class="detail-list__row"><dt>发生次数</dt><dd>{{ activeRecord.occurrences }}</dd></div>
            <div class="detail-list__row"><dt>首次发生</dt><dd>{{ formatDateTime(activeRecord.firstSeenAt) }}</dd></div>
            <div class="detail-list__row"><dt>最近发生</dt><dd>{{ formatDateTime(activeRecord.lastSeenAt) }}</dd></div>
            <div class="detail-list__row">
              <dt>请求接口</dt>
              <dd>
                <span v-if="activeRecord.requestUri">{{ activeRecord.httpMethod }} {{ activeRecord.requestUri }}</span>
                <span v-else>-</span>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>trace_id</dt>
              <dd>
                <a-typography-text v-if="activeRecord.traceId" copyable>{{ activeRecord.traceId }}</a-typography-text>
                <span v-else>-</span>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>用户 / 租户</dt>
              <dd>{{ activeRecord.userId ?? '-' }} / {{ activeRecord.tenantId ?? '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>处理状态</dt>
              <dd>
                <a-tag :color="statusColor(activeRecord.status)">{{ statusText(activeRecord.status) }}</a-tag>
              </dd>
            </div>
            <div class="detail-list__row"><dt>关联报警</dt><dd>{{ alertNoticeText(activeRecord) }}</dd></div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">SQL（占位符形式，不含参数值）</h4>
          <pre class="slow-sql-detail__sql">{{ activeRecord.sqlText || '（未取到 SQL 文本）' }}</pre>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">执行计划</h4>
          <p class="detail-empty">慢 SQL 观测表只落占位符 SQL 与请求上下文，后端接口没有回传执行计划。</p>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">处理备注</h4>
          <a-textarea
            v-model:value="detailNote"
            :rows="2"
            :maxlength="500"
            show-count
            placeholder="例如：缺少组合索引 / 待分批查询 / 已知可接受"
          />
        </section>
      </div>

      <template #footer>
        <a-button @click="detailOpen = false">关闭</a-button>
        <a-button v-if="activeRecord && activeRecord.status !== 'acked'" @click="updateFromDetail('acked')">
          标记已确认
        </a-button>
        <a-button v-if="activeRecord && activeRecord.status !== 'ignored'" @click="updateFromDetail('ignored')">
          忽略
        </a-button>
        <a-button v-if="activeRecord && activeRecord.status !== 'open'" @click="updateFromDetail('open')">
          重新打开
        </a-button>
      </template>
    </UiDrawer>

    <!-- 口径说明进 Sheet：多段长说明不再摆在首屏（Spec v1.1「口径 → Sheet」） -->
    <UiSheet
      v-model:open="traceSheetOpen"
      title="口径说明"
      :width="480"
      :show-cancel="false"
      confirm-text="知道了"
      @confirm="traceSheetOpen = false"
    >
      <p class="slow-sql-trace">{{ traceHint }}</p>
    </UiSheet>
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
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiFilterPopover, UiSheet, UiStatTile } from '../../components/ui'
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

// 列按 Spec v1.1 §17 收成紧凑记录表：执行时间、库表（Mapper）、耗时、来源、状态、操作；
// SQL 全文、trace_id 与执行上下文收进右侧抽屉
const columns = [
  { title: '执行时间', key: 'lastSeenAt', width: 170 },
  { title: '库表 / Mapper', key: 'mapper', width: 200, ellipsis: true },
  { title: '耗时', key: 'elapsed', width: 130 },
  { title: '来源', key: 'request', width: 240, ellipsis: true },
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

// ── 以下均为纯展示状态：不改变任何请求口径与业务动作 ──
// 「时间」筛选 Popover 触发按钮上的生效计数（状态 / Mapper / trace_id / 日期区间）
const activeFilterCount = computed(() => {
  let count = 0
  if (filters.status) count += 1
  if (filters.mapperId) count += 1
  if (filters.traceId) count += 1
  if (filters.dateRange && filters.dateRange.length) count += 1
  return count
})

// 口径说明 Sheet 的开合
const traceSheetOpen = ref(false)

// 点整行开右侧抽屉；行内按钮 / 勾选框不算点行（它们各有各的动作）
function recordRow(record: SlowSqlRecord) {
  return {
    class: 'slow-sql-row',
    onClick: (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, input, label, .ant-tag, .ant-checkbox-wrapper, .ant-table-selection-column')) return
      openDetail(record)
    }
  }
}

// 抽屉里的「关联报警」：只读后端落的 notified 标记（同一指纹 10 分钟内只通知一次超级管理员）
function alertNoticeText(record: SlowSqlRecord): string {
  return record.notified ? '已通知超级管理员' : '未触发通知'
}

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

  /* 顶部一句说明：12.5px 次级字，不占版面 */
  &__notice {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  /* 四张纯白指标卡：不透明、不做毛玻璃，14px 间距 */
  &__stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-gap);
  }

  &__mapper {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    color: var(--ui-label);
  }

  &__times {
    margin-left: 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__elapsed--danger {
    color: var(--ui-danger-text);
  }

  &__elapsed--warn {
    color: var(--ui-orange-text);
  }
}

/* ── 玻璃工具条：全页只此一条玻璃（外加弹层 / 抽屉），内容卡仍是纯白不透明 ── */
.slow-sql-toolbar {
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
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: calc(var(--ui-control-height-md) + 2px);
  }

  &__search {
    width: 240px;
    border-radius: var(--ui-radius-field);
  }

  &__trace {
    padding: 0 4px;
    font-size: var(--ui-font-caption);
  }

  &__spacer {
    flex: 1 1 auto;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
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

/* ── 底部悬浮批量条：选中行之后才上滑出现（与报警记录一致） ── */
.slow-sql-batch {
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

/* ── 纯白内容卡：慢 SQL 记录表 ── */
.slow-sql-card {
  min-width: 0;
  overflow: hidden;
}

.slow-sql-card__head {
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
  color: var(--ui-label-2);
}

.slow-sql-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.slow-sql-table-wrap {
  min-width: 0;
  animation: slow-sql-list-in var(--ui-dur-popover) ease both;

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
  :deep(.ant-table-tbody > tr.slow-sql-row) {
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.slow-sql-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

@keyframes slow-sql-list-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* ── 右侧抽屉里的内容（由本页模板渲染，作用域样式照常命中） ── */
.slow-sql-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.slow-sql-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__main {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__mapper {
    color: var(--ui-label);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
    word-break: break-all;
  }

  &__meta {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: var(--ui-font-caption-line);
    word-break: break-all;
  }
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

  &__row {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 8px 12px;

    &:not(:last-child) {
      border-bottom: 1px solid var(--ui-hairline);
    }

    dt {
      flex: none;
      width: 84px;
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
}

/* 等宽 SQL：长语句在抽屉内滚动，不撑破版面 */
.slow-sql-detail__sql {
  margin: 0;
  max-height: 260px;
  padding: 10px 12px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--ui-label);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.detail-empty {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.slow-sql-trace {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

@media (max-width: 1100px) {
  .slow-sql-page__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .slow-sql-page__stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .slow-sql-toolbar__search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .slow-sql-table-wrap {
    animation: none;
  }

  .batch-rise-enter-active,
  .batch-rise-leave-active,
  .slow-sql-table-wrap :deep(.ant-table-tbody > tr.slow-sql-row) {
    transition: none;
  }
}
</style>
