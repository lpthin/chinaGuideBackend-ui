<template>
  <div class="support-ticket-page">
    <PageTitle
      :description="isQueue ? '处理客户提交给平台的工单' : '对站点建设有疑问？在这里联系平台，处理结果会显示在下方'"
    />

    <!-- 玻璃工具条：顶部按角色显示一个分段控件（租户：我的工单 / 提交工单；超管：待处理队列 / 全部），
         玻璃只在这条工具条与下方抽屉上，内容卡仍是纯白不透明 -->
    <div class="support-toolbar">
      <div class="support-toolbar__row">
        <UiSegmented
          v-if="isQueue"
          v-model="queueSegment"
          :options="queueSegmentOptions"
          size="md"
          aria-label="工单队列范围"
          @change="handleQueueSegment"
        />
        <UiSegmented
          v-else
          v-model="mineSegment"
          :options="mineSegmentOptions"
          size="md"
          aria-label="工单视图"
          @change="handleMineSegment"
        />
        <span class="support-toolbar__spacer"></span>
        <!-- 租户视角仍可按下拉筛状态；超管那一档的状态由上面分段接管（待处理 = open / 全部 = 不筛） -->
        <a-select
          v-if="!isQueue"
          v-model:value="statusFilter"
          style="width: 140px"
          placeholder="状态筛选"
          allowClear
          @change="loadData"
        >
          <a-select-option v-for="(label, code) in statusLabels" :key="code" :value="code">
            {{ label }}
          </a-select-option>
        </a-select>
        <a-button :loading="loading" :disabled="loading" @click="loadData">刷新</a-button>
      </div>
    </div>

    <!-- 纯白收件箱外壳（I 收件箱）：左列表右工单详情与对话记录，底部回复框 -->
    <UiCard class="support-card" radius="card" padding="none">
      <div class="support-shell">
        <aside class="ticket-rail" aria-label="工单列表">
          <header class="ticket-rail__head">
            <h3 class="ticket-rail__title">{{ listTitle }}</h3>
            <span v-if="tickets.length" class="ticket-rail__count">共 {{ tickets.length }} 条</span>
          </header>

          <!-- 空态不进 a-spin：真实 Spin 只渲默认插槽，而测试环境把 a-spin 桩成空壳，套在里面那一句就摸不到了 -->
          <div v-if="!tickets.length" class="ticket-rail__empty">
            <!-- 这一屏的空会被读成「这一家没提过工单」：三种空的念法只认后端（M-P73） -->
            <empty-list-hint
              :loading="loading"
              :read-failed="readFailed"
              :retry="loadData"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :can-create="!isQueue"
              create-label="提交新工单"
              @create="openSubmit"
            />
          </div>
          <a-spin v-else :spinning="loading" wrapper-class-name="ticket-rail__spin">
            <TransitionGroup name="ticket-slide" tag="ul" class="ticket-list">
              <li
                v-for="record in tickets"
                :key="record.id"
                class="ticket-item"
                :class="{ 'is-active': current && current.id === record.id }"
              >
                <button type="button" class="ticket-item__hit" @click="selectTicket(record)">
                  <span class="ticket-item__dot" :class="statusDotClass(record.status)"></span>
                  <span class="ticket-item__main">
                    <span class="ticket-item__top">
                      <strong class="ticket-item__title">{{ record.topic }}</strong>
                      <span class="ticket-item__time">{{ formatDateTime(record.createdAt) }}</span>
                    </span>
                    <span class="ticket-item__sub">
                      <span class="ticket-item__status">{{ statusLabels[record.status] || record.status }}</span>
                      <span v-if="isQueue" class="ticket-item__person">{{ record.userName || '-' }}</span>
                      <span class="ticket-item__excerpt">{{ record.content }}</span>
                    </span>
                  </span>
                </button>
              </li>
            </TransitionGroup>
          </a-spin>
        </aside>

        <section class="ticket-detail" aria-label="工单详情">
          <template v-if="current">
            <header class="ticket-detail__head">
              <div class="ticket-detail__names">
                <span class="ticket-detail__eyebrow">工单详情</span>
                <h3 class="ticket-detail__topic">{{ current.topic }}</h3>
                <p class="ticket-detail__meta">
                  <span>提交人：{{ current.userName || '-' }}</span>
                  <span>提交时间：{{ formatDateTime(current.createdAt) }}</span>
                </p>
              </div>
              <a-tag :color="statusColor(current.status)">{{ statusLabels[current.status] || current.status }}</a-tag>
            </header>

            <!-- 对话记录：接口只回「提交内容 + 平台回复」两段，就按两段念，不编造中间轮次 -->
            <div :key="current.id" class="ticket-thread">
              <article class="thread-bubble thread-bubble--mine">
                <header class="thread-bubble__head">
                  <span class="thread-bubble__who">提交内容</span>
                  <span class="thread-bubble__time">{{ formatDateTime(current.createdAt) }}</span>
                </header>
                <div class="thread-bubble__body">{{ current.content }}</div>
              </article>
              <article v-if="current.replyContent" class="thread-bubble thread-bubble--reply">
                <header class="thread-bubble__head">
                  <span class="thread-bubble__who">平台回复</span>
                  <span class="thread-bubble__time">{{ formatDateTime(current.replyTime) }}</span>
                </header>
                <div class="thread-bubble__body">{{ current.replyContent }}</div>
                <footer class="thread-bubble__foot">{{ current.replierName || '' }}</footer>
              </article>
              <p v-else class="thread-empty">平台还没有回复这条工单</p>
            </div>

            <!-- 折叠区：编号 / 状态 / 提交人 / 客户这些低频字段收在这里；
                 接口没有工单类型、附件与逐条历史日志，所以这里只摆现有字段并写明缺什么 -->
            <a-collapse ghost class="ticket-more">
              <a-collapse-panel key="more" header="工单信息与说明">
                <dl class="ticket-facts">
                  <div class="ticket-facts__row">
                    <dt>编号</dt>
                    <dd>{{ current.id }}</dd>
                  </div>
                  <div class="ticket-facts__row">
                    <dt>状态</dt>
                    <dd>{{ statusLabels[current.status] || current.status }}</dd>
                  </div>
                  <div class="ticket-facts__row">
                    <dt>提交人</dt>
                    <dd>{{ current.userName || '-' }}</dd>
                  </div>
                  <div v-if="isQueue" class="ticket-facts__row">
                    <dt>所属客户</dt>
                    <dd>{{ current.tenantId }}</dd>
                  </div>
                  <div class="ticket-facts__row">
                    <dt>提交时间</dt>
                    <dd>{{ formatDateTime(current.createdAt) }}</dd>
                  </div>
                  <div v-if="current.replyTime" class="ticket-facts__row">
                    <dt>回复时间</dt>
                    <dd>{{ formatDateTime(current.replyTime) }}</dd>
                  </div>
                </dl>
                <p class="ticket-more__note">
                  工单接口目前只返回标题、内容与平台回复：没有工单类型、附件与逐条历史日志，这几项要等后端补上字段才会出现在这里。
                </p>
              </a-collapse-panel>
            </a-collapse>

            <!-- 底部回复框：平台侧能回复（发送中按钮转圈）；租户侧只能关闭自己的工单 -->
            <footer class="ticket-reply">
              <template v-if="isQueue">
                <template v-if="current.status !== 'closed'">
                  <h4 class="ticket-reply__title">回复工单</h4>
                  <a-textarea
                    v-model:value="replyText"
                    :rows="4"
                    :maxlength="2000"
                    show-count
                    placeholder="回复内容会通知提交人"
                  />
                  <div class="ticket-reply__actions">
                    <a-popconfirm title="关闭后不能再回复，确定吗？" @confirm="handleClose(current)">
                      <a-button danger>关闭</a-button>
                    </a-popconfirm>
                    <a-button
                      type="primary"
                      :loading="saving"
                      :disabled="saving"
                      @click="handleReplyOk"
                    >
                      {{ current.replyContent ? '追加回复' : '回复' }}
                    </a-button>
                  </div>
                </template>
                <p v-else class="ticket-reply__closed">工单已关闭，不能再回复。</p>
              </template>
              <template v-else>
                <div class="ticket-reply__tenant">
                  <p class="ticket-reply__hint">平台处理后结果会显示在这里；问题解决了可以自己把工单关掉。</p>
                  <a-popconfirm
                    v-if="current.status !== 'closed'"
                    title="关闭后不能再回复，确定吗？"
                    @confirm="handleClose(current)"
                  >
                    <a-button danger>关闭</a-button>
                  </a-popconfirm>
                  <span v-else class="ticket-reply__closed">工单已关闭。</span>
                </div>
              </template>
            </footer>
          </template>

          <div v-else class="ticket-detail__blank">
            <p>从左侧选一条工单，这里会显示它的详情与对话记录。</p>
          </div>
        </section>
      </div>
    </UiCard>

    <!-- 提交新工单：右侧 420px 玻璃抽屉，字段、校验与文案照旧 -->
    <UiDrawer v-model:open="submitVisible" title="提交工单" :width="420" :close-on-backdrop="!saving">
      <a-form layout="vertical" class="ticket-form">
        <a-form-item label="标题" required>
          <a-input v-model:value="submitForm.topic" :maxlength="200" show-count placeholder="一句话说明诉求" />
        </a-form-item>
        <a-form-item label="内容" required>
          <a-textarea
            v-model:value="submitForm.content"
            :rows="5"
            :maxlength="2000"
            show-count
            placeholder="想调整哪些栏目/页面、希望什么效果、有没有参考示例"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button :disabled="saving" @click="submitVisible = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="handleSubmit">提交工单</a-button>
      </template>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { supportTicketsApi, type SupportTicket } from '../../api/supportTickets'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiSegmented } from '../../components/ui'

