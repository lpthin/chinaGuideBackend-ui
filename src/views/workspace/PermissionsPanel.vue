<template>
  <div class="admin-page permissions-panel">
    <PageTitle :summary="summaryLine" />

    <!-- 玻璃工具条：搜索 + 模块分段 + 原有「权限类型」重读档位。
         这一屏是只读参考，工具条上不摆任何主按钮，也没有保存按钮；
         玻璃只在这一条工具条上，下面的模块卡片一律纯白不透明。 -->
    <div class="permissions-toolbar">
      <div class="permissions-toolbar__row">
        <a-input
          v-model:value="keyword"
          class="permissions-search"
          placeholder="搜索权限名称或权限码"
          allow-clear
        >
          <template #prefix><SearchOutlined /></template>
        </a-input>
        <UiSegmented
          v-model="activeModule"
          class="permissions-segments"
          :options="moduleOptions"
          size="md"
          aria-label="按模块筛选"
        />
        <span class="permissions-toolbar__spacer"></span>
        <a-select
          v-model:value="filterType"
          class="permissions-type"
          placeholder="权限类型"
          allowClear
          @change="loadPermissions"
        >
          <a-select-option value="menu">菜单</a-select-option>
          <a-select-option value="button">按钮</a-select-option>
        </a-select>
      </div>
    </div>

    <!-- 首次加载 / 读失败 / 库里一条权限都没有：都走 DataTable 那一套状态口（error + retry + 原空态那句），
         读失败看得见原因与重试，错误态不会被「有数据才画」的 v-if 挡在门外 -->
    <UiCard v-if="showStateCard" class="permissions-state-card" padding="none">
      <DataTable
        :error="permissionsError"
        :retry="loadPermissions"
        :loading="loading"
        :columns="permissionColumns"
        :data-source="emptyRows"
        :pagination="false"
        row-key="id"
        empty-line="这一栏还没有内容。"
      />
    </UiCard>

    <!-- 按模块分组的纯白卡片：每行权限名称、等宽权限码小标签、一句说明；只读，没有保存按钮 -->
    <div v-else :key="listFadeKey" class="permission-groups" :class="{ 'is-loading': loading }">
      <UiCard v-for="group in visibleGroups" :key="group.key" class="permission-group" padding="none">
        <template #header>
          <div class="permission-group__head">
            <h3 class="panel-title">{{ group.name }}</h3>
            <span class="permission-group__count">{{ group.items.length }} 项</span>
          </div>
        </template>
        <!-- 权限是树形：children 行随父行展开，客户端分页会把父子行切开，所以这张表保留 pagination=false；
             表头藏掉、每行只画「名称 + 权限码 + 一句说明」，视觉上是一张清单卡而不是原始表格 -->
        <DataTable
          :error="permissionsError"
          :retry="loadPermissions"
          :columns="permissionColumns"
          :data-source="group.items"
          :pagination="false"
          row-key="id"
          :show-header="false"
          :scroll="false"
        >
          <template #bodyCell="{ column, record }">
            <div v-if="column.key === 'row'" class="permission-row">
              <span class="permission-row__name">{{ record.name }}</span>
              <code class="permission-code">{{ record.code || '—' }}</code>
              <p class="permission-row__desc">{{ describePermission(record) }}</p>
            </div>
          </template>
        </DataTable>
      </UiCard>

      <!-- 关键词或模块分段没命中：不摆「这一栏还没有内容」，那会把筛选没命中说成库里没有 -->
      <UiCard v-if="!visibleGroups.length" class="permissions-state-card" padding="none">
        <DataTable
          :error="permissionsError"
          :retry="loadPermissions"
          :columns="permissionColumns"
          :data-source="emptyRows"
          :pagination="false"
          row-key="id"
          empty-line="没有匹配的权限，换个关键词或把模块分段切回「全部」。"
        />
      </UiCard>
    </div>

    <!-- 权限作用说明折叠在页底：首屏只留清单，要看口径时再展开 -->
    <details class="permissions-note">
      <summary class="permissions-note__summary">权限作用说明</summary>
      <div class="permissions-note__body">
        <p>权限码是后端鉴权的词表：角色管理里勾选的是它，接口上的权限校验读的也是同一枚权限码。</p>
        <p>这一屏只作查阅：权限定义不在页面上改动，所以这里没有新增、编辑、删除，也没有保存按钮。</p>
        <p>卡片按接口返回的模块分组；搜索与模块分段只在本页已读到的权限里过滤，不会重新发起请求。</p>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { SearchOutlined } from '@ant-design/icons-vue'
