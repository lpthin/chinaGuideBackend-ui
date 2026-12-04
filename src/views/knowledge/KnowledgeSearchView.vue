<template>
  <div class="knowledge-search-container admin-page">
    <PageTitle description="全文搜索文档、卡片和实体" />

    <!-- 平台档前置条件：未选客户就读不了、也搜不了。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>

    <div class="search-content">
      <div class="search-bar-section">
        <a-input-search
          v-model:value="searchQuery"
          placeholder="输入关键词搜索知识库..."
          enter-button="搜索"
          size="large"
          @search="handleSearch"
          :loading="loading"
          :disabled="requestedTenantId === null"
        />
        <div class="search-type-tabs">
          <a-radio-group v-model:value="searchType" button-style="solid" @change="handleFilterChange">
            <a-radio-button value="all">全部</a-radio-button>
            <a-radio-button value="document">文档</a-radio-button>
            <a-radio-button value="card">卡片</a-radio-button>
            <a-radio-button value="entity">实体</a-radio-button>
          </a-radio-group>
          <a-button type="link" @click="showAdvanced = !showAdvanced">
            <template #icon>
              <FilterOutlined v-if="!showAdvanced" />
              <UpOutlined v-else />
            </template>
            {{ showAdvanced ? '收起筛选' : '高级筛选' }}
          </a-button>
        </div>
      </div>

      <a-collapse v-if="showAdvanced" v-model:activeKey="advancedKey" class="advanced-filter" bordered>
        <a-collapse-panel key="1" header="筛选条件">
          <a-row :gutter="16">
            <a-col :xs="24" :sm="12" :md="6">
              <a-form-item label="分类">
                <a-select
                  v-model:value="filterCategoryId"
                  placeholder="选择分类"
                  allow-clear
                  style="width: 100%"
                >
                  <a-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
                    {{ cat.name }}
                  </a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :xs="24" :sm="12" :md="6">
              <a-form-item label="标签">
                <a-input
                  v-model:value="filterTag"
                  placeholder="输入标签"
                  allow-clear
                />
              </a-form-item>
            </a-col>
            <a-col :xs="24" :sm="12" :md="6">
              <a-form-item label="文件类型">
                <a-select
                  v-model:value="filterFileType"
                  placeholder="选择文件类型"
                  allow-clear
                  style="width: 100%"
                >
                  <a-select-option value="pdf">PDF</a-select-option>
                  <a-select-option value="word">Word</a-select-option>
                  <a-select-option value="ppt">PPT</a-select-option>
                  <a-select-option value="excel">Excel</a-select-option>
                  <a-select-option value="text">文本</a-select-option>
                  <a-select-option value="image">图片</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :xs="24" :sm="12" :md="6">
              <a-form-item label="时间范围">
                <a-select
                  v-model:value="filterTimeRange"
                  placeholder="选择时间范围"
                  style="width: 100%"
                >
                  <a-select-option value="all">全部</a-select-option>
                  <a-select-option value="7days">最近7天</a-select-option>
                  <a-select-option value="30days">最近30天</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
          </a-row>
          <div class="filter-actions">
            <a-button type="primary" @click="handleSearch" :disabled="requestedTenantId === null">
              <template #icon><SearchOutlined /></template>
              应用筛选
            </a-button>
            <a-button @click="resetFilters">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </div>
        </a-collapse-panel>
      </a-collapse>

      <div class="search-results-section" v-if="hasSearched">
        <div class="results-header">
          <div class="results-info">
            <span v-if="loading">搜索中...</span>
            <span v-else>
              找到 <strong>{{ total }}</strong> 条结果
              <span v-if="searchDuration" class="duration">(用时 {{ searchDuration.toFixed(2) }} 秒)</span>
            </span>
          </div>
          <div class="results-sort">
            <span class="sort-label">排序：</span>
            <a-radio-group v-model:value="sortBy" button-style="solid" size="small" @change="handleFilterChange">
              <a-radio-button value="relevance">相关度</a-radio-button>
              <a-radio-button value="time">最新</a-radio-button>
              <a-radio-button value="name">名称</a-radio-button>
            </a-radio-group>
          </div>
        </div>

        <a-spin :spinning="loading" tip="搜索中...">
          <div class="results-list" v-if="results.length > 0">
            <div
              v-for="item in results"
              :key="item.type + '-' + item.id"
              class="result-item"
              @click="handleResultClick(item)"
            >
              <div class="result-type-tag" :class="'type-' + item.type">
                <FileTextOutlined v-if="item.type === 'document'" />
                <FileOutlined v-else-if="item.type === 'card'" />
                <AppstoreOutlined v-else />
                {{ getTypeLabel(item.type) }}
              </div>
              <h3 class="result-title" v-html="sanitizeHighlight(item.highlightedTitle, item.title)"></h3>
              <p class="result-snippet" v-html="sanitizeHighlight(item.highlightedSnippet, item.snippet)"></p>
              <div class="result-meta">
                <span v-if="item.tags && item.tags.length > 0" class="result-tags">
                  <a-tag v-for="tag in item.tags.slice(0, 3)" :key="tag" color="blue" size="small">
                    {{ tag }}
                  </a-tag>
                </span>
                <span v-if="item.viewCount !== undefined" class="result-views">
                  <EyeOutlined /> {{ item.viewCount }}
                </span>
                <span v-if="item.createdAt" class="result-time">
                  <ClockCircleOutlined /> {{ formatTime(item.createdAt) }}
                </span>
              </div>
            </div>
          </div>

          <a-empty v-else-if="!loading" description="没有找到相关内容" class="empty-results" />
        </a-spin>

        <div class="pagination-wrapper" v-if="total > 0 && !loading">
          <a-pagination
            v-model:current="currentPage"
            :total="total"
            :page-size="pageSize"
            show-size-changer
            :page-size-options="['10', '20', '50']"
            show-quick-jumper
            show-total
            @change="handlePageChange"
            @showSizeChange="handleSizeChange"
          />
        </div>
      </div>

      <div class="search-placeholder" v-else>
        <div class="placeholder-icon">
          <SearchOutlined />
        </div>
        <template v-if="requestedTenantId === null">
          <h3>还没有选定客户</h3>
          <p>{{ notSentLine }}</p>
        </template>
        <template v-else>
          <h3>开始搜索知识库</h3>
          <p>输入关键词，搜索文档、知识卡片和实体</p>
          <div class="quick-searches">
            <span class="quick-label">热门搜索：</span>
            <a-tag
              v-for="keyword in hotKeywords"
              :key="keyword"
              color="blue"
              class="quick-tag"
              @click="quickSearch(keyword)"
            >
              {{ keyword }}
            </a-tag>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import {
  SearchOutlined,
  FilterOutlined,
  UpOutlined,
  ReloadOutlined,
  FileTextOutlined,
  FileOutlined,
  AppstoreOutlined,
  EyeOutlined,
  ClockCircleOutlined
} from '@ant-design/icons-vue'
import { knowledgeSearchApi, knowledgeCategoryApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import { formatTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import type { KnowledgeSearchResultItem, KnowledgeSearchQuery } from '../../types/knowledge'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'

const router = useRouter()
const authStore = useAuthStore()

// 这一屏按谁取数：超管只认右上角选定的客户，没选就不发请求（以前会静默落到编号 1 那一家）
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})
const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不搜任何一家的知识库。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不搜。'
  }
  return `这一屏只在编号 ${id} 的客户的知识库里搜。`
})
const notSentLine = ref('这一发没发出去，所以这里一条结果都不是（不是「这一家搜不到」）。请在右上角选一家客户。')

