<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  briefIsEditable,
  briefStatusLabelOrCode,
  buildBriefForm,
  cleanPagePlanForSubmit,
  EDITABLE_BRIEF_STATUSES,
  emptyPagePlanEntry,
  HOME_LAYOUT_MAX,
  intakeLoopQuestions,
  intakeMergeMembers,
  intakeMergedMemberKeys,
  intakeStaticCard,
  isIntakeStaticKey,
  PAGE_PLAN_MAX,
  PAGE_PRIORITY_CODES,
  PAGE_PURPOSE_MAX,
  PAGE_TITLE_MAX,
  pagePlanLocalHints,
  readBriefSelections,
  siteBriefsApi,
  vocabularyApi,
  type BriefPagePlanEntry,
  type BriefVocabularyQuestion,
  type IntakeStaticCard,
  type SiteBrief,
  type SiteBriefForm,
  type SiteBriefVocabulary
} from '@/api/siteBriefs'
import { portalPagesApi, type PortalBlockMeta } from '@/api/portalPages'
import { recipesApi } from '@/api/recipes'
import { ROBOT_PAGE_CARDS } from '@/copy/robot'
import { useRobotNotices } from '@/composables/useRobotNotices'
import type { SectionState } from '@/api/portalSections'
import { siteApi, tenantApi } from '@/api/workspace'
import type { Tenant } from '@/types/workspace'
import { UiCard, UiDrawer, UiEmpty } from '@/components/ui'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 前采录入表单（Spec-D D1 起：24 题「四组分区」；V237 起 27 题；Spec-M P4 起分区=分步，P8 起 **一屏一题**）。
 *
 * 这一份是**唯一的前采实现**：`BriefIntakeView.vue`（独立路由页）与新建网站向导的第一步都渲染它，
 * 差别只在 `embedded` 与 `briefId`/`tenantId` 从哪儿来（props 优先，独立页仍读地址）。
 *
 * 这一页的四条纪律（每条都对应过一次的真实事故）：
 * 1. **题目、选项、分段名全部按词表循环渲染**——`GET /admin/site-briefs/vocabulary` 一份为准
 *    （`site-brief-vocabulary.spec.ts` 扫源码守着）；段名与「哪题属哪段」也是后端下发
 *    （`groups` + 每题 `group`），界面一个字都不抄。**步序就是把「一屏摊 27 题」改成「一屏一题」，
 *    提交形状没变**：仍然一次交整张表单，题与题之间不拦人（步序不是权限，拦人没意义），
 *    进度条点任意一格就回到那一题（回改不必从头再走）。词表没下发 `groups` 时只是没有段名页眉，
 *    一屏一题照旧——把 27 题重新摊回一页正是这一条要改掉的东西。
 * 2. **必填只剩词表打了星的题**（D1 起：品牌或公司全称、最希望访客做完哪一件事）。星号来自
 *    `q.required`，界面不自编第二份必填名单；其余一律可跳过。
 * 3. **「跳过」要说人话**：没填的格子显式挂一句「客户未提供」——后端摘要段就是这么如实写给模型看的
 *    （省略那一行会让模型分不清「客户没偏好」与「我们没问」），界面因此不许留一个看着像填好的空框。
 *    序列尽头那一屏「还空哪几题」把这条摊开给人核对，每行给一条回到那一题的路。
 * 4. **page_plan / home_layout 的本地提示不是闸**：`pagePlanLocalHints` 那组判据镜像自后端
 *    `SiteBriefIntake`，只为少跑几回后端；保存那一闸永远在服务端，被拒时它的中文原因
 *    （`BusinessException.message`，逐页点名）经 `Error.message` 原样列在页面底部，
 *    一个字不改、一条不吞——这页不摆点不动的死链，也不摆一个「本地说可以存」的假闸。
 *
 * 参考站与补充说明这两块专用控件**也是词表里的题**：它们按后端下发的位置各占一屏，
 * 题干与那句说明取自 `q.label`/`q.evidence`（界面原来自己写的那两句是第二份说法，已删）。
 *
 * 区块与栏目的名字不抄第二份：区块目录读 `GET /portal/blocks`（含后端现算的 notWired 标志，
 * 未接线的空壳不进候选），栏目词表读 `GET /portal/sections`（别的 view 的取法，照旧）。
 * 字体调性只把选项码存成一个字符串——这一页不引任何外部字体文件，落地由 theme token 负责。
 *
 * 两条交棒入口（P2 的接收端，未变）：
 * - `/portal/brief/new?tenantId=15`：租户从地址预填，用户不用重挑；
 * - 编辑一单时若它已不在 `draft/ready`，页面顶部先说清「保存会被后端拒」，并给回详情页的入口。
 */

/** color 题「AI 决定」的落库哨兵值：与后端词表里那条选项的 code 同一个码，不是自造的 */
const COLOR_AUTO = 'ai'
const NOTES_MAX = 500
const REFERENCE_MAX = 3
const PREVIEW_DEBOUNCE_MS = 300

/**
 * 这张表单有两个宿主：独立路由页（`BriefIntakeView`）和新建网站向导的第一步（`embedded`）。
 * props 优先、地址兜底——向导那侧传 `briefId`，独立页仍然从 `route.params.id` / `?tenantId=` 取，
 * 这样 `TenantPanel`、`SitesView` 那些「带着租户号来录一单」的老链接一个都不必改。
 */
const props = withDefaults(defineProps<{
  briefId?: number | null
  tenantId?: number | null
  embedded?: boolean
}>(), {
  briefId: null,
  tenantId: null,
  embedded: false
})

const emit = defineEmits<{ (event: 'saved', brief: SiteBrief): void }>()

const route = useRoute()
const router = useRouter()

const vocabulary = ref<SiteBriefVocabulary | null>(null)
const vocabularyFailed = ref(false)

const questions = computed<BriefVocabularyQuestion[]>(() => intakeLoopQuestions(vocabulary.value))
const candidateMax = computed(() => vocabulary.value?.candidateMaxCount ?? 1)
// 文案一个字都不在这里加工：后端词表的 label 本身就带着「几篇文章几条案例」，
// 这里再拼一遍就是同一句摆两遍（现场量到「完整演示内容（10 篇文章 + 3 条案例）（文章 10 篇 / 案例 3 条）」）。
const demoModeOptions = computed(() =>
  (vocabulary.value?.demoContentModes ?? []).map(mode => ({
    value: mode.value,
    label: mode.label
  }))
)

const tenants = ref<Tenant[]>([])
const tenantsFailed = ref(false)
const sites = ref<Array<{ id?: number; name?: string; tenantId?: number }>>([])
const sitesFailed = ref(false)

// ---- 后端两份目录（区块名/栏目名的唯一来源；取不到就明说，绝不本地补一份） ----
const blockCatalog = ref<PortalBlockMeta[]>([])
const blocksFailed = ref(false)
const sectionStates = ref<SectionState[]>([])
const sectionsFailed = ref(false)

const briefId = ref<number | null>(null)
const status = ref('')
/** 租户是从「租户管理 > 去录前采」那条链接带过来的：预填取自地址，不让人再挑一遍 */
const tenantFromQuery = ref(false)

const form = reactive({
  tenantId: null as number | null,
  siteId: null as number | null,
  candidateCount: 1,
  demoContentMode: '',
  recipeKey: '',
  notes: '',
  referenceRows: [''] as string[]
})

/** 高级选项：可选行业配置（配方）。留空时生成链路按客户行业自动匹配，普通用户不用管这一栏 */
const recipeOptions = ref<Array<{ value: string; label: string }>>([])

async function loadRecipeOptions() {
  try {
    const rows = await recipesApi.options()
    recipeOptions.value = (rows || []).map(row => ({
      value: row.recipeKey,
      label: `${row.name}${row.industryCode ? `（${row.industryCode}）` : ''}`
    }))
  } catch {
    // 配方列表只服务高级覆盖；取不到（非超管/接口异常）就不展示这一栏，不影响按行业自动匹配
    recipeOptions.value = []
  }
}

/** 勾选结果：key 只可能来自词表（q.key），这里从不登记任何固定题目名。
 *  pages 形态存的是逐页条目数组（BriefPagePlanEntry），形状与后端 SiteBriefIntake 一一对齐 */
type SelectionValue = string | string[] | BriefPagePlanEntry[]
const selections = reactive<Record<string, SelectionValue>>({})
const colorAuto = reactive<Record<string, boolean>>({})
/** block-order 与每页 blocks 的下拉暂存值：按「题目 key(+页下标)」存，页面不认题目名 */
const blockDraft = reactive<Record<string, string>>({})

const summary = ref('')
const summaryStale = ref(false)
const summaryPending = ref(false)
const saveError = ref('')
const saving = ref(false)

/** 2026-11-21 按用户拍板定稿：逐题导航**整排常驻**（栅格一行几个、超长省略、空题着色），
 *  AI 摘录改成按钮 + 弹窗——两块都不再是字墙 */
const digestOpen = ref(false)
/** 参考素材抽屉：把已经记下的参考站与补充说明集中列一眼，编辑仍回到对应那一题 */
const materialOpen = ref(false)
/** 弹窗分段：后端原文里【…】起头的是小节、换行的是段落——只做排版拆行，一字不拼不改 */
const summaryLines = computed(() => summary.value
  .split('\n')
  .flatMap(line => line.split(/(?=【)/))
  .map(line => line.trim())
  .filter(Boolean))
/** 词表/存量单载入期间的变更不触发 preview；载入完成后才跟随用户动作 */
const booting = ref(true)

function errText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error)
}

function textOf(key: string): string {
  const value = selections[key]
  return typeof value === 'string' ? value : ''
}

function listOf(key: string): string[] {
  const value = selections[key]
  return Array.isArray(value) && typeof value[0] !== 'object' ? (value as string[]) : []
}

function pageRows(q: BriefVocabularyQuestion): BriefPagePlanEntry[] {
  const value = selections[q.key]
  if (!Array.isArray(value)) {
    // 首次触到 pages 题：给一个空数组挂上，行编辑器才有可写的目标（ensureShape 之后不该再走到这）
    selections[q.key] = []
  }
  return (selections[q.key] ?? []) as BriefPagePlanEntry[]
}

/** 后端读回的条目可能缺 blocks/带 null：归一成一个能直接编辑的形状 */
function normalizePageRow(row: Partial<BriefPagePlanEntry> | null | undefined): BriefPagePlanEntry {
  const base = emptyPagePlanEntry()
  if (!row) return base
  return {
    key: String(row.key ?? ''),
    slug: String(row.slug ?? ''),
    title: String(row.title ?? ''),
    purpose: String(row.purpose ?? ''),
    sectionKey: String(row.sectionKey ?? ''),
    blocks: Array.isArray(row.blocks) ? row.blocks.map(block => String(block ?? '')) : [],
    priority: String(row.priority ?? ''),
    isColumn: Boolean(row.isColumn)
  }
}

/**
 * 题目变更回调一律写成「key + 事件值」的两参形式，不写成工厂：
 * 模板里 `@update:value="onPickSingle(q.key)"` 会被编译成 `$event => onPickSingle(q.key)`——
 * 工厂在事件里被调用、返回的闭包直接被丢掉，勾选看着有反应，selections 一个字都不会写。
 * （这条是被 brief-intake-view.spec.ts 的真实控件事件用例打红后钉下的。）
 */
