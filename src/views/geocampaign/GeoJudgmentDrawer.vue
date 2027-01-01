<script setup lang="ts">
/**
 * 判定明细与溯源抽屉（Spec-F §11.4 第四条在这一屏的落点）。
 *
 * 这一屏存在的理由只有一句：<b>报告上每一个「在推荐位 / 正面」都必须点得开，点开必须看得见原文那一句</b>。
 * 点不开的语义判定就是一个假数——所以未测量那些行也一起发回来、一起列在这里，
 * 并把后端那句 `notMeasuredReason` 原样念出来。宁可让人看见「这一条判不了，原因是……」，
 * 也不许把三档加起来不到 100% 的那几个洞画成一次成功观测。
 *
 * 三条纪律：
 * 1. 原文是第三方模型产出的内容 ⇒ <b>不用 v-html</b>，高亮走 `highlightParts` 切段渲染；
 * 2. 抽屉里没有任何模型凭据（后端的 `AnswerVo` 本来也不带，界面这里也不去猜）；
 * 3. 「第几项」那一列念的是词表给的 `positionLabel`（「在推荐清单里的第几项」），
 *    §5 明令禁的那个「排名」字样不许在这台机器上出现。
 */
import { computed, ref, watch } from 'vue'
import StateBlock from '../../components/StateBlock.vue'
import {
  type GeoAnswerTrace,
  type GeoJudgment,
  type GeoVocabulary,
} from '../../api/geoCampaign'
import { reportAccessOf } from '../../api/geoReportAccess'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { formatDateTimeWithZone } from '../../utils/format'
import { PH_DASH, PH_NOT_MEASURED } from '../../utils/display'
import { highlightParts } from './geoCampaignModel'

const props = defineProps<{
  open: boolean
  runId: number | null
  /**
   * 只读外链模式（Spec-G G6）：这一抽屉的判定行与原文都从公开那六个 GET 读，
   * 于是「客户点得开原文」和「租户自己点得开」走的是同一份形状，不是第二套代码。
   */
  token?: string | null
  vocabulary: GeoVocabulary | null
}>()

const emit = defineEmits<{ (e: 'update:open', value: boolean): void }>()

const judgments = ref<GeoJudgment[] | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const trace = ref<GeoAnswerTrace | null>(null)
const traceJudgment = ref<GeoJudgment | null>(null)
const traceLoading = ref(false)
const traceError = ref<string | null>(null)

const unmeasured = computed(() => (judgments.value ?? []).filter((row) => row.notMeasuredReason))
const judged = computed(() => (judgments.value ?? []).filter((row) => !row.notMeasuredReason))
const mode = computed(() => (trace.value ? 'trace' : 'list'))

const parts = computed(() => highlightParts(trace.value?.answerText, traceJudgment.value?.matchedText))

/**
 * 抽屉的读法与报告页共用同一条岔口（`reportAccessOf`）：有令牌走公开口，没令牌按轮次走登录态。
 * 两份形状各写一遍查询，就是下一次「客户那边点不开原文」的来源。
 */
const access = computed(() => reportAccessOf({ runId: props.runId, token: props.token }))

async function load() {
  const source = access.value
  if (!source) return
  loading.value = true
  error.value = null
  try {
    judgments.value = await source.judgments()
  } catch (e) {
    error.value = describeHttpError(e)
    logError('geocampaign/判定明细', e)
  } finally {
    loading.value = false
  }
}

async function openTrace(row: GeoJudgment) {
  const source = access.value
  if (!source) return
  traceLoading.value = true
  traceError.value = null
  try {
    // 公开口这一发问的是（令牌绑定的那一轮, 这一条）：后端会拒绝属于本租户其他轮次的 callId，
    // 界面对此只做一件事——把回的那句原因原样念出来，不改写成「加载失败」
    trace.value = await source.answer(row.callId)
    traceJudgment.value = row
  } catch (e) {
    traceError.value = describeHttpError(e)
    logError('geocampaign/回答溯源', e)
  } finally {
    traceLoading.value = false
  }
}

function backToList() {
  trace.value = null
  traceJudgment.value = null
  traceError.value = null
}

