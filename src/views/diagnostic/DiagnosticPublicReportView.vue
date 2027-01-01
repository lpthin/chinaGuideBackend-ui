<script setup lang="ts">
/**
 * 售前诊断报告公开只读页：/diagnostic-report/:token。
 * 无需登录，令牌即凭证；页面只渲染后端公开视图（已剥离内部备注/批注），
 * 过期、撤销或不存在时给出明确状态，不泄露任何内部信息。
 *
 * Spec v1.1：与 GEO 报告共用阅读骨架——封面品牌区（读「报告品牌」配置 view.provider）、
 * 摘要三卡、SEO / AI 可见度双栏发现、建议卡片；采集时间与口径收进折叠，分享 / 下载在顶部操作。
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import QRCode from 'qrcode'
import { describeHttpError } from '../../api/http'
import {
  blobErrorMessage,
  diagnosticApi,
  diagnosticPublicPdfUrl,
  saveBlobAsFile,
  type DiagnosticPublicPayload
} from '../../api/diagnostic'
import { UiAmbient, UiSheet } from '../../components/ui'
import DiagnosticReportBody from './components/DiagnosticReportBody.vue'

const route = useRoute()
const token = computed(() => String(route.params.token || ''))

const loading = ref(true)
const payload = ref<DiagnosticPublicPayload | null>(null)
const errorTitle = ref('报告无法打开')
const errorDetail = ref('')
const downloading = ref(false)
const qrDataUrl = ref('')
const qrError = ref(false)
const shareOpen = ref(false)

const shareUrl = computed(() => (typeof window !== 'undefined' ? window.location.href : ''))
const reportTitle = computed(() => {
  const name = payload.value?.view?.brand?.name
  return name ? `${name} · 品牌 SEO 与 GEO 诊断报告` : '品牌 SEO 与 GEO 诊断报告'
})

const view = computed<Record<string, any>>(() => payload.value?.view ?? {})
const brand = computed<Record<string, any>>(() => view.value.brand ?? {})
const provider = computed<Record<string, any>>(() => view.value.provider ?? {})
const summary = computed<Record<string, any>>(() => view.value.summary ?? {})
const seo = computed<Record<string, any>>(() => view.value.seo ?? {})
const geo = computed<Record<string, any>>(() => view.value.geo ?? {})
const methodology = computed<Record<string, any>>(() => view.value.methodology ?? {})
const sections = computed<Record<string, any>>(() => view.value.sections ?? {})
const whiteLabel = computed(() => provider.value.whiteLabel === true)
const hasProvider = computed(() =>
  Boolean(
    provider.value.logoUrl ||
      provider.value.companyName ||
      provider.value.contactName ||
      provider.value.phone ||
      provider.value.email
  )
)
const seoMeasured = computed(() => seo.value.measured === true)
const geoMeasured = computed(() => geo.value.measured === true)
const seoIssues = computed<any[]>(() => asList(seo.value.issues))
const disclaimers = computed<string[]>(() => asList(view.value.disclaimers).map((item) => String(item)))
const limitations = computed<string[]>(() => asList(methodology.value.limitations).map((item) => String(item)))
const dataSources = computed<string[]>(() => asList(methodology.value.dataSources).map((item) => String(item)))

function asList(value: any): any[] {
  return Array.isArray(value) ? value : []
}

function describeShareError(e: unknown): { title: string; detail: string } {
  const code = String((e as any)?.code || '')
  switch (code) {
    case 'DIAGNOSTIC_SHARE_NOT_FOUND':
      return { title: '分享链接不存在', detail: '该链接可能输入有误或已被删除，请向发送方确认后重试。' }
    case 'DIAGNOSTIC_SHARE_REVOKED':
      return { title: '分享链接已停用', detail: '发送方已撤回这份报告的分享权限；如需查看请向发送方重新获取链接。' }
    case 'DIAGNOSTIC_SHARE_EXPIRED':
      return { title: '分享链接已过期', detail: '这份报告的查看有效期已结束；如需查看请向发送方重新获取链接。' }
    default:
      return { title: '报告无法打开', detail: describeHttpError(e) }
  }
}

async function load() {
  if (!token.value) {
    loading.value = false
    errorTitle.value = '分享链接无效'
    errorDetail.value = '地址中缺少分享令牌，请向发送方确认链接是否完整。'
    return
  }
  loading.value = true
  try {
    payload.value = await diagnosticApi.publicReport(token.value)
    document.title = reportTitle.value
  } catch (e) {
    const info = describeShareError(e)
    errorTitle.value = info.title
    errorDetail.value = info.detail
  } finally {
    loading.value = false
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    message.success('链接已复制')
  } catch (e) {
    message.warning('当前浏览器不支持自动复制，请手动复制地址栏链接')
  }
}

async function showQr() {
  shareOpen.value = true
  if (qrDataUrl.value) return
  try {
    qrDataUrl.value = await QRCode.toDataURL(shareUrl.value, { width: 240, margin: 1 })
    qrError.value = false
  } catch (e) {
    qrError.value = true
    message.error('二维码生成失败，请直接复制链接')
  }
}

function printReport() {
  window.print()
}

async function downloadPdf() {
  if (!token.value) return
  downloading.value = true
  try {
    const response = await fetch(diagnosticPublicPdfUrl(token.value))
    const contentType = String(response.headers.get('content-type') || '')
    if (/json/i.test(contentType)) {
      const text = await response.text()
      let msg = '导出失败，请稍后重试'
      try {
        const parsed = JSON.parse(text)
        msg = String(parsed?.message || parsed?.code || msg)
      } catch (e) {
        // 保留兜底文案
      }
      message.error(msg)
      return
    }
    const blob = await response.blob()
    const errText = await blobErrorMessage(blob)
    if (errText) {
      message.error(errText)
      return
    }
    const brandName = String(payload.value?.view?.brand?.name || '品牌')
    const version = payload.value?.meta?.version ?? 1
    saveBlobAsFile(blob, `${brandName}-SEO与GEO诊断报告-V${version}.pdf`)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    downloading.value = false
  }
}

function metaText(): string {
  const meta = payload.value?.meta
  if (!meta) return ''
  const parts: string[] = []
  if (meta.reportDate) parts.push(`报告日期 ${meta.reportDate}`)
  parts.push(`版本 V${meta.version}`)
  if (meta.expiresAt) parts.push(`链接有效期至 ${String(meta.expiresAt).replace('T', ' ').slice(0, 16)}`)
  return parts.join(' · ')
}

function shortTime(value: any): string {
  return String(value || '').replace('T', ' ').slice(0, 16)
}

const collectTimes = computed<string[]>(() => {
  const list: string[] = []
  if (seo.value.collectedAt) list.push(`SEO 采集时间：${shortTime(seo.value.collectedAt)}`)
  if (geo.value.executedAt) list.push(`GEO 探测时间：${shortTime(geo.value.executedAt)}`)
  return list
})

const coverMeta = computed<string[]>(() => {
  const list: string[] = []
  if (brand.value.website) list.push(`官网：${brand.value.website}`)
  if (brand.value.industry) list.push(`行业：${brand.value.industry}`)
  if (brand.value.region) list.push(`地区：${brand.value.region}`)
  if (view.value.reportDate) list.push(`报告日期：${view.value.reportDate}`)
  if (view.value.version) list.push(`版本：V${view.value.version}`)
  return list
})

function num(value: any): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function fmtPct(value: any): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '未测'
  const n = Number(value) * 100
  return `${Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)}%`
}

function metric(key: string): Record<string, any> {
  const item = (geo.value.metrics ?? {})[key]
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

const seoGradeLabel = computed(() =>
  String(summary.value.seoGradeLabel || seo.value.gradeLabel || (seoMeasured.value ? '' : '未测'))
)
const geoGradeLabel = computed(() =>
  String(summary.value.geoGradeLabel || geo.value.gradeLabel || (geoMeasured.value ? '' : '未测'))
)

const mainIssue = computed<{ title: string; severity: string } | null>(() => {
  const issues = seoIssues.value
  const hit = issues.find((issue) => issue?.severity === 'high') || issues[0]
  if (!hit) return null
  return { title: String(hit.title || ''), severity: String(hit.severity || '') }
})
const mainIssueText = computed(() => {
  if (mainIssue.value?.title) return mainIssue.value.title
  const finding = asList(summary.value.findings)[0]
  return finding ? String(finding) : '本次未发现高优先级问题'
})

// 后端新视图的 actionPlan 是 [{ key, label, items }] 数组；兼容旧的 { quick, d30, d90 } 对象形状
const planSections = computed<any[]>(() => {
  const raw: any = view.value.actionPlan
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

function showSection(key: string): boolean {
  return sections.value[key] !== false
}

onMounted(load)
</script>

<template>
  <div class="pub-page">
    <UiAmbient fixed />

    <header class="pub-bar">
      <div class="pub-bar-title">
        <span class="pub-eyebrow">售前诊断报告</span>
        <strong>{{ loading ? '正在打开报告…' : (payload ? reportTitle : errorTitle) }}</strong>
      </div>
      <div v-if="payload" class="pub-bar-actions">
        <a-button @click="showQr">分享</a-button>
        <a-button @click="printReport">打印</a-button>
        <a-button :loading="downloading" :disabled="downloading" @click="downloadPdf">下载 PDF</a-button>
      </div>
    </header>

    <main class="pub-main">
      <a-spin v-if="loading" :spinning="true" tip="正在加载报告…">
        <div class="pub-placeholder"></div>
      </a-spin>

      <div v-else-if="!payload" class="pub-state">
        <div class="pub-state-icon">!</div>
        <h2>{{ errorTitle }}</h2>
        <p>{{ errorDetail }}</p>
        <a-button @click="load">重新尝试</a-button>
      </div>

      <div v-else class="pub-layout">
        <aside class="pub-toc" aria-label="报告目录">
          <span class="pub-toc__title">目录</span>
          <nav class="pub-toc__nav">
            <a href="#rp-cover">封面与摘要</a>
            <a href="#rp-findings">SEO / AI 可见度发现</a>
            <a href="#rp-actions">行动建议</a>
            <a href="#rp-scope">采集时间与口径</a>
            <a href="#rp-full">完整报告正文</a>
          </nav>
        </aside>

        <div class="pub-reading">
          <!-- 封面品牌区：品牌信息读取「报告品牌」配置（后端 view.provider；白标开启时为空，不补充其它来源） -->
          <div id="rp-cover" class="pub-cover-stack">
            <section class="pub-card pub-cover">
              <div v-if="hasProvider && !whiteLabel" class="pub-cover__provider">
                <img v-if="provider.logoUrl" :src="provider.logoUrl" alt="报告品牌 Logo" class="pub-cover__logo" />
                <div class="pub-cover__provider-text">
                  <strong v-if="provider.companyName">{{ provider.companyName }}</strong>
                  <span v-if="provider.contactName || provider.phone || provider.email">
                    {{ [provider.contactName, provider.phone, provider.email].filter(Boolean).join(' · ') }}
                  </span>
                </div>
              </div>

              <p class="pub-cover__eyebrow">{{ whiteLabel ? '品牌诊断报告' : '品牌 SEO 与 GEO 诊断报告' }}</p>
              <h1 class="pub-cover__title">{{ brand.name || '品牌诊断' }}</h1>
              <p v-if="coverMeta.length" class="pub-cover__meta">
                <span v-for="item in coverMeta" :key="item">{{ item }}</span>
              </p>
            </section>

            <!-- 摘要三卡：SEO 健康分 / AI 可见度 / 主要问题 -->
            <div class="pub-summary">
              <div class="pub-stat">
                <span class="pub-stat__label">SEO 健康分</span>
                <strong class="pub-stat__value">{{ seoMeasured ? `${num(seo.score)} 分` : '未测' }}</strong>
                <span class="pub-stat__sub">{{ seoGradeLabel || '—' }}</span>
              </div>
              <div class="pub-stat">
                <span class="pub-stat__label">AI 可见度（GEO）</span>
                <strong class="pub-stat__value">{{ geoGradeLabel || '未测' }}</strong>
                <span class="pub-stat__sub">提及率 {{ geoMeasured ? metricPct('mentionRate') : '未测' }}</span>
              </div>
              <div class="pub-stat">
                <span class="pub-stat__label">主要问题</span>
                <strong class="pub-stat__value pub-stat__value--text">{{ mainIssueText }}</strong>
                <span class="pub-stat__sub">
                  {{ mainIssue ? `严重度 ${severityLabel(mainIssue.severity)}` : (summary.headline ? '来自综合结论' : '—') }}
                </span>
              </div>
            </div>

            <section v-if="summary.headline || summary.verdict" class="pub-card pub-verdict">
              <p v-if="summary.headline" class="pub-verdict__headline">{{ summary.headline }}</p>
              <p v-if="summary.verdict" class="pub-verdict__text">{{ summary.verdict }}</p>
            </section>
          </div>

          <!-- SEO / AI 可见度双栏发现 -->
          <section id="rp-findings" class="pub-findings">
            <header class="pub-sec-head">
              <h2>SEO / AI 可见度发现</h2>
              <p>双栏对照官网 SEO 体检与 AI 搜索可见度；未测项明确标注「未测」，不按 0 分处理。</p>
            </header>
            <div class="pub-columns">
              <div class="pub-col-card">
                <h3>官网 SEO 诊断</h3>
                <template v-if="seoMeasured">
                  <p v-if="seo.posture" class="pub-col__posture">{{ seo.posture }}</p>
                  <ul v-if="seoIssues.length" class="pub-find-list">
                    <li v-for="(issue, index) in seoIssues.slice(0, 5)" :key="issue.key || index">
                      <span class="pub-sev" :class="`is-${issue.severity}`">{{ severityLabel(issue.severity) }}</span>
                      <div class="pub-find-list__body">
                        <strong>{{ issue.title }}</strong>
                        <span>实测：{{ issue.observed || '—' }}</span>
                        <span>建议：{{ issue.suggestion || '—' }}</span>
                      </div>
                    </li>
                  </ul>
                  <p v-else class="pub-muted">本次采集未发现可归类的问题项。</p>
                  <p v-if="seoIssues.length > 5" class="pub-muted">
                    完整问题清单（共 {{ seoIssues.length }} 项）见下方「完整报告正文」。
                  </p>
                </template>
                <div v-else class="pub-not-measured">
                  <strong>未测</strong>
                  <span>{{ seo.state?.message || '官网 SEO 尚未采集，本次不计算分数。' }}</span>
                </div>
              </div>

              <div class="pub-col-card">
                <h3>GEO / AI 可见度诊断</h3>
                <template v-if="geoMeasured">
                  <div class="pub-metrics">
                    <div class="pub-metric">
                      <span>提及率</span>
                      <strong>{{ metricPct('mentionRate') }}</strong>
                      <em>{{ metricRatio('mentionRate') }}</em>
                    </div>
                    <div class="pub-metric">
                      <span>推荐率</span>
                      <strong>{{ metricPct('recommendRate') }}</strong>
                      <em>{{ metricRatio('recommendRate') }}</em>
                    </div>
                    <div class="pub-metric">
                      <span>问题覆盖度</span>
                      <strong>{{ metricPct('coverage') }}</strong>
                      <em>{{ metricRatio('coverage') }}</em>
                    </div>
                    <div class="pub-metric">
                      <span>声量份额</span>
                      <strong>{{ metricPct('sov') }}</strong>
                      <em>{{ metricRatio('sov') }}</em>
                    </div>
                  </div>
                  <p v-if="geo.posture" class="pub-col__posture">{{ geo.posture }}</p>
                  <p v-if="metricNote('sov')" class="pub-muted">{{ metricNote('sov') }}</p>
                  <p class="pub-muted">
                    测试范围：{{ geo.platformCount ?? asList(geo.platforms).length }} 个平台 ·
                    {{ geo.questionCount ?? '—' }} 个买家问题 · {{ geo.totalCalls ?? 0 }} 次调用（成功
                    {{ geo.successCalls ?? 0 }}，失败 {{ geo.failedCalls ?? 0 }}，成功率 {{ fmtPct(geo.callSuccessRate) }}）<span
                      v-if="geo.executedAt"
                    > · 探测时间 {{ geo.executedAt }}</span>
                  </p>
                </template>
                <div v-else class="pub-not-measured">
                  <strong>未测</strong>
                  <span>{{ geo.state?.message || 'GEO 尚未探测，本次不判断 AI 推荐表现。' }}</span>
                </div>
              </div>
            </div>
          </section>

          <!-- 建议卡片：按周期分组的行动计划 -->
          <section v-if="showSection('actionPlan')" id="rp-actions" class="pub-actions-sec">
            <header class="pub-sec-head">
              <h2>行动建议</h2>
              <p>按见效周期分组的可执行建议；依据、动作与预期效果均来自本次实测。</p>
            </header>
            <div v-if="!planSections.length" class="pub-muted">暂无可执行的行动项。</div>
            <div v-else class="pub-plans">
              <div v-for="section in planSections" :key="section.key" class="pub-plan">
                <h3>{{ section.label || section.key }}</h3>
                <div class="pub-plan__grid">
                  <article v-for="(item, index) in section.items" :key="`${section.key}-${index}`" class="pub-rec">
                    <strong class="pub-rec__title">{{ item.title }}</strong>
                    <dl class="pub-rec__rows">
                      <div><dt>依据</dt><dd>{{ item.basis || '—' }}</dd></div>
                      <div><dt>动作</dt><dd>{{ item.action || '—' }}</dd></div>
                      <div><dt>预期</dt><dd>{{ item.expected || '—' }}</dd></div>
                    </dl>
                  </article>
                </div>
              </div>
            </div>
          </section>

          <!-- 采集时间与口径收进折叠 -->
          <details id="rp-scope" class="pub-fold">
            <summary class="pub-fold__summary">采集时间与口径说明</summary>
            <div class="pub-fold__body">
              <p v-if="metaText()" class="pub-meta">{{ metaText() }}</p>
              <p v-if="collectTimes.length" class="pub-meta">{{ collectTimes.join(' · ') }}</p>
              <div class="pub-fold__grid">
                <div>
                  <h4>数据来源</h4>
                  <ul v-if="dataSources.length">
                    <li v-for="(item, index) in dataSources" :key="`src-${index}`">{{ item }}</li>
                  </ul>
                  <p v-else>—</p>
                </div>
                <div>
                  <h4>口径与限制</h4>
                  <p v-if="methodology.statement">{{ methodology.statement }}</p>
                  <ul v-if="limitations.length">
                    <li v-for="(item, index) in limitations" :key="`lim-${index}`">{{ item }}</li>
                  </ul>
                  <ul v-if="disclaimers.length" class="pub-disclaimers">
                    <li v-for="(item, index) in disclaimers" :key="`dis-${index}`">{{ item }}</li>
                  </ul>
                </div>
              </div>
            </div>
          </details>

          <!-- 完整报告正文：沿用工作台同一块正文组件，保留全部章节与字段 -->
          <section id="rp-full" class="pub-full">
            <header class="pub-sec-head">
              <h2>完整报告正文</h2>
              <p>含官网 SEO 明细、GEO 问题 × 平台矩阵、竞品对比、证据附录与方法论的完整正文，仅供只读查看。</p>
            </header>
            <DiagnosticReportBody :view="payload.view" />
          </section>

          <p class="pub-footnote">
            本页面仅展示经外发编辑后的报告内容；如链接失效或需要更新版本，请联系发送方重新分享。
          </p>
        </div>
      </div>
    </main>

    <!-- 分享弹层：居中玻璃 Sheet（仅此处与顶部操作栏使用玻璃材质） -->
    <UiSheet v-model:open="shareOpen" title="分享这份报告" :width="440" confirm-text="关闭" :show-cancel="false">
      <section class="share-block">
        <h4 class="share-block__title">扫码在手机上查看</h4>
        <div class="share-qr">
          <img v-if="qrDataUrl" :src="qrDataUrl" alt="报告分享二维码" />
          <span v-else class="share-qr__placeholder">{{ qrError ? '二维码生成失败，请直接复制链接' : '二维码生成中…' }}</span>
        </div>
        <p class="share-link">扫码打开本报告：<code>{{ shareUrl }}</code></p>
        <a-button @click="copyLink">复制链接</a-button>
      </section>
      <section class="share-block">
        <h4 class="share-block__title">其他方式</h4>
        <div class="share-actions">
          <a-button @click="printReport">打印</a-button>
        </div>
        <p class="share-hint">也可以直接点击右上角「下载 PDF」保存报告文件。</p>
      </section>
    </UiSheet>
  </div>
</template>

<style scoped lang="less">
/* 本页样式只读 --ui-* 令牌：内容卡片纯白不透明；玻璃只出现在顶部操作栏与分享 Sheet（UiSheet 自带） */
.pub-page {
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  padding-bottom: 40px;
  color: var(--ui-label);
  background: var(--ui-page-bg);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

/* ── 顶部玻璃操作栏 ── */
.pub-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  padding: 10px 24px;
  background: var(--ui-glass-popover-bg);
  border-bottom: 1px solid var(--ui-hairline);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
}

