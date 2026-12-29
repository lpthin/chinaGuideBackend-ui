<template>
  <div class="geoseo-dashboard-page admin-page">
    <PageTitle description="生成引擎优化全局视图" />
    <a-spin :spinning="loading">
      <div class="dashboard-content">
        <!-- 1. 分数那一格：Q2-A 定稿删总分，这里只留「为什么空着」 -->
        <section class="admin-card">
          <div class="admin-sec">GEO 总分</div>
          <state-block
            state="not-measured"
            :title="GEO_SCORE_TITLE"
            :detail="GEO_SCORE_DETAIL"
            :next="GEO_SCORE_NEXT"
          />
          <!-- 那句硬性纪律是多行的口径说明：收进折叠保挂载，不再常驻占屏（SPEC-管理台界面优化 §3.3） -->
          <fold-note summary="为什么这里不做总分">{{ METRIC_HARD_RULES.noCombinedScore }}</fold-note>
        </section>

        <!-- 2. 索引状态统计：这一屏剩下的四个数都是库里的真实行数，不是算出来的 -->
        <section class="admin-card">
          <div class="admin-sec">索引状态统计</div>
          <div class="kpi-row">
            <div class="admin-kpi admin-kpi--primary">
              <b>{{ dashboardData?.articleCount ?? 0 }}</b>
              <span><FileTextOutlined /> 文章总数</span>
            </div>
            <div class="admin-kpi admin-kpi--success">
              <b>{{ dashboardData?.publishedCount ?? 0 }}</b>
              <span><CheckCircleOutlined /> 已发布文章</span>
            </div>
            <div class="admin-kpi admin-kpi--burn">
              <b>{{ dashboardData?.competitorCount ?? 0 }}</b>
              <span><TeamOutlined /> 竞品数量</span>
            </div>
            <div class="admin-kpi admin-kpi--ai">
              <b>{{ dashboardData?.keywordCount ?? 0 }}</b>
              <span><KeyOutlined /> 追踪关键词</span>
            </div>
          </div>
        </section>

        <!-- 3. 待优化建议列表 -->
        <section class="admin-card">
          <div class="admin-sec">待优化建议</div>
          <div v-if="sortedSuggestions.length" class="suggestion-bar">
            <template v-if="canFixSuggestions">
              <span data-action="select-all-suggestions">
                <a-checkbox
                  :checked="allSuggestionsSelected"
                  :indeterminate="someSuggestionsSelected"
                  :disabled="fixingSuggestions"
                  @change="(e: any) => toggleSelectAllSuggestions(!!e.target.checked)"
                >
                  全选（{{ selectableSuggestions.length }} 条）
                </a-checkbox>
              </span>
              <a-button
                size="small"
                type="primary"
                :loading="fixingSuggestions"
                :disabled="!selectedSuggestionKeys.length || fixingSuggestions"
                data-action="fix-selected-suggestions"
                @click="fixSelectedSuggestions"
              >
                {{ fixSuggestionsButtonText }}
              </a-button>
              <span v-if="fixingSuggestions" class="suggestion-bar__current" data-testid="geoseo-fix-current">
                {{ latestFixLog || '已提交修复任务，正在等待后端执行…' }}
              </span>
              <span v-else-if="!selectedSuggestionKeys.length" class="suggestion-bar__hint">
                勾选要修复的建议，或勾全选后点一键修复（AI 补文章元信息/摘要，会消耗模型配额）
              </span>
            </template>
            <span v-else class="suggestion-bar__hint">
              一键修复需要页面管理权限（portal:page:manage）
            </span>
          </div>
          <div v-if="fixingSuggestions || fixLogs.length" class="suggestion-log" data-testid="geoseo-fix-log">
            <div class="suggestion-log__head">
              <span class="suggestion-log__title">修复步骤日志</span>
              <span class="suggestion-log__status" :class="{ 'is-running': fixingSuggestions }">
                {{ fixingSuggestions ? '后台执行中，实时更新…' : '已结束' }}
              </span>
            </div>
            <div ref="fixLogRef" class="suggestion-log__body">
              <div v-if="!fixLogs.length" class="suggestion-log__line">正在提交修复任务…</div>
              <div v-for="(line, idx) in fixLogs" :key="idx" class="suggestion-log__line">
                <span v-if="line.time" class="suggestion-log__time">{{ line.time }}</span>
                <span>{{ line.message }}</span>
              </div>
            </div>
          </div>
          <a-alert
            v-if="fixResult"
            type="info"
            show-icon
            closable
            class="suggestion-result"
            :message="`一键修复完成：成功 ${fixResult.fixedCount} 项，跳过 ${fixResult.skippedCount} 项，失败 ${fixResult.failedCount} 项`"
            @close="fixResult = null"
          >
            <template #description>
              <div v-for="(item, idx) in fixResult.skipped" :key="`skip-${idx}`">
                跳过「{{ item.title || item.code }}」：{{ item.reason }}
              </div>
              <div v-for="(item, idx) in fixResult.failed" :key="`fail-${idx}`">
                失败「{{ item.title || item.kind }}」：{{ item.reason }}
              </div>
            </template>
          </a-alert>
          <data-table
            :data-source="sortedSuggestions"
            :columns="suggestionColumns"
            :loading="loading"
            :error="loadError"
            :retry="loadData"
            row-key="message"
            size="middle"
          >
            <template #bodyCell="{ column, record, index }">
              <template v-if="column.key === 'selection'">
                <a-checkbox
                  v-if="canFixSuggestions"
                  :checked="isSuggestionSelected(record)"
                  :disabled="fixingSuggestions || !record.dimension"
                  @change="() => toggleSuggestionSelection(record)"
                />
              </template>
              <template v-else-if="column.key === 'severity'">
                <a-tag :color="getSeverityColor(record.severity)">
                  {{ getSeverityLabel(record.severity) }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'message'">
                <div class="suggestion-message">{{ record.message }}</div>
                <div class="suggestion-index">建议 #{{ index + 1 }}</div>
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-button size="small" type="link" @click="fixSuggestion(record)">
                  {{ suggestionActionLabel(record) }}
                </a-button>
              </template>
            </template>
          </data-table>
        </section>
      </div>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  FileTextOutlined,
  CheckCircleOutlined,
  TeamOutlined,
  KeyOutlined,
} from '@ant-design/icons-vue'
import StateBlock from '../../components/StateBlock.vue'
import DataTable from '../../components/DataTable.vue'
import FoldNote from '../../components/FoldNote.vue'
import { METRIC_HARD_RULES } from '../../copy/metrics'
import { logError } from '../../utils/errorLog'
import { geoDashboardApi } from '../../api/geoseo'
import { seoDiagnosticApi, type SeoAutoFixResult } from '../../api/seoDiagnostic'
import { useAuthStore } from '../../stores/auth'
import { useAutoFixJob } from '../../utils/autoFixJob'
import type { GeoDashboard } from '../../types/geoseo'
import PageTitle from '../../components/PageTitle.vue'

