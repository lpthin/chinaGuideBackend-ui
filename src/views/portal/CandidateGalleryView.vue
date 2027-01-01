<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  briefDemoModeText,
  briefStatusLabel,
  briefGenerationApi,
  isArchivedSite,
  siteBriefsApi,
  vocabularyApi,
  CANDIDATE_SHOT_UNAVAILABLE_TEXT,
  CANDIDATE_NEEDS_HUMAN_HINT,
  CANDIDATE_NEEDS_HUMAN_TEXT,
  DEMO_CONTENT_DISCLAIMER_TEXT,
  PREVIEW_LINK_ONCE_TEXT,
  PREVIEW_LINK_PENDING_TEXT,
  previewLinkStateColor,
  previewLinkStateHint,
  previewLinkStateOf,
  previewLinkStateText,
  showcaseBatchLineOf,
  siteStatusColor,
  siteStatusText,
  type BriefCandidateProgress,
  type BriefCandidateSite,
  type BriefPreviewLink,
  type PreviewLinkState,
  type SiteBrief,
  type SiteBriefVocabulary
} from '@/api/siteBriefs'
import { recipesApi, type RecipeValidation } from '@/api/recipes'
import { resolvePreviewUrl } from '@/api/siteBriefDelivery'
import FoldedText from '@/components/FoldedText.vue'
import { portalSkeletonsApi, type SkeletonView } from '@/api/portalSkeletons'
import { siteApi } from '@/api/workspace'
import { formatDateTime } from '@/utils/format'
import { createProposalProgressFollower } from '@/utils/proposalProgressFollow'
import type { Site as SiteEntity } from '@/types'
import PageTitle from '../../components/PageTitle.vue'
import { UiDrawer } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 候选画廊（Spec-C §7 新增页 / §3.2「三套候选并排成三列卡」）。
 *
 * 每套一张卡，卡里七格，一格都不许含糊：
 * 1. 骨架：进度口只回 `skeletonKey`，中文名去**骨架库**那一份列表里查（key→name 的唯一出处）；
 *    查不到就露 key 并说明查不到，绝不在这里写一份「site-brief-a → 商务风」的映射；
 * 2. 「这套侧重什么」：plan 落库的 `focus` 原话（§6.1），一个字都不改写、不概括；
 * 3. 预览链接：三态只认 `GET /admin/site-briefs/{id}/candidates` 回的那两个事实
 *    （`previewIssued` + `previewExpiresAt`）——读口今天一条令牌都不签，库里也只有 SHA-256 散列，
 *    所以「未发送预览」「预览已失效」「已发放但地址取不回来」是三种不同的实话，各挂各的文案；
 *    能复制的那条链接只在**刚发放成功这一次**摆得出来（回执里的明文，事后恢复不了），
 *    发放走 `briefGenerationApi.previewLink`（只新增）、重新发放走 `briefGenerationApi.reissuePreviewLink`
 *    （后端先撤该站全部旧令牌再签新的）——端点声明只在适配层那一份；
 *    后端回的是相对路径时按当前 origin 拼（唯一的拼法在 `siteBriefDelivery.resolvePreviewUrl`，
 *    这里不写第二份）。转正/归档之后后端明令拒签（拍板 3A），
 *    那一发的中文原话照挂，不摆一个永远点不出的假按钮；
 * 4. 演示内容：需求单档位原话 + 这一套真落库的篇数/条数（进度口带的）+ §9-4 那句防纠纷标注；
 * 5. 子任务状态与失败原因：按套各一条（§6.2 任一步失败只影响该套），没有总百分比；
 * 6. 配图的三本账：成功几张 / 失败几张 / 跳过几张——跳过不等于失败（拍板 8B），
 *    把 skipped 混进 failed 就是「没出图」与「按设计先不花这钱」两件事说成一件；
 * 7. 截图位：今天必须空着并原话解释（§6.7：sidecar 的内网 host 闸拒收预览域，不为截图放宽 SSRF 闸），
 *    不放假缩略图——「拿不相干的图填」是把没有演成完成。
 *
 * 数据来源五条：需求单（套数/档位）、进度口（每套一行，含 focus 与三本账）、候选列表口
 * （每套预览令牌的<em>现状</em>：纯读，一条都不签）、站点列表（V115 `build_brief_id` 认亲）、
 * 骨架库（key→中文名）。任一读取口挂掉时页面照常用剩下那份真相渲染，并把错误原文挂在顶上：
 * 不静默、不把没取到演成没在跑、也不把没取到的预览状态演成「没发过」。
 */

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const loadError = ref('')
const brief = ref<SiteBrief | null>(null)
const vocabulary = ref<SiteBriefVocabulary | null>(null)
const vocabularyFailed = ref(false)
const sites = ref<SiteEntity[]>([])
const sitesError = ref('')
/**
 * 进度口的形状就是**一个数组**（每套一行）：以前按 `{candidates:[…]}` 读，这一页永远显示空清单。
 * 这一份读数与顶上那一行「进度是怎么来的」都来自 `utils/proposalProgressFollow` 那台等待机
 * （和向导第 3/4 步同一份实现）：卡上的「子任务/阶段/等了多久」在一趟真跑里要自己动，
 * 以前它只在 onMounted 读一次，人守着这一页看到的是永远停在「进行中」的三张卡。
 */
const progressFollow = createProposalProgressFollower({
  briefId: () => routeBriefId(),
  // 一整轮跑完：预览令牌的现状（三态那一格）也得跟着重读，不然卡上留着点之前的旧说法
  onSettled: () => {
    const id = routeBriefId()
    if (id !== null) void loadCandidates(id)
  }
})
const progress = progressFollow.rows
const progressError = progressFollow.error
const progressSourceLine = progressFollow.sourceLine
const waitLineOf = progressFollow.waitLineOf
/** 骨架库：进度口只给 key，中文名只有这一处出处（I-4：骨架是数据资产，不写进代码） */
const skeletons = ref<SkeletonView[]>([])
const skeletonsError = ref('')
/**
 * 候选列表口（`/candidates`）：每套预览令牌的**现状**在这里，一条都不签。
 * 预览那一格只认这份回包的 `previewIssued`/`previewExpiresAt`——进度口从来不含链接信息，
 * 而这一口的 `previewToken`/`previewUrl` 恒 null（读口不签令牌，库里只有散列）。
 */
