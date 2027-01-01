<template>
  <div class="knowledge-tag-page admin-page">
    <PageTitle :summary="pageSummary" />
    <a-spin :spinning="loading">
      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>

      <UiCard class="tag-panel" padding="md">
        <template #header>
          <div class="tag-panel__head">
            <div class="tag-panel__titles">
              <h3 class="tag-panel__title">全部标签</h3>
              <p class="tag-panel__sub">{{ countLabel(tagList.length) }} · 标签给文档与卡片分组，引用次数来自后台统计</p>
            </div>
            <div class="tag-panel__tools">
              <a-input-search
                v-model:value="searchKeyword"
                placeholder="搜索标签"
                class="tag-search"
                allow-clear
                @search="onSearch"
              />
              <UiSegmented v-model="sortBy" :options="sortOptions" aria-label="标签排序" />
              <a-button
                v-if="requestedTenantId !== null"
                type="primary"
                class="tag-create-btn"
                @click="showAddModal"
              >
                <template #icon><PlusOutlined /></template>
                新建标签
              </a-button>
            </div>
          </div>
        </template>

        <DataTable
          class="tag-table"
          :columns="columns"
          :data-source="pagedList"
          :pagination="paginationConfig"
          :row-key="(record: any) => record.id"
          :loading="loading"
        >
          <!-- 「暂无标签」在这一屏会被读成「这家还没建标签」，而它也可能是没发请求或读失败 -->
          <template #emptyText>
            <a-empty
              v-if="searchKeyword"
              :description="`没找到名字里带「${searchKeyword}」的标签（是在这一屏已读到的 ${tagList.length} 个标签里找的）`"
            />
            <empty-list-hint
              v-else
              :loading="loading"
              :not-sent="notSentLine"
              :read-failed="readFailed"
              :retry="loadData"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :can-create="canCreateHere"
              create-label="新建标签"
              @create="showAddModal"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <span class="tag-chip">
                <span class="tag-chip__dot" :style="{ background: tagColorHex(record.color) }"></span>
                <span class="tag-name-text">{{ record.name }}</span>
              </span>
            </template>
            <template v-if="column.key === 'useCount'">
              <span class="ref-count" :class="{ 'is-zero': !record.useCount }">{{ record.useCount || 0 }} 次</span>
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDateTime(record.createdAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <div class="row-actions">
                <a-button type="link" size="small" @click="editTag(record)">编辑</a-button>
                <a-button type="link" size="small" @click="openTagDetail(record)">引用明细</a-button>
                <a-button type="link" size="small" danger @click="askDelete(record)">删除</a-button>
              </div>
            </template>
          </template>
        </DataTable>
      </UiCard>
    </a-spin>

    <a-modal
      v-model:open="modalVisible"
      :title="editingTag ? '编辑标签' : '新建标签'"
      @ok="handleModalOk"
      :confirmLoading="saving"
      width="500px"
    >
      <a-form layout="vertical" :model="formData">
        <a-form-item label="标签名称" required>
          <a-input
            v-model:value="formData.name"
            placeholder="请输入标签名称"
          />
        </a-form-item>
        <a-form-item label="标签颜色">
          <a-radio-group v-model:value="formData.color" class="color-radio-group">
            <a-radio
              v-for="opt in colorOptions"
              :key="opt.value"
              :value="opt.value"
            >
              <span class="color-option">
                <span class="color-dot" :style="{ background: opt.hex }"></span>
                <span class="color-label">{{ opt.label }}</span>
              </span>
            </a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 删除确认：居中玻璃 Sheet，风险说明与动作同屏 -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除标签"
      confirm-text="删除"
      :loading="deletePending"
      @confirm="confirmDelete"
    >
      <p class="sheet-text">确定要删除这个标签吗？</p>
      <p v-if="pendingDeleteTag" class="sheet-note">
        即将删除：{{ pendingDeleteTag.name }}（当前被引用 {{ pendingDeleteTag.useCount || 0 }} 次）
      </p>
      <p class="sheet-text">删除后已关联该标签的内容会失去这个标签，且无法恢复。</p>
    </UiSheet>

    <!-- 引用明细：进右侧抽屉，不占主屏 -->
    <UiDrawer v-model:open="detailDrawerOpen" title="标签引用明细" :width="420">
      <div v-if="activeTag" class="tag-detail">
        <div class="tag-detail__head">
          <span class="tag-chip">
            <span class="tag-chip__dot" :style="{ background: tagColorHex(activeTag.color) }"></span>
            <span class="tag-name-text">{{ activeTag.name }}</span>
          </span>
        </div>
        <div class="tag-detail__grid">
          <div class="tag-detail__cell">
            <span class="tag-detail__label">引用次数</span>
            <strong class="tag-detail__value">{{ activeTag.useCount || 0 }} 次</strong>
          </div>
          <div class="tag-detail__cell">
            <span class="tag-detail__label">标签颜色</span>
            <strong class="tag-detail__value">{{ tagColorLabel(activeTag.color) }}</strong>
          </div>
          <div class="tag-detail__cell">
            <span class="tag-detail__label">创建时间</span>
            <strong class="tag-detail__value tag-detail__value--time">{{ formatDateTime(activeTag.createdAt) }}</strong>
          </div>
        </div>
        <p class="tag-detail__note">
          引用位置明细需由后端提供逐条引用；这里先展示当前读完后的引用次数与基础信息。
        </p>
        <div class="tag-detail__actions">
          <a-button size="small" class="ghost-btn" @click="editFromDetail">编辑标签</a-button>
        </div>
      </div>
      <UiEmpty v-else size="sm" title="还没有选中标签" description="在列表里点「引用明细」查看" />
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import { PlusOutlined } from '@ant-design/icons-vue'
import { knowledgeTagApi } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import type { KnowledgeTag, KnowledgeTagForm } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import { asEmptyReason, offersCreateOnEmpty, type EmptyReason } from '../../utils/emptyPage'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiSheet, UiDrawer, UiEmpty } from '../../components/ui'

