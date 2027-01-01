<script setup lang="ts">
/**
 * 售前诊断项目列表：新建售前线索项目（无需先建租户/站点）、按状态筛选、进入工作台。
 * 口径：诊断数据归平台内部作用域，仅超级管理员使用；官网留空也能建档，只是 SEO / GEO 显示「未测」而不是 0。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { SearchOutlined } from '@ant-design/icons-vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import { describeHttpError } from '../../api/http'
import {
  DIAGNOSTIC_SECTION_OPTIONS,
  diagnosticApi,
  followUpStatusMeta,
  resolveQuestionTemplate,
  type DiagnosticFollowUpDueItem,
  type DiagnosticProjectRow,
  type DiagnosticTemplate
} from '../../api/diagnostic'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiEmpty, UiFilterPopover, UiSegmented, UiSheet } from '../../components/ui'

const router = useRouter()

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
  { title: '状态', key: 'status', width: 120 },
  { title: '发送', key: 'lead', width: 90 },
  { title: '销售跟进', key: 'followUp', width: 180 },
  { title: '最新报告', key: 'report', width: 130 },
  { title: '更新时间', key: 'updatedAt', width: 160 },
  { title: '操作', key: 'actions', width: 180, fixed: 'right' as const }
]

async function load() {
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
const form = reactive({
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

function openCreate() {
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

const competitorsOverflow = computed(() => splitList(form.competitorsText).length > 3)

async function submitCreate() {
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

// ------------------------------------------------------------------ 展示层（纯展示，不改请求口径）

/** 状态分段：全部 / 进行中 / 已完成；只对已取回的列表做展示分组与排序，不改后端请求参数 */
const FINISHED_STATUSES = ['generated', 'published', 'archived']
const groupFilter = ref<'all' | 'active' | 'done'>('all')
const groupOptions = [
  { value: 'all', label: '全部' },
  { value: 'active', label: '进行中' },
  { value: 'done', label: '已完成' }
]

function statusGroup(value?: string | null): 'active' | 'done' {
  return FINISHED_STATUSES.includes(value || '') ? 'done' : 'active'
}

/** 进行中排在前面、已完成（历史）排在后面；同组内保持后端返回顺序 */
const sortedRows = computed(() => {
  const active: DiagnosticProjectRow[] = []
  const done: DiagnosticProjectRow[] = []
  for (const row of rows.value) {
    if (statusGroup(row.status) === 'done') done.push(row)
    else active.push(row)
  }
  return [...active, ...done]
})

const visibleRows = computed(() =>
  groupFilter.value === 'all'
    ? sortedRows.value
    : sortedRows.value.filter((row) => statusGroup(row.status) === groupFilter.value)
)

const pageSummary = computed(() => {
  const activeCount = rows.value.filter((row) => statusGroup(row.status) === 'active').length
  return `共 ${total.value} 个诊断项目 · 本页进行中 ${activeCount} · 已完成 ${rows.value.length - activeCount}`
})

/** 点项目行先开右侧摘要抽屉；进入诊断工作台仍走原来的 openDetail */
const summaryOpen = ref(false)
const summaryRow = ref<DiagnosticProjectRow | null>(null)

function openSummary(row: DiagnosticProjectRow) {
  summaryRow.value = row
  summaryOpen.value = true
}

const summarySubtitle = computed(() => {
  const row = summaryRow.value
  if (!row) return ''
  return `${row.brandName}${row.industry ? ` · ${row.industry}` : ''}`
})

/** 页头长口径收进 Sheet，首屏只留一行摘要 */
const scopeOpen = ref(false)

/** 筛选 Popover 的「重置」：清掉两个下拉条件后按原口径重新查一次 */
function resetFilters() {
  status.value = ''
  followUpFilter.value = ''
  search()
}

onMounted(() => {
  load()
  loadDue()
})
</script>

