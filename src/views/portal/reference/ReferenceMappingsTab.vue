<template>
  <div class="reference-site-page__mappings">
    <!-- 置信度口径只占一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <div class="reference-site-page__mapping-toolbar">
      <p class="scope-hint">模型给的置信度只是排序依据，没人点过「确认」的映射不会进草稿页</p>
      <a-space>
        <a-tooltip :title="reviewableCount ? '让 AI 逐条复核待确认的映射，自动通过或打回' : '没有待确认的已映射行'">
          <a-button :loading="reviewing" :disabled="!reviewableCount" @click="runAutoReview">AI 自动审核</a-button>
        </a-tooltip>
        <a-button :disabled="!previewPages.length" @click="openPreview">预览</a-button>
      </a-space>
    </div>
    <DataTable
      :data-source="mappings"
      :columns="mappingColumns"
      :loading="loading"
      :error="error"
      :retry="retry"
      :pagination="false"
      row-key="id"
      size="small"
      :scroll="{ x: 1240 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'observedBlock'">
          <div class="reference-site-page__observed">
            <span class="reference-site-page__text">{{ record.observedBlock || '—' }}</span>
            <a-button size="small" type="link" @click="openBlockPreview(record)">预览</a-button>
          </div>
        </template>
        <template v-else-if="column.key === 'mappedBlockKey'">
          <span>{{ blockName(record.mappedBlockKey) }}</span>
          <div class="reference-site-page__muted">{{ record.mappedBlockKey || '未映射' }}</div>
        </template>
        <template v-else-if="column.key === 'confidence'">
          <a-progress
            v-if="record.confidence !== null"
            :percent="Math.round(Number(record.confidence) * 100)"
            size="small"
            :show-info="true"
          />
          <span v-else class="reference-site-page__muted">—</span>
        </template>
        <template v-else-if="column.key === 'props'">
          <a-tooltip :title="propsText(record)">
            <span class="reference-site-page__text">{{ propsText(record) }}</span>
          </a-tooltip>
        </template>
        <template v-else-if="column.key === 'verified'">
          <a-tag v-if="record.humanVerified" color="green">已确认</a-tag>
          <a-tag v-else color="default">待确认</a-tag>
          <div v-if="record.verifiedBy" class="reference-site-page__muted">
            {{ record.verifiedBy }} · {{ formatDateTime(record.verifiedAt) }}
          </div>
        </template>
        <template v-else-if="column.key === 'note'">
          <span class="reference-site-page__text">{{ record.note || '—' }}</span>
        </template>
        <template v-else-if="column.key === 'op'">
          <a-space>
            <a-button size="small" type="link" @click="openVerifyModal(record, true)">确认</a-button>
            <a-button size="small" type="link" @click="openVerifyModal(record, false)">不认</a-button>
          </a-space>
        </template>
      </template>
      <template #emptyText>
        <a-empty description="还没有映射：等任务跑到「映射已就绪」或「需人工处理」再看这里" />
      </template>
    </DataTable>

    <!-- ---------------- 人工确认一条映射 ---------------- -->
    <a-modal
      v-model:open="verifyOpen"
      :title="verifyAccept ? '确认这条映射' : '判定这条映射不成立'"
      :confirm-loading="verifying"
      @ok="submitVerify"
    >
      <p class="reference-site-page__muted">
        观察到：{{ verifyTarget?.observedBlock || '—' }}
        <template v-if="verifyTarget?.note">（模型理由：{{ verifyTarget.note }}）</template>
      </p>
      <template v-if="verifyAccept">
        <a-form layout="vertical">
          <a-form-item label="映射到哪个区块（只能选白名单里的）">
            <a-select
              v-model:value="verifyForm.mappedBlockKey"
              style="width: 100%"
              show-search
              option-filter-prop="label"
              placeholder="选择区块类型"
              :options="blockOptions"
            />
          </a-form-item>
          <a-form-item label="建议填进槽位的内容（JSON，可留空）">
            <a-textarea v-model:value="verifyForm.propsSuggestionJson" :rows="6" />
            <p class="reference-site-page__muted">
              只允许字面文本，或者 {"$data":"某路径"} 这种门户数据绑定；后端会按这个区块的槽位表校验，
              写错了这里就会直接把中文原因报回来。
            </p>
            <p v-if="allowedSourcesOf(verifyForm.mappedBlockKey).length" class="reference-site-page__muted">
              「{{ blockName(verifyForm.mappedBlockKey) }}」可绑定的数据路径：
              {{ allowedSourcesOf(verifyForm.mappedBlockKey).join('、') }}
            </p>
            <p v-else-if="verifyForm.mappedBlockKey" class="reference-site-page__muted">
              「{{ blockName(verifyForm.mappedBlockKey) }}」没有可绑定的数据源，只能写字面文本。
            </p>
          </a-form-item>
        </a-form>
      </template>
      <a-form v-else layout="vertical">
        <a-form-item label="为什么不认（会留在这条记录上）">
          <a-input v-model:value="verifyForm.note" :maxlength="500" placeholder="例如：这一格其实是导航，白名单里的导航区块不该用它当首页主视觉" />
        </a-form-item>
        <p class="reference-site-page__muted">
          「不认」会把这条打回「暂未对上现有区块」那张清单，不是删掉——删了以后就没人知道模型这次错了多少。
        </p>
      </a-form>
    </a-modal>

    <!-- ---------------- 单个区块预览：观察线索 + 我方映射区块实渲 ---------------- -->
    <a-modal
      v-model:open="blockPreviewOpen"
      :title="`区块预览 · ${blockPreviewTarget?.observedBlock || ''}`"
      :footer="null"
      width="860px"
    >
      <div v-if="blockPreviewTarget" class="reference-site-page__block-preview">
        <div class="reference-site-page__block-preview-meta">
          <div>
            <strong>参考站观察到的区块：</strong>
            {{ observedSectionOf(blockPreviewTarget)?.evidence || blockPreviewTarget.note || '抓取时没有留下这一格的文字线索' }}
          </div>
          <div v-if="observedStructureText(blockPreviewTarget)" class="reference-site-page__muted">
            结构线索：{{ observedStructureText(blockPreviewTarget) }}
          </div>
          <div class="reference-site-page__muted">
            映射到：{{ blockName(blockPreviewTarget.mappedBlockKey) }}
            <template v-if="blockPreviewTarget.mappedBlockKey">（{{ blockPreviewTarget.mappedBlockKey }}）</template>
          </div>
        </div>
        <div v-if="blockPreviewBlock" class="reference-site-page__block-preview-frame">
          <PortalViewportPreview :blocks="[blockPreviewBlock]" :theme="null" :shell="shell" />
        </div>
        <a-empty v-else description="这条还没映射到现有区块，暂时没有我方区块预览" />
        <div class="reference-site-page__block-preview-actions">
          <a-button size="small" @click="openPagePreviewFor(blockPreviewTarget)">查看参考站整页截图</a-button>
        </div>
        <pre v-if="blockPreviewTarget.propsSuggestionJson" class="reference-site-page__props-json">{{ formattedProps(blockPreviewTarget) }}</pre>
      </div>
    </a-modal>

    <!-- ---------------- 参考站页面预览 ---------------- -->
    <a-modal v-model:open="previewOpen" title="参考站页面预览" :footer="null" width="960px">
      <div class="reference-site-page__preview-toolbar">
        <a-select
          v-if="previewPages.length > 1"
          v-model:value="previewPageId"
          style="width: 280px"
          :options="previewPageOptions"
        />
        <a-space>
          <a-button
            v-for="item in previewViewportOptions"
            :key="item.value"
            size="small"
            :type="previewViewport === item.value ? 'primary' : 'default'"
            @click="setPreviewViewport(item.value)"
          >{{ item.label }}</a-button>
        </a-space>
        <a-button
          v-if="previewPage?.url"
          type="link"
          :href="previewPage.url"
          target="_blank"
          rel="noopener noreferrer"
        >在新窗口打开原站</a-button>
      </div>
      <div class="reference-site-page__preview-body">
        <img
          v-if="previewShotUrl"
          :src="previewShotUrl"
          :alt="`${previewViewportLabel}预览截图`"
          class="reference-site-page__preview-image"
        />
        <a-empty v-else description="这一页还没有对应视口的截图，可以先点右上角去原站查看" />
      </div>
      <p class="reference-site-page__muted">
        预览来自参考站抓取时保存的截图，仅用于核对映射；不会改动参考站内容。
      </p>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import DataTable from '../../../components/DataTable.vue'
