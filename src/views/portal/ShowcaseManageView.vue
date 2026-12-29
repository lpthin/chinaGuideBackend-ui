<template>
  <div class="showcase-manage-page admin-page">
    <!-- 这一页列的是哪几档展示条目已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <record-list-page
      :loading="loading"
      :rows="rowsOf(activeKind)"
      :columns="columns"
      :read-failed="loadError"
      :retry="loadRows"
      :count-line="countLine"
      :own-line="ownLine"
      :section="embedded"
      can-create
      create-label="新增条目"
      @create="openCreate"
    >
      <template #notice>
        <!-- 「示意」徽标与词表口径已搬进引导机器人（SPEC-UI-11 R-6）：首访说一句，全文在页头问号里 -->
        <!-- 站点口读失败与内容读失败是两件事：这一条只说站点，内容读失败由表格那块说 -->
        <a-alert v-if="siteError" type="error" show-icon :message="siteError" />
      </template>

      <template #filters>
        <a-select
          v-model:value="siteId"
          style="width: 220px"
          placeholder="选择站点"
          :options="siteOptions"
          @change="onSiteChange"
        />
        <content-locale-filter
          v-if="siteOptions.length && siteId"
          :site-id="siteId ?? null"
          :locale="localeFilter"
          :translation-state="translationStateFilter"
          :default-locale="currentSiteLocale.defaultLocale"
          :enabled-locales="currentSiteLocale.enabledLocales"
          :summary="localeSummary"
          @update:locale="onLocaleChange"
          @update:translation-state="onTranslationStateChange"
        />
      </template>

      <template #actions>
        <a-space>
          <a-button :loading="loading" :disabled="loading" @click="loadRows">刷新</a-button>
          <a-button type="primary" :disabled="!activeKind" @click="openCreate">
            <template #icon><PlusOutlined /></template>
            新增条目
          </a-button>
        </a-space>
      </template>

      <template #above>
        <p v-if="orphanNotice" class="showcase-manage-page__orphan">{{ orphanNotice }}</p>

        <!-- 页签条本身就是真实控件（role=tab 的按钮），列表只渲染当前 kind 一份：
             切页签 = 换数据，而不是把七张表叠在同一屏上 -->
        <div v-if="kinds.length" class="kind-tabs" role="tablist">
          <!-- 分类色片（SPEC 批3）：每一档按序取一支功能色（主/AI/成功/费用循环），色值全走 tokens；
               文案不加字——守卫测试逐字比页签标签 -->
          <button
            v-for="(kind, kindIndex) in kinds"
            :key="kind.key"
            type="button"
            role="tab"
            class="kind-tab"
            :class="[`kind-tab--c${kindIndex % 4}`, { 'kind-tab--active': kind.key === activeKind }]"
            :aria-selected="kind.key === activeKind"
            @click="activeKind = kind.key"
          >{{ kind.label }}</button>
        </div>
      </template>

      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'media'">
          <img v-if="mediaThumb(record.mediaId)" :src="mediaThumb(record.mediaId) as string" class="showcase-thumb" />
          <span v-else-if="record.mediaId && mediaUrls[record.mediaId] === FAILED" class="media-none">图读不到</span>
          <span v-else-if="record.mediaId" class="media-none">读取中…</span>
          <span v-else class="media-none">未配图</span>
        </template>
        <template v-if="column.key === 'content'">
          <div class="showcase-title">
            {{ (record as any).titleInLocale || record.title }}
            <a-tag v-if="(record as any).translationState" color="blue">{{ localeStateText((record as any).translationState) }}</a-tag>
            <!-- 本期核心动机：示意内容必须让客户看得见它是示意的 -->
            <a-tag v-if="record.isDemo" color="orange">示意</a-tag>
          </div>
          <div v-if="record.isDemo" class="demo-hint">请替换为真实资料</div>
          <div v-if="record.subtitle" class="showcase-subtitle">{{ record.subtitle }}</div>
          <div v-if="valueText(record)" class="showcase-subtitle">{{ valueText(record) }}</div>
          <div v-if="record.body" class="showcase-body">{{ record.body }}</div>
          <div v-if="record.url" class="showcase-subtitle">跳转到 {{ record.url }}</div>
        </template>
        <template v-if="column.key === 'industry'">{{ record.industry || '—' }}</template>
        <template v-if="column.key === 'sort'">{{ record.sortOrder }}</template>
        <template v-if="column.key === 'status'">
          <span class="showcase-status" :class="record.enabled ? 'is-on' : 'is-off'">{{ record.enabled ? '展示中' : '已停用' }}</span>
        </template>
        <template v-if="column.key === 'actions'">
          <a-space>
            <a-button
              type="link"
              size="small"
              :loading="translatingId === record.id"
              @click="translateShowcase(record)"
            >翻译</a-button>
            <a-button type="link" size="small" @click="openEdit(record)">编辑</a-button>
            <a-button type="link" size="small" @click="toggleEnabled(record)">{{ record.enabled ? '停用' : '启用' }}</a-button>
            <a-popconfirm title="确定删除这条展示内容吗？" @confirm="handleDelete(record)">
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>
    </record-list-page>

    <a-modal
      v-model:open="formVisible"
      :title="editingId ? '编辑展示条目' : `新增「${activeKindLabel}」条目`"
      width="640px"
      :confirm-loading="saving"
      ok-text="保存"
      @ok="submitForm"
    >
      <!-- 后端的中文拒绝原因（如 kind 不认识、字段超长）原样渲染在这一条里，不翻译、不吞掉 -->
      <a-alert v-if="formError" type="error" show-icon :message="formError" style="margin-bottom: 12px" />
      <p v-for="hint in slotHints" :key="hint" class="slot-hint">{{ hint }}</p>
      <a-form :model="form" layout="vertical">
        <a-form-item label="标题" required>
          <a-input v-model:value="form.title" placeholder="这条展示内容叫什么（团队成员填姓名）" />
        </a-form-item>
        <a-form-item label="副标题 / 时间">
          <a-input v-model:value="form.subtitle" placeholder="可选；发展历程这类按时间排的条目建议填时间" />
        </a-form-item>
        <a-form-item v-if="activeKind === 'metric'" label="数值">
          <a-input v-model:value="form.valueNumber" placeholder="如 12.50：按原样保存，尾零是有意义的" />
          <a-input v-model:value="form.valueSuffix" placeholder="后缀，如 %、年、+" class="suffix-input" />
        </a-form-item>
        <a-form-item label="正文">
          <a-textarea v-model:value="form.body" :rows="3" placeholder="客户评价的评价内容、常见问题的答案等" />
        </a-form-item>
        <a-form-item label="图片">
          <div class="media-slot">
            <img v-if="formMediaPreview" :src="formMediaPreview" class="showcase-thumb" />
            <a-space>
              <a-button :loading="mediaPicking" :disabled="mediaPicking" @click="mediaModalOpen = true">从素材库选图</a-button>
              <a-button v-if="form.mediaId" type="link" @click="clearMedia">清除图片</a-button>
            </a-space>
            <p v-if="mediaNote" class="media-note">{{ mediaNote }}</p>
            <p v-else-if="!form.mediaId" class="media-note">还没配图：没图的图位在访客那里就是一块空白。</p>
          </div>
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="跳转链接">
              <a-input v-model:value="form.url" placeholder="可选，如客户官网" />
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="行业">
              <a-input v-model:value="form.industry" placeholder="可选" />
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="排序">
              <a-input v-model:value="form.sortOrder" placeholder="0" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="在门户上展示">
          <a-switch v-model:checked="form.enabled" />
        </a-form-item>
        <a-form-item label="示意内容">
          <a-switch v-model:checked="form.isDemo" />
          <span class="demo-explain">人填的真实资料不要开这个：开关一开，这条在门户上就挂着「示意」徽标</span>
        </a-form-item>
      </a-form>
      <!-- v-if：不打开就不挂载——挑图弹窗一挂载就会去列媒体库 -->
      <MediaImageLibraryModal
        v-if="mediaModalOpen"
        v-model:open="mediaModalOpen"
        @pick="onPickMedia"
      />
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { PlusOutlined } from '@ant-design/icons-vue'
import MediaImageLibraryModal from '../../components/MediaImageLibraryModal.vue'
import RecordListPage from '../../components/RecordListPage.vue'
import { portalSitesApi } from '../../api/portalSites'
import { contentSitesOf } from '../../utils/portalSites'
import { portalTranslationApi } from '../../api/portalTranslations'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
import { localeStateText } from '../../utils/localeStamps'
import { useAuthStore } from '../../stores/auth'
import {
  portalShowcaseApi,
  resolveMediaIdByUrl,
  fetchMediaUrl,
  type ShowcaseForm,
  type ShowcaseItem,
  type ShowcaseKind
} from '../../api/portalShowcase'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌在「站点资料」的 tab 里时由外层页画标题，这一页不再重复一条页头
defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 租户侧「展示内容」维护页（Spec-D D2）。
 *
 * 三件事是刻意的：
 * 1. 七个页签一个都不写死：标签、顺序、「随哪个栏目联动」全部来自 `GET /portal/showcase/kinds`
 *    （后端 `ShowcaseKinds` 词表的唯一出口）。前端抄一份，后端加一档就会把它演成
 *    它认识的那句话（I-1）；「栏目」与「页签（kind）」在文案里也各指各的，不混叫。
 * 2. `is_demo` 的行一律挂「示意」徽标 +「请替换为真实资料」：本期做这一页的动机就是
 *    AI 产的占位内容必须让客户一眼看出是占位，徽标不靠 DemoFlag 那句「演示内容包」的
 *    旧词，因为这一页要的是行动指引（去替换），不是解释机制。
 * 3. 图位只认媒体库：弹窗复用现成的 `MediaImageLibraryModal`（挑图与就地上传都在它里面），
 *    界面没有给图片留任何手填地址的口子——`portal_showcase_item` 存的是 `mediaId`，
 *    地址填得再漂亮也存不进去，摆个输入框就是骗人。
 *
 * 必填槽：后端硬校验的只有站点 / kind / 标题（`ShowcaseForm.validate`），其余按这一类在门户上
 * 的图位需求做即时提示（缺什么当场说），最终判据仍是服务端——被拒时它那句中文原样上屏。
 */