import DataTable from '../../components/DataTable.vue'
import { adminApi } from '../../api/workspace'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented } from '../../components/ui'

const authStore = useAuthStore()

const loading = ref(false)
const filterType = ref<string | undefined>()

const permissions = ref<any[]>([])
const permissionsError = ref<string | null>(null)

// 每行只画「权限名称 / 权限码 / 一句说明」三件事：表头藏掉，名称、权限码与说明都交给 #bodyCell 那一格排版
const permissionColumns = [
  {
    title: '权限',
    dataIndex: 'name',
    key: 'row',
  },
]

/** 状态口（首次加载 / 读失败 / 一条都没有 / 筛选没命中）共用的一份空行 */
const emptyRows: any[] = []

function getTypeName(type: string): string {
  const nameMap: Record<string, string> = {
    menu: '菜单',
    button: '按钮',
    api: 'API',
  }
  return nameMap[type] || type
}

/** 行内那句说明只用记录里真有的字段拼：类型、入口（path / api / action，与原来的「路由/API」同一取法）与状态 */
function describePermission(record: any): string {
  const typeName = record?.type ? getTypeName(record.type) : ''
  const entry = record?.path || record?.api || record?.action || ''
  const head = typeName ? `${typeName}类权限` : '权限项'
  const clauses: string[] = []
  if (entry) clauses.push(`入口 ${entry}`)
  if (record?.status && record.status !== 'active') clauses.push('当前为禁用状态')
  return `${head}${clauses.length ? `，${clauses.join('，')}` : ''}。`
}

/* ── 以下都是纯展示层：模块分组、模块分段、关键词过滤与摘要句，不改任何请求口径 ── */

interface PermissionGroup {
  key: string
  name: string
  items: any[]
}

const ALL_MODULES = 'all'
const UNGROUPED_KEY = '__ungrouped'

const keyword = ref('')
const activeModule = ref<string>(ALL_MODULES)

function isModuleNode(node: any): boolean {
  if (!node) return false
  if (Array.isArray(node.children)) return true
  // 后端权限树的顶层是模块分组节点（id 形如 module-xxx），权限记录才是数字 id
  return typeof node.id === 'string' && node.id.startsWith('module-')
}

const moduleGroups = computed<PermissionGroup[]>(() => {
  const groups: PermissionGroup[] = []
  const loose: any[] = []
  permissions.value.forEach((node: any, index: number) => {
    if (isModuleNode(node)) {
      const items = Array.isArray(node.children) ? node.children.filter(Boolean) : []
      if (!items.length) return
      const key = node.key ?? node.code ?? node.name ?? `module-${index}`
      groups.push({
        key: String(key),
        name: String(node.name ?? node.title ?? node.code ?? '未分组'),
        items,
      })
    } else if (node) {
      loose.push(node)
    }
  })
  // 树顶层直接给权限记录（没有挂模块分组）时也不能丢：归到「未分组」一张卡里
  if (loose.length) {
    groups.push({ key: UNGROUPED_KEY, name: '未分组', items: loose })
  }
  return groups
})

const moduleOptions = computed(() => [
  { label: '全部', value: ALL_MODULES },
  ...moduleGroups.value.map(group => ({ label: group.name, value: group.key })),
])

// 换客户或换权限类型重读之后，原来选中的模块可能已经不在了：退回「全部」，不摆一张空清单
watch(moduleGroups, groups => {
  if (activeModule.value !== ALL_MODULES && !groups.some(group => group.key === activeModule.value)) {
    activeModule.value = ALL_MODULES
  }
})

function matchesKeyword(record: any, kw: string): boolean {
  return [record?.name, record?.title, record?.code, record?.path, record?.api, record?.action]
    .some(value => typeof value === 'string' && value.toLowerCase().includes(kw))
}

const visibleGroups = computed<PermissionGroup[]>(() => {
  const kw = keyword.value.trim().toLowerCase()
  return moduleGroups.value
    .filter(group => activeModule.value === ALL_MODULES || group.key === activeModule.value)
    .map(group => {
      if (!kw) return group
      return { ...group, items: group.items.filter(record => matchesKeyword(record, kw)) }
    })
    .filter(group => group.items.length > 0)
})

/** 换了关键词或模块分段就换一次 key，让清单交叉淡入重放（纯视觉，不动任何请求） */
const listFadeKey = computed(() => `${activeModule.value}|${keyword.value}`)

/** 读失败、首次加载、库里一条权限都没有：交给 DataTable 的状态口统一说话 */
const showStateCard = computed(() =>
  Boolean(permissionsError.value) || moduleGroups.value.length === 0
)

