<script setup lang="ts">
/**
 * 诊断报告（Spec-F §10-4 四卡 + §11.4 的语义判定那一半）。
 *
 * 这一屏守的规矩，逐条都在页面上看得见：
 * 1. <b>没有跨平台总分</b>（§5 禁令 1）——每个率只有分平台那几行，页面上不会出现合并的一格；
 * 2. <b>每个率都点得到分母</b>（§11.3）——分子/分母与口径句子同行显示，句子来自接口那一行本身；
 * 3. <b>「没测到」有出口</b>（§9.6）——未取到的调用次数、判不了的对象、判不了的题、判不成的那几条各说各的；
 * 4. <b>SOV 的分母跟着【当前勾选】走</b>（§11.3）——那一发只重数一遍库里已有的回答，一次模型都不调；
 * 5. <b>「提到」与「在推荐位」两个数各占一格、永不相加</b>（§11.4 第三条）——它们共用同一个分母，
 *    相加就是把包含关系读成了两笔观测；
 * 6. <b>情感三档点得开</b>（§11.4 第四条）——三档加起来不到 100% 时，缺的那一段在条上看得见，
 *    每一档都能顺着判定明细抽屉点开那条回答的原文；点不开的数不许摆在这里。
 *
 * 提问与判定是<b>两段各花的钱</b>：`run.status` 说提问，`run.judgeState` 说判定（未判定 / 判定中 /
 * 已判定 / 判定失败），两份词表谁也不覆盖谁。所以这一屏既有「判定这一轮」那一发（要点头、要花钱），
 * 也有判定停着不动时那句原样念出来的出路。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import notification from 'ant-design-vue/es/notification'
import { CheckOutlined } from '@ant-design/icons-vue'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import TrendNote from '../../components/TrendNote.vue'
import { UiSheet } from '../../components/ui'
import GeoJudgmentDrawer from './GeoJudgmentDrawer.vue'
import GeoOpportunityPanel from './GeoOpportunityPanel.vue'
import GeoReportLinkPanel from './GeoReportLinkPanel.vue'
import {
  geoCampaignApi,
  geoJudgeIsInFlight,
  geoRunIsInFlight,
  type GeoMetricRow,
  type GeoReport,
  type GeoRun,
  type GeoVocabulary,
} from '../../api/geoCampaign'
import { reportAccessOf } from '../../api/geoReportAccess'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { formatDateTime, formatDateTimeWithZone, TIME_ZONE_NOTE } from '../../utils/format'
import { PH_DASH, PH_NOT_COVERED, PH_NOT_MEASURED } from '../../utils/display'
import {
  MENTION_VS_RECOMMEND_NOTE,
  formatInterval,
  formatRate,
  fractionText,
  gapLines,
  judgeCostText,
  judgeGate,
  judgeHint,
  metricObjectText,
  runPercent,
  runPhaseText,
  sentimentBar,
  sentimentSegmentClass as segmentClass,
} from './geoCampaignModel'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const props = defineProps<{
  runId?: number | string | null
  /**
   * 只读外链模式（Spec-G G6）：地址里带令牌时，这一屏读的是「令牌绑定的那一轮」，
   * 走公开那六个 GET，页面上<em>一个写动作都不摆</em>。
   */
  token?: string | null
}>()
const route = useRoute()

const id = computed(() => Number(props.runId ?? route.query.runId))
/** 挂在只读外链那一屏里（令牌进来的），不是一屏自己，屏名由外层那块名牌给 */
const embedded = computed(() => !id.value && !!props.token)
/**
 * 这一屏的读法只有一个岔口（`reportAccessOf`）：有令牌走公开口，没令牌按轮次走登录态。
 *
 * 后端那一边同样是「轮次号只从令牌作用域里取」，所以公开模式下这里<em>不需要</em>轮次号——
 * 地址栏里那个数字换不出另一轮的报告，路径上根本没有那个位置。
 */
const access = computed(() => reportAccessOf({ runId: id.value, token: props.token }))
const isPublic = computed(() => access.value?.kind === 'public')
const valid = computed(() => access.value !== null)

const report = ref<GeoReport | null>(null)
const vocabulary = ref<GeoVocabulary | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const recalculating = ref(false)
const judging = ref(false)
const confirmChecked = ref(false)
const drawerOpen = ref(false)
const shareOpen = ref(false)
const copied = ref(false)
const tocActive = ref('#geo-summary')
let pollTimer: ReturnType<typeof setInterval> | null = null
let copiedTimer: ReturnType<typeof setTimeout> | null = null
let tocScrollHandler: (() => void) | null = null

const run = computed(() => report.value?.run ?? null)
const mentionRows = computed(() => report.value?.mentionRate ?? [])
const recommendRows = computed(() => report.value?.recommendRate ?? [])
const sovRows = computed(() => report.value?.sovShare ?? [])
const sentimentRows = computed(() => report.value?.sentimentShare ?? [])
const coverage = computed(() => report.value?.promptCoverage ?? null)
const gaps = computed(() =>
  report.value
    ? gapLines({
        failedCallCount: report.value.failedCallCount,
        unmeasuredSubjects: report.value.unmeasuredSubjects,
        unmeasuredQuestions: report.value.unmeasuredQuestions,
      })
    : [],
)
const uncoveredCount = computed(() => {
  const row = coverage.value
  if (!row) return null
  return Math.max(row.denominator - row.numerator, 0)
})

