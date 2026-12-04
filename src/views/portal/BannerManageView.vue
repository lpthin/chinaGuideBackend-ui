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
           「全站」两个字是必要的：这一句是不带筛选的三份统计，下面分页里的「共 N 条」是**筛过之后**那一档的数，
           两者不同值时不能让人以为界面自相矛盾。 -->
      <template #filters>
        <a-select
          v-model:value="queryParams.status"
          style="width: 140px"
          placeholder="选择状态"
          allowClear
          @change="loadData"
        >
          <a-select-option value="ENABLED">展示中</a-select-option>
          <a-select-option value="DISABLED">已停用</a-select-option>
        </a-select>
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
          <img
            v-if="record.imageUrl"
            :src="record.imageUrl"
            class="banner-thumbnail"
            @error="handleImageError"
          />
          <span v-else class="banner-missing">未配图</span>
        </template>
        <template v-if="column.key === 'title'">
          <div class="banner-title">{{ record.title }} <DemoFlag :is-demo="record.isDemo" /></div>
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

    <a-modal v-model:open="previewVisible" title="预览横幅" width="800px" :footer="null">
      <div v-if="previewBanner" class="banner-preview">
        <img v-if="previewBanner.imageUrl" :src="previewBanner.imageUrl" style="width: 100%" />
        <p v-else class="banner-missing">这条横幅还没有配图，门户上不会显示出来。</p>
        <div style="margin-top: 16px">
          <h3>{{ previewBanner.title }}</h3>
          <p v-if="previewBanner.subtitle">{{ previewBanner.subtitle }}</p>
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
        <a-form-item label="主标题" required>
          <a-input v-model:value="form.title" placeholder="一句话说清这条横幅想表达什么" />
        </a-form-item>
        <a-form-item label="副标题">
          <a-input v-model:value="form.subtitle" placeholder="可选，补充一句具体信息" />
        </a-form-item>
        <a-form-item label="图片地址" required>
          <MediaImagePicker v-model="form.imageUrl" placeholder="从素材库挑一张，或粘贴已有图片地址" />
        </a-form-item>
        <a-form-item label="跳转链接">
          <a-input v-model:value="form.linkUrl" placeholder="留空表示这一张横幅不跳转" />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="排序">
              <a-input-number v-model:value="form.sortOrder" :min="0" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="备注说明">
          <a-textarea v-model:value="form.description" :rows="3" placeholder="给自己看的投放说明，不会出现在门户上" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted, computed } from 'vue'
import { message } from 'ant-design-vue'
import {
  PlusOutlined,
} from '@ant-design/icons-vue'
import { bannerApi } from '../../api/portal'
import { portalTranslationApi } from '../../api/portalTranslations'
import type { Banner, BannerForm, BannerQuery } from '../../types/portal'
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
import { logError } from '../../utils/errorLog'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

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
/** 那条读数：三份统计没读回来时说明明「没读回来」，不能留三个 0 在屏上（0 是说「一条都没有」） */
const countLine = computed(() => {
  if (statsUnreadable.value) return '全站横幅的总数、展示中、已停用：这三个数没读回来，不是 0'
  return `全站横幅：共 ${formatNumber(stats.totalBanners)} 条，展示中 ${formatNumber(stats.enabledCount)} 条，已停用 ${formatNumber(stats.disabledCount)} 条`
})
const previewVisible = ref(false)
const previewBanner = ref<Banner | null>(null)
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
  { title: '图片', key: 'image', width: 140 },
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
  imageUrl: '',
  linkUrl: '',
  sortOrder: 0,
  description: '',
})

const form = reactive<BannerForm>(emptyForm())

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
    imageUrl: record.imageUrl ?? '',
    linkUrl: record.linkUrl ?? '',
    sortOrder: record.sort ?? 0,
    description: record.description ?? '',
  })
  formVisible.value = true
}

async function handleSave() {
  if (!form.title?.trim()) {
    message.warning('请填写主标题')
    return
  }
  if (!form.imageUrl?.trim()) {
    message.warning('横幅必须有图片，否则门户上是一片空白')
    return
  }
  saving.value = true
  try {
    const payload: BannerForm = { ...form, linkType: form.linkUrl?.trim() ? 'URL' : 'NONE' }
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
    const params: BannerQuery = {
      page: pagination.page,
      size: pagination.size,
      status: queryParams.status || undefined,
    }
    const result = await bannerApi.list(params)
    bannerList.value = result.records || []
    pagination.total = result.total || 0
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
      bannerApi.list({ page: 1, size: 1 }),
      bannerApi.list({ page: 1, size: 1, status: 'ENABLED' }),
      bannerApi.list({ page: 1, size: 1, status: 'DISABLED' }),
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
  loadData()
})
</script>

<style scoped lang="less">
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
</style>
