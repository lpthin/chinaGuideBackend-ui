<template>
  <div class="knowledge-card-list-page">
    <PageTitle :summary="pageSummary" />
    <a-spin :spinning="loading">
      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>

      <div class="gallery-toolbar">
        <a-input-search
          v-model:value="queryParams.keyword"
          class="toolbar-search"
          placeholder="搜索标题/内容/标签"
          allow-clear
          @search="handleSearch"
        />

        <UiSegmented
          v-model="statusTab"
          :options="statusOptions"
          size="md"
          aria-label="卡片状态"
        />

        <UiPopover
          v-model:open="categoryOpen"
          placement="bottom-end"
          :width="220"
          aria-label="按分类筛选"
        >
          <template #trigger>
            <button
              type="button"
              class="glass-control"
              :class="{ 'is-active': queryParams.categoryId !== null }"
            >
              <FolderOpenOutlined />
              <span class="glass-control__label">{{ currentCategoryLabel }}</span>
              <DownOutlined class="glass-control__chev" />
            </button>
          </template>
          <div class="category-menu" role="menu">
            <button
              type="button"
              role="menuitemradio"
              class="category-menu__item"
              :aria-checked="queryParams.categoryId === null"
              @click="selectCategory(null)"
            >
              <span>全部分类</span>
              <CheckOutlined v-if="queryParams.categoryId === null" class="category-menu__check" />
            </button>
            <button
              v-for="cat in categories"
              :key="cat.id"
              type="button"
              role="menuitemradio"
              class="category-menu__item"
              :aria-checked="queryParams.categoryId === cat.id"
              @click="selectCategory(cat.id)"
            >
              <span>{{ cat.name }}</span>
              <CheckOutlined v-if="queryParams.categoryId === cat.id" class="category-menu__check" />
            </button>
            <p v-if="categories.length === 0" class="category-menu__empty">这一家还没有分类</p>
          </div>
        </UiPopover>

        <button
          type="button"
          class="glass-control"
          :class="{ 'is-active': activeFilterCount > 0 }"
          @click="filterDrawerOpen = true"
        >
          <FilterOutlined />
          <span>高级筛选</span>
          <span v-if="activeFilterCount > 0" class="glass-control__count">{{ activeFilterCount }}</span>
        </button>

        <a-radio-group v-model:value="viewMode" class="view-switch" size="small">
          <a-radio-button value="card">卡片视图</a-radio-button>
          <a-radio-button value="list">列表视图</a-radio-button>
        </a-radio-group>

        <span class="toolbar-spacer"></span>

        <a-button v-if="requestedTenantId !== null" type="primary" @click="goToEdit()">
          <template #icon><PlusOutlined /></template>
          新建卡片
        </a-button>
      </div>

      <div v-if="viewMode === 'card'" class="card-view">
        <div v-if="cardList.length === 0 && !loading" class="empty-panel">
          <!-- 卡片视图没行时以前什么都不摆，看着像这一屏坏了（M-P74） -->
          <empty-list-hint
            :loading="loading"
            :not-sent="notSentLine"
            :read-failed="readFailed"
            :retry="loadData"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            :can-create="canCreateHere"
            create-label="新建卡片"
            @create="goToEdit()"
          />
        </div>

        <div v-else class="card-grid">
          <article
            v-for="card in cardList"
            :key="card.id"
            class="knowledge-card"
            tabindex="0"
            @click="openPreview(card)"
            @keydown.enter="openPreview(card)"
          >
            <div class="card-checkbox-wrapper" @click.stop="toggleCardSelect(card.id)">
              <a-checkbox :checked="selectedRowKeys.includes(card.id)" />
            </div>

            <div class="card-hover-actions" @click.stop>
              <button
                type="button"
                class="card-icon-btn"
                aria-label="编辑卡片"
                title="编辑"
                @click="goToEdit(card.id)"
              >
                <EditOutlined />
              </button>
              <button
                type="button"
                class="card-icon-btn card-icon-btn--danger"
                aria-label="删除卡片"
                title="删除"
                @click="handleDelete(card.id)"
              >
                <DeleteOutlined />
              </button>
            </div>

            <div class="card-head">
              <span
                class="status-dot"
                :class="card.status === 'active' ? 'is-active' : 'is-draft'"
              ></span>
              <span class="card-status">{{ statusLabel(card.status) }}</span>
              <span class="card-category">{{ getCategoryName(card.categoryId) }}</span>
            </div>

            <h3 class="card-title">{{ card.title }}</h3>
            <p class="card-summary">{{ cardSummary(card) }}</p>

            <div v-if="card.tagList && card.tagList.length" class="card-tags">
              <span v-for="tag in card.tagList" :key="tag" class="tag-chip">{{ tag }}</span>
            </div>

            <div class="card-footer">
              <span class="card-source">
                <FileTextOutlined />
                {{ cardSourceLabel(card) }}
              </span>
              <span class="card-time">{{ formatDateTime(card.updatedAt) }}</span>
            </div>
          </article>
        </div>
      </div>

      <UiCard v-else class="table-card" padding="none">
        <DataTable
          :columns="columns"
          :data-source="cardList"
          :pagination="false"
          :row-selection="rowSelection"
          :row-key="(record: any) => record.id"
        >
          <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这一家没有知识卡片」，
               「读不到」与「真的没有」必须由后端答，界面不改写。 -->
          <template #emptyText>
            <empty-list-hint
              :loading="loading"
              :not-sent="notSentLine"
              :read-failed="readFailed"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :can-create="canCreateHere"
              create-label="新建卡片"
              @create="goToEdit()"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'title'">
              <a @click="goToDetail(record.id)">{{ record.title }}</a>
            </template>
            <template v-if="column.key === 'category'">
              {{ getCategoryName(record.categoryId) }}
            </template>
            <template v-if="column.key === 'tags'">
              <template v-if="record.tagList && record.tagList.length">
                <a-tag v-for="tag in record.tagList" :key="tag" size="small" :color="getTagColor(tag)">
                  {{ tag }}
                </a-tag>
              </template>
              <span v-else>-</span>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="record.status === 'active' ? 'green' : 'default'">
                {{ record.status === 'active' ? '启用' : '停用' }}
              </a-tag>
            </template>
            <template v-if="column.key === 'updatedAt'">
              {{ formatDateTime(record.updatedAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="goToDetail(record.id)">查看</a-button>
                <a-button type="link" size="small" @click="goToEdit(record.id)">编辑</a-button>
                <a-button type="link" size="small" danger @click="handleDelete(record.id)">删除</a-button>
              </a-space>
            </template>
          </template>
        </DataTable>
      </UiCard>

      <div class="pagination-wrapper">
        <a-pagination
          v-model:current="pagination.page"
          v-model:page-size="pagination.size"
          :total="pagination.total"
          :show-size-changer="true"
          :show-quick-jumper="true"
          :page-size-options="['10', '20', '50', '100']"
          @change="loadData"
          @showSizeChange="loadData"
          :show-total="(total: number) => `共 ${total} 条`"
        />
      </div>
    </a-spin>

    <!-- 批量操作条：选中卡片后从底部浮出 -->
    <Transition name="batch-bar">
      <div v-if="selectedRowKeys.length > 0" class="batch-bar">
        <span class="batch-bar__count">已选 {{ selectedRowKeys.length }} 张</span>
        <button type="button" class="batch-bar__btn" @click="showBatchCategoryModal">
          移动分类
        </button>
        <button type="button" class="batch-bar__btn" @click="showBatchTagModal">
          设置标签
        </button>
        <button type="button" class="batch-bar__btn batch-bar__btn--danger" @click="batchDelete">
          删除选中 ({{ selectedRowKeys.length }})
        </button>
        <button type="button" class="batch-bar__btn batch-bar__btn--ghost" @click="clearSelection">
          取消选择
        </button>
      </div>
    </Transition>

    <!-- 卡片快速预览抽屉 -->
    <UiDrawer
      v-model:open="previewOpen"
      :title="previewCard?.title || '卡片预览'"
      :subtitle="previewSubtitle"
      :width="460"
    >
      <template v-if="previewCard">
        <div class="preview-meta">
          <span
            class="status-dot"
            :class="previewCard.status === 'active' ? 'is-active' : 'is-draft'"
          ></span>
          <span>{{ statusLabel(previewCard.status) }}</span>
          <span class="preview-meta__sep">·</span>
          <span>{{ getCategoryName(previewCard.categoryId) }}</span>
          <span class="preview-meta__sep">·</span>
          <span>更新于 {{ formatDateTime(previewCard.updatedAt) }}</span>
        </div>
        <p v-if="cardSummary(previewCard)" class="preview-summary">{{ cardSummary(previewCard) }}</p>
        <div v-if="previewCard.tagList && previewCard.tagList.length" class="preview-tags">
          <span v-for="tag in previewCard.tagList" :key="tag" class="tag-chip">{{ tag }}</span>
        </div>
        <div class="preview-body" v-html="previewCard.content"></div>
        <dl class="preview-facts">
          <div>
            <dt>来源文档</dt>
            <dd>{{ cardSourceLabel(previewCard) }}</dd>
          </div>
          <div>
            <dt>浏览</dt>
            <dd>{{ previewCard.viewCount ?? 0 }}</dd>
          </div>
        </dl>
      </template>
      <template #footer>
        <button type="button" class="drawer-btn drawer-btn--accent" @click="openFullDetail">
          打开完整详情
        </button>
        <button type="button" class="drawer-btn" @click="editFromPreview">编辑</button>
      </template>
    </UiDrawer>

    <!-- 高级筛选抽屉 -->
    <UiDrawer v-model:open="filterDrawerOpen" title="高级筛选" subtitle="按标签收窄卡片范围" :width="380">
      <div class="filter-field">
        <label class="filter-field__label">标签</label>
        <a-select
          v-model:value="queryParams.tag"
          placeholder="选择标签"
          style="width: 100%"
          allow-clear
          @change="handleFilterChange"
        >
          <a-select-option value="">全部标签</a-select-option>
          <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
            <a-tag :color="tag.color" style="margin-right: 0">{{ tag.name }}</a-tag>
          </a-select-option>
        </a-select>
      </div>
      <div class="filter-field">
        <label class="filter-field__label">分类</label>
        <p class="filter-field__value">{{ currentCategoryLabel }}</p>
      </div>
      <template #footer>
        <button type="button" class="drawer-btn" @click="resetFilters">重置</button>
        <button type="button" class="drawer-btn drawer-btn--accent" @click="filterDrawerOpen = false">
          完成
        </button>
      </template>
    </UiDrawer>

    <!-- 批量设置分类弹窗 -->
    <a-modal v-model:open="batchCategoryModalVisible" title="批量移动分类" width="500px">
      <a-form layout="vertical">
        <a-form-item label="选择分类">
          <a-select
            v-model:value="batchCategoryId"
            placeholder="请选择分类"
            style="width: 100%"
            :allow-clear="true"
          >
            <a-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <p class="modal-note">
          将把选中的 {{ selectedRowKeys.length }} 张卡片移动到所选分类
        </p>
      </a-form>
      <template #footer>
        <a-space>
          <a-button @click="batchCategoryModalVisible = false">取消</a-button>
          <a-button type="primary" :loading="batchCategoryLoading" :disabled="batchCategoryLoading" @click="handleBatchSetCategory">
            确认移动
          </a-button>
        </a-space>
      </template>
    </a-modal>

    <!-- 批量设置标签弹窗 -->
    <a-modal v-model:open="batchTagModalVisible" title="批量设置标签" width="500px">
      <a-form layout="vertical">
        <a-form-item label="选择标签">
          <a-select
            v-model:value="batchTagValue"
            mode="tags"
            placeholder="输入或选择标签，回车添加"
            style="width: 100%"
          >
            <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
              {{ tag.name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <p class="modal-note">
          将为选中的 {{ selectedRowKeys.length }} 张卡片设置标签（覆盖原有标签）
        </p>
      </a-form>
      <template #footer>
        <a-space>
          <a-button @click="batchTagModalVisible = false">取消</a-button>
          <a-button type="primary" :loading="batchTagLoading" :disabled="batchTagLoading" @click="handleBatchSetTags">
            确认设置
          </a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  FileTextOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  DownOutlined,
  CheckOutlined,
  FilterOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCardApi, knowledgeCategoryApi, knowledgeTagApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import type { KnowledgeCard, KnowledgeCategory, KnowledgeTag } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  offersCreateOnEmpty,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiDrawer, UiPopover } from '../../components/ui'

const router = useRouter()
const auth = useAuthStore()

/**
 * 这一屏的数属于谁。超管没选定客户就是 null ⇒ 一发请求都不发。
 *
 * 改前三个取数口都是 `auth.selectedTenantId!` / `selectedTenantId || tenantId`：
 * 没选定客户时前一个发出 `tenantId=undefined`，后一个被 `tenantId` 那个 getter 悄悄带回登录账号
 * 名下那一家，界面就把那家的卡片当「这一屏的数」摆出来。
 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的知识卡片。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  const code = auth.selectedTenantCode
  const label = code ? `客户 ${code}（编号 ${id}）` : `编号 ${id} 的客户`
  return `这一屏只摆 ${label} 的知识卡片。`
})

/** 没发出去与读失败各说各的：两种都不是「这一家没有卡片」 */
const notSentLine = ref('')

const loading = ref(false)
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const viewMode = ref<'card' | 'list'>('card')

/** 该不该摆「新建卡片」：选定客户了、这一发读回来了、且后端答的是「真的没有」 */
const canCreateHere = computed(
  () =>
    requestedTenantId.value !== null &&
    !notSentLine.value &&
    !readFailed.value &&
    offersCreateOnEmpty(emptyReason.value)
)
const cardList = ref<KnowledgeCard[]>([])
const categories = ref<KnowledgeCategory[]>([])
const tags = ref<KnowledgeTag[]>([])
const selectedRowKeys = ref<number[]>([])

const batchCategoryModalVisible = ref(false)
const batchCategoryId = ref<number | null>(null)
const batchCategoryLoading = ref(false)
const batchTagModalVisible = ref(false)
const batchTagValue = ref<string[]>([])
const batchTagLoading = ref(false)

const categoryOpen = ref(false)
const filterDrawerOpen = ref(false)
const previewOpen = ref(false)
const previewCard = ref<KnowledgeCard | null>(null)

const stats = reactive({
  totalCategories: 0,
})

const queryParams = reactive({
  categoryId: null as number | null,
  keyword: '',
  status: undefined as string | undefined,
  tag: '' as string,
})

const pagination = reactive({
  page: 1,
  size: 12,
  total: 0,
})

const statusOptions = [
  { label: '全部', value: 'all' },
  { label: '已发布', value: 'active' },
  { label: '草稿', value: 'disabled' },
]

const statusTab = computed({
  get: () => queryParams.status || 'all',
  set: (value: string | number) => {
    const next = String(value)
    queryParams.status = next === 'all' ? undefined : next
    pagination.page = 1
    loadData()
  },
})

const pageSummary = computed(() => {
  if (requestedTenantId.value === null) return '尚未选定客户 · 这一屏不读取任何卡片'
  if (loading.value) return '正在读取知识卡片…'
  if (readFailed.value) return '卡片列表这一发没读上来，可重试'
  return `共 ${pagination.total} 张卡片 · ${stats.totalCategories} 个分类`
})

const currentCategoryLabel = computed(() => {
  if (queryParams.categoryId === null) return '全部分类'
  return getCategoryName(queryParams.categoryId)
})

const activeFilterCount = computed(() => {
  let count = 0
  if (queryParams.categoryId !== null) count += 1
  if (queryParams.tag) count += 1
  return count
})

const previewSubtitle = computed(() => {
  if (!previewCard.value) return ''
  return `${getCategoryName(previewCard.value.categoryId)} · ${statusLabel(previewCard.value.status)}`
})

const columns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
  { title: '标题', key: 'title', width: 250 },
  { title: '分类', key: 'category', width: 120 },
  { title: '标签', key: 'tags', width: 200 },
  { title: '浏览', dataIndex: 'viewCount', key: 'viewCount', width: 80 },
  { title: '状态', key: 'status', width: 100 },
  { title: '更新时间', dataIndex: 'updatedAt', key: 'updatedAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 },
]

const rowSelection = {
  selectedRowKeys,
  onChange: (keys: number[]) => {
    selectedRowKeys.value = keys
  },
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function cardSummary(card: KnowledgeCard): string {
  if (card.summary && card.summary.trim()) return card.summary.trim()
  return stripHtml(card.content || '')
}

function cardSourceLabel(card: KnowledgeCard): string {
  if (card.document?.title) return card.document.title
  if (card.documentId) return `来源文档 #${card.documentId}`
  return '未关联来源'
}

function statusLabel(status?: string): string {
  return status === 'active' ? '已发布' : '草稿'
}

function getCategoryName(categoryId: number): string {
  const category = categories.value.find(c => c.id === categoryId)
  return category?.name || '-'
}

function getTagColor(tagName: string): string {
  const tag = tags.value.find(t => t.name === tagName)
  return tag?.color || 'blue'
}

function goToDetail(id: number) {
  router.push(`/workspace/knowledge/cards/${id}`)
}

function goToEdit(id?: number) {
  if (id) {
    router.push(`/workspace/knowledge/cards/edit/${id}`)
  } else {
    router.push('/workspace/knowledge/cards/edit')
  }
}

function openPreview(card: KnowledgeCard) {
  previewCard.value = card
  previewOpen.value = true
}

function openFullDetail() {
  if (!previewCard.value) return
  const id = previewCard.value.id
  previewOpen.value = false
  goToDetail(id)
}

function editFromPreview() {
  if (!previewCard.value) return
  const id = previewCard.value.id
  previewOpen.value = false
  goToEdit(id)
}

function selectCategory(id: number | null) {
  queryParams.categoryId = id
  categoryOpen.value = false
  pagination.page = 1
  loadData()
}

function handleSearch() {
  pagination.page = 1
  loadData()
}

function handleFilterChange() {
  pagination.page = 1
  loadData()
}

function resetFilters() {
  queryParams.categoryId = null
  queryParams.tag = ''
  pagination.page = 1
  loadData()
}

function clearSelection() {
  selectedRowKeys.value = []
}

// 删除/批量删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除这张知识卡片吗？此操作不可恢复。',
      okText: '确定',
      cancelText: '取消',
      onOk: async () => {
        try {
          await knowledgeCardApi.delete(id)
          message.success('删除成功')
          await loadData()
        } catch (error) {
          message.error(`删除失败：${describeHttpError(error)}`)
        }
      },
    })
  })
}

