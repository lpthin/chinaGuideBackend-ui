<template>
  <div class="daily-output-page">
    <PageTitle :embedded="embedded" />
    <!-- 超管没选客户时这一页按客户配置的东西读不到、也存不进去：先说清楚，别让人对着空表单猜。
         这是前置条件，按 B 类改内联（SPEC-UI-11）。 -->
    <p v-if="isPlatformMode" class="lead-hint">
      当前没有选定客户：每日自动产出是按客户单独配置的，先在右上角选一家客户，这一页才会读出并允许修改那一家的配置与留痕；平台档这里不发业务请求。
    </p>
    <!-- 「到点选题、过质检才发」的口径说明已搬进引导机器人（SPEC-UI-11 R-6）：首访讲一句，全文留在页头问号里。 -->

    <!-- 自动写稿（Spec v1.1 第 6 节）：左列每日自动产出任务卡，右列最近产出（到点留痕） -->
    <div class="auto-grid">
      <UiCard class="task-card" padding="lg">
        <template #header>
          <div class="card-head">
            <div class="card-head__main">
              <h3 class="card-title">每日自动产出</h3>
              <p class="card-sub">到点按时间点排产，成稿进人工审核队列或过质检后自动发布。</p>
            </div>
            <span
              v-if="!configError && !isPlatformMode"
              class="status-pill"
              :class="form.enabled === 1 ? 'is-on' : 'is-off'"
            >{{ form.enabled === 1 ? '已开启' : '已关闭' }}</span>
          </div>
        </template>

        <div v-if="isPlatformMode" class="platform-empty">
          <span class="platform-dash">—</span>
          <span class="platform-hint">还没选定客户，这一家的配置读不到。</span>
        </div>
        <a-alert
          v-if="configError"
          class="config-alert"
          type="error"
          show-icon
          message="这一家的配置没读到"
          :description="configError"
        />
        <!-- 配置开着 ≠ 到点会产出：四道闸（交付/站点/额度/栏目页）没过时，这里提前把原因摆出来，
             而不是等到第二天在留痕里看见一条 SKIPPED -->
        <a-alert
          v-else-if="readinessBlockers.length > 0"
          class="config-alert"
          type="warning"
          show-icon
          message="配置是开着的，但到点会被下面这几道闸拦住，今天不会产出："
        >
          <template #description>
            <ul class="readiness-blockers">
              <li v-for="blocker in readinessBlockers" :key="blocker.code">{{ blocker.message }}</li>
            </ul>
          </template>
        </a-alert>
        <a-form v-if="!configError" :model="form" layout="vertical" class="config-form">
          <a-form-item label="开关">
            <div class="switch-row">
              <a-switch
                id="daily-output-enabled"
                :checked="form.enabled === 1"
                :disabled="!canManage || isPlatformMode"
                @update:checked="(v: boolean) => (form.enabled = v ? 1 : 0)"
              />
              <span class="field-hint">关掉之后不再每天排产，已经产出的稿子不受影响。</span>
            </div>
          </a-form-item>

          <a-form-item label="每天几点起跑">
            <div class="run-times">
              <div v-for="(time, index) in form.runTimes" :key="index" class="run-time-row">
                <a-input
                  :id="index === 0 ? 'daily-output-run-time' : `daily-output-run-time-${index}`"
                  v-model:value="form.runTimes[index]"
                  :disabled="!canManage || isPlatformMode"
                  class="run-time-input"
                  placeholder="HH:mm"
                />
                <a-button
                  v-if="form.runTimes.length > 1"
                  class="time-remove"
                  :disabled="!canManage || isPlatformMode"
                  :data-remove-run-time="index"
                  @click="removeRunTime(index)"
                >删除</a-button>
              </div>
              <a-button
                id="daily-output-add-run-time"
                class="time-add"
                :disabled="!canManage || isPlatformMode || form.runTimes.length >= MAX_RUN_TIMES"
                @click="addRunTime"
              >添加时间点</a-button>
            </div>
            <span class="field-hint">
              24 小时制 HH:mm，可以设多个时间点（最多 {{ MAX_RUN_TIMES }} 个，且不超过每天总篇数）。
              每天总篇数按时间点分摊、余数给靠前的时间点：例如 5 篇设 3 个时间点 → 2 / 2 / 1 篇。
              开通时按客户排在 02:00~05:45 的错峰格里，之后可以自己改。
            </span>
          </a-form-item>

          <a-form-item label="每天产出几篇">
            <a-input-number
              id="daily-output-daily-count"
              v-model:value="form.dailyCount"
              :min="1"
              :max="20"
              :disabled="!canManage || isPlatformMode"
            />
            <span class="field-hint">1~20 篇。这是「排产」的篇数，实际成稿要看额度与选题池还剩多少。</span>
          </a-form-item>

          <a-form-item label="产出之后">
            <a-radio-group id="daily-output-publish-mode" v-model:value="form.publishMode" :disabled="!canManage || isPlatformMode">
              <a-radio-button value="review">进人工审核队列</a-radio-button>
              <a-radio-button value="auto_publish">过质检后自动发布</a-radio-button>
            </a-radio-group>
          </a-form-item>

          <a-form-item>
            <div class="form-actions">
              <a-space>
                <a-button :disabled="loading || isPlatformMode" @click="load">重新读取</a-button>
                <a-button
                  id="daily-output-save"
                  type="primary"
                  :loading="saving"
                  :disabled="saving || !canManage || isPlatformMode"
                  @click="save"
                >保存配置</a-button>
              </a-space>
              <div v-if="!canManage" class="permission-hint">
                改这几项要「每日自动产出」的修改权限（content:output:manage）——客户管理员默认有这一码，
                也可以在角色页把它分配给别的角色。
              </div>
              <div v-else-if="lastEditedAt" class="updated-hint">上次修改：{{ formatDateTime(lastEditedAt) }}</div>
            </div>
          </a-form-item>
        </a-form>
      </UiCard>

      <UiCard class="runs-card" padding="lg">
        <template #header>
          <div class="card-head">
            <div class="card-head__main">
              <h3 class="card-title">最近产出</h3>
              <p class="card-sub">每次到点跑过的留痕，没出稿的原因写在这一列。</p>
            </div>
            <a-button
              size="small"
              class="refresh-link"
              :loading="runsLoading"
              :disabled="isPlatformMode"
              @click="loadRuns"
            >刷新</a-button>
          </div>
        </template>
        <div v-if="isPlatformMode" class="platform-empty platform-empty--runs">
          <span class="platform-dash">—</span>
          <span class="platform-hint">还没选定客户，这一家的留痕读不到。</span>
        </div>
        <a-alert
          v-else-if="runsError"
          class="config-alert config-alert--runs"
          type="error"
          show-icon
          message="留痕没读到"
          :description="runsError"
        />
        <div v-else class="runs-table">
          <DataTable
            :columns="runColumns"
            :data-source="runs"
            :loading="runsLoading"
            :pagination="false"
            :row-key="runRowKey"
            size="small"
          >
            <template #emptyText>
              <div class="empty-runs">还没有留痕：这一家到点跑过一次之后才会有记录。</div>
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'runTime'">
                {{ record.runTime || '—' }}
              </template>
              <template v-else-if="column.key === 'status'">
                <a-tag :color="statusColor(record.status)">{{ statusLabel(record.status) }}</a-tag>
              </template>
              <template v-else-if="column.key === 'count'">
                {{ record.produced ?? 0 }} / {{ record.planned ?? 0 }} 篇
                <span v-if="record.autoPublished" class="published-hint">（自动发布 {{ record.autoPublished }} 篇）</span>
              </template>
              <template v-else-if="column.key === 'detail'">
                <span v-if="record.skipReasonText" class="skip-reason">{{ record.skipReasonText }}</span>
                <span v-if="record.note" class="note-text">{{ record.note }}</span>
                <span v-if="!record.skipReasonText && !record.note" class="muted">—</span>
              </template>
              <!-- 后端回的是 ISO 原文（2026-10-05T13:39:20），直接摆给客户看等于念机器话 -->
              <template v-else-if="column.key === 'updatedAt'">
                {{ formatDateTime(record.updatedAt, true) }}
              </template>
            </template>
          </DataTable>
        </div>
      </UiCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  dailyOutputApi,
  type DailyOutputConfig,
  type DailyOutputReadiness,
  type DailyOutputRun
} from '../../api/dailyOutput'
import { useAuthStore } from '../../stores/auth'
import { formatDateTime } from '../../utils/format'
import { useTenantReadGuard } from '../../utils/latestRead'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌进「写稿工作台 → 自动写稿」时由外壳负责屏名（2026-11-25）
defineProps<{ embedded?: boolean }>()

