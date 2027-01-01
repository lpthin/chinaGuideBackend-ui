<template>
  <div class="billing-stats-page">
    <PageTitle>
      <template #extra>
        <div class="header-tools">
          <UiPopover v-model:open="rangeOpen" placement="bottom-end" :width="264" aria-label="时间范围">
            <template #trigger="{ open: isOpen }">
              <button
                type="button"
                class="glass-control"
                :class="{ 'is-active': isOpen }"
                :aria-expanded="isOpen"
                aria-haspopup="dialog"
              >
                <span>时间范围 · {{ trendPeriodLabel }}</span>
                <DownOutlined class="glass-control__chev" />
              </button>
            </template>
            <div class="popover-panel">
              <div class="popover-panel__head">
                <strong>时间范围</strong>
                <small>只作用于「消费趋势」的取数区间</small>
              </div>
              <UiSegmented
                :model-value="trendPeriod"
                :options="trendPeriodOptions"
                size="md"
                aria-label="消费趋势时间范围"
                @update:model-value="onTrendPeriodChange"
              />
              <p class="popover-note">
                趋势图按所选天数向 /billing/stats/trend 取数（近 7 / 30 / 90 天）；本月、上月这类指标来自自然月统计口径，不随这里变化。
              </p>
              <div class="popover-panel__foot">
                <button type="button" class="ghost-control" @click="rangeOpen = false">收起</button>
              </div>
            </div>
          </UiPopover>

          <UiPopover v-model:open="exportOpen" placement="bottom-end" :width="292" aria-label="导出设置">
            <template #trigger="{ open: isOpen }">
              <button
                type="button"
                class="glass-control"
                :class="{ 'is-active': isOpen }"
                :aria-expanded="isOpen"
                aria-haspopup="dialog"
                :disabled="!hasAnyExportData"
              >
                <DownloadOutlined />
                <span>导出</span>
                <DownOutlined class="glass-control__chev" />
              </button>
            </template>
            <div class="popover-panel">
              <div class="popover-panel__head">
                <strong>导出设置</strong>
                <small>用这一屏已取到的真实数据生成 CSV</small>
              </div>
              <div class="export-options">
                <label v-for="option in exportOptions" :key="option.key" class="export-option">
                  <input
                    v-model="option.enabled"
                    type="checkbox"
                    :disabled="!hasExportData(option.key)"
                  />
                  <span>{{ option.label }}</span>
                  <em>{{ exportRowCount(option.key) }} 条</em>
                </label>
              </div>
              <p class="popover-note">只导出当前已加载的数据，不会另发请求，也不会改后端任何状态。</p>
              <div class="popover-panel__foot">
                <button type="button" class="ghost-control" @click="exportOpen = false">取消</button>
                <button
                  type="button"
                  class="primary-control"
                  :disabled="exporting || !canExport"
                  :aria-busy="exporting || undefined"
                  @click="handleExport"
                >
                  <span v-if="exporting" class="btn-spinner" aria-hidden="true" />
                  {{ exporting ? '导出中…' : '导出 CSV' }}
                </button>
              </div>
            </div>
          </UiPopover>

          <button type="button" class="glass-control" @click="billingSheetOpen = true">
            <InfoCircleOutlined />
            <span>计费口径</span>
          </button>
        </div>
      </template>
    </PageTitle>

    <!-- 这一屏每一个数都是按客户分开记的。不写清是谁的账，读的人会把「登录账号所属那一家」的数
         当成自己正在看的那一家（改前超管没选客户时，屏上悄悄摆的就是 admin 账号名下租户 1 的账）。 -->
    <div class="scope-line" data-testid="scope-line">{{ scopeSentence }}</div>
    <div v-if="unreadableLine" class="scope-line scope-line--warn" data-testid="backend-reason">
      {{ unreadableLine }}
    </div>
    <div v-else-if="statsError" class="scope-line scope-line--warn" data-testid="backend-reason">
      本月消费那几张卡这次没取到：{{ statsError }}
    </div>

    <StateBlock
      v-if="requestedTenantId === null"
      state="not-measured"
      title="还没有选定客户"
      detail="消费是一户一本地记的，这一屏没有「全平台合计」这一格。"
      next="在页面顶部的客户切换里选一家客户，这里才摆那一家自己的数。"
    />

    <a-spin v-else :spinning="loading">
      <div class="stats-body">
        <!-- 指标条：总消费（累计，取自 /billing/stats 的 totalExpense）+ 四张读数卡。
             .stat-value/.stat-trend/testid 是守卫测试的取数口，读数一律取自后端真回的字段，读不到摆「—」 -->
        <section class="metric-strip" aria-label="消费指标">
          <div class="metric-strip__head">
            <div class="metric-strip__total">
              <span class="metric-strip__caption">总消费（累计）</span>
              <strong class="metric-total">{{ fmtMoney(cards.totalExpense) }}</strong>
            </div>
            <span class="metric-strip__note">本月按自然月统计；日均与到月底是前端推算，不是账单数</span>
          </div>

          <div class="kpi-grid">
            <div class="stat-tile">
              <div class="stat-label">本月消费</div>
              <div class="stat-value" data-testid="card-this-month">{{ fmtMoney(cards.thisMonth) }}</div>
              <div class="stat-trend" :class="growthClass">
                <span v-if="growthArrow" :data-testid="'growth-' + growthClass">
                  <ArrowUpOutlined v-if="growthArrow === 'up'" />
                  <ArrowDownOutlined v-else />
                  {{ growthText }}
                </span>
                <span v-else class="trend-label" data-testid="growth-line">{{ growthText }}</span>
                <span v-if="growthArrow" class="trend-label">较上月</span>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">上月消费</div>
              <div class="stat-value" data-testid="card-last-month">{{ fmtMoney(cards.lastMonth) }}</div>
              <div class="stat-trend">
                <span class="trend-label">账单数量: {{ fmtCount(cards.lastMonthInvoices) }}</span>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">日均消费</div>
              <div class="stat-value" data-testid="card-daily">{{ fmtMoney(cards.averageDaily) }}</div>
              <div class="stat-trend">
                <span class="trend-label" data-testid="card-projected">{{ projectedLine }}</span>
              </div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">待付账单</div>
              <div class="stat-value" data-testid="card-pending">{{ fmtCount(cards.pendingInvoices) }}</div>
              <div class="stat-trend">
                <span class="trend-label">待付金额: {{ fmtMoney(cards.pendingAmount) }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- 主区：左 2/3 消费趋势，右 1/3 类别占比列表 -->
        <div class="main-grid">
          <a-card title="消费趋势" :bordered="false" class="trend-card">
            <template #extra>
              <span class="card-extra-text">{{ trendPeriodLabel }}</span>
            </template>
            <StateBlock v-if="blockState('trend')" v-bind="blockAttrs('trend')" />
            <div
              v-show="!blockState('trend')"
              ref="trendChartRef"
              class="chart-container"
              :class="{ 'is-fading': trendFading }"
            ></div>
          </a-card>

          <UiCard class="ratio-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">类别占比</h3>
                <p class="panel-sub">按产品类别统计的消费金额与占比</p>
              </div>
            </template>
            <StateBlock v-if="blockState('breakdown')" v-bind="blockAttrs('breakdown')" />
            <ul v-show="!blockState('breakdown')" class="ratio-list">
              <li
                v-for="(item, index) in breakdownData"
                :key="item.productType || item.productName || index"
                class="ratio-item"
              >
                <div class="ratio-line">
                  <span class="ratio-name" :title="item.productName">{{ item.productName }}</span>
                  <span class="ratio-amount">¥{{ formatAmount(item.amount) }}</span>
                </div>
                <div class="ratio-bar">
                  <i :style="{ width: `${ratioPercent(item)}%` }"></i>
                </div>
                <div class="ratio-meta">
                  <span>{{ item.productType || '未分类' }}</span>
                  <span class="ratio-pct">{{ fmtPercent(ratioPercent(item)) }}</span>
                </div>
              </li>
            </ul>
          </UiCard>
        </div>

        <!-- 最近消费记录：取消费趋势区间内的最新几条（真实按天记录），完整记录进右侧抽屉 -->
        <UiCard class="recent-card" padding="md">
          <template #header>
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">最近消费记录</h3>
                <p class="panel-sub">消费趋势区间内的最新几条按天记录，完整记录进右侧抽屉</p>
              </div>
              <button
                type="button"
                class="ghost-control"
                :disabled="trendData.length === 0"
                @click="openDetailDrawer"
              >
                查看全部
              </button>
            </div>
          </template>
          <div v-if="recentNotice" class="recent-empty">
            <UiEmpty size="sm" :title="recentNotice.title" :description="recentNotice.desc" />
          </div>
          <ul v-else class="recent-list">
            <li v-for="(row, index) in recentRecords" :key="`${row.date}-${index}`" class="recent-row">
              <span class="recent-date">{{ row.date }}</span>
              <span class="recent-amount">¥{{ formatAmount(row.amount) }}</span>
            </li>
          </ul>
        </UiCard>

        <!-- 服务用量排行 + 月度消费对比 -->
        <div class="sub-grid">
          <UiCard class="rank-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">服务用量排行</h3>
                <p class="panel-sub">按业务类型汇总的调用量与消费金额</p>
              </div>
            </template>
            <StateBlock v-if="blockState('topServices')" v-bind="blockAttrs('topServices')" />
            <a-list v-show="!blockState('topServices')" :data-source="topServicesData" :split="false">
              <template #renderItem="{ item, index }">
                <a-list-item>
                  <div class="service-item">
                    <div class="service-rank" :class="`rank-${index + 1}`">{{ index + 1 }}</div>
                    <div class="service-info">
                      <div class="service-name">{{ item.name }}</div>
                      <div class="service-usage">{{ item.usage }} {{ item.unit }}</div>
                    </div>
                    <div class="service-amount">
                      <span class="amount">¥{{ formatAmount(item.amount) }}</span>
                      <div class="progress-bar">
                        <div
                          class="progress-inner"
                          :style="{ width: `${Math.min(100, Math.max(0, item.percent || 0))}%` }"
                        ></div>
                      </div>
                    </div>
                  </div>
                </a-list-item>
              </template>
            </a-list>
          </UiCard>

          <UiCard class="compare-card" padding="md">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">月度消费对比</h3>
                <p class="panel-sub">今年与去年同月消费金额对比</p>
              </div>
            </template>
            <StateBlock v-if="blockState('compare')" v-bind="blockAttrs('compare')" />
            <div v-show="!blockState('compare')" ref="compareChartRef" class="chart-container chart-container--compare"></div>
          </UiCard>
        </div>
      </div>
    </a-spin>

    <!-- 完整消费明细：右侧玻璃抽屉 -->
    <UiDrawer
      v-model:open="detailDrawerOpen"
      title="完整消费明细"
      :subtitle="detailSubtitle"
      :width="440"
    >
      <div class="drawer-summary">
        <div class="drawer-summary__cell">
          <small>区间内合计</small>
          <strong>{{ fmtMoney(trendTotal) }}</strong>
        </div>
        <div class="drawer-summary__cell">
          <small>记录条数</small>
          <strong>{{ trendData.length }}</strong>
        </div>
      </div>
      <div v-if="trendData.length === 0" class="drawer-empty">
        <UiEmpty
          size="sm"
          title="这个区间里还没有消费记录"
          description="换一个更长的时间范围，或在页面顶部切换客户后再看"
        />
      </div>
      <ul v-else class="drawer-list">
        <li v-for="(row, index) in trendDataDesc" :key="`${row.date}-${index}`" class="drawer-row">
          <span class="drawer-row__date">{{ row.date }}</span>
          <span class="drawer-row__amount">¥{{ formatAmount(row.amount) }}</span>
        </li>
      </ul>
    </UiDrawer>

    <!-- 计费口径：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="billingSheetOpen"
      title="计费口径"
      :width="520"
      confirm-text="知道了"
      @confirm="billingSheetOpen = false"
    >
      <section class="sheet-section">
        <h4 class="sheet-section__label">这一屏每个数从哪来</h4>
        <dl class="rule-list">
          <div class="rule-row">
            <dt>数据归属</dt>
            <dd>{{ scopeSentence }}</dd>
          </div>
          <div class="rule-row">
            <dt>总消费（累计）</dt>
            <dd>取自消费统计接口返回的累计消费字段，与余额里的收支不是同一本账；读不到时摆「—」。</dd>
          </div>
          <div class="rule-row">
            <dt>本月 / 上月消费</dt>
            <dd>来自消费统计接口的自然月汇总；环比 = 本月较上月涨跌，上月为 0 时后端不返回百分比，界面写「上月没有消费，比不出涨跌」。</dd>
          </div>
          <div class="rule-row">
            <dt>日均消费</dt>
            <dd>本月消费 ÷ 本月已过天数，属于前端推算，不是账单上的数。</dd>
          </div>
          <div class="rule-row">
            <dt>预计月底</dt>
            <dd>日均 × 本月自然天数（大小月按实际天数），同样是推算，不是账单数。</dd>
          </div>
          <div class="rule-row">
            <dt>待付账单</dt>
            <dd>未支付账单的张数与金额，来自同一份消费统计回包。</dd>
          </div>
          <div class="rule-row">
            <dt>消费趋势</dt>
            <dd>按所选时间范围（近 7 / 30 / 90 天）取按天消费金额；切换范围会重新取数并淡入图表。</dd>
          </div>
          <div class="rule-row">
            <dt>类别占比</dt>
            <dd>按产品类别汇总的消费金额与占比，口径为该客户的全部消费流水。</dd>
          </div>
          <div class="rule-row">
            <dt>服务用量排行</dt>
            <dd>按业务类型汇总的调用量与消费金额，口径为该客户的全部消费流水。</dd>
          </div>
          <div class="rule-row">
            <dt>月度消费对比</dt>
            <dd>近 6 个月今年与去年同月的消费金额对比。</dd>
          </div>
          <div class="rule-row">
            <dt>读不到 ≠ 没有消费</dt>
            <dd>选中的身份在计费表里没有行时，界面摆「—」并原样显示后端给的成因，不会摆成 0，也不会说「没有消费」。</dd>
          </div>
        </dl>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  ArrowUpOutlined,
  ArrowDownOutlined,
  DownOutlined,
  DownloadOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons-vue'
import { topServicesApi, statsApi } from '../../api/billing'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { PH_DASH } from '../../utils/display'
import StateBlock from '../../components/StateBlock.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiDrawer, UiSheet, UiPopover, UiEmpty } from '../../components/ui'

const authStore = useAuthStore()

const loading = ref(false)
const trendPeriod = ref('30')

const TREND_PERIOD_OPTIONS = [
  { label: '近7天', value: '7' },
  { label: '近30天', value: '30' },
  { label: '近90天', value: '90' },
]
const trendPeriodOptions = TREND_PERIOD_OPTIONS
const trendPeriodLabel = computed(
  () => TREND_PERIOD_OPTIONS.find(option => option.value === trendPeriod.value)?.label ?? '近30天'
)

const rangeOpen = ref(false)
const exportOpen = ref(false)
const billingSheetOpen = ref(false)
const detailDrawerOpen = ref(false)
const exporting = ref(false)
const trendFading = ref(false)

const trendChartRef = ref<HTMLElement>()
const compareChartRef = ref<HTMLElement>()

let trendChart: ECharts | null = null
let compareChart: ECharts | null = null

/**
 * 这一屏的数属于谁。
 *
 * 改前五个加载函数都写的是 `authStore.selectedTenantId || authStore.tenantId`，而 `tenantId`
 * 这个 getter 在没人选客户时回的是 `user.tenantId || 1`——超管打开这一屏，屏上摆的其实是
 * admin 账号名下那一家的账，界面上一个字不提。现在超管没选客户就不取数，把「还没选定客户」当面说出来。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeSentence = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，下面不摆任何一家的数。'
      : '登录信息里没有客户编号，下面不摆数。'
  }
  const code = authStore.selectedTenantCode
  const who = authStore.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的账，按自然月计；这一屏没有跨客户合计。`
})

type StatsState = 'idle' | 'ok' | 'failed' | 'unreadable'

/** 指标读数的唯一出处：本月/上月/账单数/总消费都从 `/billing/stats` 一格一格来；读不到或没取到一律 null（界面摆「—」） */
const cards = reactive({
  totalExpense: null as number | null,
  thisMonth: null as number | null,
  lastMonth: null as number | null,
  growth: null as number | null,
  lastMonthInvoices: null as number | null,
  pendingInvoices: null as number | null,
  pendingAmount: null as number | null,
  averageDaily: null as number | null,
  projected: null as number | null,
  daysElapsed: 0,
})

const statsState = ref<StatsState>('idle')
const statsError = ref<string | null>(null)
const tenantUnreadable = ref(false)
/** 成因那句话只用后端那一份原文（`EmptyResultReasons`），界面不抄第二份 */
const unreadableLine = ref<string | null>(null)

type SectionKey = 'trend' | 'breakdown' | 'topServices' | 'compare'

const sectionNames: Record<SectionKey, string> = {
  trend: '消费趋势',
  breakdown: '消费构成',
  topServices: '服务用量排行',
  compare: '月度消费对比',
}

/** 哪一块是「这次没取到」，存的是失败原因原文；null 表示这一发没失败 */
const failed = reactive<Record<SectionKey, string | null>>({
  trend: null,
  breakdown: null,
  topServices: null,
  compare: null,
})

/** 「真的没有」那一档各块各有各的说法，因为四块取的期间口径不一样（趋势看区间、构成看全部流水） */
const EMPTY_LINES: Record<SectionKey, string> = {
  trend: '这个区间里没有消费记录',
  breakdown: '这一家还没有按产品分开记的消费流水',
  topServices: '这一家还没有按业务类型记的消费流水',
  compare: '今年和去年都没有月度消费',
}

const topServicesData = ref<any[]>([])

const trendData = ref<{ date: string; amount: number }[]>([])

const breakdownData = ref<{ productType: string; productName: string; amount: number; percentage: number | null }[]>([])

const monthlyCompareData = ref<{ months: string[]; currentYear: number[]; lastYear: number[] }>({
  months: [],
  currentYear: [],
  lastYear: [],
})

function formatAmount(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 读不到 / 没取到 = 「—」，不是 0：¥0.00 与「这一家在这库里没有身份」以前长得一模一样 */
function fmtMoney(value: number | null): string {
  return value === null ? PH_DASH : `¥${formatAmount(value)}`
}

function fmtCount(value: number | null): string {
  return value === null ? PH_DASH : String(value)
}

/** 百分比读数：整数不拖 .0（100 就是 100%，不是 100.0%），非整数留一位小数 */
function fmtPercent(value: number): string {
  if (!Number.isFinite(value)) return PH_DASH
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function errorMessage(error: unknown): string {
  return (error as Error | null)?.message || '无法连接服务器，请确认后端已启动'
}

/** 本月已过几天、这个月一共几天：日均与「照此到月底」都靠这两个数，写死 30 天会在大小月两头骗人 */
function daysInCurrentMonth(): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
}

const growthArrow = computed(() => {
  if (statsState.value !== 'ok' || cards.growth === null) return null
  return cards.growth >= 0 ? 'up' : 'down'
})

const growthClass = computed(() => (growthArrow.value === 'down' ? 'down' : growthArrow.value === 'up' ? 'up' : ''))

const growthText = computed(() => {
  if (growthArrow.value) return `${Math.abs(cards.growth as number).toFixed(1)}%`
  if (statsState.value === 'unreadable') return '这一家读不到，比不出涨跌'
  if (statsState.value === 'failed') return '这次没取到，比不出涨跌'
  return '上月没有消费，比不出涨跌'
})

const projectedLine = computed(() => {
  if (cards.projected === null || cards.averageDaily === null) {
    return `本月日均与到月底推算: ${PH_DASH}`
  }
  return `本月已过 ${cards.daysElapsed} 天；照这个平均到月底约 ${fmtMoney(cards.projected)}（推算，不是账单数）`
})

/** 类别占比：后端给了 percentage 就用它，没给就按金额在合计里的份额算（真实数据，不编数） */
const breakdownTotal = computed(() =>
  breakdownData.value.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0)
)

function ratioPercent(item: { amount: number; percentage: number | null }): number {
  if (typeof item.percentage === 'number' && Number.isFinite(item.percentage)) {
    return Math.max(0, Math.min(100, item.percentage))
  }
  if (breakdownTotal.value <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((item.amount / breakdownTotal.value) * 1000) / 10))
}

