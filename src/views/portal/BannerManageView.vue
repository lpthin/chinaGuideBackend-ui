<template>
  <!-- 全站 UI 升级 Spec v1.1（横幅 · G 资产画廊）：页头与内容卡骨架仍走 RecordListPage，
       列表铺成横向预览卡（缩略图、标题、跳转、排序、上线开关），新建/编辑进右侧 420px 抽屉。
       统计读数读不到时整页挂 is-stats-broken，那条读数换成警告色片 -->
  <div class="banner-manage-page admin-page" :class="{ 'is-stats-broken': statsUnreadable }">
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
      <template #notice>
        <!-- 顶部提示：这一屏是门户首页顶部（首屏），不是栏目里的内容位 -->
        <div class="banner-scope-hint">
          <span class="banner-scope-hint__tag">首页首屏</span>
          <span class="banner-scope-hint__text">这一屏维护的是门户首页顶部那一块：访客第一眼看到的就是这里的横幅；保存后点「上架」，门户才会展示。</span>
        </div>
      </template>

      <!-- 读数收成一条（Spec-Q §4.1：这四页的卡本来就是这一句话，抄成了卡）。
           「全站 / 本站」两个字是必要的：这一句是不带筛选的三份统计，下面分页里的「共 N 条」是**筛过之后**那一档的数，
           两者不同值时不能让人以为界面自相矛盾。 -->
      <template #filters>
        <a-select
          v-if="siteOptions.length"
          :value="scopedSiteId"
          class="banner-filter-select"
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
          class="banner-filter-select banner-filter-select--status"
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
          <a-button type="primary" class="banner-create-primary" @click="openCreate">
            <template #icon><PlusOutlined /></template>
            新建横幅
          </a-button>
        </a-space>
      </template>

      <!-- 一列「卡片」承载整条横幅：a-table 仍是同一份 DataTable（加载 / 空 / 错三态不动），
           列壳由样式铺成横向预览卡（缩略图、标题、跳转、排序、上线开关） -->
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'card'">
          <article
            class="banner-card"
            :class="{
              'is-off': record.status !== 'ENABLED',
              'is-dragging': dragId === record.id,
              'is-drop-target': dragOverId === record.id && dragId !== null && dragId !== record.id,
            }"
            @dragover.prevent="onDragOver(record)"
            @drop.prevent="onDrop(record)"
          >
            <!-- 拖动把手：按住上下拖，松手后按新顺序把排序值写回后端（键盘走编辑抽屉里的「排序」） -->
            <span
              class="banner-drag-handle"
              draggable="true"
              aria-hidden="true"
              title="按住拖动调整顺序"
              @dragstart="onDragStart(record, $event)"
              @dragend="onDragEnd"
            >
              <HolderOutlined />
            </span>

            <div class="banner-media">
              <img
                v-if="bannerThumb(record)"
                :src="bannerThumb(record)"
                class="banner-thumbnail"
                draggable="false"
                @error="handleImageError"
              />
              <video
                v-else-if="isVideoBanner(record) && record.videoUrl"
                :src="record.videoUrl"
                class="banner-thumbnail"
                muted
                preload="metadata"
              ></video>
              <span v-else class="banner-missing banner-missing--placeholder">{{ isVideoBanner(record) ? '未配视频' : '未配图' }}</span>
              <span v-if="isVideoBanner(record)" class="banner-media__badge">视频</span>
            </div>

            <div class="banner-card__body">
              <div class="banner-title">
                {{ record.titleInLocale || record.title }}
                <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
                <DemoFlag :is-demo="record.isDemo" />
                <span class="banner-status" :class="record.status === 'ENABLED' ? 'is-on' : 'is-off'">
                  {{ getStatusText(record.status) }}
                </span>
              </div>
              <div class="banner-subtitle" v-if="record.subtitle">{{ record.subtitle }}</div>
              <div class="banner-subtitle" v-if="record.linkUrl">跳转到 {{ record.linkUrl }}</div>
              <div class="banner-card__meta">
                <span class="banner-meta-item">排序 {{ record.sort }}</span>
                <span v-if="record.eyebrow" class="banner-meta-item">眉标 {{ record.eyebrow }}</span>
                <span class="banner-meta-item">更新 {{ formatDateTime(record.updatedAt) }}</span>
              </div>
            </div>

            <div class="banner-card__side" @click.stop>
              <a-switch
                :checked="record.status === 'ENABLED'"
                size="small"
                :aria-label="record.status === 'ENABLED' ? '下架' : '上架'"
                :title="record.status === 'ENABLED' ? '下架' : '上架'"
                @click.stop
                @update:checked="onToggleStatus(record, $event)"
              />
              <div class="banner-card__actions">
                <a-button
                  type="link"
                  size="small"
                  :loading="translatingId === record.id"
                  :disabled="translatingId === record.id"
                  @click="translateBanner(record)"
                >翻译</a-button>
                <a-button type="link" size="small" @click="handlePreview(record)">预览</a-button>
                <a-button type="link" size="small" @click="openEdit(record)">编辑</a-button>
                <a-button type="link" size="small" danger @click="askDelete(record)">删除</a-button>
              </div>
            </div>
          </article>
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

    <!-- 新建 / 编辑横幅：图片、文案、跳转都收进右侧 420px 玻璃抽屉（Spec v1.1 横幅收纳） -->
    <UiDrawer
      v-model:open="formVisible"
      :title="editingId ? '编辑横幅' : '新建横幅'"
      :width="420"
    >
      <a-form :model="form" layout="vertical" class="banner-form">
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
      <template #footer>
        <a-button @click="formVisible = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="handleSave">保存</a-button>
      </template>
    </UiDrawer>

    <!-- 下架确认：居中玻璃 Sheet（上架是直接生效的动作，不拦） -->
    <UiSheet
      v-model:open="offlineSheetOpen"
      title="下架横幅"
      confirm-text="下架"
      @confirm="confirmOffline"
    >
      <p class="sheet-text">确定要把这条横幅下架吗？下架后门户首页不再展示它，随时可以再上架。</p>
      <p v-if="pendingOffline" class="sheet-note">即将下架：{{ pendingOffline.titleInLocale || pendingOffline.title }}</p>
    </UiSheet>

    <!-- 删除确认：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除横幅"
      confirm-text="删除"
      @confirm="confirmDelete"
    >
      <p class="sheet-text">确定要删除这个横幅吗？</p>
      <p v-if="pendingDelete" class="sheet-note">即将删除：{{ pendingDelete.titleInLocale || pendingDelete.title }}</p>
      <p class="sheet-text">删除后门户首页不再展示这条横幅，且无法恢复。</p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  HolderOutlined,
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
import { UiDrawer, UiSheet } from '../../components/ui'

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
// 两态各一片色（上/下架），色值全部走 --ui-* 令牌（Spec §3.1）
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

