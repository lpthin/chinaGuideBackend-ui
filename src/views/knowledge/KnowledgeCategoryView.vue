<template>
  <div class="knowledge-category-page">
    <PageTitle :summary="pageSummary">
      <template #extra>
        <a-button
          v-if="requestedTenantId !== null && !canCreateHere"
          type="primary"
          class="create-category-btn"
          @click="showAddModal"
        >
          <template #icon><PlusOutlined /></template>
          新建分类
        </a-button>
      </template>
    </PageTitle>
    <a-spin :spinning="loading">
      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类）。
           下面那条「卡片数没读回来」是错误态（C 类），保留原 a-alert。 -->
      <p class="scope-hint">{{ scopeNotice }}</p>
      <a-alert
        v-if="statsFailed"
        class="scope-alert"
        type="error"
        show-icon
        :message="`下面那张「知识卡片」没从后端读回来：${statsFailed}。这一格摆的是 —，不是 0。`"
      />

      <!-- 三张纯白指标卡：分类总数 / 知识卡片 / 最大层级 -->
      <div class="stat-grid">
        <div class="stat-card tone-blue">
          <span class="stat-icon" aria-hidden="true"><ApartmentOutlined /></span>
          <div class="stat-info">
            <div class="stat-title">分类总数</div>
            <div class="stat-value">{{ statText(stats.totalCategories) }}</div>
          </div>
        </div>
        <div class="stat-card tone-indigo">
          <span class="stat-icon" aria-hidden="true"><FileTextOutlined /></span>
          <div class="stat-info">
            <div class="stat-title">知识卡片</div>
            <div class="stat-value">{{ statText(stats.totalCards) }}</div>
          </div>
        </div>
        <div class="stat-card tone-orange">
          <span class="stat-icon" aria-hidden="true"><ArrowUpOutlined /></span>
          <div class="stat-info">
            <div class="stat-title">最大层级</div>
            <div class="stat-value">{{ statText(stats.maxLevel) }}</div>
          </div>
        </div>
      </div>

      <!-- 双栏工作台：左 300px 分类树，右选中分类的纯白详情卡 -->
      <div class="category-workbench">
        <UiCard class="tree-pane" padding="md">
          <template #header>
            <div class="pane-head">
              <div class="pane-titles">
                <h3 class="pane-title">分类结构</h3>
                <p class="pane-sub">{{ treeSubline }}</p>
              </div>
              <div class="tree-tools">
                <!-- 文案跟「文章分类」那张卡对齐（展开/收起/新增）：窄容器里不挤成折行 -->
                <a-button size="small" class="tool-btn" @click="expandAll">
                  <template #icon><DownOutlined /></template>
                  展开
                </a-button>
                <a-button size="small" class="tool-btn" @click="collapseAll">
                  <template #icon><UpOutlined /></template>
                  收起
                </a-button>
                <a-button v-if="requestedTenantId !== null" size="small" class="tool-btn" @click="showAddModal">
                  <template #icon><PlusOutlined /></template>
                  新增
                </a-button>
              </div>
            </div>
          </template>

          <div class="tree-search-row">
            <a-input-search
              v-model:value="searchText"
              placeholder="搜索分类"
              class="tree-search"
              allow-clear
              @search="onSearch"
            />
          </div>

          <div class="tree-body">
            <a-tree
              v-if="filteredTreeData.length"
              v-model:selectedKeys="selectedKeys"
              v-model:expandedKeys="expandedKeys"
              :tree-data="filteredTreeData"
              :show-icon="true"
              :draggable="true"
              @drop="onDrop"
              @select="onSelect"
            >
              <template #icon="{ isLeaf }">
                <FolderOutlined v-if="!isLeaf" />
                <FileOutlined v-else />
              </template>
              <template #title="{ key, title, status, icon, documentCount, cardCount, totalCount }">
                <div class="tree-node">
                  <span class="node-title">{{ title }}</span>
                  <a-tag v-if="status === 'disabled'" color="default" size="small">停用</a-tag>
                  <span class="node-count">
                    <a-tooltip :title="`文档: ${documentCount || 0}, 卡片: ${cardCount || 0}`">
                      {{ totalCount || 0 }}篇
                    </a-tooltip>
                  </span>
                  <div class="node-actions" @click.stop @mousedown.stop>
                    <UiPopover placement="bottom-end" :width="112" aria-label="分类操作">
                      <template #trigger>
                        <button type="button" class="node-more-btn" aria-label="更多操作" title="更多操作">
                          <EllipsisOutlined />
                        </button>
                      </template>
                      <template #default="{ close }">
                        <div class="node-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            class="node-menu__item"
                            @click="close(); editCategory(key)"
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            class="node-menu__item is-danger"
                            @click="close(); deleteCategory(key)"
                          >
                            删除
                          </button>
                        </div>
                      </template>
                    </UiPopover>
                  </div>
                </div>
              </template>
            </a-tree>
            <a-empty
              v-else-if="searchText"
              :description="`没找到名字里带「${searchText}」的分类（是在这一屏已读到的 ${categories.length} 个分类里找的）`"
            />
            <!-- 「暂无分类」在这一屏会被读成「这家还没建分类」，而它也可能是没发请求或读失败 -->
            <empty-list-hint
              v-else
              :loading="loading"
              :not-sent="notSentLine"
              :read-failed="readFailed"
              :retry="loadData"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :can-create="canCreateHere"
              create-label="新增分类"
              @create="showAddModal"
            />
          </div>
        </UiCard>

        <UiCard v-if="currentCategory" class="detail-card" padding="md">
          <template #header>
            <div class="detail-head">
              <div class="detail-head__main">
                <span class="detail-icon" aria-hidden="true">
                  <BookOutlined v-if="currentCategory.icon === 'book'" />
                  <StarOutlined v-else-if="currentCategory.icon === 'star'" />
                  <FileOutlined v-else-if="currentCategory.icon === 'file'" />
                  <FolderOutlined v-else />
                </span>
                <div class="detail-head__titles">
                  <h3 class="detail-title">{{ currentCategory.name || '未命名分类' }}</h3>
                  <p class="detail-sub">
                    <span class="status-pill" :class="{ 'is-off': currentCategory.status === 'disabled' }">
                      {{ currentCategory.status === 'disabled' ? '已停用' : '启用中' }}
                    </span>
                    <span class="detail-sub__sort">排序号 {{ currentCategory.sort ?? 0 }}</span>
                  </p>
                </div>
              </div>
              <div class="detail-actions">
                <a-button size="small" class="ghost-btn" @click="statsDrawerOpen = true">统计明细</a-button>
                <a-button size="small" class="ghost-btn" @click="resetForm">重置</a-button>
                <a-button
                  size="small"
                  class="save-btn"
                  :loading="saving"
                  :disabled="saving"
                  @click="saveCategory"
                >
                  保存
                </a-button>
              </div>
            </div>
          </template>

          <div class="detail-summary">
            <div class="summary-desc">
              <span class="summary-label">分类描述</span>
              <p class="summary-text" :class="{ 'is-placeholder': !currentCategory.description }">
                {{ currentCategory.description || '这个分类还没有写描述。' }}
              </p>
            </div>
            <div class="summary-tiles">
              <div class="summary-tile">
                <span class="summary-tile__label">包含文档</span>
                <strong class="summary-tile__value">{{ currentDocText }}</strong>
              </div>
              <div class="summary-tile">
                <span class="summary-tile__label">知识卡片</span>
                <strong class="summary-tile__value">{{ currentCardText }}</strong>
              </div>
              <div class="summary-tile">
                <span class="summary-tile__label">最近更新</span>
                <strong class="summary-tile__value summary-tile__value--time">
                  {{ formatDateTime(currentCategory.updatedAt || currentCategory.createdAt) }}
                </strong>
              </div>
            </div>
          </div>

          <section class="detail-form">
            <h4 class="section-label">编辑分类</h4>
            <a-form layout="vertical">
              <a-row :gutter="24">
                <a-col :span="12">
                  <a-form-item label="分类名称">
                    <a-input v-model:value="currentCategory.name" placeholder="请输入分类名称" />
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="上级分类">
                    <a-tree-select
                      v-model:value="currentCategory.parentId"
                      :tree-data="treeSelectData"
                      placeholder="选择上级分类（不选则为顶级）"
                      :tree-default-expand-all="true"
                      style="width: 100%"
                    />
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="分类图标">
                    <a-select v-model:value="currentCategory.icon" style="width: 100%" placeholder="选择图标">
                      <a-select-option value="folder"><FolderOutlined /> 文件夹</a-select-option>
                      <a-select-option value="file"><FileOutlined /> 文件</a-select-option>
                      <a-select-option value="book"><BookOutlined /> 书籍</a-select-option>
                      <a-select-option value="star"><StarOutlined /> 星标</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="排序号">
                    <a-input-number v-model:value="currentCategory.sort" :min="0" style="width: 100%" />
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="状态">
                    <a-radio-group v-model:value="currentCategory.status">
                      <a-radio value="active">启用</a-radio>
                      <a-radio value="disabled">停用</a-radio>
                    </a-radio-group>
                  </a-form-item>
                </a-col>
              </a-row>

              <div class="detail-divider"></div>

              <a-row :gutter="24">
                <a-col :span="24">
                  <a-form-item label="分类描述">
                    <a-textarea
                      v-model:value="currentCategory.description"
                      :rows="3"
                      placeholder="请输入分类描述"
                      :maxlength="500"
                      show-count
                    />
                  </a-form-item>
                </a-col>
              </a-row>
            </a-form>
          </section>
        </UiCard>
        <a-empty v-else class="detail-empty" :description="rightColumnHint" />
      </div>

      <!-- 分类统计明细：进右侧抽屉，不占主屏 -->
      <UiDrawer v-model:open="statsDrawerOpen" title="分类统计明细" :width="420">
        <div class="stats-drawer">
          <p class="stats-drawer__hint">按当前客户读回来的分类统计；文档与卡片分别来自统计口。</p>
          <p v-if="statsFailed" class="stats-drawer__error">统计没读回来：{{ statsFailed }}</p>
          <ul v-else-if="categoryStats.length" class="stats-list">
            <li v-for="item in categoryStats" :key="item.id" class="stats-row">
              <div class="stats-row__main">
                <span class="stats-row__name">{{ statsName(item.id) }}</span>
                <span class="stats-row__total">合计 {{ statsTotal(item) }}</span>
              </div>
              <div class="stats-row__nums">
                <span>文档 {{ item.documentCount || 0 }}</span>
                <span>卡片 {{ item.cardCount || 0 }}</span>
              </div>
            </li>
          </ul>
          <UiEmpty v-else size="sm" title="还没有分类统计" description="统计读回来后会在这一条条列出" />
        </div>
      </UiDrawer>

      <!-- 删除确认：放进居中玻璃 Sheet，说明与动作同屏 -->
      <UiSheet
        v-model:open="deleteSheetOpen"
        title="删除分类"
        confirm-text="删除"
        :loading="deletePending"
        @confirm="confirmDeleteCategory"
      >
        <p class="sheet-text">删除此分类将同时删除其所有子分类，确定要删除吗？</p>
        <p v-if="pendingDeleteName" class="sheet-note">即将删除：{{ pendingDeleteName }}</p>
      </UiSheet>

      <a-modal
        v-model:open="showModal"
        :title="editingCategory ? '编辑分类' : '新增分类'"
        @ok="handleModalOk"
        :confirmLoading="saving"
        width="600px"
      >
        <a-form layout="vertical">
          <a-form-item label="分类名称" required>
            <a-input v-model:value="modalForm.name" placeholder="请输入分类名称" />
          </a-form-item>
          <a-form-item label="上级分类">
            <a-tree-select
              v-model:value="modalForm.parentId"
              :tree-data="treeSelectData"
              placeholder="选择上级分类（不选则为顶级）"
              :tree-default-expand-all="true"
              style="width: 100%"
            />
          </a-form-item>
          <a-form-item label="分类图标">
            <a-select v-model:value="modalForm.icon" style="width: 100%" placeholder="选择图标">
              <a-select-option value="folder"><FolderOutlined /> 文件夹</a-select-option>
              <a-select-option value="file"><FileOutlined /> 文件</a-select-option>
              <a-select-option value="book"><BookOutlined /> 书籍</a-select-option>
              <a-select-option value="star"><StarOutlined /> 星标</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item label="排序号">
            <a-input-number v-model:value="modalForm.sort" :min="0" style="width: 100%" />
          </a-form-item>
          <a-form-item label="分类描述">
            <a-textarea
              v-model:value="modalForm.description"
              :rows="3"
              placeholder="请输入分类描述"
            />
          </a-form-item>
        </a-form>
      </a-modal>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  ApartmentOutlined,
  FileTextOutlined,
  ArrowUpOutlined,
  PlusOutlined,
  DownOutlined,
  UpOutlined,
  FolderOutlined,
  FileOutlined,
  BookOutlined,
  StarOutlined,
  EllipsisOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCategoryApi, flattenCategories } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import type { KnowledgeCategoryStats } from '../../api/knowledge'
