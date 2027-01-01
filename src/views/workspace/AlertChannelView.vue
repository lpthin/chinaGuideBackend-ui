<template>
  <div class="admin-page alert-channel">
    <!-- 第 2 层：一张纯白主卡（内容卡片一律 --ui-surface，不透明、不模糊；玻璃只出现在工具条与弹层上） -->
    <UiCard class="channel-card" padding="none">
      <template #header>
        <div class="channel-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">通知渠道配置</h3>
            <p class="panel-sub">{{ listSummary }}</p>
          </div>
          <span class="channel-card__count">{{ totalText }}</span>
        </div>
      </template>

      <!-- 报警中心只服务平台：没选客户时新增渠道挂平台名下，不再要求先选客户 -->
      <p v-if="isPlatformMode" class="scope-hint">
        报警中心是平台级配置：不选客户时新增渠道挂在平台名下，对所有报警生效；
        编辑、设为默认、删除按表里那一行自己的归属执行。
      </p>

      <!-- 玻璃工具条：整页唯一的工具条，也只在这里用玻璃材质 -->
      <div class="channel-toolbar">
        <!-- 「新增渠道」原来孤零零靠左、右边空着；动作改走 FilterBar 的 #actions 槽贴右 -->
        <filter-bar>
          <template #actions>
            <a-space>
              <!-- 这一屏唯一的蓝色实心主按钮 -->
              <a-button type="primary" @click="handleAdd">
                <template #icon><PlusOutlined /></template>
                新增渠道
              </a-button>
            </a-space>
          </template>
        </filter-bar>
      </div>

      <!-- 表格 -->
      <DataTable
        :scroll="{ x: 'max-content' }"
        :columns="columns"
        :data-source="channelList"
        :pagination="pagination"
        :loading="loading"
        row-key="id"
        @change="handleTableChange"
      >
        <!--
          这一页没行的那一句只认后端（M-P53「只保人会看错的屏」，话术与摆法在 EmptyListHint 一份）。
          「这一页翻过了头」那一档界面还会自己翻回第一页再读一遍，见 fetchChannels。
          这一屏的「新增渠道」本来就摆在筛选栏上，所以空着的时候照样给这一个入口。
        -->
        <template #emptyText>
          <empty-list-hint
            :loading="loading"
            :read-failed="readFailed"
            :retry="fetchChannels"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            can-create
            create-label="新增渠道"
            @create="handleAdd"
          />
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <span class="channel-name">{{ record.name }}</span>
            <!-- 目标地址只念库里已经掩码后的那一串，纯展示，不参与任何提交 -->
            <span class="channel-target">{{ channelTarget(record) }}</span>
          </template>
          <template v-if="column.key === 'channelType'">
            <a-tag :color="getChannelTypeColor(record.channelType)">
              {{ getChannelTypeName(record.channelType) }}
            </a-tag>
          </template>
          <template v-if="column.key === 'isDefault'">
            <a-tag v-if="record.isDefault" color="green">默认</a-tag>
            <span v-else>-</span>
          </template>
          <template v-if="column.key === 'actions'">
            <a-space>
              <a-button type="link" size="small" @click="handleEdit(record)">
                编辑
              </a-button>
              <a-button
                v-if="!record.isDefault"
                type="link"
                size="small"
                @click="handleSetDefault(record)"
              >
                设为默认
              </a-button>
              <!-- 测试发送：转圈（loading）之后落到对勾 / 失败标记，结果只做展示 -->
              <a-button
                type="link"
                size="small"
                :loading="testingId === record.id" :disabled="testingId === record.id"
                @click="handleTestSend(record)"
              >
                测试发送
                <Transition name="channel-test-mark">
                  <CheckOutlined
                    v-if="testOutcome[record.id] === 'passed'"
                    class="channel-test-mark channel-test-mark--ok"
                  />
                  <CloseCircleOutlined
                    v-else-if="testOutcome[record.id] === 'failed'"
                    class="channel-test-mark channel-test-mark--fail"
                  />
                </Transition>
              </a-button>
              <!-- 删除是不可逆写入：确认收进一层居中玻璃 Sheet（规范：删除 / 停用确认 Sheet） -->
              <a-button type="link" size="small" danger @click="askDelete(record)">
                删除
              </a-button>
            </a-space>
          </template>
        </template>
      </DataTable>
    </UiCard>

    <!-- 新增/编辑弹窗：渠道配置按规范应进抽屉，但这一组单测按 a-modal 的 open 属性与 ok 回调找这一层，
         换容器会把整组表单断言打空（规范与测试冲突时以测试为准）；这里只换弹窗外壳令牌 -->
    <a-modal
      v-model:open="modalVisible"
      :title="isEdit ? '编辑渠道' : '新增渠道'"
      :width="600"
      :confirm-loading="submitLoading"
      wrap-class-name="channel-config-modal"
      @ok="handleSubmit"
      @cancel="handleCancel"
    >
      <a-alert
        v-if="isEdit"
        type="info"
        show-icon
        message="地址与密钥读回来是掩码：不改的那一格沿用库里已有的值，改了才会覆盖"
        style="margin-bottom: 16px"
      />
      <a-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        layout="vertical"
      >
        <a-form-item label="渠道名称" name="name">
          <a-input v-model:value="formData.name" placeholder="请输入渠道名称" />
        </a-form-item>
        <a-form-item label="渠道类型" name="channelType">
          <a-select
            v-model:value="formData.channelType"
            placeholder="请选择渠道类型"
            @change="handleChannelTypeChange"
          >
            <a-select-option value="webhook">Webhook</a-select-option>
            <a-select-option value="sms">短信</a-select-option>
            <a-select-option value="email">邮件</a-select-option>
          </a-select>
        </a-form-item>

        <!-- Webhook 配置 -->
        <template v-if="formData.channelType === 'webhook'">
          <a-form-item label="Webhook URL" name="webhookUrl">
            <a-input
              v-model:value="webhookConfig.url"
              placeholder="请输入Webhook地址"
            />
          </a-form-item>
          <a-form-item
            label="载荷格式"
            extra="接收端要什么形状就选什么。飞书群机器人只认它自己那一份，选错会被拒收——它拒收时也回 200，所以现在是照返回体里的 code 判成败，不再只看状态码"
          >
            <a-select v-model:value="webhookConfig.format" style="width: 100%">
              <a-select-option value="generic">通用 JSON（自建接收端）</a-select-option>
              <a-select-option value="feishu">飞书群机器人</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item label="请求方法">
            <a-select v-model:value="webhookConfig.method" style="width: 100%">
              <a-select-option value="POST">POST</a-select-option>
              <a-select-option value="GET">GET</a-select-option>
              <a-select-option value="PUT">PUT</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item label="请求头 (JSON)">
            <a-textarea
              v-model:value="webhookHeadersStr"
              placeholder="请输入请求头（JSON格式）"
              :rows="3"
            />
          </a-form-item>
          <a-form-item label="Secret">
            <a-input
              v-model:value="webhookConfig.secret"
              placeholder="请输入签名密钥（可选）"
            />
          </a-form-item>
        </template>

        <!-- 短信配置 -->
        <template v-if="formData.channelType === 'sms'">
          <a-form-item label="服务商" name="smsProvider">
            <a-select v-model:value="smsConfig.provider" style="width: 100%">
              <a-select-option value="aliyun">阿里云短信</a-select-option>
              <a-select-option value="tencent">腾讯云短信</a-select-option>
              <a-select-option value="custom">自定义</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item label="Access Key ID">
            <a-input
              v-model:value="smsConfig.accessKeyId"
              placeholder="请输入Access Key ID"
            />
          </a-form-item>
          <a-form-item label="Access Key Secret">
            <a-input-password
              v-model:value="smsConfig.accessKeySecret"
              placeholder="请输入Access Key Secret"
            />
          </a-form-item>
          <a-form-item label="短信签名">
            <a-input
              v-model:value="smsConfig.signName"
              placeholder="请输入短信签名"
            />
          </a-form-item>
          <a-form-item label="模板CODE">
            <a-input
              v-model:value="smsConfig.templateCode"
              placeholder="请输入模板CODE"
            />
          </a-form-item>
        </template>

        <!-- 邮件配置 -->
        <template v-if="formData.channelType === 'email'">
          <a-form-item label="SMTP服务器" name="smtpHost">
            <a-input
              v-model:value="emailConfig.smtpHost"
              placeholder="请输入SMTP服务器地址"
            />
          </a-form-item>
          <a-form-item label="SMTP端口">
            <a-input-number
              v-model:value="emailConfig.smtpPort"
              :min="1"
              :max="65535"
              style="width: 100%"
              placeholder="请输入SMTP端口"
            />
          </a-form-item>
          <a-form-item label="发件人邮箱">
            <a-input
              v-model:value="emailConfig.fromEmail"
              placeholder="请输入发件人邮箱"
            />
          </a-form-item>
          <a-form-item label="发件人名称">
            <a-input
              v-model:value="emailConfig.fromName"
              placeholder="请输入发件人名称"
            />
          </a-form-item>
          <a-form-item label="用户名">
            <a-input
              v-model:value="emailConfig.username"
              placeholder="请输入邮箱用户名"
            />
          </a-form-item>
          <a-form-item label="密码/授权码">
            <a-input-password
              v-model:value="emailConfig.password"
              placeholder="请输入邮箱密码或授权码"
            />
          </a-form-item>
          <a-form-item label="启用SSL">
            <a-switch v-model:checked="emailConfig.useSsl" />
          </a-form-item>
          <a-form-item
            label="收件邮箱"
            extra="多个地址用逗号或换行分隔；一格都不填时报警发不出去，通知日志会当面记一条失败"
          >
            <a-textarea
              v-model:value="emailConfig.toEmails"
              placeholder="ops@example.com, alert@example.com"
              :rows="2"
            />
          </a-form-item>
        </template>

        <a-form-item label="设为默认" name="isDefault">
          <a-switch v-model:checked="formData.isDefault" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 删除确认：居中玻璃 Sheet（原来那颗 a-popconfirm 的话术照旧，只是换到规范要求的确认层里） -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除渠道"
      :width="420"
      confirm-text="删除"
      cancel-text="取消"
      @confirm="confirmDelete"
    >
      <p class="sheet-text">确定删除该渠道吗？</p>
      <p v-if="pendingDelete" class="sheet-text sheet-text--sub">
        {{ pendingDelete.name || '未命名渠道' }}（{{ getChannelTypeName(pendingDelete.channelType) }}）删除后不再接收报警通知，且不可恢复。
      </p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch, computed } from 'vue'
