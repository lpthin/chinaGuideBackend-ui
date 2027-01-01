<template>
  <div class="recipe-quality">
    <!-- 「这一页算什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle title="配方质量看板">
      <template #extra>
        <div class="header-tools">
          <!-- 时间范围 Popover：玻璃控件只在工具条 -->
          <UiPopover v-model:open="rangeOpen" placement="bottom-end" :width="264" aria-label="统计时间范围">
            <template #trigger>
              <button type="button" class="glass-control" :aria-expanded="rangeOpen">
                <span class="glass-control__label">全部时间</span>
                <DownOutlined class="glass-control__chev" />
              </button>
            </template>
            <div class="range-menu" role="menu">
              <button
                v-for="option in rangeScopes"
                :key="option.value"
                type="button"
                role="menuitemradio"
                class="range-menu__item"
                :aria-checked="option.value === activeRange"
                :disabled="!option.available"
                @click="selectRange(option)"
              >
                <span>{{ option.label }}</span>
                <CheckOutlined v-if="option.value === activeRange" class="range-menu__check" />
              </button>
              <p class="range-menu__note">
                质量接口按全部配方的使用记录现算，没有时间参数；要按近 N 天收窄，得先由后端提供时间口径。
              </p>
            </div>
          </UiPopover>
          <a-button
            type="text"
            class="glass-control glass-button"
            :loading="loading"
            :disabled="loading"
            @click="load"
          >
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
          <button type="button" class="glass-control" @click="sheetOpen = true">
            <ProfileOutlined />
            口径与明细
          </button>
          <a-button href="/portal/recipes" class="glass-control glass-button">配方库</a-button>
        </div>
      </template>
    </PageTitle>

    <a-alert v-if="loadError" type="error" show-icon class="recipe-quality__notice" :message="loadError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有配方库的读口。</template>
    </a-alert>

    <!-- 四张核心指标卡：纯白不透明，读数用等宽数字；null 一律「—」 -->
    <div class="kpi-grid" :class="{ 'is-refreshing': loading }">
      <div class="kpi-tile">
        <span class="kpi-tile__icon kpi-tile__icon--blue" aria-hidden="true"><PercentageOutlined /></span>
        <div class="kpi-tile__info">
          <a-statistic title="整体一次通过率" :value="percentText(totals.passRate)" />
          <div class="kpi-tile__hint">
            <a-statistic class="inline-stat" title="生成总数（次）" :value="totals.generated" />
            <span>可判样本 {{ totals.judgeable }} 次</span>
          </div>
        </div>
      </div>

      <div class="kpi-tile">
        <span class="kpi-tile__icon kpi-tile__icon--indigo" aria-hidden="true"><ThunderboltOutlined /></span>
        <div class="kpi-tile__info">
          <a-statistic title="平均自动返工（按配方简单平均）" :value="roundText(totals.autoRounds, '轮')" />
          <div class="kpi-tile__hint">有样本的配方 {{ totals.autoSamples }} 套参与平均</div>
        </div>
      </div>

      <div class="kpi-tile">
        <span class="kpi-tile__icon kpi-tile__icon--orange" aria-hidden="true"><StarOutlined /></span>
        <div class="kpi-tile__info">
          <a-statistic title="平均人工返工（按配方简单平均）" :value="roundText(totals.manualRounds, '轮')" />
          <div class="kpi-tile__hint">有样本的配方 {{ totals.manualSamples }} 套参与平均</div>
        </div>
      </div>

      <div class="kpi-tile" :class="{ 'kpi-tile--danger': totals.deadLinks > 0 }">
        <span class="kpi-tile__icon kpi-tile__icon--green" aria-hidden="true"><DisconnectOutlined /></span>
        <div class="kpi-tile__info">
          <a-statistic title="当前死链合计" :value="totals.deadLinks" />
          <div class="kpi-tile__hint">配方用过的站点上当前仍 open 的死链数</div>
        </div>
      </div>
    </div>

    <!-- 主区两列：左趋势图，右问题配方排行 -->
    <div class="board-grid" :class="{ 'is-refreshing': loading }">
      <UiCard class="panel-card trend-card" padding="md">
        <template #header>
          <div class="panel-title-group">
            <h3 class="panel-title">一次通过率趋势</h3>
            <p class="panel-sub">按天看通过率与返工变化</p>
          </div>
          <span class="panel-chip">样本 {{ totals.generated }} 次生成</span>
        </template>

        <div class="trend-body">
          <UiEmpty
            size="sm"
            title="质量接口只返回当前快照，没有按天的历史趋势"
            description="后端每次现算一份当前值；等接口给出时间序列后，这里再按天画通过率与返工变化。"
          >
            <template #icon><LineChartOutlined /></template>
          </UiEmpty>
        </div>

        <template #footer>
          <div class="panel-foot">
            <small>接口只给当前快照；口径与统计范围写在「口径与明细」里</small>
            <button type="button" class="link-btn" @click="sheetOpen = true">
              查看口径与明细
              <RightOutlined class="link-btn__chev" />
            </button>
          </div>
        </template>
      </UiCard>

      <UiCard class="panel-card rank-card" padding="md">
        <template #header>
          <div class="panel-title-group">
            <h3 class="panel-title">问题配方排行</h3>
            <p class="panel-sub">按当前死链、未通过次数、人工返工依次排序；点一行看具体配方</p>
          </div>
          <span class="panel-chip">{{ problemRows.length }} 套</span>
        </template>

        <div v-if="loading && rows.length === 0" class="rank-skeleton" aria-hidden="true">
          <i v-for="n in 4" :key="n"></i>
        </div>
        <ul v-else-if="problemRows.length" class="rank-list">
          <li v-for="(row, index) in problemRows" :key="row.recipeKey" class="rank-item">
            <button type="button" class="rank-item__btn" @click="openRecipe(row)">
              <span class="rank-index" :class="{ 'is-top': index < 3 }">{{ index + 1 }}</span>
              <span class="rank-body">
                <span class="rank-line">
                  <b class="rank-name">{{ row.name }}</b>
                  <span class="rank-key">{{ row.recipeKey }}</span>
                </span>
                <span class="rank-stats">
                  <span class="rank-stat" :class="{ 'is-danger': row.deadLinks > 0 }">当前死链 {{ row.deadLinks }}</span>
                  <span class="rank-stat" :class="{ 'is-danger': row.failedCount > 0 }">未通过 {{ row.failedCount }}</span>
                  <span class="rank-stat">人工返工 {{ roundText(row.manualRevisionRounds, '轮') }}</span>
                </span>
              </span>
              <RightOutlined class="rank-chev" />
            </button>
          </li>
        </ul>
        <UiEmpty
          v-else
          size="sm"
          title="当前没有需要盯的问题配方"
          description="没有死链、没有未通过、也没有人工返工的配方不进这张榜"
        >
          <template #icon><CheckCircleOutlined /></template>
        </UiEmpty>
      </UiCard>
    </div>

    <!-- 人工抽检分：用列表维度展示，低分在前 -->
    <UiCard class="panel-card sample-card" padding="md">
      <template #header>
        <div class="panel-title-group">
          <h3 class="panel-title">人工抽检分</h3>
          <p class="panel-sub">按配方的抽检均分与样本数，低分在前</p>
        </div>
        <a-statistic class="sample-total" title="人工抽检均分（按样本加权）" :value="roundText(totals.avgRating, '分')" />
      </template>

      <div v-if="loading && rows.length === 0" class="rank-skeleton" aria-hidden="true">
        <i v-for="n in 3" :key="n"></i>
      </div>
      <ul v-else-if="sampledRows.length" class="sample-list">
        <li v-for="row in sampledRows" :key="row.recipeKey" class="sample-item">
          <button type="button" class="sample-item__btn" @click="openRecipe(row)">
            <span class="sample-item__name">{{ row.name }}</span>
            <span class="sample-item__key">{{ row.recipeKey }}</span>
            <span class="sample-item__line">
              <span class="sample-bar" aria-hidden="true"><i :style="{ width: ratingWidth(row.avgRating) }"></i></span>
              <span class="sample-item__score">{{ roundText(row.avgRating, '分') }}</span>
            </span>
            <span class="sample-item__count">抽检 {{ row.ratingCount }} 份</span>
          </button>
        </li>
      </ul>
      <UiEmpty
        v-else
        size="sm"
        title="还没有人工抽检样本"
        description="抽检分打在交付后的使用记录上，评过之后会按配方列在这里"
      >
        <template #icon><StarOutlined /></template>
      </UiEmpty>
    </UiCard>

    <!-- 全部配方质量明细：保留原有表格与三态 -->
    <UiCard class="panel-card table-card" padding="md">
      <template #header>
        <div class="panel-title-group">
          <h3 class="panel-title">全部配方质量明细</h3>
          <p class="panel-sub">逐行念后端现算的原始值；「—」表示样本不足，不是 0</p>
        </div>
        <span class="panel-chip">{{ rows.length }} 套配方</span>
      </template>

      <DataTable
        :data-source="rows"
        :columns="columns"
        :loading="loading"
        :error="loadError"
        :retry="load"
        empty-line="还没有模板配方；先到「配方库」建一套。"
        row-key="recipeKey"
        size="middle"
        :scroll="{ x: 1180 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <strong>{{ record.name }}</strong>
            <div class="recipe-quality__key">{{ record.recipeKey }}</div>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ statusLabel(record.status) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'generatedCount'">
            {{ record.generatedCount }}
          </template>
          <template v-else-if="column.key === 'passRate'">
            <div>{{ percentText(record.passRate) }}</div>
            <div v-if="record.passedCount + record.failedCount > 0" class="recipe-quality__muted">
              通过 {{ record.passedCount }} / 未通过 {{ record.failedCount }}
            </div>
          </template>
          <template v-else-if="column.key === 'autoRevisionRounds'">
            {{ roundText(record.autoRevisionRounds, '轮') }}
          </template>
          <template v-else-if="column.key === 'manualRevisionRounds'">
            {{ roundText(record.manualRevisionRounds, '轮') }}
          </template>
          <template v-else-if="column.key === 'deadLinks'">
            <span :class="{ 'recipe-quality__danger': record.deadLinks > 0 }">{{ record.deadLinks }}</span>
          </template>
          <template v-else-if="column.key === 'avgRating'">
            <div>{{ roundText(record.avgRating, '分') }}</div>
            <div v-if="record.ratingCount > 0" class="recipe-quality__muted">
              抽检 {{ record.ratingCount }} 份
            </div>
          </template>
          <template v-else-if="column.key === 'lastUsedAt'">
            {{ formatDateTime(record.lastUsedAt) }}
          </template>
        </template>
      </DataTable>
    </UiCard>

    <!-- 具体配方问题进右侧玻璃抽屉：只展示接口已有字段 -->
    <UiDrawer
      v-model:open="detailOpen"
      :title="detailRow ? detailRow.name : '配方质量明细'"
      :subtitle="detailRow ? detailRow.recipeKey : ''"
      :width="440"
    >
      <template v-if="detailRow">
        <section class="drawer-section">
          <h4 class="drawer-label">状态与样本</h4>
          <dl class="drawer-grid">
            <div><dt>状态</dt><dd>{{ statusLabel(detailRow.status) }}</dd></div>
            <div><dt>生成</dt><dd>{{ detailRow.generatedCount }}</dd></div>
            <div><dt>通过</dt><dd>{{ detailRow.passedCount }}</dd></div>
            <div><dt>未通过</dt><dd>{{ detailRow.failedCount }}</dd></div>
          </dl>
        </section>

        <section class="drawer-section">
          <h4 class="drawer-label">通过率与返工</h4>
          <dl class="drawer-grid">
            <div><dt>一次通过率</dt><dd>{{ percentText(detailRow.passRate) }}</dd></div>
            <div><dt>自动返工</dt><dd>{{ roundText(detailRow.autoRevisionRounds, '轮') }}</dd></div>
            <div><dt>人工返工</dt><dd>{{ roundText(detailRow.manualRevisionRounds, '轮') }}</dd></div>
            <div>
              <dt>当前死链</dt>
              <dd :class="{ 'is-danger': detailRow.deadLinks > 0 }">{{ detailRow.deadLinks }}</dd>
            </div>
          </dl>
        </section>

        <section class="drawer-section">
          <h4 class="drawer-label">人工抽检与最近使用</h4>
          <dl class="drawer-grid">
            <div><dt>人工抽检均分</dt><dd>{{ roundText(detailRow.avgRating, '分') }}</dd></div>
            <div><dt>抽检样本</dt><dd>{{ detailRow.ratingCount > 0 ? `抽检 ${detailRow.ratingCount} 份` : '还没有抽检样本' }}</dd></div>
            <div><dt>最近使用</dt><dd>{{ formatDateTime(detailRow.lastUsedAt) }}</dd></div>
          </dl>
        </section>

        <p class="drawer-note">数值为「—」表示样本不足，不是 0；这里只摆质量接口现算的字段，不另算第二份口径。</p>
      </template>

      <template #footer>
        <a-button href="/portal/recipes" size="small">去配方库</a-button>
        <button type="button" class="ghost-control" @click="detailOpen = false">关闭</button>
      </template>
    </UiDrawer>

    <!-- 口径与明细：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="sheetOpen"
      title="口径与明细"
      :width="468"
      confirm-text="完成"
      :show-cancel="false"
      @confirm="sheetOpen = false"
    >
      <section class="sheet-section">
        <h4 class="sheet-section__label">当前读数</h4>
        <div class="sheet-card sheet-rows">
          <div class="sheet-row"><span>整体一次通过率</span><b>{{ percentText(totals.passRate) }}</b></div>
          <div class="sheet-row"><span>生成总数（次）</span><b>{{ totals.generated }}</b></div>
          <div class="sheet-row"><span>平均自动返工（按配方简单平均）</span><b>{{ roundText(totals.autoRounds, '轮') }}</b></div>
          <div class="sheet-row"><span>平均人工返工（按配方简单平均）</span><b>{{ roundText(totals.manualRounds, '轮') }}</b></div>
          <div class="sheet-row"><span>当前死链合计</span><b>{{ totals.deadLinks }}</b></div>
          <div class="sheet-row"><span>人工抽检均分（按样本加权）</span><b>{{ roundText(totals.avgRating, '分') }}</b></div>
        </div>
      </section>

      <section class="sheet-section">
        <h4 class="sheet-section__label">口径</h4>
        <div class="sheet-card help-text">
          <p>一次通过率：把全部可判样本合在一起算（通过 ÷ 可判），不是各行百分比的再平均。</p>
          <p>自动/人工返工：按「有样本的配方」简单平均，没有样本的配方不参与；0 轮是真实值，null 才是「—」。</p>
          <p>当前死链：这套配方用过的站点上当前仍 open 的站内死链数，是当前值，不是历史累计。</p>
          <p>人工抽检均分：按抽检样本数加权，跟单行均分来自同一批样本。</p>
          <p>全部指标来自后端现算的 /recipes/quality，这一页不拿使用记录二次推算、只做质量不做经营与毛利。</p>
        </div>
      </section>

      <section class="sheet-section">
        <h4 class="sheet-section__label">统计范围与缺口</h4>
        <div class="sheet-card help-text">
          <p>时间范围：质量接口按全部配方的使用记录现算、没有时间参数，所以范围固定在「全部时间」。</p>
          <p>趋势：接口只回当前快照，没有按天的序列；拿不到趋势时这一格摆空态说明，不编一条线。</p>
          <p>排行：问题配方与抽检分维度都由接口已有字段（当前死链、未通过次数、人工返工、抽检均分与样本数）直接排序得到。</p>
        </div>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  CheckCircleOutlined,
  CheckOutlined,
  DisconnectOutlined,
  DownOutlined,
  LineChartOutlined,
  PercentageOutlined,
  ProfileOutlined,
  ReloadOutlined,
  RightOutlined,
  StarOutlined,
  ThunderboltOutlined
} from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiEmpty, UiPopover, UiSheet } from '../../components/ui'
import { recipesApi, type RecipeQualityRow } from '../../api/recipes'
import { formatDateTime } from '../../utils/format'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 配方质量看板（SPEC-T b4）。
 *
 * 三条纪律：
 * 1. 全部指标来自后端现算的 `/recipes/quality`，这一页不拿使用记录二次推算、不造第二份口径；
 * 2. null 一律显示「—」（样本不足），不被写成 0——0 分与没抽检是两件事；
 * 3. 只做质量，不做经营/毛利；配方数据本身（名称、状态）原样来自接口。
 */