import type { KnowledgeCategory, KnowledgeCategoryForm } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { asEmptyReason, offersCreateOnEmpty, type EmptyReason } from '../../utils/emptyPage'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import { formatDateTime } from '../../utils/format'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiSheet, UiPopover, UiEmpty } from '../../components/ui'

const authStore = useAuthStore()

/**
 * 这一屏的数属于谁。
 *
 * 改前这里是 `selectedTenantId || tenantId || 1`：`tenantId` 那个 getter 在没人选客户时回的是
 * 登录账号名下那一家，最后那个 `|| 1` 更会把人指到第一家去。超管打开这一屏、还没点租户切换时，
 * 树上摆的其实是 admin 名下那一家的分类，而界面一个字不提。
 * 现在没选定客户就是 null：两发请求都不发，屏上只说「还没有选定客户」。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的分类。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  const code = authStore.selectedTenantCode
  const who = authStore.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的资料库项目。`
})

const loading = ref(false)
const saving = ref(false)
const showModal = ref(false)
const editingCategory = ref<KnowledgeCategory | null>(null)
const statsDrawerOpen = ref(false)
const deleteSheetOpen = ref(false)
const pendingDeleteKey = ref<string | null>(null)

// 空态与三张卡的话只认后端与这一次读没读回来（N-05）：没发出去 / 读失败 / 后端答了成因 / 后端没答，四件事分开说
const notSentLine = ref('')
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
/** 「知识卡片」那一格只从 `/categories/stats` 读，它断了不该把树上已经读到的数一起抹掉 */
const statsFailed = ref('')