import '@/styles/portal-preview.less'
import {
  portalReferenceApi,
  propsSuggestionOf,
  type ReferenceMapping,
  type ReferencePage
} from '../../../api/referenceSites'
import type { RenderedBlock } from '../../../portal/api/portalPublic'
import PortalViewportPreview from '../../../portal/blocks/PortalViewportPreview.vue'
import { demoPropsFor, demoShell } from '../../../portal/blocks/blockDemo'
import { resolveRenderer } from '../../../portal/blocks/registry'
import { formatDateTime } from '../../../utils/format'
import type { PortalBlockMeta } from '../../../api/portalPages'

/**
 * 区块映射那一栏：每条映射都在，逐条由人确认。
 *
 * 决定权在人这一头（humanVerified），模型置信度只用来排序；所以「确认」与「不认」两个动作
 * 都留痕，而「不认」不是删掉——删了就没人知道模型这次错了多少。
 *
 * 这一栏自己发那一笔确认：它按行操作、成功后要立刻把这一行的状态读回来，
 * 而「读回来」之后要重拉什么（映射、列表、任务本身）交回上层，那里才有那份状态。
 */

const props = defineProps<{
  referenceId: number
  mappings: ReferenceMapping[]
  loading: boolean
  /** 清单本身没读到时写在这一格：不能让一张空表冒充「一条映射都没有」 */
  error?: string | null
  /** 读失败时「重试」按钮要重发的那一发：由上层传本栏的加载函数 */
  retry?: () => unknown
  /** /portal/blocks 那一份：区块显示名与可绑定的数据路径都从它读，界面不自己声明 */
  blocks: PortalBlockMeta[]
  /** 参考站页面清单与截图地址：预览弹窗按页、按视口展示抓取时保存的截图 */
  pages?: ReferencePage[]
  shotUrls?: Record<number, string>
}>()