async function batchDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    Modal.confirm({
      title: '确认批量删除',
      content: `确定要删除选中的 ${selectedRowKeys.value.length} 张知识卡片吗？此操作不可恢复。`,
      okText: '确定删除',
      cancelText: '取消',
      okType: 'danger',
      onOk: async () => {
        try {
          await knowledgeCardApi.batchDelete(selectedRowKeys.value)
          message.success('批量删除成功')
          selectedRowKeys.value = []
          await loadData()
        } catch (error) {
          message.error(`批量删除失败：${describeHttpError(error)}`)
        }
      },
    })
  })
}

function toggleCardSelect(id: number) {
  const idx = selectedRowKeys.value.indexOf(id)
  if (idx >= 0) {
    selectedRowKeys.value.splice(idx, 1)
  } else {
    selectedRowKeys.value.push(id)
  }
}

function showBatchCategoryModal() {
  batchCategoryId.value = null
  batchCategoryModalVisible.value = true
}

function showBatchTagModal() {
  batchTagValue.value = []
  batchTagModalVisible.value = true
}

async function handleBatchSetCategory() {
  if (selectedRowKeys.value.length === 0) return
  batchCategoryLoading.value = true
  try {
    await knowledgeCardApi.batchSetCategory(selectedRowKeys.value, batchCategoryId.value)
    message.success(`已批量设置 ${selectedRowKeys.value.length} 张卡片的分类`)
    batchCategoryModalVisible.value = false
    selectedRowKeys.value = []
    await loadData()
  } catch (error) {
    message.error(`批量设置分类失败：${describeHttpError(error)}`)
  } finally {
    batchCategoryLoading.value = false
  }
}