<template>
  <div class="diag-page">
    <PageTitle :summary="pageSummary" />

    <!-- 玻璃工具条：搜索 + 状态分段 + 高级筛选 Popover；右上唯一蓝色主按钮「新建诊断」 -->
    <div class="diag-toolbar">
      <a-input
        v-model:value="keyword"
        class="toolbar-search"
        placeholder="搜索项目名 / 品牌 / 官网"
        allow-clear
        @pressEnter="search"
      >
        <template #prefix><SearchOutlined class="toolbar-search__icon" /></template>
      </a-input>
      <a-button @click="search">查询</a-button>
      <UiSegmented
        v-model="groupFilter"
        size="md"
        :options="groupOptions"
        aria-label="按状态分组"
      />
      <UiFilterPopover
        label="筛选"
        title="筛选诊断项目"
        :active-count="(status ? 1 : 0) + (followUpFilter ? 1 : 0)"
        @reset="resetFilters"
        @apply="search"
      >
        <div class="filter-field">
          <span class="filter-field__label">项目状态</span>
          <a-select v-model:value="status" :options="statusOptions" style="width: 100%" @change="search" />
        </div>
        <div class="filter-field">
          <span class="filter-field__label">跟进提醒</span>
          <a-select v-model:value="followUpFilter" :options="followUpOptions" style="width: 100%" @change="search" />
        </div>
      </UiFilterPopover>
      <span class="toolbar-spacer"></span>
      <a-button type="text" @click="scopeOpen = true">口径说明</a-button>
      <a-button @click="openTemplateLib">模板库</a-button>
      <a-button @click="refreshAll">刷新</a-button>
      <a-button type="primary" @click="openCreate">新建诊断</a-button>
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

    <!-- 项目卡片列表：纯白内容卡，不透明、不模糊；点任意一行先开右侧摘要抽屉 -->
    <UiCard class="project-card" padding="none">
      <template #header>
        <div class="project-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">诊断项目</h3>
            <p class="panel-sub">点击任意一个项目，先在右侧抽屉看状态、报告与来源，再进入诊断工作台。</p>
          </div>
          <span class="project-card__count">共 {{ total }} 个项目</span>
        </div>
      </template>

      <div class="project-list-wrap" :class="{ 'is-loading': loading }">
        <a-spin :spinning="loading">
          <UiEmpty
            v-if="!visibleRows.length && !loading && !loadError"
            class="project-empty"
            title="当前条件下没有诊断项目"
            description="换个关键词或状态试试，或点右上「新建诊断」开一个新项目。"
          />
          <ul v-else class="project-list">
            <li
              v-for="row in visibleRows"
              :key="rowKey(row)"
              class="project-row"
              role="button"
              tabindex="0"
              @click="openSummary(row)"
              @keydown.enter.prevent="openSummary(row)"
            >
              <div class="project-row__main">
                <div class="project-row__title">
                  <span
                    class="status-dot"
                    :class="[`status-dot--${statusGroup(row.status)}`, { 'is-pulsing': row.status === 'collecting' }]"
                    aria-hidden="true"
                  ></span>
                  <strong class="project-row__name">{{ row.name }}</strong>
                  <a-tag :color="statusColor[row.status] || 'default'">{{ row.statusLabel || row.status }}</a-tag>
                  <a-tag :color="leadColor[row.leadStatus || '未发送'] || 'default'">{{ row.leadStatus || '未发送' }}</a-tag>
                </div>
                <div class="project-row__sub">
                  <span class="project-row__brand">{{ row.brandName }}<template v-if="row.industry"> · {{ row.industry }}</template></span>
                  <span v-if="!row.websitePending" class="project-row__url">{{ row.websiteUrl }}</span>
                  <a-tag v-else color="orange">官网待确认</a-tag>
                </div>
              </div>

              <dl class="project-row__meta">
                <div class="meta-cell">
                  <dt>最新报告</dt>
                  <dd>
                    <template v-if="row.latestReport">V{{ row.latestReport.version }} · {{ templateLabel(row.latestReport.templateType) }}</template>
                    <span v-else class="meta-empty">尚未生成</span>
                  </dd>
                </div>
                <div class="meta-cell">
                  <dt>来源</dt>
                  <dd>{{ row.createdByName || '—' }}</dd>
                </div>
                <div class="meta-cell">
                  <dt>销售跟进</dt>
                  <dd class="meta-follow">
                    <a-tag :color="followUpStatusMeta(row.followUpStatus).color">
                      {{ row.followUpStatusLabel || followUpStatusMeta(row.followUpStatus).label }}
                    </a-tag>
                    <span v-if="row.nextFollowUpAt" class="meta-sub">
                      {{ timeText(row.nextFollowUpAt) }}
                      <a-tag v-if="row.followUpOverdue" color="red" class="meta-flag">已逾期</a-tag>
                      <a-tag v-else-if="row.followUpDueSoon" color="orange" class="meta-flag">即将到期</a-tag>
                    </span>
                    <span v-else class="meta-sub">未设提醒</span>
                  </dd>
                </div>
                <div class="meta-cell">
                  <dt>更新时间</dt>
                  <dd class="meta-time">{{ timeText(row.updatedAt) }}</dd>
                </div>
              </dl>

              <div class="project-row__actions">
                <a-button size="small" type="link" style="padding: 0" @click.stop="openDetail(row)">工作台</a-button>
                <a-button
                  v-if="row.status === 'draft'"
                  size="small"
                  type="link"
                  danger
                  style="padding: 0"
                  @click.stop="confirmDelete(row)"
                >删除</a-button>
                <a-button
                  v-if="row.status !== 'archived'"
                  size="small"
                  type="link"
                  style="padding: 0"
                  @click.stop="confirmArchive(row)"
                >归档</a-button>
              </div>
            </li>
          </ul>
        </a-spin>
      </div>

      <template v-if="total > 0" #footer>
        <div class="project-pager">
          <a-pagination
            :current="tablePagination.current"
            :page-size="tablePagination.pageSize"
            :total="tablePagination.total"
            :show-size-changer="tablePagination.showSizeChanger"
            :show-total="tablePagination.showTotal"
            :page-size-options="['10', '20', '50']"
            size="small"
            @change="(p: number, ps: number) => onTableChange({ current: p, pageSize: ps })"
          />
        </div>
      </template>
    </UiCard>

    <!-- 右侧摘要抽屉：先看状态、报告与来源，主按钮「进入诊断工作台」沿用原来的跳转 -->
    <UiDrawer
      v-model:open="summaryOpen"
      :width="440"
      :title="summaryRow?.name || '诊断项目'"
      :subtitle="summarySubtitle"
    >
      <div v-if="summaryRow" class="summary">
        <div class="summary-hero">
          <div class="summary-hero__main">
            <div class="summary-hero__title">
              <span
                class="status-dot"
                :class="[`status-dot--${statusGroup(summaryRow.status)}`, { 'is-pulsing': summaryRow.status === 'collecting' }]"
                aria-hidden="true"
              ></span>
              <strong class="summary-hero__name">{{ summaryRow.name }}</strong>
            </div>
            <span class="summary-hero__meta">
              {{ summaryRow.brandName }}<template v-if="summaryRow.industry"> · {{ summaryRow.industry }}</template>
            </span>
          </div>
          <a-tag :color="statusColor[summaryRow.status] || 'default'">{{ summaryRow.statusLabel || summaryRow.status }}</a-tag>
        </div>

        <div class="summary-tiles">
          <div class="summary-tile">
            <small>状态</small>
            <strong>{{ summaryRow.statusLabel || summaryRow.status }}</strong>
          </div>
          <div class="summary-tile">
            <small>最新报告</small>
            <strong v-if="summaryRow.latestReport">V{{ summaryRow.latestReport.version }} · {{ templateLabel(summaryRow.latestReport.templateType) }}</strong>
            <strong v-else class="is-empty">尚未生成</strong>
          </div>
          <div class="summary-tile">
            <small>来源</small>
            <strong>{{ summaryRow.createdByName || '—' }}</strong>
          </div>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">项目摘要</h4>
          <dl class="detail-list">
            <div class="detail-list__row"><dt>官网地址</dt><dd>{{ summaryRow.websitePending ? '官网待确认' : (summaryRow.websiteUrl || '—') }}</dd></div>
            <div class="detail-list__row"><dt>状态</dt><dd>{{ summaryRow.statusLabel || summaryRow.status }}</dd></div>
            <div class="detail-list__row"><dt>发送</dt><dd>{{ summaryRow.leadStatus || '未发送' }}</dd></div>
            <div class="detail-list__row"><dt>销售跟进</dt><dd>{{ summaryRow.followUpStatusLabel || followUpStatusMeta(summaryRow.followUpStatus).label }}</dd></div>
            <div class="detail-list__row"><dt>跟进提醒</dt><dd>{{ summaryRow.nextFollowUpAt ? timeText(summaryRow.nextFollowUpAt) : '未设提醒' }}</dd></div>
            <div class="detail-list__row"><dt>来源</dt><dd>{{ summaryRow.createdByName || '—' }}</dd></div>
            <div class="detail-list__row"><dt>更新时间</dt><dd>{{ timeText(summaryRow.updatedAt) }}</dd></div>
          </dl>
        </section>
      </div>

      <template #footer>
        <a-button v-if="summaryRow" type="primary" @click="openDetail(summaryRow)">进入诊断工作台</a-button>
      </template>
    </UiDrawer>

    <!-- 口径说明：原页头长说明收进 Sheet，首屏只留一行摘要 -->
    <UiSheet v-model:open="scopeOpen" title="口径说明" :show-footer="false" :width="480">
      <p class="scope-text">
        用公开信息给潜在客户做一次品牌 SEO 与 GEO 售前诊断：先采集官网、生成买家问题集，确认预估后再探测 AI 平台可见度，
        最后产出可分享的一页速诊或完整报告。项目归平台内部售前线索，无需先给意向客户建租户或站点。
      </p>
    </UiSheet>

    <!-- 新建项目：420px 玻璃抽屉；字段、校验与提交逻辑沿用原来的 -->
    <UiDrawer v-model:open="createOpen" :width="420" title="新建售前诊断项目">
      <a-form layout="vertical" class="diag-form">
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
      <template #footer>
        <a-button @click="createOpen = false">取消</a-button>
        <a-button type="primary" :loading="creating" :disabled="creating" @click="submitCreate">创建并开始采集</a-button>
      </template>
    </UiDrawer>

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
            <a-button type="primary" :loading="tplSaving" :disabled="tplSaving" @click="submitTemplateForm">
              {{ tplEditingId ? '保存修改' : '新建自定义模板' }}
            </a-button>
          </a-space>
        </div>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.diag-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* ── 玻璃工具条：玻璃只在这条工具条与弹层 / 抽屉上，内容卡仍是纯白 ── */
