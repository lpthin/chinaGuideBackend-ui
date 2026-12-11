<template>
  <div class="admin-page alert-channel">
    <div class="admin-card">
      <div class="admin-sec">通知渠道配置</div>

      <!-- 平台档：读没问题，但新建没有落脚的归属；一行灰字说清（SPEC-UI-11 B 类） -->
      <p v-if="isPlatformMode" class="scope-hint">
        当前没有选定客户，这一页是所有客户的渠道混在一起。新增渠道要先在右上角选一家客户；
        编辑、设为默认、删除按表里那一行自己的归属执行，不受影响。
      </p>

      <!-- 「新增渠道」原来孤零零靠左、右边空着；动作改走 FilterBar 的 #actions 槽贴右 -->
      <filter-bar>
        <template #actions>
          <a-space>
            <a-button type="primary" @click="handleAdd">
              <template #icon><PlusOutlined /></template>
              新增渠道
            </a-button>
          </a-space>
        </template>
      </filter-bar>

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
              <a-button
                type="link"
                size="small"
                :loading="testingId === record.id"
                @click="handleTestSend(record)"
              >
                测试发送
              </a-button>
              <a-popconfirm
                title="确定删除该渠道吗？"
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
      :title="isEdit ? '编辑渠道' : '新增渠道'"
      :width="600"
      :confirm-loading="submitLoading"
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
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch, computed } from 'vue'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import {
  PlusOutlined
} from '@ant-design/icons-vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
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
  // 没选客户时后端会拒（新建没有落脚的归属），界面先在这儿说清楚，不让人白填一遍
  if (isPlatformMode.value) {
    message.warning('当前没有选定客户，新增渠道没有归属：请先在右上角选一家客户')
    return
  }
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
  try {
    const result = await alertApi.channels.testSend(record.id)
    if (result.success) {
      message.success(result.message)
    } else {
      message.error(result.message)
    }
  } catch (error) {
    message.error(`测试发送失败：${describeHttpError(error)}`)
  } finally {
    testingId.value = null
  }
}

watch(
  () => authStore.selectedTenantId,
  () => {
    pagination.current = 1
    fetchChannels()
  }
)

onMounted(() => {
  fetchChannels()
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
.alert-channel {

  .action-bar {
    margin-bottom: 16px;
  }
}
</style>
