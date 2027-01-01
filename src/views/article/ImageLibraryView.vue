<template>
  <div class="image-library-page">
    <PageTitle :summary="pageSummary" />
    <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading">
      <!-- 四张纯白指标卡：全档聚合，不是把当前页加起来 -->
      <div class="stat-grid">
        <div class="stat-card stat-card--blue">
          <span class="stat-icon"><PictureOutlined /></span>
          <div class="stat-info">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : stats.total }}</div>
            <div class="stat-title">素材总数</div>
          </div>
        </div>
        <div class="stat-card stat-card--green">
          <span class="stat-icon"><InboxOutlined /></span>
          <div class="stat-info">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : stats.totalSize }}</div>
            <div class="stat-title">总容量</div>
          </div>
        </div>
        <div class="stat-card stat-card--orange">
          <span class="stat-icon"><EyeOutlined /></span>
          <div class="stat-info">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : stats.totalUsed }}</div>
            <div class="stat-title">使用次数</div>
          </div>
        </div>
        <div class="stat-card stat-card--plain">
          <span class="stat-icon"><FolderOutlined /></span>
          <div class="stat-info">
            <div class="stat-value">{{ requestedTenantId === null ? '—' : categoryCount }}</div>
            <div class="stat-title">分类数</div>
          </div>
        </div>
      </div>

      <!-- GEN-17/Q6：分类聚合 + 类型统计来自服务端全档聚合（旧 /workspace/media/projects|stats 并入），
           不再是当前页累加；点分类卡直接按该类别筛，未分类卡筛 NULL/空类别 -->
      <UiCard v-if="requestedTenantId !== null" class="media-overview" padding="sm">
        <div class="type-stats">
          <span class="type-stat">图片 <b>{{ stats.images }}</b></span>
          <span class="type-stat">视频 <b>{{ stats.videos }}</b></span>
          <span class="type-stat">音频 <b>{{ stats.audios }}</b></span>
          <span class="type-stat">文档 <b>{{ stats.documents }}</b></span>
        </div>
        <div v-if="projects.length" class="category-cards">
          <button
            v-for="p in projects"
            :key="p.name"
            type="button"
            class="category-card"
            :class="{ active: queryParams.category === p.name }"
            @click="selectProject(p.name)"
          >
            <span class="category-card__cover">
              <img v-if="p.coverUrl" :src="p.coverUrl" :alt="p.displayName || p.name" />
              <FolderOutlined v-else />
            </span>
            <span class="category-card__info">
              <span class="category-card__name">{{ p.displayName || p.name }}</span>
              <span class="category-card__meta">{{ p.count }} 个 · {{ formatFileSize(p.totalSize) }}</span>
            </span>
          </button>
        </div>
      </UiCard>

      <!-- 玻璃工具栏：搜索 + 类型分段 + 分类 + 视图切换 + 批量管理 + 唯一蓝色主操作「上传文件」 -->
      <div class="gallery-toolbar">
        <a-input-search
          v-model:value="queryParams.keyword"
          class="toolbar-search"
          placeholder="搜索文件名/标签"
          allow-clear
          @search="handleQueryChange"
        />
        <UiSegmented
          v-model="fileTypeTab"
          :options="fileTypeOptions"
          size="md"
          aria-label="素材类型"
        />
        <a-select
          v-model:value="queryParams.category"
          class="toolbar-select"
          placeholder="选择分类"
          allow-clear
          @change="handleQueryChange"
        >
          <a-select-option v-for="cat in categories" :key="cat.category" :value="cat.category">
            {{ cat.category }}（{{ cat.count }}）
          </a-select-option>
          <a-select-option v-if="uncategorizedCount > 0" value="uncategorized">
            未分类（{{ uncategorizedCount }}）
          </a-select-option>
        </a-select>
        <a-radio-group v-model:value="viewMode" class="view-switch" size="small">
          <a-radio-button value="grid">网格视图</a-radio-button>
          <a-radio-button value="list">列表视图</a-radio-button>
        </a-radio-group>
        <span class="toolbar-spacer"></span>
        <button
          type="button"
          class="glass-control"
          :class="{ 'is-active': batchMode }"
          :aria-pressed="batchMode"
          @click="toggleBatchMode"
        >
          批量管理
        </button>
        <a-button type="primary" :disabled="requestedTenantId === null" @click="showUploadModal = true">
          <template #icon><UploadOutlined /></template>
          上传文件
        </a-button>
      </div>

      <!-- 网格视图：4 列纯白卡片画廊，封面固定 16:10 -->
      <div v-if="viewMode === 'grid'" class="grid-view">
        <div v-if="imageList.length || uploading" class="grid-grid">
          <article
            v-for="item in imageList"
            :key="item.id"
            class="grid-item"
            :class="{ selected: selectedKeys.includes(item.id) }"
            tabindex="0"
            @click="onCardClick(item)"
            @keydown.enter="onCardClick(item)"
          >
            <div class="card-check" @click.stop>
              <a-checkbox :checked="selectedKeys.includes(item.id)" @change="toggleSelect(item.id)" />
            </div>
            <div class="card-actions" @click.stop>
              <button type="button" class="card-icon-btn" title="复制链接" aria-label="复制链接" @click="copyUrl(item)">
                <CopyOutlined />
              </button>
              <a-popconfirm title="确定要删除这张图片吗？" @confirm="handleDelete(item.id)">
                <button type="button" class="card-icon-btn card-icon-btn--danger" title="删除" aria-label="删除">
                  <DeleteOutlined />
                </button>
              </a-popconfirm>
            </div>
            <div class="image-thumbnail">
              <!-- 素材库自 Spec-J 起列的是全部类别（文档、取证截图都在里面），
                   无脑 <img> 会让 .docx 与磁盘上已不存在的文件在网格里画成碎图，
                   还往控制台刷 onerror。非图片给类别块，图片读不出来给占位。 -->
              <img
                v-if="isImageItem(item) && !failedIds.has(item.id)"
                :src="item.url"
                :alt="item.name"
                @error="onThumbError(item.id)"
              />
              <div v-else class="file-tile">
                <PictureOutlined v-if="isImageItem(item)" class="file-tile__icon" />
                <span v-else class="file-tile__ext">{{ extOf(item) }}</span>
                <span class="file-tile__note">{{ isImageItem(item) ? '文件读不出来' : '非图片' }}</span>
              </div>
            </div>
            <div class="image-info">
              <span class="image-name" :title="item.name">{{ item.name }}</span>
              <span class="image-size">{{ formatFileSize(item.fileSize) }}</span>
            </div>
          </article>
          <template v-if="uploading">
            <div v-for="n in 2" :key="`upload-placeholder-${n}`" class="upload-placeholder" aria-hidden="true">
              <span class="upload-placeholder__cover"></span>
              <span class="upload-placeholder__line"></span>
            </div>
          </template>
        </div>
        <!-- M-P71：这一屏的空会被读成「素材没了」，「读不到」与「真的没有」只认后端那一句 -->
        <div v-else class="empty-panel">
          <empty-list-hint
            :loading="loading"
            :read-failed="readFailed"
            :retry="loadData"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            :not-sent="notSentLine"
            :can-create="requestedTenantId !== null"
            create-label="上传文件"
            @create="showUploadModal = true"
          />
        </div>
      </div>

      <!-- 列表视图 -->
      <div v-else class="list-view">
        <UiCard class="table-card" padding="none">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :data-source="imageList"
            :columns="listColumns"
            :row-key="(record: any) => record.id"
            :row-selection="tableRowSelection"
            :pagination="false"
            :error="imageError"
            :retry="loadData"
          >
            <!-- 列表形态与网格形态念同一句：空态的成因只认后端回的 emptyLine -->
            <template #emptyText>
              <empty-list-hint
                :loading="loading"
                :read-failed="readFailed"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
                :not-sent="notSentLine"
                :can-create="requestedTenantId !== null"
                create-label="上传文件"
                @create="showUploadModal = true"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'preview'">
                <img
                  v-if="isImageItem(record) && !failedIds.has(record.id)"
                  :src="record.url"
                  class="table-thumbnail"
                  @click="previewImage(record)"
                  @error="onThumbError(record.id)"
                />
                <div v-else class="file-tile file-tile--small">
                  <PictureOutlined v-if="isImageItem(record)" class="file-tile__icon" />
                  <span v-else class="file-tile__ext">{{ extOf(record) }}</span>
                </div>
              </template>
              <template v-else-if="column.key === 'tags'">
                <div class="table-tags">
                  <a-tag
                    v-for="tag in getItemTags(record).slice(0, 3)"
                    :key="tag"
                    size="small"
                    color="blue"
                  >
                    {{ tag }}
                  </a-tag>
                  <span v-if="getItemTags(record).length > 3" class="more-tags">
                    +{{ getItemTags(record).length - 3 }}
                  </span>
                </div>
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-space>
                  <a-button type="link" size="small" @click="previewImage(record)">预览</a-button>
                  <a-button type="link" size="small" @click="copyUrl(record)">复制链接</a-button>
                  <a-popconfirm
                    title="确定要删除这张图片吗？"
                    @confirm="handleDelete(record.id)"
                  >
                    <a-button type="link" size="small" danger>删除</a-button>
                  </a-popconfirm>
                </a-space>
              </template>
            </template>
          </DataTable>
        </UiCard>
      </div>

      <div class="pagination-wrapper">
        <a-pagination
          v-model:current="pagination.page"
          v-model:pageSize="pagination.size"
          :total="pagination.total"
          :show-size-changer="true"
          :show-quick-jumper="true"
          :page-size-options="['12', '24', '48', '96']"
          :show-total="(total: number) => `共 ${total} 条`"
          @change="handlePageChange"
        />
      </div>
    </a-spin>

    <!-- 批量操作条：选中素材后从底部浮出 -->
    <Transition name="batch-bar">
      <div v-if="selectedKeys.length > 0" class="batch-bar">
        <span class="batch-bar__count">已选 {{ selectedKeys.length }} 项</span>
        <button
          type="button"
          class="batch-bar__btn batch-bar__btn--danger"
          :disabled="requestedTenantId === null"
          @click="batchDelete"
        >
          批量删除 ({{ selectedKeys.length }})
        </button>
        <button type="button" class="batch-bar__btn batch-bar__btn--ghost" @click="clearSelection">
          取消选择
        </button>
      </div>
    </Transition>

    <!-- 上传：拖拽区放居中玻璃 Sheet -->
    <UiSheet
      v-model:open="showUploadModal"
      title="上传文件"
      :width="520"
      confirm-text="开始上传"
      cancel-text="取消"
      :loading="uploading"
      @confirm="handleUploadOk"
    >
      <div v-if="uploading" class="upload-progress" role="progressbar" :aria-valuenow="uploadProgress" aria-valuemin="0" aria-valuemax="100">
        <span class="upload-progress__bar" :style="{ width: `${uploadProgress}%` }"></span>
      </div>
      <p v-if="uploading" class="upload-progress__label">正在上传 {{ uploadProgress }}%</p>
      <a-upload-dragger
        v-model:file-list="uploadFileList"
        class="upload-dragger"
        :before-upload="beforeUpload"
        :show-upload-list="true"
        :multiple="true"
        accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
      >
        <p class="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p class="ant-upload-text">点击或拖拽文件到这个区域上传</p>
        <p class="ant-upload-hint">
          支持单个或批量上传图片、视频和文档文件
        </p>
      </a-upload-dragger>
      <div class="upload-category">
        <a-form layout="vertical">
          <a-form-item label="分类" extra="可选已有分类，也可直接输入新分类名">
            <a-auto-complete
              v-model:value="uploadCategory"
              :options="categoryOptions"
              style="width: 100%"
              placeholder="选择已有分类，或输入新分类"
              allow-clear
              :filter-option="filterCategoryOption"
            />
          </a-form-item>
        </a-form>
      </div>
    </UiSheet>

    <!-- 素材预览抽屉：大图 + 元信息 + 替换 / 删除 -->
    <UiDrawer
      v-model:open="showPreviewModal"
      :title="previewItem?.name || '素材预览'"
      :subtitle="previewSubtitle"
      :width="460"
    >
      <template v-if="previewItem">
        <div class="preview-stage">
          <img
            v-if="isImageItem(previewItem) && !failedIds.has(previewItem.id)"
            :src="previewItem.url"
            :alt="previewItem.name"
            class="preview-image"
            @error="onThumbError(previewItem.id)"
          />
          <div v-else class="preview-fallback">
            <PictureOutlined />
            <p>{{ isImageItem(previewItem) ? '这张图在服务器上读不出来了（文件可能已被清理），下面的地址是它记录的位置' : `这不是图片，是 ${extOf(previewItem)} 文件，预览打不开` }}</p>
          </div>
        </div>
        <dl class="preview-facts">
          <div>
            <dt>文件名</dt>
            <dd>{{ previewItem.name }}</dd>
          </div>
          <div>
            <dt>文件大小</dt>
            <dd>{{ previewItem.fileSize ? formatFileSize(previewItem.fileSize) : '-' }}</dd>
          </div>
          <div>
            <dt>分辨率</dt>
            <dd>{{ formatResolution(previewItem) }}</dd>
          </div>
          <div>
            <dt>分类</dt>
            <dd>{{ previewItem.category || '-' }}</dd>
          </div>
          <div>
            <dt>标签</dt>
            <dd>
              <span v-if="!getItemTags(previewItem).length">-</span>
              <span v-else class="preview-tags">
                <a-tag
                  v-for="tag in getItemTags(previewItem)"
                  :key="tag"
                  size="small"
                  color="blue"
                >
                  {{ tag }}
                </a-tag>
              </span>
            </dd>
          </div>
          <div>
            <dt>使用次数</dt>
            <dd>{{ previewItem.useCount ?? 0 }} 次</dd>
          </div>
          <div>
            <dt>上传时间</dt>
            <dd>{{ previewItem.createdAt ? formatDateTime(previewItem.createdAt) : '-' }}</dd>
          </div>
        </dl>
      </template>
      <template #footer>
        <input
          ref="replaceInputRef"
          type="file"
          class="replace-input"
          accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
          @change="onReplaceFileChange"
        />
        <button type="button" class="drawer-btn" :disabled="replacing" @click="copyPreviewUrl">
          复制链接
        </button>
        <button type="button" class="drawer-btn" :disabled="replacing || requestedTenantId === null" @click="triggerReplace">
          {{ replacing ? '替换中…' : '替换文件' }}
        </button>
        <a-popconfirm title="确定要删除这张图片吗？" @confirm="deleteFromPreview">
          <button type="button" class="drawer-btn drawer-btn--danger" :disabled="replacing">
            删除
          </button>
        </a-popconfirm>
      </template>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PictureOutlined,
  InboxOutlined,
  EyeOutlined,
  FolderOutlined,
  UploadOutlined,
  CopyOutlined,
  DeleteOutlined,
} from '@ant-design/icons-vue'
import { imageLibraryApi } from '../../api/article'
import { describeHttpError } from '../../api/http'
import { formatDateTime, formatFileSize } from '../../utils/format'
import type { ImageLibrary, ImageLibraryProject, ImageLibraryStats } from '../../types/article'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  asEmptyReason,
  JUMP_BACK_NOTICE,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiDrawer, UiSheet } from '../../components/ui'

