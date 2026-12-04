<template>
  <div class="article-template-manage-page">
    <PageTitle />
    <a-spin :spinning="loading">
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-ai-bg); color: var(--admin-ai-text)">
                <FileTextOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.totalCount }}</div>
                <div class="stat-title">总模板数</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-primary-soft); color: var(--admin-primary)">
                <SettingOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.systemCount }}</div>
                <div class="stat-title">系统模板</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-burn-text)">
                <FireOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.hotKeywordCount }}</div>
                <div class="stat-title">热词模板</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-success-bg); color: var(--admin-success-text)">
                <TrophyOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.caseCount }}</div>
                <div class="stat-title">案例模板</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card :bordered="false">
        <template #title>
          <!-- 屏名已经念过一遍，这里只说这张卡装着什么 -->
          <span>模板列表</span>
        </template>

        <!-- 整排筛选/动作原先挤在卡片 #extra，移入卡体第一行的 FilterBar -->
        <filter-bar>
          <a-select
            v-model:value="queryParams.templateType"
            style="width: 140px"
            placeholder="模板类型"
            allowClear
            @change="loadTemplates"
          >
            <a-select-option
              v-for="t in typeOptions"
              :key="t.value"
              :value="t.value"
            >
              {{ t.label }}
            </a-select-option>
          </a-select>
          <a-select
            v-model:value="queryParams.category"
            style="width: 140px"
            placeholder="分类筛选"
            allowClear
            @change="loadTemplates"
          >
            <a-select-option
              v-for="c in categoryOptions"
              :key="c.value"
              :value="c.value"
            >
              {{ c.label }}
            </a-select-option>
          </a-select>
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索模板"
            style="width: 240px"
            enter-button
            @search="loadTemplates"
          />
          <a-radio-group v-model:value="viewMode" button-style="solid">
            <a-radio-button value="list">
              <template #icon><UnorderedListOutlined /></template>
              列表
            </a-radio-button>
            <a-radio-button value="card">
              <template #icon><AppstoreOutlined /></template>
              卡片
            </a-radio-button>
          </a-radio-group>
          <template #actions>
            <a-space>
              <a-button type="primary" @click="openModal()">
                <template #icon><PlusOutlined /></template>
                新建模板
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <div v-show="viewMode === 'list'">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="columns"
            :data-source="templateList"
            :pagination="paginationConfig"
            :row-key="(record: any) => record.id"
            :error="templateError"
            :retry="loadTemplates"
            @change="handleTableChange"
          >
            <!-- 这一屏的空从前只有一句写死的「暂无模板」：「这一家真的一个模板都没有」「这一页翻过了头」
                 「这一发读失败」「上一批的行还挂着」四种念法长成一个样（M-P86）。
                 新建的入口只在「真的没有」那一档摆：读不到与翻过头都不是「这一档还空着」。 -->
            <template #emptyText>
              <empty-list-hint
                :loading="loading"
                :read-failed="readFailed"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
                can-create
                create-label="新建模板"
                @create="openModal()"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'type'">
                <a-tag :color="getTypeColor(record.type)">
                  {{ getTypeLabel(record.type) }}
                </a-tag>
              </template>
              <template v-if="column.key === 'category'">
                {{ getCategoryLabel(record.category) }}
              </template>
              <template v-if="column.key === 'status'">
                <a-tag :color="record.status === 'active' ? 'green' : 'default'">
                  {{ record.status === 'active' ? '启用' : '停用' }}
                </a-tag>
              </template>
              <template v-if="column.key === 'useCount'">
                <span class="use-count">{{ record.useCount }} 次</span>
              </template>
              <template v-if="column.key === 'actions'">
                <a-space>
                  <a-button type="link" size="small" @click="handleClone(record)">
                    复制
                  </a-button>
                  <a-button type="link" size="small" @click="openModal(record)">
                    编辑
                  </a-button>
                  <a-button type="link" size="small" @click="viewVersions(record)">
                    版本
                  </a-button>
                  <a-popconfirm
                    title="确定要删除这个模板吗？"
                    @confirm="handleDelete(record.id)"
                  >
                    <a-button type="link" size="small" danger>删除</a-button>
                  </a-popconfirm>
                </a-space>
              </template>
            </template>
          </DataTable>
        </div>

        <div v-show="viewMode === 'card'" class="card-view">
          <a-row :gutter="16">
            <a-col :span="8" v-for="item in templateList" :key="item.id">
              <a-card class="template-card" hoverable :bordered="false">
                <div class="card-header">
                  <div class="card-title">{{ item.name }}</div>
                  <a-tag :color="getTypeColor(item.type)" class="card-type-tag">
                    {{ getTypeLabel(item.type) }}
                  </a-tag>
                </div>
                <div class="card-desc">{{ item.description }}</div>
                <div class="card-meta">
                  <span class="meta-item">
                    <span class="meta-label">版本：</span>
                    <span class="meta-value">v{{ item.version }}</span>
                  </span>
                  <span class="meta-item">
                    <span class="meta-label">使用：</span>
                    <span class="meta-value">{{ item.useCount }}次</span>
                  </span>
                </div>
                <div class="card-variables">
                  <span class="vars-label">变量：</span>
                  <a-tag
                    v-for="v in item.variables?.slice(0, 3)"
                    :key="v.name"
                    color="blue"
                    style="margin-bottom: 4px"
                  >
                    {{ v.label }}
                  </a-tag>
                  <span v-if="item.variables?.length > 3" class="more-vars">
                    +{{ item.variables.length - 3 }}
                  </span>
                </div>
                <div class="card-footer">
                  <a-space>
                    <a-button type="primary" size="small" @click="openModal(item)">
                      编辑
                    </a-button>
                    <a-dropdown>
                      <a-button size="small">
                        <template #icon><MoreOutlined /></template>
                      </a-button>
                      <template #overlay>
                        <a-menu>
                          <a-menu-item @click="handleClone(item)">
                            <CopyOutlined /> 复制模板
                          </a-menu-item>
                          <a-menu-item @click="viewVersions(item)">
                            <HistoryOutlined /> 版本历史
                          </a-menu-item>
                          <a-menu-divider />
                          <a-menu-item danger @click="handleDelete(item.id)">
                            <DeleteOutlined /> 删除
                          </a-menu-item>
                        </a-menu>
                      </template>
                    </a-dropdown>
                  </a-space>
                </div>
              </a-card>
            </a-col>
          </a-row>
          <!-- 卡片那一档说的是同一张表的同一发读数，所以念法与列表那一档走同一个出处 -->
          <empty-list-hint
            v-if="templateList.length === 0"
            :loading="loading"
            :read-failed="readFailed"
            :retry="loadTemplates"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            can-create
            create-label="新建模板"
            @create="openModal()"
          />
        </div>
      </a-card>
    </a-spin>

    <a-modal
      v-model:open="modalVisible"
      :title="isEdit ? '编辑模板' : '新建模板'"
      :width="900"
      @ok="handleSubmit"
      @cancel="modalVisible = false"
      :confirm-loading="submitLoading"
      destroy-on-close
    >
      <a-form
        :model="formData"
        layout="vertical"
        ref="formRef"
        :label-col="{ span: 6 }"
        :wrapper-col="{ span: 18 }"
      >
        <a-tabs v-model:activeKey="formTab">
          <a-tab-pane key="basic" tab="基础信息">
            <a-form-item label="模板名称" required>
              <a-input v-model:value="formData.name" placeholder="请输入模板名称" />
            </a-form-item>
            <a-form-item label="模板类型" required>
              <a-select v-model:value="formData.type" placeholder="请选择模板类型">
                <a-select-option
                  v-for="t in typeOptions"
                  :key="t.value"
                  :value="t.value"
                >
                  {{ t.label }}
                </a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item label="模板分类" required>
              <a-select v-model:value="formData.category" placeholder="请选择分类">
                <a-select-option
                  v-for="c in categoryOptions"
                  :key="c.value"
                  :value="c.value"
                >
                  {{ c.label }}
                </a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item label="模板描述">
              <a-textarea
                v-model:value="formData.description"
                placeholder="请输入模板描述"
                :rows="3"
              />
            </a-form-item>
            <a-form-item label="状态">
              <a-switch
                :checked="formData.status === 'active'"
                @change="(v: boolean) => formData.status = v ? 'active' : 'inactive'"
                checked-children="启用"
                un-checked-children="停用"
              />
            </a-form-item>
          </a-tab-pane>
          <a-tab-pane key="content" tab="模板内容">
            <a-form-item label="模板内容">
              <a-textarea
                v-model:value="formData.content"
                placeholder="请输入模板内容，使用 {{变量名}} 格式插入变量"
                :rows="12"
                style="font-family: monospace"
              />
            </a-form-item>
            <div class="variable-tips">
              <span class="tips-label">可用变量：</span>
              <a-tag
                v-for="v in formData.variables"
                :key="v.name"
                color="blue"
                style="cursor: pointer"
                @click="insertVariable(v.name)"
              >
                {{ formatVar(v.name) }}
              </a-tag>
            </div>
          </a-tab-pane>
          <a-tab-pane key="variables" tab="变量配置">
            <a-button type="dashed" style="width: 100%; margin-bottom: 12px" @click="addVariable">
              <template #icon><PlusOutlined /></template>
              添加变量
            </a-button>
            <div v-for="(v, index) in formData.variables" :key="v.name" class="variable-item">
              <a-row :gutter="12">
                <a-col :span="5">
                  <a-input v-model:value="v.name" placeholder="变量名" />
                </a-col>
                <a-col :span="5">
                  <a-input v-model:value="v.label" placeholder="显示名称" />
                </a-col>
                <a-col :span="4">
                  <a-select v-model:value="v.type" placeholder="类型">
                    <a-select-option value="string">字符串</a-select-option>
                    <a-select-option value="number">数字</a-select-option>
                    <a-select-option value="boolean">布尔</a-select-option>
                    <a-select-option value="select">下拉选择</a-select-option>
                  </a-select>
                </a-col>
                <a-col :span="6">
                  <a-input v-model:value="v.defaultValue" placeholder="默认值" />
                </a-col>
                <a-col :span="2">
                  <a-checkbox v-model:checked="v.required">必填</a-checkbox>
                </a-col>
                <a-col :span="2">
                  <a-button type="text" danger @click="removeVariable(index)">
                    <DeleteOutlined />
                  </a-button>
                </a-col>
              </a-row>
            </div>
          </a-tab-pane>
          <a-tab-pane key="versions" tab="版本历史" v-if="isEdit">
            <a-timeline>
              <a-timeline-item
                v-for="ver in versionList"
                :key="ver.id"
                :color="ver.version === currentVersion ? 'blue' : 'gray'"
              >
                <div class="version-item">
                  <div class="version-header">
                    <span class="version-tag">v{{ ver.version }}</span>
                    <span class="version-time">{{ formatDateTime(ver.createdAt) }}</span>
                  </div>
                  <div class="version-changelog">{{ ver.versionNote }}</div>
                </div>
              </a-timeline-item>
            </a-timeline>
            <a-empty v-if="versionList.length === 0" description="暂无版本历史" />
          </a-tab-pane>
        </a-tabs>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useAuthStore } from '@/stores/auth'