const auth = useAuthStore()
// D5-3 交棒链接带着 ?siteId=（后端 workspaceUrl 的拼法）：这一页要落回它指的那个站
const route = useRoute()

const kinds = ref<ShowcaseKind[]>([])
const activeKind = ref('')
const translatingId = ref<number | null>(null)
const rows = ref<ShowcaseItem[]>([])
const loading = ref(false)
const loadError = ref('')

const sites = ref<Array<{ id: number; name: string; defaultLocale?: string; enabledLocales?: string[] }>>([])
const siteId = ref<number | undefined>(undefined)
const siteError = ref('')
const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

/** P1：站点内按查看语言/四态筛选；未选语言保持旧列表口径（不破既有调用与测试） */
const localeFilter = ref('')
const translationStateFilter = ref('ok')
const localeSummary = ref<Record<string, number>>({})
const currentSiteLocale = computed(() => {
  const site = sites.value.find(s => s.id === siteId.value)
  const enabled = site?.enabledLocales ?? []
  return { defaultLocale: site?.defaultLocale || enabled[0] || '', enabledLocales: enabled }
})

function onSiteChange() {
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  loadRows()
}

function onLocaleChange(value: string) {
  localeFilter.value = value || ''
  translationStateFilter.value = 'ok'
  loadRows()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  loadRows()
}