/** 情感那一根条按平台分组：一个平台一根，绝不合并按钮（§5 禁令 1） */
const sentimentGroups = computed(() => {
  const groups = new Map<string, GeoMetricRow[]>()
  for (const row of sentimentRows.value) {
    const key = row.modelLabel || (row.modelConfigId === null ? PH_DASH : String(row.modelConfigId))
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return [...groups.entries()].map(([platform, rows]) => ({ platform, rows, bar: sentimentBar(rows) }))
})

/** 平台 key：与情感分组同一条兜底，空标签不许把两个平台并成一组 */
function platformKeyOf(row: GeoMetricRow): string {
  return row.modelLabel || (row.modelConfigId === null ? PH_DASH : String(row.modelConfigId))
}

/** SOV 按平台分组：同一平台里本品牌与勾选竞品共用分母，条上要放在一起比 */
const sovGroups = computed(() => {
  const groups = new Map<string, GeoMetricRow[]>()
  for (const row of sovRows.value) {
    const key = platformKeyOf(row)
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return [...groups.entries()].map(([platform, rows]) => ({ platform, rows }))
})

function platformCountOf(rows: GeoMetricRow[]): number {
  return new Set(rows.map(platformKeyOf)).size
}

/** 多平台指标只给「最低–最高」这条区间，绝不把不同模型加成一个数（§5 禁令 1） */
function rateRangeText(rows: GeoMetricRow[]): string | null {
  const values = rows
    .map((row) => row.value)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (!values.length) return null
  const low = Math.min(...values)
  const high = Math.max(...values)
  return low === high ? formatRate(low) : `${formatRate(low)}–${formatRate(high)}`
}

/** 进度条宽度：接口给的是 0~1 的比例，夹到 0~100 之间，空值就是 0 */
function barWidth(value: number | string | null | undefined): string {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return '0%'
  return `${Math.max(0, Math.min(100, n * 100))}%`
}

/** 首屏结论句：只拼接口已经给了的数字，不做总分、不做排名，也不替空数据猜一个值 */
const summarySentence = computed(() => {
  const data = report.value
  if (!data) return ''
  const platformCount = data.platforms.length
  const answerBase = platformCount
    ? `本轮在 ${platformCount} 个平台取到 ${data.callCount} 次回答`
    : `本轮取到 ${data.callCount} 次回答`
  const head = data.failedCallCount > 0
    ? `${answerBase}（另有 ${data.failedCallCount} 次未取到）`
    : answerBase
  const mentionRange = rateRangeText(data.mentionRate)
  const recommendRange = rateRangeText(data.recommendRate)
  const coverageRow = data.promptCoverage
  const coverageText = coverageRow && typeof coverageRow.value === 'number'
    ? `内容覆盖 ${coverageRow.numerator}/${coverageRow.denominator} 道推荐问题（${formatRate(coverageRow.value)}）`
    : null
  const parts: string[] = [head]
  if (mentionRange) parts.push(`AI 品牌提及率 ${mentionRange}`)
  if (recommendRange) parts.push(`推荐率 ${recommendRange}`)
  if (coverageText) parts.push(coverageText)
  if (parts.length === 1) {
    return `${head}；这一轮还没有可展示的指标数据，等提问与判定跑完后会逐项补齐。`
  }
  let sentence = `${parts.join('，')}。`
  if (!recommendRange) {
    sentence += data.run.judgeState === 'JUDGING'
      ? ' 语义判定正在进行中，推荐率与情感评价完成后自动补齐。'
      : ' 语义判定还没完成，推荐率与情感评价暂未生成。'
  }
  if (!mentionRange) sentence += ' 这一轮暂时没有可用的提及率行。'
  return sentence
})

/** 数据完整性：只在真缺东西时出现；不缺就不占首屏的位置 */
const integrityItems = computed(() => {
  const data = report.value
  if (!data) return []
  const items: { key: string; tone: 'warn' | 'info'; text: string }[] = []
  if (data.failedCallCount > 0) {
    items.push({
      key: 'failed-calls',
      tone: 'warn',
      text: `有 ${data.failedCallCount} 次回答未取到，相关比例只按成功取到的回答计算。`,
    })
  }
  if (data.run.judgeState === 'JUDGING') {
    items.push({
      key: 'judging',
      tone: 'info',
      text: '语义判定正在进行中，完成后推荐率、情感三档与机会清单会自动刷新。',
    })
  } else if (data.run.judgeState !== 'DONE') {
    const prefix = data.run.judgeState === 'FAILED' ? '上一轮语义判定没跑成' : '还没做语义判定'
    items.push({
      key: 'judge-pending',
      tone: 'warn',
      text: `${prefix}：推荐率、情感三档与机会清单暂未生成。`,
    })
  }
  if (data.notMeasuredJudgments > 0) {
    items.push({
      key: 'not-measured-judgments',
      tone: 'warn',
      text: `另有 ${data.notMeasuredJudgments} 条判定没过四道校验（档位与情感留空），不进任何分子但仍在分母里。`,
    })
  }
  const unmeasuredCount = data.unmeasuredSubjects.length + data.unmeasuredQuestions.length
  if (unmeasuredCount > 0) {
    items.push({
      key: 'unmeasured-items',
      tone: 'info',
      text: `有 ${unmeasuredCount} 项对象或问题没测到，明细见底部「本轮运行与数据说明」。`,
    })
  }
  return items
})

const kpiTiles = computed(() => {
  const data = report.value
  if (!data) return []
  const mentionRange = rateRangeText(data.mentionRate)
  const recommendRange = rateRangeText(data.recommendRate)
  const coverageRow = data.promptCoverage
  const brandSovRows = data.sovShare.filter((row) => row.scope === 'BRAND')
  const sovRowsForTile = brandSovRows.length ? brandSovRows : data.sovShare
  const sovRange = rateRangeText(sovRowsForTile)
  const judgePending = data.run.judgeState !== 'DONE'
  return [
    {
      key: 'mention',
      label: 'AI 品牌提及率',
      value: mentionRange || PH_DASH,
      hint: mentionRange ? `${platformCountOf(data.mentionRate)} 个平台 · 按平台拆开` : '暂无数据',
      href: '#geo-mention',
      missing: !mentionRange,
    },
    {
      key: 'recommend',
      label: 'AI 推荐率',
      value: recommendRange || PH_DASH,
      hint: recommendRange
        ? `${platformCountOf(data.recommendRate)} 个平台 · 分母是提到本品牌的回答`
        : (judgePending ? '判定后生成' : '暂无数据'),
      href: '#geo-recommend',
      missing: !recommendRange,
    },
    {
      key: 'coverage',
      label: '推荐问题覆盖率',
      value: coverageRow && typeof coverageRow.value === 'number' ? formatRate(coverageRow.value) : PH_DASH,
      hint: coverageRow ? `覆盖 ${coverageRow.numerator} / ${coverageRow.denominator} 道题` : '暂无数据',
      href: '#geo-coverage',
      missing: !coverageRow || typeof coverageRow.value !== 'number',
    },
    {
      key: 'sov',
      label: '竞品 SOV（本品牌）',
      value: sovRange || PH_DASH,
      hint: sovRange ? `${platformCountOf(sovRowsForTile)} 个平台 · 与勾选竞品共用分母` : '暂无数据',
      href: '#geo-sov',
      missing: !sovRange,
    },
  ]
})

/**
 * 顶部三张摘要卡：全部从本轮已有字段派生，不新增接口、不造跨平台总分。
 * 1）本轮概览代替「总分」——本报告的口径里刻意没有跨平台合并分；
 * 2）内容命中率＝推荐问题覆盖率那一行的分子 / 分母；
 * 3）主要问题＝缺口、未判定与未覆盖题数的汇总，按当前报告真实字段派生。
 */
const briefCards = computed(() => {
  const data = report.value
  if (!data) return []
  const platformCount = data.platforms.length
  const overviewHint = data.failedCallCount > 0
    ? `取到 ${data.callCount} 次回答 · 未取到 ${data.failedCallCount} 次`
    : `取到 ${data.callCount} 次回答`
  const cov = data.promptCoverage
  const hitValue = cov && typeof cov.value === 'number' ? formatRate(cov.value) : PH_DASH
  const hitHint = cov
    ? (typeof cov.value === 'number'
      ? `命中 ${cov.numerator} / ${cov.denominator} 道推荐问题`
      : `分子 / 分母 ${fractionText(cov.numerator, cov.denominator)}`)
    : '这一轮没有可判的题'
  const issues: string[] = []
  if (data.failedCallCount > 0) issues.push(`${data.failedCallCount} 次回答未取到`)
  if (data.notMeasuredJudgments > 0) issues.push(`${data.notMeasuredJudgments} 条判定没过四道校验`)
  const unmeasuredCount = data.unmeasuredSubjects.length + data.unmeasuredQuestions.length
  if (unmeasuredCount > 0) issues.push(`${unmeasuredCount} 项对象或问题没测到`)
  if (data.run.judgeState !== 'DONE') {
    issues.push(data.run.judgeState === 'JUDGING' ? '语义判定正在进行中' : '语义判定还没完成')
  }
  const uncovered = cov && typeof cov.denominator === 'number' && typeof cov.numerator === 'number'
    ? Math.max(cov.denominator - cov.numerator, 0)
    : 0
  if (uncovered > 0) issues.push(`${uncovered} 道推荐问题还没被内容覆盖`)
  if (!data.sovShare.length) issues.push('这一轮没有 SOV 行')
  if (!data.mentionRate.length) issues.push('这一轮没有提及率行')
  if (data.run.judgeState === 'DONE' && !data.recommendRate.length) issues.push('这一轮没有推荐率行')
  return [
    {
      key: 'overview',
      label: '本轮概览',
      value: platformCount ? `${platformCount} 个平台` : PH_DASH,
      hint: overviewHint,
    },
    {
      key: 'coverage',
      label: '内容命中率',
      value: hitValue,
      hint: hitHint,
    },
    {
      key: 'issues',
      label: '主要问题',
      value: issues.length ? `${issues.length} 项` : '暂无缺口',
      hint: issues.length ? issues.slice(0, 2).join('；') : '这一轮的数据完整，没有需要先看的问题',
    },
  ]
})

/** 只读阅读版的左侧目录：后台工作台里不占左栏，只在公开只读场景启用 */
const tocItems = computed(() => [
  { href: '#geo-summary', label: '摘要' },
  { href: '#geo-mention', label: 'AI 有没有提到你' },
  { href: '#geo-recommend', label: 'AI 会不会推荐你' },
  { href: '#geo-sentiment', label: 'AI 怎么评价你' },
  { href: '#geo-coverage', label: '内容够不够回答' },
  { href: '#geo-sov', label: '竞品 SOV' },
  { href: '#geo-action', label: isPublic.value ? '这一屏之外的那些动作' : '接下来做什么' },
  { href: '#geo-appendix', label: '运行与数据说明' },
  { href: '#geo-glossary', label: '口径说明' },
])

function updateTocActive() {
  if (typeof document === 'undefined') return
  const sections = tocItems.value
    .map((item) => document.getElementById(item.href.slice(1)))
    .filter((el): el is HTMLElement => !!el)
  if (!sections.length) return
  let current = sections[0].id
  for (const section of sections) {
    if (section.getBoundingClientRect().top <= 140) current = section.id
  }
  tocActive.value = `#${current}`
}

function bindTocScroll() {
  if (typeof window === 'undefined' || tocScrollHandler) return
  tocScrollHandler = () => updateTocActive()
  window.addEventListener('scroll', tocScrollHandler, { passive: true })
  updateTocActive()
}

function unbindTocScroll() {
  if (typeof window !== 'undefined' && tocScrollHandler) {
    window.removeEventListener('scroll', tocScrollHandler)
    tocScrollHandler = null
  }
}

const shareUrl = computed(() => (typeof window !== 'undefined' ? window.location.href : ''))

/** 复制成功后在按钮上短暂亮一个绿色对勾（短暂、可打断：连续点只重置那一下计时） */
function flashCopied() {
  copied.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
    copiedTimer = null
  }, 1800)
}

