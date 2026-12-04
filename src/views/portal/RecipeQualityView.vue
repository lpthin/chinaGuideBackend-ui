<template>
  <PageShell
    class="recipe-quality"
    title="配方质量看板"
    subtitle="只算质量：一次通过率、自动/人工返工、当前死链与人工抽检分；不做经营与毛利。数值为「—」表示样本不足，不是 0。"
  >
    <template #actions>
      <a-button href="/portal/recipes">模板配方库</a-button>
      <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
    </template>

    <a-alert v-if="loadError" type="error" show-icon class="recipe-quality__notice" :message="loadError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有配方库的读口。</template>
    </a-alert>

    <a-row :gutter="[12, 12]" class="recipe-quality__kpis">
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small"><a-statistic title="生成总数（次）" :value="totals.generated" /></a-card>
      </a-col>
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small">
          <a-statistic title="整体一次通过率" :value="percentText(totals.passRate)" />
        </a-card>
      </a-col>
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small">
          <a-statistic title="平均自动返工（按配方简单平均）" :value="roundText(totals.autoRounds, '轮')" />
        </a-card>
      </a-col>
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small">
          <a-statistic title="平均人工返工（按配方简单平均）" :value="roundText(totals.manualRounds, '轮')" />
        </a-card>
      </a-col>
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small"><a-statistic title="当前死链合计" :value="totals.deadLinks" /></a-card>
      </a-col>
      <a-col :xs="24" :sm="12" :lg="8">
        <a-card size="small">
          <a-statistic title="人工抽检均分（按样本加权）" :value="roundText(totals.avgRating, '分')" />
        </a-card>
      </a-col>
    </a-row>

    <div class="admin-card">
      <DataTable
        :data-source="rows"
        :columns="columns"
        :loading="loading"
        :error="loadError"
        :retry="load"
        empty-line="还没有模板配方；先到「模板配方库」建一套。"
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
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import PageShell from '../../components/PageShell.vue'
import DataTable from '../../components/DataTable.vue'
import { recipesApi, type RecipeQualityRow } from '../../api/recipes'
import { formatDateTime } from '../../utils/format'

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
    avgRating: ratingCount ? round1(ratingWeighted / ratingCount) : null
  }
})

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
  load()
})
</script>

<style scoped lang="less">
.recipe-quality {
  &__notice {
    margin-bottom: 12px;
  }

  &__kpis {
    margin-bottom: 16px;
  }

  &__key {
    margin-top: 2px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    word-break: break-all;
  }

  &__muted {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__danger {
    color: #b91c1c;
    font-weight: 600;
  }
}
</style>