async function handleBatchSetTags() {
  if (selectedRowKeys.value.length === 0) return
  batchTagLoading.value = true
  try {
    await knowledgeCardApi.batchSetTags(selectedRowKeys.value, batchTagValue.value.join(','))
    message.success(`已批量设置 ${selectedRowKeys.value.length} 张卡片的标签`)
    batchTagModalVisible.value = false
    selectedRowKeys.value = []
    await loadData()
  } catch (error) {
    message.error(`批量设置标签失败：${describeHttpError(error)}`)
  } finally {
    batchTagLoading.value = false
  }
}

async function loadCategories() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    categories.value = []
    stats.totalCategories = 0
    return
  }
  try {
    const result = flattenCategories((await knowledgeCategoryApi.all(tenantId)).records)
    categories.value = result
    stats.totalCategories = result.length
  } catch (error) {
    message.error(`加载分类列表失败：${describeHttpError(error)}`)
    categories.value = []
    stats.totalCategories = 0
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
    message.error(`加载标签列表失败：${describeHttpError(error)}`)
    tags.value = []
  }
}

async function loadData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户 ⇒ 这一发不发。列表清空、总数清零，界面上那一行念的是「没发出去」
    cardList.value = []
    pagination.total = 0
    emptyLine.value = ''
    emptyReason.value = null
    readFailed.value = ''
    notSentLine.value = auth.isSuperAdmin
      ? '当前没有选定客户，这一发没发出去，所以这里的卡片一条都不是（不是「这一家没有卡片」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一发没发出去，所以这里的卡片一条都不是。'
    loading.value = false
    return
  }
  notSentLine.value = ''
  loading.value = true
  // 上一家答的那一种空不许留着：加载中那一眼摆出来的成因必须是这一次的
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params = {
      tenantId,
      ...queryParams,
      page: pagination.page,
      size: pagination.size,
    }
    const result = await knowledgeCardApi.list(params)
    cardList.value = result.records
    pagination.total = result.total
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.page)) {
      pagination.page = 1
      await loadData()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    cardList.value = []
    pagination.total = 0
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

// 换了一家公司，上一家的卡片与筛选不能继续摆着当这一家的
watch(requestedTenantId, async () => {
  cardList.value = []
  categories.value = []
  tags.value = []
  pagination.total = 0
  pagination.page = 1
  queryParams.categoryId = null
  queryParams.tag = ''
  queryParams.keyword = ''
  await loadCategories()
  await loadTags()
  await loadData()
})

onMounted(async () => {
  await loadCategories()
  await loadTags()
  await loadData()
})
</script>

<style scoped lang="less">
.knowledge-card-list-page {
  width: 100%;
  padding-bottom: 24px;
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

/* 工具栏：玻璃只用于工具控件，内容卡片保持纯白 */
.gallery-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: var(--ui-gap);
}

.toolbar-search {
  width: min(280px, 100%);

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
}

.view-switch {
  :deep(.ant-radio-button-wrapper) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    font-size: var(--ui-font-caption);
    line-height: calc(var(--ui-control-height-md) - 2px);
    color: var(--ui-label-2);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
  }

  :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }
}

