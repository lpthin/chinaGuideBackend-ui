<template>
  <div class="admin-page platform-accounts-page platform-accounts-panel">
    <PageTitle />
    <!-- 口径说明不摆在首屏（SPEC-UI-11 R-9）：首访由机器人说一句，全文在页头问号里，正文只在 copy/robot.ts 一份 -->

    <!-- 玻璃工具条：搜索 + 状态筛选 + 右上唯一蓝色主按钮「新增平台账号」。
         玻璃只在这条工具条与弹层 / 抽屉上，下面的账号卡仍是纯白。 -->
    <div class="accounts-toolbar">
      <div class="accounts-toolbar__row">
        <a-input-search
          v-model:value="searchKeyword"
          class="accounts-search"
          placeholder="搜索用户名/昵称"
          @search="loadAccounts"
        />
        <a-select
          v-model:value="filterStatus"
          class="accounts-status"
          placeholder="状态筛选"
          allowClear
          @change="loadAccounts"
        >
          <a-select-option value="enabled">启用</a-select-option>
          <a-select-option value="disabled">停用</a-select-option>
        </a-select>
        <span class="accounts-toolbar__spacer"></span>
        <a-space>
          <a-button type="primary" class="accounts-create-btn" @click="handleAdd">
            <template #icon><PlusOutlined /></template>
            新增平台账号
          </a-button>
        </a-space>
      </div>
    </div>

    <!-- 纯白账号卡：与用户管理同一套紧凑表格（头像+昵称 / 平台角色 / 状态 / 最近登录），
         点任意一行在右侧抽屉里看账号详情与权限摘要 -->
    <UiCard class="accounts-card" padding="none">
      <template #header>
        <div class="accounts-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">账号列表</h3>
            <p class="panel-sub">点击任意一行打开右侧抽屉，查看账号详情与权限摘要。</p>
          </div>
          <span class="accounts-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <div class="accounts-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="accounts"
          :pagination="pagination"
          :loading="loading"
          row-key="id"
          :custom-row="accountRow"
          @change="handleTableChange"
        >
          <!-- 空态那一句只认后端（M-P70）：后端把「真的没有」与成因一起算好带回来 -->
          <template #emptyText>
            <empty-list-hint
              :loading="loading"
              :read-failed="readFailed"
              :retry="loadAccounts"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              can-create
              create-label="新增平台账号"
              @create="handleAdd"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <!-- 头像 + 昵称（用户名副行）：与用户管理同一套账号格 -->
            <template v-if="column.key === 'account'">
              <div class="account-cell">
                <a-avatar :size="32" class="account-avatar">{{ accountInitial(record) }}</a-avatar>
                <div class="account-cell__names">
                  <span class="account-cell__nickname">{{ record.nickname || record.username || '-' }}</span>
                  <span class="account-cell__username">{{ record.username || '-' }}</span>
                </div>
              </div>
            </template>
            <!-- 平台账号没有客户归属：这一格恒念「平台」，不拿裸号自己猜（FR-P4-1） -->
            <template v-else-if="column.key === 'tenant'">
              <a-tag color="purple">平台</a-tag>
            </template>
            <template v-else-if="column.key === 'roles'">
              <a-space size="small" wrap>
                <a-tag v-for="role in record.roleNames" :key="role" color="blue" size="small">
                  {{ role }}
                </a-tag>
              </a-space>
            </template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="statusMeta(record.status).color">
                {{ statusMeta(record.status).label }}
              </a-tag>
            </template>
            <template v-else-if="column.key === 'actions'">
              <!-- 行点击是开抽屉，操作列里的点击不往上冒 -->
              <span class="account-actions" @click.stop>
                <a-space>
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
                    v-if="!isSelf(record)"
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
                    :disabled="isBootstrapAdmin(record) || isSelf(record)"
                    @click="requestToggleStatus(record)"
                  >
                    {{ record.status === 'enabled' ? '停用' : '启用' }}
                  </a-button>
                </a-space>
              </span>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 账号详情 / 权限摘要：右侧 440px 玻璃抽屉（Spec v1.1 列表行统一交互） -->
    <UiDrawer
      v-model:open="detailOpen"
      :title="detailTitle"
      :subtitle="detailSubtitle"
      :width="440"
    >
      <div v-if="activeAccount" class="account-detail">
        <div class="detail-hero">
          <div class="detail-hero__main">
            <a-avatar :size="40" class="account-avatar">{{ accountInitial(activeAccount) }}</a-avatar>
            <div class="detail-hero__names">
              <strong class="detail-hero__name">{{ activeAccount.nickname || activeAccount.username || '-' }}</strong>
              <span class="detail-hero__sub">{{ activeAccount.username || '-' }}</span>
            </div>
          </div>
          <div class="detail-hero__tags">
            <a-tag :color="statusMeta(activeAccount.status).color">
              {{ statusMeta(activeAccount.status).label }}
            </a-tag>
            <a-tag color="purple">平台</a-tag>
          </div>
        </div>

        <section class="detail-section">
          <h4 class="detail-section__title">账号详情</h4>
          <dl class="detail-list">
            <div class="detail-list__row">
              <dt>账号编号</dt>
              <dd>{{ activeAccount.id ?? '—' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>用户名</dt>
              <dd>{{ activeAccount.username || '—' }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>昵称</dt>
              <dd>{{ activeAccount.nickname || '—' }}</dd>
            </div>
            <!-- 平台账号没有客户归属：这一格恒念「平台」，不拿裸号自己猜（FR-P4-1） -->
            <div class="detail-list__row">
              <dt>归属</dt>
              <dd>平台</dd>
            </div>
            <div class="detail-list__row">
              <dt>状态</dt>
              <dd>{{ statusMeta(activeAccount.status).label }}</dd>
            </div>
            <div class="detail-list__row">
              <dt>最近登录</dt>
              <dd>{{ activeAccount.lastLoginAt ? formatDateTime(activeAccount.lastLoginAt) : '从未登录' }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4 class="detail-section__title">权限摘要</h4>
          <div class="perm-block">
            <div class="perm-block__roles">
              <a-tag v-for="role in activeAccount.roleNames" :key="role" color="blue" size="small">
                {{ role }}
              </a-tag>
              <span v-if="!activeAccount.roleNames || !activeAccount.roleNames.length" class="detail-empty">—</span>
            </div>
            <!-- 角色口径与新增表单那一句同源 -->
            <p class="perm-block__note">第一版平台角色仅此一种；运营/客服两个码已预留，暂不开口</p>
            <!-- 引导账号 admin（id=1）是平台唯一的保底入口，按钮置灰的原因就写在这里 -->
            <p v-if="isBootstrapAdmin(activeAccount)" class="detail-caption">
              引导账号 admin（id=1）是平台唯一的保底入口，不能停用。
            </p>
            <p v-else-if="isSelf(activeAccount)" class="detail-caption">
              这是你自己的账号，请去个人中心带当前密码修改。
            </p>
          </div>
        </section>
      </div>
      <UiEmpty v-else size="sm" title="还没有选中账号" description="在列表里点一行查看账号详情与权限摘要" />

      <template #footer>
        <template v-if="activeAccount">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-tooltip :title="isSelf(activeAccount) ? '这是你自己的账号，请去个人中心带当前密码修改' : ''">
            <a-button :disabled="isSelf(activeAccount)" @click="handleResetPassword(activeAccount)">
              重置密码
            </a-button>
          </a-tooltip>
          <a-popconfirm
            v-if="!isSelf(activeAccount)"
            title="强制该账号下线并作废已登录会话？对方需重新登录。"
            ok-text="强制下线"
            @confirm="handleForceLogout(activeAccount)"
          >
            <a-button danger>强制下线</a-button>
          </a-popconfirm>
          <a-button
            :danger="activeAccount.status === 'enabled'"
            :disabled="isBootstrapAdmin(activeAccount) || isSelf(activeAccount)"
            @click="requestToggleStatus(activeAccount)"
          >
            {{ activeAccount.status === 'enabled' ? '停用' : '启用' }}
          </a-button>
        </template>
      </template>
    </UiDrawer>

    <!-- 创建平台账号：居中玻璃 Sheet（简短设置），不问客户归属（身份就是平台），角色固定 SUPER_ADMIN -->
    <UiSheet
      v-model:open="modalVisible"
      title="新增平台账号"
      :width="520"
      confirm-text="新增平台账号"
      @confirm="handleCreate"
      @cancel="handleModalCancel"
    >
      <a-form ref="formRef" :model="formState" :rules="rules" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="用户名" name="username">
              <a-input v-model:value="formState.username" placeholder="登录名全站唯一，不分客户" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="昵称" name="nickname">
              <a-input v-model:value="formState.nickname" placeholder="请输入昵称" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="初始密码" name="password" :extra="PASSWORD_RULE_HINT">
          <a-input-password
            v-model:value="formState.password"
            placeholder="8-32 位，含字母和数字"
            autocomplete="new-password"
          />
        </a-form-item>
        <a-form-item label="角色">
          <a-tag color="blue">超级管理员</a-tag>
          <span class="role-note">第一版平台角色仅此一种；运营/客服两个码已预留，暂不开口</span>
        </a-form-item>
      </a-form>
    </UiSheet>

    <!-- 重置密码 Sheet：与用户管理那条同一套纪律（不给自己用、不看当前密码） -->
    <UiSheet
      v-model:open="pwdModalVisible"
      :title="`重置密码：${pwdForm.displayName}`"
      :width="520"
      :loading="pwdSubmitting"
      confirm-text="确认重置"
      @confirm="handlePwdSubmit"
      @cancel="handlePwdCancel"
    >
      <a-form
        ref="pwdFormRef"
        :model="pwdForm"
        :rules="pwdRules"
        layout="vertical"
      >
        <!-- 表单级警示条：跟着这一张表单走，不是首屏口径说明 -->
        <a-alert type="warning" show-icon class="pwd-alert">
          <template #message>这一步不看对方的当前密码，重置完请当面把新密码交给本人。</template>
          <template #description>
            重置后对方已登录的会话会立即失效，需要用新密码重新登录。
          </template>
        </a-alert>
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

    <!-- 停用确认：居中玻璃 Sheet；启用不拦一道 -->
    <UiSheet
      v-model:open="statusSheetOpen"
      title="停用平台账号"
      :width="420"
      confirm-text="停用"
      @confirm="confirmToggleStatus"
    >
      <p v-if="statusTarget" class="confirm-text">
        停用「{{ statusTarget.nickname || statusTarget.username }}」后，这个账号将无法再登录平台后台；需要时可以在同一处重新启用。
      </p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import { PlusOutlined, KeyOutlined, LogoutOutlined } from '@ant-design/icons-vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { adminApi } from '../../api/workspace'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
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
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiSheet, UiEmpty } from '../../components/ui'

const authStore = useAuthStore()
// 页首常驻说明已搬进机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号
const robot = useRobotNotices()

const loading = ref(false)
const searchKeyword = ref('')
const filterStatus = ref<string | undefined>()
const modalVisible = ref(false)
const formRef = ref()

const accounts = ref<any[]>([])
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
  username: '',
  nickname: '',
  password: '',
})

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    // 上限对齐 admin_user.username VARCHAR(64)：租户引导账号「客户代码_admin」可超过 20 位
    { min: 3, max: 64, message: '用户名长度为 3-64 个字符', trigger: 'blur' },
  ],
  nickname: [
    { max: 50, message: '昵称长度不能超过 50 个字符', trigger: 'blur' },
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
  disabled: { label: '停用', color: 'red' },
}

