<template>
  <div class="admin-page roles-panel">
    <PageTitle :summary="pageSummary" />

    <!-- 双栏工作台（Spec v1.1 C 原型）：左 260px 角色列表，右侧按模块分组的纯白权限矩阵卡。
         两栏各自滚动、整页一屏；全屏唯一的蓝色实心主按钮是右上那颗「保存」。
         新建角色摆在左栏顶部、走默认按钮，不跟右上主按钮抢蓝色。 -->
    <div class="roles-workbench">
      <!-- 左栏：纯白角色列表 -->
      <UiCard class="role-pane" padding="none">
        <template #header>
          <div class="role-pane__head">
            <div class="panel-title-group">
              <h3 class="panel-title">角色</h3>
              <p class="panel-sub">共 {{ pagination.total }} 个角色</p>
            </div>
          </div>
        </template>

        <div class="role-pane__tools">
          <a-button block class="role-pane__add" @click="handleAdd">
            <template #icon><PlusOutlined /></template>
            新增角色
          </a-button>
          <a-input-search
            v-model:value="searchKeyword"
            placeholder="搜索角色名称"
            class="role-pane__search"
            @search="loadRoles"
          />
        </div>

        <div class="role-pane__list">
          <DataTable
            :columns="columns"
            :data-source="roles"
            :pagination="pagination"
            :loading="loading"
            row-key="id"
            :scroll="false"
            :custom-row="roleRow"
            @change="handleTableChange"
          >
            <!-- 这一屏的空会被读成「系统一个角色都没有」，所以是哪一种空只认后端（M-P85）。
                 新建的入口只在「真的没有」那一档摆：读失败与翻过头都不是「这一档还空着」。 -->
            <template #emptyText>
              <empty-list-hint
                :loading="loading"
                :read-failed="readFailed"
                :retry="loadRoles"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
                can-create
                create-label="新增角色"
                @create="handleAdd"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <button
                  type="button"
                  class="role-item"
                  :aria-pressed="record.id === currentRoleId"
                  @click="handleAssignPermissions(record)"
                >
                  <span class="role-item__name">{{ record.name }}</span>
                  <span class="role-item__meta">
                    <span class="role-item__code">{{ record.code }}</span>
                    <span class="role-badge" :class="isBuiltinRole(record) ? 'is-builtin' : 'is-custom'">
                      {{ isBuiltinRole(record) ? '内置' : '自定义' }}
                    </span>
                  </span>
                </button>
              </template>
              <template v-if="column.key === 'status'">
                <a-tag :color="statusMeta(record.status).color">
                  {{ statusMeta(record.status).label }}
                </a-tag>
              </template>
              <template v-if="column.key === 'actions'">
                <div class="role-actions">
                  <a-button type="link" size="small" @click="handleEdit(record)">
                    <EditOutlined /> 编辑
                  </a-button>
                  <a-button type="link" size="small" @click="handleAssignPermissions(record)">
                    <SafetyOutlined /> 权限
                  </a-button>
                  <a-button
                    type="link"
                    size="small"
                    danger
                    @click="handleDelete(record)"
                  >
                    <DeleteOutlined /> 删除
                  </a-button>
                </div>
              </template>
            </template>
          </DataTable>
        </div>
      </UiCard>

      <!-- 右栏：权限矩阵。页头摆当前角色与未保存变更计数，下面按模块分组的纯白卡片 -->
      <div class="matrix-pane">
        <UiCard class="matrix-head-card" padding="none">
          <div class="matrix-head">
            <div class="matrix-head__main">
              <div class="matrix-head__title-row">
                <h3 class="panel-title">{{ activeRole ? activeRole.name : '权限矩阵' }}</h3>
                <template v-if="activeRole">
                  <span class="role-badge" :class="isBuiltinRole(activeRole) ? 'is-builtin' : 'is-custom'">
                    {{ isBuiltinRole(activeRole) ? '内置' : '自定义' }}
                  </span>
                  <a-tag :color="statusMeta(activeRole.status).color">
                    {{ statusMeta(activeRole.status).label }}
                  </a-tag>
                </template>
              </div>
              <p v-if="activeRole" class="panel-sub matrix-head__meta">
                <span class="meta-code">{{ activeRole.code }}</span>
                <span class="meta-desc">{{ activeRole.description || '这个角色还没有描述' }}</span>
                <span class="meta-time">创建于 {{ formatDateTime(activeRole.createdAt) }}</span>
              </p>
              <p v-else class="panel-sub">从左侧点一个角色，右侧按模块摆出它的权限开关。</p>
              <div
                v-if="activeRole && activeRole.permissionNames && activeRole.permissionNames.length"
                class="matrix-head__perms"
              >
                <span class="perms-label">已配权限</span>
                <a-tag
                  v-for="perm in activeRole.permissionNames.slice(0, 3)"
                  :key="perm"
                  color="blue"
                  size="small"
                >
                  {{ perm }}
                </a-tag>
                <a-tag v-if="activeRole.permissionNames.length > 3" size="small">
                  +{{ activeRole.permissionNames.length - 3 }}
                </a-tag>
              </div>
            </div>

            <div class="matrix-head__side">
              <!-- 权限变更计数：有没保存的改动才淡入 -->
              <Transition name="dirty-fade">
                <span v-if="dirtyCount > 0" class="dirty-chip">已改动 {{ dirtyCount }} 项</span>
              </Transition>
              <!-- 这一屏唯一的蓝色实心主按钮 -->
              <a-button
                v-if="activeRole"
                type="primary"
                :loading="savingPermissions" :disabled="savingPermissions"
                @click="handlePermissionSubmit"
              >
                <template #icon><CheckOutlined v-if="savedFlash" /></template>
                {{ savedFlash ? '已保存' : '保存' }}
              </a-button>
            </div>
          </div>
        </UiCard>

        <UiCard v-if="!activeRole" class="matrix-empty-card" padding="md">
          <UiEmpty
            size="sm"
            title="先选一个角色"
            description="点左侧角色列表里的角色名，右边按模块摆出它的权限开关，改完点右上角「保存」。"
          />
        </UiCard>

        <UiCard v-else-if="!permissionGroups.length" class="matrix-empty-card" padding="md">
          <UiEmpty
            size="sm"
            title="还没有可分配的权限"
            description="权限树这一发是空的：先在「权限管理」里配好权限，再回来分配。"
          />
        </UiCard>

        <div v-else class="matrix-groups">
          <UiCard
            v-for="group in permissionGroups"
            :key="group.key"
            class="perm-group"
            radius="tile"
            padding="none"
          >
            <template #header>
              <div class="perm-group__head">
                <div class="perm-group__names">
                  <h4 class="perm-group__title">{{ group.name }}</h4>
                  <p class="perm-group__desc">
                    模块「{{ group.name }}」下共 {{ group.perms.length }} 项权限，当前已开启
                    {{ groupCheckedCount(group) }} 项。
                  </p>
                </div>
                <div class="perm-group__tools">
                  <span class="perm-group__count">{{ groupCheckedCount(group) }} / {{ group.perms.length }}</span>
                  <a-switch
                    size="small"
                    :checked="isGroupAllChecked(group)"
                    :aria-label="`全选本组：${group.name}`"
                    @change="toggleGroup(group, !!$event)"
                  />
                  <span class="perm-group__all">全选本组</span>
                </div>
              </div>
            </template>

            <ul class="perm-list">
              <li v-for="perm in group.perms" :key="perm.id" class="perm-row">
                <div class="perm-row__main">
                  <span class="perm-row__name">{{ perm.name }}</span>
                  <code v-if="perm.code" class="perm-row__code">{{ perm.code }}</code>
                </div>
                <div class="perm-row__side">
                  <!-- 权限详细说明收进 Popover：编码 / 所属模块 / 接口动作都从权限树原文来，不编字段 -->
                  <UiPopover placement="top-end" :width="248">
                    <template #trigger>
                      <button
                        type="button"
                        class="perm-row__info"
                        :aria-label="`查看「${perm.name}」的权限说明`"
                      >
                        <InfoCircleOutlined />
                      </button>
                    </template>
                    <div class="perm-pop">
                      <strong class="perm-pop__title">{{ perm.name }}</strong>
                      <dl class="perm-pop__list">
                        <div class="perm-pop__row"><dt>权限编码</dt><dd>{{ perm.code || '—' }}</dd></div>
                        <div class="perm-pop__row"><dt>所属模块</dt><dd>{{ group.name }}</dd></div>
                        <div v-if="perm.action" class="perm-pop__row"><dt>接口动作</dt><dd>{{ perm.action }}</dd></div>
                      </dl>
                      <p class="perm-pop__hint">
                        这个开关打开后，这个角色就拿到这一项权限；改完要点右上角「保存」才会写回去。
                      </p>
                    </div>
                  </UiPopover>
                  <a-switch
                    size="small"
                    :checked="isPermissionChecked(perm.id)"
                    :aria-label="`${perm.name} 权限开关`"
                    @change="setPermissionChecked(perm.id, !!$event)"
                  />
                </div>
              </li>
            </ul>
          </UiCard>
        </div>
      </div>
    </div>

    <!-- 角色编辑弹窗（新增 / 重命名都走这一层；测试钉着 .modal-stub 的标题与那颗「确定」，
         所以这一层保留 a-modal，不改成 Sheet） -->
    <a-modal
      v-model:open="modalVisible"
      :title="formState.id ? '编辑角色' : '新增角色'"
      width="600px"
      @ok="handleSubmit"
      @cancel="handleModalCancel"
    >
      <a-form
        ref="formRef"
        :model="formState"
        :rules="rules"
        layout="vertical"
      >
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="角色名称" name="name">
              <a-input v-model:value="formState.name" placeholder="请输入角色名称" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="角色编码" name="code">
              <a-input v-model:value="formState.code" placeholder="请输入角色编码" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="描述" name="description">
          <a-textarea
            v-model:value="formState.description"
            placeholder="请输入角色描述"
            :rows="3"
          />
        </a-form-item>
        <a-form-item label="状态" name="status">
          <a-radio-group v-model:value="formState.status">
            <a-radio value="enabled">启用</a-radio>
            <a-radio value="disabled">禁用</a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 未保存离开提醒：还有没保存的权限改动时切角色，先用确认弹窗问一句 -->
    <UiSheet
      v-model:open="leaveConfirmOpen"
      title="还有没保存的权限改动"
      :width="420"
      confirm-text="放弃修改并切换"
      cancel-text="继续编辑"
      @confirm="applyPendingRole"
      @cancel="cancelLeave"
    >
      <p class="sheet-text">
        当前角色「{{ activeRole ? activeRole.name : '' }}」改了 {{ dirtyCount }} 项权限还没保存，
        切到「{{ pendingRole ? pendingRole.name : '' }}」会把这些改动丢掉。
      </p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  EditOutlined,
  SafetyOutlined,
  DeleteOutlined,
  CheckOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons-vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { UiCard, UiEmpty, UiPopover, UiSheet } from '../../components/ui'
import { adminApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import { useAuthStore } from '../../stores/auth'
import type { Role, RoleStatus } from '../../types'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

const loading = ref(false)
const searchKeyword = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const modalVisible = ref(false)
const formRef = ref()
const currentRoleId = ref<number | null>(null)

const roles = ref<Role[]>([])
const permissionTree = ref<any[]>([])
const checkedPermissionKeys = ref<(string | number)[]>([])

// 权限矩阵的展示层状态：已保存基线 / 保存按钮的加载与对勾 / 未保存离开确认
const savedPermissionKeys = ref<number[]>([])
const savingPermissions = ref(false)
const savedFlash = ref(false)
let savedFlashTimer: ReturnType<typeof setTimeout> | null = null
const leaveConfirmOpen = ref(false)
const pendingRole = ref<Role | null>(null)

const pagination = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
})

const formState = reactive({
  id: null as number | null,
  name: '',
  code: '',
  description: '',
  status: 'enabled' as RoleStatus,
})

// 词表认库里 role.status 的真值（现读 8 行全 'enabled'，列默认值也是 'enabled'）。
// 旧代码写的是 active/inactive：界面提交进去会和库里已有的值混成两套词。
const ROLE_STATUS: Record<RoleStatus, { label: string; color: string }> = {
  enabled: { label: '启用', color: 'green' },
  disabled: { label: '禁用', color: 'default' },
}