const props = withDefaults(defineProps<{ mode?: 'mine' | 'queue' }>(), { mode: 'mine' })
const isQueue = computed(() => props.mode === 'queue')

const loading = ref(false)
const saving = ref(false)
const tickets = ref<SupportTicket[]>([])
/** 空的那一发后端答了哪一种空：读不到 / 查过了没有（M-P73） */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
/** 超管默认停在「待处理队列」：只筛后端认的那一档 open，没有另造第二套状态码 */
const statusFilter = ref<string | undefined>(props.mode === 'queue' ? 'open' : undefined)
/** 状态词表只来自 /statuses，这里绝不抄第二份中文标签 */
const statusLabels = ref<Record<string, string>>({})

/** 顶部按角色取的那一个分段控件：租户 = 我的工单 / 提交工单；超管 = 待处理队列 / 全部 */
const queueSegment = ref<'pending' | 'all'>('pending')
const mineSegment = ref<'mine' | 'submit'>('mine')
const queueSegmentOptions = [
  { label: '待处理队列', value: 'pending' },
  { label: '全部', value: 'all' }
]
const mineSegmentOptions = [
  { label: '我的工单', value: 'mine' },
  { label: '提交工单', value: 'submit' }
]

const submitVisible = ref(false)
const current = ref<SupportTicket | null>(null)
const submitForm = reactive({ topic: '', content: '' })
const replyText = ref('')