const columns = [
  { title: '配方', key: 'name' },
  { title: '状态', key: 'status' },
  { title: '生成', key: 'generatedCount' },
  { title: '一次通过率', key: 'passRate' },
  { title: '自动返工', key: 'autoRevisionRounds' },
  { title: '人工返工', key: 'manualRevisionRounds' },
  { title: '当前死链', key: 'deadLinks' },
  { title: '人工抽检', key: 'avgRating' },
  { title: '最近使用', key: 'lastUsedAt' }
]

const statusOptions = [
  { value: 'draft', label: '草稿' },
  { value: 'published', label: '已发布' },
  { value: 'disabled', label: '已停用' }
]

const loading = ref(false)
const loadError = ref('')
const rows = ref<RecipeQualityRow[]>([])

/**
 * 顶部 KPI 的口径：
 * - 通过率把全部可判样本合在一起算（不是各行百分比的再平均）；
 * - 返工轮次按「有样本的配方」简单平均，界面标题已写明；
 * - 抽检均分按 ratingCount 加权，跟单行均分的来源保持同一批样本。
 */
const totals = computed(() => {
  let generated = 0
  let passed = 0
  let failed = 0
  let deadLinks = 0
  let ratingWeighted = 0
  let ratingCount = 0
  const autoRounds: number[] = []
  const manualRounds: number[] = []
  for (const row of rows.value) {
    generated += row.generatedCount || 0
    passed += row.passedCount || 0
    failed += row.failedCount || 0
    deadLinks += row.deadLinks || 0
    if (row.autoRevisionRounds != null) autoRounds.push(row.autoRevisionRounds)
    if (row.manualRevisionRounds != null) manualRounds.push(row.manualRevisionRounds)
    if (row.avgRating != null && row.ratingCount > 0) {
      ratingWeighted += row.avgRating * row.ratingCount
      ratingCount += row.ratingCount
    }
  }
  const judgeable = passed + failed
  return {
    generated,
    passRate: judgeable ? round1(passed * 100.0 / judgeable) : null,
    autoRounds: average(autoRounds),
    manualRounds: average(manualRounds),
    deadLinks,
    avgRating: ratingCount ? round1(ratingWeighted / ratingCount) : null,
    judgeable,
    autoSamples: autoRounds.length,
    manualSamples: manualRounds.length
  }
})