function statusMeta(status?: string) {
  const meta = status ? ROLE_STATUS[status as RoleStatus] : undefined
  return meta || { label: status || '-', color: 'default' }
}

const rules = {
  name: [
    { required: true, message: '请输入角色名称', trigger: 'blur' },
    { max: 50, message: '角色名称长度不能超过 50 个字符', trigger: 'blur' },
  ],
  code: [
    { required: true, message: '请输入角色编码', trigger: 'blur' },
    { max: 50, message: '角色编码长度不能超过 50 个字符', trigger: 'blur' },
  ],
  description: [
    { max: 200, message: '描述长度不能超过 200 个字符', trigger: 'blur' },
  ],
}

// 左栏 300px 的角色列表只留三列：角色（名称 + 编码 + 内置/自定义标记）、状态、操作。
// 描述 / 创建时间 / 已配权限标签挪进右侧权限矩阵的页头（跟着选中的那个角色走），
// 不然 7 列的全宽表塞进窄栏只能靠横向滚动看。
const columns = [
  {
    title: '角色',
    key: 'name',
    width: 150,
  },
  {
    title: '状态',
    key: 'status',
    width: 52,
  },
  {
    title: '操作',
    key: 'actions',
    width: 88,
  },
]

/** 纯展示：内置角色沿用后端 RoleController.isSystemRole 的判据（id=1 / 超级管理员 / 租户管理员），其余算自定义 */
function isBuiltinRole(record: Role) {
  const code = (record.code || '').toUpperCase()
  return record.id === 1 || code === 'SUPER_ADMIN' || code === 'SITE_ADMIN'
}