/** 缩略图：库里只有 mediaId，地址按 id 现取；FAILED 是「取失败了」，与「没配图」分开显示 */
const FAILED = '__failed__'
const mediaUrls = reactive<Record<number, string>>({})

const columns = [
  { title: '图片', key: 'media', width: 120 },
  { title: '内容', key: 'content', width: 360 },
  { title: '行业', key: 'industry', width: 120 },
  { title: '排序', key: 'sort', width: 80, align: 'center' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 200 }
]

const activeKindLabel = computed(() => kinds.value.find(kind => kind.key === activeKind.value)?.label || '')

/** 当前页签那一类的词表行：页签条之外的文案（联动提示、空列表那句话）都读它 */
const activeKindRow = computed(() => kinds.value.find(kind => kind.key === activeKind.value) || null)

/**
 * 读数那一行（原来这一页自己抄了一份 12px 的灰字，现在由模板定）：
 * 词表没读到时不瞎报——`rowsOf('')` 恒空，那句「共 0 条」会被读成「这一类一条内容都没有」，
 * 而真实情况是连「有哪几类」都没拿到。读失败同理。
 */
const countLine = computed(() => {
  const kind = activeKindRow.value
  if (!kind || loadError.value) {
    return ''
  }
  return `共 ${rowsOf(kind.key).length} 条${kind.sectionKey ? `；随平台栏目「${kind.sectionKey}」的开关联动` : '；全站性内容，不随单个栏目下线'}`
})