/** 最近消费记录：取消费趋势区间内最新的 6 条按天记录（真实数据） */
const recentRecords = computed(() => trendData.value.slice(-6).reverse())
const trendDataDesc = computed(() => [...trendData.value].reverse())
const trendTotal = computed(() =>
  trendData.value.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0)
)
const detailSubtitle = computed(
  () => `消费趋势 · ${trendPeriodLabel.value} · 共 ${trendData.value.length} 条按天记录`
)

/** 最近消费记录卡的空/错态用轻量空态块（不是 StateBlock：StateBlock 只留给四块取数口，测试按它计数） */
const recentNotice = computed<{ title: string; desc: string } | null>(() => {
  const state = blockState('trend')
  if (state === 'unreadable') {
    return { title: '这一家读不到，不是没有消费', desc: '上面那句是后端给的成因。' }
  }
  if (state === 'error') {
    return { title: '最近消费记录没取到', desc: failed.trend ?? '' }
  }
  if (state === 'empty') {
    return { title: '这个区间里还没有消费记录', desc: '想看这一家花过什么，页面顶部先切到这一家，再去「我的钱包」那一屏看「消费明细」那张卡' }
  }
  return null
})

function openDetailDrawer() {
  detailDrawerOpen.value = true
}

function onTrendPeriodChange(value: string | number) {
  trendPeriod.value = String(value)
}

