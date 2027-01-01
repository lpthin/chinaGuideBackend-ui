<script setup lang="ts">
/**
 * 售前诊断工作台：采集进度 → GEO 问题/竞品/平台配置与预估确认探测 → 生成报告 → 编辑/发布/导出/分享。
 *
 * 口径：官网留空就是「未测」，不显示 0 分；GEO 探测前必须先看到预估调用量与 token 消耗并确认，
 * 预估变化时会拒绝执行并提示重新查看。内部备注/批注只留在工作台，外发视图由后端剥离。
 */
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import QRCode from 'qrcode'
import { describeHttpError } from '../../api/http'
import {
  DIAGNOSTIC_FOLLOW_UP_STATUSES,
  DIAGNOSTIC_POLISH_FIELD_LABELS,
  DIAGNOSTIC_WHITE_LABEL_OPTIONS,
  blobErrorMessage,
  diagnosticApi,
  diagnosticShareUrl,
  followUpStatusMeta,
  resolveQuestionTemplate,
  saveBlobAsFile,
  whiteLabelOverrideValue,
  type DiagnosticCompareResult,
  type DiagnosticCompetitorSuggestion,
  type DiagnosticDigestResult,
  type DiagnosticFollowUpLog,
  type DiagnosticGeoEstimate,
  type DiagnosticPolishResult,
  type DiagnosticProjectDetail,
  type DiagnosticReportMeta,
  type DiagnosticReportViewResult,
  type DiagnosticShareRow,
  type DiagnosticTaskSummary,
  type DiagnosticTemplate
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
const followUps = computed<DiagnosticFollowUpLog[]>(() => detail.value?.followUps ?? [])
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
    if (firstLoad) {
      applyFollowUpFromProject(data)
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

// ------------------------------------------------------------------ 销售跟进与提醒（P1 F-17）

const followUpSaving = ref(false)
const followUpForm = reactive({
  followUpStatus: 'new',
  nextFollowUpAt: '' as string,
  note: ''
})

const followUpStageOptions = DIAGNOSTIC_FOLLOW_UP_STATUSES.map((item) => ({
  value: item.value,
  label: item.label
}))

function toFormDate(value?: string | null): string {
  if (!value) return ''
  return String(value).replace('T', ' ').slice(0, 19)
}

function applyFollowUpFromProject(data: DiagnosticProjectDetail) {
  const p = data.project
  followUpForm.followUpStatus = p.followUpStatus || 'new'
  followUpForm.nextFollowUpAt = toFormDate(p.nextFollowUpAt)
  followUpForm.note = ''
}

async function submitFollowUp() {
  if (followUpSaving.value) return
  const note = followUpForm.note.trim()
  const nextDate = (followUpForm.nextFollowUpAt || '').trim()
  const stageChanged = followUpForm.followUpStatus !== (project.value?.followUpStatus || 'new')
  const dateChanged = nextDate !== toFormDate(project.value?.nextFollowUpAt)
  if (!note && !stageChanged && !dateChanged) {
    message.warning('请填写跟进内容，或调整跟进阶段/下次提醒时间')
    return
  }
  followUpSaving.value = true
  try {
    const res = await diagnosticApi.recordFollowUp(projectId.value, {
      followUpStatus: followUpForm.followUpStatus,
      note: note || undefined,
      nextFollowUpAt: nextDate
    })
    detail.value = res
    applyFollowUpFromProject(res)
    message.success('跟进已记录')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    followUpSaving.value = false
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

// ------------------------------------------------------------------ 模板库（P1 F-14）

const questionTemplates = ref<DiagnosticTemplate[]>([])
const reportTemplates = ref<DiagnosticTemplate[]>([])

async function loadTemplates() {
  try {
    const [questionList, reportList] = await Promise.all([
      diagnosticApi.templates('question_set'),
      diagnosticApi.templates('report')
    ])
    questionTemplates.value = questionList || []
    reportTemplates.value = reportList || []
  } catch (e) {
    // 模板库加载失败不阻塞工作台主流程
  }
}

// ---------- 套用问题模板 ----------
const qTemplateOpen = ref(false)
const qTemplateId = ref<number | null>(null)
const qTemplateMode = ref<'replace' | 'append'>('replace')
const qTemplateApplying = ref(false)

const qTemplateOptions = computed(() =>
  questionTemplates.value.map((item) => ({
    value: item.id,
    label: `${item.name}${item.industry ? `（${item.industry}）` : ''}${item.isSystem ? ' · 内置' : ' · 自定义'}`
  }))
)

const qTemplatePreview = computed(() => {
  const tpl = questionTemplates.value.find((item) => item.id === qTemplateId.value)
  if (!tpl) return []
  return resolveQuestionTemplate(tpl.questions || [], {
    brandName: project.value?.brandName,
    industry: project.value?.industry || tpl.industry,
    region: project.value?.region,
    keyword: project.value?.keywords?.[0]
  })
})

function openQuestionTemplate() {
  if (!questionTemplates.value.length) {
    loadTemplates()
    message.info('模板库加载中，请稍后再试')
    return
  }
  qTemplateId.value = questionTemplates.value[0]?.id ?? null
  qTemplateMode.value = 'replace'
  qTemplateOpen.value = true
}

async function applyQuestionTemplate() {
  if (!qTemplateId.value) {
    message.warning('请选择一个问题集模板')
    return
  }
  qTemplateApplying.value = true
  try {
    const res = await diagnosticApi.applyTemplate(projectId.value, {
      templateId: qTemplateId.value,
      mode: qTemplateMode.value
    })
    detail.value = res
    applyGeoFromProject(res)
    estimate.value = null
    qTemplateOpen.value = false
    message.success(
      qTemplateMode.value === 'append'
        ? '已按模板追加问题并保存，请重新查看预估后再执行探测'
        : '已按模板替换问题并保存，请重新查看预估后再执行探测'
    )
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    qTemplateApplying.value = false
  }
}

// ---------- 保存当前问题集为模板 ----------
const saveQTemplateOpen = ref(false)
const saveQTemplateSaving = ref(false)
const saveQTemplateForm = reactive({ name: '', industry: '', description: '' })

function openSaveQuestionTemplate() {
  if (!cleanQuestions().length) {
    message.warning('当前问题集为空，请先添加问题后再保存为模板')
    return
  }
  saveQTemplateForm.name = `${project.value?.industry || project.value?.brandName || '项目'}问题集`
  saveQTemplateForm.industry = project.value?.industry || ''
  saveQTemplateForm.description = ''
  saveQTemplateOpen.value = true
}

async function submitSaveQuestionTemplate() {
  const name = saveQTemplateForm.name.trim()
  if (!name) {
    message.warning('请填写模板名称')
    return
  }
  saveQTemplateSaving.value = true
  try {
    await diagnosticApi.createTemplate({
      type: 'question_set',
      name,
      industry: saveQTemplateForm.industry.trim(),
      description: saveQTemplateForm.description.trim(),
      questions: cleanQuestions()
    })
    await loadTemplates()
    saveQTemplateOpen.value = false
    message.success(`已保存为自定义问题模板「${name}」`)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    saveQTemplateSaving.value = false
  }
}

// ---------- 竞品自动推荐（P1 F-15） ----------
const compSuggestOpen = ref(false)
const compSuggestLoading = ref(false)
const compSuggestSaving = ref(false)
const compSuggest = ref<DiagnosticCompetitorSuggestion | null>(null)
const compSuggestSelected = ref<string[]>([])
const compSuggestMode = ref<'merge' | 'replace'>('merge')

async function openCompetitorSuggest() {
  compSuggestOpen.value = true
  compSuggestLoading.value = true
  compSuggest.value = null
  compSuggestSelected.value = []
  compSuggestMode.value = 'merge'
  try {
    compSuggest.value = await diagnosticApi.competitorSuggestions(projectId.value)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    compSuggestLoading.value = false
  }
}

async function applySuggestedCompetitors() {
  if (!compSuggestSelected.value.length) {
    message.warning('请勾选至少 1 个竞品后再写入项目')
    return
  }
  compSuggestSaving.value = true
  try {
    const res = await diagnosticApi.applyCompetitors(projectId.value, {
      names: compSuggestSelected.value,
      mode: compSuggestMode.value
    })
    detail.value = res
    applyGeoFromProject(res)
    estimate.value = null
    compSuggestOpen.value = false
    message.success('已写入所选竞品；竞品变化后需重新查看预估并执行 GEO 探测')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    compSuggestSaving.value = false
  }
}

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
const selectedReportTemplateId = ref<number | null>(null)
const generating = ref(false)
const reportData = ref<DiagnosticReportViewResult | null>(null)
const reportLoading = ref(false)
const savingReport = ref(false)
const exporting = ref(false)

const reportTemplateOptions = computed(() => [
  { value: null as number | null, label: '不使用模板库（按左侧版式）' },
  ...reportTemplates.value.map((item) => ({
    value: item.id as number | null,
    label: `${item.name}${item.isSystem ? ' · 内置' : ' · 自定义'}（${templateLabel(item.templateType)}）`
  }))
])

const selectedReportTemplate = computed(() =>
  reportTemplates.value.find((item) => item.id === selectedReportTemplateId.value) || null
)

function onReportTemplateChange() {
  const tpl = selectedReportTemplate.value
  if (tpl?.templateType === 'one_page' || tpl?.templateType === 'full') {
    templateType.value = tpl.templateType
  }
}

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
  status: 'draft',
  /** AI 润色标记（字段 -> 来源信息），随保存提交；人工改写字段时移除。 */
  aiAssist: {} as Record<string, Record<string, any>>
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
  const aiMap: Record<string, Record<string, any>> = {}
  const rawAi = editable.aiAssist
  if (rawAi && typeof rawAi === 'object') {
    for (const [field, marker] of Object.entries(rawAi)) {
      if (marker && typeof marker === 'object') {
        aiMap[field] = { ...(marker as Record<string, any>) }
      }
    }
  }
  editor.aiAssist = aiMap
}

type EditorTextField = 'headline' | 'verdict' | 'findings' | 'opportunities' | 'actions'

const editorFieldValue: Record<EditorTextField, { key: 'headline' | 'verdict' | 'findingsText' | 'opportunitiesText' | 'actionsText'; multiline: boolean }> = {
  headline: { key: 'headline', multiline: false },
  verdict: { key: 'verdict', multiline: true },
  findings: { key: 'findingsText', multiline: true },
  opportunities: { key: 'opportunitiesText', multiline: true },
  actions: { key: 'actionsText', multiline: true }
}

/** 人工编辑字段后移除该字段的 AI 生成标记（采用 AI 建议时会重新写入）。 */
function clearAiMarker(field: EditorTextField) {
  if (editor.aiAssist && editor.aiAssist[field]) {
    const next = { ...editor.aiAssist }
    delete next[field]
    editor.aiAssist = next
  }
}

const currentReportId = computed(() => reportData.value?.report?.id ?? null)

// ------------------------------------------------------------------ 单项目白标覆盖（P1）

const whiteLabelSaving = ref(false)
const whiteLabelValue = computed(() => whiteLabelOverrideValue(project.value?.whiteLabelOverride))
const whiteLabelOptions = DIAGNOSTIC_WHITE_LABEL_OPTIONS.map((item) => ({ value: item.value, label: item.label }))

async function updateWhiteLabel(value: string) {
  const option = DIAGNOSTIC_WHITE_LABEL_OPTIONS.find((item) => item.value === value)
  if (!option || whiteLabelSaving.value) return
  whiteLabelSaving.value = true
  try {
    const res = await diagnosticApi.setWhiteLabelOverride(projectId.value, option.override)
    detail.value = res
    message.success(
      option.override === null
        ? '已改为跟随品牌配置'
        : option.override === 1
          ? '已设为强制白标：对外预览、分享链接与 PDF 隐藏我方品牌'
          : '已设为强制露出我方品牌'
    )
    if (currentReportId.value) {
      try {
        reportData.value = await diagnosticApi.report(currentReportId.value)
      } catch (ignored) {
        // 预览刷新失败不影响开关保存
      }
    }
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    whiteLabelSaving.value = false
  }
}

// ------------------------------------------------------------------ 历史版本对比（P1 F-16）

const compareOpen = ref(false)
const compareLoading = ref(false)
const compareBaseId = ref<number | null>(null)
const compareTargetId = ref<number | null>(null)
const compareData = ref<DiagnosticCompareResult | null>(null)
const compareError = ref<string | null>(null)

const reportOptions = computed(() =>
  reports.value.map((item) => ({
    value: item.id,
    label: `V${item.version} · ${templateLabel(item.templateType)} · ${fmtTime(item.generatedAt)}${
      item.status === 'published' ? '（已发布）' : ''
    }`
  }))
)

function previousReport(targetId: number | null): DiagnosticReportMeta | null {
  if (targetId == null) return null
  const row = reports.value.find((item) => item.id === targetId)
  if (!row) return null
  return (
    reports.value
      .filter((item) => item.version < row.version)
      .sort((a, b) => b.version - a.version)[0] || null
  )
}

function openCompare(targetId?: number, baseId?: number) {
  if (reports.value.length < 2) {
    message.warning('至少需要两个报告版本才能对比')
    return
  }
  const target = targetId ?? currentReportId.value ?? reports.value[0]?.id ?? null
  const base =
    baseId ??
    previousReport(target)?.id ??
    reports.value.find((item) => item.id !== target)?.id ??
    null
  compareTargetId.value = target
  compareBaseId.value = base
  compareData.value = null
  compareError.value = null
  compareOpen.value = true
  loadCompare()
}

async function loadCompare() {
  if (!compareBaseId.value || !compareTargetId.value) {
    compareData.value = null
    compareError.value = '请选择要对比的两个版本'
    return
  }
  if (compareBaseId.value === compareTargetId.value) {
    compareData.value = null
    compareError.value = '基准版本与对比版本不能相同'
    return
  }
  compareLoading.value = true
  compareError.value = null
  try {
    compareData.value = await diagnosticApi.compareReport(compareTargetId.value, compareBaseId.value)
  } catch (e) {
    compareData.value = null
    compareError.value = describeHttpError(e)
  } finally {
    compareLoading.value = false
  }
}

function fmtNumberDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  const n = Number(value)
  if (Math.abs(n) < 0.0001) return '0'
  const rounded = Math.round(n * 100) / 100
  return `${rounded > 0 ? '+' : ''}${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`
}

function fmtPctDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  const n = Number(value) * 100
  if (Math.abs(n) < 0.05) return '0 pt'
  const rounded = Math.round(n * 10) / 10
  return `${rounded > 0 ? '+' : ''}${rounded} pt`
}

function deltaClass(value: number | null | undefined): string {
  if (value === null || value === undefined || Math.abs(Number(value)) < 0.0001) return 'delta-flat'
  return Number(value) > 0 ? 'delta-up' : 'delta-down'
}

function severityColor(severity?: string): string {
  if (severity === 'high') return 'red'
  if (severity === 'medium') return 'orange'
  return 'blue'
}

const compareSummaryBlocks = computed(() => {
  const s = compareData.value?.summary
  if (!s) return []
  return [
    {
      key: 'headline',
      label: '结论标题',
      base: [s.headline.base || '—'],
      target: [s.headline.target || '—'],
      changed: s.headline.changed
    },
    {
      key: 'verdict',
      label: '总体判断',
      base: [s.verdict.base || '—'],
      target: [s.verdict.target || '—'],
      changed: s.verdict.changed
    },
    {
      key: 'findings',
      label: '核心发现',
      base: s.findings.base.length ? s.findings.base : ['—'],
      target: s.findings.target.length ? s.findings.target : ['—'],
      changed: s.findings.changed
    },
    {
      key: 'opportunities',
      label: '优先机会',
      base: s.opportunities.base.length ? s.opportunities.base : ['—'],
      target: s.opportunities.target.length ? s.opportunities.target : ['—'],
      changed: s.opportunities.changed
    },
    {
      key: 'actions',
      label: '建议先做的事',
      base: s.actions.base.length ? s.actions.base : ['—'],
      target: s.actions.target.length ? s.actions.target : ['—'],
      changed: s.actions.changed
    }
  ].filter((item) => item.changed)
})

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

// ------------------------------------------------------------------ 报告文案 AI 润色（P1 F-18）

const polishOpen = ref(false)
const polishing = ref(false)
const polishField = ref<EditorTextField>('headline')
const polishOriginal = ref('')
const polishDraft = ref('')
const polishInstruction = ref('')
const polishResult = ref<DiagnosticPolishResult | null>(null)

function polishFieldLabel(field: string): string {
  return DIAGNOSTIC_POLISH_FIELD_LABELS[field] || field
}

function openPolish(field: EditorTextField) {
  if (!currentReportId.value) {
    message.warning('请先生成或打开一份报告')
    return
  }
  const mapping = editorFieldValue[field]
  const text = String(editor[mapping.key] || '').trim()
  if (!text) {
    message.warning('请先填写内容后再进行 AI 润色')
    return
  }
  polishField.value = field
  polishOriginal.value = text
  polishDraft.value = ''
  polishInstruction.value = ''
  polishResult.value = null
  polishOpen.value = true
  runPolish()
}

async function runPolish() {
  const id = currentReportId.value
  if (!id || polishing.value) return
  const mapping = editorFieldValue[polishField.value]
  const currentText = String(editor[mapping.key] || '').trim()
  const sourceText = currentText || polishOriginal.value
  if (!sourceText) {
    message.warning('当前字段为空，无法润色')
    return
  }
  polishing.value = true
  try {
    const res = await diagnosticApi.polishReport(id, {
      field: polishField.value,
      text: sourceText,
      instruction: polishInstruction.value.trim()
    })
    polishResult.value = res
    polishOriginal.value = res.original
    polishDraft.value = res.suggestion
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    polishing.value = false
  }
}

function adoptPolish() {
  const res = polishResult.value
  if (!res) return
  const mapping = editorFieldValue[polishField.value]
  let nextText = polishDraft.value.trim()
  if (!nextText) {
    message.warning('润色建议为空，无法采纳')
    return
  }
  if (!mapping.multiline) {
    nextText = nextText.replace(/\n+/g, ' ')
  }
  editor[mapping.key] = nextText
  if (res.aiGenerated) {
    editor.aiAssist = {
      ...editor.aiAssist,
      [polishField.value]: {
        aiGenerated: true,
        provider: res.provider || '',
        modelName: res.modelName || '',
        modelLabel: res.modelLabel || 'AI 模型',
        aiCallLogId: res.aiCallLogId ?? null,
        generatedAt: res.generatedAt || new Date().toISOString()
      }
    }
    message.success('已采纳 AI 建议并标注 AI 来源；请点击保存报告后生效')
  } else {
    const next = { ...editor.aiAssist }
    delete next[polishField.value]
    editor.aiAssist = next
    message.info('已填入本地规则整理建议（非 AI 生成，不添加 AI 标记）；请点击保存报告后生效')
  }
  polishOpen.value = false
}

// ------------------------------------------------------------------ 摘要自动生成微信版/邮件版（P1 F-19）

const digestOpen = ref(false)
const digestChannel = ref<'wechat' | 'email'>('wechat')
const digestLoading = ref(false)
const digestWechat = ref<DiagnosticDigestResult | null>(null)
const digestEmail = ref<DiagnosticDigestResult | null>(null)

const activeDigest = computed(() => (digestChannel.value === 'email' ? digestEmail.value : digestWechat.value))

async function openDigest() {
  const id = currentReportId.value
  if (!id) {
    message.warning('请先生成或打开一份报告')
    return
  }
  digestOpen.value = true
  digestWechat.value = null
  digestEmail.value = null
  digestLoading.value = true
  try {
    const [wechat, email] = await Promise.all([
      diagnosticApi.reportDigest(id, 'wechat'),
      diagnosticApi.reportDigest(id, 'email')
    ])
    digestWechat.value = wechat
    digestEmail.value = email
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    digestLoading.value = false
  }
}

async function copyText(text?: string | null) {
  const value = String(text || '')
  if (!value) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
    } else {
      const el = document.createElement('textarea')
      el.value = value
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      el.remove()
    }
    message.success('已复制到剪贴板')
  } catch (e) {
    message.error('复制失败，请手动选中文本复制')
  }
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
    internalNote: editor.internalNote,
    aiAssist: { ...editor.aiAssist }
  }
}