/** 三张卡：null 表示「没读到」，界面摆 `—`；摆 0 会被读成「这一家一个分类都没建」 */
const stats = reactive({
  totalCategories: null as number | null,
  totalCards: null as number | null,
  maxLevel: null as number | null,
})

function statText(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return value.toLocaleString()
}

/** 该不该摆「新增分类」：选定客户了、这一发读回来了、且后端答的是「真的没有」 */
const canCreateHere = computed(
  () =>
    requestedTenantId.value !== null &&
    !notSentLine.value &&
    !readFailed.value &&
    offersCreateOnEmpty(emptyReason.value)
)

const pageSummary = computed(() => {
  if (requestedTenantId.value === null) {
    return authStore.isSuperAdmin ? '尚未选定客户 · 暂不读取分类' : '登录信息缺少客户编号 · 暂不读取分类'
  }
  if (loading.value) return '正在读取资料库项目的分类…'
  if (readFailed.value) return '分类结构没读上来，可稍后重试'
  if (!categories.value.length) return '这一档还没有可展示的分类'
  return `共 ${categories.value.length} 个分类 · 当前查看 ${currentCategory.value?.name || '未选择'}`
})

const treeSubline = computed(() => {
  if (requestedTenantId.value === null) return '尚未选定客户'
  if (loading.value) return '正在读取…'
  if (readFailed.value) return '没读上来'
  return `${categories.value.length} 个分类`
})

