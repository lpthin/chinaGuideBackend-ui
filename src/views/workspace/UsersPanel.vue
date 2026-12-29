<template>
  <div class="admin-page users-panel">
    <PageTitle />
    <div class="admin-card">
      <!-- 卡片 #title 槽是 overflow:hidden，塞控件会被裁；搜索/状态筛选与新增按钮改走 FilterBar。
           卡片头那句「用户管理」撤了：屏名上面刚念过一遍，这里再摆就是同一屏两个标题 -->
      <filter-bar>
        <a-input-search
          v-model:value="searchKeyword"
          placeholder="搜索用户名/昵称"
          style="width: 200px"
          @search="loadUsers"
        />
        <a-select
          v-model:value="filterStatus"
          placeholder="状态筛选"
          style="width: 120px"
          allowClear
          @change="loadUsers"
        >
          <a-select-option value="enabled">启用</a-select-option>
          <a-select-option value="disabled">禁用</a-select-option>
        </a-select>
        <template #actions>
          <a-space>
            <a-button type="primary" @click="handleAdd">
              <template #icon><PlusOutlined /></template>
              新增用户
            </a-button>
          </a-space>
        </template>
      </filter-bar>

      <DataTable
        :scroll="{ x: 'max-content' }"
        :columns="columns"
        :data-source="users"
        :pagination="pagination"
        :loading="loading"
        row-key="id"
        @change="handleTableChange"
      >
        <!-- 这一页没行的那一句只认后端（M-P70）：空会被读成「这一家没有这个人」，
             所以「读不到」与「真的没有」必须由后端答，界面不改写。 -->
        <template #emptyText>
          <empty-list-hint
            :loading="loading"
            :read-failed="readFailed"
            :retry="loadUsers"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            can-create
            create-label="新增用户"
            @create="handleAdd"
          />
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'avatar'">
            <a-avatar :size="40">{{ record.nickname?.charAt(0) || record.username?.charAt(0) || 'U' }}</a-avatar>
          </template>
          <!-- 平台档一屏里摆着所有客户的账号，不写清是谁家的人就分不出 张三 是哪一家的 -->
          <template v-if="column.key === 'tenant'">
            {{ record.tenantName || '未绑定客户' }}
          </template>
          <template v-if="column.key === 'roles'">
            <a-space size="small" wrap>
              <a-tag v-for="role in record.roleNames" :key="role" color="blue" size="small">
                {{ role }}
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
              <a-button type="link" size="small" @click="handleAssignRoles(record)">
                <SettingOutlined /> 角色
              </a-button>
              <a-tooltip :title="isSelf(record) ? '这是你自己的账号，请去个人中心带当前密码修改' : ''">
                <a-button
                  type="link"
                  size="small"
                  :disabled="isSelf(record)"
                  @click="handleResetPassword(record)"
                >
                  <KeyOutlined /> 重置密码
                </a-button>
              </a-tooltip>
              <a-popconfirm
                v-if="platformScope && !isSelf(record)"
                title="强制该账号下线并作废已登录会话？对方需重新登录。"
                ok-text="强制下线"
                @confirm="handleForceLogout(record)"
              >
                <a-button type="link" size="small" danger>
                  <LogoutOutlined /> 强制下线
                </a-button>
              </a-popconfirm>
              <a-button
                type="link"
                size="small"
                danger
                @click="handleToggleStatus(record)"
              >
                {{ record.status === 'enabled' ? '禁用' : '启用' }}
              </a-button>
            </a-space>
          </template>
        </template>
      </DataTable>
    </div>

    <!-- 用户编辑弹窗 -->
    <a-modal
      v-model:open="modalVisible"
      title="编辑用户"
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
        <!-- 账号必须挂在一家客户名下（M-P106 第 4 批）：改前这里没有这一栏，
             超管没选客户时后端只能当场拒「请先选择客户」，界面却像是能建。
             SEC-06：租户管理员只管本租户，后端按登录身份落客户，这一栏只给平台模式。 -->
        <a-form-item v-if="!formState.id && platformScope" label="客户" name="tenantId">
          <tenant-select v-model:modelValue="formState.tenantId" placeholder="请选择账号所属客户" />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="用户名" name="username">
              <a-input v-model:value="formState.username" placeholder="请输入用户名" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="昵称" name="nickname">
              <a-input v-model:value="formState.nickname" placeholder="请输入昵称" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="邮箱" name="email">
              <a-input v-model:value="formState.email" placeholder="请输入邮箱" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="手机号" name="phone">
              <a-input v-model:value="formState.phone" placeholder="请输入手机号" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="!formState.id" label="密码" name="password" :extra="PASSWORD_RULE_HINT">
          <a-input-password
            v-model:value="formState.password"
            placeholder="8-32 位，含字母和数字"
            autocomplete="new-password"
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

    <!-- 角色分配弹窗 -->
    <a-modal
      v-model:open="roleModalVisible"
      title="分配角色"
      width="500px"
      @ok="handleRoleSubmit"
    >
      <a-checkbox-group v-model:value="selectedRoleIds" style="width: 100%">
        <a-space direction="vertical" style="width: 100%">
          <a-checkbox v-for="role in roleList" :key="role.id" :value="role.id">
            {{ role.name }}
            <!-- 角色码是 SUPER_ADMIN / SITE_ADMIN 两档；租户管理员的下拉被后端滤掉了管理员档 -->
            <a-tag v-if="ADMIN_ROLE_CODES.includes(role.code)" color="red">管理员</a-tag>
          </a-checkbox>
        </a-space>
      </a-checkbox-group>
    </a-modal>

    <!-- 重置密码弹窗：平台超管与租户管理员都拿得到这条口（SEC-01 的成员管理闸），本行是自己的账号时按钮置灰 -->
    <a-modal
      v-model:open="pwdModalVisible"
      :title="`重置密码：${pwdForm.displayName}`"
      width="520px"
      :confirm-loading="pwdSubmitting"
      ok-text="确认重置"
      @ok="handlePwdSubmit"
      @cancel="handlePwdCancel"
    >
      <a-alert type="warning" show-icon>
        <template #message>这一步不看对方的当前密码，重置完请当面把新密码交给本人。</template>
        <template #description>
          重置后对方已登录的会话会立即失效，需要用新密码重新登录。
        </template>
      </a-alert>
      <a-form
        ref="pwdFormRef"
        :model="pwdForm"
        :rules="pwdRules"
        layout="vertical"
        style="margin-top: 16px"
      >
        <a-form-item label="新密码" name="newPassword" :extra="PASSWORD_RULE_HINT">
          <a-input-password
            v-model:value="pwdForm.newPassword"
            placeholder="8-32 位，含字母和数字"
            autocomplete="new-password"
          />
        </a-form-item>
        <a-form-item label="确认新密码" name="confirmPassword">
          <a-input-password
            v-model:value="pwdForm.confirmPassword"
            placeholder="再输入一遍"
            autocomplete="new-password"
          />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch, computed } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  EditOutlined,
  KeyOutlined,
  SettingOutlined,
  LogoutOutlined,
} from '@ant-design/icons-vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import TenantSelect from '../../components/TenantSelect.vue'
import { adminApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { PASSWORD_RULE_HINT, validatePasswordPolicy } from '../../utils/passwordPolicy'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import type { Role } from '../../types'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

/**
 * SEC-06 / Q10：平台档 = 超管。这一档看全站账号、建号要选客户；
 * 租户管理员只看本租户，建号由后端按登录身份落客户。
 */
const platformScope = computed(() => authStore.isSuperAdmin)
const ADMIN_ROLE_CODES = ['SUPER_ADMIN', 'SITE_ADMIN']

const loading = ref(false)
const searchKeyword = ref('')
const filterStatus = ref<string | undefined>()
const modalVisible = ref(false)
const roleModalVisible = ref(false)
const formRef = ref()
const currentUserId = ref<number | null>(null)

const users = ref<any[]>([])
const roleList = ref<Role[]>([])
const selectedRoleIds = ref<number[]>([])
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

const pwdModalVisible = ref(false)
const pwdSubmitting = ref(false)
const pwdFormRef = ref()
const pwdForm = reactive({
  id: null as number | null,
  displayName: '',
  username: '',
  newPassword: '',
  confirmPassword: '',
})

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
  tenantId: undefined as number | undefined,
  username: '',
  nickname: '',
  email: '',
  phone: '',
  password: '',
  status: 'enabled' as 'enabled' | 'disabled',
})

const memberRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    // 上限对齐 admin_user.username VARCHAR(64)：租户引导账号「客户代码_admin」可超过 20 位
    { min: 3, max: 64, message: '用户名长度为 3-64 个字符', trigger: 'blur' },
  ],
  nickname: [
    { required: true, message: '请输入昵称', trigger: 'blur' },
    { max: 50, message: '昵称长度不能超过 50 个字符', trigger: 'blur' },
  ],
  email: [
    { type: 'email' as const, message: '请输入有效的邮箱地址', trigger: 'blur' },
  ],
  phone: [
    { pattern: /^1[3-9]\d{9}$/, message: '请输入有效的手机号', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string) => {
        const error = validatePasswordPolicy(value, formState.username)
        return error ? Promise.reject(new Error(error)) : Promise.resolve()
      },
      trigger: 'blur',
    },
  ],
}

// 客户必选只在平台模式：租户管理员建号由后端按登录身份落到本租户，表单里没有这一栏
const rules = computed(() => platformScope.value
  ? {
      tenantId: [{ required: true as const, message: '请选择账号所属客户', trigger: 'change' }],
      ...memberRules,
    }
  : memberRules)

const pwdRules = {
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string) => {
        const error = validatePasswordPolicy(value, pwdForm.username)
        return error ? Promise.reject(new Error(error)) : Promise.resolve()
      },
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    { required: true, message: '请再输入一遍新密码', trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string) =>
        !value || value === pwdForm.newPassword
          ? Promise.resolve()
          : Promise.reject(new Error('两次输入的新密码不一致')),
      trigger: 'blur',
    },
  ],
}