import {
  FileTextOutlined,
  SettingOutlined,
  FireOutlined,
  TrophyOutlined,
  PlusOutlined,
  UnorderedListOutlined,
  AppstoreOutlined,
  MoreOutlined,
  CopyOutlined,
  HistoryOutlined,
  DeleteOutlined,
} from '@ant-design/icons-vue'
import {
  articleTemplateApi,
  type ArticleTemplate,
  type ArticleTemplateForm,
  type TemplateStats,
  type TemplateType,
  type TemplateVariable,
  type TemplateVersion,
} from '../../api/articleTemplate'
import { formatDateTime } from '@/utils/format'
import { createSubmitGuard } from '@/utils/submitGuard'
import { describeHttpError } from '@/api/http'
import { logError } from '../../utils/errorLog'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

const loading = ref(false)
const submitLoading = ref(false)
const modalVisible = ref(false)
const formTab = ref('basic')
const viewMode = ref<'list' | 'card'>('list')
const isEdit = ref(false)
const formRef = ref()

// 这一格没行时是哪一种空，只认后端回的那两格（M-P86）；读失败是第三件事，单独存
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const templateError = ref<string | null>(null)

const stats = reactive<TemplateStats>({
  totalCount: 0,
  systemCount: 0,
  hotKeywordCount: 0,
  caseCount: 0,
  customCount: 0,
})