.pub-bar-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.pub-eyebrow {
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.12em;
}

.pub-bar-actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
    transition:
      transform var(--ui-dur-press) var(--ui-ease-press),
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }
  }
}

/* ── 阅读骨架：左侧粘性目录（桌面）+ 正文 ≤860px ── */
.pub-main {
  position: relative;
  z-index: 1;
  max-width: 1180px;
  margin: 0 auto;
  padding: 20px 24px 0;
}

.pub-layout {
  display: grid;
  grid-template-columns: 188px minmax(0, 860px);
  align-items: start;
  justify-content: center;
  gap: 24px;
}

.pub-toc {
  position: sticky;
  top: 68px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px 12px 10px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__title {
    padding: 0 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  &__nav {
    display: flex;
    flex-direction: column;
    gap: 2px;

    a {
      padding: 5px 8px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      text-decoration: none;
      border-radius: var(--ui-radius-sm);
      transition:
        background var(--ui-dur-fast) ease,
        color var(--ui-dur-fast) ease;

      &:hover {
        color: var(--ui-label);
        background: var(--ui-fill-hover);
      }

      &:focus-visible {
        outline: none;
        box-shadow: var(--ui-shadow-focus);
      }
    }
  }
}

.pub-reading {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  max-width: 860px;
}

.pub-cover-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 64px;
}

