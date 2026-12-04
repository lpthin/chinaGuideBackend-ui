<template>
  <div class="admin-page system-settings">
    <PageTitle />
    <!-- 平台档前置条件：一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="isPlatformMode" class="scope-hint">
      这里的站点信息、AI 配置与工作流配置都按客户分开存：请先在右上角切到「客户」并选一家，再读、再改。平台档这里不发业务请求。
    </p>
    <div class="admin-card">
      <a-tabs v-model:activeKey="activeTab" type="card">
        <!-- 站点设置 -->
        <a-tab-pane key="site" tab="站点设置">
          <a-form
            ref="siteFormRef"
            :model="siteForm"
            :rules="siteRules"
            :label-col="{ span: 4 }"
            :wrapper-col="{ span: 16 }"
            label-align="left"
          >
            <a-form-item label="站点名称" name="siteName">
              <a-input v-model:value="siteForm.siteName" placeholder="请输入站点名称" />
            </a-form-item>
            <a-form-item label="站点描述" name="siteDescription">
              <a-textarea
                v-model:value="siteForm.siteDescription"
                placeholder="请输入站点描述"
                :auto-size="{ minRows: 3, maxRows: 5 }"
              />
            </a-form-item>
            <a-form-item label="站点Logo" name="logo">
              <a-upload
                v-model:file-list="logoFileList"
                :before-upload="beforeUploadLogo"
                list-type="picture-card"
                :max-count="1"
                accept="image/*"
                :disabled="isPlatformMode"
              >
                <div>
                  <plus-outlined />
                  <div style="margin-top: 8px">上传Logo</div>
                </div>
              </a-upload>
            </a-form-item>
            <a-form-item label="联系邮箱" name="contactEmail">
              <a-input v-model:value="siteForm.contactEmail" placeholder="请输入联系邮箱" />
            </a-form-item>
            <a-form-item label="联系电话" name="contactPhone">
              <a-input v-model:value="siteForm.contactPhone" placeholder="请输入联系电话" />
            </a-form-item>
            <a-form-item label="版权信息" name="copyright">
              <a-input v-model:value="siteForm.copyright" placeholder="请输入版权信息" />
            </a-form-item>
            <a-form-item :wrapper-col="{ offset: 4, span: 16 }">
              <a-space>
                <a-button type="primary" :loading="saving" :disabled="saving || isPlatformMode" @click="saveSiteSettings">
                  保存设置
                </a-button>
                <a-button :disabled="isPlatformMode" @click="resetSiteForm">重置</a-button>
              </a-space>
            </a-form-item>
          </a-form>
        </a-tab-pane>

        <!-- AI配置 -->
        <a-tab-pane key="ai" tab="AI配置">
          <a-form
            ref="aiFormRef"
            :model="aiForm"
            :label-col="{ span: 4 }"
            :wrapper-col="{ span: 16 }"
            label-align="left"
          >
            <a-form-item label="默认模型">
              <a-select v-model:value="aiForm.defaultModel" placeholder="请选择默认模型">
                <a-select-option value="gpt-4">GPT-4</a-select-option>
                <a-select-option value="gpt-3.5-turbo">GPT-3.5 Turbo</a-select-option>
                <a-select-option value="claude-3-opus">Claude 3 Opus</a-select-option>
                <a-select-option value="claude-3-sonnet">Claude 3 Sonnet</a-select-option>
                <a-select-option value="qwen-max">通义千问 Max</a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item label="API Key">
              <a-input-password
                v-model:value="aiForm.apiKey"
                placeholder="请输入API密钥"
                visibility-toggle
              />
            </a-form-item>
            <a-form-item label="API Base URL">
              <a-input v-model:value="aiForm.apiBaseUrl" placeholder="请输入API基础地址" />
            </a-form-item>
            <a-form-item label="默认温度">
              <a-slider
                v-model:value="aiForm.temperature"
                :min="0"
                :max="2"
                :step="0.1"
                :marks="{ 0: '0', 1: '1', 2: '2' }"
              />
              <span class="slider-value">{{ aiForm.temperature }}</span>
            </a-form-item>
            <a-form-item label="最大Token数">
              <a-input-number
                v-model:value="aiForm.maxTokens"
                :min="100"
                :max="128000"
                :step="100"
                style="width: 100%"
              />
            </a-form-item>
            <a-form-item label="启用流式输出">
              <a-switch v-model:checked="aiForm.streamEnabled" />
            </a-form-item>
            <a-form-item label="系统提示词">
              <a-textarea
                v-model:value="aiForm.systemPrompt"
                placeholder="请输入系统提示词"
                :auto-size="{ minRows: 4, maxRows: 8 }"
              />
            </a-form-item>
            <a-form-item :wrapper-col="{ offset: 4, span: 16 }">
              <a-space>
                <a-button type="primary" :loading="saving" :disabled="saving || isPlatformMode" @click="saveAiSettings">
                  保存设置
                </a-button>
                <a-button :loading="testing" :disabled="isPlatformMode" @click="testAiConnection">测试连接</a-button>
              </a-space>
            </a-form-item>
          </a-form>
        </a-tab-pane>

        <!-- 工作流配置 -->
        <a-tab-pane key="workflow" tab="工作流配置">
          <a-form
            ref="workflowFormRef"
            :model="workflowForm"
            :label-col="{ span: 4 }"
            :wrapper-col="{ span: 16 }"
            label-align="left"
          >
            <a-divider orientation="left">关键词采集</a-divider>
            <a-form-item label="采集周期">
              <a-select v-model:value="workflowForm.keywordCrawlInterval">
                <a-select-option value="daily">每天</a-select-option>
                <a-select-option value="weekly">每周</a-select-option>
                <a-select-option value="monthly">每月</a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item label="每次采集数量">
              <a-input-number
                v-model:value="workflowForm.keywordCrawlLimit"
                :min="10"
                :max="1000"
                style="width: 100%"
              />
            </a-form-item>
            <a-form-item label="自动采集">
              <a-switch v-model:checked="workflowForm.autoCrawlEnabled" />
            </a-form-item>

            <a-divider orientation="left">聚类分析</a-divider>
            <a-form-item label="聚类阈值">
              <a-slider
                v-model:value="workflowForm.clusterThreshold"
                :min="0.1"
                :max="1"
                :step="0.05"
                :marks="{ 0.1: '0.1', 0.5: '0.5', 1: '1' }"
              />
              <span class="slider-value">{{ workflowForm.clusterThreshold }}</span>
            </a-form-item>
            <a-form-item label="最小聚类大小">
              <a-input-number
                v-model:value="workflowForm.minClusterSize"
                :min="2"
                :max="100"
                style="width: 100%"
              />
            </a-form-item>

            <a-divider orientation="left">内容生成</a-divider>
            <a-form-item label="自动生成">
              <a-switch v-model:checked="workflowForm.autoGenerateEnabled" />
            </a-form-item>
            <a-form-item label="每日生成上限">
              <a-input-number
                v-model:value="workflowForm.dailyGenerateLimit"
                :min="1"
                :max="100"
                style="width: 100%"
              />
            </a-form-item>
            <a-form-item label="自动审核">
              <a-switch v-model:checked="workflowForm.autoReviewEnabled" />
            </a-form-item>

            <a-divider orientation="left">发布配置</a-divider>
            <a-form-item label="自动发布">
              <a-switch v-model:checked="workflowForm.autoPublishEnabled" />
            </a-form-item>
            <a-form-item label="发布时间">
              <a-time-picker
                v-model:value="workflowForm.publishTime"
                format="HH:mm"
                value-format="HH:mm"
                style="width: 100%"
              />
            </a-form-item>

            <a-form-item :wrapper-col="{ offset: 4, span: 16 }">
              <a-space>
                <a-button type="primary" :loading="saving" :disabled="saving || isPlatformMode" @click="saveWorkflowSettings">
                  保存设置
                </a-button>
                <a-button :disabled="isPlatformMode" @click="resetWorkflowForm">重置</a-button>
              </a-space>
            </a-form-item>
          </a-form>
        </a-tab-pane>
      </a-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { UploadProps } from 'ant-design-vue'
