<template>
  <div class="reference-site-page">
    <PageTitle :embedded="embedded" />

    <!-- 统一工具条：搜索 + 状态筛选 Popover + 唯一主操作「新建摄取任务」 -->
    <div class="reference-site-toolbar">
      <div class="reference-site-toolbar__main">
        <a-input
          v-model:value="keyword"
          class="reference-site-toolbar__search"
          allow-clear
          placeholder="搜索来源网址 / 编号 / 创建人"
        />
        <a-select
          v-model:value="statusFilter"
          style="width: 160px"
          allow-clear
          placeholder="全部状态"
          :options="statusOptions"
          @change="loadTasks"
        />
      </div>
      <div class="reference-site-toolbar__actions">
        <a-button @click="openHistory">任务历史</a-button>
        <a-button :loading="loading" :disabled="loading" @click="reload">刷新</a-button>
        <a-tooltip :title="capabilitiesReady ? '' : '核心依赖未就绪：先按上方依赖体检处理'">
          <a-button type="primary" :disabled="!capabilitiesReady" @click="openCreateModal">新建摄取任务</a-button>
        </a-tooltip>
      </div>
    </div>

    <!-- 「摄取的是结构、不是搬网页」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
         首访说一句，全文留在页头问号里。 -->

    <!-- 依赖体检前置：先摆清四道开关、截图 sidecar、视觉模型；核心依赖没就绪时不让建了也白建 -->
    <a-alert
      v-if="capabilities"
      class="reference-site-page__capabilities"
      :class="{ 'is-warn': !capabilitiesReady }"
      :type="capabilitiesReady ? 'success' : 'warning'"
      show-icon
    >
      <template #message>
        <span>
          依赖体检：{{ capabilitiesReady ? '核心依赖已就绪' : '核心依赖未就绪，已禁用新建任务' }}
        </span>
        <span class="reference-site-page__flags">
          抓取 {{ flagText(capabilities.crawlEnabled) }} · AI 摄取 {{ flagText(capabilities.analyzeEnabled) }} ·
          截图服务 {{ sidecarText }} · 视觉模型 {{ flagText(capabilities.visionModelReady) }}
        </span>
      </template>
      <template #description>
        <ul v-if="!capabilitiesReady" class="reference-site-page__guidance">
          <li v-for="(line, index) in capabilities.guidance" :key="index">{{ line }}</li>
        </ul>
        <span v-else>实验功能仍依赖具体模式：按网址抓取需要抓取开关，上传截图需要视觉模型；未满足的模式在任务里会被后端拒绝。</span>
      </template>
    </a-alert>

    <!-- 静态选项词表没读到只说明一行，不占色块（B 类） -->
    <p v-if="staticOptionsNote" class="scope-hint">{{ staticOptionsNote }}</p>

    <a-alert v-if="tasksError" type="error" show-icon class="reference-site-page__alert">
      <template #message>
        任务列表加载失败：{{ tasksError }}
        <a-button size="small" type="link" @click="loadTasks">重试</a-button>
      </template>
    </a-alert>

    <div v-if="loading && !tasks.length" class="reference-site-page__state">
      <a-spin />
      <span class="reference-site-page__muted">任务列表加载中…</span>
    </div>

    <template v-else-if="!tasksError">
      <!-- 参考站卡片：3 列纯白卡片（16:10 站点缩略预览 + 域名/名称 + 状态/来源 + 抓取进度） -->
      <div v-if="filteredTasks.length" class="reference-grid">
        <article
          v-for="task in filteredTasks"
          :key="task.id"
          class="reference-card"
          @click="openTask(task.id)"
        >
          <div class="reference-card__cover">
            <span class="reference-card__cover-host">{{ hostOf(task.sourceUrl) }}</span>
            <span class="reference-card__cover-mode">{{ referenceModeLabel(task.mode) }}</span>
          </div>
          <div class="reference-card__body">
            <div class="reference-card__head">
              <strong class="reference-card__title">{{ hostOf(task.sourceUrl) }}</strong>
              <a-tag :color="referenceStatusColor(task.status)">{{ statusLabel(task.status) }}</a-tag>
              <loading-outlined v-if="referenceIsRunning(task.status)" spin class="reference-site-page__muted" />
            </div>
            <a
              v-if="task.sourceUrl"
              :href="task.sourceUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="reference-card__url"
              @click.stop
            >{{ task.sourceUrl }}</a>
            <span v-else class="reference-site-page__muted">（截图任务，没有网址）</span>
            <div class="reference-card__meta">
              <span>#{{ task.id }}</span>
              <span>{{ referenceModeLabel(task.mode) }}</span>
              <span>{{ task.createdBy || '—' }} · {{ formatDateTime(task.createdAt) }}</span>
            </div>
            <div class="reference-card__progress">
              <a-progress :percent="crawlPercent(task)" size="small" :show-info="false" />
              <span class="reference-site-page__muted">
                已抓 {{ task.pagesCrawled ?? 0 }} / {{ task.maxPages ?? '—' }} 页
              </span>
            </div>
            <div v-if="task.errorMessage" class="reference-card__error">
              <a-tooltip :title="task.errorMessage">
                <span class="reference-site-page__error">{{ task.errorMessage }}</span>
              </a-tooltip>
            </div>
          </div>
          <div class="reference-card__foot">
            <a-button size="small" type="link" @click.stop="openTask(task.id)">审阅</a-button>
          </div>
        </article>
      </div>
      <UiEmpty
        v-else-if="!loading"
        title="还没有参考站摄取任务：新建一个任务，填参考站网址或者直接上传截图"
        description="点右上角「新建摄取任务」开始；已建的任务可在「任务历史」里回看"
      />
    </template>

    <!-- ---------------- 新建任务：440px 右侧抽屉 ---------------- -->
    <a-drawer
      :open="createOpen"
      title="新建参考站摄取任务"
      :width="440"
      placement="right"
      root-class-name="reference-create-drawer"
      @update:open="createOpen = $event"
    >
      <a-form layout="vertical">
        <a-form-item label="怎么提供参考站">
          <a-radio-group v-model:value="createForm.mode">
            <a-radio value="screenshot_upload">上传截图（不向外网发请求）</a-radio>
            <a-radio value="url">按网址抓取（需要截图服务在线）</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="createForm.mode === 'url'" label="参考站地址">
          <a-input v-model:value="createForm.sourceUrl" placeholder="https://example.com" :maxlength="500" />
          <p class="reference-site-page__muted">
            只抓你有权抓的站点。抓取前会过一遍 SSRF 检查与对方的 robots.txt，被限制就是被限制，我们不会绕。
          </p>
        </a-form-item>
        <a-form-item label="最多抓几页">
          <a-input-number v-model:value="createForm.maxPages" :min="1" :max="maxPagesLimit" />
          <span class="reference-site-page__muted">
            个页面（1–{{ maxPagesLimit }}，超出后端会直接按 {{ maxPagesLimit }} 收）。
            模板站常有 9~11 条路由，卡在 6 页的表现是「清单列了十条、抓完只剩六页」，看不出是漏了还是没有
          </span>
        </a-form-item>
        <a-form-item v-if="createForm.mode === 'url'" label="遵守对方 robots.txt">
          <a-switch v-model:checked="createForm.obeyRobots" />
        </a-form-item>
      </a-form>
      <p class="reference-site-page__muted">
        截图任务创建后停在「等待开始 AI 摄取」等进料；网址任务要再点一次「开始抓取」才真的发请求——
        这中间没有任何自动往下走的动作。
      </p>
      <template #footer>
        <div class="reference-create-drawer__foot">
          <a-button @click="createOpen = false">取消</a-button>
          <a-button type="primary" :loading="createLoading" :disabled="createLoading" @click="createTask">
            {{ createLoading ? '创建中' : '创建任务' }}
          </a-button>
        </div>
      </template>
    </a-drawer>

    <!-- ---------------- 导入任务历史（Sheet） ---------------- -->
    <UiSheet v-model:open="historyOpen" title="导入任务历史" :width="560" :show-footer="false">
      <p class="reference-site-page__muted">
        共 {{ tasks.length }} 条任务{{ keyword ? `，当前搜索「${keyword}」筛出 ${filteredTasks.length} 条` : '' }}。
      </p>
      <ul v-if="filteredTasks.length" class="reference-history">
        <li v-for="task in filteredTasks" :key="task.id" class="reference-history__item">
          <div class="reference-history__head">
            <strong class="reference-history__title">#{{ task.id }} · {{ hostOf(task.sourceUrl) }}</strong>
            <a-tag :color="referenceStatusColor(task.status)">{{ statusLabel(task.status) }}</a-tag>
            <loading-outlined v-if="referenceIsRunning(task.status)" spin class="reference-site-page__muted" />
          </div>
          <span v-if="task.sourceUrl" class="reference-history__url">{{ task.sourceUrl }}</span>
          <span v-else class="reference-site-page__muted">（截图任务，没有网址）</span>
          <span class="reference-site-page__muted">
            {{ referenceModeLabel(task.mode) }} · 已抓 {{ task.pagesCrawled ?? 0 }} / {{ task.maxPages ?? '—' }} 页 ·
            {{ task.createdBy || '—' }} · {{ formatDateTime(task.createdAt) }}
          </span>
          <div v-if="task.errorMessage" class="reference-history__error">
            <span class="reference-site-page__error">{{ task.errorMessage }}</span>
          </div>
        </li>
      </ul>
      <UiEmpty v-else size="sm" title="还没有参考站摄取任务" description="新建一个任务，填参考站网址或者直接上传截图" />
    </UiSheet>

    <!-- ---------------- 任务详情 ---------------- -->
    <ReferenceTaskDrawer
      ref="drawer"
      v-model:open="detailOpen"
      :status-labels="statusLabels"
      :vocabularies="vocabularies"
      :vocab-error="vocabError"
      :blocks="blocks"
      :sites="sites"
      @reload-tasks="loadTasks"
    />
  </div>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>()
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import { LoadingOutlined } from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import ReferenceTaskDrawer from './ReferenceTaskDrawer.vue'
import { UiEmpty, UiSheet } from '../../components/ui'
import {
  portalReferenceApi,
  referenceIsRunning,
  referenceModeLabel,
  referenceStatusColor,
  REFERENCE_MAX_PAGES_LIMIT,
  type ReferenceCapabilities,
  type ReferenceSite,
  type ReferenceVocabularies
} from '../../api/referenceSites'
import { portalPagesApi, type PortalBlockMeta } from '../../api/portalPages'
import { siteApi } from '../../api/workspace'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 参考站摄取任务列表（Spec §7）。
 *
 * 这一层只管两件事：整页那份共用的词表（状态标签与七套显示名各读一次，往抽屉里下发），
 * 和「底数据按码取」——缺 portal:build:manage 时不发那两个口，也不把列表变成空表。
 * 一个任务怎么抓、怎么确认、怎么沉淀在 ReferenceTaskDrawer，四栏各自在自己的组件里。
 */

