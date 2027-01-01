<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons-vue'
import { briefStatusLabel, siteBriefsApi, vocabularyApi, type SiteBrief, type SiteBriefVocabulary } from '@/api/siteBriefs'
import { tenantApi } from '@/api/workspace'
import EmptyListHint from '@/components/EmptyListHint.vue'
import DataTable from '@/components/DataTable.vue'
import FilterBar from '@/components/FilterBar.vue'
import { asEmptyReason, type EmptyReason } from '@/utils/emptyPage'
import type { Tenant } from '@/types/workspace'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 前采需求单列表（平台段 · 建站交付，Spec §3.2 / 任务 P1）。
 *
 * 状态列的中文只读后端词表的 `statusLabels`（唯一真相，I-1）：取不到就显示
 * 「状态未知（原码 draft）」把码原样带出来，绝不自己写第二份 draft→草稿 的映射去猜。
 * 演示内容档位的中文同理，只取自词表 `demoContentModes.label`，取不到就露码。
 * 一行有两个去处：**详情**（这一单走到哪了，`BriefDetailView`）与**录入/编辑**（13 题表单）。
 * 绑定站点那一格是文本：站是后链路回填的，这一页没有写它的能力，就不摆一个写了不生效的控件。
 * 列表为空时那句说明只承诺今天真存在的一步（录前采）；出方案/预览是 P3/P4，
 * 今天点不了，就不摆按钮。
 */

const router = useRouter()

const loading = ref(false)
const briefs = ref<SiteBrief[]>([])
const listError = ref('')
/** 后端答的那两种「这一页没行是哪一种空」；读失败不算空，走 listError */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)

const tenants = ref<Tenant[]>([])
const tenantsFailed = ref(false)

const vocabulary = ref<SiteBriefVocabulary | null>(null)

const filterTenantId = ref<number | undefined>(undefined)
const filterStatus = ref('')

/** 本页搜索：列表口只按客户/状态取数，这里只在已取回的行里收窄，不另发请求、不编筛选参数 */
const keyword = ref('')

/** 行摘要抽屉：点一行打开，抽屉里给「查看详情 / 继续向导」两个入口 */
const summaryOpen = ref(false)
const activeBriefId = ref<number | null>(null)

const tenantNames = computed(() => {
  const map: Record<number, string> = {}
  tenants.value.forEach(tenant => {
    if (tenant?.id != null) map[tenant.id] = tenant.name || tenant.code || `#${tenant.id}`
  })
  return map
})

const tenantFilterOptions = computed(() =>
  tenants.value.map(tenant => ({ value: tenant.id, label: tenant.name || tenant.code || `#${tenant.id}` }))
)

/**
 * 状态筛选下拉的选项就是后端词表 `statusLabels` 那一份中文（键序 = 状态机顺序，后端 LinkedHashMap 保序下发）。
 *
 * <p>以前这一格是「按状态代码过滤，如 draft / ready」的文本框：同一页的列表每一行显示的都是中文，
 * 筛选框却要求人先知道英文码——一件事两种说法，而且猜不出码的人根本筛不了「等客户确认」那一档。
 * 词表没取到时不降级成一份前端自己写的码清单：宁可这一发筛不动，也不摆第二份中文真相（I-1），
 * 并把「还没取到」直接摆在提示语上。</p>
 */
const statusFilterOptions = computed(() =>
  Object.entries(vocabulary.value?.statusLabels ?? {}).map(([code, label]) => ({ value: code, label }))
)

function tenantLabel(brief: SiteBrief): string {
  if (!brief.tenantId) return '未绑定客户'
  return tenantNames.value[brief.tenantId] || `客户 #${brief.tenantId}`
}

function tenantInitial(brief: SiteBrief): string {
  return tenantLabel(brief).trim().slice(0, 1) || '#'
}

function demoModeLabel(value: string | null | undefined): string {
  if (!value) return '-'
  const mode = vocabulary.value?.demoContentModes?.find(entry => entry.value === value)
  return mode ? mode.label : value
}

/**
 * 状态中文只读后端词表的 statusLabels（唯一真相）：命中就用，取不到把原码带出来，
 * 绝不在前端写第二份 draft→草稿 的映射去猜一个中文（实现收在 `briefStatusLabel`，与详情页共用）。
 */
function statusLabel(code: string | null | undefined): string {
  return briefStatusLabel(vocabulary.value, code)
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN', { hour12: false })
}

/**
 * 绑定站点这一列是纯文本：站是后链路建出来再回填 `site_id` 的（转正动作在流水线里），
 * 在列表里给一个能改的下拉就是撒谎——选了也不会有任何后端收到这件事。
 */
function boundSiteText(brief: SiteBrief): string {
  return brief.siteId ? `站点 #${brief.siteId}` : '还没有站点（后链路回填）'
}

