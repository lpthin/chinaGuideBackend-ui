<template>
  <div class="model-config-page">
    <PageTitle />
    <!-- 「这一套归谁」的口径已搬进引导机器人（SPEC-UI-11 R-6）：首访说一句，全文在页头问号里 -->
    <a-spin :spinning="loading">
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-primary-soft); color: var(--admin-primary)">
                <AppstoreOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.totalConfigs }}</div>
                <div class="stat-title">配置总数</div>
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
                <div class="stat-value">{{ stats.activeConfigs }}</div>
                <div class="stat-title">已启用</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-ai-bg); color: var(--admin-ai-text)">
                <ApiOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.totalProviders }}</div>
                <div class="stat-title">提供商</div>
              </div>
            </div>
          </a-card>
        </a-col>
        <a-col :span="6">
          <a-card class="stat-card" hoverable>
            <div class="stat-content">
              <div class="stat-icon" style="background: var(--admin-wait-bg); color: var(--admin-warning-text)">
                <BlockOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ stats.totalModels }}</div>
                <div class="stat-title">可用模型</div>
              </div>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card :bordered="false">
        <!-- 筛选原先塞在 #title 槽（overflow:hidden 会裁切），改挂 FilterBar 到卡体 -->
        <filter-bar>
          <a-select
            v-model:value="filterProvider"
            style="width: 160px"
            placeholder="按提供商筛选"
            allowClear
          >
            <a-select-option v-for="provider in providers" :key="provider.id" :value="provider.id">
              <span class="provider-option">
                <component :is="provider.icon" style="margin-right: 8px" />
                {{ provider.name }}
              </span>
            </a-select-option>
          </a-select>
          <a-select
            v-model:value="filterType"
            style="width: 140px"
            placeholder="按模型类型筛选"
            allowClear
          >
            <!-- 词表只有一份：这一排的选项与弹窗里那一格、表格里那块牌子念的都是 types/ai-model 里那一个 map -->
            <a-select-option v-for="option in MODEL_TYPE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </a-select-option>
          </a-select>
          <template #actions>
            <a-space>
              <a-button :loading="checkingAll" :disabled="checkingAll" @click="handleCheckAllHealth">
                <template #icon><SafetyCertificateOutlined /></template>
                立即巡检
              </a-button>
              <a-button type="primary" @click="openAddModal">
                <template #icon><PlusOutlined /></template>
                添加配置
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="filteredConfigs"
          :pagination="false"
          :loading="loading"
          :error="loadError"
          :retry="loadData"
          empty-line="还没有配置模型供应商。"
          :row-key="(record: any) => record.id"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'provider'">
              <a-tag :color="getProviderColor(record.provider)">
                <component :is="getProviderIcon(record.provider)" style="margin-right: 4px" />
                {{ getProviderName(record.provider) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'type'">
              <a-tag class="model-type-tag" color="blue">{{ describeModelTypes(record.modelType) }}</a-tag>
            </template>
            <template v-if="column.key === 'apiProtocol'">
              <a-tooltip :title="protocolTooltip(record)">
                <a-tag :color="record.apiProtocol ? 'purple' : 'default'">{{ protocolText(record.apiProtocol) }}</a-tag>
              </a-tooltip>
            </template>
            <template v-if="column.key === 'pricePer1kTokens'">
              <a-tooltip :title="priceTooltip(record)">
                <a-input-number
                  v-model:value="record.pricePer1kTokens"
                  :min="0"
                  :step="0.001"
                  placeholder="未定价"
                  style="width: 130px"
                  @blur="savePrice(record)"
                />
              </a-tooltip>
            </template>
            <template v-if="column.key === 'purposeScope'">
              <a-tooltip :title="purposeScopeTooltip(record)">
                <a-tag class="purpose-scope-tag" :color="isDedicatedRow(record) ? 'orange' : 'default'">{{ purposeScopeText(record) }}</a-tag>
              </a-tooltip>
            </template>
            <template v-if="column.key === 'priority'">
              <a-tooltip :title="priorityTooltip()">
                <a-tag :color="getPriorityColor(record.priority)">P{{ record.priority }}</a-tag>
              </a-tooltip>
            </template>
            <template v-if="column.key === 'isActive'">
              <a-switch
                v-model:checked="record.isActive"
                :loading="togglingId === record.id"
                @change="toggleConfigStatus(record)"
              />
            </template>
            <template v-if="column.key === 'healthStatus'">
              <a-tooltip :title="healthTooltip(record)">
                <a-tag :color="healthColor(record.healthStatus)">{{ healthLabel(record.healthStatus) }}</a-tag>
              </a-tooltip>
              <div v-if="record.lastHealthCheckAt" class="health-check-time">
                {{ formatDateTime(record.lastHealthCheckAt) }}
              </div>
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <!-- 图像行不给「测试」：对话式探测打不到生图端点，绿了也是假绿（后端同样会拒答）。
                     这一行的结论只由「试出一张图」给，而那一次是真花钱的，所以按两次才算数 -->
                <a-popconfirm
                  v-if="isImageRow(record)"
                  title="这会真出一张图并产生一次费用（只出 1 张，不入库）"
                  ok-text="出 1 张"
                  cancel-text="取消"
                  @confirm="probeImage(record)"
                >
                  <a-button type="link" size="small" :loading="probingId === record.id">
                    <PictureOutlined /> 试出一张图
                  </a-button>
                </a-popconfirm>
                <a-button v-else type="link" size="small" @click="testConnection(record)" :loading="testingId === record.id" :disabled="testingId === record.id">
                  <ThunderboltOutlined /> 测试
                </a-button>
                <a-button type="link" size="small" @click="editConfig(record)">编辑</a-button>
                <a-popconfirm
                  title="确定要删除此配置吗？"
                  @confirm="deleteConfig(record.id)"
                >
                  <a-button type="link" size="small" danger>删除</a-button>
                </a-popconfirm>
              </a-space>
            </template>
          </template>
        </DataTable>
      </a-card>
    </a-spin>

    <a-modal
      v-model:open="showAddModal"
      :title="editingConfig ? '编辑模型配置' : '添加模型配置'"
      @ok="handleSaveConfig"
      :confirm-loading="saving"
      width="700px"
    >
      <a-form layout="vertical" :model="configForm">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="配置名称" required>
              <a-input v-model:value="configForm.name" placeholder="例如：通义千问-文章生成" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="模型提供商" required>
              <a-select v-model:value="configForm.provider" style="width: 100%" placeholder="选择提供商">
                <a-select-option v-for="provider in providers" :key="provider.id" :value="provider.id">
                  <span class="provider-option">
                    <component :is="provider.icon" style="margin-right: 8px" />
                    {{ provider.name }}
                  </span>
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="模型名称" required>
              <a-input v-model:value="configForm.modelName" placeholder="例如：qwen-max、gpt-4-turbo、deepseek-chat" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="模型类型"
              required
              extra="可以多选：一台既能对话又能看图的模型（千问 3.8 max 这类）就同时勾「聊天模型」与「视觉模型」。只勾一个的话，另一条能力在系统里等于不存在——选路读的是这一格勾了哪些词，不是模型的名字。「视觉模型」是能看图的多模态模型（参考站截图摄取、素材图片分析要用它）；「图像模型」是生成图片的，收不到图片。两类同时勾不互相拦：聊天那条腿只挑勾了「聊天模型」的行、生图那条腿只挑勾了「图像模型」的行，各走各的；但勾上哪一项就得真会哪一项——一台不会出图的模型勾上「图像模型」，生图那一腿会去敲它再失败"
            >
              <a-select
                v-model:value="configForm.modelType"
                mode="multiple"
                :options="MODEL_TYPE_OPTIONS"
                style="width: 100%"
                placeholder="至少勾一个能力词"
              />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="API Key" :required="!editingConfig">
              <a-input-password v-model:value="configForm.apiKey" placeholder="输入 API Key" />
              <div v-if="editingConfig && (!editingConfig.apiKey || editingConfig.apiKey.includes('*'))" class="api-key-hint">
                <span style="color: var(--admin-text-muted); font-size: var(--admin-font-size-caption)">已配置，如需修改请重新输入</span>
              </div>
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item
              label="接口协议"
              extra="决定请求按哪种形状发出。「自动」= 按下面的接口地址判断，现有配置不用改。百炼的图像模型只认「DashScope 原生」；「Anthropic 兼容」只有对话，没有生图"
            >
              <a-select v-model:value="configForm.apiProtocol" :options="protocolOptions" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="16">
            <a-form-item label="API Base URL">
              <a-input v-model:value="configForm.baseUrl" placeholder="自定义 API 地址（可选）" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="API Version">
              <a-input v-model:value="configForm.apiVersion" placeholder="API 版本（可选）" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-divider orientation="left">模型参数</a-divider>

        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="Temperature">
              <a-slider v-model:value="configForm.temperature" :min="0" :max="2" :step="0.1" />
              <div class="param-value">{{ configForm.temperature }}</div>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="Max Tokens">
              <a-input-number v-model:value="configForm.maxTokens" :min="1" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="Top P">
              <a-slider v-model:value="configForm.topP" :min="0" :max="1" :step="0.05" />
              <div class="param-value">{{ configForm.topP }}</div>
            </a-form-item>
          </a-col>
        </a-row>

        <a-divider orientation="left">重试配置</a-divider>

        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="启用重试">
              <a-switch v-model:checked="configForm.enableRetry" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="最大重试次数">
              <a-input-number v-model:value="configForm.maxRetryTimes" :min="1" :max="10" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="重试延迟（毫秒）">
              <a-input-number v-model:value="configForm.retryDelay" :min="100" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="优先级" extra="一次外呼取的是「已启用」里优先级最高的那一行同类模型：想让这一行被用上，就启用它并把优先级调高">
              <a-select v-model:value="configForm.priority" style="width: 100%">
                <a-select-option :value="1">P1 (最高)</a-select-option>
                <a-select-option :value="2">P2 (高)</a-select-option>
                <a-select-option :value="3">P3 (普通)</a-select-option>
                <a-select-option :value="4">P4 (低)</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item
              label="限定用途"
              :extra="scopeFormExtra"
            >
              <a-select
                v-model:value="configForm.purposeScope"
                :options="scopeSelectOptions"
                :disabled="!scopeOptionsReady"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="启用状态">
              <a-switch v-model:checked="configForm.isActive" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import notification from 'ant-design-vue/es/notification'
import {
  AppstoreOutlined,
  CheckCircleOutlined,
  ApiOutlined,
  BlockOutlined,
  PlusOutlined,
  PictureOutlined,
  ThunderboltOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons-vue'
import { modelConfigApi } from '../../api/ai-model'
import { describeHttpError } from '../../api/http'
import type { ModelConfig } from '../../types/ai-model'
import {
  MODEL_TYPE_OPTIONS,
  describeModelTypes,
  hasModelType,
  isChatCapableType,
  isImageGeneratingType,
  joinModelTypes,
  splitModelTypes,
} from '../../types/ai-model'
import { formatDateTime } from '../../utils/format'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

// M-P102（2026-11-01 拍板）：这一屏不再问「在看哪一家客户」。模型池归平台一套、所有客户共用，
// 后端那一发查询也只认平台那一家，请求里再带 tenantId 已经没有任何作用。
// 原先这里写的是 `selectedTenantId || tenantId || 1`——最后那个 `|| 1` 让「没选客户」变成「偷偷去看 1 号家」。

const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const testingId = ref<number | null>(null)
const probingId = ref<number | null>(null)
const checkingAll = ref(false)
const togglingId = ref<number | null>(null)

/**
 * 单价的「库里现在是多少」快照，按配置 id 存。
 *
 * <p>那一格是 v-model 就地改写行对象的，所以「用户到底改了没有」不能跟行对象比——
 * 它已经是刚敲进去的那个数。失焦时跟这份快照比，没变就不发请求；存失败了也拿它把格子还原。</p>
 */
const priceSnapshot = new Map<number, number | null>()

const showAddModal = ref(false)
const editingConfig = ref<ModelConfig | null>(null)

const filterProvider = ref<string | null>(null)
const filterType = ref<string | null>(null)

const configs = ref<ModelConfig[]>([])

const stats = computed(() => ({
  totalConfigs: configs.value.length,
  activeConfigs: configs.value.filter(c => c.isActive).length,
  totalProviders: new Set(configs.value.map(c => c.provider)).size,
  // 数的是 modelName：这张卡原先数 `modelId`，而后端那一行根本不回这个字段，
  // Set 里永远只有一个 undefined，所以 5 台模型一直报「1」
  totalModels: new Set(configs.value.map(c => c.modelName)).size,
}))

const providers = [
  { id: 'dashscope', name: '通义千问', icon: ApiOutlined },
  { id: 'wenxin', name: '文心一言', icon: ApiOutlined },
  { id: 'zhipu', name: '智谱 AI', icon: ApiOutlined },
  { id: 'deepseek', name: 'DeepSeek', icon: ApiOutlined },
  { id: 'anthropic', name: 'Claude', icon: ApiOutlined },
  { id: 'openai', name: 'OpenAI', icon: ApiOutlined },
  { id: 'volcengine', name: '火山引擎', icon: ApiOutlined },
  { id: 'ollama', name: 'Ollama', icon: BlockOutlined },
]

/**
 * 协议下拉的取值与文案，是后端 `AiProtocols.label` 的一面镜子：只有这三条，
 * 外加「留空 = 让后端按接口地址推断」。判断规则不在前端重写一份——两处各写一遍，
 * 迟早会出现「界面说自动、后端按另一种协议发出去」。
 */
const PROTOCOL_LABELS: Record<string, string> = {
  openai: 'OpenAI 兼容',
  anthropic: 'Anthropic 兼容',
  dashscope: 'DashScope 原生',
}

const protocolOptions = [
  { value: '', label: '自动（按接口地址推断）' },
  ...Object.entries(PROTOCOL_LABELS).map(([value, label]) => ({ value, label })),
]

function protocolText(protocol?: string) {
  if (!protocol) return '自动'
  return PROTOCOL_LABELS[protocol] || `未识别：${protocol}`
}

function protocolTooltip(record: ModelConfig) {
  if (!record.apiProtocol) {
    return '没有显式指定，请求发出前由后端按接口地址判断用哪种协议'
  }
  if (!PROTOCOL_LABELS[record.apiProtocol]) {
    return `这一栏存的是「${record.apiProtocol}」，不在 openai / anthropic / dashscope 里，调用会直接报错指出这一栏`
  }
  if (record.apiProtocol === 'anthropic' && isImageRow(record)) {
    return 'Anthropic 兼容协议没有图像生成接口，这一行出不了图'
  }
  return `已显式指定为「${PROTOCOL_LABELS[record.apiProtocol]}」，后端不再按地址推断`
}

/** 只有勾了图像生成那一族词的行走「试出一张图」；认哪几个词与后端 AiModelTypes.isImageGenerating 同一口径 */
function isImageRow(record: ModelConfig) {
  return isImageGeneratingType(record.modelType)
}

/**
 * 「限定用途」那一格的候选由后端 {@code purpose-scope-options} 给：这一列的取值等于「哪一支用途真的
 * 走文本补全那一路」，那是后端选路的事，前端抄一份词表就会在加第三个用途时变成界面摆着一个选了没用的
 * 选项（M-P21-A 那轮「假杠杆」普查点名的形状）。读不到时这一格禁用并当场说清，不假装只有一个选项。
 */
const purposeScopeOptions = ref<{ value: string; label: string }[]>([])
const scopeOptionsReady = ref(false)

/**
 * 选路真的按「限定用途」挑行的只有聊天/文本那一路——判据与后端 {@code AiModelTypes.isChatCapable}
 * （{@code DynamicAiClient.pickChatModel} 读的就是它）同口径：先拆词，再问任一词是不是聊天那一族。
 */
function isChatRoutedType(modelType?: string) {
  return isChatCapableType(modelType)
}

function scopeValueOf(record: ModelConfig) {
  return (record.purposeScope || '').trim()
}

/** 这一行是不是「专门为某一个用途开的那一行」 */
function isDedicatedRow(record: ModelConfig) {
  return scopeValueOf(record) !== ''
}

function scopeLabel(scope: string) {
  return purposeScopeOptions.value.find(option => option.value === scope)?.label
    || `限定给「${scope}」（这一支不在当前支持的用途清单里）`
}

/** 表格里那一格念短的那半句，整句（带解释）在 tooltip 里 */
function scopeShortLabel(scope: string) {
  return scopeLabel(scope).split('（')[0]
}

function purposeScopeText(record: ModelConfig) {
  const scope = scopeValueOf(record)
  if (!isChatRoutedType(record.modelType)) {
    return scope ? '不生效' : '不适用'
  }
  return scope ? scopeShortLabel(scope) : '通用'
}

function purposeScopeTooltip(record: ModelConfig) {
  const scope = scopeValueOf(record)
  if (!isChatRoutedType(record.modelType)) {
    const typeName = describeModelTypes(record.modelType)
    return scope
      ? `这一行是「${typeName}」，按用途挑行只读聊天模型的行；这里记着的「${scopeLabel(scope)}」不会让任何用途用上这一行`
      : `这一格只对聊天模型的行有意义：这一行是「${typeName}」，按用途挑行读不到它`
  }
  if (scope) {
    return `专用行：只有「${scopeLabel(scope)}」这一支外呼会优先用它（同一用途有多行时取优先级最高的那一行启用中的），其它用途选不到这一行`
  }
  return '通用行：所有用途都选得到它——某一支外呼没有对应的专用行时，才在通用行里按优先级挑'
}

const scopeSelectOptions = computed(() => {
  const base = [{ value: '', label: '通用（所有用途都选得到这一行）' }, ...purposeScopeOptions.value]
  const current = (configForm.purposeScope || '').trim()
  // 库里那一行带着一个后端已不认识的用途时，原样念出来，不在保存时顺手抹掉它
  if (current && !base.some(option => option.value === current)) {
    return [...base, { value: current, label: scopeLabel(current) }]
  }
  return base
})

const scopeFormExtra = computed(() => {
  if (!scopeOptionsReady.value) {
    return '可选的用途清单没从后端读到，这一格先不能改'
  }
  if (!isChatRoutedType(joinModelTypes(configForm.modelType))) {
    return `这一列只有聊天模型的行会被读到：现在勾的是「${describeModelTypes(joinModelTypes(configForm.modelType))}」，`
      + '改它不会让任何用途用上这一行'
  }
  return '留空＝通用行，所有用途都选得到；选定一个用途＝这一行只给那一支外呼优先用，别的用途选不到它'
})

/**
 * 表单那一份初值。新建与编辑都从它出发：
 * 上一行的值不该出现在「添加模型配置」里，更不该跟着新建那一发被提交成一个专用行。
 *
 * 「模型类型」在表单里是<b>数组</b>（多选框那一份勾选），出接口时才收成逗号串——库里那一格存的
 * 就是 `chat,vision` 这样的串，两者之间的换算是 joinModelTypes / splitModelTypes，只有这两句。
 */
function formDefaults() {
  return {
    name: '',
    provider: '',
    modelName: '',
    modelType: ['chat'],
    purposeScope: '',
    apiKey: '',
    baseUrl: '',
    apiProtocol: '',
    apiVersion: '',
    temperature: 0.7,
    maxTokens: 2000,
    topP: 0.9,
    enableRetry: true,
    maxRetryTimes: 3,
    retryDelay: 1000,
    priority: 3,
    isActive: true,
  }
}

const configForm = reactive(formDefaults())

// 列序（2026-11-11）：模型 → 状态 → 提供商 是最常扫的三样，放最前面；
// 配置名称跟在其后，其余列保持原来的相对顺序。
const columns = [
  { title: '模型', dataIndex: 'modelName', key: 'modelName', width: 140 },
  { title: '状态', key: 'isActive', width: 100, align: 'center' as const },
  { title: '提供商', key: 'provider', width: 140 },
  { title: '配置名称', dataIndex: 'name', key: 'name', width: 200 },
  // 多选之后这一格必须摆在表上：筛「按模型类型筛」筛的是一个看不见的东西，等于让操作者猜
  { title: '模型类型', key: 'type', width: 130 },
  { title: '接口协议', key: 'apiProtocol', width: 130 },
  { title: '单价（元/1k Token）', key: 'pricePer1kTokens', width: 170 },
  { title: '限定用途', key: 'purposeScope', width: 170 },
  { title: '优先级', key: 'priority', width: 100, align: 'center' as const },
  { title: '测试结果', key: 'healthStatus', width: 170 },
  {
    title: '创建时间',
    dataIndex: 'createdAt',
    key: 'createdAt',
    width: 180,
    customRender: ({ text }: { text: string }) => formatDateTime(text),
  },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 200 },
]

const filteredConfigs = computed(() => {
  let result = configs.value
  if (filterProvider.value) {
    result = result.filter(c => c.provider === filterProvider.value)
  }
  if (filterType.value) {
    // 多选之后这一格是 `chat,vision` 这样的串，按全等筛就再也筛不出勾了两个能力的行
    const wanted = filterType.value
    result = result.filter(c => hasModelType(c.modelType, wanted))
  }
  // 2026-11-12：状态为「启用」的排前面。自己排而不是交给 Table 的 sorter——
  // 筛选条件变化时 computed 重算，排序跟着一起算，不依赖表格内部排序的重放；
  // 拷贝一份再排，别动 configs 源数组；同状态的保持后端返回顺序（sort 是稳定的）。
  return result.slice().sort((left, right) => Number(right.isActive) - Number(left.isActive))
})

function healthLabel(status?: string) {
  if (status === 'passed') return '通过'
  if (status === 'failed') return '不通过'
  return '未检测'
}

function healthColor(status?: string) {
  if (status === 'passed') return 'success'
  if (status === 'failed') return 'error'
  return 'default'
}

function healthTooltip(record: ModelConfig) {
  if (record.healthStatus === 'failed') {
    const reason = record.lastHealthError || '未知原因'
    const latency = record.lastHealthLatencyMs != null ? ` · 耗时 ${record.lastHealthLatencyMs}ms` : ''
    return `不通过：${reason}${latency} · 已通过报警管理通知管理员，系统不会自动停用该模型`
  }
  if (record.healthStatus === 'passed') {
    if (isImageRow(record)) {
      // 图像行的绿只认真实出图；V129 之前那版对话式探测写进去的绿不作数，所以这里不替它背书
      const failures = record.healthConsecutiveFailures ?? 0
      if (failures > 0) {
        return `最近 ${failures} 次真实出图都没成功（还没到报警阈值，状态暂时仍是通过）：${record.lastHealthError || '未记原因'} · 点「试出一张图」可当场再验一次`
      }
      return '通过：这条只应来自一次真实出图调用（对话式探测测不到生图，V129 起对图像行直接拒答）。怀疑这行没真出过图时，点「试出一张图」验一次'
    }
    return record.lastHealthLatencyMs != null
      ? `通过 · 最近一次探测耗时 ${record.lastHealthLatencyMs}ms`
      : '通过'
  }
  if (isImageRow(record)) {
    return '图像行不做对话式连接测试：那种探测打的是聊天端点，测不到能不能生图。要点「试出一张图」，那一次会真出一张、也真计费'
  }
  return '尚未探测 · 点击「测试」或「立即巡检」，每日 03:30 也会自动巡检'
}

function getProviderIcon(provider: string) {
  const map: Record<string, any> = {
    dashscope: ApiOutlined,
    wenxin: ApiOutlined,
    zhipu: ApiOutlined,
    deepseek: ApiOutlined,
    anthropic: ApiOutlined,
    openai: ApiOutlined,
    volcengine: ApiOutlined,
    ollama: BlockOutlined,
  }
  return map[provider] || ApiOutlined
}

function getProviderColor(provider: string) {
  const map: Record<string, string> = {
    dashscope: 'blue',
    wenxin: 'green',
    zhipu: 'purple',
    deepseek: 'geekblue',
    anthropic: 'orange',
    openai: 'cyan',
    volcengine: 'red',
    ollama: 'default',
  }
  return map[provider] || 'default'
}

function getProviderName(provider: string) {
  const map: Record<string, string> = {
    dashscope: '通义千问',
    wenxin: '文心一言',
    zhipu: '智谱 AI',
    deepseek: 'DeepSeek',
    anthropic: 'Claude',
    openai: 'OpenAI',
    ollama: 'Ollama',
  }
  return map[provider] || provider
}

function getPriorityColor(priority: number) {
  const map: Record<number, string> = {
    1: 'red',
    2: 'orange',
    3: 'blue',
    4: 'default',
  }
  return map[priority] || 'default'
}

/**
 * 「默认」那一格从这一页摘掉了：选路只读「已启用 + 优先级」，`is_default` 运行时没人看
 * （M-P18-9 现场实测：切了默认行，外呼照旧走原来那一行）。摆一个按下去什么都不改的按钮比不摆更坏。
 *
 * <p>后半句是 V182 那一列带来的：同一批启用中的行现在先按「限定用途」分两轮挑，
 * 只念优先级会把这一列漏掉，改这一格的人就该看见完整的规则。</p>
 */
function priorityTooltip() {
  return '一次外呼取的是「已启用」里优先级最高（P 数最小）的那一行同类模型；'
    + '若另有专门限定给这一支用途的行，它会先于通用行被选中（见「限定用途」那一格）。'
    + '想让这一行被用上：启用它，并把优先级调高'
}

/** 新建：从初值出发，上一行编辑的内容不该跟着进来（尤其「限定用途」——带着它新建会多出一行没人要的专用行） */
function openAddModal() {
  editingConfig.value = null
  Object.assign(configForm, formDefaults())
  showAddModal.value = true
}

function editConfig(config: ModelConfig) {
  editingConfig.value = config
  // 库里那一格是逗号分隔的多个能力词，回填要拆成多选框那一份数组；拆不出一个词时才回到默认的「聊天模型」
  const storedTypes = splitModelTypes(config.modelType)
  Object.assign(configForm, formDefaults(), {
    name: config.name,
    provider: config.provider,
    modelName: config.modelName || '',
    // 词表外的脏值（V29 时代留下的 gpt 这类）也照样带回来显示着，不在前端悄悄抹掉：
    // 悄悄抹掉会把那一行变成「没标类型」，而后端的写口只认词表——挂着原值保存会被当场拒下来，
    // 管理员于是必须显式地替这一行改口，而不是被界面替它做主
    modelType: storedTypes.length ? storedTypes : ['chat'],
    // 空串与「没带」在这一列上是两件事，所以带回来的只能是库里那一个值（没有就当通用行）
    purposeScope: (config.purposeScope || '').trim(),
    apiKey: '',
    baseUrl: config.apiEndpoint || config.baseUrl || '',
    apiProtocol: config.apiProtocol || '',
    apiVersion: (config as any).apiVersion || '',
    temperature: config.temperature ?? 0.7,
    maxTokens: config.maxTokens ?? 2000,
    topP: config.topP ?? 0.9,
    enableRetry: (config as any).enableRetry ?? true,
    maxRetryTimes: (config as any).maxRetryTimes ?? 3,
    retryDelay: (config as any).retryDelay ?? 1000,
    priority: (config as any).sortOrder ?? config.priority ?? 3,
    isActive: config.isActive,
  })
  showAddModal.value = true
}

async function toggleConfigStatus(config: ModelConfig) {
  togglingId.value = config.id
  try {
    await modelConfigApi.toggleStatus(config.id)
    message.success('状态切换成功')
  } catch (error) {
    logError('ai/model-config-view', error)
    config.isActive = !config.isActive
    message.error('状态切换失败')
  } finally {
    togglingId.value = null
  }
}

/**
 * 「留空」与「0」在这一格里必须是两个样子：账单上那一笔费用到底是没统计还是免费，
 * 只有这一处能回答，界面不许把它压成一个 0。
 *
 * 出处（priceNote）跟着念：单价这个东西是从厂商牌价折来的，而牌价会改、也会分输入/输出两档，
 * 所以「这个数打哪儿来」和「留空是有意还是没顾上」都得在这一格里当场答得出来。
 */
function priceTooltip(record: ModelConfig) {
  const note = record.priceNote ? ` · 出处：${record.priceNote}` : ''
  if (record.pricePer1kTokens == null) {
    return `未定价：这一台模型的外呼不算费用，账单里那一格留空（不是 0）。要开始计费就填每 1000 Token 的单价，填 0 表示真免费。${note}`
  }
  return `每 1000 Token ${record.pricePer1kTokens} 元${
    record.pricePer1kTokens === 0 ? '（真免费）' : ''
  } · 改完直接点别处即保存；清空 = 回到未定价，那一笔的费用不再统计。${note}`
}

async function savePrice(record: ModelConfig) {
  const entered = record.pricePer1kTokens ?? null
  if (priceSnapshot.get(record.id) === entered) return
  try {
    const result = await modelConfigApi.setPrice(record.id, entered)
    const stored = result.pricePer1kTokens ?? null
    record.pricePer1kTokens = stored
    priceSnapshot.set(record.id, stored)
    message.success(stored == null ? '已清成未定价，这一台模型的费用不再统计' : `单价已设为每 1000 Token ${stored} 元`)
  } catch (error) {
    logError('ai/model-config-view', error)
    record.pricePer1kTokens = priceSnapshot.get(record.id) ?? null
    message.error('单价保存失败')
  }
}

async function testConnection(config: ModelConfig) {
  testingId.value = config.id
  try {
    const result = await modelConfigApi.test(config.id)
    if (result.success) {
      message.success(`连接测试通过！耗时：${result.responseTime}ms`)
    } else {
      message.error(`连接测试不通过：${result.message}`)
    }
    await loadData()
  } catch (error) {
    logError('ai/model-config-view', error)
    message.error('连接测试请求失败')
  } finally {
    testingId.value = null
  }
}

/**
 * 图像行专用：真出一张图来证明这一行配置能用。
 *
 * <p>结果用 notification 而不是 message：后端那句失败里带着<b>协议名和实际请求地址</b>
 * （就是这两样，之前两次付费跑完都看不出错在哪），一行 toast 会把它截掉。</p>
 */
async function probeImage(config: ModelConfig) {
  probingId.value = config.id
  try {
    const result = await modelConfigApi.imageProbe(config.id)
    const where = `${result.protocolName} · ${result.endpoint}`
    if (result.success) {
      notification.success({
        message: `出了一张图（${result.elapsedMs}ms）`,
        description: `${where} · ${result.message}`,
        duration: 8,
      })
    } else {
      notification.error({
        message: '这一行出不了图',
        description: `${where} · ${result.message}`,
        duration: 0,
      })
    }
    await loadData()
  } catch (error) {
    logError('ai/model-config-view', error)
    // 这里不能只说「请求失败」：开关没开、类型填错这些话后端已经替我们说清楚了
    notification.error({
      message: '试出图没有执行',
      description: describeHttpError(error),
      duration: 0,
    })
  } finally {
    probingId.value = null
  }
}

async function handleCheckAllHealth() {
  checkingAll.value = true
  try {
    const result = await modelConfigApi.checkAllHealth()
    message.success(`巡检完成：通过 ${result.passed} 个，不通过 ${result.failed} 个，跳过 ${result.skipped} 个`)
    await loadData()
  } catch (error) {
    logError('ai/model-config-view', error)
    message.error('巡检请求失败')
  } finally {
    checkingAll.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function deleteConfig(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await modelConfigApi.delete(id)
      message.success('删除成功')
      await loadData()
    } catch (error) {
      logError('ai/model-config-view', error)
      message.error('删除失败')
    }
  })
}

function formToPayload() {
  const payload: Record<string, any> = {
    name: configForm.name,
    provider: configForm.provider,
    modelName: configForm.modelName,
    // 多选框那一份数组收成库里的串（按词表顺序、去重）；一个都没勾时提交空串＝未标类型，
    // 后端允许空串，各判据对空串的回答与过去逐字相同
    modelType: joinModelTypes(configForm.modelType),
    // 空串也照样提交：这一列 NOT NULL DEFAULT ''，「清回通用行」只有显式给空串才落得下去
    // （请求里根本不带这一键时后端按「这次不动它」处理，那不是清除）
    purposeScope: (configForm.purposeScope || '').trim(),
    apiEndpoint: configForm.baseUrl,
    // 留空也照样提交：编辑时把「自动」改回留空，得能把之前显式填的协议清掉
    apiProtocol: configForm.apiProtocol || '',
    temperature: configForm.temperature,
    maxTokens: configForm.maxTokens,
    topP: configForm.topP,
    sortOrder: configForm.priority,
    isActive: configForm.isActive,
  }
  if (configForm.apiKey) {
    payload.apiKey = configForm.apiKey
  }
  return payload
}

async function handleSaveConfig() {
  if (!configForm.name || !configForm.provider || !configForm.modelName) {
    message.error('请填写必填字段')
    return
  }
  if (!editingConfig.value && !configForm.apiKey) {
    message.error('请填写 API Key')
    return
  }

  saving.value = true
  try {
    const payload = formToPayload()
    if (editingConfig.value) {
      await modelConfigApi.update(editingConfig.value.id, payload as any)
      message.success('更新成功')
    } else {
      await modelConfigApi.create(payload as any)
      message.success('创建成功')
    }
    showAddModal.value = false
    await loadData()
  } catch (error) {
    logError('ai/model-config-view', error)
    message.error('保存失败')
  } finally {
    saving.value = false
  }
}

async function loadData() {
  loading.value = true
  loadError.value = null
  try {
    const result = await modelConfigApi.list({ page: 1, size: 100 })
    const list = result?.records || []
    configs.value = list.map((item: any) => ({
      ...item,
      priority: item.sortOrder ?? item.priority ?? 3,
      baseUrl: item.apiEndpoint || item.baseUrl || '',
    }))
    configs.value.forEach(config => priceSnapshot.set(config.id, config.pricePer1kTokens ?? null))
  } catch (error) {
    logError('ai/model-config-view', '加载模型配置失败:', error)
    loadError.value = (error as { message?: string })?.message || '加载模型配置失败'
    configs.value = []
  } finally {
    loading.value = false
  }
}

/** 那个下拉的清单：读不到就把这一格禁用（scopeOptionsReady），不摆一个只有「通用」的假下拉 */
async function loadPurposeScopeOptions() {
  try {
    const list = await modelConfigApi.purposeScopeOptions()
    purposeScopeOptions.value = (list || []).map(option => ({ value: option.code, label: option.label }))
    scopeOptionsReady.value = purposeScopeOptions.value.length > 0
  } catch (error) {
    logError('ai/model-config-view', error)
    purposeScopeOptions.value = []
    scopeOptionsReady.value = false
  }
}

// 平台共用口径与这一屏的数据无关，挂载说一句；同会话只说一次
onMounted(() => {
  const card = ROBOT_PAGE_CARDS['ai.models.pool']
  robot.announce(
    { key: 'ai.models.pool', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadData()
  loadPurposeScopeOptions()
})
</script>

<style scoped lang="less">
.model-config-page {
  width: 100%;
}

.pool-alert {
  margin-bottom: 16px;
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

.provider-option {
  display: flex;
  align-items: center;
}

.health-check-time {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
  line-height: 18px;
}

.param-value {
  text-align: center;
  color: var(--admin-primary);
  font-weight: 500;
  font-size: var(--admin-font-size-body);
  margin-top: 4px;
}
</style>
