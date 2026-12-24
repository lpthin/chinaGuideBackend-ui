<script setup lang="ts">
/**
 * 售前诊断项目列表：新建（选客户站点或先建轻量待签约站点档案）、按状态筛选、进入工作台。
 * 口径：官网留空也能建档，只是 SEO / GEO 显示「未测」而不是 0。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import {
  DIAGNOSTIC_SECTION_OPTIONS,
  diagnosticApi,
  followUpStatusMeta,
  resolveQuestionTemplate,
  type DiagnosticFollowUpDueItem,
  type DiagnosticProjectRow,
  type DiagnosticSiteOption,
  type DiagnosticTemplate
} from '../../api/diagnostic'

const router = useRouter()
const auth = useAuthStore()
// 平台管理端入口：超管在平台模式（尚未选客户）时可进入页面，但诊断数据按客户隔离，需先选客户。
const needsTenant = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

const loading = ref(false)
const loadError = ref<string | null>(null)
const rows = ref<DiagnosticProjectRow[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(10)
const keyword = ref('')
const status = ref<string>('')
const followUpFilter = ref<string>('')
const dueList = ref<DiagnosticFollowUpDueItem[]>([])

const followUpOptions = [
  { value: '', label: '跟进提醒：全部' },
  { value: 'due', label: '7 天内待跟进' },
  { value: 'overdue', label: '已逾期' }
]

const statusOptions = [
  { value: '', label: '全部（不含已归档）' },
  { value: 'draft', label: '草稿' },
  { value: 'collecting', label: '采集中' },
  { value: 'ready', label: '待生成报告' },
  { value: 'generated', label: '已生成报告' },
  { value: 'published', label: '已分享' },
  { value: 'archived', label: '已归档' }
]

const statusColor: Record<string, string> = {
  draft: 'default',
  collecting: 'processing',
  ready: 'blue',
  generated: 'cyan',
  published: 'green',
  archived: 'default'
}

const leadColor: Record<string, string> = {
  未发送: 'default',
  已发送: 'blue',
  已查看: 'purple',
  已反馈: 'orange',
  已转提案: 'green'
}

const columns = [
  { title: '项目 / 品牌', key: 'name', width: 230 },
  { title: '官网', key: 'website', width: 200 },
  { title: '关联站点', key: 'site', width: 160 },
  { title: '状态', key: 'status', width: 120 },
  { title: '发送', key: 'lead', width: 90 },
  { title: '销售跟进', key: 'followUp', width: 180 },
  { title: '最新报告', key: 'report', width: 130 },
  { title: '更新时间', key: 'updatedAt', width: 160 },
  { title: '操作', key: 'actions', width: 180, fixed: 'right' as const }
]

async function load() {
  if (needsTenant.value) {
    loading.value = false
    rows.value = []
    total.value = 0
    loadError.value = null
    return
  }
  loading.value = true
  loadError.value = null
  try {
    const data = await diagnosticApi.projects({
      page: page.value,
      size: size.value,
      status: status.value || undefined,
      keyword: keyword.value.trim() || undefined,
      followUp: followUpFilter.value || undefined
    })
    rows.value = data.records || []
    total.value = data.total || 0
  } catch (e) {
    loadError.value = describeHttpError(e)
  } finally {
    loading.value = false
  }
}

async function loadDue() {
  if (needsTenant.value) {
    dueList.value = []
    return
  }
  try {
    dueList.value = await diagnosticApi.dueFollowUps(7)
  } catch (e) {
    dueList.value = []
  }
}

function applyDueFilter() {
  followUpFilter.value = 'due'
  search()
}

function search() {
  page.value = 1
  load()
}

const rowKey = (row: DiagnosticProjectRow) => row.id

function onTableChange(pagination: any) {
  page.value = pagination?.current || 1
  size.value = pagination?.pageSize || 10
  load()
}

const siteSelectOptions = computed(() =>
  siteOptions.value.map((site) => ({
    value: site.id,
    label: `${site.name}${site.domain ? ' · ' + site.domain : ''}${site.status === 'candidate' ? '（待签约）' : ''}`
  }))
)

function filterSiteOption(input: string, option: any): boolean {
  return String(option?.label || '').toLowerCase().includes(input.toLowerCase())
}

const tablePagination = computed(() => ({
  current: page.value,
  pageSize: size.value,
  total: total.value,
  showSizeChanger: true,
  showTotal: (t: number) => `共 ${t} 个项目`
}))

function openDetail(row: DiagnosticProjectRow) {
  router.push(`/workspace/diagnosis/${row.id}`)
}

function confirmArchive(row: DiagnosticProjectRow) {
  Modal.confirm({
    title: `归档项目「${row.name}」？`,
    content: '归档后会停用所有已发出的分享链接，且不能再采集/生成报告；历史数据保留。',
    okText: '归档',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await diagnosticApi.archiveProject(row.id)
        message.success('已归档')
        load()
      } catch (e) {
        message.error(describeHttpError(e))
      }
    }
  })
}

function confirmDelete(row: DiagnosticProjectRow) {
  Modal.confirm({
    title: `删除草稿项目「${row.name}」？`,
    content: '只有草稿状态的项目可以删除，删除后不可恢复。已生成报告或已分享的项目请使用归档。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await diagnosticApi.deleteProject(row.id)
        message.success('已删除')
        load()
      } catch (e) {
        message.error(describeHttpError(e))
      }
    }
  })
}

// ------------------------------------------------------------------ 新建项目

const createOpen = ref(false)
const creating = ref(false)
const siteOptions = ref<DiagnosticSiteOption[]>([])
const sitesLoading = ref(false)
const form = reactive({
  siteId: undefined as number | undefined,
  name: '',
  brandName: '',
  websiteUrl: '',
  industry: '',
  region: '',
  targetMarket: '',
  keywordsText: '',
  competitorsText: '',
  questionsText: '',
  contactInfo: '',
  internalNote: '',
  templateId: null as number | null
})

function splitList(text: string): string[] {
  return text
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

async function loadSites() {
  sitesLoading.value = true
  try {
    siteOptions.value = await diagnosticApi.sites()
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    sitesLoading.value = false
  }
}

function openCreate() {
  form.siteId = undefined
  form.name = ''
  form.brandName = ''
  form.websiteUrl = ''
  form.industry = ''
  form.region = ''
  form.targetMarket = ''
  form.keywordsText = ''
  form.competitorsText = ''
  form.questionsText = ''
  form.contactInfo = ''
  form.internalNote = ''
  form.templateId = null
  createOpen.value = true
  loadSites()
  if (!questionTemplates.value.length) loadTemplates()
}

// ---------- 模板库（P1 F-14） ----------
const questionTemplates = ref<DiagnosticTemplate[]>([])
const reportTemplates = ref<DiagnosticTemplate[]>([])
const templatesLoading = ref(false)

const questionTemplateOptions = computed(() => [
  { value: null as number | null, label: '不套用模板（留空则采集时自动生成买家问题）' },
  ...questionTemplates.value.map((item) => ({
    value: item.id as number | null,
    label: `${item.name}${item.industry ? `（${item.industry}）` : ''}${item.isSystem ? ' · 内置' : ' · 自定义'}`
  }))
])

function onCreateTemplateChange() {
  const tpl = questionTemplates.value.find((item) => item.id === form.templateId)
  if (!tpl) return
  if (!form.industry.trim() && tpl.industry) {
    form.industry = tpl.industry
  }
  const resolved = resolveQuestionTemplate(tpl.questions || [], {
    brandName: form.brandName,
    industry: form.industry || tpl.industry,
    region: form.region,
    keyword: splitList(form.keywordsText)[0]
  })
  form.questionsText = resolved.join('\n')
}

async function loadTemplates() {
  templatesLoading.value = true
  try {
    const [questionList, reportList] = await Promise.all([
      diagnosticApi.templates('question_set'),
      diagnosticApi.templates('report')
    ])
    questionTemplates.value = questionList || []
    reportTemplates.value = reportList || []
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    templatesLoading.value = false
  }
}

// ---------- 模板库管理弹窗 ----------
const templateLibOpen = ref(false)
const tplTab = ref<'question_set' | 'report'>('question_set')
const tplSaving = ref(false)
const tplEditingId = ref<number | null>(null)
const tplForm = reactive({
  name: '',
  industry: '',
  description: '',
  questionsText: '',
  templateType: 'full' as 'full' | 'one_page',
  sectionVisibility: {
    seo: true,
    geo: true,
    competitors: true,
    actionPlan: true,
    methodology: true,
    evidence: true
  } as Record<string, boolean>
})

const tplTabList = computed(() =>
  tplTab.value === 'question_set' ? questionTemplates.value : reportTemplates.value
)

function openTemplateLib() {
  templateLibOpen.value = true
  resetTplForm()
  loadTemplates()
}

function resetTplForm() {
  tplEditingId.value = null
  tplForm.name = ''
  tplForm.industry = ''
  tplForm.description = ''
  tplForm.questionsText = ''
  tplForm.templateType = 'full'
  tplForm.sectionVisibility = {
    seo: true,
    geo: true,
    competitors: true,
    actionPlan: true,
    methodology: true,
    evidence: true
  }
}

function startEditTemplate(tpl: DiagnosticTemplate) {
  if (!tpl.editable) {
    message.info('平台内置模板为只读，可新建自定义模板复制内容')
    return
  }
  tplTab.value = tpl.type
  tplEditingId.value = tpl.id
  tplForm.name = tpl.name
  tplForm.industry = tpl.industry || ''
  tplForm.description = tpl.description || ''
  tplForm.questionsText = (tpl.questions || []).join('\n')
  tplForm.templateType = tpl.templateType === 'one_page' ? 'one_page' : 'full'
  const visibility: Record<string, boolean> = {}
  for (const opt of DIAGNOSTIC_SECTION_OPTIONS) {
    visibility[opt.key] = tpl.sectionVisibility?.[opt.key] !== false
  }
  tplForm.sectionVisibility = visibility
}

async function submitTemplateForm() {
  const name = tplForm.name.trim()
  if (!name) {
    message.warning('请填写模板名称')
    return
  }
  const questions = splitList(tplForm.questionsText)
  if (tplTab.value === 'question_set' && !questions.length) {
    message.warning('问题集模板至少需要 1 条问题（每行一条）')
    return
  }
  tplSaving.value = true
  try {
    const payload =
      tplTab.value === 'question_set'
        ? {
            type: 'question_set' as const,
            name,
            industry: tplForm.industry.trim() || null,
            description: tplForm.description.trim() || null,
            questions
          }
        : {
            type: 'report' as const,
            name,
            description: tplForm.description.trim() || null,
            templateType: tplForm.templateType,
            sectionVisibility: { ...tplForm.sectionVisibility }
          }
    if (tplEditingId.value) {
      await diagnosticApi.updateTemplate(tplEditingId.value, payload)
      message.success('模板已更新')
    } else {
      await diagnosticApi.createTemplate(payload)
      message.success('自定义模板已创建')
    }
    await loadTemplates()
    resetTplForm()
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    tplSaving.value = false
  }
}

function confirmDeleteTemplate(tpl: DiagnosticTemplate) {
  if (!tpl.editable) return
  Modal.confirm({
    title: `删除自定义模板「${tpl.name}」？`,
    content: '删除后不影响已生成的项目与报告；平台内置模板保持只读。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await diagnosticApi.deleteTemplate(tpl.id)
        message.success('模板已删除')
        if (tplEditingId.value === tpl.id) resetTplForm()
        await loadTemplates()
      } catch (e) {
        message.error(describeHttpError(e))
      }
    }
  })
}

function onSiteChange(value: number) {
  const site = siteOptions.value.find((item) => item.id === value)
  if (!site) return
  if (!form.brandName && site.brandName) form.brandName = site.brandName
  if (!form.brandName && site.name) form.brandName = site.name
  if (!form.websiteUrl && site.domain) form.websiteUrl = `https://${site.domain}/`
  if (!form.industry && site.industry) form.industry = site.industry
}

const competitorsOverflow = computed(() => splitList(form.competitorsText).length > 3)

async function submitCreate() {
  if (!form.siteId) {
    message.warning('请选择关联客户站点；外部公司可先点「新建轻量站点档案」')
    return
  }
  if (!form.brandName.trim()) {
    message.warning('请填写公司/品牌名称')
    return
  }
  if (competitorsOverflow.value) {
    message.warning('竞品最多填写 3 个')
    return
  }
  creating.value = true
  try {
    const detail = await diagnosticApi.createProject({
      siteId: form.siteId,
      name: form.name.trim() || undefined,
      brandName: form.brandName.trim(),
      websiteUrl: form.websiteUrl.trim() || undefined,
      industry: form.industry.trim() || undefined,
      region: form.region.trim() || undefined,
      targetMarket: form.targetMarket.trim() || undefined,
      keywords: splitList(form.keywordsText),
      competitors: splitList(form.competitorsText),
      questions: splitList(form.questionsText),
      contactInfo: form.contactInfo.trim() || undefined,
      internalNote: form.internalNote.trim() || undefined
    })
    createOpen.value = false
    message.success(detail.websitePending ? '项目已创建；官网待确认，补全官网后即可采集' : '项目已创建，已开始官网采集')
    router.push(`/workspace/diagnosis/${detail.project.id}`)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    creating.value = false
  }
}

// ------------------------------------------------------------------ 轻量站点档案

const siteOpen = ref(false)
const siteSaving = ref(false)
const siteForm = reactive({ name: '', domain: '', brandName: '', industry: '' })

function openSiteModal() {
  siteForm.name = ''
  siteForm.domain = ''
  siteForm.brandName = ''
  siteForm.industry = ''
  siteOpen.value = true
}

async function submitSite() {
  if (!siteForm.name.trim()) {
    message.warning('请填写公司/站点名称')
    return
  }
  siteSaving.value = true
  try {
    const created = await diagnosticApi.createSite({
      name: siteForm.name.trim(),
      domain: siteForm.domain.trim() || undefined,
      brandName: siteForm.brandName.trim() || undefined,
      industry: siteForm.industry.trim() || undefined
    })
    message.success('已建立轻量站点档案（待签约）')
    siteOpen.value = false
    await loadSites()
    form.siteId = created.id
    if (!form.brandName && created.brandName) form.brandName = created.brandName
    if (!form.brandName && created.name) form.brandName = created.name
    if (!form.websiteUrl && created.domain) form.websiteUrl = `https://${created.domain}/`
    if (!form.industry && created.industry) form.industry = created.industry
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    siteSaving.value = false
  }
}

function timeText(value?: string | null): string {
  if (!value) return '—'
  return value.replace('T', ' ').slice(0, 16)
}

function templateLabel(type?: string | null): string {
  if (type === 'one_page') return '一页速诊'
  if (type === 'full') return '完整版'
  return type || '—'
}

function refreshAll() {
  load()
  loadDue()
}

onMounted(() => {
  load()
  loadDue()
})
</script>

<template>
  <div class="diag-page">
    <header class="diag-head">
      <div>
        <h1>诊断项目</h1>
        <p class="diag-sub">
          用公开信息给潜在客户做一次品牌 SEO 与 GEO 售前诊断：先采集官网、生成买家问题集，确认预估后再探测 AI 平台可见度，
          最后产出可分享的一页速诊或完整报告。
        </p>
      </div>
      <div class="diag-head-actions">
        <a-button :disabled="needsTenant" @click="openTemplateLib">模板库</a-button>
        <a-button :disabled="needsTenant" @click="refreshAll">刷新</a-button>
        <a-button type="primary" :disabled="needsTenant" @click="openCreate">新建诊断项目</a-button>
      </div>
    </header>

    <a-alert
      v-if="needsTenant"
      type="info"
      show-icon
      message="请先选择要服务的客户"
      description="售前诊断按客户数据隔离：请先在右上角「客户」中选中客户；选中后左侧「平台管理 → 诊断报告」仍会保留，返回本页即可使用。"
    />

    <div v-if="!needsTenant" class="diag-toolbar">
      <a-select v-model:value="status" :options="statusOptions" style="width: 200px" @change="search" />
      <a-select v-model:value="followUpFilter" :options="followUpOptions" style="width: 180px" @change="search" />
      <a-input
        v-model:value="keyword"
        placeholder="搜索项目名 / 品牌 / 官网"
        allow-clear
        style="width: 260px"
        @pressEnter="search"
      />
      <a-button type="primary" ghost @click="search">查询</a-button>
    </div>

    <a-alert v-if="dueList.length" type="warning" show-icon class="due-alert">
      <template #message>有 {{ dueList.length }} 个诊断项目需要跟进</template>
      <template #description>
        <div v-for="item in dueList.slice(0, 5)" :key="item.id" class="due-item">
          <a @click="router.push(`/workspace/diagnosis/${item.id}`)">{{ item.name }}</a>
          <a-tag :color="item.overdue ? 'red' : 'orange'">{{ item.overdue ? '已逾期' : '即将到期' }}</a-tag>
          <span class="due-time">{{ timeText(item.nextFollowUpAt) }}</span>
          <span class="due-stage">{{ item.followUpStatusLabel }}</span>
          <span v-if="item.followUpNote" class="due-note">{{ item.followUpNote }}</span>
        </div>
        <div v-if="dueList.length > 5" class="due-more">另有 {{ dueList.length - 5 }} 个待跟进项目，可用上方「跟进提醒」筛选查看</div>
      </template>
      <template #action>
        <a-button size="small" @click="applyDueFilter">只看待跟进</a-button>
      </template>
    </a-alert>

    <div v-if="loadError" class="diag-error">
      <span>{{ loadError }}</span>
      <a-button size="small" @click="load">重试</a-button>
    </div>

    <a-table
      v-if="!needsTenant"
      :row-key="rowKey"
      :columns="columns"
      :data-source="rows"
      :loading="loading"
      :pagination="tablePagination"
      :scroll="{ x: 1540 }"
      size="middle"
      @change="onTableChange"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'">
          <div class="cell-main">
            <a class="cell-link" @click.prevent="openDetail(record)">{{ record.name }}</a>
            <span class="cell-sub">{{ record.brandName }}<template v-if="record.industry"> · {{ record.industry }}</template></span>
          </div>
        </template>
        <template v-else-if="column.key === 'website'">
          <span v-if="!record.websitePending" class="cell-url">{{ record.websiteUrl }}</span>
          <a-tag v-else color="orange">官网待确认</a-tag>
        </template>
        <template v-else-if="column.key === 'site'">
          <div class="cell-main">
            <span>{{ record.siteName || '—' }}</span>
            <span class="cell-sub">站点 #{{ record.siteId }}</span>
          </div>
        </template>
        <template v-else-if="column.key === 'status'">
          <a-tag :color="statusColor[record.status] || 'default'">{{ record.statusLabel || record.status }}</a-tag>
        </template>
        <template v-else-if="column.key === 'lead'">
          <a-tag :color="leadColor[record.leadStatus || '未发送'] || 'default'">{{ record.leadStatus || '未发送' }}</a-tag>
        </template>
        <template v-else-if="column.key === 'followUp'">
          <div class="cell-main">
            <a-tag :color="followUpStatusMeta(record.followUpStatus).color">
              {{ record.followUpStatusLabel || followUpStatusMeta(record.followUpStatus).label }}
            </a-tag>
            <span v-if="record.nextFollowUpAt" class="cell-sub">
              {{ timeText(record.nextFollowUpAt) }}
              <a-tag v-if="record.followUpOverdue" color="red" style="margin-left: 4px">已逾期</a-tag>
              <a-tag v-else-if="record.followUpDueSoon" color="orange" style="margin-left: 4px">即将到期</a-tag>
            </span>
            <span v-else class="cell-sub">未设提醒</span>
          </div>
        </template>
        <template v-else-if="column.key === 'report'">
          <span v-if="record.latestReport">
            V{{ record.latestReport.version }} · {{ templateLabel(record.latestReport.templateType) }}
          </span>
          <span v-else class="cell-sub">尚未生成</span>
        </template>
        <template v-else-if="column.key === 'updatedAt'">
          <span class="cell-sub">{{ timeText(record.updatedAt) }}</span>
        </template>
        <template v-else-if="column.key === 'actions'">
          <a-space size="small">
            <a-button size="small" type="link" style="padding: 0" @click="openDetail(record)">工作台</a-button>
            <a-button
              v-if="record.status === 'draft'"
              size="small"
              type="link"
              danger
              style="padding: 0"
              @click="confirmDelete(record)"
            >删除</a-button>
            <a-button
              v-if="record.status !== 'archived'"
              size="small"
              type="link"
              style="padding: 0"
              @click="confirmArchive(record)"
            >归档</a-button>
          </a-space>
        </template>
      </template>
    </a-table>

    <!-- 新建项目 -->
    <a-modal
      v-model:open="createOpen"
      title="新建售前诊断项目"
      :width="640"
      :confirm-loading="creating"
      ok-text="创建并开始采集"
      cancel-text="取消"
      @ok="submitCreate"
    >
      <a-form layout="vertical" class="diag-form">
        <a-form-item label="关联客户站点" required>
          <div class="site-row">
            <a-select
              v-model:value="form.siteId"
              :loading="sitesLoading"
              placeholder="选择已有站点，或先建轻量站点档案"
              show-search
              :filter-option="filterSiteOption"
              :options="siteSelectOptions"
              style="flex: 1"
              @change="onSiteChange"
            />
            <a-button @click="openSiteModal">新建轻量站点档案</a-button>
          </div>
        </a-form-item>
        <div class="form-grid">
          <a-form-item label="公司 / 品牌名称" required>
            <a-input v-model:value="form.brandName" placeholder="如：深圳某某机器人有限公司" :maxlength="120" />
          </a-form-item>
          <a-form-item label="项目名称（留空按品牌+日期生成）">
            <a-input v-model:value="form.name" placeholder="如：某某机器人 12 月售前诊断" :maxlength="120" />
          </a-form-item>
          <a-form-item label="官网地址（可留空，稍后补全）">
            <a-input v-model:value="form.websiteUrl" placeholder="如：example.com 或 https://example.com" />
          </a-form-item>
          <a-form-item label="行业">
            <a-input v-model:value="form.industry" placeholder="如：工业机器人集成" :maxlength="80" />
          </a-form-item>
          <a-form-item label="地区 / 服务半径">
            <a-input v-model:value="form.region" placeholder="如：深圳 / 华南" :maxlength="80" />
          </a-form-item>
          <a-form-item label="目标市场">
            <a-input v-model:value="form.targetMarket" placeholder="如：华南制造企业" :maxlength="80" />
          </a-form-item>
        </div>
        <a-form-item label="核心关键词（逗号或换行分隔，用于生成买家问题）">
          <a-input v-model:value="form.keywordsText" placeholder="如：焊接机器人, 自动化产线, 工业机器人集成" />
        </a-form-item>
        <a-form-item label="从模板预填买家问题（选填）">
          <a-select
            v-model:value="form.templateId"
            :options="questionTemplateOptions"
            :loading="templatesLoading"
            style="width: 100%"
            @change="onCreateTemplateChange"
          />
        </a-form-item>
        <a-form-item label="买家问题集（选填，每行一条；留空则采集时自动生成）">
          <a-textarea
            v-model:value="form.questionsText"
            :rows="4"
            placeholder="选择上方模板可自动预填并按品牌/行业/地区替换占位符，也可直接手工输入"
          />
        </a-form-item>
        <a-form-item label="竞品名称（最多 3 个，选填；用同一问题集同步对比）">
          <a-input v-model:value="form.competitorsText" placeholder="如：竞品A, 竞品B" :status="competitorsOverflow ? 'error' : ''" />
          <div v-if="competitorsOverflow" class="field-error">最多填写 3 个竞品</div>
        </a-form-item>
        <a-form-item label="客户联系方式（选填，仅在报告底部或内部展示）">
          <a-input v-model:value="form.contactInfo" placeholder="联系人 / 电话 / 邮箱" :maxlength="200" />
        </a-form-item>
        <a-form-item label="内部备注（选填，仅内部可见，绝不进入报告与分享页）">
          <a-textarea v-model:value="form.internalNote" :rows="2" placeholder="如：来源渠道、客户关注点、报价意向" :maxlength="500" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 模板库管理（P1 F-14） -->
    <a-modal v-model:open="templateLibOpen" title="诊断模板库" :width="820" :footer="null">
      <a-radio-group v-model:value="tplTab" button-style="solid" style="margin-bottom: 12px" @change="resetTplForm">
        <a-radio-button value="question_set">行业问题模板</a-radio-button>
        <a-radio-button value="report">报告模板</a-radio-button>
      </a-radio-group>

      <a-spin :spinning="templatesLoading">
        <div v-if="!tplTabList.length" class="tpl-empty">暂无模板</div>
        <div v-else class="tpl-list">
          <div v-for="tpl in tplTabList" :key="tpl.id" class="tpl-card">
            <div class="tpl-card-main">
              <div class="tpl-card-title">
                <strong>{{ tpl.name }}</strong>
                <a-tag :color="tpl.isSystem ? 'blue' : 'green'">{{ tpl.isSystem ? '平台内置 · 只读' : '自定义' }}</a-tag>
                <a-tag v-if="tpl.industry">{{ tpl.industry }}</a-tag>
                <a-tag v-if="tpl.type === 'report'">{{ templateLabel(tpl.templateType) }}</a-tag>
                <a-tag v-else>{{ tpl.questionCount }} 条问题</a-tag>
              </div>
              <div v-if="tpl.description" class="tpl-card-desc">{{ tpl.description }}</div>
              <div v-if="tpl.type === 'question_set' && tpl.questions?.length" class="tpl-card-desc">
                示例：{{ tpl.questions.slice(0, 2).join(' / ') }}{{ tpl.questions.length > 2 ? ' …' : '' }}
              </div>
              <div v-if="tpl.type === 'report' && tpl.sectionVisibility" class="tpl-card-desc">
                默认模块：
                {{ DIAGNOSTIC_SECTION_OPTIONS.map((o) => `${o.label}${tpl.sectionVisibility?.[o.key] === false ? '（隐藏）' : '（显示）'}`).join('、') }}
              </div>
            </div>
            <a-space v-if="tpl.editable" size="small">
              <a-button size="small" type="link" @click="startEditTemplate(tpl)">编辑</a-button>
              <a-button size="small" type="link" danger @click="confirmDeleteTemplate(tpl)">删除</a-button>
            </a-space>
          </div>
        </div>
      </a-spin>

      <a-divider orientation="left">{{ tplEditingId ? '编辑自定义模板' : '新建自定义模板' }}</a-divider>
      <a-form layout="vertical" size="small">
        <div class="form-grid">
          <a-form-item :label="`${tplTab === 'question_set' ? '问题集' : '报告'}模板名称`" required>
            <a-input v-model:value="tplForm.name" :maxlength="120" placeholder="如：机器人集成商问题集" />
          </a-form-item>
          <a-form-item v-if="tplTab === 'question_set'" label="行业标签（选填，套用时可回填项目行业）">
            <a-input v-model:value="tplForm.industry" :maxlength="80" />
          </a-form-item>
          <a-form-item v-else label="默认版式">
            <a-select
              v-model:value="tplForm.templateType"
              :options="[
                { value: 'full', label: '完整版' },
                { value: 'one_page', label: '一页速诊' }
              ]"
            />
          </a-form-item>
        </div>
        <a-form-item label="模板说明（选填）">
          <a-input v-model:value="tplForm.description" :maxlength="500" />
        </a-form-item>
        <template v-if="tplTab === 'question_set'">
          <a-form-item label="问题列表（每行一条，最多 20 条；支持 {industry} {region} {brand} {keyword} 占位符）">
            <a-textarea v-model:value="tplForm.questionsText" :rows="4" />
          </a-form-item>
        </template>
        <template v-else>
          <a-form-item label="默认显示的章节">
            <div class="tpl-sections">
              <label v-for="opt in DIAGNOSTIC_SECTION_OPTIONS" :key="opt.key" class="tpl-section-item">
                <a-checkbox v-model:checked="tplForm.sectionVisibility[opt.key]" />
                <span>{{ opt.label }}</span>
              </label>
            </div>
          </a-form-item>
        </template>
        <div style="text-align: right">
          <a-space>
            <a-button v-if="tplEditingId" @click="resetTplForm">取消编辑</a-button>
            <a-button type="primary" :loading="tplSaving" @click="submitTemplateForm">
              {{ tplEditingId ? '保存修改' : '新建自定义模板' }}
            </a-button>
          </a-space>
        </div>
      </a-form>
    </a-modal>

    <!-- 轻量站点档案 -->
    <a-modal
      v-model:open="siteOpen"
      title="新建轻量站点档案（外部公司，待签约）"
      :width="480"
      :confirm-loading="siteSaving"
      ok-text="建档并选中"
      cancel-text="取消"
      @ok="submitSite"
    >
      <a-form layout="vertical">
        <a-form-item label="公司 / 站点名称" required>
          <a-input v-model:value="siteForm.name" placeholder="如：某某机器人有限公司" :maxlength="120" />
        </a-form-item>
        <a-form-item label="官网域名（选填）">
          <a-input v-model:value="siteForm.domain" placeholder="如：example.com" />
        </a-form-item>
        <a-form-item label="品牌名（选填，默认同公司名）">
          <a-input v-model:value="siteForm.brandName" :maxlength="80" />
        </a-form-item>
        <a-form-item label="行业（选填）">
          <a-input v-model:value="siteForm.industry" :maxlength="80" />
        </a-form-item>
        <p class="modal-hint">
          轻量档案会以「待签约」状态挂到当前租户下；正式签约后沿用同一站点与诊断基线，数据不搬家。
        </p>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.diag-page {
  padding: 20px 24px 32px;
}

.diag-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 16px;

  h1 {
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
    margin: 0 0 6px;
  }
}

.diag-sub {
  color: #64748b;
  font-size: 13px;
  max-width: 720px;
  line-height: 1.7;
  margin: 0;
}

.diag-head-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.diag-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.due-alert {
  margin-bottom: 14px;

  :deep(.ant-alert-message) {
    font-weight: 600;
  }
}

.due-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  line-height: 1.9;

  a {
    color: #1d4ed8;
    font-weight: 600;
  }
}

.due-time,
.due-stage {
  color: #64748b;
}

.due-note {
  color: #475569;
  max-width: 520px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.due-more {
  color: #64748b;
  font-size: 12px;
  margin-top: 2px;
}

.diag-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  color: #b91c1c;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  font-size: 13px;
}

.cell-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cell-link {
  font-weight: 600;
  color: #1d4ed8;
  cursor: pointer;
}

.cell-sub {
  font-size: 12px;
  color: #64748b;
}

.cell-url {
  font-size: 12.5px;
  color: #334155;
  word-break: break-all;
}

.site-row {
  display: flex;
  gap: 8px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}

.field-error {
  color: #dc2626;
  font-size: 12px;
  margin-top: 2px;
}

.modal-hint {
  font-size: 12px;
  color: #64748b;
  background: #f8fafc;
  border-radius: 6px;
  padding: 8px 10px;
  margin: 0;
  line-height: 1.7;
}

/* P1 F-14 模板库弹窗 */
.tpl-empty {
  color: #64748b;
  font-size: 13px;
  padding: 16px 0;
}

.tpl-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 300px;
  overflow: auto;
}

.tpl-card {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  padding: 10px 12px;
}

.tpl-card-main {
  min-width: 0;
}

.tpl-card-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.tpl-card-desc {
  margin-top: 4px;
  font-size: 12px;
  color: #64748b;
  line-height: 1.6;
}

.tpl-sections {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px 12px;
}

.tpl-section-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

@media (max-width: 760px) {
  .diag-head {
    flex-direction: column;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .tpl-sections {
    grid-template-columns: 1fr;
  }
}
</style>
