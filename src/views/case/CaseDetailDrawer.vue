<template>
  <a-drawer
    :open="open"
    title="案例详情"
    placement="right"
    :width="900"
    @update:open="emit('update:open', $event)"
    @close="handleClose"
  >
    <template #extra>
      <a-space>
        <a-button @click="handleClose">取消</a-button>
        <a-button
          type="primary"
          :loading="saving"
          :disabled="saving || (!caseId && requestedTenantId === null)"
          @click="handleSave"
        >保存</a-button>
      </a-space>
    </template>

    <a-spin :spinning="loading">
      <!-- 平台档前置条件：未选客户时新建记不到任何一家。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p v-if="requestedTenantId === null && !caseId" class="scope-hint">
        当前没有选定客户，这张新案例记不到任何一家名下：分类与热门标签也没取。请先在右上角选一家客户再新建。
      </p>
      <a-form
        ref="formRef"
        :model="formState"
        :rules="rules"
        layout="vertical"
      >
        <a-row :gutter="24">
          <a-col :span="18">
            <a-form-item label="案例标题" name="title">
              <a-input
                v-model:value="formState.title"
                placeholder="请输入案例标题"
                :disabled="isReadonly"
              />
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="分类" name="categoryId">
              <a-select
                v-model:value="formState.categoryId"
                placeholder="请选择分类"
                :disabled="isReadonly"
              >
                <a-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
                  {{ cat.name }}
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="24">
          <a-col :span="8">
            <a-form-item label="案例类型" name="type">
              <a-select
                v-model:value="formState.type"
                placeholder="请选择类型"
                :disabled="isReadonly"
              >
                <a-select-option :value="CaseType.CUSTOMER_SUCCESS">客户成功</a-select-option>
                <a-select-option :value="CaseType.TECHNICAL_IMPLEMENTATION">技术实施</a-select-option>
                <a-select-option :value="CaseType.BEST_PRACTICE">最佳实践</a-select-option>
                <a-select-option :value="CaseType.INDUSTRY_SOLUTION">行业方案</a-select-option>
                <a-select-option :value="CaseType.PRODUCT_DEMO">产品演示</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="优先级" name="priority">
              <a-select
                v-model:value="formState.priority"
                placeholder="请选择优先级"
                :disabled="isReadonly"
              >
                <a-select-option :value="CasePriority.LOW">低</a-select-option>
                <a-select-option :value="CasePriority.MEDIUM">中</a-select-option>
                <a-select-option :value="CasePriority.HIGH">高</a-select-option>
                <a-select-option :value="CasePriority.URGENT">紧急</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="状态" name="status">
              <a-select
                v-model:value="formState.status"
                placeholder="请选择状态"
                :disabled="isReadonly"
              >
                <a-select-option :value="CaseStatus.DRAFT">草稿</a-select-option>
                <a-select-option :value="CaseStatus.PUBLISHED">已发布</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>

        <a-form-item label="案例摘要" name="summary">
          <a-textarea
            v-model:value="formState.summary"
            placeholder="请输入案例摘要"
            :rows="3"
            :disabled="isReadonly"
          />
        </a-form-item>

        <a-divider>客户信息</a-divider>

        <a-row :gutter="24">
          <a-col :span="8">
            <a-form-item label="客户名称" name="customerName">
              <a-input
                v-model:value="formState.customerName"
                placeholder="请输入客户名称"
                :disabled="isReadonly"
              />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="所属行业" name="customerIndustry">
              <a-select
                v-model:value="formState.customerIndustry"
                placeholder="请选择行业"
                allowClear
                :disabled="isReadonly"
              >
                <a-select-option value="金融">金融</a-select-option>
                <a-select-option value="电商">电商</a-select-option>
                <a-select-option value="教育">教育</a-select-option>
                <a-select-option value="医疗">医疗</a-select-option>
                <a-select-option value="制造">制造</a-select-option>
                <a-select-option value="零售">零售</a-select-option>
                <a-select-option value="其他">其他</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="企业规模" name="customerScale">
              <a-select
                v-model:value="formState.customerScale"
                placeholder="请选择规模"
                allowClear
                :disabled="isReadonly"
              >
                <a-select-option value="小型企业">小型企业</a-select-option>
                <a-select-option value="中型企业">中型企业</a-select-option>
                <a-select-option value="大型企业">大型企业</a-select-option>
                <a-select-option value="超大型企业">超大型企业</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>

        <a-divider>案例内容</a-divider>

        <a-form-item label="案例内容" name="content">
          <div v-if="isReadonly" class="content-preview" v-html="formState.content"></div>
          <div v-else class="editor-container">
            <a-textarea
              v-model:value="formState.content"
              placeholder="请输入案例内容"
              :rows="15"
            />
          </div>
        </a-form-item>

        <a-form-item label="标签">
          <a-select
            v-model:value="selectedTags"
            mode="tags"
            placeholder="请输入标签"
            :disabled="isReadonly"
            style="width: 100%"
          >
            <a-select-option v-for="tag in hotTags" :key="tag" :value="tag">
              {{ tag }}
            </a-select-option>
          </a-select>
        </a-form-item>

        <a-form-item label="封面图片">
          <a-upload
            list-type="picture-card"
            :max-count="1"
            :disabled="isReadonly"
            @preview="handlePreview"
          >
            <div v-if="!formState.coverImage">
              <plus-outlined />
              <div style="margin-top: 8px">上传封面</div>
            </div>
          </a-upload>
        </a-form-item>

        <a-divider v-if="caseData">统计信息</a-divider>

        <a-row v-if="caseData" :gutter="24">
          <a-col :span="8">
            <a-statistic title="浏览量" :value="formatNumber(caseData.viewCount)" />
          </a-col>
          <a-col :span="8">
            <a-statistic title="点赞数" :value="formatNumber(caseData.likeCount)" />
          </a-col>
          <a-col :span="8">
            <a-statistic title="分享数" :value="formatNumber(caseData.shareCount)" />
          </a-col>
        </a-row>

        <a-descriptions v-if="caseData" :column="2" size="small" style="margin-top: 16px">
          <a-descriptions-item label="创建时间">{{ formatDateTime(caseData.createdAt) }}</a-descriptions-item>
          <a-descriptions-item label="更新时间">{{ formatDateTime(caseData.updatedAt) }}</a-descriptions-item>
          <a-descriptions-item label="发布时间">{{ formatDateTime(caseData.publishedAt) }}</a-descriptions-item>
          <a-descriptions-item label="所属分类">{{ caseData.categoryName || '-' }}</a-descriptions-item>
        </a-descriptions>
      </a-form>
    </a-spin>
  </a-drawer>