.diag-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.toolbar-search {
  width: 260px;

  :deep(.ant-input-affix-wrapper) {
    border-radius: var(--ui-radius-field);
  }

  &__icon {
    color: var(--ui-label-2);
  }
}

.toolbar-spacer {
  flex: 1 1 auto;
  min-width: 0;
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.due-alert {
  :deep(.ant-alert-message) {
    font-weight: 600;
  }
}

.due-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--ui-font-caption);
  line-height: 1.9;

  a {
    color: var(--ui-accent-text);
    font-weight: 600;
  }
}

.due-time,
.due-stage {
  color: var(--ui-label-2);
}

.due-note {
  color: var(--ui-label-2);
  max-width: 520px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.due-more {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  margin-top: 2px;
}

.diag-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--ui-hairline);
  background: var(--ui-surface);
  color: var(--ui-danger-text);
  border-radius: var(--ui-radius-tile);
  padding: 10px 14px;
  font-size: var(--ui-font-body);
}

/* ── 纯白内容卡：项目列表 ── */
.project-card {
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

  :deep(.ui-card__footer) {
    margin-top: 0;
    padding: 0;
    border-top: 1px solid var(--ui-hairline);
  }
}

.project-card__head {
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

.project-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.project-list-wrap {
  min-width: 0;
}

.project-empty {
  padding: 28px 12px;
}

.project-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.project-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ui-hairline);
  cursor: pointer;
  transition:
    transform var(--ui-dur-fast) ease,
    background var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease;

  &:last-child {
    border-bottom: 0;
  }

  &:hover {
    position: relative;
    z-index: 1;
    background: var(--ui-fill-hover);
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-1px);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: -3px;
  }

  &__main {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
  }

  &__name {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__sub {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__url {
    min-width: 0;
    color: var(--ui-label-2);
    word-break: break-all;
  }

  &__meta {
    flex: none;
    display: grid;
    grid-template-columns: repeat(4, minmax(96px, 1fr));
    gap: 4px 16px;
    width: 52%;
    max-width: 620px;
    margin: 0;
  }

  &__actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }
}

