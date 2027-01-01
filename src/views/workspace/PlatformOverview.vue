<script setup lang="ts">
/**
 * 超级管理员工作台（平台档：超管且没有选中客户）。
 *
 * 这一屏回答的是「平台现在怎么样」，不是「这一家客户效果怎么样」：
 * 数字带是跨客户合计；客户健康矩阵才是按客户拆开的那一份。
 * 点行只做一件事——把顶栏切到这家客户，随后由父级工作台换成租户视角。
 *
 * 页头（PageTitle + 平台档摘要）由父级 DashboardView 统一渲染，本组件不重复摆。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { InfoCircleOutlined, RightOutlined } from '@ant-design/icons-vue'
import { platformOverviewApi, type PlatformOverview, type PlatformTenantRow } from '../../api/platformOverview'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { UiCard, UiSegmented, UiSheet } from '../../components/ui'

const router = useRouter()
const auth = useAuthStore()

const days = ref(7)
const filter = ref<'all' | 'abnormal'>('all')
const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<PlatformOverview | null>(null)
const scopeOpen = ref(false)

const domains = [
  { key: 'customers', label: '客户与站点', route: 'workspace-sites', hint: '客户、站点与栏目' },
  { key: 'build', label: '建站', route: 'workspace-portal-wizard', hint: '需求单到转正的一条线' },
  { key: 'quality', label: '平台质量', route: 'workspace-portal-health', hint: '巡检、引用探测与改版' },
  { key: 'billing', label: '计费', route: 'workspace-billing-manage', hint: '账单、钱包与订单' },
  { key: 'ai', label: 'AI 配置', route: 'workspace-ai-models', hint: '模型、向量化与用量' },
  { key: 'system', label: '系统与告警', route: 'workspace-alert-center', hint: '账号权限、报警与待办' },
]

const dayOptions = [
  { label: '7天', value: 7 },
  { label: '30天', value: 30 },
  { label: '半年', value: 180 },
]

const tenants = computed(() => data.value?.tenants ?? [])
const abnormalCount = computed(() => tenants.value.filter(t => t.status === 'attention').length)
const visibleTenants = computed(() =>
  filter.value === 'abnormal' ? tenants.value.filter(t => t.status === 'attention') : tenants.value
)

const filterOptions = computed(() => [
  { label: '全部客户', value: 'all' },
  { label: `仅异常 ${abnormalCount.value}`, value: 'abnormal' },
])

const metrics = computed(() => data.value?.metrics ?? null)

async function load() {
  loading.value = true
  error.value = null
  try {
    data.value = await platformOverviewApi.get(days.value)
  } catch (e) {
    logError('workspace/platform-overview', '平台总览读取失败:', e)
    error.value = describeHttpError(e)
    data.value = null
  } finally {
    loading.value = false
  }
}

watch(days, load)
onMounted(load)

function setDays(value: string | number) {
  const next = Number(value)
  if (next === days.value) return
  days.value = next
}

function setFilter(value: string | number) {
  filter.value = value === 'abnormal' ? 'abnormal' : 'all'
}

function enterTenant(row: PlatformTenantRow) {
  auth.switchTenant(row.tenantId, row.tenantCode)
}

function go(route: string) {
  router.push({ name: route })
}

function fmtNum(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function fmtCost(value: number | null, unpriced: number): string {
  if (value === null || value === undefined) {
    return unpriced > 0 ? '未配价' : '¥0.00'
  }
  return `¥${Number(value).toFixed(2)}`
}

function statusText(row: PlatformTenantRow): string {
  return row.status === 'attention' ? '需关注' : '正常'
}
</script>

<template>
  <div class="platform-overview">
    <!-- 玻璃工具条：口径只在左一句，范围切换在右；口径长说明收进 Sheet -->
    <div class="po-toolbar">
      <div class="po-toolbar__row">
        <div class="po-scope">
          <InfoCircleOutlined class="po-scope__icon" />
          <span>平台口径：全部客户合计，不与单客户相加</span>
        </div>
        <span class="po-toolbar__spacer"></span>
        <button type="button" class="po-toolbar__link" @click="scopeOpen = true">口径说明</button>
        <UiSegmented
          :model-value="days"
          :options="dayOptions"
          size="md"
          aria-label="统计窗口"
          @update:model-value="setDays"
        />
      </div>
    </div>

    <div v-if="error" class="po-error">
      <span>读取失败：{{ error }}</span>
      <a-button size="small" @click="load">重试</a-button>
    </div>

    <template v-else>
      <!-- 四格纯白指标卡：不透明、不做毛玻璃；跨客户合计口径只在工具条与说明 Sheet 里讲 -->
      <section class="po-metrics" aria-label="平台数字带">
        <div v-if="loading && !metrics" class="po-skeleton">
          <i></i><i></i><i></i><i></i>
        </div>
        <template v-else-if="metrics">
          <UiCard radius="tile" padding="sm" class="po-kpi">
            <b>{{ fmtNum(metrics.activeTenants) }}</b>
            <span>在用客户</span>
            <em>本月新增 {{ fmtNum(metrics.newTenantsThisMonth) }}</em>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="po-kpi">
            <b>{{ fmtNum(metrics.onlineSites) }}</b>
            <span>在线站点</span>
            <em>占比 {{ Math.round(metrics.onlineRatio * 100) }}%</em>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="po-kpi">
            <b>{{ fmtNum(metrics.outputArticles) }}</b>
            <span>近 {{ days }} 天内容产出</span>
            <em>已发布 {{ fmtNum(metrics.outputPublished) }} 篇</em>
          </UiCard>
          <UiCard radius="tile" padding="sm" class="po-kpi po-kpi--cost">
            <b>{{ fmtCost(metrics.aiCost, metrics.aiUnpricedCalls) }}</b>
            <span>近 {{ days }} 天 AI 成本</span>
            <em v-if="metrics.aiUnpricedCalls > 0">{{ metrics.aiUnpricedCalls }} 次调用未配价</em>
            <em v-else>按模型单价估算</em>
          </UiCard>
        </template>
      </section>

      <div class="po-main">
        <!-- 主动作卡：客户健康矩阵，点一行直接切到这家客户 -->
        <UiCard padding="none" class="po-card po-health">
          <div class="po-card-head">
            <div class="po-card-title">
              <h3>客户健康矩阵</h3>
              <span class="po-caption">每行一家客户，异常行左侧有标记</span>
            </div>
            <UiSegmented
              :model-value="filter"
              :options="filterOptions"
              aria-label="客户筛选"
              @update:model-value="setFilter"
            />
          </div>

          <div v-if="loading && !data" class="po-table-skeleton">
            <i v-for="n in 4" :key="n"></i>
          </div>

          <div v-else-if="tenants.length === 0" class="po-empty">
            <p>还没有客户</p>
            <a @click="go('workspace-tenant')">新建第一家 <RightOutlined /></a>
          </div>

          <div v-else-if="visibleTenants.length === 0" class="po-empty po-empty--plain">
            <p>当前没有异常客户</p>
          </div>

          <div v-else class="po-table">
            <div class="po-thead">
              <span>客户</span>
              <span>已交付站</span>
              <span>近 {{ days }} 天浏览</span>
              <span>待审</span>
              <span>状态</span>
              <span aria-hidden="true"></span>
            </div>
            <div
              v-for="row in visibleTenants"
              :key="row.tenantId"
              class="po-row"
              :class="{ 'po-row--attention': row.status === 'attention' }"
              role="button"
              tabindex="0"
              :title="row.alerts.length ? row.alerts.join('、') : '切到这家客户'"
              @click="enterTenant(row)"
              @keydown.enter="enterTenant(row)"
            >
              <span class="po-row__name">{{ row.tenantName }}</span>
              <span class="po-cell">{{ row.siteCount === 0 ? '未交付' : fmtNum(row.siteCount) }}</span>
              <span class="po-cell">{{ fmtNum(row.pageViews) }}</span>
              <span class="po-cell">{{ fmtNum(row.pendingReviews) }}</span>
              <span class="po-row__status">
                <i class="po-dot" :class="{ 'po-dot--warn': row.status === 'attention' }"></i>
                {{ statusText(row) }}
              </span>
              <span class="po-row__go">切到这家 <RightOutlined /></span>
            </div>
          </div>
        </UiCard>

        <!-- 状态卡：待办与告警，为 0 也保留位置 -->
        <UiCard padding="none" class="po-card po-todos">
          <div class="po-card-head">
            <h3>待办与告警</h3>
            <span class="po-caption">为 0 也保留位置</span>
          </div>
          <button
            v-for="item in data?.todos ?? []"
            :key="item.key"
            type="button"
            class="po-todo"
            :class="{ 'is-zero': item.count === 0 }"
            @click="go(item.route)"
          >
            <span class="po-todo__label">{{ item.label }}</span>
            <span class="po-todo__count">{{ fmtNum(item.count) }}</span>
            <RightOutlined class="po-todo__go" />
          </button>
        </UiCard>
      </div>

      <UiCard padding="none" class="po-card po-pipeline">
        <div class="po-card-head">
          <h3>建站流水线</h3>
          <span class="po-caption">点任一段进对应列表</span>
        </div>
        <div class="po-stages">
          <template v-for="(stage, index) in data?.pipeline ?? []" :key="stage.key">
            <button type="button" class="po-stage" @click="go(stage.route)">
              <b>{{ fmtNum(stage.count) }}</b>
              <span>{{ stage.label }}</span>
            </button>
            <span v-if="index < (data?.pipeline.length ?? 0) - 1" class="po-stage__arrow" aria-hidden="true">→</span>
          </template>
        </div>
      </UiCard>

      <UiCard padding="none" class="po-card po-domains">
        <div class="po-card-head">
          <h3>六域快捷入口</h3>
          <span class="po-caption">平台管理侧边栏的六个分组</span>
        </div>
        <div class="po-domain-grid">
          <button
            v-for="domain in domains"
            :key="domain.key"
            type="button"
            class="po-domain"
            @click="go(domain.route)"
          >
            <span class="po-domain__label">{{ domain.label }}</span>
            <span class="po-domain__hint">{{ domain.hint }}</span>
          </button>
        </div>
      </UiCard>

      <UiCard padding="none" class="po-card po-audits">
        <div class="po-card-head">
          <h3>最近平台动作</h3>
          <span class="po-caption">审计流最近 10 条</span>
        </div>
        <div v-if="(data?.recentAudits.length ?? 0) === 0" class="po-empty po-empty--plain">
          <p>还没有平台动作记录</p>
        </div>
        <div v-else class="po-audit-table">
          <div class="po-audit-head">
            <span>时间</span><span>操作人</span><span>客户</span><span>动作</span><span>结果</span>
          </div>
          <div v-for="audit in data?.recentAudits ?? []" :key="audit.id" class="po-audit-row">
            <span class="po-audit__time">{{ audit.time }}</span>
            <span>{{ audit.username || '—' }}</span>
            <span>{{ audit.tenantName || '平台' }}</span>
            <span class="po-audit__action" :title="audit.action">{{ audit.action }}</span>
            <span :class="audit.result === '成功' ? 'po-result--ok' : 'po-result--fail'">{{ audit.result }}</span>
          </div>
        </div>
      </UiCard>
    </template>

    <!-- 口径说明：收纳长解释，首屏只留工具条一句 -->
    <UiSheet
      v-model:open="scopeOpen"
      title="平台口径说明"
      :width="480"
      confirm-text="知道了"
      :show-cancel="false"
      @confirm="scopeOpen = false"
    >
      <dl class="po-scope-list">
        <div class="po-scope-list__row">
          <dt>平台口径</dt>
          <dd>平台口径：全部客户合计，不与单客户相加；客户健康矩阵才是按客户拆开的那一份。</dd>
        </div>
        <div class="po-scope-list__row">
          <dt>数字带</dt>
          <dd>
            在用客户、在线站点、近 {{ days }} 天内容产出与近 {{ days }} 天 AI 成本；窗口内有未配价调用时 AI 成本显示「未配价」，不念成 ¥0.00。
          </dd>
        </div>
        <div class="po-scope-list__row">
          <dt>客户健康矩阵</dt>
          <dd>每行一家客户，异常行左侧有标记；点一行只做切到这家客户，随后由工作台换成租户视角。</dd>
        </div>
        <div class="po-scope-list__row">
          <dt>待办与告警</dt>
          <dd>为 0 也保留位置，点一项进入对应处理页。</dd>
        </div>
        <div class="po-scope-list__row">
          <dt>建站流水线</dt>
          <dd>从需求单到转正的一条线，点任一段进对应列表。</dd>
        </div>
        <div class="po-scope-list__row">
          <dt>最近平台动作</dt>
          <dd>审计流最近 10 条，只读展示操作人、客户、动作与结果。</dd>
        </div>
      </dl>
    </UiSheet>
  </div>
</template>

<style scoped lang="less">
.platform-overview {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-height: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

/* ── 玻璃工具条：玻璃只在这条工具条、弹层与 Sheet 上，下面的内容卡仍是纯白不透明 ── */
.po-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 7px 10px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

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

  &__link {
    height: var(--ui-control-height-sm);
    padding: 0 10px;
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1;
    color: var(--ui-label-2);
    cursor: pointer;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
    transition:
      background var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      color: var(--ui-label);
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
}