const candidateSites = ref<BriefCandidateSite[]>([])
const candidatesError = ref('')
/**
 * 已经到手过明文的预览地址：按站点 id 存，只在**这一页这一次会话**里活着。
 * 后端存的是散列，刷新页面就取不回来了，所以这里不是缓存、是那条地址唯一还在的地方。
 */
const previewLinks = ref<Record<number, BriefPreviewLink>>({})
const previewErrors = ref<Record<number, string>>({})
const issuingSiteId = ref<number | null>(null)
const reissuingSiteId = ref<number | null>(null)
const revokingSiteId = ref<number | null>(null)

function errText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error)
}

function routeBriefId(): number | null {
  const parsed = Number(route.params.id)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

const briefId = computed(() => routeBriefId())

/**
 * 卡面数组：按需求单的 candidateCount 排出第 1..N 套的槽，再把四种来源拼进来。
 * 槽一定排满——「出 3 套」是单子上写死的，一排在跑/一失败/一没建出来是三种不同的实话，
 * 只列已经存在的那几行会把「还没建出来」演成「当初就只有两套」。
 */
interface CandidateSlot {
  candidateNo: number
  site: SiteEntity | null
  row: BriefCandidateProgress | null
}

/**
 * 本单名下的站，按套号认槽。
 *
 * <p>匹配次序是「进度行报的 siteId 优先，其次在**没归档**的行里按套号找」：
 * 重跑一轮会再建一套同号的候选站，上一轮那套转成 archived 留在库里备查（拍板 3A 不删）。
 * 以前只按 `candidateNo` 找，找到哪一轮全看列表顺序——于是画廊把上一轮的归档站当成本轮那一套，
 * 站名、状态、链接三格说的都是别人的事。</p>
 */
const briefSites = computed<SiteEntity[]>(() =>
  sites.value.filter(site => site.buildBriefId === briefId.value)
)

function siteOfSlot(row: BriefCandidateProgress | null, candidateNo: number): SiteEntity | null {
  if (row?.siteId != null) {
    const exact = briefSites.value.find(site => site.id === row.siteId)
    // 进度行报了 siteId 但站点列表里没有（分页没 cover 到 / 被删）：不退回按套号乱配一行
    return exact ?? null
  }
  return briefSites.value.find(site => site.candidateNo === candidateNo && !isArchivedSite(site)) ?? null
}

const slots = computed<CandidateSlot[]>(() => {
  // 套数就是单子上写死的那个值：candidate.max-count 的闸在后端（拍板 4），这里不再自设上限
  const count = Math.max(0, brief.value?.candidateCount ?? 0)
  const rows = progress.value
  const out: CandidateSlot[] = []
  for (let no = 1; no <= count; no += 1) {
    const row = rows.find(item => item.candidateNo === no) ?? null
    out.push({ candidateNo: no, site: siteOfSlot(row, no), row })
  }
  // 进度回里编号超出 1..N（异常数据）或没编号的行也要露出来，不能被槽位吞掉
  rows
    .filter(item => item.candidateNo == null || item.candidateNo < 1 || item.candidateNo > count)
    .forEach(item => out.push({ candidateNo: item.candidateNo ?? 0, site: siteOfSlot(item, item.candidateNo ?? 0), row: item }))
  briefSites.value
    .filter(site => !rows.some(item => item.siteId === site.id)
      && (site.candidateNo == null || site.candidateNo < 1 || site.candidateNo > count))
    .forEach(site => out.push({ candidateNo: site.candidateNo ?? 0, site, row: null }))
  return out
})

const demoModeText = computed(() => briefDemoModeText(vocabulary.value, brief.value?.demoContentMode))
const briefStatusText = computed(() =>
  briefStatusLabel(vocabulary.value, brief.value?.status, brief.value?.statusLabel)
)

/** 站 id 对着那一行的候选列表口数据：套号相同不算数（重跑一轮会有两套同号） */
function candidateRowById(slot: CandidateSlot): BriefCandidateSite | null {
  const id = slot.row?.siteId ?? null
  return id === null ? null : candidateSites.value.find(item => item.siteId === id) ?? null
}

/** 卡上的站名：站点行优先，其次候选列表口按站 id 认到的站名，再退到 siteId，都没有就是还没建出来 */
function slotSiteLabel(slot: CandidateSlot): string {
  if (slot.site) return slot.site.name || slot.site.code || `站点 #${slot.site.id ?? '?'}`
  const row = candidateRowById(slot)
  if (row?.siteName || row?.siteCode) return row?.siteName || row?.siteCode || ''
  if (slot.row?.siteId) return `站点 #${slot.row.siteId}`
  return '还没建出来'
}

/** 站点状态只有站点行有：进度口回的是**子任务**状态码，拿它当站点状态就是两件事混一件 */
function slotStatusText(slot: CandidateSlot): string {
  const status = slot.site?.status
  if (status) return siteStatusText(status)
  // 「分页没 cover」「这一行已被删」是我先前的两个猜测，现场都不是真因：租户态的站点列表口按设计
  // 不摆候选站（SiteService 那条口径），切进这家租户看画廊时就必然取不到站点行。要念的是事实本身。
  if (slot.row?.siteId) return `站点状态没读到（站点 #${slot.row.siteId} 不在这条站点列表里）`
  if (slot.row) return '没有站点状态（子任务在跑，站还没落库）'
  return '没建出来'
}

function slotStatusColor(slot: CandidateSlot): string {
  return siteStatusColor(slot.site?.status ?? '')
}

/** 中文名只认骨架库那一份（key→name）；查不到就露 key 并说清查不到，不自己起一个名 */
function skeletonText(slot: CandidateSlot): string {
  const key = slot.row?.skeletonKey
  if (!key) return '后端还没给这一套的骨架（plan 那一步没跑到，或进度口没回这一行）'
  const found = skeletons.value.find(skeleton => skeleton.skeletonKey === key)
  if (found?.name) return `${found.name}（key：${key}）`
  const why = skeletonsError.value ? `骨架库没取到（${skeletonsError.value}）` : '骨架库里没有这个 key'
  return `${key}（${why}，这里只有 key 这一份真相，不另起一个名字）`
}

/** 「这套侧重什么」：plan 落库的 focus 原话，一个字不改写 */
function focusText(slot: CandidateSlot): string {
  const focus = slot.row?.focus
  if (focus && focus.trim()) return focus
  if (!slot.row) return '进度口没回这一套，所以没有侧重可显示'
  return '后端还没落这句原话（plan 步骤没跑到）——「三套的侧重」由 plan 产出并落库，界面只转述'
}

/** 演示内容的实际落库数：进度口回了就以它为准，没回才只说需求单上的档位 */
function demoActualText(slot: CandidateSlot): string {
  const row = slot.row
  if (!row || (row.demoArticles == null && row.demoCases == null && row.demoJobs == null)) return ''
  return `实际落了文章 ${row.demoArticles ?? 0} 篇 / 案例 ${row.demoCases ?? 0} 条 / 岗位 ${row.demoJobs ?? 0} 个`
}

/** 配图三本账：只在进度口真回了数字时才说，跳过与失败分开讲（拍板 8B） */
function imageText(slot: CandidateSlot): string {
  const row = slot.row
  if (!row || (row.imageDone == null && row.imageFailed == null && row.imageSkipped == null)) return ''
  const done = row.imageDone ?? 0
  const failed = row.imageFailed ?? 0
  const skipped = row.imageSkipped ?? 0
  const parts = [`成功 ${done} 张`]
  if (failed) parts.push(`失败 ${failed} 张`)
  if (skipped) parts.push(`跳过 ${skipped} 张（没图不影响这一套，交付后由人上传）`)
  return parts.join(' / ')
}

/** 中文名只认后端带的 label；取不到露原码（I-1：不抄第二份阶段词表） */
function subtaskText(slot: CandidateSlot): string {
  const row = slot.row
  if (!row) return '没有子任务记录（进度接口没回这一套）'
  return row.statusLabel || row.status
}

function stageText(slot: CandidateSlot): string {
  const row = slot.row
  if (!row) return '—'
  return row.stageLabel || row.stage || '还没进入阶段'
}

function siteIdOf(slot: CandidateSlot): number | null {
  const id = slot.site?.id ?? slot.row?.siteId
  return typeof id === 'number' ? id : null
}

function previewOf(slot: CandidateSlot): BriefPreviewLink | null {
  const id = siteIdOf(slot)
  return id === null ? null : previewLinks.value[id] ?? null
}

function previewHref(slot: CandidateSlot): string {
  return resolvePreviewUrl(previewOf(slot)?.previewUrl)
}

/**
 * 这一套在候选列表口里的那一行：先按站 id 认，其次按套号。
 *
 * <p>认法和 {@link siteOfSlot} 同一个道理——重跑一轮会再建一套同号的站，只按套号认就会把上一轮
 * 那套的令牌现状报到这一套上来。站还没建起来时这一口的 `siteId` 也是 null，那只能按套号认。</p>
 */
function candidateRowOf(slot: CandidateSlot): BriefCandidateSite | null {
  const id = siteIdOf(slot)
  if (id !== null) {
    const bySite = candidateSites.value.find(item => item.siteId === id)
    if (bySite) {
      return bySite
    }
  }
  return candidateSites.value.find(item => item.candidateNo === slot.candidateNo) ?? null
}

/** 令牌现状：三态之外只有「这一口的数据没取到」这一种，那种情况界面直说没取到 */
function previewStateOf(slot: CandidateSlot): PreviewLinkState {
  return previewLinkStateOf(candidateRowOf(slot))
}

/**
 * 「待人工」（D5-5）：判据只有候选列表口回的 `needsHuman` 那一格。
 *
 * <p>它与 failed 是两件事——那一套是<em>交付了</em>的，只是有措辞过了极限用语闸改写一遍仍命中，
 * 系统不敢替客户签字。所以这里单独一枚标记、单独一句话，绝不并进子任务状态那一格，
 * 也不在进度口没回时硬凑（现状没取到就是不知道，见 {@link previewStateOf} 同一条纪律）。</p>
 */
function needsHumanOf(slot: CandidateSlot): boolean {
  const row = candidateRowOf(slot)
  return row !== null && row.needsHuman === true
}

/** 到期时刻那句附注：时刻是后端给的最近一条全站令牌的到期时刻，格式走全局那一份 */
function previewExpiryText(slot: CandidateSlot): string {
  const expiresAt = candidateRowOf(slot)?.previewExpiresAt
  return expiresAt ? `有效期至 ${formatDateTime(expiresAt)}` : ''
}

/**
 * 按钮上的动词跟着现状走：从来没发过（或现状没取到）才是「发放」，发过（已撤销/已过期）才是「重新发放」。
 *
 * <p>「现在活着」那一态<b>不</b>走这一个发放按钮：发放口只会<em>再</em>签一枚、不动旧的，
 * 摆在一条还能打开的链接旁边就成了「点了就换一条」的假承诺。那一态给的是另一颗按钮——
 * 「重新发放」走重发口（后端先撤销该站全部旧令牌再签新的，旧链接当场作废），见 {@link reissuePreview}。</p>
 */
function issueLabelOf(slot: CandidateSlot): string {
  return previewStateOf(slot) === 'expired' ? '重新发放预览地址' : '发放预览地址'
}

/** 状态旁边那一句解释（三态各有一句，没取到就不硬凑一句） */
function previewHintOf(slot: CandidateSlot): string {
  return previewLinkStateHint(previewStateOf(slot))
}

/**
 * 读一次候选列表口（预览那一格的三态就靠它）。
 *
 * <p>发放/撤销之后也要再读一次：那两发动的都是令牌现状，不重读的话卡上会留着点之前的旧说法——
 * 「已撤销」那一格还挂着「未发送预览」就是假话。</p>
 */
async function loadCandidates(id: number) {
  candidatesError.value = ''
  try {
    candidateSites.value = (await briefGenerationApi.candidates(id)) || []
  } catch (error) {
    // 读不到现状不等于没发过：这一格改挂「状态没取到」，卡上按钮仍可点，签发那一下自有回执
    candidateSites.value = []
    candidatesError.value = errText(error)
  }
}

/**
 * 手动签发这一套的预览地址（§5）。
 *
 * <p>它是**写动作**（给这一站新开一条 14 天的 review 会话），所以只在人点上时发一次，
 * 不在 loadAll 里替三套各签一枚。后端对非候选身份（已转正/已归档）回一句中文拒，
 * 那句话原样挂在卡上——这一格从此就是「为什么这里点不出链接」的答案。</p>
 *
 * <p>回执里那条明文地址是它**唯一一次**出现：库里只存散列，所以这一头把它挂在卡上、
 * 并立刻重读一次现状（卡上从此说的是「已发放」+ 这条地址），刷新页面后链接就只报现状了。</p>
 */
async function issuePreview(slot: CandidateSlot) {
  const id = siteIdOf(slot)
  if (id === null) return
  const briefNumber = briefId.value
  issuingSiteId.value = id
  try {
    const link = await briefGenerationApi.previewLink(id, `画廊手动发放：第 ${slot.candidateNo} 套`)
    if (link) previewLinks.value = { ...previewLinks.value, [id]: link }
    const next = { ...previewErrors.value }
    delete next[id]
    previewErrors.value = next
    message.success('已发放一条预览地址：带 reviewToken，别把它当正式域名发（转正才填客户域名）。这条地址只在这一次给得到')
    if (briefNumber !== null) await loadCandidates(briefNumber)
  } catch (error) {
    previewErrors.value = { ...previewErrors.value, [id]: errText(error) }
    message.error(errText(error))
  } finally {
    issuingSiteId.value = null
  }
}

/**
 * 重新发放（走后端的重发口）：**先撤销这一站的全部旧令牌，再签一条新的**——和「只新增」的发放口分开。
 *
 * <p>「现在活着」与「已失效」两态下那颗「重新发放」都指到这里：一个词只指一个东西，
 * 界面上写「重新发放」而底下不回收旧链接，就是拿旧口径的发放口冒充重发。回执里的新明文同样只摆这一次。</p>
 */
async function reissuePreview(slot: CandidateSlot) {
  const id = siteIdOf(slot)
  if (id === null) return
  const briefNumber = briefId.value
  reissuingSiteId.value = id
  try {
    const link = await briefGenerationApi.reissuePreviewLink(id, `画廊重新发放：第 ${slot.candidateNo} 套`)
    if (link) previewLinks.value = { ...previewLinks.value, [id]: link }
    const next = { ...previewErrors.value }
    delete next[id]
    previewErrors.value = next
    message.success('已重新发放：这一套的旧预览令牌已全部撤销（旧链接当场打不开），新地址只在这次回执里摆一次')
    if (briefNumber !== null) await loadCandidates(briefNumber)
  } catch (error) {
    previewErrors.value = { ...previewErrors.value, [id]: errText(error) }
    message.error(errText(error))
  } finally {
    reissuingSiteId.value = null
  }
}

/** 「发放」与「重新发放」两颗按钮的分工：只有「从来没发过/现状没取到」走只新增的发放口 */
function onIssueClick(slot: CandidateSlot) {
  if (previewStateOf(slot) === 'expired') reissuePreview(slot)
  else issuePreview(slot)
}

async function copyPreview(slot: CandidateSlot) {
  const url = previewHref(slot)
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    message.success('预览地址已复制：带 reviewToken，别把它当正式域名发（转正才填客户域名）')
  } catch {
    message.warning(`浏览器不肯给剪贴板权限：手动复制下面的地址 → ${url}`)
  }
}