const emit = defineEmits<{ (e: 'verified'): void }>()

const mappingColumns = [
  { title: '观察到的区块', dataIndex: 'observedBlock', key: 'observedBlock', width: 200 },
  { title: '映射到', key: 'mappedBlockKey', width: 180 },
  { title: '模型置信度', key: 'confidence', width: 130 },
  { title: '建议内容', key: 'props', width: 220 },
  { title: '人工确认', key: 'verified', width: 150 },
  { title: '备注', key: 'note', width: 200 },
  { title: '操作', key: 'op', width: 130, fixed: 'right' as const }
]

const reviewing = ref(false)
const reviewableCount = computed(
  () => props.mappings.filter(mapping => !mapping.humanVerified && !!mapping.mappedBlockKey).length
)

const previewOpen = ref(false)
const previewPageId = ref<number | null>(null)
const previewViewport = ref<'desktop' | 'tablet' | 'mobile'>('desktop')
const previewViewportOptions = [
  { label: '桌面', value: 'desktop' },
  { label: '平板', value: 'tablet' },
  { label: '手机', value: 'mobile' }
]
const previewPages = computed(() => props.pages || [])
const previewPageOptions = computed(() =>
  previewPages.value.map(page => ({
    value: page.id,
    label: page.routePath || page.url || `第 ${page.id} 号页面`
  }))
)
const previewPage = computed(() =>
  previewPages.value.find(page => page.id === previewPageId.value) || previewPages.value[0] || null
)
const previewViewportLabel = computed(
  () => previewViewportOptions.find(item => item.value === previewViewport.value)?.label || '桌面'
)
const previewShotUrl = computed(() => {
  const page = previewPage.value
  if (!page) return ''
  const shotId = previewViewport.value === 'desktop'
    ? page.shotDesktopId
    : previewViewport.value === 'tablet'
      ? page.shotTabletId
      : page.shotMobileId
  return shotId ? props.shotUrls?.[shotId] || '' : ''
})

interface ObservedSection {
  role?: string
  evidence?: string
  structure?: Record<string, unknown>
}

