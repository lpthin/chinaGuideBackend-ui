<template>
  <div class="customer-manage-page">
    <PageTitle :summary="pageSummary" />
    <a-spin :spinning="loading && !tableLoading">
      <!-- 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
      <div class="scope-line">
        <span class="scope-dot"></span>
        <p class="scope-hint">{{ scopeNotice }}</p>
      </div>

      <!-- 四张纯白指标卡 -->
      <div class="kpi-grid">
        <UiCard radius="tile" padding="sm" class="stat-card">
          <div class="stat-content">
            <span class="stat-icon stat-icon--blue" aria-hidden="true"><TeamOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ statText(paginationConfig.total) }}</div>
              <div class="stat-title">客户总数</div>
            </div>
          </div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-card">
          <div class="stat-content">
            <span class="stat-icon stat-icon--green" aria-hidden="true"><CheckCircleOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ statText(customerStats.active) }}</div>
              <div class="stat-title">本页活跃</div>
            </div>
          </div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-card">
          <div class="stat-content">
            <span class="stat-icon stat-icon--indigo" aria-hidden="true"><UserOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ statText(customerStats.newThisMonth) }}</div>
              <div class="stat-title">本页本月新增</div>
            </div>
          </div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-card">
          <div class="stat-content">
            <span class="stat-icon stat-icon--orange" aria-hidden="true"><ExclamationCircleOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ statText(customerStats.inactive) }}</div>
              <div class="stat-title">本页未激活</div>
            </div>
          </div>
        </UiCard>
      </div>

      <!-- 玻璃工具栏：搜索 + 状态筛选 + 右上唯一蓝色「新建客户」 -->
      <div class="customer-toolbar">
        <div class="toolbar-filters">
          <a-input-search
            v-model:value="queryParams.keyword"
            class="toolbar-search"
            placeholder="搜索公司名称/联系人/手机号"
            enter-button
            @search="loadCustomerList"
          />
          <a-select
            v-model:value="queryParams.status"
            class="toolbar-status"
            placeholder="状态"
            allowClear
            @change="loadCustomerList"
          >
            <a-select-option value="active">活跃</a-select-option>
            <a-select-option value="inactive">未激活</a-select-option>
            <a-select-option value="disabled">已禁用</a-select-option>
          </a-select>
        </div>
        <!-- 这一页的表单一直有「新建」那一路，但界面上没有入口：按钮摆在这里，空态那一句也指回来 -->
        <a-button
          v-if="authStore.isSuperAdmin || requestedTenantId !== null"
          type="primary"
          class="create-primary"
          @click="openCreate"
        >
          新建客户
        </a-button>
      </div>

      <!-- 客户列表：纯白内容卡，行高 44px，点击行打开右侧抽屉 -->
      <UiCard class="list-card" padding="none">
        <template #header>
          <div class="list-card__head">
            <div class="panel-title-group">
              <h3 class="panel-title">客户列表</h3>
              <p class="panel-sub">点击任意一行查看客户概览与详情</p>
            </div>
          </div>
        </template>
        <DataTable
          :columns="columns"
          :data-source="customerListData"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
          :custom-row="customerRow"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'companyName'">
              <div class="customer-cell">
                <span class="customer-avatar" aria-hidden="true">{{ customerInitial(record) }}</span>
                <div class="customer-cell__text">
                  <a class="customer-name" @click.stop="showCustomerDetail(record)">{{ record.companyName }}</a>
                  <span v-if="record.contactPerson" class="customer-cell__sub">{{ record.contactPerson }}</span>
                </div>
              </div>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusName(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'registeredAt'">
              <span class="cell-muted">{{ formatDate(record.lastLoginAt || record.registeredAt) }}</span>
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click.stop="showCustomerDetail(record)">
                  详情
                </a-button>
                <a-button type="link" size="small" @click.stop="editCustomer(record)">
                  编辑
                </a-button>
                <a-button
                  type="link"
                  size="small"
                  @click.stop="toggleStatus(record)"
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
      </UiCard>
    </a-spin>

    <!-- 客户详情抽屉：点击行后从右侧滑出 440px 玻璃抽屉 -->
    <UiDrawer
      v-model:open="detailDrawerOpen"
      :title="detailTitle"
      :subtitle="detailSubtitle"
      :width="440"
    >
      <div v-if="currentCustomer" class="customer-detail">
        <div class="detail-hero">
          <span class="detail-avatar" aria-hidden="true">{{ customerInitial(currentCustomer) }}</span>
          <div class="detail-hero__info">
            <strong class="detail-hero__name">{{ currentCustomer.companyName }}</strong>
            <div class="detail-hero__tags">
              <a-tag :color="getStatusColor(currentCustomer.status)">
                {{ getStatusName(currentCustomer.status) }}
              </a-tag>
              <a-tag :color="getLevelColor(currentCustomer.level)">
                {{ getLevelName(currentCustomer.level) }}客户
              </a-tag>
            </div>
          </div>
        </div>

        <dl class="detail-list">
          <div class="detail-item">
            <dt>公司名称</dt>
            <dd>{{ currentCustomer.companyName || '-' }}</dd>
          </div>
          <div class="detail-item">
            <dt>联系人</dt>
            <dd>{{ currentCustomer.contactPerson || '-' }}</dd>
          </div>
          <div class="detail-item">
            <dt>联系电话</dt>
            <dd>{{ currentCustomer.phone || '-' }}</dd>
          </div>
          <div class="detail-item">
            <dt>邮箱</dt>
            <dd>{{ currentCustomer.email || '-' }}</dd>
          </div>
          <div class="detail-item">
            <dt>客户等级</dt>
            <dd>{{ getLevelName(currentCustomer.level) }}</dd>
          </div>
          <div class="detail-item">
            <dt>状态</dt>
            <dd>{{ getStatusName(currentCustomer.status) }}</dd>
          </div>
          <div class="detail-item">
            <dt>注册时间</dt>
            <dd>{{ formatDateTime(currentCustomer.registeredAt) }}</dd>
          </div>
          <div class="detail-item">
            <dt>最后登录</dt>
            <dd>{{ formatDateTime(currentCustomer.lastLoginAt) }}</dd>
          </div>
          <div class="detail-item detail-item--full">
            <dt>备注</dt>
            <dd>{{ currentCustomer.remark || '-' }}</dd>
          </div>
        </dl>
      </div>

      <template #footer>
        <template v-if="currentCustomer">
          <a-button @click="editCustomer(currentCustomer)">编辑</a-button>
          <a-button
            :type="currentCustomer.status === 'active' ? 'default' : 'primary'"
            :danger="currentCustomer.status === 'active'"
            @click="toggleStatus(currentCustomer)"
          >
            {{ currentCustomer.status === 'active' ? '禁用' : '启用' }}
          </a-button>
        </template>
      </template>
    </UiDrawer>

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
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import {
  asEmptyReason,
  shouldJumpBackToFirstPage,
  JUMP_BACK_NOTICE,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer } from '../../components/ui'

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
const detailDrawerOpen = ref(false)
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

// 列表只留核心列：客户（头像/首字 + 名称）、状态、最近活跃（映射最后登录 / 注册时间）、操作
const columns = [
  { title: '客户', key: 'companyName', width: 240 },
  { title: '状态', key: 'status', width: 100 },
  { title: '最近活跃', key: 'registeredAt', width: 140 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 180 },
]

const customerListData = ref<any[]>([])

/** 页头一句状态摘要：不读数字卡也能知道这一家现在什么状态 */
const pageSummary = computed(() => {
  if (requestedTenantId.value === null && !authStore.isSuperAdmin) {
    return '登录信息缺少客户编号 · 暂不读取数据'
  }
  if (readFailed.value) return '客户读数未完成，可点重试重新读取'
  if (emptyReason.value === 'NOT_VISIBLE') return '当前这一家客户读不到'
  if (tableLoading.value) return '正在读取客户列表…'
  if (emptyReason.value === 'NONE') return '还没有客户记录 · 可点「新建客户」添加第一家'
  return `共 ${paginationConfig.total} 家客户 · 本页活跃 ${customerStats.active} 家`
})

const detailTitle = computed(() => (currentCustomer.value ? currentCustomer.value.companyName : '客户详情'))
const detailSubtitle = computed(() => {
  if (!currentCustomer.value) return ''
  return `${getStatusName(currentCustomer.value.status)} · ${getLevelName(currentCustomer.value.level)}客户`
})

function customerInitial(record: any): string {
  const name = String(record?.companyName || '').trim()
  return name ? name.charAt(0).toUpperCase() : '客'
}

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
  detailDrawerOpen.value = true
}

