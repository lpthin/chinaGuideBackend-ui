<template>
  <div class="contract-ledger-page">
    <!-- 「台账管到哪、不管什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <div class="contract-stats">
      <UiStatTile label="合同数" :value="readable ? summary.total : '—'" tone="blue" />
      <UiStatTile label="未交付" :value="readable ? summary.notDelivered : '—'" tone="orange" />
      <UiStatTile label="30 天内到期" :value="readable ? summary.expiringSoon : '—'" tone="indigo" />
    </div>

    <div class="contract-toolbar">
      <div class="contract-toolbar__row">
        <a-input-search
          v-model:value="keyword"
          class="contract-search"
          placeholder="搜索客户 / 合同号 / 负责人"
          allow-clear
        />
        <UiSegmented v-model="renewalTab" :options="renewalSegOptions" size="md" aria-label="续费状态" />
        <UiFilterPopover
          label="筛选"
          title="筛选合同"
          :active-count="advancedFilterCount"
          width="280"
          @reset="resetAdvanced"
          @apply="load"
        >
          <label class="filter-field">
            <span class="filter-field__label">客户</span>
            <a-select
              v-model:value="filters.tenantId"
              placeholder="全部客户"
              allow-clear
              show-search
              option-filter-prop="label"
              style="width: 100%"
              :options="tenantOptions"
            />
          </label>
          <label class="filter-field">
            <span class="filter-field__label">到期天数</span>
            <a-input-number
              v-model:value="filters.expiringDays"
              placeholder="到期天数（如 30）"
              style="width: 100%"
            />
          </label>
        </UiFilterPopover>
        <span class="contract-toolbar__spacer"></span>
        <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
        <a-button type="primary" class="contract-create-btn" @click="openCreate">新增台账</a-button>
      </div>
    </div>

    <UiCard class="contract-card" padding="none">
      <template #header>
        <div class="contract-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">合同列表</h3>
            <p class="panel-sub">点击任意一行查看合同摘要与备注</p>
          </div>
          <span class="contract-card__count">共 {{ displayRows.length }} 条</span>
        </div>
      </template>

      <div class="contract-table-wrap">
        <DataTable
          :data-source="displayRows"
          :columns="columns"
          :loading="loading"
          row-key="id"
          :pagination="false"
          :custom-row="contractRow"
        >
          <template #emptyText>
            <p v-if="keyword.trim()">没有匹配「{{ keyword.trim() }}」的合同台账。</p>
            <p v-else>还没有合同台账：点右上角「新增台账」把线下合同号抄进来。</p>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'tenant'">
              <div class="contract-tenant">{{ record.tenantName || `客户 #${record.tenantId}` }}</div>
              <div class="contract-ledger-page__muted">{{ record.contractNo }}</div>
            </template>
            <template v-else-if="column.key === 'delivered'">
              <a-tag :color="record.deliveredAt ? 'green' : 'orange'">{{ record.deliveredAt ? '已交付' : '未交付' }}</a-tag>
            </template>
            <template v-else-if="column.key === 'expires'">
              {{ record.expiresAt || '未定期' }}
              <a-tag v-if="expiring(record)" color="red" class="contract-ledger-page__tag">快到期</a-tag>
            </template>
            <template v-else-if="column.key === 'renewal'">
              <a-tag :color="renewalColor(record.renewalStatus)">{{ RENEWAL_LABELS[record.renewalStatus] || record.renewalStatus }}</a-tag>
            </template>
            <template v-else-if="column.key === 'op'">
              <a-space size="4">
                <a-button size="small" type="link" @click.stop="openEdit(record)">编辑</a-button>
                <span @click.stop>
                  <a-popconfirm title="删除这一条台账？线下合同与财务不受影响。" @confirm="remove(record)">
                    <a-button size="small" type="link" danger>删除</a-button>
                  </a-popconfirm>
                </span>
              </a-space>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 合同摘要：右侧 440px 玻璃抽屉 -->
    <UiDrawer
      v-model:open="detailOpen"
      :title="activeRow ? (activeRow.tenantName || `客户 #${activeRow.tenantId}`) : '合同摘要'"
      :subtitle="activeRow ? activeRow.contractNo : ''"
      :width="440"
    >
      <div v-if="activeRow" class="contract-detail">
        <div class="detail-hero">
          <div class="detail-hero__info">
            <strong class="detail-hero__name">{{ activeRow.tenantName || `客户 #${activeRow.tenantId}` }}</strong>
            <span class="detail-hero__sub">{{ activeRow.contractNo }}</span>
          </div>
          <div class="detail-hero__tags">
            <a-tag :color="activeRow.deliveredAt ? 'green' : 'orange'">{{ activeRow.deliveredAt ? '已交付' : '未交付' }}</a-tag>
            <a-tag :color="renewalColor(activeRow.renewalStatus)">{{ RENEWAL_LABELS[activeRow.renewalStatus] || activeRow.renewalStatus }}</a-tag>
            <a-tag v-if="expiring(activeRow)" color="red">快到期</a-tag>
          </div>
        </div>

        <dl class="detail-list">
          <div class="detail-item">
            <dt>客户</dt>
            <dd>{{ activeRow.tenantName || `客户 #${activeRow.tenantId}` }}</dd>
          </div>
          <div class="detail-item">
            <dt>合同号</dt>
            <dd>{{ activeRow.contractNo }}</dd>
          </div>
          <div class="detail-item">
            <dt>签约日期</dt>
            <dd>{{ activeRow.signedDate || '未填写' }}</dd>
          </div>
          <div class="detail-item">
            <dt>交付时间</dt>
            <dd>{{ activeRow.deliveredAt || '未交付' }}</dd>
          </div>
          <div class="detail-item">
            <dt>到期日</dt>
            <dd>{{ activeRow.expiresAt || '未定期' }}</dd>
          </div>
          <div class="detail-item">
            <dt>续费状态</dt>
            <dd>{{ RENEWAL_LABELS[activeRow.renewalStatus] || activeRow.renewalStatus }}</dd>
          </div>
          <div class="detail-item">
            <dt>负责人</dt>
            <dd>{{ activeRow.owner || '未指定' }}</dd>
          </div>
          <div class="detail-item detail-item--full">
            <dt>备注</dt>
            <dd>{{ activeRow.note || '无' }}</dd>
          </div>
        </dl>
      </div>
      <UiEmpty v-else size="sm" title="还没有选中合同" description="在列表里点一行查看合同摘要与备注" />
      <template #footer>
        <template v-if="activeRow">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-button @click="editFromDetail">编辑台账</a-button>
        </template>
      </template>
    </UiDrawer>

    <!-- 新增/编辑合同台账：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="formOpen"
      :title="editingId ? '编辑合同台账' : '新增合同台账'"
      :width="520"
      confirm-text="确定"
      :loading="saving"
      @confirm="submit"
    >
      <a-form layout="vertical" class="contract-form">
        <a-form-item label="客户" required>
          <a-select v-model:value="form.tenantId" show-search option-filter-prop="label" :options="tenantOptions" :disabled="!!editingId" />
        </a-form-item>
        <a-form-item label="合同编号" required>
          <a-input v-model:value="form.contractNo" placeholder="线下合同号原样抄进来" />
        </a-form-item>
        <a-form-item label="签约日期">
          <a-date-picker v-model:value="form.signedDate" value-format="YYYY-MM-DD" style="width: 100%" />
        </a-form-item>
        <a-form-item label="交付时间">
          <a-date-picker v-model:value="form.deliveredAt" show-time value-format="YYYY-MM-DDTHH:mm:ss" style="width: 100%" />
        </a-form-item>
        <a-form-item label="到期日">
          <a-date-picker v-model:value="form.expiresAt" value-format="YYYY-MM-DD" style="width: 100%" />
        </a-form-item>
        <a-form-item label="续费状态">
          <a-select v-model:value="form.renewalStatus" :options="renewalOptions" />
        </a-form-item>
        <a-form-item label="负责人">
          <a-input v-model:value="form.owner" placeholder="谁跟这一家" />
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model:value="form.note" :rows="3" placeholder="续费约定、特殊条款摘要（不写金额）" />
        </a-form-item>
      </a-form>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
