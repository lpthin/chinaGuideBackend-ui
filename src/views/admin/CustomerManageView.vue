<template>
  <div class="customer-manage-page">
    <PageTitle />
    <a-spin :spinning="loading">
      <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>
      <!-- 客户统计卡片 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-primary-soft); color: var(--admin-primary)">
                <TeamOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(paginationConfig.total) }}</div>
                <div class="stat-title">客户总数</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-success-bg); color: var(--admin-success-text)">
                <CheckCircleOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(customerStats.active) }}</div>
                <div class="stat-title">本页活跃</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-burn-text)">
                <UserOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(customerStats.newThisMonth) }}</div>
                <div class="stat-title">本页本月新增</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-ai-bg); color: var(--admin-ai-text)">
                <ExclamationCircleOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(customerStats.inactive) }}</div>
                <div class="stat-title">本页未激活</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <!-- 筛选区域 -->
      <a-card :bordered="false" style="margin-bottom: 16px">
        <!-- 裸 a-space 换成 FilterBar；本页无操作按钮，靠右动作组留空 -->
        <filter-bar>
          <a-input-search
            v-model:value="queryParams.keyword"
            placeholder="搜索公司名称/联系人/手机号"
            style="width: 280px"
            enter-button
            @search="loadCustomerList"
          />
          <a-select
            v-model:value="queryParams.status"
            style="width: 120px"
            placeholder="状态"
            allowClear
            @change="loadCustomerList"
          >
            <a-select-option value="active">活跃</a-select-option>
            <a-select-option value="inactive">未激活</a-select-option>
            <a-select-option value="disabled">已禁用</a-select-option>
          </a-select>
          <!-- 这一页的表单一直有「新建」那一路，但界面上没有入口：按钮摆在这里，空态那一句也指回来 -->
          <template #actions>
            <a-button v-if="authStore.isSuperAdmin || requestedTenantId !== null" type="primary" @click="openCreate">新建客户</a-button>
          </template>
        </filter-bar>
      </a-card>

      <!-- 客户列表 -->
      <a-card title="客户列表" :bordered="false">
        <DataTable
          :columns="columns"
          :data-source="customerListData"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'companyName'">
              <a @click="showCustomerDetail(record)">{{ record.companyName }}</a>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusName(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'registeredAt'">
              {{ formatDate(record.registeredAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="showCustomerDetail(record)">
                  详情
                </a-button>
                <a-button type="link" size="small" @click="editCustomer(record)">
                  编辑
                </a-button>
                <a-button
                  type="link"
                  size="small"
                  @click="toggleStatus(record)"
                >
                  {{ record.status === 'active' ? '禁用' : '启用' }}
                </a-button>
              </a-space>
            </template>
          </template>
          <template #emptyText>
            <!-- 这一屏的空原本是 antd 的默认「暂无数据」：「这一档真的没有」「这一页翻过了头」
                 「选中的那一家读不到」「这一发读失败」四种念法长成一个样（M-P89）。
                 这一页有「新建客户」这个动作，所以「真的没有」那一档下面会摆一颗新建按钮。 -->
            <empty-list-hint
              :loading="tableLoading"
              :not-sent="notSentLine"
              :read-failed="readFailed"
              :retry="loadCustomerList"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              can-create
              create-label="新建客户"
              @create="openCreate"
            />
          </template>
        </DataTable>
      </a-card>
    </a-spin>

    <!-- 客户详情弹窗 -->
    <a-modal
      v-model:open="detailModalVisible"
      title="客户详情"
      width="640px"
      :footer="null"
    >
      <a-descriptions :column="2" bordered v-if="currentCustomer">
        <a-descriptions-item label="公司名称" :span="2">{{ currentCustomer.companyName }}</a-descriptions-item>
        <a-descriptions-item label="联系人">{{ currentCustomer.contactPerson }}</a-descriptions-item>
        <a-descriptions-item label="联系电话">{{ currentCustomer.phone }}</a-descriptions-item>
        <a-descriptions-item label="邮箱">{{ currentCustomer.email || '-' }}</a-descriptions-item>
        <a-descriptions-item label="客户等级">
          <a-tag :color="getLevelColor(currentCustomer.level)">
            {{ getLevelName(currentCustomer.level) }}
          </a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="状态">
          <a-tag :color="getStatusColor(currentCustomer.status)">
            {{ getStatusName(currentCustomer.status) }}
          </a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="注册时间">{{ formatDateTime(currentCustomer.registeredAt) }}</a-descriptions-item>
        <a-descriptions-item label="最后登录">{{ formatDateTime(currentCustomer.lastLoginAt) }}</a-descriptions-item>
        <a-descriptions-item label="备注" :span="2">{{ currentCustomer.remark || '-' }}</a-descriptions-item>
      </a-descriptions>
    </a-modal>

    <!-- 编辑客户弹窗 -->
    <a-modal
      v-model:open="editModalVisible"
      :title="editingCustomer ? '编辑客户' : '新建客户'"
      width="520px"
      @ok="handleConfirmEdit"
    >
      <a-form ref="editFormRef" :model="editForm" :rules="editFormRules" layout="vertical">
        <!-- 平台视角下没有「当前客户」，这一格决定这条客户记录记在哪一家名下 -->
        <a-form-item v-if="authStore.isSuperAdmin && requestedTenantId === null" label="归属客户" required>
          <a-select v-model:value="editForm.tenantId" placeholder="这条客户记录记在哪一家名下" :options="tenantOptions" />
        </a-form-item>
        <a-form-item label="公司名称" required>
          <a-input v-model:value="editForm.companyName" placeholder="请输入公司名称" />
        </a-form-item>
        <a-form-item label="联系人" required>
          <a-input v-model:value="editForm.contactPerson" placeholder="请输入联系人姓名" />
        </a-form-item>
        <a-form-item label="联系电话" required>
          <a-input v-model:value="editForm.phone" placeholder="请输入手机号" />
        </a-form-item>
        <a-form-item label="邮箱">
          <a-input v-model:value="editForm.email" placeholder="请输入邮箱" />
        </a-form-item>
        <a-form-item label="客户等级">
          <a-select v-model:value="editForm.level" placeholder="选择客户等级">
            <a-select-option value="normal">普通客户</a-select-option>
            <a-select-option value="silver">银牌客户</a-select-option>
            <a-select-option value="gold">金牌客户</a-select-option>
            <a-select-option value="platinum">铂金客户</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model:value="editForm.remark" placeholder="可选填写备注信息" :rows="3" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  TeamOutlined,
  UserOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons-vue'
import { customerApi } from '../../api/billing'
import { tenantApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  asEmptyReason,
  shouldJumpBackToFirstPage,
  JUMP_BACK_NOTICE,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()

// 改前是 `selectedTenantId || tenantId`：超管没选客户时，`tenantId` 回的是账号名下那一家（编号 1），
// 屏上四张卡全 0、空态念「这一档查过了，一条都没有」——看不出自己查错了人。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    // 平台视角（超管未选客户）看全量，不存在「先选一家才能读」这道前置条件
    return authStore.isSuperAdmin
      ? '平台视角：下面列出所有客户名下的客户记录。要只看某一家，在右上角切客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  const code = authStore.selectedTenantCode
  const who = authStore.isSuperAdmin
    ? `当前看的是${code ? `客户「${code}」` : '选中的那一家客户'}（编号 #${id}）`
    : `当前看的是你所在客户（编号 #${id}）`
  return `${who}的客户。`
})

const loading = ref(false)
const tableLoading = ref(false)
const detailModalVisible = ref(false)
const editModalVisible = ref(false)
const currentCustomer = ref<any>(null)
const editingCustomer = ref<any>(null)

const customerStats = reactive({
  active: 0,
  inactive: 0,
  newThisMonth: 0,
})

/** 这一页为什么是空的（M-P89）：读失败 / 后端答的成因两句，各占一格 */
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const notSentLine = ref('')

const queryParams = reactive({
  keyword: '',
  status: undefined as string | undefined,
})

const paginationConfig = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (page: number, pageSize: number) => {
    paginationConfig.current = page
    paginationConfig.pageSize = pageSize
    loadCustomerList()
  },
})

const columns = [
  { title: '公司名称', key: 'companyName', width: 200 },
  { title: '联系人', dataIndex: 'contactPerson', key: 'contactPerson', width: 120 },
  { title: '联系电话', dataIndex: 'phone', key: 'phone', width: 140 },
  { title: '邮箱', dataIndex: 'email', key: 'email', width: 180 },
  { title: '客户等级', key: 'level', width: 100 },
  { title: '状态', key: 'status', width: 100 },
  { title: '注册时间', key: 'registeredAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 180 },
]

const customerListData = ref<any[]>([])

function updateStats() {
  // 三张卡说的是「这一页」的分布（后端口径里没有按状态的汇总读数），标题就写「本页…」；
  // 「客户总数」那张走 paginationConfig.total（后端同一个查询带回来的总条数），不再数这一页的行数
  customerStats.active = customerListData.value.filter(c => c.status === 'active').length
  customerStats.inactive = customerListData.value.filter(c => c.status === 'inactive').length
  customerStats.newThisMonth = customerListData.value.filter(c => {
    const regDate = new Date(c.registeredAt)
    const now = new Date()
    return regDate.getMonth() === now.getMonth() && regDate.getFullYear() === now.getFullYear()
  }).length
}

/** 读失败与「这一家读不到」都不许念成 0：0 是一个查过之后的结论 */
function statText(count: number): string | number {
  if (requestedTenantId.value === null) return '—'
  if (readFailed.value) return '没取到'
  if (emptyReason.value === 'NOT_VISIBLE') return '读不到'
  return count
}

const editForm = reactive({
  tenantId: null as number | null,
  companyName: '',
  contactPerson: '',
  phone: '',
  email: '',
  level: 'normal',
  remark: '',
})

const editFormRef = ref()

/** 与客户开通共用同一把尺：名称 ≤100、邮箱形状、电话 6~20 位；字段下出红字 */
const editFormRules = {
  companyName: [
    { required: true, message: '请输入公司名称' },
    { max: 100, message: '公司名称最多 100 个字符' },
  ],
  contactPerson: [{ required: true, message: '请输入联系人' }],
  phone: [
    { required: true, message: '请输入联系电话' },
    { pattern: /^[0-9+()\-\s]{6,20}$/, message: '电话请填 6~20 位号码，可带 +、括号、连字符与空格' },
  ],
  email: [{ type: 'email', message: '邮箱格式不对，请填形如 name@example.com 的邮箱' }],
}

/** 平台视角新建时用来挑「这一条记在谁名下」；客户视角这个下拉不出现（归属就是自己那一家） */
const tenants = ref<Array<{ id: number; name: string; code?: string }>>([])
const tenantOptions = computed(() =>
  tenants.value.map(t => ({ label: t.code ? `${t.name}（${t.code}）` : t.name, value: t.id }))
)

async function loadTenants() {
  try {
    tenants.value = ((await tenantApi.list()) as any) ?? []
  } catch (error) {
    // 客户名字段读不到就不摆下拉，别让人挑一个空名单
    logError('admin/customer-manage-view', 'Failed to load tenants:', error)
    tenants.value = []
  }
}

function getStatusName(status: string): string {
  const map: Record<string, string> = {
    active: '活跃',
    inactive: '未激活',
    disabled: '已禁用',
  }
  return map[status] || status
}

function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    active: 'green',
    inactive: 'orange',
    disabled: 'red',
  }
  return map[status] || 'default'
}

