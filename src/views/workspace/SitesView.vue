<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import { PlusOutlined } from '@ant-design/icons-vue'
import { siteApi, tenantApi } from '../../api'
import { portalSiteTranslationApi } from '../../api/portalTranslations'
import { PROFILE_QUESTION_KEYS, findProfileQuestion, siteStatusText, vocabularyApi } from '@/api/siteBriefs'
import type { BriefVocabularyQuestion, SiteBriefVocabulary } from '@/api/siteBriefs'
import { useAuthStore } from '../../stores/auth'
import { useSiteStore } from '@/stores/site'
import { localePlanLabel } from '@/utils/portalSites'
import { canonicalLocalePrefix } from '../../portal/localePath'
import { createSubmitGuard } from '../../utils/submitGuard'
import { formatDateTime } from '@/utils/format'
import type { Site } from '../../types'
import type { Tenant } from '../../types/workspace'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiEmpty } from '../../components/ui'
import ExplainHint from '../../components/ExplainHint.vue'
import SiteDomainWizard from '../../components/SiteDomainWizard.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const loading = ref(false)
/** 站点清单没读到时写在这一格：空表不能冒充「一个站点都没有」 */
const sitesError = ref<string | null>(null)
const modalVisible = ref(false)
const editingId = ref<number | null>(null)

interface SelectOption {
  value: string
  label: string
}

interface CascaderOption extends SelectOption {
  children?: SelectOption[]
}

/**
 * 行业/市场/用户/商业模式这四份下拉的词表唯一真相在后端（Spec §5 回写补充第 1 条）：
 * 这里只按题目 key 找题、把 code→label 透传给控件，取不到就明说「词表没取到」，
 * 绝不退回任何写死的清单（I-1）。
 */
const profileVocabulary = ref<SiteBriefVocabulary | null>(null)
const profileFailed = ref(false)
const profileLoading = ref(true)

async function loadProfileVocabulary() {
  profileFailed.value = false
  try {
    profileVocabulary.value = await vocabularyApi.portalVocabulary()
  } catch (error) {
    profileVocabulary.value = null
    profileFailed.value = true
  } finally {
    profileLoading.value = false
  }
}

function profileOptions(key: string): SelectOption[] {
  const question = findProfileQuestion(profileVocabulary.value, key)
  return (question?.options ?? []).map(option => ({ value: option.code, label: option.label }))
}

function profileQuestion(key: string): BriefVocabularyQuestion | null {
  return findProfileQuestion(profileVocabulary.value, key)
}

/** 词表没取到 / 词表里没这一题：下拉里说的都是这句真话，不给空列表装样子 */
function profileHint(key: string): string {
  if (profileLoading.value) return '词表加载中…'
  if (profileFailed.value) return '词表没取到，刷新重试'
  if (!profileQuestion(key)) return '词表里没这道题，刷新重试'
  return '没有可选项'
}

const industryOptions = computed<CascaderOption[]>(() => {
  const question = profileQuestion(PROFILE_QUESTION_KEYS.industry)
  return (question?.options ?? []).map(option => ({
    value: option.code,
    label: option.label,
    children: (option.children ?? []).map(child => ({ value: child.code, label: child.label }))
  }))
})

const regionOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.targetRegions))
const audienceOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.targetAudience))
const businessModelOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.businessModel))

// 语言清单同样只认后端那一份词表（见 PROFILE_QUESTION_KEYS.languages 上的注释）：
// 以前这里和 CompanyInfoView 各抄了一份逐字相同的十语清单，第三处抄本就是第三个真相。
const localeOptions = computed<SelectOption[]>(() => profileOptions(PROFILE_QUESTION_KEYS.languages))

interface SiteForm extends Omit<Site, 'enabledLocales' | 'competitorDomains' | 'seedKeywords' | 'excludedKeywords' | 'industry' | 'subIndustry' | 'targetRegions' | 'targetAudience' | 'businessModel' | 'searchLocales'> {
  industryPath: string[]
  targetRegionsList: string[]
  targetAudienceList: string[]
  businessModelList: string[]
  searchLocalesList: string[]
  enabledLocalesList: string[]
  competitorDomainsList: string[]
  seedKeywordsList: string[]
  excludedKeywordsList: string[]
}

const defaultForm = (): SiteForm => ({
  code: '',
  name: '',
  domain: '',
  description: '',
  brandName: '',
  // 新建时由「归属租户」下拉填；编辑时被库里的归属覆盖，保存分支不会把它带回 payload
  tenantId: undefined,
  industryPath: [],
  targetRegionsList: [],
  targetAudienceList: [],
  businessModelList: [],
  coreProducts: '',
  competitorDomainsList: [''],
  seedKeywordsList: [''],
  excludedKeywordsList: [''],
  searchLocalesList: ['en'],
  siteType: 'content_site',
  defaultLocale: 'zh-CN',
  enabledLocalesList: ['zh-CN'],
  // M-P40 拍板②：新建的站先落候选，不落成已上线。后端 create 现在认这一条（不带状态也是候选，
  // 显式写非候选态直接拒），所以这里给的必须是 candidate，否则点保存只会撞回一句报错
  status: 'candidate'
})

const siteStore = useSiteStore()
const form = reactive<SiteForm>(defaultForm())

/** 站点表单逐栏校验：空栏在字段下出红字，不再只弹一条 toast */
const siteFormRef = ref()
const siteFormRules: Record<string, any[]> = {
  code: [
    { required: true, whitespace: true, message: '请填写站点编码' },
    { pattern: /^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/, message: '编码只能用小写字母、数字和连字符，2~50 位，首尾不能是连字符' },
  ],
  name: [
    { required: true, whitespace: true, message: '请填写站点名称' },
    { max: 100, message: '站点名称最多 100 个字符' },
  ],
  domain: [{ max: 200, message: '域名最多 200 个字符' }],
  enabledLocalesList: [
    {
      validator: (_rule: unknown, value: string[]) => {
        if (!value || value.length === 0) return Promise.reject('启用语言至少选一个')
        if (form.defaultLocale && !value.includes(form.defaultLocale)) {
          return Promise.reject('启用语言里要包含默认语言')
        }
        return Promise.resolve()
      },
    },
  ],
}
const sites = ref<Site[]>([])
/** 归档是写入（SPEC-UI-9 B3）：在途期间第二次点击直接丢弃 */
const archiveGuard = createSubmitGuard()

/**
 * 归档范围（Spec-C §7「站点管理」那行：`candidate`/`archived` 要显式标出，归档的不许静默混在默认列表里）。
 * hide = 默认：正式站与候选站照常列，客户没选中的旧候选收起来（不删、随时可看）；
 * only = 只看归档的那几站；all = 一起列。
 */
const archiveScope = ref<'hide' | 'only' | 'all'>('hide')
const archiveScopeOptions = [
  { value: 'hide', label: '不列归档候选（默认）' },
  { value: 'only', label: '只看归档候选' },
  { value: 'all', label: '归档的也一起列' }
]

