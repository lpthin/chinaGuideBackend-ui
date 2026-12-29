<template>
  <div class="case-manage-page">
    <PageTitle />
    <!-- 没选定客户：这一屏的统计与案例都按客户记，前置条件只占一行灰字（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading">
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-primary-soft); color: var(--admin-primary)">
                <TrophyOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.total) }}</div>
                <div class="stat-title">案例总数</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-success-bg); color: var(--admin-success-text)">
                <EyeOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.totalViews) }}</div>
                <div class="stat-title">总浏览量</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-warning-text)">
                <TagOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.industryCount) }}</div>
                <div class="stat-title">行业数</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card :bordered="false">
        <!-- 筛选原塞在卡片 #title 槽（.ant-card-head-title 是 overflow:hidden，窄容器被裁切堆行），改用 FilterBar：筛选靠左、动作靠右 -->
        <filter-bar>
          <a-select
            v-if="siteOptions.length"
            :value="siteFilter"
            style="width: 160px"
            placeholder="全部站点"
            allow-clear
            @change="onSiteFilterChange"
          >
            <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">{{ s.name }}</a-select-option>
          </a-select>
          <a-select
            v-model:value="queryParams.industry"
            style="width: 150px"
            placeholder="选择行业"
            allowClear
            @change="handleQueryChange"
          >
            <a-select-option value="finance">金融科技</a-select-option>
            <a-select-option value="ecommerce">电子商务</a-select-option>
            <a-select-option value="education">在线教育</a-select-option>
            <a-select-option value="health">医疗健康</a-select-option>
            <a-select-option value="manufacture">智能制造</a-select-option>
          </a-select>
          <a-select
            v-model:value="queryParams.status"
            style="width: 120px"
            placeholder="状态"
            allowClear
            @change="handleQueryChange"
          >
            <a-select-option value="PUBLISHED">已发布</a-select-option>
            <a-select-option value="DRAFT">草稿</a-select-option>
          </a-select>
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索案例名称/客户名称"
            style="width: 280px"
            enter-button
            @search="handleQueryChange"
          />
          <template #actions>
            <a-space>
              <a-button v-if="canManage" type="primary" :disabled="requestedTenantId === null" @click="showAddModal">
                <template #icon><PlusOutlined /></template>
                新建案例
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <content-locale-filter
          v-if="siteOptions.length && siteFilter"
          :site-id="siteFilter ?? null"
          :locale="localeFilter"
          :translation-state="translationStateFilter"
          :default-locale="currentSiteLocale.defaultLocale"
          :enabled-locales="currentSiteLocale.enabledLocales"
          :summary="localeSummary"
          @update:locale="onLocaleChange"
          @update:translation-state="onTranslationStateChange"
        />

        <!-- 后端这五张口（新增/编辑/删除/批量删除/AI 起草）挂的是 operation:case:manage，
             缺码的人只摆「查看」；不说这句等于让人以为页面坏了 -->
        <a-alert v-if="!canManage" type="info" show-icon style="margin-bottom: 12px"
                 message="这个账号只有查看案例的权限（operation:case:view）"
                 description="新建、编辑、删除和 AI 起草要 operation:case:manage，找有权限的同事或在角色页把这个码发给这个账号。" />

        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="caseList"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
        >
          <!-- 没行的那一句只认后端，话术在 EmptyListHint 与后端词表各一份（M-P53 拍板「只保人会看错的屏」）。
               「真的没有」那一档下面摆的就是这一屏本就有的「新建案例」，同一条权限码守卫 -->
          <template #emptyText>
            <empty-list-hint
              :loading="tableLoading"
              :read-failed="readFailed"
              :retry="loadCaseList"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :not-sent="notSentLine"
              :can-create="canManage && requestedTenantId !== null"
              create-label="新建案例"
              @create="showAddModal"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <div class="case-name">
                <img v-if="record.customerLogo" :src="record.customerLogo" class="case-logo" />
                <div class="case-logo-placeholder" v-else>{{ record.customerName?.charAt(0) }}</div>
                <div style="flex: 1; margin-left: 12px">
                  <div class="case-title">
                    {{ record.titleInLocale || record.title }}
                    <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
                    <DemoFlag :is-demo="record.isDemo" />
                  </div>
                  <div class="case-client">{{ record.customerName }}</div>
                </div>
              </div>
            </template>
            <template v-if="column.key === 'industry'">
              <a-tag color="blue">{{ getIndustryName(record.industry) }}</a-tag>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusName(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'viewCount'">
              {{ formatNumber(record.viewCount) }}
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDate(record.createdAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="viewDetail(record)">查看</a-button>
                <template v-if="canManage">
                  <a-button type="link" size="small" @click="editCase(record)">编辑</a-button>
                  <a-button
                    v-if="siteFilter && localeFilter && (record.translationState === 'missing' || record.translationState === 'failed')"
                    type="link"
                    size="small"
                    @click="translateCase(record)"
                  >去翻译</a-button>
                  <a-button type="link" size="small" @click="openDraftModal(record)">AI 起草</a-button>
                  <a-button type="link" size="small" danger @click="handleDelete(record.id)">删除</a-button>
                </template>
              </a-space>
            </template>
          </template>
        </DataTable>
      </a-card>
    </a-spin>

    <!-- 新增/编辑弹窗 -->
    <a-modal
      v-model:open="modalVisible"
      :title="isEdit ? '编辑案例' : '新建案例'"
      width="720px"
      @ok="handleSave"
      @cancel="modalVisible = false"
    >
      <a-form :model="editForm" layout="vertical">
        <a-form-item v-if="siteOptions.length" label="所属站点" required>
          <a-select v-model:value="editForm.siteId" placeholder="选择所属站点">
            <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
              {{ s.name }}{{ s.primary ? '（主站）' : '' }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="客户名称" required>
              <a-input v-model:value="editForm.customerName" placeholder="请输入客户名称" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="所属行业">
              <a-select v-model:value="editForm.industry" placeholder="选择行业">
                <a-select-option value="finance">金融科技</a-select-option>
                <a-select-option value="ecommerce">电子商务</a-select-option>
                <a-select-option value="education">在线教育</a-select-option>
                <a-select-option value="health">医疗健康</a-select-option>
                <a-select-option value="manufacture">智能制造</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="案例标题" required>
          <a-input v-model:value="editForm.title" placeholder="请输入案例标题" />
        </a-form-item>
        <a-form-item label="案例摘要">
          <a-textarea v-model:value="editForm.summary" :rows="3" placeholder="请输入案例摘要" />
        </a-form-item>
        <a-form-item label="案例内容">
          <a-textarea v-model:value="editForm.content" :rows="6" placeholder="请输入案例详细内容" />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="客户Logo">
              <MediaImagePicker v-model="editForm.customerLogo" size="small" placeholder="客户 Logo，可留空" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="封面图片">
              <MediaImagePicker v-model="editForm.coverImage" size="small" placeholder="案例列表与门户 case-card 用的那张图" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="标签">
              <a-input v-model:value="editForm.tags" placeholder="多个标签用逗号分隔" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="状态">
              <a-select v-model:value="editForm.status">
                <a-select-option value="PUBLISHED">已发布</a-select-option>
                <a-select-option value="DRAFT">草稿</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="排序">
          <a-input-number v-model:value="editForm.sort" :min="0" style="width: 200px" />
        </a-form-item>
        <a-alert
          v-if="isEdit"
          type="info"
          show-icon
          message="对外 SEO 三件套不在这里改：这一组列由列表行的「AI 起草」写入，改正文与状态都不会动它"
        />
      </a-form>
    </a-modal>

    <!--
      AI 起草弹窗。顺序是刻意的：先把预估拿到手才让勾确认，勾了才让点确定——
      与改版工单、巡检建议那两条花钱的路同一个口径（决策 D4：执行前给租户看预计消耗）。
    -->
    <a-modal
      v-model:open="draftVisible"
      title="让 AI 重写这一条案例"
      width="640px"
      :confirm-loading="drafting"
      :ok-button-props="{ disabled: !estimate || !draftConfirmed }"
      @ok="runAiDraft"
      @cancel="draftVisible = false"
    >
      <a-spin :spinning="estimateLoading">
        <a-alert
          v-if="!estimate"
          type="info"
          show-icon
          message="正在估算这一条的 Token 消耗（这一步一次模型都不调，不花钱）"
        />
        <template v-else>
          <a-alert
            type="info"
            show-icon
            :message="`预计 ${estimate.estimatedTokens} Token，本站剩余配额 ${estimate.remainingTokens} Token`"
            :description="estimate.notice || (estimate.aiDraftEnabled ? null : '案例 AI 起草当前未开启（后端配置），确认也不会调用模型')"
          />
          <!-- 这一个数怎么量出来的（后端 TokenYardstick 一处给）：字数尺的下界，不是账单 -->
          <TokenBasisNote :text="estimate.tokenBasis" />
          <p class="draft-scope">
            确定后会覆盖这一条的<b>标题、摘要、正文与 SEO 三件套</b>；已发布的案例在门户上立刻换成新文案。
            状态、对外时间与浏览量都不动，所以草稿不会因为按了这个按钮就自己上线。
          </p>
          <a-form-item label="这一轮的额外要求（可空）">
            <a-textarea
              v-model:value="draftInstruction"
              :rows="3"
              placeholder="例如：把复查那一段写细一点；不要出现具体费用与地址"
            />
          </a-form-item>
          <a-checkbox v-model:checked="draftConfirmed">我确认消耗 Token 配额并覆盖当前文案</a-checkbox>
        </template>
      </a-spin>
    </a-modal>

    <!-- 只读详情弹窗 -->
    <a-modal v-model:open="detailVisible" title="案例详情" :footer="null" width="680px">
      <a-descriptions v-if="detailCase" :column="1" bordered size="small">
        <a-descriptions-item label="案例标题">{{ detailCase.title || '-' }}</a-descriptions-item>
        <a-descriptions-item label="客户名称">{{ detailCase.customerName || '-' }}</a-descriptions-item>
        <a-descriptions-item label="所属行业">
          {{ detailCase.industry ? getIndustryName(detailCase.industry) : '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="状态">
          <a-tag :color="getStatusColor(detailCase.status)">{{ getStatusName(detailCase.status) }}</a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="标签">{{ detailCase.tags || '-' }}</a-descriptions-item>
        <a-descriptions-item label="浏览量">{{ formatNumber(detailCase.viewCount) }}</a-descriptions-item>
        <a-descriptions-item label="案例摘要">{{ detailCase.summary || '-' }}</a-descriptions-item>
        <a-descriptions-item label="案例内容">
          <div class="detail-content">{{ detailCase.content || '-' }}</div>
        </a-descriptions-item>
        <a-descriptions-item label="封面图">
          <img v-if="detailCase.coverImage" :src="detailCase.coverImage" class="detail-cover" />
          <span v-else>-</span>
        </a-descriptions-item>
        <a-descriptions-item label="SEO 标题">
          {{ detailCase.seoTitle || '（未填，门户这一页退回案例标题）' }}
        </a-descriptions-item>
        <a-descriptions-item label="SEO 描述">
          {{ detailCase.seoDescription || '（未填，门户这一页退回案例摘要）' }}
        </a-descriptions-item>
        <a-descriptions-item label="SEO 关键词">
          {{ detailCase.seoKeywords || '（未填。关键词没有退回来源：库里没填就是不填）' }}
        </a-descriptions-item>
        <a-descriptions-item label="详情页结构化数据">
          <pre v-if="detailCase.schemaJson" class="detail-schema">{{ detailCase.schemaJson }}</pre>
          <span v-else>（未填，首包不输出 schema）</span>
        </a-descriptions-item>
        <a-descriptions-item label="创建时间">{{ formatDateTime(detailCase.createdAt) }}</a-descriptions-item>
        <a-descriptions-item label="更新时间">{{ formatDateTime(detailCase.updatedAt) }}</a-descriptions-item>
      </a-descriptions>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import notification from 'ant-design-vue/es/notification'
import {
  TrophyOutlined,
  EyeOutlined,
  TagOutlined,
  PlusOutlined,
} from '@ant-design/icons-vue'
import { customerCaseApi } from '../../api/operation'
import { portalSitesApi } from '../../api/portalSites'
import { portalTranslationApi } from '../../api/portalTranslations'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
import { localeStateText } from '../../utils/localeStamps'
import type { CaseDraftEstimate } from '../../api/operation'
import type { CustomerCase, CustomerCaseForm } from '../../types/operation'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime, formatNumber } from '../../utils/format'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DemoFlag from '../../components/DemoFlag.vue'
import MediaImagePicker from '../../components/MediaImagePicker.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

// 超管要选定一家客户才发请求；原来这里用「没选就退回 1 号家」，案例的读、写、删除都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的案例。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的案例。`
})

const notSentLine = ref('')

/** 会改内容或会花租户钱的那五张口在后端要这个码；界面跟着它摆不摆把手，与路由的 view 码同一分法 */
const canManage = computed(() => authStore.hasPermission('operation:case:manage'))

const loading = ref(false)
const tableLoading = ref(false)
const modalVisible = ref(false)
const isEdit = ref(false)
const detailVisible = ref(false)
const detailCase = ref<CustomerCase | null>(null)

// AI 起草这一条案例的那扇弹窗
const draftVisible = ref(false)
const drafting = ref(false)
const estimateLoading = ref(false)
const draftTarget = ref<CustomerCase | null>(null)
const estimate = ref<CaseDraftEstimate | null>(null)
const draftConfirmed = ref(false)
const draftInstruction = ref('')

// 服务端全量统计，空态如实展示 0/'-'
const stats = reactive({
  total: null as number | null,
  totalViews: null as number | null,
  industryCount: null as number | null,
})

const queryParams = reactive({
  industry: undefined as string | undefined,
  status: undefined as string | undefined,
  keyword: '',
})

/** P1 语言筛选：站点 + 查看语言 + 四态；未选语言时保持旧列表口径 */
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
  handleQueryChange()
}

function onLocaleChange(value: string) {
  localeFilter.value = value || ''
  translationStateFilter.value = 'ok'
  handleQueryChange()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  handleQueryChange()
}

async function translateCase(record: CustomerCase) {
  if (!localeFilter.value) return
  try {
    await portalTranslationApi.translate('case', record.id, localeFilter.value)
    message.success('已触发翻译')
    loadCaseList()
  } catch (error) {
    message.error(describeHttpError(error))
  }
}

const paginationConfig = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (page: number, pageSize: number) => {
    paginationConfig.current = page
    paginationConfig.pageSize = pageSize
    loadCaseList()
  },
})