const rightColumnHint = computed(() => {
  if (notSentLine.value) return '还没选定客户，左边那一列还没有分类可读。'
  if (readFailed.value) return `左边那一列没读上来（${readFailed.value}），这里没有可编辑的分类。`
  // 正在读的时候 categories 还是上一家那份（多半是空的）。这一格不许抢答「这一家还没有分类」：
  // 1 号那一家有 5 个分类，加载中那一眼读成「一个都没建」就是在撒谎
  if (loading.value) return '正在读这一家的分类，读回来之前这里不放分类。'
  if (categories.value.length === 0) return '这一家还没有分类，先在左侧新增一个。'
  return '请选择左侧分类进行编辑'
})

const searchText = ref('')
const selectedKeys = ref<string[]>([])
const expandedKeys = ref<string[]>([])
const categories = ref<KnowledgeCategory[]>([])
const categoryStats = ref<KnowledgeCategoryStats[]>([])
const currentCategory = ref<KnowledgeCategory | null>(null)

const currentCategoryStats = computed(() => {
  const current = currentCategory.value
  if (!current) return null
  return categoryStats.value.find(item => item.id === current.id) || null
})

const currentDocText = computed(() =>
  statsFailed.value ? '—' : `${currentCategoryStats.value?.documentCount || 0} 篇`
)