/** 这一页的读口不分页、也不回「是哪一种空」，所以空态那句交给 ownLine：后端一答成因它自动让位 */
const ownLine = computed(() => {
  const kind = activeKindRow.value
  return kind ? `「${kind.label}」这一类还没有内容：点「新增条目」填第一条真实资料` : ''
})

/**
 * 每一类在门户上不成空洞的最小槽位：这里是本页自己的一份「体验判据」，不是第二份词表——
 * kind 的中文名与归属永远来自 `/kinds`，这份表只回答「光有标题这一格还是空的」。
 * 服务端怎么裁决仍以它的报错为准（保存失败会把原句贴上屏）。
 */
const REQUIRED_SLOTS: Record<string, string[]> = {
  team: ['mediaId'],
  milestone: ['subtitle'],
  client_logo: ['mediaId'],
  metric: ['valueNumber'],
  testimonial: ['body'],
  award: ['mediaId'],
  faq: ['body']
}
const SLOT_LABELS: Record<string, string> = {
  title: '标题',
  subtitle: '副标题 / 时间',
  body: '正文',
  valueNumber: '数值',
  mediaId: '图片'
}

function rowsOf(kindKey: string): ShowcaseItem[] {
  return rows.value.filter(row => row.kind === kindKey)
}

/** 库里有、词表里没有的 kind（后端加一档而本页还没刷新时会出现）：如实报数，不静默丢行 */
const orphanNotice = computed(() => {
  const known = new Set(kinds.value.map(kind => kind.key))
  const orphans = rows.value.filter(row => !known.has(row.kind))
  if (!orphans.length) return ''
  const keys = [...new Set(orphans.map(row => row.kind))].join('、')
  return `另有 ${orphans.length} 条内容属于词表里没有的类别（${keys}），界面上没有它的页签，未对其做任何处理`
})

function valueText(record: ShowcaseItem): string {
  if (record.valueNumber === null || record.valueNumber === undefined || record.valueNumber === '') {
    return ''
  }
  return `数值：${record.valueNumber}${record.valueSuffix || ''}`
}

function mediaThumb(mediaId: number | null): string | undefined {
  if (!mediaId) return undefined
  const url = mediaUrls[mediaId]
  return url && url !== FAILED ? url : undefined
}

/** 缩略图惰性取：列表回来后才按 id 补地址，一条读失败只糊它自己那一格 */
watch(rows, list => {
  const ids = [...new Set(list.map(row => row.mediaId).filter((id): id is number => !!id))]
  ids.forEach(id => {
    if (mediaUrls[id] !== undefined) return
    mediaUrls[id] = ''
    fetchMediaUrl(id)
      .then(url => { mediaUrls[id] = url })
      .catch(() => { mediaUrls[id] = FAILED })
  })
})

async function loadKinds() {
  try {
    kinds.value = await portalShowcaseApi.kinds()
    if (!activeKind.value && kinds.value.length) {
      activeKind.value = kinds.value[0].key
    }
  } catch (error: any) {
    // 词表读不到就不摆页签：摆七个写死的标签假装一切正常，是这一页最不该犯的病
    loadError.value = error?.message || '类别词表读取失败'
  }
}