async function loadRoles() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result = await adminApi.roles.list({
      page: pagination.current,
      size: pagination.pageSize,
      keyword: searchKeyword.value || undefined,
    })
    roles.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current)) {
      pagination.current = 1
      await loadRoles()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    // 读失败与「这一档没有角色」是两件事：旧行必须清掉，否则界面会把上一批发来的行继续当成这一发的读数
    roles.value = []
    pagination.total = 0
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function loadPermissionTree() {
  try {
    const result = await adminApi.permissions.tree()
    permissionTree.value = result || []
  } catch (error) {
    message.error(`加载权限树失败：${describeHttpError(error)}`)
  }
}

async function loadRolePermissions(roleId: number) {
  try {
    const permissionIds = await adminApi.roles.getPermissions(roleId)
    checkedPermissionKeys.value = permissionIds || []
    // 未保存变更的基线：这一发读回来的才算「已保存」，之后界面只拿它和当前勾选比个数
    savedPermissionKeys.value = (permissionIds || []).filter((key): key is number => typeof key === 'number')
  } catch (error) {
    message.error(`加载角色权限失败：${describeHttpError(error)}`)
  }
}

function handleTableChange(pag: any) {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  loadRoles()
}

function handleAdd() {
  formState.id = null
  formState.name = ''
  formState.code = ''
  formState.description = ''
  formState.status = 'enabled'
  modalVisible.value = true
}

function handleEdit(record: Role) {
  formState.id = record.id
  formState.name = record.name
  formState.code = record.code
  formState.description = record.description || ''
  formState.status = record.status
  modalVisible.value = true
}

async function handleSubmit() {
  try {
    await formRef.value?.validate()
    
    if (formState.id) {
      await adminApi.roles.update(formState.id, {
        name: formState.name,
        code: formState.code,
        description: formState.description,
        status: formState.status,
      })
      message.success('更新成功')
    } else {
      await adminApi.roles.create({
        name: formState.name,
        code: formState.code,
        description: formState.description,
        status: formState.status,
      })
      message.success('创建成功')
    }
    
    modalVisible.value = false
    loadRoles()
  } catch (error: any) {
    if (error?.errorFields) return
    message.error(`操作失败：${describeHttpError(error)}`)
  }
}

function handleModalCancel() {
  formRef.value?.resetFields()
  modalVisible.value = false
}

/* ── 权限矩阵：纯展示层。勾选仍只落在 checkedPermissionKeys 这一份上，
      提交时照旧只挑出数字 id 交给 handlePermissionSubmit，口径一行没动 ── */

interface PermissionRow {
  id: number
  name: string
  code: string
  action: string
}

interface PermissionGroup {
  key: string
  name: string
  code: string
  perms: PermissionRow[]
}

/** 权限树顶层就是后端按 module 收好的模块节点（id 形如 module-xxx，children 才是权限行） */
const permissionGroups = computed<PermissionGroup[]>(() =>
  (permissionTree.value || []).map((node: any) => {
    const children = Array.isArray(node?.children) ? node.children : []
    const key = String(node?.key ?? node?.id ?? node?.name ?? '')
    return {
      key,
      name: node?.name || node?.title || node?.code || key,
      code: node?.code || '',
      perms: children.map((child: any) => ({
        id: child?.id,
        name: child?.name || child?.title || child?.code || '-',
        code: child?.code || '',
        action: child?.action || '',
      })),
    }
  })
)

/** 当前勾选里的数字 id（模块节点那串字符串 key 本来就不算权限 id） */
const checkedIdSet = computed(() => {
  const set = new Set<number>()
  checkedPermissionKeys.value.forEach((key) => {
    if (typeof key === 'number') set.add(key)
  })
  return set
})

function isPermissionChecked(id: number) {
  return checkedIdSet.value.has(id)
}

function setPermissionChecked(id: number, next: boolean) {
  if (typeof id !== 'number') return
  const keys = checkedPermissionKeys.value.filter((key) => key !== id)
  if (next) keys.push(id)
  checkedPermissionKeys.value = keys
}

function groupCheckedCount(group: PermissionGroup) {
  return group.perms.filter((perm) => checkedIdSet.value.has(perm.id)).length
}

function isGroupAllChecked(group: PermissionGroup) {
  return group.perms.length > 0 && groupCheckedCount(group) === group.perms.length
}

/** 全选本组：把这一组的权限 id 一起拨到同一个档，组之外的勾选一项不动 */
function toggleGroup(group: PermissionGroup, next: boolean) {
  const ids = group.perms.map((perm) => perm.id).filter((id): id is number => typeof id === 'number')
  const rest = checkedPermissionKeys.value.filter((key) => !ids.includes(key as number))
  checkedPermissionKeys.value = next ? [...rest, ...ids] : rest
}

// 列表接口多回一份 permissionNames（页面原先的「权限」列就吃这个字段），类型里补上它
type RoleRow = Role & { permissionNames?: string[] }

const activeRole = computed<RoleRow | null>(
  () => roles.value.find((role) => role.id === currentRoleId.value) || null
)

/** 未保存变更计数：当前勾选与「读回来那一份」的对称差，只数数字 id */
const dirtyCount = computed(() => {
  const saved = new Set(savedPermissionKeys.value)
  let changed = 0
  checkedIdSet.value.forEach((id) => {
    if (!saved.has(id)) changed += 1
  })
  saved.forEach((id) => {
    if (!checkedIdSet.value.has(id)) changed += 1
  })
  return changed
})

const pageSummary = computed(() => {
  const total = pagination.total || 0
  if (!activeRole.value) return `共 ${total} 个角色`
  const dirty = dirtyCount.value
  return `共 ${total} 个角色 · 当前：${activeRole.value.name}${dirty > 0 ? ` · ${dirty} 项未保存` : ''}`
})

async function handleAssignPermissions(record: Role) {
  // 同一行再点不重读：免得把还没保存的勾选冲掉
  if (currentRoleId.value === record.id) return
  // 未保存离开提醒：这一档还有没保存的权限改动时，先问一句再切
  if (dirtyCount.value > 0) {
    pendingRole.value = record
    leaveConfirmOpen.value = true
    return
  }
  currentRoleId.value = record.id
  await loadRolePermissions(record.id)
}

/** 确认弹窗里点了「放弃修改并切换」 */
async function applyPendingRole() {
  leaveConfirmOpen.value = false
  const next = pendingRole.value
  pendingRole.value = null
  if (!next) return
  currentRoleId.value = next.id
  await loadRolePermissions(next.id)
}

function cancelLeave() {
  leaveConfirmOpen.value = false
  pendingRole.value = null
}

/** 点整行也切角色；行里的按钮（编辑 / 权限 / 删除）各管各的，不跟着切 */
const roleRow = (record: Role) => ({
  class: record.id === currentRoleId.value ? 'role-row role-row--active' : 'role-row',
  onClick: (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('button, a, input')) return
    handleAssignPermissions(record)
  },
})