/** 「从需求单进入」：详情页带 `?briefId=12` 过来时只列这一单名下的站（含归档的），清了回到全量 */
const briefFilter = ref<number | null>(null)

/** 条件筛选：关键词（名称/编码/域名/客户）、归属客户、站点状态、行业；均为前端即时过滤 */
const keyword = ref('')
const filterTenantId = ref<number | undefined>(undefined)
const filterStatus = ref<string | undefined>(undefined)
const filterIndustry = ref<string | undefined>(undefined)
const statusFilterOptions = [
  { value: 'enabled', label: '正式站' },
  { value: 'candidate', label: '候选站' },
  { value: 'disabled', label: '已停用' }
]
const industryFilterOptions = computed(() =>
  industryOptions.value.map(option => ({ value: option.value, label: option.label }))
)
const hasSiteFilters = computed(() =>
  !!keyword.value.trim() || filterTenantId.value !== undefined || !!filterStatus.value || !!filterIndustry.value
)
const resetSiteFilters = () => {
  keyword.value = ''
  filterTenantId.value = undefined
  filterStatus.value = undefined
  filterIndustry.value = undefined
  archiveScope.value = 'hide'
}

function queryBriefFilter(): number | null {
  const query = (route.query ?? {}) as Record<string, unknown>
  const parsed = Number(query.briefId)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/** 这一站是不是 V115 之后由需求单建出来的（`build_brief_id` 还没上线时全部为 false） */
function fromBrief(site: Site): boolean {
  return typeof site.buildBriefId === 'number' && site.buildBriefId > 0
}

const visibleSites = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return sites.value.filter(site => {
    // 归档范围与需求单来路筛
    if (briefFilter.value !== null) {
      if (site.buildBriefId !== briefFilter.value) return false
    } else if (archiveScope.value === 'only') {
      if (site.status !== 'archived') return false
    } else if (archiveScope.value === 'hide') {
      if (site.status === 'archived') return false
    }
    if (kw) {
      const haystack = [site.name, site.code, site.domain, site.brandName, tenantLabel(site)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(kw)) return false
    }
    if (filterTenantId.value !== undefined && site.tenantId !== filterTenantId.value) return false
    if (filterStatus.value) {
      // 后端历史数据里正式站有 enabled / active 两种码，筛选按同一档处理
      const matched = filterStatus.value === 'enabled'
        ? site.status === 'enabled' || site.status === 'active'
        : site.status === filterStatus.value
      if (!matched) return false
    }
    if (filterIndustry.value && site.industry !== filterIndustry.value) return false
    return true
  })
})

/** 默认视图里被收起来的归档站有多少：不说数量的「不列归档」等于把东西藏了 */
const archivedHiddenCount = computed(() =>
  sites.value.filter(site => site.status === 'archived').length
)

/** 那条口径原话收进 ExplainHint（SPEC 批3）：文字随组件常挂文档，一个字不丢 */
const archivedHiddenNotice = computed(() =>
  `有 ${archivedHiddenCount.value} 个归档候选没列在下面的表里（客户没选中、留着备查的旧方案）：`
    + '要看它们把上面那个筛选切到「只看归档候选」或「归档的也一起列」。'
)

const briefFilterCount = computed(() =>
  briefFilter.value === null ? 0 : sites.value.filter(site => site.buildBriefId === briefFilter.value).length
)

/** 空态按「为什么是空」来说：筛完没有不等于一站都没有——这是这一族页面反复犯过的错 */
const emptyText = computed(() => {
  if (!sites.value.length) return '一个站点都没有：可以「新建站点」，也可以从「新建站点」向导录一份前采需求单让流水线建候选站'
  if (briefFilter.value !== null) return `需求单 #${briefFilter.value} 名下没有站点（这一列还没回填时也会是这样）`
  if (archiveScope.value === 'only') return '现在没有归档候选：还没有客户否掉过方案'
  if (hasSiteFilters.value) return '当前筛选条件下没有站点：清空关键词 / 归属客户 / 状态 / 行业，或调整「归档候选」范围再看'
  return '当前筛选下没有站点：把上面的「归档候选」切回默认再看'
})

/** 页头一句状态摘要：站点总数 / 正式站 / 候选站，不读列表也知道这一屏是什么状态 */
const pageSummary = computed(() => {
  if (loading.value) return '正在读取站点清单…'
  if (sitesError.value) return '站点清单没读上来，可点工具栏「刷新站点」重试'
  if (!sites.value.length) return '平台还没有站点：可以「新建站点」建一座，或从「新建站点」向导录一份前采需求单'
  const enabledCount = sites.value.filter(site => site.status === 'enabled' || site.status === 'active').length
  const candidateCount = sites.value.filter(site => site.status === 'candidate').length
  return `共 ${sites.value.length} 个站点 · 正式站 ${enabledCount} · 候选站 ${candidateCount}`
})

/** 列表卡头那句说明：当前列了几个，以及默认视图收起了多少归档候选 */
const listSummary = computed(() => {
  if (loading.value) return '正在读取站点清单…'
  if (sitesError.value) return '这一发没读到站点，下面不是「一个站点都没有」。'
  const parts = [`当前列出 ${visibleSites.value.length} 个站点`]
  if (archivedHiddenCount.value) parts.push(`另有 ${archivedHiddenCount.value} 个归档候选未列出`)
  return parts.join(' · ')
})

/** —— 站点概览抽屉：点击行打开，站点详情 / 访问链接 / 归档等操作都收进抽屉 —— */
const rowDrawerOpen = ref(false)
const selectedSiteId = ref<number | null>(null)
const selectedSite = computed<Site | null>(() =>
  selectedSiteId.value === null ? null : sites.value.find(site => site.id === selectedSiteId.value) ?? null
)

const selectedSiteHref = computed(() => {
  const domain = (selectedSite.value?.domain || '').trim()
  if (!domain) return ''
  return /^https?:\/\//i.test(domain) ? domain : `https://${domain}`
})

function openSiteDrawer(record: Site) {
  if (!record?.id) return
  selectedSiteId.value = record.id
  rowDrawerOpen.value = true
}

/** 整行点击打开概览抽屉；行内按钮 / 链接 / 输入自己处理点击，不重复触发 */
function onTableRow(record: Site) {
  return {
    class: 'sites-row',
    onClick: (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, input, textarea, select, .ant-popover, .ant-tooltip')) return
      openSiteDrawer(record)
    }
  }
}

/** 抽屉里把状态那一句说清楚：与列表状态列同一口径，不另编结论 */
function statusNote(record: Site): string {
  if (record.status === 'candidate' && fromBrief(record)) return '等客户选中，选中才转正'
  if (record.status === 'candidate') return '手建的站，点这一行的「启用」才对外'
  if (record.status === 'archived') return '旧方案，留着备查'
  if (record.promotedAt) return `转正于 ${formatDateTime(record.promotedAt)}`
  return ''
}