function statusMeta(status?: string) {
  const meta = status ? USER_STATUS[status] : undefined
  return meta || { label: status || '-', color: 'default' }
}

// 列按 Spec v1.1 平台账号那一屏收：头像+昵称、归属、平台角色、状态、最近登录；
// 账号详情与权限摘要进右侧抽屉，操作列留在表里，点击不触发行抽屉
const columns = [
  { title: '账号', key: 'account', width: 220 },
  // 平台账号恒无客户归属：这一格不是数据列，是身份标注（FR-P4-1）
  { title: '归属', key: 'tenant', width: 88 },
  { title: '平台角色', key: 'roles', width: 180 },
  { title: '状态', key: 'status', width: 90 },
  { title: '最近登录', dataIndex: 'lastLoginAt', key: 'lastLoginAt', width: 170,
    customRender: ({ text }: { text: string }) => (text ? formatDateTime(text) : '从未登录') },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 300 },
]

async function loadAccounts() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result = await adminApi.platformAccounts.list({
      page: pagination.current,
      size: pagination.pageSize,
      keyword: searchKeyword.value || undefined,
      status: filterStatus.value,
    })
    accounts.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = (result as any)?.emptyLine || ''
    emptyReason.value = asEmptyReason((result as any)?.emptyReason)
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current)) {
      pagination.current = 1
      await loadAccounts()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

function handleTableChange(pag: any) {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  loadAccounts()
}

function handleAdd() {
  formState.username = ''
  formState.nickname = ''
  formState.password = ''
  modalVisible.value = true
}

async function handleCreate() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  try {
    await adminApi.platformAccounts.create({
      username: formState.username,
      nickname: formState.nickname,
      password: formState.password,
    })
    message.success('平台账号创建成功，交付后请引导对方改密')
    modalVisible.value = false
    loadAccounts()
  } catch (error) {
    message.error(`创建失败：${describeHttpError(error)}`)
  }
}

