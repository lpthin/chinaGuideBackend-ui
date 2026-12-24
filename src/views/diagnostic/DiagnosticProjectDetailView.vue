<script setup lang="ts">
/**
 * 售前诊断工作台：采集进度 → GEO 问题/竞品/平台配置与预估确认探测 → 生成报告 → 编辑/发布/导出/分享。
 *
 * 口径：官网留空就是「未测」，不显示 0 分；GEO 探测前必须先看到预估调用量与 token 消耗并确认，
 * 预估变化时会拒绝执行并提示重新查看。内部备注/批注只留在工作台，外发视图由后端剥离。
 */
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import QRCode from 'qrcode'
import { describeHttpError } from '../../api/http'
import {
  blobErrorMessage,
  diagnosticApi,
  diagnosticShareUrl,
  saveBlobAsFile,
  type DiagnosticGeoEstimate,
  type DiagnosticProjectDetail,
  type DiagnosticReportMeta,
  type DiagnosticReportViewResult,
  type DiagnosticShareRow,
  type DiagnosticTaskSummary
} from '../../api/diagnostic'
import DiagnosticReportBody from './components/DiagnosticReportBody.vue'

const route = useRoute()
const router = useRouter()
const projectId = computed(() => Number(route.params.id))

// ------------------------------------------------------------------ 基础状态

const loading = ref(true)
const error = ref<string | null>(null)
const detail = ref<DiagnosticProjectDetail | null>(null)
const busy = ref<string | null>(null)
let pollTimer: number | null = null

const project = computed(() => detail.value?.project ?? null)
const tasks = computed<DiagnosticTaskSummary[]>(() => detail.value?.tasks ?? [])
const reports = computed<DiagnosticReportMeta[]>(() => detail.value?.reports ?? [])
const platformOptions = computed(() => detail.value?.platformOptions ?? [])
const running = computed(() => detail.value?.running === true)

const leadOptions = ['未发送', '已发送', '已查看', '已反馈', '已转提案']

const taskStatusColor: Record<string, string> = {
  not_started: 'default',
  pending: 'processing',
  running: 'processing',
  success: 'success',
  failed: 'error',
  not_measured: 'warning'
}

const projectStatusColor: Record<string, string> = {
  draft: 'default',
  collecting: 'processing',
  ready: 'blue',
  generated: 'cyan',
  published: 'green',
  archived: 'default'
}

const shareStatusMeta: Record<string, { label: string; color: string }> = {
  active: { label: '有效', color: 'green' },
  expired: { label: '已过期', color: 'default' },
  revoked: { label: '已撤销', color: 'red' }
}

function stopPoll() {
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer)
    pollTimer = null
  }
}

function schedulePoll() {
  stopPoll()
  if (detail.value?.running) {
    pollTimer = window.setTimeout(() => {
      load(true)
    }, 2500)
  }
}

async function load(silent = false) {
  if (!silent) loading.value = true
  error.value = null
  try {
    const data = await diagnosticApi.project(projectId.value)
    const firstLoad = detail.value === null
    detail.value = data
    if (firstLoad || !geoDirty.value) {
      applyGeoFromProject(data)
    }
    schedulePoll()
  } catch (e) {
    error.value = describeHttpError(e)
    stopPoll()
  } finally {
    loading.value = false
  }
}

const reportRowKey = (row: DiagnosticReportMeta) => row.id

function fmtTime(value?: string | null): string {
  if (!value) return '—'
  return String(value).replace('T', ' ').slice(0, 16)
}

function fmtPct(value: any): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '未测'
  const n = Number(value) * 100
  return `${Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)}%`
}

function templateLabel(type?: string | null): string {
  if (type === 'one_page') return '一页速诊'
  if (type === 'full') return '完整版'
  return type || '—'
}

function taskDigestText(task: DiagnosticTaskSummary): string {
  const d = (task.digest || {}) as Record<string, any>
  switch (task.taskType) {
    case 'seo_crawl':
      if (d.measured) return `SEO ${d.score} 分（${d.gradeLabel || d.grade}）· 待改进 ${d.issueCount ?? 0} 项 · 采集页面 ${d.sampledPages ?? 0} 个`
      if (d.posture) return String(d.posture)
      return task.errorMessage || '暂无可展示结果'
    case 'brand_extract':
      return [d.brandName, d.description].filter(Boolean).join(' · ') || task.errorMessage || '暂无品牌信息'
    case 'question_gen':
      return `共 ${d.count ?? 0} 个买家问题${d.generated ? '（自动生成）' : '（人工维护）'}`
    case 'geo_probe':
      if (d.measured) {
        return `${d.gradeLabel || d.grade} · 提及率 ${fmtPct(d.mentionRate)} · 推荐率 ${fmtPct(d.recommendRate)} · 调用成功 ${d.successCalls ?? 0}/${d.totalCalls ?? 0}`
      }
      return task.errorMessage || d.failedNote || '暂无探测结果'
    default:
      return ''
  }
}

// ------------------------------------------------------------------ 编辑项目资料

const editOpen = ref(false)
const editSaving = ref(false)
const editForm = reactive({
  name: '',
  brandName: '',
  websiteUrl: '',
  industry: '',
  region: '',
  targetMarket: '',
  sourceLocale: 'zh-CN',
  keywordsText: '',
  contactInfo: '',
  internalNote: ''
})

