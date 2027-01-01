<template>
  <div class="publish-readiness-page">
    <!-- 「发布前看什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <!-- 顶部纯白状态卡：一句结论 + 进度条 + 修复入口 -->
    <UiCard class="readiness-status" padding="md">
      <div class="readiness-status__grid">
        <div class="readiness-status__conclusion">
          <h3 class="readiness-status__headline" :class="`is-${headlineTone}`">{{ headlineText }}</h3>
          <p class="readiness-status__desc">{{ headlineDesc }}</p>
          <div
            class="readiness-progress"
            role="progressbar"
            :aria-valuenow="readyPercent"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="可发布站点占比"
          >
            <i :style="{ width: `${readyPercent}%` }"></i>
          </div>
          <div class="readiness-status__counts">
            <span><b>{{ summaryReadable ? summary.total : '—' }}</b><small>站点数</small></span>
            <span><b>{{ summaryReadable ? summary.ready : '—' }}</b><small>可发布</small></span>
            <span><b>{{ summaryReadable ? summary.blocked : '—' }}</b><small>有阻塞</small></span>
            <span><b>{{ blockerTotalText }}</b><small>阻塞项</small></span>
          </div>
        </div>

        <div class="readiness-status__actions">
          <a-popconfirm
            v-if="enableTarget"
            title="把站点切到 enabled 后访客就能访问，确认启用？"
            @confirm="fix(enableTarget, 'enable_site')"
          >
            <a-button
              :type="primaryFix === 'enable_site' ? 'primary' : 'default'"
              :loading="fixing === enableTarget.siteId"
            >立即启用</a-button>
          </a-popconfirm>
          <a-button v-else :type="primaryFix === 'enable_site' ? 'primary' : 'default'" disabled>立即启用</a-button>

          <a-popconfirm
            v-if="ensureTarget"
            title="补齐内置页面（首页/关于/服务/案例/新闻/联系），已存在的跳过。确认？"
            @confirm="fix(ensureTarget, 'ensure_pages')"
          >
            <a-button
              :type="primaryFix === 'ensure_pages' ? 'primary' : 'default'"
              :loading="fixing === ensureTarget.siteId"
            >一键补齐页面</a-button>
          </a-popconfirm>
          <a-button v-else :type="primaryFix === 'ensure_pages' ? 'primary' : 'default'" disabled>一键补齐页面</a-button>

          <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
        </div>
      </div>
    </UiCard>

    <p class="readiness-hint">扫的是当前客户名下的站点；超管不选客户时扫全平台。</p>
    <p v-if="readFailed" class="publish-readiness-page__error">这一发读失败：{{ readFailed }}，下面不摆成「全部可发布」。</p>

    <!-- 分组卡：阻塞项与建议项逐条列出，通过项与检查口径折叠 -->
    <UiCard class="readiness-group" padding="md">
      <template #header>
        <div class="readiness-group__head">
          <div>
            <h3 class="readiness-group__title">阻塞项与建议项</h3>
            <p class="readiness-group__sub">判定与修复动作都来自后端同一份体检结果，修复后自动重扫</p>
          </div>
          <span class="readiness-group__count">{{ activeSites.length }} 个站点待处理</span>
        </div>
      </template>

      <div v-if="loading && sites.length === 0" class="readiness-skeletons" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="readiness-skeleton"></div>
      </div>

      <p v-else-if="!sites.length" class="readiness-empty">
        {{ readFailed ? '这一发没读到站点，先点右上角刷新重试。' : '当前客户名下没有可体检的站点。' }}
      </p>

      <TransitionGroup v-else name="readiness-site" tag="div" class="readiness-list">
        <section v-for="record in activeSites" :key="record.siteId" class="readiness-site">
          <header class="readiness-site__head">
            <div class="readiness-site__names">
              <div class="readiness-site__title">
                <b>{{ record.name }}</b>
                <span class="readiness-site__meta">{{ record.code }} · #{{ record.siteId }}</span>
              </div>
              <div class="readiness-site__tags">
                <a-tag :color="record.enabled ? 'green' : 'orange'">{{ record.status }}</a-tag>
                <a-tag :color="record.ready ? 'green' : 'red'">{{ record.ready ? '可发布' : '有阻塞' }}</a-tag>
              </div>
            </div>
          </header>

          <TransitionGroup v-if="record.blockers.length" name="readiness-item" tag="ul" class="readiness-blockers">
            <li
              v-for="blocker in record.blockers"
              :key="blocker.code"
              class="readiness-item"
              :class="`is-${blockerSeverity(record, blocker)}`"
            >
              <span class="readiness-dot" aria-hidden="true"></span>
              <div class="readiness-item__body">
                <b>{{ blocker.message }}</b>
                <span>{{ blocker.fixHint }}</span>
              </div>
              <a-popconfirm
                v-if="isAutoAction(blocker.fixAction)"
                :title="confirmTitle(blocker.fixAction)"
                @confirm="fix(record, blocker.fixAction)"
              >
                <a class="readiness-item__fix" data-fix-link>去修复</a>
              </a-popconfirm>
              <a v-else class="readiness-item__fix" data-fix-link @click="goFix(record, blocker)">去修复</a>
            </li>
          </TransitionGroup>
          <p v-else class="readiness-site__pass">没有阻塞项</p>
        </section>
      </TransitionGroup>

      <template v-if="readySites.length">
        <details class="readiness-fold">
          <summary class="readiness-fold__summary">通过项明细（{{ readySites.length }}）</summary>
          <ul class="readiness-pass-list">
            <li v-for="record in readySites" :key="record.siteId">
              <span class="readiness-pass-dot"></span>
              <b>{{ record.name }}</b>
              <span class="readiness-site__meta">{{ record.code }} · #{{ record.siteId }}</span>
              <a-tag :color="record.enabled ? 'green' : 'orange'">{{ record.status }}</a-tag>
            </li>
          </ul>
        </details>
      </template>

      <details class="readiness-fold">
        <summary class="readiness-fold__summary">检查口径与判定说明</summary>
        <div class="readiness-fold__body">
          <p>扫的是当前客户名下的站点；超管不选客户时扫全平台。</p>
          <p>阻塞项、结论与修复动作都逐条念后端体检结果，界面不自己归纳成「体检通过」；读失败时数字摆「—」，不拿 0 冒充「全部可发布」。</p>
          <p>通过项 = 后端结论为可发布的站点，默认折叠；单项没有直达修复入口时，点「去修复」会在浮层里说明处理办法。</p>
        </div>
      </details>
    </UiCard>

    <!-- 单项定位失败说明进 Sheet -->
    <UiSheet
      v-model:open="fixSheetOpen"
      title="这一项需要手动处理"
      :width="460"
      confirm-text="知道了"
      :show-cancel="false"
      @confirm="fixSheetOpen = false"
    >
      <section class="readiness-sheet">
        <h4 class="readiness-sheet__label">所在站点</h4>
        <p class="readiness-sheet__text">{{ fixSheet.siteName }}</p>
        <h4 class="readiness-sheet__label">阻塞说明</h4>
        <p class="readiness-sheet__text">{{ fixSheet.message || '这一项没有直达页面' }}</p>
        <h4 class="readiness-sheet__label">处理办法</h4>
        <p class="readiness-sheet__text">{{ fixSheet.fixHint || '请按阻塞项描述处理后，点右上角「刷新」重新体检。' }}</p>
        <p class="readiness-sheet__note">这一项没有自动修复动作，处理完成后回到本页点「刷新」重新体检。</p>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSheet } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { publishReadinessApi, type ReadinessBlocker, type SiteReadiness } from '../../api/publishReadiness'

