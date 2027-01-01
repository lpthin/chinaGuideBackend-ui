<script setup lang="ts">
/**
 * SEO 诊断台（诊断工作台第一个 tab，默认进入）：
 * 站在 SEO 专家视角按「能抓到 → 能被收录 → 搜索结果能展示 → 内容有深度 → 搜得到」五步组织，
 * 顶部给可解释的健康分与优先修复问题，明细分 5 个页签；原「可抓取性体检」收编在「抓取与索引」。
 * 健康分只统计已测量规则，未测量不进分母；外部平台未接入时不伪造数据。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ReloadOutlined } from '@ant-design/icons-vue'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type { SeoAutoFixResult, SeoIssueRow, SeoOverview } from '../../api/seoDiagnostic'
import { useAutoFixJob } from '../../utils/autoFixJob'
import ExplainHint from '../../components/ExplainHint.vue'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import { PH_NOT_MEASURED, PH_NONE } from '../../utils/display'
import GeoCrawlabilityView from '../geoseo/GeoCrawlabilityView.vue'
import SeoAccessPanel from './SeoAccessPanel.vue'
import SeoContentPanel from './SeoContentPanel.vue'
import SeoPagesPanel from './SeoPagesPanel.vue'
import SeoSearchPanel from './SeoSearchPanel.vue'
import {
  dateTimeText,
  funnelMeta,
  gradeMeta,
  numText,
  pctOrZero,
  pctText,
  severityMeta,
  categoryMeta,
  verdictMeta
} from './seoModel'
import { UiCard, UiDrawer, UiSegmented } from '../../components/ui'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
/** 一键修复会写入页面/文章元信息并调模型，写闸挂页面管理码（portal:page:manage） */
const canFixIssues = computed(
  () => authStore.isSuperAdmin || authStore.hasPermission('portal:page:manage')
)
const selectedIssueCodes = ref<string[]>([])
const fixResult = ref<SeoAutoFixResult | null>(null)
const fixLogRef = ref<HTMLElement | null>(null)
const {
  running: fixingIssues,
  logs: fixLogs,
  run: runAutoFix,
} = useAutoFixJob()
const latestFixLog = computed(() =>
  fixLogs.value.length ? fixLogs.value[fixLogs.value.length - 1].message : ''
)

const days = ref(30)
const dayOptions = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 }
]
const loading = ref(false)
const loadError = ref<string | null>(null)
const overview = ref<SeoOverview | null>(null)
const refreshTick = ref(0)

const activeTab = ref<string>('pages')
const pagesIssue = ref<{ code: string; tick: number } | null>(null)
const detailRef = ref<HTMLElement | null>(null)
const crawlRef = ref<HTMLElement | null>(null)
let sectionScrolled = false

const siteName = computed(() => {
  const s = overview.value?.site
  return s?.name || s?.brandName || '未命名站点'
})
const siteDomain = computed(() => {
  const s = overview.value?.site
  return s?.domain || s?.baseUrl || ''
})

const health = computed(() => overview.value?.health || null)
const dimensions = computed(() => health.value?.dimensions || overview.value?.dimensions || [])
const rules = computed(() => health.value?.rules || overview.value?.rules || [])

const dimensionLabels = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const d of dimensions.value) map[d.key] = d.label
  return map
})

const ruleColumns = [
  { title: '规则', key: 'title', width: 250 },
  { title: '维度', key: 'dimension', width: 96 },
  { title: '结论', key: 'verdict', width: 104 },
  { title: '得分', key: 'score', width: 76 },
  { title: '实测', key: 'observed', width: 170 },
  { title: '目标', key: 'target', width: 130 },
  { title: '修复建议', key: 'suggestion' }
]

interface KpiCard {
  key: string
  label: string
  value: string
  hint: string
  muted: boolean
  actionLabel?: string
}