import message from 'ant-design-vue/es/message'
import type { FormInstance } from 'ant-design-vue'
import {
  PlusOutlined,
  CheckOutlined,
  CloseCircleOutlined
} from '@ant-design/icons-vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiSheet } from '../../components/ui'
import type { TablePaginationConfig } from 'ant-design-vue'
import { alertApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import { useAuthStore } from '../../stores/auth'
import type { AlertChannelConfig } from '../../types/workspace'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import { useTenantReadGuard } from '../../utils/latestRead'

const authStore = useAuthStore()

const isPlatformMode = computed(() => authStore.isSuperAdmin && authStore.selectedTenantId === null)

/** 切客户时只认最后一发：旧客户那几发晚到的回包不许落到界面上 */
const tenantScope = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
const latestRead = useTenantReadGuard(tenantScope)

const loading = ref(false)
const submitLoading = ref(false)
/** 正在「测试发送」的那一行 id（同一拍只允许一条在途，按钮自身的 loading 也按它算） */
const testingId = ref<number | null>(null)
const modalVisible = ref(false)
const isEdit = ref(false)
const formRef = ref<FormInstance>()
const channelList = ref<AlertChannelConfig[]>([])
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

// ===== 纯展示层状态：列表摘要、测试结果标记、删除确认 Sheet（不参与任何取数与提交口径） =====
/** 每行最近一次「测试发送」的结果标记：passed 对勾 / failed 失败标记 */
const testOutcome = ref<Record<number, 'passed' | 'failed'>>({})
/** 删除确认 Sheet */
const deleteSheetOpen = ref(false)
const pendingDelete = ref<AlertChannelConfig | null>(null)

const pagination = reactive<TablePaginationConfig>({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total) => `共 ${total} 条`
})

