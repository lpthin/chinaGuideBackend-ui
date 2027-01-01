<template>
  <div class="store-manage-page">
    <record-list-page
      description="门户「联系我们」页地图上那些点位从这里录"
      :section="embedded"
      :loading="loading"
      :rows="rows"
      :columns="columns"
      :count-line="countLine"
      :read-failed="loadError"
      :retry="loadRows"
      own-line="还没有录过门店：点「新增门店」把第一家实体网点填进来"
      can-create
      create-label="新增门店"
      @create="openCreate"
    >
      <template #notice>
        <!-- 「门店按公司归属、地图只摆营业中」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
             首访说一句，全文留在页头问号里。 -->
        <a-alert v-if="optionsError" type="warning" show-icon :message="optionsError" />
      </template>

      <template #filters>
        <a-input
          v-model:value="query.keyword"
          style="width: 200px"
          placeholder="按名字筛（地址不参与筛选）"
          allow-clear
          @press-enter="loadRows"
        />
        <a-select
          v-model:value="query.status"
          style="width: 160px"
          placeholder="全部状态"
          allow-clear
          :options="statusFilterOptions"
        />
      </template>

      <template #actions>
        <a-space wrap>
          <a-button :loading="loading" :disabled="loading" @click="loadRows">搜索</a-button>
          <a-button @click="resetQuery">重置</a-button>
          <a-button type="primary" @click="openCreate">
            <template #icon><PlusOutlined /></template>
            新增门店
          </a-button>
        </a-space>
      </template>

      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'card'">
          <article
            class="store-card"
            tabindex="0"
            @click="openEdit(record)"
            @keydown.enter="openEdit(record)"
          >
            <header class="store-card__head">
              <div class="store-card__identity">
                <h3 class="store-name">{{ record.name }}</h3>
                <div class="store-card__status">
                  <a-tag :color="statusColor(record.status)">{{ statusLabel(record.status) }}</a-tag>
                  <span class="store-visibility" :class="{ 'is-on': statusVisible(record.status) }">
                    {{ statusVisible(record.status) ? '门户展示中' : '门户不展示' }}
                  </span>
                </div>
              </div>
              <span class="store-card__order">排序 {{ record.sortOrder }}</span>
            </header>

            <div class="store-card__lines">
              <p class="store-line">
                <span class="store-line__label">地址</span>
                <span class="store-line__value store-ellipsis" :title="record.address || ''">{{ record.address || '未填地址' }}</span>
              </p>
              <div v-if="hasCoord(record)" class="store-muted">
                {{ record.longitude }}, {{ record.latitude }}
              </div>
              <div v-if="!record.address && !hasCoord(record)" class="store-warn">
                既没地址也没经纬度：门户地图上指不出这一家
              </div>
              <div v-else-if="!hasCoord(record)" class="store-muted">没有经纬度：跳转按地址搜</div>
              <p class="store-line">
                <span class="store-line__label">电话</span>
                <span class="store-line__value">{{ record.phone || '—' }}</span>
              </p>
              <p v-if="record.businessHours" class="store-muted">营业时间 {{ record.businessHours }}</p>
            </div>

            <div v-if="offPortalReason(record)" class="store-warn store-card__warn">{{ offPortalReason(record) }}</div>

            <footer class="store-card__foot">
              <span class="store-updated">
                {{ formatDateTime(record.updatedAt) }}<template v-if="record.updateBy"> · {{ record.updateBy }}</template>
              </span>
              <span class="store-card__actions" @click.stop>
                <a-button type="link" size="small" @click.stop="openEdit(record)">编辑</a-button>
                <a-popconfirm
                  :title="`确定删除「${record.name}」吗？门户地图上这一格会一起消失`"
                  @confirm="handleDelete(record)"
                >
                  <a-button type="link" size="small" danger @click.stop>删除</a-button>
                </a-popconfirm>
              </span>
            </footer>
          </article>
        </template>
      </template>
    </record-list-page>

    <a-modal
      v-model:open="formVisible"
      wrap-class-name="store-editor-modal"
      :title="editingId ? '编辑门店' : '新增门店'"
      width="480px"
      :confirm-loading="saving"
      ok-text="保存"
      @ok="submitForm"
    >
      <!-- 后端那句中文拒绝原因原样上屏：坐标超范围、名称超长这类话，重写一遍只会含糊 -->
      <a-alert v-if="formError" type="error" show-icon :message="formError" style="margin-bottom: 12px" />
      <a-form :model="form" layout="vertical">
        <a-form-item label="门店名称" required>
          <a-input v-model:value="form.name" placeholder="访客要在地图上认出的那个名字" />
        </a-form-item>
        <a-form-item label="地址">
          <a-input v-model:value="form.address" placeholder="填到能被找到的程度；没有经纬度时这一格就是必填" />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="经度">
              <a-input v-model:value="form.longitude" placeholder="如 120.15000000，最多 8 位小数" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="纬度">
              <a-input v-model:value="form.latitude" placeholder="如 30.25000000，与经度一起填" />
            </a-form-item>
          </a-col>
        </a-row>
        <p class="store-manage-page__hint">
          经纬度要么两个都填、要么两个都空着只填地址；两个都填时跳转用坐标，只有地址时跳转按地址搜。
        </p>
        <a-form-item label="联系电话">
          <a-input v-model:value="form.phone" placeholder="可选，如 0571-88886666" />
        </a-form-item>
        <a-form-item label="营业状态">
          <a-select v-model:value="form.status" :options="statusFormOptions" />
          <p v-if="!statusVisibleOnPortal" class="store-manage-page__hint">
            这一档不会出现在门户地图上，只是留着以后恢复用。
          </p>
        </a-form-item>

        <!-- 高级字段折叠：营业时间与排序不常改，收起后表单更短 -->
        <details class="store-advanced">
          <summary class="store-advanced__summary">高级设置（营业时间 / 排序）</summary>
          <div class="store-advanced__body">
            <a-form-item label="营业时间">
              <a-input v-model:value="form.businessHours" placeholder="可选，如 周一至周六 9:00–18:00" />
            </a-form-item>
            <a-form-item label="排序">
              <a-input-number v-model:value="form.sortOrder" :min="0" style="width: 100%" />
              <p class="store-manage-page__hint">数字小的排在前面，地图的点位上限也按它取。</p>
            </a-form-item>
          </div>
        </details>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import { PlusOutlined } from '@ant-design/icons-vue'
