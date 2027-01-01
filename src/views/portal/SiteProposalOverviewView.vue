<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { briefGenerationApi, formatWaitMs, showcaseBatchLineOf, type BriefOverviewRound, type BriefWorkbenchOverview } from '@/api/siteBriefs'
import FoldedText from '@/components/FoldedText.vue'
import PageTitle from '@/components/PageTitle.vue'
import { UiCard } from '@/components/ui'

/**
 * 超管侧「建站任务总览」（Spec-M §10.44 拍板 ⑩，M-P33 批 D）。
 *
 * 这一页回答的是向导那一侧回答不了的问题：向导说的是<b>一单</b>跑到哪一步，而手上同时有几单在跑、
 * 谁在等池子、各家已经烧了多少，只有站在全平台那一格才看得见。
 *
 * 三条排版口径（都是从这条链上的既有纪律抄的，不是这里新立的）：
 * 1. **一个字都不写**。这里没有任何能启动、取消、补跑任何东西的把手——那三样各有各的写口，
 *    给一条付费流水线开第二个入口就是第二套真相。
 * 2. **同一趟只许一份读数**（M-P16 #248）。每一单里那几套候选直接摊后端 `progress` 那一份数组
 *    （总览口内部调的就是它），等待、历史实测区间那五格都是它算好的原话，这里不另算、不另拼句子。
 * 3. **读不到就露空**。数字为空一律念「后端这一发没回」而不是 0；`tenantName` 读不到就露 `#id`，
 *    不编一个「未知租户」顶着（M-P18「等待不许谎报成在跑」同一条刀口）。
 *
 * 为什么这一页没有 SSE：一单内部的实时跟随已经有 `progress/stream` 那条流了（批 C），
 * 而这一页看的是 N 单 × 全平台。给每一单各挂一条 20 分钟的推送，代价是 N 条工作线程，
 * 换来的信息量与 10 秒读一次没有区别——所以这里只在<b>真有东西在跑</b>时按时读一眼，全停就停表。
 */

const OVERVIEW_POLL_MS = 10000

/** 抽屉里复用这一屏：embedded 时不再画整页标题，也不留整页外边距 */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const emit = defineEmits<{ (e: 'close'): void }>()

const router = useRouter()

const loading = ref(false)
const readError = ref('')
const overview = ref<BriefWorkbenchOverview | null>(null)
const lastReadAt = ref('')

let timer: ReturnType<typeof setInterval> | null = null

const rounds = computed<BriefOverviewRound[]>(() => overview.value?.rounds ?? [])
const drafts = computed(() => overview.value?.drafts ?? [])
const pools = computed(() => overview.value?.pools ?? [])

/**
 * 空态的成因只认后端那一格（M-P37 拍板 ⑤）：
 * `NONE` 才许说「查过了，真没有」；`NOT_VISIBLE` 那一句是后端拼好的，逐字念；
 * 后端没回成因时界面不替它猜一个，只报「这一发没有行」这个自己看得见的事实。
 */
const emptyReason = computed(() => overview.value?.emptyReason ?? '')
const emptyLine = computed(() => overview.value?.emptyLine ?? '')

/** 还有没有值得继续读的东西：一单在跑或一份初稿在跑才续表，全空就停（不许挂一条永远在打的读） */
const anythingInFlight = computed(() => rounds.value.length > 0 || drafts.value.length > 0)

const headerLine = computed(() => {
  if (readError.value) return `总览没读到：${readError.value}`
  if (!overview.value) return loading.value ? '正在读全平台这一格…' : ''
  return `现在同时在跑 ${overview.value.runningRounds ?? 0} 单出方案、${overview.value.runningDrafts ?? 0} 份说明书初稿`
})

/** 指标条（2026-11-21 重设计）：数字全部来自后端结构化字段的原值，聚合一层加总不算「另算读数」；
 *  任一单没回就整格露「没回」，不兜 0（等待不许谎报成在跑，同一把刀口） */
const runningCandidatesTotal = computed<number | null>(() => {
  let total = 0
  for (const round of rounds.value) {
    if (round.runningCount == null) return null
    total += round.runningCount
  }
  return total
})

const burnedTotal = computed<number | null>(() => {
  let total = 0
  for (const round of rounds.value) {
    if (round.burnedTokens == null) return null
    total += round.burnedTokens
  }
  return total
})

/** 每单那条进度条的宽度：分子分母都是后端给的终态计数，没回就不摆条，不猜百分比 */
function progressPercentOf(round: BriefOverviewRound): number | null {
  if (round.candidateTotal == null || round.candidateTotal <= 0) return null
  return Math.round(((round.terminalCount ?? 0) / round.candidateTotal) * 100)
}