function drawerContentState(record: Site): string {
  if (record.status === 'enabled' || record.status === 'active') {
    return '这一站已对外：访客读得到它的页面与栏目内容；要改配置可在下面点「编辑」。'
  }
  if (record.status === 'candidate') {
    return fromBrief(record)
      ? '这一站是需求单建出来的候选站：现在还读不到，等客户在候选对比里选中它才转正。'
      : '这一站是手建的候选站：现在还读不到，点下面「启用」就上线。'
  }
  if (record.status === 'archived') {
    return '这一站已归档：客户后台不再列出它，一行都没有删；只超级管理员可查。'
  }
  return '这一站当前是停用状态：访客读不到它；没有交付时刻的占位站可以归档，带转正时刻的交付站只能走禁用。'
}

function drawerDomain() {
  const site = selectedSite.value
  if (site) openDomainWizard(site)
}

function drawerEdit() {
  const site = selectedSite.value
  if (!site) return
  rowDrawerOpen.value = false
  resetForm(site)
  modalVisible.value = true
}

function drawerEnable() {
  const site = selectedSite.value
  if (site) void enableSite(site)
}

function drawerArchive() {
  const site = selectedSite.value
  if (site) void archiveSite(site)
}

function drawerRestore() {
  const site = selectedSite.value
  if (site) void restoreArchivedPlaceholder(site)
}

function drawerTranslate() {
  const site = selectedSite.value
  if (site) void translateMissing(site)
}

function drawerBrief() {
  const site = selectedSite.value
  if (site) openBrief(site)
}

/**
 * 状态色片（SPEC 批3：状态 tag 色对齐 tokens）：语义与 api/siteBriefs 的 SITE_STATUS_COLORS
 * 同一张表（正式=绿、候选=紫、归档=灰、停用=橙），色值改走 admin-tokens，本页不再吃 antd preset。
 */
const SITE_STATUS_CHIP: Record<string, string> = {
  enabled: 'is-success',
  active: 'is-success',
  candidate: 'is-ai',
  archived: 'is-off',
  disabled: 'is-wait'
}

function statusChipClass(status: string | null | undefined): string {
  return SITE_STATUS_CHIP[status || ''] || 'is-off'
}

function openBrief(site: Site) {
  if (!fromBrief(site)) return
  router.push({ name: 'workspace-portal-brief-detail', params: { id: String(site.buildBriefId) } })
}

function clearBriefFilter() {
  briefFilter.value = null
}

function onArchiveScopeChange(value: unknown) {
  const next = value === null || value === undefined ? 'hide' : String(value)
  archiveScope.value = next === 'only' || next === 'all' ? next : 'hide'
}

/** 需求单号那一格的话：没有来源就说没有，不猜它是「手工建的」还是「老早建的」 */
function sourceText(site: Site): string {
  if (!fromBrief(site)) return '没有需求单来源'
  return site.candidateNo == null
    ? `需求单 #${site.buildBriefId}（没记第几套）`
    : `需求单 #${site.buildBriefId} · 第 ${site.candidateNo} 套`
}

/** 编辑弹窗里那一格：候选/归档时换成文本，不给一个会把状态写歪的下拉 */
const statusLockedInForm = computed(() => form.status === 'candidate' || form.status === 'archived')

/**
 * 行上那颗「启用」该不该摆（M-P40 拍板②的配套把手）。
 *
 * <p>只给<em>没有需求单来源</em>的候选站：那种站是超管在这张表格里手建的，
 * 后端现在把它落成候选，不点这一发就永远出不去。有需求单来源的那一套归流水线管——
 * 客户在候选对比里选中它才转正（写手在交付链那一头，会一起回填转正时刻与正式站名），
 * 在这里摆同一颗按钮等于替客户点头。</p>
 */
function canEnable(record: Site): boolean {
  return record.status === 'candidate' && !fromBrief(record)
}

async function enableSite(record: Site) {
  if (!record.id) return
  try {
    // 只带状态这一格：后端 update 认的是「这一发动了什么」，把整份列表行发回去只会多写一遍同样的值
    await siteApi.update(record.id, { status: 'enabled' })
    message.success(`「${record.name || record.code}」已上线，访客现在读得到这一站了`)
    await load()
    await siteStore.loadSites()
  } catch (e) {
    message.error((e as Error)?.message || '启用失败')
  }
}

/**
 * 行上那颗「归档」该不该摆（M-P58，2026-10-21 流程评审拍板③：不自动动默认站，界面上给超管口）。
 *
 * 只给「已停用、且没有交付时刻」的行：开通租户时建的那座空壳占位站正是这一形——
 * 交付后它留在租户后台里碍事。带 promotedAt 的是客户点头交付的正式站，后端同样一刀
 * （SITE_PROMOTED_CANNOT_ARCHIVE）：归档只超管可见，点一下等于把在线的站从门面上藏掉。
 */
function canArchive(record: Site): boolean {
  return record.status === 'disabled' && !record.promotedAt
}

/** 归档错了要能收回来：这一支只认「归档、且不是交付站、也不是候选产物」的行（候选归交付链两步走） */
function canRestoreArchivedPlaceholder(record: Site): boolean {
  return record.status === 'archived' && !record.promotedAt && !fromBrief(record)
}

async function archiveSite(record: Site) {
  const siteId = record.id
  if (!siteId) return
  // 归档是不可逆写入（SPEC-UI-9 B3）：连点两次会发两次 status=archived
  await archiveGuard.run(async () => {
    try {
      await siteApi.update(siteId, { status: 'archived' })
      message.success(`「${record.name || record.code}」已归档：客户后台不再列出它，一行都没有删`)
      await load()
      await siteStore.loadSites()
    } catch (e) {
      message.error((e as Error)?.message || '归档失败')
    }
  })
}

const translatingSiteId = ref<number | null>(null)

/** 双语站才摆这颗按钮：单语站的「缺失页」不存在 */
function canTranslateMissing(record: Site): boolean {
  const enabled = (record.enabledLocales || '').split(',').map(code => code.trim()).filter(Boolean)
  return record.status === 'enabled' && enabled.length > 1
}

/** 全站补译：逐页翻译缺第二语言的已发布页面；一次最多 25 页，剩多少再点一次 */
async function translateMissing(record: Site) {
  const siteId = record.id
  if (!siteId) return
  const plan = localePlanLabel(record.defaultLocale, record.enabledLocales)
  Modal.confirm({
    title: `翻译「${record.name || record.code}」缺失的页面译文`,
    content: `${plan}：已发布页面里还没有第二语言版本的，将逐页调用模型翻译（一次最多 25 页，可能耗时并消耗配额）。确认开始？`,
    okText: '开始翻译',
    cancelText: '先不',
    async onOk() {
      translatingSiteId.value = siteId
      try {
        const result = await portalSiteTranslationApi.translateMissingPages(siteId)
        const parts = [`翻译完成 ${result.translated} 页`]
        if (result.failed) parts.push(`失败 ${result.failed} 页`)
        if (result.remaining) parts.push(`还剩 ${result.remaining} 页，再点一次「翻译缺失页」继续`)
        message.success(parts.join('，'))
        await load()
      } catch (e) {
        message.error((e as Error)?.message || '翻译缺失页失败')
      } finally {
        translatingSiteId.value = null
      }
    }
  })
}

