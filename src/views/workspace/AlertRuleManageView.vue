<template>
  <div class="admin-page alert-rule-manage">
    <div class="admin-card">
      <div class="admin-sec">报警规则管理</div>

      <p class="scope-hint">
        规则决定某类报警触发后走哪些通知渠道：没有命中启用规则的报警只会记录、不会发通知。
        每家客户开通时会自动生成一条「每日产出未完成（站内信）」规则，可在这里按客户启停或调整渠道；
        质量阈值等平台级规则挂在平台名下。
      </p>

      <!-- 报警中心只服务平台：没选客户时新增规则挂平台名下，不再要求先选客户 -->
      <p v-if="isPlatformMode" class="scope-hint">
        报警中心是平台级配置：不选客户时新增规则挂在平台名下，对所有报警生效；
        编辑、删除、启停按表里那一行自己的归属执行。
      </p>

      <!-- 统计卡片 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-statistic
            title="规则总数"
            :value="stats.total"
            :value-style="{ color: 'var(--admin-primary)' }"
          >
            <template #prefix><FileTextOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="本页启用"
            :value="stats.activeCount"
            :value-style="{ color: 'var(--admin-success-text)' }"
          >
            <template #prefix><CheckCircleOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="本页高危"
            :value="stats.criticalCount"
            :value-style="{ color: 'var(--admin-danger-text)' }"
          >
            <template #prefix><WarningOutlined /></template>
          </a-statistic>
        </a-col>
        <a-col :span="6">
          <a-statistic
            title="本页中危"
            :value="stats.highCount"
            :value-style="{ color: 'var(--admin-warning-text)' }"
          >
            <template #prefix><ExclamationCircleOutlined /></template>
          </a-statistic>
        </a-col>
      </a-row>

      <!-- 筛选区 -->
      <FilterBar class="filter-form">
        <a-form-item label="规则名称">
          <a-select
            v-model:value="filterForm.name"
            placeholder="请选择规则名称"
            style="width: 220px"
            allowClear
            showSearch
            option-filter-prop="label"
          >
            <a-select-option v-for="name in ruleNameOptions" :key="name" :value="name">
              {{ name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="报警类型">
          <a-select
            v-model:value="filterForm.alertType"
            placeholder="请选择报警类型"
            style="width: 180px"
            allowClear
          >
            <a-select-option v-for="label in alertTypeOptions" :key="label" :value="label">
              {{ label }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="严重级别">
          <a-select
            v-model:value="filterForm.severity"
            placeholder="请选择严重级别"
            style="width: 150px"
            allowClear
          >
            <a-select-option value="low">低</a-select-option>
            <a-select-option value="medium">中</a-select-option>
            <a-select-option value="warning">警告</a-select-option>
            <a-select-option value="high">高</a-select-option>
            <a-select-option value="critical">严重</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="状态">
          <a-select
            v-model:value="filterForm.isActive"
            placeholder="请选择状态"
            style="width: 150px"
            allowClear
          >
            <a-select-option :value="1">启用</a-select-option>
            <a-select-option :value="0">禁用</a-select-option>
          </a-select>
        </a-form-item>
        <template #actions>
          <a-space>
            <a-button type="primary" :loading="loading" :disabled="loading" @click="handleSearch">
              <template #icon><SearchOutlined /></template>
              搜索
            </a-button>
            <a-button @click="handleReset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
            <a-button type="primary" @click="handleAdd">
              <template #icon><PlusOutlined /></template>
              新增规则
            </a-button>
          </a-space>
        </template>
      </FilterBar>

      <!-- 表格 -->
      <DataTable
        :scroll="{ x: 'max-content' }"
        :columns="columns"
        :data-source="ruleList"
        :pagination="pagination"
        :loading="loading"
        row-key="id"
        @change="handleTableChange"
      >
        <!--
          这一页没行的那一句只认后端（M-P53「只保人会看错的屏」，话术与摆法在 EmptyListHint 一份）。
          「这一页翻过了头」那一档界面还会自己翻回第一页再读一遍，见 fetchRules。
          这一屏的「新增规则」本来就摆在筛选栏上、谁都能看到，所以空着的时候照样给这一个入口。
        -->
        <template #emptyText>
          <empty-list-hint
            :loading="loading"
            :read-failed="readFailed"
            :retry="fetchRules"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            can-create
            create-label="新增规则"
            @create="handleAdd"
          />
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'alertType'">
            {{ record.alertType || getTriggerTypeName(record.triggerType) }}
          </template>
          <template v-if="column.key === 'triggerType'">
            {{ getTriggerTypeName(record.triggerType) }}
          </template>
          <template v-if="column.key === 'severity'">
            <a-tag :color="getSeverityColor(record.severity)">
              {{ getSeverityName(record.severity) }}
            </a-tag>
          </template>
          <template v-if="column.key === 'channels'">
            <a-space wrap>
              <a-tag v-for="channel in splitList(record.channels)" :key="channel" color="blue">
                {{ getChannelName(channel) }}
              </a-tag>
            </a-space>
          </template>
          <template v-if="column.key === 'isActive'">
            <a-switch
              :checked="record.isActive === 1"
              :loading="toggleLoading[record.id]"
              @change="(checked: boolean) => handleToggleActive(record, checked)"
            />
          </template>
          <template v-if="column.key === 'createdAt'">
            {{ formatDateTime(record.createdAt) }}
          </template>
          <template v-if="column.key === 'actions'">
            <a-space>
              <a-button type="link" size="small" @click="handleEdit(record)">
                编辑
              </a-button>
              <a-popconfirm
                title="确定删除该规则吗？"
                ok-text="确定"
                cancel-text="取消"
                @confirm="handleDelete(record.id)"
              >
                <a-button type="link" size="small" danger>
                  删除
                </a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </DataTable>
    </div>

    <!-- 新增/编辑弹窗 -->
    <a-modal
      v-model:open="modalVisible"
      :title="isEdit ? '编辑规则' : '新增规则'"
      :width="600"
      :confirm-loading="submitLoading"
      @ok="handleSubmit"
      @cancel="handleCancel"
    >
      <a-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        layout="vertical"
      >
        <a-form-item label="规则名称" name="name">
          <a-input v-model:value="formData.name" placeholder="请输入规则名称" />
        </a-form-item>
        <a-form-item label="报警类型" name="alertType">
          <a-select v-model:value="formData.alertType" placeholder="请选择报警类型">
            <a-select-option v-for="label in alertTypeOptions" :key="label" :value="label">
              {{ label }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="触发类型" name="triggerType">
              <a-select v-model:value="formData.triggerType" placeholder="请选择触发类型">
                <a-select-option v-for="opt in triggerTypeOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="严重级别" name="severity">
              <a-select v-model:value="formData.severity" placeholder="请选择严重级别">
                <a-select-option value="low">低</a-select-option>
                <a-select-option value="medium">中</a-select-option>
                <a-select-option value="warning">警告</a-select-option>
                <a-select-option value="high">高</a-select-option>
                <a-select-option value="critical">严重</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="通知渠道" name="channels">
          <a-select
            v-model:value="formData.channels"
            mode="multiple"
            placeholder="请选择通知渠道"
          >
            <a-select-option value="in_app">站内信</a-select-option>
            <a-select-option value="webhook">Webhook</a-select-option>
            <a-select-option value="sms">短信</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="接收人" name="receivers">
          <a-select
            v-model:value="formData.receivers"
            mode="tags"
            placeholder="请输入接收人，按回车确认"
            :token-separators="[',']"
          />
        </a-form-item>
        <a-form-item label="触发条件" name="triggerCondition">
          <a-textarea
            v-model:value="triggerConditionStr"
            placeholder="请输入触发条件（JSON格式）"
            :rows="4"
          />
        </a-form-item>
        <a-form-item label="启用状态" name="isActive">
          <a-switch v-model:checked="formData.isActive" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch, computed } from 'vue'
import message from 'ant-design-vue/es/message'
import type { FormInstance } from 'ant-design-vue'
import {
  SearchOutlined,
  ReloadOutlined,
  PlusOutlined,
  FileTextOutlined,
  CheckCircleOutlined,
  WarningOutlined,
  ExclamationCircleOutlined
} from '@ant-design/icons-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { alertApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import type { AlertRule, AlertRuleForm } from '../../types/workspace'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import EmptyListHint from '../../components/EmptyListHint.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { useTenantReadGuard } from '../../utils/latestRead'

const authStore = useAuthStore()

const isPlatformMode = computed(() => authStore.isSuperAdmin && authStore.selectedTenantId === null)

/** 切客户时只认最后一发：旧客户那几发晚到的回包不许落到界面上 */
const tenantScope = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
const latestRead = useTenantReadGuard(tenantScope)

const loading = ref(false)
const submitLoading = ref(false)
const modalVisible = ref(false)
const isEdit = ref(false)
const formRef = ref<FormInstance>()
const ruleList = ref<AlertRule[]>([])
const toggleLoading = reactive<Record<number, boolean>>({})
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

const ruleNameOptions = ref<string[]>([])

const filterForm = reactive({
  name: undefined as string | undefined,
  alertType: undefined as string | undefined,
  severity: undefined as string | undefined,
  isActive: undefined as number | undefined
})

const stats = reactive({
  total: 0,
  activeCount: 0,
  criticalCount: 0,
  highCount: 0
})

const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total) => `共 ${total} 条`
})

