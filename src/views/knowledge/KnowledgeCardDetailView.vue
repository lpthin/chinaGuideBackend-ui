<template>
  <div class="knowledge-card-detail-page">
    <a-spin :spinning="loading">
      <header class="detail-topbar">
        <div class="detail-topbar__main">
          <button type="button" class="icon-btn" aria-label="返回" title="返回" @click="goBack">
            <ArrowLeftOutlined />
          </button>
          <div class="detail-heading">
            <h1 class="detail-title">{{ card?.title || '知识卡片' }}</h1>
            <div class="detail-status-row">
              <span
                class="status-dot"
                :class="card?.status === 'active' ? 'is-active' : 'is-draft'"
              ></span>
              <span class="status-text">{{ statusLabel }}</span>
              <span v-if="categoryName && categoryName !== '-'" class="status-sep">·</span>
              <span v-if="categoryName && categoryName !== '-'" class="status-category">{{ categoryName }}</span>
            </div>
          </div>
        </div>
        <div class="detail-topbar__actions">
          <a-button danger @click="handleDelete" :disabled="!canWrite">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
          <a-button type="primary" @click="goToEdit" :disabled="!canWrite">
            <template #icon><EditOutlined /></template>
            编辑
          </a-button>
        </div>
      </header>

      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类）。
           下面那条「没读到」是错误态（C 类），保留原 a-alert。 -->
      <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
      <a-alert
        v-else-if="loadFailure"
        class="scope-alert"
        type="error"
        show-icon
        :message="loadFailureNotice"
      />

      <div class="detail-layout">
        <main class="reading-column">
          <UiCard class="reading-card" padding="lg">
            <div class="reading-meta">
              <span class="reading-meta__item">
                <EyeOutlined /> {{ card?.viewCount ?? 0 }} 浏览
              </span>
              <span class="reading-meta__item">更新于 {{ formatDateTime(card?.updatedAt) }}</span>
              <span v-if="tagList.length" class="reading-meta__tags">
                <span v-for="tag in tagList" :key="tag" class="tag-chip">{{ tag }}</span>
              </span>
            </div>

            <a-divider />

            <div class="card-content" v-html="card?.content"></div>
          </UiCard>

          <UiCard v-if="relatedCards.length > 0" class="related-card" padding="md">
            <template #header>
              <div class="section-heading">
                <h3 class="section-title">相关推荐</h3>
                <p class="section-sub">同一分类下的其他卡片</p>
              </div>
            </template>
            <ul class="related-list">
              <li v-for="item in relatedCards" :key="item.id" class="related-item">
                <button type="button" class="related-link" @click="goToDetail(item.id)">
                  <span class="related-link__title">{{ item.title }}</span>
                  <RightOutlined class="related-link__arrow" />
                </button>
              </li>
            </ul>
          </UiCard>
        </main>

        <aside class="meta-column">
          <UiCard class="meta-card" padding="md">
            <template #header>
              <h3 class="section-title">卡片信息</h3>
            </template>
            <dl class="meta-list">
              <div class="meta-row">
                <dt>分类</dt>
                <dd>
                  <span v-if="categoryName && categoryName !== '-'" class="meta-pill">{{ categoryName }}</span>
                  <span v-else class="meta-muted">未分类</span>
                </dd>
              </div>
              <div class="meta-row">
                <dt>标签</dt>
                <dd>
                  <span v-if="tagList.length" class="meta-tags">
                    <span v-for="tag in tagList" :key="tag" class="tag-chip">{{ tag }}</span>
                  </span>
                  <span v-else class="meta-muted">无标签</span>
                </dd>
              </div>
              <div class="meta-row">
                <dt>来源文档</dt>
                <dd>
                  <span v-if="sourceDocumentLabel" class="meta-source">{{ sourceDocumentLabel }}</span>
                  <span v-else class="meta-muted">未关联来源</span>
                </dd>
              </div>
              <div class="meta-row">
                <dt>更新时间</dt>
                <dd class="meta-num">{{ formatDateTime(card?.updatedAt) }}</dd>
              </div>
            </dl>

            <div class="meta-actions">
              <button type="button" class="meta-action" @click="sourceDrawerOpen = true">
                <FileTextOutlined />
                查看来源原文
              </button>
              <button type="button" class="meta-action" @click="versionDrawerOpen = true">
                <HistoryOutlined />
                版本记录
              </button>
            </div>
          </UiCard>
        </aside>
      </div>
    </a-spin>

    <!-- 来源文档原文与引用定位抽屉 -->
    <UiDrawer
      v-model:open="sourceDrawerOpen"
      title="来源文档"
      :subtitle="sourceDocumentLabel || '这张卡片还没有关联来源文档'"
      :width="440"
    >
      <div v-if="card?.document || card?.documentId" class="source-panel">
        <div class="source-doc">
          <span class="source-doc__icon"><FileTextOutlined /></span>
          <div class="source-doc__info">
            <strong class="source-doc__title">{{ sourceDocumentLabel }}</strong>
            <small v-if="card?.document?.docType" class="source-doc__type">{{ card.document.docType }}</small>
          </div>
        </div>
        <p v-if="card?.document?.summary" class="source-doc__summary">{{ card.document.summary }}</p>
        <p v-else class="source-doc__summary meta-muted">
          来源文档的原文与引用定位随文档解析结果展示；完整原文可在资料库中打开该文档查看。
        </p>
        <button type="button" class="drawer-link" @click="goToDocumentSource">
          去资料库查看文档
          <RightOutlined />
        </button>
      </div>
      <p v-else class="source-empty">
        这张卡片是手写的，没有关联来源文档；在编辑页可以为它绑定一份来源文档。
      </p>
    </UiDrawer>

    <!-- 版本记录抽屉 -->
    <UiDrawer v-model:open="versionDrawerOpen" title="版本记录" subtitle="按时间倒序" :width="400">
      <ol class="version-list">
        <li v-for="item in versionList" :key="item.key" class="version-item">
          <span class="version-dot"></span>
          <div class="version-body">
            <strong class="version-label">{{ item.label }}</strong>
            <small class="version-time">{{ item.time }}</small>
          </div>
        </li>
      </ol>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  ArrowLeftOutlined,
  RightOutlined,
  FileTextOutlined,
  HistoryOutlined,
} from '@ant-design/icons-vue'
import { knowledgeCardApi } from '../../api/knowledge'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import type { KnowledgeCard } from '../../types/knowledge'
import { useAuthStore } from '../../stores/auth'
import { UiCard, UiDrawer } from '../../components/ui'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