function close() {
  emit('update:open', false)
}

// `immediate` 是给「挂载时就是开着的」那一种用法留的：少了它，外层一进来就带着 open=true 挂它，
// 抽屉会永远停在「还没有读到判定行」——开关在自己的 watch 上，界面上看着像后端没数据。
watch(() => props.open, (value) => {
  if (value && !judgments.value && !loading.value) void load()
}, { immediate: true })

/**
 * 换轮次、换令牌 ⇒ 把手上那一份判定行丢掉。
 *
 * 报告页可以在不卸载抽屉的前提下切到另一轮（工作台上连着点两行「看报告」），
 * 也可能在两条链接之间换（同一轮发过两条）。留着旧那一份，抽屉念的就是<em>上一轮</em>的行，
 * 而标题写着「这一轮的判定明细」——那是界面谎报，跟后端有没有数据无关。
 */
watch(() => [props.runId, props.token], () => {
  judgments.value = null
  trace.value = null
  traceJudgment.value = null
  traceError.value = null
  error.value = null
  if (props.open) void load()
})

function prominenceLabel(row: GeoJudgment): string {
  return row.prominenceLabel || props.vocabulary?.prominences?.[row.prominence ?? ''] || row.prominence || PH_NOT_MEASURED
}

function sentimentLabel(row: GeoJudgment): string {
  return row.sentimentLabel || props.vocabulary?.sentiments?.[row.sentiment ?? ''] || row.sentiment || PH_DASH
}
</script>