function handleModalCancel() {
  formRef.value?.resetFields()
  modalVisible.value = false
}

// 引导账号 admin（id=1）是平台唯一的保底入口，按钮直接置灰；自己的账号同理
function isBootstrapAdmin(record: any) {
  return record?.id === 1
}

function isSelf(record: any) {
  return record?.id != null && record.id === authStore.user?.id
}

async function handleToggleStatus(record: any) {
  try {
    const newStatus = record.status === 'enabled' ? 'disabled' : 'enabled'
    await adminApi.platformAccounts.updateStatus(record.id, newStatus)
    message.success(`已${newStatus === 'enabled' ? '启用' : '停用'}平台账号`)
    loadAccounts()
  } catch (error) {
    message.error(`操作失败：${describeHttpError(error)}`)
  }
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
    await adminApi.platformAccounts.resetPassword(pwdForm.id, pwdForm.newPassword)
    message.success(`已重置「${pwdForm.displayName}」的密码，旧会话已失效，请当面把新密码交给本人`)
    pwdModalVisible.value = false
  } catch (error) {
    message.error(`重置密码失败：${describeHttpError(error)}`)
  } finally {
    pwdSubmitting.value = false
  }
}

// ── 以下纯展示：行点击开抽屉、停用前确认 Sheet、头像首字 ──

