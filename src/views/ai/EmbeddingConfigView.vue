<template>
  <div class="embedding-config-page admin-page">
    <PageTitle />
    <!-- 「这一套归谁」的口径已搬进引导机器人（SPEC-UI-11 R-6）：首访说一句，全文在页头问号里 -->
    <a-spin :spinning="loading">
      <!-- 页头第 1 层：一句状态摘要（已就绪 / 未测试 + 保存状态）+ 右上唯一蓝色主按钮「保存配置」 -->
      <div class="embed-head">
        <div class="embed-head__summary">
          <span class="status-chip" :class="`status-chip--${statusTone}`">
            <span class="status-chip__dot" aria-hidden="true"></span>
            {{ statusLabel }}
          </span>
          <Transition name="fade-check">
            <CheckOutlined v-if="showSavedCheck" class="embed-head__check" />
          </Transition>
          <span class="embed-head__sentence" :title="summarySentence">{{ summarySentence }}</span>
        </div>
        <!-- 这一屏唯一的蓝色实心主按钮 -->
        <a-button type="primary" :loading="saving" :disabled="saving" @click="handleSave">保存配置</a-button>
      </div>

      <!-- 指标四片（SPEC 批3）：统计卡统一 .admin-kpi——文档蓝（主）、分片/模型走 AI 紫（AI/模型类
           的新立分类色）、维度中性；.stat-value 类名保留，守卫测试按它取读数 -->
      <div class="metric-grid">
        <div class="metric-card admin-kpi">
          <div class="metric-card__main">
            <div class="metric-card__icon metric-card__icon--blue" aria-hidden="true"><FileTextOutlined /></div>
            <div class="metric-card__info">
              <div class="stat-value">{{ stats.processedDocs }}</div>
              <div class="stat-title">已向量化文档（全部客户合计）</div>
            </div>
          </div>
        </div>
        <div class="metric-card admin-kpi">
          <div class="metric-card__main">
            <div class="metric-card__icon metric-card__icon--indigo" aria-hidden="true"><PartitionOutlined /></div>
            <div class="metric-card__info">
              <div class="stat-value">{{ stats.vectorChunks }}</div>
              <div class="stat-title">向量分片数（全部客户合计）</div>
            </div>
          </div>
        </div>
        <div class="metric-card admin-kpi">
          <div class="metric-card__main">
            <div class="metric-card__icon metric-card__icon--indigo" aria-hidden="true"><ApiOutlined /></div>
            <div class="metric-card__info">
              <div class="stat-value model-value">{{ currentModelName }}</div>
              <div class="stat-title">Embedding 模型</div>
            </div>
          </div>
        </div>
        <div class="metric-card admin-kpi">
          <div class="metric-card__main">
            <div class="metric-card__icon metric-card__icon--neutral" aria-hidden="true"><ExperimentOutlined /></div>
            <div class="metric-card__info">
              <div class="stat-value">{{ form.dimension || '-' }}</div>
              <div class="stat-title">向量维度</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 第 2 层：单张分组配置卡（纯白不透明，不做玻璃）：模型 / 分块大小与重叠 / 高级参数折叠 / 分块效果预览 -->
      <UiCard class="config-card" padding="none">
        <template #header>
          <div class="config-card__head">
            <div class="panel-title-group">
              <h3 class="panel-title">当前向量化配置</h3>
              <p class="panel-sub">平台只此一份：改完点右上角「保存配置」才会写回去。</p>
            </div>
            <!-- 次要操作一组：测试连接 / 重建索引 / 重置为默认值，全是默认或文字按钮，不抢右上角那一个主按钮 -->
            <div class="secondary-actions">
              <a-button :loading="testing" :disabled="testing" @click="handleTestConnection">
                <template #icon><ApiOutlined /></template>
                测试连接
              </a-button>
              <a-button @click="rebuildSheetOpen = true">
                <template #icon><ReloadOutlined /></template>
                重建索引
              </a-button>
              <a-button @click="handleReset">重置为默认值</a-button>
            </div>
          </div>
        </template>

        <!-- 分组一：当前向量化模型 -->
        <section class="config-section">
          <h4 class="config-section__title">当前向量化模型</h4>
          <div class="field-row">
            <div class="field-row__label">Embedding 模型</div>
            <div class="field-row__control">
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
            </div>
          </div>

          <div class="field-row">
            <div class="field-row__label">向量维度</div>
            <div class="field-row__control">
              <a-select v-model:value="form.dimension" style="width: 100%">
                <a-select-option :value="768">768 维 (小型模型)</a-select-option>
                <a-select-option :value="1024">1024 维 (bge-m3 / text-embedding-v2)</a-select-option>
                <a-select-option :value="1536">1536 维 (ada-002)</a-select-option>
                <a-select-option :value="2048">2048 维 (超大型模型)</a-select-option>
              </a-select>
            </div>
          </div>
        </section>

        <!-- 分组二：分块大小与重叠（首屏就摆的两档主参数） -->
        <section class="config-section">
          <h4 class="config-section__title">分块大小与重叠</h4>
          <div class="field-row">
            <div class="field-row__label">分块大小（Token）</div>
            <div class="field-row__control">
              <a-slider v-model:value="form.chunkSize" :min="128" :max="4096" :step="128" />
              <div class="param-value">{{ form.chunkSize }} Token</div>
            </div>
          </div>

          <div class="field-row">
            <div class="field-row__label">重叠大小（Token）</div>
            <div class="field-row__control">
              <a-slider v-model:value="form.chunkOverlap" :min="0" :max="512" :step="32" />
              <div class="param-value">{{ form.chunkOverlap }} Token</div>
            </div>
          </div>
        </section>

        <!-- 高级参数折叠：分块策略与分隔符平时收起，不让整页变成 20 个字段平铺 -->
        <details class="config-fold">
          <summary class="config-fold__summary">高级参数（分块策略 / 分隔符）</summary>
          <div class="config-fold__body">
            <div class="field-row">
              <div class="field-row__label">分块策略</div>
              <div class="field-row__control">
                <a-select v-model:value="form.chunkStrategy" style="width: 100%">
                  <a-select-option value="fixed">固定大小分块</a-select-option>
                  <a-select-option value="semantic">语义分块</a-select-option>
                  <a-select-option value="structure">按文档结构分块</a-select-option>
                </a-select>
              </div>
            </div>

            <div class="field-row">
              <div class="field-row__label">分块分隔符</div>
              <div class="field-row__control">
                <a-select v-model:value="form.separator" style="width: 100%">
                  <a-select-option value="\n\n">段落分隔符 (\n\n)</a-select-option>
                  <a-select-option value="\n">换行符 (\n)</a-select-option>
                  <a-select-option value="。">句号 (。)</a-select-option>
                  <a-select-option value="；">分号 (；)</a-select-option>
                  <a-select-option value="！">感叹号 (！)</a-select-option>
                  <a-select-option value="？">问号 (？)</a-select-option>
                </a-select>
              </div>
            </div>

            <!-- 语义分块这一档的说明只占一行灰字，不占色块（SPEC-UI-11 B 类） -->
            <p v-if="form.chunkStrategy === 'semantic'" class="scope-hint">
              语义分块按语义相似度切，保留语义完整性，分块大小不固定；推荐用于知识库问答场景。
            </p>
          </div>
        </details>

        <!-- 分组三：分块效果预览（这一屏的「测试」口）；分块明细与历史测试记录收进右侧抽屉 -->
        <section class="config-section">
          <div class="config-section__head">
            <h4 class="config-section__title">分块效果预览</h4>
            <a-button type="link" size="small" @click="historyDrawerOpen = true">历史测试记录</a-button>
          </div>
          <a-textarea
            v-model:value="previewText"
            :rows="6"
            placeholder="在此粘贴示例文本，查看分块效果..."
            class="preview-input"
          />
          <div class="preview-actions">
            <a-button @click="runPreview" :loading="previewLoading" :disabled="previewLoading">
              <EyeOutlined /> 预览分块效果
            </a-button>
            <div v-if="previewResults.length" class="preview-result">
              <a-statistic title="预计分块数量" :value="previewResults.length" />
              <a-button type="link" size="small" @click="historyDrawerOpen = true">查看分块明细</a-button>
            </div>
          </div>
        </section>
      </UiCard>

      <!-- 第 3 层：索引重建的确认与进度只占一层玻璃 Sheet；这一屏不做假进度 -->
      <UiSheet
        v-model:open="rebuildSheetOpen"
        title="重建索引"
        :width="480"
        confirm-text="关闭"
        :show-cancel="false"
      >
        <p class="sheet-text">
          重建索引会按当前的分块大小（{{ form.chunkSize }} Token）与重叠（{{ form.chunkOverlap }} Token），把全部客户已入库的文档重新切分并重算向量分片；重建期间旧分片继续可查，完成后新分片一次性替换。
        </p>
        <div class="sheet-notice">
          <strong class="sheet-notice__title">这一屏不能真正发起重建</strong>
          <p class="sheet-notice__text">
            向量化配置这一族接口目前只有读取配置、保存配置与向量化统计三支，没有重建索引入口；分块预览也只切文本、不落库。所以这里不造一个点了没有反应的进度条，等后端补上能回传进度的接口再接。
          </p>
        </div>
      </UiSheet>

      <!-- 第 3 层：分块明细与本次会话的测试记录进右侧玻璃抽屉 -->
      <UiDrawer v-model:open="historyDrawerOpen" title="测试记录" :subtitle="historySubtitle" :width="440">
        <section class="record-block">
          <h4 class="record-block__title">最近一次分块预览</h4>
          <a-collapse v-if="previewResults.length" v-model:activeKey="activePreviewKey">
            <a-collapse-panel
              v-for="(chunk, index) in previewResults"
              :key="index"
              :header="'分块 ' + (index + 1) + ' (' + chunk.tokens + ' Token)'"
            >
              <p class="chunk-text">{{ chunk.text }}</p>
            </a-collapse-panel>
          </a-collapse>
          <p v-else class="record-empty">
            还没有预览结果：在「分块效果预览」里粘贴示例文本，点「预览分块效果」后这里会列出每一块。
          </p>
        </section>

        <section class="record-block">
          <h4 class="record-block__title">本次会话的测试记录</h4>
          <ul v-if="testHistory.length" class="record-list">
            <li v-for="item in testHistory" :key="item.id" class="record-item">
              <span class="record-item__dot" :class="item.ok ? 'is-ok' : 'is-fail'" aria-hidden="true"></span>
              <div class="record-item__main">
                <span class="record-item__label">{{ item.label }} · {{ item.ok ? '通过' : '未通过' }}</span>
                <span class="record-item__detail">{{ item.detail }}</span>
              </div>
              <span class="record-item__time">{{ item.at }}</span>
            </li>
          </ul>
          <p v-else class="record-empty">
            本次会话还没有测试过：点「测试连接」或「预览分块效果」，结果会记在这里。
          </p>
        </section>
      </UiDrawer>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  EyeOutlined,
  CheckOutlined,
  ApiOutlined,
  ReloadOutlined,
  FileTextOutlined,
  PartitionOutlined,
  ExperimentOutlined,
} from '@ant-design/icons-vue'
import { embeddingConfigApi, modelConfigApi, aiGenerateApi } from '../../api/ai-model'
import type { ModelConfig, EmbeddingConfigForm } from '../../types/ai-model'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSheet, UiDrawer } from '../../components/ui'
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