const listTitle = computed(() => {
  if (isQueue.value) return queueSegment.value === 'all' ? '全部工单' : '待处理队列'
  return '我的工单'
})

function statusColor(status: string): string {
  const colorMap: Record<string, string> = { open: 'orange', replied: 'green', closed: 'default' }
  return colorMap[status] || 'default'
}

/** 列表项左侧的状态点：同一个状态档，颜色取自 --ui-* 语义令牌（样式里映射） */
function statusDotClass(status: string): string {
  return `is-${status || 'unknown'}`
}

/** 列表换了一批以后，选中的那条按 id 跟到新行上；没选过或那条没了就落到第一条 */
function syncSelection() {
  const list = tickets.value
  if (!list.length) {
    current.value = null
    return
  }
  if (current.value) {
    const kept = list.find((item) => item.id === current.value!.id)
    if (kept) {
      current.value = kept
      return
    }
  }
  current.value = list[0]
}

function selectTicket(record: SupportTicket) {
  current.value = record
}

async function loadData() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result: any = isQueue.value
      ? await supportTicketsApi.listForAdmin(statusFilter.value)
      : await supportTicketsApi.listMine(statusFilter.value)
    tickets.value = Array.isArray(result) ? result : (result?.records || [])
    emptyLine.value = result?.emptyLine || ''
    emptyReason.value = asEmptyReason(result?.emptyReason)
    syncSelection()
  } catch (error) {
    tickets.value = []
    current.value = null
    readFailed.value = describeHttpError(error)
    logError('portal/support-ticket-view', error)
  } finally {
    loading.value = false
  }
}