const detailOpen = ref(false)
const activeAccountId = ref<number | null>(null)
// 抽屉里的账号从列表里按 id 反查：状态切换后列表一刷新，抽屉里那一格跟着变
const activeAccount = computed(
  () => accounts.value.find((item: any) => item.id === activeAccountId.value) || null
)
const detailTitle = computed(() => {
  const account = activeAccount.value
  return account ? account.nickname || account.username || '账号详情' : '账号详情'
})
const detailSubtitle = computed(() => activeAccount.value?.username || '')

function accountInitial(record: any) {
  return record?.nickname?.charAt(0) || record?.username?.charAt(0) || 'U'
}

/** 点整行进右侧抽屉；表里那几格只读，不带跳转 */
function accountRow(record: any) {
  return {
    class: 'platform-account-row',
    onClick: () => {
      activeAccountId.value = record.id
      detailOpen.value = true
    },
  }
}

// 停用先在居中玻璃 Sheet 里确认一次；启用不拦一道
const statusSheetOpen = ref(false)
const statusTarget = ref<any | null>(null)

function requestToggleStatus(record: any) {
  if (record?.status === 'enabled') {
    statusTarget.value = record
    statusSheetOpen.value = true
    return
  }
  handleToggleStatus(record)
}

async function confirmToggleStatus() {
  const target = statusTarget.value
  statusSheetOpen.value = false
  if (target) await handleToggleStatus(target)
}

onMounted(() => {
  const card = ROBOT_PAGE_CARDS['platform.accounts.intro']
  robot.announce(
    { key: 'platform.accounts.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadAccounts()
})
</script>

<style scoped lang="less">
.platform-accounts-page {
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

/* ── 玻璃工具条：玻璃只在这条工具条与弹层 / 抽屉上，内容卡仍是纯白 ── */
.accounts-toolbar {
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.accounts-toolbar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.accounts-toolbar__spacer {
  flex: 1 1 auto;
  min-width: 0;
}

.accounts-search {
  width: min(240px, 100%);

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

  :deep(.ant-input-group-addon) {
    background: transparent;
  }
}

.accounts-status {
  width: 132px;

  :deep(.ant-select-selector) {
    height: var(--ui-control-height-md) !important;
    font-size: var(--ui-font-caption);
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-btn) !important;
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-select-selection-item),
  :deep(.ant-select-selection-placeholder) {
    line-height: var(--ui-control-height-md) !important;
  }
}

.accounts-create-btn.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
  transition: transform var(--ui-dur-press) var(--ui-ease-press);

  &:active {
    transform: scale(0.97);
  }
}

/* ── 纯白内容卡：账号表（不透明、不做毛玻璃） ── */
.accounts-card {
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

.accounts-card__head {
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

.accounts-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.accounts-table-wrap {
  min-width: 0;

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
    height: var(--ui-row-height);
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
  }

  /* 行 hover：整行可点开右侧抽屉 */
  :deep(.ant-table-tbody > tr.platform-account-row) {
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr.platform-account-row:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

/* 头像 + 昵称（用户名副行）：与用户管理同一套账号格 */
.account-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.account-avatar.ant-avatar {
  flex: none;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-body);
  font-weight: 600;
  background: var(--ui-accent-soft);
}

.account-cell__names {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.account-cell__nickname {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-cell__username {
  overflow: hidden;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.account-actions {
  display: inline-flex;
  align-items: center;
}

/* ── 右侧抽屉里的内容（内容由本页模板渲染，作用域样式照常命中） ── */
.account-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-hero__main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.detail-hero__names {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.detail-hero__name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-hero__sub {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

.detail-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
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
}

.detail-list__row {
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

.perm-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.perm-block__roles {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-height: 20px;
}

.perm-block__note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.detail-caption {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: var(--ui-font-caption-line);
  word-break: break-word;
}

.detail-empty {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 新增 / 重置密码 Sheet 里的表单 */
.role-note {
  margin-left: 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.pwd-alert {
  margin-bottom: 14px;
}

.confirm-text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

@media (max-width: 640px) {
  .accounts-search,
  .accounts-status {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .accounts-table-wrap :deep(.ant-table-tbody > tr.platform-account-row),
  .accounts-create-btn.ant-btn {
    transition: none;
  }

  .accounts-create-btn.ant-btn:active {
    transform: none;
  }
}
</style>
