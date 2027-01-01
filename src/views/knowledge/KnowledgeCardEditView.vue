<template>
  <div class="knowledge-card-edit-page">
    <a-spin :spinning="loading">
      <header class="edit-toolbar">
        <div class="edit-toolbar__left">
          <button type="button" class="icon-btn" aria-label="返回" title="返回" @click="goBack">
            <ArrowLeftOutlined />
          </button>
          <div class="edit-heading">
            <h1 class="edit-title">
              {{ formData.title || (isEdit ? '编辑知识卡片' : '新建知识卡片') }}
            </h1>
            <span
              class="status-pill"
              :class="formData.status === 'active' ? 'is-active' : 'is-draft'"
            >
              <span class="status-dot"></span>
              {{ formData.status === 'active' ? '已发布' : '草稿' }}
            </span>
          </div>
        </div>
        <div class="edit-toolbar__actions">
          <button type="button" class="tool-btn" :disabled="saving" @click="handlePreview">
            <EyeOutlined />
            预览
          </button>
          <button
            type="button"
            class="tool-btn"
            :disabled="saving || requestedTenantId === null"
            @click="handleSave('draft')"
          >
            <SaveOutlined />
            保存草稿
          </button>
          <button
            type="button"
            class="tool-btn tool-btn--primary"
            :disabled="saving || requestedTenantId === null"
            @click="handleSave('publish')"
          >
            {{ saving ? '发布中…' : '发布' }}
          </button>
        </div>
      </header>

      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>

      <div class="edit-layout">
        <main class="edit-main">
          <UiCard class="editor-card" padding="md">
            <a-form layout="vertical" :model="formData">
              <a-form-item label="卡片标题" required>
                <a-input
                  v-model:value="formData.title"
                  placeholder="请输入卡片标题（建议写成一句问题）"
                  size="large"
                />
              </a-form-item>

              <a-form-item label="摘要">
                <a-textarea
                  v-model:value="formData.summary"
                  placeholder="一句话摘要，列表卡片上会显示 2 行"
                  :rows="2"
                  :maxlength="200"
                  show-count
                />
              </a-form-item>

              <a-form-item label="正文">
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
          </UiCard>

          <UiCard class="advanced-card" padding="sm">
            <button
              type="button"
              class="advanced-toggle"
              :aria-expanded="advancedOpen"
              @click="advancedOpen = !advancedOpen"
            >
              <span>高级设置</span>
              <DownOutlined class="advanced-toggle__chev" :class="{ 'is-open': advancedOpen }" />
            </button>
            <div v-if="advancedOpen" class="advanced-body">
              <a-form layout="vertical" :model="formData">
                <a-form-item label="发布状态">
                  <a-radio-group v-model:value="formData.status">
                    <a-radio value="active">已发布</a-radio>
                    <a-radio value="disabled">草稿</a-radio>
                  </a-radio-group>
                </a-form-item>
              </a-form>
            </div>
          </UiCard>
        </main>

        <aside class="edit-aside">
          <UiCard class="aside-card" padding="md">
            <template #header>
              <h3 class="section-title">卡片属性</h3>
            </template>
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

              <a-form-item label="来源文档">
                <div class="source-field">
                  <div v-if="selectedDocument || formData.documentId" class="selected-doc-info">
                    <FileTextOutlined class="selected-doc-info__icon" />
                    <span class="selected-doc-info__title">
                      {{ selectedDocument ? selectedDocument.title || selectedDocument.fileName : `已关联文档 #${formData.documentId}` }}
                    </span>
                    <button type="button" class="link-btn" @click="clearDocument">解除</button>
                  </div>
                  <button type="button" class="source-trigger" @click="openSourceDrawer">
                    <PlusOutlined />
                    {{ formData.documentId ? '更换来源文档' : '选择来源文档' }}
                  </button>
                </div>
              </a-form-item>
            </a-form>
          </UiCard>

          <UiCard class="aside-card" padding="md">
            <template #header>
              <h3 class="section-title">关联知识图谱实体</h3>
            </template>
            <p class="aside-hint">
              {{ formData.documentId ? '保存后，知识图谱会按来源文档抽取并关联实体。' : '绑定来源文档后，知识图谱会按文档内容自动抽取关联实体。' }}
            </p>
            <button type="button" class="link-btn" @click="goToGraph">
              去知识图谱查看
              <RightOutlined class="link-btn__chev" />
            </button>
          </UiCard>

          <UiCard class="aside-card" padding="md">
            <template #header>
              <h3 class="section-title">从文档生成卡片</h3>
            </template>
            <p class="aside-hint">按一份文档直接生成问题式卡片草稿，配置收进抽屉。</p>
            <button type="button" class="link-btn" @click="generateDrawerOpen = true">
              打开生成配置
              <RightOutlined class="link-btn__chev" />
            </button>
          </UiCard>
        </aside>
      </div>
    </a-spin>

    <!-- 来源文档选择抽屉：抽屉内搜索列表 -->
    <UiDrawer
      v-model:open="sourceDrawerOpen"
      title="选择来源文档"
      subtitle="输入标题搜索这一家的资料库"
      :width="420"
    >
      <div class="doc-search">
        <a-input
          v-model:value="docKeyword"
          placeholder="输入文档标题搜索"
          allow-clear
          @change="onDocKeywordChange"
        />
      </div>
      <div class="doc-list">
        <div v-if="docSearching" class="doc-state">正在搜索…</div>
        <button
          v-for="doc in documentOptions"
          :key="doc.id"
          type="button"
          class="doc-item"
          :class="{ 'is-selected': formData.documentId === doc.id }"
          @click="selectDocument(doc)"
        >
          <FileTextOutlined class="doc-item__icon" />
          <span class="doc-item__title">{{ doc.title || doc.fileName }}</span>
          <CheckOutlined v-if="formData.documentId === doc.id" class="doc-item__check" />
        </button>
        <p v-if="!docSearching && documentOptions.length === 0" class="doc-state">
          {{ docKeyword.trim() ? '无匹配文档' : '输入关键词搜索文档' }}
        </p>
      </div>
      <template #footer>
        <button type="button" class="drawer-btn" @click="sourceDrawerOpen = false">关闭</button>
      </template>
    </UiDrawer>

    <!-- 从文档生成卡片的配置抽屉 -->
    <UiDrawer
      v-model:open="generateDrawerOpen"
      title="从文档生成卡片"
      subtitle="按来源文档内容生成问题式卡片草稿"
      :width="420"
    >
      <div class="generate-panel">
        <p class="generate-hint">
          生成会读取文档的已解析内容，并按段落产出问答卡片；批量生成与进度在资料库页面。
        </p>
        <ol class="generate-steps">
          <li><span>1</span>在资料库选择一份已解析的文档</li>
          <li><span>2</span>点击「生成卡片」并等待任务完成</li>
          <li><span>3</span>回到这里补充分类与标签后发布</li>
        </ol>
        <button type="button" class="drawer-btn drawer-btn--accent" @click="goToDocuments">
          去资料库生成卡片
        </button>
      </div>
      <template #footer>
        <button type="button" class="drawer-btn" @click="generateDrawerOpen = false">关闭</button>
      </template>
    </UiDrawer>

    <a-modal
      v-model:open="previewVisible"
      title="预览"
      width="820px"
      :footer="null"
    >
      <div class="preview-content">
        <h1>{{ formData.title }}</h1>
        <div class="preview-meta">
          <span class="meta-pill">{{ getCategoryName(formData.categoryId) }}</span>
          <span v-for="tag in selectedTags" :key="tag" class="tag-chip">
            {{ tag }}
          </span>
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
  ArrowLeftOutlined,
  PlusOutlined,
  CheckOutlined,
  RightOutlined,
  DownOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCardApi, knowledgeCategoryApi, knowledgeTagApi, knowledgeDocumentApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import type { KnowledgeCategory, KnowledgeCardForm, KnowledgeTag, KnowledgeDocument } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import { UiCard, UiDrawer } from '../../components/ui'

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
const advancedOpen = ref(false)
const sourceDrawerOpen = ref(false)
const generateDrawerOpen = ref(false)
const docKeyword = ref('')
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
  summary: '',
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

