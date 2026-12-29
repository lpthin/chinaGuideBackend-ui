<template>
  <div class="embedding-config-page admin-page">
    <PageTitle />
    <!-- 「这一套归谁」的口径已搬进引导机器人（SPEC-UI-11 R-6）：首访说一句，全文在页头问号里 -->
    <a-spin :spinning="loading">
      <!-- 指标四片（SPEC 批3）：统计卡统一 .admin-kpi——文档蓝（主）、分片/模型走 AI 紫（AI/模型类
           的新立分类色）、维度中性；.stat-value 类名保留，守卫测试按它取读数 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--primary">
            <div class="stat-value">{{ stats.processedDocs }}</div>
            <div class="stat-title">已向量化文档（全部客户合计）</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--ai">
            <div class="stat-value">{{ stats.vectorChunks }}</div>
            <div class="stat-title">向量分片数（全部客户合计）</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi admin-kpi--ai">
            <div class="stat-value model-value">{{ currentModelName }}</div>
            <div class="stat-title">Embedding 模型</div>
          </div>
        </a-col>
        <a-col :span="6">
          <div class="admin-kpi">
            <div class="stat-value">{{ form.dimension || '-' }}</div>
            <div class="stat-title">向量维度</div>
          </div>
        </a-col>
      </a-row>

      <a-row :gutter="24">
        <a-col :span="12">
          <a-card title="文档分块策略" :bordered="false">
            <a-form layout="vertical" :model="form">
              <a-form-item label="分块策略">
                <a-select v-model:value="form.chunkStrategy" style="width: 100%">
                  <a-select-option value="fixed">固定大小分块</a-select-option>
                  <a-select-option value="semantic">语义分块</a-select-option>
                  <a-select-option value="structure">按文档结构分块</a-select-option>
                </a-select>
              </a-form-item>

              <a-form-item label="分块大小（Token）">
                <a-slider v-model:value="form.chunkSize" :min="128" :max="4096" :step="128" />
                <div class="param-value">{{ form.chunkSize }} Token</div>
              </a-form-item>

              <a-form-item label="重叠大小（Token）">
                <a-slider v-model:value="form.chunkOverlap" :min="0" :max="512" :step="32" />
                <div class="param-value">{{ form.chunkOverlap }} Token</div>
              </a-form-item>

              <a-form-item label="分块分隔符">
                <a-select v-model:value="form.separator" style="width: 100%">
                  <a-select-option value="\n\n">段落分隔符 (\n\n)</a-select-option>
                  <a-select-option value="\n">换行符 (\n)</a-select-option>
                  <a-select-option value="。">句号 (。)</a-select-option>
                  <a-select-option value="；">分号 (；)</a-select-option>
                  <a-select-option value="！">感叹号 (！)</a-select-option>
                  <a-select-option value="？">问号 (？)</a-select-option>
                </a-select>
              </a-form-item>

              <!-- 语义分块这一档的说明只占一行灰字，不占色块（SPEC-UI-11 B 类） -->
              <p v-if="form.chunkStrategy === 'semantic'" class="scope-hint">
                语义分块按语义相似度切，保留语义完整性，分块大小不固定；推荐用于知识库问答场景。
              </p>
            </a-form>
          </a-card>
        </a-col>

        <a-col :span="12">
          <a-card title="向量化模型配置" :bordered="false">
            <a-form layout="vertical" :model="form">
              <a-form-item label="Embedding 模型">
                <a-select v-model:value="form.embeddingModelId" style="width: 100%" placeholder="选择已配置的 Embedding 模型" allow-clear>
                  <a-select-option v-for="model in embeddingModels" :key="model.id" :value="model.id">
                    <div class="model-option">
                      <span class="model-name">
                        {{ model.modelName || model.name }}
                        <a-tag v-if="model.isDefault" color="blue" style="margin-left: 6px">默认</a-tag>
                      </span>
                      <span class="model-desc">{{ model.provider }} · {{ model.name }}</span>
                    </div>
                  </a-select-option>
                </a-select>
                <div v-if="!embeddingModels.length" class="empty-hint">
                  暂无 Embedding 类型模型，请先在「模型配置」中创建。
                </div>
              </a-form-item>

              <a-form-item label="向量维度">
                <a-select v-model:value="form.dimension" style="width: 100%">
                  <a-select-option :value="768">768 维 (小型模型)</a-select-option>
                  <a-select-option :value="1024">1024 维 (bge-m3 / text-embedding-v2)</a-select-option>
                  <a-select-option :value="1536">1536 维 (ada-002)</a-select-option>
                  <a-select-option :value="2048">2048 维 (超大型模型)</a-select-option>
                </a-select>
              </a-form-item>
            </a-form>
          </a-card>

          <a-card title="分块效果预览" :bordered="false" style="margin-top: 16px">
            <a-textarea
              v-model:value="previewText"
              :rows="6"
              placeholder="在此粘贴示例文本，查看分块效果..."
              style="margin-bottom: 16px"
            />
            <a-button type="primary" @click="runPreview" :loading="previewLoading" :disabled="previewLoading">
              <EyeOutlined /> 预览分块效果
            </a-button>

            <div v-if="previewResults.length" style="margin-top: 16px">
              <a-statistic
                title="预计分块数量"
                :value="previewResults.length"
                style="margin-bottom: 16px; display: inline-block"
              />
              <a-collapse v-model:activeKey="activePreviewKey">
                <a-collapse-panel
                  v-for="(chunk, index) in previewResults"
                  :key="index"
                  :header="'分块 ' + (index + 1) + ' (' + chunk.tokens + ' Token)'"
                >
                  <p style="white-space: pre-wrap; margin: 0">{{ chunk.text }}</p>
                </a-collapse-panel>
              </a-collapse>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <div class="action-bar">
        <a-space>
          <a-button @click="handleReset">重置为默认值</a-button>
          <a-button type="primary" :loading="saving" :disabled="saving" @click="handleSave">保存配置</a-button>
        </a-space>
      </div>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import { EyeOutlined } from '@ant-design/icons-vue'