// 模板里用了 PageTitle / DataTable，两个都要显式引入：漏一个 Vue 就报 Failed to resolve component
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import {
  UiCard,
  UiStatTile,
  UiSegmented,
  UiSheet,
  UiDrawer,
  UiFilterPopover,
  UiEmpty,
} from '../../components/ui'
import { contractApi, RENEWAL_LABELS, type ContractQuery, type TenantContractRow } from '../../api/contracts'
import { tenantApi } from '../../api/workspace'
import type { Tenant } from '../../types/workspace'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const rows = ref<TenantContractRow[]>([])
const tenants = ref<Tenant[]>([])
const summary = reactive({ total: 0, notDelivered: 0, expiringSoon: 0 })
const loading = ref(false)
const saving = ref(false)
const readable = ref(true)

const filters = reactive<ContractQuery>({})
const tenantOptions = ref<Array<{ value: number; label: string }>>([])

const renewalOptions = [
  { value: 'active', label: '履约中' },
  { value: 'renewing', label: '续费中' },
  { value: 'expired', label: '已到期' },
  { value: 'churned', label: '已流失' }
]

const renewalSegOptions = [{ label: '全部', value: 'all' }, ...renewalOptions]

/** 续费状态分段：全部 = 不发 renewalStatus，其余沿用原下拉的四个值 */
const renewalTab = computed({
  get: () => filters.renewalStatus || 'all',
  set: (value: string | number) => {
    const next = String(value)
    filters.renewalStatus = next === 'all' ? undefined : next
    void load()
  }
})

