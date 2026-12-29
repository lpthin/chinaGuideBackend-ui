<template>
  <!-- SPEC-管理台界面优化 批3：页底 .admin-page + 卡片收进 .admin-card 圆角描边；
       统计读数读不到时整页挂 is-stats-broken，那条读数换成警告色片 -->
  <div class="banner-manage-page admin-page" :class="{ 'is-stats-broken': statsUnreadable }">
    <!-- 「首页顶部那一块」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <record-list-page
      :loading="loading"
      :rows="bannerList"
      :columns="columns"
      :read-failed="readFailed"
      :retry="loadData"
      :empty-line="emptyLine"
      :empty-reason="emptyReason"
      :count-line="countLine"
      can-create
      create-label="新建横幅"
      @create="openCreate"
    >
      <!-- 原来这里是三张渐变统计卡（横幅总数 / 展示中 / 已停用），各带一支写死的渐变色的图标底。
           收成一条读数（Spec-Q §4.1：这四页的卡本来就是这一句话，抄成了卡）。
           「全站 / 本站」两个字是必要的：这一句是不带筛选的三份统计，下面分页里的「共 N 条」是**筛过之后**那一档的数，
           两者不同值时不能让人以为界面自相矛盾。 -->
      <template #filters>
        <a-select
          v-if="siteOptions.length"
          :value="scopedSiteId"
          style="width: 180px; margin-right: 8px"
          placeholder="全部站点"
          allowClear
          @change="onSiteScopeChange"
        >
          <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
            {{ s.name }}{{ s.archived ? '（已归档）' : '' }}
          </a-select-option>
        </a-select>
        <a-select
          v-model:value="queryParams.status"
          style="width: 140px"
          placeholder="选择状态"
          allowClear
          @change="onFilterChange"
        >
          <a-select-option value="ENABLED">展示中</a-select-option>
          <a-select-option value="DISABLED">已停用</a-select-option>
        </a-select>
        <content-locale-filter
          v-if="siteOptions.length && scopedSiteId"
          :site-id="scopedSiteId ?? null"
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
          <a-button type="primary" @click="openCreate">
            <template #icon><PlusOutlined /></template>
            新建横幅
          </a-button>
        </a-space>
      </template>

      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'image'">
          <div class="banner-media">
            <img
              v-if="bannerThumb(record)"
              :src="bannerThumb(record)"
              class="banner-thumbnail"
              @error="handleImageError"
            />
            <video
              v-else-if="isVideoBanner(record) && record.videoUrl"
              :src="record.videoUrl"
              class="banner-thumbnail"
              muted
              preload="metadata"
            ></video>
            <span v-else class="banner-missing">{{ isVideoBanner(record) ? '未配视频' : '未配图' }}</span>
            <span v-if="isVideoBanner(record)" class="banner-media__badge">视频</span>
          </div>
        </template>
        <template v-if="column.key === 'title'">
          <div class="banner-title">
            {{ record.titleInLocale || record.title }}
            <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
            <DemoFlag :is-demo="record.isDemo" />
          </div>
          <div class="banner-subtitle" v-if="record.subtitle">{{ record.subtitle }}</div>
          <div class="banner-subtitle" v-if="record.linkUrl">跳转到 {{ record.linkUrl }}</div>
        </template>
        <template v-if="column.key === 'status'">
          <span class="banner-status" :class="record.status === 'ENABLED' ? 'is-on' : 'is-off'">
            {{ getStatusText(record.status) }}
          </span>
        </template>
        <template v-if="column.key === 'createdAt'">
          {{ formatDateTime(record.createdAt) }}
        </template>
        <template v-if="column.key === 'updatedAt'">
          {{ formatDateTime(record.updatedAt) }}
        </template>
        <template v-if="column.key === 'actions'">
          <a-space>
            <a-button
              type="link"
              size="small"
              :loading="translatingId === record.id"
              @click="translateBanner(record)"
            >翻译</a-button>
            <a-button type="link" size="small" @click="handlePreview(record)">预览</a-button>
            <a-button type="link" size="small" @click="openEdit(record)">编辑</a-button>
            <a-button v-if="record.status !== 'ENABLED'" type="link" size="small" @click="toggleStatus(record, true)">上架</a-button>
            <a-button v-else type="link" size="small" @click="toggleStatus(record, false)">下架</a-button>
            <a-popconfirm
              title="确定要删除这个横幅吗？"
              @confirm="handleDelete(record.id)"
            >
              <a-button type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>

      <template #footer>
        <a-pagination
          v-model:current="pagination.page"
          v-model:page-size="pagination.size"
          :total="pagination.total"
          :show-size-changer="true"
          :show-quick-jumper="true"
          :page-size-options="['10', '20', '50']"
          @change="loadData"
          @showSizeChange="handleSizeChange"
          :show-total="(total: number) => `共 ${total} 条`"
        />
      </template>
    </record-list-page>

    <a-modal v-model:open="previewVisible" title="预览横幅" width="860px" :footer="null">
      <div v-if="previewBanner" class="banner-preview">
        <!-- 真正的版式预览：挂门户同一个区块组件（轮播/整屏/视频各自取第一条），
             舞台压到 380px 高，看清文案落位与暗角，不再是「一张图 + 几行字」 -->
        <div v-if="!previewMissing" class="banner-preview-stage">
          <BannerVideoBlock
            v-if="previewIsVideo"
            :block-props="{ items: previewItems, fullScreen: false, overlay: 35, showControls: true }"
            :shell="null"
          />
          <BannerHeroBlock
            v-else
            :block-props="{ items: previewItems, fullScreen: false, textAlign: 'left' }"
            :shell="null"
          />
        </div>
        <p v-else class="banner-missing">
          {{ previewIsVideo ? '这条横幅还没有配视频，门户上不会显示出来。' : '这条横幅还没有配图，门户上不会显示出来。' }}
        </p>
        <div class="banner-preview-meta">
          <p>
            类型: {{ previewIsVideo ? '视频横幅' : '图片横幅' }}
            <span v-if="previewIsVideo && !previewBanner.posterUrl" class="banner-missing">
              没有封面：弱网或系统开了「减少动态效果」时只剩深色底
            </span>
          </p>
          <p>跳转链接: <a v-if="previewBanner.linkUrl" :href="previewBanner.linkUrl" target="_blank">{{ previewBanner.linkUrl }}</a><span v-else>不跳转</span></p>
          <p>排序: {{ previewBanner.sort }}</p>
          <p>状态: {{ getStatusText(previewBanner.status) }}</p>
        </div>
      </div>
    </a-modal>

    <a-modal
      v-model:open="formVisible"
      :title="editingId ? '编辑横幅' : '新建横幅'"
      width="640px"
      :confirm-loading="saving"
      @ok="handleSave"
    >
      <a-form :model="form" layout="vertical">
        <a-form-item label="横幅类型">
          <a-radio-group v-model:value="form.mediaType" button-style="solid">
            <a-radio-button value="IMAGE">图片横幅</a-radio-button>
            <a-radio-button value="VIDEO">视频横幅</a-radio-button>
          </a-radio-group>
          <p class="banner-form-hint">
            {{ isVideoForm
              ? '视频横幅：用一支视频铺首屏；封面是弱网、系统开了「减少动态效果」时的兜底。'
              : '图片横幅：一张整屏主视觉图，配上标题、描述和按钮。' }}
          </p>
        </a-form-item>
        <a-form-item v-if="!isVideoForm" label="主图" required>
          <MediaImagePicker v-model="form.imageUrl" placeholder="从素材库挑一张，或粘贴已有图片地址" />
        </a-form-item>
        <a-form-item v-else label="视频" required>
          <MediaImagePicker
            v-model="form.videoUrl"
            file-type="video"
            placeholder="从素材库挑一条 mp4/webm，或粘贴外链"
          />
        </a-form-item>
        <a-form-item v-if="isVideoForm" label="视频封面">
          <MediaImagePicker v-model="form.posterUrl" placeholder="可选；挑一张图当视频加载前、弱网时的封面" />
        </a-form-item>
        <a-form-item label="主标题" :required="!isVideoForm">
          <a-input v-model:value="form.title" placeholder="一句话说清这条横幅想表达什么" />
        </a-form-item>
        <a-form-item label="眉标">
          <a-input v-model:value="form.eyebrow" placeholder="可选；标题上方的小字，如「企业官网 · AI 内容 · GEO」" />
        </a-form-item>
        <a-form-item label="副标题">
          <a-input v-model:value="form.subtitle" placeholder="可选，补充一句具体信息" />
        </a-form-item>
        <a-form-item label="描述">
          <a-textarea v-model:value="form.description" :rows="2" placeholder="可选，会显示在横幅上的一段话" />
        </a-form-item>
        <a-form-item label="主按钮文案">
          <a-input v-model:value="form.ctaText" placeholder="如「立即咨询」；留空则不显示按钮" />
        </a-form-item>
        <a-form-item label="主按钮链接">
          <a-input v-model:value="form.linkUrl" placeholder="按钮/整张横幅点击后去哪；留空表示不跳转" />
        </a-form-item>
        <a-form-item label="次级按钮文案">
          <a-input v-model:value="form.secondaryCtaText" placeholder="可选；首页整屏主视觉的第二个描边按钮，如「看三条交付线」" />
        </a-form-item>
        <a-form-item label="次级按钮链接">
          <a-input v-model:value="form.secondaryLinkUrl" placeholder="可选；次级按钮点击后去哪" />
        </a-form-item>
        <a-form-item label="底部说明">
          <a-input v-model:value="form.note" placeholder="可选；按钮下方的一行小字，如「郑州本地团队 · 支持远程沟通」" />
        </a-form-item>
        <p class="banner-form-hint">
          眉标在所有横幅版式都会显示；次级按钮和底部说明仅首页「整屏主视觉」版式读取。
        </p>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="排序">
              <a-input-number v-model:value="form.sortOrder" :min="0" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
} from '@ant-design/icons-vue'
import { bannerApi } from '../../api/portal'
import { portalSitesApi } from '../../api/portalSites'
import { portalTranslationApi } from '../../api/portalTranslations'
import type { Banner, BannerForm, BannerQuery } from '../../types/portal'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
import { localeStateText } from '../../utils/localeStamps'
import { describeHttpError } from '../../api/http'
import RecordListPage from '../../components/RecordListPage.vue'
import { formatDateTime, formatNumber } from '../../utils/format'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import DemoFlag from '../../components/DemoFlag.vue'
import MediaImagePicker from '../../components/MediaImagePicker.vue'
// 预览用门户自己的区块组件：后台看到的版式与访客页同一份实现，不另画一遍假图
import BannerHeroBlock from '../../portal/blocks/BannerHeroBlock.vue'
import BannerVideoBlock from '../../portal/blocks/BannerVideoBlock.vue'
import { logError } from '../../utils/errorLog'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