function splitList(text: string): string[] {
  return text
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function openEdit() {
  const p = project.value
  if (!p) return
  editForm.name = p.name || ''
  editForm.brandName = p.brandName || ''
  editForm.websiteUrl = p.websiteUrl || ''
  editForm.industry = p.industry || ''
  editForm.region = p.region || ''
  editForm.targetMarket = p.targetMarket || ''
  editForm.sourceLocale = p.sourceLocale || 'zh-CN'
  editForm.keywordsText = (p.keywords || []).join(', ')
  editForm.contactInfo = p.contactInfo || ''
  editForm.internalNote = p.internalNote || ''
  editOpen.value = true
}

async function submitEdit() {
  if (!editForm.brandName.trim()) {
    message.warning('请填写公司/品牌名称')
    return
  }
  editSaving.value = true
  try {
    const websiteChanged = (editForm.websiteUrl || '').trim() !== (project.value?.websiteUrl || '')
    const res = await diagnosticApi.updateProject(projectId.value, {
      name: editForm.name.trim() || undefined,
      brandName: editForm.brandName.trim(),
      websiteUrl: editForm.websiteUrl.trim(),
      industry: editForm.industry.trim(),
      region: editForm.region.trim(),
      targetMarket: editForm.targetMarket.trim(),
      sourceLocale: editForm.sourceLocale,
      keywords: splitList(editForm.keywordsText),
      contactInfo: editForm.contactInfo.trim(),
      internalNote: editForm.internalNote.trim()
    })
    detail.value = res
    if (!geoDirty.value) applyGeoFromProject(res)
    editOpen.value = false
    message.success(websiteChanged ? '已保存；官网已更新，请重新采集官网' : '项目资料已保存')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    editSaving.value = false
  }
}

async function updateLeadStatus(value: string) {
  try {
    const res = await diagnosticApi.updateProject(projectId.value, { leadStatus: value })
    detail.value = res
    message.success('跟进状态已更新')
  } catch (e) {
    message.error(describeHttpError(e))
    load(true)
  }
}

function confirmArchive() {
  if (!project.value) return
  Modal.confirm({
    title: `归档项目「${project.value.name}」？`,
    content: '归档后将停用所有已发出的分享链接，且不能再采集或生成报告；历史数据保留。',
    okText: '归档',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        detail.value = await diagnosticApi.archiveProject(projectId.value)
        message.success('已归档')
      } catch (e) {
        message.error(describeHttpError(e))
      }
    }
  })
}

// ------------------------------------------------------------------ 采集

async function collectSeo() {
  if (busy.value) return
  Modal.confirm({
    title: '重新采集官网？',
    content: '将重新抓取官网公开页面并更新 SEO 体检与品牌档案；已有问题集不会被覆盖（只会补充空项）。',
    okText: '开始采集',
    cancelText: '取消',
    async onOk() {
      busy.value = 'seo'
      try {
        await diagnosticApi.collect(projectId.value, { taskType: 'seo_crawl' })
        message.success('已开始官网采集')
        await load(true)
        schedulePoll()
      } catch (e) {
        message.error(describeHttpError(e))
      } finally {
        busy.value = null
      }
    }
  })
}

// ------------------------------------------------------------------ GEO 配置与预估

const geoQuestions = ref<string[]>([])
const geoCompetitors = ref<string[]>([])
const geoPlatformIds = ref<number[]>([])
const geoDirty = ref(false)
const estimating = ref(false)
const estimate = ref<DiagnosticGeoEstimate | null>(null)

const platformCheckboxOptions = computed(() =>
  platformOptions.value.map((item) => ({
    value: item.platformId,
    label: `${item.platformName} · ${item.modelName}（${item.provider}）`
  }))
)

function applyGeoFromProject(data: DiagnosticProjectDetail) {
  geoQuestions.value = [...(data.project.questions || [])]
  geoCompetitors.value = [...(data.project.competitors || [])]
  geoPlatformIds.value = [...(data.project.platformIds || [])]
  geoDirty.value = false
}

function markGeoDirty() {
  geoDirty.value = true
  estimate.value = null
}

function addQuestion() {
  if (geoQuestions.value.length >= 10) {
    message.warning('最多 10 个问题（建议 5–8 个）')
    return
  }
  geoQuestions.value.push('')
  markGeoDirty()
}

function removeQuestion(index: number) {
  geoQuestions.value.splice(index, 1)
  markGeoDirty()
}

function addCompetitor() {
  if (geoCompetitors.value.length >= 3) {
    message.warning('竞品最多填写 3 个')
    return
  }
  geoCompetitors.value.push('')
  markGeoDirty()
}

function removeCompetitor(index: number) {
  geoCompetitors.value.splice(index, 1)
  markGeoDirty()
}

function cleanQuestions(): string[] {
  return geoQuestions.value.map((q) => q.trim()).filter(Boolean)
}

function cleanCompetitors(): string[] {
  return geoCompetitors.value.map((c) => c.trim()).filter(Boolean)
}

async function saveGeoConfig(silent = false): Promise<boolean> {
  if (cleanCompetitors().length > 3) {
    message.warning('竞品最多填写 3 个')
    return false
  }
  try {
    const res = await diagnosticApi.updateProject(projectId.value, {
      questions: cleanQuestions(),
      competitors: cleanCompetitors(),
      platformIds: geoPlatformIds.value
    })
    detail.value = res
    applyGeoFromProject(res)
    if (!silent) message.success('GEO 配置已保存')
    return true
  } catch (e) {
    message.error(describeHttpError(e))
    return false
  }
}

async function refreshEstimate(saveFirst: boolean) {
  if (estimating.value) return
  if (running.value) {
    message.warning('已有任务在运行，请等待完成后再预估')
    return
  }
  estimating.value = true
  try {
    if (saveFirst || geoDirty.value) {
      const ok = await saveGeoConfig(true)
      if (!ok) return
    }
    estimate.value = await diagnosticApi.geoEstimate(projectId.value)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    estimating.value = false
  }
}