/** 时间范围：接口没有时间参数，唯一可选「全部时间」；其余档位只说明缺的是后端口径 */
const rangeOpen = ref(false)
const activeRange = ref('all')
const rangeScopes = [
  { value: 'all', label: '全部时间', available: true },
  { value: '7d', label: '近 7 天', available: false },
  { value: '30d', label: '近 30 天', available: false },
  { value: '90d', label: '近 90 天', available: false }
]

function selectRange(option: { value: string; available: boolean }) {
  if (!option.available) return
  activeRange.value = option.value
  rangeOpen.value = false
}

/** 口径与明细 Sheet */
const sheetOpen = ref(false)

/** 右侧抽屉：具体配方的质量问题明细 */
const detailOpen = ref(false)
const detailRow = ref<RecipeQualityRow | null>(null)

function openRecipe(row: RecipeQualityRow) {
  detailRow.value = row
  detailOpen.value = true
}

/**
 * 问题配方：当前有死链、有未通过或有人工返工的配方（只用接口已有字段判定）。
 * 排序依次比当前死链、未通过次数、人工返工，都相同再让通过率低的在前。
 */
const problemRows = computed(() =>
  rows.value
    .filter(row => (row.deadLinks || 0) > 0 || (row.failedCount || 0) > 0 || (row.manualRevisionRounds || 0) > 0)
    .slice()
    .sort(
      (a, b) =>
        (b.deadLinks || 0) - (a.deadLinks || 0) ||
        (b.failedCount || 0) - (a.failedCount || 0) ||
        (b.manualRevisionRounds || 0) - (a.manualRevisionRounds || 0) ||
        (a.passRate ?? 101) - (b.passRate ?? 101)
    )
)