import { portalStoreApi, type StoreForm, type StoreOptions, type StoreRow } from '../../api/portalStores'
import { formatDateTime } from '../../utils/format'
import RecordListPage from '../../components/RecordListPage.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌在「站点资料」的 tab 里时由外层页画标题，这一页不再重复一条页头
defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 租户侧「门店」录入页（Spec-D 收尾那一格：地图有渲染、没人往里写行）。
 *
 * 三条口径不在这里另立一套：状态三档的中文、「哪一档会上地图」、点位上限
 * 全来自 GET /options；后端那句中文拒绝原因原样上屏。
 *
 * 壳（筛选栏、表格、空态、读数那一行）走 Spec-Q 的 RecordListPage：这一家的读口不分页、
 * 也不回「是哪一种空」，所以空态交 `own-line` 那句具体的话，等后端哪天回了成因它自动让位。
 */

const loading = ref(false)
const saving = ref(false)
const rows = ref<StoreRow[]>([])
const total = ref(0)
const loadError = ref('')
const options = ref<StoreOptions | null>(null)
const optionsError = ref('')
const formVisible = ref(false)
const formError = ref('')
const editingId = ref<number | null>(null)

const query = reactive({ keyword: '', status: undefined as number | undefined })

const emptyForm = (): Required<StoreForm> & { longitude: string; latitude: string } => ({
  name: '',
  address: '',
  phone: '',
  longitude: '',
  latitude: '',
  businessHours: '',
  status: defaultStatus(),
  sortOrder: 0
})

const form = reactive<Required<StoreForm> & { longitude: string; latitude: string }>(emptyForm())

/**
 * 一列「卡片」承载整条门店：a-table 仍是同一份 DataTable（三态与空/错语义不动），
 * 列壳由样式铺成 2 列纯白卡片（窄屏降成 1 列）。
 */
const columns = [
  { title: '', key: 'card' }
]

function defaultStatus(): number {
  // 默认档取词表里「会上地图」的那一档（营业中）；词表还没读到时兜 1，与服务端列默认值同一语义
  return options.value?.statuses.find(item => item.visibleOnPortal)?.code ?? 1
}

const statusFilterOptions = computed(() =>
  (options.value?.statuses || []).map(item => ({ value: item.code, label: item.label })))

const statusFormOptions = computed(() =>
  (options.value?.statuses || []).map(item => ({ value: item.code, label: item.label })))