async function generateReport() {
  generating.value = true
  try {
    const res = await diagnosticApi.generateReport(
      projectId.value,
      templateType.value,
      selectedReportTemplateId.value
    )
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

onMounted(() => {
  load()
  loadTemplates()
})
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
          <div class="ws-title-row">
            <h1>{{ project.name }}</h1>
            <a-tag :color="projectStatusColor[project.status] || 'default'">{{ project.statusLabel }}</a-tag>
            <a-tag v-if="project.status === 'archived'" color="default">只读</a-tag>
            <a-tag v-if="project.whiteLabelOverride === 1" color="purple">单项目白标</a-tag>
            <a-tag v-else-if="project.whiteLabelOverride === 0" color="blue">露出我方品牌</a-tag>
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
          <a-button size="small" @click="router.push('/workspace/diagnosis')">返回</a-button>
          <span class="ws-lead-label">发送</span>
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

      <!-- 销售跟进与提醒（P1 F-17） -->
      <a-card class="ws-card">
        <template #title>
          <div class="ws-card-title">
            <span>销售跟进与提醒</span>
            <a-tag :color="followUpStatusMeta(project.followUpStatus).color">
              {{ project.followUpStatusLabel || followUpStatusMeta(project.followUpStatus).label }}
            </a-tag>
            <a-tag v-if="project.nextFollowUpAt && project.followUpOverdue" color="red">提醒已逾期</a-tag>
            <a-tag v-else-if="project.nextFollowUpAt && project.followUpDueSoon" color="orange">即将到期</a-tag>
            <span v-if="project.nextFollowUpAt" class="ws-running-hint">下次提醒：{{ fmtTime(project.nextFollowUpAt) }}</span>
          </div>
        </template>
        <div class="followup-grid">
          <div class="followup-form">
            <div class="followup-row">
              <span class="ws-lead-label">跟进阶段</span>
              <a-select
                v-model:value="followUpForm.followUpStatus"
                :options="followUpStageOptions"
                size="small"
                style="width: 140px"
                :disabled="project.status === 'archived'"
              />
              <span class="ws-lead-label">下次提醒</span>
              <a-date-picker
                v-model:value="followUpForm.nextFollowUpAt"
                show-time
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="选择提醒时间"
                size="small"
                style="width: 190px"
                :disabled="project.status === 'archived'"
              />
            </div>
            <a-textarea
              v-model:value="followUpForm.note"
              :rows="2"
              :maxlength="500"
              show-count
              placeholder="记录本次沟通要点、客户反馈、下一步计划（仅内部可见，不进入报告）"
              :disabled="project.status === 'archived'"
            />
            <div class="followup-actions">
              <a-button
                type="primary"
                size="small"
                :loading="followUpSaving"
                :disabled="project.status === 'archived'"
                @click="submitFollowUp"
              >
                记录跟进
              </a-button>
              <span class="ws-hint">
                设置下次提醒后，到期会出现在诊断项目列表顶部提醒；已签约/已流失不再提醒。
              </span>
            </div>
            <p v-if="project.followUpNote" class="ws-hint">最近跟进摘要：{{ project.followUpNote }}</p>
          </div>
          <div class="followup-timeline">
            <h4>跟进时间线</h4>
            <p v-if="!followUps.length" class="ws-empty">还没有跟进记录。</p>
            <div v-for="log in followUps" :key="log.id" class="followup-item">
              <div class="followup-item-head">
                <a-tag :color="followUpStatusMeta(log.followUpStatus).color">{{ log.followUpStatusLabel }}</a-tag>
                <span class="followup-time">{{ fmtTime(log.createdAt) }}</span>
                <span v-if="log.createdByName" class="followup-user">{{ log.createdByName }}</span>
              </div>
              <p v-if="log.note" class="followup-note">{{ log.note }}</p>
              <p v-if="log.nextFollowUpAt" class="followup-next">下次提醒：{{ fmtTime(log.nextFollowUpAt) }}</p>
            </div>
          </div>
        </div>
      </a-card>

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
            <a-space size="small">
              <a-button size="small" :disabled="project.status === 'archived'" @click="openQuestionTemplate">
                套用问题模板
              </a-button>
              <a-button size="small" :disabled="project.status === 'archived'" @click="openSaveQuestionTemplate">
                保存为模板
              </a-button>
              <a-button size="small" :disabled="project.status === 'archived'" @click="addQuestion">添加问题</a-button>
            </a-space>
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
            <a-space size="small">
              <a-button size="small" :disabled="project.status === 'archived'" @click="openCompetitorSuggest">
                智能推荐竞品
              </a-button>
              <a-button size="small" :disabled="project.status === 'archived' || geoCompetitors.length >= 3" @click="addCompetitor">
                添加竞品
              </a-button>
            </a-space>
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
          <p v-if="!platformOptions.length" class="ws-empty">平台还没有可用的对话模型，请联系管理员配置 AI 模型。</p>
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
            style="width: 300px"
          />
          <span class="ws-lead-label">模板库</span>
          <a-select
            v-model:value="selectedReportTemplateId"
            :options="reportTemplateOptions"
            style="width: 260px"
            @change="onReportTemplateChange"
          />
          <a-button type="primary" :loading="generating" :disabled="project.websitePending || project.status === 'archived'" @click="generateReport">
            生成新版本报告
          </a-button>
          <a-button :disabled="reports.length < 2" @click="openCompare()">版本对比</a-button>
          <span class="ws-hint">每次生成都是一个新版本；历史版本保留快照，可随时对比差异。</span>
        </div>
        <p v-if="selectedReportTemplate" class="ws-hint">
          使用模板「{{ selectedReportTemplate.name }}」：{{ selectedReportTemplate.description || '按模板的版式与默认章节开关生成' }}。
          生成后仍可在工作台调整章节显示。
        </p>

        <p v-if="!reports.length" class="ws-empty">还没有报告。采集完成后选模板生成一页速诊或完整版。</p>
        <a-table
          v-else
          :row-key="reportRowKey"
          :columns="[
            { title: '版本', key: 'version', width: 80 },
            { title: '模板', key: 'template', width: 120 },
            { title: '状态', key: 'status', width: 110 },
            { title: '生成时间', key: 'generatedAt', width: 170 },
            { title: '操作', key: 'actions', width: 240 }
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
                <a-button size="small" type="link" style="padding: 0" :loading="reportLoading" :disabled="reportLoading" @click="openReport(record.id)">
                  {{ record.status === 'published' ? '查看/管理' : '编辑预览' }}
                </a-button>
                <a-button
                  v-if="record.version > 1"
                  size="small"
                  type="link"
                  style="padding: 0"
                  :disabled="reports.length < 2"
                  @click="openCompare(record.id)"
                >
                  对比上一版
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
            <a-button size="small" @click="openDigest">微信/邮件摘要</a-button>
            <a-button size="small" :loading="exporting" :disabled="exporting" @click="exportPdf">导出 PDF</a-button>
            <a-button size="small" :loading="savingReport" :disabled="savingReport" @click="saveReport(false)">保存编辑</a-button>
            <a-button size="small" type="primary" :loading="savingReport" :disabled="savingReport" @click="saveReport(true)">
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
              <h4>本报告品牌露出（单项目覆盖）</h4>
              <a-select
                :value="whiteLabelValue"
                :options="whiteLabelOptions"
                :loading="whiteLabelSaving"
                style="width: 100%"
                :disabled="project.status === 'archived'"
                @change="updateWhiteLabel"
              />
              <p class="ws-hint">
                默认跟随「报告品牌设置」；可单独强制白标（隐藏我方名称/Logo/微信二维码）或强制露出我方品牌。
                切换后立即作用于当前预览、分享链接与 PDF 导出。
              </p>
              <p class="ws-hint">PDF 中的 Logo 与微信二维码读取「报告品牌设置」里上传的图片（支持 PNG/JPG，不超过 3MB）。</p>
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
              <p class="ws-hint">
                AI 辅助润色只生成建议，不会自动覆盖；采纳后会标注「AI 润色」，并在对外报告免责声明中注明。人工改写字段会自动移除该标记。
              </p>
              <a-form layout="vertical" size="small">
                <a-form-item>
                  <template #label>
                    <span class="ai-field-label">
                      结论标题
                      <a-tag v-if="editor.aiAssist.headline" color="purple">AI 润色</a-tag>
                      <a-button size="small" type="link" style="padding: 0" @click="openPolish('headline')">AI 润色</a-button>
                    </span>
                  </template>
                  <a-input
                    v-model:value="editor.headline"
                    :maxlength="120"
                    @input="clearAiMarker('headline')"
                  />
                  <p v-if="editor.aiAssist.headline" class="ws-hint">
                    来源：{{ editor.aiAssist.headline.modelLabel || 'AI 模型' }}
                  </p>
                </a-form-item>
                <a-form-item>
                  <template #label>
                    <span class="ai-field-label">
                      总体判断
                      <a-tag v-if="editor.aiAssist.verdict" color="purple">AI 润色</a-tag>
                      <a-button size="small" type="link" style="padding: 0" @click="openPolish('verdict')">AI 润色</a-button>
                    </span>
                  </template>
                  <a-textarea
                    v-model:value="editor.verdict"
                    :rows="2"
                    :maxlength="400"
                    @input="clearAiMarker('verdict')"
                  />
                  <p v-if="editor.aiAssist.verdict" class="ws-hint">
                    来源：{{ editor.aiAssist.verdict.modelLabel || 'AI 模型' }}
                  </p>
                </a-form-item>
                <a-form-item>
                  <template #label>
                    <span class="ai-field-label">
                      核心发现（每行一条）
                      <a-tag v-if="editor.aiAssist.findings" color="purple">AI 润色</a-tag>
                      <a-button size="small" type="link" style="padding: 0" @click="openPolish('findings')">AI 润色</a-button>
                    </span>
                  </template>
                  <a-textarea
                    v-model:value="editor.findingsText"
                    :rows="3"
                    @input="clearAiMarker('findings')"
                  />
                  <p v-if="editor.aiAssist.findings" class="ws-hint">
                    来源：{{ editor.aiAssist.findings.modelLabel || 'AI 模型' }}
                  </p>
                </a-form-item>
                <a-form-item>
                  <template #label>
                    <span class="ai-field-label">
                      优先机会（每行一条）
                      <a-tag v-if="editor.aiAssist.opportunities" color="purple">AI 润色</a-tag>
                      <a-button size="small" type="link" style="padding: 0" @click="openPolish('opportunities')">AI 润色</a-button>
                    </span>
                  </template>
                  <a-textarea
                    v-model:value="editor.opportunitiesText"
                    :rows="3"
                    @input="clearAiMarker('opportunities')"
                  />
                  <p v-if="editor.aiAssist.opportunities" class="ws-hint">
                    来源：{{ editor.aiAssist.opportunities.modelLabel || 'AI 模型' }}
                  </p>
                </a-form-item>
                <a-form-item>
                  <template #label>
                    <span class="ai-field-label">
                      建议先做的事（每行一条）
                      <a-tag v-if="editor.aiAssist.actions" color="purple">AI 润色</a-tag>
                      <a-button size="small" type="link" style="padding: 0" @click="openPolish('actions')">AI 润色</a-button>
                    </span>
                  </template>
                  <a-textarea
                    v-model:value="editor.actionsText"
                    :rows="3"
                    @input="clearAiMarker('actions')"
                  />
                  <p v-if="editor.aiAssist.actions" class="ws-hint">
                    来源：{{ editor.aiAssist.actions.modelLabel || 'AI 模型' }}
                  </p>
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
              <DiagnosticReportBody :view="reportData.view" editable />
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

      <!-- 套用问题集模板（P1 F-14） -->
      <a-modal v-model:open="qTemplateOpen" title="套用问题集模板" :width="680" :footer="null">
        <div v-if="!questionTemplates.length" class="ws-empty">暂无可用问题模板。</div>
        <template v-else>
          <a-form layout="vertical" size="small">
            <a-form-item label="选择模板">
              <a-select v-model:value="qTemplateId" :options="qTemplateOptions" style="width: 100%" />
            </a-form-item>
            <a-form-item label="写入方式">
              <a-radio-group v-model:value="qTemplateMode">
                <a-radio value="replace">覆盖现有问题</a-radio>
                <a-radio value="append">追加到现有问题（去重，最多 20 条）</a-radio>
              </a-radio-group>
            </a-form-item>
          </a-form>
          <p class="ws-hint">
            将按当前项目的品牌/行业/地区/关键词替换模板占位符；套用会直接保存到项目问题集，本地未保存的问题修改会被覆盖。
          </p>
          <div class="tpl-preview">
            <div v-for="(q, index) in qTemplatePreview" :key="`tpl-q-${index}`" class="tpl-preview-row">
              <span class="geo-index">{{ index + 1 }}</span>
              <span>{{ q }}</span>
            </div>
          </div>
          <div style="text-align: right; margin-top: 12px">
            <a-space>
              <a-button @click="qTemplateOpen = false">取消</a-button>
              <a-button type="primary" :loading="qTemplateApplying" :disabled="qTemplateApplying" @click="applyQuestionTemplate">套用并保存</a-button>
            </a-space>
          </div>
        </template>
      </a-modal>

      <!-- 保存当前问题集为模板 -->
      <a-modal
        v-model:open="saveQTemplateOpen"
        title="保存当前问题集为模板"
        :width="560"
        :confirm-loading="saveQTemplateSaving"
        ok-text="保存模板"
        cancel-text="取消"
        @ok="submitSaveQuestionTemplate"
      >
        <a-form layout="vertical" size="small">
          <a-form-item label="模板名称" required>
            <a-input v-model:value="saveQTemplateForm.name" :maxlength="120" placeholder="如：机器人集成商问题集" />
          </a-form-item>
          <a-form-item label="行业标签（选填，用于套用模板时回填项目行业）">
            <a-input v-model:value="saveQTemplateForm.industry" :maxlength="80" />
          </a-form-item>
          <a-form-item label="模板说明（选填）">
            <a-textarea v-model:value="saveQTemplateForm.description" :rows="2" :maxlength="500" />
          </a-form-item>
        </a-form>
        <p class="ws-hint">将保存当前问题集中的 {{ cleanQuestions().length }} 条问题（已保存到编辑区的内容为准）。</p>
      </a-modal>

      <!-- 竞品自动推荐（P1 F-15） -->
      <a-modal v-model:open="compSuggestOpen" title="智能推荐竞品" :width="680" :footer="null">
        <a-spin :spinning="compSuggestLoading">
          <template v-if="compSuggest">
            <a-alert type="info" show-icon :message="compSuggest.note" :description="compSuggest.disclaimer" />
            <p v-if="compSuggest.matchedPack" class="ws-hint" style="margin-top: 8px">
              匹配行业参考：{{ compSuggest.matchedPack.name }}
              <template v-if="compSuggest.matchedPack.matchedTriggers.length">
                （命中：{{ compSuggest.matchedPack.matchedTriggers.join('、') }}）
              </template>
            </p>
            <p v-if="compSuggest.existingCompetitors.length" class="ws-hint">
              项目已有竞品：{{ compSuggest.existingCompetitors.join('、') }}（候选已自动排除）
            </p>
            <div v-if="!compSuggest.candidates.length" class="ws-empty">
              未匹配到候选；请完善行业/关键词后重试，或直接手动填写竞品。
            </div>
            <a-checkbox-group v-else v-model:value="compSuggestSelected" class="comp-cand-list">
              <label v-for="c in compSuggest.candidates" :key="c.name" class="comp-cand">
                <a-checkbox :value="c.name" />
                <div class="comp-cand-main">
                  <div>
                    <strong>{{ c.name }}</strong>
                    <a-tag style="margin-left: 6px">{{ c.confidenceLabel }}</a-tag>
                    <a-tag color="blue">{{ c.sourceLabel }}</a-tag>
                  </div>
                  <div class="ws-hint">{{ c.reason }}</div>
                </div>
              </label>
            </a-checkbox-group>
            <template v-if="compSuggest.candidates.length">
              <a-radio-group v-model:value="compSuggestMode" size="small" style="margin-top: 10px">
                <a-radio value="merge">合并到现有竞品</a-radio>
                <a-radio value="replace">覆盖现有竞品</a-radio>
              </a-radio-group>
              <p class="ws-hint">确认写入不会自动扣费；竞品最多 3 个，写入后请重新查看 GEO 预估再执行探测。</p>
              <div style="text-align: right; margin-top: 10px">
                <a-space>
                  <a-button @click="compSuggestOpen = false">取消</a-button>
                  <a-button
                    type="primary"
                    :loading="compSuggestSaving"
                    :disabled="!compSuggestSelected.length"
                    @click="applySuggestedCompetitors"
                  >
                    写入所选竞品（{{ compSuggestSelected.length }}）
                  </a-button>
                </a-space>
              </div>
            </template>
          </template>
        </a-spin>
      </a-modal>

      <!-- 报告文案 AI 润色（P1 F-18） -->
      <a-modal
        v-model:open="polishOpen"
        :title="`AI 润色建议 · ${polishFieldLabel(polishField)}`"
        :width="720"
        :footer="null"
      >
        <a-spin :spinning="polishing">
          <template v-if="polishResult">
            <a-alert
              :type="polishResult.aiGenerated ? 'success' : 'warning'"
              show-icon
              :message="polishResult.aiGenerated ? `AI 生成（${polishResult.modelLabel}）` : '本地规则整理（非 AI 生成）'"
              :description="polishResult.notice"
            />
            <div class="polish-block">
              <div class="ws-lead-label">原文</div>
              <div class="polish-original">{{ polishResult.original }}</div>
            </div>
            <div class="polish-block">
              <div class="ws-lead-label">润色建议（可继续手工修改）</div>
              <a-textarea v-model:value="polishDraft" :rows="polishResult.field === 'headline' ? 2 : 4" />
            </div>
            <div class="polish-requery">
              <a-input
                v-model:value="polishInstruction"
                placeholder="可选：补充润色要求（例如更简洁、突出行动建议），然后点击重新生成"
                :maxlength="200"
              />
              <a-button :loading="polishing" :disabled="polishing" @click="runPolish">重新生成</a-button>
            </div>
            <p class="ws-hint">
              AI 建议不会直接覆盖报告；点击「采纳」后写入编辑区并标注 AI 来源，再点击保存报告才会生效。
              <template v-if="polishResult.usage">
                本次用量：输入 {{ polishResult.usage.promptTokens }} / 输出 {{ polishResult.usage.completionTokens }} tokens。
              </template>
            </p>
            <div style="text-align: right; margin-top: 10px">
              <a-space>
                <a-button @click="polishOpen = false">放弃</a-button>
                <a-button type="primary" @click="adoptPolish">
                  {{ polishResult.aiGenerated ? '采纳 AI 建议并标注' : '填入编辑区（非 AI）' }}
                </a-button>
              </a-space>
            </div>
          </template>
          <div v-else class="ws-loading-box" style="min-height: 160px"></div>
        </a-spin>
      </a-modal>

      <!-- 摘要自动生成微信版/邮件版（P1 F-19） -->
      <a-modal v-model:open="digestOpen" title="报告摘要（微信版 / 邮件版）" :width="760" :footer="null">
        <a-alert
          type="info"
          show-icon
          message="摘要基于当前报告最新已保存内容生成，不包含内部批注、内部备注与销售跟进信息；如刚编辑了未保存内容，请先保存报告。"
        />
        <div class="digest-toolbar">
          <a-radio-group v-model:value="digestChannel" button-style="solid" size="small">
            <a-radio-button value="wechat">微信版</a-radio-button>
            <a-radio-button value="email">邮件版</a-radio-button>
          </a-radio-group>
          <a-button size="small" :disabled="!activeDigest?.text" @click="copyText(activeDigest?.text)">复制正文</a-button>
          <a-button
            v-if="digestChannel === 'email'"
            size="small"
            :disabled="!activeDigest?.subject"
            @click="copyText(activeDigest?.subject)"
          >
            复制主题
          </a-button>
          <a-button size="small" type="primary" ghost @click="openDigest">刷新</a-button>
        </div>
        <a-spin :spinning="digestLoading">
          <template v-if="activeDigest">
            <div v-if="digestChannel === 'email'" class="digest-subject">主题：{{ activeDigest.subject }}</div>
            <a-textarea :value="activeDigest.text" :rows="14" readonly />
            <p class="ws-hint">
              {{ activeDigest.note }}（{{ activeDigest.channelLabel }} · 约 {{ activeDigest.charCount }} 字 · V{{ activeDigest.version }}）
            </p>
          </template>
          <div v-else class="ws-loading-box" style="min-height: 180px"></div>
        </a-spin>
      </a-modal>

      <!-- 版本对比弹窗（P1 F-16） -->
      <a-modal v-model:open="compareOpen" title="报告版本对比" :width="920" :footer="null">
        <div class="compare-bar">
          <span class="ws-lead-label">基准版本（旧）</span>
          <a-select
            v-model:value="compareBaseId"
            :options="reportOptions"
            style="width: 280px"
            @change="loadCompare"
          />
          <span class="ws-lead-label">对比版本（新）</span>
          <a-select
            v-model:value="compareTargetId"
            :options="reportOptions"
            style="width: 280px"
            @change="loadCompare"
          />
          <a-button size="small" :loading="compareLoading" :disabled="compareLoading" @click="loadCompare">重新对比</a-button>
        </div>
        <a-alert v-if="compareError" type="error" show-icon :message="compareError" style="margin-top: 10px" />
        <a-spin :spinning="compareLoading">
          <template v-if="compareData">
            <div class="compare-meta">
              <span>V{{ compareData.base.version }}（{{ templateLabel(compareData.base.templateType) }}，{{ fmtTime(compareData.base.generatedAt) }}）</span>
              <span class="compare-arrow">→</span>
              <span>V{{ compareData.target.version }}（{{ templateLabel(compareData.target.templateType) }}，{{ fmtTime(compareData.target.generatedAt) }}）</span>
              <a-tag v-if="compareData.templateChanged" color="orange">模板已切换</a-tag>
            </div>

            <div class="compare-cards">
              <div class="compare-card">
                <div class="compare-card-title">SEO 健康分</div>
                <div class="compare-score-row">
                  <span class="compare-base">{{ compareData.seo.baseMeasured ? (compareData.seo.score.base ?? '未测') : '未测' }}</span>
                  <span class="compare-arrow">→</span>
                  <span class="compare-target">{{ compareData.seo.targetMeasured ? (compareData.seo.score.target ?? '未测') : '未测' }}</span>
                  <span class="compare-delta" :class="deltaClass(compareData.seo.score.delta)">
                    {{ fmtNumberDelta(compareData.seo.score.delta) }}
                  </span>
                </div>
                <div class="compare-sub">
                  等级：{{ compareData.seo.grade.baseLabel || '未测' }} → {{ compareData.seo.grade.targetLabel || '未测' }}
                </div>
                <div class="compare-sub">
                  问题数：{{ compareData.seo.issues.baseCount }} → {{ compareData.seo.issues.targetCount }}
                  （新增 {{ compareData.seo.issues.addedCount }} / 已解决 {{ compareData.seo.issues.resolvedCount }}）
                </div>
              </div>
              <div class="compare-card">
                <div class="compare-card-title">GEO 可见度</div>
                <div class="compare-sub">
                  等级：{{ compareData.geo.grade.baseLabel || '未测' }} → {{ compareData.geo.grade.targetLabel || '未测' }}
                </div>
                <div class="compare-sub">
                  提问数：{{ compareData.geo.questionCount.base ?? '未测' }} → {{ compareData.geo.questionCount.target ?? '未测' }}
                </div>
                <div class="compare-sub">
                  调用成功：{{ compareData.geo.calls.base.successCalls ?? '未测' }}/{{ compareData.geo.calls.base.totalCalls ?? '—' }}
                  → {{ compareData.geo.calls.target.successCalls ?? '未测' }}/{{ compareData.geo.calls.target.totalCalls ?? '—' }}
                </div>
              </div>
            </div>

            <h4 class="compare-h">GEO 核心指标</h4>
            <a-table
              :pagination="false"
              :data-source="compareData.geo.metrics"
              row-key="key"
              size="small"
              :columns="[
                { title: '指标', key: 'label', dataIndex: 'label', width: 130 },
                { title: '基准版本', key: 'base', width: 170 },
                { title: '对比版本', key: 'target', width: 170 },
                { title: '变化', key: 'delta', width: 120 }
              ]"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'base'">{{ record.baseDisplay }}</template>
                <template v-else-if="column.key === 'target'">{{ record.targetDisplay }}</template>
                <template v-else-if="column.key === 'delta'">
                  <span :class="deltaClass(record.delta)">{{ fmtPctDelta(record.delta) }}</span>
                </template>
              </template>
            </a-table>

            <h4 class="compare-h">SEO 问题变化</h4>
            <div class="issue-diff-grid">
              <div class="issue-col">
                <div class="issue-col-title issue-added">新增问题（{{ compareData.seo.issues.addedCount }}）</div>
                <p v-if="!compareData.seo.issues.added.length" class="ws-empty">无</p>
                <div v-for="issue in compareData.seo.issues.added" :key="'a-' + issue.key" class="issue-line">
                  <a-tag :color="severityColor(issue.severity)">{{ issue.severityLabel }}</a-tag>
                  <span>{{ issue.title }}</span>
                </div>
              </div>
              <div class="issue-col">
                <div class="issue-col-title issue-resolved">已解决问题（{{ compareData.seo.issues.resolvedCount }}）</div>
                <p v-if="!compareData.seo.issues.resolved.length" class="ws-empty">无</p>
                <div v-for="issue in compareData.seo.issues.resolved" :key="'r-' + issue.key" class="issue-line">
                  <a-tag color="green">{{ issue.severityLabel }}</a-tag>
                  <span>{{ issue.title }}</span>
                </div>
              </div>
              <div class="issue-col">
                <div class="issue-col-title">仍存在（{{ compareData.seo.issues.persistedCount }}）</div>
                <p v-if="!compareData.seo.issues.persisted.length" class="ws-empty">无</p>
                <div v-for="issue in compareData.seo.issues.persisted" :key="'p-' + issue.key" class="issue-line">
                  <a-tag :color="severityColor(issue.severity)">{{ issue.severityLabel }}</a-tag>
                  <span>{{ issue.title }}</span>
                  <a-tag v-if="issue.severityChanged" color="orange">级别变化</a-tag>
                </div>
              </div>
            </div>

            <template v-if="compareData.competitors.rows.length">
              <h4 class="compare-h">竞品对比变化</h4>
              <a-table
                :pagination="false"
                :data-source="compareData.competitors.rows"
                row-key="name"
                size="small"
                :columns="[
                  { title: '品牌', key: 'name', width: 160 },
                  { title: '提及率（旧 → 新）', key: 'mention', width: 200 },
                  { title: '推荐率（旧 → 新）', key: 'recommend', width: 200 },
                  { title: '声量份额（旧 → 新）', key: 'sov', width: 200 }
                ]"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'name'">
                    {{ record.name }}
                    <a-tag v-if="record.own" color="blue">本品牌</a-tag>
                  </template>
                  <template v-else-if="column.key === 'mention'">
                    {{ fmtPct(record.mentionRate.base) }} → {{ fmtPct(record.mentionRate.target) }}
                    <span :class="deltaClass(record.mentionRate.delta)">{{ fmtPctDelta(record.mentionRate.delta) }}</span>
                  </template>
                  <template v-else-if="column.key === 'recommend'">
                    {{ fmtPct(record.recommendRate.base) }} → {{ fmtPct(record.recommendRate.target) }}
                    <span :class="deltaClass(record.recommendRate.delta)">{{ fmtPctDelta(record.recommendRate.delta) }}</span>
                  </template>
                  <template v-else-if="column.key === 'sov'">
                    {{ fmtPct(record.sov.base) }} → {{ fmtPct(record.sov.target) }}
                    <span :class="deltaClass(record.sov.delta)">{{ fmtPctDelta(record.sov.delta) }}</span>
                  </template>
                </template>
              </a-table>
            </template>

            <h4 class="compare-h">摘要与结论变化</h4>
            <a-alert
              v-if="!compareData.summary.anyChanged"
              type="info"
              show-icon
              message="两版摘要、结论、核心发现、优先机会与建议动作均未变化（数据指标见上）"
            />
            <div v-else class="summary-diff">
              <div v-for="block in compareSummaryBlocks" :key="block.key" class="summary-diff-row">
                <div class="summary-label">{{ block.label }}</div>
                <div class="summary-old">
                  <div v-for="(line, index) in block.base" :key="`old-${index}`" class="summary-line">{{ line }}</div>
                </div>
                <div class="summary-new">
                  <div v-for="(line, index) in block.target" :key="`new-${index}`" class="summary-line">{{ line }}</div>
                </div>
              </div>
            </div>
          </template>
        </a-spin>
        <p v-if="!compareData && !compareError && !compareLoading" class="ws-empty">请选择两个版本后查看差异。</p>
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
            <a-button type="primary" :loading="shareCreating" :disabled="shareCreating" @click="submitShare">创建分享链接</a-button>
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
  padding: 0 0 36px;
  max-width: none;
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
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 12px;
  padding: 32px 28px;
  text-align: center;

  h2 {
    font-size: 18px;
    margin-bottom: 8px;
    color: var(--ui-label, #1d1d1f);
  }

  p {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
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
  margin-bottom: 16px;
}

.ws-head-left {
  min-width: 0;
}

.ws-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  h1 {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-page-title);
    font-weight: var(--ui-font-page-title-weight);
    line-height: var(--ui-font-page-title-line);
    letter-spacing: 0;
    color: var(--ui-label);
    margin: 0;
  }
}

