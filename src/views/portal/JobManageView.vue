<template>
  <div class="job-manage-page">
    <PageTitle description="管理门户站点的招聘职位和简历投递" />

    <!-- 玻璃工具栏：搜索 + 状态分段 + 筛选 + 右上唯一蓝色主操作「新建职位」 -->
    <div class="job-toolbar">
      <div class="job-toolbar__row">
        <a-input-search
          v-model:value="queryParams.keyword"
          class="toolbar-search"
          placeholder="搜索职位"
          enter-button
          @search="loadData"
        />
        <UiSegmented v-model="statusTab" :options="statusOptions" size="md" aria-label="职位状态" />
        <a-select
          v-if="siteOptions.length"
          :value="siteFilter"
          class="toolbar-select"
          placeholder="全部站点"
          allow-clear
          @change="onSiteFilterChange"
        >
          <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">{{ s.name }}</a-select-option>
        </a-select>
        <a-select
          v-model:value="queryParams.jobType"
          class="toolbar-select"
          placeholder="职位类型"
          allowClear
          @change="loadData"
        >
          <a-select-option value="full-time">全职</a-select-option>
          <a-select-option value="part-time">兼职</a-select-option>
          <a-select-option value="internship">实习</a-select-option>
        </a-select>
        <span class="toolbar-spacer"></span>
        <a-button type="primary" class="create-primary" @click="showAddModal">
          <template #icon><PlusOutlined /></template>
          新建职位
        </a-button>
      </div>
      <div v-if="siteOptions.length && siteFilter" class="job-toolbar__locale">
        <content-locale-filter
          :site-id="siteFilter ?? null"
          :locale="localeFilter"
          :translation-state="translationStateFilter"
          :default-locale="currentSiteLocale.defaultLocale"
          :enabled-locales="currentSiteLocale.enabledLocales"
          :summary="localeSummary"
          @update:locale="onLocaleChange"
          @update:translation-state="onTranslationStateChange"
        />
      </div>
    </div>

    <!-- 原来这里也是三张渐变统计卡（招聘职位 / 招聘中 / 已关闭），图标底各写死一支渐变。
         收成一条读数（Spec-Q §4.1）。「全站」是必要的：这一句是三份不带筛选的统计，
         下面分页那一句是**筛过之后**那一档的数，两者不同值时不能让人以为界面自相矛盾。 -->
    <p class="job-count">{{ countLine }}</p>

    <a-spin :spinning="loading">
      <div class="job-list-wrap">
        <!-- 读失败整张列表退场，只说失败；这一屏的空会被读成「这家没在招人」，所以空态只认后端回的成因（N-05） -->
        <div v-if="readFailed" class="job-panel">
          <StateBlock state="error" :detail="readFailed">
            <a-button type="primary" :loading="loading" :disabled="loading" @click="loadData">重试</a-button>
          </StateBlock>
        </div>
        <div v-else-if="!jobList.length" class="job-panel">
          <empty-list-hint
            :loading="loading"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            :can-create="true"
            create-label="新建职位"
            @create="showAddModal"
          />
        </div>
        <TransitionGroup v-else tag="div" name="job-card" class="job-list">
          <article v-for="record in jobList" :key="record.id" class="job-card">
            <div class="job-card__main">
              <div class="job-card__title-row">
                <h3 class="job-card__title">{{ record.titleInLocale || record.title }}</h3>
                <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
                <DemoFlag :is-demo="record.isDemo" />
                <span class="job-status-pill" :class="record.status === 'OPEN' ? 'is-open' : 'is-closed'">
                  {{ record.status === 'OPEN' ? '招聘中' : '已关闭' }}
                </span>
              </div>
              <div class="job-card__meta">
                <span v-if="record.department" class="job-chip job-chip--dept">{{ record.department }}</span>
                <span class="job-meta-item">
                  <span class="job-meta-label">地点</span>{{ record.location || '—' }}
                </span>
                <span class="job-meta-item salary-text">{{ formatSalary(record) }}</span>
                <span class="job-meta-item">
                  <span class="job-meta-label">工作经验</span>{{ record.experienceReq || '—' }}
                </span>
                <span class="job-meta-item">
                  <span class="job-meta-label">学历要求</span>{{ record.educationReq || '—' }}
                </span>
                <span class="job-meta-item">
                  <span class="job-meta-label">浏览量</span>{{ formatNumber(record.viewCount) }}
                </span>
                <span class="job-meta-item">
                  <span class="job-meta-label">发布时间</span>{{ formatDateTime(record.createdAt) }}
                </span>
              </div>
            </div>
            <div class="job-card__side">
              <button
                type="button"
                role="switch"
                class="job-switch"
                :class="{ 'is-on': record.status === 'OPEN' }"
                :aria-checked="record.status === 'OPEN'"
                :aria-label="record.status === 'OPEN' ? '下架' : '上架'"
                :title="record.status === 'OPEN' ? '下架' : '上架'"
                @click="toggleStatus(record)"
              >
                <span class="job-switch__knob"></span>
              </button>
              <UiPopover placement="bottom-end" :width="132" aria-label="职位操作">
                <template #trigger>
                  <button type="button" class="job-more-btn" aria-label="更多操作" title="更多操作">
                    <EllipsisOutlined />
                  </button>
                </template>
                <template #default="{ close }">
                  <div class="job-menu" role="menu">
                    <button type="button" role="menuitem" class="job-menu__item" @click="close(); editJob(record.id)">
                      编辑
                    </button>
                    <button
                      v-if="siteFilter && localeFilter && (record.translationState === 'missing' || record.translationState === 'failed')"
                      type="button"
                      role="menuitem"
                      class="job-menu__item"
                      @click="close(); translateJob(record)"
                    >
                      去翻译
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      class="job-menu__item is-danger"
                      @click="close(); askDelete(record)"
                    >
                      删除
                    </button>
                  </div>
                </template>
              </UiPopover>
            </div>
          </article>
        </TransitionGroup>
      </div>
    </a-spin>

    <div class="job-pager">
      <a-pagination
        v-model:current="pagination.page"
        v-model:page-size="pagination.size"
        :total="pagination.total"
        :show-size-changer="true"
        :show-quick-jumper="true"
        :page-size-options="['10', '20', '50']"
        @change="loadData"
        @showSizeChange="handleSizeChange"
        :show-total="(total: number) => `共 ${total} 条`"
      />
    </div>

    <!-- 新建 / 编辑职位：职位描述、要求、薪资等编辑进 440px 玻璃抽屉 -->
    <UiDrawer v-model:open="showJobModal" :title="editingJob ? '编辑职位' : '新建职位'" :width="440">
      <a-form :model="jobForm" layout="vertical" class="job-form">
        <a-form-item v-if="siteOptions.length" label="所属站点" required>
          <a-select v-model:value="jobForm.siteId" placeholder="选择所属站点">
            <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
              {{ s.name }}{{ s.primary ? '（主站）' : '' }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="职位名称" required>
          <a-input v-model:value="jobForm.title" placeholder="请输入职位名称" />
        </a-form-item>
        <a-form-item label="职位类型">
          <a-select v-model:value="jobForm.jobType" placeholder="选择职位类型">
            <a-select-option value="full-time">全职</a-select-option>
            <a-select-option value="part-time">兼职</a-select-option>
            <a-select-option value="internship">实习</a-select-option>
          </a-select>
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item label="最低薪资(元/月)">
              <a-input-number v-model:value="jobForm.salaryMin" :min="0" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="最高薪资(元/月)">
              <a-input-number v-model:value="jobForm.salaryMax" :min="0" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="工作地点">
          <a-input v-model:value="jobForm.location" placeholder="请输入工作地点" />
        </a-form-item>
        <a-form-item label="部门">
          <a-input v-model:value="jobForm.department" placeholder="请输入部门" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item label="工作经验">
              <a-select v-model:value="jobForm.experienceReq">
                <a-select-option value="不限">不限</a-select-option>
                <a-select-option value="1-3年">1-3年</a-select-option>
                <a-select-option value="3-5年">3-5年</a-select-option>
                <a-select-option value="5年以上">5年以上</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="学历要求">
              <a-select v-model:value="jobForm.educationReq">
                <a-select-option value="不限">不限</a-select-option>
                <a-select-option value="大专">大专</a-select-option>
                <a-select-option value="本科">本科</a-select-option>
                <a-select-option value="硕士">硕士</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="职位描述">
          <a-textarea v-model:value="jobForm.description" :rows="4" placeholder="请输入职位描述" />
        </a-form-item>
        <a-form-item label="任职要求">
          <a-textarea v-model:value="jobForm.requirements" :rows="4" placeholder="请输入任职要求" />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="job-drawer-foot">
          <a-button @click="showJobModal = false">取消</a-button>
          <a-button type="primary" :loading="saving" :disabled="saving" @click="handleSaveJob">保存</a-button>
        </div>
      </template>
    </UiDrawer>

    <!-- 删除确认：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除职位"
      confirm-text="删除"
      :loading="deletePending"
      @confirm="confirmDelete"
    >
      <p class="sheet-text">确定要删除这个职位吗？</p>
      <p v-if="pendingDeleteJob" class="sheet-note">
        即将删除：{{ pendingDeleteJob.titleInLocale || pendingDeleteJob.title }}
      </p>
      <p class="sheet-text">删除后门户招聘页不再展示该职位，且无法恢复。</p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  EllipsisOutlined,
} from '@ant-design/icons-vue'
import { jobPostApi } from '../../api/portal'
import { portalSitesApi } from '../../api/portalSites'
import { portalTranslationApi } from '../../api/portalTranslations'
import type { JobPost, JobPostForm, JobPostQuery } from '../../types/portal'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
import { localeStateText } from '../../utils/localeStamps'
import { formatDateTime, formatNumber } from '../../utils/format'
import DemoFlag from '../../components/DemoFlag.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import PageTitle from '../../components/PageTitle.vue'
import StateBlock from '../../components/StateBlock.vue'
import { UiSegmented, UiDrawer, UiSheet, UiPopover } from '../../components/ui'
import { describeHttpError } from '../../api/http'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'