// 两只下拉的选项与中文名唯一出处是后端的 /types 与 /categories。
// 这里从前硬编码两份：类型写的是库里没有的 hot_keyword，分类那六档（tech/finance/health/…）
// 在库里全是 0 行——每一档点下去都是「没有」，而库里真有行的那四档根本没让人选（M-P86 实测）。
const typeOptions = ref<{ value: string; label: string }[]>([])
const categoryOptions = ref<{ value: string; label: string }[]>([])

async function loadVocabulary() {
  try {
    const [types, categories] = await Promise.all([
      articleTemplateApi.types(),
      articleTemplateApi.categories(),
    ])
    typeOptions.value = types || []
    categoryOptions.value = categories || []
  } catch (e) {
    logError('article/article-template-manage-view', '加载模板词表失败', e)
    message.error(`加载模板类型与分类词表失败：${describeHttpError(e)}`)
  }
}

/** 类型那一格的中文名：读的是词表那一支，读失败时退化成库里那个原词，不自己编 */
function getTypeLabel(type?: string | null): string {
  if (!type) return '-'
  return typeOptions.value.find(t => t.value === type)?.label || type
}

/** 分类那一格同理：库里存的是英文码，中文名只从 /categories 那一支读 */
function getCategoryLabel(category?: string | null): string {
  if (!category) return '-'
  return categoryOptions.value.find(c => c.value === category)?.label || category
}