async function handlePermissionSubmit() {
  if (!currentRoleId.value) return
  if (savingPermissions.value) return
  savingPermissions.value = true

  try {
    const permIds = checkedPermissionKeys.value
      .filter(k => typeof k === 'number')
      .map(k => k as number)

    await adminApi.roles.assignPermissions(currentRoleId.value, permIds)
    message.success('权限分配成功')
    // 这一发写成功了：基线挪到刚交上去的这一份，未保存计数归零
    savedPermissionKeys.value = [...permIds]
    flashSaved()
    loadRoles()
  } catch (error) {
    message.error(`权限分配失败：${describeHttpError(error)}`)
  } finally {
    savingPermissions.value = false
  }
}

// 保存按钮：加载转圈之后换成对勾（Spec v1.1 动效清单 ④）
function flashSaved() {
  savedFlash.value = true
  if (savedFlashTimer) clearTimeout(savedFlashTimer)
  savedFlashTimer = setTimeout(() => {
    savedFlash.value = false
    savedFlashTimer = null
  }, 1600)
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function handleDelete(record: Role) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (record.code === 'super_admin' || record.id === 1) {
      message.error('超级管理员角色不能删除')
      return
    }

    try {
      await adminApi.roles.delete(record.id)
      message.success('删除成功')
      loadRoles()
    } catch (error) {
      message.error(`删除失败：${describeHttpError(error)}`)
    }
  })
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    loadRoles()
  }
)