async function copyShareLink() {
  const value = shareUrl.value
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    notification.success({ message: '报告地址已复制' })
    flashCopied()
  } catch (e) {
    notification.warning({
      message: '这个浏览器不让页面写剪贴板',
      description: '地址就在上面的输入框里，选中它手动复制即可。',
    })
    logError('geocampaign/复制报告地址', e)
  }
}

function reportDownloadText(): string {
  const data = report.value
  if (!data) return ''
  const lines: string[] = []
  lines.push(`GEO 诊断报告 · 轮次 ${data.run.id}`)
  lines.push('')
  lines.push(`本期结论：${summarySentence.value}`)
  lines.push('')
  lines.push('核心指标：')
  for (const tile of kpiTiles.value) lines.push(`- ${tile.label}：${tile.value}（${tile.hint}）`)
  lines.push('')
  lines.push('诊断详情：')
  lines.push(`- AI 品牌提及（分平台）：${mentionRows.value.map((row) => `${row.modelLabel || PH_DASH} ${formatRate(row.value)}（${fractionText(row.numerator, row.denominator)}）`).join('；') || '这一轮没有提及率行'}`)
  lines.push(`- AI 推荐率：${recommendRows.value.map((row) => `${row.modelLabel || PH_DASH} ${metricObjectText(row)} ${formatRate(row.value)}（${fractionText(row.numerator, row.denominator)}）`).join('；') || '这一轮没有推荐率行'}`)
  lines.push(`- 推荐问题覆盖率：${coverage.value ? `${formatRate(coverage.value.value)}（${fractionText(coverage.value.numerator, coverage.value.denominator)}）` : '这一轮没有可判的题'}`)
  lines.push(`- 竞品 SOV：${sovRows.value.map((row) => `${row.modelLabel || PH_DASH} ${metricObjectText(row)} ${formatRate(row.value)}（${fractionText(row.numerator, row.denominator)}）`).join('；') || '这一轮没有 SOV 行'}`)
  lines.push('')
  lines.push('口径说明：')
  lines.push(MENTION_VS_RECOMMEND_NOTE)
  lines.push('这里刻意没有一个「总分」格：每个率按平台分别展示，并给出分子、分母与 95% 区间。')
  if (data.generatedAt) lines.push(`本轮数字落库于 ${formatDateTimeWithZone(data.generatedAt, true)}。`)
  return lines.join('\n')
}