const currentCardText = computed(() =>
  statsFailed.value ? '—' : `${currentCategoryStats.value?.cardCount || 0} 张`
)

const pendingDeleteName = computed(() => {
  if (pendingDeleteKey.value === null) return ''
  const category = categories.value.find(item => String(item.id) === pendingDeleteKey.value)
  return category?.name || ''
})

function statsName(id: number): string {
  return categories.value.find(item => item.id === id)?.name || `分类 #${id}`
}

function statsTotal(item: KnowledgeCategoryStats): number {
  return item.totalCount ?? (item.documentCount || 0) + (item.cardCount || 0)
}

const modalForm = reactive<KnowledgeCategoryForm>({
  // 归属在每次打开新建时按「这一屏选定的那一家」填（见 showAddModal）。
  // 这里留 0 只是类型占位：0 不是任何一家的编号，真发出去后端的写闸会当面拒（「指定的租户 0 不存在」）。
  tenantId: 0,
  name: '',
  parentId: null,
  icon: 'folder',
  description: '',
  sort: 0,
  status: 'active',
})

const treeData = computed(() => buildTree(categories.value, null))
const treeSelectData = computed(() => buildSelectTree(categories.value, null))
const filteredTreeData = computed(() => {
  if (!searchText.value) return treeData.value
  return filterTree(treeData.value, searchText.value)
})

function filterTree(nodes: any[], keyword: string): any[] {
  const lowerKeyword = keyword.toLowerCase()
  const result: any[] = []
  nodes.forEach(node => {
    const matches = String(node.title).toLowerCase().includes(lowerKeyword)
    const filteredChildren = node.children && node.children.length
      ? filterTree(node.children, keyword)
      : []
    if (matches || filteredChildren.length > 0) {
      result.push({
        ...node,
        children: filteredChildren,
      })
    }
  })
  return result
}

function getCategoryStats(id: number): KnowledgeCategoryStats | undefined {
  return categoryStats.value.find(s => s.id === id)
}

function buildTree(list: KnowledgeCategory[], parentId: number | null): any[] {
  return list
    .filter(item => (item.parentId || 0) === (parentId || 0))
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map(item => {
      const stats = getCategoryStats(item.id)
      const docCount = stats?.documentCount || 0
      const cardCount = stats?.cardCount || 0
      const totalCount = (stats?.totalCount) ?? (docCount + cardCount)
      return {
        title: item.name,
        key: String(item.id),
        status: item.status,
        icon: item.icon,
        documentCount: docCount,
        cardCount: cardCount,
        totalCount: totalCount,
        children: buildTree(list, item.id),
      }
    })
}

function buildSelectTree(list: KnowledgeCategory[], parentId: number | null): any[] {
  return list
    .filter(item => (item.parentId || 0) === (parentId || 0))
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map(item => ({
      title: item.name,
      value: item.id,
      children: buildSelectTree(list, item.id),
    }))
}

function onSearch(value: string) {
  if (value) {
    const keys = findNodeKeys(categories.value, item => item.name.includes(value))
    expandedKeys.value = keys
  }
}

function findNodeKeys(list: KnowledgeCategory[], matchFn: (item: KnowledgeCategory) => boolean): string[] {
  const keys: string[] = []
  list.forEach(item => {
    if (matchFn(item)) {
      keys.push(String(item.id))
      let parent = list.find(p => p.id === item.parentId)
      while (parent) {
        keys.push(String(parent.id))
        parent = list.find(p => p.id === parent!.parentId)
      }
    }
  })
  return [...new Set(keys)]
}

function expandAll() {
  const allKeys = categories.value.map(c => String(c.id))
  expandedKeys.value = allKeys
}

function collapseAll() {
  expandedKeys.value = []
}

function onSelect(keys: string[]) {
  if (keys.length) {
    const id = Number(keys[0])
    const category = categories.value.find(c => c.id === id)
    if (category) {
      currentCategory.value = { ...category }
    }
  }
}