/** 导出设置：只把这一屏已经取到的真实数据拼成 CSV，不另发请求、不发明字段 */
type ExportKey = 'trend' | 'breakdown' | 'topServices' | 'compare'

const exportOptions = reactive<{ key: ExportKey; label: string; enabled: boolean }[]>([
  { key: 'trend', label: '消费趋势（按天）', enabled: true },
  { key: 'breakdown', label: '类别占比', enabled: true },
  { key: 'topServices', label: '服务用量排行', enabled: true },
  { key: 'compare', label: '月度消费对比', enabled: true },
])

function exportRowCount(key: ExportKey): number {
  if (key === 'trend') return trendData.value.length
  if (key === 'breakdown') return breakdownData.value.length
  if (key === 'topServices') return topServicesData.value.length
  return monthlyCompareData.value.months.length
}

function hasExportData(key: ExportKey): boolean {
  return exportRowCount(key) > 0
}

const hasAnyExportData = computed(() => exportOptions.some(option => hasExportData(option.key)))
const canExport = computed(() => exportOptions.some(option => option.enabled && hasExportData(option.key)))

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function buildExportCsv(): string {
  const enabled = (key: ExportKey) => exportOptions.some(option => option.key === key && option.enabled)
  const blocks: string[] = []
  const addBlock = (title: string, header: string[], rows: unknown[][]) => {
    if (rows.length === 0) return
    blocks.push(
      [`# ${title}`, header.map(csvCell).join(','), ...rows.map(row => row.map(csvCell).join(','))].join('\n')
    )
  }

  if (enabled('trend')) {
    addBlock(
      '消费趋势（按天）',
      ['日期', '消费金额（元）'],
      trendData.value.map(row => [row.date, row.amount])
    )
  }
  if (enabled('breakdown')) {
    addBlock(
      '类别占比',
      ['产品类别', '产品名称', '消费金额（元）', '占比'],
      breakdownData.value.map(item => [
        item.productType,
        item.productName,
        item.amount,
        fmtPercent(ratioPercent(item)),
      ])
    )
  }
  if (enabled('topServices')) {
    addBlock(
      '服务用量排行',
      ['服务名称', '用量', '单位', '消费金额（元）', '占比'],
      topServicesData.value.map(item => [item.name, item.usage, item.unit, item.amount, item.percent])
    )
  }
  if (enabled('compare')) {
    const { months, currentYear, lastYear } = monthlyCompareData.value
    addBlock(
      '月度消费对比',
      ['月份', '今年（元）', '去年（元）'],
      months.map((month, index) => [month, currentYear[index] ?? '', lastYear[index] ?? ''])
    )
  }
  return blocks.join('\n\n')
}

