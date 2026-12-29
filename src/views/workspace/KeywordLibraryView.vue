<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  DatabaseOutlined,
  ThunderboltOutlined,
  SettingOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  DeleteOutlined,
  UploadOutlined,
  FilterOutlined,
  AimOutlined,
  FundOutlined,
  FileSearchOutlined,
  RiseOutlined,
  CalendarOutlined,
  CheckOutlined,
} from '@ant-design/icons-vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import { keywordApi } from '../../api'
import { portalSitesApi } from '../../api/portalSites'
import { describeHttpError } from '../../api/http'
import {
  asEmptyReason,
  shouldJumpBackToFirstPage,
  JUMP_BACK_NOTICE,
  type EmptyReason,
} from '../../utils/emptyPage'
import { formatDateTime } from '../../utils/format'
import { PH_DASH } from '../../utils/display'
import { logError } from '../../utils/errorLog'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import StatusTag from '../../components/StatusTag.vue'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌进「写稿工作台 → 找选题」时由外壳负责屏名，不再重复渲染（2026-11-25）
defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const auth = useAuthStore()
/** 只读角色（如 VIEWER 只有 keyword:view）可以看词库，但不展示扩展/导入/删除等写入口 */
const canManageKeywords = computed(() => auth.isSuperAdmin || auth.hasPermission('keyword:manage'))
const loading = ref(false)
const expanding = ref(false)
const showImportModal = ref(false)
const showConfigModal = ref(false)
const searchText = ref('')
const stageFilter = ref<string>('all') // all / new / suggested / articled
// 相关性准入状态（服务端过滤）：all / pending_relevance。热词采集判成 unknown 的词在这里等人工确认
const statusFilter = ref<string>('all')
const categoryFilter = ref<string>('all')
const sortKey = ref<'suggestionCount' | 'articleCount'>('suggestionCount')
const sortOrder = ref<'asc' | 'desc'>('desc')
const selectedRowKeys = ref<number[]>([])
const importText = ref('')

const funnelChartRef = ref<HTMLElement>()
const stageChartRef = ref<HTMLElement>()
let funnelChart: ECharts | null = null
let stageChart: ECharts | null = null

interface KW {
  id: number
  tenantId: number
  rawKeyword: string
  normalizedKeyword: string
  category: string
  suggestionCount: number
  articleCount: number
  status: string
  sourceCodes: string
  priority: number
  createdAt: string
}

const keywords = ref<KW[]>([])
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)
// 这一屏没行时念哪一句只认后端那一格（唯一出处 EmptyResultReasons，界面不改写）
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')

const tablePagination = computed(() => ({
  current: currentPage.value,
  pageSize: pageSize.value,
  total: total.value,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (t: number) => `共 ${t} 条`,
  onChange: (page: number, size: number) => {
    currentPage.value = page
    pageSize.value = size
    loadKeywords()
  },
}))

const rowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: (string | number)[]) => {
    selectedRowKeys.value = keys.map(Number)
  },
}))

const libraryStats = reactive<{
  total: number
  cat_price: number; cat_choice: number; cat_effect: number; cat_guide: number
  cat_basic: number; cat_local: number; cat_news: number
  stage_new: number; stage_suggested: number; stage_articled: number
}>({
  total: 0,
  cat_price: 0, cat_choice: 0, cat_effect: 0, cat_guide: 0,
  cat_basic: 0, cat_local: 0, cat_news: 0,
  stage_new: 0, stage_suggested: 0, stage_articled: 0,
})

const expandConfig = reactive<{
  tenantId: number
  enabled: number
  weekday: string
  runTime: string
}>({
  tenantId: 0,
  enabled: 1,
  weekday: 'SUN',
  runTime: '03:00',
})

const WEEKDAY_OPTIONS = [
  { value: 'MON', label: '每周一' },
  { value: 'TUE', label: '每周二' },
  { value: 'WED', label: '每周三' },
  { value: 'THU', label: '每周四' },
  { value: 'FRI', label: '每周五' },
  { value: 'SAT', label: '每周六' },
  { value: 'SUN', label: '每周日' },
]

const WEEKDAY_TEXT: Record<string, string> = WEEKDAY_OPTIONS.reduce((acc, i) => ({ ...acc, [i.value]: i.label }), {})

const CATEGORY_OPTIONS = [
  { value: 'all', label: '全部分类' },
  { value: '价格', label: '价格' },
  { value: '选择', label: '选择' },
  { value: '效果', label: '效果' },
  { value: '攻略', label: '攻略' },
  { value: '基础', label: '基础' },
  { value: '本地服务', label: '本地服务' },
  { value: '行业动态', label: '行业动态' },
]

const nextRunText = computed(() => {
  if (requestedTenantId.value === null) return '—'
  const w = WEEKDAY_TEXT[expandConfig.weekday] || '每周日'
  const onOff = expandConfig.enabled === 1 ? '已开启' : '已关闭'
  return `${onOff} · ${w} ${expandConfig.runTime || '03:00'} 执行`
})