/**
 * 「每天自动产出」那张配置卡（P9-B 拍板 Q7：租户管理员改得动，也分配得出去）。
 *
 * 界面这一侧只有一条硬规矩：不许把「没取到」显示成「没有」。所以配置读失败时表单停在空态并说
 * 那句后端报错，而不是回填一套默认值让人以为已经保存了；留痕读失败也不摆空表。
 */

const authStore = useAuthStore()
const robot = useRobotNotices()

const MANAGE_CODE = 'content:output:manage'
/** 与后端 TenantDailyOutputConfig.MAX_RUN_TIMES 同一口径：一天最多 12 个起跑时间点 */
const MAX_RUN_TIMES = 12

const loading = ref(false)
const saving = ref(false)
const runsLoading = ref(false)

const form = reactive({
  enabled: 0,
  runTimes: [''] as string[],
  dailyCount: 5,
  publishMode: 'review'
})

const runs = ref<DailyOutputRun[]>([])
const runsError = ref('')
const configError = ref('')
const lastEditedAt = ref<string | null>(null)
const readiness = ref<DailyOutputReadiness | null>(null)

/** 只在「开着」的时候提示：关着的配置本来就不会到点跑，摆一串闸只会让人以为哪里坏了 */
const readinessBlockers = computed(() => {
  if (form.enabled !== 1 || !readiness.value || readiness.value.ready) return []
  // DISABLED 是后端在说「存着的开关还关着」：刚拨开未保存时不该把它当闸门念成「配置是开着的但…」
  return readiness.value.blockers.filter(blocker => blocker.code !== 'DISABLED')
})