/**
 * 一列「卡片」承载整条横幅：a-table 仍是同一份 DataTable（加载 / 空 / 错三态不动），
 * 列壳由样式铺成横向预览卡（缩略图、标题、跳转、排序、上线开关）。
 */
const columns = [
  { title: '', key: 'card' },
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

async function toggleStatus(record: Banner, toEnabled: boolean): Promise<boolean> {
  try {
    await (toEnabled ? bannerApi.enable(record.id) : bannerApi.disable(record.id))
    record.status = toEnabled ? 'ENABLED' : 'DISABLED'
    message.success(toEnabled ? '已上架，门户现在会展示它' : '已下架')
    loadStats()
    return true
  } catch (error: any) {
    message.error(error?.message || '操作失败')
    return false
  }
}

// ---------- 上架 / 下架：上架直接生效，下架走居中 Sheet 确认（Spec v1.1 横幅收纳） ----------
const offlineSheetOpen = ref(false)
const pendingOffline = ref<Banner | null>(null)

/** 上线开关：打开 = 上架（直接生效）；关上 = 先弹确认 Sheet，确认后才真下架 */
function onToggleStatus(record: Banner, checked: boolean | string | number) {
  if (!checked) {
    pendingOffline.value = record
    offlineSheetOpen.value = true
    return
  }
  void toggleStatus(record, true)
}

async function confirmOffline() {
  const target = pendingOffline.value
  if (!target) return
  const ok = await toggleStatus(target, false)
  if (!ok) return
  offlineSheetOpen.value = false
  pendingOffline.value = null
}

// ---------- 删除：走居中 Sheet 确认 ----------
const deleteSheetOpen = ref(false)
const pendingDelete = ref<Banner | null>(null)

function askDelete(record: Banner) {
  pendingDelete.value = record
  deleteSheetOpen.value = true
}

function confirmDelete() {
  const target = pendingDelete.value
  if (!target) return
  void handleDelete(target.id)
}

// ---------- 拖动排序 ----------
const dragId = ref<number | null>(null)
const dragOverId = ref<number | null>(null)
const reordering = ref(false)

function onDragStart(record: Banner, event: DragEvent) {
  if (reordering.value) return
  dragId.value = record.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    // 不给 data 的话 Firefox 根本不起拖
    event.dataTransfer.setData('text/plain', String(record.id))
  }
}

function onDragOver(record: Banner) {
  if (dragId.value === null || dragId.value === record.id) return
  if (dragOverId.value !== record.id) dragOverId.value = record.id
}

function onDrop(record: Banner) {
  const fromId = dragId.value
  dragId.value = null
  dragOverId.value = null
  if (fromId === null || fromId === record.id) return
  void applyReorder(fromId, record.id)
}