/**
 * 撤销这一套发出去的全部令牌（拍板 11：可撤销可重发；站与内容都留着，只是不再可见）。
 *
 * <p>撤销成功就把本地那份明文删掉并重读一次现状：卡上从此说的是「预览已失效」，
 * 而不是继续挂着一条刚被自己作废的链接。</p>
 */
async function revokePreview(slot: CandidateSlot) {
  const id = siteIdOf(slot)
  if (id === null) return
  const briefNumber = briefId.value
  revokingSiteId.value = id
  try {
    const count = await briefGenerationApi.revokePreviewLinks(id)
    const links = { ...previewLinks.value }
    delete links[id]
    previewLinks.value = links
    message.success(`已撤销 ${count ?? 0} 条预览令牌：站与内容都还在，旧链接从此打不开`)
    if (briefNumber !== null) await loadCandidates(briefNumber)
  } catch (error) {
    message.error(errText(error))
  } finally {
    revokingSiteId.value = null
  }
}

function goDetail() {
  const id = briefId.value
  if (id === null) return
  router.push({ name: 'workspace-portal-brief-detail', params: { id: String(id) } })
}

/** 页头需求单名：有品牌名就用品牌名，否则用单号，不编一个名字 */
const briefTitle = computed(() => {
  const name = brief.value?.brandName?.trim()
  if (name) return name
  return briefId.value !== null ? `需求单 #${briefId.value}` : '需求单'
})