/** 这一屏摆的是「哪一家」的卡片。没选客户时不发请求、不摆任何一家的内容。 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的知识卡片。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的知识卡片。`
})

const loading = ref(false)
const card = ref<KnowledgeCard | null>(null)
const relatedCards = ref<KnowledgeCard[]>([])
const loadFailure = ref('')
const sourceDrawerOpen = ref(false)
const versionDrawerOpen = ref(false)

/** 读不出来就不摆可点的写按钮：编辑/删除的对象都还没取到，点了只会再被后端拒一次 */
const canWrite = computed(() => requestedTenantId.value !== null && card.value !== null)
const loadFailureNotice = computed(() =>
  `这张卡片打不开：${loadFailure.value}。它可能不属于当前选中的客户，也可能已经被删除。`
  + '请换一家客户，或回到知识卡片列表重新选择。'
)

const cardId = computed(() => Number(route.params.id))

const categoryName = computed(() => card.value?.categoryName || '-')

const statusLabel = computed(() => (card.value?.status === 'active' ? '已发布' : '草稿'))

const tagList = computed(() => {
  if (card.value?.tagList && card.value.tagList.length) return card.value.tagList
  if (!card.value?.tags) return []
  return typeof card.value.tags === 'string' ? card.value.tags.split(',').filter(t => t) : []
})

const sourceDocumentLabel = computed(() => {
  if (card.value?.document?.title) return card.value.document.title
  if (card.value?.documentId) return `来源文档 #${card.value.documentId}`
  return ''
})

const versionList = computed(() => {
  const items: Array<{ key: string; label: string; time: string }> = []
  if (!card.value) return items
  items.push({ key: 'updated', label: '最近更新', time: formatDateTime(card.value.updatedAt) })
  if (card.value.createdAt) {
    items.push({ key: 'created', label: '创建卡片', time: formatDateTime(card.value.createdAt) })
  }
  return items
})

function goBack() {
  router.back()
}

function goToEdit() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，这一发没发出去（没有打开编辑）。请在右上角选一家客户。')
    return
  }
  router.push(`/workspace/knowledge/cards/edit/${cardId.value}`)
}

function goToDetail(id: number) {
  router.push(`/workspace/knowledge/cards/${id}`)
}

function goToDocumentSource() {
  sourceDrawerOpen.value = false
  router.push('/workspace/knowledge/documents')
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

async function handleDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，这一发没发出去（没有删除）。请在右上角选一家客户。')
      return
    }
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除这张知识卡片吗？此操作不可恢复。',
      okText: '确定',
      cancelText: '取消',
      onOk: async () => {
        try {
          await knowledgeCardApi.delete(cardId.value)
          message.success('删除成功')
          router.push('/workspace/knowledge/cards')
        } catch (error) {
          message.error(`删除失败：${describeHttpError(error)}`)
        }
      },
    })
  })
}