/**
 * GEO 总览（Spec-F §1.3 / §0.4 Q2-A）。
 *
 * 这一屏今天只剩两类东西：库里的真实行数，与后端如实给出的待优化建议。
 * 那个「GEO总分」与它的六维度评分已经下线：它们由 `GeoDashboardController:90` 那类
 * 「配置字段填没填」的二值当场加权造出来（crawlerAccessibility = robotsTxt 非空 ? 100 : 50），
 * 没抓过爬虫、没测过引用，摆在界面上就是谎报（§9.6）。空着的那一格用 StateBlock 说明白
 * 「谁将来填它」，不静悄悄留个数字。
 * 「排名变化概览」也一并撤了：它的源表 `geoseo_keyword_rank` 没有数据源，
 * `/api/geoseo/keywords/{id}/check` 现在返回 501 NOT_IMPLEMENTED（Q7-A），页面留着只是错觉。
 */

const GEO_SCORE_TITLE = 'GEO 总分已下线：这里没有真观测值可显示'
const GEO_SCORE_DETAIL =
  '总分与六维度评分来自「配置字段填没填」的当场加权，不是任何能力的测量，已从界面上删除。'
const GEO_SCORE_NEXT =
  '补上这一格的是「分平台 × 分指标」矩阵（引用探测的每一轮真数）与可抓取性体检清单（那六项实测）：'
  + '前者在 GEO 诊断报告里，后者已经在「可抓取性体检」那一页，六项各一行、各带自己的证据。'