const tenantId = computed(() => authStore.selectedTenantId ?? undefined)
const canManage = computed(() => authStore.hasPermission(MANAGE_CODE))
/** 超管没选客户：这一页按客户存的东西没有可读的那一家，读口不发请求、写口全灰 */
const isPlatformMode = computed(() => authStore.isSuperAdmin && authStore.selectedTenantId === null)
/** 切客户时只认最后一发：旧客户那几发晚到的回包不许落到界面上 */
const tenantScope = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
const latestRead = useTenantReadGuard(tenantScope)

const runColumns = [
  { title: '日期', dataIndex: 'runDate', key: 'runDate', width: 120 },
  { title: '起跑时刻', key: 'runTime', width: 100 },
  { title: '状态', key: 'status', width: 110 },
  { title: '成稿 / 计划', key: 'count', width: 180 },
  { title: '说明', key: 'detail' },
  { title: '更新时间', dataIndex: 'updatedAt', key: 'updatedAt', width: 170 }
]

/**
 * 状态码的中文只在这一处映射，且没见过的码原样显示它自己。
 * 留痕的「为什么没出」不走这里——那一句的出处是后端的 `skipReasonText`，界面不再拼第二份。
 */
const STATUS_LABELS: Record<string, string> = {
  RUNNING: '进行中',
  DONE: '已完成',
  PARTIAL: '部分完成',
  SKIPPED: '当天跳过'
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] ?? status
}