async function loadSites() {
  try {
    // 租户侧自己的站点口：/api/admin/sites 要 portal:build:manage（V93：租户不做建站），
    // 以前这一页无条件打它，租户档就是一条 403 摆在这里
    const list = contentSitesOf(await portalSitesApi.listMine())
    const localesOf = (raw: any): string[] => Array.isArray(raw)
      ? raw.map((v: any) => String(v).trim()).filter(Boolean)
      : String(raw || '').split(',').map((v: string) => v.trim()).filter(Boolean)
    sites.value = (list || []).map((site: any) => {
      const enabledLocales = localesOf(site.enabledLocales)
      return {
        id: site.id,
        name: site.name,
        defaultLocale: String(site.defaultLocale || enabledLocales[0] || '').trim(),
        enabledLocales,
      }
    })
    // 交棒链接（D5-3）带着 ?siteId= 指到这一页：只有这个号真的在可选清单里才采用——
    // 不在就回落原有默认（单站自动选中），绝不选中一个列表里没有的站（那等于往拿不到的 id 上写数据）
    const wanted = Number(route.query.siteId)
    if (Number.isInteger(wanted) && sites.value.some(site => site.id === wanted)) {
      siteId.value = wanted
    } else if (sites.value.length === 1) {
      siteId.value = sites.value[0].id
    }
  } catch (error: any) {
    siteError.value = error?.message || '站点列表读取失败'
  }
}

async function loadRows() {
  loading.value = true
  loadError.value = ''
  try {
    const localeMode = !!siteId.value && !!localeFilter.value
    const result: any = localeMode
      ? await portalShowcaseApi.list(siteId.value ?? null, null, localeFilter.value, translationStateFilter.value || 'ok')
      : await portalShowcaseApi.list(siteId.value ?? null)
    if (localeMode && result && !Array.isArray(result) && Array.isArray(result.records)) {
      rows.value = result.records
      localeSummary.value = result.translationSummary || {}
    } else {
      rows.value = result
      localeSummary.value = {}
    }
  } catch (error: any) {
    // 读失败只说读失败；空列表走表格里那句「还没有内容」，两者不许互相冒充
    loadError.value = error?.message || '展示内容读取失败'
    rows.value = []
  } finally {
    loading.value = false
  }
}

// ---------- 表单 ----------
const formVisible = ref(false)
const saving = ref(false)
const editingId = ref<number | null>(null)
const formError = ref('')
const slotHints = ref<string[]>([])
const mediaModalOpen = ref(false)
const mediaPicking = ref(false)
const mediaNote = ref('')

// 表单里的数值与排序按字符串收集：数值要保尾零、排序允许 momentarily 为空，提交时再换算
const emptyForm = (): Omit<ShowcaseForm, 'valueNumber' | 'sortOrder'> & { valueNumber: string; sortOrder: string } => ({
  siteId: 0,
  kind: activeKind.value,
  title: '',
  subtitle: '',
  body: '',
  valueNumber: '',
  valueSuffix: '',
  mediaId: null,
  url: '',
  industry: '',
  sortOrder: '',
  enabled: true,
  isDemo: false
})
const form = reactive(emptyForm())

const formMediaPreview = computed(() => {
  if (!form.mediaId) return ''
  const url = mediaUrls[form.mediaId]
  return url && url !== FAILED ? url : ''
})

function openCreate() {
  editingId.value = null
  Object.assign(form, emptyForm())
  formError.value = ''
  slotHints.value = []
  mediaNote.value = ''
  formVisible.value = true
}

function openEdit(record: ShowcaseItem) {
  editingId.value = record.id
  Object.assign(form, {
    siteId: record.siteId,
    kind: record.kind,
    title: record.title ?? '',
    subtitle: record.subtitle ?? '',
    body: record.body ?? '',
    valueNumber: record.valueNumber === null || record.valueNumber === undefined ? '' : String(record.valueNumber),
    valueSuffix: record.valueSuffix ?? '',
    mediaId: record.mediaId,
    url: record.url ?? '',
    industry: record.industry ?? '',
    sortOrder: record.sortOrder === 0 ? '' : String(record.sortOrder),
    enabled: record.enabled,
    isDemo: record.isDemo
  })
  formError.value = ''
  slotHints.value = []
  mediaNote.value = ''
  formVisible.value = true
}

/** 即时提示用真实 DOM 摆出来（不弹完就消失的 toast）：缺哪一格、这一格是干什么的 */
function missingSlots(): string[] {
  const required = ['title', ...(REQUIRED_SLOTS[form.kind] || [])]
  const missing: string[] = []
  required.forEach(slot => {
    const value = (form as any)[slot]
    if (value === null || value === undefined || String(value).trim() === '') {
      missing.push(`还差「${SLOT_LABELS[slot] || slot}」：这一类在门户上的那一格不能空（最终以服务端校验为准）`)
    }
  })
  return missing
}