onMounted(() => {
  loadRoles()
  loadPermissionTree()
})

onBeforeUnmount(() => {
  if (savedFlashTimer) clearTimeout(savedFlashTimer)
})
</script>

<style scoped lang="less">
.roles-panel {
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

/* ── 双栏工作台：左 260px 角色列表 + 右侧权限矩阵；两栏各自滚动，整页一屏 ── */
.roles-workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
  min-width: 0;
}

/* 左栏行内操作：三颗文字链竖排，避免在窄栏里被挤成一字一行 */
.role-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;

  :deep(.ant-btn) {
    height: 22px;
    padding: 0;
    font-size: var(--ui-font-caption);
    line-height: 22px;
  }
}

.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 左栏：纯白角色列表卡（不透明、不做毛玻璃） ── */
.role-pane {
  min-width: 0;
  overflow: hidden;

  :deep(.ui-card__header) {
    padding: 12px 14px 10px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.role-pane__tools {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }

  :deep(.ant-input-affix-wrapper),
  :deep(.ant-input) {
    border-radius: var(--ui-radius-field);
  }
}

.role-pane__list {
  max-height: calc(100vh - 320px);
  overflow-y: auto;
  border-top: 1px solid var(--ui-hairline);

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 8px 10px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-micro);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 7px 10px;
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: 0;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  /* 选中迁移：当前正在配权限的那一行留一条淡蓝底 */
  :deep(.ant-table-tbody > tr.role-row--active > td) {
    background: var(--ui-accent-soft) !important;
  }

  :deep(.ant-pagination) {
    padding: 0 10px;
    margin: 10px 0;
  }
}

