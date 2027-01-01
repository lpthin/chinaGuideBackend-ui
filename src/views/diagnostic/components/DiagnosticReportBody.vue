<script setup lang="ts">
/**
 * 诊断报告正文（工作台预览与公开只读页共用同一块）。
 *
 * 数据来自后端报告快照叠加外发编辑后的 `view`：这里只负责按 `sections` 开关渲染，
 * 不在前端重算分数或口径；未测项显示「未测」而不是 0。
 */
import { computed } from 'vue'
import message from 'ant-design-vue/es/message'
import { formatCompetitorDelta } from '../../../api/diagnostic'

const props = defineProps<{ view: Record<string, any>; editable?: boolean }>()

function copyText(text: string, done: string) {
  if (!text.trim()) {
    message.info('没有可复制的建议内容')
    return
  }
  navigator.clipboard
    .writeText(text)
    .then(() => message.success(done))
    .catch(() => message.warning('浏览器不允许写入剪贴板，请手动选中复制'))
}

function copyIssue(issue: Record<string, any>) {
  copyText(
    `【${issue.title || '问题'}】\n实测：${issue.observed || '—'}\n目标：${issue.target || '—'}\n建议：${issue.suggestion || '—'}`,
    '已复制这条整改建议'
  )
}

function copyAllIssues() {
  const missing = ['about', 'product', 'case', 'blog', 'contact']
    .filter((key) => !seoAssets.value[key])
    .map((key) => ({ about: '关于我们', product: '产品/服务', case: '案例', blog: '文章/博客', contact: '联系页' }[key]))
  const lines: string[] = []
  if (missing.length) lines.push(`缺失核心页面：${missing.join('、')}`)
  for (const issue of seoIssues.value) {
    lines.push(`【${issue.title || '问题'}】${issue.suggestion || ''}（实测：${issue.observed || '—'}，目标：${issue.target || '—'}）`)
  }
  copyText(lines.join('\n'), '已复制整改清单')
}

const v = computed<Record<string, any>>(() => props.view ?? {})
const brand = computed<Record<string, any>>(() => v.value.brand ?? {})
const provider = computed<Record<string, any>>(() => v.value.provider ?? {})
const summary = computed<Record<string, any>>(() => v.value.summary ?? {})
const seo = computed<Record<string, any>>(() => v.value.seo ?? {})
const geo = computed<Record<string, any>>(() => v.value.geo ?? {})
const competitors = computed<Record<string, any>>(() => v.value.competitors ?? {})
const actionPlan = computed<Record<string, any>>(() => v.value.actionPlan ?? {})
const methodology = computed<Record<string, any>>(() => v.value.methodology ?? {})
const sections = computed<Record<string, any>>(() => v.value.sections ?? {})
const disclaimers = computed<string[]>(() => asList(v.value.disclaimers).map((item) => String(item)))
const isFull = computed(() => v.value.templateType === 'full')
const whiteLabel = computed(() => provider.value.whiteLabel === true)

const seoMeasured = computed(() => seo.value.measured === true)
const geoMeasured = computed(() => geo.value.measured === true)
const seoIssues = computed<any[]>(() => asList(seo.value.issues))
const seoDimensions = computed<any[]>(() => asList(seo.value.dimensions))
const seoRules = computed<any[]>(() => asList(seo.value.rules))
const seoPages = computed<any[]>(() => asList(seo.value.assets?.pages))
const seoAssets = computed<Record<string, any>>(() => seo.value.assets ?? {})
const seoCrawl = computed<Record<string, any>>(() => seo.value.crawl ?? {})
const geoMetrics = computed<Record<string, any>>(() => geo.value.metrics ?? {})
const geoSentiment = computed<Record<string, any>>(() => geo.value.sentiment ?? {})
const geoCitations = computed<Record<string, any>>(() => geo.value.citations ?? {})
const geoMatrix = computed<any[]>(() => asList(geo.value.matrix))
const geoPlatforms = computed<any[]>(() => asList(geo.value.platforms))
const geoEvidences = computed<any[]>(() => asList(geo.value.evidences))
const competitorRows = computed<any[]>(() => asList(competitors.value.rows))
const competitorComparison = computed<Record<string, any>>(() => competitors.value.comparison ?? {})
const hasComparison = computed(() => competitorComparison.value.enhanced === true)
const comparisonGaps = computed<any[]>(() => asList(competitorComparison.value.gaps))
const comparisonHighlights = computed<string[]>(() =>
  asList(competitorComparison.value.highlights).map((item) => String(item))
)

function gapFor(row: any): Record<string, any> | null {
  const found = comparisonGaps.value.find(
    (gap) => Boolean(gap?.own) === Boolean(row?.own) && String(gap?.name || '') === String(row?.name || '')
  )
  return found || null
}