/**
 * 独立页（菜单隐藏，由「内容工作台」的首页横幅行跳进来）：页头照常画；
 * 站点读地址里的 `?site=`，没给就是「这一家全部站点」。
 *
 * 横幅按站点归属是 2026-12 导航收口定下的口径：历史 `site_id` 为空的行保留、视为全租户共用
 * （后端 `siteScope` 的 null 兼容），新横幅写当前站点，不做一次性清洗。
 */
const route = useRoute()
const router = useRouter()
const scopedSiteId = computed<number | undefined>(() => {
  const raw = route.query.site
  const value = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isInteger(value) && value > 0 ? value : undefined
})

/** 站点下拉：与「内容工作台」跳转口径共用 ?site=，在这里也能直接切换站点维度 */
const siteOptions = ref<Array<{
  id: number
  name: string
  archived?: boolean
  defaultLocale?: string
  enabledLocales?: string[]
}>>([])

/** 查看语言（站点内）；未选语言时保持旧列表口径，选了才按语言/四态过滤 */
const localeFilter = ref('')
const translationStateFilter = ref('ok')
const localeSummary = ref<Record<string, number>>({})

const currentSiteLocale = computed(() => {
  const site = siteOptions.value.find(s => s.id === scopedSiteId.value)
  const enabled = site?.enabledLocales ?? []
  return { defaultLocale: site?.defaultLocale || enabled[0] || '', enabledLocales: enabled }
})