const formData = reactive<AlertRuleForm>({
  name: '',
  alertType: 'API错误',
  triggerType: 'api_error',
  severity: 'medium',
  channels: [],
  receivers: [],
  triggerCondition: {},
  isActive: true
})

// 新建时报警类型默认跟着触发类型走；人手动改过报警类型后不再覆盖
watch(() => formData.triggerType, (val, old) => {
  if (!formData.alertType || formData.alertType === triggerTypeMap[old]) {
    formData.alertType = triggerTypeMap[val] || ''
  }
})

const triggerConditionStr = computed({
  get: () => JSON.stringify(formData.triggerCondition || {}, null, 2),
  set: (val: string) => {
    try {
      formData.triggerCondition = JSON.parse(val)
    } catch (e) {
      // 解析失败时保持原样
    }
  }
})

const formRules = {
  name: [{ required: true, message: '请输入规则名称', trigger: 'blur' }],
  alertType: [{ required: true, message: '请选择报警类型', trigger: 'change' }],
  triggerType: [{ required: true, message: '请选择触发类型', trigger: 'change' }],
  severity: [{ required: true, message: '请选择严重级别', trigger: 'change' }],
  channels: [{ required: true, message: '请选择通知渠道', trigger: 'change' }]
}

const columns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 70 },
  {
    title: '归属',
    dataIndex: 'tenantLabel',
    key: 'tenantLabel',
    width: 140,
    customRender: ({ text }: { text: string }) => text || '-'
  },
  { title: '规则名称', dataIndex: 'name', key: 'name', ellipsis: true },
  { title: '报警类型', key: 'alertType', dataIndex: 'alertType', width: 140 },
  { title: '触发类型', key: 'triggerType', dataIndex: 'triggerType', width: 120 },
  { title: '严重级别', key: 'severity', dataIndex: 'severity', width: 100 },
  { title: '通知渠道', key: 'channels', dataIndex: 'channels', width: 200 },
  { title: '状态', key: 'isActive', dataIndex: 'isActive', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 150 }
]