const EMPTY_STATUS_LABELS: Record<string, string> = {}

const auth = useAuthStore()
const canBuild = computed(() => auth.hasPermission('portal:build:manage'))

/** 页数上限的真源在后端 clamp；这里只是把输入框的上限对齐，免得填 20 存成 12 而没人知道 */
const maxPagesLimit = REFERENCE_MAX_PAGES_LIMIT

const statusLabels = ref<Record<string, string>>({ ...EMPTY_STATUS_LABELS })
const vocabularies = ref<ReferenceVocabularies | null>(null)
/** 词表读不到时界面仍然照跑（标签退回后端原值），但要把「这份词表旧了/没读到」说在明处 */
const vocabError = ref<string | null>(null)
const tasks = ref<ReferenceSite[]>([])
const tasksError = ref<string | null>(null)
const loading = ref(false)
const statusFilter = ref<string | undefined>(undefined)
const keyword = ref('')
const historyOpen = ref(false)

const blocks = ref<PortalBlockMeta[]>([])
const sites = ref<Array<{ id: number; name: string }>>([])
const staticOptionsNote = ref('')
const capabilities = ref<ReferenceCapabilities | null>(null)

/** 核心链路：要么抓 URL（抓取开关），要么看图（视觉模型），且都必须开 AI 摄取；都不通就别让人白建任务 */
const capabilitiesReady = computed(() => {
  const caps = capabilities.value
  if (!caps) return true
  return caps.analyzeEnabled && (caps.crawlEnabled || caps.visionModelReady)
})