function confirmGeo() {
  if (!estimate.value || !estimate.value.readyToRun || busy.value) return
  const est = estimate.value
  Modal.confirm({
    title: '确认执行 GEO 可见度探测？',
    width: 520,
    content: `将调用 ${est.platformCount} 个平台 × ${est.questionCount} 个问题 = ${est.calls} 次模型问答，预计消耗约 ${est.estimatedTokens} tokens（来自「${est.quota.poolLabel}」额度池${est.quota.unlimited ? '，不限额' : `，当前剩余 ${est.quota.remaining ?? '—'}`}）。确认后立即开始并计费。`,
    okText: '确认执行',
    cancelText: '再想想',
    async onOk() {
      busy.value = 'geo'
      try {
        await diagnosticApi.collect(projectId.value, {
          taskType: 'geo_probe',
          confirmed: true,
          estimatedTokens: est.estimatedTokens
        })
        estimate.value = null
        message.success(`已确认并开始 GEO 探测（${est.calls} 次调用）`)
        await load(true)
        schedulePoll()
      } catch (e) {
        message.error(describeHttpError(e))
        // 预估变化或配额不足：刷新一次预估让用户看到最新数字
        try {
          estimate.value = await diagnosticApi.geoEstimate(projectId.value)
        } catch (ignored) {
          // 保留原错误提示即可
        }
      } finally {
        busy.value = null
      }
    }
  })
}

// ------------------------------------------------------------------ 报告工作台

const templateType = ref<'one_page' | 'full'>('one_page')
const generating = ref(false)
const reportData = ref<DiagnosticReportViewResult | null>(null)
const reportLoading = ref(false)
const savingReport = ref(false)
const exporting = ref(false)

/** 工作台是 a-card 组件，ref 拿到的是组件实例没有 scrollIntoView；直接按工作台根类名滚动 */
function scrollToWorkbench() {
  document.querySelector('.ws-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const sectionLabels: Array<{ key: string; label: string }> = [
  { key: 'seo', label: '官网 SEO 诊断' },
  { key: 'geo', label: 'GEO / AI 可见度' },
  { key: 'competitors', label: '竞品对比' },
  { key: 'actionPlan', label: '行动计划' },
  { key: 'methodology', label: '方法论与声明' },
  { key: 'evidence', label: '证据与规则明细' }
]

const editor = reactive({
  headline: '',
  verdict: '',
  findingsText: '',
  opportunitiesText: '',
  actionsText: '',
  annotations: [] as Array<{ section: string; text: string }>,
  internalNote: '',
  sectionVisibility: {} as Record<string, boolean>,
  templateType: 'one_page',
  status: 'draft'
})

function initEditor(data: DiagnosticReportViewResult) {
  const view = data.view || {}
  const summary = view.summary || {}
  const editable = data.editable || {}
  editor.headline = String(summary.headline || '')
  editor.verdict = String(summary.verdict || '')
  editor.findingsText = (Array.isArray(summary.findings) ? summary.findings : []).join('\n')
  editor.opportunitiesText = (Array.isArray(summary.opportunities) ? summary.opportunities : []).join('\n')
  editor.actionsText = (Array.isArray(summary.actions) ? summary.actions : []).join('\n')
  editor.annotations = Array.isArray(editable.annotations)
    ? editable.annotations.map((item: any) => ({ section: String(item.section || 'summary'), text: String(item.text || '') }))
    : []
  editor.internalNote = String(editable.internalNote || '')
  const visibility: Record<string, boolean> = {}
  const viewSections = view.sections || {}
  for (const item of sectionLabels) {
    visibility[item.key] = viewSections[item.key] !== false
  }
  editor.sectionVisibility = visibility
  editor.templateType = String(view.templateType || data.report?.templateType || 'one_page')
  editor.status = String(data.report?.status || 'draft')
}

const currentReportId = computed(() => reportData.value?.report?.id ?? null)

function splitLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function addAnnotation() {
  editor.annotations.push({ section: 'summary', text: '' })
}

function removeAnnotation(index: number) {
  editor.annotations.splice(index, 1)
}

function buildReportPayload(status: string) {
  return {
    templateType: editor.templateType,
    status,
    headline: editor.headline,
    verdict: editor.verdict,
    findings: splitLines(editor.findingsText),
    opportunities: splitLines(editor.opportunitiesText),
    actions: splitLines(editor.actionsText),
    annotations: editor.annotations
      .filter((item) => item.text.trim())
      .map((item) => ({ section: item.section, text: item.text.trim() })),
    sectionVisibility: { ...editor.sectionVisibility },
    internalNote: editor.internalNote
  }
}

async function generateReport() {
  generating.value = true
  try {
    const res = await diagnosticApi.generateReport(projectId.value, templateType.value)
    reportData.value = res
    initEditor(res)
    await loadShares(res.report.id)
    message.success(`已生成 V${res.report.version} 报告（${templateLabel(res.report.templateType)}）`)
    await load(true)
    await nextTick()
    scrollToWorkbench()
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    generating.value = false
  }
}

async function openReport(reportId: number) {
  reportLoading.value = true
  try {
    const res = await diagnosticApi.report(reportId)
    reportData.value = res
    initEditor(res)
    await loadShares(reportId)
    await nextTick()
    scrollToWorkbench()
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    reportLoading.value = false
  }
}

async function saveReport(publish: boolean) {
  const id = currentReportId.value
  if (!id) return
  savingReport.value = true
  try {
    const nextStatus = publish ? 'published' : (editor.status === 'published' ? 'published' : 'draft')
    const res = await diagnosticApi.updateReport(id, buildReportPayload(nextStatus))
    reportData.value = res
    initEditor(res)
    message.success(publish ? '已发布当前版本，可创建分享链接给客户查看' : '编辑已保存')
    await load(true)
    await loadShares(id)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    savingReport.value = false
  }
}

async function exportPdf() {
  const id = currentReportId.value
  if (!id || exporting.value) return
  exporting.value = true
  try {
    const blob = await diagnosticApi.exportReportPdf(id)
    const errText = await blobErrorMessage(blob)
    if (errText) {
      message.error(errText)
      return
    }
    const brandName = reportData.value?.view?.brand?.name || '品牌'
    const version = reportData.value?.report?.version ?? 1
    saveBlobAsFile(blob, `${brandName}-SEO与GEO诊断报告-V${version}.pdf`)
    message.success('PDF 已导出')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    exporting.value = false
  }
}

// ------------------------------------------------------------------ 分享链接

const shares = ref<DiagnosticShareRow[]>([])
const sharesLoading = ref(false)
const shareOpen = ref(false)
const shareCreating = ref(false)
const shareForm = reactive({ expiresInDays: 7, label: '' })
const createdShare = ref<{ url: string; qr: string; expiresAt?: string; label?: string } | null>(null)

async function loadShares(reportId: number) {
  if (!reportId) {
    shares.value = []
    return
  }
  sharesLoading.value = true
  try {
    shares.value = await diagnosticApi.shares(reportId)
  } catch (e) {
    shares.value = []
  } finally {
    sharesLoading.value = false
  }
}

function openShareModal() {
  const report = reportData.value?.report
  if (!report) return
  if (report.status !== 'published') {
    message.warning('请先发布当前版本，再创建分享链接')
    return
  }
  shareForm.expiresInDays = 7
  shareForm.label = ''
  createdShare.value = null
  shareOpen.value = true
  loadShares(report.id)
}

async function submitShare() {
  const id = currentReportId.value
  if (!id) return
  shareCreating.value = true
  try {
    const res = await diagnosticApi.createShare(id, {
      expiresInDays: shareForm.expiresInDays,
      label: shareForm.label.trim() || undefined
    })
    const url = diagnosticShareUrl(res.urlPath || (res.token ? `/diagnostic-report/${res.token}` : ''), window.location.origin)
    let qr = ''
    try {
      qr = await QRCode.toDataURL(url, { width: 200, margin: 1 })
    } catch (e) {
      qr = ''
    }
    createdShare.value = { url, qr, expiresAt: res.expiresAt || undefined, label: res.label || undefined }
    message.success('分享链接已创建')
    await loadShares(id)
    load(true)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    shareCreating.value = false
  }
}

async function copyShareUrl() {
  if (!createdShare.value) return
  try {
    await navigator.clipboard.writeText(createdShare.value.url)
    message.success('链接已复制')
  } catch (e) {
    message.warning('当前浏览器不支持自动复制，请手动选择复制')
  }
}

function revokeShare(share: DiagnosticShareRow) {
  Modal.confirm({
    title: '撤销该分享链接？',
    content: '撤销后客户打开链接会看到「分享链接已停用」，且无法恢复；如需继续分享请重新创建。',
    okText: '撤销',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await diagnosticApi.revokeShare(share.id)
        message.success('已撤销')
        const id = currentReportId.value
        if (id) await loadShares(id)
      } catch (e) {
        message.error(describeHttpError(e))
      }
    }
  })
}