const queryParams = reactive({
  // 参数名与后端 @RequestParam 逐字一致：从前发的是 type，后端没人读，点「模板类型」等于没筛
  templateType: null as TemplateType | null,
  category: null as string | null,
  keyword: '',
})

const paginationConfig = reactive({
  current: 1,
  pageSize: 12,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
})

const templateList = ref<ArticleTemplate[]>([])
const versionList = ref<TemplateVersion[]>([])

const currentVersion = ref('')
const editId = ref<number | null>(null)

const formData = reactive({
  name: '',
  type: 'custom',
  category: 'general',
  description: '',
  content: '',
  variables: [] as TemplateVariable[],
  status: 'active',
  version: '',
}) as ArticleTemplateForm & { status: string; version: string }

const columns = [
  { title: '模板名称', dataIndex: 'name', key: 'name', width: 200 },
  { title: '类型', key: 'type', width: 100 },
  { title: '分类', dataIndex: 'category', key: 'category', width: 100 },
  { title: '版本', dataIndex: 'version', key: 'version', width: 100 },
  { title: '使用次数', key: 'useCount', width: 100 },
  { title: '状态', key: 'status', width: 80 },
  { title: '更新时间', dataIndex: 'updatedAt', key: 'updatedAt', width: 180, customRender: ({ text }: any) => formatDateTime(text) },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 280 },
]

// 颜色是这一屏的观感，不进词表；键与后端 /types 那四档对齐（从前这里第一个键写的是 hot_keyword，库里没有）
function getTypeColor(type?: string | null): string {
  const map: Record<string, string> = {
    hotword: 'orange',
    case: 'green',
    system: 'blue',
    custom: 'purple',
  }
  return (type && map[type]) || 'default'
}

async function loadStats() {
  try {
    const data = await articleTemplateApi.stats()
    Object.assign(stats, data)
  } catch (e) {
    logError('article/article-template-manage-view', '加载统计数据失败', e)
  }
}

async function loadTemplates() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  templateError.value = null
  try {
    const data = await articleTemplateApi.list({
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
      templateType: queryParams.templateType || undefined,
      category: queryParams.category || undefined,
      keyword: queryParams.keyword || undefined,
    })
    templateList.value = data.records
    paginationConfig.total = data.total
    emptyLine.value = data.emptyLine || ''
    emptyReason.value = asEmptyReason(data.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadTemplates()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (e) {
    logError('article/article-template-manage-view', '加载模板列表失败', e)
    // 读失败与「这一档没有模板」是两件事：旧行必须清掉，否则界面会把上一批发来的行继续当成这一发的读数
    templateList.value = []
    paginationConfig.total = 0
    readFailed.value = describeHttpError(e)
    templateError.value = (e as { message?: string })?.message || '加载模板列表失败'
  } finally {
    loading.value = false
  }
}

function openModal(record?: ArticleTemplate) {
  isEdit.value = !!record
  formTab.value = 'basic'
  if (record) {
    editId.value = record.id
    currentVersion.value = record.version
    formData.name = record.name
    formData.type = record.type
    formData.category = record.category
    formData.description = record.description
    formData.content = record.content
    formData.variables = JSON.parse(JSON.stringify(record.variables || []))
    formData.status = record.status
    loadVersions(record.id)
  } else {
    editId.value = null
    currentVersion.value = ''
    formData.name = ''
    formData.type = 'custom'
    formData.category = 'general'
    formData.description = ''
    formData.content = ''
    formData.variables = []
    formData.status = 'active'
    versionList.value = []
  }
  modalVisible.value = true
}

async function loadVersions(id: number) {
  try {
    const data = await articleTemplateApi.versions(id)
    versionList.value = data
  } catch (e) {
    logError('article/article-template-manage-view', '加载版本历史失败', e)
  }
}

async function handleSubmit() {
  submitLoading.value = true
  try {
    if (isEdit.value && editId.value !== null) {
      await articleTemplateApi.update(editId.value, formData as ArticleTemplateForm)
      message.success('模板更新成功')
    } else {
      await articleTemplateApi.create(formData as ArticleTemplateForm)
      message.success('模板创建成功')
    }
    modalVisible.value = false
    loadTemplates()
    loadStats()
  } catch (e) {
    message.error(`保存失败：${describeHttpError(e)}`)
  } finally {
    submitLoading.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await articleTemplateApi.delete(id)
      message.success('删除成功')
      loadTemplates()
      loadStats()
    } catch (e) {
      message.error('删除失败')
    }
  })
}