/* 内容卡片：纯白、不透明、不模糊 */
.pub-card,
.pub-stat,
.pub-col-card,
.pub-rec,
.pub-fold {
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.pub-card {
  padding: 20px 22px;
}

/* ── 封面品牌区 ── */
.pub-cover {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 24px 26px;

  &__provider {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__logo {
    display: block;
    height: 34px;
    max-width: 160px;
    object-fit: contain;
  }

  &__provider-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
      line-height: 1.4;
    }

    span {
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      word-break: break-word;
    }
  }

  &__eyebrow {
    margin: 0;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.14em;
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-page-title);
    font-weight: var(--ui-font-page-title-weight);
    line-height: 1.3;
    letter-spacing: -0.02em;
    word-break: break-word;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 摘要三卡 ── */
.pub-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.pub-stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 14px 16px;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__value {
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }

  &__value--text {
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--ui-font-body);
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  &__sub {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }
}

/* ── 综合结论 ── */
.pub-verdict {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 20px;

  &__headline {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.4;
    word-break: break-word;
  }

  &__text {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    line-height: 1.75;
    word-break: break-word;
  }
}

/* ── 区块标题 ── */
.pub-sec-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 4px 2px 0;

  h2 {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  p {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 双栏发现 ── */
.pub-findings {
  display: flex;
  flex-direction: column;
  gap: 12px;
  scroll-margin-top: 64px;
}

.pub-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 14px;
}

.pub-col-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 18px 20px;

  h3 {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }
}