function onLocaleChange(value: string) {
  localeFilter.value = value || ''
  translationStateFilter.value = 'ok'
  pagination.page = 1
  loadData()
  loadStats()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  pagination.page = 1
  loadData()
}

function onFilterChange() {
  pagination.page = 1
  loadData()
}

async function loadSiteOptions() {
  try {
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows
      .filter((s: any) => s?.id != null)
      .map((s: any) => {
        const enabledLocales = Array.isArray(s.enabledLocales)
          ? s.enabledLocales.map((x: any) => String(x).trim()).filter(Boolean)
          : String(s.enabledLocales || '').split(',').map((x: string) => x.trim()).filter(Boolean)
        return {
          id: Number(s.id),
          name: String(s.name || s.code || s.id),
          archived: s.status === 'archived' || s.isArchived === true,
          defaultLocale: String(s.defaultLocale || enabledLocales[0] || '').trim(),
          enabledLocales,
        }
      })
  } catch {
    // 站点清单只是辅助筛选项，读不到就不显示下拉，不挡主列表
  }
}

function onSiteScopeChange(value: number | undefined) {
  const query: Record<string, any> = { ...route.query }
  if (value) query.site = String(value)
  else delete query.site
  router?.replace?.({ query })
}

watch(scopedSiteId, () => {
  pagination.page = 1
  // 换站点时旧语言可能不在新站启用清单里，回到「全部语言」由用户重选
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  loadData()
  loadStats()
})

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const loading = ref(false)
const saving = ref(false)
const translatingId = ref<number | null>(null)
const bannerList = ref<Banner[]>([])
/** 空的那一发后端答了哪一种空：读不到 / 查过了没有 / 翻过头（M-P73） */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const statsFailed = ref(false)
/** 读不到这一家时统计数摆「—」：摆 0 等于说「这一家一条都没有」 */
const statsUnreadable = computed(
  () => !!readFailed.value || statsFailed.value || emptyReason.value === 'NOT_VISIBLE'
)
/** 统计跟着站点走：有站点时这三份数只数这一站，没有时才是全站 */
const scopeLabel = computed(() => (scopedSiteId.value !== undefined ? '本站横幅' : '全站横幅'))
/** 那条读数：三份统计没读回来时说明明「没读回来」，不能留三个 0 在屏上（0 是说「一条都没有」） */
const countLine = computed(() => {
  if (statsUnreadable.value) return `${scopeLabel.value}的总数、展示中、已停用：这三个数没读回来，不是 0`
  return `${scopeLabel.value}：共 ${formatNumber(stats.totalBanners)} 条，展示中 ${formatNumber(stats.enabledCount)} 条，已停用 ${formatNumber(stats.disabledCount)} 条`
})
const previewVisible = ref(false)
const previewBanner = ref<Banner | null>(null)
const previewIsVideo = computed(() => (previewBanner.value?.mediaType || 'IMAGE') === 'VIDEO')
const previewMissing = computed(() => {
  const banner = previewBanner.value
  if (!banner) return false
  return previewIsVideo.value ? !banner.videoUrl?.trim() : !banner.imageUrl?.trim()
})
/** 预览条目按门户 BannerItem 的键名整理：区块组件走同一套 bannerSlides 映射 */
const previewItems = computed(() => {
  const banner = previewBanner.value
  if (!banner) return []
  return [{
    id: banner.id,
    title: banner.title,
    subtitle: banner.subtitle,
    eyebrow: banner.eyebrow,
    imageUrl: banner.imageUrl,
    videoUrl: banner.videoUrl,
    posterUrl: banner.posterUrl,
    linkUrl: banner.linkUrl,
    mediaType: banner.mediaType || 'IMAGE',
    description: banner.description,
    ctaText: banner.ctaText,
    secondaryCtaText: banner.secondaryCtaText,
    secondaryLinkUrl: banner.secondaryLinkUrl,
    note: banner.note,
  }]
})
const formVisible = ref(false)
const editingId = ref<number | null>(null)