function handleQueueSegment(value: string | number) {
  const next = value === 'all' ? undefined : 'open'
  if (statusFilter.value === next) return
  statusFilter.value = next
  loadData()
}

function handleMineSegment(value: string | number) {
  if (value === 'submit') openSubmit()
}

/** 抽屉关掉以后分段滑块回到「我的工单」：提交是一次动作，不是常驻的一档 */
watch(submitVisible, (open) => {
  if (!open && mineSegment.value === 'submit') mineSegment.value = 'mine'
})

function openSubmit() {
  submitForm.topic = ''
  submitForm.content = ''
  submitVisible.value = true
}

async function handleSubmit() {
  if (!submitForm.topic.trim() || !submitForm.content.trim()) {
    message.error('标题和内容都要填')
    return
  }
  saving.value = true
  try {
    await supportTicketsApi.submit({ topic: submitForm.topic.trim(), content: submitForm.content.trim() })
    message.success('已提交，平台处理后结果会显示在这里')
    submitVisible.value = false
    await loadData()
  } catch (error) {
    logError('portal/support-ticket-view', error)
  } finally {
    saving.value = false
  }
}

async function handleReplyOk() {
  if (!current.value) return
  if (!replyText.value.trim()) {
    message.error('请先填写回复内容')
    return
  }
  saving.value = true
  try {
    await supportTicketsApi.reply(current.value.id, replyText.value.trim())
    message.success('已回复')
    replyText.value = ''
    await loadData()
  } catch (error) {
    logError('portal/support-ticket-view', error)
  } finally {
    saving.value = false
  }
}

async function handleClose(record: SupportTicket) {
  try {
    if (isQueue.value) {
      await supportTicketsApi.closeByAdmin(record.id)
    } else {
      await supportTicketsApi.close(record.id)
    }
    message.success('已关闭')
    await loadData()
  } catch (error) {
    logError('portal/support-ticket-view', error)
  }
}

onMounted(async () => {
  try {
    statusLabels.value = await supportTicketsApi.statuses()
  } catch (error) {
    logError('portal/support-ticket-view', '加载工单状态词表失败:', error)
  }
  loadData()
})
</script>

<style scoped lang="less">
.support-ticket-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* ── 玻璃工具条：玻璃只在工具条与抽屉上，下面的内容卡仍是纯白不透明 ── */
.support-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 7px 10px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: calc(var(--ui-control-height-md) + 2px);
  }

  &__spacer {
    flex: 1 1 auto;
    min-width: 0;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

/* ── 纯白收件箱卡：不透明、不模糊（材质由 UiCard 给） ── */
.support-card {
  min-width: 0;
  overflow: hidden;
}

.support-shell {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  height: calc(100vh - 236px);
  min-height: 480px;
  background: var(--ui-surface);
}

/* 左列表：独立滚动，列表项 56~64px */
.ticket-rail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--ui-surface);
  border-right: 1px solid var(--ui-hairline);

  &__head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 11px 14px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  &__count {
    flex: none;
    padding: 1px 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    background: var(--ui-fill-hover);
    border-radius: var(--ui-radius-pill);
    font-variant-numeric: tabular-nums;
  }

  &__spin {
    flex: 1 1 auto;
    min-height: 0;
    display: block;
    overflow-y: auto;

    :deep(.ant-spin-container) {
      min-height: 100%;
    }
  }

  &__empty {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    overflow-y: auto;
  }
}