/** 套状态片的颜色档：红=失败、绿=完成、蓝=在跑/未知（未知也亮蓝，不许替后端猜终态） */
function toneOf(row: { status?: string | null }): string {
  if (row.status === 'failed') return 'is-fail'
  if (row.status === 'succeeded') return 'is-ok'
  return 'is-run'
}

async function readOverview() {
  loading.value = true
  try {
    // 不传 tenantId：后端按 TenantGuard 那一条既有口径决定——顶栏选进了哪一家就只看那一家，没选就是全平台。
    // 这一页自己再摆一个租户下拉等于给「我在看哪家」留两处真相。
    overview.value = await briefGenerationApi.overview()
    readError.value = ''
    lastReadAt.value = new Date().toLocaleTimeString('zh-CN')
  } catch (ex: any) {
    readError.value = ex?.response?.data?.message || ex?.message || String(ex)
  } finally {
    loading.value = false
    // 全平台都空了就停表：续表只在有东西在跑的时候才有意义
    if (!anythingInFlight.value) stopTimer()
  }
}

function startTimer() {
  if (timer) return
  timer = setInterval(readOverview, OVERVIEW_POLL_MS)
}

function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function reload() {
  readOverview().then(() => {
    if (anythingInFlight.value) startTimer()
  })
}

/** 整套的等待那一格：直接复用 progress 那一份读数与那句终态就不念的规矩 */
function waitOf(row: { stageWaitMs?: number | null; status?: string | null }): string {
  if (row.status === 'succeeded' || row.status === 'failed') {
    return '这一套已进终态，不再念等了'
  }
  return formatWaitMs(row.stageWaitMs)
}

function burnedOf(row: BriefOverviewRound): string {
  return row.burnedTokens == null ? '后端这一发没回实烧数' : `${row.burnedTokens} Token（这一轮的候选行实报合计）`
}

function elapsedOf(row: BriefOverviewRound): string {
  if (row.roundElapsedMs == null) {
    return row.roundStartedAt ? '这一单已经没有在跑的那一步了，所以不念已跑多久' : '后端这一发没回开始时刻'
  }
  return formatWaitMs(row.roundElapsedMs)
}

function goWizard(row: BriefOverviewRound) {
  emit('close')
  router.push({ path: '/workspace/portal/wizard', query: { step: 'generate', briefId: String(row.briefId) } })
}

onMounted(() => {
  readOverview().then(() => {
    if (anythingInFlight.value) startTimer()
  })
})

onBeforeUnmount(stopTimer)
</script>

