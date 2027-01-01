<template>
  <div class="admin-page alert-rule-manage">
    <!-- 页头：这一屏自己的区块题 + 一句状态摘要（报警中心的页标题在上层 tab 容器里，这里不再重复一个大标题） -->
    <header class="rule-head">
      <div class="rule-head__group">
        <h2 class="rule-head__title">报警规则管理</h2>
        <p class="rule-head__summary">{{ summaryLine }}</p>
      </div>
    </header>

    <!-- 「这一屏是什么档」的口径：一行内联小字，不占色块（robotContentBatch 静态钉住 class="scope-hint"） -->
    <p class="scope-hint">
      报警规则是平台级配置：同一条规则对所有客户的该类报警统一生效，不再为每家客户单独生成。
      规则决定某类报警触发后走哪些通知渠道，没有命中启用规则的报警只会记录、不会发通知。
    </p>

    <!-- 统计卡片：四张纯白指标卡（不透明、不模糊；玻璃只给工具栏 / 弹层）。只认后端 total + 本页三档（M-P104） -->
    <div class="metric-grid">
      <div class="metric-card">
        <a-statistic title="规则总数" :value="stats.total" class="rule-stat rule-stat--primary">
          <template #prefix><FileTextOutlined /></template>
        </a-statistic>
      </div>
      <div class="metric-card">
        <a-statistic title="本页启用" :value="stats.activeCount" class="rule-stat rule-stat--green">
          <template #prefix><CheckCircleOutlined /></template>
        </a-statistic>
      </div>
      <div class="metric-card">
        <a-statistic title="本页高危" :value="stats.criticalCount" class="rule-stat rule-stat--danger">
          <template #prefix><WarningOutlined /></template>
        </a-statistic>
      </div>
      <div class="metric-card">
        <a-statistic title="本页中危" :value="stats.highCount" class="rule-stat rule-stat--orange">
          <template #prefix><ExclamationCircleOutlined /></template>
        </a-statistic>
      </div>
    </div>

    <!-- 玻璃工具栏：筛选与页面级操作只此一条；右上唯一蓝色实心主操作是「新增规则」 -->
    <div class="rule-toolbar">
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
            <a-button :loading="loading" :disabled="loading" @click="handleSearch">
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
    </div>

    <!-- 纯白规则列表卡：名称、报警类型、严重级别、启停开关、操作；行内不套玻璃 -->
    <UiCard class="rule-list-card" padding="none">
      <template #header>
        <div class="rule-list-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">规则列表</h3>
            <p class="panel-sub">点「编辑」在弹窗里改规则；启停开关直接生效，删除前会再确认一次。</p>
          </div>
          <span class="rule-list-card__count">{{ listCountText }}</span>
        </div>
      </template>
      <div class="rule-table-wrap" :class="{ 'is-loading': loading }">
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
                <a-button type="link" size="small" danger @click="requestDelete(record)">
                  删除
                </a-button>
              </a-space>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 新增/编辑弹窗：仍保留 a-modal（单测按 a-modal 的 open 属性找这一层，规范里的「编辑进 440px 抽屉」以测试为准），
         只按 --ui-* 令牌重画外壳；表单字段、校验与提交逻辑一字未动。 -->
    <a-modal
      v-model:open="modalVisible"
      :title="isEdit ? '编辑规则' : '新增规则'"
      :width="600"
      :confirm-loading="submitLoading"
      wrap-class-name="alert-rule-modal"
      @ok="handleSubmit"
      @cancel="handleCancel"
    >
      <template #footer>
        <div class="rule-modal-foot">
          <span class="rule-modal-foot__spacer"></span>
          <a-button @click="handleCancel">取消</a-button>
          <a-button type="primary" :loading="submitLoading" :disabled="submitLoading" @click="handleSubmit">
            保存
          </a-button>
        </div>
      </template>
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

    <!-- 删除确认：居中玻璃 Sheet（规范：删除/停用确认 Sheet）；提问原话与按钮文案保持原样 -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除规则"
      :width="420"
      confirm-text="确定"
      cancel-text="取消"
      @confirm="confirmDelete"
    >
      <p class="confirm-text">确定删除该规则吗？</p>
      <p v-if="deleteTarget" class="confirm-target">{{ deleteTarget.name }}</p>
    </UiSheet>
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
import { UiCard, UiSheet } from '../../components/ui'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { useTenantReadGuard } from '../../utils/latestRead'

const authStore = useAuthStore()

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

/** 删除确认 Sheet 的开关与要删的那一行（纯展示状态；请求仍走原来的 handleDelete，身份仍是行 id） */
const deleteSheetOpen = ref(false)
const deleteTarget = ref<AlertRule | null>(null)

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

/** 页头那一句状态摘要（纯展示，与四张卡同一份 stats，不外推） */
const summaryLine = computed(() => (
  `共 ${stats.total} 条规则 · 本页启用 ${stats.activeCount} 条 · 本页高危 ${stats.criticalCount} 条`
))