async function onDrop(info: any) {
  const dragKey = info.dragNode.key
  const dropKey = info.node.key
  const dropPos = info.node.pos.split('-')
  const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1])

  const dragItem = categories.value.find(item => String(item.id) === dragKey)
  const dropItem = categories.value.find(item => String(item.id) === dropKey)

  if (!dragItem || !dropItem) return

  const oldParentId = dragItem.parentId
  let newParentId: number | null

  if (dropPosition === 0) {
    newParentId = dropItem.id
  } else {
    newParentId = dropItem.parentId
  }

  // 不允许移动到自身下
  if (newParentId === dragItem.id) {
    message.error('不能将分类移动到自身下')
    return
  }

  // 乐观更新本地数据
  dragItem.parentId = newParentId

  try {
    await knowledgeCategoryApi.update(dragItem.id, {
      tenantId: dragItem.tenantId,
      name: dragItem.name,
      parentId: newParentId,
      icon: dragItem.icon,
      description: dragItem.description,
      sort: dragItem.sort,
      status: dragItem.status,
    })
    message.success(dropPosition === 0 ? '已移动为子分类' : '已移动到同一级别')
  } catch (error) {
    // 回滚拖拽操作
    dragItem.parentId = oldParentId
    message.error(`移动分类失败，已回滚：${describeHttpError(error)}`)
  }
}

function showAddModal() {
  editingCategory.value = null
  // 新建的行归到哪家只认这一屏选定的那一家（后端的写闸按同一份判，两边不一致会当面拒）
  modalForm.tenantId = requestedTenantId.value ?? 0
  modalForm.name = ''
  modalForm.parentId = selectedKeys.value.length ? Number(selectedKeys.value[0]) : null
  modalForm.icon = 'folder'
  modalForm.description = ''
  modalForm.sort = 0
  modalForm.status = 'active'
  showModal.value = true
}

function editCategory(key: string) {
  const id = Number(key)
  const category = categories.value.find(c => c.id === id)
  if (category) {
    editingCategory.value = category
    modalForm.name = category.name
    modalForm.parentId = category.parentId
    modalForm.icon = category.icon
    modalForm.description = category.description
    modalForm.sort = category.sort
    modalForm.status = category.status
    showModal.value = true
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()
const deletePending = deleteGuard.pending

function deleteCategory(key: string) {
  pendingDeleteKey.value = key
  deleteSheetOpen.value = true
}

async function confirmDeleteCategory() {
  if (deleteGuard.pending.value || pendingDeleteKey.value === null) return
  const key = pendingDeleteKey.value
  await deleteGuard.run(async () => {
    try {
      await knowledgeCategoryApi.delete(Number(key))
      message.success('删除成功')
      deleteSheetOpen.value = false
      pendingDeleteKey.value = null
      await loadData()
    } catch (error) {
      message.error(`删除失败：${describeHttpError(error)}`)
    }
  })
}

async function handleModalOk() {
  if (!modalForm.name) {
    message.error('请输入分类名称')
    return
  }
  saving.value = true
  try {
    if (editingCategory.value) {
      await knowledgeCategoryApi.update(editingCategory.value.id, modalForm)
      message.success('更新成功')
    } else {
      await knowledgeCategoryApi.create(modalForm)
      message.success('创建成功')
    }
    showModal.value = false
    await loadData()
  } catch (error) {
    message.error(`操作失败：${describeHttpError(error)}`)
  } finally {
    saving.value = false
  }
}

async function saveCategory() {
  if (!currentCategory.value?.name) {
    message.error('请输入分类名称')
    return
  }
  saving.value = true
  try {
    await knowledgeCategoryApi.update(currentCategory.value.id, currentCategory.value)
    message.success('保存成功')
    await loadData()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    saving.value = false
  }
}

function resetForm() {
  if (selectedKeys.value.length) {
    const id = Number(selectedKeys.value[0])
    const category = categories.value.find(c => c.id === id)
    if (category) {
      currentCategory.value = { ...category }
    }
  }
}

async function loadData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户就一发都不发。改前这里发的是 `selectedTenantId || tenantId || 1`：
    // 超管没选客户时树上摆的其实是 1 号那一家的分类，而界面一个字不提
    loading.value = false
    notSentLine.value = '当前没有选定客户，这一发没发出去，所以左侧一棵分类都不是（这不是「这一家没有分类」）。'
    readFailed.value = ''
    statsFailed.value = ''
    emptyLine.value = ''
    emptyReason.value = null
    clearRead()
    stats.totalCategories = null
    stats.totalCards = null
    stats.maxLevel = null
    return
  }
  loading.value = true
  notSentLine.value = ''
  readFailed.value = ''
  statsFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  // 三张卡跟着这一发一起归零：换客户时页首已经先写上新一家的名字，卡里还是上一家的数就是认错人
  stats.totalCategories = null
  stats.totalCards = null
  stats.maxLevel = null
  // 树与统计各读各的：统计那一口断了，不把树上已经读到的数抹成空；树断了也不会假装卡片读回来了
  const [allResult, statsResult] = await Promise.allSettled([
    knowledgeCategoryApi.all(tenantId),
    knowledgeCategoryApi.stats(tenantId),
  ])

  if (allResult.status === 'fulfilled') {
    // /categories/all 返回树形结构，本地按 parentId 组树需要平铺列表
    const list = flattenCategories(allResult.value.records || [])
    categories.value = list
    stats.totalCategories = list.length
    stats.maxLevel = getMaxLevel(list)
    emptyLine.value = allResult.value.emptyLine || ''
    emptyReason.value = asEmptyReason(allResult.value.emptyReason)
    if (list.length && !list.some(item => String(item.id) === selectedKeys.value[0])) {
      // 换了一家客户：勾选要跟着落到这一家的第一个分类上，不能留着上一家的编号
      selectedKeys.value = [String(list[0].id)]
      currentCategory.value = { ...list[0] }
    }
    if (!list.length) {
      selectedKeys.value = []
      currentCategory.value = null
    }
  } else {
    const reason = describeHttpError(allResult.reason)
    readFailed.value = reason
    categories.value = []
    stats.totalCategories = null
    stats.maxLevel = null
    selectedKeys.value = []
    currentCategory.value = null
    message.error(`加载分类数据失败：${reason}`)
    logError('knowledge/category-view', '加载分类失败:', allResult.reason)
  }

  if (statsResult.status === 'fulfilled') {
    categoryStats.value = statsResult.value || []
    stats.totalCards = categoryStats.value.reduce((sum, s) => sum + (s.cardCount || 0), 0)
  } else {
    statsFailed.value = describeHttpError(statsResult.reason)
    categoryStats.value = []
    stats.totalCards = null
    logError('knowledge/category-view', '加载分类统计失败:', statsResult.reason)
  }

  loading.value = false
}

