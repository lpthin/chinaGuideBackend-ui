<template>
  <div class="publish-readiness-page">
    <PageTitle description="发布前先看这一屏：站点没上线、画像缺项、栏目页没发布、相关性没确认，都会在这里逐条说清楚，并给出一键修复或去处理的入口。" />

    <!-- 汇总与列表同一次读：读失败摆「—」，不拿 0 冒充「全部可发布」 -->
    <a-row :gutter="16" class="stat-row">
      <a-col :xs="8"><div class="stat-card"><a-statistic title="站点数" :value="summaryReadable ? summary.total : '—'" /></div></a-col>
      <a-col :xs="8"><div class="stat-card"><a-statistic title="可发布" :value="summaryReadable ? summary.ready : '—'" /></div></a-col>
      <a-col :xs="8"><div class="stat-card"><a-statistic title="有阻塞" :value="summaryReadable ? summary.blocked : '—'" /></div></a-col>
    </a-row>

    <FilterBar>
      <span class="publish-readiness-page__hint">扫的是当前客户名下的站点；超管不选客户时扫全平台。</span>
      <template #actions>
        <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
      </template>
    </FilterBar>

    <p v-if="readFailed" class="publish-readiness-page__error">这一发读失败：{{ readFailed }}，下面不摆成「全部可发布」。</p>

    <DataTable
      :data-source="sites"
      :columns="columns"
      :loading="loading"
      row-key="siteId"
      :pagination="false"
    >
      <template #emptyText>
        <p>当前客户名下没有可体检的站点。</p>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'site'">
          <div>{{ record.name }}</div>
          <div class="publish-readiness-page__muted">{{ record.code }} · #{{ record.siteId }}</div>
        </template>
        <template v-else-if="column.key === 'status'">
          <a-tag :color="record.enabled ? 'green' : 'orange'">{{ record.status }}</a-tag>
        </template>
        <template v-else-if="column.key === 'ready'">
          <a-tag :color="record.ready ? 'green' : 'red'">{{ record.ready ? '可发布' : '有阻塞' }}</a-tag>
        </template>
        <template v-else-if="column.key === 'blockers'">
          <ul v-if="record.blockers.length" class="publish-readiness-page__blockers">
            <li v-for="blocker in record.blockers" :key="blocker.code">
              <b>{{ blocker.message }}</b>
              <span class="publish-readiness-page__fix-hint">{{ blocker.fixHint }}</span>
            </li>
          </ul>
          <span v-else class="publish-readiness-page__muted">没有阻塞项</span>
        </template>
        <template v-else-if="column.key === 'op'">
          <!-- 这一屏 2026-12-16 收归超管（路由 requiresSuperAdmin + 后端 build 码同闸），能进来的人一定能修 -->
          <a-space size="4" wrap>
            <a-popconfirm
              v-if="hasAction(record, 'enable_site')"
              title="把站点切到 enabled 后访客就能访问，确认启用？"
              @confirm="fix(record, 'enable_site')"
            >
              <a-button size="small" type="primary" :loading="fixing === record.siteId">立即启用</a-button>
            </a-popconfirm>
            <a-popconfirm
              v-if="hasAction(record, 'ensure_pages')"
              title="补齐内置页面（首页/关于/服务/案例/新闻/联系），已存在的跳过。确认？"
              @confirm="fix(record, 'ensure_pages')"
            >
              <a-button size="small" :loading="fixing === record.siteId">一键补齐页面</a-button>
            </a-popconfirm>
            <a-button v-if="needsManual(record)" size="small" type="link" @click="goFix(record)">去处理</a-button>
          </a-space>
        </template>
      </template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import PageTitle from '../../components/PageTitle.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { publishReadinessApi, type ReadinessBlocker, type SiteReadiness } from '../../api/publishReadiness'

const router = useRouter()

const sites = ref<SiteReadiness[]>([])
const summary = ref({ total: 0, ready: 0, blocked: 0 })
const loading = ref(false)
const fixing = ref<number | null>(null)
const readFailed = ref<string>('')
const summaryReadable = computed(() => readFailed.value === '')

const columns = [
  { title: '站点', key: 'site', width: 220 },
  { title: '状态', key: 'status', width: 100 },
  { title: '结论', key: 'ready', width: 100 },
  { title: '阻塞项', key: 'blockers' },
  { title: '操作', key: 'op', width: 240 }
]

async function load() {
  loading.value = true
  readFailed.value = ''
  try {
    const res = await publishReadinessApi.scan()
    sites.value = res?.sites ?? []
    summary.value = res?.summary ?? { total: 0, ready: 0, blocked: 0 }
  } catch (e) {
    readFailed.value = e instanceof Error ? e.message : String(e)
    sites.value = []
    summary.value = { total: 0, ready: 0, blocked: 0 }
  } finally {
    loading.value = false
  }
}

function hasAction(record: SiteReadiness, action: string) {
  return record.blockers.some((b: ReadinessBlocker) => b.fixAction === action)
}

function needsManual(record: SiteReadiness) {
  return record.blockers.some((b: ReadinessBlocker) => !['enable_site', 'ensure_pages'].includes(b.fixAction))
}

async function fix(record: SiteReadiness, action: string) {
  fixing.value = record.siteId
  try {
    const updated = await publishReadinessApi.fix(record.siteId, action)
    message.success(action === 'enable_site' ? '站点已启用' : '内置页面已补齐，请到页面搭建逐页发布')
    const idx = sites.value.findIndex(s => s.siteId === updated.siteId)
    if (idx >= 0) sites.value[idx] = updated
    await load()
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e))
  } finally {
    fixing.value = null
  }
}

function goFix(record: SiteReadiness) {
  const blockers = record.blockers
  if (blockers.some(b => b.fixAction === 'open_site_settings')) {
    router.push({ name: 'workspace-portal-site-info', query: { siteId: String(record.siteId) } })
    return
  }
  if (blockers.some(b => b.fixAction === 'reaudit')) {
    router.push({ name: 'workspace-review' })
    return
  }
  message.info(blockers[0]?.fixHint || '请按阻塞项描述处理')
}

onMounted(load)
</script>

<style scoped>
.publish-readiness-page__hint { color: rgba(0, 0, 0, 0.45); font-size: 12px; }
.publish-readiness-page__muted { color: rgba(0, 0, 0, 0.45); font-size: 12px; }
.publish-readiness-page__error { color: #cf1322; margin: 8px 0; }
.publish-readiness-page__blockers { margin: 0; padding-left: 18px; }
.publish-readiness-page__blockers li { margin-bottom: 4px; }
.publish-readiness-page__fix-hint { display: block; color: rgba(0, 0, 0, 0.45); font-size: 12px; }
.stat-row { margin-bottom: 16px; }
.stat-card { padding: 12px 16px; background: #fff; border-radius: 8px; }
</style>