// ===== 纯展示层状态：页头状态摘要、重建 Sheet、测试记录抽屉用，不参与任何取数与保存口径 =====

/** 已保存配置的快照：只用来算「有没有未保存的修改」，业务逻辑不读它 */
const savedSnapshot = ref(JSON.stringify(form))
/** 本次会话里保存成功过（页头对勾淡入用） */
const savedAt = ref(false)
/** 测试连接加载态与最近一次结果（「已就绪 / 未测试」只认真正跑过的连接测试） */
const testing = ref(false)
const testResult = ref<{ success: boolean; message: string; responseTime: number; dimension?: number } | null>(null)
const rebuildSheetOpen = ref(false)
const historyDrawerOpen = ref(false)

interface TestHistoryEntry {
  id: number
  at: string
  label: string
  detail: string
  ok: boolean
}

const testHistory = ref<TestHistoryEntry[]>([])
let historySeq = 0

function pushTestHistory(label: string, ok: boolean, detail: string) {
  const at = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  testHistory.value.unshift({ id: ++historySeq, at, label, detail, ok })
  if (testHistory.value.length > 20) testHistory.value.length = 20
}

const isDirty = computed(() => JSON.stringify(form) !== savedSnapshot.value)

const statusTone = computed<'ready' | 'failed' | 'untested'>(() => {
  if (!testResult.value) return 'untested'
  return testResult.value.success ? 'ready' : 'failed'
})