.ticket-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 6px;
  list-style: none;
}

.ticket-item {
  list-style: none;

  &__hit {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    width: 100%;
    min-height: 60px;
    padding: 9px 10px;
    color: inherit;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--ui-radius-tile);
    transition:
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      background: var(--ui-fill-hover);
    }

    &:active {
      transform: scale(0.99);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 1px;
    }
  }

  &.is-active &__hit {
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent-soft);
  }

  &.is-active &__title {
    color: var(--ui-accent-text);
  }

  &__dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    background: var(--ui-label-3);
    border-radius: 50%;

    &.is-open {
      background: var(--ui-orange-text);
    }

    &.is-replied {
      background: var(--ui-green-text);
    }

    &.is-closed {
      background: var(--ui-label-3);
    }
  }

  &__main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  &__title {
    min-width: 0;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
    text-overflow: ellipsis;
    transition: color var(--ui-dur-fast) ease;
  }

  &__time {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }

  &__sub {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__status {
    flex: none;
    padding: 0 7px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.6;
    background: var(--ui-fill-hover);
    border-radius: var(--ui-radius-pill);
  }

  &__person {
    flex: none;
    max-width: 84px;
    overflow: hidden;
    color: var(--ui-label-3);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__excerpt {
    min-width: 0;
    overflow: hidden;
    color: var(--ui-label-3);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

/* 列表增删：新提交的工单按状态滑入（短暂、可打断） */
.ticket-slide-enter-active,
.ticket-slide-leave-active,
.ticket-slide-move {
  transition:
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    opacity var(--ui-dur-fast) ease;
}

.ticket-slide-enter-from,
.ticket-slide-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* 右工单详情与对话记录 */
.ticket-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--ui-surface);

  &__head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px 12px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__names {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__eyebrow {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  &__topic {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
    word-break: break-word;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__blank {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;

    p {
      margin: 0;
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
    }
  }
}

.ticket-thread {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding: 14px 18px;
  overflow-y: auto;
  background: var(--ui-surface);
  animation: ticket-thread-in var(--ui-dur-popover) ease both;
}

.thread-bubble {
  max-width: min(560px, 100%);
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &--mine {
    align-self: flex-start;
  }

  &--reply {
    align-self: flex-end;
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent-soft);
  }

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 4px;
  }

  &__who {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  &__time {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__body {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__foot {
    margin-top: 4px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }
}

.thread-empty {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 折叠区：低频字段收在这里，不占首屏 */
.ticket-more {
  flex: none;
  padding: 0 18px 4px;
  border-top: 1px solid var(--ui-hairline);

  :deep(.ant-collapse-item) {
    border-bottom: 0;
  }

  :deep(.ant-collapse-header) {
    padding: 9px 0 !important;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  :deep(.ant-collapse-content-box) {
    padding: 0 0 10px !important;
  }

  &__note {
    margin: 8px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: var(--ui-font-caption-line);
  }
}

.ticket-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 6px 16px;
  margin: 0;

  &__row {
    display: flex;
    gap: 8px;
    min-width: 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);

    dt {
      flex: none;
      color: var(--ui-label-3);
    }

    dd {
      min-width: 0;
      margin: 0;
      color: var(--ui-label);
      word-break: break-all;
    }
  }
}

/* 底部回复框 / 租户的关闭口 */
.ticket-reply {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 8px;
  padding: 12px 18px 14px;
  background: var(--ui-surface);
  border-top: 1px solid var(--ui-hairline);

  &__title {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  &__tenant {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  }

  &__hint {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__closed {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.ticket-form {
  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

@keyframes ticket-thread-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 960px) {
  .support-shell {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
  }

  .ticket-rail {
    max-height: 320px;
    border-right: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .ticket-detail {
    min-height: 420px;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .support-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ticket-slide-enter-active,
  .ticket-slide-leave-active,
  .ticket-slide-move,
  .ticket-item__title,
  .ticket-item__hit {
    transition: none;
  }

  .ticket-item__hit:active {
    transform: none;
  }

  .ticket-thread {
    animation: none;
  }
}
</style>