function getLevelName(level: string): string {
  const map: Record<string, string> = {
    normal: '普通',
    silver: '银牌',
    gold: '金牌',
    platinum: '铂金',
  }
  return map[level] || level
}

function getLevelColor(level: string): string {
  const map: Record<string, string> = {
    normal: 'default',
    silver: 'cyan',
    gold: 'orange',
    platinum: 'purple',
  }
  return map[level] || 'default'
}

async function loadCustomerList() {
  const tenantId = requestedTenantId.value
  if (tenantId === null && !authStore.isSuperAdmin) {
    customerListData.value = []
    paginationConfig.total = 0
    updateStats()
    readFailed.value = ''
    emptyLine.value = ''
    emptyReason.value = null
    notSentLine.value = '登录信息里没有客户编号，这一发没发出去，所以这里的客户一条都不是。'
    return
  }
  notSentLine.value = ''
  tableLoading.value = true
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const params: any = {
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    // 超管平台视角不传 tenantId，后端按全量读；选中客户后照旧只看那一家
    if (tenantId !== null) params.tenantId = tenantId
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (queryParams.status) params.status = queryParams.status

    const res = await customerApi.list(params)
    customerListData.value = res.records || []
    paginationConfig.total = res.total || 0
    emptyLine.value = res.emptyLine || ''
    emptyReason.value = asEmptyReason(res.emptyReason)
    updateStats()
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadCustomerList()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    // 读失败不是「一个客户都没有」：旧行清掉，让这一格念出失败那一句
    logError('admin/customer-manage-view', 'Failed to load customers:', error)
    customerListData.value = []
    paginationConfig.total = 0
    updateStats()
    readFailed.value = describeHttpError(error)
  } finally {
    tableLoading.value = false
  }
}