// 条件一改就回第一页重新取：留着旧页码，人看到的是「改了条件、列表还是老那一页」，会以为筛选没生效
function handleQueryChange() {
  paginationConfig.current = 1
  loadCaseList()
}

const columns = [
  { title: '案例信息', key: 'name', width: 280 },
  { title: '行业', key: 'industry', width: 120 },
  { title: '服务内容', dataIndex: 'summary', key: 'summary', width: 200 },
  { title: '浏览量', dataIndex: 'viewCount', key: 'viewCount', width: 100, align: 'center' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 250 },
]

const caseList = ref<CustomerCase[]>([])
/** 空态那句成因与「后端答了哪一种空」，话术的唯一出处在后端，界面只存不回抄 */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
/** 这一发读失败了（它和「没行」是两件事，混在一起就是谎报） */
const readFailed = ref('')

const editForm = reactive<CustomerCaseForm>({
  tenantId: 0,
  siteId: undefined,
  customerName: '',
  customerLogo: '',
  industry: '',
  title: '',
  summary: '',
  content: '',
  coverImage: '',
  tags: '',
  sort: 0,
  status: 'draft',
})

function getIndustryName(industry: string): string {
  const nameMap: Record<string, string> = {
    finance: '金融科技',
    ecommerce: '电子商务',
    education: '在线教育',
    health: '医疗健康',
    manufacture: '智能制造',
  }
  return nameMap[industry] || industry
}