function onPickSingle(key: string, value: unknown) {
  selections[key] = value === null || value === undefined ? '' : String(value)
}

function onPickList(key: string, value: unknown) {
  selections[key] = Array.isArray(value) ? value.map(String) : []
}

function onPickText(key: string, value: unknown) {
  selections[key] = value === null || value === undefined ? '' : String(value)
}

function onPickColor(key: string, value: unknown) {
  selections[key] = value === null || value === undefined ? '' : String(value)
}

/** 原生色块只认 `#rrggbb`：别的写法（空、三名hex、颜色名）如实显示成黑色方格，文字格才是原值 */
function swatchColor(key: string): string {
  const raw = String(selections[key] ?? '')
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#000000'
}

/** color 题的「AI 决定」开关：开 = 落哨兵值让后端自己定，关 = 回到取色器（主/辅色两题共用同一判据） */
function onToggleAuto(key: string, checked: unknown) {
  const on = Boolean(checked)
  colorAuto[key] = on
  selections[key] = on ? COLOR_AUTO : ''
}

function cascaderOptions(question: BriefVocabularyQuestion) {
  return (question.options ?? []).map(option => ({
    value: option.code,
    label: option.label,
    children: (option.children ?? []).map(child => ({ value: child.code, label: child.label }))
  }))
}

// ---------------- 一屏一题的步进（题序与段名都只认词表那一份） ----------------

/**
 * 走查序列＝词表下发顺序的全部题目，**含参考站与补充说明这两块专用控件**：
 * 它们在后端题表里也是题，所以一屏一题时各占一格，位置仍由词表决定（界面不把它们挪到末尾，也不另排一遍）。
 * 已被合并组的成员不再单独占一步，只在 lead 那一屏里一起出现。
 */
const stepQuestions = computed<BriefVocabularyQuestion[]>(() => {
  const all = vocabulary.value?.questions ?? []
  const skipped = new Set(intakeMergedMemberKeys(new Set(all.map(q => q.key))))
  return all.filter(q => !skipped.has(q.key))
})

/** 这一屏要一起回答的题：合并组回全部成员，普通题回自己；成员名与说明仍逐字来自词表 */
function stepMembers(q: BriefVocabularyQuestion): BriefVocabularyQuestion[] {
  const memberKeys = intakeMergeMembers(q.key)
  if (!memberKeys) {
    return [q]
  }
  const all = vocabulary.value?.questions ?? []
  const members = memberKeys
    .map(key => all.find(item => item.key === key))
    .filter((item): item is BriefVocabularyQuestion => item != null)
  return members.length ? members : [q]
}

/** 合并组这一屏只回成员（非合并题回空）：模板据此决定走「多题一屏」还是原来的单题分支 */
function mergedFields(q: BriefVocabularyQuestion): BriefVocabularyQuestion[] {
  const members = stepMembers(q)
  return members.length > 1 ? members : []
}

/** 进度条/核对屏上的题名：多题一屏时把成员题名拼起来，不再另造一句标题 */
function stepLabel(q: BriefVocabularyQuestion): string {
  return stepMembers(q).map(member => member.label).join(' / ')
}

/** 合并组里只要有一题打星，这一屏就按必填口径说 */
function stepRequired(q: BriefVocabularyQuestion): boolean {
  return stepMembers(q).some(member => member.required === true)
}

/** 一屏一题（拍板「问题要一个一个地过，不能把所有问题摆在一页里」）；0/1 题时没得翻，也就不摆进度条 */
const isStepped = computed(() => stepQuestions.value.length > 1)

/** 停在第几题；`atReview` 是序列尽头多出来的那一屏「还空哪几题」——回改不必走到底，点进度条任意一格就回去 */
const activeIndex = ref(0)
const atReview = ref(false)

const currentStep = computed<BriefVocabularyQuestion | null>(() => {
  if (atReview.value) return null
  const last = Math.max(stepQuestions.value.length - 1, 0)
  return stepQuestions.value[Math.min(Math.max(activeIndex.value, 0), last)] ?? null
})

/** 模板循环的那一撮题：一屏一题 ⇒ 最多一道；那两块专用控件各占一屏，不走这个循环 */
const loopQuestions = computed(() => {
  const step = currentStep.value
  if (!step || isIntakeStaticKey(step.key)) return []
  return [step]
})

/** 当前这一屏该摆哪一张专用控件卡（不是那两题就回 null） */
const activeStaticCard = computed<IntakeStaticCard | null>(() =>
  currentStep.value && isIntakeStaticKey(currentStep.value.key) ? intakeStaticCard(currentStep.value.key) : null
)

/** 「跳过」那句话只有这一处（通用题与两张专用控件卡共用）：必填与可跳过两种写法都跟着词表的星走 */
function skipText(q: BriefVocabularyQuestion | null): string {
  if (q && stepRequired(q)) return '必填：这一题还空着，保存会被后端拒（理由以它回的中文为准）'
  return '客户未提供——摘要里会照实写这一格没给，不留一个看着像填好的空框'
}

/** 段名那一行（跑在题干上面的页眉）：词表没带 `groups` 就没有这一行，界面不编一个段名 */
const activeSectionLabel = computed(() => (currentStep.value ? sectionLabelOf(currentStep.value) : ''))
const activeSectionId = computed(() => (currentStep.value ? sectionDomId(currentStep.value.group || '') : ''))

/**
 * 进度条与「还空哪几题」的判据：两块专用控件的值不在勾选袋里（它们存表单头部），
 * 按卡片身份各看各的，别按「勾选项有没有」判——那样参考站永远看着像没填、或永远看着像填了。
 */
function isStepUnanswered(q: BriefVocabularyQuestion): boolean {
  const members = stepMembers(q)
  if (members.length > 1) {
    // 合并组：所有成员都空着才算这一屏没答（联系方式填了任意一格就算答过）
    return members.every(member => isUnanswered(member))
  }
  const card = intakeStaticCard(q.key)
  if (card === 'references') return cleanReferenceUrls().length === 0
  if (card === 'remarks') return !String(form.notes ?? '').trim()
  return isUnanswered(q)
}

const unansweredSteps = computed(() => stepQuestions.value.filter(question => isStepUnanswered(question)))
const answeredStepCount = computed(() => stepQuestions.value.length - unansweredSteps.value.length)
/** 顶部完成度条只读上面那一处读数：界面无第二份口径 */
const progressPercent = computed(() => {
  const total = stepQuestions.value.length
  if (!total) return 0
  return Math.round((answeredStepCount.value / total) * 100)
})
const requiredUnansweredLabels = computed(() =>
  unansweredSteps.value.filter(question => stepRequired(question)).map(question => stepLabel(question))
)

/** 进度条上一格的状态：只报填了没，判据就是上面那一处，界面无第二份口径 */
function railMark(q: BriefVocabularyQuestion): string {
  if (!isStepUnanswered(q)) return '已答'
  return stepRequired(q) ? '必填·空' : '空'
}

/** 翻到第 index 题；index 走到序列尽头就是核对那一屏 */
function goToIndex(index: number) {
  const last = Math.max(stepQuestions.value.length - 1, 0)
  const review = index >= stepQuestions.value.length
  activeIndex.value = review ? last : Math.min(Math.max(index, 0), last)
  atReview.value = review && stepQuestions.value.length > 0
  // 换一题等于换一屏：滚动位置归零，否则人以为自己还站在上一题
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
}

/** 从「还空哪几题」那一屏跳回某一道题（回改的那条路） */
function goToQuestion(key: string) {
  const index = stepQuestions.value.findIndex(question => question.key === key)
  if (index >= 0) goToIndex(index)
}

function stepQuestion(delta: number) {
  goToIndex(atReview.value ? stepQuestions.value.length - 1 + delta : activeIndex.value + delta)
}

/** 载入一份词表、或换一单：回到第一题。步序只是排版不是权限——进度条上任何一题都能直接点回去改 */
function resetStepping() {
  activeIndex.value = 0
  atReview.value = false
}

function sectionLabelOf(q: BriefVocabularyQuestion): string {
  const code = q.group || ''
  return (code && (vocabulary.value?.groups?.[code] || code)) || ''
}

function sectionDomId(code: string): string {
  return `brief-intake-section-${code || 'none'}`
}

// ---------------- page_plan 行编辑器（上下移动代替拖拽：点了就真的会动） ----------------

function addPage(q: BriefVocabularyQuestion) {
  pageRows(q).push(emptyPagePlanEntry())
}

/** 快捷补一页带 key/slug 预设的骨架页：只预填「稳定标识」这两格（后端判据认的就是这两个码），
 *  标题与用途仍归客户原话，界面不替客户编 */
function addPresetPage(q: BriefVocabularyQuestion, preset: 'home' | 'contact') {
  pageRows(q).push({ ...emptyPagePlanEntry(), key: preset, slug: preset })
}

function removePage(q: BriefVocabularyQuestion, index: number) {
  pageRows(q).splice(index, 1)
}

function movePage(q: BriefVocabularyQuestion, index: number, delta: number) {
  moveInArray(pageRows(q), index, index + delta)
}

function moveInArray<T>(rows: T[], from: number, to: number) {
  if (to < 0 || to >= rows.length) return
  const [moved] = rows.splice(from, 1)
  rows.splice(to, 0, moved)
}

function onPageField(q: BriefVocabularyQuestion, index: number, field: keyof BriefPagePlanEntry, value: unknown) {
  const row = pageRows(q)[index] as unknown as Record<string, string>
  row[field] = value === null || value === undefined ? '' : String(value)
}

function pickPageSection(q: BriefVocabularyQuestion, index: number, sectionKey: string) {
  pageRows(q)[index].sectionKey = sectionKey
}

function onPageColumn(q: BriefVocabularyQuestion, index: number, checked: unknown) {
  // 勾上＝这一页交付时建成内容栏目页（可挂文章）；上面选的站务栏目对它失效
  pageRows(q)[index].isColumn = Boolean(checked)
}

/**
 * 首页/联系页是站务页，不是内容栏目：这两行不勾「内容栏目」（勾了后端也会拒，
 * 交付时 slug 已被内置页占用，只会多一条「跳过」）。
 */
function isColumnDisabled(page: BriefPagePlanEntry): boolean {
  const key = String(page.key ?? '').trim().toLowerCase()
  return key === 'home' || key === 'contact'
}

function pickPagePriority(q: BriefVocabularyQuestion, index: number, priority: string) {
  // 再点一次已选中的档 = 清回「没排先后」：留空是合法取值（后端 PRIORITIES 之外的只有 null）
  const row = pageRows(q)[index]
  row.priority = row.priority === priority ? '' : priority
}

function addPageBlock(q: BriefVocabularyQuestion, index: number) {
  const draftKey = `${q.key}|${index}`
  const picked = blockDraft[draftKey]
  if (!picked) return
  pageRows(q)[index].blocks.push(picked)
  blockDraft[draftKey] = ''
}