/** 「新建客户」：表单一直有这一路，M-P89 起界面上有入口（筛选栏右侧 + 空态那一句下面） */
function openCreate() {
  editingCustomer.value = null
  editForm.tenantId = null
  editForm.companyName = ''
  editForm.contactPerson = ''
  editForm.phone = ''
  editForm.email = ''
  editForm.level = 'normal'
  editForm.remark = ''
  editModalVisible.value = true
}

watch(
  () => authStore.selectedTenantId,
  () => {
    loadCustomerList()
  }
)

function showCustomerDetail(customer: any) {
  currentCustomer.value = customer
  detailModalVisible.value = true
}

function editCustomer(customer: any) {
  editingCustomer.value = customer
  editForm.tenantId = customer.tenantId ?? null
  editForm.companyName = customer.companyName
  editForm.contactPerson = customer.contactPerson
  editForm.phone = customer.phone
  editForm.email = customer.email || ''
  editForm.level = customer.level
  editForm.remark = customer.remark || ''
  editModalVisible.value = true
}

async function toggleStatus(customer: any) {
  const newStatus = customer.status === 'active' ? 'disabled' : 'active'
  const action = newStatus === 'active' ? '启用' : '禁用'
  Modal.confirm({
    title: `确认${action}`,
    content: `确定要${action}客户 ${customer.companyName} 吗？`,
    onOk: async () => {
      try {
        await customerApi.toggleStatus(customer.id, newStatus)
        // 状态是筛选条件之一（也可能把这一行筛走），改完重新读一遍，别只改这一格
        await loadCustomerList()
        message.success(`${action}成功`)
      } catch (error) {
        logError('admin/customer-manage-view', `Failed to ${action} customer:`, error)
        message.error(`${action}失败`)
      }
    },
  })
}