async function submitForm() {
  formError.value = ''
  if (!siteId.value) {
    formError.value = '请先选定站点再维护展示内容（一个客户有多个站是常态，后端不猜默认站）'
    return
  }
  slotHints.value = missingSlots()
  if (slotHints.value.length) return
  saving.value = true
  try {
    const payload: ShowcaseForm = {
      siteId: siteId.value,
      kind: form.kind,
      title: form.title.trim(),
      subtitle: form.subtitle?.trim() || null,
      body: form.body?.trim() || null,
      // 数值按字符串交回去：后端刻意从字符串解析 BigDecimal，尾零在界面上有意义
      valueNumber: form.valueNumber?.trim() || null,
      valueSuffix: form.valueSuffix?.trim() || null,
      mediaId: form.mediaId ?? null,
      url: form.url?.trim() || null,
      industry: form.industry?.trim() || null,
      sortOrder: Number(form.sortOrder) || 0,
      enabled: form.enabled,
      isDemo: form.isDemo
    }
    if (editingId.value) {
      await portalShowcaseApi.update(editingId.value, payload)
      message.success('已更新')
    } else {
      await portalShowcaseApi.create(payload)
      message.success('已保存')
    }
    formVisible.value = false
    await loadRows()
  } catch (error: any) {
    // 认不出的 kind、超长字段……后端那句中文原因原样上屏，不吞、不改写
    formError.value = error?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

/** 挑图弹窗交回的是地址：拿它回查媒体库换成 mediaId，查不到就如实说，绝不硬存地址 */
async function onPickMedia(url: string) {
  mediaPicking.value = true
  mediaNote.value = ''
  try {
    const tenantId = auth.isSuperAdmin ? auth.selectedTenantId : auth.user?.tenantId
    if (tenantId == null) {
      mediaNote.value = '还没选定客户，查不到这张图属于哪家的素材库，请先在右上角选一家客户'
      return
    }
    const mediaId = await resolveMediaIdByUrl(url, tenantId)
    if (!mediaId) {
      mediaNote.value = '在媒体库里没定位到这张图的素材编号，请重新挑一张（图片只能来自媒体库，地址存不进去）'
      return
    }
    form.mediaId = mediaId
    mediaUrls[mediaId] = url
    message.success('图片已选定')
  } catch (error: any) {
    mediaNote.value = error?.message || '素材编号查询失败'
  } finally {
    mediaPicking.value = false
  }
}

function clearMedia() {
  form.mediaId = null
  mediaNote.value = ''
}

/** 启停走整条 PUT：后端只有这一个写口，这里把原行原样带回去只翻 enabled */
async function toggleEnabled(record: ShowcaseItem) {
  try {
    await portalShowcaseApi.update(record.id, {
      siteId: record.siteId,
      kind: record.kind,
      title: record.title,
      subtitle: record.subtitle,
      body: record.body,
      valueNumber: record.valueNumber,
      valueSuffix: record.valueSuffix,
      mediaId: record.mediaId,
      url: record.url,
      industry: record.industry,
      sortOrder: record.sortOrder,
      enabled: !record.enabled,
      isDemo: record.isDemo
    })
    message.success(record.enabled ? '已停用' : '已启用，门户现在会展示它')
    await loadRows()
  } catch (error: any) {
    message.error(error?.message || '操作失败')
  }
}

/** 翻译成站点启用的另一种语言：目标语言由后端按站点设置算，不在这里猜 */
async function translateShowcase(record: ShowcaseItem) {
  translatingId.value = record.id
  try {
    if (localeFilter.value) {
      await portalTranslationApi.translate('showcase', record.id, localeFilter.value)
    } else {
      await portalTranslationApi.translate('showcase', record.id)
    }
    message.success('译文已生成')
  } catch (error: any) {
    message.error(error?.message || '翻译失败')
  } finally {
    translatingId.value = null
  }
}

async function handleDelete(record: ShowcaseItem) {
  try {
    await portalShowcaseApi.remove(record.id)
    message.success('删除成功')
    await loadRows()
  } catch (error: any) {
    message.error(error?.message || '删除失败')
  }
}

onMounted(async () => {
  // 「示意」口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.showcase.intro']
  robot.announce(
    { key: 'portal.showcase.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await loadKinds()
  await loadSites()
  await loadRows()
})
</script>

<style scoped lang="less">
.showcase-manage-page {
  width: 100%;

  /* 卡片骨架：RecordListPage 的 a-card 收进 .admin-card 的圆角 + 描边（SPEC §3.4） */
  :deep(.ant-card) {
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
  }

  /* 空态彩卡：一句话 + 图标（SPEC §3.3），浅蓝底一块；图标走 ::before，不加 DOM 文字 */
  :deep(.empty-line) {
    padding: var(--admin-space-3) var(--admin-space-2);
    background: var(--admin-info-bg);
    border: 1px solid var(--admin-info-line);
    border-radius: var(--admin-radius-card);

    &::before {
      content: '🖼️';
      display: block;
      margin-bottom: var(--admin-space-1);
      font-size: 28px;
      line-height: 1;
    }
  }

  /* 读数那行收成指标片（主色系）：条数与随栏目联动口径各占一小片 */
  :deep(.record-list-page__count) {
    display: inline-block;
    padding: 4px 10px;
    background: var(--admin-run-bg);
    border-left: 3px solid var(--admin-primary);
    border-radius: 4px;
    font-variant-numeric: var(--admin-font-nums);
  }

  &__orphan {
    color: var(--admin-warning-text);
    margin-bottom: var(--admin-space-1);
  }
}

/**
 * 分类页签（Spec-Q P1 验收那一形）：这七颗原来是裸 <button>，style 块里一行样式都没写，
 * 于是点中哪一颗只剩浏览器默认那一圈灰、字号跟着正文漂。词表来自后端，外观在这里给一份。
 * 圆角 6px 与 theme.ts 的 borderRadius 同值：页签是控件，不是卡片（卡片走 --admin-radius-card）。
 * 批3 分类色片：每一档按序取一支功能色（主/AI/成功/费用循环），色值全走 admin-tokens。
 */
.kind-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--admin-space-1);
  margin-bottom: var(--admin-space-2);
}

.kind-tab {
  padding: 4px var(--admin-space-1);
  font-size: var(--admin-font-size-dense);
  color: var(--chip-color, var(--admin-text-secondary));
  background: var(--chip-bg, transparent);
  border: 1px solid var(--admin-border-soft);
  border-radius: 6px;
  cursor: pointer;

  &.kind-tab--c0 {
    --chip-color: var(--admin-primary);
    --chip-bg: var(--admin-run-bg);
  }

  &.kind-tab--c1 {
    --chip-color: var(--admin-ai-text);
    --chip-bg: var(--admin-ai-bg);
  }

  &.kind-tab--c2 {
    --chip-color: var(--admin-success-text);
    --chip-bg: var(--admin-success-bg);
  }

  &.kind-tab--c3 {
    --chip-color: var(--admin-burn-text);
    --chip-bg: var(--admin-wait-bg);
  }

  &:hover {
    border-color: var(--chip-color, var(--admin-primary));
  }

  &--active {
    font-weight: 600;
    border-color: var(--chip-color, var(--admin-primary));
    background: var(--chip-bg, var(--admin-fill-hover));
  }
}

/* 状态色片：展示中绿 / 已停用灰，语义出处 admin-tokens */
.showcase-status {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 4px;
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
  white-space: nowrap;

  &.is-on {
    color: var(--admin-success-text);
    background: var(--admin-success-bg);
  }

  &.is-off {
    color: var(--admin-text-secondary);
    background: var(--admin-table-header-bg);
  }
}

.showcase-thumb {
  width: 72px;
  height: 44px;
  object-fit: contain;
  border: 1px solid var(--admin-border-soft);
  border-radius: 4px;
  background: var(--admin-table-header-bg);
}

.media-none {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-warning-text);
}

.showcase-title {
  font-weight: 500;
  color: var(--admin-text-primary);
  margin-bottom: 4px;
}

.demo-hint {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-burn-text);
}

.showcase-subtitle {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.showcase-body {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-primary);
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.media-slot {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);
  align-items: flex-start;
}

.media-note {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-warning-text);
  margin: 0;
}

.slot-hint {
  color: var(--admin-danger-text);
  font-size: var(--admin-font-size-caption);
  margin: 0 0 4px;
}

.suffix-input {
  margin-top: var(--admin-space-1);
}

.demo-explain {
  margin-left: var(--admin-space-1);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}
</style>
