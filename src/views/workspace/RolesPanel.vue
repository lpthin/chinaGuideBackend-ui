<template>
  <div class="admin-page roles-panel">
    <PageTitle />
    <div class="admin-card">
      <!-- #title 槽只留文字标题：搜索框与新增按钮移进 FilterBar，免得被卡片头 overflow:hidden 裁掉；
           卡片头那句「角色管理」撤了：屏名上面刚念过一遍，这里再摆就是同一屏两个标题 -->
      <filter-bar>
        <a-input-search
          v-model:value="searchKeyword"
          placeholder="搜索角色名称"
          style="width: 200px"
          @search="loadRoles"
        />
        <template #actions>
          <a-space>
            <a-button type="primary" @click="handleAdd">
              <template #icon><PlusOutlined /></template>
              新增角色
            </a-button>
          </a-space>
        </template>
      </filter-bar>

      <DataTable
        :columns="columns"
        :data-source="roles"
        :pagination="pagination"
        :loading="loading"
        row-key="id"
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
          <template v-if="column.key === 'permissions'">
            <a-space size="small" wrap>
              <a-tag v-for="perm in record.permissionNames?.slice(0, 3)" :key="perm" color="blue" size="small">
                {{ perm }}
              </a-tag>
              <a-tag v-if="record.permissionNames && record.permissionNames.length > 3" size="small">
                +{{ record.permissionNames.length - 3 }}
              </a-tag>
            </a-space>
          </template>
          <template v-if="column.key === 'status'">
            <a-tag :color="statusMeta(record.status).color">
              {{ statusMeta(record.status).label }}
            </a-tag>
          </template>
          <template v-if="column.key === 'actions'">
            <a-space>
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
            </a-space>
          </template>
        </template>
      </DataTable>
    </div>

    <!-- 角色编辑弹窗 -->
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

    <!-- 权限分配弹窗 -->
    <a-modal
      v-model:open="permissionModalVisible"
      title="分配权限"
      width="700px"
      @ok="handlePermissionSubmit"
    >
      <a-tree
        v-model:checkedKeys="checkedPermissionKeys"
        :tree-data="permissionTree"
        checkable
        :default-expand-all="true"
        :field-names="{ children: 'children', title: 'name', key: 'id' }"
      />
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  EditOutlined,
  SafetyOutlined,
  DeleteOutlined,
} from '@ant-design/icons-vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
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
const permissionModalVisible = ref(false)
const formRef = ref()
const currentRoleId = ref<number | null>(null)

const roles = ref<Role[]>([])
const permissionTree = ref<any[]>([])
const checkedPermissionKeys = ref<(string | number)[]>([])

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

const columns = [
  {
    title: '角色名称',
    dataIndex: 'name',
    key: 'name',
    width: 150,
  },
  {
    title: '角色编码',
    dataIndex: 'code',
    key: 'code',
    width: 150,
  },
  {
    title: '权限',
    key: 'permissions',
    width: 350,
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
  },
  {
    title: '描述',
    dataIndex: 'description',
    key: 'description',
    ellipsis: true,
  },
  {
    title: '创建时间',
    dataIndex: 'createdAt',
    key: 'createdAt',
    width: 180,
    customRender: ({ text }: { text: string }) => formatDateTime(text),
  },
  {
    title: '操作',
    key: 'actions',
    fixed: 'right' as const,
    width: 200,
  },
]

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

async function handleAssignPermissions(record: Role) {
  currentRoleId.value = record.id
  await loadRolePermissions(record.id)
  permissionModalVisible.value = true
}

async function handlePermissionSubmit() {
  if (!currentRoleId.value) return
  
  try {
    const permIds = checkedPermissionKeys.value
      .filter(k => typeof k === 'number')
      .map(k => k as number)
    
    await adminApi.roles.assignPermissions(currentRoleId.value, permIds)
    message.success('权限分配成功')
    permissionModalVisible.value = false
    loadRoles()
  } catch (error) {
    message.error(`权限分配失败：${describeHttpError(error)}`)
  }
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
</script>