/* 状态点：分析中（采集中）脉冲，不只靠颜色区分（旁边有状态标签） */
.status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ui-accent);

  &--done {
    background: var(--ui-green-text);
    animation: none;
  }

  &.is-pulsing {
    background: var(--ui-accent);
    animation: diag-status-pulse 1.4s ease-in-out infinite;
  }
}

@keyframes diag-status-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 var(--ui-focus-ring);
    opacity: 1;
  }

  50% {
    box-shadow: 0 0 0 5px transparent;
    opacity: 0.55;
  }
}

.meta-cell {
  min-width: 0;

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  dd {
    margin: 2px 0 0;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.meta-follow {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  white-space: normal !important;
}

.meta-sub {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
}

.meta-flag {
  margin-inline-start: 0;
}

.meta-time {
  font-variant-numeric: tabular-nums;
}

.meta-empty {
  color: var(--ui-label-3);
}

.project-pager {
  display: flex;
  justify-content: flex-end;
  padding: 10px 16px;
}

/* ── 右侧摘要抽屉里的内容（由本页模板渲染，作用域样式照常命中） ── */
.summary {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.summary-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__main {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  &__name {
    min-width: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
    word-break: break-word;
  }

  &__meta {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.summary-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.summary-tile {
  min-width: 0;
  padding: 10px 11px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  small {
    display: block;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.35;
  }

  strong {
    display: block;
    margin-top: 3px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 1.4;
    word-break: break-word;

    &.is-empty {
      color: var(--ui-label-3);
      font-weight: 500;
    }
  }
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
    word-break: break-word;
  }
}

.scope-text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}

/* 420px 新建抽屉里字段单列排，不挤成两栏 */
.diag-form .form-grid {
  grid-template-columns: 1fr;
  gap: 0;
}

.field-error {
  color: var(--ui-danger-text);
  font-size: var(--ui-font-micro);
  margin-top: 2px;
}

/* P1 F-14 模板库弹窗 */
.tpl-empty {
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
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
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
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
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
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

@media (max-width: 1100px) {
  .project-row {
    flex-wrap: wrap;
  }

  .project-row__meta {
    order: 3;
    width: 100%;
    max-width: none;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .toolbar-search {
    width: 100%;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .tpl-sections {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .diag-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .project-row {
    transition: none;

    &:hover {
      transform: none;
    }
  }

  .status-dot.is-pulsing {
    animation: none;
    box-shadow: 0 0 0 3px var(--ui-focus-ring);
  }
}
</style>