/** 人工抽检分维度：只列有抽检样本的配方，低分在前 */
const sampledRows = computed(() =>
  rows.value
    .filter(row => row.ratingCount > 0 && row.avgRating != null)
    .slice()
    .sort((a, b) => (a.avgRating ?? 0) - (b.avgRating ?? 0) || b.ratingCount - a.ratingCount)
)

/** 抽检分条：满分 5 分，条宽按得分占比，夹在 0–100% */
function ratingWidth(value: number | null | undefined): string {
  if (value == null) return '0%'
  const pct = Math.max(0, Math.min(100, (value / 5) * 100))
  return `${pct.toFixed(1)}%`
}

function round1(value: number): number {
  return Math.round(value * 10.0) / 10.0
}

function average(values: number[]): number | null {
  if (!values.length) return null
  return round1(values.reduce((sum, value) => sum + value, 0) / values.length)
}

/** null → 「—」；有值时保留一位小数并带单位（轮 / 分） */
function roundText(value: number | null | undefined, unit: string): string {
  return value == null ? '—' : `${value.toFixed(1)} ${unit}`
}

/** passRate 后端已是百分数（83.3 = 83.3%），这里只补单位，不再乘 100 */
function percentText(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(1)}%`
}

function statusLabel(value: string | null | undefined): string {
  if (!value) return '—'
  return statusOptions.find(option => option.value === value)?.label || value
}

function statusColor(value: string | null | undefined): string {
  if (value === 'published') return 'green'
  if (value === 'draft') return 'orange'
  return 'default'
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    rows.value = (await recipesApi.quality()) || []
  } catch (error: any) {
    loadError.value = error?.message || '配方质量加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.recipe-quality.intro']
  robot.announce(
    { key: 'portal.recipe-quality.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void load()
})
</script>

<style scoped lang="less">
.recipe-quality {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;

  :deep(.page-title) {
    margin-bottom: 0;
  }

  &__notice {
    margin: 0;
    border-radius: 12px;
  }

  &__key {
    margin-top: 2px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    word-break: break-all;
  }

  &__muted {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__danger {
    color: var(--ui-danger-text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

/* 顶部工具条：玻璃只用于工具栏控件与浮层触发器 */
.header-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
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
  font-weight: 400;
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
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__chev {
    flex: none;
    font-size: 10px;
    color: var(--ui-label-3);
  }
}

.glass-button.ant-btn {
  height: 28px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg);
  }
}

.ghost-control {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 12px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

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

.range-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px;

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;

    &:hover:not(:disabled) {
      background: var(--ui-fill);
    }

    &:disabled {
      color: var(--ui-label-3);
      cursor: not-allowed;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: -1px;
    }
  }

  &__check {
    flex: none;
    font-size: 12px;
    color: var(--ui-accent-text);
  }

  &__note {
    margin: 4px 8px 4px;
    padding-top: 6px;
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    color: var(--ui-label-2);
    border-top: 1px solid var(--ui-hairline);
  }
}

/* 四张核心指标卡：纯白、不透明、不模糊 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  transition: opacity var(--ui-dur-fast) ease;

  &.is-refreshing {
    opacity: 0.6;
  }
}

.kpi-tile {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    font-size: 15px;
    border-radius: 50%;
    box-shadow: inset 0 1px 0 var(--ui-glass-highlight);

    &--blue {
      color: var(--ui-accent);
      background: var(--ui-accent-soft);
    }

    &--indigo {
      color: var(--ui-accent-text);
      background: var(--ui-fill);
    }

    &--orange {
      color: var(--ui-orange-text);
      background: var(--ui-surface-subtle);
    }

    &--green {
      color: var(--ui-green-text);
      background: var(--ui-surface-subtle);
    }
  }

  &__info {
    min-width: 0;
    flex: 1;
  }

  :deep(.ant-statistic-title) {
    margin-bottom: 3px;
    font-size: var(--ui-font-micro);
    line-height: 1.35;
    color: var(--ui-label-2);
  }

  :deep(.ant-statistic-content) {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.025em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }

  &__hint {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    margin-top: 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  &--danger :deep(.ant-statistic-content) {
    color: var(--ui-danger-text);
  }
}

/* 卡内小读（生成总数）：和后面的说明同一行，读数字号跟正文对齐 */
.inline-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;

  :deep(.ant-statistic-title) {
    margin-bottom: 0;
    font-size: var(--ui-font-micro);
    line-height: 1.4;
    color: var(--ui-label-2);
  }

  :deep(.ant-statistic-content) {
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

/* 主区两列：左趋势图，右问题配方排行 */
.board-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(300px, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
  transition: opacity var(--ui-dur-fast) ease;

  &.is-refreshing {
    opacity: 0.6;
  }
}

.panel-card {
  min-width: 0;

  :deep(.ui-card__footer) {
    margin-top: 10px;
  }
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

.panel-chip {
  flex: none;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
}

.panel-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  small {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }
}

.link-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  min-height: 24px;
  padding: 0 2px;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 4px;
  }

  &__chev {
    color: var(--ui-label-3);
    font-size: 10px;
  }
}

/* 趋势图：接口没有按天序列，摆空态说明，不编一条线 */
.trend-body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 212px;
}

/* 骨架：首屏读数未到时先占位，不把空数组念成「没有」 */
.rank-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;

  i {
    display: block;
    height: 46px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
    animation: recipe-quality-pulse 1.4s ease-in-out infinite;
  }
}

/* 问题配方排行 */
.rank-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rank-item__btn {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  width: 100%;
  padding: 9px 10px;
  text-align: left;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-surface);
    box-shadow: var(--ui-shadow-card);
  }

  &:active {
    transform: scale(0.99);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.rank-index {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-sm);

  &.is-top {
    color: var(--ui-danger-text);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
  }
}

.rank-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.rank-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
}

.rank-name {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: var(--ui-font-body-line);
}

.rank-key {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  word-break: break-all;
}

.rank-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.rank-stat {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  &.is-danger {
    color: var(--ui-danger-text);
    font-weight: 600;
  }
}

.rank-chev {
  flex: none;
  margin-top: 5px;
  color: var(--ui-label-3);
  font-size: 10px;
}

/* 人工抽检分：列表维度，低分在前 */
.sample-card {
  :deep(.ui-card__header) {
    align-items: center;
  }
}

.sample-total {
  flex: none;
  text-align: right;

  :deep(.ant-statistic-title) {
    margin-bottom: 2px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.35;
  }

  :deep(.ant-statistic-content) {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.025em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

.sample-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sample-item__btn {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  height: 100%;
  padding: 10px 12px;
  text-align: left;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-surface);
    box-shadow: var(--ui-shadow-card);
  }

  &:active {
    transform: scale(0.99);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.sample-item__name {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: var(--ui-font-body-line);
}

.sample-item__key {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  word-break: break-all;
}

.sample-item__line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.sample-bar {
  flex: 1;
  height: 6px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  i {
    display: block;
    height: 100%;
    background: var(--ui-accent);
    border-radius: inherit;
    transition: width var(--ui-dur-popover) var(--ui-ease-spring);
  }
}

.sample-item__score {
  flex: none;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.sample-item__count {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

/* 全部配方质量明细 */
.table-card {
  :deep(.ant-table-wrapper) {
    font-size: var(--ui-font-body);
  }
}

/* 抽屉内分组 */
.drawer-section {
  & + & {
    margin-top: 14px;
  }
}

.drawer-label {
  margin: 0 0 6px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.drawer-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin: 0;
  overflow: hidden;
  background: var(--ui-hairline);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);

  > div {
    padding: 8px 11px;
    background: var(--ui-surface);
  }

  dt {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  dd {
    margin: 2px 0 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    word-break: break-word;

    &.is-danger {
      color: var(--ui-danger-text);
    }
  }
}

.drawer-note {
  margin: 14px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

/* Sheet 内分组 */
.sheet-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sheet-section__label {
  margin: 0 0 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.sheet-card {
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
}

.sheet-rows {
  display: flex;
  flex-direction: column;
}

.sheet-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 11px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  span {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  b {
    flex: none;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.help-text {
  padding: 9px 11px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;

  p {
    margin: 0 0 6px;
  }

  p:last-child {
    margin-bottom: 0;
  }
}

@keyframes recipe-quality-pulse {
  0%,
  100% {
    opacity: 0.6;
  }

  50% {
    opacity: 1;
  }
}

@media (max-width: 1100px) {
  .board-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .drawer-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .kpi-grid,
  .board-grid,
  .kpi-tile__icon,
  .sample-bar i {
    transition: none;
  }

  .rank-skeleton i {
    animation: none;
  }
}
</style>