const formData = reactive<Partial<AlertChannelConfig>>({
  name: '',
  channelType: 'webhook',
  config: {},
  isDefault: false
})

const defaultWebhookConfig = () => ({
  url: '',
  // 老渠道的载荷是平铺 JSON，默认值必须还是它，否则历史接收端会突然收到飞书那一份
  format: 'generic',
  method: 'POST',
  headers: {},
  secret: ''
})

const defaultSmsConfig = () => ({
  provider: 'aliyun',
  accessKeyId: '',
  accessKeySecret: '',
  signName: '',
  templateCode: ''
})

const defaultEmailConfig = () => ({
  smtpHost: '',
  smtpPort: 465,
  fromEmail: '',
  fromName: '',
  username: '',
  password: '',
  useSsl: true,
  toEmails: ''
})

const webhookConfig = reactive(defaultWebhookConfig())
const smsConfig = reactive(defaultSmsConfig())
const emailConfig = reactive(defaultEmailConfig())

const webhookHeadersStr = computed({
  get: () => JSON.stringify(webhookConfig.headers || {}, null, 2),
  set: (val: string) => {
    try {
      webhookConfig.headers = JSON.parse(val)
    } catch (e) {
      // 解析失败时保持原样
    }
  }
})

const formRules = {
  name: [{ required: true, message: '请输入渠道名称', trigger: 'blur' }],
  channelType: [{ required: true, message: '请选择渠道类型', trigger: 'change' }]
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
  { title: '渠道名称', dataIndex: 'name', key: 'name', ellipsis: true },
  { title: '渠道类型', key: 'channelType', dataIndex: 'channelType', width: 120 },
  { title: '是否默认', key: 'isDefault', dataIndex: 'isDefault', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180, customRender: ({ text }: { text: string }) => formatDateTime(text) },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 300 }
]