function downloadReport() {
  const data = report.value
  if (!data || typeof document === 'undefined') return
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    notification.warning({
      message: '当前浏览器不支持直接下载',
      description: '可以改用浏览器自带的打印功能保存这一页。',
    })
    return
  }
  const blob = new Blob([reportDownloadText()], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `GEO诊断报告-轮次${data.run.id}.txt`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

const gate = computed(() => judgeGate({
  run: run.value,
  confirmChecked: confirmChecked.value,
  submitting: judging.value,
}))

async function load(quiet = false) {
  const source = access.value
  if (!source) return
  if (!quiet) loading.value = true
  if (!quiet) error.value = null
  try {
    const [data, vocab] = await Promise.all([
      source.report(),
      vocabulary.value ? Promise.resolve(vocabulary.value) : source.vocabulary(),
    ])
    report.value = data
    vocabulary.value = vocab
    armPolling(data.run)
  } catch (e) {
    error.value = describeHttpError(e)
    logError('geocampaign/报告', e)
  } finally {
    loading.value = false
  }
}

/**
 * 判定那一段在跑 ⇒ 每 5 秒回读一次；落定即停手。
 * 判据看的是 `judgeState` 而不是 `status`：提问早就跑完了的那一轮，判定照样能跑十分钟。
 */
function armPolling(next: GeoRun) {
  if (geoJudgeIsInFlight(next.judgeState) && !next.judgeStalledReason) startPolling()
  else stopPolling()
}

function startPolling() {
  if (pollTimer) return
  pollTimer = setInterval(() => void load(true), 5000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

const recalculationDisabled = computed(() =>
  !report.value || geoRunIsInFlight(report.value.run.status) || recalculating.value)

/** 按钮旁边的这一句跟着轮次状态走：还在跑时说「跑完才能重算」，别说成现在就能按 */
const sovHint = computed(() => {
  if (!report.value) return ''
  if (geoRunIsInFlight(report.value.run.status)) {
    return '这一轮还在跑，跑完才能重算——半轮的回答算出来的份额不是任何一批题的份额。'
  }
  return '改过竞品勾选就按这一发：它只重数一遍这一轮已经落库的回答，一次模型都不调用，也不会新增轮次。'
})

async function recalculateSov() {
  // 公开口没有这一发（后端那六个口子全 GET），界面也不许摆一个必然 404 的按钮；
  // 这一句是第二道闸：模板里已经 v-if 掉了，走到这里说明形状被改坏了
  if (!valid.value || isPublic.value || recalculationDisabled.value) return
  recalculating.value = true
  try {
    report.value = await geoCampaignApi.recalculateSov(id.value)
    notification.success({
      message: 'SOV 已按当前勾选重算',
      description: '只重数了这一轮已有的回答，一次模型都没有调用；提及率与问题覆盖率一个字没动。',
    })
  } catch (e) {
    // 后端那句原因是数据（「这一轮一次成功回答都没取到」之类），原样念，不改写成「操作失败」
    notification.error({ message: 'SOV 重算未受理', description: describeHttpError(e) })
    logError('geocampaign/SOV 重算', e)
  } finally {
    recalculating.value = false
  }
}

async function judgeRun() {
  // 判定那一段要外呼模型、要花钱，属于登录态那一侧：外链访客按不到它（模板里也不摆）
  if (!valid.value || isPublic.value || gate.value.disabled) return
  judging.value = true
  try {
    const next = await geoCampaignApi.judge(id.value, true)
    confirmChecked.value = false
    notification.success({
      message: '判定已排队',
      description: '后台正把这一轮已落库的成功回答逐条送进默认对话模型；提问那一段一次都不会重跑。',
    })
    // 队列受理之后要看得见进度，不然这一屏就停在「按完没反应」
    report.value = report.value ? { ...report.value, run: next } : report.value
    armPolling(next)
  } catch (e) {
    notification.error({ message: '判定未受理', description: describeHttpError(e) })
    logError('geocampaign/判定', e)
  } finally {
    judging.value = false
  }
}

function statusLabel(status: string | null | undefined): string {
  if (!status) return PH_DASH
  return vocabulary.value?.runStatuses?.[status] || status
}

function judgeStateLabel(state: string | null | undefined): string | null {
  if (!state) return null
  return vocabulary.value?.judgeStates?.[state] || null
}

onMounted(() => {
  // 这一页做什么与这一轮的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.geo-campaign-report.intro']
  robot.announce(
    { key: 'page.geo-campaign-report.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  bindTocScroll()
  void load()
})
onBeforeUnmount(() => {
  stopPolling()
  unbindTocScroll()
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = null
  }
})
// 包一层再换轮次：`watch(id, load)` 会把新的 runId 当成 `quiet` 传进去，
// 结果是切到另一轮时既不显 loading 也不清上一次的错误——读不到的账会被说成旧那一轮的错。
// 令牌也一起看：外链页从一条链接换到另一条（同一轮的两条链接也算）就该重读，别留着上一位的账
watch(() => [id.value, props.token], () => void load())
</script>

<template>
  <div class="geo-report" :class="{ 'geo-report--reading': isPublic }">
    <!--
      屏名只从路由那一份来（`meta.title`）。挂在只读外链里时不摆：那一屏顶上的名牌已经写着
      「GEO 诊断报告 · 只读」，再挂一行就是同一屏两个标题。
    -->
    <PageTitle v-if="!embedded" />
    <StateBlock v-if="!valid" state="error" title="报告地址不完整"
      :detail="token ? '这一条链接读不出它对应的那一轮。' : 'URL 里既没有轮次 id，也没有只读链接的令牌。'"
      :next="token ? '回原处重新点那条链接，或让发链接的人重发一条' : '回工作台或向导第⑤步，从轮次那一排点「看报告」进来'" />
    <StateBlock v-else-if="loading && !report" state="not-measured" title="正在读这一轮的账" />
    <StateBlock v-else-if="error" state="error" :detail="error" />

    <template v-else-if="report">
      <div class="geo-report__layout" :class="{ 'geo-report__layout--reading': isPublic }">
        <!-- 桌面阅读目录（工作台与只读外链共用同一副骨架）：正文保持单栏 ≤860px；窄屏在样式里隐藏 -->
        <nav class="geo-report__toc" aria-label="报告目录">
          <div class="geo-report__toc-title">目录</div>
          <a
            v-for="item in tocItems"
            :key="item.href"
            class="geo-report__toc-link"
            :class="{ 'is-active': tocActive === item.href }"
            :href="item.href"
            :aria-current="tocActive === item.href ? 'location' : undefined"
          >
            {{ item.label }}
          </a>
        </nav>
        <div class="geo-report__main">
      <section class="geo-report__head">
        <div class="geo-report__head-top">
          <div class="geo-report__head-main">
            <div class="geo-report__head-title-row">
              <span class="geo-report__eyebrow">GEO 诊断报告</span>
              <span v-if="isPublic" class="geo-report__readonly-pill">只读</span>
            </div>
            <h2 class="geo-report__head-title">轮次 {{ report.run.id }}</h2>
            <div class="geo-report__head-tags">
              <StatusTag domain="geoRun" :status="report.run.status" :label="statusLabel(report.run.status)" />
              <span class="geo-report__head-sep">提问</span>
              <StatusTag domain="geoJudgeState" :status="report.run.judgeState"
                :label="report.run.judgeStateLabel || judgeStateLabel(report.run.judgeState)" />
            </div>
            <span class="geo-report__head-meta geo-report__head-time">
              起于 {{ formatDateTime(report.run.startedAt) }} · 止于 {{ formatDateTime(report.run.finishedAt) }}（{{ TIME_ZONE_NOTE }}）
              · {{ runPhaseText(report.run) }}
            </span>
          </div>
          <div class="geo-report__head-actions">
            <!-- 工作台顶部操作：复制分享链接为唯一蓝色实心主按钮；导出、分享、判定明细与原文都是默认按钮 -->
            <a-button v-if="!isPublic" class="geo-report__copy-btn" :class="{ 'is-copied': copied }"
              :type="copied ? 'default' : 'primary'" @click="copyShareLink">
              <CheckOutlined v-if="copied" />
              {{ copied ? '已复制' : '复制分享链接' }}
            </a-button>
            <a-button @click="drawerOpen = true">判定明细与原文</a-button>
            <a class="geo-report__text-link" href="#geo-appendix">运行与数据说明</a>
            <a class="geo-report__text-link" href="#geo-glossary">口径说明</a>
            <a-button @click="shareOpen = true">分享</a-button>
            <a-button @click="downloadReport">下载</a-button>
          </div>
        </div>

        <div class="geo-report__summary">
          <span class="geo-report__summary-label">本期结论</span>
          <p class="geo-report__summary-text">{{ summarySentence }}</p>
        </div>

        <p v-if="report.run.errorMessage" class="geo-report__error">{{ report.run.errorMessage }}</p>

        <div v-if="geoRunIsInFlight(report.run.status)" class="geo-report__progress">
          <a-progress :percent="runPercent(report.run)" size="small" />
          <p class="geo-report__head-note">
            {{ report.run.stageText || '正在提问' }}——这一轮还没跑完，下面这些数字是已经落库的部分。
          </p>
          <p v-if="report.run.stalledReason" class="geo-report__head-stalled">{{ report.run.stalledReason }}</p>
        </div>

        <div v-if="integrityItems.length" class="geo-report__integrity">
          <div class="geo-report__integrity-title">数据完整性提示</div>
          <ul class="geo-report__integrity-list">
            <li v-for="item in integrityItems" :key="item.key"
              class="geo-report__integrity-item" :class="`geo-report__integrity-item--${item.tone}`">
              {{ item.text }}
            </li>
          </ul>
        </div>

        <div v-if="isPublic" class="geo-report__readonly">
          <p class="geo-report__judge-hint">
            这一屏是只读的：判定与重算都要在自己后台登录后才能按（它们会往这一轮的账里写东西）。
            「判定明细与原文」照常点得开——每一个数都能顺着看到那条回答的原文。
          </p>
        </div>
        <div v-else class="geo-report__judge">
          <div v-if="report.run.judgeState !== 'DONE'" class="geo-report__judge-confirm">
            <!-- 勾选框自己绝不能跟着按钮一起禁用：闸是「没勾 ⇒ 按不动」，
                 把勾这一步也锁掉就等于永远过不了第二道闸（CampaignRunPanel 同一条形状） -->
            <a-checkbox v-model:checked="confirmChecked">
              我已看清「判定」那一段是第二次花钱：这一轮最多
              {{ report.run.callCount ?? 0 }} 条回答会送进默认对话模型
            </a-checkbox>
          </div>
          <div class="geo-report__judge-actions">
            <a-button danger :disabled="gate.disabled" :loading="judging" @click="judgeRun">
              {{ gate.text }}
            </a-button>
          </div>
          <p class="geo-report__judge-hint">{{ judgeHint(report.run) }}</p>
          <p v-if="report.run.judgeErrorMessage" class="geo-report__judge-error">{{ report.run.judgeErrorMessage }}</p>
        </div>
      </section>

      <section id="geo-summary" class="geo-report__brief" aria-label="报告摘要">
        <div v-for="card in briefCards" :key="card.key" class="geo-report__brief-card" :data-brief="card.key">
          <span class="geo-report__brief-label">{{ card.label }}</span>
          <strong class="geo-report__brief-value">{{ card.value }}</strong>
          <span class="geo-report__brief-hint">{{ card.hint }}</span>
        </div>
      </section>

      <section class="geo-report__kpi-section" aria-label="核心指标">
        <div class="geo-report__section-title">核心指标</div>
        <nav class="geo-report__kpis">
          <a v-for="tile in kpiTiles" :key="tile.key" class="geo-report__kpi"
            :class="{ 'geo-report__kpi--missing': tile.missing }" :href="tile.href" :data-kpi="tile.key">
            <span class="geo-report__kpi-label">{{ tile.label }}</span>
            <span class="geo-report__kpi-value">{{ tile.value }}</span>
            <span class="geo-report__kpi-hint">{{ tile.hint }}</span>
          </a>
        </nav>
      </section>

      <div class="geo-report__section-title">诊断详情</div>

      <section id="geo-mention" class="geo-report__card geo-report__step" data-card="mention">
        <div class="geo-report__step-head">
          <span class="geo-report__step-no">01</span>
          <div class="geo-report__step-title-wrap">
            <h3 class="geo-report__step-title">AI 有没有提到你？</h3>
            <p class="geo-report__step-sub">AI 品牌提及（分平台）</p>
          </div>
          <span class="geo-report__step-source">提问产出</span>
        </div>
        <StateBlock v-if="!mentionRows.length" state="not-measured" title="这一轮没有提及率行"
          next="品牌词短到认不出来门槛，或这一轮一次回答都没取到——先看上面的「数据完整性提示」，再回品牌档案补词" />
        <template v-else>
          <div class="geo-report__metric-list">
            <div v-for="row in mentionRows" :key="row.id" class="geo-report__metric-row" data-metric="mention">
              <div class="geo-report__metric-head">
                <span class="geo-report__metric-name">{{ row.modelLabel || PH_DASH }}</span>
                <span class="geo-report__metric-value">{{ formatRate(row.value) }}</span>
              </div>
              <div class="geo-report__rate-track">
                <span class="geo-report__rate-fill" :style="{ width: barWidth(row.value) }"></span>
              </div>
              <div class="geo-report__metric-meta">
                <span>分子 / 分母 {{ fractionText(row.numerator, row.denominator) }}</span>
                <span>95% 区间 {{ formatInterval(row.ciLow, row.ciHigh) || PH_DASH }}</span>
              </div>
            </div>
          </div>
          <details class="geo-report__notes">
            <summary>查看明细与分母口径</summary>
            <div class="geo-report__notes-body">
              <div class="geo-report__scroll">
                <table class="geo-report__table">
                  <thead>
                    <tr>
                      <th>平台</th>
                      <th>提及率</th>
                      <th>分子 / 分母</th>
                      <th>95% 区间</th>
                      <th>分母口径</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in mentionRows" :key="row.id" :data-scope="row.scope">
                      <td>{{ row.modelLabel || PH_DASH }}</td>
                      <td class="geo-report__value">{{ formatRate(row.value) }}</td>
                      <td class="geo-report__num">{{ fractionText(row.numerator, row.denominator) }}</td>
                      <td class="geo-report__num">{{ formatInterval(row.ciLow, row.ciHigh) || PH_DASH }}</td>
                      <td class="geo-report__definition">{{ row.definition || PH_DASH }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </template>
      </section>

      <section id="geo-recommend" class="geo-report__card geo-report__step" data-card="recommend">
        <div class="geo-report__step-head">
          <span class="geo-report__step-no">02</span>
          <div class="geo-report__step-title-wrap">
            <h3 class="geo-report__step-title">提到之后，AI 会不会推荐你？</h3>
            <p class="geo-report__step-sub">AI 推荐率（分平台，分母是提到本品牌的回答）</p>
          </div>
          <span class="geo-report__step-source">语义判定</span>
        </div>
        <StateBlock v-if="!recommendRows.length" state="not-measured" title="这一轮还没有推荐率行"
          next="推荐率是语义判定的产物，一次模型都不调的 SOV 重算产不出它：按上面那一发「判定这一轮」，它只把已有的回答送进模型，不重跑提问" />
        <template v-else>
          <div class="geo-report__metric-list">
            <div v-for="row in recommendRows" :key="row.id" class="geo-report__metric-row" data-metric="recommend">
              <div class="geo-report__metric-head">
                <span class="geo-report__metric-name">{{ row.modelLabel || PH_DASH }}</span>
                <span class="geo-report__object">{{ metricObjectText(row) }}</span>
                <span class="geo-report__metric-value">{{ formatRate(row.value) }}</span>
              </div>
              <div class="geo-report__rate-track">
                <span class="geo-report__rate-fill" :style="{ width: barWidth(row.value) }"></span>
              </div>
              <div class="geo-report__metric-meta">
                <span>分子 / 分母 {{ fractionText(row.numerator, row.denominator) }}</span>
                <span>判不成 {{ row.notMeasuredCount ?? 0 }} 条</span>
              </div>
            </div>
          </div>
          <p class="geo-report__card-note geo-report__callout">
            推荐率的分母是<b>提到本品牌的回答</b>，不是全部回答；它与提及率各算各的，绝不相加。
          </p>
          <details class="geo-report__notes">
            <summary>查看明细与分母口径</summary>
            <div class="geo-report__notes-body">
              <div class="geo-report__scroll">
                <table class="geo-report__table">
                  <thead>
                    <tr>
                      <th>平台</th>
                      <th>对象</th>
                      <th>推荐率</th>
                      <th>分子 / 分母</th>
                      <th>判不成</th>
                      <th>分母口径</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in recommendRows" :key="row.id" :data-scope="row.scope">
                      <td>{{ row.modelLabel || PH_DASH }}</td>
                      <td class="geo-report__object">{{ metricObjectText(row) }}</td>
                      <td class="geo-report__value">{{ formatRate(row.value) }}</td>
                      <td class="geo-report__num">{{ fractionText(row.numerator, row.denominator) }}</td>
                      <td class="geo-report__num">{{ row.notMeasuredCount ?? 0 }} 条</td>
                      <td class="geo-report__definition">{{ row.definition || PH_DASH }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </template>
      </section>

      <section id="geo-sentiment" class="geo-report__card geo-report__step" data-card="sentiment">
        <div class="geo-report__step-head">
          <span class="geo-report__step-no">03</span>
          <div class="geo-report__step-title-wrap">
            <h3 class="geo-report__step-title">提到你时，AI 是怎么评价的？</h3>
            <p class="geo-report__step-sub">情感三档（本品牌，分平台）</p>
          </div>
          <span class="geo-report__step-source">语义判定</span>
        </div>
        <StateBlock v-if="!sentimentRows.length" state="not-measured" title="这一轮还没有情感行"
          next="情感三档出自语义判定：先按上面那一发「判定这一轮」；判过之后这里每档一行，每档都点得开到那条回答的原文" />
        <template v-else>
          <div v-for="group in sentimentGroups" :key="group.platform" class="geo-report__bar-block">
            <div class="geo-report__bar-title">
              <span class="geo-report__bar-name">{{ group.platform }}</span>
              <span class="geo-report__bar-meta">分母 {{ group.bar?.denominator ?? 0 }} 条（提到本品牌的回答数）</span>
            </div>
            <div v-if="group.bar" class="geo-report__bar">
              <span v-for="segment in group.bar.segments" :key="segment.key"
                class="geo-report__seg" :class="`geo-report__seg--${segmentClass(segment.key)}`"
                :style="{ width: segment.percent + '%' }" :data-sentiment="segment.key"
                :title="`${segment.label} ${segment.numerator} / ${group.bar.denominator}`">
                {{ segment.label }} {{ segment.percent }}%
              </span>
              <span v-if="group.bar.unmeasured" class="geo-report__seg geo-report__seg--unmeasured"
                :style="{ width: group.bar.unmeasured.percent + '%' }"
                :title="`判不成 ${group.bar.unmeasured.count} / ${group.bar.denominator}`">
                {{ PH_NOT_MEASURED }} {{ group.bar.unmeasured.count }} 条
              </span>
            </div>
            <div v-if="group.bar" class="geo-report__sentiment-legend">
              <span v-for="segment in group.bar.segments" :key="segment.key" class="geo-report__sentiment-chip">
                {{ segment.label }} <b>{{ segment.percent }}%</b>
                <span class="geo-report__sentiment-fraction">{{ segment.numerator }} / {{ group.bar.denominator }}</span>
              </span>
            </div>
            <p v-if="group.bar?.unmeasured" class="geo-report__bar-note">
              三档加起来是 {{ group.bar.measuredPercent }}%，缺的那 {{ group.bar.unmeasured.count }} 条不是「中立」：
              它们是四道校验没过的那些（档位与情感都留空），点「判定明细与原文」逐条看得见原因。
            </p>
            <details class="geo-report__notes">
              <summary>查看分档明细与口径</summary>
              <div class="geo-report__notes-body">
                <div class="geo-report__scroll">
                  <table class="geo-report__table">
                    <tbody>
                      <tr v-for="row in group.rows" :key="row.id">
                        <td>{{ row.sentimentLabel || row.sentiment || PH_DASH }}</td>
                        <td class="geo-report__value">{{ formatRate(row.value) }}</td>
                        <td class="geo-report__num">{{ fractionText(row.numerator, row.denominator) }}</td>
                        <td class="geo-report__definition">{{ row.definition || PH_DASH }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p class="geo-report__card-note">
                  这里没有「净情感」（正面减负面）那一格：两个都是模型判出来的档位，相减得到的数没有任何人问过它是什么。
                </p>
              </div>
            </details>
          </div>
        </template>
      </section>

      <section id="geo-coverage" class="geo-report__card geo-report__step" data-card="coverage">
        <div class="geo-report__step-head">
          <span class="geo-report__step-no">04</span>
          <div class="geo-report__step-title-wrap">
            <h3 class="geo-report__step-title">你的内容够不够回答这些问题？</h3>
            <p class="geo-report__step-sub">推荐问题覆盖（站点整体，不按平台拆）</p>
          </div>
          <span class="geo-report__step-source">站点内容匹配</span>
        </div>
        <StateBlock v-if="!coverage" state="not-measured" title="这一轮没有可判的题"
          next="所有题的核心词都短到门槛以下或落在通用词里：先在题池里补核心词，再来跑一轮" />
        <template v-else>
          <div class="geo-report__coverage">
            <div class="geo-report__coverage-main">
              <div class="geo-report__coverage-value">{{ formatRate(coverage.value) }}</div>
              <div class="geo-report__coverage-label">推荐问题覆盖率</div>
            </div>
            <div class="geo-report__coverage-detail">
              <div class="geo-report__rate-track geo-report__rate-track--lg">
                <span class="geo-report__rate-fill" :style="{ width: barWidth(coverage.value) }"></span>
              </div>
              <div class="geo-report__coverage-stats">
                <span>已覆盖 <b>{{ coverage.numerator }}</b> / {{ coverage.denominator }} 道题</span>
                <span>未覆盖 <b>{{ uncoveredCount ?? PH_DASH }}</b> 道</span>
                <span>95% 区间 {{ formatInterval(coverage.ciLow, coverage.ciHigh) || PH_DASH }}</span>
              </div>
            </div>
          </div>
          <p class="geo-report__card-note geo-report__callout">
            「覆盖」= 站内有内容对得上这道题，与「被 AI 引用」是两条指标；
            差在哪、补哪一页，逐条列在下面那一卡「机会问题」里。
          </p>
          <details class="geo-report__notes">
            <summary>查看明细与分母口径</summary>
            <div class="geo-report__notes-body">
              <div class="geo-report__scroll">
                <table class="geo-report__table">
                  <thead>
                    <tr>
                      <th>覆盖率</th>
                      <th>分子 / 分母</th>
                      <th>95% 区间</th>
                      <th>{{ PH_NOT_COVERED }}</th>
                      <th>分母口径</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td class="geo-report__value">{{ formatRate(coverage.value) }}</td>
                      <td class="geo-report__num">{{ fractionText(coverage.numerator, coverage.denominator) }}</td>
                      <td class="geo-report__num">{{ formatInterval(coverage.ciLow, coverage.ciHigh) || PH_DASH }}</td>
                      <td class="geo-report__num">{{ uncoveredCount ?? PH_DASH }} 道</td>
                      <td class="geo-report__definition">{{ coverage.definition || PH_DASH }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </template>
      </section>

      <section id="geo-sov" class="geo-report__card geo-report__step" data-card="sov">
        <div class="geo-report__step-head">
          <span class="geo-report__step-no">05</span>
          <div class="geo-report__step-title-wrap">
            <h3 class="geo-report__step-title">你和竞品在怎么分蛋糕？</h3>
            <p class="geo-report__step-sub">竞品对比（AI SOV，分平台）</p>
          </div>
          <span class="geo-report__step-source">按勾选竞品</span>
        </div>
        <StateBlock v-if="!sovRows.length" state="not-measured" title="这一轮没有 SOV 行"
          next="只有自家一家的「份额」恒等于 100%，那不是一个观测值：去竞品组勾选至少一家可判定的竞品，然后按下面那一发「按当前勾选重算份额」，不用重跑一轮" />
        <template v-else>
          <div v-for="group in sovGroups" :key="group.platform" class="geo-report__bar-block">
            <div class="geo-report__bar-title">
              <span class="geo-report__bar-name">{{ group.platform }}</span>
            </div>
            <div v-for="row in group.rows" :key="row.id" class="geo-report__metric-row"
              :class="{ 'geo-report__metric-row--brand': row.scope === 'BRAND' }" data-metric="sov">
              <div class="geo-report__metric-head">
                <span class="geo-report__object">{{ metricObjectText(row) }}</span>
                <span class="geo-report__metric-value">{{ formatRate(row.value) }}</span>
              </div>
              <div class="geo-report__rate-track">
                <span class="geo-report__rate-fill" :class="{ 'geo-report__rate-fill--brand': row.scope === 'BRAND' }"
                  :style="{ width: barWidth(row.value) }"></span>
              </div>
              <div class="geo-report__metric-meta">
                <span>分子 / 分母 {{ fractionText(row.numerator, row.denominator) }}</span>
              </div>
            </div>
          </div>
          <p class="geo-report__card-note geo-report__callout">
            同一平台的每一行共用同一个分母：本品牌 + 勾选参与对比的竞品被提及次数之和。
            没勾进来的竞品不在这个分母里，所以这一串数字加起来是 100%，而不是「市场上有多少」。
          </p>
          <details class="geo-report__notes">
            <summary>查看明细与分母口径</summary>
            <div class="geo-report__notes-body">
              <div class="geo-report__scroll">
                <table class="geo-report__table">
                  <thead>
                    <tr>
                      <th>平台</th>
                      <th>对象</th>
                      <th>SOV</th>
                      <th>分子 / 分母</th>
                      <th>分母口径</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in sovRows" :key="row.id" :data-scope="row.scope">
                      <td>{{ row.modelLabel || PH_DASH }}</td>
                      <td class="geo-report__object">{{ metricObjectText(row) }}</td>
                      <td class="geo-report__value">{{ formatRate(row.value) }}</td>
                      <td class="geo-report__num">{{ fractionText(row.numerator, row.denominator) }}</td>
                      <td class="geo-report__definition">{{ row.definition || PH_DASH }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p class="geo-report__card-note">
                这一发改的只有 SOV：重算读的是这一轮已经落库的成功回答，所以它不花钱，也不碰提及率与覆盖率。
                情感与推荐率不走这条路——那是语义判定，要重新过一遍模型，按上面那一发「判定这一轮」。
              </p>
            </div>
          </details>
        </template>
        <div v-if="!isPublic" class="geo-report__sov-action">
          <a-button size="small" :disabled="recalculationDisabled" :loading="recalculating" @click="recalculateSov">
            按当前勾选重算份额
          </a-button>
          <span class="geo-report__sov-hint">{{ sovHint }}</span>
        </div>
        <p v-else class="geo-report__card-note geo-report__callout geo-report__readonly-note">
          这一卡上的份额是按<b>这一轮起跑时勾选的那批竞品</b>算的。换勾选重算要登录自己在后台按
          「按当前勾选重算份额」——它会重写这一轮的 SOV 快照行，所以外链这一侧只有读数，没有那一发。
        </p>
      </section>

      <section v-if="!isPublic" id="geo-action" class="geo-report__chapter">
        <div class="geo-report__chapter-head">
          <span class="geo-report__chapter-eyebrow">接下来做什么</span>
          <h2 class="geo-report__chapter-title">把没覆盖的问题补成内容</h2>
          <p class="geo-report__chapter-desc">机会清单跟着计划跨轮存活；勾选需要补的题，可直接发起草稿、问答、文章任务或案例。</p>
        </div>
        <GeoOpportunityPanel :run-id="id" :vocabulary="vocabulary" />
      </section>
      <section v-else id="geo-action" class="geo-report__card" data-card="share-note">
        <h3 class="geo-report__card-title">这一屏之外的那些动作</h3>
        <p class="geo-report__card-note">
          机会清单与「一键成内容」不在这一页：那四个动作都会往内容库里写东西（草稿、问答、文章任务、案例），
          所以登录后在自己后台才点得动。这一屏给的是<b>已经落库的观测</b>——五个数、没测到的部分、
          以及每一个数背后那条回答的原文。
        </p>
      </section>

      <!-- 只读外链（G6）：只有登录态这一侧能发、能撤；外链页自己绝不摆这一块，
           否则「谁能把这一轮的账再暴露一次」就变成拿链接的人也能决定 -->
      <GeoReportLinkPanel v-if="!isPublic" :run-id="id" />

      <details id="geo-appendix" class="geo-report__card geo-report__appendix">
        <summary class="geo-report__appendix-title">本轮运行与数据说明</summary>
        <div class="geo-report__appendix-body">
          <!-- 评分口径与免责声明收进底部折叠（Spec v1.1）：这一段原样念接口回的那一句，整页只出现一次 -->
          <TrendNote class="geo-report__trend-note" :text="report.accessChannelNote" />
          <div class="geo-report__facts">
            <div class="geo-report__fact">
              <div class="geo-report__fact-label">提问</div>
              <div class="geo-report__fact-body">
                <div class="geo-report__platforms">
                  <span class="geo-report__platform-prefix">本轮平台</span>
                  <span v-for="platform in report.platforms" :key="platform" class="geo-report__platform-chip">{{ platform }}</span>
                  <span v-if="!report.platforms.length" class="geo-report__platform-chip">{{ PH_DASH }}</span>
                </div>
                <div class="geo-report__fact-line">
                  取到 {{ report.callCount }} 次回答 · 未取到 {{ report.failedCallCount }} 次
                </div>
                <div class="geo-report__fact-sub">
                  Token {{ report.run.promptTokens ?? 0 }} + {{ report.run.completionTokens ?? 0 }}
                </div>
              </div>
            </div>
            <div class="geo-report__fact">
              <div class="geo-report__fact-label">判定</div>
              <div class="geo-report__fact-body">
                <div class="geo-report__fact-line">{{ judgeCostText(report.run) }}</div>
                <div class="geo-report__fact-sub">
                  判定模型 {{ report.judgeModelLabel || '（这一轮还没判过，界面上不猜当前的默认模型）' }}
                </div>
              </div>
            </div>
          </div>

          <p v-if="report.run.judgeStalledReason" class="geo-report__head-stalled">{{ report.run.judgeStalledReason }}</p>
          <p v-if="report.notMeasuredJudgments > 0" class="geo-report__head-unmeasured">
            另有 {{ report.notMeasuredJudgments }} 条判定没过四道校验（档位与情感都留空），
            它们不进任何分子，但照样在分母里——点上面的「判定明细与原文」逐条看得见是哪几条。
          </p>

          <template v-if="gaps.length">
            <h4 class="geo-report__appendix-subtitle">没测到的部分</h4>
            <div class="geo-report__gaps">
              <div v-for="gap in gaps" :key="gap.title" class="geo-report__gap">
                <div class="geo-report__gap-title">{{ gap.title }}</div>
                <div class="geo-report__gap-text">{{ gap.text }}</div>
              </div>
            </div>
          </template>

          <p class="geo-report__computed">
            <!-- Spec-G P1：generatedAt 是【这一轮数字落库的时刻】，不是打开这一页的时刻。 -->
            <template v-if="report.generatedAt">
              本轮数字落库于 {{ formatDateTimeWithZone(report.generatedAt, true) }}——这是这一轮写快照的时刻，
              不是这一页的打开时间；上面每一个数都取自
              <code>geo_metric_snapshot</code> 那一行的分子与分母，不是这一页现算的。
            </template>
            <template v-else>
              本轮还没有落库的数字：报告上的每一格都要等这一轮跑完写进 <code>geo_metric_snapshot</code> 之后才有值，
              现在看到的空位不是「0%」，是「还没测」。
            </template>
          </p>

          <p v-if="report.judgePromptVersion" class="geo-report__head-meta">
            推荐率与情感三档出自提示词版本 {{ report.judgePromptVersion }}；
            换一版判据请新建一轮，两版各留各的行，旧那几个率不会被覆盖。
          </p>
          <p v-if="!isPublic" class="geo-report__head-meta">{{ judgeHint(report.run) }}</p>
        </div>
      </details>

      <details id="geo-glossary" class="geo-report__card geo-report__glossary">
        <summary class="geo-report__glossary-title">口径说明</summary>
        <div class="geo-report__glossary-body">
          <p class="geo-report__card-note">
            这里刻意没有一个「总分」格：把不同模型的脾气加权成一个数，等于把三个答案压成一个假答案。
            每个率都按平台分别展示，并给出分子、分母与 95% 区间。
          </p>
          <p class="geo-report__card-note">{{ MENTION_VS_RECOMMEND_NOTE }}</p>
          <p class="geo-report__card-note">
            这一屏出的是<b>提及率、推荐率、问题覆盖、竞品 SOV、情感三档</b>，加下面那一卡<b>机会问题</b>；
            引用链接率还没有观测口径，所以这里既没有它的数字也没有它的空格。
          </p>
          <p class="geo-report__card-note">
            同一平台的每一行共用同一个分母：本品牌 + 勾选参与对比的竞品被提及次数之和。
            没勾进来的竞品不在这个分母里，所以这一串数字加起来是 100%，而不是「市场上有多少」。
          </p>
          <p class="geo-report__card-note">
            这一发改的只有 SOV：重算读的是这一轮已经落库的成功回答，所以它不花钱，也不碰提及率与覆盖率。
            情感与推荐率不走这条路——那是语义判定，要重新过一遍模型，按上面那一发「判定这一轮」。
          </p>
          <p v-if="isPublic" class="geo-report__card-note">
            这一屏是只读的：判定与重算都要在自己后台登录后才能按（它们会往这一轮的账里写东西）。
            「判定明细与原文」照常点得开——每一个数都能顺着看到那条回答的原文。
          </p>
        </div>
      </details>

      <GeoJudgmentDrawer v-model:open="drawerOpen" :run-id="id" :token="token ?? null" :vocabulary="vocabulary" />

      <!-- 分享弹层：默认按钮打开，展示当前报告地址；只读外链的签发与撤销仍在下方那一块 -->
      <UiSheet
        v-model:open="shareOpen"
        title="分享这份报告"
        :width="520"
        confirm-text="关闭"
        :show-cancel="false"
        @confirm="shareOpen = false"
      >
        <div class="geo-report__share">
          <p class="geo-report__share-note">
            把这一页的地址发给需要的人：对方打开就是同一份报告的数字与每一条原文。
            <template v-if="!isPublic">只读外链的签发与撤销，在页面下方「给客户看的只读链接」那一块管。</template>
            <template v-else>这一页本身就是只读链接，判定与重算都不在访客这一侧。</template>
          </p>
          <div class="geo-report__share-row">
            <a-input :value="shareUrl" readonly />
            <a-button @click="copyShareLink">复制地址</a-button>
          </div>
        </div>
      </UiSheet>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped lang="less">
.geo-report {
  max-width: none;
  margin: 0;
  padding-bottom: 24px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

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

  /* ── 阅读骨架：左侧粘性目录（桌面）+ 正文 ≤860px；工作台与只读外链共用 ── */
  &__layout {
    display: grid;
    grid-template-columns: 188px minmax(0, 1fr);
    align-items: start;
    justify-content: center;
    gap: 24px;
  }

  &__toc {
    position: sticky;
    top: 76px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 12px 10px 10px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-card);
  }

  &__toc-title {
    padding: 0 8px 4px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  &__toc-link {
    padding: 5px 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-decoration: none;
    border-radius: var(--ui-radius-sm);
    transition:
      background var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-label);
      background: var(--ui-fill-hover);
    }

    &.is-active {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
      font-weight: 600;
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__main {
    min-width: 0;
    max-width: 860px;
  }

  /* 章节锚点：给粘性顶栏留出空间，点目录不被遮住 */
  [id^='geo-'] {
    scroll-margin-top: 84px;
  }

  &__head {
    margin-bottom: 16px;
    padding: 24px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__head-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 24px;
    flex-wrap: wrap;
  }

  &__head-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }

  &__head-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__eyebrow {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    letter-spacing: 0.04em;
  }

  &__readonly-pill {
    padding: 0 8px;
    color: var(--ui-accent);
    background: var(--ui-accent-soft);
    border-radius: 999px;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 20px;
  }

  &__head-title {
    margin: 0;
    font-size: var(--ui-font-page-title);
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 1.3;
  }

  &__head-tags {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  &__head-sep {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__head-meta {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__head-time {
    display: inline-block;
  }

  &__head-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    padding-top: 2px;
  }

  &__text-link {
    color: var(--ui-accent);
    font-size: var(--ui-font-caption);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  /* 复制分享链接：成功那一下短暂变绿色对勾，1.8 秒后自己退回 */
  &__copy-btn {
    &.is-copied {
      color: var(--ui-green-text) !important;
      border-color: var(--ui-green-text) !important;
    }
  }

  &__summary {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-top: 18px;
    padding: 14px 16px;
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-accent);
    border-radius: 0 10px 10px 0;
  }

  &__summary-label {
    flex: none;
    padding: 0 8px;
    color: var(--ui-accent);
    background: var(--ui-accent-soft);
    border-radius: 999px;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 22px;
  }

  &__summary-text {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 500;
    line-height: 1.7;
  }

  &__progress {
    margin-top: 14px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border-radius: 10px;
  }

  &__head-note {
    margin: 4px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__head-stalled {
    margin: 10px 0 0;
    padding: 8px 12px;
    color: var(--ui-orange-text);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 8px 8px 0;
    font-size: var(--ui-font-caption);
  }

  &__head-unmeasured {
    margin: 10px 0 0;
    padding: 8px 12px;
    color: var(--ui-label-2);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-hairline);
    border-radius: 0 8px 8px 0;
    font-size: var(--ui-font-caption);
  }

  &__integrity {
    margin-top: 14px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;
  }

  &__integrity-title {
    margin-bottom: 6px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  &__integrity-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__integrity-item {
    position: relative;
    padding-left: 14px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;

    &::before {
      content: '';
      position: absolute;
      top: 8px;
      left: 2px;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--ui-orange-text);
    }

    &--info::before {
      background: var(--ui-label-3);
    }
  }

  &__judge {
    margin-top: 14px;
    padding: 14px 16px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;
  }

  &__judge-confirm {
    margin-bottom: 10px;
  }

  &__judge-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  &__judge-hint {
    margin: 8px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__readonly {
    margin-top: 14px;
    padding: 10px 14px;
    background: var(--ui-surface-subtle);
    border-radius: 10px;
  }

  &__judge-error {
    margin: 10px 0 0;
    padding: 10px 14px;
    color: var(--ui-danger-text);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-danger-text);
    border-radius: 0 8px 8px 0;
    font-size: var(--ui-font-caption);
  }

  /* ── 顶部三张纯白摘要卡：本轮概览 / 内容命中率 / 主要问题 ── */
  &__brief {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
    margin: 14px 0 20px;
  }

  &__brief-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 14px 16px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__brief-label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__brief-value {
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }

  &__brief-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    word-break: break-word;
  }

  &__kpi-section {
    margin-bottom: 20px;
  }

  &__section-title {
    margin: 0 0 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }

  &__kpi {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 16px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    text-decoration: none;
    transition:
      border-color var(--ui-dur-fast) ease,
      box-shadow var(--ui-dur-fast) ease,
      transform var(--ui-dur-popover) var(--ui-ease-spring);

    &:hover {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-card-hover);
      transform: translateY(-1px);
    }

    &--missing {
      color: var(--ui-label-3);
    }
  }

  &__kpi-label {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__kpi-value {
    color: var(--ui-label);
    font-size: 24px;
    font-weight: 700;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }

  &__kpi--missing &__kpi-value {
    color: var(--ui-label-3);
  }

  &__kpi-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  &__card {
    margin-bottom: 16px;
    padding: 20px 24px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__step-head {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  &__step-no {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 34px;
    height: 34px;
    color: var(--ui-accent);
    background: var(--ui-accent-soft);
    border-radius: 10px;
    font-size: var(--ui-font-caption);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  &__step-title-wrap {
    flex: 1;
    min-width: 0;
  }

  &__step-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    line-height: 1.4;
  }

  &__step-sub {
    margin: 2px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__step-source {
    flex: none;
    padding: 1px 8px;
    color: var(--ui-label-2);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 999px;
    font-size: var(--ui-font-caption);
    line-height: 20px;
  }

  &__card-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 14px;
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    line-height: 1.4;

    &::before {
      content: '';
      flex: none;
      width: 3px;
      height: 14px;
      border-radius: 2px;
      background: var(--ui-accent);
    }
  }

  &__metric-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__metric-row {
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;

    &--brand {
      border-color: var(--ui-accent);
      background: var(--ui-accent-soft);
    }
  }

  &__metric-head {
    display: flex;
    align-items: baseline;
    gap: 6px 10px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }

  &__metric-name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__object {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 500;
  }

  &__metric-value {
    margin-left: auto;
    color: var(--ui-label);
    font-size: 16px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  &__rate-track {
    overflow: hidden;
    height: 8px;
    background: var(--ui-surface);
    border-radius: 999px;

    &--lg {
      height: 12px;
    }
  }

  &__rate-fill {
    display: block;
    height: 100%;
    background: var(--ui-fill-strong);
    border-radius: inherit;

    &--brand {
      background: var(--ui-accent);
    }
  }

  &__metric-meta {
    display: flex;
    align-items: center;
    gap: 4px 14px;
    flex-wrap: wrap;
    margin-top: 6px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }

  &__coverage {
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 16px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;
  }

  &__coverage-main {
    flex: none;
    min-width: 120px;
  }

  &__coverage-value {
    color: var(--ui-label);
    font-size: 28px;
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  &__coverage-label {
    margin-top: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__coverage-detail {
    flex: 1;
    min-width: 0;
  }

  &__coverage-stats {
    display: flex;
    align-items: center;
    gap: 6px 16px;
    flex-wrap: wrap;
    margin-top: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    b {
      color: var(--ui-label);
      font-variant-numeric: tabular-nums;
    }
  }

  &__bar-block {
    margin-bottom: 12px;
    padding: 14px 16px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;

    &:last-of-type {
      margin-bottom: 0;
    }

    .geo-report__metric-row {
      padding: 10px 12px;
      background: var(--ui-surface);
    }
  }

  &__bar-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }

  &__bar-name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__bar-meta {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    font-weight: 400;
  }

  &__bar {
    display: flex;
    overflow: hidden;
    height: 24px;
    margin: 0 0 8px;
    border-radius: 8px;
    background: var(--ui-surface);
  }

  &__seg {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: 0 4px;
    color: #fff;
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    overflow: hidden;
  }

  &__seg--pos {
    background: var(--ui-green-text);
  }

  &__seg--neu {
    background: var(--ui-fill-strong);
    color: var(--ui-label);
  }

  &__seg--neg {
    background: var(--ui-danger-text);
  }

  &__seg--unmeasured {
    background: repeating-linear-gradient(45deg, var(--ui-fill), var(--ui-fill) 4px, var(--ui-fill-strong) 4px, var(--ui-fill-strong) 8px);
    color: var(--ui-label-2);
  }

  &__seg--other {
    background: var(--ui-fill);
    color: var(--ui-label-2);
  }

  &__sentiment-legend {
    display: flex;
    align-items: center;
    gap: 6px 14px;
    flex-wrap: wrap;
    margin: 0 0 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    b {
      color: var(--ui-label);
      font-variant-numeric: tabular-nums;
    }
  }

  &__sentiment-chip {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
  }

  &__sentiment-fraction {
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }

  &__bar-note {
    margin: 0 0 10px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__card-note {
    margin: 12px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__callout {
    padding: 8px 12px;
    color: var(--ui-label-2);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-hairline);
    border-radius: 0 8px 8px 0;
  }

  &__notes {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px dashed var(--ui-hairline);

    summary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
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
        border: 1px solid var(--ui-label-3);
        border-radius: 50%;
        font-size: 11px;
        line-height: 1;
      }

      &:hover {
        color: var(--ui-label-2);
      }
    }
  }

  &__notes[open] summary {
    margin-bottom: 6px;
    color: var(--ui-label-2);

    &::before {
      content: '−';
    }
  }

  &__notes-body {
    p:first-child {
      margin-top: 0;
    }
  }

  &__table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: var(--ui-font-body);
    font-variant-numeric: tabular-nums;

    th {
      padding: 8px 10px;
      color: var(--ui-label-3);
      background: var(--ui-surface-subtle);
      border-bottom: 1px solid var(--ui-hairline);
      font-size: var(--ui-font-caption);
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
      padding: 10px;
      color: var(--ui-label-2);
      border-bottom: 1px solid var(--ui-hairline);
      vertical-align: middle;

      &:first-child {
        padding-left: 12px;
        color: var(--ui-label);
        font-weight: 500;
      }

      &:last-child {
        padding-right: 12px;
      }
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    tbody tr:hover td {
      background: var(--ui-fill-hover);
    }
  }

  &__value {
    color: var(--ui-label) !important;
    font-size: 15px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  &__num {
    white-space: nowrap;
  }

  &__scroll {
    overflow-x: auto;

    > .geo-report__table {
      min-width: 560px;
    }
  }

  &__definition {
    max-width: 340px;
    color: var(--ui-label-3) !important;
    font-size: var(--ui-font-caption);
    font-weight: 400 !important;
    line-height: 1.6;
  }

  &__sov-action {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 14px;
  }

  &__sov-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__chapter {
    margin: 28px 0 16px;
  }

  &__chapter-head {
    margin-bottom: 12px;
  }

  &__chapter-eyebrow {
    color: var(--ui-accent);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  &__chapter-title {
    margin: 4px 0 0;
    color: var(--ui-label);
    font-size: 20px;
    font-weight: 700;
    line-height: 1.35;
  }

  &__chapter-desc {
    margin: 6px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-body);
  }

  &__appendix,
  &__glossary {
    padding: 0;
  }

  &__appendix-title,
  &__glossary-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 24px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    font-weight: 600;
    cursor: pointer;
    list-style: none;
    user-select: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::after {
      content: '展开';
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
      font-weight: 400;
    }
  }

  &__appendix[open] &__appendix-title,
  &__glossary[open] &__glossary-title {
    border-bottom: 1px solid var(--ui-hairline);

    &::after {
      content: '收起';
    }
  }

  &__appendix-body,
  &__glossary-body {
    padding: 16px 24px 20px;
  }

  &__appendix-subtitle {
    margin: 16px 0 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  &__fact {
    display: flex;
    gap: 12px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;
  }

  &__fact-label {
    flex: none;
    align-self: flex-start;
    padding: 0 8px;
    color: var(--ui-accent);
    background: var(--ui-accent-soft);
    border-radius: 999px;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 20px;
  }

  &__fact-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__platforms {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  &__platform-prefix {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__platform-chip {
    padding: 0 8px;
    color: var(--ui-label-2);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: 999px;
    font-size: var(--ui-font-caption);
    line-height: 20px;
  }

  &__fact-line {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  &__fact-sub {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
  }

  &__gaps {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__gap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 10px 10px 0;
  }

  &__gap-title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__gap-text {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__computed {
    margin: 16px 0 0;
    padding-top: 12px;
    color: var(--ui-label-3);
    border-top: 1px solid var(--ui-hairline);
    font-size: var(--ui-font-caption);
    line-height: 1.7;

    code {
      padding: 1px 5px;
      background: var(--ui-surface-subtle);
      border-radius: 4px;
      font-size: 11px;
    }
  }

  &__glossary-body {
    p:first-child {
      margin-top: 0;
    }
  }

  &__error {
    margin: 14px 0 0;
    padding: 10px 14px;
    color: var(--ui-danger-text);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-danger-text);
    border-radius: 0 8px 8px 0;
    font-size: var(--ui-font-body);
  }

  /* 口径横幅现在收在底部折叠里：与上下段落对齐，不再占首屏阅读动线 */
  &__trend-note {
    margin-bottom: 12px;
  }

  /* ── 分享 Sheet 内容（玻璃材质由 UiSheet 自带） ── */
  &__share {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  &__share-note {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__share-row {
    display: flex;
    align-items: center;
    gap: 8px;

    :deep(.ant-input) {
      flex: 1;
      min-width: 0;
      border-radius: var(--ui-radius-field);
    }
  }
}

/* 窄屏收成单栏：目录不占首屏，正文仍 ≤860px */
@media (max-width: 1080px) {
  .geo-report__layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .geo-report__toc {
    display: none;
  }

  .geo-report__main {
    max-width: 860px;
    margin: 0 auto;
  }
}

@media (max-width: 960px) {
  .geo-report__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .geo-report {
    &__head {
      padding: 18px;
    }

    &__card {
      padding: 16px;
    }

    &__summary {
      flex-direction: column;
      gap: 6px;
    }

    &__facts {
      grid-template-columns: minmax(0, 1fr);
    }

    &__coverage {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }

    &__step-head {
      flex-wrap: wrap;
    }

    &__step-source {
      order: 3;
    }

    &__definition {
      max-width: none;
    }

    &__brief {
      grid-template-columns: minmax(0, 1fr);
    }

    &__appendix-title,
    &__glossary-title,
    &__appendix-body,
    &__glossary-body {
      padding-left: 16px;
      padding-right: 16px;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-report__toc-link,
  .geo-report__kpi {
    transition: none;
  }

  .geo-report__kpi:hover {
    transform: none;
  }

  .geo-report :deep(.ant-btn) {
    transition: none;
  }

  .geo-report :deep(.ant-btn):active:not(:disabled) {
    transform: none;
  }
}
</style>