const statusLabel = computed(() => {
  if (testing.value) return '测试中'
  if (!testResult.value) return '未测试'
  return testResult.value.success ? '已就绪' : '未就绪'
})

/** 保存成功后的对勾：表单又改过就收起来，免得对着改过的表单念「已保存」 */
const showSavedCheck = computed(() => savedAt.value && !isDirty.value)

const summarySentence = computed(() => {
  const saved = isDirty.value ? '有未保存的修改' : '与已保存配置一致'
  const model = `当前模型 ${currentModelName.value} · ${form.dimension || '-'} 维 · 分块 ${form.chunkSize} / 重叠 ${form.chunkOverlap}`
  const tested = testResult.value
    ? ` · ${testResult.value.success ? '最近测试通过' : '最近测试未通过'}：${testResult.value.message}（${testResult.value.responseTime}ms${
        testResult.value.dimension ? ` · 实测维度 ${testResult.value.dimension}` : ''
      }）`
    : ''
  return `${saved} · ${model}${tested}`
})

const historySubtitle = computed(
  () => `最近一次预览 ${previewResults.value.length} 块 · 本次会话记录 ${testHistory.value.length} 条`
)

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
  // 读回来的这一份就是「已保存」的基线，页头的保存状态按它比
  savedSnapshot.value = JSON.stringify(form)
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
  savedAt.value = false
  try {
    await embeddingConfigApi.update(payload)
    message.success('配置保存成功')
    // 写回去的就是屏上这一份：基线跟着换掉，对勾淡入一次
    savedSnapshot.value = JSON.stringify(form)
    savedAt.value = true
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
  // 参数回到默认值后，上一次的连接测试结果不再代表屏上这一份
  testResult.value = null
  message.info('已重置为默认值（未保存）')
}