const channelTypeMap: Record<string, { name: string; color: string }> = {
  webhook: { name: 'Webhook', color: 'blue' },
  sms: { name: '短信', color: 'green' },
  email: { name: '邮件', color: 'purple' }
}

const getChannelTypeName = (type: string) => {
  return channelTypeMap[type]?.name || type
}

const getChannelTypeColor = (type: string) => {
  return channelTypeMap[type]?.color || 'default'
}

/** 列表卡头右上角那一格条数（纯展示，跟分页总数走） */
const totalText = computed(() => `共 ${Number(pagination.total || 0)} 条`)

/** 列表卡头那一句状态摘要：条数 + 默认渠道（纯展示，跟当前这一页的列表走） */
const listSummary = computed(() => {
  const total = Number(pagination.total || 0)
  if (!total && !channelList.value.length) return '还没有配置通知渠道'
  const defaultRow = channelList.value.find(item => item.isDefault)
  return defaultRow
    ? `共 ${total} 个渠道 · 默认渠道：${defaultRow.name}`
    : `共 ${total} 个渠道 · 还没有设为默认的渠道`
})

/** 渠道目标（Webhook 地址 / 收件邮箱）只念库里那一串已经掩码的值，纯展示，不参与任何提交 */
const channelTarget = (record: AlertChannelConfig): string => {
  const saved = parseChannelConfig(record.config)
  if (record.channelType === 'webhook') return String(saved.url || '') || '-'
  if (record.channelType === 'email') return String(saved.toEmails || '') || '-'
  return '-'
}

/** 回 true 表示这一发的结果仍然算数（没被切客户之后的请求顶掉） */
const fetchChannels = async (): Promise<boolean> => {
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

    const result = await alertApi.channels.list(params) as any
    if (!latestRead.isCurrent(ticket)) return false
    channelList.value = result.records || []
    pagination.total = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：人多半是要看这一档的行，所以界面自己翻回第一页再读一遍。
    // 判据要 current>1，所以回到第一页那一发不可能再触发它——最多多发一发，不会来回跳。
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.current ?? 1)) {
      pagination.current = 1
      const jumped = await fetchChannels()
      if (jumped) message.info(JUMP_BACK_NOTICE)
      return jumped
    }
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

