<template>
  <div class="knowledge-card-edit-page">
    <a-spin :spinning="loading">
      <PageTitle :title="isEdit ? '编辑知识卡片' : '新建知识卡片'">
        <template #extra>
          <a-space>
            <a-button @click="goBack">取消</a-button>
            <a-button
              type="primary"
              :loading="saving"
              :disabled="saving || requestedTenantId === null"
              @click="handleSave"
            >
              保存
            </a-button>
          </a-space>
        </template>
      </PageTitle>

      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>

      <a-row :gutter="24" style="margin-top: 16px">
        <a-col :span="18">
          <a-card :bordered="false">
            <a-form layout="vertical" :model="formData">
              <a-form-item label="卡片标题" required>
                <a-input
                  v-model:value="formData.title"
                  placeholder="请输入卡片标题"
                  size="large"
                />
              </a-form-item>

              <a-form-item label="内容">
                <div class="editor-wrapper">
                  <textarea
                    v-model="formData.content"
                    class="rich-editor"
                    placeholder="请输入卡片内容（支持 HTML）"
                    rows="20"
                  ></textarea>
                </div>
              </a-form-item>
            </a-form>
          </a-card>
        </a-col>

        <a-col :span="6">
          <a-card title="发布设置" :bordered="false">
            <a-form layout="vertical" :model="formData">
              <a-form-item label="分类" required>
                <a-select
                  v-model:value="formData.categoryId"
                  placeholder="选择分类"
                  style="width: 100%"
                >
                  <a-select-option
                    v-for="cat in categories"
                    :key="cat.id"
                    :value="cat.id"
                  >
                    {{ cat.name }}
                  </a-select-option>
                </a-select>
              </a-form-item>

              <a-form-item label="关联文档">
                <a-select
                  v-model:value="formData.documentId"
                  placeholder="搜索并选择关联文档（可选）"
                  style="width: 100%"
                  show-search
                  allow-clear
                  :filter-option="false"
                  @search="handleDocumentSearch"
                  :not-found-content="docSearching ? undefined : '无匹配文档'"
                >
                  <a-select-option
                    v-for="doc in documentOptions"
                    :key="doc.id"
                    :value="doc.id"
                  >
                    {{ doc.title }}
                  </a-select-option>
                </a-select>
                <div v-if="selectedDocument" class="selected-doc-info">
                  <FileTextOutlined style="margin-right: 4px; color: var(--admin-primary)" />
                  <span>已关联: {{ selectedDocument.title }}</span>
                </div>
              </a-form-item>

              <a-form-item label="标签">
                <a-select
                  v-model:value="selectedTags"
                  mode="tags"
                  placeholder="输入标签，回车添加"
                  style="width: 100%"
                  @change="handleTagsChange"
                >
                  <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
                    {{ tag.name }}
                  </a-select-option>
                </a-select>
              </a-form-item>

              <a-form-item label="状态">
                <a-radio-group v-model:value="formData.status">
                  <a-radio value="active">启用</a-radio>
                  <a-radio value="disabled">停用</a-radio>
                </a-radio-group>
              </a-form-item>
            </a-form>

            <a-divider />

            <a-space direction="vertical" style="width: 100%">
              <a-button
                type="primary"
                block
                :loading="saving"
                :disabled="saving || requestedTenantId === null"
                @click="handleSave"
              >
                <SaveOutlined /> 保存
              </a-button>
              <a-button block @click="handlePreview">
                <EyeOutlined /> 预览
              </a-button>
            </a-space>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>

    <a-modal
      v-model:open="previewVisible"
      title="预览"
      width="1000px"
      :footer="null"
    >
      <div class="preview-content">
        <h1>{{ formData.title }}</h1>
        <div class="preview-meta">
          <a-tag color="blue">{{ getCategoryName(formData.categoryId) }}</a-tag>
          <a-tag v-for="tag in selectedTags" :key="tag" size="small">
            {{ tag }}
          </a-tag>
        </div>
        <div class="preview-body" v-html="formData.content"></div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  SaveOutlined,
  EyeOutlined,
  FileTextOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCardApi, knowledgeCategoryApi, knowledgeTagApi, knowledgeDocumentApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import type { KnowledgeCategory, KnowledgeCardForm, KnowledgeTag, KnowledgeDocument } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