function isPublished(): boolean {
  return reportData.value?.report?.status === 'published'
}

onMounted(() => load())
onUnmounted(stopPoll)
</script>

<template>
  <div class="ws-page">
    <div v-if="loading && !detail" class="ws-loading">
      <a-spin :spinning="true" tip="正在加载诊断项目…"><div class="ws-loading-box"></div></a-spin>
    </div>

    <div v-else-if="error && !detail" class="ws-error">
      <h2>项目无法打开</h2>
      <p>{{ error }}</p>
      <a-space>
        <a-button @click="load()">重试</a-button>
        <a-button type="primary" ghost @click="router.push('/workspace/diagnosis')">返回项目列表</a-button>
      </a-space>
    </div>

    <template v-else-if="detail && project">
      <!-- 顶部项目信息 -->
      <header class="ws-head">
        <div class="ws-head-left">
          <a class="ws-back" @click="router.push('/workspace/diagnosis')">← 诊断项目</a>
          <div class="ws-title-row">
            <h1>{{ project.name }}</h1>
            <a-tag :color="projectStatusColor[project.status] || 'default'">{{ project.statusLabel }}</a-tag>
            <a-tag v-if="project.status === 'archived'" color="default">只读</a-tag>
          </div>
          <p class="ws-sub">
            {{ project.brandName }}
            <template v-if="project.websiteUrl"> · <span class="ws-link-text">{{ project.websiteUrl }}</span></template>
            <template v-if="project.industry"> · {{ project.industry }}</template>
            <template v-if="project.region"> · {{ project.region }}</template>
            <template v-if="detail.site?.name"> · 站点：{{ detail.site.name }}</template>
          </p>
        </div>
        <div class="ws-head-right">
          <span class="ws-lead-label">跟进</span>
          <a-select
            :value="project.leadStatus || '未发送'"
            :options="leadOptions.map((item) => ({ value: item, label: item }))"
            size="small"
            style="width: 108px"
            :disabled="project.status === 'archived'"
            @change="updateLeadStatus"
          />
          <a-button size="small" :disabled="project.status === 'archived'" @click="openEdit">编辑资料</a-button>
          <a-button v-if="project.status !== 'archived'" size="small" danger @click="confirmArchive">归档</a-button>
        </div>
      </header>

      <a-alert
        v-if="project.websitePending"
        type="warning"
        show-icon
        message="官网待确认"
        description="该项目还没有官网地址，SEO 与 GEO 都会显示「未测」。补全官网后即可采集官网 SEO 并执行 GEO 探测。"
        class="ws-alert"
      >
        <template #action>
          <a-button size="small" type="primary" @click="openEdit">补全官网</a-button>
        </template>
      </a-alert>

      <!-- 采集进度 -->
      <a-card class="ws-card">
        <template #title>
          <div class="ws-card-title">
            <span>采集进度</span>
            <a-spin v-if="running" size="small" />
            <span v-if="running" class="ws-running-hint">任务运行中，自动刷新…</span>
          </div>
        </template>
        <template #extra>
          <a-button size="small" :loading="busy === 'seo'" :disabled="running || project.status === 'archived'" @click="collectSeo">
            重新采集官网
          </a-button>
        </template>
        <div class="task-list">
          <div v-for="task in tasks" :key="task.taskType" class="task-item">
            <div class="task-head">
              <span class="task-label">{{ task.label }}</span>
              <a-tag :color="taskStatusColor[task.status] || 'default'">{{ task.statusLabel }}</a-tag>
              <span v-if="task.finishedAt" class="task-time">{{ fmtTime(task.finishedAt) }}</span>
            </div>
            <p class="task-digest">{{ taskDigestText(task) }}</p>
            <p v-if="task.status === 'failed' && task.errorMessage" class="task-error">{{ task.errorMessage }}</p>
          </div>
        </div>
      </a-card>

      <!-- GEO 可见度探测 -->
      <a-card class="ws-card">
        <template #title>
          <div class="ws-card-title">
            <span>GEO / AI 平台可见度探测</span>
            <a-tag color="blue">先预估 · 确认后执行</a-tag>
          </div>
        </template>
        <p class="ws-desc">
          用买家真实会问的问题去问 AI 平台，统计品牌是否被提及、被推荐、竞品表现与引用来源。
          一次回答同时判定本品牌与全部竞品，调用量 = 平台数 × 问题数。
        </p>

        <div class="geo-block">
          <div class="geo-block-head">
            <strong>买家问题集</strong>
            <a-button size="small" :disabled="project.status === 'archived'" @click="addQuestion">添加问题</a-button>
          </div>
          <p v-if="!geoQuestions.length" class="ws-empty">暂无问题；保存后查看预估时会按品牌/行业/地区自动生成建议问题。</p>
          <div v-for="(q, index) in geoQuestions" :key="`q-${index}`" class="geo-row">
            <span class="geo-index">{{ index + 1 }}</span>
            <a-input
              v-model:value="geoQuestions[index]"
              placeholder="例如：深圳有哪些靠谱的工业机器人集成公司？"
              :disabled="project.status === 'archived'"
              @input="markGeoDirty"
            />
            <a-button type="text" danger :disabled="project.status === 'archived'" @click="removeQuestion(index)">移除</a-button>
          </div>
        </div>

        <div class="geo-block">
          <div class="geo-block-head">
            <strong>竞品对比（最多 3 个，选填）</strong>
            <a-button size="small" :disabled="project.status === 'archived' || geoCompetitors.length >= 3" @click="addCompetitor">
              添加竞品
            </a-button>
          </div>
          <p v-if="!geoCompetitors.length" class="ws-empty">不填竞品也能探测；填了会同步统计竞品被提及情况与声量份额。</p>
          <div v-for="(c, index) in geoCompetitors" :key="`c-${index}`" class="geo-row">
            <span class="geo-index">{{ index + 1 }}</span>
            <a-input
              v-model:value="geoCompetitors[index]"
              placeholder="竞品品牌或公司名"
              :disabled="project.status === 'archived'"
              @input="markGeoDirty"
            />
            <a-button type="text" danger :disabled="project.status === 'archived'" @click="removeCompetitor(index)">移除</a-button>
          </div>
        </div>

        <div class="geo-block">
          <div class="geo-block-head">
            <strong>探测平台</strong>
          </div>
          <p v-if="!platformOptions.length" class="ws-empty">当前租户还没有可用的对话模型，请联系管理员配置 AI 模型。</p>
          <template v-else>
            <a-checkbox-group v-model:value="geoPlatformIds" :options="platformCheckboxOptions" @change="markGeoDirty" />
            <p class="ws-hint">不勾选则默认使用全部可用平台；勾选后只探测勾选的平台。</p>
          </template>
        </div>

        <div class="geo-actions">
          <a-button :disabled="project.status === 'archived'" @click="saveGeoConfig()">仅保存配置</a-button>
          <a-button type="primary" :loading="estimating" :disabled="running || project.status === 'archived'" @click="refreshEstimate(true)">
            保存并查看预估
          </a-button>
        </div>

        <div v-if="estimate" class="estimate-box">
          <div class="estimate-grid">
            <div class="estimate-item">
              <span>平台</span>
              <strong>{{ estimate.platformCount }} 个</strong>
            </div>
            <div class="estimate-item">
              <span>买家问题</span>
              <strong>{{ estimate.questionCount }} 个</strong>
            </div>
            <div class="estimate-item">
              <span>模型调用</span>
              <strong>{{ estimate.calls }} 次</strong>
            </div>
            <div class="estimate-item">
              <span>预计消耗</span>
              <strong>≈ {{ estimate.estimatedTokens }} tokens</strong>
            </div>
            <div class="estimate-item">
              <span>额度池</span>
              <strong>{{ estimate.quota.poolLabel }}</strong>
              <em v-if="!estimate.quota.unlimited">剩余 {{ estimate.quota.remaining ?? '—' }}</em>
              <em v-else>不限额</em>
            </div>
          </div>
          <p class="ws-hint">{{ estimate.note }}</p>
          <p v-if="estimate.blockers?.length" class="estimate-blockers">
            暂不可执行：{{ estimate.blockers.join('；') }}
          </p>
          <div class="estimate-foot">
            <a-button
              type="primary"
              danger
              :disabled="!estimate.readyToRun || running || project.status === 'archived'"
              :loading="busy === 'geo'"
              @click="confirmGeo"
            >
              确认执行探测（{{ estimate.calls }} 次调用）
            </a-button>
            <span v-if="project.websitePending" class="estimate-note">官网待确认：请先补全官网地址</span>
          </div>
        </div>
      </a-card>

      <!-- 报告 -->
      <a-card class="ws-card">
        <template #title>
          <div class="ws-card-title"><span>诊断报告</span></div>
        </template>
        <div class="report-gen-bar">
          <span class="ws-lead-label">模板</span>
          <a-select
            v-model:value="templateType"
            :options="[
              { value: 'one_page', label: '一页速诊（适合初次接触/微信发送）' },
              { value: 'full', label: '完整版（含证据、方法论与行动计划）' }
            ]"
            style="width: 320px"
          />
          <a-button type="primary" :loading="generating" :disabled="project.websitePending || project.status === 'archived'" @click="generateReport">
            生成新版本报告
          </a-button>
          <span class="ws-hint">每次生成都是一个新版本；历史版本保留快照。</span>
        </div>

        <p v-if="!reports.length" class="ws-empty">还没有报告。采集完成后选模板生成一页速诊或完整版。</p>
        <a-table
          v-else
          :row-key="reportRowKey"
          :columns="[
            { title: '版本', key: 'version', width: 80 },
            { title: '模板', key: 'template', width: 120 },
            { title: '状态', key: 'status', width: 110 },
            { title: '生成时间', key: 'generatedAt', width: 170 },
            { title: '操作', key: 'actions', width: 200 }
          ]"
          :data-source="reports"
          :pagination="false"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'version'">
              <strong>V{{ record.version }}</strong>
              <a-tag v-if="currentReportId === record.id" color="blue" style="margin-left: 6px">编辑中</a-tag>
            </template>
            <template v-else-if="column.key === 'template'">{{ templateLabel(record.templateType) }}</template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="record.status === 'published' ? 'green' : 'default'">
                {{ record.status === 'published' ? '已发布' : (record.status === 'archived' ? '已归档' : '草稿') }}
              </a-tag>
            </template>
            <template v-else-if="column.key === 'generatedAt'">{{ fmtTime(record.generatedAt) }}</template>
            <template v-else-if="column.key === 'actions'">
              <a-space size="small">
                <a-button size="small" type="link" style="padding: 0" :loading="reportLoading" @click="openReport(record.id)">
                  {{ record.status === 'published' ? '查看/管理' : '编辑预览' }}
                </a-button>
              </a-space>
            </template>
          </template>
        </a-table>
      </a-card>

      <!-- 报告工作台 -->
      <a-card v-if="reportData" class="ws-card ws-workbench">
        <template #title>
          <div class="ws-card-title">
            <span>报告工作台 · V{{ reportData.report.version }}（{{ templateLabel(reportData.view.templateType) }}）</span>
            <a-tag :color="isPublished() ? 'green' : 'default'">{{ isPublished() ? '已发布' : '草稿' }}</a-tag>
          </div>
        </template>
        <template #extra>
          <a-space wrap>
            <a-button size="small" :loading="exporting" @click="exportPdf">导出 PDF</a-button>
            <a-button size="small" :loading="savingReport" @click="saveReport(false)">保存编辑</a-button>
            <a-button size="small" type="primary" :loading="savingReport" @click="saveReport(true)">
              {{ isPublished() ? '保存并更新已发布版本' : '保存并发布' }}
            </a-button>
            <a-button size="small" type="primary" ghost @click="openShareModal">分享给客户</a-button>
          </a-space>
        </template>

        <div class="wb-grid">
          <!-- 左侧编辑区 -->
          <div class="wb-editor">
            <div class="wb-block">
              <h4>模板与状态</h4>
              <a-radio-group v-model:value="editor.templateType" button-style="solid" size="small">
                <a-radio-button value="one_page">一页速诊</a-radio-button>
                <a-radio-button value="full">完整版</a-radio-button>
              </a-radio-group>
              <p class="ws-hint">模板只影响 PDF 排版与完整版展示；切换后保存再生效。</p>
            </div>

            <div class="wb-block">
              <h4>章节显示（对外可见）</h4>
              <div class="section-toggles">
                <label v-for="item in sectionLabels" :key="item.key" class="section-toggle">
                  <a-checkbox v-model:checked="editor.sectionVisibility[item.key]">{{ item.label }}</a-checkbox>
                </label>
              </div>
            </div>

            <div class="wb-block">
              <h4>结论与摘要（外发可见）</h4>
              <a-form layout="vertical" size="small">
                <a-form-item label="结论标题">
                  <a-input v-model:value="editor.headline" :maxlength="120" />
                </a-form-item>
                <a-form-item label="总体判断">
                  <a-textarea v-model:value="editor.verdict" :rows="2" :maxlength="400" />
                </a-form-item>
                <a-form-item label="核心发现（每行一条）">
                  <a-textarea v-model:value="editor.findingsText" :rows="3" />
                </a-form-item>
                <a-form-item label="优先机会（每行一条）">
                  <a-textarea v-model:value="editor.opportunitiesText" :rows="3" />
                </a-form-item>
                <a-form-item label="建议先做的事（每行一条）">
                  <a-textarea v-model:value="editor.actionsText" :rows="3" />
                </a-form-item>
              </a-form>
            </div>

            <div class="wb-block">
              <div class="wb-block-head">
                <h4>内部批注（仅内部可见）</h4>
                <a-button size="small" type="link" @click="addAnnotation">添加批注</a-button>
              </div>
              <p v-if="!editor.annotations.length" class="ws-empty">批注只在工作台与内部记录里出现，绝不会出现在分享页与 PDF。</p>
              <div v-for="(note, index) in editor.annotations" :key="`note-${index}`" class="annotation-row">
                <a-select v-model:value="note.section" size="small" style="width: 110px">
                  <a-select-option v-for="item in sectionLabels" :key="item.key" :value="item.key">{{ item.label }}</a-select-option>
                  <a-select-option value="summary">综合结论</a-select-option>
                </a-select>
                <a-input v-model:value="note.text" size="small" placeholder="内部批注内容" style="flex: 1" />
                <a-button size="small" type="text" danger @click="removeAnnotation(index)">删除</a-button>
              </div>
              <a-form layout="vertical" size="small" style="margin-top: 10px">
                <a-form-item label="项目内部备注（仅内部可见，不进入报告）">
                  <a-textarea v-model:value="editor.internalNote" :rows="2" placeholder="如：客户预算、谈判要点" />
                </a-form-item>
              </a-form>
            </div>

            <!-- 分享链接管理 -->
            <div class="wb-block">
              <div class="wb-block-head">
                <h4>分享链接</h4>
                <a-button size="small" type="primary" ghost @click="openShareModal">新建分享链接</a-button>
              </div>
              <p v-if="!isPublished()" class="ws-empty">当前版本未发布，发布后才能生成对外分享链接。</p>
              <p v-else-if="!shares.length" class="ws-empty">还没有分享链接。创建后客户无需登录即可查看，内部备注与批注不会出现。</p>
              <a-spin :spinning="sharesLoading">
                <div v-for="share in shares" :key="share.id" class="share-row">
                  <div class="share-main">
                    <div class="share-top">
                      <strong>{{ share.label || '分享链接 #' + share.id }}</strong>
                      <a-tag :color="shareStatusMeta[share.status || 'active']?.color || 'default'">
                        {{ shareStatusMeta[share.status || 'active']?.label || share.status }}
                      </a-tag>
                    </div>
                    <div class="share-meta">
                      创建 {{ fmtTime(share.createdAt) }} · 到期 {{ fmtTime(share.expiresAt) }} · 查看 {{ share.viewCount }} 次 · 下载 {{ share.downloadCount }} 次
                      <template v-if="share.lastViewedAt"> · 最近查看 {{ fmtTime(share.lastViewedAt) }}</template>
                    </div>
                    <div v-if="share.createdByName" class="share-meta">创建人：{{ share.createdByName }}</div>
                  </div>
                  <a-button v-if="share.status === 'active'" size="small" danger @click="revokeShare(share)">撤销</a-button>
                </div>
              </a-spin>
              <p class="ws-hint">出于安全考虑，链接令牌只在创建成功时展示一次；忘记链接可新建后再撤销旧的。</p>
            </div>
          </div>

          <!-- 右侧预览 -->
          <div class="wb-preview">
            <div class="wb-preview-head">
              <span>对外预览（已保存版本，内部批注不会显示）</span>
              <a-button size="small" type="link" @click="openReport(reportData.report.id)">刷新预览</a-button>
            </div>
            <div class="wb-preview-scroll">
              <DiagnosticReportBody :view="reportData.view" />
            </div>
          </div>
        </div>
      </a-card>

      <!-- 编辑资料弹窗 -->
      <a-modal
        v-model:open="editOpen"
        title="编辑项目资料"
        :width="620"
        :confirm-loading="editSaving"
        ok-text="保存"
        cancel-text="取消"
        @ok="submitEdit"
      >
        <a-form layout="vertical">
          <div class="form-grid">
            <a-form-item label="项目名称">
              <a-input v-model:value="editForm.name" :maxlength="120" />
            </a-form-item>
            <a-form-item label="公司 / 品牌名称" required>
              <a-input v-model:value="editForm.brandName" :maxlength="120" />
            </a-form-item>
            <a-form-item label="官网地址（改官网需重新采集）">
              <a-input v-model:value="editForm.websiteUrl" placeholder="如：example.com" />
            </a-form-item>
            <a-form-item label="行业">
              <a-input v-model:value="editForm.industry" :maxlength="80" />
            </a-form-item>
            <a-form-item label="地区 / 服务半径">
              <a-input v-model:value="editForm.region" :maxlength="80" />
            </a-form-item>
            <a-form-item label="目标市场">
              <a-input v-model:value="editForm.targetMarket" :maxlength="80" />
            </a-form-item>
          </div>
          <a-form-item label="核心关键词（逗号或换行分隔）">
            <a-input v-model:value="editForm.keywordsText" />
          </a-form-item>
          <a-form-item label="客户联系方式">
            <a-input v-model:value="editForm.contactInfo" :maxlength="200" />
          </a-form-item>
          <a-form-item label="内部备注（仅内部可见）">
            <a-textarea v-model:value="editForm.internalNote" :rows="2" :maxlength="500" />
          </a-form-item>
        </a-form>
      </a-modal>

      <!-- 分享创建弹窗 -->
      <a-modal v-model:open="shareOpen" title="分享报告给客户" :width="520" :footer="null">
        <template v-if="!createdShare">
          <p class="ws-desc">
            客户通过链接无需登录即可查看已发布版本并下载 PDF；可设置有效期，随时可撤销。
            分享内容不包含内部备注与批注。
          </p>
          <a-form layout="vertical">
            <a-form-item label="链接有效期">
              <a-select
                v-model:value="shareForm.expiresInDays"
                :options="[
                  { value: 3, label: '3 天' },
                  { value: 7, label: '7 天（默认）' },
                  { value: 14, label: '14 天' },
                  { value: 30, label: '30 天' },
                  { value: 90, label: '90 天' }
                ]"
              />
            </a-form-item>
            <a-form-item label="备注标签（选填，内部识别用）">
              <a-input v-model:value="shareForm.label" placeholder="如：给张总 / 初次沟通" :maxlength="60" />
            </a-form-item>
          </a-form>
          <div class="modal-foot">
            <a-button @click="shareOpen = false">取消</a-button>
            <a-button type="primary" :loading="shareCreating" @click="submitShare">创建分享链接</a-button>
          </div>
        </template>
        <template v-else>
          <a-alert type="success" show-icon message="分享链接已创建" :description="createdShare.expiresAt ? `有效期至 ${fmtTime(createdShare.expiresAt)}；过期或撤销后链接立即失效。` : '链接已在服务端登记。'" />
          <div class="share-created">
            <a-input :value="createdShare.url" readonly />
            <a-button type="primary" @click="copyShareUrl">复制链接</a-button>
          </div>
          <div v-if="createdShare.qr" class="share-qr">
            <img :src="createdShare.qr" alt="分享二维码" />
            <span>扫码在手机上打开报告</span>
          </div>
          <p class="ws-hint">令牌只在此刻展示一次，请立即复制或让客户扫码；关闭后可继续管理该链接的有效期状态。</p>
          <div class="modal-foot">
            <a-button @click="createdShare = null">再创建一个</a-button>
            <a-button type="primary" @click="shareOpen = false">完成</a-button>
          </div>
        </template>
      </a-modal>
    </template>
  </div>