/** 候选详细参数抽屉：只转述本页已经拿到的字段，不新增任何取数口 */
const detailOpen = ref(false)
const detailSlot = ref<CandidateSlot | null>(null)

function openSlotDetail(slot: CandidateSlot) {
  detailSlot.value = slot
  detailOpen.value = true
}

/** 对比抽屉：把各套同一组读数并排摆出来，方便逐项比较 */
const compareOpen = ref(false)

function slotPreviewStateText(slot: CandidateSlot): string {
  if (siteIdOf(slot) === null) return PREVIEW_LINK_PENDING_TEXT
  return previewLinkStateText(previewStateOf(slot))
}

/**
 * SPEC-T T-08：候选卡上的配方一行。配方详情/校验来自配方库那两口；
 * 读不到时露 key 与原因，不把「没读到」写成「没有配方」。
 */
const recipeName = ref<string | null>(null)
const recipeValidation = ref<RecipeValidation | null>(null)
const recipeVariableLabels = ref<string[]>([])
const recipeError = ref('')

/** 变量 schema 的形状是 {"variables":[{key,label,...}]}；解析失败只是这一行不显示，不影响配方行 */
function variableLabelsOf(schemaJson: string | null): string[] {
  if (!schemaJson) return []
  try {
    const parsed = JSON.parse(schemaJson) as { variables?: Array<{ key?: string; label?: string }> }
    return (parsed.variables ?? [])
      .map(item => item.label || item.key || '')
      .filter(label => label.trim().length > 0)
  } catch {
    return []
  }
}