const searchQuery = ref('')
const searchType = ref<'all' | 'document' | 'card' | 'entity'>('all')
const sortBy = ref<'relevance' | 'time' | 'name'>('relevance')
const currentPage = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const hasSearched = ref(false)
const showAdvanced = ref(false)
const advancedKey = ref(['1'])

const filterCategoryId = ref<number | undefined>()
const filterTag = ref('')
const filterFileType = ref('')
const filterTimeRange = ref<'all' | '7days' | '30days'>('all')

const results = ref<KnowledgeSearchResultItem[]>([])
const total = ref(0)
const searchDuration = ref(0)

const categories = ref<{ id: number; name: string }[]>([])

const hotKeywords = ref<string[]>([])

const loadCategories = async () => {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    categories.value = []
    return
  }
  try {
    const res: any = await knowledgeCategoryApi.all(tenantId)
    const data = res?.records
    if (Array.isArray(data)) {
      categories.value = flattenCategories(data).map((cat: any) => ({ id: cat.id, name: cat.name }))
    }
  } catch (error) {
    message.error(`加载分类失败：${describeHttpError(error)}`)
  }
}

const loadHotKeywords = async () => {
  // 旧热词 API 已彻底拆除：热门搜索词改为空数组占位，后续若需可从关键词库 SOT 补充
  hotKeywords.value = []
}