.toolbar-spacer {
  flex: 1;
  min-width: 0;
}

.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-active {
    color: var(--ui-accent-text);
    border-color: color-mix(in srgb, var(--ui-accent) 40%, transparent);
  }

  &__label {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__chev {
    font-size: 10px;
    color: var(--ui-label-3);
  }

  &__count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    color: var(--ui-accent-text);
    font-size: 10.5px;
    font-weight: 600;
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
    font-variant-numeric: tabular-nums;
  }
}

.category-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 280px;
  padding: 2px;
  overflow-y: auto;

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: 12.5px;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-fill);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: -1px;
    }
  }

  &__check {
    flex: none;
    font-size: 12px;
    color: var(--ui-accent-text);
  }

  &__empty {
    margin: 4px 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

.card-view {
  padding: 2px 0;
}

.empty-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: 28px 20px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.knowledge-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 208px;
  padding: 16px 18px 14px;
  color: var(--ui-label);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    border-color var(--ui-dur-fast) ease;
  animation: card-fade-in 0.28s var(--ui-ease-spring) both;

  &:hover,
  &:focus-visible {
    box-shadow: var(--ui-shadow-card-hover);
    border-color: color-mix(in srgb, var(--ui-accent) 24%, transparent);
    transform: translateY(-2px);
    outline: none;
  }

  &:hover .card-hover-actions,
  &:focus-within .card-hover-actions {
    opacity: 1;
    pointer-events: auto;
  }
}