function getStatusColor(status: string): string {
  // 后端落库前统一转大写，这里必须按大写匹配，否则表格里永远显示原始码值
  const colorMap: Record<string, string> = {
    PUBLISHED: 'green',
    DRAFT: 'default',
  }
  return colorMap[status] || 'default'
}

function getStatusName(status: string): string {
  const nameMap: Record<string, string> = {
    PUBLISHED: '已发布',
    DRAFT: '草稿',
  }
  return nameMap[status] || status
}

async function loadCaseList() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户：不发这一发，把上一家的行与总条数一起清掉，并说清「一条都不是」
    caseList.value = []
    paginationConfig.total = 0
    emptyLine.value = ''
    emptyReason.value = null
    readFailed.value = ''
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，案例这一发没发出去，所以这里一条都不是（不是「这一家没有案例」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，案例这一发没发出去，所以这里一条都不是。'
    tableLoading.value = false
    return
  }
  notSentLine.value = ''
  tableLoading.value = true
  // 每一发先把自己擦干净：留着上一轮那句成因，失败的那一发就会念成上一轮的空态
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: any = {
      tenantId,
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    if (queryParams.industry) params.industry = queryParams.industry
    if (queryParams.status) params.status = queryParams.status
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (siteFilter.value) params.siteId = siteFilter.value
    if (siteFilter.value && localeFilter.value) {
      params.locale = localeFilter.value
      params.translationState = translationStateFilter.value || 'ok'
    }

    const res = await customerCaseApi.list(params)
    caseList.value = res.records || []
    paginationConfig.total = res.total || 0
    localeSummary.value = siteFilter.value && localeFilter.value ? ((res as any).translationSummary || {}) : {}
    emptyLine.value = res.emptyLine || ''
    emptyReason.value = asEmptyReason(res.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：人多半是要看这一档的案例，所以界面自己翻回第一页再读一遍。
    // 判据要 current>1，所以回到第一页那一发不可能再触发它——最多多发一发，不会来回跳。
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadCaseList()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
    logError('operation/case-manage-view', error)
    caseList.value = []
  } finally {
    tableLoading.value = false
  }
}