const shell = demoShell()
const blockPreviewOpen = ref(false)
const blockPreviewTarget = ref<ReferenceMapping | null>(null)
const blockPreviewMeta = computed(() => {
  const target = blockPreviewTarget.value
  if (!target?.mappedBlockKey) return null
  return props.blocks.find(block => block.blockKey === target.mappedBlockKey) || null
})
/** 我方映射区块的实渲预览：演示值打底、映射建议字段覆盖，能看出这一格大概长什么样 */
const blockPreviewBlock = computed<RenderedBlock | null>(() => {
  const target = blockPreviewTarget.value
  const meta = blockPreviewMeta.value
  if (!target || !meta) return null
  const rendererKey = meta.rendererKey || meta.blockKey
  if (!resolveRenderer(rendererKey)) return null
  const suggested = propsSuggestionOf(target)
  const demo = demoPropsFor(meta, 0)
  const previewProps: Record<string, unknown> = { ...demo }
  for (const [key, value] of Object.entries(suggested)) {
    // `$data` 是门户运行时绑定，静态预览里接不到真数据源：保留演示值，别用绑定对象把列表覆盖成空
    const isBinding = !!value && typeof value === 'object' && '$data' in (value as Record<string, unknown>)
    if (isBinding && key in demo) continue
    previewProps[key] = value
  }
  return {
    instanceId: `mapping-preview-${target.id}`,
    blockKey: meta.blockKey,
    rendererKey,
    props: previewProps
  }
})

const verifyOpen = ref(false)
const verifying = ref(false)
const verifyAccept = ref(true)
const verifyTarget = ref<ReferenceMapping | null>(null)
const verifyForm = reactive<{ mappedBlockKey: string | null; propsSuggestionJson: string; note: string }>({
  mappedBlockKey: null,
  propsSuggestionJson: '',
  note: ''
})

const blockOptions = computed(() =>
  props.blocks.map(block => ({ value: block.blockKey, label: `${block.name}（${block.blockKey}）` }))
)

function blockName(blockKey: string | null | undefined) {
  if (!blockKey) return '未映射'
  const block = props.blocks.find(item => item.blockKey === blockKey)
  return block ? block.name : blockKey
}

/**
 * 某个区块可绑定的门户数据路径，取自 /portal/blocks 的 bindingSchema。
 *
 * 之所以在界面上列出来：后端拒「引用了不存在的数据源」时会把整张可用清单回在错误里，
 * 但那要等用户按一次确定才知道；提前列出来省一次往返，也免得照着示例猜路径名。
 */
function allowedSourcesOf(blockKey: string | null | undefined): string[] {
  if (!blockKey) return []
  const block = props.blocks.find(item => item.blockKey === blockKey)
  const allowed = block?.bindingSchema?.allowedSources
  return Array.isArray(allowed) ? allowed : []
}

function propsText(mapping: ReferenceMapping) {
  const suggestion = propsSuggestionOf(mapping)
  const keys = Object.keys(suggestion)
  if (!keys.length) return '（无建议内容）'
  return keys.map(key => `${key}=${displayValue(suggestion[key])}`).join('，')
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '（空）'
  if (typeof value === 'object') {
    const bound = (value as { $data?: string }).$data
    return bound ? `绑定门户数据：${bound}` : JSON.stringify(value)
  }
  return String(value)
}

async function runAutoReview() {
  if (!props.referenceId || !reviewableCount.value) return
  reviewing.value = true
  try {
    const result = await portalReferenceApi.autoReview(props.referenceId)
    const parts = [`AI 自动审核完成：通过 ${result.accepted} 条，打回 ${result.rejected} 条`]
    if (result.skippedVerified) parts.push(`已确认跳过 ${result.skippedVerified} 条`)
    if (result.skippedUnmapped) parts.push(`未映射跳过 ${result.skippedUnmapped} 条`)
    if (result.unresolved) parts.push(`未给出结论 ${result.unresolved} 条`)
    if (result.failures?.length) {
      message.warning(`${parts.join('，')}；另有 ${result.failures.length} 个问题：${result.failures[0]}`)
    } else {
      message.success(parts.join('，'))
    }
    emit('verified')
  } catch (error) {
    message.error((error as Error).message || 'AI 自动审核失败')
  } finally {
    reviewing.value = false
  }
}

function openPreview() {
  if (!previewPages.value.length) return
  const mappedPageIds = new Set(props.mappings.map(mapping => mapping.referencePageId))
  const preferred = previewPages.value.find(page => mappedPageIds.has(page.id)) || previewPages.value[0]
  previewPageId.value = preferred.id
  previewOpen.value = true
}

function setPreviewViewport(value: string) {
  if (value === 'desktop' || value === 'tablet' || value === 'mobile') {
    previewViewport.value = value
  }
}