async function load() {
  loading.value = true
  listError.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  try {
    const result: any = await siteBriefsApi.list({
      tenantId: filterTenantId.value ?? null,
      status: filterStatus.value || null
    })
    briefs.value = Array.isArray(result) ? result : (result?.records || [])
    emptyLine.value = result?.emptyLine || ''
    emptyReason.value = asEmptyReason(result?.emptyReason)
  } catch (error) {
    briefs.value = []
    listError.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

async function loadAux() {
  try {
    tenants.value = (await tenantApi.list()) || []
    tenantsFailed.value = false
  } catch (error) {
    tenantsFailed.value = true
  }
  try {
    vocabulary.value = await vocabularyApi.adminVocabulary()
  } catch (error) {
    // 词表只影响演示档位的中文显示：取不到就露码，不在这页弹错（列表本身更重要）
    vocabulary.value = null
  }
}

function onTenantFilterChange(value: unknown) {
  filterTenantId.value = value === null || value === undefined || value === '' ? undefined : Number(value)
  load()
}

/** 选完即筛（与租户那一格同一个时机）：清空回「全部状态」，不带空串去问后端 */
function onStatusFilterChange(value: unknown) {
  filterStatus.value = value === null || value === undefined ? '' : String(value)
  load()
}

const visibleBriefs = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query) return briefs.value
  return briefs.value.filter(brief => {
    const haystack = [
      `#${brief.id}`,
      String(brief.id),
      tenantLabel(brief),
      statusLabel(brief.status),
      demoModeLabel(brief.demoContentMode),
      boundSiteText(brief),
      brief.createdBy || ''
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(query)
  })
})

const hasKeyword = computed(() => keyword.value.trim().length > 0)
const noMatch = computed(
  () => hasKeyword.value && briefs.value.length > 0 && visibleBriefs.value.length === 0
)

const summaryBrief = computed(
  () => briefs.value.find(brief => brief.id === activeBriefId.value) ?? null
)

function createBrief() {
  router.push({ name: 'workspace-portal-brief-new' })
}

/** 详情是后链路的落点（这一单答了什么、后端渲染的是哪句话、名下列了哪些站）——先看它再决定改不改 */
function openDetail(brief: SiteBrief) {
  router.push({ name: 'workspace-portal-brief-detail', params: { id: String(brief.id) } })
}

function editBrief(brief: SiteBrief) {
  router.push({ name: 'workspace-portal-brief-intake', params: { id: String(brief.id) } })
}

function openSummary(brief: SiteBrief) {
  activeBriefId.value = brief.id
  summaryOpen.value = true
}

/** 点击整行打开右侧摘要抽屉；行内按钮/链接自己处理点击，不冒泡开抽屉 */
function rowAttrs(record: SiteBrief) {
  return {
    class: 'site-briefs-row',
    onClick: (event?: MouseEvent) => {
      const target = event?.target as HTMLElement | null
      if (target?.closest?.('button, a, input, .ant-select, .ant-tag')) return
      openSummary(record)
    }
  }
}

const columns = [
  { title: '单号', key: 'id', width: 90 },
  { title: '客户 / 站点', key: 'tenant', width: 240 },
  { title: '状态', key: 'status', width: 140 },
  { title: '候选套数', dataIndex: 'candidateCount', key: 'candidateCount', width: 100 },
  { title: '演示内容', key: 'demoMode', width: 140 },
  { title: '更新时间', key: 'updatedAt', width: 180 },
  { title: '负责人', key: 'owner', width: 120 },
  { title: '操作', key: 'op', width: 190 }
]

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.site-briefs.intro']
  robot.announce(
    { key: 'page.site-briefs.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadAux()
  load()
})
</script>