/** 本地关键字搜索：只筛当前已读到的行，不往接口塞后端没有的参数 */
const keyword = ref('')
const displayRows = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  if (!q) return rows.value
  return rows.value.filter(row => {
    const fields = [row.tenantName, row.contractNo, row.owner, row.note]
    return fields.some(field => String(field || '').toLowerCase().includes(q))
  })
})

const advancedFilterCount = computed(
  () => (filters.tenantId != null ? 1 : 0) + (filters.expiringDays != null ? 1 : 0)
)

const detailOpen = ref(false)
const activeRow = ref<TenantContractRow | null>(null)

const columns = [
  { title: '客户 / 合同号', key: 'tenant', width: 220 },
  { title: '签约', dataIndex: 'signedDate', key: 'signedDate', width: 110 },
  { title: '交付', key: 'delivered', width: 100 },
  { title: '到期', key: 'expires', width: 160 },
  { title: '续费', key: 'renewal', width: 100 },
  { title: '负责人', dataIndex: 'owner', key: 'owner', width: 110 },
  { title: '备注', dataIndex: 'note', key: 'note' },
  { title: '操作', key: 'op', width: 130 }
]

const formOpen = ref(false)
const editingId = ref<number | null>(null)
const form = reactive<Partial<TenantContractRow>>({
  tenantId: undefined,
  contractNo: '',
  signedDate: null,
  deliveredAt: null,
  expiresAt: null,
  renewalStatus: 'active',
  owner: '',
  note: ''
})

async function load() {
  loading.value = true
  try {
    const res = await contractApi.list(filters)
    rows.value = res.records ?? []
    Object.assign(summary, res.summary ?? { total: 0, notDelivered: 0, expiringSoon: 0 })
    readable.value = true
    // 读到以后把上一次那条读失败弹窗撤掉，别让一条旧错挂在屏上继续念
    message.destroy('contract-ledger-read')
  } catch (e) {
    rows.value = []
    readable.value = false
    // 按 2026-12-14 拍板：这类读失败用弹窗当面说，不再在页面里插一行红字。
    // key 固定，连续重试/切筛选只更新同一条，不会把弹窗堆成一列。
    const text = e instanceof Error ? e.message : String(e)
    message.error({
      content: `这一发读失败：${text}。上面三格不摆成 0。`,
      key: 'contract-ledger-read'
    })
  } finally {
    loading.value = false
  }
}

function resetAdvanced() {
  filters.tenantId = undefined
  filters.expiringDays = undefined
  void load()
}

function expiring(record: TenantContractRow) {
  if (!record.expiresAt) return false
  const days = (new Date(record.expiresAt).getTime() - Date.now()) / 86_400_000
  return days >= 0 && days <= 30
}

function renewalColor(status: string) {
  return status === 'active' ? 'green' : status === 'renewing' ? 'blue' : status === 'expired' ? 'orange' : 'default'
}