async function loadStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    stats.total = null
    stats.totalViews = null
    stats.industryCount = null
    return
  }
  try {
    const res = await customerCaseApi.statistics(tenantId)
    stats.total = res.total
    stats.totalViews = res.totalViews
    stats.industryCount = res.industryCount
  } catch (error) {
    logError('operation/case-manage-view', 'Failed to load case statistics:', error)
    stats.total = null
    stats.totalViews = null
    stats.industryCount = null
  }
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    logError('operation/case-manage-view', error)
  } finally {
    loading.value = false
  }
}

function showAddModal() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，新建这一发没发出去。请在右上角选一家客户。')
    return
  }
  isEdit.value = false
  resetForm()
  modalVisible.value = true
}

function editCase(record: CustomerCase) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，改案例这一发没发出去。请在右上角选一家客户。')
    return
  }
  isEdit.value = true
  Object.assign(editForm, {
    id: record.id,
    tenantId: record.tenantId,
    siteId: record.siteId ?? defaultFormSiteId(),
    customerName: record.customerName,
    customerLogo: record.customerLogo,
    industry: record.industry,
    title: record.title,
    summary: record.summary,
    content: record.content,
    coverImage: record.coverImage,
    tags: record.tags,
    sort: record.sort,
    status: record.status,
  })
  modalVisible.value = true
}

