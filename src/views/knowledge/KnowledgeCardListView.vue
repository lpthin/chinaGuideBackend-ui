<template>
  <div class="knowledge-card-list-page">
    <PageTitle />
    <a-spin :spinning="loading">
      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-primary-soft); color: var(--admin-primary)">
                <FileTextOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : pagination.total }}</div>
                <!-- 屏名已经念过一遍，这里只说这一格数的是什么 -->
                <div class="stat-title">卡片总数</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-burn-text)">
                <FolderOpenOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ requestedTenantId === null ? '—' : stats.totalCategories }}</div>
                <div class="stat-title">分类数</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card :bordered="false">
        <!-- 筛选栏移出卡片 #title：那个槽 overflow:hidden，窄容器下会被裁掉 -->
        <filter-bar>
          <a-select
            v-model:value="queryParams.categoryId"
            style="width: 180px"
            placeholder="选择分类"
            @change="loadData"
          >
            <a-select-option :value="null">全部分类</a-select-option>
            <a-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </a-select-option>
          </a-select>
          <a-select
            v-model:value="queryParams.tag"
            style="width: 180px"
            placeholder="选择标签"
            allow-clear
            @change="loadData"
          >
            <a-select-option value="">全部标签</a-select-option>
            <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
              <a-tag :color="tag.color" style="margin-right: 0">{{ tag.name }}</a-tag>
            </a-select-option>
          </a-select>
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索标题/内容/标签"
            style="width: 280px"
            @search="loadData"
            enter-button
          />
          <a-radio-group v-model:value="viewMode" button-style="solid">
            <a-radio-button value="card">卡片视图</a-radio-button>
            <a-radio-button value="list">列表视图</a-radio-button>
          </a-radio-group>
          <template #actions>
            <a-space>
              <template v-if="selectedRowKeys.length > 0">
                <a-button size="small" @click="showBatchCategoryModal">
                  移动分类
                </a-button>
                <a-button size="small" @click="showBatchTagModal">
                  设置标签
                </a-button>
                <a-button danger size="small" @click="batchDelete">
                  删除选中 ({{ selectedRowKeys.length }})
                </a-button>
              </template>
              <a-button v-if="requestedTenantId !== null" type="primary" @click="goToEdit()">
                <template #icon><PlusOutlined /></template>
                新建卡片
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <div v-if="viewMode === 'card'" class="card-view">
          <a-row :gutter="16">
            <a-col :span="24" v-if="cardList.length === 0 && !loading">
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
            </a-col>
            <a-col :span="6" v-for="card in cardList" :key="card.id">
              <a-card
                class="knowledge-card"
                hoverable
                :cover="renderCover(card)"
                @click="goToDetail(card.id)"
              >
                <div class="card-checkbox-wrapper" @click.stop="toggleCardSelect(card.id)">
                  <a-checkbox :checked="selectedRowKeys.includes(card.id)" />
                </div>
                <template #actions>
                  <div @click.stop>
                    <EyeOutlined /> {{ card.viewCount }}
                  </div>
                  <a-dropdown @click.stop>
                    <template #overlay>
                      <a-menu>
                        <a-menu-item @click="goToEdit(card.id)">
                          <EditOutlined /> 编辑
                        </a-menu-item>
                        <a-menu-item @click="handleDelete(card.id)" danger>
                          <DeleteOutlined /> 删除
                        </a-menu-item>
                      </a-menu>
                    </template>
                    <EllipsisOutlined />
                  </a-dropdown>
                </template>

                <a-card-meta>
                  <template #title>
                    <div class="card-title">
                      <span>{{ card.title }}</span>
                      <a-tag v-if="card.status === 'disabled'" color="default" size="small">停用</a-tag>
                    </div>
                  </template>
                </a-card-meta>

                <div class="card-tags" v-if="card.tagList && card.tagList.length">
                  <a-tag v-for="tag in card.tagList" :key="tag" size="small" :color="getTagColor(tag)">
                    {{ tag }}
                  </a-tag>
                </div>

                <div class="card-footer">
                  <span>{{ getCategoryName(card.categoryId) }}</span>
                  <span>{{ formatDateTime(card.updatedAt) }}</span>
                </div>
              </a-card>
            </a-col>
          </a-row>
        </div>

        <DataTable
          v-else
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
      </a-card>
    </a-spin>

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
        <p style="color: var(--admin-text-muted); font-size: var(--admin-font-size-caption)">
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
        <p style="color: var(--admin-text-muted); font-size: var(--admin-font-size-caption)">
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
import { ref, reactive, computed, onMounted, h, watch } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  FileTextOutlined,
  EyeOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  EllipsisOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCardApi, knowledgeCategoryApi, knowledgeTagApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import type { KnowledgeCard, KnowledgeCategory, KnowledgeTag } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import FilterBar from '../../components/FilterBar.vue'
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

function renderCover(card: KnowledgeCard) {
  return h('div', { class: 'card-cover-placeholder' }, [
    h(FileTextOutlined)
  ])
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
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.knowledge-card-list-page {
  width: 100%;
}

.scope-alert {
  margin-bottom: 12px;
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

.card-view {
  padding: 8px 0;
}

.card-cover {
  width: 100%;
  height: 120px;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.card-cover-placeholder {
  width: 100%;
  height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--admin-border-soft);
  color: var(--admin-text-muted);
  font-size: 32px;
}

.knowledge-card {
  margin-bottom: 16px;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  position: relative;

  .card-checkbox-wrapper {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 10;
    background: rgba(255, 255, 255, 0.9);
    border-radius: 4px;
    padding: 4px 8px;
  }

  :deep(.ant-card-body) {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  :deep(.ant-card-meta-description) {
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
}

.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-tags {
  margin: 12px 0;
  flex: 1;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  padding-top: 12px;
  border-top: 1px solid var(--admin-border-soft);
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
</style>