.ws-sub {
  margin: 4px 0 0;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  line-height: var(--ui-font-caption-line);
}

.ws-link-text {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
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
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.ws-alert {
  margin-bottom: 14px;
}

.ws-card {
  margin-bottom: 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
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
  color: var(--ui-accent-text, #0062ce);
  font-weight: 400;
}

.ws-desc {
  font-size: 13px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  line-height: 1.8;
  margin: 0 0 12px;
}

.ws-empty {
  font-size: 12.5px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  margin: 4px 0 8px;
  line-height: 1.7;
}

.ws-hint {
  font-size: 12px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin: 4px 0 0;
  line-height: 1.7;
}

.task-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.task-item {
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle, #f7f8fb);
}

.task-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-label {
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  font-size: 13px;
}

.task-time {
  font-size: 11.5px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  margin-left: auto;
}

.task-digest {
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin: 6px 0 0;
  line-height: 1.7;
  word-break: break-word;
}

.task-error {
  font-size: 12px;
  color: var(--ui-danger-text, #d70015);
  margin: 4px 0 0;
  line-height: 1.6;
}

.geo-block {
  border-top: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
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
    color: var(--ui-label, #1d1d1f);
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
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  color: var(--ui-accent-text, #0062ce);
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
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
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
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  strong {
    font-size: 14px;
    color: var(--ui-label, #1d1d1f);
  }

  em {
    font-style: normal;
    font-size: 12px;
    color: var(--ui-accent-text, #0062ce);
  }
}

.estimate-blockers {
  color: var(--ui-danger-text, #d70015);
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
  color: var(--ui-orange-text, #b76300);
}

.report-gen-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.followup-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.followup-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.followup-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.followup-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.followup-timeline {
  border-left: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
  padding-left: 16px;
  max-height: 260px;
  overflow: auto;

  h4 {
    font-size: 13px;
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
    margin: 0 0 8px;
  }
}

.followup-item {
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  padding: 6px 0 8px;

  &:last-child {
    border-bottom: none;
  }
}

.followup-item-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.followup-time,
.followup-user {
  font-size: 11.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.followup-note {
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin: 4px 0 0;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.followup-next {
  font-size: 11.5px;
  color: var(--ui-orange-text, #b76300);
  margin: 3px 0 0;
}

.compare-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.compare-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.compare-arrow {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.compare-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.compare-card {
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle, #f7f8fb);
}

.compare-card-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  margin-bottom: 6px;
}

.compare-score-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.compare-base {
  font-size: 20px;
  font-weight: 600;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.compare-target {
  font-size: 22px;
  font-weight: 700;
  color: var(--ui-label, #1d1d1f);
}

.compare-delta {
  font-size: 13px;
  font-weight: 600;
}

.compare-sub {
  font-size: 12px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-top: 4px;
  line-height: 1.6;
}

.compare-h {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  margin: 16px 0 8px;
}

.delta-up {
  color: var(--ui-green-text, #1f7a36);
}

.delta-down {
  color: var(--ui-danger-text, #d70015);
}

.delta-flat {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.issue-diff-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}

.issue-col {
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 8px 10px;
  background: var(--ui-surface, #ffffff);
}

.issue-col-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-bottom: 6px;
}

.issue-added {
  color: var(--ui-danger-text, #d70015);
}

.issue-resolved {
  color: var(--ui-green-text, #1f7a36);
}

.issue-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  line-height: 1.7;
  margin-bottom: 4px;
}

.summary-diff {
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  overflow: hidden;
}

.summary-diff-row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr) minmax(0, 1fr);
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));

  &:last-child {
    border-bottom: none;
  }
}

.summary-label {
  background: var(--ui-surface-subtle, #f7f8fb);
  padding: 8px 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.summary-old,
.summary-new {
  padding: 8px 10px;
  font-size: 12.5px;
  line-height: 1.7;
  border-left: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.summary-old {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-surface-subtle, #f7f8fb);
}

.summary-new {
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-surface-subtle, #f7f8fb);
}

.summary-line + .summary-line {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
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
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 12px;
  background: var(--ui-surface-subtle, #f7f8fb);

  h4 {
    font-size: 13px;
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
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
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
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
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  background: var(--ui-surface, #ffffff);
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
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  margin-top: 2px;
  line-height: 1.6;
}

.wb-preview {
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  background: var(--ui-surface-subtle, #f7f8fb);
  overflow: hidden;
}

.wb-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  background: var(--ui-surface, #ffffff);
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  font-size: 12.5px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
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
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: 8px;
    padding: 6px;
    background: var(--ui-surface, #ffffff);
  }

  span {
    font-size: 12px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}

@media (max-width: 1150px) {
  .wb-grid {
    grid-template-columns: 1fr;
  }

  .wb-preview-scroll {
    max-height: none;
  }

  .followup-grid {
    grid-template-columns: 1fr;
  }

  .followup-timeline {
    border-left: none;
    padding-left: 0;
    border-top: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
    padding-top: 10px;
    max-height: none;
  }
}

@media (max-width: 760px) {
  .summary-diff-row {
    grid-template-columns: 1fr;
  }

  .summary-old,
  .summary-new {
    border-left: none;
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

/* P1 第二批：模板库、竞品推荐、AI 润色与摘要弹窗 */
.ai-field-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tpl-preview {
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle, #f7f8fb);
}

.tpl-preview-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 4px 0;
  font-size: 13px;
}

.comp-cand-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
  width: 100%;
}

.comp-cand {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  cursor: pointer;
}

.comp-cand-main {
  flex: 1;
  min-width: 0;
}

.polish-block {
  margin-top: 12px;
}

.polish-original {
  margin-top: 6px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  white-space: pre-wrap;
  line-height: 1.7;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.polish-requery {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.digest-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 12px 0 10px;
}

.digest-subject {
  margin-bottom: 8px;
  font-weight: 600;
}
</style>