async function loadRecipe(key: string) {
  recipeName.value = null
  recipeValidation.value = null
  recipeVariableLabels.value = []
  recipeError.value = ''
  try {
    const [detail, check] = await Promise.all([
      recipesApi.detail(key),
      recipesApi.validation(key)
    ])
    recipeName.value = detail.name
    recipeValidation.value = check
    recipeVariableLabels.value = variableLabelsOf(detail.variablesSchemaJson)
  } catch (error) {
    recipeError.value = errText(error)
  }
}

const recipeLine = computed(() => {
  const key = brief.value?.recipeKey
  if (!key) {
    return '未选配方（按现有骨架链路）'
  }
  const name = recipeName.value ? `${recipeName.value}（${key}）` : key
  if (recipeError.value) {
    return `${name}；详情读取失败：${recipeError.value}`
  }
  if (!recipeValidation.value) {
    return name
  }
  return recipeValidation.value.ok
    ? `${name}；校验通过`
    : `${name}；校验有 ${recipeValidation.value.errors.length} 项，详见配方库`
})

/** SPEC-T T-08：变量摘要也摆到候选卡上，别让人为了看变量再跳一次配方库详情 */
const recipeVariablesLine = computed(() => {
  if (!brief.value?.recipeKey || recipeError.value) {
    return '—'
  }
  const labels = recipeVariableLabels.value
  if (!labels.length) {
    return '变量清单未配置'
  }
  const head = labels.slice(0, 6).join('、')
  return `${labels.length} 项：${head}${labels.length > 6 ? '…' : ''}`
})