function movePageBlock(q: BriefVocabularyQuestion, index: number, blockIndex: number, delta: number) {
  moveInArray(pageRows(q)[index].blocks, blockIndex, blockIndex + delta)
}

function removePageBlock(q: BriefVocabularyQuestion, index: number, blockIndex: number) {
  pageRows(q)[index].blocks.splice(blockIndex, 1)
}

/** 本地即时提示（镜像判据，不是闸）：措辞在适配层，视图只列它给的行 */
function pageHints(q: BriefVocabularyQuestion): string[] {
  return pagePlanLocalHints(pageRows(q))
}

// ---------------- block-order 编辑器（home_layout 用；候选来自 /portal/blocks） ----------------

/**
 * 区块候选：后端逐行现算的 `notWired` 判据挡住空壳（摆上去就是一片空白的那类），
 * 已加进来的不再重复出现——同页/首页重名都会被后端中文拒，候选里直接排掉。
 */
function blockOptions(excluded: string[]) {
  return blockCatalog.value
    .filter(block => block.notWired !== true && !excluded.includes(block.blockKey))
    .map(block => ({ value: block.blockKey, label: `${block.name}（${block.blockKey}）` }))
}

/** 区块码换中文只认目录那一份；目录里没有（比如存量单里的旧码）就把码原样露出来 */
function blockLabel(blockKey: string): string {
  const found = blockCatalog.value.find(block => block.blockKey === blockKey)
  return found ? `${found.name}（${found.blockKey}）` : `${blockKey}（区块目录里没这一码）`
}

function addLayoutBlock(q: BriefVocabularyQuestion) {
  const picked = blockDraft[q.key]
  if (!picked) return
  if (!Array.isArray(selections[q.key])) selections[q.key] = []
  ;(selections[q.key] as string[]).push(picked)
  blockDraft[q.key] = ''
}

function moveLayoutBlock(q: BriefVocabularyQuestion, index: number, delta: number) {
  const rows = selections[q.key]
  if (Array.isArray(rows)) moveInArray(rows as string[], index, index + delta)
}

function removeLayoutBlock(q: BriefVocabularyQuestion, index: number) {
  const rows = selections[q.key]
  if (Array.isArray(rows)) (rows as string[]).splice(index, 1)
}

// ---------------- 栏目卡片（名字来自 /portal/sections；裸下拉被换掉的那一块） ----------------

/** 首卡「不属于任何栏目」的说明是判据转述（后端对首页亲口返回 null），不是第二个栏目名 */
const NONE_SECTION = ''
const sectionChoices = computed(() => [
  { key: NONE_SECTION, label: '不属于任何栏目', desc: '首页与自定义页本来就不挂栏目；填了 home 会被后端拒' },
  ...sectionStates.value.map(section => ({
    key: section.key,
    label: section.displayName,
    desc: section.publicPath ? `对外地址 ${section.publicPath}` : ''
  }))
])

// ---------------- 必填与「客户未提供」 ----------------

/** 这一题现在算不算没答：pages 看清洗后的行数，数组形态看非空项，字符串看 trim 后长度 */
function isUnanswered(q: BriefVocabularyQuestion): boolean {
  const value = selections[q.key]
  if (q.select === 'pages') return cleanPagePlanForSubmit((value as BriefPagePlanEntry[]) ?? []).length === 0
  if (Array.isArray(value)) {
    return value.filter(item => item !== '' && item != null).length === 0
  }
  return String(value ?? '').trim() === ''
}

function clampCandidate(value: number): number {
  const safe = Number.isFinite(value) && value > 0 ? Math.trunc(value) : 1
  return Math.min(safe, Math.max(1, candidateMax.value))
}

function onCandidateInput(value: unknown) {
  form.candidateCount = clampCandidate(Number(value))
}

function onTenantChange(value: unknown) {
  form.tenantId = value === null || value === undefined || value === '' ? null : Number(value)
  // 站点是后链路按租户建出来的：换租户后原来绑的站不再属于这一单，宁可清空显示也不留一个错归属
  form.siteId = null
}

function onModeChange(value: unknown) {
  form.demoContentMode = value === null || value === undefined ? '' : String(value)
}

function cleanReferenceUrls(): string[] {
  return form.referenceRows.map(row => row.trim()).filter(Boolean)
}

function onReferenceInput(index: number, value: unknown) {
  form.referenceRows[index] = value === null || value === undefined ? '' : String(value)
}

function addReference() {
  if (form.referenceRows.length < REFERENCE_MAX) form.referenceRows.push('')
}

function removeReference(index: number) {
  form.referenceRows.splice(index, 1)
  if (!form.referenceRows.length) form.referenceRows.push('')
}

function snapshotSelections(): Record<string, SelectionValue> {
  const copy: Record<string, SelectionValue> = {}
  Object.keys(selections).forEach(key => {
    const value = selections[key]
    // 两种数组袋（string[] 与 BriefPagePlanEntry[]）各是各的形状：并成一项的联合 TS 不认，按原形状拷回去
    copy[key] = Array.isArray(value)
      ? [...(value as string[] | BriefPagePlanEntry[])] as SelectionValue
      : value
  })
  return copy
}

/** 提交前的按形态清洗：pages 丢全空行并 trim（半空的行照发——那是后端要逐页点名的），
 *  block-order 丢掉空的一格（后端对空格是中文拒，候选下拉本来就给不出空格） */
function buildPayload(): SiteBriefForm {
  const snapshot = snapshotSelections()
  questions.value.forEach(question => {
    if (question.select === 'pages') {
      // 存量单没填过时读回来可能是空串：编辑器一律按数组处理（pageRows/listOf 同样自愈）
      snapshot[question.key] = cleanPagePlanForSubmit(
        Array.isArray(snapshot[question.key]) ? (snapshot[question.key] as BriefPagePlanEntry[]) : []
      )
    } else if (question.select === 'block-order') {
      snapshot[question.key] = (Array.isArray(snapshot[question.key]) ? (snapshot[question.key] as string[]) : [])
        .map(item => String(item ?? '').trim()).filter(Boolean)
    }
  })
  // 后端 SiteBriefForm 是平铺字段：勾选袋按 q.key 收，交给适配层拍平（级联拆 industry/subIndustry、
  // 语言包成数组、参考站与补充说明走元信息）。siteId 不在建单入参里——转正是后链路的回填动作。
  return buildBriefForm(
    {
      tenantId: form.tenantId,
      status: status.value || null,
      candidateCount: clampCandidate(form.candidateCount),
      demoContentMode: form.demoContentMode,
      recipeKey: form.recipeKey.trim() || null,
      notes: form.notes,
      referenceUrls: cleanReferenceUrls()
    },
    snapshot as Record<string, string | string[]>
  )
}

/** 保证每个词表题目都有形状（multi/cascade/block-order 是数组、pages 是条目数组，其它是字符串），并认出 color 的哨兵值 */
function ensureShape() {
  questions.value.forEach(question => {
    const existing = selections[question.key]
    if (existing === undefined) {
      selections[question.key] =
        question.select === 'multi' || question.select === 'cascade' || question.select === 'block-order' || question.select === 'pages'
          ? []
          : ''
    }
    if (question.select === 'pages') {
      // 这一单没答时平铺字段是 null，`readBriefSelections` 回填成的是**空串**而不是条目数组：
      // 形状要在这里归一次，否则空串带进 .map 就是「读回一单把录入页炸掉」
      const rows = Array.isArray(existing) ? existing as BriefPagePlanEntry[] : []
      selections[question.key] = rows.map(normalizePageRow)
    }
    if (question.select === 'color') {
      colorAuto[question.key] = existing === COLOR_AUTO
      if (existing === COLOR_AUTO) selections[question.key] = COLOR_AUTO
    }
  })
}

let previewTimer: ReturnType<typeof setTimeout> | null = null
let previewSeq = 0

function schedulePreview() {
  if (previewTimer) clearTimeout(previewTimer)
  previewTimer = setTimeout(runPreview, PREVIEW_DEBOUNCE_MS)
}

async function runPreview() {
  previewTimer = null
  if (!vocabulary.value) return
  const seq = ++previewSeq
  summaryPending.value = true
  try {
    const result = await siteBriefsApi.summaryPreview(buildPayload())
    if (seq !== previewSeq) return
    summary.value = result?.requirementsSummary ?? ''
    summaryStale.value = false
  } catch (error) {
    if (seq !== previewSeq) return
    // 失败不清屏：保留上一次结果，原话标「这段话还没刷新」（界面上那句就长在模板里）
    summaryStale.value = true
  } finally {
    if (seq === previewSeq) summaryPending.value = false
  }
}

watch(
  () => JSON.stringify({
    tenantId: form.tenantId,
    siteId: form.siteId,
    candidateCount: form.candidateCount,
    demoContentMode: form.demoContentMode,
    notes: form.notes,
    referenceUrls: form.referenceRows,
    selections
  }),
  () => {
    if (!booting.value) schedulePreview()
  }
)

/** 空白新建那一单的三格默认值：档位取词表里的 full（词表没给就第一项），套数按词表上限拉满。
 *  独立页首次 boot 与向导里的「录一份新需求单」都走这一处——否则内嵌新建会把上一单的读数原样带进新单
 *  （现场抓到过：#36 的 1 套 / none 档就这么进了新单 #131，而独立页同一份表单给的是 3 套 / full）。 */
function applyNewBriefDefaults() {
  const modes = vocabulary.value?.demoContentModes ?? []
  const full = modes.find(mode => mode.value === 'full')
  form.demoContentMode = (full ?? modes[0])?.value ?? ''
  form.candidateCount = clampCandidate(candidateMax.value)
}

async function loadVocabulary() {
  vocabularyFailed.value = false
  try {
    vocabulary.value = await vocabularyApi.adminVocabulary()
    ensureShape()
    if (briefId.value === null) {
      applyNewBriefDefaults()
    } else {
      form.candidateCount = clampCandidate(form.candidateCount)
    }
  } catch (error) {
    vocabularyFailed.value = true
    vocabulary.value = null
  }
}

async function loadTenants() {
  try {
    tenants.value = (await tenantApi.list()) || []
    tenantsFailed.value = false
  } catch (error) {
    tenantsFailed.value = true
  }
}

/**
 * 开新标签去「租户管理」，不在本页 router.push。
 *
 * 这一屏已经勾了十几道题，跳走就把填的东西丢了（需求单要点了保存才落库）。
 * 建完租户回来点「重新取租户列表」就能选到那一家。
 */
function goCreateTenant() {
  const target = router.resolve({ name: 'workspace-tenant' })
  window.open(target.href, '_blank', 'noopener')
}

async function loadSites() {
  try {
    // 需求单阶段可能还没有正式站，站点清单按全量取，不在这里筛状态
    sites.value = (await siteApi.list()) || []
    sitesFailed.value = false
  } catch (error) {
    sitesFailed.value = true
  }
}

async function loadBlocks() {
  blocksFailed.value = false
  try {
    // 页头/页脚由站点统一渲染，需求单里只让客户挑正文区块
    blockCatalog.value = ((await portalPagesApi.blocks()) || []).filter(block => !block.shellBlock)
  } catch (error) {
    blocksFailed.value = true
  }
}