const router = useRouter()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const sites = ref<SiteReadiness[]>([])
const summary = ref({ total: 0, ready: 0, blocked: 0 })
const loading = ref(false)
const fixing = ref<number | null>(null)
const readFailed = ref<string>('')
const summaryReadable = computed(() => readFailed.value === '')

/** 单项定位失败/无法自动修复时，把说明收进 Sheet 念清楚 */
const fixSheetOpen = ref(false)
const fixSheet = ref({ siteName: '', message: '', fixHint: '' })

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

function isAutoAction(action: string) {
  return ['enable_site', 'ensure_pages'].includes(action)
}

function confirmTitle(action: string) {
  return action === 'enable_site'
    ? '把站点切到 enabled 后访客就能访问，确认启用？'
    : '补齐内置页面（首页/关于/服务/案例/新闻/联系），已存在的跳过。确认？'
}

function blockerSeverity(record: SiteReadiness, blocker: ReadinessBlocker): 'danger' | 'warn' | 'suggest' {
  if (blocker.fixAction === 'enable_site' || !record.enabled) return 'danger'
  if (blocker.fixAction === 'ensure_pages') return 'warn'
  return 'suggest'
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

function goFix(record: SiteReadiness, blocker?: ReadinessBlocker) {
  const blockers = record.blockers
  if (blockers.some(b => b.fixAction === 'open_site_settings')) {
    router.push({ name: 'workspace-portal-site-info', query: { siteId: String(record.siteId) } })
    return
  }
  if (blockers.some(b => b.fixAction === 'reaudit')) {
    router.push({ name: 'workspace-review' })
    return
  }
  const target = blocker ?? blockers[0]
  fixSheet.value = {
    siteName: `${record.name}（${record.code} · #${record.siteId}）`,
    message: target?.message ?? '',
    fixHint: target?.fixHint ?? ''
  }
  fixSheetOpen.value = true
}

const readySites = computed(() => sites.value.filter(site => site.ready))
const activeSites = computed(() => sites.value.filter(site => !site.ready || site.blockers.length > 0))
const blockerTotal = computed(() => sites.value.reduce((sum, site) => sum + site.blockers.length, 0))
const blockerTotalText = computed(() => (summaryReadable.value ? String(blockerTotal.value) : '—'))

const enableTarget = computed(() => sites.value.find(site => hasAction(site, 'enable_site')) ?? null)
const ensureTarget = computed(() => sites.value.find(site => hasAction(site, 'ensure_pages')) ?? null)
/** 每屏只保留一个蓝色实心主按钮：优先启用站点，其次补齐页面 */
const primaryFix = computed(() => {
  if (enableTarget.value) return 'enable_site'
  if (ensureTarget.value) return 'ensure_pages'
  return ''
})

const readyPercent = computed(() => {
  if (!summaryReadable.value || !summary.value.total) return 0
  return Math.round((summary.value.ready / summary.value.total) * 100)
})

const headlineTone = computed(() => {
  if (readFailed.value) return 'danger'
  if (!sites.value.length) return 'muted'
  if (summary.value.blocked > 0 || blockerTotal.value > 0) return 'danger'
  return 'ready'
})

const headlineText = computed(() => {
  if (readFailed.value) return '这一发读失败'
  if (!sites.value.length) return loading.value ? '正在扫描站点…' : '当前客户名下没有可体检的站点'
  if (summary.value.blocked > 0 || blockerTotal.value > 0) return `还有 ${blockerTotal.value} 项阻塞`
  return '可以发布'
})

const headlineDesc = computed(() => {
  if (readFailed.value) return '下面不摆成「全部可发布」，请刷新重试。'
  if (!sites.value.length) return loading.value ? '正在逐站读数' : '先确认右上角已选定客户，或站点已建好后再刷新。'
  if (summary.value.blocked > 0 || blockerTotal.value > 0) {
    return `共 ${summary.value.total} 个站点，其中 ${summary.value.blocked} 个有阻塞；逐条修复后重新体检。`
  }
  return `共 ${summary.value.total} 个站点全部通过检查，可以发布。`
})

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.publish-readiness.intro']
  robot.announce(
    { key: 'portal.publish-readiness.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void load()
})
</script>

<style scoped>
.publish-readiness-page {
  width: 100%;
}

.readiness-status {
  margin-bottom: 12px;
}

.readiness-status__grid {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}

.readiness-status__conclusion {
  flex: 1 1 420px;
  min-width: 0;
}

.readiness-status__headline {
  margin: 0;
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ui-label, #1d1d1f);
}

.readiness-status__headline.is-ready {
  color: var(--ui-green-text, #1f7a36);
}

.readiness-status__headline.is-danger {
  color: var(--ui-danger-text, #d70015);
}

.readiness-status__headline.is-muted {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-status__desc {
  margin: 6px 0 12px;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.55;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-progress {
  height: 6px;
  overflow: hidden;
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  border-radius: var(--ui-radius-pill, 999px);
  animation: readinessFade 0.4s ease both;
}

.readiness-progress i {
  display: block;
  height: 100%;
  background: var(--ui-accent, #0071ec);
  border-radius: inherit;
  transition: width 0.55s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
}

.readiness-status__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  margin-top: 12px;
}

.readiness-status__counts span {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
}

.readiness-status__counts b {
  font-size: var(--ui-font-section-title, 16px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label, #1d1d1f);
}

.readiness-status__counts small {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.readiness-status__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex: none;
}

.readiness-hint {
  margin: 0 0 8px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.publish-readiness-page__error {
  margin: 0 0 12px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-danger-text, #d70015);
}

.readiness-group__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.readiness-group__title {
  margin: 0;
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.readiness-group__sub {
  margin: 3px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-group__count {
  flex: none;
  padding: 2px 9px;
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-pill, 999px);
}

.readiness-skeletons {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.readiness-skeleton {
  height: 76px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  animation: readinessPulse 1.4s ease-in-out infinite;
}

.readiness-empty {
  margin: 0;
  padding: 20px 4px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.readiness-site {
  padding: 12px 14px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  box-shadow: var(--ui-shadow-card);
}

.readiness-site__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.readiness-site__names {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  width: 100%;
}

.readiness-site__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  min-width: 0;
}

.readiness-site__title b {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.readiness-site__meta {
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.readiness-site__tags {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.readiness-blockers {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.readiness-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px;
  padding: 9px 10px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-field, 9px);
}

.readiness-dot {
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.readiness-item.is-danger .readiness-dot {
  background: var(--ui-danger-text, #d70015);
}

.readiness-item.is-warn .readiness-dot {
  background: var(--ui-orange-text, #b76300);
}

.readiness-item.is-suggest .readiness-dot {
  background: var(--ui-accent, #0071ec);
}

.readiness-item__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.readiness-item__body b {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  line-height: 1.5;
  color: var(--ui-label, #1d1d1f);
}

.readiness-item__body span {
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-item__fix {
  flex: none;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-accent-text, #0062ce);
  white-space: nowrap;
  cursor: pointer;
}

.readiness-item__fix:hover {
  text-decoration: underline;
}

.readiness-site__pass {
  margin: 10px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.readiness-fold {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.readiness-fold__summary {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  cursor: pointer;
}

.readiness-fold__body {
  margin-top: 8px;
}

.readiness-fold__body p {
  margin: 0 0 6px;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.65;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-pass-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.readiness-pass-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: var(--ui-font-caption, 12.5px);
}

.readiness-pass-list b {
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.readiness-pass-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ui-green-text, #1f7a36);
}

.readiness-sheet {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.readiness-sheet__label {
  margin: 8px 0 0;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.readiness-sheet__text {
  margin: 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  color: var(--ui-label, #1d1d1f);
}

.readiness-sheet__note {
  margin: 10px 0 0;
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 1.55;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.readiness-site-enter-active,
.readiness-site-leave-active,
.readiness-item-enter-active,
.readiness-item-leave-active {
  transition:
    opacity var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
}

.readiness-site-enter-from,
.readiness-site-leave-to,
.readiness-item-enter-from,
.readiness-item-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@keyframes readinessFade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes readinessPulse {
  0%,
  100% {
    opacity: 0.6;
  }
  50% {
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .readiness-status__actions {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .readiness-progress,
  .readiness-skeleton,
  .readiness-site-enter-active,
  .readiness-site-leave-active,
  .readiness-item-enter-active,
  .readiness-item-leave-active {
    animation: none;
    transition: none;
  }
}
</style>