// 超管要选定一家客户才发请求；原来这里「没选就退回 1 号家」，读的、扩展的、导入的、删的都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的关键词。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的关键词。`
})

const notSentLine = ref('')

/** 站点维度筛选：同一租户下正式站与演示站的关键词分开看 */
const siteOptions = ref<Array<{ id: number; name: string; archived?: boolean }>>([])
const siteFilter = ref<number | undefined>(undefined)

async function loadSiteOptions() {
  try {
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows
      .filter((s: any) => s?.id != null)
      .map((s: any) => ({
        id: Number(s.id),
        name: String(s.name || s.code || s.id),
        archived: s.status === 'archived' || s.isArchived === true,
      }))
  } catch {
    // 站点清单只是辅助筛选项，读不到就不显示下拉，不挡主列表
  }
}

function onSiteChange() {
  selectedRowKeys.value = []
  currentPage.value = 1
  loadKeywords()
}

function clearLibraryStats() {
  Object.assign(libraryStats, {
    total: 0,
    cat_price: 0,
    cat_choice: 0,
    cat_effect: 0,
    cat_guide: 0,
    cat_basic: 0,
    cat_local: 0,
    cat_news: 0,
    stage_new: 0,
    stage_suggested: 0,
    stage_articled: 0,
  })
  renderFunnelChart()
  renderStageChart()
}

async function loadLibraryStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    clearLibraryStats()
    return
  }
  try {
    const res = await keywordApi.getLibraryStats(tenantId) as any
    const s = res?.data || res || {}
    Object.assign(libraryStats, {
      total: Number(s.total || 0),
      cat_price: Number(s.cat_price || 0),
      cat_choice: Number(s.cat_choice || 0),
      cat_effect: Number(s.cat_effect || 0),
      cat_guide: Number(s.cat_guide || 0),
      cat_basic: Number(s.cat_basic || 0),
      cat_local: Number(s.cat_local || 0),
      cat_news: Number(s.cat_news || 0),
      stage_new: Number(s.stage_new || 0),
      stage_suggested: Number(s.stage_suggested || 0),
      stage_articled: Number(s.stage_articled || 0),
    })
    renderFunnelChart()
    renderStageChart()
  } catch (e) { logError('keyword-library-stats', e) }
}

async function loadExpandConfig() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    Object.assign(expandConfig, { tenantId: 0, enabled: 0, weekday: 'SUN', runTime: '03:00' })
    return
  }
  try {
    const res = await keywordApi.getExpandConfig(tenantId) as any
    const c = res?.data || res || {}
    Object.assign(expandConfig, {
      tenantId: c.tenantId || 0,
      enabled: c.enabled == null ? 1 : Number(c.enabled),
      weekday: c.weekday || 'SUN',
      runTime: c.runTime || '03:00',
    })
  } catch (e) { logError('keyword-library-expand-config', e) }
}

async function loadKeywords() {
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    keywords.value = []
    total.value = 0
    selectedRowKeys.value = []
    notSentLine.value = '这一发没发出去，所以这里的词一条都不是（不是「这一家没有关键词」）。请在右上角选一家客户。'
    loading.value = false
    return
  }
  notSentLine.value = ''
  try {
    const res = await keywordApi.list({
      page: currentPage.value,
      size: pageSize.value,
      keyword: searchText.value || undefined,
      status: statusFilter.value === 'all' ? undefined : statusFilter.value,
      tenantId,
      siteId: siteFilter.value || undefined,
    }) as any
    const records: KW[] = (res?.records || []).map((r: any) => ({
      id: r.id,
      tenantId: r.tenantId,
      rawKeyword: r.rawKeyword,
      normalizedKeyword: r.normalizedKeyword,
      category: r.category || '基础',
      suggestionCount: Number(r.suggestionCount || 0),
      articleCount: Number(r.articleCount || 0),
      status: r.status,
      sourceCodes: r.sourceCodes,
      priority: Number(r.priority || 0),
      createdAt: r.createdAt,
    }))
    // 前端再按 filter + sort 补充精修（stageFilter 基于 suggestion_count/article_count；服务端不过滤）
    let list = records.slice()
    if (stageFilter.value !== 'all') {
      list = list.filter(k => {
        const hasArt = k.articleCount > 0
        const hasSug = k.suggestionCount > 0
        if (stageFilter.value === 'new') return !hasSug && !hasArt
        if (stageFilter.value === 'suggested') return hasSug && !hasArt
        if (stageFilter.value === 'articled') return hasArt
        return true
      })
    }
    if (categoryFilter.value !== 'all') {
      list = list.filter(k => k.category === categoryFilter.value)
    }
    list.sort((a, b) => {
      const av = (a as any)[sortKey.value] ?? 0
      const bv = (b as any)[sortKey.value] ?? 0
      return sortOrder.value === 'desc' ? bv - av : av - bv
    })
    keywords.value = list
    total.value = Number(res?.total || 0)
    emptyLine.value = res?.emptyLine || ''
    emptyReason.value = asEmptyReason(res?.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, currentPage.value)) {
      currentPage.value = 1
      await loadKeywords()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    // 以前这一发失败时这里只有 finally：表格留着上一批行，人看不出它是读失败还是真的没行
    readFailed.value = describeHttpError(error)
    keywords.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function fetchAll() {
  await Promise.all([loadLibraryStats(), loadExpandConfig(), loadKeywords()])
}

async function triggerExpand() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，这一发没发出去。请在右上角选一家客户。')
    return
  }
  expanding.value = true
  try {
    const res = await keywordApi.expand({ sourceCodes: [] }, tenantId) as any
    const msg = res?.message || res?.data?.message || '执行完成'
    message.success(msg)
    await fetchAll()
  } catch (e: any) {
    message.error(e?.message || '扩展失败')
  } finally {
    expanding.value = false
  }
}