const sidecarText = computed(() => {
  const caps = capabilities.value
  if (!caps) return '未知'
  if (!caps.sidecarConfigured) return '未配置'
  return caps.sidecarReachable ? '可达' : '不可达'
})

function flagText(value: boolean) {
  return value ? '已开' : '未开'
}

async function loadCapabilities() {
  try {
    capabilities.value = await portalReferenceApi.capabilities()
  } catch {
    // 体检读不到按“未知”处理：不假称就绪，也不拦死任务；真实报错会在创建时由后端返回
    capabilities.value = null
  }
}

const detailOpen = ref(false)
const drawer = ref<InstanceType<typeof ReferenceTaskDrawer> | null>(null)

const statusOptions = computed(() =>
  Object.entries(statusLabels.value).map(([value, label]) => ({ value, label }))
)

/** 搜索只在已经读到的那份任务上做（网址 / 编号 / 创建人 / 状态中文），不新增取数口 */
const filteredTasks = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  if (!needle) return tasks.value
  return tasks.value.filter(task => {
    const haystack = [
      String(task.id),
      task.sourceUrl || '',
      task.createdBy || '',
      referenceModeLabel(task.mode),
      statusLabel(task.status)
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
})

/** 站点缩略预览上那一行：来源网址的域名；截图任务没有网址就明说 */
function hostOf(url: string | null | undefined) {
  if (!url) return '截图任务'
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** 抓取进度：只拿后端回的两个现成字段算，读不到页数上限就按 0 画 */
function crawlPercent(task: ReferenceSite) {
  const crawled = task.pagesCrawled ?? 0
  const max = task.maxPages ?? 0
  if (max <= 0) return 0
  return Math.min(100, Math.round((crawled / max) * 100))
}

function openHistory() {
  historyOpen.value = true
}

function statusLabel(status: string | null | undefined) {
  if (!status) return '未知'
  return statusLabels.value[status] || status
}

async function reload() {
  await Promise.all([loadVocabularies(), loadTasks(), loadStaticOptions(), loadCapabilities()])
}

async function loadTasks() {
  tasksError.value = null
  loading.value = true
  try {
    tasks.value = await portalReferenceApi.list(statusFilter.value)
  } catch (error) {
    tasks.value = []
    tasksError.value = (error as { message?: string })?.message || '任务列表加载失败'
  } finally {
    loading.value = false
  }
}

/** 词表只有一份，在后端。读不到时标签退回原值，并把这件事写在路由清单顶上 */
async function loadVocabularies() {
  try {
    vocabularies.value = await portalReferenceApi.vocabularies()
    vocabError.value = null
  } catch (error) {
    vocabError.value = (error as Error).message || '接口没有响应'
  }
}

async function loadStaticOptions() {
  // 区块元数据与站点下拉都是 portal:build:manage 的口，这一页按 portal:build:reference 放行。
  // 缺码就不发：摄取任务本身照常列得出来，两个下拉如实为空，而不是各报一次「加载失败」。
  if (!canBuild.value) {
    blocks.value = []
    sites.value = []
    staticOptionsNote.value = '这个账号没有 portal:build:manage，读不到区块元数据与站点清单：映射时的区块下拉和「生成草稿页」的站点下拉会空着，摄取与分析照常'
    return
  }
  try {
    const [blockList, siteList] = await Promise.all([portalPagesApi.blocks(), siteApi.list({ scope: 'content' })])
    blocks.value = blockList || []
    // 站点列表由后端按登录态过滤（TenantGuard）：超管看到全部，租户只看到自己的
    sites.value = (siteList || []).map(site => ({ id: site.id, name: site.name }))
    staticOptionsNote.value = ''
  } catch (error) {
    // 区块表与站点表只影响下拉可选值；拿不到就报错，但不把已经加载的列表变成空表
    message.error((error as Error).message || '区块/站点列表加载失败')
  }
}

// ---------------- 新建 ----------------
const createOpen = ref(false)
const createLoading = ref(false)
const createForm = reactive<{ mode: string; sourceUrl: string; maxPages: number; obeyRobots: boolean }>({
  mode: 'screenshot_upload',
  sourceUrl: '',
  maxPages: 3,
  obeyRobots: true
})

function openCreateModal() {
  createForm.mode = 'screenshot_upload'
  createForm.sourceUrl = ''
  createForm.maxPages = 3
  createForm.obeyRobots = true
  createOpen.value = true
}

async function createTask() {
  if (!capabilitiesReady.value) {
    message.warning('核心依赖未就绪，先按页面顶部依赖体检处理')
    return
  }
  if (createForm.mode === 'url' && !createForm.sourceUrl.trim()) {
    message.warning('按网址抓取必须填参考站地址')
    return
  }
  createLoading.value = true
  try {
    const created = await portalReferenceApi.create({
      mode: createForm.mode,
      sourceUrl: createForm.sourceUrl.trim() || null,
      maxPages: createForm.maxPages,
      obeyRobots: createForm.obeyRobots
    })
    createOpen.value = false
    message.success(
      created.mode === 'url' ? '任务已创建，点「审阅」后再按「开始抓取」才会发请求' : '任务已创建，请上传参考站截图'
    )
    await loadTasks()
    openTask(created.id)
  } catch (error) {
    message.error((error as Error).message || '创建失败')
  } finally {
    createLoading.value = false
  }
}

function openTask(id: number) {
  detailOpen.value = true
  // 每次「审阅」都从后端重读：清单是缓存的，这一行现在到底几条路由、什么状态，只有接口知道
  drawer.value?.open(id)
}

onMounted(async () => {
  // 摄取口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.reference.intro']
  robot.announce(
    { key: 'portal.reference.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  try {
    const labels = await portalReferenceApi.statusLabels()
    statusLabels.value = { ...EMPTY_STATUS_LABELS, ...labels }
  } catch (error) {
    message.error((error as Error).message || '状态词表加载失败')
  }
  await loadVocabularies()
  await Promise.all([loadTasks(), loadStaticOptions(), loadCapabilities()])
})
</script>

<style scoped lang="less">
.reference-site-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  padding: 0;
}

/* 工具条：玻璃只用于工具条 / 浮层，内容卡片始终纯白 */
.reference-site-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: var(--ui-toolbar-height);
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-popper);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__main {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__search {
    width: 260px;
    max-width: 100%;
    border-radius: var(--ui-radius-field);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
}

.reference-site-page__capabilities {
  margin-bottom: 0;

  .reference-site-page__flags {
    margin-left: 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  .reference-site-page__guidance {
    margin: 0;
    padding-left: 18px;
  }
}

.reference-site-page__alert {
  margin-bottom: 0;
}

.reference-site-page__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 0;
}

/* 前置条件与清单说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.reference-site-page__muted {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.reference-site-page__error {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

/* 3 列纯白卡片画廊：卡片不透明、不模糊，圆角 / 边线 / 阴影全部走令牌 */
.reference-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
  align-items: start;
}

.reference-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  /* 站点缩略预览：16:10，间距与文字走令牌 */
  &__cover {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 4px;
    aspect-ratio: 16 / 10;
    padding: 12px 14px;
    background:
      linear-gradient(135deg, var(--ui-accent-soft), transparent 60%),
      var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__cover-host {
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__cover-mode {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 12px 14px;
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__title {
    min-width: 0;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: var(--ui-font-body-line);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__url {
    display: block;
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover {
      text-decoration: underline;
    }
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.45;
  }

  &__progress {
    display: flex;
    flex-direction: column;
    gap: 4px;

    :deep(.ant-progress) {
      margin: 0;
    }
  }

  &__error {
    min-width: 0;
  }

  &__foot {
    display: flex;
    justify-content: flex-end;
    margin-top: auto;
    padding: 8px 10px;
    border-top: 1px solid var(--ui-hairline);
  }
}

/* 新建抽屉：玻璃只用在抽屉（浮层）上，圆角与阴影走令牌 */
.reference-create-drawer__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

/* 任务历史列表（Sheet 内） */
.reference-history {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  &__item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: var(--ui-font-body-line);
  }

  &__url {
    display: block;
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__error {
    min-width: 0;
  }
}

:global(.reference-create-drawer .ant-drawer-content) {
  background: var(--ui-glass-sheet-bg);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
}

:global(.reference-create-drawer .ant-drawer-header) {
  border-bottom-color: var(--ui-hairline);
}

:global(.reference-create-drawer .ant-drawer-title) {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
}

:global(.reference-create-drawer .ant-drawer-body) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

:global(.reference-create-drawer .ant-drawer-footer) {
  border-top-color: var(--ui-hairline);
}

@media (max-width: 1080px) {
  .reference-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 依赖体检提示条：antd 默认把深绿/深橙文字色直接当浅底算，现场会发闷；改用语义色淡底 */
.reference-site-page__capabilities {
  background: color-mix(in srgb, var(--ui-green-text) 9%, var(--ui-surface));
  border-color: color-mix(in srgb, var(--ui-green-text) 22%, var(--ui-surface));

  &.is-warn {
    background: color-mix(in srgb, var(--ui-orange-text) 9%, var(--ui-surface));
    border-color: color-mix(in srgb, var(--ui-orange-text) 24%, var(--ui-surface));
  }
}

@media (max-width: 720px) {
  .reference-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .reference-card {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}

@media (prefers-reduced-transparency: reduce) {
  .reference-site-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  :global(.reference-create-drawer .ant-drawer-content) {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