const loadData = async () => {
  await Promise.all([
    loadCategories(),
    loadHotKeywords()
  ])
}

onMounted(async () => {
  await loadData()
})

watch(requestedTenantId, () => {
  // 换客户后，上一家的搜索结果不能继续摆着
  results.value = []
  total.value = 0
  searchDuration.value = 0
  hasSearched.value = false
  currentPage.value = 1
  loadData()
})

// 对带 <em> 高亮标签的内容做 XSS 转义：仅保留 <em></em> 标签，其余字符转义 < > &
const sanitizeHighlight = (highlighted?: string, fallback?: string): string => {
  const content = highlighted || fallback || ''
  if (!content) return ''
  return content.split(/(<\/?em>)/i).map(part => {
    if (part === '<em>' || part === '</em>') {
      return part
    }
    return part
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }).join('')
}

const handleSearch = async () => {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('还没选客户，这一发没有发出去，所以一条结果都没有搜。请在右上角选一家客户。')
    return
  }
  if (!searchQuery.value.trim()) {
    message.warning('请输入搜索关键词')
    return
  }

  loading.value = true
  hasSearched.value = true

  try {
    const params: KnowledgeSearchQuery = {
      query: searchQuery.value.trim(),
      type: searchType.value,
      categoryId: filterCategoryId.value,
      tag: filterTag.value || undefined,
      fileType: filterFileType.value || undefined,
      timeRange: filterTimeRange.value,
      sort: sortBy.value,
      page: currentPage.value,
      size: pageSize.value,
      tenantId
    }

    const res: any = await knowledgeSearchApi.search(params)
    const data = res?.data ?? res
    results.value = data?.records || []
    total.value = data?.total || 0
    searchDuration.value = data?.duration || 0
  } catch (error) {
    logError('knowledge/knowledge-search-view', '搜索失败:', error)
    message.error('搜索失败，请稍后重试')
    results.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const resetFilters = () => {
  filterCategoryId.value = undefined
  filterTag.value = ''
  filterFileType.value = ''
  filterTimeRange.value = 'all'
}

// 切换搜索类型或排序时重置到第 1 页
const handleFilterChange = () => {
  currentPage.value = 1
  handleSearch()
}

const handlePageChange = (page: number) => {
  currentPage.value = page
  handleSearch()
}

const handleSizeChange = (_current: number, size: number) => {
  pageSize.value = size
  currentPage.value = 1
  handleSearch()
}

const quickSearch = (keyword: string) => {
  searchQuery.value = keyword
  currentPage.value = 1
  handleSearch()
}

const typeLabels: Record<string, string> = {
  document: '文档',
  card: '知识卡片',
  entity: '实体',
}

const getTypeLabel = (type: string) => typeLabels[type] || type

const handleResultClick = (item: KnowledgeSearchResultItem) => {
  if (item.type === 'document') {
    router.push(`/workspace/knowledge/documents?id=${item.id}`)
  } else if (item.type === 'card') {
    router.push(`/workspace/knowledge/cards/${item.id}`)
  } else if (item.type === 'entity') {
    router.push(`/workspace/knowledge/graph`)
  }
}
</script>

<style lang="less" scoped>
/* 前置条件这一条是状态不是解释文字（SPEC-UI-11 B 类），保留常驻；套上信息底色让它有出处 */
.scope-hint {
  margin: 16px 24px 0;
  padding: 8px 12px;
  background: var(--admin-info-bg);
  border: 1px solid var(--admin-info-line);
  border-radius: var(--admin-radius-card);
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

/* 留白归外壳（.workspace-area 给一次 32px）：admin-page 在这里只负责页底色，不再叠第二层 padding
   （同 components/PageShell.vue 的做法）；内容留白仍由下面 .search-content 自己给 */
.knowledge-search-container.admin-page {
  padding: 0;
}

.knowledge-search-container {
  .search-content {
    padding: 24px;
  }
}

.search-bar-section {
  margin-bottom: 24px;

  .ant-input-search {
    margin-bottom: 16px;
  }

  .search-type-tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
}

.advanced-filter {
  margin-bottom: 24px;

  .filter-actions {
    margin-top: 16px;
    display: flex;
    gap: 12px;
    justify-content: flex-end;
  }
}

.search-results-section {
  .results-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px 0;
    border-bottom: 1px solid var(--admin-border-soft);
    margin-bottom: 16px;

    .results-info {
      color: var(--admin-text-secondary);
      font-size: var(--admin-font-size-body);

      strong {
        color: var(--admin-primary);
        font-size: var(--admin-font-size-title);
        margin: 0 4px;
      }

      .duration {
        color: var(--admin-text-muted);
        margin-left: 8px;
      }
    }

    .results-sort {
      display: flex;
      align-items: center;
      gap: 8px;

      .sort-label {
        color: var(--admin-text-secondary);
        font-size: var(--admin-font-size-dense);
      }
    }
  }

  .results-list {
    .result-item {
      padding: 20px;
      border: 1px solid var(--admin-border-soft);
      border-radius: 8px;
      margin-bottom: 16px;
      cursor: pointer;
      transition: all 0.2s ease;
      background: var(--admin-surface);

      &:hover {
        border-color: var(--admin-primary);
        box-shadow: 0 2px 8px rgba(24, 144, 255, 0.15);
        transform: translateY(-1px);
      }

      .result-type-tag {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 4px;
        font-size: var(--admin-font-size-caption);
        margin-bottom: 8px;
        font-weight: 500;

        &.type-document {
          background: var(--admin-run-bg);
          color: var(--admin-primary);
        }

        &.type-card {
          background: var(--admin-success-bg);
          color: var(--admin-success-text);
        }

        &.type-entity {
          background: var(--admin-wait-bg);
          color: var(--admin-burn-text);
        }
      }

      .result-title {
        font-size: var(--admin-font-size-title);
        font-weight: 600;
        color: var(--admin-text-primary);
        margin: 0 0 8px 0;
        line-height: 1.5;

        :deep(em) {
          font-style: normal;
          color: var(--admin-danger-text);
          font-weight: 600;
          background: #fff1f0;
          padding: 0 2px;
          border-radius: 2px;
        }
      }

      .result-snippet {
        font-size: var(--admin-font-size-body);
        color: var(--admin-text-secondary);
        line-height: 1.6;
        margin: 0 0 12px 0;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;

        :deep(em) {
          font-style: normal;
          color: var(--admin-danger-text);
          font-weight: 500;
          background: #fff1f0;
          padding: 0 2px;
          border-radius: 2px;
        }
      }

      .result-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
        font-size: var(--admin-font-size-caption);
        color: var(--admin-text-muted);

        .result-tags {
          display: flex;
          gap: 4px;
        }

        .result-views,
        .result-time {
          display: flex;
          align-items: center;
          gap: 4px;
        }
      }
    }
  }

  .empty-results {
    padding: 60px 0;
  }

  .pagination-wrapper {
    margin-top: 24px;
    display: flex;
    justify-content: center;
  }
}

.search-placeholder {
  text-align: center;
  padding: 80px 20px;

  .placeholder-icon {
    font-size: 64px;
    color: var(--admin-border-soft);
    margin-bottom: 24px;
  }

  h3 {
    font-size: var(--admin-font-size-title);
    color: var(--admin-text-primary);
    margin: 0 0 8px 0;
  }

  p {
    font-size: var(--admin-font-size-body);
    color: var(--admin-text-muted);
    margin: 0 0 32px 0;
  }

  .quick-searches {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;

    .quick-label {
      color: var(--admin-text-secondary);
      font-size: var(--admin-font-size-dense);
    }

    .quick-tag {
      cursor: pointer;
      transition: all 0.2s;

      &:hover {
        opacity: 0.8;
      }
    }
  }
}
</style>