<template>
  <a-drawer
    :open="open"
    placement="right"
    :width="720"
    title="这一轮的判定明细与原文溯源"
    class="geo-trace-drawer"
    root-class-name="geo-trace-drawer"
    @close="close"
  >
    <div class="geo-trace">
      <StateBlock v-if="loading" state="not-measured" title="正在读这一轮的判定行" />
      <StateBlock v-else-if="error" state="error" :detail="error" />

      <template v-else-if="mode === 'trace' && trace">
        <a-button size="small" class="geo-trace__back" @click="backToList">← 回到判定明细</a-button>
        <div class="geo-trace__head">
          <div class="geo-trace__question">{{ trace.questionText || PH_DASH }}</div>
          <div class="geo-trace__meta">
            回答来自 {{ trace.modelName || PH_DASH }}{{ trace.provider ? `（${trace.provider}）` : '' }} ·
            第 {{ trace.sampleSeq ?? '?' }} 次采样 · {{ formatDateTimeWithZone(trace.createdAt) }} ·
            判定版本 {{ traceJudgment?.judgePromptVersion || PH_DASH }}
          </div>
          <p v-if="traceJudgment" class="geo-trace__verdict">
            这一格点进来的是「{{ traceJudgment.subject }}」：{{ prominenceLabel(traceJudgment) }} ·
            {{ sentimentLabel(traceJudgment) }}
            <span v-if="traceJudgment.positionRank">
              · {{ traceJudgment.positionLabel }}：{{ traceJudgment.positionRank }}
            </span>
          </p>
          <p v-if="traceJudgment?.evidenceQuote" class="geo-trace__quote">模型给的引句：{{ traceJudgment.evidenceQuote }}</p>
          <p v-if="traceJudgment?.sentimentReason" class="geo-trace__reason">判定理由：{{ traceJudgment.sentimentReason }}</p>
          <p v-if="traceJudgment?.notMeasuredReason" class="geo-trace__unmeasured">
            这一条是未测量：{{ traceJudgment.notMeasuredReason }}
          </p>
        </div>

        <div class="geo-trace__answer">
          <div class="geo-trace__answer-title">回答原文（高亮的那段是我们据以认出这一家的字）</div>
          <pre class="geo-trace__answer-body"><template v-for="(part, index) in parts" :key="index"><span
            :class="part.hit ? 'geo-trace__hit' : ''">{{ part.text }}</span></template></pre>
          <p v-if="!parts.length" class="geo-trace__empty">这一条回答没有可读的原文。</p>
        </div>

        <div v-if="trace.judgments.length > 1" class="geo-trace__others">
          <div class="geo-trace__answer-title">这一条回答同时判出的其它行</div>
          <table class="geo-trace__table">
            <tbody>
              <tr v-for="row in trace.judgments" :key="row.id">
                <td>{{ row.subject }}</td>
                <td>{{ prominenceLabel(row) }}</td>
                <td>{{ sentimentLabel(row) }}</td>
                <td class="geo-trace__cell-note">{{ row.notMeasuredReason || row.evidenceQuote || PH_DASH }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <template v-else-if="judgments">
        <!-- 摘要与判定表同属一张纯白卡：摘要读的是这张表的数，不再另起一块浮在玻璃上 -->
        <div class="geo-trace__panel">
          <p class="geo-trace__summary">
            这一轮共 {{ judgments.length }} 行判定：判成 {{ judged.length }} 行、
            <b>未测量 {{ unmeasured.length }} 行</b>。未测量那些也列在这里——三档加起来不到 100% 的话，
            就是这几个数解释的，不是模型漏报。
          </p>
          <StateBlock v-if="!judgments.length" state="not-measured" title="这一轮一行判定都没有"
            next="判定那一段还没跑过：回报告按「判定这一轮」，它只把已有的回答送进默认对话模型一次，不会重跑提问" />
          <table v-else class="geo-trace__table">
            <thead>
              <tr>
                <th>对象</th>
                <th>档位</th>
                <th>情感</th>
                <th>依据 / 判不成的原因</th>
                <th>原文</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in judgments" :key="row.id" :data-unmeasured="row.notMeasuredReason ? '1' : '0'">
                <td>{{ row.subject }}</td>
                <td>{{ row.notMeasuredReason ? PH_NOT_MEASURED : prominenceLabel(row) }}</td>
                <td>{{ row.notMeasuredReason ? PH_NOT_MEASURED : sentimentLabel(row) }}</td>
                <td class="geo-trace__cell-note">
                  {{ row.notMeasuredReason || row.sentimentReason || row.evidenceQuote || PH_DASH }}
                </td>
                <td>
                  <a-button size="small" type="link" @click="openTrace(row)">看原文</a-button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <StateBlock v-else state="empty" title="还没有读到判定行" next="关掉重开，或回报告页按一次刷新" />

      <!-- 取原文失败那句摆在链条后面：摆在中间会把下面那个 `v-else-if` 接过来，
           结果是「读一次原文失败」把已经拿到的那一排判定行整个变没 -->
      <StateBlock v-if="traceError" state="error" :detail="traceError" />
    </div>
  </a-drawer>
</template>

<style scoped lang="less">
/* 抽屉里的内容块：纯白明细块（--ui-surface + 发丝线 + 轻投影 + 卡片圆角），不跟抽屉外层的玻璃叠在一起。 */
.geo-trace {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
  animation: geo-trace-in var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;

  /* 抽屉内的按钮跟着令牌走：按压回弹 + 键盘聚焦环，动效短暂跟手 */
  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn, 7px);
    transition:
      transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1)),
      background var(--ui-dur-fast, 0.16s) ease,
      border-color var(--ui-dur-fast, 0.16s) ease,
      color var(--ui-dur-fast, 0.16s) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(--ui-shadow-focus, 0 0 0 3px rgba(0, 122, 255, 0.24));
    }
  }

  :deep(.ant-btn-default) {
    color: var(--ui-label, #1d1d1f) !important;
    background: var(--ui-control-bg, #ffffff) !important;
    border-color: var(--ui-control-border, rgba(60, 60, 67, 0.16)) !important;
    box-shadow: var(--ui-shadow-control);

    &:hover,
    &:focus {
      color: var(--ui-label, #1d1d1f) !important;
      background: var(--ui-control-bg-hover, #f7f8fb) !important;
      border-color: var(--ui-control-border, rgba(60, 60, 67, 0.16)) !important;
    }
  }

  :deep(.ant-btn-link) {
    color: var(--ui-accent-text, #0062ce);

    &:hover,
    &:focus {
      color: var(--ui-accent-hover, #0068dc);
    }
  }

  &__back {
    align-self: flex-start;
    margin-bottom: 2px;
  }

  &__head,
  &__answer,
  &__others,
  &__panel {
    min-width: 0;
    padding: 14px 16px;
    background: var(--ui-surface, #ffffff);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-card, 16px);
    box-shadow: var(--ui-shadow-card);
  }

  &__question {
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-section-title, 16px);
    font-weight: var(--ui-font-section-title-weight, 600);
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  &__meta {
    margin-top: 4px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
    font-variant-numeric: tabular-nums;
  }

  &__verdict {
    margin: 12px 0 0;
    padding: 8px 12px;
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    line-height: var(--ui-font-body-line, 1.45);
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    border-radius: var(--ui-radius-field, 9px);
  }

  &__quote,
  &__reason {
    margin: 8px 0 0;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
  }

  &__unmeasured {
    margin: 8px 0 0;
    color: var(--ui-orange-text, #b76300);
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
  }

  &__answer-title {
    margin-bottom: 8px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    font-weight: 600;
    line-height: var(--ui-font-caption-line, 1.5);
  }

  &__answer-body {
    margin: 0;
    padding: 12px;
    max-height: 320px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--ui-label, #1d1d1f);
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-radius: var(--ui-radius-field, 9px);
    font-family: var(--ui-font-family, inherit);
    font-size: var(--ui-font-caption, 12.5px);
    line-height: 1.7;
  }

  &__hit {
    padding: 0 2px;
    color: var(--ui-accent-text, #0062ce);
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    border-radius: 3px;
    font-weight: 600;
  }

  &__empty {
    margin: 8px 0 0;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
  }

  &__summary {
    margin: 0 0 12px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);

    b {
      color: var(--ui-orange-text, #b76300);
      font-weight: 600;
    }
  }

  &__table {
    width: 100%;
    border-collapse: collapse;
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);

    th {
      padding: 8px;
      color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
      font-size: var(--ui-font-caption, 12.5px);
      font-weight: 600;
      text-align: left;
      border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    }

    td {
      padding: 9px 8px;
      line-height: var(--ui-font-body-line, 1.45);
      vertical-align: top;
      border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    }

    tbody tr {
      transition: background var(--ui-dur-fast, 0.16s) ease;
    }

    tbody tr:hover {
      background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
    }

    tbody tr:last-child td {
      border-bottom: none;
    }
  }

  &__cell-note {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
  }
}

@keyframes geo-trace-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-trace {
    animation: none;

    :deep(.ant-btn) {
      transition: none;

      &:active:not(:disabled) {
        transform: none;
      }
    }

    &__table tbody tr {
      transition: none;
    }
  }
}
</style>

<style lang="less">
/* 判定明细抽屉：antd 抽屉挂在 body 下，本页 scoped 作用域够不着它的内层，这里按本页独有的类名收口。
   外层是玻璃浮层（--ui-glass-*），抽屉里的判定块仍压在纯白（--ui-surface）上。 */
.geo-trace-drawer {
  .ant-drawer-content-wrapper {
    max-width: calc(100vw - 12px);
  }

  .ant-drawer-content {
    background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
    border-left: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
    border-radius: var(--ui-radius-sheet, 16px) 0 0 var(--ui-radius-sheet, 16px);
    box-shadow: var(--ui-shadow-overlay);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
    backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  }

  .ant-drawer-mask {
    background: var(--ui-backdrop, rgba(20, 30, 50, 0.2));
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .ant-drawer-header {
    padding: 14px 18px;
    background: transparent;
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  .ant-drawer-title {
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-section-title, 16px);
    font-weight: var(--ui-font-section-title-weight, 600);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  .ant-drawer-body {
    padding: 16px 18px 20px;
  }

  .ant-drawer-close {
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    border-radius: var(--ui-radius-btn, 7px);
    transition:
      background var(--ui-dur-fast, 0.16s) ease,
      color var(--ui-dur-fast, 0.16s) ease;
  }

  .ant-drawer-close:hover {
    color: var(--ui-label, #1d1d1f);
    background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  }
}

@media (prefers-reduced-transparency: reduce) {
  .geo-trace-drawer .ant-drawer-content {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-trace-drawer .ant-drawer-close {
    transition: none;
  }
}
</style>