async function handleClone(record: ArticleTemplate) {
  try {
    const result = await articleTemplateApi.clone(record.id)
    message.success('复制成功')
    loadTemplates()
    loadStats()
  } catch (e) {
    message.error('复制失败')
  }
}

function viewVersions(record: ArticleTemplate) {
  openModal(record)
  formTab.value = 'versions'
}

function handleTableChange(pagination: any) {
  paginationConfig.current = pagination.current
  paginationConfig.pageSize = pagination.pageSize
  loadTemplates()
}

function addVariable() {
  const newVar: TemplateVariable = {
    name: `var${formData.variables.length + 1}`,
    label: `变量${formData.variables.length + 1}`,
    type: 'string',
    required: false,
    defaultValue: '',
    description: '',
  }
  formData.variables.push(newVar)
}

function removeVariable(index: number) {
  formData.variables.splice(index, 1)
}

function formatVar(name: string): string {
  return `{{${name}}}`
}

function insertVariable(name: string) {
  const textarea = document.querySelector('.ant-modal-body textarea') as HTMLTextAreaElement
  if (textarea) {
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const text = `{{${name}}}`
    formData.content = formData.content.substring(0, start) + text + formData.content.substring(end)
  }
}

onMounted(async () => {
  // 词表先读：那一行的「类型」标签念的是这一支，读在它之后会闪一下英文原词
  await loadVocabulary()
  await loadStats()
  await loadTemplates()
})

watch(() => authStore.selectedTenantId, () => {
  paginationConfig.current = 1
  loadStats()
  loadTemplates()
})
</script>

<style scoped lang="less">
.article-template-manage-page {
  width: 100%;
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

.use-count {
  color: var(--admin-primary);
  font-weight: 500;
}

.card-view {
  padding-top: 16px;
}

.template-card {
  margin-bottom: 16px;
  border-radius: 12px;
  transition: all 0.3s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.1);
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.card-title {
  font-size: var(--admin-font-size-title);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.card-type-tag {
  flex-shrink: 0;
}

.card-desc {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-bottom: 12px;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  gap: 16px;
  margin-bottom: 12px;
  font-size: var(--admin-font-size-caption);
}

.meta-item {
  display: flex;
  align-items: center;
}

.meta-label {
  color: var(--admin-text-muted);
}

.meta-value {
  color: var(--admin-text-secondary);
  font-weight: 500;
}

.card-variables {
  margin-bottom: 16px;
  min-height: 32px;
}

.vars-label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  margin-right: 4px;
}

.more-vars {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  margin-left: 4px;
}

.card-footer {
  padding-top: 12px;
  border-top: 1px solid var(--admin-border-soft);
}

.variable-tips {
  margin-top: 8px;
  padding: 12px;
  background: var(--admin-border-soft);
  border-radius: 6px;
}

.tips-label {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-right: 8px;
}

.variable-item {
  margin-bottom: 12px;
  padding: 12px;
  background: var(--admin-surface-subtle);
  border-radius: 8px;
}

.version-item {
  padding: 8px 0;
}

.version-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 4px;
}

.version-tag {
  font-weight: 600;
  color: var(--admin-primary);
}

.version-time {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.version-author {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.version-changelog {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-bottom: 4px;
}

.version-actions {
  display: flex;
  gap: 8px;
}
</style>
