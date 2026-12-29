<template>
  <div class="contract-ledger-page">
    <PageTitle description="客户合同、交付、到期与续费状态：回答「谁快到期、谁欠续费、谁还没交付」。这里只管状态，收款与发票仍在合同与财务。" />

    <a-row :gutter="16" class="stat-row">
      <a-col :xs="8"><div class="stat-card"><a-statistic title="合同数" :value="readable ? summary.total : '—'" /></div></a-col>
      <a-col :xs="8"><div class="stat-card"><a-statistic title="未交付" :value="readable ? summary.notDelivered : '—'" /></div></a-col>
      <a-col :xs="8"><div class="stat-card"><a-statistic title="30 天内到期" :value="readable ? summary.expiringSoon : '—'" /></div></a-col>
    </a-row>

    <FilterBar>
      <a-select v-model:value="filters.tenantId" placeholder="全部客户" allow-clear show-search option-filter-prop="label"
                style="width: 220px" :options="tenantOptions" @change="load" />
      <a-select v-model:value="filters.renewalStatus" placeholder="全部续费状态" allow-clear style="width: 150px"
                :options="renewalOptions" @change="load" />
      <a-input-number v-model:value="filters.expiringDays" placeholder="到期天数（如 30）" style="width: 160px" @change="load" />
      <template #actions>
        <a-button :loading="loading" @click="load">刷新</a-button>
        <a-button type="primary" @click="openCreate">新增台账</a-button>
      </template>
    </FilterBar>

    <DataTable :data-source="rows" :columns="columns" :loading="loading" row-key="id" :pagination="false">
      <template #emptyText><p>还没有合同台账：点右上角「新增台账」把线下合同号抄进来。</p></template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'tenant'">
          <div>{{ record.tenantName || `客户 #${record.tenantId}` }}</div>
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
            <a-button size="small" type="link" @click="openEdit(record)">编辑</a-button>
            <a-popconfirm title="删除这一条台账？线下合同与财务不受影响。" @confirm="remove(record)">
              <a-button size="small" type="link" danger>删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>
    </DataTable>

    <a-modal v-model:open="formOpen" :title="editingId ? '编辑合同台账' : '新增合同台账'" @ok="submit" :confirm-loading="saving">
      <a-form layout="vertical">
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
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
// 模板里用了 PageTitle / FilterBar / DataTable，三个都要显式引入：漏一个 Vue 就报 Failed to resolve component
import PageTitle from '../../components/PageTitle.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { contractApi, RENEWAL_LABELS, type ContractQuery, type TenantContractRow } from '../../api/contracts'
import { tenantApi } from '../../api/workspace'
import type { Tenant } from '../../types/workspace'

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

function expiring(record: TenantContractRow) {
  if (!record.expiresAt) return false
  const days = (new Date(record.expiresAt).getTime() - Date.now()) / 86_400_000
  return days >= 0 && days <= 30
}

function renewalColor(status: string) {
  return status === 'active' ? 'green' : status === 'renewing' ? 'blue' : status === 'expired' ? 'orange' : 'default'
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

<style scoped>
.stat-row { margin-bottom: 16px; }
.stat-card { padding: 12px 16px; background: #fff; border-radius: 8px; }
.contract-ledger-page__muted { color: rgba(0, 0, 0, 0.45); font-size: 12px; }
.contract-ledger-page__tag { margin-left: 6px; }
</style>