async function loadCard() {
  if (requestedTenantId.value === null) {
    card.value = null
    loadFailure.value = ''
    return
  }
  loading.value = true
  loadFailure.value = ''
  try {
    const result = await knowledgeCardApi.get(cardId.value)
    card.value = result
  } catch (error) {
    card.value = null
    loadFailure.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function loadRelatedCards() {
  const tenantId = requestedTenantId.value
  if (tenantId === null || !card.value?.categoryId) {
    relatedCards.value = []
    return
  }
  try {
    const result = await knowledgeCardApi.list({
      tenantId,
      categoryId: card.value.categoryId,
      page: 1,
      size: 5,
    })
    relatedCards.value = result.records.filter(c => c.id !== cardId.value).slice(0, 4)
  } catch (error) {
    message.error(`加载相关推荐失败：${describeHttpError(error)}`)
    relatedCards.value = []
  }
}

watch(
  requestedTenantId,
  async () => {
    relatedCards.value = []
    await loadCard()
    await loadRelatedCards()
  }
)

onMounted(async () => {
  await loadCard()
  await loadRelatedCards()
})
</script>

<style scoped lang="less">
.knowledge-card-detail-page {
  width: 100%;
  padding-bottom: 28px;
}

.detail-topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: var(--ui-gap);

  &__main {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
  }

  &__actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.icon-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--ui-label-2);
  font-size: 13px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.detail-heading {
  min-width: 0;
}

.detail-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-page-title);
  font-weight: var(--ui-font-page-title-weight);
  line-height: var(--ui-font-page-title-line);
  letter-spacing: -0.03em;
  word-break: break-word;
}

.detail-status-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ui-label-3);

  &.is-active {
    background: var(--ui-green-text);
  }

  &.is-draft {
    background: var(--ui-orange-text);
  }
}

.status-sep {
  color: var(--ui-label-3);
}

.status-category {
  color: var(--ui-label-2);
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.scope-alert {
  margin-bottom: var(--ui-gap);
  border-radius: 12px;
}

.detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: var(--ui-gap);
  align-items: start;
}

.reading-column {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.reading-card {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}

.reading-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);

  &__item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
  }

  &__tags {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 5px;
  }
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
}

.card-content {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.85;
  word-break: break-word;

  :deep(h1),
  :deep(h2) {
    margin: 28px 0 12px;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: -0.015em;
  }

  :deep(h3) {
    margin: 22px 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.4;
  }

  :deep(p) {
    margin: 14px 0;
  }

  :deep(ul),
  :deep(ol) {
    margin: 14px 0;
    padding-left: 22px;
  }

  :deep(li) {
    margin: 6px 0;
  }

  :deep(pre) {
    margin: 14px 0;
    padding: 14px;
    overflow-x: auto;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }

  :deep(code) {
    font-family: 'Consolas', 'Monaco', monospace;
    font-size: var(--ui-font-caption);
  }

  :deep(strong) {
    color: var(--ui-label);
    font-weight: 600;
  }

  :deep(img) {
    max-width: 100%;
    border-radius: var(--ui-radius-tile);
  }
}

.related-card {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}

.section-heading {
  min-width: 0;
}

.section-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.section-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.related-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.related-item + .related-item {
  border-top: 1px solid var(--ui-hairline);
}

.related-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 10px 2px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-body);
  text-align: left;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-text);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: -1px;
    border-radius: 6px;
  }

  &__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__arrow {
    flex: none;
    color: var(--ui-label-3);
    font-size: 11px;
  }
}

.meta-column {
  position: sticky;
  top: 12px;
  min-width: 0;
}

.meta-card {
  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 6px;
  }
}

.meta-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}

.meta-row {
  display: flex;
  flex-direction: column;
  gap: 5px;

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

.meta-num {
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-2) !important;
}

.meta-muted {
  color: var(--ui-label-3);
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.meta-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 5px;
}

.meta-source {
  color: var(--ui-label-2);
}

.meta-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}

.meta-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  text-align: left;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.98);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

/* 来源抽屉 */
.source-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.source-doc {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    color: var(--ui-accent-text);
    font-size: 15px;
    background: var(--ui-accent-soft);
    border-radius: 10px;
  }

  &__info {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    word-break: break-word;
  }

  &__type {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__summary {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.65;
  }
}

.source-empty {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: 1.65;
}

.drawer-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  min-height: 26px;
  padding: 0 2px;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: transparent;
  border: 0;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 4px;
  }
}

/* 版本记录抽屉 */
.version-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 2px 0;
  list-style: none;
}

.version-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.version-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 4px;
  background: var(--ui-accent);
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--ui-accent-soft);
}

.version-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.version-label {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
}

.version-time {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1024px) {
  .detail-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .meta-column {
    position: static;
  }
}
</style>