function onDragEnd() {
  dragId.value = null
  dragOverId.value = null
}

/** 行 → 更新载荷：与编辑抽屉提交的是同一套字段（含历史空 siteId 原样带回、linkType 按链接有无算） */
function bannerFormOf(record: Banner, sortOrder: number): BannerForm {
  return {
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
    sortOrder,
    description: record.description ?? '',
    siteId: record.siteId ?? null,
    linkType: record.linkUrl?.trim() ? 'URL' : 'NONE',
  }
}

/**
 * 排序落盘：后端没有独立的排序接口，只走现有整条更新口（PUT /portal/banners/:id）。
 * 新排序值沿用这一页原有那组数字按新顺序重发（数字小的排前面）；若这一页的排序值分不出先后
 * （例如全是默认 0），按「页码 × 每页条数 + 位次」重排。只发真正变了的那几行，任一发失败就重读回真实顺序。
 */
async function applyReorder(fromId: number, toId: number) {
  if (reordering.value) return
  const rows = [...bannerList.value]
  const from = rows.findIndex(row => row.id === fromId)
  const to = rows.findIndex(row => row.id === toId)
  if (from < 0 || to < 0 || from === to) return
  const [moved] = rows.splice(from, 1)
  rows.splice(to, 0, moved)

  const existing = bannerList.value.map(row => Number(row.sort) || 0).sort((a, b) => a - b)
  const strictlyOrdered = existing.length > 1 && existing.every((value, index) => index === 0 || value > existing[index - 1])
  const base = (pagination.page - 1) * pagination.size
  const sortAt = (index: number) => (strictlyOrdered ? existing[index] : base + index + 1)
  const changes = rows
    .map((row, index) => ({ row, sortOrder: sortAt(index) }))
    .filter(({ row, sortOrder }) => sortOrder !== (Number(row.sort) || 0))
  if (!changes.length) return

  reordering.value = true
  try {
    for (const { row, sortOrder } of changes) {
      await bannerApi.update(row.id, bannerFormOf(row, sortOrder))
    }
    message.success('排序已保存')
    await loadData()
  } catch (error: any) {
    message.error(error?.message || '排序保存失败')
    await loadData()
  } finally {
    reordering.value = false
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
    deleteSheetOpen.value = false
    pendingDelete.value = null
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
.banner-manage-page {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  /* 内容卡骨架：RecordListPage 的 a-card 是纯白不透明的内容卡（--ui-surface、不模糊） */
  :deep(.record-list-page .ant-card) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.record-list-page .ant-card-head) {
    border-bottom-color: var(--ui-hairline);
  }

  /* 工具条：玻璃只给工具控件（--ui-glass-nav-*），内容卡保持纯白 */
  :deep(.admin-filter-bar) {
    margin-bottom: var(--ui-gap);
    padding: 8px 10px;
    background: var(--ui-glass-nav-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  }

  /* 空态：一句话（图标由 EmptyListHint 自己画），纯白卡片里的浅底块。
     不往 ::before 里塞表情——那会和组件自带的 SVG 图标叠成两个。 */
  :deep(.empty-line) {
    padding: 16px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface-subtle);
    border: 1px dashed var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  /* 读数那一句收成指标片（主色系）：全站 / 本站与三档统计；读不到时换警告色（0 是谎报的那句话还在） */
  :deep(.record-list-page__count) {
    display: inline-block;
    margin: 0 0 var(--ui-gap);
    padding: 4px 10px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    background: var(--ui-accent-soft);
    border-left: 3px solid var(--ui-accent);
    border-radius: var(--ui-radius-sm);
    font-variant-numeric: tabular-nums;
  }

  &.is-stats-broken :deep(.record-list-page__count) {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 10%, transparent);
    border-left-color: var(--ui-orange-text);
  }

  /* 一张表仍由 DataTable 管三态与横向滚动；这里把每一行铺成一张横向预览卡 */
  :deep(.ant-table) {
    background: transparent;
  }

  :deep(.ant-table-container) {
    border: 0;
  }

  :deep(.ant-table table) {
    display: block;
  }

  :deep(.ant-table-thead) {
    display: none;
  }

  :deep(.ant-table-tbody) {
    display: flex;
    flex-direction: column;
    gap: var(--ui-gap);
  }

  :deep(.ant-table-tbody > tr.ant-table-row) {
    display: block;
    min-width: 0;
    background: transparent;
  }

  :deep(.ant-table-tbody > tr.ant-table-row > td) {
    display: block;
    padding: 0;
    background: transparent;
    border: 0;
  }

  :deep(.ant-table-tbody > tr.ant-table-placeholder) {
    display: block;
  }
}

/* 顶部提示：这一屏是门户首页顶部（首屏） */
.banner-scope-hint {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
}

.banner-scope-hint__tag {
  flex: none;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  line-height: 20px;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.banner-scope-hint__text {
  min-width: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 工具条里的两个下拉：宽度定在类上，不往模板里塞内联 style */
.banner-filter-select {
  width: 180px;

  &--status {
    width: 140px;
  }
}

.banner-create-primary.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

/* 横向预览卡：缩略图 / 标题与跳转 / 排序与状态 / 上线开关与行操作 */
.banner-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  animation: banner-card-in 0.26s var(--ui-ease-spring);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    border-color var(--ui-dur-fast) ease,
    opacity var(--ui-dur-fast) ease;

  &:hover {
    border-color: color-mix(in srgb, var(--ui-accent) 24%, transparent);
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-2px);
  }

  &.is-off {
    background: var(--ui-surface-subtle);
  }

  &.is-dragging {
    opacity: 0.5;
  }

  &.is-drop-target {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
    transform: none;
  }
}

@keyframes banner-card-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* 拖动把手：按住上下拖，松手按新顺序写回排序值 */
.banner-drag-handle {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 28px;
  color: var(--ui-label-3);
  font-size: 15px;
  border-radius: var(--ui-radius-sm);
  cursor: grab;
  transition:
    color var(--ui-dur-fast) ease,
    background var(--ui-dur-fast) ease;

  &:hover {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }

  &:active {
    cursor: grabbing;
  }
}

.banner-media {
  position: relative;
  flex: none;
  display: inline-block;
  line-height: 0;

  .banner-thumbnail {
    display: block;
  }
}

.banner-thumbnail {
  width: 132px;
  height: 66px;
  object-fit: cover;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

/* 没配图 / 没配视频时的占位：与缩略图同尺寸，不让卡片高度跳一下 */
.banner-missing--placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 132px;
  height: 66px;
  line-height: var(--ui-font-caption-line);
  background: var(--ui-surface-subtle);
  border: 1px dashed var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

/* 视频角标：列表里一眼分清「这是视频」还是「这是图」，不用点开预览才知道 */
.banner-media__badge {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 0 6px;
  color: var(--ui-surface);
  font-size: var(--ui-font-micro);
  line-height: 18px;
  background: var(--ui-label);
  border-radius: var(--ui-radius-pill);
}

.banner-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.banner-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
  color: var(--ui-label);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.banner-subtitle {
  overflow: hidden;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.banner-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-top: 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
}

.locale-state-inline {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

/* 状态色片：展示中绿 / 已停用灰，语义色全走 --ui-* */
.banner-status {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  font-size: var(--ui-font-micro);
  line-height: 1;
  white-space: nowrap;
  border-radius: var(--ui-radius-pill);

  &.is-on {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &.is-off {
    color: var(--ui-label-3);
    background: var(--ui-fill);
  }
}

.banner-card__side {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding-left: 8px;
  border-left: 1px solid var(--ui-hairline);

  :deep(.ant-btn-link) {
    height: 26px;
    padding: 0 6px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-btn-link.ant-btn-dangerous) {
    color: var(--ui-danger-text);
  }
}

.banner-card__actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.banner-form-hint {
  margin: 6px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.banner-missing {
  font-size: var(--ui-font-caption);
  color: var(--ui-orange-text);
}

.banner-preview {
  text-align: center;
}

.banner-preview-stage {
  position: relative;
  height: 380px;
  overflow: hidden;
  border-radius: var(--ui-radius-tile);
  /* 舞台底色沿用门户首屏那块深色底（与门户区块那层暗角同一支），不跟后台主题反相 */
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
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  text-align: left;

  p {
    margin: 4px 0;
  }
}

/* 抽屉里的横幅表单 */
.banner-form {
  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item-label) {
    padding-bottom: 4px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-number),
  :deep(.ant-select-selector),
  :deep(textarea.ant-input) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input-number) {
    width: 100%;
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused),
  :deep(.ant-input-number-focused),
  :deep(.ant-select-focused .ant-select-selector),
  :deep(textarea.ant-input:focus) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.sheet-text,
.sheet-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.sheet-note {
  color: var(--ui-label);
}

@media (max-width: 860px) {
  .banner-card {
    flex-wrap: wrap;
  }

  .banner-card__body {
    flex: 1 1 200px;
  }

  .banner-card__side {
    width: 100%;
    padding-top: 8px;
    padding-left: 0;
    border-top: 1px solid var(--ui-hairline);
    border-left: 0;
    justify-content: flex-end;
  }
}

@media (prefers-reduced-motion: reduce) {
  .banner-card,
  .banner-drag-handle {
    animation: none;
    transition: none;
  }

  .banner-card:hover {
    transform: none;
  }
}
</style>