const triggerTypeOptions = [
  { value: 'api_error', label: 'API错误' },
  { value: 'exception', label: '异常' },
  { value: 'ai_model_unreachable', label: 'AI模型不可用' },
  { value: 'ai_model_missing', label: 'AI模型未配置' },
  { value: 'ai_image_model_failed', label: 'AI图片模型失败' },
  { value: 'quality_warning', label: '质量阈值（初级）' },
  { value: 'quality_critical', label: '质量阈值（高级）' },
  { value: 'daily_output_partial', label: '每日产出未完成' },
  { value: 'site_validation_patrol', label: '站点巡检拦项' },
  { value: 'reference_ingest', label: '参考站采集异常' },
  { value: 'snapshot_error', label: '门户快照生成失败' },
  { value: 'custom', label: '自定义' }
]

const triggerTypeMap: Record<string, string> = Object.fromEntries(
  triggerTypeOptions.map((opt) => [opt.value, opt.label])
)

/** 报警类型下拉选项：与触发类型中文名同一套词，去重后给规则表单与筛选共用 */
const alertTypeOptions = Array.from(new Set(triggerTypeOptions.map((opt) => opt.label)))

const severityMap: Record<string, { name: string; color: string }> = {
  low: { name: '低', color: 'green' },
  medium: { name: '中', color: 'blue' },
  warning: { name: '警告', color: 'gold' },
  high: { name: '高', color: 'orange' },
  critical: { name: '严重', color: 'red' }
}