async function loadAll() {
  const id = briefId.value
  if (id === null) {
    loadError.value = '地址里的需求单号不是一个正整数，候选读不出来'
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    brief.value = await siteBriefsApi.get(id)
    if (brief.value?.recipeKey) {
      void loadRecipe(brief.value.recipeKey)
    }
  } catch (error) {
    brief.value = null
    loadError.value = errText(error)
  }
  vocabularyFailed.value = false
  try {
    vocabulary.value = await vocabularyApi.adminVocabulary()
  } catch {
    vocabulary.value = null
    vocabularyFailed.value = true
  }
  sitesError.value = ''
  try {
    // 这一页要按 build_brief_id 认出「这一单的候选站」（候选与归档都要在），不能用内容管理口径
    const list = await siteApi.list()
    sites.value = list || []
  } catch (error) {
    sites.value = []
    sitesError.value = errText(error)
  }
  skeletonsError.value = ''
  try {
    skeletons.value = (await portalSkeletonsApi.list()) || []
  } catch (error) {
    skeletons.value = []
    skeletonsError.value = errText(error)
  }
  // 进度这一眼交给那台等待机：读到还有没进终态的套，它自己接着听推送（听不到就每 5 秒轮询）
  await progressFollow.load()
  // 预览令牌的现状单独一口：读它不签任何东西（旧口径每读一次就给每套新签一条 14 天公开链接）
  await loadCandidates(id)
  loading.value = false
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.candidate-gallery.intro']
  robot.announce(
    { key: 'page.candidate-gallery.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void loadAll()
})
// 人是会走的：离开这一页就把那条流与那只表收掉，不许在后台替一个不在看的页面一直读
onUnmounted(() => progressFollow.stop())
</script>

<template>
  <div class="candidate-gallery">
    <!-- 「并排比较什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
      <div class="candidate-gallery__head">
        <div class="candidate-gallery__head-main">
          <a-tag>{{ briefStatusText }}</a-tag>
          <span class="candidate-gallery__brief-name">{{ briefTitle }}</span>
          <span class="candidate-gallery__muted">
            {{ slots.length ? `共 ${slots.length} 套候选` : '候选套数还没读到' }}
          </span>
        </div>
        <a-space wrap>
          <a-button v-if="slots.length > 1" @click="compareOpen = true">对比候选</a-button>
          <a-button @click="loadAll">刷新</a-button>
          <a-button @click="goDetail">回需求单详情</a-button>
        </a-space>
      </div>
    </PageTitle>

    <a-alert v-if="loadError" type="error" show-icon class="candidate-gallery__alert">
      <template #message>
        需求单没读到：{{ loadError }}
        <a-button size="small" type="link" @click="loadAll">重试</a-button>
      </template>
    </a-alert>
    <!-- 读失败是错误不是提醒：留在页面上红着，能重试就重试；只有提醒类告警才进机器人 -->
    <a-alert v-if="progressError" type="error" show-icon class="candidate-gallery__alert">
      <template #message>
        进度没读到：{{ progressError }}。这不代表任务没在跑——刷新再看，或回需求单详情查这一趟的进度。
      </template>
    </a-alert>
    <a-alert v-if="sitesError" type="error" show-icon class="candidate-gallery__alert">
      <template #message>站点列表没取到（{{ sitesError }}）：卡上「有没有这一站」那一格刷新重试才有。</template>
    </a-alert>
    <a-alert v-if="skeletonsError" type="error" show-icon class="candidate-gallery__alert">
      <template #message>
        骨架库没取到（{{ skeletonsError }}）：卡上「骨架」那一格只能露 key——骨架的中文名只有骨架库那一份，
        这里不另起一个名字。
      </template>
    </a-alert>
    <a-alert v-if="candidatesError" type="error" show-icon class="candidate-gallery__alert">
      <template #message>
        预览令牌现状没取到（{{ candidatesError }}）：卡上那一格只能挂「状态没取到」——
        读不到不等于没发过，也不等于还活着。发放按钮仍可点，回执里那条地址照旧给得到。
      </template>
    </a-alert>
    <p v-if="vocabularyFailed" class="candidate-gallery__muted">
      词表没取到：演示内容那一格只能露档位原码，中文刷新重试才有（这里不抄第二份）。
    </p>

    <p v-if="!loading && !loadError && !slots.length" class="candidate-gallery__muted">
      这一单还没出过套数（抬头里的候选套数读不出来或为 0）：回详情页走完②的门禁再来看。
    </p>

    <p class="candidate-gallery__muted">{{ progressSourceLine }}</p>

    <div class="candidate-gallery__grid">
      <a-card
        v-for="slot in slots"
        :key="`${slot.candidateNo}-${slot.site?.id ?? 'nosite'}`"
        size="small"
        class="candidate-gallery__card"
      >
        <template #title>
          第 {{ slot.candidateNo || '?' }} 套 · {{ slotSiteLabel(slot) }}
        </template>
        <!-- 截图位：今天必须空着并原话解释（§6.7 / N-4），不许放假缩略图 -->
        <div class="candidate-gallery__shot">
          <p class="candidate-gallery__shot-note">{{ CANDIDATE_SHOT_UNAVAILABLE_TEXT }}</p>
        </div>

        <div class="candidate-gallery__row">
          <a-tag :color="slotStatusColor(slot)">{{ slotStatusText(slot) }}</a-tag>
          <!-- 待人工（D5-5）：单独一枚标记、单独一句话——它说的是「交付了但系统不敢替客户签字」，
               与上面那枚状态（成功/失败/进行中）各指各的，谁也不许把谁顶替或并成一格 -->
          <a-tag v-if="needsHumanOf(slot)" color="orange">{{ CANDIDATE_NEEDS_HUMAN_TEXT }}</a-tag>
          <span class="candidate-gallery__muted">子任务：{{ subtaskText(slot) }} · 阶段：{{ stageText(slot) }}</span>
        </div>
        <!-- 「等了多久」是后端算好的读数（阶段起点落库再减现在）；进了终态就明说不再念，因为那一格回的是 null 不是 0 秒 -->
        <p v-if="slot.row" class="candidate-gallery__line">
          这一步已经等了：{{ waitLineOf(slot.row) }}
          <template v-if="slot.row.stageLatencyNote">（{{ slot.row.stageLatencyNote }}）</template>
        </p>
        <!-- 「演示内容」这一格里分批在写第几类：一句话，出处与向导那一页同一个 `showcaseBatchLineOf`；
             后端没回批号（不在这一步、或这一趟没分批）就整行不摆，不摆「第 ? 批」 -->
        <p v-if="slot.row && showcaseBatchLineOf(slot.row)" class="candidate-gallery__line">
          {{ showcaseBatchLineOf(slot.row) }}
        </p>
        <p v-if="needsHumanOf(slot)" class="candidate-gallery__line">
          <b>{{ CANDIDATE_NEEDS_HUMAN_TEXT }}：</b>{{ CANDIDATE_NEEDS_HUMAN_HINT }}
        </p>
        <!-- 失败原因与降级说明：默认一句人话，后端逐字原话折在下面那一栏（他拍板的排版口径，正档 Spec-M §10.16）。
             这两格以前是卡上的文字墙——2037 字那面墙上挂的就是这种整段原话，摆着等于没告诉他 -->
        <FoldedText
          v-if="slot.row?.errorMessage"
          :raw="slot.row.errorMessage"
          raw-label="失败原因（后端原话逐字）"
          tone="error"
        />
        <FoldedText
          v-if="slot.row?.notices?.length"
          :raw="slot.row.notices.join('\n')"
          :summary="`这一套有 ${slot.row.notices.length} 条降级说明要对你说的话`"
          raw-label="这一套的降级说明（后端原话逐字）"
        />

        <div class="candidate-gallery__meta">
        <p class="candidate-gallery__line"><b>骨架：</b>{{ skeletonText(slot) }}</p>
        <p class="candidate-gallery__line"><b>配方：</b>{{ recipeLine }}</p>
        <p class="candidate-gallery__line"><b>配方变量：</b>{{ recipeVariablesLine }}</p>
        <p class="candidate-gallery__line">
          <b>这套侧重什么：</b>{{ focusText(slot) }}
        </p>
        <p class="candidate-gallery__line">
          <b>演示内容：</b>{{ demoModeText }}
          <span v-if="demoActualText(slot)"> · {{ demoActualText(slot) }}</span>
          <span class="candidate-gallery__disclaimer">{{ DEMO_CONTENT_DISCLAIMER_TEXT }}</span>
        </p>
        <p v-if="imageText(slot)" class="candidate-gallery__line"><b>配图：</b>{{ imageText(slot) }}</p>
        </div>
        <div class="candidate-gallery__preview">
        <p class="candidate-gallery__line candidate-gallery__line--preview">
          <b>预览链接：</b>
          <!-- 这一格有五种样子，对应五种不同的事实，谁也不许顶替谁：
               ① 手上真有明文（刚发放成功那一次）→ 才摆得出一条可复制的链接；
               ② 后端说现在活着，但明文只在签发那一刻存在过（库里只有散列）→ 只报现状与到期时刻，
                  绝不摆一条看不见的链接、也绝不给一个「点了就换一条」的假按钮；
               ③ 发过但已撤销/已过期 → 「预览已失效」+「重新发放」；
               ④ 从来没发过 → 「未发送预览」+「发放」；
               ⑤ 候选列表那一口没回这一套 → 直说没取到（没取到不等于没发过）。 -->
          <template v-if="previewOf(slot)">
            <!-- 明文那一串单列一行、自带一句说明：埋在一堆按钮中间就等于没告诉他该复制哪个 -->
            <span class="candidate-gallery__token-line">
              <b>这条就是发给客户的预览地址（明文只在这一份回执里有，事后取不回来）：</b>
              <a
                class="candidate-gallery__url"
                :href="previewHref(slot)"
                target="_blank"
                rel="noopener"
              >{{ previewHref(slot) }}</a>
            </span>
            <a-space size="small" wrap>
              <a-button size="small" @click="copyPreview(slot)">复制</a-button>
              <a-popconfirm
                title="撤销会把这一套发出去的全部预览令牌作废：站与内容都留着，客户手里的旧链接当场打不开。确认？"
                ok-text="撤销"
                cancel-text="先不"
                @confirm="revokePreview(slot)"
              >
                <a-button size="small" :loading="revokingSiteId === siteIdOf(slot)">撤销这一套全部令牌</a-button>
              </a-popconfirm>
            </a-space>
            <span class="candidate-gallery__muted">{{ PREVIEW_LINK_ONCE_TEXT }}</span>
          </template>
          <template v-else-if="siteIdOf(slot) !== null">
            <a-tag :color="previewLinkStateColor(previewStateOf(slot))">
              {{ previewLinkStateText(previewStateOf(slot)) }}
            </a-tag>
            <span v-if="previewExpiryText(slot)" class="candidate-gallery__muted">{{ previewExpiryText(slot) }}</span>
            <a-space size="small" wrap>
              <template v-if="previewStateOf(slot) === 'live'">
                <!-- 「重新发放」只指重发口（先撤全部旧令牌再签新的）；「发放」（只新增）在这一态不给，
                     摆在一条还能打开的链接旁边就是「点了就变两条」的假承诺 -->
                <a-popconfirm
                  title="重新发放会先撤销这一套现在的全部预览令牌（旧链接当场打不开），再签一条新的——新地址只在回执里摆这一次。确认？"
                  ok-text="重新发放"
                  cancel-text="先不"
                  @confirm="reissuePreview(slot)"
                >
                  <a-button size="small" :loading="reissuingSiteId === siteIdOf(slot)">重新发放预览地址</a-button>
                </a-popconfirm>
                <a-popconfirm
                  title="撤销会把这一套现在这条还能打开的预览令牌作废：站与内容都留着，旧链接当场打不开。确认？"
                  ok-text="撤销"
                  cancel-text="先不"
                  @confirm="revokePreview(slot)"
                >
                  <a-button size="small" :loading="revokingSiteId === siteIdOf(slot)">撤销这一套全部令牌</a-button>
                </a-popconfirm>
              </template>
              <a-button
                v-else
                size="small"
                :loading="issuingSiteId === siteIdOf(slot)" :disabled="issuingSiteId === siteIdOf(slot)"
                @click="onIssueClick(slot)"
              >{{ issueLabelOf(slot) }}</a-button>
            </a-space>
            <span v-if="previewHintOf(slot)" class="candidate-gallery__muted">{{ previewHintOf(slot) }}</span>
          </template>
          <span v-else class="candidate-gallery__muted">{{ PREVIEW_LINK_PENDING_TEXT }}</span>
          <!-- 那一发的中文原话以前是整段糊在这一格后面的（现场那发 401 回的是整份 JSON 体）：
               现在一行说人话，整份原文在展开里，一个字都不少 -->
          <FoldedText
            v-if="siteIdOf(slot) !== null && previewErrors[siteIdOf(slot) as number]"
            :raw="previewErrors[siteIdOf(slot) as number]"
            raw-label="发放被后端拒了（原话逐字）"
            tone="error"
          />
        </p>
        </div>
        <div class="candidate-gallery__foot">
          <a-button size="small" @click="openSlotDetail(slot)">查看详细参数</a-button>
        </div>
      </a-card>
    </div>

    <!-- 候选详细参数抽屉：字段全部转述本页已有读数，不新增取数口 -->
    <UiDrawer
      v-model:open="detailOpen"
      :title="detailSlot ? `第 ${detailSlot.candidateNo || '?'} 套 · ${slotSiteLabel(detailSlot)}` : '候选详细参数'"
      :subtitle="detailSlot ? slotStatusText(detailSlot) : ''"
      :width="460"
    >
      <div v-if="detailSlot" class="candidate-detail">
        <div class="candidate-detail__tags">
          <a-tag :color="slotStatusColor(detailSlot)">{{ slotStatusText(detailSlot) }}</a-tag>
          <a-tag v-if="needsHumanOf(detailSlot)" color="orange">{{ CANDIDATE_NEEDS_HUMAN_TEXT }}</a-tag>
          <span class="candidate-gallery__muted">
            子任务：{{ subtaskText(detailSlot) }} · 阶段：{{ stageText(detailSlot) }}
          </span>
        </div>
        <p v-if="needsHumanOf(detailSlot)" class="candidate-detail__note">
          <b>{{ CANDIDATE_NEEDS_HUMAN_TEXT }}：</b>{{ CANDIDATE_NEEDS_HUMAN_HINT }}
        </p>
        <dl class="candidate-detail__list">
          <div class="candidate-detail__item candidate-detail__item--full">
            <dt>这套侧重什么</dt>
            <dd>{{ focusText(detailSlot) }}</dd>
          </div>
          <div class="candidate-detail__item">
            <dt>骨架</dt>
            <dd>{{ skeletonText(detailSlot) }}</dd>
          </div>
          <div class="candidate-detail__item">
            <dt>配方</dt>
            <dd>{{ recipeLine }}</dd>
          </div>
          <div class="candidate-detail__item">
            <dt>配方变量</dt>
            <dd>{{ recipeVariablesLine }}</dd>
          </div>
          <div class="candidate-detail__item">
            <dt>预览链接状态</dt>
            <dd>{{ slotPreviewStateText(detailSlot) }}</dd>
          </div>
          <div class="candidate-detail__item candidate-detail__item--full">
            <dt>演示内容</dt>
            <dd>
              {{ demoModeText }}
              <span v-if="demoActualText(detailSlot)"> · {{ demoActualText(detailSlot) }}</span>
              <span class="candidate-gallery__disclaimer">{{ DEMO_CONTENT_DISCLAIMER_TEXT }}</span>
            </dd>
          </div>
          <div v-if="imageText(detailSlot)" class="candidate-detail__item candidate-detail__item--full">
            <dt>配图</dt>
            <dd>{{ imageText(detailSlot) }}</dd>
          </div>
          <div v-if="detailSlot.row" class="candidate-detail__item candidate-detail__item--full">
            <dt>等待读数</dt>
            <dd>
              这一步已经等了：{{ waitLineOf(detailSlot.row) }}
              <template v-if="detailSlot.row.stageLatencyNote">（{{ detailSlot.row.stageLatencyNote }}）</template>
            </dd>
          </div>
        </dl>
        <p v-if="detailSlot.row?.errorMessage" class="candidate-detail__note candidate-detail__note--error">
          失败原因：{{ detailSlot.row.errorMessage }}
        </p>
        <p class="candidate-gallery__muted">
          预览链接的发放与撤销在卡片上的「预览链接」一格里操作；这里只展读当前读数。
        </p>
      </div>
    </UiDrawer>

    <!-- 对比抽屉：把各套同一组读数并排摆出来 -->
    <UiDrawer v-model:open="compareOpen" title="候选对比" subtitle="各套读数并排看" :width="520">
      <div class="candidate-compare">
        <p class="candidate-compare__source candidate-gallery__muted">{{ progressSourceLine }}</p>
        <div v-for="slot in slots" :key="`compare-${slot.candidateNo}-${slot.site?.id ?? 'nosite'}`" class="candidate-compare__row">
          <div class="candidate-compare__head">
            <strong>第 {{ slot.candidateNo || '?' }} 套 · {{ slotSiteLabel(slot) }}</strong>
            <a-tag :color="slotStatusColor(slot)">{{ slotStatusText(slot) }}</a-tag>
            <a-tag v-if="needsHumanOf(slot)" color="orange">{{ CANDIDATE_NEEDS_HUMAN_TEXT }}</a-tag>
          </div>
          <dl class="candidate-compare__list">
            <div><dt>子任务 / 阶段</dt><dd>{{ subtaskText(slot) }} · {{ stageText(slot) }}</dd></div>
            <div><dt>骨架</dt><dd>{{ skeletonText(slot) }}</dd></div>
            <div><dt>这套侧重什么</dt><dd>{{ focusText(slot) }}</dd></div>
            <div><dt>演示内容</dt><dd>{{ demoModeText }}<span v-if="demoActualText(slot)"> · {{ demoActualText(slot) }}</span></dd></div>
            <div><dt>配图</dt><dd>{{ imageText(slot) || '—' }}</dd></div>
            <div><dt>预览链接</dt><dd>{{ slotPreviewStateText(slot) }}</dd></div>
          </dl>
        </div>
      </div>
    </UiDrawer>
  </div>
</template>

<style scoped lang="less">
.candidate-gallery {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.candidate-gallery__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--ui-gap);
}

