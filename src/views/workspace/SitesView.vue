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
  <div class="sites-view admin-page">
    <!-- 「这一页管什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
      <template #extra>
        <a-button type="primary" @click="resetForm(); modalVisible = true">
          <template #icon><PlusOutlined /></template>
          新建站点
        </a-button>
      </template>
    </PageTitle>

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

    <!-- 表格宽度固定撑满容器：列宽按百分比摊定，不随内容伸缩；文本放不下统一单行省略截字 -->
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
      >
        <a-table-column title="ID" data-index="id" width="6%" align="center">
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="名称" data-index="name" width="12%" ellipsis show-overflow-tooltip>
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="归属客户" width="9%" ellipsis show-overflow-tooltip>
          <template #default="{ record }">{{ tenantLabel(record) }}</template>
        </a-table-column>
        <!-- 语言方案一眼可见（2026-11-19）：新建客户时选了中文/英文/双语，这里要能对上那一句话 -->
        <a-table-column title="语言" width="9%" ellipsis show-overflow-tooltip>
          <template #default="{ record }">
            {{ localePlanLabel(record.defaultLocale, record.enabledLocales) }}
          </template>
        </a-table-column>
        <a-table-column title="来源需求单" width="10%" ellipsis>
          <template #default="{ record }">
            <!-- 有单号才给链接：没这一列（后端 P2 之前）时这里说的是实话，不是一个点了没反应的号。
                 链接文字压成单行省略 + 悬浮提示全文：a-button 自带的 padding 会把
                 「需求单 #1690 · 第 2 套」挤出列宽，折行裁切比省略更难认（2026-11-21 用户反馈） -->
            <a-tooltip v-if="fromBrief(record)" :content="sourceText(record)" placement="top">
              <a-button class="sites-view__brief-link" type="link" size="small" @click="openBrief(record)">
                {{ sourceText(record) }}
              </a-button>
            </a-tooltip>
            <span v-else class="sites-view__muted" :title="sourceText(record)">{{ sourceText(record) }}</span>
          </template>
        </a-table-column>
        <a-table-column title="域名" data-index="domain" width="12%" ellipsis show-overflow-tooltip>
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="行业" data-index="industry" width="7%" ellipsis show-overflow-tooltip>
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="目标市场" data-index="targetRegions" width="8%" ellipsis show-overflow-tooltip>
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="种子词" data-index="seedKeywords" width="8%" ellipsis show-overflow-tooltip>
          <template #default="{ text }">{{ text || '-' }}</template>
        </a-table-column>
        <a-table-column title="状态" width="8%" align="center">
          <template #default="{ record }">
            <span class="sites-view__status" :class="statusChipClass(record.status)">{{ siteStatusText(record.status) }}</span>
            <div v-if="record.status === 'candidate' && fromBrief(record)" class="sites-view__muted" title="等客户选中，选中才转正">等客户选中，选中才转正</div>
            <div v-else-if="record.status === 'candidate'" class="sites-view__muted" title="手建的站，点这一行的「启用」才对外">手建的站，点这一行的「启用」才对外</div>
            <div v-else-if="record.status === 'archived'" class="sites-view__muted" title="旧方案，留着备查">旧方案，留着备查</div>
            <div v-else-if="record.promotedAt" class="sites-view__muted" :title="`转正于 ${formatDateTime(record.promotedAt)}`">转正于 {{ formatDateTime(record.promotedAt) }}</div>
          </template>
        </a-table-column>
        <a-table-column title="操作" width="11%" align="center">
          <template #default="{ record }">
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
                      :loading="translatingSiteId === record.id" @click="translateMissing(record)">
              翻译缺失页
            </a-button>
            <span v-if="!record.id">-</span>
          </template>
        </a-table-column>
        <template #emptyText>
          <!-- 筛完为空不等于一站都没有：把「当前过滤下没有」和「一个站都没有」分开说 -->
          <a-empty :description="emptyText" />
        </template>
      </DataTable>
    </div>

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
                  <a-button type="primary" ghost @click="addListItem(form.competitorDomainsList)">添加</a-button>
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
                  <a-button type="primary" ghost @click="addListItem(form.seedKeywordsList)">添加</a-button>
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
                  <a-button type="primary" ghost @click="addListItem(form.excludedKeywordsList)">添加</a-button>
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

<style scoped>
.sites-view {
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
.sites-view__toolbar {
  margin-bottom: 12px;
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
.sites-view__table-wrap :deep(.ant-table-content) {
  overflow-x: hidden !important;
}
.sites-view__table-wrap :deep(.ant-table table) {
  width: 100% !important;
  table-layout: fixed !important;
}
.sites-view__table-wrap :deep(.ant-table-thead > tr > th),
.sites-view__table-wrap :deep(.ant-table-tbody > tr > td) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
.sites-view__filter-alert {
  margin-bottom: 12px;
}
/* 口径感叹号与下拉之间留一档呼吸 */
.sites-view__notice {
  margin-left: 8px;
}
.sites-view__muted {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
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
  color: var(--admin-text-primary);
}
/* 状态色片（SPEC 批3）：语义沿 api/siteBriefs 的 SITE_STATUS_COLORS，色值走 admin-tokens */
.sites-view__status {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 4px;
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
  white-space: nowrap;
}
.sites-view__status.is-success {
  color: var(--admin-success-text);
  background: var(--admin-success-bg);
}
.sites-view__status.is-ai {
  color: var(--admin-ai-text);
  background: var(--admin-ai-bg);
}
.sites-view__status.is-wait {
  color: var(--admin-warning-text);
  background: var(--admin-wait-bg);
}
.sites-view__status.is-off {
  color: var(--admin-text-secondary);
  background: var(--admin-table-header-bg);
}
</style>