const router = useRouter()
const loading = ref(false)
const loadError = ref<string | null>(null)
const dashboardData = ref<GeoDashboard | null>(null)

const loadData = async () => {
  loading.value = true
  loadError.value = null
  try {
    dashboardData.value = await geoDashboardApi.get()
  } catch (error) {
    loadError.value = (error as Error).message || '加载 GEO 总览数据失败'
    logError('geoseo-dashboard-load', error)
  } finally {
    loading.value = false
  }
}

const suggestionColumns = [
  { title: '', key: 'selection', width: 44 },
  { title: '严重程度', key: 'severity', width: 120 },
  { title: '建议', key: 'message' },
  { title: '操作', key: 'actions', width: 150 }
]

type SuggestionRow = GeoDashboard['suggestions'][number]
const authStore = useAuthStore()
const canFixSuggestions = computed(
  () => authStore.isSuperAdmin || authStore.hasPermission('portal:page:manage')
)
const selectedSuggestionKeys = ref<string[]>([])
const fixResult = ref<SeoAutoFixResult | null>(null)
const fixLogRef = ref<HTMLElement | null>(null)
const {
  running: fixingSuggestions,
  logs: fixLogs,
  run: runAutoFix,
} = useAutoFixJob()
const latestFixLog = computed(() =>
  fixLogs.value.length ? fixLogs.value[fixLogs.value.length - 1].message : ''
)

watch(fixLogs, async () => {
  await nextTick()
  const el = fixLogRef.value
  if (el) el.scrollTop = el.scrollHeight
})

function suggestionKey(record: SuggestionRow): string {
  return String(record.message || '')
}

function isSuggestionSelected(record: SuggestionRow): boolean {
  return selectedSuggestionKeys.value.includes(suggestionKey(record))
}

function toggleSuggestionSelection(record: SuggestionRow) {
  if (!record.dimension) return
  const key = suggestionKey(record)
  selectedSuggestionKeys.value = isSuggestionSelected(record)
    ? selectedSuggestionKeys.value.filter(item => item !== key)
    : [...selectedSuggestionKeys.value, key]
}

const selectableSuggestions = computed(() =>
  sortedSuggestions.value.filter(item => !!item.dimension)
)

const selectedSuggestions = computed(() =>
  sortedSuggestions.value.filter(item => !!item.dimension && isSuggestionSelected(item))
)

const allSuggestionsSelected = computed(
  () => selectableSuggestions.value.length > 0
    && selectedSuggestions.value.length === selectableSuggestions.value.length
)

const someSuggestionsSelected = computed(
  () => selectedSuggestions.value.length > 0
    && selectedSuggestions.value.length < selectableSuggestions.value.length
)

function toggleSelectAllSuggestions(checked: boolean) {
  selectedSuggestionKeys.value = checked
    ? selectableSuggestions.value.map(suggestionKey)
    : []
}

const fixSuggestionsButtonText = computed(() => {
  if (allSuggestionsSelected.value) {
    return `一键修复全部（${selectableSuggestions.value.length}条）`
  }
  return `一键修复所选（${selectedSuggestions.value.length}条）`
})