const loading = ref(false)
// 空态的那一句只认后端（N-05）：读失败 / 后端答了成因 / 后端没答，三件事分开说
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const showJobModal = ref(false)
const saving = ref(false)
const editingJob = ref<JobPost | null>(null)

// 字段名与后端 portal_job 实体保持一致，之前叫 minSalary / experienceRequirement，
// 提交后被 Jackson 静默丢弃：界面提示保存成功，库里这几个字段是空的。
const jobForm = reactive<JobPostForm>({
  siteId: undefined,
  title: '',
  jobType: 'full-time',
  salaryMin: 0,
  salaryMax: 0,
  location: '',
  department: '',
  experienceReq: '不限',
  educationReq: '不限',
  description: '',
  requirements: '',
})

const stats = reactive({
  totalJobs: 0,
  openJobs: 0,
  closedJobs: 0,
})
/** 三份统计有没有读回来：读不回来时这条念「没读回来」，留 0 在屏上等于说「这家一个职位都没有」 */
const statsFailed = ref(false)
const countLine = computed(() => {
  if (statsFailed.value || !!readFailed.value) return '全站职位的总数、在招、已关闭：这三个数没读回来，不是 0'
  return `全站职位：共 ${formatNumber(stats.totalJobs)} 个，招聘中（门户可见）${formatNumber(stats.openJobs)} 个，已关闭 ${formatNumber(stats.closedJobs)} 个`
})