/** 读回来的行清干净（切客户与读失败都走这里），三张卡的数由调用处按「读没读到」分别定 */
function clearRead() {
  categories.value = []
  categoryStats.value = []
  currentCategory.value = null
  selectedKeys.value = []
}

function getMaxLevel(list: KnowledgeCategory[]): number {
  if (!list.length) return 0
  let max = 1
  list.forEach(item => {
    let level = 1
    let parentId = item.parentId
    while (parentId) {
      level++
      const parent = list.find(p => p.id === parentId)
      parentId = parent?.parentId || null
    }
    max = Math.max(max, level)
  })
  return max
}

onMounted(() => {
  loadData()
})

// 右上角换了一家客户就得重取：这一屏的树、三张卡、新建归到哪家，按的都是那一家
watch(requestedTenantId, () => {
  clearRead()
  searchText.value = ''
  loadData()
})
</script>

<style scoped lang="less">
.knowledge-category-page {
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

.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.scope-alert {
  margin: 0;
  border-radius: 12px;
}

/* 三张纯白指标卡 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 13px 15px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    box-shadow var(--ui-dur-fast) ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }
}

.stat-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  font-size: 17px;
  border-radius: 50%;
}

.tone-blue .stat-icon {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
}

.tone-indigo .stat-icon {
  color: #5856d6;
  background: rgba(88, 86, 214, 0.12);
}

.tone-orange .stat-icon {
  color: var(--ui-orange-text);
  background: rgba(183, 99, 0, 0.12);
}

.stat-info {
  min-width: 0;
}

.stat-title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.35;
}

.stat-value {
  margin-top: 2px;
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}

/* 双栏工作台 */
.category-workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

.pane-head {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.pane-titles {
  min-width: 0;
}

.pane-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.pane-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
}

.tree-tools {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 6px;
}

.tool-btn.ant-btn {
  height: 26px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
  }
}

