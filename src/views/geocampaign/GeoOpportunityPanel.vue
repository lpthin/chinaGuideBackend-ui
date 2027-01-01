<script setup lang="ts">
/**
 * 机会问题清单 + 一键成内容（Spec-F §11.5 / §10-6，P4 前端）。
 *
 * 这一屏是整个 Spec 里唯一真正拉开差距的一条（§3「独有优势」）：观测到缺口之后，
 * 直接把它转成内容。但它也是最容易说谎的一屏，所以四条闸摆在明面上：
 * 1. <b>先看价再点头</b>：预估那一次模型都不调，主按钮在没有【当前这个动作】的预估之前按不动——
 *    换过动作必须重新预估，否则确认的是一个数、花的是另一个数（§12 花钱端点那条）；
 * 2. <b>四个动作都转交现有流水线</b>，界面不许承诺「已发布」：`PUBLISHED` 只能由后端读那条内容
 *    自己的状态得到，所以这一屏<b>没有</b>「标记已发布」那一发；
 * 3. <b>每个数都有出处</b>：缺口档位念行自带的判据句子，token 数、账走哪条、受理与否的 `notice`
 *    全部来自接口，这里一次算术都不做；
 * 4. <b>「未验证」是一句话不是第五个状态</b>：`verificationNote` 原样摆在状态旁边（§11.5 第四条）。
 *
 * `draftRef` 前缀与 `actionType` 是后端同一处写进去的，所以「产出对象」那一格念动作名不会错，
 * 前端不需要再抄一份前缀词表。
 */
import { computed, nextTick, ref, watch } from 'vue'
import notification from 'ant-design-vue/es/notification'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { UiCard } from '../../components/ui'
import GeoOpportunityDrawer from './GeoOpportunityDrawer.vue'
import {
  geoCampaignApi,
  type GeoOpportunity,
  type GeoOpportunityEstimate,
  type GeoOpportunityList,
  type GeoVocabulary,
} from '../../api/geoCampaign'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { PH_DASH } from '../../utils/display'
import {
  DISMISS_REASON_MAX,
  DRAFT_CONFIRM_TEXT,
  SCOPE_NOTE,
  UNMEASURED_NOTE,
  actionDefinition,
  actionKeys,
  actionLabel,
  draftGate,
  draftRefText,
  estimateLines,
  estimateNotice,
  evidenceText,
  isSettledState,
  summarySentence,
} from './geoOpportunityModel'

const props = defineProps<{
  runId: number
  vocabulary: GeoVocabulary | null
}>()

const list = ref<GeoOpportunityList | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const includeResolved = ref(false)

const activeId = ref<number | null>(null)
const selectedAction = ref<string | null>(null)
const estimate = ref<GeoOpportunityEstimate | null>(null)
/** 面板上这一份预估是针对【哪一个动作】算的：与 selectedAction 不一致就是过期价 */
const estimatedAction = ref<string | null>(null)
const estimating = ref(false)
const confirmChecked = ref(false)
const submitting = ref(false)

const dismissReason = ref('')
const dismissing = ref(false)

const drawerOpen = ref(false)
const drawerRow = ref<GeoOpportunity | null>(null)

/** 勾选清单 + 一键修复所选：先逐条取预估（不调模型），确认后再批量产出草稿 */
const selectedIds = ref<number[]>([])
const batchWorking = ref(false)
const batchQuotes = ref<Array<{ row: GeoOpportunity; estimate: GeoOpportunityEstimate }>>([])
const batchRejected = ref<Array<{ row: GeoOpportunity; reason: string }>>([])
const batchConfirmChecked = ref(false)
/** 批量修复的步骤日志：每预估价、每产出草稿都记一行，按钮转圈时用户知道执行到哪一步 */
const batchLogs = ref<string[]>([])
const batchLogRef = ref<HTMLElement | null>(null)
const latestBatchLog = computed(() =>
  batchLogs.value.length ? batchLogs.value[batchLogs.value.length - 1] : ''
)