function statusColor(status: string) {
  if (status === 'DONE') return 'green'
  if (status === 'PARTIAL') return 'orange'
  if (status === 'SKIPPED') return 'red'
  return 'blue'
}

/** 同一天多个时间点各一行留痕，行键必须带时刻，不能只用日期 */
function runRowKey(record: DailyOutputRun) {
  return `${record.runDate}-${record.runTime ?? ''}`
}

/** 后端 runTimes 是逗号串；空串时回退旧字段 runTime，再空留一行空输入给界面 */
function parseRunTimes(cfg: DailyOutputConfig): string[] {
  const times = (cfg.runTimes ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  if (times.length > 0) return times
  return cfg.runTime ? [cfg.runTime] : ['']
}

function addRunTime() {
  if (form.runTimes.length >= MAX_RUN_TIMES) return
  form.runTimes.push('')
}

function removeRunTime(index: number) {
  if (form.runTimes.length <= 1) return
  form.runTimes.splice(index, 1)
}

function applyConfig(cfg: DailyOutputConfig) {
  form.enabled = cfg.enabled ?? 0
  form.runTimes = parseRunTimes(cfg)
  form.dailyCount = cfg.dailyCount ?? 5
  form.publishMode = cfg.publishMode ?? 'review'
  lastEditedAt.value = cfg.updatedAt ?? null
}

/** 切到平台档或换一家时先把上一家的读数清掉，免得旧值和「还没读」混在一起 */
function clearReadState() {
  form.enabled = 0
  form.runTimes = ['']
  form.dailyCount = 5
  form.publishMode = 'review'
  lastEditedAt.value = null
  runs.value = []
  runsError.value = ''
  configError.value = ''
  readiness.value = null
}

async function load() {
  if (isPlatformMode.value) {
    clearReadState()
    return
  }
  const ticket = latestRead.begin('config')
  loading.value = true
  try {
    const cfg = await dailyOutputApi.config(tenantId.value)
    if (!latestRead.isCurrent(ticket)) return
    if (cfg) applyConfig(cfg)
    configError.value = ''
  } catch (error: any) {
    if (!latestRead.isCurrent(ticket)) return
    // 读失败就老实地说读失败：表单不回填一套默认值，那形状读起来像「这一家已经存过了」
    configError.value = error?.message || '配置读取失败'
  } finally {
    if (latestRead.isCurrent(ticket)) loading.value = false
  }
}

async function save() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  // 保存这一发不占「只认最后一发」的号（那会把正在读的同客户请求顶掉），只记住动手时是哪一家
  const savingTenant = tenantScope.value
  saving.value = true
  try {
    const saved = await dailyOutputApi.save(
      {
        enabled: form.enabled,
        runTimes: [...form.runTimes],
        dailyCount: form.dailyCount,
        publishMode: form.publishMode
      },
      tenantId.value
    )
    // 中途换了客户：这一发的回包属于上一家，不能拿它盖住新客户的表单
    if (tenantScope.value !== savingTenant) return
    if (saved) applyConfig(saved)
    message.success('配置已保存')
    // 开关/篇数都可能是刚改的：就绪判读跟着这一发重算一次
    loadReadiness()
    await loadRuns()
  } catch (error: any) {
    if (tenantScope.value !== savingTenant) return
    // 校验话术的出处在后端（那里也是自动链自己判同一套取值的地方），这里原样念，不抄第二份
    message.error(error?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

/** 到点前的就绪判读：读不到就什么都不说（这时候摆一句「已就绪」才是谎报） */
async function loadReadiness() {
  if (isPlatformMode.value) {
    readiness.value = null
    return
  }
  const ticket = latestRead.begin('readiness')
  try {
    const data = await dailyOutputApi.readiness(tenantId.value)
    if (!latestRead.isCurrent(ticket)) return
    readiness.value = data ?? null
  } catch {
    if (!latestRead.isCurrent(ticket)) return
    readiness.value = null
  }
}

async function loadRuns() {
  if (isPlatformMode.value) {
    clearReadState()
    return
  }
  const ticket = latestRead.begin('runs')
  runsLoading.value = true
  try {
    const data = await dailyOutputApi.runs(tenantId.value)
    if (!latestRead.isCurrent(ticket)) return
    runs.value = Array.isArray(data) ? data : []
    runsError.value = ''
  } catch (error: any) {
    if (!latestRead.isCurrent(ticket)) return
    // 这一张表最坏的形状是「读失败渲成一张空表」——空表读起来像「这一家一天都没跑过」
    runs.value = []
    runsError.value = error?.message || '留痕读取失败'
  } finally {
    if (latestRead.isCurrent(ticket)) runsLoading.value = false
  }
}

onMounted(() => {
  // 排产口径与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['daily-output.pipeline']
  robot.announce(
    { key: 'daily-output.pipeline', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  // 进这一页要 content:output:view（路由 meta 与后端注解读同一个码），所以这里不再判一次读权限：
  // 没有码的人根本到不了这一页，在这里补一层判断只会造出一个「没人看得见的空壳表单」。
  load()
  loadReadiness()
  loadRuns()
})

watch(
  () => authStore.selectedTenantId,
  () => {
    clearReadState()
    load()
    loadReadiness()
    loadRuns()
  }
)
</script>

<style scoped lang="less">
.daily-output-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 自动写稿：左列任务卡（配置），右列最近产出（留痕）；窄屏收成一列 */
.auto-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  align-items: start;
  gap: var(--ui-gap);
}

@media (max-width: 1180px) {
  .auto-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* 内容卡片一律纯白（UiCard），这里只排卡内版式 */
.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-width: 0;

  &__main {
    min-width: 0;
  }
}

.card-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
}

.card-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.status-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  font-size: var(--ui-font-micro);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.is-on {
    color: var(--ui-green-text);
  }

  &.is-off {
    color: var(--ui-label-3);
  }
}

/* 玻璃只用于工具控件（刷新），内容卡片仍是纯白 */
.refresh-link.ant-btn {
  flex: none;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg);
  }
}