async function handleConfirmEdit() {
  // 逐栏校验（与客户开通同一口径）：空栏与格式错误都在字段下出红字，不再一栏一条 toast
  try {
    await editFormRef.value?.validate()
  } catch (e: any) {
    const first = e?.errorFields?.[0]?.errors?.[0]
    if (first) message.warning(first)
    return
  }

  // 平台视角没有当前客户，归属由弹窗里那一格决定；选中客户后仍以选中的那一家为准
  const tenantId = requestedTenantId.value ?? editForm.tenantId
  if (tenantId === null) {
    message.warning('这条客户记录要记在谁名下？先选归属客户')
    return
  }

  try {
    if (editingCustomer.value) {
      await customerApi.update(editingCustomer.value.id, {
        tenantId,
        companyName: editForm.companyName,
        contactPerson: editForm.contactPerson,
        phone: editForm.phone,
        email: editForm.email,
        level: editForm.level,
        remark: editForm.remark,
      })
      message.success('编辑成功')
    } else {
      await customerApi.create({
        tenantId,
        companyName: editForm.companyName,
        contactPerson: editForm.contactPerson,
        phone: editForm.phone,
        email: editForm.email,
        level: editForm.level,
        remark: editForm.remark,
      })
      message.success('新建成功')
    }

    editModalVisible.value = false
    loadCustomerList()
  } catch (error) {
    logError('admin/customer-manage-view', 'Failed to save customer:', error)
    message.error('保存失败')
  }
}

onMounted(() => {
  loadTenants()
  loadCustomerList()
})
</script>

<style scoped lang="less">
.customer-manage-page {
  width: 100%;
}

.scope-alert {
  margin-bottom: 12px;
}

/* 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 12px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.stat-card {
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stat-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  color: #fff;
}

.stat-info {
  flex: 1;
}

.stat-value {
  font-size: var(--admin-font-size-display);
  font-weight: 600;
  color: var(--admin-text-primary);
  line-height: 1.2;
}

.stat-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-muted);
  margin-top: 4px;
}
</style>