.po-scope {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);

  &__icon {
    flex: none;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-3);
  }
}

.po-error {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  font-size: var(--ui-font-body);
  color: var(--ui-danger-text);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

/* ── 四格纯白指标卡 ── */
.po-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  animation: po-rise var(--ui-dur-popover) var(--ui-ease-spring) both;
}

.po-kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  b {
    overflow: hidden;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  em {
    font-style: normal;
    font-size: var(--ui-font-micro);
    line-height: 1.4;
    color: var(--ui-label-2);
  }

  &--cost b {
    color: var(--ui-orange-text);
  }
}

.po-skeleton {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);

  i {
    height: 86px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    animation: po-pulse 1.4s ease-in-out infinite;
  }
}

/* ── 主栅格：客户健康矩阵 + 待办与告警 ── */
.po-main {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
  animation: po-rise var(--ui-dur-popover) var(--ui-ease-spring) both;
}

.po-card {
  min-width: 0;
  overflow: hidden;
}

.po-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ui-hairline);

  h3 {
    margin: 0;
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
    color: var(--ui-label);
  }
}

.po-card-title {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.po-caption {
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.po-table {
  display: flex;
  flex-direction: column;
}

.po-thead,
.po-row {
  display: grid;
  /* 「切到这家」是行的第 6 个格子，列轨必须给它留一列；否则它会掉到第二行把整行撑歪 */
  grid-template-columns: minmax(0, 2fr) 60px 96px 56px 88px 66px;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
}

.po-thead {
  font-size: var(--ui-font-micro);
  font-weight: 500;
  color: var(--ui-label-2);
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);
}

.po-row {
  position: relative;
  min-height: var(--ui-row-height);
  font-size: var(--ui-font-body);
  color: var(--ui-label);
  border-bottom: 1px solid var(--ui-hairline);
  cursor: pointer;
  outline: none;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    background: var(--ui-fill-hover);
    outline: 3px solid var(--ui-accent);
    outline-offset: -3px;
  }

  &:last-child {
    border-bottom: none;
  }

  &--attention::before {
    content: '';
    position: absolute;
    top: 8px;
    bottom: 8px;
    left: 0;
    width: 3px;
    background: var(--ui-orange-text);
    border-radius: 2px;
  }

  &__name {
    padding-left: 8px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  &__go {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    font-size: var(--ui-font-caption);
    color: var(--ui-accent-text);
    white-space: nowrap;
    visibility: hidden;
    opacity: 0;
    transition: opacity var(--ui-dur-fast) ease;
  }

  &:hover &__go,
  &:focus-visible &__go {
    visibility: visible;
    opacity: 1;
  }
}

.po-cell {
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-2);
}