import { embeddingConfigApi, modelConfigApi, aiGenerateApi } from '../../api/ai-model'
import type { ModelConfig, EmbeddingConfigForm } from '../../types/ai-model'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

// M-P102（2026-11-01 拍板）：向量化配置并成平台一份，这一屏不再问「在看哪一家客户」。
// 后端那三支口也不再收 tenantId，请求里带着只是一个不起作用的数。

const loading = ref(false)
const saving = ref(false)
const previewLoading = ref(false)
const activePreviewKey = ref<number[]>([])

const stats = reactive({
  processedDocs: 0,
  vectorChunks: 0,
})

function defaultForm(): EmbeddingConfigForm {
  return {
    chunkStrategy: 'fixed',
    chunkSize: 512,
    chunkOverlap: 50,
    separator: '\n\n',
    enableSemanticChunk: false,
    embeddingModelId: undefined,
    dimension: 1024,
  }
}

const form = reactive<EmbeddingConfigForm>(defaultForm())

const previewText = ref('')
const previewResults = ref<{ text: string; tokens: number; size: number }[]>([])

const embeddingModels = ref<ModelConfig[]>([])

const currentModelName = computed(() => {
  const model = embeddingModels.value.find(m => m.id === form.embeddingModelId)
  return model?.modelName || model?.name || '未配置'
})

// ===== 主配置加载/保存 =====

async function loadConfig() {
  const config = await embeddingConfigApi.get()
  Object.assign(form, defaultForm(), {
    chunkStrategy: config.chunkStrategy || 'fixed',
    chunkSize: config.chunkSize || 512,
    chunkOverlap: config.chunkOverlap ?? 50,
    separator: config.separator || '\n\n',
    embeddingModelId: config.embeddingModelId ?? undefined,
    dimension: config.dimension || 1024,
  })
}

