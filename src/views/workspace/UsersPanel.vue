<template>
  <div class="users-panel">
    <PageTitle :summary="pageSummary" />
    <!-- 卡片 #title 槽是 overflow:hidden，塞控件会被裁；搜索 / 状态筛选与新增按钮统一放在上面这条工具条里。
         卡片头那句「用户管理」撤了：屏名上面刚念过一遍，这里再摆就是同一屏两个标题 -->
    <!-- 玻璃工具条：搜索 + 筛选 Popover + 右侧唯一蓝色主按钮「新增用户」；
         玻璃只在这条工具条与抽屉 / 弹层 / Sheet 上，下面的内容卡仍是纯白不透明 -->
    <div class="users-toolbar">
      <div class="users-toolbar__row">
        <a-input-search
          v-model:value="searchKeyword"
          placeholder="搜索用户名/昵称"
          class="users-search"
          style="width: 220px"
          @search="loadUsers"
        />
        <UiFilterPopover
          label="筛选"
          title="筛选用户"
          :active-count="activeFilterCount"
          @reset="resetFilters"
          @apply="loadUsers"
        >
          <div class="filter-field">
            <span class="filter-field__label">状态</span>
            <a-select
              v-model:value="filterStatus"
              placeholder="状态筛选"
              style="width: 100%"
              allowClear
              @change="loadUsers"
            >
              <a-select-option value="enabled">启用</a-select-option>
              <a-select-option value="disabled">禁用</a-select-option>
            </a-select>
          </div>
        </UiFilterPopover>
        <span class="users-toolbar__spacer"></span>
        <a-button type="primary" @click="handleAdd">
          <template #icon><PlusOutlined /></template>
          新增用户
        </a-button>
      </div>
    </div>

    <!-- 纯白内容卡：紧凑用户表（头像+昵称、用户名副行、客户、角色标签、状态、最近登录）；
         点整行开右侧抽屉看资料、角色与安全操作，完整字段不再摊在表里 -->
    <UiCard class="users-card" padding="none">
      <template #header>
        <div class="users-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">用户列表</h3>
            <p class="panel-sub">点击任意一行，在右侧抽屉里看用户资料、角色与安全操作。</p>
          </div>
          <span class="users-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <!-- 每读一次换一次 key，整块淡入重放（只做视觉，不动任何请求口径） -->
      <div :key="listFadeKey" class="users-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="users"
          :pagination="pagination"
          :loading="loading"
          :custom-row="userRow"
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
            <template v-if="column.key === 'user'">
              <div class="user-cell">
                <a-avatar :size="32" class="user-cell__avatar">
                  {{ record.nickname?.charAt(0) || record.username?.charAt(0) || 'U' }}
                </a-avatar>
                <div class="user-cell__names">
                  <span class="user-cell__name">{{ record.nickname || record.username || '—' }}</span>
                  <span class="user-cell__account">{{ record.username || '—' }}</span>
                </div>
              </div>
            </template>
            <!-- 平台档一屏里摆着所有客户的账号，不写清是谁家的人就分不出 张三 是哪一家的 -->
            <template v-if="column.key === 'tenant'">
              {{ record.tenantName || '未绑定客户' }}
            </template>
            <template v-if="column.key === 'roles'">
              <a-space size="small" wrap class="user-roles">
                <a-tag v-for="role in record.roleNames" :key="role" color="blue" size="small">
                  {{ role }}
                </a-tag>
              </a-space>
            </template>
            <template v-if="column.key === 'status'">
              <span
                class="user-status"
                :class="record.status === 'enabled' ? 'is-enabled' : 'is-disabled'"
              >
                <i class="user-status__dot" aria-hidden="true"></i>
                {{ statusMeta(record.status).label }}
              </span>
            </template>
            <template v-if="column.key === 'actions'">
              <!-- 表格这一格只留「重置密码」；编辑 / 角色 / 强制下线 / 启停都收进右侧抽屉的安全操作 -->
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
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 右侧用户抽屉：资料、角色、安全操作都收在这一层；一次只开一层，动作按钮先关抽屉再弹对应层 -->
    <UiDrawer
      v-model:open="drawerOpen"
      :width="440"
      :title="drawerTitle"
      :subtitle="drawerSubtitle"
    >
      <div v-if="activeUser" class="user-detail">
        <div class="user-hero">
          <a-avatar :size="44" class="user-hero__avatar">
            {{ activeUser.nickname?.charAt(0) || activeUser.username?.charAt(0) || 'U' }}
          </a-avatar>
          <div class="user-hero__main">
            <strong class="user-hero__name">{{ activeUser.nickname || activeUser.username || '—' }}</strong>
            <span class="user-hero__account">{{ activeUser.username || '—' }}</span>
          </div>
          <span
            class="user-status"
            :class="activeUser.status === 'enabled' ? 'is-enabled' : 'is-disabled'"
          >
            <i class="user-status__dot" aria-hidden="true"></i>
            {{ statusMeta(activeUser.status).label }}
          </span>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">资料</h4>
          <dl class="detail-list">
            <div class="detail-list__row"><dt>用户名</dt><dd>{{ activeUser.username || '—' }}</dd></div>
            <div class="detail-list__row"><dt>昵称</dt><dd>{{ activeUser.nickname || '—' }}</dd></div>
            <div v-if="platformScope" class="detail-list__row">
              <dt>客户</dt><dd>{{ activeUser.tenantName || '未绑定客户' }}</dd>
            </div>
            <div class="detail-list__row"><dt>邮箱</dt><dd>{{ activeUser.email || '—' }}</dd></div>
            <div class="detail-list__row"><dt>手机号</dt><dd>{{ activeUser.phone || '—' }}</dd></div>
            <div class="detail-list__row">
              <dt>最近登录</dt>
              <dd>{{ activeUser.lastLoginAt ? formatDateTime(activeUser.lastLoginAt) : '从未登录' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>创建时间</dt>
              <dd>{{ activeUser.createdAt ? formatDateTime(activeUser.createdAt) : '—' }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">角色</h4>
          <div v-if="activeUser.roleNames && activeUser.roleNames.length" class="user-roles">
            <a-tag v-for="role in activeUser.roleNames" :key="role" color="blue" size="small">
              {{ role }}
            </a-tag>
          </div>
          <p v-else class="detail-empty">这个账号还没有分配角色。</p>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">安全操作</h4>
          <div class="detail-actions">
            <a-button @click="drawerAction(handleEdit)">
              <EditOutlined /> 编辑
            </a-button>
            <a-button @click="drawerAction(handleAssignRoles)">
              <SettingOutlined /> 角色
            </a-button>
            <a-tooltip :title="isSelf(activeUser) ? '这是你自己的账号，请去个人中心带当前密码修改' : ''">
              <a-button :disabled="isSelf(activeUser)" @click="drawerAction(handleResetPassword)">
                <KeyOutlined /> 重置密码
              </a-button>
            </a-tooltip>
            <a-popconfirm
              v-if="platformScope && !isSelf(activeUser)"
              title="强制该账号下线并作废已登录会话？对方需重新登录。"
              ok-text="强制下线"
              @confirm="drawerAction(handleForceLogout)"
            >
              <a-button danger>
                <LogoutOutlined /> 强制下线
              </a-button>
            </a-popconfirm>
            <a-button danger @click="drawerAction(askToggleStatus)">
              {{ activeUser.status === 'enabled' ? '禁用' : '启用' }}
            </a-button>
          </div>
        </section>
      </div>
    </UiDrawer>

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

    <!-- 启用 / 禁用确认 Sheet（轻量确认）：确认后才调 updateStatus，逻辑与原来直接点按钮完全一致 -->
    <UiSheet
      v-model:open="statusSheetOpen"
      :title="pendingStatusNext === 'disabled' ? '禁用用户' : '启用用户'"
      :width="420"
      :confirm-text="pendingStatusNext === 'disabled' ? '禁用' : '启用'"
      @confirm="confirmToggleStatus"
      @cancel="cancelToggleStatus"
    >
      <p class="sheet-text">
        确认{{ pendingStatusNext === 'disabled' ? '禁用' : '启用' }}「{{ pendingStatusUserName }}」？
      </p>
      <p class="sheet-note">状态保存后会立即重新读取当前这一页列表。</p>
    </UiSheet>

    <!-- 重置密码居中 Sheet：平台超管与租户管理员都拿得到这条口（SEC-01 的成员管理闸），本行是自己的账号时按钮置灰 -->
    <UiSheet
      v-model:open="pwdModalVisible"
      :title="`重置密码：${pwdForm.displayName}`"
      :width="520"
      :loading="pwdSubmitting"
      confirm-text="确认重置"
      @confirm="handlePwdSubmit"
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
        class="pwd-form"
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
    </UiSheet>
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
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import TenantSelect from '../../components/TenantSelect.vue'
import { UiCard, UiDrawer, UiFilterPopover, UiSheet } from '../../components/ui'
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

// 纯展示状态：右侧用户抽屉、禁用 / 启用确认 Sheet、表格淡入重放的 key
const drawerOpen = ref(false)
const activeUser = ref<any | null>(null)
const statusSheetOpen = ref(false)
const pendingStatusUser = ref<any | null>(null)
const listFadeKey = ref(0)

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

// 紧凑用户表：头像+昵称（用户名副行）、客户、角色标签、状态、最近登录；
// 邮箱 / 手机号 / 创建时间等完整字段收进右侧抽屉（都来自后端 UserDTO 的既有字段）
const allColumns = [
  {
    title: '用户',
    key: 'user',
    width: 220,
  },
  {
    title: '客户',
    key: 'tenant',
    width: 160,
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
    title: '最近登录',
    dataIndex: 'lastLoginAt',
    key: 'lastLoginAt',
    width: 170,
    customRender: ({ text }: { text?: string }) => (text ? formatDateTime(text) : '从未登录'),
  },
  {
    title: '操作',
    key: 'actions',
    fixed: 'right' as const,
    width: 120,
  },
]

// SEC-06：租户视角整屏都是同一家，不摆「客户」列
const columns = computed(() => platformScope.value
  ? allColumns
  : allColumns.filter(col => col.key !== 'tenant'))

/** 页头那一句状态摘要（纯展示）：总数 + 当前筛选，读失败不摆成 0 */
const pageSummary = computed(() => {
  const scope = filterStatus.value ? `状态：${statusMeta(filterStatus.value).label}` : '全部状态'
  if (loading.value) return `正在读取账号 · ${scope}`
  if (readFailed.value) return `这一发没读到账号 · ${scope}`
  return `共 ${pagination.total} 个账号 · ${scope}`
})

/** 筛选 Popover 的角标：这一屏只有一个状态筛选项 */
const activeFilterCount = computed(() => (filterStatus.value ? 1 : 0))

const drawerTitle = computed(() => {
  const record = activeUser.value
  if (!record) return '用户详情'
  return record.nickname || record.username || '用户详情'
})

const drawerSubtitle = computed(() => {
  const record = activeUser.value
  if (!record) return ''
  return `用户名：${record.username || '—'}`
})

const pendingStatusNext = computed(() => (pendingStatusUser.value?.status === 'enabled' ? 'disabled' : 'enabled'))

const pendingStatusUserName = computed(() => {
  const record = pendingStatusUser.value
  if (!record) return ''
  return record.nickname || record.username || ''
})

/** 筛选 Popover 的「重置」：只清状态这一格，再按原口径重读列表 */
function resetFilters() {
  filterStatus.value = undefined
  loadUsers()
}

/** 点整行进右侧抽屉；点行内按钮 / 链接（如重置密码）不算点行 */
function userRow(record: any) {
  return {
    class: 'users-row',
    onClick: (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, input, .ant-tag')) return
      openUserDrawer(record)
    }
  }
}

function openUserDrawer(record: any) {
  activeUser.value = record
  drawerOpen.value = true
}

/** 抽屉里的动作：先关抽屉，再走原来那一条处理函数（抽屉一次只开一层） */
function drawerAction(action: (record: any) => void) {
  const record = activeUser.value
  if (!record) return
  drawerOpen.value = false
  action(record)
}

function askToggleStatus(record: any) {
  pendingStatusUser.value = record
  statusSheetOpen.value = true
}

function cancelToggleStatus() {
  statusSheetOpen.value = false
  pendingStatusUser.value = null
}

async function confirmToggleStatus() {
  const record = pendingStatusUser.value
  statusSheetOpen.value = false
  pendingStatusUser.value = null
  if (record) await handleToggleStatus(record)
}

async function loadUsers() {
  loading.value = true
  listFadeKey.value += 1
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

<style scoped lang="less">
.users-panel {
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

/* ── 玻璃工具条：玻璃只在这条工具条与抽屉 / 弹层 / Sheet 上，内容卡仍是纯白 ── */
.users-toolbar {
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

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.users-search {
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-input),
  :deep(.ant-input-group-wrapper),
  :deep(.ant-input-wrapper) {
    border-radius: var(--ui-radius-field);
  }
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  :deep(.ant-select-selector) {
    border-radius: var(--ui-radius-field) !important;
  }
}

/* ── 纯白内容卡：紧凑用户表 ── */
.users-card {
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
}

.users-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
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

.users-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* 每次重读列表淡入重放（换一次 key），状态切换也是在这一下里淡变出来 */
.users-table-wrap {
  min-width: 0;
  animation: users-list-in var(--ui-dur-popover) ease both;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 12px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height-compact);
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
  }

  /* 行 hover：整行可点开右侧抽屉 */
  :deep(.ant-table-tbody > tr.users-row) {
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.users-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

@keyframes users-list-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* 头像 + 昵称（用户名副行） */
.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;

  &__avatar {
    flex: none;
    background: var(--ui-accent-soft);
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  &__names {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__account {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.4;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.user-roles {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;

  :deep(.ant-tag) {
    margin-inline-end: 0;
    border-radius: var(--ui-radius-sm);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }
}

/* 状态：圆点 + 文字（不只靠颜色区分），切换时淡变 */
.user-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  white-space: nowrap;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
  transition:
    color var(--ui-dur-fast) ease,
    background var(--ui-dur-fast) ease;

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  &.is-enabled {
    color: var(--ui-green-text);
  }

  &.is-disabled {
    color: var(--ui-danger-text);
  }
}

/* ── 右侧抽屉里的内容 ── */
.user-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.user-hero {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__avatar {
    flex: none;
    background: var(--ui-accent-soft);
    color: var(--ui-accent-text);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__name {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__account {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.detail-section__title {
  margin: 0 0 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.detail-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__row {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 8px 12px;

    &:not(:last-child) {
      border-bottom: 1px solid var(--ui-hairline);
    }

    dt {
      flex: none;
      width: 76px;
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
    }

    dd {
      flex: 1;
      min-width: 0;
      margin: 0;
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      line-height: var(--ui-font-body-line);
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }
  }
}

.detail-empty {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* ── Sheet 里的两句话 ── */
.sheet-text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

.sheet-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.pwd-form {
  margin-top: 4px;
}

@media (prefers-reduced-motion: reduce) {
  .users-table-wrap {
    animation: none;
  }

  .users-toolbar :deep(.ant-btn),
  .users-table-wrap :deep(.ant-table-tbody > tr.users-row),
  .user-status {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .users-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