const queryParams = reactive({
  status: undefined as string | undefined,
  jobType: undefined as string | undefined,
  keyword: '',
})

/** 状态分段：全部 / 招聘中 / 已关闭，值仍按后端口径 OPEN / CLOSED 发 */
const statusOptions = [
  { label: '全部', value: 'all' },
  { label: '招聘中', value: 'OPEN' },
  { label: '已关闭', value: 'CLOSED' },
]
const statusTab = computed({
  get: () => queryParams.status || 'all',
  set: (value: string | number) => {
    const next = String(value)
    queryParams.status = next === 'all' ? undefined : next
    loadData()
  },
})

/** P1：站点内按查看语言与译文四态筛选；选站点后先不强制语言档，选语言才切语言模式（旧调用口径不破） */
const siteOptions = ref<Array<{ id: number; name: string; primary?: boolean; defaultLocale?: string; enabledLocales?: string[] }>>([])
const siteFilter = ref<number | undefined>(undefined)
/** 表单默认站点：优先当前筛选站点，其次主站，最后第一套可选站 */
function defaultFormSiteId(): number | undefined {
  return siteFilter.value ?? siteOptions.value.find(s => s.primary)?.id ?? siteOptions.value[0]?.id
}
const localeFilter = ref('')
const translationStateFilter = ref('ok')
const localeSummary = ref<Record<string, number>>({})
const currentSiteLocale = computed(() => {
  const site = siteOptions.value.find(s => s.id === siteFilter.value)
  const enabled = site?.enabledLocales ?? []
  return { defaultLocale: site?.defaultLocale || enabled[0] || '', enabledLocales: enabled }
})