import { adminApi } from '../../api/workspace'
import { imageLibraryApi } from '../../api/article'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import type { SiteSettings, AiSettings, WorkflowSettings } from '../../types/workspace'
import PageTitle from '../../components/PageTitle.vue'
import { createSubmitGuard } from '../../utils/submitGuard'

const authStore = useAuthStore()

/** 这一屏的设置按客户存：平台档（超管没选客户）不发请求、写口全灰 */
const requestedTenantId = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
const isPlatformMode = computed(() => requestedTenantId.value === null)

const activeTab = ref('site')
const saving = ref(false)
// 三个表单各发各的写口（SPEC-UI-9 H2）：一个在途只挡自己那一份，别把另一页的保存也拒了
const siteSaveGuard = createSubmitGuard()
const aiSaveGuard = createSubmitGuard()
const workflowSaveGuard = createSubmitGuard()
const testing = ref(false)
const loading = ref(false)

const siteFormRef = ref()
const aiFormRef = ref()
const workflowFormRef = ref()

const siteForm = reactive({
  siteName: '',
  siteDescription: '',
  logo: '',
  contactEmail: '',
  contactPhone: '',
  copyright: ''
})

const aiForm = reactive({
  defaultModel: 'gpt-4',
  apiKey: '',
  apiBaseUrl: 'https://api.openai.com/v1',
  temperature: 0.7,
  maxTokens: 4096,
  streamEnabled: true,
  systemPrompt: ''
})