.candidate-gallery__head-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.candidate-gallery__brief-name {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.candidate-gallery__muted {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.candidate-gallery__alert {
  margin-bottom: 0;
}

/* 2 列大预览卡：窄屏落回单列 */
.candidate-gallery__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-gap);
  align-items: start;
}

/* a-card 覆盖为纯白内容卡：不透明、无模糊，圆角/阴影/描边都走 --ui-* 令牌 */
.candidate-gallery__card.ant-card {
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  :deep(.ant-card-head) {
    min-height: 44px;
    padding: 0 16px;
    background: var(--ui-surface);
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-card-head-title) {
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.ant-card-body) {
    padding: 14px 16px 16px;
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
  }
}

.candidate-gallery__shot {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  margin-bottom: 12px;
  padding: 16px;
  background: var(--ui-surface-subtle);
  border: 1px dashed var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.candidate-gallery__shot-note {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  text-align: center;
}

.candidate-gallery__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.candidate-gallery__line {
  margin: 6px 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  word-break: break-word;

  b {
    color: var(--ui-label-2);
    font-weight: 600;
  }
}

.candidate-gallery__meta {
  padding-top: 4px;
  border-top: 1px solid var(--ui-hairline);
}

.candidate-gallery__preview {
  margin-top: 8px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.candidate-gallery__line--preview {
  margin: 0;
}

.candidate-gallery__foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
}

/* 明文地址那一整行：单独一行摆，说明文字与地址都在这一行里 */
.candidate-gallery__token-line {
  display: block;
  margin: 6px 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  word-break: break-word;
}

.candidate-gallery__disclaimer {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  color: var(--ui-orange-text);
  border: 1px solid var(--ui-orange-text);
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-font-caption);
}