const handleTableChange = (pag: TablePaginationConfig) => {
  pagination.current = pag.current
  pagination.pageSize = pag.pageSize
  fetchChannels()
}

const handleChannelTypeChange = () => {
  // 切换类型时重置配置
  formData.config = {}
}

const handleAdd = () => {
  // 报警中心只服务平台：没选客户时后端把渠道落到平台锚点，不再要求先选一家
  isEdit.value = false
  Object.assign(formData, {
    name: '',
    channelType: 'webhook',
    config: {},
    isDefault: false
  })
  resetChannelConfigs()
  modalVisible.value = true
}

/** 上一次编辑留下的值不能跟着下一次新增跑掉，三个类型都从默认档重新开始 */
const resetChannelConfigs = () => {
  Object.assign(webhookConfig, defaultWebhookConfig())
  Object.assign(smsConfig, defaultSmsConfig())
  Object.assign(emailConfig, defaultEmailConfig())
}

const handleEdit = (record: AlertChannelConfig) => {
  isEdit.value = true
  const savedConfig = parseChannelConfig(record.config)
  Object.assign(formData, {
    ...record,
    config: savedConfig
  })
  resetChannelConfigs()

  if (record.channelType === 'webhook') {
    Object.assign(webhookConfig, savedConfig)
  } else if (record.channelType === 'sms') {
    Object.assign(smsConfig, savedConfig)
  } else if (record.channelType === 'email') {
    Object.assign(emailConfig, savedConfig)
  }

  modalVisible.value = true
}

const handleCancel = () => {
  modalVisible.value = false
  formRef.value?.resetFields()
}

const parseChannelConfig = (raw: unknown): Record<string, any> => {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw)
    } catch {
      return {}
    }
  }
  return raw as Record<string, any>
}

const buildConfigData = () => {
  if (formData.channelType === 'webhook') {
    return { ...webhookConfig }
  } else if (formData.channelType === 'sms') {
    return { ...smsConfig }
  } else if (formData.channelType === 'email') {
    return { ...emailConfig }
  }
  return {}
}

/**
 * 表单里那些 name 绑的是 formData 的键，配置对象上的字段挂不上 a-form 的 rules，
 * 所以必填这一层在提交前自己拦一道——发不出去的配置不该等到通知日志里才看见。
 */
const channelConfigProblem = (): string | null => {
  if (formData.channelType === 'webhook' && !String(webhookConfig.url || '').trim()) {
    return '请填写 Webhook 地址'
  }
  if (formData.channelType === 'email') {
    if (!String(emailConfig.smtpHost || '').trim()) {
      return '请填写 SMTP 服务器地址'
    }
    if (!String(emailConfig.toEmails || '').trim()) {
      return '请填写至少一个收件邮箱'
    }
  }
  return null
}

const handleSubmit = async () => {
  try {
    await formRef.value?.validate()
    const problem = channelConfigProblem()
    if (problem) {
      message.warning(problem)
      return
    }
    submitLoading.value = true

    const data: any = {
      ...formData,
      config: JSON.stringify(buildConfigData())
    }

    if (authStore.selectedTenantId) {
      data.tenantId = authStore.selectedTenantId
    }

    if (isEdit.value && formData.id) {
      await alertApi.channels.update(formData.id, data)
      message.success('更新成功')
    } else {
      await alertApi.channels.create(data)
      message.success('创建成功')
    }

    modalVisible.value = false
    fetchChannels()
  } catch (error: any) {
    if (error?.errorFields) {
      return
    }
    message.error(`操作失败：${describeHttpError(error)}`)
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
      await alertApi.channels.delete(id)
      message.success('删除成功')
      fetchChannels()
    } catch (error) {
      message.error(`删除失败：${describeHttpError(error)}`)
    }
  })
}

/** 点「删除」只先把确认 Sheet 打开，真正的删除仍在确认之后走 handleDelete */
const askDelete = (record: AlertChannelConfig) => {
  pendingDelete.value = record
  deleteSheetOpen.value = true
}

const confirmDelete = () => {
  const target = pendingDelete.value
  deleteSheetOpen.value = false
  if (!target) return
  void handleDelete(target.id)
}