// ===== 测试连接 =====

/**
 * 测试当前选中的 Embedding 模型能不能真的出向量：走「模型配置」那一屏同一支
 * /ai/model-configs/{id}/test，后端对 embedding 行发的是 /embeddings 探测并回传 dimension。
 * 这一发不写库、不改配置，结果只落到页头状态与测试记录抽屉。
 */
async function handleTestConnection() {
  const modelId = form.embeddingModelId
  if (!modelId) {
    message.warning('请先选择 Embedding 模型')
    return
  }
  testing.value = true
  try {
    const result = await modelConfigApi.test(modelId)
    if (result?.success) {
      testResult.value = {
        success: true,
        message: result.message,
        responseTime: result.responseTime,
        dimension: result.dimension,
      }
      message.success(`连接测试通过！耗时：${result.responseTime}ms`)
    } else {
      const reason = result?.message || '后端未回结果'
      testResult.value = { success: false, message: reason, responseTime: result?.responseTime ?? 0 }
      message.error(`连接测试不通过：${reason}`)
    }
    pushTestHistory(
      '连接测试',
      Boolean(result?.success),
      `模型 ${currentModelName.value}${result?.dimension ? ` · 实测维度 ${result.dimension}` : ''} · 耗时 ${result?.responseTime ?? 0}ms`
    )
  } catch (error: any) {
    const reason = error?.message || '连接测试失败'
    logError('ai/embedding-config-view', '测试连接失败:', error)
    testResult.value = { success: false, message: reason, responseTime: 0 }
    message.error(reason)
    pushTestHistory('连接测试', false, `模型 ${currentModelName.value} · ${reason}`)
  } finally {
    testing.value = false
  }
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
    pushTestHistory('分块预览', true, `分块 ${form.chunkSize} / 重叠 ${form.chunkOverlap} · 切成 ${chunks.length} 块`)
  } catch (error: any) {
    logError('ai/embedding-config-view', '分块预览失败:', error)
    message.error(error?.message || '分块预览失败，请重试')
    pushTestHistory('分块预览', false, `分块 ${form.chunkSize} / 重叠 ${form.chunkOverlap} · ${error?.message || '分块预览失败'}`)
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
/* 这一屏只读 --ui-* 令牌：内容卡片纯白不透明，玻璃只出现在 Sheet / 抽屉上 */
.embedding-config-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding-bottom: 24px;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  /* .admin-kpi 的数字位由 .stat-value 承担（类名是守卫测试的取数口） */
  .admin-kpi .stat-value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.025em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

/* ── 页头：一句状态摘要 + 右上唯一主按钮 ── */
.embed-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;

  &__summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  &__check {
    flex: none;
    font-size: 12px;
    color: var(--ui-green-text);
  }

  &__sentence {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
    font-variant-numeric: tabular-nums;
  }

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }
}

.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  flex: none;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill-hover);
  color: var(--ui-label-2);

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  &--ready {
    color: var(--ui-green-text);
  }

  &--failed {
    color: var(--ui-danger-text);
  }

  &--untested {
    color: var(--ui-orange-text);
  }
}