const authStore = useAuthStore()

/**
 * 这一屏的数属于谁。超管没选定客户就是 null ⇒ 一发请求都不发。
 *
 * 改前这里是 `selectedTenantId || tenantId || 1`：`tenantId` 那个 getter 在没人选客户时回的是登录账号
 * 名下那一家，最后那个 `|| 1` 更会把人指到第一家去。而且后端这一口以前根本不接 `tenantId` 参数，
 * 界面发什么都不改得动它 —— 树上摆的是所有家放在一起的标签，同屏那一句「共 N 条」也按那份数念。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的标签。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  const code = authStore.selectedTenantCode
  const who = authStore.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的标签。`
})

const loading = ref(false)
const saving = ref(false)
const modalVisible = ref(false)
const searchKeyword = ref('')
const tagList = ref<KnowledgeTag[]>([])
const editingTag = ref<KnowledgeTag | null>(null)
// 没发出去与读失败各说各的：两种都不是「这一家没有标签」
const notSentLine = ref('')
const readFailed = ref('')
// 后端答的那一种空：「这一档查过了，一条都没有」与「那一家读不到」是两句话，界面不改写、不合并
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)

const sortBy = ref<string>('useCount')
const sortOptions = [
  { label: '使用次数', value: 'useCount' },
  { label: '最近', value: 'recent' },
]

const detailDrawerOpen = ref(false)
const activeTag = ref<KnowledgeTag | null>(null)

/** 该不该摆「新建标签」：选定客户了、这一发读回来了、且后端答的是「真的没有」 */
const canCreateHere = computed(
  () =>
    requestedTenantId.value !== null &&
    !notSentLine.value &&
    !readFailed.value &&
    offersCreateOnEmpty(emptyReason.value)
)

const pageSummary = computed(() => {
  if (requestedTenantId.value === null) {
    return authStore.isSuperAdmin ? '尚未选定客户 · 暂不读取标签' : '登录信息缺少客户编号 · 暂不读取标签'
  }
  if (loading.value) return '正在读取资料库项目的标签…'
  if (readFailed.value) return '标签列表没读上来，可稍后重试'
  if (!tagList.value.length) return '这一档还没有可展示的标签'
  return `共 ${tagList.value.length} 个标签 · 当前按${sortBy.value === 'recent' ? '最近' : '使用次数'}排序`
})

const formData = reactive<KnowledgeTagForm>({
  // 归属在每次打开新建时按「这一屏选定的那一家」填（见 showAddModal）。
  // 这里留 0 只是类型占位：0 不是任何一家的编号，真发出去后端的写闸会当面拒。
  tenantId: 0,
  name: '',
  color: 'blue',
})