function verdictClass(verdict: any): string {
  if (verdict === '领先') return 'is-ahead'
  if (verdict === '落后') return 'is-behind'
  if (verdict === '持平') return 'is-even'
  return 'is-unmeasured'
}
// 后端新视图的 actionPlan 是 [{ key, label, items }] 数组；兼容旧的 { quick, d30, d90 } 对象形状
const planSections = computed<any[]>(() => {
  const raw: any = actionPlan.value
  if (Array.isArray(raw)) {
    return raw
      .map((section: any) => ({
        key: String(section?.key || section?.label || ''),
        label: String(section?.label || ''),
        items: asList(section?.items)
      }))
      .filter((section) => section.items.length > 0)
  }
  const legacy = [
    { key: 'quick', label: '快速见效（本周内）', items: asList(raw?.quick) },
    { key: 'd30', label: '30 天', items: asList(raw?.d30) },
    { key: 'd90', label: '90 天', items: asList(raw?.d90) }
  ]
  return legacy.filter((section) => section.items.length > 0)
})
const limitations = computed<string[]>(() => asList(methodology.value.limitations).map((item) => String(item)))
const dataSources = computed<string[]>(() => asList(methodology.value.dataSources).map((item) => String(item)))
const sample = computed<Record<string, any>>(() => methodology.value.sample ?? {})

function asList(value: any): any[] {
  return Array.isArray(value) ? value : []
}

function show(key: string): boolean {
  return sections.value[key] !== false
}

function fmtPct(value: any): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '未测'
  const n = Number(value) * 100
  return `${Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)}%`
}

function metric(key: string): Record<string, any> {
  const item = geoMetrics.value[key]
  return item && typeof item === 'object' ? item : {}
}

function metricPct(key: string): string {
  const item = metric(key)
  if (item.value === null || item.value === undefined) return '未测'
  return fmtPct(item.value)
}

function metricRatio(key: string): string {
  const item = metric(key)
  if (item.value === null || item.value === undefined) return ''
  const n = item.numerator
  const d = item.denominator
  if (n === undefined || d === undefined || d === null) return ''
  return `${n}/${d}`
}

function metricNote(key: string): string {
  return String(metric(key).note ?? '')
}

function severityLabel(severity: any): string {
  switch (String(severity ?? '')) {
    case 'high': return '高'
    case 'medium': return '中'
    case 'low': return '低'
    default: return String(severity ?? '—')
  }
}

function verdictLabel(verdict: any): string {
  switch (String(verdict ?? '')) {
    case 'pass': return '通过'
    case 'warn': return '注意'
    case 'fail': return '缺失'
    case 'not_measured': return '未测'
    default: return String(verdict ?? '—')
  }
}

function assetLabel(type: any): string {
  switch (String(type ?? '')) {
    case 'home': return '首页'
    case 'about': return '关于我们'
    case 'product': return '产品/服务'
    case 'case': return '案例'
    case 'blog': return '文章/博客'
    case 'contact': return '联系页'
    default: return String(type ?? '页面')
  }
}

function matrixCellSymbol(cell: any): string {
  if (cell.status === 'failed') return '失败'
  if (cell.status === 'not_measured') return '未测'
  if (cell.ownRecommended) return '推荐'
  if (cell.ownMentioned) return '提及'
  return '未提到'
}

function matrixCellClass(cell: any): string {
  if (cell.status === 'failed') return 'is-failed'
  if (cell.status === 'not_measured') return 'is-muted'
  if (cell.ownRecommended) return 'is-recommended'
  if (cell.ownMentioned) return 'is-mentioned'
  return 'is-missed'
}

function sourceLabel(type: any): string {
  switch (String(type ?? '')) {
    case 'official': return '官网'
    case 'media': return '媒体/社区'
    case 'directory': return '目录/平台'
    case 'third_party': return '第三方'
    default: return String(type ?? '其他')
  }
}

function sentimentLabel(value: any): string {
  switch (String(value ?? '')) {
    case 'positive': return '正面'
    case 'negative': return '负面'
    case 'neutral': return '中性'
    default: return '—'
  }
}

function num(value: any): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

const seoGradeLabel = computed(() =>
  String(summary.value.seoGradeLabel || seo.value.gradeLabel || (seoMeasured.value ? '' : '未测')))
const geoGradeLabel = computed(() =>
  String(summary.value.geoGradeLabel || geo.value.gradeLabel || (geoMeasured.value ? '' : '未测')))
const geoPlatformCount = computed(() => geo.value.platformCount ?? geoPlatforms.value.length)
</script>