const channelMap: Record<string, string> = {
  in_app: '站内信',
  webhook: 'Webhook',
  sms: '短信',
  email: '邮件'
}

const getTriggerTypeName = (type: string) => {
  return triggerTypeMap[type] || type
}

const getSeverityName = (severity: string) => {
  return severityMap[severity]?.name || severity
}

const getSeverityColor = (severity: string) => {
  return severityMap[severity]?.color || 'default'
}

const getChannelName = (channel: string) => {
  return channelMap[channel] || channel
}

const splitList = (value?: string | null) => {
  return (value || '').split(',').map((item) => item.trim()).filter(Boolean)
}

const parseCondition = (value?: string | null): Record<string, any> => {
  if (!value) {
    return {}
  }
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : { value: parsed }
  } catch (e) {
    return {}
  }
}

const toRulePayload = (form: AlertRuleForm): Partial<AlertRule> => {
  return {
    name: form.name,
    alertType: form.alertType,
    triggerType: form.triggerType,
    severity: form.severity,
    channels: form.channels.join(','),
    receivers: form.receivers.join(','),
    triggerCondition: JSON.stringify(form.triggerCondition || {}),
    isActive: form.isActive ? 1 : 0
  }
}

/** 回 true 表示这一发的结果仍然算数（没被切客户之后的请求顶掉） */
const fetchRules = async (): Promise<boolean> => {
  const ticket = latestRead.begin()
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: any = {
      page: pagination.current,
      size: pagination.pageSize
    }

    if (authStore.selectedTenantId) {
      params.tenantId = authStore.selectedTenantId
    }

    if (filterForm.name) {
      params.name = filterForm.name
    }
    if (filterForm.alertType) {
      params.alertType = filterForm.alertType
    }
    if (filterForm.severity) {
      params.severity = filterForm.severity
    }
    if (filterForm.isActive !== undefined) {
      params.isActive = filterForm.isActive
    }

    const result = await alertApi.rules.list(params) as any
    if (!latestRead.isCurrent(ticket)) return false
    ruleList.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：人多半是要看这一档的行，所以界面自己翻回第一页再读一遍。
    // 判据要 current>1，所以回到第一页那一发不可能再触发它——最多多发一发，不会来回跳。
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current ?? 1)) {
      pagination.current = 1
      const jumped = await fetchRules()
      if (jumped) message.info(JUMP_BACK_NOTICE)
      // 内层已经算过统计了；这一层不再拿旧数盖一遍
      return jumped
    }
    // 统计按「现在表上摆的这几行」算，所以排在自动翻回去之后：翻过头那一发本来就没行。
    calculateStats(ruleList.value)
    return true
  } catch (error) {
    // 旧客户那一发晚到的失败也不许往新客户的屏上报错
    if (!latestRead.isCurrent(ticket)) return false
    readFailed.value = describeHttpError(error)
    return true
  } finally {
    if (latestRead.isCurrent(ticket)) loading.value = false
  }
}