.po-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-green-text);

  &--warn {
    background: var(--ui-orange-text);
  }
}

/* ── 待办与告警 ── */
.po-todo {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: var(--ui-row-height);
  padding: 10px 16px;
  font-family: inherit;
  font-size: var(--ui-font-body);
  color: var(--ui-label);
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--ui-hairline);
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    background: var(--ui-fill-hover);
    outline: 3px solid var(--ui-accent);
    outline-offset: -3px;
  }

  &:last-child {
    border-bottom: none;
  }

  &__label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--ui-label);
  }

  &__go {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
    transition: transform var(--ui-dur-fast) var(--ui-ease-spring);
  }

  &:hover &__go {
    transform: translateX(2px);
  }

  &.is-zero {
    color: var(--ui-label-2);

    .po-todo__count {
      font-weight: 500;
      color: var(--ui-label-2);
    }
  }
}

/* ── 建站流水线 ── */
.po-stages {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 8px;
  padding: 12px 16px;
}

.po-stage {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 108px;
  padding: 10px 12px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-surface);
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-control);
  }

  &:active {
    transform: scale(0.98);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  b {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }

  span {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }
}

.po-stage__arrow {
  align-self: center;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

/* ── 六域快捷入口 ── */
.po-domain-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  padding: 12px 16px;
}