<template>
  <article class="report-sheet" :class="{ 'report-sheet--full': isFull }">
    <!-- 封面区 -->
    <header class="rp-cover">
      <div class="rp-provider">
        <img v-if="provider.logoUrl" :src="provider.logoUrl" alt="logo" class="rp-provider-logo" />
        <div class="rp-provider-text">
          <div v-if="provider.companyName" class="rp-provider-name">{{ provider.companyName }}</div>
          <div v-if="provider.contactName || provider.phone || provider.email" class="rp-provider-contact">
            <span v-if="provider.contactName">{{ provider.contactName }}</span>
            <span v-if="provider.phone">{{ provider.phone }}</span>
            <span v-if="provider.email">{{ provider.email }}</span>
          </div>
        </div>
      </div>
      <p class="rp-eyebrow">{{ whiteLabel ? '品牌诊断报告' : '品牌 SEO 与 GEO 诊断报告' }}</p>
      <h1 class="rp-title">{{ brand.name || '品牌诊断' }}</h1>
      <p class="rp-meta">
        <span v-if="brand.website">官网：{{ brand.website }}</span>
        <span v-if="brand.industry">行业：{{ brand.industry }}</span>
        <span v-if="brand.region">地区：{{ brand.region }}</span>
        <span v-if="v.reportDate">报告日期：{{ v.reportDate }}</span>
        <span v-if="v.version">版本：V{{ v.version }}</span>
      </p>
    </header>

    <!-- 执行摘要 -->
    <section class="rp-section">
      <h2>综合结论</h2>
      <div class="rp-grades">
        <div class="rp-grade-card">
          <span class="rp-grade-label">SEO 健康分</span>
          <span class="rp-grade-value">
            {{ seoMeasured ? `${num(seo.score)} 分` : '未测' }}
            <em>{{ seoGradeLabel }}</em>
          </span>
        </div>
        <div class="rp-grade-card">
          <span class="rp-grade-label">GEO 可见度</span>
          <span class="rp-grade-value">
            {{ geoGradeLabel }}
            <em v-if="geoMeasured">提及率 {{ metricPct('mentionRate') }}</em>
          </span>
        </div>
      </div>
      <p class="rp-headline">{{ summary.headline || '—' }}</p>
      <p v-if="summary.verdict" class="rp-verdict">{{ summary.verdict }}</p>

      <div class="rp-trio">
        <div class="rp-trio-col">
          <h3>核心发现</h3>
          <ol>
            <li v-for="(item, index) in asList(summary.findings)" :key="`f-${index}`">{{ item }}</li>
          </ol>
        </div>
        <div class="rp-trio-col">
          <h3>优先机会</h3>
          <ol>
            <li v-for="(item, index) in asList(summary.opportunities)" :key="`o-${index}`">{{ item }}</li>
          </ol>
        </div>
        <div class="rp-trio-col">
          <h3>建议先做的三件事</h3>
          <ol>
            <li v-for="(item, index) in asList(summary.actions)" :key="`a-${index}`">{{ item }}</li>
          </ol>
        </div>
      </div>
    </section>

    <!-- SEO 诊断 -->
    <section v-if="show('seo')" class="rp-section">
      <h2>官网 SEO 诊断</h2>
      <template v-if="seoMeasured">
        <div class="rp-kpis">
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ num(seo.score) }}</span>
            <span class="rp-kpi-label">SEO 健康分（{{ seo.gradeLabel }}）</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ seo.measuredRuleCount ?? '—' }}/{{ seo.ruleCount ?? '—' }}</span>
            <span class="rp-kpi-label">已测量规则 / 总规则</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ seoIssues.length }}</span>
            <span class="rp-kpi-label">待改进问题</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ seoCrawl.sampledPages ?? 0 }}</span>
            <span class="rp-kpi-label">采集页面数</span>
          </div>
        </div>
        <p v-if="seo.posture" class="rp-posture">{{ seo.posture }}</p>

        <h3>维度得分</h3>
        <div class="rp-dims">
          <div v-for="dim in seoDimensions" :key="dim.key" class="rp-dim">
            <div class="rp-dim-head">
              <span>{{ dim.label }}</span>
              <strong>{{ dim.score === null || dim.score === undefined ? '未测' : `${dim.score} 分` }}</strong>
            </div>
            <div class="rp-dim-bar">
              <i :style="{ width: `${dim.score === null || dim.score === undefined ? 0 : dim.score}%` }"></i>
            </div>
            <span class="rp-dim-note">已测 {{ dim.measuredCount }}/{{ dim.ruleCount }} 条规则</span>
          </div>
        </div>

        <h3>技术基础</h3>
        <ul class="rp-inline-facts">
          <li>首页可访问：{{ seoCrawl.homeOk === false ? '否' : '是' }}</li>
          <li>robots.txt：{{ seoCrawl.robotsOk ? '可读取' : '未发现' }}</li>
          <li>sitemap：{{ seoCrawl.sitemapOk ? `已发现（${seoCrawl.sitemapLocCount ?? 0} 条 URL）` : '未发现' }}</li>
          <li>llms.txt：{{ seoCrawl.llmsOk ? '已提供' : '未提供' }}</li>
          <li>最终地址：{{ seoCrawl.finalUrl || brand.website || '—' }}</li>
        </ul>

        <h3>核心页面资产</h3>
        <div class="rp-assets">
          <span v-for="item in [
            { key: 'about', label: '关于我们' },
            { key: 'product', label: '产品/服务' },
            { key: 'case', label: '案例' },
            { key: 'blog', label: '文章/博客' },
            { key: 'contact', label: '联系页' }
          ]" :key="item.key" class="rp-asset" :class="{ 'is-missing': !seoAssets[item.key] }">
            {{ item.label }}：{{ seoAssets[item.key] ? '已具备' : '缺失' }}
          </span>
        </div>
        <ul v-if="seoPages.length" class="rp-pages">
          <li v-for="page in seoPages" :key="page.url">
            <span class="rp-tag">{{ assetLabel(page.assetType) }}</span>
            <span class="rp-page-title">{{ page.title || '（无标题）' }}</span>
            <code>{{ page.url }}</code>
          </li>
        </ul>

        <div class="rp-issue-head-row">
          <h3>问题清单</h3>
          <a-button v-if="editable" size="small" @click="copyAllIssues">复制整改清单</a-button>
        </div>
        <p v-if="!seoIssues.length" class="rp-empty">本次采集未发现可归类的问题项。</p>
        <div v-else class="rp-issues">
          <div v-for="(issue, index) in seoIssues" :key="issue.key || index" class="rp-issue">
            <div class="rp-issue-head">
              <span class="rp-sev" :class="`is-${issue.severity}`">{{ severityLabel(issue.severity) }}</span>
              <strong>{{ issue.title }}</strong>
              <span class="rp-verdict-chip" :class="`is-${issue.verdict}`">{{ verdictLabel(issue.verdict) }}</span>
              <a-button v-if="editable" size="small" type="link" @click="copyIssue(issue)">
                复制整改建议
              </a-button>
            </div>
            <p class="rp-issue-row"><b>实测：</b>{{ issue.observed || '—' }}</p>
            <p class="rp-issue-row"><b>目标：</b>{{ issue.target || '—' }}</p>
            <p class="rp-issue-row"><b>建议：</b>{{ issue.suggestion || '—' }}</p>
          </div>
        </div>

        <template v-if="show('evidence') && seoRules.length">
          <h3>规则明细</h3>
          <table class="rp-table">
            <thead>
              <tr><th>维度</th><th>规则</th><th>判定</th><th>实测</th></tr>
            </thead>
            <tbody>
              <tr v-for="rule in seoRules" :key="rule.key">
                <td>{{ rule.dimensionLabel || rule.dimension }}</td>
                <td>{{ rule.title }}</td>
                <td><span class="rp-verdict-chip" :class="`is-${rule.verdict}`">{{ verdictLabel(rule.verdict) }}</span></td>
                <td>{{ rule.observed || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </template>
      <div v-else class="rp-not-measured">
        <strong>未测</strong>
        <span>{{ seo.state?.message || '官网 SEO 尚未采集，本次不计算分数。' }}</span>
      </div>
    </section>

    <!-- GEO 诊断 -->
    <section v-if="show('geo')" class="rp-section">
      <h2>GEO / AI 可见度诊断</h2>
      <template v-if="geoMeasured">
        <div class="rp-kpis">
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ geoGradeLabel }}</span>
            <span class="rp-kpi-label">可见度等级</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ metricPct('mentionRate') }}</span>
            <span class="rp-kpi-label">提及率 {{ metricRatio('mentionRate') }}</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ metricPct('recommendRate') }}</span>
            <span class="rp-kpi-label">推荐率 {{ metricRatio('recommendRate') }}</span>
          </div>
          <div class="rp-kpi">
            <span class="rp-kpi-value">{{ metricPct('sov') }}</span>
            <span class="rp-kpi-label">声量份额</span>
          </div>
        </div>
        <p v-if="geo.posture" class="rp-posture">{{ geo.posture }}</p>
        <p class="rp-scope">
          测试范围：{{ geoPlatformCount }} 个平台 · {{ geo.questionCount ?? '—' }} 个买家问题 ·
          {{ geo.totalCalls ?? 0 }} 次调用（成功 {{ geo.successCalls ?? 0 }}，失败 {{ geo.failedCalls ?? 0 }}，成功率
          {{ fmtPct(geo.callSuccessRate) }}）<span v-if="geo.executedAt"> · 探测时间 {{ geo.executedAt }}</span>
        </p>

        <h3>核心指标</h3>
        <div class="rp-metrics">
          <div class="rp-metric">
            <span>问题覆盖度</span>
            <strong>{{ metricPct('coverage') }}</strong>
            <em>{{ metricRatio('coverage') }}</em>
          </div>
          <div class="rp-metric">
            <span>情感倾向（有效回答）</span>
            <strong>正面 {{ fmtPct(geoSentiment.positiveRate) }} / 负面 {{ fmtPct(geoSentiment.negativeRate) }}</strong>
            <em>正面 {{ geoSentiment.positive ?? 0 }} · 中性 {{ geoSentiment.neutral ?? 0 }} · 负面 {{ geoSentiment.negative ?? 0 }}</em>
          </div>
          <div class="rp-metric">
            <span>引用来源覆盖</span>
            <strong>{{ geoCitations.total ?? 0 }} 条引用 · 官网占比 {{ fmtPct(geoCitations.officialRate) }}</strong>
            <em>
              官网 {{ geoCitations.counts?.official ?? 0 }} · 媒体 {{ geoCitations.counts?.media ?? 0 }} ·
              目录 {{ geoCitations.counts?.directory ?? 0 }} · 第三方 {{ geoCitations.counts?.third_party ?? 0 }}
            </em>
          </div>
        </div>
        <p v-if="metricNote('sov')" class="rp-note">{{ metricNote('sov') }}</p>

        <h3>问题 × 平台矩阵</h3>
        <p v-if="!geoMatrix.length" class="rp-empty">本次探测没有可展示的矩阵数据。</p>
        <table v-else class="rp-table rp-matrix">
          <thead>
            <tr>
              <th>买家问题</th>
              <th v-for="platform in geoPlatforms" :key="platform.platformId">{{ platform.platformName }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in geoMatrix" :key="row.questionIndex">
              <td>{{ row.questionText }}</td>
              <td v-for="platform in geoPlatforms" :key="platform.platformId">
                <template v-for="cell in row.cells || []" :key="cell.platformId">
                  <span v-if="cell.platformId === platform.platformId" class="rp-cell" :class="matrixCellClass(cell)">
                    {{ matrixCellSymbol(cell) }}
                  </span>
                </template>
              </td>
            </tr>
          </tbody>
        </table>

        <h3>平台表现</h3>
        <table v-if="geoPlatforms.length" class="rp-table">
          <thead>
            <tr><th>平台</th><th>模型</th><th>调用（成功/失败）</th><th>提及次数</th><th>提及率</th></tr>
          </thead>
          <tbody>
            <tr v-for="platform in geoPlatforms" :key="platform.platformId">
              <td>{{ platform.platformName }}</td>
              <td>{{ platform.modelName || '—' }}</td>
              <td>{{ platform.successCalls ?? 0 }} / {{ platform.failedCalls ?? 0 }}</td>
              <td>{{ platform.mentionCount ?? platform.mentioned ?? 0 }}</td>
              <td>{{ platform.mentionRate === null || platform.mentionRate === undefined ? '未测' : fmtPct(platform.mentionRate) }}</td>
            </tr>
          </tbody>
        </table>

        <template v-if="show('evidence') && geoEvidences.length">
          <h3>关键证据（回答片段）</h3>
          <div v-for="(evidence, index) in geoEvidences" :key="index" class="rp-evidence">
            <div class="rp-evidence-head">
              <strong>{{ evidence.questionText || '问题' }}</strong>
              <span class="rp-tag">{{ evidence.platformName }}</span>
              <span class="rp-verdict-chip" :class="evidence.ownRecommended ? 'is-pass' : (evidence.ownMentioned ? 'is-warn' : 'is-fail')">
                {{ evidence.ownRecommended ? '推荐' : (evidence.ownMentioned ? '提及' : '未提到') }}
              </span>
            </div>
            <blockquote>{{ evidence.excerpt || '（无摘录）' }}</blockquote>
            <ul v-if="evidence.citations?.length" class="rp-citations">
              <li v-for="(c, ci) in evidence.citations" :key="ci">
                <span class="rp-tag">{{ c.sourceLabel || sourceLabel(c.sourceType) }}</span>
                <code>{{ c.url || c.domain }}</code>
              </li>
            </ul>
          </div>
        </template>
        <p v-if="geo.failedNote" class="rp-note">{{ geo.failedNote }}</p>
      </template>
      <div v-else class="rp-not-measured">
        <strong>未测</strong>
        <span>{{ geo.state?.message || 'GEO 尚未探测，本次不判断 AI 推荐表现。' }}</span>
      </div>
    </section>

    <!-- 竞品对比 -->
    <section v-if="show('competitors')" class="rp-section">
      <h2>竞品对比</h2>
      <p class="rp-note">{{ competitors.note || '同一问题集、同一批平台、同一次回答中同时判定本品牌与竞品。' }}</p>
      <table v-if="competitorRows.length" class="rp-table">
        <thead>
          <tr>
            <th>品牌</th><th>提及次数</th><th>推荐次数</th><th>提及率</th><th>推荐率</th><th>声量份额</th>
            <th v-if="hasComparison">对比本品牌</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in competitorRows" :key="row.name" :class="{ 'is-own': row.own }">
            <td>{{ row.name }}<span v-if="row.own" class="rp-tag">本品牌</span></td>
            <td>{{ row.mentionCount ?? 0 }}</td>
            <td>{{ row.recommendCount ?? 0 }}</td>
            <td>{{ row.mentionRate === null || row.mentionRate === undefined ? '未测' : fmtPct(row.mentionRate) }}</td>
            <td>{{ row.recommendRate === null || row.recommendRate === undefined ? '未测' : fmtPct(row.recommendRate) }}</td>
            <td>{{ row.sov === null || row.sov === undefined ? '未测' : fmtPct(row.sov) }}</td>
            <td v-if="hasComparison">
              <template v-if="row.own">基准</template>
              <template v-else>
                <span class="cmp-verdict" :class="verdictClass(gapFor(row)?.verdict)">
                  {{ gapFor(row)?.verdict || '未测' }}
                </span>
                <span class="cmp-diff">提及率 {{ formatCompetitorDelta(gapFor(row)?.ownMinusRow?.mentionRate) }}</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="rp-empty">未配置竞品或尚未探测，暂无竞品对比数据。</p>
      <template v-if="hasComparison">
        <div v-if="comparisonHighlights.length" class="cmp-highlights">
          <h3>对比要点</h3>
          <ul>
            <li v-for="line in comparisonHighlights" :key="line">{{ line }}</li>
          </ul>
        </div>
        <p v-if="competitorComparison.note" class="rp-note">{{ competitorComparison.note }}</p>
      </template>
      <template v-if="competitors.measured && competitorRows.some((row) => row.own)">
        <p class="rp-note">
          说明：竞品与本品牌使用同一问题集与同一批回答；提及率、推荐率分母均为已测量回答数，声量份额按全部目标品牌被提及次数计算。
        </p>
      </template>
    </section>

    <!-- 行动计划 -->
    <section v-if="show('actionPlan')" class="rp-section">
      <h2>行动计划</h2>
      <div v-if="!planSections.length" class="rp-empty">暂无可执行的行动项。</div>
      <template v-else>
        <div v-for="section in planSections" :key="section.key" class="rp-plan">
          <h3>{{ section.label || section.key }}</h3>
          <div v-for="(item, index) in section.items" :key="`${section.key}-${index}`" class="rp-plan-item">
            <strong>{{ item.title }}</strong>
            <p><b>依据：</b>{{ item.basis }}</p>
            <p><b>动作：</b>{{ item.action }}</p>
            <p><b>预期：</b>{{ item.expected }}</p>
          </div>
        </div>
      </template>
    </section>

    <!-- 方法论与声明 -->
    <section v-if="show('methodology')" class="rp-section">
      <h2>方法论与声明</h2>
      <div class="rp-method-grid">
        <div>
          <h3>数据来源</h3>
          <ul>
            <li v-for="(item, index) in dataSources" :key="`src-${index}`">{{ item }}</li>
          </ul>
        </div>
        <div>
          <h3>样本量</h3>
          <ul>
            <li>平台数：{{ sample.platformCount ?? geo.platformCount ?? '—' }} 个</li>
            <li>问题数：{{ sample.questionCount ?? geo.questionCount ?? '—' }} 个</li>
            <li>总调用：{{ sample.totalCalls ?? geo.totalCalls ?? 0 }} 次（成功 {{ sample.successCalls ?? geo.successCalls ?? 0 }} / 失败 {{ sample.failedCalls ?? geo.failedCalls ?? 0 }}）</li>
            <li>调用成功率：{{ fmtPct(sample.callSuccessRate ?? geo.callSuccessRate) }}</li>
            <li v-if="sample.executedAt || geo.executedAt">探测时间：{{ sample.executedAt || geo.executedAt }}</li>
          </ul>
        </div>
      </div>
      <p v-if="methodology.statement" class="rp-verdict">{{ methodology.statement }}</p>
      <ul v-if="limitations.length" class="rp-limitations">
        <li v-for="(item, index) in limitations" :key="`lim-${index}`">{{ item }}</li>
      </ul>
    </section>

    <!-- 口径声明与联系方式 -->
    <footer class="rp-footer">
      <ul v-if="disclaimers.length" class="rp-disclaimers">
        <li v-for="(item, index) in disclaimers" :key="`dis-${index}`">{{ item }}</li>
      </ul>
      <div v-if="provider.companyName || provider.wechatQrUrl || provider.phone || provider.email" class="rp-provider-footer">
        <div>
          <strong v-if="provider.companyName">{{ provider.companyName }}</strong>
          <div v-if="provider.contactName || provider.phone || provider.email">
            {{ [provider.contactName, provider.phone, provider.email].filter(Boolean).join(' · ') }}
          </div>
        </div>
        <img v-if="provider.wechatQrUrl" :src="provider.wechatQrUrl" alt="联系我们二维码" class="rp-qr" />
      </div>
    </footer>
  </article>
</template>

<style scoped lang="less">
.report-sheet {
  --rp-ink: var(--ui-label, #1d1d1f);
  --rp-muted: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  --rp-line: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  --rp-accent: var(--ui-accent-text, #0062ce);
  background: var(--ui-surface, #ffffff);
  color: var(--rp-ink);
  border: 1px solid var(--rp-line);
  border-radius: 10px;
  padding: 28px 30px 24px;
  font-size: 13px;
  line-height: 1.75;
  max-width: 860px;
  margin: 0 auto;
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.06);

  &--full {
    padding: 34px 38px 28px;
  }

  h1, h2, h3, p, ul, ol, blockquote {
    margin: 0;
  }

  h2 {
    font-size: 17px;
    font-weight: 700;
    color: var(--ui-label, #1d1d1f);
    padding-bottom: 8px;
    border-bottom: 2px solid var(--rp-accent);
    margin-bottom: 14px;
  }

  h3 {
    font-size: 14px;
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
    margin: 16px 0 8px;
  }

  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11.5px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    word-break: break-all;
  }
}

.rp-cover {
  padding-bottom: 18px;
  border-bottom: 1px solid var(--rp-line);
  margin-bottom: 20px;
}

.rp-provider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;

  &-logo {
    height: 34px;
    max-width: 160px;
    object-fit: contain;
  }

  &-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  &-contact {
    font-size: 12px;
    color: var(--rp-muted);
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
}

.rp-eyebrow {
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--rp-accent);
  font-weight: 600;
  margin-bottom: 4px;
}

.rp-title {
  font-size: 28px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--ui-label, #1d1d1f);
  margin-bottom: 8px;
}

.rp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 12px;
  color: var(--rp-muted);
}

.rp-section {
  padding: 18px 0 6px;
  border-top: 1px dashed var(--rp-line);

  &:first-of-type {
    border-top: none;
    padding-top: 0;
  }
}

.rp-grades {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.rp-grade-card {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 10px 14px;
  background: var(--ui-surface-subtle, #f7f8fb);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rp-grade-label {
  font-size: 12px;
  color: var(--rp-muted);
}

.rp-grade-value {
  font-size: 19px;
  font-weight: 700;
  color: var(--ui-label, #1d1d1f);

  em {
    font-style: normal;
    font-size: 12px;
    font-weight: 500;
    color: var(--rp-accent);
    margin-left: 8px;
  }
}

.rp-headline {
  font-size: 15px;
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  margin-bottom: 6px;
}

.rp-verdict {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-bottom: 12px;
}

.rp-trio {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 14px;
  margin-top: 8px;

  h3 {
    margin-top: 0;
    color: var(--rp-accent);
  }

  ol {
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.rp-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 10px;
}

.rp-kpi {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 8px 12px;
  background: var(--ui-surface-subtle, #f7f8fb);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rp-kpi-value {
  font-size: 17px;
  font-weight: 700;
  color: var(--ui-label, #1d1d1f);
}

.rp-kpi-label {
  font-size: 12px;
  color: var(--rp-muted);
}

.rp-posture {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-bottom: 4px;
}

.rp-scope {
  font-size: 12px;
  color: var(--rp-muted);
  margin: 4px 0 8px;
}

.rp-dims {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

.rp-dim {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.rp-dim-head {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
}

.rp-dim-bar {
  height: 6px;
  border-radius: 3px;
  background: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: linear-gradient(90deg, var(--ui-accent, #0071ec), var(--ui-green-text, #1f7a36));
  }
}

.rp-dim-note {
  font-size: 11.5px;
  color: var(--rp-muted);
}

.rp-inline-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  padding: 0;
  list-style: none;
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.rp-assets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rp-asset {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--ui-surface-subtle, #f7f8fb);
  color: var(--ui-green-text, #1f7a36);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));

  &.is-missing {
    background: var(--ui-surface-subtle, #f7f8fb);
    color: var(--ui-danger-text, #d70015);
    border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }
}

.rp-pages {
  list-style: none;
  padding: 0;
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
}

.rp-tag {
  display: inline-block;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  color: var(--ui-accent-text, #0062ce);
  margin-left: 6px;
  white-space: nowrap;
}

.rp-issues {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rp-issue {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--ui-surface, #ffffff);
}

.rp-issue-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}

.rp-issue-row {
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-top: 2px;
}

.rp-sev {
  display: inline-block;
  min-width: 22px;
  text-align: center;
  font-size: 11px;
  border-radius: 4px;
  padding: 1px 5px;
  color: #fff;

  &.is-high { background: var(--ui-danger-text, #d70015); }
  &.is-medium { background: var(--ui-orange-text, #b76300); }
  &.is-low { background: var(--ui-accent, #0071ec); }
}

.rp-verdict-chip {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
  white-space: nowrap;

  &.is-pass { background: var(--ui-surface-subtle, #f7f8fb); color: var(--ui-green-text, #1f7a36); border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14)); }
  &.is-warn { background: var(--ui-surface-subtle, #f7f8fb); color: var(--ui-orange-text, #b76300); border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14)); }
  &.is-fail { background: var(--ui-surface-subtle, #f7f8fb); color: var(--ui-danger-text, #d70015); border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14)); }
  &.is-not_measured { background: var(--ui-fill, rgba(120, 120, 128, 0.12)); color: var(--ui-label-2, rgba(60, 60, 67, 0.73)); border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14)); }
}

.rp-not-measured {
  border: 1px dashed var(--ui-separator, rgba(60, 60, 67, 0.24));
  border-radius: 8px;
  background: var(--ui-surface-subtle, #f7f8fb);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));

  strong {
    font-size: 15px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.rp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  margin: 6px 0 10px;

  th, td {
    border: 1px solid var(--rp-line);
    padding: 6px 8px;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: var(--ui-surface-subtle, #f7f8fb);
    font-weight: 600;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  tr.is-own td {
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    font-weight: 600;
  }
}

.rp-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

.rp-metric {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;

  span { font-size: 12px; color: var(--rp-muted); }
  strong { font-size: 14px; color: var(--ui-label, #1d1d1f); }
  em { font-style: normal; font-size: 11.5px; color: var(--rp-muted); }
}

.rp-cell {
  display: inline-block;
  font-size: 11.5px;
  padding: 1px 8px;
  border-radius: 999px;
  white-space: nowrap;

  &.is-recommended { background: var(--ui-surface-subtle, #f7f8fb); color: var(--ui-green-text, #1f7a36); }
  &.is-mentioned { background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1)); color: var(--ui-accent-text, #0062ce); }
  &.is-missed { background: var(--ui-fill, rgba(120, 120, 128, 0.12)); color: var(--ui-label-2, rgba(60, 60, 67, 0.73)); }
  &.is-failed { background: var(--ui-fill, rgba(120, 120, 128, 0.12)); color: var(--ui-danger-text, #d70015); }
  &.is-muted { background: var(--ui-fill, rgba(120, 120, 128, 0.12)); color: var(--ui-label-3, rgba(60, 60, 67, 0.5)); }
}

.rp-evidence {
  border: 1px solid var(--rp-line);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;

  &-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;
  }

  blockquote {
    border-left: 3px solid var(--rp-accent);
    padding: 4px 10px;
    background: var(--ui-surface-subtle, #f7f8fb);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: 12.5px;
  }
}

.rp-citations {
  list-style: none;
  padding: 0;
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}

.rp-plan {
  margin-bottom: 10px;

  h3 {
    color: var(--rp-accent);
  }
}

.rp-plan-item {
  border-left: 3px solid var(--ui-separator, rgba(60, 60, 67, 0.24));
  padding: 4px 12px;
  margin-bottom: 8px;
  font-size: 12.5px;

  strong {
    display: block;
    margin-bottom: 2px;
  }

  p {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.rp-method-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;

  h3 { margin-top: 0; }

  ul {
    padding-left: 18px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: 12.5px;
  }
}

.rp-note {
  font-size: 12px;
  color: var(--rp-muted);
  margin: 4px 0 8px;
}

.rp-empty {
  color: var(--rp-muted);
  font-size: 12.5px;
  padding: 6px 0;
}

.rp-limitations {
  padding-left: 18px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: 12.5px;
}

.rp-footer {
  margin-top: 22px;
  padding-top: 14px;
  border-top: 1px solid var(--rp-line);
}

.rp-disclaimers {
  padding-left: 18px;
  font-size: 11.5px;
  color: var(--rp-muted);
  margin-bottom: 10px;
}

.rp-provider-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  font-size: 12px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));

  strong {
    display: block;
    font-size: 13px;
    color: var(--ui-label, #1d1d1f);
  }
}

.rp-qr {
  width: 84px;
  height: 84px;
  object-fit: contain;
}

.cmp-verdict {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  margin-right: 6px;

  &.is-ahead {
    background: var(--ui-surface-subtle, #f7f8fb);
    color: var(--ui-green-text, #1f7a36);
  }

  &.is-behind {
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));
    color: var(--ui-danger-text, #d70015);
  }

  &.is-even {
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    color: var(--ui-accent-text, #0062ce);
  }

  &.is-unmeasured {
    background: var(--ui-surface-subtle, #f7f8fb);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

.cmp-diff {
  font-size: 12px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.cmp-highlights {
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));

  h3 {
    margin: 0 0 6px;
    font-size: 13px;
    color: var(--ui-label, #1d1d1f);
  }

  ul {
    margin: 0;
    padding-left: 18px;
    font-size: 12.5px;
    line-height: 1.8;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}
</style>