const authStore = useAuthStore()
// 超管要选定一家客户才发请求；原来这里「没选就退回 1 号家」，读的、删的、上传的都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})
const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的素材。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的素材。`
})
const notSentLine = ref('')

const loading = ref(false)
const uploading = ref(false)
const uploadProgress = ref(0)
const showUploadModal = ref(false)
const showPreviewModal = ref(false)
const previewItem = ref<ImageLibrary | null>(null)
const uploadCategory = ref('')
const uploadFileList = ref<any[]>([])

const stats = reactive({
  total: 0,
  totalSize: '0 KB',
  totalUsed: 0,
  images: 0,
  videos: 0,
  audios: 0,
  documents: 0,
})

const queryParams = reactive({
  category: undefined as string | undefined,
  fileType: undefined as string | undefined,
  keyword: '',
})

const pagination = reactive({
  page: 1,
  size: 24,
  total: 0,
})

const viewMode = ref<'grid' | 'list'>('grid')
const batchMode = ref(false)
const selectedKeys = ref<number[]>([])
const imageList = ref<ImageLibrary[]>([])
// 空态成因只认后端那一句（M-P71）：界面不改写，也不替后端猜是哪一种空
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const imageError = ref<string | null>(null)

const fileTypeOptions = [
  { label: '全部', value: 'all' },
  { label: '图片', value: 'image' },
  { label: '视频', value: 'video' },
  { label: '文档', value: 'document' },
]

const fileTypeTab = computed({
  get: () => queryParams.fileType || 'all',
  set: (value: string | number) => {
    const next = String(value)
    queryParams.fileType = next === 'all' ? undefined : next
    pagination.page = 1
    loadData()
  },
})

const pageSummary = computed(() => {
  if (requestedTenantId.value === null) return '尚未选定客户 · 这一屏不读取任何素材'
  if (loading.value) return '正在读取素材…'
  if (readFailed.value) return '素材列表这一发没读上来，可重试'
  return `共 ${pagination.total} 项素材 · ${categoryCount.value} 个分类`
})

const previewSubtitle = computed(() => {
  const item = previewItem.value
  if (!item) return ''
  const parts = [item.category, formatFileSize(item.fileSize)]
  return parts.filter(Boolean).join(' · ')
})

// Spec-J：筛选项读 /media/categories 真数据。旧版这里硬编码六个假类别，
// 与库里的真实类别一个都对不上——选任何一项都筛不出东西。
const categories = ref<{ category: string; count: number }[]>([])

async function loadCategories() {
  if (requestedTenantId.value === null) {
    categories.value = []
    return
  }
  try {
    categories.value = await imageLibraryApi.categories(requestedTenantId.value)
  } catch (error) {
    logError('article/image-library-view', '类别列表加载失败:', error)
    categories.value = []
  }
}

const categoryCount = computed(() => categories.value.length)

/** 上传弹窗的分类下拉：已有分类作候选，也允许直接敲新名字（素材分类没有独立字典表） */
const categoryOptions = computed(() =>
  categories.value.map(cat => ({ value: cat.category }))
)

// GEN-17/Q6：分类聚合（旧 /workspace/media/projects 并入素材库）
const projects = ref<ImageLibraryProject[]>([])
const uncategorizedCount = computed(
  () => projects.value.find(p => p.name === 'uncategorized')?.count || 0
)

/** 全档聚合：四张卡与每一行的 useCount 同一算数，不是「把当前页加起来」 */
function applyStats(row: ImageLibraryStats | null | undefined) {
  stats.total = row?.total || 0
  stats.totalSize = formatFileSize(row?.totalSize || 0)
  stats.totalUsed = row?.totalUsed || 0
  stats.images = row?.images || 0
  stats.videos = row?.videos || 0
  stats.audios = row?.audios || 0
  stats.documents = row?.documents || 0
}

async function loadAggregates() {
  if (requestedTenantId.value === null) {
    projects.value = []
    applyStats(null)
    return
  }
  try {
    const [projectRows, statRow] = await Promise.all([
      imageLibraryApi.projects(requestedTenantId.value),
      imageLibraryApi.stats(requestedTenantId.value),
    ])
    projects.value = projectRows || []
    applyStats(statRow)
  } catch (error) {
    logError('article/image-library-view', '分类聚合/类型统计加载失败:', error)
    projects.value = []
    applyStats(null)
  }
}

/** 点分类卡：再点一次取消筛选；未分类卡传 uncategorized，由后端筛 NULL/空类别 */
function selectProject(name: string) {
  queryParams.category = queryParams.category === name ? undefined : name
  handleQueryChange()
}

const listColumns = [
  { title: '预览', key: 'preview', width: 80 },
  { title: '文件名', dataIndex: 'name', key: 'name', width: 200, ellipsis: true },
  { title: '分类', dataIndex: 'category', key: 'category', width: 100 },
  { title: '标签', key: 'tags', width: 200, ellipsis: true },
  { title: '文件大小', key: 'fileSize', width: 100, customRender: ({ record }: { record: ImageLibrary }) => formatFileSize(record.fileSize) },
  { title: '分辨率', key: 'resolution', width: 110, customRender: ({ record }: { record: ImageLibrary }) => formatResolution(record) },
  { title: '使用次数', dataIndex: 'useCount', key: 'useCount', width: 90 },
  { title: '上传时间', key: 'createdAt', width: 170, customRender: ({ record }: { record: ImageLibrary }) => formatDateTime(record.createdAt) },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 200 },
]

const tableRowSelection = computed(() => ({
  selectedRowKeys: selectedKeys.value,
  onChange: (keys: (string | number)[]) => {
    selectedKeys.value = keys.map(Number)
  },
}))

function formatResolution(item: ImageLibrary | null): string {
  if (!item || !item.width || !item.height) return '-'
  return `${item.width} × ${item.height}`
}

function getItemTags(item: ImageLibrary): string[] {
  if (!item.tags) return []
  if (Array.isArray(item.tags)) return item.tags
  if (typeof item.tags === 'string') return item.tags.split(',').filter(t => t.trim())
  return []
}

function toggleSelect(id: number) {
  const index = selectedKeys.value.indexOf(id)
  if (index > -1) {
    selectedKeys.value.splice(index, 1)
  } else {
    selectedKeys.value.push(id)
  }
}

function clearSelection() {
  selectedKeys.value = []
}

function toggleBatchMode() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedKeys.value = []
}

/** 卡片点击：批量管理里是勾选，平时打开右侧预览抽屉 */
function onCardClick(item: ImageLibrary) {
  if (batchMode.value) {
    toggleSelect(item.id)
    return
  }
  previewImage(item)
}

function previewImage(item: ImageLibrary) {
  previewItem.value = item
  showPreviewModal.value = true
}

/** 读不出来的缩略图（磁盘上文件已被清理）记在这里：一块占位代替浏览器碎图 + 一条 onerror */
const failedIds = ref<Set<number>>(new Set())
function onThumbError(id: number) {
  if (!failedIds.value.has(id)) failedIds.value = new Set(failedIds.value).add(id)
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i

/**
 * 素材库列的是全部类别，fileType 存的是 MIME；上传时没识别出类型的行落在
 * application/octet-stream，只能退回按文件名后缀判。
 */
function isImageItem(item: ImageLibrary): boolean {
  const t = (item.fileType || '').toLowerCase()
  if (t.startsWith('image/')) return true
  if (t && t !== 'application/octet-stream') return false
  return IMAGE_EXT.test(item.url || '') || IMAGE_EXT.test(item.name || '')
}

function extOf(item: ImageLibrary): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(item.name || item.url || '')
  return m ? m[1].toUpperCase() : '文件'
}

function copyUrl(item: ImageLibrary) {
  const fullUrl = window.location.origin + item.url
  navigator.clipboard.writeText(fullUrl).then(() => {
    message.success('链接已复制')
  }).catch(() => {
    message.error('浏览器已阻止复制，请手动复制链接')
  })
}

function beforeUpload(file: any) {
  const isLt10M = file.size / 1024 / 1024 < 10
  if (!isLt10M) {
    message.error('文件大小不能超过 10MB')
    return false
  }
  return true
}

function handleUploadProgress(progress: number) {
  uploadProgress.value = progress
}

async function handleUploadOk() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，上传这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (uploadFileList.value.length === 0) {
    message.warning('请选择要上传的文件')
    return
  }

  uploading.value = true
  uploadProgress.value = 0
  try {
    const formData = new FormData()
    uploadFileList.value.forEach((fileItem) => {
      if (fileItem.originFileObj) {
        formData.append('files', fileItem.originFileObj)
      }
    })
    const category = uploadCategory.value.trim()
    if (category) {
      formData.append('category', category)
    }
    formData.append('tenantId', String(requestedTenantId.value))

    await imageLibraryApi.uploadBatch(formData, handleUploadProgress)
    message.success('上传成功')
    showUploadModal.value = false
    uploadFileList.value = []
    uploadCategory.value = ''
    selectedKeys.value = []
    await loadData()
    await loadAggregates()
  } catch (error) {
    logError('article/image-library-view', '上传失败:', error)
    message.error(describeHttpError(error))
  } finally {
    uploading.value = false
  }
}

// 删除/批量删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，删除这一发没发出去。请在右上角选一家客户。')
      return
    }
    try {
      await imageLibraryApi.delete(id, requestedTenantId.value)
      message.success('删除成功')
      selectedKeys.value = selectedKeys.value.filter(k => k !== id)
      if (previewItem.value?.id === id) {
        previewItem.value = null
        showPreviewModal.value = false
      }
      await loadData()
      await loadAggregates()
    } catch (error) {
      logError('article/image-library-view', '删除失败:', error)
      message.error(describeHttpError(error))
    }
  })
}

function deleteFromPreview() {
  if (!previewItem.value) return
  void handleDelete(previewItem.value.id)
}

function copyPreviewUrl() {
  if (previewItem.value) copyUrl(previewItem.value)
}

const replaceInputRef = ref<HTMLInputElement | null>(null)
const replacing = ref(false)

function triggerReplace() {
  if (replacing.value) return
  replaceInputRef.value?.click()
}

/** 替换：先上传新文件，成功后再删掉旧素材（没有原地替换接口，两步都走既有 API） */
async function onReplaceFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !previewItem.value) return
  const target = previewItem.value
  if (!beforeUpload(file)) return
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，替换这一发没发出去。请在右上角选一家客户。')
      return
    }
    replacing.value = true
    try {
      const formData = new FormData()
      formData.append('files', file)
      if (target.category) formData.append('category', target.category)
      formData.append('tenantId', String(requestedTenantId.value))
      await imageLibraryApi.uploadBatch(formData)
      await imageLibraryApi.delete(target.id, requestedTenantId.value)
      message.success('替换成功')
      previewItem.value = null
      showPreviewModal.value = false
      selectedKeys.value = selectedKeys.value.filter(k => k !== target.id)
      await loadData()
      await loadAggregates()
    } catch (error) {
      logError('article/image-library-view', '替换失败:', error)
      message.error(describeHttpError(error))
    } finally {
      replacing.value = false
    }
  })
}

async function batchDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，批量删除这一发没发出去。请在右上角选一家客户。')
      return
    }
    if (selectedKeys.value.length === 0) {
      message.warning('请选择要删除的文件')
      return
    }
    try {
      await imageLibraryApi.batchDelete(selectedKeys.value, requestedTenantId.value)
      message.success('批量删除成功')
      selectedKeys.value = []
      await loadData()
      await loadAggregates()
    } catch (error) {
      logError('article/image-library-view', '批量删除失败:', error)
      message.error(describeHttpError(error))
    }
  })
}

function handleQueryChange() {
  pagination.page = 1
  loadData()
}

function handlePageChange(page: number, size: number) {
  pagination.page = page
  pagination.size = size
  loadData()
}

async function loadData() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  imageError.value = null
  notSentLine.value = ''
  const id = requestedTenantId.value
  if (id === null) {
    // 没选定客户：这一发不发，也不把上一家的素材继续摆着
    imageList.value = []
    pagination.total = 0
    selectedKeys.value = []
    stats.total = 0
    stats.totalSize = '0 KB'
    stats.totalUsed = 0
    notSentLine.value = '当前没有选定客户，这一发没发出去，所以这里的素材一条都不是（不是「这一家没有素材」）。请在右上角选一家客户。'
    loading.value = false
    return
  }
  try {
    const params: any = {
      tenantId: id,
      page: pagination.page,
      size: pagination.size,
    }
    if (queryParams.category) params.category = queryParams.category
    if (queryParams.fileType) params.fileType = queryParams.fileType
    if (queryParams.keyword) params.keyword = queryParams.keyword

    const result = await imageLibraryApi.list(params)
    imageList.value = result.records || []
    pagination.total = result.total || 0
    const extras = result as any
    emptyLine.value = extras?.emptyLine || ''
    emptyReason.value = asEmptyReason(extras?.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.page)) {
      pagination.page = 1
      await loadData()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    logError('article/image-library-view', '加载文件列表失败:', error)
    const said = describeHttpError(error)
    readFailed.value = said
    imageError.value = (error as { message?: string })?.message || '加载文件列表失败'
    imageList.value = []
    pagination.total = 0
  } finally {
    loading.value = false
  }
}

function filterCategoryOption(input: string, option: any) {
  return String(option.value).toLowerCase().includes(input.toLowerCase())
}

watch(requestedTenantId, () => {
  selectedKeys.value = []
  pagination.page = 1
  loadData()
  loadCategories()
  loadAggregates()
})

onMounted(() => {
  loadData()
  loadCategories()
  loadAggregates()
})
</script>

<style scoped lang="less">
.image-library-page {
  width: 100%;
  padding: 0 0 24px;
  font-family: var(--ui-font-family);
  color: var(--ui-label);
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

/* 四张纯白指标卡 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-2px);
  }

  &--blue .stat-icon {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &--green .stat-icon {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &--orange .stat-icon {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
  }

  &--plain .stat-icon {
    color: var(--ui-label-2);
    background: var(--ui-fill);
  }
}

.stat-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  font-size: 18px;
}

.stat-info {
  flex: 1;
  min-width: 0;
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-title {
  margin-top: 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

/* GEN-17：分类聚合卡 + 类型统计条（数据来自 /media/projects 与 /media/stats） */
.media-overview {
  margin-bottom: var(--ui-gap);
}

.type-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.type-stat {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);

  b {
    margin-left: 6px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.category-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.category-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 176px;
  padding: 7px 10px;
  text-align: left;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
  cursor: pointer;
  transition:
    border-color var(--ui-dur-fast) ease,
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    border-color: color-mix(in srgb, var(--ui-accent) 34%, transparent);
  }

  &:active {
    transform: scale(0.98);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.active {
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }

  &__cover {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    overflow: hidden;
    color: var(--ui-label-3);
    font-size: 16px;
    background: var(--ui-fill);
    border-radius: 9px;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  &__info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__name {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__meta {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }
}

/* 玻璃工具栏：玻璃只用于工具控件与浮层，内容卡片保持纯白 */
.gallery-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: var(--ui-gap);
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.toolbar-search {
  width: min(260px, 100%);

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

.view-switch {
  :deep(.ant-radio-button-wrapper) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: calc(var(--ui-control-height-md) - 2px);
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
}

/* 4 列纯白卡片画廊：封面固定 16:10 */
.grid-view {
  position: relative;
}

.grid-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.grid-item {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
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

  &:hover .card-actions,
  &:focus-within .card-actions {
    opacity: 1;
    pointer-events: auto;
  }

  &.selected {
    border-color: var(--ui-accent);
    box-shadow:
      0 0 0 2px var(--ui-accent-soft),
      var(--ui-shadow-card);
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

.card-check {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  box-shadow: var(--ui-shadow-control);
}

.card-actions {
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

.image-thumbnail {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--ui-surface-subtle);

  img {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.image-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 11px;
  border-top: 1px solid var(--ui-hairline);
}

.image-name {
  min-width: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.image-size {
  flex: none;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

/* 上传中的占位卡片 */
.upload-placeholder {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__cover {
    width: 100%;
    aspect-ratio: 16 / 10;
    background: linear-gradient(90deg, var(--ui-fill) 0%, var(--ui-fill-hover) 50%, var(--ui-fill) 100%);
    background-size: 200% 100%;
    animation: upload-shimmer 1.2s linear infinite;
  }

  &__line {
    height: 34px;
    margin: 8px 11px;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-sm);
    animation: upload-shimmer 1.2s linear infinite;
  }
}

@keyframes upload-shimmer {
  from {
    background-position: 200% 0;
  }

  to {
    background-position: -200% 0;
  }
}

/* 非图片 / 读不出来的素材：铺满那块 16:10 的位置，别把网格顶变形 */
.file-tile {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--ui-label-3);
  background: var(--ui-surface-subtle);

  &__icon {
    font-size: 22px;
  }

  &__ext {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    letter-spacing: 0.5px;
  }

  &__note {
    font-size: var(--ui-font-micro);
  }

  &--small {
    position: static;
    width: 60px;
    height: 60px;
    border-radius: var(--ui-radius-sm);
  }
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

.table-card {
  overflow: hidden;
}

.table-tags {
  display: flex;
  align-items: center;
  gap: 4px;

  .more-tags {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  :deep(.ant-tag) {
    margin: 0;
  }
}

.table-thumbnail {
  width: 60px;
  height: 60px;
  object-fit: cover;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--ui-gap);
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

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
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

/* 上传 Sheet 内部 */
.upload-progress {
  position: relative;
  width: 100%;
  height: 4px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &__bar {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--ui-accent);
    border-radius: var(--ui-radius-pill);
    transition: width var(--ui-dur-fast) ease;
  }

  &__label {
    margin: -6px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }
}

.upload-dragger {
  :deep(.ant-upload-drag) {
    background: var(--ui-surface-subtle);
    border: 1px dashed var(--ui-control-border);
    border-radius: var(--ui-radius-tile);
  }

  :deep(.ant-upload-text) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }

  :deep(.ant-upload-hint) {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

.upload-category {
  margin-top: 4px;
}

/* 预览抽屉内部 */
.preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  padding: 10px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.preview-image {
  display: block;
  max-width: 100%;
  max-height: 46vh;
  object-fit: contain;
  border-radius: 10px;
}

.preview-fallback {
  padding: 28px 12px;
  color: var(--ui-label-3);
  font-size: 22px;
  text-align: center;

  p {
    margin-top: 10px;
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }
}

.preview-facts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 16px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  > div {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    flex: none;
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

.preview-tags {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;

  :deep(.ant-tag) {
    margin: 0;
  }
}

.replace-input {
  display: none;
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

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &--danger {
    color: var(--ui-danger-text);
  }
}

@media (max-width: 1180px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .grid-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .stat-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .grid-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-spacer {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .grid-item,
  .upload-placeholder__cover,
  .upload-placeholder__line,
  .batch-bar-enter-active,
  .batch-bar-leave-active {
    animation: none;
    transition: none;
  }
}
</style>