/* 保存成功的对勾：淡入 + 轻微上移（动效清单 ④） */
.fade-check-enter-active,
.fade-check-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.fade-check-enter-from,
.fade-check-leave-to {
  opacity: 0;
  transform: translateY(3px) scale(0.86);
}

/* ── 顶部四张纯白指标卡（.admin-kpi 的旧材质被这一层按令牌覆盖） ── */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.metric-card {
  padding: 13px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-left-width: 1px;
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__main {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
  }

  &__info {
    min-width: 0;
  }

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--ui-radius-pill);
    font-size: 17px;

    &--blue {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
    }

    &--indigo {
      color: var(--ui-accent-text);
      background: var(--ui-fill-hover);
    }

    &--neutral {
      color: var(--ui-label-2);
      background: var(--ui-fill-hover);
    }
  }
}

.stat-title {
  margin-top: 2px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.model-value {
  font-size: var(--ui-font-metric);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── 面板题（配置卡） ── */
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

/* ── 单张分组配置卡：纯白、不透明、不模糊 ── */
.config-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    padding: 13px 18px 11px;
    margin-bottom: 0;
  }
}

.config-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  width: 100%;
}

.secondary-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }
}

.config-section {
  padding: 14px 18px 16px;
  border-top: 1px solid var(--ui-hairline);

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__title {
    margin: 0 0 6px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    color: var(--ui-label);
  }
}

/* 设置行：label 左 / 控件右，说明只用 12px 辅助字 */
.field-row {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
  padding: 10px 0;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  &__label {
    padding-top: 6px;
    font-size: var(--ui-font-body);
    color: var(--ui-label);
  }

  &__control {
    min-width: 0;
  }
}

/* 滑杆当前值：主色高亮（这一屏的「状态色」之一），色值走令牌 */
.param-value {
  margin-top: 6px;
  color: var(--ui-accent-text);
  font-weight: 500;
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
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
  font-size: var(--ui-font-micro);
  color: var(--ui-label-2);
}

.empty-hint {
  margin-top: 8px;
  font-size: var(--ui-font-caption);
  color: var(--ui-orange-text);
}

/* 字段说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 4px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 高级参数折叠（原生 details，收起时不占首屏） ── */
.config-fold {
  padding: 12px 18px 4px;
  border-top: 1px solid var(--ui-hairline);

  &__summary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-right: 1.5px solid var(--ui-label-3);
      border-bottom: 1.5px solid var(--ui-label-3);
      transform: rotate(-45deg);
      transition: transform var(--ui-dur-fast) ease;
    }

    &:focus-visible {
      outline: none;
      border-radius: var(--ui-radius-sm);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &[open] .config-fold__summary::before {
    transform: rotate(45deg);
  }

  &__body {
    padding-top: 2px;
  }
}

/* ── 分块效果预览 ── */
.preview-input {
  border-radius: var(--ui-radius-field);
}

.preview-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 12px;

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }
}

.preview-result {
  display: flex;
  align-items: center;
  gap: 10px;

  :deep(.ant-statistic-title) {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  :deep(.ant-statistic-content) {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

/* ── 重建索引 Sheet ── */
.sheet-text {
  margin: 0;
  font-size: var(--ui-font-body);
  line-height: 1.6;
  color: var(--ui-label);
}

.sheet-notice {
  padding: 11px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__title {
    display: block;
    margin-bottom: 4px;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    color: var(--ui-orange-text);
  }

  &__text {
    margin: 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }
}

/* ── 测试记录抽屉 ── */
.record-block {
  & + & {
    margin-top: 18px;
    padding-top: 16px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__title {
    margin: 0 0 10px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }
}

.chunk-text {
  margin: 0;
  white-space: pre-wrap;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.record-empty {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.record-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 11px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__dot {
    flex: none;
    width: 6px;
    height: 6px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--ui-label-3);

    &.is-ok {
      background: var(--ui-green-text);
    }

    &.is-fail {
      background: var(--ui-danger-text);
    }
  }

  &__main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  &__label {
    font-size: var(--ui-font-caption);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__detail {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
    word-break: break-word;
  }

  &__time {
    flex: none;
    font-size: var(--ui-font-micro);
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .field-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  .field-row__label {
    padding-top: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fade-check-enter-active,
  .fade-check-leave-active,
  .config-fold__summary::before {
    transition: none;
  }
}
</style>