// 颜色选项：value 对齐 a-tag 的预设颜色，hex 用于色块预览
const colorOptions = [
  { label: '蓝色', value: 'blue', hex: '#0071ec' },
  { label: '绿色', value: 'green', hex: '#30a14e' },
  { label: '橙色', value: 'orange', hex: '#b76300' },
  { label: '红色', value: 'red', hex: '#d70015' },
  { label: '紫色', value: 'purple', hex: '#5856d6' },
  { label: '青色', value: 'cyan', hex: '#00a3a3' },
  { label: '粉色', value: 'pink', hex: '#d6457a' },
  { label: '金色', value: 'gold', hex: '#c58a00' },
]

function tagColorHex(color?: string): string {
  return colorOptions.find(opt => opt.value === color)?.hex || colorOptions[0].hex
}

function tagColorLabel(color?: string): string {
  return colorOptions.find(opt => opt.value === color)?.label || colorOptions[0].label
}

const columns = [
  { title: '标签名称', key: 'name', width: 240 },
  { title: '引用数', key: 'useCount', width: 120, align: 'center' as const },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 200 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 220 },
]

/** 「共 N 条」只在真读回来的时候念数字；没发出去或读失败时它是「没读到」，不是 0 */
function countLabel(total: number): string {
  if (notSentLine.value || readFailed.value) return '条数没读到'
  return `共 ${total} 条`
}

const paginationConfig = reactive({
  current: 1,
  pageSize: 20,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => countLabel(total),
  // 前端分页：仅更新本地分页状态，不触发后端请求
  onChange: (page: number, pageSize: number) => {
    paginationConfig.current = page
    paginationConfig.pageSize = pageSize
  },
  onShowSizeChange: (_page: number, pageSize: number) => {
    paginationConfig.current = 1
    paginationConfig.pageSize = pageSize
  },
})

// 后端 /knowledge/tags 只按 status 过滤，关键字与排序都在前端做
const filteredList = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  const base = kw
    ? tagList.value.filter(t => (t.name || '').toLowerCase().includes(kw))
    : tagList.value
  const sorted = [...base]
  if (sortBy.value === 'recent') {
    sorted.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
  } else {
    sorted.sort((a, b) => (b.useCount || 0) - (a.useCount || 0))
  }
  return sorted
})

// 前端分页：基于过滤结果切片当前页数据
const pagedList = computed(() => {
  const start = (paginationConfig.current - 1) * paginationConfig.pageSize
  const end = start + paginationConfig.pageSize
  return filteredList.value.slice(start, end)
})

watch(filteredList, (list) => {
  paginationConfig.total = list.length
  const maxPage = Math.max(1, Math.ceil(list.length / paginationConfig.pageSize))
  if (paginationConfig.current > maxPage) {
    paginationConfig.current = maxPage
  }
})

function onSearch() {
  paginationConfig.current = 1
}

function showAddModal() {
  editingTag.value = null
  formData.tenantId = requestedTenantId.value ?? 0
  formData.name = ''
  formData.color = 'blue'
  modalVisible.value = true
}

function editTag(record: KnowledgeTag) {
  editingTag.value = record
  formData.tenantId = record.tenantId
  formData.name = record.name
  formData.color = record.color
  modalVisible.value = true
}

function openTagDetail(record: KnowledgeTag) {
  activeTag.value = record
  detailDrawerOpen.value = true
}

function editFromDetail() {
  const target = activeTag.value
  if (!target) return
  detailDrawerOpen.value = false
  editTag(target)
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()
const deletePending = deleteGuard.pending
const deleteSheetOpen = ref(false)
const pendingDeleteTag = ref<KnowledgeTag | null>(null)

function askDelete(record: KnowledgeTag) {
  pendingDeleteTag.value = record
  deleteSheetOpen.value = true
}

function confirmDelete() {
  const target = pendingDeleteTag.value
  if (!target) return
  void handleDelete(target.id)
}

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  await deleteGuard.run(async () => {
    try {
      await knowledgeTagApi.delete(id)
      message.success('删除成功')
      deleteSheetOpen.value = false
      pendingDeleteTag.value = null
      await loadData()
    } catch (error) {
      message.error(`删除失败：${describeHttpError(error)}`)
    }
  })
}