function viewDetail(record: CustomerCase) {
  detailCase.value = record
  detailVisible.value = true
}

/** 打开这扇窗时只做一件事：取预估。这一发一次模型都不调，所以不存在「顺手把钱花了」 */
async function openDraftModal(record: CustomerCase) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，AI 起草这一发没发出去（也没花钱）。请在右上角选一家客户。')
    return
  }
  draftTarget.value = record
  estimate.value = null
  draftConfirmed.value = false
  draftInstruction.value = ''
  draftVisible.value = true
  estimateLoading.value = true
  try {
    estimate.value = await customerCaseApi.estimateAiDraft(record.id)
  } catch (error) {
    message.error(`预估失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    estimateLoading.value = false
  }
}

async function runAiDraft() {
  const target = draftTarget.value
  if (!target || !estimate.value || !draftConfirmed.value || drafting.value) return
  drafting.value = true
  try {
    const result = await customerCaseApi.aiDraft(
      target.id,
      true,
      draftInstruction.value.trim() || undefined,
    )
    draftVisible.value = false
    message.success(
      `AI 已重写这一条案例：第 ${result.attempts} 版可用，本次扣 ${result.tokensCharged} Token（留档 #${result.draftId}）`,
    )
    // 门禁 4 的 warn 档不拦落地，但「疑似照抄参考站 / 引用了外部素材」必须让人看见，不能吞掉
    if (result.warnings?.length) {
      notification.warning({
        message: 'AI 产出的素材来源提示',
        description: result.warnings.join('；'),
        duration: 0,
      })
    }
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    // 被门禁拦下的那些轮一次都不扣配额，所以这里不需要任何补偿动作
    message.error(`AI 起草失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    drafting.value = false
  }
}

function resetForm() {
  const tenantId = requestedTenantId.value
  editForm.id = undefined
  editForm.tenantId = tenantId ?? 0
  editForm.siteId = defaultFormSiteId()
  editForm.customerName = ''
  editForm.customerLogo = ''
  editForm.industry = ''
  editForm.title = ''
  editForm.summary = ''
  editForm.content = ''
  editForm.coverImage = ''
  editForm.tags = ''
  editForm.sort = 0
  editForm.status = 'draft'
}

async function handleSave() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，保存这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (siteOptions.value.length && !editForm.siteId) {
    message.warning('请选择所属站点')
    return
  }
  try {
    if (isEdit.value && editForm.id) {
      await customerCaseApi.update(editForm.id, editForm)
      message.success('更新成功')
    } else {
      await customerCaseApi.create(editForm)
      message.success('创建成功')
    }
    modalVisible.value = false
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，删除这一发没发出去。请在右上角选一家客户。')
      return
    }
    Modal.confirm({
      title: '确定要删除这个案例吗？',
      onOk: async () => {
        try {
          await customerCaseApi.delete(id)
          message.success('删除成功')
          await Promise.all([loadCaseList(), loadStats()])
        } catch (error) {
          message.error(`删除失败：${describeHttpError(error)}`)
          logError('operation/case-manage-view', error)
        }
      },
    })
  })
}

watch(requestedTenantId, () => {
  siteFilter.value = undefined
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  loadSiteOptions()
  loadAll()
})

/** 从 SEO 诊断台「去修改」带 edit=案例id 进来：读到案例就直接开编辑弹窗（不在第一页时按 id 取详情） */
async function openEditFromQuery() {
  const editId = Number(route.query.edit)
  if (!Number.isFinite(editId) || editId <= 0) return
  if (requestedTenantId.value === null) return
  const inList = caseList.value.find(item => item.id === editId)
  const target = inList || await customerCaseApi.get(editId).catch(() => null)
  if (target) editCase(target)
  const rest = { ...route.query }
  delete rest.edit
  void router.replace({ query: rest })
}

onMounted(async () => {
  loadSiteOptions()
  await loadAll()
  await openEditFromQuery()
})
</script>

<style scoped lang="less">
.case-manage-page {
  width: 100%;
}

.scope-alert {
  margin-bottom: 16px;
}

/* 前置条件说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.stat-card {
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stat-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  color: #fff;
}

.stat-info {
  flex: 1;
}

.stat-value {
  font-size: var(--admin-font-size-display);
  font-weight: 600;
  color: var(--admin-text-primary);
  line-height: 1.2;
}

.stat-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-muted);
  margin-top: 4px;
}

.case-name {
  display: flex;
  align-items: center;
}

.case-logo {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid var(--admin-border-soft);
}

.case-logo-placeholder {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--admin-primary) 0%, var(--admin-primary-2) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 600;
  color: #fff;
}

.locale-state-inline {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 18px;
  color: #1d39c4;
  background: rgba(29, 57, 196, 0.08);
}

.case-title {
  font-size: var(--admin-font-size-body);
  font-weight: 500;
  color: var(--admin-text-primary);
  margin-bottom: 4px;
}

.case-client {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.detail-content {
  max-height: 240px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.detail-cover {
  max-width: 200px;
  border-radius: 6px;
}

.detail-schema {
  margin: 0;
  max-height: 180px;
  overflow-y: auto;
  font-size: var(--admin-font-size-caption);
  white-space: pre-wrap;
  word-break: break-all;
}

.draft-scope {
  margin: 12px 0;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 1.6;
}
</style>