function openConfig() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，扩展配置这一发没发出去。请在右上角选一家客户。')
    return
  }
  showConfigModal.value = true
}

async function saveConfig() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，配置没有保存。请在右上角选一家客户。')
    return
  }
  try {
    const res = await keywordApi.updateExpandConfig({
      enabled: expandConfig.enabled,
      weekday: expandConfig.weekday,
      runTime: expandConfig.runTime,
    }, tenantId) as any
    const c = res?.data || res
    Object.assign(expandConfig, c)
    message.success('配置已保存')
    showConfigModal.value = false
  } catch (e: any) {
    message.error(e?.message || '保存失败')
  }
}

async function submitImport() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，关键词没有导入。请在右上角选一家客户。')
    return
  }
  if (!importText.value.trim()) return message.warning('请输入关键词（一行一个）')
  const list = importText.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  if (!list.length) return message.warning('没有可导入的关键词')
  try {
    const res = await keywordApi.importKeywords({ keywords: list }, tenantId) as any
    message.success(`导入完成：${res?.imported ?? res?.data?.imported ?? 0}/${list.length}`)
    showImportModal.value = false
    importText.value = ''
    await fetchAll()
  } catch (e: any) {
    message.error(e?.message || '导入失败')
  }
}

const priorityModalVisible = ref(false)
const prioritySaving = ref(false)
const priorityInput = ref(5)

function openPriorityModal() {
  if (!selectedRowKeys.value.length) return message.warning('请先选择关键词')
  const first = keywords.value.find(k => k.id === selectedRowKeys.value[0])
  priorityInput.value = first?.priority ?? 5
  priorityModalVisible.value = true
}

async function submitPriority() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，优先级没有保存。请在右上角选一家客户。')
    return
  }
  prioritySaving.value = true
  try {
    const res = await keywordApi.batchUpdatePriority(selectedRowKeys.value, priorityInput.value, tenantId) as any
    message.success(`已更新 ${res?.updated ?? 0} 个关键词的优先级`)
    priorityModalVisible.value = false
    selectedRowKeys.value = []
    await loadKeywords()
  } catch (e: any) {
    message.error(e?.message || '优先级更新失败')
  } finally {
    prioritySaving.value = false
  }
}

async function batchDelete() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，删除这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (!selectedRowKeys.value.length) return message.warning('请先选择要删除的关键词')
  Modal.confirm({
    title: `确认删除 ${selectedRowKeys.value.length} 个关键词？`,
    okType: 'danger',
    okText: '删除',
    cancelText: '取消',
    onOk: async () => {
      try {
        const res = await keywordApi.batchDelete(selectedRowKeys.value, tenantId) as any
        message.success(`已删除 ${res?.deleted ?? res?.data?.deleted ?? 0} 个`)
        selectedRowKeys.value = []
        await fetchAll()
      } catch (e: any) {
        message.error(e?.message || '删除失败')
      }
    },
  })
}

/** 相关性待确认是服务端过滤，切它要回第一页；生产阶段是本地过滤，不用 */
function onStatusFilterChange() {
  currentPage.value = 1
  loadKeywords()
}

/**
 * 人工确认「相关性待确认」的词：放回正常排产池（后端只动 pending_relevance）。
 * 热词采集/日更准入判成 unknown 的词就是靠这一下恢复，不然会一直躺在池子里不被消费。
 */