async function loadSiteOptions() {
  try {
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows.filter((s: any) => s?.id != null).map((s: any) => {
      const enabledLocales = Array.isArray(s.enabledLocales)
        ? s.enabledLocales.map((x: any) => String(x).trim()).filter(Boolean)
        : String(s.enabledLocales || '').split(',').map((x: string) => x.trim()).filter(Boolean)
      return {
        id: Number(s.id),
        name: String(s.name || s.code || s.id),
        primary: s.primary === true,
        defaultLocale: String(s.defaultLocale || enabledLocales[0] || '').trim(),
        enabledLocales,
      }
    })
  } catch {
    siteOptions.value = []
  }
}

function onSiteFilterChange(value: unknown) {
  siteFilter.value = value == null || value === '' ? undefined : Number(value)
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  pagination.page = 1
  loadData()
}

function onLocaleChange(value: string) {
  localeFilter.value = value || ''
  translationStateFilter.value = 'ok'
  pagination.page = 1
  loadData()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  pagination.page = 1
  loadData()
}

async function translateJob(record: JobPost) {
  if (!localeFilter.value) return
  try {
    await portalTranslationApi.translate('job', record.id, localeFilter.value)
    message.success('已触发翻译')
    loadData()
  } catch (error: any) {
    message.error(error?.message || '翻译失败')
  }
}

const pagination = reactive({
  page: 1,
  size: 10,
  total: 0,
})

const jobList = ref<JobPost[]>([])

function formatSalary(record: JobPost): string {
  if (record.salaryMin && record.salaryMax) {
    // 库里 salary_min/max 存的就是元（建表注释：salary_unit MONTHLY-月/YEARLY-年/DAILY-天），
    // 这里以前自创了个 "k"，同一个数在管理端读作 15k、在门户公开页读作 15 元
    return `${record.salaryMin}-${record.salaryMax} 元/月`
  }
  return '面议'
}

function resetJobForm() {
  Object.assign(jobForm, {
    siteId: defaultFormSiteId(),
    title: '',
    jobType: 'full-time',
    salaryMin: 0,
    salaryMax: 0,
    location: '',
    department: '',
    experienceReq: '不限',
    educationReq: '不限',
    description: '',
    requirements: '',
  })
}

function showAddModal() {
  editingJob.value = null
  resetJobForm()
  showJobModal.value = true
}

function editJob(id: number) {
  const job = jobList.value.find((item) => item.id === id)
  if (!job) {
    message.error('职位已不在当前列表，请刷新后重试')
    return
  }
  editingJob.value = job
  Object.assign(jobForm, {
    siteId: job.siteId ?? defaultFormSiteId(),
    title: job.title || '',
    jobType: job.jobType || 'full-time',
    salaryMin: job.salaryMin ?? 0,
    salaryMax: job.salaryMax ?? 0,
    location: job.location || '',
    department: job.department || '',
    experienceReq: job.experienceReq || '不限',
    educationReq: job.educationReq || '不限',
    description: job.description || '',
    requirements: job.requirements || '',
  })
  showJobModal.value = true
}