.candidate-gallery__url {
  display: inline-block;
  /* 明文那一串整条摊开（它自带一行说明）：换行交给 overflow-wrap，不许裁成看不见的省略号 */
  max-width: 100%;
  overflow-wrap: anywhere;
  font-family: monospace;
  font-size: var(--ui-font-caption);
  vertical-align: middle;
}

/* 详细参数抽屉 */
.candidate-detail {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.candidate-detail__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.candidate-detail__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.candidate-detail__item {
  min-width: 0;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-hairline);

  &:nth-child(odd) {
    border-right: 1px solid var(--ui-hairline);
  }

  dt {
    margin-bottom: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    word-break: break-word;
  }
}

.candidate-detail__item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

.candidate-detail__note {
  margin: 0;
  padding: 9px 12px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.candidate-detail__note--error {
  color: var(--ui-danger-text);
}

/* 对比抽屉 */
.candidate-compare {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.candidate-compare__source {
  margin: 0;
}

.candidate-compare__row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 13px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.candidate-compare__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  strong {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }
}

.candidate-compare__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;

  > div {
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    gap: 8px;
    padding-top: 4px;
    border-top: 1px solid var(--ui-hairline);
  }

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    word-break: break-word;
  }
}

@media (max-width: 900px) {
  .candidate-gallery__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .candidate-gallery__card.ant-card {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}
</style>