.pub-col__posture {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.7;
  word-break: break-word;
}

.pub-find-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      font-weight: 600;
      line-height: 1.5;
      word-break: break-word;
    }

    span {
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: 1.6;
      word-break: break-word;
    }
  }
}

.pub-sev {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  padding: 1px 6px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  line-height: 1.5;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-sm);

  &.is-high {
    color: var(--ui-danger-text);
  }

  &.is-medium {
    color: var(--ui-orange-text);
  }

  &.is-low {
    color: var(--ui-accent-text);
  }
}

.pub-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.pub-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);

  span {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }

  strong {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }

  em {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-style: normal;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }
}

.pub-not-measured {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  background: var(--ui-surface-subtle);
  border: 1px dashed var(--ui-separator);
  border-radius: var(--ui-radius-tile);

  strong {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }
}

.pub-muted {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  word-break: break-word;
}

/* ── 建议卡片 ── */
.pub-actions-sec {
  display: flex;
  flex-direction: column;
  gap: 12px;
  scroll-margin-top: 64px;
}

.pub-plans {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.pub-plan {
  display: flex;
  flex-direction: column;
  gap: 8px;

  h3 {
    margin: 0 2px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    align-items: stretch;
    gap: 12px;
  }
}

.pub-rec {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px 16px;

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.5;
    word-break: break-word;
  }

  &__rows {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;

    div {
      display: flex;
      gap: 8px;
    }

    dt {
      flex: none;
      width: 28px;
      color: var(--ui-label-3);
      font-size: var(--ui-font-micro);
      line-height: 1.6;
    }

    dd {
      min-width: 0;
      margin: 0;
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: 1.6;
      word-break: break-word;
    }
  }
}