function onDocKeywordChange(event: any) {
  const value = event?.target?.value ?? docKeyword.value
  docKeyword.value = value
  handleDocumentSearch(value)
}

function openSourceDrawer() {
  sourceDrawerOpen.value = true
}

function selectDocument(doc: KnowledgeDocument) {
  formData.documentId = doc.id
  sourceDrawerOpen.value = false
}

function clearDocument() {
  formData.documentId = undefined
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

function goToDocuments() {
  generateDrawerOpen.value = false
  router.push('/workspace/knowledge/documents')
}

function goToGraph() {
  router.push('/workspace/knowledge/graph')
}

function handlePreview() {
  previewVisible.value = true
}

async function handleSave(mode?: 'draft' | 'publish') {
  if (mode === 'draft') formData.status = 'disabled'
  if (mode === 'publish') formData.status = 'active'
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
      summary: result.summary ?? '',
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
.knowledge-card-edit-page {
  width: 100%;
  padding-bottom: 28px;
}

.edit-toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: var(--ui-gap);
  padding: 10px 14px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.icon-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--ui-label-2);
  font-size: 13px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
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

.edit-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.edit-title {
  max-width: 360px;
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.is-active {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &.is-draft {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
  }
}

.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 12px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* 每屏唯一一颗蓝色实心主按钮 */
  &--primary {
    color: #ffffff;
    background: var(--ui-accent-fill);
    border-color: transparent;
    box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);
  }

  &--primary:hover:not(:disabled) {
    background: var(--ui-accent-hover);
  }
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.edit-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: var(--ui-gap);
  align-items: start;
}