const workflowForm = reactive({
  keywordCrawlInterval: 'daily',
  keywordCrawlLimit: 100,
  autoCrawlEnabled: true,
  clusterThreshold: 0.7,
  minClusterSize: 5,
  autoGenerateEnabled: false,
  dailyGenerateLimit: 10,
  autoReviewEnabled: true,
  autoPublishEnabled: false,
  publishTime: undefined as any
})

const logoFileList = ref<UploadProps['fileList']>([])

const siteRules = {
  siteName: [{ required: true, message: '请输入站点名称', trigger: 'blur' }],
  contactEmail: [
    { type: 'email' as const, message: '请输入有效的邮箱地址', trigger: 'blur' }
  ]
}

// 已保存的 0 / false 是合法值，不能用 `x || 默认值` 回显
function pickNumber(value: any, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function pickBoolean(value: any, fallback: boolean): boolean {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'string') return value === 'true' || value === '1'
  return Boolean(value)
}

const uploadingLogo = ref(false)

const beforeUploadLogo: UploadProps['beforeUpload'] = (file) => {
  const isImage = file.type.startsWith('image/')
  if (!isImage) {
    message.error('只能上传图片文件')
    return false
  }
  const isLt2M = file.size / 1024 / 1024 < 2
  if (!isLt2M) {
    message.error('图片大小不能超过 2MB')
    return false
  }
  uploadLogo(file)
  return false
}

const uploadLogo = async (file: File) => {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const tenantId = requestedTenantId.value
  const formData = new FormData()
  formData.append('file', file)
  formData.append('category', 'logo')
  if (tenantId) formData.append('tenantId', String(tenantId))
  uploadingLogo.value = true
  try {
    const res = await imageLibraryApi.upload(formData) as any
    siteForm.logo = res?.url || ''
    logoFileList.value = [{ uid: String(Date.now()), name: file.name, status: 'done', url: siteForm.logo }]
    message.success('Logo 上传成功')
  } catch (error) {
    logoFileList.value = []
    message.error(`Logo 上传失败：${describeHttpError(error)}`)
  } finally {
    uploadingLogo.value = false
  }
}