/**
 * 这张卡片要记在谁名下。超管没选定客户就是 null ⇒ 这一屏不发请求、也不许保存。
 *
 * 改前是 `selectedTenantId || tenantId || 1`：没选定客户时会被 `tenantId` 那个 getter
 * 悄悄带回登录账号名下那一家，最后那个 `|| 1` 更会把新卡片直接记到 1 号客户名下。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏既不发请求也不许保存。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏既不发请求也不许保存。'
  }
  const code = authStore.selectedTenantCode
  const label = code ? `客户 ${code}（编号 ${id}）` : `编号 ${id} 的客户`
  return `这张卡片会记在 ${label} 名下。`
})

const router = useRouter()
const route = useRoute()
const loading = ref(false)
const saving = ref(false)
const previewVisible = ref(false)
const categories = ref<KnowledgeCategory[]>([])
const tags = ref<KnowledgeTag[]>([])
const selectedTags = ref<string[]>([])
const documentOptions = ref<KnowledgeDocument[]>([])
const docSearching = ref(false)
const docSearchTimer = ref<any>(null)

const isEdit = computed(() => !!route.params.id)
const cardId = computed(() => Number(route.params.id))

const formData = reactive<KnowledgeCardForm>({
  tenantId: requestedTenantId.value ?? 0,
  categoryId: null as any,
  title: '',
  content: '',
  tags: '',
  documentId: undefined,
  status: 'active',
})

const selectedDocument = computed(() => {
  if (!formData.documentId) return null
  return documentOptions.value.find(d => d.id === formData.documentId) || null
})

function handleTagsChange(value: string[]) {
  formData.tags = value.join(',')
}

async function handleDocumentSearch(keyword: string) {
  if (docSearchTimer.value) {
    clearTimeout(docSearchTimer.value)
  }
  if (!keyword || keyword.trim() === '') {
    documentOptions.value = []
    return
  }
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    documentOptions.value = []
    return
  }
  docSearchTimer.value = setTimeout(async () => {
    docSearching.value = true
    try {
      const result = await knowledgeDocumentApi.list({
        tenantId,
        keyword: keyword.trim(),
        page: 1,
        size: 20,
      } as any)
      documentOptions.value = result.records || []
    } catch (error) {
      message.error(`搜索文档失败：${describeHttpError(error)}`)
      documentOptions.value = []
    } finally {
      docSearching.value = false
    }
  }, 300)
}

function getCategoryName(categoryId: number): string {
  const category = categories.value.find(c => c.id === categoryId)
  return category?.name || '-'
}

function goBack() {
  router.back()
}

function handlePreview() {
  previewVisible.value = true
}

async function handleSave() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('还没选定客户：这张卡片要记在谁名下？先在右上角选一家客户')
    return
  }
  if (!formData.title) {
    message.error('请输入卡片标题')
    return
  }
  if (!formData.categoryId) {
    message.error('请选择分类')
    return
  }

  formData.tenantId = tenantId
  saving.value = true
  try {
    if (isEdit.value) {
      await knowledgeCardApi.update(cardId.value, formData)
      message.success('更新成功')
    } else {
      await knowledgeCardApi.create(formData)
      message.success('创建成功')
    }
    router.push('/workspace/knowledge/cards')
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    saving.value = false
  }
}

async function loadCategories() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    categories.value = []
    return
  }
  try {
    const result = await knowledgeCategoryApi.all(tenantId)
    categories.value = flattenCategories(result.records)
  } catch (error) {
    message.error(`加载分类失败：${describeHttpError(error)}`)
    categories.value = []
  }
}

async function loadTags() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    tags.value = []
    return
  }
  try {
    const result = await knowledgeTagApi.list({ tenantId })
    tags.value = Array.isArray(result) ? result : (result as any).records || []
  } catch (error) {
    message.error(`加载标签失败：${describeHttpError(error)}`)
    tags.value = []
  }
}

async function loadCard() {
  if (!isEdit.value) return

  loading.value = true
  try {
    const result = await knowledgeCardApi.get(cardId.value) as any
    Object.assign(formData, {
      categoryId: result.categoryId,
      title: result.title,
      content: result.content,
      tags: result.tags,
      status: result.status,
    })
    if (result.tagList && result.tagList.length) {
      selectedTags.value = result.tagList
    } else if (result.tags && typeof result.tags === 'string') {
      selectedTags.value = result.tags.split(',').filter((t: string) => t)
    } else {
      selectedTags.value = []
    }
  } catch (error) {
    message.error(`加载卡片失败：${describeHttpError(error)}`)
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadCategories()
  await loadTags()
  await loadCard()
})
</script>

<style scoped lang="less">
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.knowledge-card-edit-page {
  width: 100%;
}

.scope-alert {
  margin-bottom: 12px;
}

.selected-doc-info {
  margin-top: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
  padding: 8px;
  background: var(--admin-success-bg);
  border: 1px solid #b7eb8f;
  border-radius: 4px;
}

.editor-wrapper {
  border: 1px solid var(--admin-border-soft);
  border-radius: 6px;
  overflow: hidden;

  &:hover {
    border-color: var(--admin-primary-2);
  }

  &:focus-within {
    border-color: var(--admin-primary-2);
    box-shadow: 0 0 0 2px rgba(24, 144, 255, 0.2);
  }
}

.rich-editor {
  width: 100%;
  border: none;
  outline: none;
  padding: 12px;
  font-size: var(--admin-font-size-body);
  line-height: 1.6;
  resize: vertical;
  min-height: 300px;
  font-family: 'Consolas', 'Monaco', monospace;
}

.preview-content {
  h1 {
    font-size: var(--admin-font-size-display);
    font-weight: 600;
    margin-bottom: 16px;
  }

  .preview-meta {
    margin-bottom: 24px;
  }

  .preview-body {
    font-size: var(--admin-font-size-body);
    line-height: 1.8;
    color: var(--admin-text-primary);

    h2 {
      font-size: var(--admin-font-size-page);
      font-weight: 600;
      margin: 24px 0 12px;
    }

    h3 {
      font-size: var(--admin-font-size-title);
      font-weight: 600;
      margin: 20px 0 10px;
    }

    p {
      margin: 12px 0;
    }

    pre {
      background: #f6f8fa;
      padding: 12px;
      border-radius: 6px;
      overflow-x: auto;
    }

    code {
      font-family: 'Consolas', 'Monaco', monospace;
      font-size: var(--admin-font-size-dense);
    }
  }
}
</style>