/* ── 采集时间与口径折叠 ── */
.pub-fold {
  padding: 0 20px;
  scroll-margin-top: 64px;

  &__summary {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    list-style: none;
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-right: 1.5px solid var(--ui-label-3);
      border-bottom: 1.5px solid var(--ui-label-3);
      transform: rotate(-45deg);
      transition: transform var(--ui-dur-fast) ease;
    }

    &:focus-visible {
      outline: none;
      border-radius: var(--ui-radius-sm);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &[open] .pub-fold__summary::before {
    transform: rotate(45deg);
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 0 16px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;

    h4 {
      margin: 0 0 6px;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      font-weight: 600;
      line-height: 1.4;
    }

    p {
      margin: 0 0 6px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: 1.75;
      word-break: break-word;
    }

    ul {
      margin: 0;
      padding-left: 18px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: 1.75;
    }
  }
}

.pub-meta {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

.pub-disclaimers {
  margin-top: 6px !important;
  color: var(--ui-label-3) !important;
}

/* ── 完整报告正文（复用工作台同一块正文组件） ── */
.pub-full {
  display: flex;
  flex-direction: column;
  gap: 10px;
  scroll-margin-top: 64px;

  :deep(.report-sheet) {
    max-width: none;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }
}

/* ── 加载占位与错误 / 无效令牌态 ── */
.pub-placeholder {
  height: 60vh;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.pub-state {
  max-width: 520px;
  margin: 48px auto 0;
  padding: 40px 28px;
  text-align: center;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  h2 {
    margin: 12px 0 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.4;
  }

  p {
    margin: 0 0 16px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.8;
  }
}

.pub-state-icon {
  width: 44px;
  height: 44px;
  margin: 0 auto;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-metric);
  font-weight: 700;
  line-height: 44px;
  background: var(--ui-fill);
  border-radius: 50%;
}

.pub-footnote {
  margin: 4px 0 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.7;
  text-align: center;
}

/* ── 分享 Sheet 内容（玻璃壳由 UiSheet 自带） ── */
.share-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;

  & + & {
    padding-top: 14px;
    border-top: 1px solid var(--ui-hairline);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }
}

.share-qr {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 148px;
  height: 148px;
  padding: 8px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  &__placeholder {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.6;
    text-align: center;
  }
}

.share-link {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.7;
  word-break: break-all;

  code {
    color: var(--ui-label);
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: var(--ui-font-micro);
  }
}

.share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.share-hint {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.6;
}

@media (max-width: 1020px) {
  .pub-layout {
    grid-template-columns: minmax(0, 860px);
  }

  .pub-toc {
    display: none;
  }
}

@media (max-width: 760px) {
  .pub-bar {
    padding: 10px 14px;
  }

  .pub-main {
    padding: 14px 12px 0;
  }

  .pub-cover {
    padding: 18px 16px;
  }

  .pub-summary,
  .pub-columns,
  .pub-fold__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .pub-card {
    padding: 16px 16px;
  }

  .pub-col-card {
    padding: 14px 16px;
  }

  .pub-fold {
    padding: 0 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pub-bar-actions :deep(.ant-btn),
  .pub-toc__nav a,
  .pub-fold__summary::before {
    transition: none;
  }

  .pub-bar-actions :deep(.ant-btn):active:not(:disabled) {
    transform: none;
  }
}

/* ── 打印 / 存为 PDF：隐藏操作栏与目录，卡片去投影不分页截断 ── */
@media print {
  .pub-page {
    padding-bottom: 0;
    color: var(--ui-label);
    background: var(--ui-surface);

    :deep(.ui-ambient) {
      display: none !important;
    }
  }

  .pub-bar,
  .pub-toc {
    display: none !important;
  }

  .pub-main {
    max-width: none;
    padding: 0;
  }

  .pub-layout {
    display: block;
  }

  .pub-reading {
    max-width: none;
    gap: 10px;
  }

  .pub-card,
  .pub-stat,
  .pub-col-card,
  .pub-rec,
  .pub-fold {
    box-shadow: none;
    break-inside: avoid;
  }

  .pub-full :deep(.report-sheet) {
    padding: 0;
    border: none;
    box-shadow: none;
  }
}
</style>