const kpiCards = computed<KpiCard[]>(() => {
  const o = overview.value
  const k = o?.kpis
  if (!o || !k) return []
  const connected = (o.external?.providers || []).filter((p) => p.connected)
  const connectedText = connected.length
    ? connected.map((p) => p.shortLabel || p.label).join(' · ')
    : '尚未接入外部搜索平台'
  return [
    {
      key: 'indexableUrls',
      label: '可索引 URL',
      value: numText(k.indexableUrls),
      hint: `页面 ${k.pages} · 文章 ${k.articles} · 案例 ${k.cases}`,
      muted: false
    },
    {
      key: 'seoCompleteRate',
      label: 'SEO 元信息完整率',
      value: pctText(k.seoCompleteRate),
      hint: '同时填写独立 SEO 标题与描述的 URL 占比',
      muted: k.seoCompleteRate === null || k.seoCompleteRate === undefined
    },
    {
      key: 'healthyRate',
      label: '健康页面率',
      value: pctText(k.healthyRate),
      hint: '单 URL 检查得分 ≥ 80（满分 100）的占比',
      muted: k.healthyRate === null || k.healthyRate === undefined
    },
    {
      key: 'crawlableFiles',
      label: '可抓取文件通过',
      value: `${k.crawlableFiles.passed} / ${k.crawlableFiles.measured}`,
      hint: `robots.txt / sitemap / llms.txt 共 ${k.crawlableFiles.total} 项，未测量不计入分母`,
      muted: false
    },
    {
      key: 'botVisits',
      label: '搜索与 AI 爬虫访问',
      value: numText(k.botVisits),
      hint: `近 ${o.days} 天访问日志中识别出的爬虫请求`,
      muted: false
    },
    {
      key: 'searchClicks',
      label: '自然搜索点击',
      value: k.searchClicks === null || k.searchClicks === undefined ? PH_NOT_MEASURED : numText(k.searchClicks),
      hint:
        k.searchClicks === null || k.searchClicks === undefined
          ? '未接入或未同步外部搜索平台，接入后展示真实点击'
          : `近 ${o.days} 天来自 Google / Bing / 百度的真实点击`,
      muted: k.searchClicks === null || k.searchClicks === undefined,
      actionLabel: k.searchClicks === null || k.searchClicks === undefined ? '去接入同步' : ''
    },
    {
      key: 'externalConnected',
      label: '外部平台已接入',
      value: `${k.externalConnected} / 4`,
      hint: connectedText,
      muted: connected.length === 0,
      actionLabel: connected.length < 4 ? '去接入配置' : ''
    },
    {
      key: 'contentAssets',
      label: '内容资产',
      value: `${k.articles} / ${k.cases}`,
      hint: '已发布文章 / 案例数量（不含独立页面）',
      muted: false
    }
  ]
})

const issueSummary = computed(() => {
  const o = overview.value
  if (!o) return ''
  return `共识别 ${o.counts.issues} 类问题，涉及 ${o.counts.urls} 个 URL；勾选后点「一键修复所选」由 AI 补齐元信息，也可点卡片看明细或单条「去修复」`
})

async function loadOverview() {
  loading.value = true
  loadError.value = null
  try {
    const res = await seoDiagnosticApi.overview({ days: days.value })
    overview.value = res
    const existing = new Set((res.topIssues ?? []).map(issue => String(issue.code)))
    selectedIssueCodes.value = selectedIssueCodes.value.filter(code => existing.has(code))
    applySectionFromRoute()
  } catch (e) {
    loadError.value = describeHttpError(e)
  } finally {
    loading.value = false
  }
}

function reloadAll() {
  refreshTick.value += 1
  void loadOverview()
}

function reloadOverviewOnly() {
  void loadOverview()
}