/** 点击整行打开右侧客户抽屉 */
function customerRow(record: any) {
  return {
    class: 'customer-row',
    onClick: () => showCustomerDetail(record),
  }
}

function editCustomer(customer: any) {
  detailDrawerOpen.value = false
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
  color: var(--ui-label);
  font-family: var(--ui-font-family);
}

.scope-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 2px 14px;
}

.scope-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-accent);
}

/* 前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 四张纯白指标卡 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
}

.stat-card {
  min-width: 0;
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.stat-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  font-size: 17px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85);

  &--blue {
    color: var(--ui-accent);
    background: var(--ui-accent-soft);
  }

  &--green {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 14%, transparent);
  }

  &--indigo {
    color: var(--ui-accent-text);
    background: color-mix(in srgb, var(--ui-accent-text) 12%, transparent);
  }

  &--orange {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 14%, transparent);
  }
}

.stat-info {
  flex: 1;
  min-width: 0;
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stat-title {
  margin-top: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.35;
}

/* 玻璃工具栏：只用于工具栏控件，不用于内容卡片 */
.customer-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: var(--ui-gap);
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.toolbar-filters {
  display: flex;
  flex: 1;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.toolbar-search {
  width: 280px;
  max-width: 100%;
}

.toolbar-status {
  width: 120px;
}

.toolbar-search :deep(.ant-input) {
  color: var(--ui-label);
  background: var(--ui-control-bg);
  border-color: var(--ui-control-border);
  border-radius: var(--ui-radius-field) 0 0 var(--ui-radius-field);
}

.toolbar-search :deep(.ant-input::placeholder) {
  color: var(--ui-placeholder);
}

.toolbar-search :deep(.ant-input-group-addon .ant-btn) {
  color: #ffffff;
  background: var(--ui-accent-fill);
  border: 0;
  border-radius: 0 var(--ui-radius-field) var(--ui-radius-field) 0;
}

.toolbar-search :deep(.ant-input-group-addon .ant-btn:hover) {
  background: var(--ui-accent-hover);
}

.toolbar-status :deep(.ant-select-selector) {
  color: var(--ui-label);
  background: var(--ui-control-bg);
  border-color: var(--ui-control-border);
  border-radius: var(--ui-radius-field);
}

.create-primary.ant-btn {
  border-radius: var(--ui-radius-btn);
  font-weight: 500;
}

/* 纯白列表卡 */
.list-card {
  overflow: hidden;
}

.list-card :deep(.ui-card__header) {
  margin-bottom: 0;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.list-card :deep(.ui-card__body) {
  padding: 0;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.list-card :deep(.ant-table) {
  color: var(--ui-label);
  background: var(--ui-surface);
  border-radius: 0;
}

.list-card :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.list-card :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
}

.list-card :deep(.ant-table-tbody > tr.customer-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.list-card :deep(.ant-table-tbody > tr.customer-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.list-card :deep(.ant-table-tbody > tr.customer-row:focus-visible) {
  outline: 3px solid var(--ui-accent);
  outline-offset: -3px;
}

.customer-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.customer-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.customer-cell__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.customer-name {
  overflow: hidden;
  color: var(--ui-label);
  font-weight: 500;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    color: var(--ui-accent-text);
  }
}

.customer-cell__sub {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.4;
}

.cell-muted {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

/* 行点击后的右侧 440px 玻璃抽屉 */
.customer-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.detail-hero__info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.detail-hero__name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.detail-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-item {
  min-width: 0;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-hairline);

  &:nth-child(odd) {
    border-right: 1px solid var(--ui-hairline);
  }

  dt {
    margin-bottom: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    word-break: break-word;
  }
}

.detail-item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

@media (max-width: 1100px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-search,
  .toolbar-status {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .list-card :deep(.ant-table-tbody > tr.customer-row) {
    transition: none;
  }
}
</style>