/**
 * 栏目词表：走需求单侧那一个口，不碰租户侧的 `/portal/sections`。
 *
 * <p>后者按登录上下文解析租户，超管没在右上角选租户时回 `TENANT_REQUIRED`，于是这一页一进来
 * 就甩一句红色「请先选择客户」——可这一单的租户就写在单上，右上角那颗切换器跟录单无关。
 * 失败也只留在原地说明（下面那一行「栏目词表没取到」+ 重取按钮），不再弹 toast：
 * 同一件事喊两遍只会让人以为按坏了。</p>
 */
async function loadSections() {
  sectionsFailed.value = false
  try {
    sectionStates.value = (await siteBriefsApi.sectionCatalogue(briefId.value)) || []
  } catch {
    sectionsFailed.value = true
  }
}

function applyBrief(brief: SiteBrief) {
  briefId.value = brief.id ?? null
  status.value = brief.status || ''
  form.tenantId = brief.tenantId ?? null
  form.siteId = brief.siteId ?? null
  form.candidateCount = brief.candidateCount || 1
  form.demoContentMode = brief.demoContentMode || ''
  // 平铺字段按题目 key 回填成勾选袋；参考站/补充说明走元信息；新 11 栏里结构化那两栏随后归一
  Object.entries(readBriefSelections(questions.value, brief)).forEach(([key, value]) => {
    selections[key] = Array.isArray(value) ? [...value] : String(value ?? '')
  })
  ensureShape()
  form.referenceRows = brief.referenceUrls?.length ? [...brief.referenceUrls] : ['']
  form.recipeKey = brief.recipeKey || ''
  form.notes = brief.notes || ''
  if (brief.requirementsSummary) summary.value = brief.requirementsSummary
  summaryStale.value = false
  saveError.value = ''
}

async function loadBrief(id: number) {
  try {
    const brief = await siteBriefsApi.get(id)
    if (brief) applyBrief(brief)
  } catch (error) {
    message.error(errText(error))
  }
}

async function save() {
  saveError.value = ''
  if (!vocabulary.value) {
    message.warning('词表还没取到：先点「重新取词表」，勾完题才谈保存')
    return
  }
  if (!form.tenantId) {
    // 一家租户都没有的时候，「先选租户」是一句做不到的要求：那一站还没法存在
    message.warning(tenants.value.length
      ? '先选这一单给哪个客户'
      : '还没有客户：需求单必须记在一家客户名下，先点「去新建客户」开一家')
    return
  }
  if (requiredUnansweredLabels.value.length) {
    // 星号来自词表 q.required；这一句只是让人少跑一趟，真正的拒单理由仍以服务端回的那句为准
    message.warning(`还有打星的必填题没填：${requiredUnansweredLabels.value.join('、')}——其余题可以空着，摘要会按「客户未提供」如实写`)
    // 挡下来之后直接把人带到「还空哪几题」那一屏：他此刻要看的正是这份名单，不必自己翻进度条
    goToIndex(stepQuestions.value.length)
    return
  }
  saving.value = true
  try {
    const payload = buildPayload()
    const wasNew = briefId.value === null
    const saved = wasNew
      ? await siteBriefsApi.create(payload)
      : await siteBriefsApi.update(briefId.value as number, payload)
    // 「保存成功」只在 create/update 真的回了一单之后才说；后端没回单就是没保存
    message.success('保存成功')
    if (saved) applyBrief(saved)
    if (saved) emit('saved', saved)
    if (wasNew && saved?.id && !props.embedded) {
      router.replace({ name: 'workspace-portal-brief-intake', params: { id: String(saved.id) } })
    }
  } catch (error) {
    // 锁单理由、page_plan 逐页点名的中文……全是后端 `BusinessException.message` 原话：
    // 换行分条只是排版，一个字都不改写（前端那份本地提示永远不冒充这一句）
    const reason = errText(error)
    saveError.value = reason
    message.error(reason)
  } finally {
    saving.value = false
  }
}

function backToList() {
  router.push({ name: 'workspace-portal-briefs' })
}

const tenantOptions = computed(() => {
  const options = tenants.value.map(tenant => ({ value: tenant.id, label: tenant.name || tenant.code || `#${tenant.id}` }))
  // 地址带过来的租户号可能不在这一页的租户列表里（列表没取全 / 取失败）：给它一条诚实的选项，
  // 而不是让下拉显示一个裸数字，那看着像控件坏了。
  if (form.tenantId && !options.some(option => option.value === form.tenantId)) {
    options.push({ value: form.tenantId, label: `客户 #${form.tenantId}（这一页的客户列表里没查到）` })
  }
  return options
})
const siteNameById = computed(() => {
  const map = new Map<number, string>()
  sites.value.forEach(site => {
    if (typeof site.id === 'number') map.set(site.id, site.name || `#${site.id}`)
  })
  return map
})
/** 站点只由后链路回填，界面上因此只是一段文字；站名没在列表里（列表分页没cover到/站已删）就退回显示 id，不猜 */
const boundSiteLabel = computed(() => {
  const id = form.siteId
  if (id === null || id === undefined) return ''
  return siteNameById.value.get(id) ?? `#${id}${sitesFailed.value ? '（站点列表没取到，名字刷新后才有）' : ''}`
})