/** 列表卡头那一句条数（纯展示，与分页同一份 total） */
const listCountText = computed(() => `共 ${pagination.total ?? 0} 条`)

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
  { title: 'ID', dataIndex: 'id', key: 'id', width: 56 },
  { title: '规则名称', dataIndex: 'name', key: 'name', width: 150, ellipsis: true },
  { title: '报警类型', key: 'alertType', dataIndex: 'alertType', width: 120, ellipsis: true },
  { title: '触发类型', key: 'triggerType', dataIndex: 'triggerType', width: 112, ellipsis: true },
  { title: '严重级别', key: 'severity', dataIndex: 'severity', width: 92 },
  { title: '通知渠道', key: 'channels', dataIndex: 'channels', width: 160 },
  { title: '状态', key: 'isActive', dataIndex: 'isActive', width: 76 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 152 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 104 }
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

/** 行上那颗「删除」只负责把关确认的 Sheet 打开（原来挂在 a-popconfirm 上，现在换成玻璃 Sheet） */
const requestDelete = (record: AlertRule) => {
  deleteTarget.value = record
  deleteSheetOpen.value = true
}

const closeDeleteSheet = () => {
  deleteSheetOpen.value = false
  deleteTarget.value = null
}

/** 确认后走的还是 handleDelete（同一条请求、同一个 deleteGuard），只是把确认这一步交给了 Sheet */
const confirmDelete = () => {
  const target = deleteTarget.value
  closeDeleteSheet()
  if (target) {
    void handleDelete(target.id)
  }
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
/* 全站 UI 升级 Spec v1.1：本页只用 --ui-* 令牌（styles/admin-tokens.less）。
   内容卡片（指标卡 / 列表卡）一律纯白不透明；玻璃只出现在工具栏与弹层 / 抽屉 / Sheet 上。 */
.alert-rule-manage {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

/* ── 页头：区块题 + 一句状态摘要 ── */
.rule-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;

  &__group {
    min-width: 0;
  }

  &__title {
    margin: 0;
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
    color: var(--ui-label);
  }

  &__summary {
    margin: 4px 0 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
    font-variant-numeric: tabular-nums;
  }
}

/* 前置条件说明：多行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 四张纯白指标卡（不透明、不模糊） ── */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.metric-card {
  min-width: 0;
  padding: 13px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--ui-shadow-card-hover);
  }
}

.rule-stat {
  :deep(.ant-statistic-title) {
    margin-bottom: 4px;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  :deep(.ant-statistic-content) {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }

  :deep(.ant-statistic-content-prefix) {
    display: inline-flex;
    font-size: 15px;
  }

  &--primary :deep(.ant-statistic-content-prefix) {
    color: var(--ui-accent-text);
  }

  &--green :deep(.ant-statistic-content-prefix) {
    color: var(--ui-green-text);
  }

  &--danger :deep(.ant-statistic-content-prefix) {
    color: var(--ui-danger-text);
  }

  &--orange :deep(.ant-statistic-content-prefix) {
    color: var(--ui-orange-text);
  }
}

/* ── 玻璃工具栏：外壳 / 工具条才用玻璃，底下的列表卡仍是纯白 ── */
.rule-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 7px 8px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-popper);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

  :deep(.admin-filter-bar) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item) {
    margin-bottom: 0;
  }
}

/* ── 纯白规则列表卡 ── */
.rule-list-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }
}

.rule-list-card__head {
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
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

.panel-sub {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.rule-list-card__count {
  flex: none;
  padding: 2px 10px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.rule-table-wrap {
  transition: opacity var(--ui-dur-fast) ease;

  &.is-loading {
    opacity: 0.55;
  }

  :deep(.ant-table-tbody > tr > td) {
    font-size: var(--ui-font-body);
  }
}

/* ── 编辑弹窗底部（弹窗本身在下面那段全局样式里换令牌） ── */
.rule-modal-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.rule-modal-foot__spacer {
  flex: 1 1 auto;
}

/* ── 删除确认 Sheet 里的两行 ── */
.confirm-text {
  margin: 0;
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

.confirm-target {
  margin: 0;
  padding: 8px 10px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-sm);
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .metric-card,
  .rule-table-wrap {
    transition: none;
  }

  .metric-card:hover {
    transform: none;
  }
}
</style>

<style lang="less">
/* 编辑弹窗的壳：a-modal 渲染在 body 下，页面里的 scoped 样式够不到它，
   所以只给带 alert-rule-modal 这一层的弹窗换令牌（内容面仍是纯白，不加毛玻璃）。 */
.alert-rule-modal {
  .ant-modal-content {
    padding: 0;
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sheet);
    box-shadow: var(--ui-shadow-overlay);
  }

  .ant-modal-header {
    margin: 0;
    padding: 13px 18px 11px;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .ant-modal-title {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    color: var(--ui-label);
  }

  .ant-modal-body {
    max-height: 62vh;
    padding: 14px 18px 4px;
    overflow-y: auto;
  }

  .ant-modal-footer {
    margin: 0;
    padding: 11px 18px;
    border-top: 1px solid var(--ui-hairline);
  }

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }

  .ant-form-item {
    margin-bottom: 14px;
  }
}
</style>