function observedSectionOf(mapping: ReferenceMapping): ObservedSection | null {
  const page = previewPages.value.find(item => item.id === mapping.referencePageId)
  if (!page?.observedSectionsJson) return null
  try {
    const parsed = JSON.parse(page.observedSectionsJson) as { sections?: ObservedSection[] }
    const sections = Array.isArray(parsed?.sections) ? parsed.sections : []
    return sections.find(section => section?.role === mapping.observedBlock) || null
  } catch {
    return null
  }
}

function observedStructureText(mapping: ReferenceMapping): string {
  const structure = observedSectionOf(mapping)?.structure
  if (!structure) return ''
  const parts: string[] = []
  if (structure.tag) parts.push(`容器 ${String(structure.tag)}`)
  if (structure.name) parts.push(`class ${String(structure.name)}`)
  if (typeof structure.images === 'number') parts.push(`${structure.images} 张图`)
  if (typeof structure.buttons === 'number') parts.push(`${structure.buttons} 个按钮`)
  if (typeof structure.links === 'number') parts.push(`${structure.links} 个链接`)
  if (typeof structure.textLength === 'number') parts.push(`文字约 ${structure.textLength} 字`)
  return parts.join(' · ')
}

function openBlockPreview(mapping: ReferenceMapping) {
  blockPreviewTarget.value = mapping
  blockPreviewOpen.value = true
}

function openPagePreviewFor(mapping: ReferenceMapping) {
  previewPageId.value = mapping.referencePageId
  blockPreviewOpen.value = false
  previewOpen.value = true
}

function formattedProps(mapping: ReferenceMapping): string {
  try {
    return JSON.stringify(propsSuggestionOf(mapping), null, 2)
  } catch {
    return mapping.propsSuggestionJson || ''
  }
}

function openVerifyModal(mapping: ReferenceMapping, accept: boolean) {
  verifyTarget.value = mapping
  verifyAccept.value = accept
  verifyForm.mappedBlockKey = mapping.mappedBlockKey || null
  verifyForm.propsSuggestionJson = mapping.propsSuggestionJson || ''
  verifyForm.note = mapping.note || ''
  verifyOpen.value = true
}

async function submitVerify() {
  const target = verifyTarget.value
  if (!props.referenceId || !target) return
  if (verifyAccept.value && !verifyForm.mappedBlockKey) {
    message.warning('请选择映射到哪个区块')
    return
  }
  verifying.value = true
  try {
    await portalReferenceApi.verify(props.referenceId, target.id, {
      mappedBlockKey: verifyAccept.value ? verifyForm.mappedBlockKey : null,
      propsSuggestionJson: verifyAccept.value ? verifyForm.propsSuggestionJson || null : null,
      humanVerified: verifyAccept.value,
      note: verifyForm.note || null
    })
    verifyOpen.value = false
    message.success(verifyAccept.value ? '这条映射已确认' : '已打回「暂未对上现有区块」')
    emit('verified')
  } catch (error) {
    message.error((error as Error).message || '确认失败')
  } finally {
    verifying.value = false
  }
}
</script>

<style scoped lang="less">
/* 口径说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 0;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-body, 13px);
  line-height: 20px;
}

.reference-site-page {
  &__mapping-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
    flex-wrap: wrap;
  }

  &__observed {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 4px;
  }

  &__block-preview {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  &__block-preview-meta {
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--ui-surface-subtle, #f7f8fb);
    font-size: var(--ui-font-body, 13px);
    line-height: 22px;
  }

  &__block-preview-frame {
    max-height: 52vh;
    overflow: auto;
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: 8px;
  }

  &__block-preview-actions {
    display: flex;
    justify-content: flex-end;
  }

  &__props-json {
    margin: 0;
    padding: 10px 12px;
    max-height: 160px;
    overflow: auto;
    border-radius: 8px;
    background: var(--ui-surface-subtle, #f7f8fb);
    font-size: 12px;
    line-height: 18px;
    white-space: pre-wrap;
    word-break: break-all;
  }

  &__preview-toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }

  &__preview-body {
    display: flex;
    justify-content: center;
    align-items: flex-start;
    min-height: 240px;
    max-height: 66vh;
    padding: 12px;
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: 8px;
    background: var(--ui-surface-subtle, #f7f8fb);
    overflow: auto;
  }

  /* 参考站截图是整页长图：按弹窗宽度铺满、纵向滚动看细节，不压成一条细线 */
  &__preview-image {
    display: block;
    width: 100%;
    height: auto;
  }

  &__muted {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-caption, 12.5px);
  }

  &__text {
    display: inline-block;
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }
}
</style>