async function confirmRelevanceByIds(ids: number[]) {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    message.warning('当前没有选定客户，确认这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (!ids.length) return message.warning('请先选择关键词')
  try {
    const res = await keywordApi.confirmRelevance(ids, tenantId) as any
    const confirmed = Number(res?.confirmed ?? res?.data?.confirmed ?? 0)
    if (confirmed === 0) {
      message.info('选中的词里没有「相关性待确认」状态的关键词')
    } else {
      message.success(`已确认 ${confirmed} 个关键词，可正常参与日更排产`)
    }
    selectedRowKeys.value = []
    await fetchAll()
  } catch (e: any) {
    message.error(e?.message || '确认失败')
  }
}

function batchConfirmRelevance() {
  if (!selectedRowKeys.value.length) return message.warning('请先选择关键词')
  confirmRelevanceByIds(selectedRowKeys.value)
}

function confirmOneRelevance(record: KW) {
  confirmRelevanceByIds([record.id])
}

async function renderFunnelChart() {
  if (!funnelChartRef.value) return
  const echarts = await loadECharts()
  if (!funnelChartRef.value) return
  if (!funnelChart) funnelChart = echarts.init(funnelChartRef.value as HTMLElement)
  const data = [
    { value: libraryStats.cat_price, name: '价格（高转化）' },
    { value: libraryStats.cat_choice, name: '选择（对比）' },
    { value: libraryStats.cat_effect, name: '效果（评价）' },
    { value: libraryStats.cat_guide, name: '攻略（教程）' },
    { value: libraryStats.cat_local, name: '本地服务' },
    { value: libraryStats.cat_basic, name: '基础（科普）' },
    { value: libraryStats.cat_news, name: '行业动态' },
  ].filter(d => d.value > 0)
  funnelChart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}: {c} 个 ({d}%)' },
    // 图例移到顶部，给底部留白，避免文字贴边或被裁切
    legend: { top: 0, left: 'center', textStyle: { fontSize: 12, color: '#595959' } },
    color: ['#ff4d4f', '#fa8c16', '#faad14', '#52c41a', '#13c2c2', '#1890ff', '#722ed1'],
    series: [{
      name: '转化漏斗分布',
      type: 'pie',
      radius: ['34%', '56%'],
      center: ['50%', '58%'],
      avoidLabelOverlap: true,
      label: { show: true, fontSize: 12, formatter: '{b}\n{c}' },
      data,
    }],
  })
}

async function renderStageChart() {
  if (!stageChartRef.value) return
  const echarts = await loadECharts()
  if (!stageChartRef.value) return
  if (!stageChart) stageChart = echarts.init(stageChartRef.value as HTMLElement)
  const stages = [
    { name: '新词库（未生产）', value: libraryStats.stage_new, color: '#bfbfbf' },
    { name: '已有内容建议', value: libraryStats.stage_suggested, color: '#faad14' },
    { name: '已生成文章', value: libraryStats.stage_articled, color: '#52c41a' },
  ]
  const maxV = Math.max(1, ...stages.map(s => s.value))
  stageChart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 16, right: 16, top: 16, bottom: 32, containLabel: true },
    xAxis: {
      type: 'category', data: stages.map(s => s.name),
      axisLabel: { color: '#595959', fontSize: 12, interval: 0 },
    },
    yAxis: {
      type: 'value', max: maxV,
      axisLabel: { color: '#bfbfbf', fontSize: 12 },
      splitLine: { lineStyle: { color: '#f5f5f5', type: 'dashed' } },
    },
    series: [{
      type: 'bar', barWidth: '48%',
      data: stages.map(s => ({ value: s.value, itemStyle: { color: s.color, borderRadius: [6, 6, 0, 0] } })),
      label: { show: true, position: 'top', color: '#262626', fontSize: 12, fontWeight: 600 },
    }],
  })
}

window.addEventListener?.('resize', () => {
  funnelChart?.resize()
  stageChart?.resize()
})

function stageKey(row: KW) {
  if ((row.articleCount || 0) > 0) return 'articled'
  if ((row.suggestionCount || 0) > 0) return 'suggested'
  return 'new'
}

