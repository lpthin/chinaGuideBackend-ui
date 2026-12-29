<script setup lang="ts">
/**
 * SEO 诊断台（诊断工作台第一个 tab，默认进入）：
 * 站在 SEO 专家视角按「能抓到 → 能被收录 → 搜索结果能展示 → 内容有深度 → 搜得到」五步组织，
 * 顶部给可解释的健康分与优先修复问题，明细分 5 个页签；原「可抓取性体检」收编在「抓取与索引」。
 * 健康分只统计已测量规则，未测量不进分母；外部平台未接入时不伪造数据。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
  scoreColor,
  severityMeta,
  categoryMeta,
  verdictMeta
} from './seoModel'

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
    <!-- 顶部工具条：站点 + 时间窗 + 刷新 -->
    <div class="seo-diag__bar admin-card">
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
        <a-radio-group v-model:value="days" size="small" button-style="solid">
          <a-radio-button :value="7">近 7 天</a-radio-button>
          <a-radio-button :value="30">近 30 天</a-radio-button>
          <a-radio-button :value="90">近 90 天</a-radio-button>
        </a-radio-group>
        <a-button size="small" :loading="loading" :disabled="loading" @click="reloadAll">刷新</a-button>
        <a-button size="small" @click="goSearch">外部搜索接入</a-button>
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
        <!-- 一、健康分英雄区 -->
        <div class="seo-diag__block admin-card">
          <div class="seo-health">
            <div class="seo-health__score">
              <div class="seo-health__score-main">
                <template v-if="health && health.score !== null && health.score !== undefined">
                  <span class="seo-health__num" :style="{ color: scoreColor(health.score) }">{{ health.score }}</span>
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
                  :stroke-color="scoreColor(dim.score)"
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
        </div>

        <!-- 二、五步漏斗 -->
        <div class="seo-diag__block">
          <div class="seo-section-head">
            <h3>五步 SEO 漏斗</h3>
            <span>从「能抓到」到「搜得到」，每一步都要上一环节先成立；标红处就是当前最该修的断点</span>
          </div>
          <div class="seo-funnel">
            <div
              v-for="(step, idx) in overview.funnel"
              :key="step.key"
              class="seo-funnel__step"
              :data-status="step.status"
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
                :stroke-color="funnelMeta(step.status).stroke"
              />
              <div class="seo-funnel__desc">{{ step.description }}</div>
              <div v-if="step.note" class="seo-funnel__note">{{ step.note }}</div>
            </div>
          </div>
        </div>

        <!-- 三、核心 KPI 卡 -->
        <div class="seo-diag__block">
          <div class="seo-section-head">
            <h3>核心指标</h3>
            <span>覆盖规模、质量、抓取、搜索与外部接入；未接入/未测量的指标明确标注，不当成 0</span>
          </div>
          <div class="seo-kpis">
            <div v-for="card in kpiCards" :key="card.key" class="seo-kpi">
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
            </div>
          </div>
        </div>

        <!-- 四、优先修复问题 -->
        <div class="seo-diag__block admin-card">
          <div class="seo-section-head">
            <h3>需要优先修复的问题</h3>
            <span>{{ issueSummary }}</span>
          </div>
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
              role="button"
              tabindex="0"
              @click="focusIssue(issue)"
              @keydown.enter.prevent="focusIssue(issue)"
            >
              <div class="seo-issue__top">
                <span v-if="canFixIssues" class="seo-issue__check" @click.stop>
                  <a-checkbox
                    :checked="isIssueSelected(issue)"
                    :disabled="fixingIssues"
                    @change="() => toggleIssueSelection(issue)"
                  />
                </span>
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
                <a-button size="small" type="primary" @click.stop="fixIssue(issue)">去修复</a-button>
              </div>
            </div>
          </div>
        </div>

        <!-- 五、明细页签 -->
        <div ref="detailRef" class="seo-diag__detail admin-card">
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
        </div>
      </template>

      <div v-else class="seo-diag__placeholder">正在读取 SEO 诊断数据…</div>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
.seo-diag {
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    padding: 12px 16px;
  }

  &__site {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-width: 0;
  }

  &__site-name {
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-title, 16px);
    font-weight: 600;
  }

  &__site-domain {
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--admin-surface-subtle, #f6f8fc);
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    word-break: break-all;
  }

  &__generated {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__block {
    padding: 16px;
  }

  &__detail {
    padding: 8px 16px 16px;
  }

  &__placeholder {
    padding: 48px 0;
    text-align: center;
    color: var(--admin-text-secondary);
  }
}

.seo-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-bottom: 12px;

  h3 {
    margin: 0;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-title, 16px);
  }

  span {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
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
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface-subtle, #f6f8fc);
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

    &.is-muted {
      color: var(--admin-text-muted, #8c99ae);
    }
  }

  &__unit {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
  }

  &__caption {
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);
    font-weight: 600;
  }

  &__meta {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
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
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);
    font-weight: 600;
  }

  &__weight {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
  }

  &__score {
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);
    font-weight: 700;

    &.is-muted {
      color: var(--admin-text-muted, #8c99ae);
      font-weight: 500;
    }
  }

  &__desc {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }

  &__rules {
    margin-left: 6px;
    color: var(--admin-text-muted, #8c99ae);
  }
}

.seo-rules {
  margin-top: 10px;
  border-top: 1px dashed var(--admin-border-soft, #e4e9f2);

  &__header {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-dense, 13px);
    font-weight: 600;
  }

  :deep(.seo-rule-unmeasured) {
    color: var(--admin-text-muted, #8c99ae);
    background: var(--admin-surface-subtle, #f6f8fc);
  }
}

.seo-rule {
  &__title {
    color: inherit;
  }

  &__code {
    margin-top: 2px;
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
  }

  &__observed {
    color: inherit;
    font-size: var(--admin-font-size-caption);
    word-break: break-word;
  }

  &__suggestion {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

.seo-funnel {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;

  &__step {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-left-width: 3px;
    border-left-style: solid;
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface, #fff);
    min-width: 0;

    &[data-status='ok'] {
      border-left-color: var(--admin-success-text, #52c41a);
    }
    &[data-status='warn'] {
      border-left-color: var(--admin-warning-text, #faad14);
    }
    &[data-status='fail'] {
      border-left-color: var(--admin-danger-text, #ff4d4f);
    }
    &[data-status='unknown'] {
      border-left-color: var(--admin-border-soft, #d9d9d9);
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
    background: var(--admin-primary-soft, #e8f0ff);
    color: var(--admin-primary, #245bff);
    font-size: var(--admin-font-size-caption);
    font-weight: 700;
    flex: none;
  }

  &__label {
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);
    font-weight: 600;
  }

  &__value {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);

    strong {
      color: var(--admin-text-primary);
      font-size: var(--admin-font-size-display, 22px);
      line-height: 1.2;
    }

    em {
      margin-left: auto;
      color: var(--admin-text-primary);
      font-style: normal;
      font-weight: 600;

      &.is-muted {
        color: var(--admin-text-muted, #8c99ae);
        font-weight: 500;
      }
    }
  }

  &__desc {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }

  &__note {
    padding-top: 6px;
    border-top: 1px dashed var(--admin-border-soft, #e4e9f2);
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}

.seo-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}

.seo-kpi {
  padding: 12px 14px;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
  background: var(--admin-surface, #fff);

  &__label {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__action {
    margin-top: 2px;
    padding: 0;
    height: auto;
  }

  &__value {
    margin: 4px 0;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-display, 24px);
    font-weight: 700;
    line-height: 1.2;

    &.is-muted {
      color: var(--admin-text-muted, #8c99ae);
      font-size: var(--admin-font-size-title, 16px);
    }
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    word-break: break-word;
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
    margin-bottom: 4px;
  }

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

  &__log {
    border: 1px solid var(--admin-border-soft, #e5e7eb);
    border-radius: 8px;
    background: var(--admin-surface-soft, #fafbfc);
    padding: 8px 10px;
    margin-bottom: 4px;
  }

  &__log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__log-title {
    font-size: var(--admin-font-size-caption);
    font-weight: 600;
    color: var(--admin-text-primary, #1f2937);
  }

  &__log-status {
    font-size: 12px;
    color: var(--admin-text-muted, #8a94a6);
    &.is-running {
      color: var(--admin-primary, #2563eb);
    }
  }

  &__log-body {
    max-height: 160px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--admin-text-secondary, #4b5563);
  }

  &__log-line {
    display: flex;
    gap: 8px;
  }

  &__log-time {
    flex-shrink: 0;
    color: var(--admin-text-muted, #8a94a6);
    font-variant-numeric: tabular-nums;
  }

  &__result {
    margin-bottom: 4px;
  }
}

.seo-issue {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
  background: var(--admin-surface, #fff);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &__check {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }

  &__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 2px;
  }

  &__action-hint {
    color: var(--admin-text-muted, #8a94a6);
    font-size: var(--admin-font-size-caption);
  }

  &:hover {
    border-color: var(--admin-primary, #245bff);
    box-shadow: 0 2px 8px rgba(36, 91, 255, 0.08);
  }

  &:focus-visible {
    outline: 2px solid var(--admin-primary, #245bff);
    outline-offset: 2px;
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
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);
    font-weight: 600;
  }

  &__count {
    margin-left: auto;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    white-space: nowrap;
  }

  &__suggestion {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }

  &__samples {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
    word-break: break-all;
  }
}

.seo-crawl-embed {
  scroll-margin-top: 12px;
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
</style>