const calculateStats = (records: AlertRule[]) => {
  // 规则总数认后端 paged 回的 total（当前筛选条件下的总数），不拿本页最多 10 行冒充
  stats.total = pagination.total ?? 0
  // 下面三个只数本页摆出来的行，卡片标题已写明「本页」
  stats.activeCount = records.filter(r => r.isActive === 1).length
  stats.criticalCount = records.filter(r => r.severity === 'critical').length
  stats.highCount = records.filter(r => r.severity === 'high').length
}

const handleSearch = () => {
  pagination.current = 1
  fetchRules()
}

const loadRuleNames = async () => {
  try {
    const names = await alertApi.rules.names(authStore.selectedTenantId || undefined)
    ruleNameOptions.value = Array.isArray(names) ? names : []
  } catch {
    ruleNameOptions.value = []
  }
}

const handleReset = () => {
  filterForm.name = undefined
  filterForm.alertType = undefined
  filterForm.severity = undefined
  filterForm.isActive = undefined
  pagination.current = 1
  fetchRules()
}

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchRules()
}

const handleAdd = () => {
  // 报警中心只服务平台：没选客户时后端把规则落到平台锚点，不再要求先选一家
  isEdit.value = false
  Object.assign(formData, {
    id: undefined,
    tenantId: undefined,
    name: '',
    alertType: 'API错误',
    triggerType: 'api_error',
    severity: 'medium',
    channels: [],
    receivers: [],
    triggerCondition: {},
    isActive: true
  })
  modalVisible.value = true
}

const handleEdit = (record: AlertRule) => {
  isEdit.value = true
  Object.assign(formData, {
    id: record.id,
    tenantId: record.tenantId,
    name: record.name,
    alertType: record.alertType || getTriggerTypeName(record.triggerType),
    triggerType: record.triggerType,
    severity: record.severity,
    channels: splitList(record.channels),
    receivers: splitList(record.receivers),
    triggerCondition: parseCondition(record.triggerCondition),
    isActive: record.isActive === 1
  })
  modalVisible.value = true
}

const handleCancel = () => {
  modalVisible.value = false
  formRef.value?.resetFields()
}

const handleSubmit = async () => {
  try {
    await formRef.value?.validate()
    submitLoading.value = true

    const data = toRulePayload(formData)

    if (isEdit.value && formData.id) {
      await alertApi.rules.update(formData.id, data)
      message.success('更新成功')
    } else {
      await alertApi.rules.create(data)
      message.success('创建成功')
    }

    modalVisible.value = false
    fetchRules()
  } catch (error: any) {
    if (error.errorFields) {
      return
    }
    message.error(error.message || '操作失败')
  } finally {
    submitLoading.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

const handleDelete = async (id: number) => {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await alertApi.rules.delete(id)
      message.success('删除成功')
      fetchRules()
    } catch (error: any) {
      message.error(error.message || '删除失败')
    }
  })
}

const handleToggleActive = async (record: AlertRule, checked: boolean) => {
  toggleLoading[record.id] = true
  try {
    await alertApi.rules.update(record.id, { isActive: checked ? 1 : 0 })
    message.success(checked ? '已启用' : '已禁用')
    record.isActive = checked ? 1 : 0
  } catch (error: any) {
    message.error(error.message || '操作失败')
  } finally {
    toggleLoading[record.id] = false
  }
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    loadRuleNames()
    fetchRules()
  }
)

onMounted(() => {
  loadRuleNames()
  fetchRules()
})
</script>

<style scoped lang="less">
/* 前置条件说明：多行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}
.alert-rule-manage {

  /* 卡片里不再垫灰底：.admin-card 已经是白卡（Spec-Q 那支 var(--admin-surface-subtle) 收进 --admin-table-header-bg） */
  .filter-form {
    margin-bottom: 16px;
  }
}

:deep(.ant-statistic-content) {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