function applySectionFromRoute() {
  if (route.query.section !== 'crawlability') return
  activeTab.value = 'crawl'
  if (sectionScrolled || !overview.value?.hasSite) return
  sectionScrolled = true
  nextTick(() => {
    window.setTimeout(() => {
      crawlRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  })
}

function scrollToDetail() {
  nextTick(() => {
    detailRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function goSearch() {
  activeTab.value = 'search'
  scrollToDetail()
}

function focusIssue(issue: SeoIssueRow) {
  if (issue.category === 'tech' || String(issue.code || '').startsWith('CRAWL_')) {
    activeTab.value = 'crawl'
    scrollToDetail()
    return
  }
  pagesIssue.value = { code: issue.code, tick: Date.now() }
  activeTab.value = 'pages'
  scrollToDetail()
}

/** 诊断台每条问题都给出可执行的下一步：站点域名缺失去站点设置，其余进明细页由逐行「去修改」收口 */
function fixIssue(issue: SeoIssueRow) {
  if (issue.code === 'SITE_NO_DOMAIN') {
    void router.push({ name: 'workspace-portal-site-info' })
    return
  }
  focusIssue(issue)
}

/** 内容与站内结构页签的「去处理」：带着 issue 码跳到页面 SEO 明细并按该问题筛选 */
function onLocateIssue(issue: SeoIssueRow) {
  focusIssue(issue)
}

function isIssueSelected(issue: SeoIssueRow): boolean {
  return selectedIssueCodes.value.includes(String(issue.code))
}

function toggleIssueSelection(issue: SeoIssueRow) {
  const code = String(issue.code)
  selectedIssueCodes.value = isIssueSelected(issue)
    ? selectedIssueCodes.value.filter(item => item !== code)
    : [...selectedIssueCodes.value, code]
}

const allIssuesSelected = computed(() => {
  const all = overview.value?.topIssues ?? []
  return all.length > 0 && selectedIssueCodes.value.length === all.length
})

const someIssuesSelected = computed(() => {
  const all = overview.value?.topIssues ?? []
  return selectedIssueCodes.value.length > 0 && selectedIssueCodes.value.length < all.length
})

function toggleSelectAllIssues(checked: boolean) {
  selectedIssueCodes.value = checked
    ? (overview.value?.topIssues ?? []).map(issue => String(issue.code))
    : []
}

const fixIssuesButtonText = computed(() => {
  const total = overview.value?.topIssues.length ?? 0
  if (allIssuesSelected.value) return `一键修复全部（${total}条）`
  return `一键修复所选（${selectedIssueCodes.value.length}条）`
})

/** 一键修复所选：后台逐条调 AI 补 SEO 元信息，前端按后端步骤日志实时展示进度 */
async function fixSelectedIssues() {
  if (!selectedIssueCodes.value.length || fixingIssues.value) return
  loadError.value = null
  fixResult.value = null
  const codes = [...selectedIssueCodes.value]
  await runAutoFix({
    start: () => seoDiagnosticApi.autoFix(codes),
    onDone: (res) => {
      fixResult.value = res
      if (res.fixedCount > 0) {
        message.success(`已修复 ${res.fixedCount} 项${res.skippedCount || res.failedCount ? `，跳过 ${res.skippedCount} 项，失败 ${res.failedCount} 项` : ''}`)
      } else if (res.failedCount > 0) {
        message.warning('所选问题修复失败，原因见下方说明')
      } else {
        message.info('所选问题需要人工处理，处理方式见下方说明')
      }
      selectedIssueCodes.value = []
      reloadAll()
    },
    onFail: (msg) => message.error(msg || '一键修复失败')
  })
}

watch(fixLogs, () => {
  nextTick(() => {
    const el = fixLogRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
})

function dimensionLabel(key: string): string {
  return dimensionLabels.value[key] || key
}

function ruleScoreText(score: number | null | undefined): string {
  if (score === null || score === undefined) return PH_NOT_MEASURED
  return String(Math.round(score * 10) / 10)
}

/** 分数与漏斗状态配色：全部走 --ui-* 语义令牌，不在样式里另抄十六进制 */
function scoreColorVar(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'var(--ui-label-3)'
  if (score >= 80) return 'var(--ui-green-text)'
  if (score >= 60) return 'var(--ui-orange-text)'
  return 'var(--ui-danger-text)'
}

function funnelStroke(status: string | null | undefined): string {
  switch (String(status || 'unknown')) {
    case 'ok':
      return 'var(--ui-green-text)'
    case 'warn':
      return 'var(--ui-orange-text)'
    case 'fail':
      return 'var(--ui-danger-text)'
    default:
      return 'var(--ui-label-3)'
  }
}

/** 问题详情抽屉：行点击仍走 focusIssue 定位筛选，这里是显式「详情」入口，长示例与完整建议收进抽屉 */
const issueDrawerOpen = ref(false)
const activeIssue = ref<SeoIssueRow | null>(null)

function openIssueDetail(issue: SeoIssueRow) {
  activeIssue.value = issue
  issueDrawerOpen.value = true
}

function focusActiveIssue() {
  const issue = activeIssue.value
  if (!issue) return
  issueDrawerOpen.value = false
  focusIssue(issue)
}

function fixActiveIssue() {
  const issue = activeIssue.value
  if (!issue) return
  issueDrawerOpen.value = false
  fixIssue(issue)
}

watch(days, () => {
  reloadAll()
})

watch(
  () => route.query.section,
  () => {
    sectionScrolled = false
    applySectionFromRoute()
  }
)

onMounted(() => {
  void loadOverview()
})
</script>

<template>
  <div class="seo-diag">
    <!-- 顶部玻璃工具条：站点 + 时间窗 + 刷新；玻璃只在这类工具条上，下面内容卡仍是纯白不透明 -->
    <div class="seo-diag__bar">
      <div class="seo-diag__site">
        <template v-if="overview?.site">
          <span class="seo-diag__site-name">{{ siteName }}</span>
          <span v-if="siteDomain" class="seo-diag__site-domain">{{ siteDomain }}</span>
        </template>
        <span v-else class="seo-diag__site-name">SEO 诊断台</span>
        <span v-if="overview?.generatedAt" class="seo-diag__generated">
          数据生成于 {{ dateTimeText(overview.generatedAt) }}
        </span>
      </div>
      <div class="seo-diag__actions">
        <UiSegmented
          class="seo-diag__days"
          :model-value="days"
          :options="dayOptions"
          size="md"
          aria-label="诊断时间窗"
          @change="(value: string | number) => (days = Number(value))"
        />
        <button
          type="button"
          class="glass-control"
          :class="{ 'is-spinning': loading }"
          :disabled="loading"
          aria-label="刷新"
          title="刷新"
          @click="reloadAll"
        >
          <ReloadOutlined />
          <span>刷新</span>
        </button>
        <a-button @click="goSearch">外部搜索接入</a-button>
      </div>
    </div>

    <a-spin :spinning="loading && !overview">
      <StateBlock v-if="loadError" state="error" :detail="loadError">
        <a-button size="small" @click="loadOverview">重试</a-button>
      </StateBlock>

      <StateBlock
        v-else-if="overview && !overview.hasSite"
        state="empty"
        title="暂无可诊断的站点"
        :detail="overview.message || undefined"
        next="先在右上角选择一个客户，并确认该客户已有对公众开放的站点；发布内容后回到本页查看 SEO 诊断"
      />

      <template v-else-if="overview">
        <!-- 一、健康分英雄区：纯白卡片（不透明、不模糊） -->
        <UiCard class="seo-diag__block seo-health-card" padding="md">
          <div class="seo-health">
            <div class="seo-health__score">
              <div class="seo-health__score-main">
                <template v-if="health && health.score !== null && health.score !== undefined">
                  <span class="seo-health__num" :style="{ color: scoreColorVar(health.score) }">{{ health.score }}</span>
                  <span class="seo-health__unit">/ 100</span>
                  <a-tag :color="gradeMeta(health.grade, health.gradeLabel).color">
                    {{ gradeMeta(health.grade, health.gradeLabel).label }}
                  </a-tag>
                </template>
                <template v-else>
                  <span class="seo-health__num is-muted">—</span>
                  <a-tag>未测量</a-tag>
                </template>
              </div>
              <div class="seo-health__caption">SEO 健康分</div>
              <div class="seo-health__meta">
                已测规则 {{ health?.measuredRules ?? 0 }} / {{ health?.totalRules ?? 0 }} 条；未测量规则不计入分母
              </div>
              <div class="seo-health__formula">
                <ExplainHint v-if="health?.formula" :text="health.formula" label="计分口径" />
                <span v-else>按抓取、页面、内容、访问四个维度加权汇总</span>
              </div>
            </div>

            <div class="seo-health__dims">
              <div v-for="dim in dimensions" :key="dim.key" class="seo-dim">
                <div class="seo-dim__head">
                  <div class="seo-dim__title">
                    <span class="seo-dim__label">{{ dim.label }}</span>
                    <span class="seo-dim__weight">权重 {{ dim.weight }}</span>
                  </div>
                  <span class="seo-dim__score" :class="dim.score == null ? 'is-muted' : ''">
                    {{ dim.score == null ? '未测量' : dim.score }}
                  </span>
                </div>
                <a-progress
                  :percent="pctOrZero(dim.score)"
                  :show-info="false"
                  size="small"
                  :stroke-color="scoreColorVar(dim.score)"
                />
                <div class="seo-dim__desc">
                  {{ dim.description }}
                  <span class="seo-dim__rules">已测 {{ dim.measuredRules }} / {{ dim.totalRules }} 条规则</span>
                </div>
              </div>
            </div>
          </div>

          <a-collapse ghost class="seo-rules">
            <a-collapse-panel key="rules">
              <template #header>
                <span class="seo-rules__header">
                  健康分规则明细（{{ rules.length }} 条，灰色为未测量、不参与计分）
                </span>
              </template>
              <a-table
                :columns="ruleColumns"
                :data-source="rules"
                :pagination="false"
                row-key="code"
                size="small"
                :scroll="{ x: 1000 }"
                :row-class-name="(row: { measured?: boolean }) => (row.measured === false ? 'seo-rule-unmeasured' : '')"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'title'">
                    <div class="seo-rule__title">{{ record.title }}</div>
                    <div class="seo-rule__code">{{ record.code }}</div>
                  </template>
                  <template v-else-if="column.key === 'dimension'">
                    {{ dimensionLabel(record.dimension) }}
                  </template>
                  <template v-else-if="column.key === 'verdict'">
                    <StatusTag
                      domain="geoCrawlabilityVerdict"
                      :status="record.verdict"
                      :label="verdictMeta(record.verdict).label"
                    />
                  </template>
                  <template v-else-if="column.key === 'score'">
                    <strong>{{ ruleScoreText(record.score) }}</strong>
                  </template>
                  <template v-else-if="column.key === 'observed'">
                    <span class="seo-rule__observed">{{ record.observed || PH_NONE }}</span>
                  </template>
                  <template v-else-if="column.key === 'target'">
                    <span class="seo-rule__observed">{{ record.target || PH_NONE }}</span>
                  </template>
                  <template v-else-if="column.key === 'suggestion'">
                    <span class="seo-rule__suggestion">{{ record.suggestion || PH_NONE }}</span>
                  </template>
                </template>
              </a-table>
            </a-collapse-panel>
          </a-collapse>
        </UiCard>

        <!-- 二、五步漏斗：每步一张纯白卡，状态只染左缘色条 -->
        <section class="seo-diag__block seo-diag__block--plain">
          <div class="seo-section-head">
            <h3>五步 SEO 漏斗</h3>
            <span>从「能抓到」到「搜得到」，每一步都要上一环节先成立；标红处就是当前最该修的断点</span>
          </div>
          <div class="seo-funnel">
            <UiCard
              v-for="(step, idx) in overview.funnel"
              :key="step.key"
              class="seo-funnel__step"
              :data-status="step.status"
              radius="tile"
              padding="sm"
            >
              <div class="seo-funnel__top">
                <span class="seo-funnel__idx">{{ idx + 1 }}</span>
                <span class="seo-funnel__label">{{ step.label }}</span>
                <a-tag :color="funnelMeta(step.status).color">{{ funnelMeta(step.status).label }}</a-tag>
              </div>
              <div class="seo-funnel__value">
                <template v-if="step.rate !== null && step.rate !== undefined">
                  <strong>{{ step.value ?? '—' }}</strong>
                  <span>/ {{ step.total ?? '—' }}</span>
                  <em>{{ pctText(step.rate) }}</em>
                </template>
                <template v-else>
                  <strong>{{ step.value ?? '—' }}</strong>
                  <span>/ {{ step.total ?? '—' }}</span>
                  <em class="is-muted">占比未测量</em>
                </template>
              </div>
              <a-progress
                v-if="step.rate !== null && step.rate !== undefined"
                :percent="pctOrZero(step.rate)"
                :show-info="false"
                size="small"
                :stroke-color="funnelStroke(step.status)"
              />
              <div class="seo-funnel__desc">{{ step.description }}</div>
              <div v-if="step.note" class="seo-funnel__note">{{ step.note }}</div>
            </UiCard>
          </div>
        </section>

        <!-- 三、核心 KPI 卡：纯白指标卡（不透明、不毛玻璃） -->
        <section class="seo-diag__block seo-diag__block--plain">
          <div class="seo-section-head">
            <h3>核心指标</h3>
            <span>覆盖规模、质量、抓取、搜索与外部接入；未接入/未测量的指标明确标注，不当成 0</span>
          </div>
          <div class="seo-kpis">
            <UiCard v-for="card in kpiCards" :key="card.key" class="seo-kpi" radius="tile" padding="sm">
              <div class="seo-kpi__label">{{ card.label }}</div>
              <div class="seo-kpi__value" :class="{ 'is-muted': card.muted }">{{ card.value }}</div>
              <div class="seo-kpi__hint">{{ card.hint }}</div>
              <a-button
                v-if="card.actionLabel"
                type="link"
                size="small"
                class="seo-kpi__action"
                @click="goSearch"
              >
                {{ card.actionLabel }}
              </a-button>
            </UiCard>
          </div>
        </section>

        <!-- 四、优先修复问题：纯白内容卡 + 行级勾选/表头全选/批量一键修复与步骤日志 -->
        <UiCard class="seo-diag__block seo-issues-card" padding="none">
          <template #header>
            <div class="seo-section-head seo-section-head--card">
              <h3>需要优先修复的问题</h3>
              <span>{{ issueSummary }}</span>
            </div>
          </template>
          <div class="seo-issues-card__body">
          <StateBlock
            v-if="!overview.topIssues.length"
            state="empty"
            title="暂未发现站内 SEO 问题"
            detail="已发布页面、文章与案例的站内检查均通过；接入外部平台后可继续查看真实搜索表现"
            next="发布新内容后回来刷新即可复检"
          />
          <div v-else class="seo-issues">
            <div class="seo-issues__bar">
              <template v-if="canFixIssues">
                <span data-action="select-all-issues">
                  <a-checkbox
                    :checked="allIssuesSelected"
                    :indeterminate="someIssuesSelected"
                    :disabled="fixingIssues"
                    @change="(e: any) => toggleSelectAllIssues(!!e.target.checked)"
                  >
                    全选（{{ overview.topIssues.length }} 条）
                  </a-checkbox>
                </span>
                <a-button
                  size="small"
                  type="primary"
                  :loading="fixingIssues"
                  :disabled="!selectedIssueCodes.length || fixingIssues"
                  data-action="fix-selected-issues"
                  @click="fixSelectedIssues"
                >
                  {{ fixIssuesButtonText }}
                </a-button>
                <span v-if="fixingIssues" class="seo-issues__current" data-testid="seo-fix-current">
                  {{ latestFixLog || '已提交修复任务，正在等待后端执行…' }}
                </span>
                <span v-else-if="!selectedIssueCodes.length" class="seo-issues__hint">
                  勾选要修复的问题，或勾全选后点一键修复（AI 补齐 SEO 元信息，会消耗模型配额）
                </span>
              </template>
              <span v-else class="seo-issues__hint">
                一键修复需要页面管理权限（portal:page:manage）
              </span>
            </div>

            <div v-if="fixingIssues || fixLogs.length" class="seo-issues__log" data-testid="seo-fix-log">
              <div class="seo-issues__log-head">
                <span class="seo-issues__log-title">修复步骤日志</span>
                <span class="seo-issues__log-status" :class="{ 'is-running': fixingIssues }">
                  {{ fixingIssues ? '后台执行中，实时更新…' : '已结束' }}
                </span>
              </div>
              <div ref="fixLogRef" class="seo-issues__log-body">
                <div v-if="!fixLogs.length" class="seo-issues__log-line">
                  正在提交修复任务…
                </div>
                <div v-for="(line, idx) in fixLogs" :key="idx" class="seo-issues__log-line">
                  <span v-if="line.time" class="seo-issues__log-time">{{ line.time }}</span>
                  <span>{{ line.message }}</span>
                </div>
              </div>
            </div>

            <a-alert
              v-if="fixResult"
              type="info"
              show-icon
              closable
              class="seo-issues__result"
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

            <div
              v-for="issue in overview.topIssues"
              :key="issue.code"
              class="seo-issue"
              :class="{ 'is-selected': isIssueSelected(issue) }"
              role="button"
              tabindex="0"
              @click="focusIssue(issue)"
              @keydown.enter.prevent="focusIssue(issue)"
            >
              <span v-if="canFixIssues" class="seo-issue__check" @click.stop>
                <a-checkbox
                  :checked="isIssueSelected(issue)"
                  :disabled="fixingIssues"
                  @change="() => toggleIssueSelection(issue)"
                />
              </span>
              <div class="seo-issue__main">
                <div class="seo-issue__top">
                  <a-tag :color="severityMeta(issue.severity).color">{{ severityMeta(issue.severity).label }}</a-tag>
                  <a-tag :color="categoryMeta(issue.category).color">{{ categoryMeta(issue.category).label }}</a-tag>
                  <span class="seo-issue__title">{{ issue.title }}</span>
                  <span class="seo-issue__count">影响 {{ issue.count }} 个 URL</span>
                </div>
                <div class="seo-issue__suggestion">{{ issue.suggestion }}</div>
                <div v-if="issue.samples?.length" class="seo-issue__samples">
                  示例：{{ issue.samples.join('、') }}
                </div>
                <div class="seo-issue__actions">
                  <span class="seo-issue__action-hint">点卡片查看明细并筛选</span>
                  <a-button size="small" type="link" @click.stop="openIssueDetail(issue)">详情</a-button>
                  <a-button size="small" @click.stop="fixIssue(issue)">去修复</a-button>
                </div>
              </div>
            </div>
          </div>
          </div>
        </UiCard>

        <!-- 五、明细页签：纯白内容卡 -->
        <div ref="detailRef" class="seo-diag__detail">
          <UiCard class="seo-tabs-card" padding="none">
          <a-tabs v-model:activeKey="activeTab" class="seo-tabs">
            <a-tab-pane key="pages" tab="页面 SEO">
              <SeoPagesPanel
                v-if="activeTab === 'pages'"
                :refresh-tick="refreshTick"
                :issue-filter="pagesIssue"
                :issue-options="overview.topIssues"
              />
            </a-tab-pane>

            <a-tab-pane key="crawl" tab="抓取与索引">
              <div
                v-if="activeTab === 'crawl'"
                id="seo-section-crawlability"
                ref="crawlRef"
                class="seo-crawl-embed"
              >
                <GeoCrawlabilityView :key="`crawl-${refreshTick}`" embedded />
              </div>
            </a-tab-pane>

            <a-tab-pane key="content" tab="内容与站内结构">
              <SeoContentPanel
                v-if="activeTab === 'content'"
                :days="days"
                :refresh-tick="refreshTick"
                @locate-issue="onLocateIssue"
              />
            </a-tab-pane>

            <a-tab-pane key="access" tab="抓取与访问">
              <SeoAccessPanel v-if="activeTab === 'access'" :days="days" :refresh-tick="refreshTick" />
            </a-tab-pane>

            <a-tab-pane key="search" tab="搜索表现">
              <SeoSearchPanel
                v-if="activeTab === 'search'"
                :days="days"
                :refresh-tick="refreshTick"
                @changed="reloadOverviewOnly"
              />
            </a-tab-pane>
          </a-tabs>
          </UiCard>
        </div>
      </template>

      <div v-else class="seo-diag__placeholder">正在读取 SEO 诊断数据…</div>
    </a-spin>

    <!-- 问题详情抽屉（右侧玻璃抽屉）：长示例与完整建议收在这里，动作与行内一致 -->
    <UiDrawer
      v-model:open="issueDrawerOpen"
      title="问题详情"
      :subtitle="activeIssue ? `影响 ${activeIssue.count} 个 URL` : ''"
      :width="440"
    >
      <div v-if="activeIssue" class="issue-detail">
        <div class="issue-detail__hero">
          <div class="issue-detail__hero-main">
            <strong class="issue-detail__title">{{ activeIssue.title }}</strong>
            <div class="issue-detail__tags">
              <a-tag :color="severityMeta(activeIssue.severity).color">{{ severityMeta(activeIssue.severity).label }}</a-tag>
              <a-tag :color="categoryMeta(activeIssue.category).color">{{ categoryMeta(activeIssue.category).label }}</a-tag>
            </div>
          </div>
          <span class="issue-detail__code">{{ activeIssue.code }}</span>
        </div>

        <section class="issue-detail__section">
          <h4 class="issue-detail__section-title">修复建议</h4>
          <p class="issue-detail__text">{{ activeIssue.suggestion }}</p>
        </section>

        <section class="issue-detail__section">
          <h4 class="issue-detail__section-title">影响范围</h4>
          <dl class="issue-detail__list">
            <div class="issue-detail__row">
              <dt>影响 URL</dt>
              <dd>{{ activeIssue.count }} 个</dd>
            </div>
            <div class="issue-detail__row">
              <dt>问题编号</dt>
              <dd>{{ activeIssue.code }}</dd>
            </div>
            <div class="issue-detail__row">
              <dt>示例</dt>
              <dd>
                <template v-if="activeIssue.samples?.length">
                  <div v-for="(sample, idx) in activeIssue.samples" :key="`sample-${idx}`" class="issue-detail__sample">
                    {{ sample }}
                  </div>
                </template>
                <span v-else>{{ PH_NONE }}</span>
              </dd>
            </div>
          </dl>
        </section>
      </div>
      <template #footer>
        <a-button size="small" @click="issueDrawerOpen = false">关闭</a-button>
        <a-button size="small" @click="focusActiveIssue">查看明细并筛选</a-button>
        <a-button size="small" @click="fixActiveIssue">去修复</a-button>
      </template>
    </UiDrawer>
  </div>
</template>

<style scoped lang="less">
/* 留白归外壳（.workspace-area）：本页只负责排版，不再叠第二层 padding */
.seo-diag {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  /* a-spin 的容器里现在是多张卡，需要它自己给纵向节奏（原来靠 .admin-card 的 margin-bottom） */
  :deep(.ant-spin-container) {
    display: flex;
    flex-direction: column;
    gap: var(--ui-gap);
    min-width: 0;
  }

  /* 玻璃工具条：玻璃只在这条工具条、抽屉与弹层上；下面内容卡仍是纯白不透明 */
  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    padding: 10px 12px;
    background: var(--ui-glass-popover-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
    backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  }

  &__site {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-width: 0;
  }

  &__site-name {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  &__site-domain {
    padding: 1px 8px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-pill);
    background: var(--ui-surface-subtle);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-all;
  }

  &__generated {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__days {
    flex: none;
  }

  &__block {
    min-width: 0;
  }

  &__block--plain {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__detail {
    min-width: 0;
    scroll-margin-top: 12px;
  }

  &__placeholder {
    padding: 48px 0;
    text-align: center;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

/* 页头玻璃控件（刷新）：玻璃只在这类工具控件上 */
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
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  svg {
    color: var(--ui-label-2);
  }

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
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

  &.is-spinning svg {
    animation: seo-diag-spin 0.9s linear infinite;
  }
}

@keyframes seo-diag-spin {
  to {
    transform: rotate(360deg);
  }
}

.seo-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;

  h3 {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  span {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &--card {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    min-width: 0;
  }
}

/* ── 健康分英雄区（纯白卡） ── */
.seo-health-card {
  :deep(.ui-card__body) {
    min-width: 0;
  }
}

.seo-health {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 16px 28px;
  align-items: center;

  &__score {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 16px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    background: var(--ui-surface-subtle);
  }

  &__score-main {
    display: flex;
    align-items: baseline;
    gap: 8px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
      align-self: center;
    }
  }

  &__num {
    font-size: 44px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -1px;
    font-variant-numeric: tabular-nums;

    &.is-muted {
      color: var(--ui-label-3);
    }
  }

  &__unit {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__caption {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__meta {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__formula {
    margin-top: 2px;
  }

  &__dims {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px 20px;
  }
}

.seo-dim {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__title {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  &__label {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__weight {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__score {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 700;
    font-variant-numeric: tabular-nums;

    &.is-muted {
      color: var(--ui-label-3);
      font-weight: 500;
    }
  }

  &__desc {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__rules {
    margin-left: 6px;
    color: var(--ui-label-3);
  }
}

.seo-rules {
  margin-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  &__header {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  :deep(.ant-collapse-header) {
    align-items: center !important;
    padding: 10px 2px !important;
    color: var(--ui-label);
  }

  :deep(.ant-collapse-content-box) {
    padding: 0 2px 2px !important;
  }

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface);
  }

  :deep(.ant-table-thead > tr > th) {
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    font-size: var(--ui-font-caption);
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.seo-rule-unmeasured) {
    color: var(--ui-label-3);
    background: var(--ui-surface-subtle);
  }
}

.seo-rule {
  &__title {
    color: inherit;
  }

  &__code {
    margin-top: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__observed {
    color: inherit;
    font-size: var(--ui-font-caption);
    word-break: break-word;
  }

  &__suggestion {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

/* ── 五步漏斗：每步一张纯白卡，状态只染左缘色条 ── */
.seo-funnel {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--ui-gap);

  > .seo-funnel__step {
    position: relative;
    overflow: hidden;
    border-left-width: 3px;
    border-left-style: solid;
    min-width: 0;
    transition:
      box-shadow var(--ui-dur-fast) ease,
      transform var(--ui-dur-popover) var(--ui-ease-spring);

    &[data-status='ok'] {
      border-left-color: var(--ui-green-text);
    }
    &[data-status='warn'] {
      border-left-color: var(--ui-orange-text);
    }
    &[data-status='fail'] {
      border-left-color: var(--ui-danger-text);
    }
    &[data-status='unknown'] {
      border-left-color: var(--ui-label-3);
    }

    :deep(.ui-card__body) {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
  }

  &__top {
    display: flex;
    align-items: center;
    gap: 6px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
      margin-left: auto;
    }
  }

  &__idx {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--ui-accent-soft);
    color: var(--ui-accent-text);
    font-size: var(--ui-font-micro);
    font-weight: 700;
    flex: none;
  }

  &__label {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__value {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }

    em {
      margin-left: auto;
      color: var(--ui-label);
      font-style: normal;
      font-weight: 600;
      font-variant-numeric: tabular-nums;

      &.is-muted {
        color: var(--ui-label-3);
        font-weight: 500;
      }
    }
  }

  &__desc {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__note {
    padding-top: 6px;
    border-top: 1px dashed var(--ui-hairline);
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 核心 KPI：纯白指标卡（不透明、不毛玻璃） ── */
.seo-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: var(--ui-gap);
}

.seo-kpi {
  min-width: 0;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__action {
    margin-top: 2px;
    padding: 0;
    height: auto;
  }

  &__value {
    margin: 4px 0;
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;

    &.is-muted {
      color: var(--ui-label-3);
      font-size: var(--ui-font-section-title);
    }
  }

  &__hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    word-break: break-word;
  }
}

/* ── 问题清单：纯白内容卡，卡内用细分割线排列表 ── */
.seo-issues-card {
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

  &__body {
    min-width: 0;
    padding: 12px 16px 16px;
  }
}

.seo-issues {
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 2px;
  }

  &__hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__current {
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__log {
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
    background: var(--ui-surface-subtle);
    padding: 8px 10px;
  }

  &__log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__log-title {
    font-size: var(--ui-font-caption);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__log-status {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-3);

    &.is-running {
      color: var(--ui-accent-text);
    }
  }

  &__log-body {
    max-height: 160px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    color: var(--ui-label-2);
  }

  &__log-line {
    display: flex;
    gap: 8px;
  }

  &__log-time {
    flex-shrink: 0;
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }

  &__result {
    margin-bottom: 0;
  }
}

.seo-issue {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 11px 2px;
  border-top: 1px solid var(--ui-hairline);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &__check {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    padding-top: 1px;
  }

  &__main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;

    :deep(.ant-btn) {
      border-radius: var(--ui-radius-btn);
    }
  }

  &__action-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &:hover {
    background: var(--ui-fill-hover);
  }

  &.is-selected {
    background: var(--ui-accent-soft);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: -2px;
    border-radius: var(--ui-radius-sm);
  }

  &__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  &__title {
    margin-left: 4px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__count {
    margin-left: auto;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__suggestion {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__samples {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    word-break: break-all;
  }
}

/* ── 明细页签：纯白内容卡 ── */
.seo-tabs-card {
  overflow: hidden;
}

.seo-tabs {
  :deep(.ant-tabs-nav) {
    margin: 0;
    padding: 0 12px;
  }

  :deep(.ant-tabs-nav::before) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-tabs-tab) {
    padding: 12px 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
  }

  :deep(.ant-tabs-tab:hover) {
    color: var(--ui-label);
  }

  :deep(.ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-btn) {
    color: var(--ui-accent-text);
    font-weight: 600;
  }

  :deep(.ant-tabs-ink-bar) {
    background: var(--ui-accent);
  }

  :deep(.ant-tabs-content-holder) {
    min-width: 0;
  }

  :deep(.ant-tabs-tabpane) {
    padding: 14px 16px 16px;
  }
}

.seo-crawl-embed {
  scroll-margin-top: 12px;
}

/* ── 问题详情抽屉（玻璃抽屉由 UiDrawer 提供，这里只排内容） ── */
.issue-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__hero {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 12px 13px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__hero-main {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.45;
    word-break: break-word;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  &__code {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
    word-break: break-all;
  }

  &__section-title {
    margin: 0 0 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__text {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    line-height: 1.6;
    word-break: break-word;
  }

  &__list {
    display: flex;
    flex-direction: column;
    margin: 0;
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__row {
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

  &__sample {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.6;
    word-break: break-all;

    & + & {
      margin-top: 2px;
    }
  }
}

@media (max-width: 1280px) {
  .seo-funnel {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .seo-health {
    grid-template-columns: minmax(0, 1fr);
  }

  .seo-funnel {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .seo-funnel {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .seo-diag__bar,
  .glass-control {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .glass-control,
  .seo-funnel__step,
  .seo-issue {
    transition: none;
  }

  .glass-control.is-spinning svg {
    animation: none;
  }
}
</style>