<template>
  <div class="site-briefs">
    <!-- 「这一页只列单」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <!-- 筛选靠左、动作靠右由 FilterBar 一处定（Spec-UI-2 规则 3） -->
    <FilterBar class="site-briefs__toolbar">
      <label class="site-briefs__search">
        <SearchOutlined class="site-briefs__search-icon" aria-hidden="true" />
        <input
          v-model.trim="keyword"
          type="search"
          class="site-briefs__search-input"
          placeholder="搜索客户 / 单号 / 状态"
          aria-label="搜索需求单"
        />
      </label>
      <a-select
        :value="filterTenantId"
        :options="tenantFilterOptions"
        :placeholder="tenantsFailed ? '客户没取到，刷新重试' : '全部客户'"
        allow-clear
        show-search
        option-filter-prop="label"
        style="width: 200px"
        @update:value="onTenantFilterChange"
      />
      <!-- 这一格原来是文本框（placeholder 写着「按状态代码过滤，如 draft / ready」）：
           列表每一行的状态都是中文，筛的时候却要人背英文码，同一件事两种说法。换成后端词表
           statusLabels 那一份中文下拉，一个码都不抄；词表没取到时不换成前端自己编的中文清单，
           宁可筛不动也把「没取到」摆在明面上（I-1）。 -->
      <a-select
        :value="filterStatus || undefined"
        :options="statusFilterOptions"
        :placeholder="statusFilterOptions.length ? '全部状态' : '状态中文还没取到，点刷新重试'"
        allow-clear
        style="width: 200px"
        @update:value="onStatusFilterChange"
      />
      <template #actions>
        <a-button @click="load">查询</a-button>
        <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
        <a-button type="primary" @click="createBrief">
          <template #icon><PlusOutlined /></template>
          新建需求单
        </a-button>
      </template>
    </FilterBar>

    <!-- 纯白列表卡：行高 44px、行 hover、点击行开右侧摘要抽屉 -->
    <UiCard class="site-briefs__card" padding="none">
      <template #header>
        <div class="site-briefs__card-head">
          <div class="site-briefs__card-title">
            <h3>需求单列表</h3>
            <p>点击任意一行查看需求单摘要与入口</p>
          </div>
          <span class="site-briefs__count">共 {{ briefs.length }} 条</span>
        </div>
      </template>

      <DataTable
        :data-source="visibleBriefs"
        :columns="columns"
        :loading="loading"
        :pagination="{ pageSize: 10, showTotal: (total: number) => `共 ${total} 条` }"
        row-key="id"
        bordered
        size="middle"
        :scroll="{ x: 1120 }"
        :custom-row="rowAttrs"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'id'">
            <!-- 单号本身就是入口：一行代表一次交付，先看它的详情，不是只能扑进表单 -->
            <a-button size="small" type="link" @click.stop="openDetail(record)">#{{ record.id }}</a-button>
          </template>
          <template v-else-if="column.key === 'tenant'">
            <div class="site-briefs__tenant">
              <span class="site-briefs__tenant-name">{{ tenantLabel(record) }}</span>
              <span class="site-briefs__tenant-sub">{{ boundSiteText(record) }}</span>
            </div>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag>{{ statusLabel(record.status) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'candidateCount'">{{ record.candidateCount ?? '-' }}</template>
          <template v-else-if="column.key === 'demoMode'">{{ demoModeLabel(record.demoContentMode) }}</template>
          <template v-else-if="column.key === 'updatedAt'">{{ formatDateTime(record.updatedAt || record.createdAt) }}</template>
          <template v-else-if="column.key === 'owner'">{{ record.createdBy || '-' }}</template>
          <template v-else-if="column.key === 'op'">
            <a-space wrap>
              <a-button size="small" type="link" @click.stop="openDetail(record)">详情</a-button>
              <a-button size="small" type="link" @click.stop="editBrief(record)">录入/编辑</a-button>
            </a-space>
          </template>
        </template>

        <template #emptyText>
          <div v-if="noMatch" class="site-briefs__no-match">
            没有匹配「{{ keyword }}」的需求单，换个关键词或清空搜索再看。
          </div>
          <template v-else>
            <!-- 读失败不冒充「一单都没有」：空态那句话只留给真的没有单。
                 同一把刀也砍「还没取到」：第一次加载在飞时 dataSource 天然是空的，
                 那时候摆「还没有需求单」等于在列表明明有 20 单的机器上闪一句假空态（2026-10-16 走查现场看到）。
                 「这一档读不到」与「真的没有」现在是两句不同的话，都由后端那一份成因说了算。 -->
            <empty-list-hint
              :loading="loading"
              :read-failed="listError"
              :retry="load"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :can-create="true"
              create-label="现在就去录一份"
              @create="createBrief"
            />
            <p v-if="!loading && !listError && emptyReason === 'NONE'" class="site-briefs__empty-next">
              下一步是录一份前采需求单（13 题，以勾选为主）——这份需求就是 AI 出候选站的输入。<br />
              出方案、预览这些要等生成链路接通后才有，那时它们有自己的入口；今天这里不摆点了没反应的按钮。
            </p>
          </template>
        </template>
      </DataTable>
    </UiCard>

    <!-- 右侧摘要抽屉：一行摘要 + 「查看详情」「继续向导」两个去处 -->
    <UiDrawer
      v-model:open="summaryOpen"
      :title="summaryBrief ? `需求单 #${summaryBrief.id}` : '需求单摘要'"
      :subtitle="summaryBrief ? tenantLabel(summaryBrief) : ''"
      :width="440"
    >
      <div v-if="summaryBrief" class="brief-detail">
        <div class="brief-detail__hero">
          <span class="brief-detail__avatar" aria-hidden="true">{{ tenantInitial(summaryBrief) }}</span>
          <div class="brief-detail__hero-info">
            <strong class="brief-detail__hero-name">{{ tenantLabel(summaryBrief) }}</strong>
            <div class="brief-detail__hero-tags">
              <a-tag>{{ statusLabel(summaryBrief.status) }}</a-tag>
              <span class="brief-detail__hero-sub">{{ boundSiteText(summaryBrief) }}</span>
            </div>
          </div>
        </div>

        <dl class="brief-detail__list">
          <div class="brief-detail__item">
            <dt>单号</dt>
            <dd>#{{ summaryBrief.id }}</dd>
          </div>
          <div class="brief-detail__item">
            <dt>状态</dt>
            <dd>{{ statusLabel(summaryBrief.status) }}</dd>
          </div>
          <div class="brief-detail__item">
            <dt>候选套数</dt>
            <dd>{{ summaryBrief.candidateCount ?? '-' }}</dd>
          </div>
          <div class="brief-detail__item">
            <dt>演示内容</dt>
            <dd>{{ demoModeLabel(summaryBrief.demoContentMode) }}</dd>
          </div>
          <div class="brief-detail__item">
            <dt>负责人</dt>
            <dd>{{ summaryBrief.createdBy || '-' }}</dd>
          </div>
          <div class="brief-detail__item">
            <dt>更新时间</dt>
            <dd>{{ formatDateTime(summaryBrief.updatedAt || summaryBrief.createdAt) }}</dd>
          </div>
          <div class="brief-detail__item brief-detail__item--full">
            <dt>创建时间</dt>
            <dd>{{ formatDateTime(summaryBrief.createdAt) }}</dd>
          </div>
          <div class="brief-detail__item brief-detail__item--full">
            <dt>绑定站点</dt>
            <dd>{{ boundSiteText(summaryBrief) }}</dd>
          </div>
        </dl>
      </div>

      <template v-if="summaryBrief" #footer>
        <a-button @click="editBrief(summaryBrief)">继续向导</a-button>
        <a-button @click="openDetail(summaryBrief)">查看详情</a-button>
      </template>
    </UiDrawer>
  </div>
</template>

<style scoped lang="less">
.site-briefs {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.site-briefs__toolbar {
  margin-bottom: 0;
}

/* 页内搜索：轻玻璃工具控件，只在工具栏上 */
.site-briefs__search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md);
  width: 220px;
  max-width: 100%;
  padding: 0 10px;
  color: var(--ui-label-2);
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;
}

.site-briefs__search:focus-within {
  border-color: var(--ui-accent);
  box-shadow: var(--ui-shadow-focus);
}

.site-briefs__search-icon {
  flex: none;
  font-size: 12px;
  color: var(--ui-label-3);
}

.site-briefs__search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  background: transparent;
  border: 0;
  outline: none;
}