async function loadStats() {
  const result = await embeddingConfigApi.stats()
  stats.processedDocs = result.processedDocs
  stats.vectorChunks = result.vectorChunks
}

async function loadEmbeddingModels() {
  const result = await modelConfigApi.list({ page: 1, size: 100 })
  embeddingModels.value = (result.records || []).filter(
    m => ((m.modelType || '') as string).toLowerCase().includes('embedding')
  )
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadConfig(), loadEmbeddingModels(), loadStats()])
  } catch (error) {
    logError('ai/embedding-config-view', '加载向量化配置失败:', error)
    message.error('加载向量化配置失败')
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  const payload: EmbeddingConfigForm = {
    chunkStrategy: form.chunkStrategy,
    chunkSize: form.chunkSize,
    chunkOverlap: form.chunkOverlap,
    separator: form.separator,
    enableSemanticChunk: form.chunkStrategy === 'semantic',
    embeddingModelId: form.embeddingModelId,
    dimension: form.dimension,
  }
  saving.value = true
  try {
    await embeddingConfigApi.update(payload)
    message.success('配置保存成功')
    await loadStats()
  } catch (error: any) {
    logError('ai/embedding-config-view', '保存配置失败:', error)
    message.error(error?.message || '保存配置失败')
  } finally {
    saving.value = false
  }
}

function handleReset() {
  Object.assign(form, defaultForm())
  message.info('已重置为默认值（未保存）')
}

// ===== 分块预览 =====

async function runPreview() {
  if (!previewText.value.trim()) {
    message.warning('请先输入示例文本')
    return
  }
  previewLoading.value = true
  try {
    const chunks = await aiGenerateApi.chunkPreview({
      content: previewText.value,
      chunkSize: form.chunkSize,
      overlap: form.chunkOverlap,
    })
    previewResults.value = chunks
    activePreviewKey.value = [0]
    message.success('分块预览完成')
  } catch (error: any) {
    logError('ai/embedding-config-view', '分块预览失败:', error)
    message.error(error?.message || '分块预览失败，请重试')
  } finally {
    previewLoading.value = false
  }
}

onMounted(() => {
  // 平台共用口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['ai.embedding.pool']
  robot.announce(
    { key: 'ai.embedding.pool', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void loadAll()
})
</script>

<style scoped lang="less">
/* 字段说明：一行灰字，不占色块（SPEC-UI-11 B 类）；灰阶走 tokens（SPEC 批3） */
.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.embedding-config-page {
  width: 100%;
  padding-bottom: 80px;

  /* 卡片骨架（SPEC 批3）：四块配置 a-card 收进 .admin-card 的圆角 + 描边 */
  :deep(.ant-card) {
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
  }

  /* .admin-kpi 的数字位由 .stat-value 承担（类名是守卫测试的取数口） */
  .admin-kpi .stat-value {
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    font-variant-numeric: var(--admin-font-nums);
    color: var(--admin-text-primary);
  }

  .admin-kpi--primary .stat-value {
    color: var(--admin-primary);
  }

  .admin-kpi--ai .stat-value {
    color: var(--admin-ai-text);
  }
}

.pool-alert {
  margin-bottom: 16px;
}

.stat-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
  margin-top: 4px;
}

.model-value {
  font-size: var(--admin-font-size-title);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 滑杆当前值：主色高亮（这一屏的「状态色」之一），色值走 tokens */
.param-value {
  text-align: center;
  color: var(--admin-primary);
  font-weight: 500;
  font-size: var(--admin-font-size-body);
  margin-top: 8px;
  font-variant-numeric: var(--admin-font-nums);
}

.model-option {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.model-name {
  font-weight: 500;
}

.model-desc {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.empty-hint {
  margin-top: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-warning-text);
}

.action-bar {
  position: fixed;
  bottom: 0;
  left: 240px;
  right: 0;
  background: var(--admin-surface);
  padding: 16px 24px;
  border-top: 1px solid var(--admin-border-soft);
  display: flex;
  justify-content: flex-end;
  z-index: 100;
}
</style>