function statusLabel(code: number): string {
  return options.value?.statuses.find(item => item.code === code)?.label ?? `状态 ${code}`
}

function statusVisible(code: number): boolean {
  return options.value?.statuses.find(item => item.code === code)?.visibleOnPortal ?? false
}

function statusColor(code: number): string {
  return statusVisible(code) ? 'green' : 'default'
}

function hasCoord(record: StoreRow): boolean {
  return record.longitude !== null && record.longitude !== undefined
    && record.latitude !== null && record.latitude !== undefined
}

/**
 * 「这一家为什么在地图上找不到」：状态不在门户那一档，或者排在点位上限之后。
 *
 * 上限那条判断成立的前提是界面与门户翻同一份顺序（后端 StoreServiceTest 钉着这条），
 * 所以这里只在「没带筛选条件」时给结论——筛过的列表里那个下标不是门户里的下标，猜了就是谎报。
 */
function offPortalReason(record: StoreRow): string {
  if (!statusVisible(record.status)) {
    return `「${statusLabel(record.status)}」不在门户地图上`
  }
  const limit = options.value?.portalRowLimit
  if (!limit || query.keyword.trim() || query.status !== undefined) {
    return ''
  }
  const rank = rows.value.filter(item => statusVisible(item.status)).findIndex(item => item.id === record.id)
  return rank >= limit ? `营业中的第 ${rank + 1} 家，超出地图一次摆 ${limit} 个点位，不会显示` : ''
}

const statusCount = computed(() => rows.value.filter(item => statusVisible(item.status)).length)

const onPortalNotice = computed(() => {
  const limit = options.value?.portalRowLimit
  if (!limit || query.keyword.trim() || query.status !== undefined) {
    return ''
  }
  return `；其中 ${Math.min(statusCount.value, limit)} 家会出现在门户地图上（上限 ${limit} 个点位，按排序取靠前的）`
})

const statusVisibleOnPortal = computed(() => statusVisible(Number(form.status)))

/**
 * 读数那一行整句交给模板：量词「家」是这一屏的口径，模板不许替它换成「条」。
 * 读失败时空着——那一发没读回来行数，说「共 0 家」等于把失败报成「这家没门店」。
 */
const countLine = computed(() => {
  if (loadError.value) {
    return ''
  }
  return `共 ${total.value} 家${onPortalNotice.value}`
})

async function loadOptions() {
  try {
    options.value = await portalStoreApi.options()
    if (editingId.value === null && form.status === undefined) {
      form.status = defaultStatus()
    }
  } catch (error: any) {
    // 词表读不到只影响下拉与那句提醒，列表照样能翻——不把它演成「门店功能坏了」
    options.value = null
    optionsError.value = `门店词表取不到（${error?.message || '后端未响应'}）：状态中文与地图点位上限暂时念不出来，列表仍按后端给的码显示`
  }
}

async function loadRows() {
  loading.value = true
  loadError.value = ''
  try {
    const [list, count] = await Promise.all([
      portalStoreApi.list(query.keyword, query.status),
      portalStoreApi.count(query.keyword, query.status)
    ])
    rows.value = list || []
    total.value = Number(count) || 0
  } catch (error: any) {
    // 读失败与「还没有门店」是两件事：失败只说失败，空态那一句绝不一起冒出来
    rows.value = []
    total.value = 0
    loadError.value = `门店列表读取失败：${error?.message || '后端未响应'}`
  } finally {
    loading.value = false
  }
}

function resetQuery() {
  query.keyword = ''
  query.status = undefined
  loadRows()
}

function openCreate() {
  editingId.value = null
  formError.value = ''
  Object.assign(form, emptyForm())
  formVisible.value = true
}

function openEdit(record: StoreRow) {
  editingId.value = record.id
  formError.value = ''
  Object.assign(form, {
    name: record.name ?? '',
    address: record.address ?? '',
    phone: record.phone ?? '',
    longitude: record.longitude === null || record.longitude === undefined ? '' : String(record.longitude),
    latitude: record.latitude === null || record.latitude === undefined ? '' : String(record.latitude),
    businessHours: record.businessHours ?? '',
    status: record.status,
    sortOrder: record.sortOrder ?? 0
  })
  formVisible.value = true
}