.site-briefs__search-input::placeholder {
  color: var(--ui-placeholder);
}

/* 纯白列表卡 */
.site-briefs__card {
  overflow: hidden;
}

.site-briefs__card :deep(.ui-card__header) {
  margin-bottom: 0;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.site-briefs__card :deep(.ui-card__body) {
  padding: 0;
}

.site-briefs__card-head {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  min-width: 0;
}

.site-briefs__card-title {
  min-width: 0;

  h3 {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  p {
    margin: 2px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }
}

.site-briefs__count {
  flex: none;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.site-briefs__card :deep(.ant-table) {
  color: var(--ui-label);
  background: var(--ui-surface);
  border-radius: 0;
}

.site-briefs__card :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.site-briefs__card :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
}

.site-briefs__card :deep(.ant-table-tbody > tr.site-briefs-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.site-briefs__card :deep(.ant-table-tbody > tr.site-briefs-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.site-briefs__card :deep(.ant-table-tbody > tr.site-briefs-row:focus-visible) {
  outline: 3px solid var(--ui-accent);
  outline-offset: -3px;
}

.site-briefs__tenant {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.site-briefs__tenant-name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.site-briefs__tenant-sub {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.4;
}

.site-briefs__empty-next {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  text-align: center;
}

.site-briefs__no-match {
  padding: 18px 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  text-align: center;
}

/* 摘要抽屉 */
.brief-detail {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.brief-detail__hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.brief-detail__avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.brief-detail__hero-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.brief-detail__hero-name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brief-detail__hero-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.brief-detail__hero-sub {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.brief-detail__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.brief-detail__item {
  min-width: 0;
  padding: 10px 12px;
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
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    word-break: break-word;
  }
}

.brief-detail__item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

@media (max-width: 640px) {
  .site-briefs__search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .site-briefs__search,
  .site-briefs__card :deep(.ant-table-tbody > tr.site-briefs-row) {
    transition: none;
  }
}
</style>