function routeBriefId(): number | null {
  if (props.briefId && props.briefId > 0) return props.briefId
  const parsed = Number(route.params.id)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/** 地址里带的租户号（`/portal/brief/new?tenantId=15`）：只有它才允许预填租户 */
function routeTenantId(): number | null {
  if (props.tenantId && props.tenantId > 0) return props.tenantId
  const query = (route.query ?? {}) as Record<string, unknown>
  const parsed = Number(query.tenantId)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/** 状态中文只取自词表那一份 statusLabels（取不到就把原码露出来，绝不自己编映射） */
const statusText = computed(() => briefStatusLabelOrCode(vocabulary.value, status.value))
const editable = computed(() => briefIsEditable(status.value))
const editableStatusNames = computed(() =>
  EDITABLE_BRIEF_STATUSES.map(code => briefStatusLabelOrCode(vocabulary.value, code)).join('、')
)
/** 已经锁单的那一单：表单还开着，但保存一定会被后端中文拒——这句话必须先进页面 */
const lockedNotice = computed(() => briefId.value !== null && !!status.value && !editable.value)

function goDetail() {
  const id = briefId.value
  if (id === null) return
  router.push({ name: 'workspace-portal-brief-detail', params: { id: String(id) } })
}

/**
 * 换一单：先把上一单的袋子清干净。勾选袋是按题目 key 存的，只回填不清会留下上一单的答案
 * （`applyBrief` 只覆盖这单里有的那些 key，剩下的一样会被拍进 payload 交给后端）。
 */
function clearIntake() {
  Object.keys(selections).forEach(key => delete selections[key])
  Object.keys(colorAuto).forEach(key => delete colorAuto[key])
  Object.keys(blockDraft).forEach(key => delete blockDraft[key])
  form.siteId = null
  form.recipeKey = ''
  form.notes = ''
  form.referenceRows = ['']
  status.value = ''
  summary.value = ''
  summaryStale.value = false
  saveError.value = ''
  briefId.value = null
}

async function boot() {
  booting.value = true
  const id = routeBriefId()
  // 三份目录并行取：词表决定渲什么题，区块目录与栏目词表只喂那两个编辑器
  await Promise.all([loadTenants(), loadSites(), loadBlocks(), loadRecipeOptions()])
  if (id === null) {
    const fromQuery = routeTenantId()
    if (fromQuery !== null) {
      form.tenantId = fromQuery
      tenantFromQuery.value = true
    }
  }
  // 词表必须先于存量单到手：D1 的 24 题 + V237 的 3 题联系方式里新栏（pagePlan/homeLayout/trustAnchors…）要按题目回填，
  // 先取单的话 questions 还是空的，读回来的勾选袋一道题都挂不上——「改一个字重录整张单」就是这么来的
  await loadVocabulary()
  resetStepping()
  if (id !== null) await loadBrief(id)
  // 栏目词表排在取单之后：绑了站点的单要按那一单的站点回覆盖态，先取就只能拿到纯词表默认
  await loadSections()
  ensureShape()
  await nextTick()
  booting.value = false
}

/** 向导里换了下拉、或按了「录一份新的」：同一宿主要么换单、要么回到空白新建 */
watch(() => [props.briefId, props.tenantId], async () => {
  if (!props.embedded) return
  // 存完一单后宿主把它认下来的那个号又传回来（就是当前这一单）：这时不许重取，
  // 更不能把人从第四段拽回第一段——判断依据是「单号没变」，不是「我刚存过」
  if (routeBriefId() === briefId.value) return
  booting.value = true
  clearIntake()
  tenantFromQuery.value = false
  const id = routeBriefId()
  if (id === null) {
    const fromQuery = routeTenantId()
    if (fromQuery !== null) {
      form.tenantId = fromQuery
      tenantFromQuery.value = true
    }
    // 「录一份新需求单」不能把上一单的套数与档位带进新单：这一份默认与独立页刚进来时取自同一处
    applyNewBriefDefaults()
  }
  if (id !== null) await loadBrief(id)
  else ensureShape()
  // 换一单＝换一份栏目词表：绑没绑站点决定这一份是覆盖态还是纯词表
  await loadSections()
  resetStepping()
  await nextTick()
  booting.value = false
})

onMounted(async () => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次。
  // 嵌在向导第一步时不登记：那一屏有自己的卡，同一段口径不许在页头问号里出现两遍
  if (!props.embedded) {
    const card = ROBOT_PAGE_CARDS['page.brief-intake.intro']
    robot.announce(
      { key: 'page.brief-intake.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
      { ready: true }
    )
  }
  await boot()
})
</script>

<template>
  <div class="brief-intake">
    <!-- 独立页的页标题由 BriefIntakeView 的 PageTitle 给（24px）；这里只留状态、单号与两个出口 -->
    <div v-if="!embedded" class="brief-intake__head">
      <div class="brief-intake__head-context">
        <a-tag v-if="status" color="blue">当前状态：{{ statusText }}</a-tag>
        <span v-if="briefId" class="brief-intake__muted">这一单是 #{{ briefId }}</span>
      </div>
      <div class="brief-intake__head-actions">
        <a-button @click="backToList">返回列表</a-button>
        <a-button v-if="briefId" @click="goDetail">看这一单的详情</a-button>
      </div>
    </div>
    <!-- 向导里嵌着一份时：那一格的标题与「返回列表」都是多余的，只留状态这一句和详情入口。
         重设计（2026-11-21）：状态条改成一张卡，左状态右入口，不再三件套挤一行 -->
    <div v-else class="brief-intake__head brief-intake__head--embedded">
      <div class="brief-intake__status">
        <a-tag v-if="status" color="blue">当前状态：{{ statusText }}</a-tag>
        <span v-if="briefId" class="brief-intake__muted">这一单是 #{{ briefId }}</span>
      </div>
      <a-button v-if="briefId" size="small" @click="goDetail">看这一单的详情</a-button>
    </div>

    <!-- 一家租户都没有 / 列表没取到 / 从客户开通带过来的上下文 / 锁单：都是前置条件，
         改成一行灰字，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="tenantsFailed" class="brief-intake__alert scope-hint">
      客户列表没取到：点上面那颗「重新取客户列表」重试。取不到就没法选，这一单也保存不了。
    </p>
    <p v-else-if="!tenants.length && !form.tenantId" class="brief-intake__alert scope-hint">
      还没有客户：需求单要记在一家客户名下，先点上面那颗「去新建客户」开一家，
      建完回到这一页点「重新取客户列表」就能选到它。
    </p>

    <p v-if="tenantFromQuery && !briefId" class="brief-intake__alert scope-hint">
      客户是从「客户开通」那一行带过来的（#{{ form.tenantId }}）：这一单就记在它名下，确认一下再往下录。
    </p>

    <!-- 锁了单的一单：表单仍然打开（要看要对照），但先说清保存会被后端拒，别让人填完才发现 -->
    <p v-if="lockedNotice" class="brief-intake__alert scope-hint">
      这一单现在是「{{ statusText }}」，后端只收 {{ editableStatusNames }} 两种状态的修改，
      所以这里保存一定会被拒（拒的理由是后端那句中文，原样显示在页面底部）。要改得等生成链路把状态挪回可编辑，
      或者回详情页看这一单到底走到哪一步了。
      <a-button size="small" type="link" @click="goDetail">看详情</a-button>
    </p>

    <!-- 词表没取到：纯白空态卡，先把「空是因为没取到，不是没有题」念清楚，再给重取那一颗钮 -->
    <UiCard v-if="vocabularyFailed" class="brief-intake__empty-card" padding="md">
      <UiEmpty
        size="md"
        title="前采词表没取到"
        description="下面的题目是空的，不是没有题可录。"
      >
        <a-button size="small" @click="loadVocabulary">重新取词表</a-button>
      </UiEmpty>
    </UiCard>

    <!-- 顶部一行完成度 + 一格一题的进度条 + 上一题/下一题：题数与空题数都从走查序列里数，界面无一处写死题数 -->
    <UiCard v-if="isStepped" class="brief-intake__progress" padding="md">
      <div class="brief-intake__progress-head">
        <div class="brief-intake__progress-title">
          <span class="brief-intake__progress-label">完成度</span>
          <span class="brief-intake__progress-count">{{ answeredStepCount }} / {{ stepQuestions.length }}</span>
          <span class="brief-intake__progress-rest">还空 {{ unansweredSteps.length }} 题</span>
          <span v-if="requiredUnansweredLabels.length" class="brief-intake__progress-required">
            必填还空 {{ requiredUnansweredLabels.length }} 题
          </span>
        </div>
        <button type="button" class="brief-intake__glass" @click="materialOpen = true">参考素材</button>
      </div>
      <div
        class="brief-intake__progress-bar"
        role="progressbar"
        :aria-valuenow="progressPercent"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label="前采题目完成度"
      >
        <i :style="{ width: `${progressPercent}%` }"></i>
      </div>

      <!-- 进度条：一格一题（题干只认词表那一份），点哪一格就翻到哪一题——回改不必从头再走一遍。
           2026-11-21 定稿：整排常驻、栅格一行几个、超长的字省略号隐藏（悬浮看全名）、没答的着色 -->
      <nav class="brief-intake__rail" aria-label="题目进度">
        <a-button
          v-for="(step, index) in stepQuestions"
          :key="step.key"
          size="small"
          class="brief-intake__rail-chip"
          :class="{ 'is-current': !atReview && index === activeIndex, 'is-blank': isStepUnanswered(step) }"
          :title="`${index + 1}. ${step.label} · ${railMark(step)}`"
          @click="goToIndex(index)"
        >
          <span class="brief-intake__rail-chip-text">
            {{ index + 1 }}. {{ stepLabel(step) }}
          </span>
          <span class="brief-intake__rail-mark">{{ railMark(step) }}</span>
        </a-button>
        <a-button
          size="small"
          class="brief-intake__rail-review"
          :class="{ 'is-current': atReview }"
          @click="goToIndex(stepQuestions.length)"
        >
          还空 {{ unansweredSteps.length }} 题
        </a-button>
      </nav>

      <!-- 走到哪儿了：题数与空题数都从上面那一份走查序列里数，界面无一处写死题数 -->
      <div class="brief-intake__stepper">
        <span class="brief-intake__step-hint">
          <template v-if="atReview">
            第 {{ stepQuestions.length + 1 }} / {{ stepQuestions.length + 1 }} 屏（核对）：共 {{ stepQuestions.length }} 题，
            已答 {{ answeredStepCount }} 题，还空 {{ unansweredSteps.length }} 题
            <template v-if="requiredUnansweredLabels.length">
              （其中打星必填的：{{ requiredUnansweredLabels.join('、') }}——保存会被后端要这一题）
            </template>
            。
          </template>
          <template v-else-if="currentStep">
            第 {{ activeIndex + 1 }} / {{ stepQuestions.length }} 题「{{ stepLabel(currentStep) }}」：
            {{ currentStep.required ? '这一题打星必填' : '这一题可跳过' }}，
            {{ isStepUnanswered(currentStep) ? '现在还是空的' : '已经有答案' }}。
            全部 {{ stepQuestions.length }} 题里已答 {{ answeredStepCount }} 题、还空 {{ unansweredSteps.length }} 题
            <template v-if="requiredUnansweredLabels.length">
              （必填还空的：{{ requiredUnansweredLabels.join('、') }}——保存会被后端要这一题）
            </template>
            。
          </template>
        </span>
        <div class="brief-intake__stepper-actions">
          <a-button size="small" :disabled="activeIndex === 0 && !atReview" @click="stepQuestion(-1)">上一题</a-button>
          <a-button size="small" :disabled="atReview" @click="stepQuestion(1)">下一题</a-button>
        </div>
      </div>
    </UiCard>

    <!-- 「这一单头上定三件事」：标签在上的字段栅格——每个控件有自己的名字，窄屏自动换列；
         控件与事件一字未动，只把旧灰底条换成纯白卡片里的一组字段砖 -->
    <UiCard class="brief-intake__profile-card" padding="md">
      <template #header>
        <div class="brief-intake__card-head">
          <h4 class="brief-intake__card-title">客户与站点</h4>
          <p class="brief-intake__card-sub">这一单选哪家客户、候选几套、带哪一档演示内容</p>
        </div>
      </template>
      <div class="brief-intake__profile">
        <div class="brief-intake__field">
          <span class="brief-intake__profile-label">客户</span>
          <div class="brief-intake__field-row">
            <a-select
              :value="form.tenantId"
              :options="tenantOptions"
              :placeholder="tenantsFailed ? '客户没取到，刷新重试' : '这一单给哪个客户'"
              show-search
              option-filter-prop="label"
              style="width: 220px"
              @update:value="onTenantChange"
            />
            <!-- 租户是建站的前置条件（后端没有租户就直接拒），但这一屏以前只拦「没选租户」、
                 不告诉人去哪儿开一家，一家都没有的人卡死在第一步。开新标签，见 goCreateTenant。 -->
            <a-button size="small" type="link" @click="goCreateTenant">去新建客户</a-button>
            <a-button v-if="tenantsFailed || !tenants.length" size="small" type="link" @click="loadTenants">
              重新取客户列表
            </a-button>
          </div>
        </div>
        <!-- 站点在这里**没有可选项**：候选站是后链路 AI 建出来之后才回填的（Spec-C §6.2），
             录入阶段给一个能选、选了又不入库的下拉，等于骗人填一遍。只在单子上确实绑过站时显示。 -->
        <div v-if="form.siteId" class="brief-intake__field">
          <span class="brief-intake__profile-label">已绑定站点</span>
          <span class="brief-intake__bound-site">{{ boundSiteLabel }}</span>
        </div>
        <div class="brief-intake__field">
          <span class="brief-intake__profile-label">候选套数（上限 {{ candidateMax }}）</span>
          <a-input-number
            :value="form.candidateCount"
            :min="1"
            :max="candidateMax"
            style="width: 110px"
            @update:value="onCandidateInput"
          />
        </div>
        <div class="brief-intake__field">
          <span class="brief-intake__profile-label">演示内容档位</span>
          <!-- 宽度按内容长，不写死像素：整句档位名（连词表自带的「几篇文章几条案例」）都由后端下发，
               写死宽度在词表加长时就会裁字（现场量到裁 16px）。下拉面板同理由内容定宽。 -->
          <a-select
            :value="form.demoContentMode || undefined"
            :options="demoModeOptions"
            :placeholder="vocabularyFailed ? '词表没取到，刷新重试' : '哪一档'"
            :dropdown-match-select-width="false"
            class="brief-intake__demo-mode"
            @update:value="onModeChange"
          />
        </div>
      </div>
    </UiCard>

    <div class="brief-intake__body">
      <!-- 主卡：单列 ≤720px 纯白卡；一屏一题的那一道题挂在这张卡里，提交形状不变 -->
      <UiCard class="brief-intake__main-card" padding="lg">
      <div class="brief-intake__form">
        <p v-if="!stepQuestions.length && !vocabularyFailed" class="brief-intake__muted">词表加载中…</p>

        <!-- 段名当页眉：一屏一题时它仍是词表 `groups` 里那一整句；词表没带 groups 就没这一行，界面不编一段名 -->
        <div v-if="activeSectionLabel" :id="activeSectionId" class="brief-intake__section-head">
          {{ activeSectionLabel }}
        </div>

        <!-- 一屏一题：这个循环每趟最多一道（分屏只是排版，提交形状没动——保存仍一次交整张表单） -->
        <template v-for="q in loopQuestions" :key="q.key">
          <div class="brief-intake__question">
            <div class="brief-intake__q-step">第 {{ activeIndex + 1 }} 题</div>
            <!-- 合并组：一屏里摆多道题的格子，每格仍按自己的 key 取值、进同一份 payload -->
            <div v-if="mergedFields(q).length" class="brief-intake__merged">
              <div v-for="member in mergedFields(q)" :key="member.key" class="brief-intake__merged-field">
                <div class="brief-intake__q-label">
                  {{ member.label }}
                  <span v-if="member.required" class="brief-intake__req">必填</span>
                  <span v-else class="brief-intake__opt">可跳过</span>
                </div>
                <div v-if="member.evidence" class="brief-intake__q-hint">{{ member.evidence }}</div>

                <a-input
                  v-if="member.select === 'text'"
                  :value="textOf(member.key)"
                  placeholder="按客户原话打这一行"
                  @update:value="(value: unknown) => onPickText(member.key, value)"
                />
                <a-textarea
                  v-else-if="member.select === 'textarea'"
                  :value="textOf(member.key)"
                  :rows="2"
                  placeholder="可空：客户的原话逐字进摘要"
                  @update:value="(value: unknown) => onPickText(member.key, value)"
                />
                <a-checkbox-group
                  v-else-if="member.select === 'multi'"
                  :value="listOf(member.key)"
                  @update:value="(value: unknown) => onPickList(member.key, value)"
                >
                  <div class="brief-intake__options">
                    <a-checkbox v-for="opt in member.options" :key="opt.code" :value="opt.code">{{ opt.label }}</a-checkbox>
                  </div>
                </a-checkbox-group>
                <div v-else-if="member.select === 'color'" class="brief-intake__color">
                  <input
                    type="color"
                    class="brief-intake__swatch"
                    :value="swatchColor(member.key)"
                    :disabled="colorAuto[member.key] === true"
                    @input="(event: Event) => onPickColor(member.key, (event.target as HTMLInputElement).value)"
                  />
                  <a-input
                    :value="colorAuto[member.key] === true ? '' : textOf(member.key)"
                    :disabled="colorAuto[member.key] === true"
                    placeholder="#RRGGBB"
                    style="width: 130px"
                    @update:value="(value: unknown) => onPickColor(member.key, value)"
                  />
                  <a-switch :checked="colorAuto[member.key] === true" @update:checked="(checked: unknown) => onToggleAuto(member.key, checked)" />
                  <span class="brief-intake__q-hint">AI 决定</span>
                </div>
              </div>
            </div>

            <template v-else>
            <div class="brief-intake__q-label">
              {{ q.label }}
              <span v-if="q.required" class="brief-intake__req">必填</span>
              <span v-else class="brief-intake__opt">可跳过</span>
            </div>
            <div v-if="q.evidence" class="brief-intake__q-hint">{{ q.evidence }}</div>

            <a-radio-group
              v-if="q.select === 'single'"
              :value="textOf(q.key)"
              @update:value="(value: unknown) => onPickSingle(q.key, value)"
            >
              <div class="brief-intake__options">
                <a-radio v-for="opt in q.options" :key="opt.code" :value="opt.code">{{ opt.label }}</a-radio>
              </div>
            </a-radio-group>

            <a-checkbox-group
              v-else-if="q.select === 'multi'"
              :value="listOf(q.key)"
              @update:value="(value: unknown) => onPickList(q.key, value)"
            >
              <div class="brief-intake__options">
                <a-checkbox v-for="opt in q.options" :key="opt.code" :value="opt.code">{{ opt.label }}</a-checkbox>
              </div>
            </a-checkbox-group>

            <a-cascader
              v-else-if="q.select === 'cascade'"
              :value="listOf(q.key)"
              :options="cascaderOptions(q)"
              allow-clear
              style="width: 100%"
              placeholder="主分类 / 子分类"
              @update:value="(value: unknown) => onPickList(q.key, value)"
            />

            <!-- 客户原话的长格子：逐字进摘要，界面不缩写 -->
            <a-textarea
              v-else-if="q.select === 'textarea'"
              :value="textOf(q.key)"
              :rows="2"
              placeholder="可空：客户的原话逐字进摘要"
              @update:value="(value: unknown) => onPickText(q.key, value)"
            />

            <!-- 页面清单：逐页行编辑器。这些本地提示只是让人少跑几回后端，保存那一闸在服务端 -->
            <div v-else-if="q.select === 'pages'" class="brief-intake__pages">
              <div v-for="(page, pageIndex) in pageRows(q)" :key="pageIndex" class="brief-intake__page-row">
                <div class="brief-intake__page-line">
                  <span class="brief-intake__page-no">第 {{ pageIndex + 1 }} 页</span>
                  <a-input
                    class="brief-intake__page-key"
                    :value="page.key"
                    placeholder="标识 key（小写字母/数字/连字符）"
                    @update:value="(value: unknown) => onPageField(q, pageIndex, 'key', value)"
                  />
                  <a-input
                    class="brief-intake__page-slug"
                    :value="page.slug"
                    placeholder="网址段 slug（进客户站地址栏）"
                    @update:value="(value: unknown) => onPageField(q, pageIndex, 'slug', value)"
                  />
                  <a-input
                    class="brief-intake__page-title"
                    :value="page.title"
                    :maxlength="PAGE_TITLE_MAX"
                    placeholder="页面标题（界面上那一个字，客户怎么说怎么写）"
                    @update:value="(value: unknown) => onPageField(q, pageIndex, 'title', value)"
                  />
                  <a-button size="small" :disabled="pageIndex === 0" @click="movePage(q, pageIndex, -1)">上移</a-button>
                  <a-button size="small" :disabled="pageIndex === pageRows(q).length - 1" @click="movePage(q, pageIndex, 1)">下移</a-button>
                  <a-button size="small" @click="removePage(q, pageIndex)">删除</a-button>
                </div>
                <a-textarea
                  class="brief-intake__page-purpose"
                  :value="page.purpose"
                  :maxlength="PAGE_PURPOSE_MAX"
                  :rows="2"
                  placeholder="这一页干什么（给模型的一句话，可空）"
                  @update:value="(value: unknown) => onPageField(q, pageIndex, 'purpose', value)"
                />
                <div class="brief-intake__section-pick">
                  <div class="brief-intake__q-hint">挂哪个栏目（栏目名来自后端栏目词表；换掉了以前的裸下拉）</div>
                  <div class="brief-intake__section-cards">
                    <button
                      v-for="choice in sectionChoices"
                      :key="choice.key"
                      type="button"
                      class="brief-intake__section-card"
                      :class="{ 'is-active': (page.sectionKey || '') === choice.key }"
                      @click="pickPageSection(q, pageIndex, choice.key)"
                    >
                      <span class="brief-intake__section-name">{{ choice.label }}</span>
                      <span class="brief-intake__section-desc">{{ choice.desc }}</span>
                    </button>
                  </div>
                  <a-checkbox
                    class="brief-intake__page-column"
                    :checked="Boolean(page.isColumn)"
                    :disabled="isColumnDisabled(page)"
                    @update:checked="(checked: unknown) => onPageColumn(q, pageIndex, checked)"
                  >
                    内容栏目（建站时建成 /p/{{ page.slug || 'slug' }} 栏目页，可挂文章；勾上后上面选的站务栏目不再生效）
                  </a-checkbox>
                  <p v-if="sectionsFailed" class="brief-intake__catalog-fail">
                    栏目词表没取到：卡片只剩「不属于任何栏目」那一张。
                    <a-button size="small" type="link" @click="loadSections">重新取栏目词表</a-button>
                  </p>
                </div>
                <div class="brief-intake__page-blocks">
                  <div class="brief-intake__q-hint">这一页要哪些区块（可空＝交给规划的 plan 步骤挑；候选来自区块目录）</div>
                  <div v-for="(pageBlock, pageBlockIndex) in page.blocks" :key="pageBlockIndex" class="brief-intake__block-row">
                    <span>{{ blockLabel(pageBlock) }}</span>
                    <a-button size="small" :disabled="pageBlockIndex === 0" @click="movePageBlock(q, pageIndex, pageBlockIndex, -1)">上移</a-button>
                    <a-button size="small" :disabled="pageBlockIndex === page.blocks.length - 1" @click="movePageBlock(q, pageIndex, pageBlockIndex, 1)">下移</a-button>
                    <a-button size="small" @click="removePageBlock(q, pageIndex, pageBlockIndex)">删除</a-button>
                  </div>
                  <a-space wrap class="brief-intake__action-row">
                    <a-select
                      :value="blockDraft[q.key + '|' + pageIndex] || undefined"
                      :options="blockOptions(page.blocks)"
                      :disabled="!blockCatalog.length"
                      placeholder="从区块目录挑一个"
                      style="width: 280px"
                      @update:value="(value: unknown) => (blockDraft[q.key + '|' + pageIndex] = String(value ?? ''))"
                    />
                    <a-button :disabled="!blockDraft[q.key + '|' + pageIndex]" @click="addPageBlock(q, pageIndex)">添加区块</a-button>
                  </a-space>
                </div>
                <div class="brief-intake__page-priority">
                  <span class="brief-intake__q-hint">优先级（再点一次已选中的档＝清回没排先后）：</span>
                  <a-button
                    v-for="code in PAGE_PRIORITY_CODES"
                    :key="code"
                    size="small"
                    :class="{ 'is-active': page.priority === code }"
                    @click="pickPagePriority(q, pageIndex, code)"
                  >
                    {{ code }}
                  </a-button>
                  <span v-if="!page.priority" class="brief-intake__muted">没排先后</span>
                </div>
              </div>
              <a-space wrap class="brief-intake__action-row">
                <a-button size="small" :disabled="pageRows(q).length >= PAGE_PLAN_MAX" @click="addPage(q)">添加一页</a-button>
                <a-button size="small" @click="addPresetPage(q, 'home')">加一页：首页（home）</a-button>
                <a-button size="small" @click="addPresetPage(q, 'contact')">加一页：联系页（contact）</a-button>
              </a-space>
              <ul v-if="pageHints(q).length" class="brief-intake__page-hints">
                <li v-for="hint in pageHints(q)" :key="hint">{{ hint }}</li>
              </ul>
              <p class="brief-intake__muted">上面的提示镜像自后端判据、只为少跑几趟；保存被拒时，它的中文原因会逐条原样列在页面底部。</p>
              <p v-if="blocksFailed" class="brief-intake__catalog-fail">
                区块目录没取到：每页的区块候选是空的。
                <a-button size="small" type="link" @click="loadBlocks">重新取区块目录</a-button>
              </p>
            </div>

            <!-- 首页区块顺序：上下移动代替拖拽，候选来自 /portal/blocks（未接线的空壳被后端标志挡在候选外） -->
            <div v-else-if="q.select === 'block-order'" class="brief-intake__layout">
              <div v-for="(layoutBlock, layoutIndex) in listOf(q.key)" :key="layoutIndex" class="brief-intake__block-row">
                <span>{{ blockLabel(layoutBlock) }}</span>
                <a-button size="small" :disabled="layoutIndex === 0" @click="moveLayoutBlock(q, layoutIndex, -1)">上移</a-button>
                <a-button size="small" :disabled="layoutIndex === listOf(q.key).length - 1" @click="moveLayoutBlock(q, layoutIndex, 1)">下移</a-button>
                <a-button size="small" @click="removeLayoutBlock(q, layoutIndex)">删除</a-button>
              </div>
              <a-space wrap class="brief-intake__action-row">
                <a-select
                  :value="blockDraft[q.key] || undefined"
                  :options="blockOptions(listOf(q.key))"
                  :disabled="!blockCatalog.length"
                  placeholder="从区块目录挑一个"
                  style="width: 280px"
                  @update:value="(value: unknown) => (blockDraft[q.key] = String(value ?? ''))"
                />
                <a-button :disabled="!blockDraft[q.key]" @click="addLayoutBlock(q)">添加区块</a-button>
              </a-space>
              <p class="brief-intake__muted">
                已排 {{ listOf(q.key).length }} 个；后端上限 {{ HOME_LAYOUT_MAX }} 个——超了保存会被逐条中文拒，这里不冒充那道闸。
              </p>
              <p v-if="blocksFailed" class="brief-intake__catalog-fail">
                区块目录没取到：候选是空的，不是没有区块可排。
                <a-button size="small" type="link" @click="loadBlocks">重新取区块目录</a-button>
              </p>
            </div>

            <div v-else-if="q.select === 'color'" class="brief-intake__color">
              <!-- 色块与十六进制格是同一份值的两种入口，不依赖组件库：
                   装在 node_modules 的 ant-design-vue 4.2.6 没有 ColorPicker，上一版这里写 `<a-color-picker>`
                   在浏览器里整块不渲（控制台只留一句 Failed to resolve component），而单测给这个标签打了桩所以全绿。 -->
              <input
                type="color"
                class="brief-intake__swatch"
                :value="swatchColor(q.key)"
                :disabled="colorAuto[q.key] === true"
                @input="(event: Event) => onPickColor(q.key, (event.target as HTMLInputElement).value)"
              />
              <a-input
                :value="colorAuto[q.key] === true ? '' : textOf(q.key)"
                :disabled="colorAuto[q.key] === true"
                placeholder="#RRGGBB"
                style="width: 130px"
                @update:value="(value: unknown) => onPickColor(q.key, value)"
              />
              <a-switch :checked="colorAuto[q.key] === true" @update:checked="(checked: unknown) => onToggleAuto(q.key, checked)" />
              <span class="brief-intake__q-hint">AI 决定</span>
            </div>

            <!-- 词表出现不认识的新形态时退化成输入框：宁可让人打字，也不猜语义。
                 placeholder 不抄 q.evidence——那句在题目下面已经念过一遍（`.brief-intake__q-hint`），
                 摆进输入格就是一句话两遍，而且词表里那几句曾以「表名（V133）：」开头，等于把 schema 念给录单的人。 -->
            <a-input
              v-else
              :value="textOf(q.key)"
              placeholder="按客户原话打这一行"
              @update:value="(value: unknown) => onPickText(q.key, value)"
            />

            </template>

            <!-- 「跳过」要说人话：没填的格子不许看着像填好了（后端摘要段同样会照实写这一格没给） -->
            <p v-if="isStepUnanswered(q)" class="brief-intake__skip" :class="{ 'brief-intake__skip--required': stepRequired(q) }">
              {{ skipText(q) }}
            </p>
          </div>
        </template>

        <!-- 参考站与补充说明各占一屏：题干与那句说明都取自词表里那一行——
             原来这两句「参考站（最多 3 个 URL，可空）」「补充说明（兜底的自由文本，可空）」是界面自己写的第二份说法 -->
        <div v-if="activeStaticCard === 'references' && currentStep" class="brief-intake__question brief-intake__static">
          <div class="brief-intake__q-label">
            {{ currentStep.label }}
            <span v-if="currentStep.required" class="brief-intake__req">必填</span>
            <span v-else class="brief-intake__opt">可跳过</span>
          </div>
          <div v-if="currentStep.evidence" class="brief-intake__q-hint">{{ currentStep.evidence }}</div>
          <div class="brief-intake__muted">这一页只把地址记在单上：摄取与喂给模型是后链路的事，这里不调用。</div>
          <div v-for="(_, index) in form.referenceRows" :key="index" class="brief-intake__ref-row">
            <a-input
              :value="form.referenceRows[index]"
              placeholder="https://example.com"
              style="flex: 1"
              @update:value="(value: unknown) => onReferenceInput(index, value)"
            />
            <a-button size="small" @click="removeReference(index)">删除</a-button>
          </div>
          <a-button
            size="small"
            :disabled="form.referenceRows.length >= REFERENCE_MAX"
            @click="addReference"
          >
            添加参考站
          </a-button>
          <p v-if="isStepUnanswered(currentStep)" class="brief-intake__skip">{{ skipText(currentStep) }}</p>
        </div>

        <div v-else-if="activeStaticCard === 'remarks' && currentStep" class="brief-intake__question brief-intake__static">
          <div class="brief-intake__q-label">
            {{ currentStep.label }}
            <span v-if="currentStep.required" class="brief-intake__req">必填</span>
            <span v-else class="brief-intake__opt">可跳过</span>
          </div>
          <div v-if="currentStep.evidence" class="brief-intake__q-hint">{{ currentStep.evidence }}</div>
          <a-textarea
            v-model:value="form.notes"
            :maxlength="NOTES_MAX"
            show-count
            :rows="3"
            placeholder="词表盖不住的那一句话才写在这里；能勾的别打字"
          />
          <div v-if="recipeOptions.length" class="brief-intake__advanced">
            <div class="brief-intake__q-label">
              行业配置（高级）
              <span class="brief-intake__opt">可空</span>
            </div>
            <div class="brief-intake__muted">
              留空时生成网站会按客户行业自动匹配一套已发布配方；只有明确要指定时才在这里选。
            </div>
            <a-select
              v-model:value="form.recipeKey"
              allow-clear
              show-search
              style="width: 100%; max-width: 420px"
              placeholder="留空：按行业自动匹配"
              :options="recipeOptions"
              option-filter-prop="label"
            />
          </div>
          <p v-if="isStepUnanswered(currentStep)" class="brief-intake__skip">{{ skipText(currentStep) }}</p>
        </div>

        <!-- 最后一屏「还空哪几题」：点名只列词表里的题干，每一行给一条回到那一题的路（回改不用重录别的格子） -->
        <div v-if="atReview" class="brief-intake__review">
          <div class="brief-intake__review-head">
            共 {{ stepQuestions.length }} 题：已答 {{ answeredStepCount }} 题，还空 {{ unansweredSteps.length }} 题
          </div>
          <p v-if="!unansweredSteps.length" class="brief-intake__muted">一题都没空着。保存就在页脚，交的是这一整张表单。</p>
          <ul v-else class="brief-intake__review-list">
            <li v-for="step in unansweredSteps" :key="step.key" class="brief-intake__review-row">
              <span class="brief-intake__review-label">{{ step.label }}</span>
              <span v-if="step.required" class="brief-intake__req">必填</span>
              <span v-else class="brief-intake__opt">可跳过</span>
              <a-button size="small" @click="goToQuestion(step.key)">回到这一题</a-button>
            </li>
          </ul>
          <p class="brief-intake__muted">
            空着的格子分两种：打星必填的会被后端拒；可跳过的不挡保存——摘要里照实写这一格没给，
            模型因此分得清「客户没偏好」与「我们没问」。
          </p>
        </div>
      </div>

      <!-- AI 摘录（2026-11-21 定稿）：从常驻绿框改成一颗按钮，点开弹窗分段读；
           原文仍是后端渲染的那一份，前端只做拆行排版，一字不拼不改 -->
      <div class="brief-intake__digest-row">
        <a-button class="brief-intake__digest-btn" @click="digestOpen = true">
          AI 将理解的这段话
          <span v-if="summaryStale" class="brief-intake__stale-inline">（还没刷新）</span>
          <span v-else-if="summaryPending" class="brief-intake__muted">（刷新中…）</span>
        </a-button>
      </div>
      <!-- 自绘弹窗（不用 a-modal 的传送门）：遮罩 + 居中卡片，v-show 原地挂载——
           原文始终在组件树里（「preview 失败不清屏」的纪律锚着它），关闭只是不显示 -->
      <div v-show="digestOpen" class="brief-intake__digest-mask" @click.self="digestOpen = false">
        <div class="brief-intake__digest-modal" role="dialog" aria-modal="true" aria-label="AI 将理解的这段话">
          <div class="brief-intake__digest-head">
            <span class="brief-intake__digest-title">AI 将理解的这段话</span>
            <a-button size="small" @click="digestOpen = false">关闭</a-button>
          </div>
          <!-- summary-text 类是纪律锚点（「原文只来自 summary-preview」的测试按它取全文），容器里只有原文；
               「还没刷新」状态与说明文字都在容器外 -->
          <div class="brief-intake__digest brief-intake__summary-text">
            <template v-if="summary">
              <p
                v-for="(line, index) in summaryLines"
                :key="index"
                class="brief-intake__digest-line"
                :class="{ 'is-head': line.startsWith('【') }"
              >{{ line }}</p>
            </template>
            <p v-else class="brief-intake__muted">还没有这段话：录几题后，这段由后端渲染的话会自动刷新。</p>
          </div>
          <div v-if="summaryStale" class="brief-intake__stale">这段话还没刷新</div>
          <div v-else-if="summaryPending" class="brief-intake__muted">刷新中…</div>
          <div class="brief-intake__side-note">
            这段话由后端按词表渲染（summary-preview 端点），前端一字不拼；保存后以后端落库的那份为准。
          </div>
        </div>
      </div>
      </UiCard>
    </div>

    <!-- 底部固定操作条（玻璃工具栏）：全屏只有一个蓝色实心主按钮（保存）；
         保存错误就近摆在按钮旁边，原话一字不改 -->
    <div class="brief-intake__footer">
      <div class="brief-intake__footer-inner">
        <div class="brief-intake__footer-meta">
          <p v-if="saveError" class="brief-intake__save-error">{{ saveError }}</p>
          <span class="brief-intake__muted">保存只写需求单本身；这一页不提供出方案/预览，那是生成链路接通后的事。</span>
        </div>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="save">保存</a-button>
      </div>
    </div>

    <!-- 参考素材抽屉：只把已经填好的参考站与补充说明集中列一眼；编辑仍回到对应那一题，保存照旧交整张表单 -->
    <UiDrawer v-model:open="materialOpen" title="参考素材" subtitle="这一单已经记下的参考站与补充说明" :width="420">
      <div class="brief-intake__material">
        <section class="brief-intake__material-section">
          <h4 class="brief-intake__material-title">参考站</h4>
          <ul v-if="cleanReferenceUrls().length" class="brief-intake__material-list">
            <li v-for="(url, index) in cleanReferenceUrls()" :key="index">{{ url }}</li>
          </ul>
          <UiEmpty
            v-else
            size="sm"
            title="还没有填参考站"
            description="翻到「参考站」那一题逐条填网址，最多三个。"
          />
        </section>
        <section class="brief-intake__material-section">
          <h4 class="brief-intake__material-title">补充说明</h4>
          <p v-if="form.notes.trim()" class="brief-intake__material-note">{{ form.notes }}</p>
          <UiEmpty
            v-else
            size="sm"
            title="客户未提供"
            description="翻到「补充说明」那一题写一句客户原话。"
          />
        </section>
        <p class="brief-intake__material-hint">
          参考素材只在对应的题目里编辑；这一格只把已经填好的内容集中列出来，保存仍交整张表单。
        </p>
      </div>
    </UiDrawer>
  </div>
</template>

<style scoped>
/* 整页：单列 ≤720px 居中主卡，全部只引用 --ui-* 令牌（不透明纯白卡；玻璃只给底栏/弹层/玻璃按钮） */
.brief-intake {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}
.brief-intake__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: var(--ui-gap);
}
.brief-intake__head-context,
.brief-intake__head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.brief-intake__muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}
/* 空态/加载态的纯白卡片：不透明、不模糊（玻璃只给浮层与工具栏） */
.brief-intake__empty-card {
  margin-bottom: var(--ui-gap);
}
/* 完成度 + 进度条卡：顶部一行完成度、一格一题的进度、上一题/下一题都在这一张纯白卡里 */
.brief-intake__progress {
  margin-bottom: var(--ui-gap);
}
.brief-intake__progress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.brief-intake__progress-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.brief-intake__progress-label {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.brief-intake__progress-count {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.brief-intake__progress-rest {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}
.brief-intake__progress-required {
  padding: 1px 8px;
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
}
.brief-intake__progress-bar {
  height: 6px;
  margin-top: 10px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
}
.brief-intake__progress-bar i {
  display: block;
  height: 100%;
  background: var(--ui-accent);
  border-radius: inherit;
  transition: width 0.4s var(--ui-ease-spring);
}
/* 玻璃工具控件：只用于工具栏/浮层触发器，不用于内容卡片 */
.brief-intake__glass {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);
}
.brief-intake__glass:hover {
  background: var(--ui-control-bg);
}
.brief-intake__glass:active {
  transform: scale(0.97);
}
.brief-intake__glass:focus-visible {
  outline: 3px solid var(--ui-accent);
  outline-offset: 2px;
}
/* 基本信息卡：纯白卡片 + 纯白字段砖，标签在上、控件各自有名字 */
.brief-intake__profile-card {
  margin-bottom: var(--ui-gap);
}
.brief-intake__card-head {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.brief-intake__card-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
}
.brief-intake__card-sub {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}
.brief-intake__profile {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px var(--ui-gap);
}
.brief-intake__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 10px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}
.brief-intake__field-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.brief-intake__profile-label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}
.brief-intake__bound-site {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}
/* 档位选择器吃满自己的列宽：文案再长也只在控件内省略，不再越过字段砖右边框 */
.brief-intake__demo-mode {
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.brief-intake__alert {
  margin: 0 0 10px;
}
/* 前置条件与上下文说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  padding-left: 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  border-left: 2px solid var(--ui-hairline);
}
/* 题目进度条：一格一题、点格子即翻题，所以它同时是「回改」的入口——不必从第一题再走一遍 */
.brief-intake__rail {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 6px;
  margin-top: 12px;
}
.brief-intake__stale-inline {
  color: var(--ui-orange-text);
  font-weight: 400;
}
.brief-intake__rail-chip {
  /* 用户拍板：一行几个、等宽格子，超长的字省略号隐藏（悬浮有 :title 看全名），不再换行占两行。
     状态标记必须留在省略号之外：flex 布局给文字可收缩区、给标记固定宽度。 */
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  max-width: 100%;
  height: 30px;
  padding: 0 10px;
  color: var(--ui-label);
  background: var(--ui-surface);
  border-color: var(--ui-hairline);
  border-radius: var(--ui-radius-btn);
  text-align: left;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease;
}
.brief-intake__rail-chip:hover {
  background: var(--ui-control-bg-hover);
  border-color: var(--ui-separator);
}
.brief-intake__rail-chip-text {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 28px;
}
.brief-intake__rail-chip.is-blank {
  /* 没答的做颜色标记：橙字描边，和已答的白格一眼分开 */
  border-color: var(--ui-orange-text);
  background: var(--ui-surface-subtle);
  color: var(--ui-orange-text);
}
.brief-intake__rail-chip.is-blank .brief-intake__rail-mark {
  color: var(--ui-orange-text);
}
/* 当前题：用柔蓝底 + 主色字压住 is-blank，避免「蓝底深字」；全屏唯一的蓝色实心主按钮留给底栏的保存 */
.brief-intake__rail-chip.is-current {
  border-color: var(--ui-accent);
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
  font-weight: 600;
}
.brief-intake__rail-chip.is-current .brief-intake__rail-mark {
  color: var(--ui-accent-text);
}
.brief-intake__rail-mark {
  flex: 0 0 auto;
  margin-left: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  white-space: nowrap;
}
.brief-intake__rail-review {
  width: 100%;
  height: 30px;
  padding: 0 10px;
  color: var(--ui-label);
  background: var(--ui-surface);
  border-color: var(--ui-hairline);
  border-radius: var(--ui-radius-btn);
  font-weight: 600;
}
.brief-intake__rail-review.is-current {
  border-color: var(--ui-accent);
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
}
/* AI 摘录：按钮 + 自绘弹窗（2026-11-21 定稿）；弹窗是浮层，允许玻璃，文字仍只来自 summary-preview */
.brief-intake__digest-row {
  margin-top: var(--ui-gap);
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}
.brief-intake__digest-btn {
  border-style: dashed;
}
.brief-intake__digest-mask {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--ui-backdrop);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}
.brief-intake__digest-modal {
  display: flex;
  flex-direction: column;
  width: 680px;
  max-width: 100%;
  max-height: 80vh;
  padding: 20px 22px;
  color: var(--ui-label);
  background: var(--ui-glass-sheet-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-sheet);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
}
.brief-intake__digest-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.brief-intake__digest-title {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
}
.brief-intake__digest {
  overflow-y: auto;
  padding-right: 4px;
}
.brief-intake__digest-line {
  margin: 0 0 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}