async function handleSaveJob() {
  if (!jobForm.title?.trim()) {
    message.warning('请输入职位名称')
    return
  }
  if (siteOptions.value.length && !jobForm.siteId) {
    message.warning('请选择所属站点')
    return
  }
  saving.value = true
  try {
    if (editingJob.value) {
      await jobPostApi.update(editingJob.value.id, { ...jobForm })
      message.success('职位已更新')
    } else {
      // 新建不带 status，后端默认 CLOSED；上架是单独动作，避免「一保存就出现在门户上」的错觉
      await jobPostApi.create({ ...jobForm })
      message.success('职位已保存，点「上架」后门户才会展示')
    }
    showJobModal.value = false
    await loadData()
  } catch (error: any) {
    message.error(error?.message || '保存失败')
    logError('portal/job-manage-view', error)
  } finally {
    saving.value = false
  }
}

async function toggleStatus(record: JobPost) {
  const toOpen = record.status !== 'OPEN'
  try {
    await (toOpen ? jobPostApi.publish(record.id) : jobPostApi.close(record.id))
    record.status = toOpen ? 'OPEN' : 'CLOSED'
    message.success(toOpen ? '已上架，门户招聘页现在能看到它' : '已下架')
    loadStats()
  } catch (error: any) {
    message.error(error?.message || '操作失败')
    logError('portal/job-manage-view', error)
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()
const deletePending = deleteGuard.pending
const deleteSheetOpen = ref(false)
const pendingDeleteJob = ref<JobPost | null>(null)

function askDelete(record: JobPost) {
  pendingDeleteJob.value = record
  deleteSheetOpen.value = true
}

function confirmDelete() {
  const target = pendingDeleteJob.value
  if (!target) return
  void handleDelete(target.id)
}

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await jobPostApi.delete(id)
      message.success('删除成功')
      deleteSheetOpen.value = false
      pendingDeleteJob.value = null
      await loadData()
    } catch (error: any) {
      message.error(error?.message || '删除失败')
      logError('portal/job-manage-view', error)
    }
  })
}

async function loadData() {
  loading.value = true
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const params: JobPostQuery = {
      page: pagination.page,
      size: pagination.size,
      status: queryParams.status || undefined,
      jobType: queryParams.jobType || undefined,
      keyword: queryParams.keyword || undefined,
      ...(siteFilter.value ? { siteId: siteFilter.value } : {}),
      ...(siteFilter.value && localeFilter.value
        ? { locale: localeFilter.value, translationState: translationStateFilter.value || 'ok' }
        : {}),
    }
    const result = await jobPostApi.list(params)
    jobList.value = result.records || []
    pagination.total = result.total || 0
    localeSummary.value = siteFilter.value && localeFilter.value ? ((result as any).translationSummary || {}) : {}
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.page)) {
      pagination.page = 1
      await loadData()
      message.info(JUMP_BACK_NOTICE)
      return
    }
    loadStats()
  } catch (error: any) {
    readFailed.value = describeHttpError(error)
    jobList.value = []
    pagination.total = 0
    logError('portal/job-manage-view', error)
  } finally {
    loading.value = false
  }
}

async function loadStats() {
  try {
    const [all, open, closed] = await Promise.all([
      jobPostApi.list({ page: 1, size: 1 }),
      jobPostApi.list({ page: 1, size: 1, status: 'OPEN' }),
      jobPostApi.list({ page: 1, size: 1, status: 'CLOSED' }),
    ])
    stats.totalJobs = all.total || 0
    stats.openJobs = open.total || 0
    stats.closedJobs = closed.total || 0
    statsFailed.value = false
  } catch (error) {
    statsFailed.value = true
    logError('portal/job-manage-view', '加载统计数据失败:', error)
  }
}

function handleSizeChange(_current: number, size: number) {
  pagination.page = 1
  pagination.size = size
  loadData()
}

onMounted(() => {
  loadSiteOptions()
  loadData()
})
</script>

<style scoped lang="less">
.job-manage-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 玻璃工具栏：玻璃只用于工具控件与浮层，内容卡片保持纯白 */
.job-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.job-toolbar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.job-toolbar__locale {
  min-width: 0;

  :deep(.content-locale-filter) {
    margin-bottom: 0;
    padding: 8px 10px;
    background: var(--ui-surface);
    border-color: var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }
}

.toolbar-search {
  width: min(240px, 100%);

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-input::placeholder) {
    color: var(--ui-placeholder);
  }

  :deep(.ant-input-group-addon .ant-btn) {
    height: var(--ui-control-height-md);
    font-size: var(--ui-font-caption);
    border-radius: 0 var(--ui-radius-btn) var(--ui-radius-btn) 0;
  }
}