async function restoreArchivedPlaceholder(record: Site) {
  if (!record.id) return
  try {
    await siteApi.update(record.id, { status: 'disabled' })
    message.success(`「${record.name || record.code}」已放回「已停用」，客户后台重新列出它`)
    await load()
    await siteStore.loadSites()
  } catch (e) {
    message.error((e as Error)?.message || '恢复失败')
  }
}

/**
 * 租户名只用来把「这一站归谁」说清楚（Spec-C §3.2 P0：建站域与内容域分开后，
 * 超管第一件要看的就是站点归属）。取不到就把原话的 tenantId 报出来，不编名字。
 */
const tenantNames = ref<Record<number, string>>({})
const tenantsFailed = ref(false)

/**
 * 「归属租户」下拉直接吃 tenantNames 那一份：数据源仍是同一个 tenantApi.list()，
 * 不在这里再抄第二份租户清单（I-1）。列表里查不到的号（多半是租户接口没取到）
 * 补一条「租户 #id」把原话报出来，不静默丢已选值。
 */
const tenantOptions = computed(() => {
  const options = Object.entries(tenantNames.value)
    .map(([id, name]) => ({ value: Number(id), label: name }))
    .sort((a, b) => a.value - b.value)
  if (form.tenantId && !options.some(option => option.value === form.tenantId)) {
    options.push({ value: form.tenantId, label: `客户 #${form.tenantId}（这一页的客户列表里没查到）` })
  }
  return options
})

const tenantPlaceholder = computed(() => {
  if (editingId.value) return '这一站现在没有归属客户：改归属是后端的开通/移交动作，这里动不了'
  if (tenantsFailed.value) return '客户列表没取到，刷新重试'
  return '这一站归哪个客户（新建必选）'
})

async function loadTenantNames() {
  try {
    const list = await tenantApi.list()
    const map: Record<number, string> = {}
    ;(list || []).forEach((tenant: Tenant) => {
      if (tenant?.id != null) map[tenant.id] = tenant.name || tenant.code || `#${tenant.id}`
    })
    tenantNames.value = map
    tenantsFailed.value = false
  } catch (e) {
    tenantsFailed.value = true
  }
}

function tenantLabel(site: Site) {
  if (!site.tenantId) return '未绑定客户'
  return tenantNames.value[site.tenantId] || `客户 #${site.tenantId}`
}

/** 筛选栏的归属客户下拉：与表格 tenantLabel 同源（tenantNames），不另抄一份客户名单 */
const tenantFilterOptions = computed(() =>
  Object.entries(tenantNames.value)
    .map(([id, name]) => ({ value: Number(id), label: name }))
    .sort((a, b) => a.value - b.value)
)