function categoryClassColor(cat: string): string {
  switch (cat) {
    case '价格': return '#ff4d4f'
    case '选择': return '#fa8c16'
    case '效果': return '#faad14'
    case '攻略': return '#52c41a'
    case '基础': return '#1890ff'
    case '本地服务': return '#13c2c2'
    case '行业动态': return '#722ed1'
    default: return '#bfbfbf'
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.keywords.intro']
  robot.announce(
    { key: 'page.keywords.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadSiteOptions()
  fetchAll()
})
watch(requestedTenantId, () => {
  selectedRowKeys.value = []
  currentPage.value = 1
  siteFilter.value = undefined
  loadSiteOptions()
  fetchAll()
})
</script>

<template>
  <div class="keyword-library-page admin-page">
    <PageTitle :embedded="embedded" />
    <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading">
      <!-- 顶部标题区 -->
      <div class="page-header">
        <div class="header-content">
          <div class="header-icon">
            <DatabaseOutlined />
          </div>
          <div class="header-info">
            <!-- 上面那条屏名已经写着「热词库」，这里再摆一遍是同一屏两个标题；
                 「这里的词来自采集」那两句解释已搬进引导机器人（SPEC-UI-11 R-9），这一格只留动态的下次扩展 -->
            <p class="page-subtitle">
              <span class="header-badge">
                <CalendarOutlined />
                下次扩展：{{ nextRunText }}
              </span>
            </p>
          </div>
        </div>
        <div class="header-actions">
          <a-button :disabled="requestedTenantId === null" @click="fetchAll">
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
          <a-button v-if="canManageKeywords" :disabled="requestedTenantId === null" @click="openConfig">
            <template #icon><SettingOutlined /></template>
            扩展配置
          </a-button>
          <a-button v-if="canManageKeywords" type="primary" :loading="expanding" :disabled="requestedTenantId === null" @click="triggerExpand">
            <template #icon><PlayCircleOutlined /></template>
            立即扩展（3源白名单）
          </a-button>
          <a-button v-if="canManageKeywords" color="primary" variant="outlined" :disabled="requestedTenantId === null" @click="showImportModal = true">
            <template #icon><UploadOutlined /></template>
            导入关键词
          </a-button>
        </div>
      </div>

      <!-- 指标卡 -->
      <div class="stat-cards">
        <div class="stat-card stat-card--indigo">
          <div class="stat-card__icon"><FundOutlined /></div>
          <div class="stat-card__content">
            <div class="stat-card__label">关键词总量</div>
            <div class="stat-card__value">{{ requestedTenantId === null ? '—' : libraryStats.total }}</div>
            <div class="stat-card__hint">全部客户词库（唯一真实源）</div>
          </div>
        </div>
        <div class="stat-card stat-card--rose">
          <div class="stat-card__icon"><AimOutlined /></div>
          <div class="stat-card__content">
            <div class="stat-card__label">高转化漏斗（价格+选择+效果+本地）</div>
            <div class="stat-card__value">
              {{
                requestedTenantId === null
                  ? '—'
                  : libraryStats.cat_price + libraryStats.cat_choice + libraryStats.cat_effect + libraryStats.cat_local
              }}
            </div>
            <div class="stat-card__hint">最贴近企业成交链路的词</div>
          </div>
        </div>
        <div class="stat-card stat-card--amber">
          <div class="stat-card__icon"><FileSearchOutlined /></div>
          <div class="stat-card__content">
            <div class="stat-card__label">已有内容建议（未生成文章）</div>
            <div class="stat-card__value">{{ requestedTenantId === null ? '—' : libraryStats.stage_suggested }}</div>
            <div class="stat-card__hint">可直接进入 AI 生成页</div>
          </div>
        </div>
        <div class="stat-card stat-card--emerald">
          <div class="stat-card__icon"><RiseOutlined /></div>
          <div class="stat-card__content">
            <div class="stat-card__label">已生成文章（生产进度）</div>
            <div class="stat-card__value">{{ requestedTenantId === null ? '—' : libraryStats.stage_articled }}</div>
            <div class="stat-card__hint">
              覆盖率：{{
                requestedTenantId === null || libraryStats.total === 0
                  ? '—'
                  : Math.round(libraryStats.stage_articled * 100 / libraryStats.total) + '%'
              }}
            </div>
          </div>
        </div>
      </div>

      <!-- 图表两行：漏斗分布 + 生产进度 -->
      <div class="chart-row">
        <a-card class="chart-card" size="small" :bordered="false">
          <template #title>
            <div class="card-title">
              <ThunderboltOutlined style="color:var(--admin-primary)" />
              <span>转化漏斗分类分布</span>
            </div>
          </template>
          <div ref="funnelChartRef" class="chart-box"></div>
        </a-card>
        <a-card class="chart-card" size="small" :bordered="false">
          <template #title>
            <div class="card-title">
              <DatabaseOutlined style="color:var(--admin-success-text)" />
              <span>生产进度（新词 / 建议 / 文章）</span>
            </div>
          </template>
          <div ref="stageChartRef" class="chart-box"></div>
        </a-card>
      </div>

      <!-- 关键词库列表 -->
      <a-card class="list-card" size="small" :bordered="false">
        <filter-bar>
          <a-select
            v-if="siteOptions.length"
            v-model:value="siteFilter"
            placeholder="全部站点"
            allow-clear
            style="width:180px"
            @change="onSiteChange"
          >
            <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
              {{ s.name }}{{ s.archived ? '（已归档）' : '' }}
            </a-select-option>
          </a-select>

          <a-input
            v-model:value="searchText"
            placeholder="搜索关键词（按回车查询）"
            allow-clear
            style="width:240px"
            @press-enter="loadKeywords"
          >
            <template #prefix><FilterOutlined /></template>
          </a-input>

          <a-select v-model:value="stageFilter" style="width:180px" @change="loadKeywords">
            <a-select-option value="all">全部生产阶段</a-select-option>
            <a-select-option value="new">新词库（未生产）</a-select-option>
            <a-select-option value="suggested">已有内容建议</a-select-option>
            <a-select-option value="articled">已生成文章</a-select-option>
          </a-select>

          <a-select v-model:value="statusFilter" style="width:180px" @change="onStatusFilterChange">
            <a-select-option value="all">全部相关性状态</a-select-option>
            <a-select-option value="pending_relevance">相关性待确认</a-select-option>
          </a-select>

          <a-select v-model:value="categoryFilter" style="width:160px" @change="loadKeywords">
            <a-select-option v-for="c in CATEGORY_OPTIONS" :key="c.value" :value="c.value">
              {{ c.label }}
            </a-select-option>
          </a-select>

          <a-select v-model:value="sortKey" style="width:150px" @change="loadKeywords">
            <a-select-option value="suggestionCount">按建议数</a-select-option>
            <a-select-option value="articleCount">按文章数</a-select-option>
          </a-select>

          <a-button @click="sortOrder = sortOrder === 'desc' ? 'asc' : 'desc'" :aria-label="'toggle sort'">
            {{ sortOrder === 'desc' ? '↓ 倒序' : '↑ 正序' }}
          </a-button>

          <a-button type="text" @click="loadKeywords">
            <ReloadOutlined /> 查询
          </a-button>

          <template v-if="canManageKeywords" #actions>
            <a-tooltip title="把选中词从「相关性待确认」放回日更排产池（只影响该状态的词）">
              <a-button :disabled="requestedTenantId === null || !selectedRowKeys.length" @click="batchConfirmRelevance">
                <template #icon><CheckOutlined /></template>
                确认相关性（{{ selectedRowKeys.length }}）
              </a-button>
            </a-tooltip>
            <a-tooltip title="蒸馏时按优先级从高到低选词">
              <a-button :disabled="requestedTenantId === null || !selectedRowKeys.length" @click="openPriorityModal">
                <template #icon><ThunderboltOutlined /></template>
                设优先级（{{ selectedRowKeys.length }}）
              </a-button>
            </a-tooltip>
            <a-tooltip title="批量删除">
              <a-button danger :disabled="requestedTenantId === null || !selectedRowKeys.length" @click="batchDelete">
                <template #icon><DeleteOutlined /></template>
                删除（{{ selectedRowKeys.length }}）
              </a-button>
            </a-tooltip>
          </template>
        </filter-bar>

        <data-table
          :scroll="{ x: 'max-content' }"
          :data-source="keywords"
          :pagination="tablePagination"
          :row-selection="canManageKeywords ? rowSelection : undefined"
          class="kw-table"
        >
          <!-- 这一页没行的那一句只认后端（M-P76）：空会被读成「这一家一个关键词都没导过」，
               「读不到」「翻过头」与「真的没有」必须由后端答，界面不改写、不合并。 -->
          <template #emptyText>
            <empty-list-hint
              :loading="loading"
              :read-failed="readFailed"
              :retry="loadKeywords"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :not-sent="notSentLine"
              :can-create="requestedTenantId !== null && canManageKeywords"
              create-label="导入关键词"
              @create="showImportModal = true"
            />
          </template>
          <a-table-column title="#" type="index" width="48" />
          <a-table-column title="关键词" data-index="rawKeyword" min-width="180">
            <template #default="{ record }">
              <div class="kw-cell">
                <div class="kw-name">{{ record.rawKeyword || record.normalizedKeyword }}</div>
                <div class="kw-sub">{{ record.normalizedKeyword !== record.rawKeyword ? record.normalizedKeyword : '' }}</div>
              </div>
            </template>
          </a-table-column>

          <a-table-column title="分类" data-index="category" width="110">
            <template #default="{ record }">
              <a-tag :color="categoryClassColor(record.category)">{{ record.category || '基础' }}</a-tag>
            </template>
          </a-table-column>

          <!--
            这三列从前显示的是 new Random(42) 造出来的数（Spec §13.4 的 I-8）。
            后端已经不写这三列了，列先留着，让「知道该有什么」的人看见为什么它是空的；
            接到真实数据源之前，这里不可能出现第二个数。
          -->
          <a-table-column title="意图价值" width="100" align="right">
            <template #default>
              <span class="no-source">暂无真实数据源</span>
            </template>
          </a-table-column>

          <a-table-column title="搜索量" width="100" align="right">
            <template #default>
              <span class="no-source">暂无真实数据源</span>
            </template>
          </a-table-column>

          <a-table-column title="蒸馏优先级" data-index="priority" width="110" align="right">
            <template #default="{ record }">
              <a-tag :color="record.priority >= 8 ? 'red' : record.priority >= 5 ? 'orange' : 'default'">
                {{ record.priority || 0 }}
              </a-tag>
            </template>
          </a-table-column>

          <a-table-column title="竞争度" width="110" align="right">
            <template #default>
              <span class="no-source">暂无真实数据源</span>
            </template>
          </a-table-column>

          <a-table-column title="生产状态" width="140">
            <template #default="{ record }">
              <a-tag v-if="record.status === 'pending_relevance'" color="orange">相关性待确认</a-tag>
              <status-tag v-else domain="keywordStage" :status="stageKey(record)" />
            </template>
          </a-table-column>

          <a-table-column title="建议数 / 文章数" width="140" align="center">
            <template #default="{ record }">
              <div class="count-cell">
                <span class="count-item count-item--sug">
                  {{ record.suggestionCount || 0 }} 建议
                </span>
                <span class="count-divider"></span>
                <span class="count-item count-item--art">
                  {{ record.articleCount || 0 }} 文章
                </span>
              </div>
            </template>
          </a-table-column>

          <a-table-column title="来源" data-index="sourceCodes" width="130">
            <template #default="{ record }">
              <span class="source-tag">{{ record.sourceCodes || PH_DASH }}</span>
            </template>
          </a-table-column>

          <a-table-column title="收录时间" data-index="createdAt" width="160">
            <template #default="{ record }">{{ formatDateTime(record.createdAt) }}</template>
          </a-table-column>

          <a-table-column title="操作" width="120" fixed="right">
            <template #default="{ record }">
              <a-button
                v-if="canManageKeywords && record.status === 'pending_relevance'"
                type="link"
                size="small"
                @click="confirmOneRelevance(record)"
              >
                确认可用
              </a-button>
              <span v-else class="no-source">{{ PH_DASH }}</span>
            </template>
          </a-table-column>
        </data-table>
      </a-card>
    </a-spin>

    <!-- 扩展配置抽屉 -->
    <a-modal
      v-model:open="showConfigModal"
      title="每周关键词扩展配置（FR-11）"
      :ok-text="'保存'"
      :cancel-text="'取消'"
      @ok="saveConfig"
      :width="520"
    >
      <a-form layout="vertical" :model="expandConfig">
        <a-form-item label="启用每周自动扩展">
          <a-switch
            v-model:checked="(expandConfig as any).enabled"
            :checked-value="1"
            :un-checked-value="0"
            checked-children="开"
            un-checked-children="关"
          />
        </a-form-item>

        <a-form-item label="执行星期">
          <a-select v-model:value="expandConfig.weekday">
            <a-select-option v-for="w in WEEKDAY_OPTIONS" :key="w.value" :value="w.value">{{ w.label }}</a-select-option>
          </a-select>
        </a-form-item>

        <a-form-item label="执行时间（24小时制，示例 03:00）">
          <a-input v-model:value="expandConfig.runTime" placeholder="HH:mm" maxlength="5" />
        </a-form-item>

        <a-alert type="info" show-icon>
          <template #message>
            规则：{{ WEEKDAY_TEXT[expandConfig.weekday] }} {{ expandConfig.runTime }}
            命中的客户将由 Scheduler 每分钟自动扫描并触发 3 源白名单扩展（百度联想词 / 产品词扩展 / 地域词组合）。
          </template>
        </a-alert>
      </a-form>
    </a-modal>

    <!-- 导入关键词 -->
    <a-modal
      v-model:open="showImportModal"
      title="手动导入关键词（一行一个）"
      :ok-text="'确认导入'"
      :cancel-text="'取消'"
      @ok="submitImport"
      :width="520"
    >
      <a-textarea
        v-model:value="importText"
        :rows="10"
        placeholder="深圳种植牙价格&#10;种植牙哪家好&#10;种植牙效果对比"
      />
      <a-alert style="margin-top: 12px" type="info" show-icon message="导入后会自动进入 keyword 表（统一真实源），后续可参与聚类蒸馏 / 建议 / 生成链路。" />
    </a-modal>

    <a-modal
      v-model:open="priorityModalVisible"
      :title="`设置蒸馏优先级（已选 ${selectedRowKeys.length} 个关键词）`"
      ok-text="保存"
      cancel-text="取消"
      :confirm-loading="prioritySaving"
      @ok="submitPriority"
      :width="420"
    >
      <a-slider v-model:value="priorityInput" :min="0" :max="10" :marks="{ 0: '0', 5: '5', 10: '10' }" />
      <a-alert
        style="margin-top: 16px"
        type="info"
        show-icon
        message="蒸馏选词按优先级从高到低；分值 0-10。搜索量已从排序里去掉——它没有真实数据源。"
      />
    </a-modal>
  </div>
</template>

<style lang="less" scoped>
@primary-color: #245bff; // 与 styles/theme.ts 的 colorPrimary 同值（2026-11-25 换成品牌蓝）：两处漂开就是又一次「一屏两支蓝」
@card-bg: var(--admin-surface);
@slate-50: #f6f8fc;
@slate-100: #e4e9f2;
@slate-500: #56647c;
@slate-700: #3c4a61;
@slate-900: #101b2d;

.keyword-library-page {
  /* 页面不自加外边距：上下留白归布局（WorkspaceView 的 content 区），
     Spec-F §9.2 的底座就是「一页一份 padding」不再出现（原这里是 padding: 20px 0 48px）。
     admin-page 在这里只负责页底色，同样不再叠第二层 padding（同 components/PageShell.vue 的做法） */
  &.admin-page {
    padding: 0;
  }

  background: var(--admin-page-bg);
  min-height: 100vh;
  color: @slate-900;
}

.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.page-header {
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  flex-wrap: wrap;
  padding: 20px 24px;
  background: linear-gradient(135deg, var(--admin-surface) 0%, var(--admin-primary-soft) 100%);
  border: 1px solid var(--admin-primary-line);
  border-radius: var(--admin-radius-card);
  margin-bottom: 18px;
  box-shadow: 0 14px 30px -24px var(--admin-primary-glow);
  // 窄屏验收（移动 375）：这一排原来是单行 space-between，标题那一侧撑到 569px，
  // 于是「刷新 / 扩展配置 / 立即扩展 / 导入关键词」四颗按钮整排跑到视口右边、手机上点不到。
  // 页头改成可换行，并把标题一侧的弹性宽度收回 100%（min-width:0 才允许 flex 子项缩到内容以下）。
  .header-content { min-width: 0; }
  .page-subtitle { flex-wrap: wrap; row-gap: 6px; }
  @media (max-width: 768px) {
    padding: 14px 16px;
    .header-content { flex: 1 1 100%; align-items: flex-start; }
    .header-actions { flex: 1 1 100%; }
    .header-icon { width: 36px; height: 36px; font-size: 18px; }
    .header-info .page-title { font-size: var(--admin-font-size-page); }
  }
}
.header-content { display: flex; align-items: center; gap: 16px; }
.header-icon {
  width: 48px; height: 48px; border-radius: 12px;
  background: linear-gradient(135deg, var(--admin-primary-2) 0%, var(--admin-primary) 100%);
  color: #fff; display: flex; align-items: center; justify-content: center;
  font-size: 22px;
  box-shadow: 0 10px 22px -10px var(--admin-primary-glow), inset 0 1px 0 rgba(255, 255, 255, 0.24);
}
.header-info .page-title { margin: 0; font-size: var(--admin-font-size-page); font-weight: 700; color: @slate-900; letter-spacing: 0.2px; }
.page-subtitle { margin: 4px 0 0; color: @slate-500; font-size: var(--admin-font-size-dense); display: flex; align-items: center; gap: 12px; }
.header-badge {
  display: inline-flex; align-items: center; gap: 6px;
  color: var(--admin-primary); font-weight: 500;
  padding: 2px 10px; border-radius: 999px; background: var(--admin-primary-soft);
}
.header-actions { display: flex; gap: 10px; flex-wrap: wrap; }

.stat-cards {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 18px;
  @media (max-width: 1200px) { grid-template-columns: repeat(2, 1fr); }
  @media (max-width: 600px)  { grid-template-columns: 1fr; }
}
.stat-card {
  position: relative; overflow: hidden;
  padding: 18px 20px; border-radius: var(--admin-radius-card); background: var(--admin-surface);
  display: flex; align-items: center; gap: 14px;
  border: 1px solid var(--admin-border-soft);
  box-shadow: var(--admin-shadow-soft);
  transition: box-shadow 0.18s ease, transform 0.18s ease;
  &:hover { box-shadow: var(--admin-shadow-hover); transform: translateY(-1px); }
}
.stat-card__icon {
  width: 44px; height: 44px; border-radius: 12px; display:flex; align-items:center; justify-content:center;
  font-size: 20px; flex-shrink: 0;
  /* 2026-11-25：实心渐变块改成「浅色块 + 彩色笔画」——前者是模板感的来源，后者才像产品 */
}
.stat-card--indigo .stat-card__icon { background: var(--admin-primary-soft); color: var(--admin-primary); }
.stat-card--rose   .stat-card__icon { background: var(--admin-fail-bg); color: var(--admin-danger-text); }
.stat-card--amber  .stat-card__icon { background: var(--admin-wait-bg); color: var(--admin-burn-text); }
.stat-card--emerald .stat-card__icon { background: var(--admin-success-bg); color: var(--admin-success-text); }

.stat-card__content { flex: 1; min-width: 0; }
.stat-card__label   { color: @slate-500; font-size: var(--admin-font-size-caption); }
.stat-card__value   { font-size: var(--admin-font-size-display); font-weight: 700; color: @slate-900; margin-top: 4px; }
.stat-card__hint    { color: @slate-500; font-size: var(--admin-font-size-caption); margin-top: 2px; }

.chart-row {
  display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px;
  @media (max-width: 960px) { grid-template-columns: 1fr; }
}
.chart-card { border-radius: 14px; }
.card-title { display: flex; align-items: center; gap: 8px; font-weight: 600; color: @slate-700; }
.chart-box { width: 100%; height: 300px; }

.list-card { border-radius: 14px; }
/* 筛选栏与右侧动作组的布局交给 components/FilterBar.vue（它沿用 .toolbar-fields/.toolbar-actions 那套命名），
   页面里那份 .list-toolbar/.filters/.actions 已删——同一件事的排版不留两处 */

.kw-table { padding-top: 6px; }
.kw-cell .kw-name { font-weight: 600; color: @slate-900; }
.kw-cell .kw-sub  { color: @slate-500; font-size: var(--admin-font-size-caption); margin-top: 2px; }

.no-source { color: @slate-500; font-size: var(--admin-font-size-caption); }

.count-cell {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 10px; border-radius: var(--admin-radius-control); background: var(--admin-table-header-bg);
  border: 1px solid var(--admin-border-soft);
}
.count-item { font-size: var(--admin-font-size-caption); font-weight: 500; }
.count-item--sug { color: #ad6800; }
.count-item--art { color: var(--admin-success-text); }
.count-divider { width: 1px; height: 12px; background: var(--admin-border-soft); }

.source-tag {
  font-size: var(--admin-font-size-caption); color: var(--admin-text-secondary); padding: 2px 8px;
  background: var(--admin-primary-soft); border-radius: 6px; border: 1px solid var(--admin-primary-line);
}
</style>
