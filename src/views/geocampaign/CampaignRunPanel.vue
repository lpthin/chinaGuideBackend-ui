<script setup lang="ts">
/**
 * 预估与确认（Spec-F §10-3、§6.2 两段式）：一轮诊断唯一的花钱出口。
 *
 * 四道规矩钉在这里，一条都不能省：
 * 1. 先看预估——`estimate` 为 null 时主按钮禁用，「先跑起来再看价」在这一步做不到；
 * 2. `notice` 非空 ⇒ 这一轮不会受理：按钮文字直接念「这一轮不会受理」，理由原样显示（不改写成「参数错误」）；
 * 3. 必须勾确认才发 `confirm: true`——后端 GEO_CAMPAIGN_CONFIRM_REQUIRED 判的就是这一个布尔值；
 * 4. 这个计划已经有一轮在跑 ⇒ 按钮按不动并说清在等谁（#125）：让它点下去就是同一批题付两遍钱，
 *    而那第二笔账不在用户刚看过的预估里——被判定为「停着」的那一轮不算在飞，理由见 liveRunOf。
 *
 * 预估走的是 GET，一次模型都不调（§11.3 的验收点），所以它可以反复按。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import notification from 'ant-design-vue/es/notification'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import {
  geoCampaignApi,
  geoRunIsInFlight,
  type GeoEstimate,
  type GeoRun,
} from '../../api/geoCampaign'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { formatDateTimeWithZone } from '../../utils/format'
import {
  UNMEASURABLE_HINT,
  UNMEASURABLE_TITLE,
  billingLine,
  estimateLines,
  liveRunOf,
  runGate,
  runPercent,
  unmeasurableNoticeOf,
} from './geoCampaignModel'

const props = defineProps<{
  campaignId: number | null
  /** 平台/配额那两格词表由外层一次取回，轮次状态标签也从这里读 */
  runStatusLabels?: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'started', run: GeoRun): void
  (e: 'view-report', runId: number): void
}>()

const estimate = ref<GeoEstimate | null>(null)
const estimating = ref(false)
const confirmChecked = ref(false)
const starting = ref(false)
const runs = ref<GeoRun[]>([])
const runsLoading = ref(false)
const runsError = ref<string | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null

const lines = computed(() => (estimate.value ? estimateLines(estimate.value) : []))
/** 判不了覆盖率那几道题（#142）：null 时整块不出现，界面不许自己编一句警告 */
const unmeasurableNotice = computed(() => unmeasurableNoticeOf(estimate.value))
// 在飞的那一轮从轮次列表里读（#125）：判据跟后端 liveRunOf 同一份，被判定为停着的那一轮不算在飞，
// 否则一条带死的行会把这个计划永久锁死，出路只剩删计划重建。
const liveRun = computed(() => liveRunOf(runs.value))
const gate = computed(() => runGate({
  estimate: estimate.value,
  confirmChecked: confirmChecked.value,
  starting: starting.value,
  liveRun: liveRun.value,
}))

function statusLabel(run: GeoRun): string {
  return props.runStatusLabels?.[run.status] || run.statusLabel || run.status
}

function reset() {
  estimate.value = null
  confirmChecked.value = false
  runs.value = []
  stopPolling()
}

async function loadEstimate() {
  if (!props.campaignId) return
  estimating.value = true
  try {
    estimate.value = await geoCampaignApi.estimate(props.campaignId)
    // 价变了就要重新点头：勾留着等于替一个没看过的数字签字
    confirmChecked.value = false
  } catch (e) {
    notification.error({ message: '预估失败', description: describeHttpError(e) })
    logError('geocampaign/预估', e)
  } finally {
    estimating.value = false
  }
}

async function loadRuns() {
  if (!props.campaignId) return
  runsLoading.value = true
  runsError.value = null
  try {
    runs.value = await geoCampaignApi.runs(props.campaignId)
    armPolling()
  } catch (e) {
    runsError.value = describeHttpError(e)
    logError('geocampaign/轮次', e)
  } finally {
    runsLoading.value = false
  }
}

/** 有轮次在跑就每 5 秒回读一次；全部落定即停手，不留下一个空转的定时器 */
function armPolling() {
  // 判据用 liveRunOf 而不是状态词：被判定为「停着」的那一条再敲也敲不出新进度，
  // 让它一直轮着等于替一条死行空转网络（#125）
  if (liveRunOf(runs.value)) {
    startPolling()
  } else {
    stopPolling()
  }
}

