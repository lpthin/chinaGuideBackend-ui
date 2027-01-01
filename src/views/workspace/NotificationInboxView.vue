<template>
  <div class="admin-page notification-inbox">
    <PageTitle :embedded="props.embedded" />
    <!-- 页面口径已搬进机器人（SPEC-UI-11 R-7）：首访说一句，页头问号可复看全文 -->
    <!-- 待办视图说明（Spec v1.1 §17 待办通知）也收在同一张卡里：列表与详情抽屉跟报警中心「报警记录」同一套 -->

    <MessageGroupBar
      v-if="groupItems.length > 0"
      :groups="groupItems"
      :active-key="appliedType"
      :all-total="groupAllTotal"
      :all-unread="groupAllUnread"
      :loading-key="readingGroup"
      all-label="全部类型"
      all-read-label="全部已读"
      group-read-label="整组已读"
      @select="selectGroup"
      @read="readGroup"
    />

    <!-- 筛选靠左、动作靠右由 FilterBar 一处定（Spec-UI-2 规则 3）：不再手写 a-form inline + toolbar-actions -->
    <!-- 玻璃工具条：玻璃只出现在这条工具条与右侧抽屉上，下面的内容卡一律纯白 -->
    <div class="inbox-toolbar">
      <FilterBar>
        <a-select v-model:value="status" style="width: 140px" :options="statusOptions" @change="reload" />
        <a-select
          v-model:value="typeFilter"
          style="width: 200px"
          placeholder="按类型筛选"
          allow-clear
          show-search
          option-filter-prop="label"
        >
          <a-select-option v-for="group in groupItems" :key="group.key" :value="group.key">
            {{ group.label }}
          </a-select-option>
        </a-select>
        <template #actions>
          <a-button @click="reload">刷新</a-button>
          <a-button type="primary"
                    :disabled="loading || unread === null || unread === 0 || status === READ"
                    :title="status === READ
                      ? '列表现在看的是已读，这一屏没有可标为未读的行；要标请把状态切回「未读」或「全部」'
                      : `只动${scopeWhat}的未读行`"
                    :loading="readingAll" @click="readAll">全部标为已读</a-button>
        </template>
      </FilterBar>
    </div>

    <!-- 纯白内容卡（不透明、不毛玻璃）：紧凑表格与报警记录同一套行高，点任意一行在右侧抽屉看详情 -->
    <UiCard class="inbox-card" padding="none">
      <template #header>
        <div class="inbox-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">待办列表</h3>
            <p class="panel-sub">点任意一行在右侧抽屉看详情；未读可以逐条标为已读。</p>
          </div>
          <span v-if="!readFailed" class="inbox-card__count">共 {{ total }} 条</span>
        </div>
      </template>

      <div class="inbox-table-wrap">
    <DataTable :data-source="records" :columns="columns" :loading="loading" row-key="id"
             :pagination="pagination" :custom-row="customRow" @change="onTableChange">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'type'">
          <span class="notification-inbox__type">{{ record.type }}</span>
        </template>
        <template v-else-if="column.key === 'status'">
          <span class="inbox-status" :class="{ 'inbox-status--unread': record.status === UNREAD }">
            {{ statusText(record.status) }}
          </span>
        </template>
        <template v-else-if="column.key === 'createdAt'">
          {{ record.createdAt || '后端没给时间' }}
        </template>
        <template v-else-if="column.key === 'content'">
          <span class="notification-inbox__content" :title="record.content || record.title">{{ record.content || record.title }}</span>
        </template>
        <template v-else-if="column.key === 'siteId'">
          {{ record.siteId ?? '不绑站点' }}
        </template>
        <template v-else-if="column.key === 'action'">
          <a-button size="small" :disabled="record.status !== UNREAD" @click.stop="markRead(record)">
            标为已读
          </a-button>
          <a-button size="small" type="link" @click.stop="openDetail(record)">查看</a-button>
        </template>
      </template>
      <template #emptyText>
        <!-- 这一屏的空从前只有一句写死的「按当前筛选没有待办」：「这一档真的没有」「这一页翻过了头」
             「选中的那一家读不到」「这一发读失败」四种念法长成一个样（M-P88）。
             这一页没有「新建待办」这个动作，所以不摆新建入口。 -->
        <empty-list-hint
          :loading="loading"
          :read-failed="readFailed"
          :retry="load"
          :empty-line="emptyLine"
          :empty-reason="emptyReason"
        />
      </template>
    </DataTable>
      </div>
    </UiCard>

    <p class="notification-inbox__count">
      未读 {{ unread === null ? '没取到' : unread }} 条，{{ scopeText }}（未读数与列表分开取，任一失败都只说自己的那段）。
      <span v-if="markedAll !== null">刚把 {{ markedAll }} 条标为已读，{{ scopeText }}。</span>
    </p>

    <!-- 右侧玻璃抽屉：详情、自动已读与处理入口都在这里看（与报警中心「报警记录」同一套查看方式） -->
    <UiDrawer
      v-model:open="detailOpen"
      :title="activeRecord?.title || '待办详情'"
      :width="480"
    >
      <div v-if="activeRecord" class="notification-detail">
        <div class="notification-detail__meta">
          <span>类型：<code>{{ activeRecord.type }}</code></span>
          <span>站点：{{ activeRecord.siteId ?? '不绑站点' }}</span>
          <span>时间：{{ activeRecord.createdAt || '后端没给时间' }}</span>
          <span>状态：{{ statusText(activeRecord.status) }}</span>
        </div>
        <div class="notification-detail__content" :aria-busy="detailLoading">{{ activeRecord.content || activeRecord.title }}</div>
        <p v-if="activeUnreachable" class="notification-detail__hint">
          这条通知对应平台侧页面，当前账号没有处理权限，请转交平台管理员处理。
        </p>
      </div>
      <!-- 抽屉底部不摆第二颗蓝色实心主按钮：一屏唯一的主按钮仍是工具条上的「全部标为已读」 -->
      <template #footer>
        <template v-if="activeRecord">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-button v-if="activeTarget" @click="goSolve">
            {{ activeTarget.action }}
          </a-button>
        </template>
      </template>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import { notificationsApi, type NotificationRecord, type NotificationGroupStat } from '../../api/notifications'