.po-domain {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 12px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-surface);
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-control);
  }

  &:active {
    transform: scale(0.98);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &__label {
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__hint {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }
}

/* ── 空态与骨架 ── */
.po-empty {
  padding: 28px 16px;
  color: var(--ui-label-2);
  text-align: center;

  p {
    margin: 0 0 8px;
    font-size: var(--ui-font-body);
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-accent-text);
    cursor: pointer;
    border-radius: var(--ui-radius-btn);
    transition: background var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-fill-hover);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  &--plain {
    padding: 20px 16px;
  }
}

.po-table-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;

  i {
    height: 38px;
    background: var(--ui-surface-subtle);
    border-radius: var(--ui-radius-sm);
    animation: po-pulse 1.4s ease-in-out infinite;
  }
}

/* ── 最近平台动作 ── */
.po-audit-table {
  display: flex;
  flex-direction: column;
  font-size: var(--ui-font-caption);
}

.po-audit-head,
.po-audit-row {
  display: grid;
  grid-template-columns: 84px 96px minmax(0, 1fr) minmax(0, 2fr) 56px;
  gap: 8px;
  align-items: center;
  padding: 8px 16px;
}

.po-audit-head {
  font-size: var(--ui-font-micro);
  font-weight: 500;
  color: var(--ui-label-2);
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);
}