// 后端 portal_banner 只有 ENABLED / DISABLED 两态，门户聚合查询只取 ENABLED；
// 两态各一片色（上/下架），色值全部走 admin-tokens（SPEC §3.1）
function getStatusText(status: string): string {
  if (status === 'ENABLED') return '展示中'
  if (status === 'DISABLED') return '已停用'
  return status
}

const stats = reactive({
  totalBanners: 0,
  enabledCount: 0,
  disabledCount: 0,
})

const queryParams = reactive({
  status: undefined as string | undefined,
})

const pagination = reactive({
  page: 1,
  size: 20,
  total: 0,
})

const columns = [
  { title: '媒体', key: 'image', width: 140 },
  { title: '标题', key: 'title', width: 320 },
  { title: '排序', dataIndex: 'sort', key: 'sort', width: 80, align: 'center' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '更新时间', dataIndex: 'updatedAt', key: 'updatedAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 240 },
]

const emptyForm = (): BannerForm => ({
  title: '',
  subtitle: '',
  eyebrow: '',
  mediaType: 'IMAGE',
  imageUrl: '',
  videoUrl: '',
  posterUrl: '',
  ctaText: '',
  secondaryCtaText: '',
  secondaryLinkUrl: '',
  note: '',
  linkUrl: '',
  sortOrder: 0,
  description: '',
  // 新横幅写当前站点；历史空行只在编辑时原样带回 null，不借编辑之手清洗
  siteId: scopedSiteId.value,
})

const form = reactive<BannerForm>(emptyForm())

const isVideoForm = computed(() => form.mediaType === 'VIDEO')

/** 列表缩略图：视频优先用封面，没有封面退回 imageUrl（历史图当兜底） */
function isVideoBanner(record: Banner): boolean {
  return (record.mediaType || 'IMAGE') === 'VIDEO'
}

function bannerThumb(record: Banner): string {
  return isVideoBanner(record) ? (record.posterUrl || record.imageUrl || '') : (record.imageUrl || '')
}

function handleImageError(event: Event) {
  (event.target as HTMLImageElement).style.display = 'none'
}

function handlePreview(record: Banner) {
  previewBanner.value = record
  previewVisible.value = true
}

function openCreate() {
  editingId.value = null
  Object.assign(form, emptyForm())
  formVisible.value = true
}

function openEdit(record: Banner) {
  editingId.value = record.id
  Object.assign(form, {
    title: record.title ?? '',
    subtitle: record.subtitle ?? '',
    eyebrow: record.eyebrow ?? '',
    mediaType: record.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE',
    imageUrl: record.imageUrl ?? '',
    videoUrl: record.videoUrl ?? '',
    posterUrl: record.posterUrl ?? '',
    ctaText: record.ctaText ?? '',
    secondaryCtaText: record.secondaryCtaText ?? '',
    secondaryLinkUrl: record.secondaryLinkUrl ?? '',
    note: record.note ?? '',
    linkUrl: record.linkUrl ?? '',
    sortOrder: record.sort ?? 0,
    description: record.description ?? '',
    // 历史空 site_id（全租户共用）编辑后仍是空：清洗不在这一屏悄悄做
    siteId: record.siteId ?? null,
  })
  formVisible.value = true
}

async function handleSave() {
  const isVideo = form.mediaType === 'VIDEO'
  if (isVideo && !form.videoUrl?.trim()) {
    message.warning('视频横幅必须有视频，否则门户上是一片空白')
    return
  }
  if (!isVideo && !form.imageUrl?.trim()) {
    message.warning('图片横幅必须有主图，否则门户上是一片空白')
    return
  }
  if (!isVideo && !form.title?.trim()) {
    message.warning('图片横幅要填主标题，否则门户上只剩一张裸图')
    return
  }
  saving.value = true
  try {
    const payload: BannerForm = {
      ...form,
      mediaType: isVideo ? 'VIDEO' : 'IMAGE',
      linkType: form.linkUrl?.trim() ? 'URL' : 'NONE',
    }
    if (editingId.value) {
      await bannerApi.update(editingId.value, payload)
      message.success('横幅已更新')
    } else {
      await bannerApi.create(payload)
      message.success('横幅已保存，点「上架」后门户才会展示')
    }
    formVisible.value = false
    await loadData()
  } catch (error: any) {
    message.error(error?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(record: Banner, toEnabled: boolean) {
  try {
    await (toEnabled ? bannerApi.enable(record.id) : bannerApi.disable(record.id))
    record.status = toEnabled ? 'ENABLED' : 'DISABLED'
    message.success(toEnabled ? '已上架，门户现在会展示它' : '已下架')
    loadStats()
  } catch (error: any) {
    message.error(error?.message || '操作失败')
  }
}

/** 翻译成站点启用的另一种语言：目标语言由后端按站点设置算，不在这里猜 */
async function translateBanner(record: Banner) {
  translatingId.value = record.id
  try {
    await portalTranslationApi.translate('banner', record.id)
    message.success('译文已生成')
  } catch (error: any) {
    message.error(error?.message || '翻译失败')
  } finally {
    translatingId.value = null
  }
}

async function handleDelete(id: number) {
  try {
    await bannerApi.delete(id)
    message.success('删除成功')
    await loadData()
  } catch (error: any) {
    message.error(error?.message || '删除失败')
  }
}

async function loadData() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const localeMode = !!scopedSiteId.value && !!localeFilter.value
    const params: BannerQuery = {
      page: pagination.page,
      size: pagination.size,
      status: queryParams.status || undefined,
      siteId: scopedSiteId.value,
      ...(localeMode ? { locale: localeFilter.value, translationState: translationStateFilter.value || 'ok' } : {}),
    }
    const result = await bannerApi.list(params)
    bannerList.value = result.records || []
    pagination.total = result.total || 0
    localeSummary.value = localeMode ? ((result as any).translationSummary || {}) : {}
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.page)) {
      pagination.page = 1
      await loadData()
      message.info(JUMP_BACK_NOTICE)
      return
    }
    loadStats()
  } catch (error: any) {
    bannerList.value = []
    pagination.total = 0
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function loadStats() {
  try {
    const [all, enabled, disabled] = await Promise.all([
      bannerApi.list({ page: 1, size: 1, siteId: scopedSiteId.value }),
      bannerApi.list({ page: 1, size: 1, status: 'ENABLED', siteId: scopedSiteId.value }),
      bannerApi.list({ page: 1, size: 1, status: 'DISABLED', siteId: scopedSiteId.value }),
    ])
    stats.totalBanners = all.total || 0
    stats.enabledCount = enabled.total || 0
    stats.disabledCount = disabled.total || 0
    statsFailed.value = false
  } catch (error) {
    statsFailed.value = true
    logError('portal/banner-manage-view', '加载统计数据失败:', error)
  }
}

function handleSizeChange(_current: number, size: number) {
  pagination.page = 1
  pagination.size = size
  loadData()
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.banners.intro']
  robot.announce(
    { key: 'page.banners.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadSiteOptions()
  loadData()
})
</script>

<style scoped lang="less">
.locale-state-inline {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 18px;
  color: #1d39c4;
  background: rgba(29, 57, 196, 0.08);
}

.banner-manage-page {
  width: 100%;

  /* 卡片骨架：RecordListPage 的 a-card 收进 .admin-card 的圆角 + 描边（SPEC §3.4） */
  :deep(.ant-card) {
    border: 1px solid var(--admin-border-soft);
    border-radius: var(--admin-radius-card);
  }

  /* 空态彩卡：一句话 + 图标（SPEC §3.3 空态引导），浅蓝底一块，不再是一片灰字。
     图标用 ::before 画，不往 DOM 里加文字——守卫测试按 textContent 逐字比空态原话 */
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

  /* 那条全站读数收成指标片：正常是主色系，统计没读回来时换警告色（0 是谎报的那句话还在） */
  :deep(.record-list-page__count) {
    display: inline-block;
    padding: 4px 10px;
    background: var(--admin-run-bg);
    border-left: 3px solid var(--admin-primary);
    border-radius: 4px;
    font-variant-numeric: var(--admin-font-nums);
  }

  &.is-stats-broken :deep(.record-list-page__count) {
    background: var(--admin-wait-bg);
    border-left-color: var(--admin-warning-text);
    color: var(--admin-warning-text);
  }
}

/* 状态色片：上架绿 / 下架灰，语义出处 admin-tokens（--admin-success / 表头灰） */
.banner-status {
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

.banner-thumbnail {
  width: 110px;
  height: 55px;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid var(--admin-border-soft);
}

.banner-media {
  position: relative;
  display: inline-block;
  line-height: 0;

  .banner-thumbnail {
    display: block;
  }
}

/* 视频角标：列表里一眼分清「这是视频」还是「这是图」，不用点开预览才知道 */
.banner-media__badge {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 0 6px;
  border-radius: 3px;
  background: rgba(6, 12, 10, 0.72);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
}

.banner-form-hint {
  margin: 6px 0 0;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.banner-title {
  font-weight: 500;
  color: var(--admin-text-primary);
  margin-bottom: 4px;
}

.banner-subtitle {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.banner-missing {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-warning-text);
}

.banner-preview {
  text-align: center;
}

.banner-preview-stage {
  position: relative;
  height: 380px;
  overflow: hidden;
  border-radius: 8px;
  background: #060c0a;
  text-align: left;

  /* 门户区块是照整屏写的（78vh / 100svh），后台预览把舞台压到 380px：
     只覆盖高度与文案内边距，颜色、暗角、排版仍由组件自己那份样式决定 */
  :deep(.pb-banner) {
    height: 100%;
    min-height: 0 !important;
  }

  :deep(.pb-banner__slide) {
    height: 100%;
    min-height: 0 !important;
  }

  :deep(.pb-banner__hero) {
    padding: 40px 32px !important;
  }

  :deep(.pb-banner__title) {
    font-size: 30px !important;
  }
}

.banner-preview-meta {
  margin-top: 16px;
  text-align: left;

  p {
    margin: 4px 0;
  }
}
</style>