import { notificationTargetKind, notificationTargetOf } from '../../utils/notificationTarget'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import MessageGroupBar from '../../components/MessageGroupBar.vue'
import { UiCard, UiDrawer } from '../../components/ui'
import {
  asEmptyReason,
  shouldJumpBackToFirstPage,
  JUMP_BACK_NOTICE,
  type EmptyReason
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { useAuthStore } from '../../stores/auth'

/**
 * 站内待办（Spec §13.3-6 的最后一公里；超级管理员与持 notification:view 的租户管理员都能看，后端按登录态收口）。
 *
 * 三个判定只跟着接口走：
 * 1. 行数据、未读数、「全部标为已读」改了几条，全部来自 `/api/notifications`；
 * 2. 状态文案：库里存 unread/read 两个值，界面上说未读/已读——这是纯展示层的说法，
 *    不是后端词表；出现第三个值时原样写出来，不替它归成「已读」；
 * 3. 「标为已读」只对未读那一行可点，已读的行不给出一个点了只会重复写的按钮；
 * 4. 空表那一格逐字念后端回的成因（M-P88）：真的没有 / 这一页翻过了头 / 选中的那一家读不到 /
 *    这一发读失败，四种不许长成一个样；「翻过了头」由界面自己翻回第一页再读一遍。
 * 5. 「全部标为已读」不可撤销，所以范围必须跟屏上看得见的同源（M-P95）：类型框里筛了哪一类，
 *    就只把这一类送上去；未读数那一句也按同一份条件念，不许拿全类型的总数报在筛过类型的屏上；
 *    列表切到「已读」时按钮不给点——那一屏没有可标为未读的行，点了只会动到看不见的那些。
 */

/** 嵌进「报警中心 → 待办通知」页签时由外壳页头负责标题，里面不再重复一遍屏名 */
const props = defineProps<{ embedded?: boolean }>()

const UNREAD = 'unread'
const READ = 'read'

const router = useRouter()
const authStore = useAuthStore()

// 「去处理」目标映射与权限判断在 utils/notificationTarget：统一报警记录页与这页共用同一份
const records = ref<NotificationRecord[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const unread = ref<number | null>(null)

const status = ref<string | undefined>(UNREAD)
const typeFilter = ref<string | undefined>('')
/** 已经生效的那一份类型条件：列表、未读数、按钮范围都读它，不读下拉里还没点刷新的选择 */
const appliedType = ref('')
const scopeText = computed(() => (appliedType.value ? `只看类型码「${appliedType.value}」` : '全部类型'))
/** 同一份范围的另一种说法：放进「只动……的未读行」这句里才通顺 */
const scopeWhat = computed(() => (appliedType.value ? `类型码「${appliedType.value}」` : '全部类型'))

const loading = ref(false)
const readingAll = ref(false)
const readingGroup = ref<string | null>(null)
const groupStats = ref<NotificationGroupStat[]>([])
const groupItems = computed(() =>
  groupStats.value
    .filter(group => Number(group.total) > 0)
    .map(group => ({
      key: group.type,
      // 慢SQL告警用后端固定类型码 SLOW_SQL，分组摆到人眼前时念中文；其余类型码原样展示
      label: group.type === 'SLOW_SQL' ? '慢SQL' : group.type,
      total: Number(group.total) || 0,
      unread: Number(group.unread) || 0
    }))
)
const groupAllTotal = computed(() => groupItems.value.reduce((sum, group) => sum + group.total, 0))
const groupAllUnread = computed(() => groupItems.value.reduce((sum, group) => sum + group.unread, 0))
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const markedAll = ref<number | null>(null)

const detailOpen = ref(false)
const detailLoading = ref(false)
const activeRecord = ref<NotificationRecord | null>(null)
const activeTarget = computed(() => notificationTargetOf(activeRecord.value, authStore))
/** 通知本身对应某个处理页，但当前账号没有去那里的权限：不显示按钮，改为说明原因 */
const activeUnreachable = computed(() => {
  const record = activeRecord.value
  return !!record && !activeTarget.value && notificationTargetKind(record) !== null
})

const statusOptions = [
  { value: '', label: '全部' },
  { value: UNREAD, label: '未读' },
  { value: READ, label: '已读' }
]

const columns = [
  { title: '时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '类型', dataIndex: 'type', key: 'type', width: 150 },
  { title: '内容', dataIndex: 'content', key: 'content' },
  { title: '站点', dataIndex: 'siteId', key: 'siteId', width: 90 },
  { title: '状态', dataIndex: 'status', key: 'status', width: 90 },
  { title: '操作', key: 'action', width: 170 }
]

const pagination = computed(() => ({
  current: page.value,
  pageSize: size.value,
  total: total.value,
  showTotal: (count: number) => `共 ${count} 条`
}))

/** 未读/已读是展示层说法；库里有第三种值就原样写，不替它归类 */
function statusText(value: string): string {
  if (value === UNREAD) return '未读'
  if (value === READ) return '已读'
  return value
}

async function load() {
  loading.value = true
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const result = await notificationsApi.list({
      page: page.value, size: size.value, status: status.value, type: appliedType.value
    })
    records.value = result.records || []
    total.value = result.total || 0
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, page.value)) {
      page.value = 1
      await load()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (err) {
    // 读失败不是「这一档没有」：旧行清掉，让这一格念出失败那一句
    records.value = []
    total.value = 0
    readFailed.value = describeHttpError(err)
  } finally {
    loading.value = false
  }
}

async function loadUnread() {
  try {
    unread.value = (await notificationsApi.unreadCount(appliedType.value || undefined)).total
  } catch {
    unread.value = null
  }
}

async function loadGroups() {
  try {
    const result = await notificationsApi.groupStats()
    groupStats.value = Array.isArray(result) ? result : []
  } catch {
    // 分组读数取不到就收起分组条，不拿它拦住列表与未读提示
    groupStats.value = []
  }
}

function reload() {
  page.value = 1
  // 点了刷新/切筛选才把下拉选中的类型算成生效条件：之后列表、未读数、按钮范围都只认它
  appliedType.value = (typeFilter.value || '').trim()
  return Promise.all([load(), loadUnread(), loadGroups()])
}

function selectGroup(type: string) {
  typeFilter.value = type
  page.value = 1
  appliedType.value = type
  void Promise.all([load(), loadUnread()])
}

/** 分组已读：只动这个类型码下的未读；不传类型码时由后端把当前范围未读全标掉 */
async function readGroup(type: string) {
  if (readingGroup.value) return
  readingGroup.value = type === '' ? '*' : type
  readFailed.value = ''
  try {
    const changed = await notificationsApi.readAll(type || undefined)
    markedAll.value = typeof changed === 'number' ? changed : 0
    await reload()
    window.dispatchEvent(new Event('app:refresh-bell'))
  } catch (err) {
    message.error(`分组标为已读失败：${describeHttpError(err)}`)
  } finally {
    readingGroup.value = null
  }
}

function onTableChange(pager: { current?: number; pageSize?: number }) {
  page.value = pager.current || 1
  size.value = pager.pageSize || size.value
  void load()
}

async function markRead(record: NotificationRecord) {
  try {
    await notificationsApi.read(record.id)
    await Promise.all([load(), loadUnread(), loadGroups()])
    window.dispatchEvent(new Event('app:refresh-bell'))
  } catch (err) {
    message.error(`标为已读失败：${describeHttpError(err)}`)
  }
}

function customRow(record: NotificationRecord) {
  return {
    style: 'cursor: pointer',
    onClick: () => {
      void openDetail(record)
    }
  }
}

/**
 * 打开详情弹窗：后端 GET /notifications/{id} 会把未读自动标为已读，
 * 所以拿到详情后要把列表与未读数一起重取，屏幕上不能还留着「未读」。
 */
async function openDetail(record: NotificationRecord) {
  activeRecord.value = record
  detailOpen.value = true
  detailLoading.value = true
  try {
    const fresh = await notificationsApi.detail(record.id)
    if (fresh) activeRecord.value = fresh
    if (record.status === UNREAD) {
      await Promise.all([load(), loadUnread(), loadGroups()])
      window.dispatchEvent(new Event('app:refresh-bell'))
    }
  } catch (err) {
    message.warning(`详情没读完整：${describeHttpError(err)}`)
  } finally {
    detailLoading.value = false
  }
}

function goSolve() {
  const target = activeTarget.value
  const record = activeRecord.value
  if (!target || !record) return
  detailOpen.value = false
  const query: Record<string, string> = { ...(target.query ?? {}) }
  if (record.siteId !== null && record.siteId !== undefined) query.siteId = String(record.siteId)
  if (record.targetId !== null && record.targetId !== undefined) query.targetId = String(record.targetId)
  void router.push({ path: target.path, query })
}

/** 后端回的是「改了几条」，界面就报几条：不写「已全部标记」这种把结果自己圆掉的话 */
async function readAll() {
  readingAll.value = true
  readFailed.value = ''
  try {
    const changed = await notificationsApi.readAll(appliedType.value || undefined)
    markedAll.value = typeof changed === 'number' ? changed : 0
    await reload()
    window.dispatchEvent(new Event('app:refresh-bell'))
  } catch (err) {
    message.error(`全部标为已读失败：${describeHttpError(err)}`)
  } finally {
    readingAll.value = false
  }
}

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-7）
const robot = useRobotNotices()

onMounted(() => {
  void reload()
  const card = ROBOT_PAGE_CARDS['workspace.notifications.intro']
  robot.announce(
    {
      key: 'workspace.notifications.intro',
      category: 'scope',
      text: card.text,
      detail: card.detail,
      once: 'session'
    },
    { ready: true }
  )
})
</script>

<style scoped lang="less">
.notification-inbox {
  /* 页底与留白由 .admin-page 一处给（admin-tokens.less），页面不再自写 padding */
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.page-title) {
    margin-bottom: 0;
  }

  /* 顶部那一句「这是待办视图」：纯文字说明，不套玻璃、不做卡片 */
  &__lead {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  /* 内容列：一行省略，全文在右侧抽屉里看 */
  &__content {
    display: block;
    overflow: hidden;
    color: var(--ui-label);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__type {
    color: var(--ui-label-2);
    font-family: Consolas, Monaco, monospace;
    font-size: var(--ui-font-micro);
  }

  &__count {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  /* 消息分组条自带一套旧底色，这里把它收成与内容卡同一族的纯白材质（只改外观，不动任何事件） */
  :deep(.message-group-bar) {
    gap: 8px;
    margin-bottom: 0;
    padding: 8px 10px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.message-group-pill) {
    border-color: var(--ui-hairline);
    border-radius: var(--ui-radius-pill);
    background: var(--ui-surface-subtle);
    color: var(--ui-label-2);

    &:hover {
      color: var(--ui-accent-text);
      border-color: var(--ui-accent);
    }
  }

  :deep(.message-group-pill--active) {
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
  }

  :deep(.message-group-pill__total) {
    color: var(--ui-label-3);
  }

  :deep(.message-group-pill--active .message-group-pill__total) {
    color: var(--ui-accent-text);
  }

  :deep(.message-group-pill__unread) {
    color: var(--ui-surface);
    background: var(--ui-danger-text);
  }

  :deep(.message-group-read) {
    color: var(--ui-accent-text);

    &:hover:not(:disabled) {
      background: var(--ui-accent-soft);
    }

    &:disabled {
      color: var(--ui-label-3);
    }
  }
}

/* ── 玻璃工具条：玻璃只在工具条与右侧抽屉上，内容卡仍是纯白 ── */
.inbox-toolbar {
  position: sticky;
  top: 8px;
  z-index: 5;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  /* FilterBar 自带的下留白交给外层 gap 统一管，工具条里不再多一截空 */
  :deep(.admin-filter-bar) {
    margin-bottom: 0;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

/* ── 纯白内容卡：紧凑表格（不透明、不毛玻璃） ── */
.inbox-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 13px 16px 11px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    padding: 0;
  }
}

.inbox-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.inbox-card__count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.inbox-table-wrap {
  min-width: 0;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 12px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height-compact);
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
    transition:
      color var(--ui-dur-fast) ease,
      background var(--ui-dur-fast) ease;
  }

  /* 行 hover：整行可点开右侧抽屉 */
  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }
}

/* 状态格：未读加点并加重，标为已读后淡回次级字色（状态淡变） */
.inbox-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ui-label-2);
  transition:
    color var(--ui-dur-fast) ease,
    opacity var(--ui-dur-fast) ease;

  &--unread {
    color: var(--ui-label);
    font-weight: 600;

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ui-accent);
    }
  }
}

/* ── 右侧抽屉里的详情（内容由本页模板渲染，作用域样式照常命中） ── */
.notification-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    padding: 10px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-fill-hover);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);

    code {
      color: var(--ui-label);
      font-family: Consolas, Monaco, monospace;
    }
  }

  &__content {
    max-height: 320px;
    padding: 12px 14px;
    overflow: auto;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: 1.7;
    word-break: break-word;
    white-space: pre-wrap;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__hint {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

@media (prefers-reduced-motion: reduce) {
  .inbox-table-wrap :deep(.ant-table-tbody > tr > td),
  .inbox-status {
    transition: none;
  }
}
</style>