</template>

<script setup lang="ts">
import { ref, reactive, watch, computed } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import { CaseStatus, CasePriority, CaseType } from '../../types/case'
import type { Case, CaseCategory, CaseForm, CaseTag } from '../../types/case'
import { caseApi, caseCategoryApi, caseTagApi } from '../../api/case'
import { describeHttpError } from '../../api/http'
import { formatDateTime, formatNumber } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'

const authStore = useAuthStore()

const props = defineProps<{
  open: boolean
  caseId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'success'): void
}>()

/**
 * 这张案例记在谁名下。超管没选定客户就是 null ⇒ 不取分类/标签，也不许新建。
 *
 * 改前 `selectedTenantId || tenantId || 1`：没选定客户时会悄悄落到 1 号家。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const loading = ref(false)
const saving = ref(false)
const formRef = ref()
const caseData = ref<Case | null>(null)

const selectedTags = ref<string[]>([])
const hotTags = ref<string[]>([])
const categories = ref<CaseCategory[]>([])

const formState = reactive({
  tenantId: requestedTenantId.value ?? 0,
  categoryId: 1,
  title: '',
  summary: '',
  content: '',
  type: CaseType.CUSTOMER_SUCCESS,
  priority: CasePriority.MEDIUM,
  status: CaseStatus.DRAFT,
  customerName: '',
  customerIndustry: '',
  customerScale: '',
  coverImage: '',
  tags: '',
})

const rules = {
  title: [{ required: true, message: '请输入案例标题', trigger: 'blur' }],
  categoryId: [{ required: true, message: '请选择分类', trigger: 'change' }],
  summary: [{ required: true, message: '请输入案例摘要', trigger: 'blur' }],
  content: [{ required: true, message: '请输入案例内容', trigger: 'blur' }],
}

const isReadonly = computed(() => {
  return !!props.caseId
})

watch(() => props.open, (newVal) => {
  if (newVal) {
    loadInitialData()
    if (props.caseId) {
      loadCaseData(props.caseId)
    } else {
      resetForm()
    }
  }
})

// 新建到一半换了客户：分类/标签与归属都得跟着换，不能把这一家的表单存到另一家
watch(requestedTenantId, async () => {
  if (props.open && !props.caseId) {
    await loadInitialData()
    resetForm()
  }
})

async function loadInitialData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    categories.value = []
    hotTags.value = []
    return
  }
  try {
    await Promise.all([
      loadCategories(tenantId),
      loadHotTags(tenantId)
    ])
  } catch (error) {
    logError('case/case-detail-drawer', '加载初始数据失败', error)
  }
}

async function loadCategories(tenantId: number) {
  try {
    const res = await caseCategoryApi.list({ tenantId, status: 'ACTIVE' })
    categories.value = res || []
  } catch (error) {
    message.error(`加载分类失败：${describeHttpError(error)}`)
    logError('case/case-detail-drawer', error)
  }
}

async function loadHotTags(tenantId: number) {
  try {
    const res = await caseTagApi.hot(tenantId, 10)
    hotTags.value = res?.map((tag: CaseTag) => tag.name) || []
  } catch (error) {
    logError('case/case-detail-drawer', '加载热门标签失败', error)
  }
}

function resetForm() {
  const tenantId = requestedTenantId.value ?? 0
  caseData.value = null
  formState.tenantId = tenantId
  formState.categoryId = categories.value.length > 0 ? categories.value[0].id : 0
  formState.title = ''
  formState.summary = ''
  formState.content = ''
  formState.type = CaseType.CUSTOMER_SUCCESS
  formState.priority = CasePriority.MEDIUM
  formState.status = CaseStatus.DRAFT
  formState.customerName = ''
  formState.customerIndustry = ''
  formState.customerScale = ''
  formState.coverImage = ''
  formState.tags = ''
  selectedTags.value = []
}

async function loadCaseData(id: number) {
  loading.value = true
  try {
    const caseInfo = await caseApi.get(id)
    caseData.value = caseInfo
    formState.tenantId = caseInfo.tenantId ?? requestedTenantId.value ?? 0
    formState.categoryId = caseInfo.categoryId || (categories.value.length > 0 ? categories.value[0].id : 0)
    formState.title = caseInfo.title || ''
    formState.summary = caseInfo.summary || ''
    formState.content = caseInfo.content || ''
    formState.type = caseInfo.type || CaseType.CUSTOMER_SUCCESS
    formState.priority = caseInfo.priority || CasePriority.MEDIUM
    formState.status = (caseInfo.status as CaseStatus) || CaseStatus.DRAFT
    formState.customerName = caseInfo.customerName || ''
    formState.customerIndustry = caseInfo.customerIndustry || ''
    formState.customerScale = caseInfo.customerScale || ''
    formState.coverImage = caseInfo.coverImage || ''
    formState.tags = caseInfo.tags || ''
    selectedTags.value = caseInfo.tagList || []
  } catch (error) {
    message.error(`加载案例详情失败：${describeHttpError(error)}`)
    logError('case/case-detail-drawer', error)
  } finally {
    loading.value = false
  }
}

function handleClose() {
  emit('update:open', false)
}

async function handleSave() {
  if (!props.caseId && requestedTenantId.value === null) {
    message.warning('还没选定客户：这张新案例要记在谁名下？先在右上角选一家客户')
    return
  }
  try {
    await formRef.value?.validate()
  } catch (error) {
    return
  }
  const payload: CaseForm = {
    tenantId: formState.tenantId,
    categoryId: formState.categoryId,
    title: formState.title,
    summary: formState.summary,
    content: formState.content,
    customerName: formState.customerName,
    customerIndustry: formState.customerIndustry,
    customerScale: formState.customerScale,
    coverImage: formState.coverImage,
    tags: JSON.stringify(selectedTags.value),
    status: formState.status,
  }
  saving.value = true
  try {
    if (props.caseId) {
      await caseApi.update(props.caseId, payload)
      message.success('更新成功')
    } else {
      await caseApi.create(payload)
      message.success('创建成功')
    }
    emit('success')
    emit('update:open', false)
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    saving.value = false
  }
}

function handlePreview(file: any) {
  // TODO: 实现文件预览功能
}
</script>

<style scoped lang="less">
.scope-hint {
  margin-bottom: 12px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.content-preview {
  padding: 16px;
  background: var(--admin-surface-subtle);
  border-radius: 8px;
  min-height: 200px;

  h3 {
    margin: 16px 0 8px;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  p {
    margin: 8px 0;
    line-height: 1.6;
    color: var(--admin-text-secondary);
  }

  ul {
    margin: 8px 0;
    padding-left: 24px;

    li {
      margin: 4px 0;
      line-height: 1.6;
      color: var(--admin-text-secondary);
    }
  }
}

.editor-container {
  :deep(.ant-input) {
    font-family: 'Monaco', 'Menlo', monospace;
  }
}
</style>