function parseList(value?: string) {
  const items = (value || '')
    .split(/[，,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
  return items.length ? items : ['']
}

function joinList(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean).join(',')
}

function addListItem(items: string[]) {
  items.push('')
}

function removeListItem(items: string[], index: number) {
  if (items.length === 1) {
    items[0] = ''
    return
  }
  items.splice(index, 1)
}

function resetForm(site?: Site) {
  editingId.value = site?.id || null
  Object.assign(form, defaultForm(), site || {})
  form.industryPath = [site?.industry, site?.subIndustry].filter(Boolean) as string[]
  form.targetRegionsList = parseList(site?.targetRegions).filter(Boolean)
  form.targetAudienceList = parseList(site?.targetAudience).filter(Boolean)
  form.businessModelList = parseList(site?.businessModel).filter(Boolean)
  form.searchLocalesList = parseList(site?.searchLocales).filter(Boolean)
  form.competitorDomainsList = parseList(site?.competitorDomains)
  form.seedKeywordsList = parseList(site?.seedKeywords)
  form.excludedKeywordsList = parseList(site?.excludedKeywords)
  form.enabledLocalesList = (site?.enabledLocales || site?.defaultLocale || 'zh-CN')
    .split(',')
    .map((locale) => locale.trim())
    .filter(Boolean)
}

async function load() {
  loading.value = true
  sitesError.value = null
  try {
    const res = await siteApi.list()
    sites.value = res || []
  } catch (e) {
    sites.value = []
    sitesError.value = (e as { message?: string })?.message || '加载站点列表失败'
  } finally {
    loading.value = false
  }
}

// 域名绑定向导（Spec「上线交付收尾三件事」§2）：指引 → 检测 → 绑定，绑定成功后刷新列表
const wizardOpen = ref(false)
const wizardSite = ref<Site | null>(null)

function openDomainWizard(site: Site) {
  wizardSite.value = site
  wizardOpen.value = true
}

async function onWizardSaved() {
  await load()
  await siteStore.loadSites()
}

async function save() {
  const formApi = siteFormRef.value
  if (formApi && typeof formApi.validate === 'function') {
    try {
      await formApi.validate()
    } catch (e: any) {
      const first = e?.errorFields?.[0]?.errors?.[0]
      if (first) message.warning(first)
      return
    }
  } else {
    // 测试桩里的 a-form 没有 validate：退回原来的手写闸，行为不变
    if (!form.code.trim() || !form.name.trim()) {
      message.warning('请填写站点编码和名称')
      return
    }
    if (!editingId.value && !form.tenantId) {
      message.warning('新建站点要先选归属客户：后端把这一站记在客户名下，没这个号建不出来')
      return
    }
  }
  try {
    // tenantId 只在新建那一支入 payload：后端 create 要求请求带号（超管上下文的 effectiveTenantId 是 null）；
    // 编辑那一支继续不带——update 会强制沿用库里那份归属，带过去也不生效，界面不能演成能改归属
    const { enabledLocalesList, industryPath, targetRegionsList, targetAudienceList, businessModelList, searchLocalesList, competitorDomainsList, seedKeywordsList, excludedKeywordsList, tenantId, ...rest } = form
    const payload: Site = {
      ...rest,
      industry: industryPath[0] || '',
      subIndustry: industryPath[1] || '',
      targetRegions: joinList(targetRegionsList),
      targetAudience: joinList(targetAudienceList),
      businessModel: joinList(businessModelList),
      searchLocales: joinList(searchLocalesList),
      enabledLocales: enabledLocalesList.join(','),
      competitorDomains: joinList(competitorDomainsList),
      seedKeywords: joinList(seedKeywordsList),
      excludedKeywords: joinList(excludedKeywordsList)
    }
    if (editingId.value) {
      const siteId = editingId.value
      const finishUpdate = async (confirmLocaleSwitch: boolean) => {
        await siteApi.update(siteId, payload, confirmLocaleSwitch ? { confirmLocaleSwitch: true } : undefined)
        message.success('保存成功')
        modalVisible.value = false
        await load()
        await siteStore.loadSites()
      }
      // 默认语言一换，门户地址跟着换：旧的无前缀地址开始展示新默认语言，原默认语言搬到新的前缀下
      const original = sites.value.find(site => site.id === siteId)
      const defaultChanged = !!original && canonicalLocalePrefix(payload.defaultLocale)
        !== canonicalLocalePrefix(original.defaultLocale)
      if (defaultChanged) {
        const oldPrefix = canonicalLocalePrefix(original?.defaultLocale) || '原语言'
        const newPlan = localePlanLabel(payload.defaultLocale, payload.enabledLocales)
        Modal.confirm({
          title: '确认切换站点默认语言',
          content: `切换为「${newPlan}」后：无前缀地址会开始展示新的默认语言；原来的默认语言改到 /${oldPrefix} 下；`
            + `原来 /${oldPrefix} 前缀的旧地址会 301 到无前缀地址；已收录的旧链接不会消失，但同一地址的语言会变。确认切换并保存？`,
          okText: '确认切换',
          cancelText: '先不改',
          async onOk() {
            await finishUpdate(true)
          }
        })
        return
      }
      await finishUpdate(false)
    } else {
      await siteApi.create({ ...payload, tenantId })
      message.success('站点已建好，现在落在「候选」（还读不到）：要对外就在清单这一行点「启用」；下一步在「新建站点」向导里录前采需求单')
      modalVisible.value = false
      await load()
      await siteStore.loadSites()
      // 建站向导的交棒出口：与 TenantPanel「去录前采」同一走法——租户号挂 query，向导第一步自己预填
      router.push({ name: 'workspace-portal-wizard', query: { step: 'intake', tenantId: String(tenantId) } })
    }
  } catch (e) {
    // 后端拦下来的理由要说给人听（「站点状态不能这么改…」），只报「保存失败」等于让人反复试同一发
    message.error((e as Error)?.message || '保存失败')
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.sites.intro']
  robot.announce(
    { key: 'page.sites.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  if (!auth.isSuperAdmin) {
    message.error('无权限访问站点清单')
    router.push('/workspace/dashboard')
    return
  }
  // 从需求单详情「只看这一单的站」过来的那一发地址：先按它筛，别让人在几十站里自己找
  briefFilter.value = queryBriefFilter()
  load()
  loadTenantNames()
  loadProfileVocabulary()
})
</script>

<template>
  <div class="sites-view">
    <!-- 「这一页管什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle :summary="pageSummary">
      <template #extra>
        <a-button type="primary" @click="resetForm(); modalVisible = true">
          <template #icon><PlusOutlined /></template>
          新建站点
        </a-button>
      </template>
    </PageTitle>

    <!-- 玻璃工具栏：只承载筛选控件，不用于内容卡片 -->
    <div class="sites-view__toolbar-shell">
      <FilterBar class="sites-view__toolbar">
        <a-form-item label="关键词">
          <a-input
            v-model:value="keyword"
            placeholder="站点名称 / 编码 / 域名 / 客户"
            style="width: 220px"
            allowClear
          />
        </a-form-item>
        <a-form-item label="归属客户">
          <a-select
            v-model:value="filterTenantId"
            :options="tenantFilterOptions"
            placeholder="全部客户"
            style="width: 170px"
            allowClear
            showSearch
            option-filter-prop="label"
          />
        </a-form-item>
        <a-form-item label="站点状态">
          <a-select
            v-model:value="filterStatus"
            :options="statusFilterOptions"
            placeholder="全部状态"
            style="width: 140px"
            allowClear
          />
        </a-form-item>
        <a-form-item label="行业">
          <a-select
            v-model:value="filterIndustry"
            :options="industryFilterOptions"
            placeholder="全部行业"
            style="width: 150px"
            allowClear
            showSearch
            option-filter-prop="label"
            :not-found-content="profileLoading ? '词表加载中…' : profileFailed ? '词表没取到，刷新重试' : '没有可选项'"
          />
        </a-form-item>
        <a-form-item label="归档候选">
          <a-select
            :value="archiveScope"
            :options="archiveScopeOptions"
            style="width: 200px"
            @update:value="onArchiveScopeChange"
          />
          <!-- 那条「有 N 个归档候选没列在表里」的口径收成感叹号（SPEC 批3）：原话随组件常挂，悬浮展开 -->
          <ExplainHint
            v-if="briefFilter === null && archiveScope === 'hide' && archivedHiddenCount"
            class="sites-view__notice"
            label="口径"
            :text="archivedHiddenNotice"
          />
        </a-form-item>
        <template #actions>
          <a-space wrap>
            <a-button :disabled="!hasSiteFilters && archiveScope === 'hide'" @click="resetSiteFilters">重置筛选</a-button>
            <a-button @click="load">刷新站点</a-button>
          </a-space>
        </template>
      </FilterBar>
    </div>

    <!-- 从需求单过来的那一发过滤要一直挂在脸上：不然人会把「只列出 2 个站」读成「一共只有 2 个站」 -->
    <a-alert v-if="briefFilter !== null" type="info" show-icon class="sites-view__filter-alert">
      <template #message>
        正在只看需求单 #{{ briefFilter }} 名下的站点（{{ briefFilterCount }} 个，归档的也一起列在这里）。
        <template v-if="!briefFilterCount">
          一个都没有：可能是这一单还没建出站，也可能是站点上那列需求单号还没回填（后端 P2 的活）。
        </template>
        <a-button size="small" type="link" @click="clearBriefFilter">清掉这个过滤，看全部站点</a-button>
      </template>
    </a-alert>

    <a-alert v-if="profileFailed" type="error" show-icon style="margin-bottom: 16px">
      <template #message>
        站点画像词表没取到，刷新重试：行业 / 目标市场 / 目标用户 / 商业模式的下拉暂时是空的，不是没有可选项。
        <a-button size="small" type="link" @click="loadProfileVocabulary">重新取词表</a-button>
      </template>
    </a-alert>

    <!-- 纯白列表卡：行高 44px，点击行打开右侧站点概览抽屉；列宽按百分比摊定，文本放不下统一单行省略 -->
    <UiCard class="sites-list-card" padding="none">
      <template #header>
        <div class="sites-list-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">站点清单</h3>
            <p class="panel-sub">{{ listSummary }}</p>
          </div>
          <span class="sites-list-card__count">{{ visibleSites.length }} 个站点</span>
        </div>
      </template>

      <div class="sites-view__table-wrap">
        <DataTable
          :data-source="visibleSites"
          :loading="loading"
          :error="sitesError"
          :retry="load"
          :pagination="false"
          row-key="id"
          bordered
          :scroll="false"
          table-layout="fixed"
          :custom-row="onTableRow"
        >
          <a-table-column title="站点" width="25%">
            <template #default="{ record }">
              <div class="sites-cell-site">
                <span class="sites-cell-site__name">{{ record.name || '-' }}</span>
                <span class="sites-cell-site__meta">{{ record.code || '-' }} · #{{ record.id ?? '-' }}</span>
              </div>
            </template>
          </a-table-column>
          <a-table-column title="域名" data-index="domain" width="15%" ellipsis show-overflow-tooltip>
            <template #default="{ text }">{{ text || '-' }}</template>
          </a-table-column>
          <a-table-column title="归属客户" width="16%" ellipsis show-overflow-tooltip>
            <template #default="{ record }">
              <div class="sites-cell-stack">
                <span>{{ tenantLabel(record) }}</span>
                <!-- 语言方案一眼可见（2026-11-19）：新建客户时选了中文/英文/双语，这里要能对上那一句话 -->
                <span class="sites-view__muted">{{ localePlanLabel(record.defaultLocale, record.enabledLocales) }}</span>
              </div>
            </template>
          </a-table-column>
          <a-table-column title="状态" width="17%">
            <template #default="{ record }">
              <span class="sites-view__status" :class="statusChipClass(record.status)">{{ siteStatusText(record.status) }}</span>
              <div v-if="record.status === 'candidate' && fromBrief(record)" class="sites-view__muted" title="等客户选中，选中才转正">等客户选中，选中才转正</div>
              <div v-else-if="record.status === 'candidate'" class="sites-view__muted" title="手建的站，点这一行的「启用」才对外">手建的站，点这一行的「启用」才对外</div>
              <div v-else-if="record.status === 'archived'" class="sites-view__muted" title="旧方案，留着备查">旧方案，留着备查</div>
              <div v-else-if="record.promotedAt" class="sites-view__muted" :title="`转正于 ${formatDateTime(record.promotedAt)}`">转正于 {{ formatDateTime(record.promotedAt) }}</div>
            </template>
          </a-table-column>
          <a-table-column title="上线时间" width="12%">
            <template #default="{ record }">
              <span class="sites-view__time">{{ record.promotedAt ? formatDateTime(record.promotedAt) : '-' }}</span>
            </template>
          </a-table-column>
          <a-table-column title="操作" width="15%">
            <template #default="{ record }">
              <div class="sites-row-ops">
                <a-button v-if="canEnable(record)" type="link" size="small" @click="enableSite(record)">
                  启用
                </a-button>
                <a-popconfirm
                  v-if="canArchive(record)"
                  title="归档后这一站从客户后台消失（只超级管理员可查），一行都不会删；点错了可以放回「已停用」。确认归档？"
                  ok-text="归档"
                  cancel-text="先不"
                  @confirm="archiveSite(record)"
                >
                  <a-button type="link" size="small" :loading="archiveGuard.pending.value">归档</a-button>
                </a-popconfirm>
                <a-popconfirm
                  v-if="canRestoreArchivedPlaceholder(record)"
                  title="把这一站放回「已停用」：客户后台会重新列出它。确认？"
                  ok-text="放回已停用"
                  cancel-text="先不"
                  @confirm="restoreArchivedPlaceholder(record)"
                >
                  <a-button type="link" size="small">放回已停用</a-button>
                </a-popconfirm>
                <a-button v-if="record.id" type="link" size="small" @click="openDomainWizard(record)">
                  绑定域名
                </a-button>
                <a-button v-if="record.id" type="link" size="small" @click="resetForm(record); modalVisible = true">
                  编辑
                </a-button>
                <!-- 双语站把缺的第二语言一次性补齐（2026-11-20）：单页翻译做不完 20+ 页 -->
                <a-button v-if="canTranslateMissing(record)" type="link" size="small"
                          :loading="translatingSiteId === record.id" :disabled="translatingSiteId === record.id" @click="translateMissing(record)">
                  翻译缺失页
                </a-button>
                <span v-if="!record.id">-</span>
              </div>
            </template>
          </a-table-column>
          <template #emptyText>
            <!-- 筛完为空不等于一站都没有：把「当前过滤下没有」和「一个站都没有」分开说 -->
            <UiEmpty :title="emptyText" size="sm" />
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 站点概览抽屉：点击行打开，站点详情 / 访问链接 / 归档等动作都收在这里 -->
    <UiDrawer
      v-model:open="rowDrawerOpen"
      :title="selectedSite?.name || '站点概览'"
      :subtitle="selectedSite ? `${selectedSite.code || '-'} · #${selectedSite.id ?? '-'}` : ''"
      :width="440"
    >
      <div v-if="selectedSite" class="site-drawer">
        <p class="site-drawer__guide">
          新建站点：点右上角「新建站点」填基础信息与归属客户，新建的站先落「候选」；要对外在下面点「启用」，
          或在「新建站点」向导里录前采需求单，由流水线出候选站、客户选中才转正。
        </p>

        <section class="site-drawer__section">
          <h4 class="site-drawer__title">站点概况</h4>
          <dl class="site-drawer__kv">
            <div class="site-drawer__item">
              <dt>当前状态</dt>
              <dd>
                <span class="sites-view__status" :class="statusChipClass(selectedSite.status)">{{ siteStatusText(selectedSite.status) }}</span>
                <span v-if="statusNote(selectedSite)" class="site-drawer__note">{{ statusNote(selectedSite) }}</span>
              </dd>
            </div>
            <div class="site-drawer__item">
              <dt>访问地址</dt>
              <dd>
                <a v-if="selectedSiteHref" class="site-drawer__link" :href="selectedSiteHref" target="_blank" rel="noopener">{{ selectedSite.domain }}</a>
                <span v-else class="site-drawer__note">还没绑定域名：点下面「绑定域名」用向导配一条</span>
              </dd>
            </div>
            <div class="site-drawer__item">
              <dt>归属客户</dt>
              <dd>{{ tenantLabel(selectedSite) }}</dd>
            </div>
            <div class="site-drawer__item">
              <dt>语言方案</dt>
              <dd>{{ localePlanLabel(selectedSite.defaultLocale, selectedSite.enabledLocales) }}</dd>
            </div>
            <div class="site-drawer__item">
              <dt>来源需求单</dt>
              <dd>
                <a-button v-if="fromBrief(selectedSite)" type="link" size="small" class="sites-view__brief-link" @click="drawerBrief">
                  {{ sourceText(selectedSite) }}
                </a-button>
                <span v-else class="site-drawer__note">{{ sourceText(selectedSite) }}</span>
              </dd>
            </div>
            <div class="site-drawer__item">
              <dt>上线时间</dt>
              <dd>{{ selectedSite.promotedAt ? formatDateTime(selectedSite.promotedAt) : '-' }}</dd>
            </div>
            <div class="site-drawer__item">
              <dt>行业</dt>
              <dd>{{ selectedSite.industry || '-' }}</dd>
            </div>
            <div class="site-drawer__item">
              <dt>目标市场</dt>
              <dd>{{ selectedSite.targetRegions || '-' }}</dd>
            </div>
            <div class="site-drawer__item site-drawer__item--full">
              <dt>种子词</dt>
              <dd>{{ selectedSite.seedKeywords || '-' }}</dd>
            </div>
          </dl>
        </section>

        <section class="site-drawer__section">
          <h4 class="site-drawer__title">内容状态</h4>
          <p class="site-drawer__text">{{ drawerContentState(selectedSite) }}</p>
        </section>

        <section class="site-drawer__section">
          <h4 class="site-drawer__title">快捷操作</h4>
          <div class="site-drawer__actions">
            <a-button v-if="selectedSite.id" @click="drawerDomain">绑定域名</a-button>
            <a-button v-if="selectedSite.id" @click="drawerEdit">编辑</a-button>
            <a-button v-if="canEnable(selectedSite)" @click="drawerEnable">启用</a-button>
            <a-popconfirm
              v-if="canArchive(selectedSite)"
              title="归档后这一站从客户后台消失（只超级管理员可查），一行都不会删；点错了可以放回「已停用」。确认归档？"
              ok-text="归档"
              cancel-text="先不"
              @confirm="drawerArchive"
            >
              <a-button :loading="archiveGuard.pending.value">归档</a-button>
            </a-popconfirm>
            <a-popconfirm
              v-if="canRestoreArchivedPlaceholder(selectedSite)"
              title="把这一站放回「已停用」：客户后台会重新列出它。确认？"
              ok-text="放回已停用"
              cancel-text="先不"
              @confirm="drawerRestore"
            >
              <a-button>放回已停用</a-button>
            </a-popconfirm>
            <a-button v-if="canTranslateMissing(selectedSite)" :loading="translatingSiteId === selectedSite.id" :disabled="translatingSiteId === selectedSite.id" @click="drawerTranslate">
              翻译缺失页
            </a-button>
          </div>
        </section>
      </div>
    </UiDrawer>

    <SiteDomainWizard v-model:open="wizardOpen" :site="wizardSite" @saved="onWizardSaved" />

    <a-modal
      v-model:open="modalVisible"
      :title="editingId ? '编辑站点' : '新建站点'"
      @ok="save"
      @cancel="modalVisible = false"
      width="900px"
    >
      <a-form ref="siteFormRef" :model="form" :rules="siteFormRules" label-colon :label-col="{ span: 5 }">
        <a-divider orientation="left">基础信息</a-divider>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="站点编码" name="code" required>
              <a-input v-model:value="form.code" placeholder="china-guide" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="站点名称" name="name" required>
              <a-input v-model:value="form.name" placeholder="China Survival Guide" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="品牌名">
              <a-input v-model:value="form.brandName" placeholder="对外品牌/产品名" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="域名" name="domain" extra="访客从哪个域名进来就打开这个站点，填主机名即可（带不带 https:// 都认），暂不支持带路径">
              <a-input v-model:value="form.domain" placeholder="https://www.example.com" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <!-- 新建必选归属租户（后端 create 认请求里这个号）；编辑时禁用并如实显示库里那份归属：
                 后端 update 强制沿用原归属，这里给一个能改的下拉就是撒谎 -->
            <a-form-item label="归属客户" name="tenantId" :required="!editingId">
              <a-select
                v-model:value="form.tenantId"
                :options="tenantOptions"
                :disabled="!!editingId"
                :placeholder="tenantPlaceholder"
                :not-found-content="tenantsFailed ? '客户列表没取到，刷新重试' : '没有可选项'"
                show-search
                option-filter-prop="label"
                data-testid="tenant-select"
              />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="站点描述">
              <a-textarea v-model:value="form.description" :auto-size="{ minRows: 2, maxRows: 4 }" placeholder="一句话说明站点定位和核心价值" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-divider orientation="left">行业与热词画像</a-divider>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="行业分类">
              <a-cascader v-model:value="form.industryPath" :options="industryOptions" :show-search="true" allow-clear :not-found-content="profileHint(PROFILE_QUESTION_KEYS.industry)" style="width:100%" placeholder="选择主行业 / 细分行业" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="目标市场">
              <a-select v-model:value="form.targetRegionsList" mode="multiple" :show-search="true" allow-create default-first-option :not-found-content="profileHint(PROFILE_QUESTION_KEYS.targetRegions)" style="width:100%" placeholder="多选，可输入自定义市场">
                <a-select-option v-for="item in regionOptions" :key="item.value" :value="item.value">{{ item.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="目标用户">
              <a-select v-model:value="form.targetAudienceList" mode="multiple" :show-search="true" allow-create default-first-option :not-found-content="profileHint(PROFILE_QUESTION_KEYS.targetAudience)" style="width:100%" placeholder="多选，可输入自定义用户">
                <a-select-option v-for="item in audienceOptions" :key="item.value" :value="item.value">{{ item.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="商业模式">
              <a-select v-model:value="form.businessModelList" mode="multiple" :show-search="true" allow-create default-first-option :not-found-content="profileHint(PROFILE_QUESTION_KEYS.businessModel)" style="width:100%" placeholder="多选，可输入自定义模式">
                <a-select-option v-for="item in businessModelOptions" :key="item.value" :value="item.value">{{ item.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="搜索语言">
              <a-select v-model:value="form.searchLocalesList" mode="multiple" :show-search="true" allow-create default-first-option style="width:100%" placeholder="多选，如 en/ja/ko">
                <a-select-option v-for="loc in localeOptions" :key="loc.value" :value="loc.value">{{ loc.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="核心产品/栏目">
              <a-textarea v-model:value="form.coreProducts" :auto-size="{ minRows: 2, maxRows: 4 }" placeholder="后续用于判断该收集哪些行业主题" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="竞品域名">
              <div class="list-editor">
                <div v-for="(_, index) in form.competitorDomainsList" :key="`competitor-${index}`" class="list-editor-row">
                  <a-input v-model:value="form.competitorDomainsList[index]" placeholder="如 travelchinaguide.com" style="flex:1" />
                  <a-button @click="addListItem(form.competitorDomainsList)">添加</a-button>
                  <a-button @click="removeListItem(form.competitorDomainsList, index)">删除</a-button>
                </div>
              </div>
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="种子关键词">
              <div class="list-editor">
                <div v-for="(_, index) in form.seedKeywordsList" :key="`seed-${index}`" class="list-editor-row">
                  <a-input v-model:value="form.seedKeywordsList[index]" placeholder="用于启动行业热词收集" style="flex:1" />
                  <a-button @click="addListItem(form.seedKeywordsList)">添加</a-button>
                  <a-button @click="removeListItem(form.seedKeywordsList, index)">删除</a-button>
                </div>
              </div>
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="排除关键词">
              <div class="list-editor">
                <div v-for="(_, index) in form.excludedKeywordsList" :key="`excluded-${index}`" class="list-editor-row">
                  <a-input v-model:value="form.excludedKeywordsList[index]" placeholder="不希望采集/生成的词，如无关品牌、成人、灰产词" style="flex:1" />
                  <a-button @click="addListItem(form.excludedKeywordsList)">添加</a-button>
                  <a-button @click="removeListItem(form.excludedKeywordsList, index)">删除</a-button>
                </div>
              </div>
            </a-form-item>
          </a-col>
        </a-row>

        <a-divider orientation="left">发布配置</a-divider>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="默认语言" extra="默认语言不带语言前缀；其余启用语言会多一条 /en（或 /zh）路径。">
              <a-select v-model:value="form.defaultLocale" style="width:100%">
                <a-select-option v-for="loc in localeOptions" :key="loc.value" :value="loc.value">{{ loc.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="启用语言" name="enabledLocalesList"
                          extra="双语站 = 这一份站点 + 两条语言路径：文章生成时自动翻译，页面需逐页点「翻译此页」。">
              <a-select v-model:value="form.enabledLocalesList" mode="multiple" style="width:100%">
                <a-select-option v-for="loc in localeOptions" :key="loc.value" :value="loc.value">{{ loc.label }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="状态">
              <!-- 候选/归档不给状态下拉：那两态是建站流水线推进的结果（客户选中才转正、没选中才归档），
                   在这里改一下字符串既不会让客户选、也不会撤销预览令牌，摆了就是一个会写坏数据的控件。 -->
              <template v-if="statusLockedInForm">
                <span class="sites-view__locked-status">{{ siteStatusText(form.status) }}</span>
                <p v-if="!editingId" class="sites-view__muted">新建的站一律先落这一态，要对外就在清单那一行点「启用」。</p>
                <p v-else class="sites-view__muted">
                  这一站的状态归建站流水线管，这张表单不动它；下面那些画像字段照常能改，改完保存只写画像。
                </p>
              </template>
              <a-select v-else v-model:value="form.status" style="width:100%">
                <a-select-option value="enabled">启用</a-select-option>
                <a-select-option value="disabled">禁用</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.sites-view {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
}

.list-editor {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.list-editor-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

/* 玻璃工具栏：只承载筛选控件，不用于内容卡片（Spec v1.1 决策） */
.sites-view__toolbar-shell {
  margin-bottom: 12px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  :deep(.admin-filter-bar) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-select-selector) {
    color: var(--ui-label) !important;
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-field) !important;
  }

  :deep(.ant-input::placeholder) {
    color: var(--ui-placeholder);
  }
}

/* 纯白列表卡（Spec v1.1：内容卡片一律纯白、不透明、无模糊） */
.sites-list-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    margin-bottom: 0;
    padding: 14px 16px 10px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.sites-list-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-width: 0;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.sites-list-card__count {
  flex: none;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
}

/* 列表整体宽度固定撑满容器，不横向滚动；列宽均匀收紧，内容超长一律单行省略 */
.sites-view__table-wrap {
  width: 100%;
  overflow: hidden;
}

.sites-view__table-wrap :deep(.ant-table-wrapper),
.sites-view__table-wrap :deep(.ant-table),
.sites-view__table-wrap :deep(.ant-table-container),
.sites-view__table-wrap :deep(.ant-table-content) {
  width: 100%;
  max-width: 100%;
}

.sites-view__table-wrap :deep(.ant-table) {
  color: var(--ui-label);
  background: var(--ui-surface);
  border-radius: 0;
}

.sites-view__table-wrap :deep(.ant-table-container) {
  border: 0 !important;
  border-radius: 0 !important;
}

.sites-view__table-wrap :deep(.ant-table-content) {
  overflow-x: hidden !important;
}

.sites-view__table-wrap :deep(.ant-table table) {
  width: 100% !important;
  table-layout: fixed !important;
}

.sites-view__table-wrap :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.sites-view__table-wrap :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 1px solid var(--ui-hairline);
}

.sites-view__table-wrap :deep(.ant-table-tbody > tr.sites-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.sites-view__table-wrap :deep(.ant-table-tbody > tr.sites-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

/* 操作列是一列链接按钮，放不下时折行，不裁成半个按钮 */
.sites-view__table-wrap :deep(.ant-table-tbody > tr > td:last-child) {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
}

.sites-view__table-wrap :deep(.sites-view__muted) {
  display: block;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sites-cell-site,
.sites-cell-stack {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sites-cell-site__name {
  overflow: hidden;
  color: var(--ui-label);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sites-cell-site__meta {
  overflow: hidden;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sites-row-ops {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 2px;

  :deep(.ant-btn-link) {
    height: auto;
    padding: 0 4px;
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }
}

.sites-view__time {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.sites-view__filter-alert {
  margin-bottom: 12px;
}

/* 口径感叹号与下拉之间留一档呼吸 */
.sites-view__notice {
  margin-left: 8px;
}

.sites-view__muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

/* 来源需求单的链接文字：去按钮 padding、压单行省略——列宽 230 里放不下整句时缩号不裁边 */
.sites-view__brief-link {
  display: inline-block;
  max-width: 100%;
  height: auto;
  padding: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
}

.sites-view__locked-status {
  font-weight: 600;
  color: var(--ui-label);
}

/* 状态色片（SPEC 批3）：语义沿 api/siteBriefs 的 SITE_STATUS_COLORS，色值只读 --ui-* 令牌 */
.sites-view__status {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 18px;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-sm);

  &.is-success {
    color: var(--ui-green-text);
    background: var(--ui-fill-hover);
  }

  &.is-ai {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &.is-wait {
    color: var(--ui-orange-text);
    background: var(--ui-fill-hover);
  }

  &.is-off {
    color: var(--ui-label-3);
    background: var(--ui-fill-hover);
  }
}

/* 站点概览抽屉（右侧 440px 玻璃抽屉）：内容区块沿用纯白浅底分组，不再叠一层玻璃 */
.site-drawer {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.site-drawer__guide {
  margin: 0;
  padding: 10px 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.site-drawer__section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.site-drawer__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.site-drawer__kv {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.site-drawer__item {
  min-width: 0;
  padding: 9px 11px;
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
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

.site-drawer__item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

.site-drawer__note {
  display: block;
  margin-top: 3px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.site-drawer__link {
  color: var(--ui-accent-text);
  text-decoration: none;
  word-break: break-all;

  &:hover {
    text-decoration: underline;
  }
}

.site-drawer__text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.site-drawer__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .sites-view__table-wrap :deep(.ant-table-tbody > tr.sites-row) {
    transition: none;
  }
}
</style>