.edit-main {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.editor-card {
  :deep(.ant-form-item) {
    margin-bottom: 16px;
  }

  :deep(.ant-form-item:last-child) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-lg) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.editor-wrapper {
  overflow: hidden;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-field);
  transition:
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease;

  &:hover {
    border-color: var(--ui-accent);
  }

  &:focus-within {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.rich-editor {
  display: block;
  width: 100%;
  min-height: 360px;
  padding: 12px 13px;
  color: var(--ui-label);
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: var(--ui-font-body);
  line-height: 1.65;
  background: transparent;
  border: none;
  outline: none;
  resize: vertical;
}

.advanced-card {
  :deep(.ui-card__body) {
    padding: 0;
  }
}

.advanced-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 4px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-body);
  font-weight: 500;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 6px;
  }

  &__chev {
    color: var(--ui-label-3);
    font-size: 11px;
    transition: transform var(--ui-dur-fast) ease;

    &.is-open {
      transform: rotate(180deg);
    }
  }
}

.advanced-body {
  padding: 8px 4px 4px;
  border-top: 1px solid var(--ui-hairline);

  :deep(.ant-form-item) {
    margin-bottom: 0;
  }
}

.edit-aside {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.aside-card {
  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 10px;
  }

  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item:last-child) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-select-selector) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-field) !important;
  }
}

.section-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.source-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.selected-doc-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 7px 9px;
  color: var(--ui-green-text);
  font-size: var(--ui-font-caption);
  background: color-mix(in srgb, var(--ui-green-text) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--ui-green-text) 26%, transparent);
  border-radius: var(--ui-radius-field);

  &__icon {
    flex: none;
  }

  &__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.source-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 12px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.aside-hint {
  margin: 0 0 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.55;
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  padding: 0;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 4px;
  }

  &__chev {
    color: var(--ui-label-3);
    font-size: 10px;
  }
}

/* 抽屉内：文档搜索列表 */
.doc-search {
  margin-bottom: 10px;

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.doc-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 34px;
  padding: 6px 9px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &.is-selected {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 30%, transparent);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }

  &__icon {
    flex: none;
    color: var(--ui-label-3);
  }

  &__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__check {
    flex: none;
    color: var(--ui-accent-text);
  }
}

.doc-state {
  margin: 8px 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  text-align: center;
}

.generate-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.generate-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.65;
}

.generate-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
  }

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    background: var(--ui-accent-soft);
    border-radius: 50%;
  }
}

.drawer-btn {
  height: 30px;
  padding: 0 14px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &--accent {
    align-self: flex-start;
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 34%, transparent);
    box-shadow: none;
  }
}

/* 预览弹窗 */
.preview-content {
  h1 {
    margin: 0 0 12px;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: 20px;
    font-weight: var(--ui-font-page-title-weight);
    line-height: 1.35;
    letter-spacing: -0.02em;
  }

  .preview-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 18px;
  }

  .meta-pill {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 9px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
  }

  .tag-chip {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);
  }

  .preview-body {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: 1.8;
    word-break: break-word;

    h2 {
      margin: 22px 0 10px;
      color: var(--ui-label);
      font-size: 17px;
      font-weight: 600;
    }

    h3 {
      margin: 18px 0 8px;
      color: var(--ui-label);
      font-size: var(--ui-font-section-title);
      font-weight: var(--ui-font-section-title-weight);
    }

    p {
      margin: 12px 0;
    }

    pre {
      margin: 12px 0;
      padding: 12px;
      overflow-x: auto;
      background: var(--ui-surface-subtle);
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-field);
    }

    code {
      font-family: 'Consolas', 'Monaco', monospace;
      font-size: var(--ui-font-caption);
    }
  }
}

@media (max-width: 1024px) {
  .edit-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .edit-aside {
    order: 2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .advanced-toggle__chev {
    transition: none;
  }
}
</style>