const fetchSettings = async () => {
  if (isPlatformMode.value) {
    // 平台档没有「这一家」的设置：把上一家留下的值清掉，免得看起来像读到了平台级配置
    siteForm.siteName = ''
    siteForm.siteDescription = ''
    siteForm.logo = ''
    siteForm.contactEmail = ''
    siteForm.contactPhone = ''
    siteForm.copyright = ''
    logoFileList.value = []
    aiForm.defaultModel = 'gpt-4'
    aiForm.apiKey = ''
    aiForm.apiBaseUrl = 'https://api.openai.com/v1'
    aiForm.temperature = 0.7
    aiForm.maxTokens = 4096
    aiForm.streamEnabled = true
    aiForm.systemPrompt = ''
    workflowForm.keywordCrawlInterval = 'daily'
    workflowForm.keywordCrawlLimit = 100
    workflowForm.autoCrawlEnabled = true
    workflowForm.clusterThreshold = 0.7
    workflowForm.minClusterSize = 5
    workflowForm.autoGenerateEnabled = false
    workflowForm.dailyGenerateLimit = 10
    workflowForm.autoReviewEnabled = true
    workflowForm.autoPublishEnabled = false
    workflowForm.publishTime = undefined
    return
  }
  loading.value = true
  try {
    const result = await adminApi.settings.get(requestedTenantId.value ?? undefined) as any

    if (result.site) {
      const site = result.site as any
      siteForm.siteName = site.name || site.siteName || ''
      siteForm.siteDescription = site.description || site.siteDescription || ''
      siteForm.logo = site.logo || ''
      logoFileList.value = siteForm.logo
        ? [{ uid: 'current-logo', name: '站点Logo', status: 'done', url: siteForm.logo }]
        : []
      siteForm.contactEmail = site.contactEmail || ''
      siteForm.contactPhone = site.contactPhone || ''
      siteForm.copyright = site.copyright || ''
    }

    if (result.ai) {
      const ai = result.ai as any
      aiForm.defaultModel = ai.defaultModel || ai.default_model || 'gpt-4'
      aiForm.apiKey = ai.apiKey || ai.api_key || ''
      aiForm.apiBaseUrl = ai.apiBaseUrl || ai.api_base_url || 'https://api.openai.com/v1'
      aiForm.temperature = pickNumber(ai.temperature, 0.7)
      aiForm.maxTokens = pickNumber(ai.maxTokens, 4096)
      aiForm.streamEnabled = pickBoolean(ai.streamEnabled ?? ai.stream_enabled, false)
      aiForm.systemPrompt = ai.systemPrompt || ai.system_prompt || ''
    }

    if (result.workflow) {
      const wf = result.workflow as any
      workflowForm.keywordCrawlInterval = wf.keywordCrawlInterval || wf.keyword_crawl_interval || 'daily'
      workflowForm.keywordCrawlLimit = pickNumber(wf.keywordCrawlLimit ?? wf.keyword_crawl_limit, 100)
      workflowForm.autoCrawlEnabled = pickBoolean(wf.autoCrawlEnabled ?? wf.auto_crawl_enabled, false)
      workflowForm.clusterThreshold = pickNumber(wf.clusterThreshold ?? wf.cluster_threshold, 0.7)
      workflowForm.minClusterSize = pickNumber(wf.minClusterSize ?? wf.min_cluster_size, 5)
      workflowForm.autoGenerateEnabled = pickBoolean(wf.autoGenerateEnabled ?? wf.auto_generate_enabled, false)
      workflowForm.dailyGenerateLimit = pickNumber(wf.dailyGenerateLimit ?? wf.daily_generate_limit, 10)
      workflowForm.autoReviewEnabled = pickBoolean(wf.autoReviewEnabled ?? wf.auto_review_enabled, false)
      workflowForm.autoPublishEnabled = pickBoolean(wf.autoPublishEnabled ?? wf.auto_publish_enabled, false)
      workflowForm.publishTime = wf.publishTime || wf.publish_time || undefined
    }
  } catch (error: any) {
    message.error(error.message || '获取系统设置失败')
  } finally {
    loading.value = false
  }
}