</template>

<style scoped lang="less">
.ws-page {
  padding: 18px 24px 36px;
  max-width: 1480px;
}

.ws-loading {
  padding: 60px 0;
  text-align: center;
}

.ws-loading-box {
  height: 220px;
}

.ws-error {
  max-width: 520px;
  margin: 60px auto;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 32px 28px;
  text-align: center;

  h2 {
    font-size: 18px;
    margin-bottom: 8px;
    color: #0f172a;
  }

  p {
    color: #64748b;
    font-size: 13px;
    line-height: 1.8;
    margin-bottom: 16px;
  }
}

.ws-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.ws-back {
  display: inline-block;
  font-size: 12.5px;
  color: #1d4ed8;
  cursor: pointer;
  margin-bottom: 4px;
}

.ws-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  h1 {
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
    margin: 0;
  }
}

.ws-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.7;
}

.ws-link-text {
  color: #334155;
  word-break: break-all;
}

.ws-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ws-lead-label {
  font-size: 12.5px;
  color: #64748b;
}

.ws-alert {
  margin-bottom: 14px;
}

.ws-card {
  margin-bottom: 16px;
  border-radius: 10px;
}

.ws-card-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-weight: 600;
}

.ws-running-hint {
  font-size: 12px;
  color: #1d4ed8;
  font-weight: 400;
}

