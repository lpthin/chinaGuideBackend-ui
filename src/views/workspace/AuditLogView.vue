<template>
  <div class="admin-page audit-log">
    <!-- 页头只留标题 + 一句状态摘要（Spec v1.1 §2 页头）；口径与说明不进首屏大色块 -->
    <PageTitle summary="逐条记录后台的写操作：谁、什么时候、动了什么、结果如何。" />

    <!-- 三格纯白指标卡：不透明、不做毛玻璃；读不到 / 读失败 / 筛的是「归属未知」时摆「—」，不把 0 念成结果 -->
    <div class="metric-grid">
      <div class="metric-card">
        <a-statistic
          title="操作总数"
          :value="statsUnreadable ? '—' : stats.total"
          :value-style="{ color: 'var(--ui-accent)' }"
        >
          <template #prefix><FileTextOutlined /></template>
        </a-statistic>
      </div>
      <div class="metric-card">
        <a-statistic
          title="今日操作数"
          :value="statsUnreadable ? '—' : stats.todayTotal"
          :value-style="{ color: 'var(--ui-green-text)' }"
        >
          <template #prefix><FileTextOutlined /></template>
        </a-statistic>
      </div>
      <div class="metric-card">
        <a-statistic
          title="异常操作"
          :value="statsUnreadable ? '—' : stats.errorCount"
          :value-style="{ color: 'var(--ui-danger-text)' }"
        >
          <template #prefix><WarningOutlined /></template>
        </a-statistic>
      </div>
    </div>

    <!-- 三格统计与下面这张表不一定是同一个范围，界面要说在哪一格不摆数 -->
    <p v-if="statsRangeNotice" class="stats-note">
      {{ statsRangeNotice }}
      <a-button v-if="statsReadFailed" type="link" size="small" @click="fetchStats">重试</a-button>
    </p>

    <!-- 玻璃工具条：客户归属留在工具条上（第一颗下拉，切它立刻重取），操作类型 / 资源 / 操作人 / 时间范围收进「筛选」Popover；
         右侧唯一蓝色主按钮是「搜索」，重置与导出保持可见。玻璃只在这条工具条、弹层与抽屉上，下面的内容卡仍是纯白不透明 -->
    <div class="audit-toolbar">
      <div class="audit-toolbar__row">
        <div class="toolbar-field">
          <span class="toolbar-field__label">客户归属</span>
          <a-select v-model:value="filterForm.tenantScope" class="toolbar-scope" style="width: 220px">
            <a-select-option value="all">按右上角所选客户（没选则全部）</a-select-option>
            <a-select-option value="unknown">只看归属未知</a-select-option>
          </a-select>
        </div>

        <UiFilterPopover
          label="筛选"
          title="筛选审计日志"
          :active-count="activeFilterCount"
          :width="320"
          :show-reset="false"
          @apply="handleSearch"
        >
          <div class="filter-field">
            <span class="filter-field__label">操作类型</span>
            <a-select
              v-model:value="filterForm.action"
              placeholder="请选择操作类型"
              allow-clear
              style="width: 100%"
            >
              <a-select-option value="create">创建</a-select-option>
              <a-select-option value="update">更新</a-select-option>
              <a-select-option value="delete">删除</a-select-option>
            </a-select>
          </div>
          <div class="filter-field">
            <span class="filter-field__label">资源</span>
            <a-input
              v-model:value="filterForm.resource"
              placeholder="如 cases、admin/users"
              allow-clear
              style="width: 100%"
            />
          </div>
          <div class="filter-field">
            <span class="filter-field__label">操作人</span>
            <a-input
              v-model:value="filterForm.username"
              placeholder="请输入操作人"
              style="width: 100%"
            />
          </div>
          <div class="filter-field">
            <span class="filter-field__label">时间范围</span>
            <a-range-picker
              v-model:value="filterForm.dateRange"
              style="width: 100%"
              value-format="YYYY-MM-DD"
            />
          </div>
        </UiFilterPopover>

        <span class="audit-toolbar__spacer"></span>

        <a-button @click="handleReset">
          <template #icon><ReloadOutlined /></template>
          重置
        </a-button>
        <a-button @click="handleExport">
          <template #icon><DownloadOutlined /></template>
          导出
        </a-button>
        <a-button type="primary" :loading="loading" :disabled="loading" @click="handleSearch">
          <template #icon><SearchOutlined /></template>
          搜索
        </a-button>
      </div>
    </div>

    <!-- 纯白内容卡：紧凑日志表（时间 / 操作人 / 操作类型 / 资源 / 客户归属 / 响应状态 / 详情）；
         点任意一行或行内「详情」都在右侧抽屉里看请求信息、请求参数与关联租户，不再把完整字段摊在表里 -->
    <UiCard class="audit-card" padding="none">
      <template #header>
        <div class="audit-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">操作记录</h3>
            <p class="panel-sub">点击任意一行打开右侧抽屉，看请求信息、请求参数与关联租户。</p>
          </div>
          <span class="audit-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <!-- 筛选变了换一次 key，整块淡入重放（只做视觉，不动任何请求口径） -->
      <div :key="tableFadeKey" class="audit-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="logList"
          :pagination="pagination"
          :loading="loading"
          :error="readFailed"
          :retry="fetchLogs"
          :keep-stale-on-error="true"
          :stale-key="logContextKey"
          :custom-row="logRow"
          row-key="id"
          @change="handleTableChange"
        >
          <!-- 这一页没行的那一句只认后端（M-P69）：这一屏的空会被读成「这一家没人操作过」，
               所以「读不到」与「真的没有」必须由后端答，界面不改写。 -->
          <template #emptyText>
            <empty-list-hint
              :loading="loading"
              :read-failed="readFailed"
              :retry="fetchLogs"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'action'">
              <a-tag :color="getActionColor(record.action)">
                {{ getActionName(record.action) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'resource'">
              <a-tooltip :title="record.resource">
                {{ resourceMap[record.resource] || record.resource }}
              </a-tooltip>
            </template>
            <template v-if="column.key === 'tenantLabel'">
              {{ record.tenantLabel || '-' }}
            </template>
            <template v-if="column.key === 'ipAddress'">
              <a-typography-text copyable>{{ record.ipAddress }}</a-typography-text>
            </template>
            <template v-if="column.key === 'responseStatus'">
              <a-tag :color="String(record.responseStatus || '').startsWith('2') ? 'success' : 'error'">
                {{ record.responseStatus || '-' }}
              </a-tag>
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDateTime(record.createdAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-button type="link" size="small" @click="viewDetail(record)">
                详情
              </a-button>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 右侧详情抽屉（480px）：请求信息、请求参数（可复制）、操作者与来源、关联租户都收在这一层；
         业务字段与文案照旧，只是不再摊在表格里 -->
    <a-drawer
      v-model:open="detailDrawerVisible"
      title="日志详情"
      placement="right"
      :width="480"
      class="audit-detail-drawer"
      root-class-name="audit-detail-drawer"
    >
      <div v-if="currentLog" class="log-detail">
        <div class="log-hero">
          <div class="log-hero__main">
            <strong class="log-hero__title">
              {{ getActionName(currentLog.action) }} · {{ resourceMap[currentLog.resource] || currentLog.resource || '-' }}
            </strong>
            <span class="log-hero__meta">{{ currentLog.username }} · {{ formatDateTime(currentLog.createdAt) }}</span>
          </div>
          <a-tag :color="String(currentLog.responseStatus || '').startsWith('2') ? 'success' : 'error'">
            {{ currentLog.responseStatus || '-' }}
          </a-tag>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">请求</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>操作类型</dt>
              <dd>
                <a-tag :color="getActionColor(currentLog.action)">
                  {{ getActionName(currentLog.action) }}
                </a-tag>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>资源</dt>
              <dd>
                {{ currentLog.resource || '-' }}<span v-if="currentLog.resourceId">（ID: {{ currentLog.resourceId }}）</span>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>请求方法</dt>
              <dd>{{ currentLog.method || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>响应状态</dt>
              <dd>{{ currentLog.responseStatus || '-' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>耗时</dt>
              <dd>
                {{ currentLog.duration === null || currentLog.duration === undefined ? '-' : currentLog.duration + ' ms' }}
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>错误信息</dt>
              <dd>{{ currentLog.errorMessage || '-' }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <div class="detail-section__head">
            <h4 class="detail-section__title">请求参数</h4>
            <button
              v-if="currentLog.requestParams"
              type="button"
              class="copy-btn"
              :class="{ 'is-copied': copiedField === 'requestParams' }"
              :aria-label="copiedField === 'requestParams' ? '已复制请求参数' : '复制请求参数'"
              :title="copiedField === 'requestParams' ? '已复制' : '复制请求参数'"
              @click="copyField('requestParams', currentLog.requestParams)"
            >
              <CheckOutlined v-if="copiedField === 'requestParams'" />
              <CopyOutlined v-else />
              <span>{{ copiedField === 'requestParams' ? '已复制' : '复制' }}</span>
            </button>
          </div>
          <div class="detail-block">{{ currentLog.requestParams || '-' }}</div>
          <p class="detail-caption">审计表只落请求参数，变更前的快照与变更后的结果不在这张表里；要看前后差异请按资源与时间对照相邻记录。</p>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">操作者与来源</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>操作人</dt>
              <dd>{{ currentLog.username }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>用户ID</dt>
              <dd>{{ currentLog.userId }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>IP地址</dt>
              <dd class="detail-list__copyable">
                <span>{{ currentLog.ipAddress }}</span>
                <button
                  v-if="currentLog.ipAddress"
                  type="button"
                  class="copy-btn copy-btn--icon"
                  :class="{ 'is-copied': copiedField === 'ipAddress' }"
                  :aria-label="copiedField === 'ipAddress' ? '已复制 IP 地址' : '复制 IP 地址'"
                  :title="copiedField === 'ipAddress' ? '已复制' : '复制 IP 地址'"
                  @click="copyField('ipAddress', currentLog.ipAddress)"
                >
                  <CheckOutlined v-if="copiedField === 'ipAddress'" />
                  <CopyOutlined v-else />
                </button>
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>浏览器/设备</dt>
              <dd>{{ currentLog.userAgent }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>操作时间</dt>
              <dd>{{ formatDateTime(currentLog.createdAt) }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>记录编号</dt>
              <dd>{{ currentLog.id }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">关联租户</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>客户归属</dt>
              <dd>{{ currentLog.tenantLabel || '-' }}<span v-if="currentLog.tenantId !== null && currentLog.tenantId !== undefined">（编号 {{ currentLog.tenantId }}）</span></dd>
            </div>
          </dl>
        </section>
      </div>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  FileTextOutlined,
  WarningOutlined,
  CopyOutlined,
  CheckOutlined
} from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { adminApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import type { AuditLog, AuditLogQuery, AuditLogStats } from '../../types/workspace'
import { logError } from '../../utils/errorLog'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiFilterPopover } from '../../components/ui'

const authStore = useAuthStore()

const loading = ref(false)
const detailDrawerVisible = ref(false)
const currentLog = ref<AuditLog | null>(null)
const logList = ref<AuditLog[]>([])
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const statsReadFailed = ref('')

/** 「只看归属未知」那一档在后端只有一个名字：`tenantScope=unknown`。「按右上角所选客户」不发这一格。 */
const UNKNOWN_SCOPE = 'unknown'

const filterForm = reactive({
  tenantScope: 'all' as 'all' | 'unknown',
  action: undefined as string | undefined,
  resource: undefined as string | undefined,
  username: '',
  dateRange: [] as string[]
})

// 三格统计只按右上角那一家的记录算；读不到、读失败，或筛的是「归属未知」时都摆「—」，不把 0 念成结果
const statsUnreadable = computed(
  () =>
    emptyReason.value === 'NOT_VISIBLE' ||
    filterForm.tenantScope === UNKNOWN_SCOPE ||
    statsReadFailed.value !== ''
)

/** 这一口（/stats）认不了「归属未知」（拍板 Q-4 只点了列表口），所以这一档要说出为什么不摆数 */
const statsRangeNotice = computed(() => {
  if (filterForm.tenantScope === UNKNOWN_SCOPE) {
    return '上面三格只按右上角所选的那一家算，认不了「只看归属未知」这一档，所以这里不摆数；下面这张表才是筛过的。'
  }
  if (statsReadFailed.value !== '') {
    return `上面三格这一发读失败：${statsReadFailed.value}。因此不摆成 0。`
  }
  return ''
})

const stats = reactive<AuditLogStats>({
  total: 0,
  todayTotal: 0,
  errorCount: 0
})

const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total) => `共 ${total} 条`
})

/**
 * M2：审计是「同一档里值钱的只读重数据」，刷新失败允许留上一次的行；
 * 但换客户 / 换筛选 / 翻页就是另一档了，旧行必须作废，不许端上来冒充这一档。
 */
const logContextKey = computed(() =>
  [
    authStore.selectedTenantId ?? '',
    filterForm.tenantScope,
    filterForm.action ?? '',
    filterForm.resource ?? '',
    filterForm.username,
    filterForm.dateRange.join(','),
    pagination.current ?? 1,
    pagination.pageSize ?? 10
  ].join('|')
)

// 紧凑日志表（Spec v1.1 §17 审计日志）：时间 / 操作人 / 操作类型 / 资源 / 客户归属 / 响应状态 / 操作；
// 请求方法、IP 地址、记录编号与请求参数都收进右侧抽屉，不再把完整字段摊在表里
const columns = [
  { title: '操作时间', dataIndex: 'createdAt', key: 'createdAt', width: 170 },
  { title: '操作人', dataIndex: 'username', key: 'username', width: 120 },
  { title: '操作类型', key: 'action', width: 100 },
  { title: '资源', key: 'resource', dataIndex: 'resource', width: 160 },
  // 这一格念的是后端算好的那四档（点名那一家／已注销／未知客户／未挂某一家），界面不拿裸号自己猜
  { title: '客户归属', dataIndex: 'tenantLabel', key: 'tenantLabel', width: 150 },
  { title: '响应状态', key: 'responseStatus', dataIndex: 'responseStatus', width: 100 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 88 }
]

const actionMap: Record<string, { name: string; color: string }> = {
  create: { name: '创建', color: 'green' },
  update: { name: '更新', color: 'cyan' },
  delete: { name: '删除', color: 'red' }
}

// 资源名直接来自请求路径，只给常见的几段配上中文；未命中的原样展示路径片段
const resourceMap: Record<string, string> = {
  'admin/users': '用户管理',
  'admin/roles': '角色管理',
  'admin/permissions': '权限管理',
  'admin/tenants': '客户开通',
  'admin/sites': '站点清单',
  article: '文章列表',
  articles: '文章列表',
  cases: '客户案例',
  knowledge: '知识库',
  billing: '计费管理',
  user: '个人中心'
}

const getActionColor = (action: string) => {
  return actionMap[action]?.color || 'default'
}

const getActionName = (action: string) => {
  return actionMap[action]?.name || action
}

// 筛选 Popover 的角标：操作类型 / 资源 / 操作人 / 时间范围四格里有几格正在生效（纯展示）
const activeFilterCount = computed(() => {
  let count = 0
  if (filterForm.action) count += 1
  if (filterForm.resource) count += 1
  if (filterForm.username) count += 1
  if (filterForm.dateRange && filterForm.dateRange.length === 2) count += 1
  return count
})

// 筛选后表格淡入重放用的 key（纯视觉，不动任何请求口径）
const tableFadeKey = ref(0)

/**
 * 屏幕上这一组筛选项拼成的那一份参数——列表、导出、以后的每一处都从这里取，不许两处各拼一套。
 *
 * 「只看归属未知」与右上角切换当前客户不搭界，所以那一档不带客户号：
 * 后端两个条件都拼上捞出来必然是空集，界面上就成了「明明一大批行没归属，筛一下就没了」。
 */
const buildFilterParams = (): AuditLogQuery => {
  const params: AuditLogQuery = {}
  if (filterForm.tenantScope === UNKNOWN_SCOPE) {
    params.tenantScope = UNKNOWN_SCOPE
  } else if (authStore.selectedTenantId) {
    params.tenantId = authStore.selectedTenantId
  }
  if (filterForm.action) {
    params.action = filterForm.action
  }
  if (filterForm.resource) {
    params.resource = filterForm.resource
  }
  if (filterForm.username) {
    params.username = filterForm.username
  }
  if (filterForm.dateRange && filterForm.dateRange.length === 2) {
    params.startDate = filterForm.dateRange[0]
    params.endDate = filterForm.dateRange[1]
  }
  return params
}

const fetchLogs = async () => {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: AuditLogQuery & { page: number; size: number } = {
      page: pagination.current ?? 1,
      size: pagination.pageSize ?? 10,
      ...buildFilterParams()
    }

    const result = await adminApi.auditLogs.list(params) as any
    logList.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current ?? 1)) {
      pagination.current = 1
      await fetchLogs()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error: any) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

const fetchStats = async () => {
  statsReadFailed.value = ''
  try {
    const result = await adminApi.auditLogs.getStats(authStore.selectedTenantId || undefined) as any
    Object.assign(stats, result)
  } catch (error: any) {
    // 读失败时这三格留着上一次的数（或开局那三个 0）都会被念成结果，所以记下这一发没读到
    statsReadFailed.value = describeHttpError(error)
    logError('workspace/audit-log-view', '获取统计数据失败:', error)
  }
}

const handleSearch = () => {
  pagination.current = 1
  tableFadeKey.value += 1
  fetchLogs()
}

const handleReset = () => {
  filterForm.tenantScope = 'all'
  filterForm.action = undefined
  filterForm.resource = undefined
  filterForm.username = ''
  filterForm.dateRange = []
  pagination.current = 1
  tableFadeKey.value += 1
  fetchLogs()
}

const handleExport = () => {
  try {
    // 屏幕上筛的是哪一份，导出来的就得是哪一份
    adminApi.auditLogs.export(buildFilterParams())
    message.success('已开始下载，请留意浏览器下载列表')
  } catch (error: any) {
    message.error(error.message || '导出失败')
  }
}

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchLogs()
}

const viewDetail = (record: AuditLog) => {
  currentLog.value = record
  detailDrawerVisible.value = true
}

/** 点整行开右侧抽屉；行内「详情」按钮有自己的动作，不算点行 */
const logRow = (record: AuditLog) => ({
  class: 'audit-log-row',
  onClick: (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('button, a, input, label')) return
    viewDetail(record)
  }
})

// 抽屉里的复制按钮：复制成功后图标换成对勾并短暂保持，纯交互反馈
const copiedField = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | null = null

const copyField = async (field: string, value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value)
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    copiedField.value = field
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copiedField.value = ''
    }, 1600)
  } catch {
    copiedField.value = ''
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    fetchLogs()
    fetchStats()
  }
)

// 这一档与右上角切换客户是两条独立的腿，切到「只看归属未知」也要立刻重取，不能等人手点搜索
watch(
  () => filterForm.tenantScope,
  () => {
    pagination.current = 1
    fetchLogs()
  }
)

onMounted(() => {
  fetchLogs()
  fetchStats()
})
</script>

<style scoped lang="less">
.audit-log {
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

/* ── 三格纯白指标卡：不透明、不做毛玻璃，读数位沿用 a-statistic 那份取数口 ── */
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
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
}

.stats-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

/* ── 玻璃工具条：玻璃只在这条工具条、弹层与抽屉上，内容卡仍是纯白 ── */
.audit-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 7px 10px;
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
    min-height: calc(var(--ui-control-height-md) + 2px);
  }

  &__spacer {
    flex: 1 1 auto;
    min-width: 0;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.toolbar-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;

  &__label {
    flex: none;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    white-space: nowrap;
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

/* ── 纯白内容卡：日志表 ── */
.audit-card {
  min-width: 0;
  overflow: hidden;
}

.audit-card__head {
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

.audit-card__count {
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
.audit-table-wrap {
  min-width: 0;
  animation: audit-table-in var(--ui-dur-popover) ease both;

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
    transition: background var(--ui-dur-fast) ease;
  }

  /* 行 hover：整行可点开右侧抽屉 */
  :deep(.ant-table-tbody > tr.audit-log-row) {
    cursor: pointer;
  }

  :deep(.ant-table-tbody > tr.audit-log-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  :deep(.ant-pagination) {
    padding: 0 12px;
  }
}

@keyframes audit-table-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* ── 右侧抽屉里的内容（内容由本页模板渲染，作用域样式照常命中） ── */
.log-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.log-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.log-hero__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.log-hero__title {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.015em;
  word-break: break-word;
}

.log-hero__meta {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__title {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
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

  &__copyable {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
}

/* 请求参数原文：等宽不动（沿用令牌里的系统字体栈），长内容在抽屉内滚动，不撑破版面 */
.detail-block {
  max-height: 220px;
  padding: 10px 12px;
  overflow: auto;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

.detail-caption {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: var(--ui-font-caption-line);
}

/* 复制按钮：成功后换成对勾并染成功色（Spec v1.1 §17 动效：复制按钮对勾） */
.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 9px;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-micro);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
    color: var(--ui-label);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &--icon {
    width: var(--ui-control-height-sm);
    padding: 0;
    justify-content: center;
  }

  &.is-copied {
    color: var(--ui-green-text);
    border-color: var(--ui-green-text);
  }
}

@media (max-width: 900px) {
  .metric-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .audit-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .audit-table-wrap {
    animation: none;

    :deep(.ant-table-tbody > tr > td),
    :deep(.ant-table-tbody > tr.audit-log-row) {
      transition: none;
    }
  }

  .copy-btn {
    transition: none;

    &:active {
      transform: none;
    }
  }
}
</style>

<style lang="less">
/* 详情抽屉：antd 抽屉挂在 body 下，本页的 scoped 作用域够不着它的内层，这里按本页独有的类名收口。
   材质走 sheet 那一套「中等玻璃」令牌，与 UiDrawer 同一口径——玻璃只用在抽屉这一层，
   抽屉里的详情列表仍压在纯白（--ui-surface）的卡面上。 */
.audit-detail-drawer {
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
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .ant-drawer-title {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
  }

  .ant-drawer-body {
    padding: 16px 18px 20px;
  }

  .ant-drawer-close {
    color: var(--ui-label-2);
    border-radius: var(--ui-radius-btn);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .audit-detail-drawer .ant-drawer-content {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