const saveSiteSettings = async () => {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  await siteSaveGuard.run(async () => {
    try {
      await siteFormRef.value?.validate()
      saving.value = true

      const siteData: SiteSettings = {
        name: siteForm.siteName,
        description: siteForm.siteDescription,
        logo: siteForm.logo,
        contactEmail: siteForm.contactEmail,
        contactPhone: siteForm.contactPhone,
        copyright: siteForm.copyright
      }

      await adminApi.settings.update(
        { site: siteData },
        requestedTenantId.value ?? undefined
      )

      message.success('站点设置保存成功')
    } catch (error: any) {
      if (error.errorFields) {
        message.error('表单验证失败')
      } else {
        message.error(error.message || '保存失败')
      }
    } finally {
      saving.value = false
    }
  })
}

const resetSiteForm = () => {
  siteFormRef.value?.resetFields()
}

const saveAiSettings = async () => {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  await aiSaveGuard.run(async () => {
    try {
      saving.value = true

      const aiData: AiSettings = {
        defaultModel: aiForm.defaultModel,
        apiKey: aiForm.apiKey,
        apiBaseUrl: aiForm.apiBaseUrl,
        temperature: aiForm.temperature,
        maxTokens: aiForm.maxTokens,
        streamEnabled: aiForm.streamEnabled,
        systemPrompt: aiForm.systemPrompt
      }

      await adminApi.settings.update(
        { ai: aiData },
        requestedTenantId.value ?? undefined
      )

      message.success('AI配置保存成功')
    } catch (error: any) {
      message.error(error.message || '保存失败')
    } finally {
      saving.value = false
    }
  })
}

const testAiConnection = async () => {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  try {
    testing.value = true

    const aiConfig = {
      defaultModel: aiForm.defaultModel,
      apiKey: aiForm.apiKey,
      apiBaseUrl: aiForm.apiBaseUrl
    }

    const result = await adminApi.settings.testAiConnection(
      aiConfig,
      requestedTenantId.value ?? undefined
    ) as any

    if (result.success) {
      message.success(result.message || '连接测试成功')
    } else {
      message.error(result.message || '连接测试失败')
    }
  } catch (error: any) {
    message.error(error.message || '连接测试失败')
  } finally {
    testing.value = false
  }
}

const saveWorkflowSettings = async () => {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  await workflowSaveGuard.run(async () => {
    try {
      saving.value = true

      const workflowData: WorkflowSettings = {
        keywordCrawlInterval: workflowForm.keywordCrawlInterval,
        keywordCrawlLimit: workflowForm.keywordCrawlLimit,
        autoCrawlEnabled: workflowForm.autoCrawlEnabled,
        clusterThreshold: workflowForm.clusterThreshold,
        minClusterSize: workflowForm.minClusterSize,
        autoGenerateEnabled: workflowForm.autoGenerateEnabled,
        dailyGenerateLimit: workflowForm.dailyGenerateLimit,
        autoReviewEnabled: workflowForm.autoReviewEnabled,
        autoPublishEnabled: workflowForm.autoPublishEnabled,
        publishTime: workflowForm.publishTime
      }

      await adminApi.settings.update(
        { workflow: workflowData },
        requestedTenantId.value ?? undefined
      )

      message.success('工作流配置保存成功')
    } catch (error: any) {
      message.error(error.message || '保存失败')
    } finally {
      saving.value = false
    }
  })
}

const resetWorkflowForm = () => {
  workflowFormRef.value?.resetFields()
}

// 顶栏切客户不会重挂这一屏：盯着「这次请求会打到哪一家」，切过去之后表单要跟着换成那一家的
watch(requestedTenantId, () => {
  fetchSettings()
})

onMounted(() => {
  fetchSettings()
})
</script>

<style scoped lang="less">
/* 前置条件说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}
.system-settings {

  .scope-alert {
    margin-bottom: 16px;
  }

  h3 {
    margin: 0 0 20px;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
  }

  .slider-value {
    margin-left: 16px;
    color: var(--admin-primary);
    font-weight: 500;
  }
}

:deep(.ant-tabs-content-holder) {
  padding-top: 24px;
}
</style>