.ws-desc {
  font-size: 13px;
  color: #475569;
  line-height: 1.8;
  margin: 0 0 12px;
}

.ws-empty {
  font-size: 12.5px;
  color: #94a3b8;
  margin: 4px 0 8px;
  line-height: 1.7;
}

.ws-hint {
  font-size: 12px;
  color: #64748b;
  margin: 4px 0 0;
  line-height: 1.7;
}

.task-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.task-item {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 10px 12px;
  background: #fafafa;
}

.task-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-label {
  font-weight: 600;
  color: #0f172a;
  font-size: 13px;
}

.task-time {
  font-size: 11.5px;
  color: #94a3b8;
  margin-left: auto;
}

.task-digest {
  font-size: 12.5px;
  color: #475569;
  margin: 6px 0 0;
  line-height: 1.7;
  word-break: break-word;
}

.task-error {
  font-size: 12px;
  color: #b91c1c;
  margin: 4px 0 0;
  line-height: 1.6;
}

.geo-block {
  border-top: 1px dashed #e5e7eb;
  padding-top: 12px;
  margin-top: 12px;

  &:first-of-type {
    border-top: none;
    padding-top: 0;
    margin-top: 0;
  }
}

.geo-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;

  strong {
    font-size: 13px;
    color: #0f172a;
  }
}

