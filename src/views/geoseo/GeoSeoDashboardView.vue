<template>
  <div class="geoseo-dashboard-page">
    <PageTitle description="生成引擎优化全局视图">
      <template #extra>
        <div class="header-tools">
          <button
            type="button"
            class="glass-control glass-control--icon"
            :class="{ 'is-spinning': loading }"
            aria-label="刷新"
            title="刷新"
            @click="loadData"
          >
            <ReloadOutlined />
          </button>
          <button type="button" class="glass-control" @click="basisSheetOpen = true">
            <InfoCircleOutlined />
            <span>口径说明</span>
          </button>
        </div>
      </template>
    </PageTitle>

    <!-- 标题 + 平台汇总一句：摘要只留这一行，长口径与「GEO 总分为什么空着」都收进右上「口径说明」Sheet -->
    <p class="summary-line" data-testid="geoseo-summary">{{ platformSummary }}</p>

    <a-spin :spinning="loading">
      <div class="dashboard-content">
        <!-- 1. 索引状态统计：四张纯白指标卡，四个数都是库里的真实行数，不是算出来的 -->
        <section class="kpi-row" aria-label="索引状态统计">
          <UiStatTile label="文章总数" :value="dashboardData?.articleCount ?? 0" tone="blue">
            <template #icon><FileTextOutlined /></template>
          </UiStatTile>
          <UiStatTile
            label="已发布文章"
            :value="dashboardData?.publishedCount ?? 0"
            :hint="publishedRatioText"
            tone="green"
          >
            <template #icon><CheckCircleOutlined /></template>
          </UiStatTile>
          <UiStatTile label="竞品数量" :value="dashboardData?.competitorCount ?? 0" tone="orange">
            <template #icon><TeamOutlined /></template>
          </UiStatTile>
          <UiStatTile label="追踪关键词" :value="dashboardData?.keywordCount ?? 0" tone="indigo">
            <template #icon><KeyOutlined /></template>
          </UiStatTile>
        </section>

        <!-- 2. 下方单张纯白卡片：待优化建议表（按严重程度 / 风险从高到低排）；
             行点击开右侧抽屉看明细指标与处理入口，一键修复的操作与文案原样保留 -->
        <UiCard class="suggestions-card" padding="none">
          <template #header>
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">待优化建议</h3>
                <p class="panel-sub">按严重程度（高 → 中 → 低）排序；点击任意一行打开右侧抽屉，看这一条建议的明细指标与处理入口。</p>
              </div>
              <span class="panel-count">共 {{ sortedSuggestions.length }} 条</span>
            </div>
          </template>

          <div class="suggestion-tools">
            <p class="scope-note">
              平台侧跨租户的「客户 / 命中率 / 趋势」字段暂无后端口径，这里按 /geoseo/dashboard 的实际回包呈现（严重程度即风险档），完整口径见右上「口径说明」。
            </p>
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
          </div>

          <div class="suggestions-table">
            <data-table
              :data-source="sortedSuggestions"
              :columns="suggestionColumns"
              :loading="loading"
              :error="loadError"
              :retry="loadData"
              :custom-row="suggestionRow"
              row-key="message"
              size="middle"
            >
              <template #bodyCell="{ column, record, index }">
                <template v-if="column.key === 'selection'">
                  <span v-if="canFixSuggestions" @click.stop>
                    <a-checkbox
                      :checked="isSuggestionSelected(record)"
                      :disabled="fixingSuggestions || !record.dimension"
                      @change="() => toggleSuggestionSelection(record)"
                    />
                  </span>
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
                  <a-button size="small" type="link" @click.stop="fixSuggestion(record)">
                    {{ suggestionActionLabel(record) }}
                  </a-button>
                </template>
              </template>
            </data-table>
          </div>
        </UiCard>
      </div>
    </a-spin>

    <!-- 建议明细：右侧玻璃抽屉（行点击进来的地方），明细指标与处理入口都收在这里 -->
    <UiDrawer v-model:open="detailDrawerOpen" title="建议明细" :subtitle="detailSubtitle" :width="480">
      <div v-if="activeSuggestion" class="suggestion-detail">
        <div class="detail-hero">
          <div class="detail-hero__main">
            <strong class="detail-hero__message">{{ activeSuggestion.message }}</strong>
            <span class="detail-hero__meta">后端 /geoseo/dashboard 原样回传的待优化建议</span>
          </div>
          <a-tag :color="getSeverityColor(activeSuggestion.severity)">
            {{ getSeverityLabel(activeSuggestion.severity) }}
          </a-tag>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">明细指标</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>严重程度</dt>
              <dd>{{ getSeverityLabel(activeSuggestion.severity) }}（{{ activeSuggestion.severity }}）</dd>
            </div>
            <div class="detail-list__row">
              <dt>维度</dt>
              <dd>{{ activeSuggestion.dimension || '后端没有给维度，这条只能人工处理' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>可一键修复</dt>
              <dd>
                {{ activeSuggestion.dimension
                  ? '是：后台按维度逐篇补文章元信息/摘要/结构化数据'
                  : '否：这条没有维度，不进一键修复' }}
              </dd>
            </div>
            <div class="detail-list__row">
              <dt>处理入口</dt>
              <dd>{{ suggestionActionLabel(activeSuggestion) }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">口径</h4>
          <p class="detail-note">
            这条建议由 /geoseo/dashboard 如实回传，本页不另算分数；命中率、趋势与抓取记录暂无后端字段，抽屉里因此不摆这些数，也不留占位假值。
          </p>
        </section>
      </div>
      <template #footer>
        <a-button @click="goFixActiveSuggestion">
          {{ activeSuggestion ? suggestionActionLabel(activeSuggestion) : '去处理' }}
        </a-button>
      </template>
    </UiDrawer>

    <!-- 口径说明：居中玻璃 Sheet；「GEO 总分已下线」那一格与那句硬性纪律都收在这里保挂载 -->
    <UiSheet
      v-model:open="basisSheetOpen"
      title="口径说明"
      :width="540"
      confirm-text="知道了"
      @confirm="basisSheetOpen = false"
    >
      <section class="sheet-section">
        <h4 class="sheet-section__label">这一屏每个数从哪来</h4>
        <dl class="rule-list">
          <div class="rule-row">
            <dt>数据来源</dt>
            <dd>这一屏只有一处取数口：GET /geoseo/dashboard。四张指标卡读的是库里的真实行数，待优化建议是后端如实给出的列表，本页不另算任何分数。</dd>
          </div>
          <div class="rule-row">
            <dt>四个计数</dt>
            <dd>文章总数 / 已发布文章 / 竞品数量 / 追踪关键词原样取自回包的 articleCount / publishedCount / competitorCount / keywordCount；读不到时按 0 摆，不代表真的没有数据。</dd>
          </div>
          <div class="rule-row">
            <dt>已发布占比</dt>
            <dd>已发布文章 ÷ 文章总数，是页面用两个真实计数相除得到的纯展示值，不是后端字段；文章总数为 0 时算不出，卡片上写「算不出已发布占比」。</dd>
          </div>
          <div class="rule-row">
            <dt>待优化建议</dt>
            <dd>按严重程度从高到低排（high → medium → low），也就是这一屏的「风险」档；没有 dimension 的建议不进一键修复，只能人工处理。点击任意一行在右侧抽屉里看这一条的明细。</dd>
          </div>
          <div class="rule-row">
            <dt>租户 GEO 表现表</dt>
            <dd>跨租户表要的「客户 / 命中率 / 趋势 / 风险」后端目前没有对应接口：没有跨租户名单，也没有命中率与趋势字段。本页因此按实际回包呈现，不摆推算出来的数，也不编造客户行。</dd>
          </div>
          <div class="rule-row">
            <dt>抓取记录</dt>
            <dd>抓取记录与可抓取性体检在 SEO 诊断台那一屏；/geoseo/dashboard 不返回抓取明细，这里不摆占位记录。</dd>
          </div>
          <div class="rule-row">
            <dt>读不到 ≠ 没有</dt>
            <dd>汇总这次没取到时，标题下面那一句会写明失败原因，四格按 0 摆、建议表进错误态，不会说成「没有问题」。</dd>
          </div>
        </dl>
      </section>

      <section class="sheet-section">
        <h4 class="sheet-section__label">为什么这里不做总分（GEO 总分已下线）</h4>
        <div class="score-block">
          <!-- 分数那一格：Q2-A 定稿删总分，这里只留「为什么空着」；从主屏收进口径 Sheet，内容一字不改 -->
          <state-block
            state="not-measured"
            :title="GEO_SCORE_TITLE"
            :detail="GEO_SCORE_DETAIL"
            :next="GEO_SCORE_NEXT"
          />
          <!-- 那句硬性纪律是多行的口径说明：收进折叠保挂载，不再常驻占屏（SPEC-管理台界面优化 §3.3） -->
          <fold-note summary="为什么这里不做总分">{{ METRIC_HARD_RULES.noCombinedScore }}</fold-note>
        </div>
      </section>
    </UiSheet>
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
  ReloadOutlined,
  InfoCircleOutlined,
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
import { UiCard, UiStatTile, UiDrawer, UiSheet } from '../../components/ui'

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
/** 行点击打开的右侧抽屉：存当前这一条建议（明细指标与处理入口都从它读） */
const detailDrawerOpen = ref(false)
const activeSuggestion = ref<SuggestionRow | null>(null)
/** 口径说明 Sheet：长口径与「GEO 总分已下线」那一格都收在这里 */
const basisSheetOpen = ref(false)
const {
  running: fixingSuggestions,
  logs: fixLogs,
  run: runAutoFix,
} = useAutoFixJob()
const latestFixLog = computed(() =>
  fixLogs.value.length ? fixLogs.value[fixLogs.value.length - 1].message : ''
)

/** 标题下面那一句平台汇总：只念真实回包里的数；失败就把失败说出来，不拿 0 冒充 */
const platformSummary = computed(() => {
  if (loadError.value) {
    return `汇总这次没取到：${loadError.value}。下面四格按 0 摆，不代表真的没有数据。`
  }
  const d = dashboardData.value
  if (!d) return '正在读取这一屏的库内真实计数与待优化建议…'
  const high = d.suggestions.filter(item => item.severity === 'high').length
  return `平台汇总：文章 ${d.articleCount} 篇（已发布 ${d.publishedCount} 篇）、竞品 ${d.competitorCount} 个、追踪关键词 ${d.keywordCount} 个；${d.suggestions.length} 条待优化建议${high ? `，其中高优先级 ${high} 条` : ''}。`
})

/** 已发布占比：两个真实计数相除的纯展示值，不是后端字段；文章总数为 0 时如实说算不出 */
const publishedRatioText = computed(() => {
  const d = dashboardData.value
  if (!d) return '汇总还没读到，算不出已发布占比'
  if (!d.articleCount) return '还没有文章，算不出已发布占比'
  const pct = Math.round((d.publishedCount / d.articleCount) * 1000) / 10
  return `已发布占比 ${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`
})

const detailSubtitle = computed(() => {
  const record = activeSuggestion.value
  if (!record) return ''
  return `严重程度：${getSeverityLabel(record.severity)}（${record.severity}）`
})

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

/** 行点击开右侧抽屉：明细指标与处理入口都在抽屉里，不直接从表里跳走（Spec v1.1 列表交互） */
function openSuggestionDetail(record: SuggestionRow) {
  activeSuggestion.value = record
  detailDrawerOpen.value = true
}

/** 整行可点；表里那几格（勾选框、去处理链接）各自 stop，不误开抽屉 */
function suggestionRow(record: SuggestionRow) {
  return { class: 'geoseo-suggestion-row', onClick: () => openSuggestionDetail(record) }
}

/** 抽屉里的处理入口走同一条跳转（fixSuggestion），跳走前先把抽屉关上 */
function goFixActiveSuggestion() {
  const record = activeSuggestion.value
  if (!record) return
  detailDrawerOpen.value = false
  fixSuggestion(record)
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
/* 留白归外壳（.workspace-area 给一次 32px）：本页只负责排版，不再叠第二层 padding */
.geoseo-dashboard-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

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

/* 页头玻璃控件（刷新 / 口径说明）：玻璃只在这类工具控件与抽屉、Sheet 上，内容卡仍是纯白 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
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

  svg {
    color: var(--ui-label-2);
  }

  &:hover {
    background: var(--ui-control-bg);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &--icon {
    width: var(--ui-control-height-md);
    padding: 0;
  }

  &.is-spinning svg {
    animation: geoseo-spin 0.9s linear infinite;
  }
}

@keyframes geoseo-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 标题下面那句平台汇总：一句、一行，超出截断由 title 兜住 */
.summary-line {
  margin: 0;
  padding: 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.dashboard-content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

/* 四张纯白指标卡：不透明、不做毛玻璃 */
.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);

  @media (max-width: 1100px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ── 单张纯白主卡：待优化建议表 ── */
.suggestions-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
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

.panel-count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.suggestion-tools {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px 8px;
}

.scope-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.suggestion-message {
  color: var(--ui-label);
}

.suggestion-index {
  margin-top: 2px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.suggestion-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  &__hint {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__current {
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.suggestion-log {
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface-subtle);
  padding: 8px 10px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__title {
    font-size: var(--ui-font-caption);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__status {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-3);
    &.is-running {
      color: var(--ui-accent-text);
    }
  }

  &__body {
    max-height: 160px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    color: var(--ui-label-2);
  }

  &__line {
    display: flex;
    gap: 8px;
  }

  &__time {
    flex-shrink: 0;
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }
}

.suggestion-result {
  margin-bottom: 0;
}

/* 表格：行高 36px（紧凑档），整行可点开右侧抽屉 */
.suggestions-table {
  min-width: 0;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 16px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height-compact);
    padding: 6px 16px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr.geoseo-suggestion-row) {
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.geoseo-suggestion-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

/* ── 右侧抽屉里的内容（内容由本页模板渲染，作用域样式照常命中） ── */
.suggestion-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-hero__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.detail-hero__message {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.45;
  word-break: break-word;
}

.detail-hero__meta {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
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
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-list__row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 8px 12px;

  &:not(:last-child) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  dt {
    flex: none;
    width: 76px;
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

.detail-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

/* ── 口径说明 Sheet ── */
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
  grid-template-columns: 132px minmax(0, 1fr);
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

/* 「GEO 总分已下线」那一格（StateBlock + 折叠纪律）：收在 Sheet 里保挂载 */
.score-block {
  padding: 4px 8px 10px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

@media (prefers-reduced-motion: reduce) {
  .glass-control,
  .suggestions-table :deep(.ant-table-tbody > tr.geoseo-suggestion-row) {
    transition: none;
  }

  .glass-control.is-spinning svg {
    animation: none;
  }
}
</style>