async function submitForm() {
  const payload: StoreForm = {
    name: form.name,
    address: form.address || null,
    phone: form.phone || null,
    longitude: form.longitude.trim() || null,
    latitude: form.latitude.trim() || null,
    businessHours: form.businessHours || null,
    status: form.status,
    sortOrder: form.sortOrder
  }
  saving.value = true
  formError.value = ''
  try {
    if (editingId.value) {
      await portalStoreApi.update(editingId.value, payload)
      message.success('门店已更新')
    } else {
      await portalStoreApi.create(payload)
      message.success('门店已保存')
    }
    formVisible.value = false
    await loadRows()
  } catch (error: any) {
    // 后端的判据（名称必填/坐标配对/长度上限/状态白名单）在这里是唯一出处：原样上屏，不静默重试
    formError.value = error?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

async function handleDelete(record: StoreRow) {
  try {
    await portalStoreApi.remove(record.id)
    message.success(`「${record.name}」已删除，门户地图上不再摆它`)
    await loadRows()
  } catch (error: any) {
    message.error(error?.message || '删除失败')
  }
}

onMounted(async () => {
  // 门店归属口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.stores.intro']
  robot.announce(
    { key: 'portal.stores.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await loadOptions()
  await loadRows()
})
</script>

<style scoped lang="less">
.store-manage-page {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.record-list-page .ant-card) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.record-list-page .ant-card-head) {
    border-bottom-color: var(--ui-hairline);
  }

  :deep(.admin-filter-bar) {
    margin-bottom: var(--ui-gap);
  }

  :deep(.empty-line) {
    padding: 16px 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface-subtle);
    border: 1px dashed var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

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

  &__hint {
    margin: 4px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  /* 一张表仍由 DataTable 管三态与横向滚动；这里把行铺成两列纯白门店卡片 */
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
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
    grid-column: 1 / -1;
  }
}

.store-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  padding: 14px 16px 12px;
  color: var(--ui-label);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    border-color var(--ui-dur-fast) ease;
  animation: store-fade-in 0.26s var(--ui-ease-spring);

  &:hover,
  &:focus-visible {
    border-color: color-mix(in srgb, var(--ui-accent) 26%, transparent);
    box-shadow: var(--ui-shadow-card-hover);
    outline: none;
    transform: translateY(-2px);
  }

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  &__identity {
    min-width: 0;
  }

  &__status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 4px;

    :deep(.ant-tag) {
      margin-right: 0;
      border-radius: var(--ui-radius-pill);
    }
  }

  &__order {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__warn {
    padding: 6px 9px;
    background: color-mix(in srgb, var(--ui-orange-text) 10%, transparent);
    border-radius: var(--ui-radius-sm);
  }

  &__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__actions {
    flex: none;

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
}

@keyframes store-fade-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.store-name {
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.store-visibility {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);

  &.is-on {
    color: var(--ui-green-text);
  }
}

.store-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  margin: 0;

  &__label {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__value {
    min-width: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

.store-ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.store-muted {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.store-warn {
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
}

.store-updated {
  min-width: 0;
  overflow: hidden;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.store-advanced {
  margin-top: 4px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);

  &__summary {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    cursor: pointer;
  }

  &__body {
    margin-top: 10px;
  }
}

@media (max-width: 920px) {
  .store-manage-page :deep(.ant-table-tbody) {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .store-card {
    animation: none;
    transition: none;
  }
}

/* 编辑表单从右侧滑入（仍是 a-modal：测试与关闭语义不变，外观收成右侧抽屉） */
:global(.store-editor-modal .ant-modal) {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  margin: 0;
  padding-bottom: 0;
  max-width: calc(100vw - 12px);
}

:global(.store-editor-modal .ant-modal-content) {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  padding: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border-radius: var(--ui-radius-card) 0 0 var(--ui-radius-card);
  box-shadow: var(--ui-shadow-overlay);
}

:global(.store-editor-modal .ant-modal-header) {
  flex: none;
  margin: 0;
  padding: 14px 18px;
  background: transparent;
  border-bottom: 1px solid var(--ui-hairline);
  border-radius: 0;
}

:global(.store-editor-modal .ant-modal-title) {
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: 15px;
  font-weight: 600;
}

:global(.store-editor-modal .ant-modal-body) {
  flex: 1;
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
}

:global(.store-editor-modal .ant-modal-footer) {
  flex: none;
  margin: 0;
  padding: 12px 18px;
  border-top: 1px solid var(--ui-hairline);
}

:global(.store-editor-modal .ant-form-item-label > label) {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}
</style>