/** 一键修复所选建议：后台按维度逐篇补文章元信息/摘要/结构化数据，前端按步骤日志实时展示进度 */
async function fixSelectedSuggestions() {
  const selected = selectedSuggestions.value
  if (!selected.length || fixingSuggestions.value) return
  loadError.value = null
  fixResult.value = null
  const dimensions = [...new Set(selected.map(item => item.dimension).filter((d): d is string => !!d))]
  await runAutoFix({
    start: () => seoDiagnosticApi.autoFixDimensions(dimensions),
    onDone: async (res) => {
      fixResult.value = res
      if (res.fixedCount > 0) {
        message.success(`已修复 ${res.fixedCount} 项${res.skippedCount || res.failedCount ? `，跳过 ${res.skippedCount} 项，失败 ${res.failedCount} 项` : ''}`)
      } else if (res.failedCount > 0) {
        message.warning('所选建议修复失败，原因见下方说明')
      } else {
        message.info('所选建议需要人工处理，处理方式见下方说明')
      }
      selectedSuggestionKeys.value = []
      await loadData()
    },
    onFail: (msg) => {
      message.error(msg || '一键修复失败')
      logError('geoseo-dashboard-fix', msg)
    }
  })
}

/** 建议落到能改它的页面：品牌权威 → 企业信息，其余（llmsSummary/schema/SEO 元信息/正文）→ 文章列表逐篇改 */
function suggestionActionLabel(record: { dimension?: string }): string {
  return record.dimension === 'brandAuthority' ? '去完善企业信息' : '去文章列表处理'
}

function fixSuggestion(record: { dimension?: string }) {
  if (record.dimension === 'brandAuthority') {
    void router.push({ name: 'workspace-portal-company' })
    return
  }
  void router.push({ name: 'workspace-articles' })
}

// 建议按严重程度排序: high -> medium -> low
const sortedSuggestions = computed(() => {
  const list = dashboardData.value?.suggestions ?? []
  const order: Record<string, number> = { high: 0, medium: 1, low: 2 }
  return [...list].sort((a, b) => {
    const oa = order[a.severity] ?? 99
    const ob = order[b.severity] ?? 99
    return oa - ob
  })
})

function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'high':
      return 'red'
    case 'medium':
      return 'orange'
    case 'low':
      return 'blue'
    default:
      return 'default'
  }
}

function getSeverityLabel(severity: string): string {
  switch (severity) {
    case 'high':
      return '高'
    case 'medium':
      return '中'
    case 'low':
      return '低'
    default:
      return severity
  }
}

onMounted(() => {
  loadData()
})
</script>

<style lang="less" scoped>
/* 留白归外壳（.workspace-area 给一次 32px）：admin-page 在这里只负责页底色，不再叠第二层 padding
   （同 components/PageShell.vue 的做法，避免外壳 32 + 本页 24 又摞回 56） */
.geoseo-dashboard-page.admin-page {
  padding: 0;
}

.dashboard-content {
  .admin-card {
    .admin-sec {
      margin-top: 0;
    }
  }

  .admin-card:last-child {
    margin-bottom: 0;
  }
}

.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--admin-space-2);

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, 1fr);
  }

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }

  .admin-kpi span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
}

.suggestion-message {
  color: var(--admin-text-primary);
}

.suggestion-index {
  margin-top: 2px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.suggestion-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;

  &__hint {
    color: var(--admin-text-muted, #8a94a6);
    font-size: var(--admin-font-size-caption);
  }

  &__current {
    color: var(--admin-primary, #2563eb);
    font-size: var(--admin-font-size-caption);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.suggestion-log {
  border: 1px solid var(--admin-border-soft, #e5e7eb);
  border-radius: 8px;
  background: var(--admin-surface-soft, #fafbfc);
  padding: 8px 10px;
  margin-bottom: 8px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__title {
    font-size: var(--admin-font-size-caption);
    font-weight: 600;
    color: var(--admin-text-primary, #1f2937);
  }

  &__status {
    font-size: 12px;
    color: var(--admin-text-muted, #8a94a6);
    &.is-running {
      color: var(--admin-primary, #2563eb);
    }
  }

  &__body {
    max-height: 160px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--admin-text-secondary, #4b5563);
  }

  &__line {
    display: flex;
    gap: 8px;
  }

  &__time {
    flex-shrink: 0;
    color: var(--admin-text-muted, #8a94a6);
    font-variant-numeric: tabular-nums;
  }
}

.suggestion-result {
  margin-bottom: 8px;
}
</style>