function downloadCsv(csv: string) {
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const tenantId = requestedTenantId.value
  const code = authStore.selectedTenantCode || (tenantId !== null ? `tenant-${tenantId}` : 'tenant')
  link.href = url
  link.download = `消费统计-${code}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

async function handleExport() {
  if (exporting.value || !canExport.value) return
  exporting.value = true
  try {
    await nextTick()
    const csv = buildExportCsv()
    if (!csv) {
      message.warning('当前没有可导出的数据')
      return
    }
    downloadCsv(csv)
    exportOpen.value = false
    message.success('已导出当前消费数据')
  } catch (error) {
    logError('billing/billing-stats-view', 'Failed to export stats csv:', error)
    message.error('导出失败，请稍后重试')
  } finally {
    exporting.value = false
  }
}

function rowCount(key: SectionKey): number {
  if (key === 'trend') return trendData.value.length
  if (key === 'breakdown') return breakdownData.value.length
  if (key === 'topServices') return topServicesData.value.length
  return monthlyCompareData.value.months.length
}

/**
 * 四块图/列表各摆哪一态。顺序不能反：读不到压过失败，失败压过「真的没有」——
 * 一家在库里没有身份时，后端那些相加查询照样回得出空数组，摆成「没有消费」就是谎报。
 */
function blockState(key: SectionKey): 'unreadable' | 'error' | 'empty' | null {
  if (tenantUnreadable.value) return 'unreadable'
  if (failed[key]) return 'error'
  return rowCount(key) === 0 ? 'empty' : null
}

/** StateBlock 的那三格；类型写全是为了 `v-bind` 过去时 `state` 不许丢 */
interface BlockAttrs {
  state: 'empty' | 'error' | 'not-measured'
  title?: string
  detail?: string
  next?: string
}

function blockAttrs(key: SectionKey): BlockAttrs {
  const state = blockState(key)
  if (state === 'unreadable') {
    return {
      state: 'error',
      title: '这一家读不到，不是没有消费',
      detail: `${sectionNames[key]}没有归属：上面那句是后端给的成因。`,
      next: '在页面顶部的客户切换里换一家真实存在的客户',
    }
  }
  if (state === 'error') {
    return { state: 'error', detail: failed[key] ?? undefined }
  }
  return {
    state: 'empty',
    title: EMPTY_LINES[key],
    next: '想看这一家花过什么，页面顶部先切到这一家，再去「我的钱包」那一屏看「消费明细」那张卡',
  }
}

async function initTrendChart() {
  // 这一态是空态/失败/读不到时不许画图：容器此刻是 display:none，echarts 会把它记成 0 宽
  if (blockState('trend')) return
  if (!trendChartRef.value) return
  const echarts = await loadECharts()
  if (blockState('trend') || !trendChartRef.value) return

  if (!trendChart) {
    trendChart = echarts.init(trendChartRef.value)
  }

  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const data = params[0]
        return `${data.name}<br/>消费金额: ¥${formatAmount(data.value)}`
      },
    },
    grid: {
      left: 8,
      right: 16,
      top: 16,
      bottom: 4,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendData.value.map(d => d.date),
      axisLine: {
        lineStyle: { color: 'rgba(60, 60, 67, 0.18)' },
      },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 },
      splitLine: {
        lineStyle: { color: 'rgba(60, 60, 67, 0.1)' },
      },
    },
    series: [
      {
        name: '消费金额',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        data: trendData.value.map(d => d.amount),
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(0, 113, 236, 0.24)' },
            { offset: 1, color: 'rgba(0, 113, 236, 0.03)' },
          ]),
        },
        lineStyle: {
          width: 2,
          color: '#0071ec',
        },
        itemStyle: {
          color: '#0071ec',
        },
      },
    ],
  }

  trendChart.setOption(option)
}

async function initCompareChart() {
  if (blockState('compare')) return
  if (!compareChartRef.value) return
  const echarts = await loadECharts()
  if (blockState('compare') || !compareChartRef.value) return

  if (!compareChart) {
    compareChart = echarts.init(compareChartRef.value)
  }

  const { months, currentYear, lastYear } = monthlyCompareData.value

  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
      },
      formatter: (params: any) => {
        let result = params[0].name + '<br/>'
        params.forEach((item: any) => {
          result += `${item.marker} ${item.seriesName}: ¥${formatAmount(item.value)}<br/>`
        })
        return result
      },
    },
    legend: {
      data: ['今年', '去年'],
      top: 0,
      left: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16,
      textStyle: { color: 'rgba(60, 60, 67, 0.73)', fontSize: 11.5 },
    },
    grid: {
      left: 8,
      right: 16,
      top: 36,
      bottom: 4,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: months,
      axisLine: {
        lineStyle: { color: 'rgba(60, 60, 67, 0.18)' },
      },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(60, 60, 67, 0.5)', fontSize: 11 },
      splitLine: {
        lineStyle: { color: 'rgba(60, 60, 67, 0.1)' },
      },
    },
    series: [
      {
        name: '今年',
        type: 'bar',
        data: currentYear,
        itemStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: '#0071ec' },
            { offset: 1, color: '#6aa9ff' },
          ]),
          borderRadius: [4, 4, 0, 0],
        },
      },
      {
        name: '去年',
        type: 'bar',
        data: lastYear,
        itemStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: '#c7c7cc' },
            { offset: 1, color: '#e5e5ea' },
          ]),
          borderRadius: [4, 4, 0, 0],
        },
      },
    ],
  }

  compareChart.setOption(option)
}

function handleResize() {
  trendChart?.resize()
  compareChart?.resize()
}

watch(trendPeriod, () => {
  loadTrendData()
})

watch(
  () => authStore.selectedTenantId,
  () => {
    loadAllData()
  }
)

async function loadTrendData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  failed.trend = null
  trendFading.value = true

  try {
    const res = await statsApi.getTrend(tenantId, parseInt(trendPeriod.value, 10))
    trendData.value = Array.isArray(res) ? res : []
    await initTrendChart()
  } catch (error) {
    trendData.value = []
    failed.trend = errorMessage(error)
    logError('billing/billing-stats-view', 'Failed to load trend data:', error)
    message.error('加载消费趋势数据失败')
  }
  await nextTick()
  trendFading.value = false
  handleResize()
}

async function loadBreakdownData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  failed.breakdown = null

  try {
    const res = await statsApi.getBreakdown(tenantId)
    breakdownData.value = Array.isArray(res) ? res : []
  } catch (error) {
    breakdownData.value = []
    failed.breakdown = errorMessage(error)
    logError('billing/billing-stats-view', 'Failed to load breakdown data:', error)
    message.error('加载消费构成数据失败')
  }
}

async function loadMonthlyCompareData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  failed.compare = null

  try {
    const res = await statsApi.getMonthlyCompare(tenantId, 6)
    monthlyCompareData.value = res ?? { months: [], currentYear: [], lastYear: [] }
    await initCompareChart()
  } catch (error) {
    monthlyCompareData.value = { months: [], currentYear: [], lastYear: [] }
    failed.compare = errorMessage(error)
    logError('billing/billing-stats-view', 'Failed to load monthly compare data:', error)
    message.error('加载月度对比数据失败')
  }
  await nextTick()
  handleResize()
}

function clearCards() {
  cards.totalExpense = null
  cards.thisMonth = null
  cards.lastMonth = null
  cards.growth = null
  cards.lastMonthInvoices = null
  cards.pendingInvoices = null
  cards.pendingAmount = null
  cards.averageDaily = null
  cards.projected = null
  cards.daysElapsed = 0
  statsState.value = 'idle'
  statsError.value = null
  tenantUnreadable.value = false
  unreadableLine.value = null
}

/**
 * 统计头（四张卡的唯一出处）。
 *
 * @return 还要不要再去取下面四块图：这一家读不到时不用取——那些相加查询对一个不存在的租户
 *         照样回得出空数组，取回来摆的就是「这家没有消费」，而真相是「这家在这库里没有身份」。
 */
async function loadBillingStats(): Promise<boolean> {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return false
  clearCards()

  try {
    const res = await statsApi.getStats(tenantId)
    if (!res) return true

    if (res.tenantUnreadable) {
      statsState.value = 'unreadable'
      tenantUnreadable.value = true
      unreadableLine.value = res.emptyLine ?? null
      return false
    }

    statsState.value = 'ok'
    cards.totalExpense = asNumber(res.totalExpense)
    cards.thisMonth = asNumber(res.thisMonthExpense)
    cards.lastMonth = asNumber(res.lastMonthExpense)
    cards.growth = asNumber(res.monthOverMonthGrowth)
    cards.lastMonthInvoices = asNumber(res.lastMonthInvoices)
    cards.pendingInvoices = asNumber(res.pendingInvoices)
    cards.pendingAmount = asNumber(res.pendingAmount)
    cards.daysElapsed = new Date().getDate()
    // 日均与「照此到月底」是这一屏自己按本月已过天数算的两笔推算，后端没有这两个数；
    // 摆出去就得在卡片上写清算法，以前那句「预计月底: ¥X」让人以为是账单上的数。
    if (cards.thisMonth !== null) {
      cards.averageDaily = cards.thisMonth / cards.daysElapsed
      cards.projected = cards.averageDaily * daysInCurrentMonth()
    }
    return true
  } catch (error) {
    // 统计头没取到只糊掉这四张卡；四块图各有各的口，让它们各自报自己的成败
    statsState.value = 'failed'
    statsError.value = errorMessage(error)
    logError('billing/billing-stats-view', 'Failed to load billing stats:', error)
    return true
  }
}

async function loadTopServices() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) return
  failed.topServices = null

  try {
    const res = await topServicesApi.getTopServices(tenantId)
    topServicesData.value = Array.isArray(res) ? res : []
  } catch (error) {
    topServicesData.value = []
    failed.topServices = errorMessage(error)
    logError('billing/billing-stats-view', 'Failed to load top services:', error)
    message.error('加载Top服务数据失败')
  }
}

function clearSections() {
  trendData.value = []
  breakdownData.value = []
  topServicesData.value = []
  monthlyCompareData.value = { months: [], currentYear: [], lastYear: [] }
  ;(Object.keys(failed) as SectionKey[]).forEach(key => {
    failed[key] = null
  })
}

async function loadAllData() {
  if (requestedTenantId.value === null) {
    clearCards()
    clearSections()
    return
  }

  loading.value = true
  try {
    const shouldLoadSections = await loadBillingStats()
    if (shouldLoadSections) {
      await Promise.all([
        loadTrendData(),
        loadBreakdownData(),
        loadTopServices(),
        loadMonthlyCompareData(),
      ])
    } else {
      clearSections()
    }
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadAllData()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  trendChart?.dispose()
  compareChart?.dispose()
})

</script>

<style scoped lang="less">
.billing-stats-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

.header-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-active {
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
  }

  &__chev {
    flex: none;
    font-size: 10px;
    color: var(--ui-label-3);
  }
}

.ghost-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-btn);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease;

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.primary-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 14px;
  color: #ffffff;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-accent-fill);
  border: 0;
  border-radius: var(--ui-radius-btn);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-accent-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.btn-spinner {
  width: 11px;
  height: 11px;
  border: 1.6px solid rgba(255, 255, 255, 0.45);
  border-top-color: #ffffff;
  border-radius: var(--ui-radius-pill);
  animation: billing-stats-spin 0.7s linear infinite;
}

@keyframes billing-stats-spin {
  to {
    transform: rotate(360deg);
  }
}

.popover-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 4px 2px;

  &__head {
    display: flex;
    flex-direction: column;
    gap: 1px;

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
    }

    small {
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
    }
  }

  &__foot {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--ui-hairline);
  }
}

.popover-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.55;
}

.export-options {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.export-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 0 6px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  input {
    width: 14px;
    height: 14px;
    accent-color: var(--ui-accent);
    cursor: pointer;
  }

  em {
    margin-left: auto;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-style: normal;
    font-variant-numeric: tabular-nums;
  }

  &:hover {
    background: var(--ui-fill-hover);
  }
}

.scope-line {
  padding: 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);

  &--warn {
    color: var(--ui-orange-text);
  }
}

.stats-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.metric-strip {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.metric-strip__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 14px;
  padding: 0 2px;
}

.metric-strip__total {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
}

.metric-strip__caption {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.metric-total {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

.metric-strip__note {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.stat-tile {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--ui-shadow-popover);
  }
}

.stat-label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

.stat-trend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  padding-top: 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  border-top: 1px solid var(--ui-hairline);

  &.up {
    color: var(--ui-green-text);
  }

  &.down {
    color: var(--ui-danger-text);
  }

  .trend-label {
    color: var(--ui-label-2);
  }
}

.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.sub-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.trend-card {
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  :deep(.ant-card-head) {
    min-height: 46px;
    padding: 0 18px;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-card-head-title) {
    padding: 12px 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    letter-spacing: -0.015em;
  }

  :deep(.ant-card-extra) {
    padding: 0;
  }

  :deep(.ant-card-body) {
    padding: 16px 18px;
  }
}

.card-extra-text {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.panel-head {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.chart-container {
  width: 100%;
  height: 300px;
  opacity: 1;
  transition: opacity var(--ui-dur-fast) ease;

  &.is-fading {
    opacity: 0;
  }

  &--compare {
    height: 240px;
  }
}

.ratio-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ratio-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-height: var(--ui-row-height);
  padding: 8px 2px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }
}

.ratio-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.ratio-name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ratio-amount {
  flex: none;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ratio-bar {
  height: 5px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  i {
    display: block;
    height: 100%;
    background: var(--ui-accent);
    border-radius: var(--ui-radius-pill);
    transition: width var(--ui-dur-popover) var(--ui-ease-spring);
  }
}

.ratio-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.ratio-pct {
  color: var(--ui-label-2);
}

.recent-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--ui-row-height);
  padding: 0 2px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }
}

.recent-date {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-variant-numeric: tabular-nums;
}

.recent-amount {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.recent-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
}

.service-item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: var(--ui-row-height);
}

.service-rank {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.rank-1 {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &.rank-2,
  &.rank-3 {
    color: var(--ui-label);
    background: var(--ui-fill);
  }

  &.rank-4,
  &.rank-5 {
    color: var(--ui-label-3);
    background: transparent;
  }
}

.service-info {
  flex: 1;
  min-width: 0;
}

.service-name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.service-usage {
  margin-top: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.service-amount {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  min-width: 96px;

  .amount {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.progress-bar {
  width: 96px;
  height: 4px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
}

.progress-inner {
  height: 100%;
  background: var(--ui-accent);
  border-radius: var(--ui-radius-pill);
  transition: width var(--ui-dur-popover) var(--ui-ease-spring);
}

.drawer-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}

.drawer-summary__cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  small {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
  }

  strong {
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    font-variant-numeric: tabular-nums;
  }
}

.drawer-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.drawer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--ui-row-height);
  padding: 0 2px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  &__date {
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    font-variant-numeric: tabular-nums;
  }

  &__amount {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.drawer-empty {
  padding: 12px 0;
}

.sheet-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sheet-section__label {
  margin: 0 0 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.rule-list {
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.rule-row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 10px;
  padding: 9px 12px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  dt {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  dd {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
  }
}

@media (max-width: 1100px) {
  .main-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sub-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-tile,
  .chart-container,
  .ratio-bar i,
  .progress-inner,
  .glass-control,
  .ghost-control,
  .primary-control {
    transition: none;
  }

  .btn-spinner {
    animation: none;
  }
}
</style>