.toolbar-select {
  width: 150px;

  :deep(.ant-select-selector) {
    height: var(--ui-control-height-md) !important;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-btn) !important;
    box-shadow: var(--ui-shadow-control);
  }
}

.toolbar-spacer {
  flex: 1;
  min-width: 0;
}

.create-primary.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

.job-count {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.job-list-wrap {
  min-width: 0;
}

/* 纯白内容卡：空态 / 读失败也放在同一张白卡里，不把「读失败」演成「没有」 */
.job-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  padding: 18px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.job-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 紧凑职位卡：职位名 / 部门 / 地点 / 发布时间 / 上线开关 / 行尾更多菜单 */
.job-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    border-color var(--ui-dur-fast) ease;

  &:hover,
  &:focus-within {
    border-color: color-mix(in srgb, var(--ui-accent) 24%, transparent);
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-2px);
  }
}

.job-card__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.job-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
}

.job-card__title {
  min-width: 0;
  max-width: 100%;
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.locale-state-inline {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  line-height: 1;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.job-status-pill {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.is-open {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 10%, transparent);
  }

  &.is-closed {
    color: var(--ui-label-2);
  }
}

.job-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
}

.job-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.job-meta-label {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.job-chip {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 8px;
  border-radius: var(--ui-radius-pill);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}

.job-chip--dept {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
}

.salary-text {
  color: var(--ui-danger-text);
  font-weight: 500;
}

.job-card__side {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

/* 上线开关：滑动 */
.job-switch {
  position: relative;
  flex: none;
  width: 38px;
  height: 22px;
  padding: 0;
  background: var(--ui-fill-strong);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-pill);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &__knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    background: var(--ui-surface);
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(31, 64, 120, 0.24);
    transition: transform var(--ui-dur-popover) var(--ui-ease-spring);
  }

  &.is-on {
    background: var(--ui-accent);
    border-color: var(--ui-accent);
  }

  &.is-on &__knob {
    transform: translateX(16px);
  }

  &:hover {
    border-color: var(--ui-accent);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.job-more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--ui-label-2);
  font-size: 14px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.job-menu {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px;
}

.job-menu__item {
  display: block;
  width: 100%;
  padding: 6px 9px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1.4;
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    outline: none;
  }

  &.is-danger {
    color: var(--ui-danger-text);

    &:hover {
      background: color-mix(in srgb, var(--ui-danger-text) 10%, transparent);
    }
  }
}

.job-pager {
  display: flex;
  justify-content: flex-end;
}

/* 新职位卡片淡入 / 移除淡出 */
.job-card-enter-active {
  transition:
    opacity var(--ui-dur-popover) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);
}

.job-card-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.job-card-leave-active {
  transition: opacity var(--ui-dur-fast) ease;
}

.job-card-leave-to {
  opacity: 0;
}

/* 抽屉里的职位表单 */
.job-form {
  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item-label) {
    padding-bottom: 4px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-number),
  :deep(.ant-select-selector),
  :deep(textarea.ant-input) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input-number),
  :deep(.ant-select) {
    width: 100%;
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused),
  :deep(.ant-input-number-focused),
  :deep(.ant-select-focused .ant-select-selector),
  :deep(textarea.ant-input:focus) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.job-drawer-foot {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sheet-text,
.sheet-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.sheet-note {
  color: var(--ui-label);
}

@media (max-width: 720px) {
  .job-card {
    flex-direction: column;
    align-items: stretch;
  }

  .job-card__side {
    justify-content: flex-end;
  }

  .toolbar-search {
    width: 100%;
  }

  .toolbar-select {
    flex: 1 1 140px;
    width: auto;
  }

  .toolbar-spacer {
    display: none;
  }

  .create-primary.ant-btn {
    margin-left: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .job-card,
  .job-switch,
  .job-switch__knob,
  .job-card-enter-active,
  .job-card-leave-active {
    transition: none;
  }

  .job-card:hover,
  .job-card:focus-within {
    transform: none;
  }
}
</style>