const totalPermissionCount = computed(() =>
  moduleGroups.value.reduce((sum, group) => sum + group.items.length, 0)
)

const summaryLine = computed(() => {
  if (permissionsError.value || !moduleGroups.value.length) return ''
  return `共 ${moduleGroups.value.length} 个模块、${totalPermissionCount.value} 项权限 · 只读参考。`
})

async function loadPermissions() {
  loading.value = true
  permissionsError.value = null
  try {
    const result = await adminApi.permissions.tree()
    let treeData = result || []

    if (filterType.value) {
      treeData = filterTreeByType(treeData, filterType.value)
    }

    permissions.value = treeData
  } catch (error) {
    permissionsError.value = (error as { message?: string })?.message || '加载权限列表失败'
  } finally {
    loading.value = false
  }
}

function filterTreeByType(tree: any[], type: string): any[] {
  return tree
    .map(node => {
      const filteredChildren = node.children ? filterTreeByType(node.children, type) : []
      if (node.type === type || filteredChildren.length > 0) {
        return { ...node, children: filteredChildren }
      }
      return null
    })
    .filter(Boolean)
}

watch(
  () => authStore.selectedTenantId,
  () => {
    loadPermissions()
  }
)

onMounted(() => {
  loadPermissions()
})
</script>

<style scoped lang="less">
.permissions-panel {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* ── 玻璃工具条：玻璃只在这一条工具条上，下面的模块卡片一律纯白不透明 ── */
.permissions-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }

  &__spacer {
    flex: 1 1 auto;
    min-width: 0;
  }
}

.permissions-search {
  width: 240px;
  border-radius: var(--ui-radius-field);
}

.permissions-segments {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
}

.permissions-type {
  width: 120px;
}

/* ── 状态卡（首次加载 / 读失败 / 一条都没有）：纯白、不透明、不模糊 ── */
.permissions-state-card {
  overflow: hidden;

  :deep(.ui-card__body) {
    padding: 0;
  }
}

/* ── 按模块分组的纯白卡片清单 ── */
.permission-groups {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  animation: permissions-fade-in var(--ui-dur-popover) ease both;
  transition: opacity var(--ui-dur-fast) ease;

  &.is-loading {
    opacity: 0.55;
  }
}

.permission-group {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }

  /* 表头已藏掉，表身按清单行来画：行高 44、细分割线、行 hover 仅高亮 */
  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-container) {
    border: 0;
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 0;
    background: var(--ui-surface);
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: 0;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

.permission-group__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
  word-break: break-all;
}

.permission-group__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* ── 每行：权限名称 + 等宽权限码小标签 + 一句说明 ── */
.permission-row {
  display: grid;
  grid-template-columns: minmax(120px, 220px) minmax(0, max-content) minmax(0, 1fr);
  align-items: center;
  gap: 6px 12px;
  min-height: var(--ui-row-height);
  padding: 8px 16px;
}

.permission-row__name {
  min-width: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 权限码：等宽小标签（令牌表没有等宽字体那一支，用仓库通用的等宽字族） */
.permission-code {
  display: inline-block;
  max-width: 100%;
  padding: 1px 7px;
  overflow: hidden;
  color: var(--ui-label);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.permission-row__desc {
  min-width: 0;
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  overflow-wrap: anywhere;
}

@keyframes permissions-fade-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* ── 页底折叠的权限作用说明：纯文字块，不套材质 ── */
.permissions-note {
  margin-top: 2px;
  padding: 10px 4px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  border-top: 1px solid var(--ui-hairline);

  &__summary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    list-style: none;
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: '';
      width: 0;
      height: 0;
      border-top: 4px solid transparent;
      border-bottom: 4px solid transparent;
      border-left: 5px solid var(--ui-label-2);
      transition: transform var(--ui-dur-fast) ease;
    }

    &:focus-visible {
      outline: none;
      border-radius: var(--ui-radius-sm);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__body {
    margin-top: 8px;
    padding-left: 14px;

    p {
      margin: 0 0 4px;

      &:last-child {
        margin-bottom: 0;
      }
    }
  }
}

.permissions-note[open] .permissions-note__summary::before {
  transform: rotate(90deg);
}

@media (max-width: 900px) {
  .permissions-search {
    width: 100%;
  }

  .permission-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
}

/* 减少透明：玻璃工具条降级为纯白面板、关掉模糊 */
@media (prefers-reduced-transparency: reduce) {
  .permissions-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .permission-groups,
  .permissions-note__summary::before {
    animation: none;
    transition: none;
  }
}
</style>