function pushBatchLog(message: string) {
  const now = new Date()
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(part => String(part).padStart(2, '0'))
    .join(':')
  batchLogs.value = [...batchLogs.value, `${time} ${message}`]
  nextTick(() => {
    const el = batchLogRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

const rows = computed(() => list.value?.items ?? [])
const active = computed(() => rows.value.find((row) => row.id === activeId.value) ?? null)

function canBatchRow(row: GeoOpportunity): boolean {
  return !isSettledState(row.state) && !!row.actionType
}

const selectableRows = computed(() => rows.value.filter(canBatchRow))
const selectedRows = computed(() =>
  rows.value.filter(row => selectedIds.value.includes(row.id) && canBatchRow(row))
)
const allRowsSelected = computed(
  () => selectableRows.value.length > 0 && selectedRows.value.length === selectableRows.value.length
)
const someRowsSelected = computed(
  () => selectedRows.value.length > 0 && selectedRows.value.length < selectableRows.value.length
)
const batchButtonText = computed(() => {
  if (allRowsSelected.value) return `一键修复全部（${selectableRows.value.length}条）`
  return `一键修复所选（${selectedRows.value.length}条）`
})
const batchTotalTokens = computed(() =>
  batchQuotes.value.reduce((sum, quote) => sum + (quote.estimate.estimatedTokens || 0), 0)
)

function isRowSelected(row: GeoOpportunity): boolean {
  return selectedIds.value.includes(row.id)
}

function toggleRowSelection(row: GeoOpportunity) {
  if (!canBatchRow(row)) return
  selectedIds.value = isRowSelected(row)
    ? selectedIds.value.filter(id => id !== row.id)
    : [...selectedIds.value, row.id]
}

function toggleSelectAllRows(checked: boolean) {
  selectedIds.value = checked ? selectableRows.value.map(row => row.id) : []
}

function cancelBatchFix() {
  batchQuotes.value = []
  batchRejected.value = []
  batchConfirmChecked.value = false
}

/** 先逐条看预估：每个动作走自己的估价口（一次模型都不调），不受理的列出来 */
async function previewBatchFix() {
  const targets = selectedRows.value
  if (!targets.length || batchWorking.value) return
  batchWorking.value = true
  batchQuotes.value = []
  batchRejected.value = []
  batchConfirmChecked.value = false
  batchLogs.value = []
  try {
    pushBatchLog(`开始为所选 ${targets.length} 条机会逐条获取预估（不调模型）…`)
    let index = 0
    for (const row of targets) {
      index++
      pushBatchLog(`（${index}/${targets.length}）正在向后端获取「${row.questionText}」的预估…`)
      try {
        const data = await geoCampaignApi.opportunityEstimate(row.id, row.actionType)
        if (data.notice) {
          batchRejected.value.push({ row, reason: data.notice })
          pushBatchLog(`（${index}/${targets.length}）「${row.questionText}」暂不受理：${data.notice}`)
        } else {
          batchQuotes.value.push({ row, estimate: data })
          pushBatchLog(`（${index}/${targets.length}）「${row.questionText}」预估 ${data.estimatedTokens} token，可执行`)
        }
      } catch (e) {
        const reason = describeHttpError(e)
        batchRejected.value.push({ row, reason })
        pushBatchLog(`（${index}/${targets.length}）「${row.questionText}」预估失败：${reason}`)
      }
    }
    pushBatchLog(`预估完成：${batchQuotes.value.length} 条可执行，${batchRejected.value.length} 条暂不受理`)
    if (!batchQuotes.value.length) {
      notification.warning({
        message: '所选机会暂不能修复',
        description: batchRejected.value
          .map(item => `「${item.row.questionText}」：${item.reason}`)
          .join('；'),
      })
    }
  } finally {
    batchWorking.value = false
  }
}

/** 逐条产出草稿：每条仍走原来的 confirm 口，草稿≠已发布的那句 nextStep 汇总里照念 */
async function executeBatchFix() {
  if (!batchQuotes.value.length || !batchConfirmChecked.value || batchWorking.value) return
  batchWorking.value = true
  const quotes = [...batchQuotes.value]
  let ok = 0
  const failures: string[] = []
  batchLogs.value = []
  pushBatchLog(`确认通过，开始逐条向后端产出草稿（共 ${quotes.length} 条）…`)
  let index = 0
  for (const quote of quotes) {
    index++
    pushBatchLog(`（${index}/${quotes.length}）正在调用后端为「${quote.row.questionText}」产出草稿…`)
    try {
      await geoCampaignApi.opportunityDraft(quote.row.id, quote.row.actionType, true)
      ok += 1
      pushBatchLog(`（${index}/${quotes.length}）已产出草稿：「${quote.row.questionText}」`)
    } catch (e) {
      const reason = describeHttpError(e)
      failures.push(`「${quote.row.questionText}」：${reason}`)
      pushBatchLog(`（${index}/${quotes.length}）产出失败：「${quote.row.questionText}」：${reason}`)
    }
  }
  pushBatchLog(`批量修复完成：成功 ${ok} 条，失败 ${failures.length} 条（草稿尚未上线）`)
  batchWorking.value = false
  batchQuotes.value = []
  batchRejected.value = []
  batchConfirmChecked.value = false
  selectedIds.value = []
  if (failures.length) {
    notification.warning({
      message: `一键修复完成：成功 ${ok} 条，失败 ${failures.length} 条`,
      description: failures.slice(0, 5).join('；'),
    })
  } else {
    notification.success({
      message: `已产出 ${ok} 条草稿`,
      description: '走完这一发只是把草稿产出来；它发布之后，下一轮跑到这道题才会把这一条验证掉。',
    })
  }
  await load()
}
const keys = computed(() => actionKeys(props.vocabulary))
const lines = computed(() => (estimate.value ? estimateLines(estimate.value) : []))
const gate = computed(() => draftGate({
  estimate: estimate.value,
  estimatedAction: estimatedAction.value,
  selectedAction: selectedAction.value,
  confirmChecked: confirmChecked.value,
  submitting: submitting.value,
}))
/** 后端那句「这一发不会受理」：摆出来，不藏进 tooltip（§9.6 界面不许谎报） */
const notice = computed(() => estimateNotice(estimate.value))
const dismissBlocked = computed(() => {
  const reason = dismissReason.value.trim()
  return dismissing.value || !reason || reason.length > DISMISS_REASON_MAX
})

async function load() {
  if (!Number.isFinite(props.runId) || props.runId <= 0) return
  loading.value = true
  error.value = null
  try {
    list.value = await geoCampaignApi.opportunities(props.runId, includeResolved.value)
    const selectableIds = new Set((list.value?.items ?? []).filter(canBatchRow).map(row => row.id))
    selectedIds.value = selectedIds.value.filter(id => selectableIds.has(id))
  } catch (e) {
    error.value = describeHttpError(e)
    logError('geocampaign/机会清单', e)
  } finally {
    loading.value = false
  }
}

function selectRow(row: GeoOpportunity) {
  if (activeId.value === row.id) {
    activeId.value = null
    return
  }
  activeId.value = row.id
  // 动作跟着行上那一格走（OPEN 行是后端的建议动作，人换过就是他选的那一个）
  selectedAction.value = row.actionType
  resetQuote()
}

/** 换动作 ⇒ 旧价作废：这是「确认的是一个数、花的是另一个数」唯一的防线 */
function pickAction(key: string) {
  if (selectedAction.value === key) return
  selectedAction.value = key
  resetQuote()
}

function resetQuote() {
  estimate.value = null
  estimatedAction.value = null
  confirmChecked.value = false
  dismissReason.value = ''
}

async function loadEstimate() {
  const row = active.value
  const action = selectedAction.value
  if (!row || !action) return
  estimating.value = true
  try {
    const data = await geoCampaignApi.opportunityEstimate(row.id, action)
    // 等回来的这一份价可能已经属于别的行或别的动作了（人在途中点了别的行 / 换了动作）：
    // 只在这一份价仍然对应面板上当前的这一行这一个动作时才贴上去，否则丢掉——
    // 挂一份过期价在按钮旁边，用户确认的就是另一个数（§12 花钱端点）
    if (activeId.value !== row.id || selectedAction.value !== action) return
    estimate.value = data
    estimatedAction.value = action
  } catch (e) {
    notification.error({ message: '预估未取到', description: describeHttpError(e) })
    logError('geocampaign/机会预估', e)
  } finally {
    estimating.value = false
  }
}

async function submitDraft() {
  const row = active.value
  if (!row || gate.value.disabled) return
  submitting.value = true
  try {
    const result = await geoCampaignApi.opportunityDraft(row.id, selectedAction.value, true)
    // nextStep 必须念出来：草稿≠已发布，只说「成功」客户就以为内容上线了
    notification.success({
      message: '草稿已产出',
      description: result?.nextStep || '内容已经产出为草稿，还需要它自己的发布动作才对访客可见。',
    })
    resetQuote()
    await load()
  } catch (e) {
    // 后端拒绝的那句话就是原因（闸没过 / 状态走不通 / 队列满），原样递给用户
    notification.error({ message: '这一发没有受理', description: describeHttpError(e) })
    logError('geocampaign/一键成内容', e)
  } finally {
    submitting.value = false
  }
}

async function submitDismiss() {
  const row = active.value
  if (!row || dismissBlocked.value) return
  dismissing.value = true
  try {
    await geoCampaignApi.opportunityDismiss(row.id, dismissReason.value.trim())
    notification.success({
      message: '这一条不做了',
      description: '理由已经留在这一条的留痕里；这一行现在的状态以下一次读回来为准，界面上不自己盖章。',
    })
    dismissReason.value = ''
    await load()
  } catch (e) {
    notification.error({ message: '放弃未受理', description: describeHttpError(e) })
    logError('geocampaign/放弃机会', e)
  } finally {
    dismissing.value = false
  }
}

function openTrace(row: GeoOpportunity) {
  drawerRow.value = row
  drawerOpen.value = true
}

watch(() => props.runId, () => {
  activeId.value = null
  selectedIds.value = []
  cancelBatchFix()
  resetQuote()
  void load()
}, { immediate: true })
watch(includeResolved, () => void load())
</script>

<template>
  <UiCard as="section" class="geo-opp" data-card="opportunity" padding="lg">
    <div class="geo-opp__head">
      <div class="geo-opp__head-main">
        <h3 class="geo-opp__title">机会问题（补哪一页）</h3>
        <p v-if="list" class="geo-opp__summary">{{ summarySentence(list) }}</p>
      </div>
      <!-- 玻璃工具条：开关与刷新收进右上角一条，窄屏自动折行 -->
      <div class="geo-opp__toolbar">
        <a-switch v-model:checked="includeResolved" size="small" />
        <span class="geo-opp__toolbar-label">把「已达成」的那几行也列出来</span>
        <a-button size="small" :loading="loading" :disabled="loading" @click="load">刷新</a-button>
      </div>
    </div>

    <p v-if="list && list.unmeasuredQuestions" class="geo-opp__unmeasured">{{ UNMEASURED_NOTE }}</p>
    <details class="geo-opp__notes">
      <summary>口径说明</summary>
      <div class="geo-opp__notes-body">
        <p class="geo-opp__scope">{{ SCOPE_NOTE }}</p>
      </div>
    </details>

    <StateBlock v-if="loading && !list" state="not-measured" title="正在读这一份机会清单" />
    <StateBlock v-else-if="error" state="error" :detail="error" />
    <StateBlock v-else-if="list && !rows.length" state="empty"
      title="这一份清单里没有还差着的题"
      next="要么这一轮的题全被覆盖并被引用了（那是好事），要么这一轮的机会那一段没算出来——回报告「没测到的部分」看轮次上留的那句原因，或重跑一轮" />

    <!-- 勾选工具条：玻璃浮条，唯一蓝色主按钮就在这一条上 -->
    <div v-if="list && rows.length" class="geo-opp__fixbar">
      <span data-action="select-all-opportunities">
        <a-checkbox
          :checked="allRowsSelected"
          :indeterminate="someRowsSelected"
          :disabled="batchWorking"
          @change="(e: any) => toggleSelectAllRows(!!e.target.checked)"
        >
          全选（{{ selectableRows.length }} 条）
        </a-checkbox>
      </span>
      <a-button
        size="small"
        type="primary"
        :loading="batchWorking"
        :disabled="!selectedRows.length || batchWorking"
        data-action="fix-selected-opportunities"
        @click="previewBatchFix"
      >
        {{ batchButtonText }}
      </a-button>
      <span v-if="batchWorking" class="geo-opp__current" data-testid="geo-opp-fix-current">
        {{ latestBatchLog || '正在提交任务…' }}
      </span>
      <span v-else-if="!selectedRows.length" class="geo-opp__meta">
        勾选要修复的机会问题，或勾全选后点一键修复（先看预估再确认，成内容会调模型）
      </span>
    </div>

    <div v-if="batchLogs.length" class="geo-opp__log" data-testid="geo-opp-fix-log">
      <div class="geo-opp__log-head">
        <span class="geo-opp__log-title">修复步骤日志</span>
        <span class="geo-opp__log-status" :class="{ 'is-running': batchWorking }">
          {{ batchWorking ? '执行中，实时更新…' : '已结束' }}
        </span>
      </div>
      <div ref="batchLogRef" class="geo-opp__log-body">
        <div v-for="(line, idx) in batchLogs" :key="idx" class="geo-opp__log-line">{{ line }}</div>
      </div>
    </div>

    <div v-if="batchQuotes.length || batchRejected.length" class="geo-opp__batch-panel">
      <div class="geo-opp__panel-title">
        确认一键修复所选机会（{{ batchQuotes.length }} 条可执行）
      </div>
      <ul class="geo-opp__batch-list">
        <li v-for="quote in batchQuotes" :key="quote.row.id">
          <span class="geo-opp__question">{{ quote.row.questionText }}</span>
          <span class="geo-opp__meta">
            {{ quote.estimate.actionLabel || quote.row.actionLabel || quote.row.actionType }}
            · 预估 {{ quote.estimate.estimatedTokens }} token · 调用 {{ quote.estimate.callCount }} 次
          </span>
        </li>
      </ul>
      <p v-if="batchRejected.length" class="geo-opp__notice">
        以下暂不受理：{{ batchRejected.map(item => `「${item.row.questionText}」：${item.reason}`).join('；') }}
      </p>
      <p class="geo-opp__panel-note">
        合计预估 {{ batchTotalTokens }} token（估算不是账单）；确认后逐条产出草稿，草稿尚未上线。
      </p>
      <a-checkbox v-if="batchQuotes.length" v-model:checked="batchConfirmChecked">
        {{ DRAFT_CONFIRM_TEXT }}
      </a-checkbox>
      <div class="geo-opp__confirm-actions">
        <a-button
          danger
          :disabled="!batchConfirmChecked || batchWorking"
          :loading="batchWorking"
          data-action="confirm-batch-fix"
          @click="executeBatchFix"
        >
          确认修复所选（{{ batchQuotes.length }}条）
        </a-button>
        <a-button :disabled="batchWorking" @click="cancelBatchFix">取消</a-button>
      </div>
    </div>

    <div v-if="list && rows.length" class="geo-opp__scroll">
      <table class="geo-opp__table">
        <thead>
          <tr>
            <th></th>
            <th>用户会这么问 AI 的原话</th>
            <th>差在哪一步</th>
            <th>这一轮的观测</th>
            <th>状态</th>
            <th>产出对象</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" :data-active="row.id === activeId ? '1' : '0'">
            <td>
              <a-checkbox
                v-if="canBatchRow(row)"
                :checked="isRowSelected(row)"
                :disabled="batchWorking"
                @change="() => toggleRowSelection(row)"
              />
            </td>
            <td>
              <div class="geo-opp__question">{{ row.questionText }}</div>
              <div class="geo-opp__meta">核心词 {{ row.coreWord || PH_DASH }} · 第 {{ row.runId }} 轮算出</div>
            </td>
            <td>
              <StatusTag domain="geoGapType" :status="row.gapType" :label="row.gapTypeLabel" />
              <div class="geo-opp__definition">{{ row.gapDefinition || PH_DASH }}</div>
            </td>
            <td class="geo-opp__meta">{{ evidenceText(row) }}</td>
            <td>
              <StatusTag domain="geoOpportunityState" :status="row.state" :label="row.stateLabel" />
              <!-- 「未验证」是一句话，不是第五个状态词：它说的不是「我们做到哪一步」，
                   而是「下一轮跑到这道题没有」（§11.5 第四条） -->
              <div v-if="row.verificationNote" class="geo-opp__unverified">{{ row.verificationNote }}</div>
              <div v-if="row.dismissedReason" class="geo-opp__meta">理由：{{ row.dismissedReason }}</div>
            </td>
            <td class="geo-opp__meta">{{ draftRefText(row) }}</td>
            <td>
              <div class="geo-opp__row-actions">
                <a-button size="small" @click="selectRow(row)">
                  {{ row.id === activeId ? '收起' : '怎么办' }}
                </a-button>
                <a-button size="small" type="link" @click="openTrace(row)">留痕</a-button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 预估与确认面板：只对【当前选中的那一行】开，换行就整块重置，不留一份过期价在下面 -->
    <div v-if="active" class="geo-opp__panel" :data-opportunity="active.id">
      <div class="geo-opp__panel-title">{{ active.questionText }}</div>
      <p class="geo-opp__panel-note">
        这一条现在算「{{ active.gapTypeLabel || active.gapType }}」。四个动作都不自己写内容，
        各自转交给系统里已经在花钱的那条流水线，所以产出的是<b>草稿</b>，发布由内容自己的动作决定。
      </p>

      <div class="geo-opp__actions">
        <button v-for="key in keys" :key="key" type="button" class="geo-opp__action"
          :class="{ 'geo-opp__action--on': key === selectedAction }" :disabled="submitting"
          @click="pickAction(key)">
          <span class="geo-opp__action-label">
            {{ actionLabel(vocabulary, key, key === active.actionType ? active.actionLabel : null) }}
          </span>
          <span class="geo-opp__action-def">{{ actionDefinition(vocabulary, key) }}</span>
        </button>
      </div>
      <p v-if="!keys.length" class="geo-opp__meta">
        动作词表还没到手（后端的 vocabulary 里没有 opportunityActions 这一族），所以这里一个按钮都不摆。
      </p>

      <div class="geo-opp__quote">
        <a-button size="small" :loading="estimating" :disabled="!selectedAction || submitting"
          @click="loadEstimate">
          看这个动作的预估（一次模型都不调）
        </a-button>
        <span v-if="!estimate" class="geo-opp__meta">
          没看预估之前主按钮按不动：这一发真花钱，也真往站点里写内容。
        </span>
      </div>

      <table v-if="estimate" class="geo-opp__estimate">
        <tbody>
          <tr v-for="line in lines" :key="line.label">
            <th>{{ line.label }}</th>
            <td>{{ line.value }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="estimate && !estimate.notice" class="geo-opp__panel-note">
        预估与按下去真跑的是同一处算出来的：这一屏不自己乘 Token，也不猜哪条流水线更贵。
      </p>
      <!-- 「预计 token」那一行是字数除以 4 这把尺的下界，不是账单；上面那句 notice 讲的是受不受理 -->
      <TokenBasisNote :text="estimate?.tokenBasis" />
      <p v-if="notice" class="geo-opp__notice">{{ notice }}</p>

      <div class="geo-opp__confirm">
        <!-- 勾选框自己不能被禁用：闸是「没勾 ⇒ 按不动」，锁掉勾这一步等于永远过不了第二道闸。
             但主按钮一直摆着，由 gate.text 说清现在按不动是因为什么——
             藏起按钮用户就只知道「没有这一发」，不知道「差哪一步」。 -->
        <a-checkbox v-if="estimate && !notice" v-model:checked="confirmChecked">{{ DRAFT_CONFIRM_TEXT }}</a-checkbox>
        <div class="geo-opp__confirm-actions">
          <a-button danger :disabled="submitting || gate.disabled" :loading="submitting" @click="submitDraft">
            {{ gate.text }}
          </a-button>
          <span class="geo-opp__meta">
            走完这一发只是把草稿产出来；它发布之后，下一轮跑到这道题才会把这一条验证掉。
          </span>
        </div>
      </div>

      <div v-if="!isSettledState(active.state)" class="geo-opp__dismiss">
        <div class="geo-opp__dismiss-title">不做这一条也要留下是谁的决定</div>
        <a-textarea v-model:value="dismissReason" :maxlength="DISMISS_REASON_MAX" :rows="2"
          placeholder="例如：这道题不是我们的客户会问的 / 内容已经在别的页面里" />
        <div class="geo-opp__confirm-actions">
          <a-button size="small" :disabled="dismissBlocked" :loading="dismissing" @click="submitDismiss">
            放弃这一条
          </a-button>
          <span class="geo-opp__meta">
            放弃是终态：要往回走只能等下一轮诊断按观测重算，界面上没有「撤销放弃」那一发。
          </span>
        </div>
      </div>
    </div>

    <GeoOpportunityDrawer v-model:open="drawerOpen" :opportunity="drawerRow" :vocabulary="vocabulary" />
  </UiCard>
</template>

<style scoped lang="less">
.geo-opp {
  margin-bottom: 18px;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);

  /* 动效：按下去的轻微回弹 + 颜色过渡（Apple HIG：短暂、可打断） */
  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn, 7px);
    transition:
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1)),
      background var(--ui-dur-fast, 0.16s) ease,
      border-color var(--ui-dur-fast, 0.16s) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }
  }

  /* ── 页头：标题在左，玻璃工具条在右（窄屏折行） ── */
  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px 18px;
    flex-wrap: wrap;
  }

  &__head-main {
    flex: 1 1 260px;
    min-width: 0;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-section-title, 16px);
    font-weight: 600;
    line-height: 1.4;

    &::before {
      content: '';
      flex: none;
      width: 3px;
      height: 14px;
      border-radius: 2px;
      background: var(--ui-accent, #0071ec);
    }
  }

  &__summary {
    margin: 0 0 4px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-body, 13px);
    font-weight: 500;
    line-height: 1.6;
  }

  &__scope,
  &__meta {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
  }

  &__scope {
    margin: 6px 0 0;
    line-height: 1.7;
  }

  /* 玻璃工具条：只允许工具条 / 抽屉 / 弹层 / Sheet，内容卡本身始终纯白不透明 */
  &__toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 5px 10px;
    background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-field, 9px);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
    backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  }

  &__toolbar-label {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
  }

  &__unmeasured {
    margin: 12px 0 0;
    padding: 8px 12px;
    color: var(--ui-orange-text, #b76300);
    background: var(--ui-surface-subtle, #f7f8fb);
    border-left: 3px solid var(--ui-orange-text, #b76300);
    border-radius: 0 8px 8px 0;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.7;
  }

  &__notes {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));

    summary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      font-size: var(--ui-font-caption, 12.5px);
      cursor: pointer;
      list-style: none;
      user-select: none;

      &::-webkit-details-marker {
        display: none;
      }

      &::before {
        content: '+';
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 14px;
        height: 14px;
        border: 1px solid var(--ui-label-3, rgba(60, 60, 67, 0.5));
        border-radius: 50%;
        font-size: 11px;
        line-height: 1;
        transition: color var(--ui-dur-fast, 0.16s) ease, border-color var(--ui-dur-fast, 0.16s) ease;
      }

      &:hover {
        color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
      }
    }
  }

  &__notes[open] summary {
    margin-bottom: 6px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));

    &::before {
      content: '−';
    }
  }

  &__notes-body {
    p:first-child {
      margin-top: 0;
    }
  }

  /* ── 勾选工具条：玻璃浮条 + 唯一蓝色主按钮 ── */
  &__fixbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 10px;
    margin: 14px 0 8px;
    padding: 8px 12px;
    background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-tile, 14px);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
    backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  }

  &__current {
    max-width: 100%;
    color: var(--ui-accent-text, #0062ce);
    font-size: var(--ui-font-caption, 12.5px);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__log {
    margin: 8px 0;
    padding: 10px 12px;
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-field, 9px);
  }

  &__log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__log-title {
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 600;
  }

  &__log-status {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-micro, 11.5px);

    &.is-running {
      color: var(--ui-accent-text, #0062ce);
    }
  }

  &__log-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 168px;
    overflow-y: auto;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.55;
    font-variant-numeric: tabular-nums;
  }

  &__log-line {
    word-break: break-all;
  }

  &__batch-panel {
    margin: 10px 0 12px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-tile, 14px);
  }

  &__batch-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 8px 0;
    padding-left: 18px;

    li {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
  }

  /* ── 清单表：44px 行高、纯白卡内一张表、选中行落主色浅底 ── */
  &__scroll {
    margin-top: 14px;
    overflow-x: auto;
  }

  &__table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-body, 13px);
    font-variant-numeric: tabular-nums;

    th {
      padding: 8px 10px;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      background: var(--ui-surface-subtle, #f7f8fb);
      border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
      font-size: var(--ui-font-caption, 12.5px);
      font-weight: 500;
      text-align: left;
      white-space: nowrap;

      &:first-child {
        padding-left: 12px;
        border-radius: 8px 0 0 8px;
      }

      &:last-child {
        padding-right: 12px;
        border-radius: 0 8px 8px 0;
      }
    }

    td {
      padding: 11px 10px;
      color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
      border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
      vertical-align: top;
      transition: background var(--ui-dur-fast, 0.16s) ease;

      &:first-child {
        padding-left: 12px;
      }

      &:last-child {
        padding-right: 12px;
      }
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    tbody tr:hover td {
      background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
    }

    tbody tr[data-active='1'] td,
    tbody tr[data-active='1']:hover td {
      background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    }

    tbody tr[data-active='1'] td:first-child {
      box-shadow: inset 3px 0 0 var(--ui-accent, #0071ec);
    }
  }

  &__question {
    color: var(--ui-label, #1d1d1f);
    font-weight: 600;
  }

  &__definition {
    margin-top: 4px;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.6;
  }

  &__unverified {
    margin-top: 4px;
    color: var(--ui-orange-text, #b76300);
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.6;
  }

  &__row-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  /* ── 单行预估与确认面板：灰底内嵌块，打开时 4px 上浮淡入 ── */
  &__panel {
    margin-top: 16px;
    padding: 14px 16px;
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-tile, 14px);
    animation: geo-opp-rise var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
  }

  &__panel-title {
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
  }

  &__panel-note {
    margin: 6px 0 0;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.7;
  }

  &__actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 12px 0 0;
  }

  /* 四个动作是可选砖块（不是按钮组）：灰底面板上的纯白小砖 */
  &__action {
    display: flex;
    flex-direction: column;
    gap: 3px;
    flex: 1 1 190px;
    padding: 9px 12px;
    color: var(--ui-label, #1d1d1f);
    font-family: inherit;
    text-align: left;
    background: var(--ui-surface, #ffffff);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-field, 9px);
    box-shadow: var(--ui-shadow-control);
    cursor: pointer;
    transition:
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1)),
      border-color var(--ui-dur-fast, 0.16s) ease,
      background var(--ui-dur-fast, 0.16s) ease,
      box-shadow var(--ui-dur-fast, 0.16s) ease;

    &:hover:not(:disabled) {
      border-color: var(--ui-accent, #0071ec);
      transform: translateY(-1px);
    }

    &:active:not(:disabled) {
      transform: scale(0.985);
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(--ui-shadow-focus, 0 0 0 3px var(--ui-focus-ring));
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }
  }

  &__action--on {
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }

  &__action--on &__action-label {
    color: var(--ui-accent-text, #0062ce);
  }

  &__action-label {
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
  }

  &__action-def {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.55;
  }

  &__quote {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 14px;
  }

  &__estimate {
    margin-top: 12px;
    border-collapse: collapse;
    font-size: var(--ui-font-body, 13px);
    font-variant-numeric: tabular-nums;

    th {
      padding: 4px 12px 4px 0;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      font-weight: 400;
      text-align: left;
      white-space: nowrap;
      vertical-align: top;
    }

    td {
      padding: 4px 0;
      color: var(--ui-label, #1d1d1f);
      vertical-align: top;
    }
  }

  // 「这一发不会受理」是数据不是异常：橙色明写，不改写成「操作失败」
  &__notice {
    margin: 12px 0 0;
    padding: 8px 12px;
    color: var(--ui-orange-text, #b76300);
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.7;
    background: var(--ui-surface-subtle, #f7f8fb);
    border-left: 3px solid var(--ui-orange-text, #b76300);
    border-radius: 0 8px 8px 0;
  }

  &__confirm {
    margin-top: 14px;
  }

  &__dismiss {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  &__confirm-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 10px;
  }

  &__dismiss-title {
    margin-bottom: 6px;
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
  }
}

@keyframes geo-opp-rise {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-opp {
    :deep(.ant-btn) {
      transition: none;

      &:active:not(:disabled) {
        transform: none;
      }
    }

    &__panel {
      animation: none;
    }

    &__action {
      transition: none;

      &:hover:not(:disabled),
      &:active:not(:disabled) {
        transform: none;
      }
    }

    &__table td,
    &__notes summary::before {
      transition: none;
    }
  }
}
</style>