.lead-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.config-alert {
  margin-bottom: var(--ui-gap);
  border-radius: var(--ui-radius-tile);

  &--runs {
    margin-bottom: 0;
  }
}

.readiness-blockers {
  margin: 0;
  padding-left: 18px;
  line-height: 1.6;
}

.config-form {
  max-width: 100%;

  :deep(.ant-form-item) {
    margin-bottom: 18px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }
}

.switch-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.run-times {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.run-time-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.run-time-input {
  width: 160px;
  font-variant-numeric: tabular-nums;
}

.time-remove {
  color: var(--ui-label-2);
}

.time-add {
  color: var(--ui-accent-text);
}

.field-hint {
  display: block;
  margin-top: 6px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.form-actions {
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);
}

.permission-hint {
  margin-top: 8px;
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.updated-hint {
  margin-top: 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.published-hint,
.muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.skip-reason {
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
}

.note-text {
  display: block;
  margin-top: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.empty-runs {
  padding: 16px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 平台档：没选定客户时的「—」，用浅底小块摆出来，不假装是一张空表 */
.platform-empty {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: var(--ui-gap);
  padding: 10px 12px;
  color: var(--ui-label-2);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &--runs {
    margin-bottom: 0;
  }
}

.platform-dash {
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: 1;
  color: var(--ui-label-3);
}

.platform-hint {
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 留痕表：只读小表，表头底色收成浅灰，和卡片纯白底分开 */
.runs-table {
  :deep(.ant-table) {
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-table-thead > tr > th) {
    color: var(--ui-label-2);
    font-weight: 600;
    background: var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover);
  }
}
</style>