<template>
  <div class="proposal-overview" :class="{ 'proposal-overview--embedded': props.embedded }">
    <PageTitle v-if="!props.embedded" />
    <header class="proposal-overview__head">
      <div class="proposal-overview__head-meta">
        <!-- 那句总账还在（只读纪律与同源纪律的测试都锚着它），但不再用大字占屏：数字进了下面的指标条 -->
        <p class="proposal-overview__sr-only">{{ headerLine }}</p>
        <p v-if="lastReadAt" class="proposal-overview__muted">
          上次读数 {{ lastReadAt }}
          <template v-if="anythingInFlight">；有东西在跑，这一页每 10 秒自己读一次（全停下来就不读了）。</template>
          <template v-else>；今天没有东西在跑，这一页不再自己读，要看就点刷新。</template>
        </p>
      </div>
      <a-button class="proposal-overview__refresh" :loading="loading" :disabled="loading" @click="reload">刷新</a-button>
    </header>

    <a-alert v-if="readError" type="error" show-icon class="proposal-overview__alert">
      <template #message>
        总览没读到：{{ readError }}
        <a-button size="small" type="link" @click="reload">重试</a-button>
      </template>
    </a-alert>

    <!-- 指标条（2026-11-21 重设计 2）：四个大数字各带主题色，一眼分块；数字全来自后端结构化字段，没回露「没回」不兜 0 -->
    <div class="proposal-overview__kpis">
      <div class="proposal-overview__kpi proposal-overview__kpi--rounds">
        <span>在跑的出方案单</span>
        <b>{{ overview?.runningRounds ?? '—' }}</b>
      </div>
      <div class="proposal-overview__kpi proposal-overview__kpi--drafts">
        <span>在跑的说明书初稿</span>
        <b>{{ overview?.runningDrafts ?? '—' }}</b>
      </div>
      <div class="proposal-overview__kpi proposal-overview__kpi--cands">
        <span>在跑的候选套</span>
        <b>{{ runningCandidatesTotal ?? '没回' }}</b>
      </div>
      <div class="proposal-overview__kpi proposal-overview__kpi--burn">
        <span>本轮已烧 Token（各单合计）</span>
        <b>{{ burnedTotal == null ? '没回' : burnedTotal.toLocaleString('zh-CN') }}</b>
      </div>
    </div>

    <UiCard v-if="pools.length" class="proposal-overview__card proposal-overview__card--pool" padding="md">
      <template #header>
        <h4 class="proposal-overview__card-title">线程池（本进程瞬时快照）</h4>
      </template>
      <p v-for="pool in pools" :key="pool.name" class="proposal-overview__line">{{ pool.line }}</p>
      <p class="proposal-overview__muted">队列里的任务没带单号，谁在等看下面每单的「已受理、还没开始」。</p>
    </UiCard>

    <p class="proposal-overview__sec">在跑的出方案单</p>
    <UiCard class="proposal-overview__card proposal-overview__card--rounds" padding="md">
      <div v-if="!loading && overview && !rounds.length" class="proposal-overview__empty">
        <template v-if="emptyReason === 'NONE'">
          今天没有任何一单处在「方案生成中」。这不是坏了，是没人点——一家客户同时只许一单，
          第二单在受理那一步就被中文拒绝，所以这里最多每家一条。
        </template>
        <template v-else-if="emptyLine">{{ emptyLine }}</template>
        <template v-else>这一格这一发没有行（成因后端没回，界面不替它猜）。</template>
      </div>
      <div v-for="round in rounds" :key="round.briefId" class="proposal-overview__round">
        <div class="proposal-overview__round-head">
          <b>需求单 #{{ round.briefId }}</b>
          <span class="proposal-overview__muted">归属：{{ round.tenantName || (round.tenantId == null ? '这一单没有归属客户' : `#${round.tenantId}`) }}</span>
          <a-tag color="processing">{{ round.briefStatusLabel || round.briefStatus || '状态原码没回' }}</a-tag>
          <span v-if="round.attempt != null" class="proposal-overview__muted">第 {{ round.attempt }} 轮</span>
          <a-button size="small" type="link" class="proposal-overview__go" @click="goWizard(round)">进这一单的向导</a-button>
        </div>

        <!-- 每单一行小字账 + 一条进度条：数字还是后端那些原话，只是不再摊成一行长句 -->
        <p class="proposal-overview__meta">
          {{ elapsedOf(round) }} · {{ burnedOf(round) }}
          <template v-if="round.estimatedTokens != null"> · 本轮预估 {{ round.estimatedTokens }}</template>
          <template v-if="round.candidateTotal != null">
            · {{ round.terminalCount ?? 0 }}/{{ round.candidateTotal }} 已进终态，{{ round.runningCount ?? 0 }} 套在跑
          </template>
        </p>
        <div v-if="progressPercentOf(round) != null" class="proposal-overview__bar">
          <i :style="{ width: `${progressPercentOf(round)}%` }"></i>
        </div>
        <p v-if="round.waitingLine" class="proposal-overview__waiting">{{ round.waitingLine }}</p>

        <!-- 每套一个状态片：绿=完成、红=失败、蓝=在跑/未知；四格读数（阶段/等待/区间/已烧）全在片里，一字没改 -->
        <div class="proposal-overview__cands">
          <div
            v-for="row in round.candidates ?? []"
            :key="`${round.briefId}-${row.candidateNo}`"
            class="proposal-overview__cand"
            :class="toneOf(row)"
          >
            <b>第 {{ row.candidateNo ?? '?' }} 套 · {{ row.stageLabel || row.stage || '-' }}</b>
            <span class="proposal-overview__cand-status">{{ row.statusLabel || row.status }}</span>
            <span>{{ waitOf(row) }}</span>
            <!-- 分批那一格的话也只有一份出处（`showcaseBatchLineOf`），这一页不另拼一句；
                 后端没回批号就整行不摆，不许摆成「第 ? 批」 -->
            <span v-if="showcaseBatchLineOf(row)" class="proposal-overview__batch">{{ showcaseBatchLineOf(row) }}</span>
            <span class="proposal-overview__muted proposal-overview__ellip" :title="row.stageLatencyNote || '后端这一发没回区间'">{{ row.stageLatencyNote || '后端这一发没回区间' }}</span>
            <span class="proposal-overview__cand-burn">这一套已烧 {{ (row.promptTokens ?? 0) + (row.completionTokens ?? 0) }}</span>
          </div>
          <div v-if="!(round.candidates ?? []).length" class="proposal-overview__cand proposal-overview__cand--empty">
            进度那一口这一发没回行（读不到不等于没在跑，刷新重试才有）。
          </div>
        </div>

        <FoldedText
          v-if="round.tenantBurn?.lines?.length"
          :raw="round.tenantBurn.lines.join('\n')"
          summary="这一家名下这条链历史上已经烧掉的那一份账"
          raw-label="已烧的账（后端原话逐字）"
        />
        <a-divider v-if="round.briefId !== rounds[rounds.length - 1]?.briefId" style="margin: 12px 0 0" />
      </div>
    </UiCard>

    <p class="proposal-overview__sec">在跑的说明书初稿</p>
    <UiCard class="proposal-overview__card proposal-overview__card--drafts" padding="md">
      <div v-if="!loading && overview && !drafts.length" class="proposal-overview__empty">
        <template v-if="emptyReason === 'NONE'">
          没有一份初稿在跑。这一族跑一次是模型写七段那一发，跑完就把状态落进说明书那一页。
        </template>
        <template v-else-if="emptyLine">{{ emptyLine }}</template>
        <template v-else>这一格这一发没有行（成因后端没回，界面不替它猜）。</template>
      </div>
      <p v-for="draft in drafts" :key="draft.briefId" class="proposal-overview__line">
        <b>需求单 #{{ draft.briefId }}</b>
        · 归属：{{ draft.tenantName || (draft.tenantId == null ? '没有归属客户' : `#${draft.tenantId}`) }}
        · {{ draft.draftStatusLabel || draft.draftStatus || '状态原码没回' }}
        · 已等：{{ formatWaitMs(draft.waitMs) }}
        <template v-if="draft.errorMessage">· 失败原因：{{ draft.errorMessage }}</template>
      </p>
    </UiCard>

    <p v-if="overview?.note" class="proposal-overview__note">{{ overview.note }}</p>
  </div>