.tree-search-row {
  margin-bottom: 10px;

  :deep(.ant-input-search .ant-input) {
    height: 32px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input-search .ant-input:focus),
  :deep(.ant-input-search .ant-input-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.tree-body {
  min-height: 260px;
  max-height: calc(100vh - 360px);
  overflow: auto;
  padding-right: 2px;

  :deep(.ant-tree) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: transparent;
  }

  :deep(.ant-tree .ant-tree-treenode) {
    padding: 2px 0;
  }

  :deep(.ant-tree .ant-tree-node-content-wrapper) {
    min-height: 30px;
    line-height: 30px;
    border-radius: 8px;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-tree .ant-tree-node-content-wrapper:hover) {
    background: var(--ui-fill-hover);
  }

  :deep(.ant-tree .ant-tree-node-content-wrapper.ant-tree-node-selected) {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    box-shadow: inset 2px 0 0 var(--ui-accent);
  }

  :deep(.ant-tree .ant-tree-iconEle) {
    color: var(--ui-label-3);
  }

  :deep(.ant-tree .ant-tree-node-selected .ant-tree-iconEle) {
    color: var(--ui-accent-text);
  }

  :deep(.empty-line) {
    padding: 18px 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

.tree-node {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding-right: 6px;
}

.node-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-count {
  flex: none;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.node-actions {
  display: inline-flex;
  flex: none;
  align-items: center;
  opacity: 0;
  transition: opacity var(--ui-dur-fast) ease;
}

:deep(.ant-tree-treenode):hover .node-actions,
:deep(.ant-tree-treenode-selected) .node-actions {
  opacity: 1;
}

.node-more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  color: var(--ui-label-2);
  font-size: 13px;
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;

  &:hover {
    color: var(--ui-label);
    background: var(--ui-fill);
  }
}

.node-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px;
}

.node-menu__item {
  height: 28px;
  padding: 0 9px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill);
  }

  &.is-danger {
    color: var(--ui-danger-text);
  }
}

/* 右侧详情卡 */
.detail-card {
  min-width: 0;
}

.detail-head {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.detail-head__main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.detail-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: var(--ui-accent-text);
  font-size: 16px;
  background: var(--ui-accent-soft);
  border-radius: 10px;
}

.detail-head__titles {
  min-width: 0;
}

.detail-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  word-break: break-word;
}

.detail-sub {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 7px;
  color: var(--ui-green-text);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  background: rgba(31, 122, 54, 0.1);
  border-radius: var(--ui-radius-pill);

  &.is-off {
    color: var(--ui-orange-text);
    background: rgba(183, 99, 0, 0.12);
  }
}

.detail-sub__sort {
  font-variant-numeric: tabular-nums;
}

.detail-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 6px;
}

.ghost-btn.ant-btn,
.save-btn.ant-btn {
  height: 28px;
  padding: 0 11px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

.ghost-btn.ant-btn {
  color: var(--ui-label);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }
}

.save-btn.ant-btn {
  color: var(--ui-accent-text);
  font-weight: 500;
  background: var(--ui-accent-soft);
  border: 1px solid transparent;

  &:hover:not(:disabled) {
    background: rgba(0, 113, 236, 0.16);
  }
}

.detail-summary {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 16px;
  padding: 13px 14px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
}

.summary-desc {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.summary-label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.summary-text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;

  &.is-placeholder {
    color: var(--ui-label-3);
  }
}

.summary-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.summary-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 10px;
}

.summary-tile__label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
}

.summary-tile__value {
  color: var(--ui-label);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.015em;
  font-variant-numeric: tabular-nums;

  &--time {
    font-size: var(--ui-font-caption);
    letter-spacing: 0;
  }
}

.section-label {
  margin: 0 0 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.detail-divider {
  height: 1px;
  margin: 4px 0 14px;
  background: var(--ui-hairline);
}

.detail-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

/* 统计明细抽屉 */
.stats-drawer {
  display: flex;
  flex-direction: column;
  gap: 10px;

  &__hint {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
  }

  &__error {
    margin: 0;
    padding: 8px 10px;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    background: rgba(215, 0, 21, 0.08);
    border-radius: 10px;
  }
}

.stats-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.stats-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 11px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 11px;
}

.stats-row__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.stats-row__name {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  word-break: break-word;
}

.stats-row__total {
  flex: none;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.stats-row__nums {
  display: flex;
  gap: 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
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

@media (max-width: 1080px) {
  .category-workbench {
    grid-template-columns: minmax(0, 1fr);
  }

  .tree-body {
    max-height: none;
  }
}

@media (max-width: 720px) {
  .stat-grid,
  .summary-tiles {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}
</style>