function startPolling() {
  if (pollTimer) return
  pollTimer = setInterval(async () => {
    if (!props.campaignId) return stopPolling()
    try {
      runs.value = await geoCampaignApi.runs(props.campaignId)
    } catch (e) {
      // 轮询失败只停表并报一句：轮次本身在后端照样跑完，别把「我读不到」说成「它停了」
      logError('geocampaign/进度轮询', e)
      stopPolling()
      runsError.value = '进度自动刷新已停止，可点「刷新轮次」继续看；后台那一轮照样在跑。'
    }
    armPolling()
  }, 5000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function startRun() {
  if (!props.campaignId || gate.value.disabled) return
  starting.value = true
  try {
    const run = await geoCampaignApi.run(props.campaignId, true)
    notification.success({
      message: '这一轮已排队',
      description: '后台正在按题 × 平台 × 重复次数逐个提问，进度看下面那一排。',
    })
    emit('started', run)
    await loadRuns()
  } catch (e) {
    notification.error({ message: '起跑失败', description: describeHttpError(e) })
    logError('geocampaign/起跑', e)
  } finally {
    starting.value = false
  }
}

watch(() => props.campaignId, () => {
  // 切计划就重取轮次：换一个已有轮次的计划进来还停在「还没跑过一轮」，是把有账说成没账（§9.6）
  reset()
  void loadRuns()
}, { immediate: true })
onBeforeUnmount(stopPolling)

defineExpose({ loadEstimate, loadRuns, reset })
</script>

<template>
  <div class="geo-run-panel">
    <div class="geo-run-panel__head">
      <h4 class="geo-run-panel__title">预估与确认</h4>
      <div class="geo-run-panel__head-actions">
        <a-button size="small" :loading="estimating" :disabled="!campaignId" @click="loadEstimate">
          先估算这一轮
        </a-button>
        <a-button size="small" :loading="runsLoading" :disabled="!campaignId" @click="loadRuns">刷新轮次</a-button>
      </div>
    </div>

    <p class="geo-run-panel__note">
      「先估算这一轮」一次模型都不调用，它只把「题数 × 平台数 × 重复次数」与判定那一段的条数算出来给你看；
      按「确认并开始诊断」才会真的向第三方模型逐个发问并消耗 Token 配额。
      表里那六行分成两段：提问与判定（推荐位、情感三档）各花各的钱，这一屏只放行提问那一段。
    </p>

    <StateBlock v-if="!campaignId" state="empty" title="还没有诊断计划"
      next="回到本步往上填好平台与重复次数并保存计划，这里才有可预估的对象" />

    <template v-else>
      <div v-if="estimate" class="geo-run-panel__receipt">
        <table class="geo-run-panel__estimate">
          <tbody>
            <tr v-for="line in lines" :key="line.label">
              <th>{{ line.label }}</th>
              <td class="geo-run-panel__estimate-value">{{ line.value }}</td>
              <td class="geo-run-panel__estimate-note">{{ line.note }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="geo-run-panel__empty-estimate">还没有取到预估：按上面那个按钮先看价。</p>

      <!-- 上面那几行 token 是字数除以 4 这把尺量出来的下界；它和「这一轮受不受理」是两件事，各占一行 -->
      <TokenBasisNote :text="estimate?.tokenBasis" />

      <p v-if="estimate" class="geo-run-panel__billing">{{ billingLine(estimate) }}</p>

      <!-- G9：钱怎么走的那三条（部分成功按实际 token 扣 / 重跑按新一轮 / 被拒不收钱）。
           文案出自服务端，与交付说明同一份口径；这里只负责摆出来，不替它改写。 -->
      <p v-if="estimate?.billingNotice" class="geo-run-panel__billing geo-run-panel__terms">
        {{ estimate.billingNotice }}
      </p>

      <a-alert
        v-if="estimate?.notice"
        type="warning"
        show-icon
        :message="estimate.notice"
        class="geo-run-panel__notice"
      />

      <div
        v-if="unmeasurableNotice"
        class="geo-run-panel__unmeasurable"
        data-unmeasurable="true"
      >
        <div class="geo-run-panel__unmeasurable-title">{{ UNMEASURABLE_TITLE }}</div>
        <p class="geo-run-panel__unmeasurable-body">{{ unmeasurableNotice }}</p>
        <p class="geo-run-panel__unmeasurable-hint">{{ UNMEASURABLE_HINT }}</p>
      </div>

      <div v-if="estimate && !estimate.notice" class="geo-run-panel__confirm">
        <a-checkbox v-model:checked="confirmChecked">
          我已看过上面那几行，确认这一轮会真的调用模型提问 {{ estimate.callCount }} 次并消耗 Token 配额
        </a-checkbox>
        <p class="geo-run-panel__confirm-note">
          这一发只花「提问」那一段的钱。判定（推荐位与情感三档）是第二段、另一次点头，
          报告那一屏才按得到——它不会跟着这一轮偷偷扣。
        </p>
      </div>

      <div class="geo-run-panel__actions">
        <a-button
          type="primary"
          :disabled="gate.disabled"
          :loading="starting"
          @click="startRun"
        >{{ gate.text }}</a-button>
        <span v-if="liveRun" class="geo-run-panel__waiting">
          <template v-if="liveRun?.queuedReason">
            轮次 {{ liveRun?.id }} 还在排队（还没开始提问、一分钱没花）：
          </template>
          <template v-else>
            轮次 {{ liveRun?.id }} 还在跑（{{ liveRun?.stageText || '正在提问' }}，进度 {{ runPercent(liveRun) }}%）：
          </template>
          两轮一起点等于同一批题问两遍、付两遍钱，而后起那一轮的账不在你刚看过的预估里。
          真想同时问多个品牌，请给每个品牌各建一个计划。
        </span>
        <span v-else-if="estimate?.notice" class="geo-run-panel__denied">
          上面的理由没消掉之前，这个按钮按不下去——它不是坏了。
        </span>
      </div>

      <div class="geo-run-panel__runs">
        <h5 class="geo-run-panel__runs-title">这个计划的轮次</h5>
        <StateBlock v-if="runsError" state="error" :detail="runsError" />
        <StateBlock v-else-if="!runs.length" state="empty" title="还没跑过一轮"
          next="看过预估并勾选确认后，按上面的按钮起第一轮" />
        <ul v-else class="geo-run-panel__run-list">
          <li v-for="run in runs" :key="run.id" class="geo-run-panel__run">
            <div class="geo-run-panel__run-head">
              <StatusTag domain="geoRun" :status="run.status" :label="statusLabel(run)" />
              <StatusTag domain="geoJudgeState" :status="run.judgeState" :label="run.judgeStateLabel" />
              <a-button
                v-if="run.status === 'SUCCEEDED' || run.status === 'PARTIAL'"
                class="geo-run-panel__run-report"
                size="small"
                type="link"
                @click="emit('view-report', run.id)"
              >看报告</a-button>
            </div>
            <span class="geo-run-panel__run-meta">
              第 {{ run.id }} 轮 · {{ formatDateTimeWithZone(run.createdAt) }} ·
              取到 {{ run.callCount ?? 0 }} 次、未取到 {{ run.failedCallCount ?? 0 }} 次 ·
              提问 {{ run.promptTokens ?? 0 }} + {{ run.completionTokens ?? 0 }} Token ·
              判定 {{ run.judgeCallCount ?? 0 }} 条 {{ (run.judgePromptTokens ?? 0) + (run.judgeCompletionTokens ?? 0) }} Token
            </span>
            <div v-if="run.stageText" class="geo-run-panel__run-stage">{{ run.stageText }}</div>
            <a-progress
              v-if="geoRunIsInFlight(run.status)"
              :percent="runPercent(run)"
              size="small"
              :show-info="false"
            />
            <div v-if="run.queuedReason" class="geo-run-panel__run-queued">{{ run.queuedReason }}</div>
            <div v-if="run.stalledReason" class="geo-run-panel__run-stalled">{{ run.stalledReason }}</div>
            <div v-if="run.judgeStalledReason" class="geo-run-panel__run-stalled">{{ run.judgeStalledReason }}</div>
            <div v-if="run.errorMessage" class="geo-run-panel__run-error">{{ run.errorMessage }}</div>
            <div v-if="run.judgeErrorMessage" class="geo-run-panel__run-error">{{ run.judgeErrorMessage }}</div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped lang="less">
.geo-run-panel {
  margin-top: 16px;
  padding: 20px 22px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
    transition:
      transform var(--ui-dur-press) var(--ui-ease-press),
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px 14px;
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.01em;
  }

  &__head-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__note {
    margin: 10px 0 16px;
    padding: 10px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-accent);
    border-radius: 0 var(--ui-radius-field) var(--ui-radius-field) 0;
  }

  &__receipt {
    padding: 4px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__estimate {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--ui-font-body);

    th {
      width: 128px;
      padding: 10px 10px 10px 0;
      color: var(--ui-label-2);
      font-weight: 500;
      text-align: left;
      vertical-align: top;
      white-space: nowrap;
    }

    td {
      padding: 10px 8px;
      vertical-align: top;
    }

    tbody tr + tr th,
    tbody tr + tr td {
      border-top: 1px solid var(--ui-hairline);
    }
  }

  &__estimate-value {
    width: 156px;
    color: var(--ui-label);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  &__estimate-note {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__empty-estimate {
    margin: 0 0 12px;
    padding: 12px 14px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface-subtle);
    border: 1px dashed var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }

  &__billing {
    margin: 10px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    font-variant-numeric: tabular-nums;
  }

  &__terms {
    margin-top: 8px;
    padding: 10px 12px;
    line-height: 1.7;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }

  &__notice {
    margin-top: 12px;
    border-radius: var(--ui-radius-field);
  }

  /* 与上面那条 notice 分得开：那一条是「不受理」，这一条是「受理，但有一段拿不到数」 */
  &__unmeasurable {
    margin-top: 12px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 var(--ui-radius-field) var(--ui-radius-field) 0;
  }

  &__unmeasurable-title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__unmeasurable-body {
    margin: 6px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__unmeasurable-hint {
    margin: 6px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__confirm {
    margin-top: 14px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    animation: geo-run-reveal var(--ui-dur-popover) var(--ui-ease-spring) both;

    :deep(.ant-checkbox-wrapper) {
      align-items: flex-start;
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      line-height: var(--ui-font-body-line);
    }

    :deep(.ant-checkbox) {
      margin-top: 2px;
    }
  }

  &__confirm-note {
    margin: 6px 0 0;
    padding-left: 24px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 12px;
    margin-top: 16px;

    :deep(.ant-btn-primary) {
      min-width: 136px;
    }
  }

  &__denied {
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    line-height: 1.65;
  }

  &__runs {
    margin-top: 20px;
    padding-top: 18px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__runs-title {
    margin: 0 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__run-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__run {
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    animation: geo-run-reveal var(--ui-dur-popover) var(--ui-ease-spring) both;
    transition:
      border-color var(--ui-dur-fast) ease,
      box-shadow var(--ui-dur-fast) ease;

    &:hover {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-control);
    }

    :deep(.ant-progress) {
      margin-top: 8px;
    }
  }

  &__run-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  &__run-report {
    margin-left: auto;
  }

  &__run-meta,
  &__run-stage {
    display: block;
    margin-top: 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    font-variant-numeric: tabular-nums;
  }

  &__run-stage {
    color: var(--ui-label-2);
  }

  &__run-queued,
  &__run-stalled,
  &__run-error {
    margin-top: 8px;
    padding: 6px 10px;
    font-size: var(--ui-font-caption);
    line-height: 1.65;
    background: var(--ui-surface);
    border-left-width: 3px;
    border-left-style: solid;
    border-radius: 0 var(--ui-radius-sm) var(--ui-radius-sm) 0;
  }

  &__run-queued {
    color: var(--ui-label-2);
    border-left-color: var(--ui-hairline);
  }

  // 「停着不动」是警告不是失败：这一轮的状态词一个字没改（#108），界面只补一句出路
  &__run-stalled {
    color: var(--ui-orange-text);
    border-left-color: var(--ui-orange-text);
  }

  &__run-error {
    color: var(--ui-danger-text);
    border-left-color: var(--ui-danger-text);
  }

  &__waiting {
    flex: 1 1 260px;
    min-width: 0;
    padding: 8px 12px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: 1.65;
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 var(--ui-radius-sm) var(--ui-radius-sm) 0;
  }
}

@keyframes geo-run-reveal {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 720px) {
  .geo-run-panel {
    padding: 16px;

    &__receipt {
      padding: 4px 10px;
    }

    &__estimate {
      th {
        width: 104px;
        white-space: normal;
      }

      td {
        padding: 9px 6px;
      }
    }

    &__estimate-value {
      width: auto;
      white-space: normal;
    }

    &__confirm-note {
      padding-left: 0;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-run-panel {
    :deep(.ant-btn) {
      transition: none;

      &:active:not(:disabled) {
        transform: none;
      }
    }

    &__confirm,
    &__run {
      animation: none;
      transition: none;
    }

    &__run:hover {
      box-shadow: none;
    }
  }
}
</style>