</template>

<style scoped lang="less">
/* 全站 UI 升级 Spec v1.1：这一屏只读，按「报告式单栏」读下来——
   纯白内容卡（不透明、不做毛玻璃）+ 指标砖 + 状态片，颜色只留给状态这一件事。
   玻璃材质在本页一处都不用（没有浮层），所以这里一个 backdrop-filter 都不出现。 */
.proposal-overview {
  min-height: 100%;
  padding: var(--ui-content-y, 20px) var(--ui-content-x, 24px);
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
  background: var(--ui-page-bg, #f1f4fa);
}

.proposal-overview--embedded {
  padding: 0;
  background: transparent;
}

.proposal-overview__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

/* 总账句保留给读屏与守卫测试，视觉上由指标条替它说话 */
.proposal-overview__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.proposal-overview__head-meta {
  flex: 1 1 auto;
  min-width: 0;
}

.proposal-overview__muted {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

.proposal-overview__refresh {
  flex: none;
  border-radius: var(--ui-radius-btn, 7px);
  transition: transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));
}

.proposal-overview__refresh:active:not(:disabled) {
  transform: scale(0.97);
}

.proposal-overview__alert {
  margin-top: var(--ui-gap, 14px);
  border-radius: var(--ui-radius-tile, 14px);
}

/* ── 指标砖：四块纯白小卡，读数位与状态点各带一种语义色 ── */
.proposal-overview__kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
  gap: var(--ui-gap, 14px);
  margin-top: var(--ui-gap, 14px);
}

.proposal-overview__kpi {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px 14px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  box-shadow: var(--ui-shadow-card);
  animation: proposal-card-in var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

.proposal-overview__kpi span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

.proposal-overview__kpi span::before {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--ui-radius-pill, 999px);
  background: var(--ui-fill-strong, rgba(120, 120, 128, 0.2));
}

.proposal-overview__kpi b {
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  line-height: var(--ui-font-metric-line, 1.12);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label, #1d1d1f);
}