/** 点击整行打开右侧合同摘要抽屉 */
function contractRow(record: TenantContractRow) {
  return {
    class: 'contract-row',
    onClick: () => {
      activeRow.value = record
      detailOpen.value = true
    }
  }
}

function editFromDetail() {
  if (!activeRow.value) return
  detailOpen.value = false
  openEdit(activeRow.value)
}

function openCreate() {
  editingId.value = null
  Object.assign(form, { tenantId: undefined, contractNo: '', signedDate: null, deliveredAt: null, expiresAt: null, renewalStatus: 'active', owner: '', note: '' })
  formOpen.value = true
}

function openEdit(row: TenantContractRow) {
  editingId.value = row.id
  Object.assign(form, {
    tenantId: row.tenantId,
    contractNo: row.contractNo,
    signedDate: row.signedDate,
    deliveredAt: row.deliveredAt,
    expiresAt: row.expiresAt,
    renewalStatus: row.renewalStatus,
    owner: row.owner,
    note: row.note
  })
  formOpen.value = true
}

async function submit() {
  if (!form.tenantId || !form.contractNo?.trim()) {
    message.warning('客户与合同编号是必填项')
    return
  }
  saving.value = true
  try {
    if (editingId.value) {
      await contractApi.update(editingId.value, form)
      message.success('台账已更新')
    } else {
      await contractApi.create(form)
      message.success('台账已新增')
    }
    formOpen.value = false
    await load()
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e))
  } finally {
    saving.value = false
  }
}

async function remove(row: TenantContractRow) {
  try {
    await contractApi.remove(row.id)
    message.success('已删除')
    await load()
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e))
  }
}

onMounted(async () => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['workspace.contract-ledger.intro']
  robot.announce(
    { key: 'workspace.contract-ledger.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await load()
  try {
    const list = await tenantApi.list()
    tenants.value = Array.isArray(list) ? list : []
    tenantOptions.value = tenants.value.map(t => ({ value: t.id, label: `${t.name}（${t.code}）` }))
  } catch {
    tenantOptions.value = []
  }
})
</script>

<style scoped lang="less">
.contract-ledger-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 三张纯白指标卡 */
.contract-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

/* 玻璃工具栏：只用于工具控件，不用于内容卡片 */
.contract-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.contract-toolbar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.contract-search {
  width: min(260px, 100%);

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-input::placeholder) {
    color: var(--ui-placeholder);
  }

  :deep(.ant-input-group-addon) {
    background: transparent;
  }
}

.contract-toolbar :deep(.ui-filter-trigger) {
  height: var(--ui-control-height-md);
  font-size: var(--ui-font-caption);
}

.contract-toolbar__spacer {
  flex: 1;
  min-width: 0;
}

.contract-create-btn.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.filter-field__label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.4;
}

/* 纯白内容卡 */
.contract-card {
  overflow: hidden;
}

.contract-card :deep(.ui-card__header) {
  margin-bottom: 0;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.contract-card :deep(.ui-card__body) {
  padding: 0;
}

.contract-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.contract-card__count {
  flex: none;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.contract-table-wrap {
  min-width: 0;
}

.contract-table-wrap :deep(.ant-table) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  background: var(--ui-surface);
  border-radius: 0;
}

.contract-table-wrap :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.contract-table-wrap :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
}

.contract-table-wrap :deep(.ant-table-tbody > tr.contract-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.contract-table-wrap :deep(.ant-table-tbody > tr.contract-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.contract-tenant {
  color: var(--ui-label);
  font-weight: 500;
}

.contract-ledger-page__muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.contract-ledger-page__tag {
  margin-left: 6px;
}

/* 合同摘要抽屉 */
.contract-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detail-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-hero__info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.detail-hero__name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-hero__sub {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.detail-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.detail-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-item {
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

.detail-item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

/* 新增/编辑合同 Sheet */
.contract-form :deep(.ant-form-item) {
  margin-bottom: 12px;
}

.contract-form :deep(.ant-form-item:last-child) {
  margin-bottom: 0;
}

@media (max-width: 1100px) {
  .contract-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .contract-stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .contract-search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .contract-table-wrap :deep(.ant-table-tbody > tr.contract-row) {
    transition: none;
  }
}
</style>