.geo-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.geo-index {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 12px;
  line-height: 22px;
  text-align: center;
}

.geo-actions {
  display: flex;
  gap: 10px;
  margin-top: 14px;
  flex-wrap: wrap;
}

.estimate-box {
  margin-top: 14px;
  border: 1px solid #bfdbfe;
  background: #f8fbff;
  border-radius: 8px;
  padding: 12px 14px;
}

.estimate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
  margin-bottom: 8px;
}

.estimate-item {
  display: flex;
  flex-direction: column;
  gap: 2px;

  span {
    font-size: 12px;
    color: #64748b;
  }

  strong {
    font-size: 14px;
    color: #0f172a;
  }

  em {
    font-style: normal;
    font-size: 12px;
    color: #1d4ed8;
  }
}

.estimate-blockers {
  color: #b91c1c;
  font-size: 12.5px;
  margin: 6px 0 0;
  line-height: 1.7;
}

.estimate-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 10px;
}

.estimate-note {
  font-size: 12px;
  color: #b45309;
}

.report-gen-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.wb-grid {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.wb-editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.wb-block {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 12px;
  background: #fafafa;

  h4 {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
    margin: 0 0 8px;
  }
}

.wb-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  h4 {
    margin: 0;
  }
}

.section-toggles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 10px;
}

.section-toggle {
  font-size: 12.5px;
  color: #334155;
}

.annotation-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.share-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  background: #fff;
}

.share-main {
  min-width: 0;
}

.share-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.share-meta {
  font-size: 11.5px;
  color: #64748b;
  margin-top: 2px;
  line-height: 1.6;
}

.wb-preview {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #f1f5f9;
  overflow: hidden;
}

.wb-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
  font-size: 12.5px;
  color: #475569;
}

.wb-preview-scroll {
  padding: 16px;
  max-height: 82vh;
  overflow: auto;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}

.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.share-created {
  display: flex;
  gap: 8px;
  margin: 14px 0 8px;
}

.share-qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin: 10px 0 6px;

  img {
    width: 180px;
    height: 180px;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 6px;
    background: #fff;
  }

  span {
    font-size: 12px;
    color: #64748b;
  }
}

@media (max-width: 1150px) {
  .wb-grid {
    grid-template-columns: 1fr;
  }

  .wb-preview-scroll {
    max-height: none;
  }
}

@media (max-width: 760px) {
  .ws-page {
    padding: 14px 12px 28px;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .section-toggles {
    grid-template-columns: 1fr;
  }
}
</style>