const USER_STATUS: Record<string, { label: string; color: string }> = {
  enabled: { label: '启用', color: 'green' },
  disabled: { label: '禁用', color: 'red' },
}

function statusMeta(status?: string) {
  const meta = status ? USER_STATUS[status] : undefined
  return meta || { label: status || '-', color: 'default' }
}

const allColumns = [
  {
    title: '头像',
    key: 'avatar',
    width: 80,
    align: 'center' as const,
  },
  {
    title: '用户名',
    dataIndex: 'username',
    key: 'username',
    width: 120,
  },
  {
    title: '昵称',
    dataIndex: 'nickname',
    key: 'nickname',
    width: 120,
  },
  {
    title: '客户',
    key: 'tenant',
    width: 160,
  },
  {
    title: '邮箱',
    dataIndex: 'email',
    key: 'email',
    width: 200,
  },
  {
    title: '手机号',
    dataIndex: 'phone',
    key: 'phone',
    width: 130,
  },
  {
    title: '角色',
    key: 'roles',
    width: 200,
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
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
    width: 340,
  },
]

// SEC-06：租户视角整屏都是同一家，不摆「客户」列
const columns = computed(() => platformScope.value
  ? allColumns
  : allColumns.filter(col => col.key !== 'tenant'))

async function loadUsers() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result = await adminApi.users.list({
      page: pagination.current,
      size: pagination.pageSize,
      keyword: searchKeyword.value || undefined,
      status: filterStatus.value,
    })
    users.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = (result as any)?.emptyLine || ''
    emptyReason.value = asEmptyReason((result as any)?.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current)) {
      pagination.current = 1
      await loadUsers()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function loadRoles() {
  try {
    const result = await adminApi.roles.all()
    roleList.value = result || []
  } catch (error) {
    message.error(`加载角色列表失败：${describeHttpError(error)}`)
  }
}

async function loadUserRoles(userId: number) {
  try {
    const roleIds = await adminApi.users.getRoles(userId)
    selectedRoleIds.value = roleIds || []
  } catch (error) {
    message.error(`加载用户角色失败：${describeHttpError(error)}`)
  }
}

function handleTableChange(pag: any) {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  loadUsers()
}

function handleAdd() {
  formState.id = null
  // 平台档没选客户时这里是空的，表单会拦住不让提交——不再让后端替人挑 1 号客户；
  // 租户视角不传客户，后端按登录身份落到本租户（SEC-06）
  formState.tenantId = platformScope.value ? (authStore.selectedTenantId ?? undefined) : undefined
  formState.username = ''
  formState.nickname = ''
  formState.email = ''
  formState.phone = ''
  formState.password = ''
  formState.status = 'enabled'
  modalVisible.value = true
}

function handleEdit(record: any) {
  formState.id = record.id
  formState.tenantId = record.tenantId
  formState.username = record.username
  formState.nickname = record.nickname
  formState.email = record.email || ''
  formState.phone = record.phone || ''
  formState.status = record.status
  modalVisible.value = true
}

async function handleSubmit() {
  try {
    await formRef.value?.validate()
    
    if (formState.id) {
      await adminApi.users.update(formState.id, {
        nickname: formState.nickname,
        email: formState.email,
        phone: formState.phone,
        status: formState.status,
      })
      message.success('更新成功')
    } else {
      await adminApi.users.create({
        tenantId: formState.tenantId,
        username: formState.username,
        nickname: formState.nickname,
        email: formState.email,
        phone: formState.phone,
        password: formState.password,
      })
      message.success('创建成功')
    }
    
    modalVisible.value = false
    loadUsers()
  } catch (error: any) {
    if (error?.errorFields) return
    message.error(`操作失败：${describeHttpError(error)}`)
  }
}

function handleModalCancel() {
  formRef.value?.resetFields()
  modalVisible.value = false
}

async function handleAssignRoles(record: any) {
  currentUserId.value = record.id
  await loadUserRoles(record.id)
  roleModalVisible.value = true
}

async function handleRoleSubmit() {
  if (!currentUserId.value) return
  
  try {
    await adminApi.users.assignRoles(currentUserId.value, selectedRoleIds.value)
    message.success('角色分配成功')
    roleModalVisible.value = false
    loadUsers()
  } catch (error) {
    message.error(`角色分配失败：${describeHttpError(error)}`)
  }
}

async function handleToggleStatus(record: any) {
  try {
    const newStatus = record.status === 'enabled' ? 'disabled' : 'enabled'
    await adminApi.users.updateStatus(record.id, newStatus)
    message.success(`已${newStatus === 'enabled' ? '启用' : '禁用'}用户`)
    loadUsers()
  } catch (error) {
    message.error(`操作失败：${describeHttpError(error)}`)
  }
}

function isSelf(record: any) {
  return record?.id != null && record.id === authStore.user?.id
}

async function handleForceLogout(record: any) {
  try {
    await adminApi.accountSecurity.forceLogout(record.id)
    message.success(`已强制「${record.nickname || record.username}」下线`)
  } catch (error) {
    message.error(`强制下线失败：${describeHttpError(error)}`)
  }
}

function handleResetPassword(record: any) {
  pwdForm.id = record.id
  pwdForm.displayName = record.nickname || record.username
  pwdForm.username = record.username || ''
  pwdForm.newPassword = ''
  pwdForm.confirmPassword = ''
  pwdModalVisible.value = true
}

function handlePwdCancel() {
  pwdFormRef.value?.clearValidate()
  pwdModalVisible.value = false
}

async function handlePwdSubmit() {
  if (!pwdForm.id) return
  try {
    await pwdFormRef.value?.validate()
  } catch {
    return
  }
  pwdSubmitting.value = true
  try {
    await adminApi.users.resetPassword(pwdForm.id, pwdForm.newPassword)
    message.success(`已重置「${pwdForm.displayName}」的密码，旧会话已失效，请当面把新密码交给本人`)
    pwdModalVisible.value = false
  } catch (error) {
    message.error(`重置密码失败：${describeHttpError(error)}`)
  } finally {
    pwdSubmitting.value = false
  }
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    loadUsers()
  }
)

onMounted(() => {
  loadUsers()
  loadRoles()
})
</script>