.role-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  width: 100%;
  padding: 1px 0;
  font-family: inherit;
  font-size: var(--ui-font-body);
  color: var(--ui-label);
  text-align: left;
  background: transparent;
  border: 0;
  cursor: pointer;

  &__name {
    max-width: 100%;
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color var(--ui-dur-fast) ease;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__code {
    max-width: 92px;
    overflow: hidden;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover &__name {
    color: var(--ui-accent-text);
  }

  &:focus-visible {
    border-radius: var(--ui-radius-sm);
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

/* 内置 / 自定义标记：左栏与右栏页头共用一支 */
.role-badge {
  flex: none;
  padding: 1px 7px;
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1.5;
  border-radius: var(--ui-radius-pill);

  &.is-builtin {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &.is-custom {
    color: var(--ui-label-2);
    background: var(--ui-fill);
  }
}

/* ── 右栏：权限矩阵 ── */
.matrix-pane {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  max-height: calc(100vh - 250px);
  padding-right: 2px;
  overflow-y: auto;
}

.matrix-head-card {
  flex: none;
}

.matrix-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 13px 16px;

  &__main {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
  }

  &__perms {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
  }

  &__side {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
  }
}

.meta-code {
  padding: 1px 6px;
  color: var(--ui-label-2);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-sm);
}

.meta-desc {
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-time {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.perms-label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
}

/* 权限变更计数：有未保存改动时淡入 */
.dirty-chip {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.dirty-fade-enter-active,
.dirty-fade-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.dirty-fade-enter-from,
.dirty-fade-leave-to {
  opacity: 0;
  transform: translateY(-3px) scale(0.96);
}

.matrix-empty-card {
  flex: none;
}

.matrix-groups {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

/* 按模块分组的纯白卡片：每组一行模块说明 + 权限开关，顶部「全选本组」 */
.perm-group {
  overflow: hidden;

  :deep(.ui-card__header) {
    padding: 11px 14px 10px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.perm-group__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  width: 100%;
}

.perm-group__names {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.perm-group__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.perm-group__desc {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.perm-group__tools {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
}

.perm-group__count {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.perm-group__all {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.perm-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.perm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--ui-row-height-compact);
  padding: 8px 14px;

  &:not(:last-child) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__main {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    min-width: 0;
  }

  &__name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
  }

  &__code {
    padding: 1px 6px;
    color: var(--ui-label-2);
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-micro);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
  }

  &__side {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
  }

  &__info {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    color: var(--ui-label-3);
    background: transparent;
    border: 0;
    border-radius: var(--ui-radius-sm);
    cursor: pointer;
    transition:
      color var(--ui-dur-fast) ease,
      background var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-accent-text);
      background: var(--ui-fill-hover);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }
}

/* 权限详细说明（Popover 里那几行）：只念权限树上的原字段，不替它编口径 */
.perm-pop {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 9px;

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
  }

  &__row {
    display: flex;
    align-items: baseline;
    gap: 8px;

    dt {
      flex: none;
      width: 62px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
      line-height: var(--ui-font-caption-line);
    }

    dd {
      flex: 1;
      min-width: 0;
      margin: 0;
      color: var(--ui-label);
      font-size: var(--ui-font-micro);
      line-height: var(--ui-font-caption-line);
      word-break: break-all;
    }
  }

  &__hint {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: var(--ui-font-caption-line);
  }
}

.sheet-text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

@media (max-width: 900px) {
  .roles-workbench {
    grid-template-columns: minmax(0, 1fr);
  }

  .role-pane__list,
  .matrix-pane {
    max-height: none;
    overflow: visible;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dirty-fade-enter-active,
  .dirty-fade-leave-active {
    transition: none;
  }

  .role-item__name,
  .perm-row__info {
    transition: none;
  }
}
</style>
