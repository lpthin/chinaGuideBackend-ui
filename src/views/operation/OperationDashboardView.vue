<template>
  <!--
    内容经营面板：并入「访问统计」页的「内容经营」tab，不再单独占菜单入口。
    流量类指标（浏览量、按天趋势）统一在「流量分析」tab 看，这里只留内容与用户数，避免同一指标两处口径打架。
  -->
  <div class="operation-dashboard-page">
    <a-spin :spinning="loading">
      <a-alert
        v-if="scopeNotice"
        class="scope-alert"
        type="info"
        show-icon
        :message="scopeNotice"
      />
      <!-- 这两条与「看的是哪一家」分开摆：读不到的原因不能被上面那句范围说明顶掉 -->
      <a-alert
        v-if="dashboardState === 'unreadable'"
        class="scope-alert"
        type="error"
        show-icon
        :message="emptyLine"
      />
      <a-alert
        v-if="dashboardState === 'failed'"
        class="scope-alert"
        type="error"
        show-icon
        :message="`这一屏没读上来：${readError}`"
      />

      <a-row :gutter="16" style="margin-bottom: 8px">
        <a-col :span="8">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-ai-bg); color: var(--admin-ai-text)">
                <FileTextOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ countText(stats.totalArticles) }}</div>
                <div class="stat-title">文章总数</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="8">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-success-bg); color: var(--admin-success-text)">
                <ReadOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ countText(stats.totalCases) }}</div>
                <div class="stat-title">客户案例</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="8">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-burn-text)">
                <UserOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ countText(stats.todayActiveUsers) }}</div>
                <div class="stat-title">今日活跃用户</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>
      <div class="metric-footnote">
        这里的数只数客户自己产出的内容：演示内容与机器抓取都不计入。浏览量请到「流量分析」查看。
      </div>

      <a-card title="栏目分布" :bordered="false">
        <div class="pie-placeholder">
          <div v-if="pieNotice" class="chart-state">{{ pieNotice }}</div>
          <template v-else-if="categoryData.length > 0">
            <div class="pie-chart" :style="{ background: pieGradient }">
              <div class="pie-center">
                <div class="pie-total">{{ categoryTotal }}</div>
                <div class="pie-label">已挂栏目的文章</div>
              </div>
            </div>
            <div class="pie-legend">
              <div v-for="item in categoryData" :key="item.name" class="legend-item">
                <span class="legend-color" :style="{ background: item.color }"></span>
                <span class="legend-name">{{ item.name }}</span>
                <span class="legend-value">{{ item.value }}</span>
              </div>
            </div>
          </template>
          <a-empty v-else description="这一家还没有发布过带栏目的文章" />
        </div>
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import {
  FileTextOutlined,
  ReadOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import { useAuthStore } from '../../stores/auth'
import { operationApi } from '../../api/operation'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import type { CategoryDistributionItem } from '../../types/operation'

type ReadState = 'idle' | 'loading' | 'ok' | 'unreadable' | 'failed'

const auth = useAuthStore()

const loading = ref(false)

const dashboardState = ref<ReadState>('idle')
const emptyLine = ref('')
const readError = ref('')

/** null 表示这一格这次没读到（读失败或这一家读不到）：卡片摆「—」，绝不摆 0 */
const stats = reactive({
  totalArticles: null as number | null,
  totalCases: null as number | null,
  todayActiveUsers: null as number | null,
})

const categoryData = ref<{ name: string; value: number; color: string }[]>([])
const pieState = ref<ReadState>('idle')
const pieError = ref('')

const chartColors = [
  '#1890ff',
  '#52c41a',
  '#faad14',
  '#722ed1',
  '#eb2f96',
  '#13c2c2',
  '#fa8c16',
  '#2f54eb',
]

/**
 * 这一屏的数属于谁。超管没选定客户就是 null ⇒ 一发 `/api/operation/*` 都不发。
 *
 * 改前这里是 `auth.selectedTenantId || 0`：`selectedTenantId` 只有超管的租户切换器会写
 * （`WorkspaceView.vue` 里 `v-if="auth.isSuperAdmin"`），租户管理员永远拿到 0，
 * 而 `loadAllData` 第一句 `if (!auth.selectedTenantId) return` 把他永久挡在门外，
 * 屏幕照样摆一屏 0、一个字不提。
 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的数。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不摆数。'
  }
  const code = auth.selectedTenantCode
  const who = auth.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的运营数据。`
})

const pieNotice = computed(() => {
  if (dashboardState.value === 'unreadable') return emptyLine.value
  if (dashboardState.value === 'failed') return `这一屏没读上来：${readError.value}`
  if (pieState.value === 'failed') return `栏目分布没读上来：${pieError.value}`
  return ''
})

const categoryTotal = computed(() => categoryData.value.reduce((sum, item) => sum + item.value, 0))

/** 真饼图：每一块的角度按这一家的真实分类数算，不是模板里写死的那五段固定角度 */
const pieGradient = computed(() => {
  const total = categoryTotal.value
  if (total <= 0) return ''
  let passed = 0
  const stops = categoryData.value.map(item => {
    const from = (passed / total) * 360
    passed += item.value
    const to = (passed / total) * 360
    return `${item.color} ${from}deg ${to}deg`
  })
  return `conic-gradient(${stops.join(', ')})`
})

function countText(value: number | null): string {
  if (value === null || value === undefined) return '—'
  return value.toLocaleString()
}

function mapCategoryData(data: CategoryDistributionItem[]): { name: string; value: number; color: string }[] {
  return data.map((item, index) => ({
    name: item.categoryName,
    value: item.count,
    color: chartColors[index % chartColors.length]
  }))
}

function resetAll() {
  dashboardState.value = 'idle'
  emptyLine.value = ''
  readError.value = ''
  stats.totalArticles = null
  stats.totalCases = null
  stats.todayActiveUsers = null
  categoryData.value = []
  pieState.value = 'idle'
  pieError.value = ''
}

async function loadDashboard(tenantId: number) {
  dashboardState.value = 'loading'
  try {
    const res = await operationApi.getDashboard(tenantId)
    if (!res) {
      dashboardState.value = 'failed'
      readError.value = '后端一个字没回'
      return
    }
    // 「这一家读不到」与「这一家什么都没干」是两件事，后端分两格说，界面分开念
    if (res.tenantUnreadable) {
      dashboardState.value = 'unreadable'
      emptyLine.value = res.emptyLine || '这一家读不到'
      return
    }
    dashboardState.value = 'ok'
    stats.totalArticles = res.keyMetrics?.totalArticles ?? 0
    stats.totalCases = res.keyMetrics?.totalCases ?? 0
    stats.todayActiveUsers = res.today?.activeUsers ?? 0
  } catch (error) {
    logError('operation/operation-dashboard-view', '加载看板数据失败', error)
    dashboardState.value = 'failed'
    readError.value = describeHttpError(error)
  }
}

async function loadCategoryDistribution(tenantId: number) {
  pieState.value = 'loading'
  pieError.value = ''
  try {
    const res = await operationApi.getCategoryDistribution(tenantId)
    categoryData.value = mapCategoryData((res || []) as CategoryDistributionItem[])
    pieState.value = 'ok'
  } catch (error) {
    logError('operation/operation-dashboard-view', '加载分类分布失败', error)
    categoryData.value = []
    pieState.value = 'failed'
    pieError.value = describeHttpError(error)
  }
}

async function loadAllData() {
  const tenantId = requestedTenantId.value
  resetAll()
  if (tenantId === null) return

  loading.value = true
  try {
    await loadDashboard(tenantId)
    // 这一家读不到就别再往下问：栏目分布只会回空数组，摆出来的「没有数据」是假的
    if (dashboardState.value !== 'ok') return
    await loadCategoryDistribution(tenantId)
  } finally {
    loading.value = false
  }
}

watch(requestedTenantId, () => {
  loadAllData()
})

onMounted(() => {
  loadAllData()
})
</script>

<style scoped lang="less">
.operation-dashboard-page {
  width: 100%;
}

.scope-alert {
  margin-bottom: 16px;
}

.stat-card {
  transition: all 0.3s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 16px;
}

.stat-icon {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  color: #fff;
}

.stat-info {
  flex: 1;
}

.stat-value {
  font-size: var(--admin-font-size-display);
  font-weight: 600;
  color: var(--admin-text-primary);
  line-height: 1.2;
}

.stat-title {
  font-size: var(--admin-font-size-body);
  color: var(--admin-text-muted);
  margin-top: 4px;
}

.metric-footnote {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  margin-bottom: 16px;
}

.chart-state {
  width: 100%;
  align-self: center;
  text-align: center;
  color: var(--admin-text-muted);
  line-height: 1.8;
}

.pie-placeholder {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 20px 0;
  min-height: 260px;
  max-width: 640px;
}

.pie-chart {
  width: 120px;
  height: 120px;
  flex: 0 0 auto;
  border-radius: 50%;
  /* 兜底：数据没到时是一块灰饼，不是模板里那五段固定颜色 */
  background: var(--admin-border-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;

  &::before {
    content: '';
    position: absolute;
    width: 80px;
    height: 80px;
    background: var(--admin-surface);
    border-radius: 50%;
  }
}

.pie-center {
  position: relative;
  z-index: 1;
  text-align: center;
}

.pie-total {
  font-size: var(--admin-font-size-display);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.pie-label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.pie-legend {
  flex: 1;
  min-width: 0;
}

.legend-item {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
  font-size: var(--admin-font-size-body);

  &:last-child {
    margin-bottom: 0;
  }
}

.legend-color {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  margin-right: 8px;
}

.legend-name {
  flex: 1;
  color: var(--admin-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-value {
  font-weight: 500;
  color: var(--admin-text-primary);
}
</style>
