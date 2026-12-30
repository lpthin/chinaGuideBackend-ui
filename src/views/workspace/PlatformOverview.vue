<script setup lang="ts">
/**
 * 超级管理员工作台（平台档：超管且没有选中客户）。
 *
 * 这一屏回答的是「平台现在怎么样」，不是「这一家客户效果怎么样」：
 * 数字带全部是跨客户合计；客户健康矩阵才是按客户拆开的那一份。
 * 点行只做一件事——把顶栏切到这家客户，随后由父级工作台换成租户视角。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { InfoCircleOutlined, RightOutlined } from '@ant-design/icons-vue'
import { platformOverviewApi, type PlatformOverview, type PlatformTenantRow } from '../../api/platformOverview'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'

const router = useRouter()
const auth = useAuthStore()

const days = ref(7)
const filter = ref<'all' | 'abnormal'>('all')
const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<PlatformOverview | null>(null)

const domains = [
  { key: 'customers', label: '客户与站点', route: 'workspace-sites', hint: '客户、站点与栏目' },
  { key: 'build', label: '建站', route: 'workspace-portal-wizard', hint: '需求单到转正的一条线' },
  { key: 'quality', label: '平台质量', route: 'workspace-portal-health', hint: '巡检、引用探测与改版' },
  { key: 'billing', label: '计费', route: 'workspace-billing-manage', hint: '账单、钱包与订单' },
  { key: 'ai', label: 'AI 配置', route: 'workspace-ai-models', hint: '模型、向量化与用量' },
  { key: 'system', label: '系统与告警', route: 'workspace-alert-center', hint: '账号权限、报警与待办' },
]

const tenants = computed(() => data.value?.tenants ?? [])
const abnormalCount = computed(() => tenants.value.filter(t => t.status === 'attention').length)
const visibleTenants = computed(() =>
  filter.value === 'abnormal' ? tenants.value.filter(t => t.status === 'attention') : tenants.value
)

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
    <div class="po-toolbar">
      <div class="po-scope">
        <InfoCircleOutlined class="po-scope__icon" />
        <span>平台口径：全部客户合计，不与单客户相加</span>
      </div>
      <a-radio-group v-model:value="days" size="small" button-style="solid">
        <a-radio-button :value="7">7天</a-radio-button>
        <a-radio-button :value="30">30天</a-radio-button>
        <a-radio-button :value="180">半年</a-radio-button>
      </a-radio-group>
    </div>

    <div v-if="error" class="po-error">
      <span>读取失败：{{ error }}</span>
      <a-button size="small" @click="load">重试</a-button>
    </div>

    <template v-else>
      <section class="po-metrics">
        <div v-if="loading && !metrics" class="po-skeleton">
          <i></i><i></i><i></i><i></i>
        </div>
        <template v-else-if="metrics">
          <div class="po-kpi">
            <b>{{ fmtNum(metrics.activeTenants) }}</b>
            <span>在用客户</span>
            <em>本月新增 {{ fmtNum(metrics.newTenantsThisMonth) }}</em>
          </div>
          <div class="po-kpi">
            <b>{{ fmtNum(metrics.onlineSites) }}</b>
            <span>在线站点</span>
            <em>占比 {{ Math.round(metrics.onlineRatio * 100) }}%</em>
          </div>
          <div class="po-kpi">
            <b>{{ fmtNum(metrics.outputArticles) }}</b>
            <span>近 {{ days }} 天内容产出</span>
            <em>已发布 {{ fmtNum(metrics.outputPublished) }} 篇</em>
          </div>
          <div class="po-kpi po-kpi--cost">
            <b>{{ fmtCost(metrics.aiCost, metrics.aiUnpricedCalls) }}</b>
            <span>近 {{ days }} 天 AI 成本</span>
            <em v-if="metrics.aiUnpricedCalls > 0">{{ metrics.aiUnpricedCalls }} 次调用未配价</em>
            <em v-else>按模型单价估算</em>
          </div>
        </template>
      </section>

      <div class="po-main">
        <section class="po-card po-health">
          <div class="po-card-head">
            <div class="po-card-title">
              <h3>客户健康矩阵</h3>
              <span class="po-caption">每行一家客户，异常行左侧有标记</span>
            </div>
            <a-radio-group v-model:value="filter" size="small">
              <a-radio-button value="all">全部客户</a-radio-button>
              <a-radio-button value="abnormal">仅异常 {{ abnormalCount }}</a-radio-button>
            </a-radio-group>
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
        </section>

        <aside class="po-card po-todos">
          <div class="po-card-head">
            <h3>待办与告警</h3>
            <span class="po-caption">为 0 也保留位置</span>
          </div>
          <button
            v-for="item in data?.todos ?? []"
            :key="item.key"
            class="po-todo"
            :class="{ 'is-zero': item.count === 0 }"
            @click="go(item.route)"
          >
            <span class="po-todo__label">{{ item.label }}</span>
            <span class="po-todo__count">{{ fmtNum(item.count) }}</span>
            <RightOutlined class="po-todo__go" />
          </button>
        </aside>
      </div>

      <section class="po-card po-pipeline">
        <div class="po-card-head">
          <h3>建站流水线</h3>
          <span class="po-caption">点任一段进对应列表</span>
        </div>
        <div class="po-stages">
          <template v-for="(stage, index) in data?.pipeline ?? []" :key="stage.key">
            <button class="po-stage" @click="go(stage.route)">
              <b>{{ fmtNum(stage.count) }}</b>
              <span>{{ stage.label }}</span>
            </button>
            <span v-if="index < (data?.pipeline.length ?? 0) - 1" class="po-stage__arrow">→</span>
          </template>
        </div>
      </section>

      <section class="po-card po-domains">
        <div class="po-card-head">
          <h3>六域快捷入口</h3>
          <span class="po-caption">平台管理侧边栏的六个分组</span>
        </div>
        <div class="po-domain-grid">
          <button v-for="domain in domains" :key="domain.key" class="po-domain" @click="go(domain.route)">
            <span class="po-domain__label">{{ domain.label }}</span>
            <span class="po-domain__hint">{{ domain.hint }}</span>
          </button>
        </div>
      </section>

      <section class="po-card po-audits">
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
      </section>
    </template>
  </div>
</template>

<style scoped lang="less">
.platform-overview {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-2);
  width: 100%;
  min-height: 100%;
}

.po-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-2);
  flex-wrap: wrap;
}

.po-scope {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);

  &__icon {
    color: var(--admin-text-muted);
    font-size: 12px;
  }
}

.po-error {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
  padding: var(--admin-space-2);
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  color: var(--admin-danger-text);
  font-size: var(--admin-font-size-dense);
}

.po-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--admin-space-2);
}

.po-kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--admin-space-2);
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-left: 3px solid var(--admin-primary);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);

  b {
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    line-height: 1.2;
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }

  span {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
  }

  em {
    font-style: normal;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &--cost {
    border-left-color: var(--admin-burn-text);

    b {
      color: var(--admin-burn-text);
    }
  }
}

.po-skeleton {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--admin-space-2);

  i {
    height: 86px;
    border-radius: var(--admin-radius-card);
    background: var(--admin-surface-subtle);
    border: 1px solid var(--admin-border-soft);
  }
}

.po-main {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: var(--admin-space-2);
  align-items: start;
}

.po-card {
  padding: var(--admin-space-2);
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  min-width: 0;
}

.po-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-1);
  margin-bottom: var(--admin-space-2);

  h3 {
    margin: 0;
    font-size: var(--admin-font-size-body);
    font-weight: 600;
    color: var(--admin-text-primary);
  }
}

.po-card-title {
  display: flex;
  align-items: baseline;
  gap: var(--admin-space-1);
  min-width: 0;
}

.po-caption {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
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
  gap: var(--admin-space-1);
  padding: 9px var(--admin-space-1);
}

.po-thead {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  border-bottom: 1px solid var(--admin-border-soft);
}

.po-row {
  position: relative;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  border-bottom: 1px solid var(--admin-border-soft);
  cursor: pointer;
  transition: background 0.15s ease;
  outline: none;

  &:hover,
  &:focus-visible {
    background: var(--admin-surface-subtle);
  }

  &:last-child {
    border-bottom: none;
  }

  &--attention::before {
    content: '';
    position: absolute;
    left: 0;
    top: 6px;
    bottom: 6px;
    width: 3px;
    border-radius: 2px;
    background: var(--admin-warning-text);
  }

  &__name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding-left: 6px;
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
  }

  &__go {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-primary);
    white-space: nowrap;
    visibility: hidden;
  }

  &:hover &__go,
  &:focus-visible &__go {
    visibility: visible;
  }
}

.po-cell {
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-secondary);
}

.po-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--admin-success-text);

  &--warn {
    background: var(--admin-warning-text);
  }
}

.po-todos {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.po-todo {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  width: 100%;
  padding: 10px var(--admin-space-1);
  border: none;
  border-bottom: 1px solid var(--admin-border-soft);
  background: transparent;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover {
    background: var(--admin-surface-subtle);
  }

  &:last-child {
    border-bottom: none;
  }

  &__label {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__count {
    font-variant-numeric: var(--admin-font-nums);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__go {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  &.is-zero {
    color: var(--admin-text-muted);

    .po-todo__count {
      font-weight: 500;
      color: var(--admin-text-muted);
    }
  }
}

.po-pipeline {
  .po-stages {
    display: flex;
    align-items: stretch;
    gap: var(--admin-space-1);
    flex-wrap: wrap;
  }
}

.po-stage {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  flex: 1;
  min-width: 108px;
  padding: 12px var(--admin-space-2);
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--admin-primary);
  }

  b {
    font-size: var(--admin-font-size-page);
    line-height: 1.2;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);
  }

  span {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-secondary);
  }
}

.po-stage__arrow {
  align-self: center;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.po-domain-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--admin-space-2);
}

.po-domain {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 12px var(--admin-space-2);
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: 8px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--admin-primary);
  }

  &__label {
    font-size: var(--admin-font-size-dense);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__hint {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }
}

.po-empty {
  padding: var(--admin-space-4) var(--admin-space-2);
  text-align: center;
  color: var(--admin-text-secondary);

  p {
    margin: 0 0 var(--admin-space-1);
    font-size: var(--admin-font-size-dense);
  }

  a {
    color: var(--admin-primary);
    font-weight: 600;
    font-size: var(--admin-font-size-dense);
  }

  &--plain {
    padding: var(--admin-space-3) var(--admin-space-2);
  }
}

.po-table-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);

  i {
    height: 38px;
    border-radius: 6px;
    background: var(--admin-surface-subtle);
  }
}

.po-audit-table {
  display: flex;
  flex-direction: column;
  font-size: var(--admin-font-size-caption);
}

.po-audit-head,
.po-audit-row {
  display: grid;
  grid-template-columns: 84px 96px minmax(0, 1fr) minmax(0, 2fr) 56px;
  gap: var(--admin-space-1);
  align-items: center;
  padding: 8px var(--admin-space-1);
}

.po-audit-head {
  color: var(--admin-text-muted);
  border-bottom: 1px solid var(--admin-border-soft);
}

.po-audit-row {
  color: var(--admin-text-secondary);
  border-bottom: 1px solid var(--admin-border-soft);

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
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-muted);
}

.po-audit__action {
  color: var(--admin-text-primary);
}

.po-result--ok {
  color: var(--admin-success-text);
}

.po-result--fail {
  color: var(--admin-danger-text);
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
</style>