@keyframes card-fade-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.card-checkbox-wrapper {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 2;
  padding: 2px 4px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.card-hover-actions {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  display: flex;
  gap: 4px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--ui-dur-fast) ease;
}

.card-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: var(--ui-label-2);
  font-size: 12px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-text);
    background: var(--ui-control-bg-hover);
  }

  &--danger:hover {
    color: var(--ui-danger-text);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  padding-left: 24px;
  min-height: 20px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ui-label-3);

  &.is-active {
    background: var(--ui-green-text);
  }

  &.is-draft {
    background: var(--ui-orange-text);
  }
}

.card-status {
  color: var(--ui-label-2);
}

.card-category {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-summary {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 12px;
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

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  border-top: 1px solid var(--ui-hairline);
}

.card-source {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-time {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.table-card {
  overflow: hidden;
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--ui-gap);
}

.modal-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 底部悬浮批量操作条（玻璃只用于浮层/工具条） */
.batch-bar {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 900;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px 8px 14px;
  color: var(--ui-label);
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-pill);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  transform: translateX(-50%);

  &__count {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__btn {
    height: 28px;
    padding: 0 11px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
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

    &--danger {
      color: var(--ui-danger-text);
    }

    &--ghost {
      color: var(--ui-label-2);
      background: transparent;
      box-shadow: none;
    }
  }
}

.batch-bar-enter-active,
.batch-bar-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);
}

.batch-bar-enter-from,
.batch-bar-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(12px);
}

/* 抽屉内部 */
.preview-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.preview-meta__sep {
  color: var(--ui-label-3);
}

.preview-summary {
  margin: 12px 0 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}

.preview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 10px;
}

.preview-body {
  margin-top: 14px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.75;
  word-break: break-word;

  :deep(img) {
    max-width: 100%;
  }
}

.preview-facts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 18px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  dd {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    text-align: right;
    word-break: break-word;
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
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 34%, transparent);
    box-shadow: none;
  }
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__value {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }
}

@media (max-width: 1180px) {
  .card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .card-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-spacer {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .knowledge-card,
  .batch-bar-enter-active,
  .batch-bar-leave-active {
    animation: none;
    transition: none;
  }
}
</style>