.po-audit-row {
  min-height: var(--ui-row-height-compact);
  color: var(--ui-label-2);
  border-bottom: 1px solid var(--ui-hairline);
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:last-child {
    border-bottom: none;
  }

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.po-audit__time {
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-2);
}

.po-audit__action {
  color: var(--ui-label);
}

.po-result--ok {
  font-weight: 500;
  color: var(--ui-green-text);
}

.po-result--fail {
  font-weight: 500;
  color: var(--ui-danger-text);
}

/* ── 口径说明 Sheet 内层（玻璃壳由 UiSheet 自带） ── */
.po-scope-list {
  display: flex;
  flex-direction: column;
  margin: 0;

  &__row {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 10px;
    padding: 8px 0;
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    border-bottom: 1px solid var(--ui-hairline);

    &:last-child {
      border-bottom: 0;
    }

    dt {
      color: var(--ui-label-2);
    }

    dd {
      margin: 0;
      color: var(--ui-label);
    }
  }
}

@keyframes po-rise {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes po-pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.55;
  }
}

@media (max-width: 1200px) {
  .po-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .po-main {
    grid-template-columns: minmax(0, 1fr);
  }

  .po-domain-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .po-thead,
  .po-row {
    grid-template-columns: minmax(0, 2fr) 48px 76px 44px 76px 58px;
  }

  .po-audit-head,
  .po-audit-row {
    grid-template-columns: 76px 76px minmax(0, 1fr) 56px;
  }

  .po-audit-head span:nth-child(4),
  .po-audit-row span:nth-child(4) {
    display: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .po-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .po-metrics,
  .po-main {
    animation: none;
  }

  .po-kpi,
  .po-toolbar__link,
  .po-row,
  .po-todo,
  .po-stage,
  .po-domain,
  .po-audit-row {
    transition: none;
  }

  .po-kpi:hover,
  .po-toolbar__link:active,
  .po-stage:active,
  .po-domain:active {
    transform: none;
  }

  .po-todo:hover .po-todo__go {
    transform: none;
  }

  .po-skeleton i,
  .po-table-skeleton i {
    animation: none;
  }
}
</style>