.proposal-overview__kpi--rounds span::before {
  background: var(--ui-accent, #0071ec);
}

.proposal-overview__kpi--rounds b {
  color: var(--ui-accent, #0071ec);
}

.proposal-overview__kpi--drafts span::before {
  background: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.proposal-overview__kpi--cands span::before {
  background: var(--ui-green-text, #1f7a36);
}

.proposal-overview__kpi--cands b {
  color: var(--ui-green-text, #1f7a36);
}

.proposal-overview__kpi--burn span::before {
  background: var(--ui-orange-text, #b76300);
}

.proposal-overview__kpi--burn b {
  color: var(--ui-orange-text, #b76300);
}

/* ── 区块题：一根短蓝竖条 + 纯黑字 ── */
.proposal-overview__sec {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 18px 0 8px;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: var(--ui-label, #1d1d1f);
}

.proposal-overview__sec::before {
  content: '';
  flex: none;
  width: 3px;
  height: 14px;
  border-radius: var(--ui-radius-pill, 999px);
  background: var(--ui-accent, #0071ec);
}

/* ── 纯白内容卡：UiCard 已给齐 surface / hairline / shadow-card / radius-card，这里只补进场的先后 ── */
.proposal-overview__card {
  min-width: 0;
  animation: proposal-card-in var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

.proposal-overview__card--rounds {
  animation-delay: 60ms;
}

.proposal-overview__card--drafts {
  animation-delay: 120ms;
}

.proposal-overview__card-title {
  margin: 0;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: var(--ui-label, #1d1d1f);
}

.proposal-overview__line {
  margin: 4px 0;
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.proposal-overview__line b {
  color: var(--ui-label, #1d1d1f);
  font-weight: 600;
}

.proposal-overview__ellip {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.proposal-overview__cand-burn {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-variant-numeric: tabular-nums;
}

.proposal-overview__empty {
  padding: 18px 14px;
  border: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  background: var(--ui-surface-subtle, #f7f8fb);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  text-align: center;
}

.proposal-overview__round {
  padding: 4px 0;
}

.proposal-overview__round-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: var(--ui-font-body, 13px);
}

.proposal-overview__round-head b {
  color: var(--ui-label, #1d1d1f);
  font-weight: 600;
}

.proposal-overview__go {
  margin-left: auto;
}

.proposal-overview__meta {
  margin: 6px 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-variant-numeric: tabular-nums;
}

.proposal-overview__bar {
  height: 6px;
  margin: 4px 0 8px;
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  border-radius: var(--ui-radius-pill, 999px);
  overflow: hidden;
}

.proposal-overview__bar i {
  display: block;
  height: 100%;
  background: var(--ui-accent, #0071ec);
  border-radius: var(--ui-radius-pill, 999px);
  transition: width var(--ui-dur-fast, 0.16s) ease;
}

.proposal-overview__waiting {
  margin: 4px 0 8px;
  padding: 7px 10px;
  color: var(--ui-orange-text, #b76300);
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-left: 3px solid var(--ui-orange-text, #b76300);
  border-radius: var(--ui-radius-field, 9px);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

/* ── 每套一片：白底 + 左侧一档语义色，颜色只留给状态这一件事 ── */
.proposal-overview__cands {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
  gap: 8px;
}

.proposal-overview__cand {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 9px 11px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-left-width: 3px;
  border-radius: var(--ui-radius-field, 9px);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.proposal-overview__cand b {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.proposal-overview__cand-status {
  align-self: flex-start;
  font-weight: 600;
}

.proposal-overview__cand.is-ok {
  border-left-color: var(--ui-green-text, #1f7a36);
}

.proposal-overview__cand.is-ok b,
.proposal-overview__cand.is-ok .proposal-overview__cand-status {
  color: var(--ui-green-text, #1f7a36);
}

.proposal-overview__cand.is-fail {
  border-left-color: var(--ui-danger-text, #d70015);
}

.proposal-overview__cand.is-fail b,
.proposal-overview__cand.is-fail .proposal-overview__cand-status {
  color: var(--ui-danger-text, #d70015);
}

.proposal-overview__cand.is-run {
  border-left-color: var(--ui-accent, #0071ec);
}

.proposal-overview__cand.is-run b,
.proposal-overview__cand.is-run .proposal-overview__cand-status {
  color: var(--ui-accent-text, #0062ce);
}

.proposal-overview__cand--empty {
  grid-column: 1 / -1;
  align-items: center;
  padding: 14px 12px;
  border: 1px dashed var(--ui-hairline, rgba(60, 60, 67, 0.14));
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  text-align: center;
}

.proposal-overview__batch {
  color: var(--ui-accent-text, #0062ce);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

.proposal-overview__note {
  margin: var(--ui-gap, 14px) 0 0;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

/* 阅读进入：卡片依次轻淡入（短暂、可打断；减少动态时整片关掉） */
@keyframes proposal-card-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .proposal-overview__kpi,
  .proposal-overview__card {
    animation: none;
  }

  .proposal-overview__refresh,
  .proposal-overview__bar i {
    transition: none;
  }

  .proposal-overview__refresh:active:not(:disabled) {
    transform: none;
  }
}
</style>