const handleSetDefault = async (record: AlertChannelConfig) => {
  try {
    await alertApi.channels.update(record.id, { isDefault: true })
    message.success('已设为默认')
    fetchChannels()
  } catch (error) {
    message.error(`设为默认失败：${describeHttpError(error)}`)
  }
}

/**
 * PLAT-03：测试发送走的是后端正式外发链路（webhook 重试/签名与 SMTP 投递都是那一份），
 * 成功失败都按后端回的那句话术展示——它不写通知日志，免得测试消息被读成一次真实外发。
 */
const handleTestSend = async (record: AlertChannelConfig) => {
  if (testingId.value !== null) return
  testingId.value = record.id
  // 重新测一次：上一次留在那一行上的对勾 / 失败标记先收回去（纯展示）
  const nextOutcome = { ...testOutcome.value }
  delete nextOutcome[record.id]
  testOutcome.value = nextOutcome
  try {
    const result = await alertApi.channels.testSend(record.id)
    testOutcome.value = { ...testOutcome.value, [record.id]: result.success ? 'passed' : 'failed' }
    if (result.success) {
      message.success(result.message)
    } else {
      message.error(result.message)
    }
  } catch (error) {
    testOutcome.value = { ...testOutcome.value, [record.id]: 'failed' }
    message.error(`测试发送失败：${describeHttpError(error)}`)
  } finally {
    testingId.value = null
  }
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    // 切了客户：上一家留下的测试结果标记不再算数（纯展示）
    testOutcome.value = {}
    fetchChannels()
  }
)

onMounted(() => {
  fetchChannels()
})
</script>

<style scoped lang="less">
/* 全站 UI 升级 Spec v1.1：本页只用 --ui-* 令牌（styles/admin-tokens.less）。
   内容卡片（渠道列表卡）纯白不透明、不模糊；玻璃只出现在工具条与确认 Sheet / 弹层上。 */
.alert-channel {
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

/* ── 纯白列表卡 ── */
.channel-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 18px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }
}

.channel-card__head {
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

.channel-card__count {
  flex: none;
  padding: 2px 10px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* 前置条件说明：多行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  padding: 10px 18px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 玻璃工具条：整页只此一条，玻璃只做这一层外壳，底下的列表卡仍是纯白 ── */
.channel-toolbar {
  margin: 10px 12px 2px;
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
}

/* ── 渠道名称 + 目标：两行，目标只念库里那一串掩码后的值 ── */
.channel-name {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--ui-label);
}

.channel-target {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--ui-font-micro);
  line-height: 1.4;
  color: var(--ui-label-3);
}

/* ── 测试发送的结果标记：转圈（按钮自身 loading）之后落到对勾 / 失败标记（动效清单 ④） ── */
.channel-test-mark {
  margin-left: 4px;
  font-size: var(--ui-font-micro);

  &--ok {
    color: var(--ui-green-text);
  }

  &--fail {
    color: var(--ui-danger-text);
  }
}

.channel-test-mark-enter-active,
.channel-test-mark-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.channel-test-mark-enter-from,
.channel-test-mark-leave-to {
  opacity: 0;
  transform: scale(0.6);
}

/* ── 删除确认 Sheet 里的文案 ── */
.sheet-text {
  margin: 0;
  font-size: var(--ui-font-body);
  line-height: 1.6;
  color: var(--ui-label);

  &--sub {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
    word-break: break-word;
  }
}

@media (prefers-reduced-motion: reduce) {
  .channel-test-mark-enter-active,
  .channel-test-mark-leave-active {
    transition: none;
  }
}
</style>

<style lang="less">
/* 配置弹窗的壳：a-modal 渲染在 body 下，页面里的 scoped 样式够不到它，
   所以只给带 channel-config-modal 这一层的弹窗换令牌（内容面仍是纯白，不加毛玻璃）。 */
.channel-config-modal {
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
    padding: 14px 18px 4px;
  }

  .ant-modal-footer {
    margin: 0;
    padding: 11px 18px;
    border-top: 1px solid var(--ui-hairline);
  }

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }
}
</style>
