<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { PlusOutlined } from '@ant-design/icons-vue'
import { briefStatusLabel, siteBriefsApi, vocabularyApi, type SiteBrief, type SiteBriefVocabulary } from '@/api/siteBriefs'
import { tenantApi } from '@/api/workspace'
import EmptyListHint from '@/components/EmptyListHint.vue'
import DataTable from '@/components/DataTable.vue'
import FilterBar from '@/components/FilterBar.vue'
import { asEmptyReason, type EmptyReason } from '@/utils/emptyPage'
import type { Tenant } from '@/types/workspace'
import PageTitle from '../../components/PageTitle.vue'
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

const columns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
  { title: '客户', key: 'tenant', width: 180 },
  { title: '状态', key: 'status', width: 140 },
  { title: '候选套数', dataIndex: 'candidateCount', key: 'candidateCount', width: 100 },
  { title: '演示内容', key: 'demoMode', width: 140 },
  { title: '绑定站点', key: 'site', width: 170 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'op', width: 190 }
]

/**
 * 绑定站点这一列是纯文本：站是后链路建出来再回填 `site_id` 的（转正动作在流水线里），
 * 在列表里给一个能改的下拉就是撒谎——选了也不会有任何后端收到这件事。
 */
function boundSiteText(brief: SiteBrief): string {
  return brief.siteId ? `站点 #${brief.siteId}` : '还没有站点（后链路回填）'
}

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

    <DataTable
      :data-source="briefs"
      :columns="columns"
      :loading="loading"
      :pagination="{ pageSize: 10, showTotal: (total: number) => `共 ${total} 条` }"
      row-key="id"
      bordered
      size="middle"
      :scroll="{ x: 1120 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'id'">
          <!-- 单号本身就是入口：一行代表一次交付，先看它的详情，不是只能扑进表单 -->
          <a-button size="small" type="link" @click="openDetail(record)">#{{ record.id }}</a-button>
        </template>
        <template v-else-if="column.key === 'tenant'">{{ tenantLabel(record) }}</template>
        <template v-else-if="column.key === 'status'">
          <a-tag>{{ statusLabel(record.status) }}</a-tag>
        </template>
        <template v-else-if="column.key === 'candidateCount'">{{ record.candidateCount ?? '-' }}</template>
        <template v-else-if="column.key === 'demoMode'">{{ demoModeLabel(record.demoContentMode) }}</template>
        <template v-else-if="column.key === 'createdAt'">{{ formatDateTime(record.createdAt) }}</template>
        <template v-else-if="column.key === 'site'">{{ boundSiteText(record) }}</template>
        <template v-else-if="column.key === 'op'">
          <a-space wrap>
            <a-button size="small" type="link" @click="openDetail(record)">详情</a-button>
            <a-button size="small" type="link" @click="editBrief(record)">录入/编辑</a-button>
          </a-space>
        </template>
      </template>

      <template #emptyText>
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
    </DataTable>
  </div>
</template>

<style scoped>
.site-briefs__toolbar {
  margin-bottom: 16px;
}
.site-briefs__empty-next {
  margin: 8px 0 0;
  color: var(--admin-text-secondary);
  text-align: center;
}
</style>