.brief-intake__digest-line.is-head {
  margin: 14px 0 6px;
  color: var(--ui-label);
  font-weight: 600;
}
/* 分步那一行的进度与翻页：题数从上面那一份走查序列里数，界面无一处写死 */
.brief-intake__stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
}
.brief-intake__step-hint {
  flex: 1;
  min-width: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}
.brief-intake__stepper-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
/* 嵌入向导时的状态条：一张纯白卡，左状态右入口（2026-11-21 重设计，不再三件套挤一行） */
.brief-intake__head--embedded {
  padding: 10px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}
.brief-intake__status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
/* 分组页眉：词表 `groups` 里那一整句就是这一屏的小标题（界面不编一段名） */
.brief-intake__section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 4px;
  font-weight: var(--ui-font-section-title-weight);
  font-size: var(--ui-font-section-title);
  line-height: 1.35;
  color: var(--ui-label);
  scroll-margin-top: 64px;
}
/* 段名前的品牌竖条：分组页眉不再是一条孤零零的下划线 */
.brief-intake__section-head::before {
  content: '';
  width: 3px;
  height: 16px;
  border-radius: var(--ui-radius-sm);
  background: var(--ui-accent);
}
/* 最后一屏「还空哪几题」：点名只列词表题干，每一行给一条回到那一题的路 */
.brief-intake__review {
  padding: 14px;
  margin-top: 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  animation: briefIntakeFadeIn var(--ui-dur-fast) ease both;
}
.brief-intake__review-head {
  margin-bottom: 8px;
  font-weight: 600;
  color: var(--ui-label);
}
.brief-intake__review-list {
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
}
.brief-intake__review-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: var(--ui-row-height);
  padding: 4px 2px;
  border-top: 1px solid var(--ui-hairline);
}
.brief-intake__review-row:first-child {
  border-top: 0;
}
.brief-intake__review-label {
  font-weight: 600;
  color: var(--ui-label);
}
.brief-intake__review-row :deep(.ant-btn) {
  margin-left: auto;
}
.brief-intake__body {
  display: flex;
  gap: 24px;
  align-items: flex-start;
}
.brief-intake__form {
  flex: 1;
  min-width: 0;
}
.brief-intake__question {
  padding: 16px;
  margin-top: 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: 10px;
}
/* 一屏多题：组内每题仍是一块自己的格子，题与题之间用虚线分开 */
.brief-intake__merged {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.brief-intake__merged-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
/* antd 的 .ant-checkbox-group 自带 align-self:center（类名前缀撞车），
   在纵向 flex 里会缩成内容宽并水平居中；显式拉满，选项才会从左边起排。 */
.brief-intake__merged-field :deep(.ant-checkbox-group),
.brief-intake__merged-field :deep(.ant-radio-group) {
  align-self: stretch;
  width: 100%;
}
.brief-intake__merged-field + .brief-intake__merged-field {
  padding-top: 16px;
  border-top: 1px dashed var(--ui-hairline);
}
.brief-intake__q-label {
  font-weight: 600;
  margin-bottom: 8px;
}
.brief-intake__req {
  margin-left: 8px;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
}
.brief-intake__opt {
  margin-left: 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.brief-intake__q-hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  margin-bottom: 8px;
}
/* 选项一律竖排：横排时五六个长标签会挤成一条、换行后读不出「有哪几项」。
   width:100% + 每个 wrapper 占满一行是兜底：短标签也不会两两并排。 */
.brief-intake__options {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
}
.brief-intake__options :deep(.ant-checkbox-wrapper),
.brief-intake__options :deep(.ant-radio-wrapper) {
  display: flex;
  align-items: flex-start;
  width: 100%;
}
/* 「客户未提供」：可跳过题的显式空态；必填还空着的那一句用红色，两样都不许看着像填好了 */
.brief-intake__skip {
  margin: 8px 0 0;
  font-size: var(--ui-font-caption);
  color: var(--ui-orange-text);
}
.brief-intake__skip--required {
  color: var(--ui-danger-text);
}
.brief-intake__pages {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.brief-intake__page-row {
  padding: 12px;
  border: 1px solid var(--ui-hairline);
  border-radius: 6px;
  background: var(--ui-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.brief-intake__page-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.brief-intake__page-no {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}
.brief-intake__page-key,
.brief-intake__page-slug {
  width: 160px;
}
.brief-intake__page-title {
  flex: 1;
  min-width: 200px;
}
.brief-intake__section-cards {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
/* 栏目卡片：带说明的单选（客户/超管点名旧的裸下拉太丑）；名字一份都不抄，全来自后端栏目词表 */
.brief-intake__section-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 140px;
  padding: 8px 10px;
  text-align: left;
  background: var(--ui-surface);
  border: 1px solid #d1d5db;
  border-radius: 6px;
  cursor: pointer;
}
.brief-intake__section-card.is-active {
  border-color: var(--ui-accent);
  box-shadow: 0 0 0 2px rgba(22, 119, 255, 0.12);
}
.brief-intake__section-name {
  font-weight: 600;
  font-size: var(--ui-font-body);
}
.brief-intake__section-desc {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.brief-intake__block-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
/* 选择行与它下面的说明段之间必须留出间距：
   antd 的 a-space 在 wrap 时把 margin-bottom:-8px 写进内联样式，
   类规则压不住内联值，所以这里必须 !important；否则下一段提示会被 32px 高的选择框压掉上半截
   （2026-12-13 现场：『已排 0 个』被选择器白底盖住）。 */
.brief-intake__action-row {
  margin-bottom: 8px !important;
}
.brief-intake__page-priority .is-active {
  border-color: var(--ui-accent);
  color: var(--ui-accent);
}
.brief-intake__page-hints {
  margin: 0;
  padding-left: 18px;
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
}
.brief-intake__catalog-fail {
  margin: 4px 0 0;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
}
.brief-intake__color {
  display: flex;
  align-items: center;
  gap: 8px;
}
.brief-intake__swatch {
  width: 36px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--ui-hairline);
  border-radius: 6px;
  background: var(--ui-surface);
  cursor: pointer;
}
.brief-intake__swatch:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.brief-intake__color .brief-intake__q-hint {
  margin-bottom: 0;
}
.brief-intake__ref-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
.brief-intake__stale {
  color: var(--ui-orange-text);
  font-size: var(--ui-font-body);
}
.brief-intake__side-note {
  margin-top: 12px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.brief-intake__footer {
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.brief-intake__save-error {
  margin-top: 8px;
  color: var(--ui-danger-text);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