async function handleModalOk() {
  if (!formData.name) {
    message.error('请输入标签名称')
    return
  }

  saving.value = true
  try {
    if (editingTag.value) {
      await knowledgeTagApi.update(editingTag.value.id, formData)
      message.success('更新成功')
    } else {
      await knowledgeTagApi.create(formData)
      message.success('创建成功')
    }
    modalVisible.value = false
    await loadData()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    saving.value = false
  }
}

async function loadData() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    // 没选定客户 ⇒ 这一发不发。tagList 清空、总数清零，界面上那一行念的是「没发出去」
    tagList.value = []
    paginationConfig.total = 0
    readFailed.value = ''
    emptyLine.value = ''
    emptyReason.value = null
    // 三屏同一句「这一发没发出去」（分类屏、留言管理屏都这么说），别在这一屏自造第二套说法
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，这一发没发出去，所以这里的标签一个都不是（不是「这一家没有标签」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一发没发出去，所以这里的标签一个都不是。'
    return
  }
  notSentLine.value = ''
  loading.value = true
  // 上一家答的那一种空不许留着：加载中那一眼摆出来的成因必须是这一次的
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const result = await knowledgeTagApi.list({ tenantId })
    const list = Array.isArray(result) ? result : (result as any).records || []
    readFailed.value = ''
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    tagList.value = list
    paginationConfig.total = list.length
    const maxPage = Math.max(1, Math.ceil(list.length / paginationConfig.pageSize))
    if (paginationConfig.current > maxPage) {
      paginationConfig.current = maxPage
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
    logError('knowledge/tag-view', '加载标签列表失败', error)
    tagList.value = []
    paginationConfig.total = 0
    emptyLine.value = ''
    emptyReason.value = null
  } finally {
    loading.value = false
  }
}

// 换了一家公司，上一家的标签不能继续摆着当这一家的
watch(requestedTenantId, () => {
  tagList.value = []
  paginationConfig.total = 0
  searchKeyword.value = ''
  paginationConfig.current = 1
  loadData()
})

onMounted(() => {
  loadData()
})
</script>

<style scoped lang="less">
.knowledge-tag-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);

  /* 留白归外壳（.workspace-area 给一次 32px）：admin-page 在这里只负责页底色，不再叠第二层 padding
     （同 components/PageShell.vue 的做法） */
  &.admin-page {
    padding: 0;
  }

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 前置条件这一条是状态不是解释文字（SPEC-UI-11 B 类），保留常驻；套上信息底色让它有出处 */
.scope-hint {
  margin: 0;
  padding: 8px 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.tag-panel {
  min-width: 0;
}

.tag-panel__head {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.tag-panel__titles {
  min-width: 0;
}

.tag-panel__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.tag-panel__sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
}

.tag-panel__tools {
  display: flex;
  flex: none;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.tag-search {
  width: 200px;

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

.tag-create-btn.ant-btn {
  height: 32px;
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

/* 纯白卡内的紧凑列表：去掉重边框与底色，行之间只留发丝线 */
.tag-table {
  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: transparent;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 8px 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 500;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);

    &::before {
      display: none;
    }
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 9px 10px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr) {
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover);
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: 0;
  }

  :deep(.ant-empty) {
    margin: 12px 0;
  }
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 24px;
  padding: 0 9px;
  color: var(--ui-label);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
}

.tag-chip__dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.tag-name-text {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ref-count {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;

  &.is-zero {
    color: var(--ui-label-3);
    background: var(--ui-fill);
  }
}

.row-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;

  :deep(.ant-btn-link) {
    height: 24px;
    padding: 0 7px;
    font-size: var(--ui-font-caption);
    border-radius: var(--ui-radius-sm);
  }
}

.color-radio-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}

.color-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.color-dot {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 1px solid rgba(0, 0, 0, 0.15);
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8);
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

/* 标签引用明细抽屉 */
.tag-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tag-detail__head {
  display: flex;
  align-items: center;
}

.tag-detail__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.tag-detail__cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 11px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 11px;
}

.tag-detail__label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
}

.tag-detail__value {
  color: var(--ui-label);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;

  &--time {
    font-size: var(--ui-font-caption);
  }
}

.tag-detail__note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.tag-detail__actions {
  display: flex;
  justify-content: flex-end;
}

.ghost-btn.ant-btn {
  height: 28px;
  padding: 0 11px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }
}

@media (max-width: 720px) {
  .tag-panel__tools {
    width: 100%;
  }

  .tag-search {
    flex: 1 1 160px;
    width: auto;
    min-width: 0;
  }

  .tag-detail__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
