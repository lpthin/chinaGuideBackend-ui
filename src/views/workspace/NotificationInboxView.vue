<template>
  <div class="admin-page notification-inbox">
    <PageTitle :embedded="props.embedded" />
    <!-- 页面口径已搬进机器人（SPEC-UI-11 R-7）：首访说一句，页头问号可复看全文 -->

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
    <div class="admin-card">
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

    <div class="admin-card">
    <DataTable :data-source="records" :columns="columns" :loading="loading" row-key="id"
             :pagination="pagination" :custom-row="customRow" @change="onTableChange">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'type'">
          <span class="notification-inbox__type">{{ record.type }}</span>
        </template>
        <template v-else-if="column.key === 'status'">
          {{ statusText(record.status) }}
        </template>
        <template v-else-if="column.key === 'createdAt'">
          {{ record.createdAt || '后端没给时间' }}
        </template>
        <template v-else-if="column.key === 'content'">
          <span class="notification-inbox__content">{{ record.content || record.title }}</span>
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

    <p class="notification-inbox__count">
      未读 {{ unread === null ? '没取到' : unread }} 条，{{ scopeText }}（未读数与列表分开取，任一失败都只说自己的那段）。
      <span v-if="markedAll !== null">刚把 {{ markedAll }} 条标为已读，{{ scopeText }}。</span>
    </p>

    <a-modal
      v-model:open="detailOpen"
      :title="activeRecord?.title || '待办详情'"
      :footer="null"
      width="620px"
      @cancel="detailOpen = false"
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
        <div class="notification-detail__actions">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-button v-if="activeTarget" type="primary" @click="goSolve">
            {{ activeTarget.action }}
          </a-button>
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import { notificationsApi, type NotificationRecord, type NotificationGroupStat } from '../../api/notifications'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import MessageGroupBar from '../../components/MessageGroupBar.vue'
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

/**
 * 通知目标 → 可去处理的页面。
 *
 * 跳转目标要按当前账号的权限选：以前写死成平台侧页面（页面巡检 / 品牌引用探测），
 * 租户管理员点了会被路由守卫挡住——能看通知、却去不了处理的地方。
 * - 页面巡检只对超管开放（路由 requiresSuperAdmin + portal:build:health）；
 * - 旧品牌引用探测通知改跳 GEO 诊断台（路由 requiredPermission 是 geo:brand:view，超管跳过细粒度检查）；
 *   租户有 analytics:view 时去租户侧的「引用与来源」。
 * 没有任何可去页面时不显示处理按钮，并在弹窗里说明原因。
 */
type NotificationTarget = { path: string; query?: Record<string, string>; action: string }
const PLATFORM_HEALTH: NotificationTarget = { path: '/workspace/portal/health', action: '去页面巡检处理' }
// GEO 诊断台是诊断工作台容器里的第二颗 tab（key=campaign），不带 tab 会默认落到排第一的 SEO 诊断台
const PLATFORM_CITATION: NotificationTarget = {
  path: '/workspace/geo/diagnostic',
  query: { tab: 'campaign' },
  action: '去 GEO 诊断台查看'
}
// 2026-12-26：引用与来源并入经营大盘的「引用与来源」页签（?tab=citations）
const TENANT_CITATION: NotificationTarget = {
  path: '/workspace/portal/analytics',
  query: { tab: 'citations' },
  action: '去引用与来源查看'
}

const PLATFORM_SLOW_SQL: NotificationTarget = {
  path: '/workspace/system/slow-sql',
  action: '去慢 SQL 治理查看'
}
const HEALTH_TARGETS = new Set(['portal_health', 'health:patrol'])
const CITATION_TARGETS = new Set(['portal_citation', 'citation:probe'])
const SLOW_SQL_TARGETS = new Set(['slow_sql', 'SLOW_SQL'])

function targetKind(record: NotificationRecord): 'health' | 'citation' | 'slow_sql' | null {
  if (HEALTH_TARGETS.has(record.targetType || '') || HEALTH_TARGETS.has(record.type)) return 'health'
  if (CITATION_TARGETS.has(record.targetType || '') || CITATION_TARGETS.has(record.type)) return 'citation'
  if (SLOW_SQL_TARGETS.has(record.targetType || '') || SLOW_SQL_TARGETS.has(record.type)) return 'slow_sql'
  return null
}

function targetOf(record: NotificationRecord | null) {
  if (!record) return null
  const kind = targetKind(record)
  if (kind === 'health') {
    return authStore.isSuperAdmin && authStore.hasPermission('portal:build:health') ? PLATFORM_HEALTH : null
  }
  if (kind === 'citation') {
    if (authStore.isSuperAdmin || authStore.hasPermission('geo:brand:view')) return PLATFORM_CITATION
    return authStore.hasPermission('analytics:view') ? TENANT_CITATION : null
  }
  if (kind === 'slow_sql') {
    return authStore.isSuperAdmin ? PLATFORM_SLOW_SQL : null
  }
  return null
}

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
      label: group.type === 'SLOW_SQL' ? '慢SQL报警' : group.type,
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
const activeTarget = computed(() => targetOf(activeRecord.value))
/** 通知本身对应某个处理页，但当前账号没有去那里的权限：不显示按钮，改为说明原因 */
const activeUnreachable = computed(() => {
  const record = activeRecord.value
  return !!record && !activeTarget.value && targetKind(record) !== null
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

  &__content {
    white-space: pre-wrap;
  }

  &__type {
    font-family: Consolas, Monaco, monospace;
    font-size: var(--admin-font-size-caption);
  }

  &__count {
    margin-top: 8px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }
}

.notification-detail {
  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin-bottom: 12px;
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);

    code {
      font-family: Consolas, Monaco, monospace;
    }
  }

  &__content {
    padding: 12px 14px;
    border: 1px solid var(--admin-border-soft);
    border-radius: 10px;
    background: var(--admin-fill-hover);
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-dense);
    line-height: 1.75;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__hint {
    margin: 12px 0 0;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
  }
}
</style>
