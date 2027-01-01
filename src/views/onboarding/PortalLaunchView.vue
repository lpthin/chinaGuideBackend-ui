<template>
  <div class="launch-page">
    <!-- 这一页是干什么的已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <ChecklistPage :steps="steps" :loading="loading">
      <template #actions>
        <a-space :size="8">
          <a-tag v-if="missingTenant" color="orange">超级管理员请先在右上角选择客户：本页没有跨客户的全局视图</a-tag>
          <a-button class="launch-refresh" :loading="loading" :disabled="loading" @click="loadAndAnnounce">刷新</a-button>
        </a-space>
      </template>

      <!-- 顶部大结果卡：一句结论（可以上线 / 还差什么）+ 进度 + 四段阶段条 + 唯一「上线」主按钮 -->
      <template #notice>
        <UiCard class="launch-status" padding="md">
          <div class="launch-status__grid">
            <div class="launch-status__main">
              <p class="launch-status__eyebrow">上线结论</p>
              <h2 class="launch-status__headline" :class="`is-${verdict.tone}`">
                <span v-if="verdict.tone === 'ready'" class="launch-status__check" aria-hidden="true">✓</span>
                {{ verdict.title }}
              </h2>
              <p class="launch-status__desc">{{ verdict.desc }}</p>
              <div
                class="launch-progress"
                role="progressbar"
                :aria-valuenow="readyPercent"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-label="上线检查进度"
              >
                <i :style="{ width: `${readyPercent}%` }"></i>
              </div>
              <div class="launch-status__readout">
                <b class="launch-status__count">{{ progressText }}</b>
                <span v-if="pendingText" class="launch-status__line is-warn">{{ pendingText }}</span>
                <span v-if="notMeasuredText" class="launch-status__line is-unknown">
                  {{ notMeasuredText }}——这几格是没取到数，不是「取到了、确实缺」
                </span>
              </div>
            </div>
            <div class="launch-status__actions">
              <a-button
                type="primary"
                class="launch-primary"
                :loading="launchChecking"
                :disabled="launchChecking"
                @click="openLaunchSheet"
              >
                上线
              </a-button>
              <a-button class="launch-detail" @click="detailOpen = true">查看详细检查结果</a-button>
            </div>
          </div>

          <!-- 四段阶段条：内容准备 → 站点配置 → 发布检查 → 上线（读数全部来自 steps，不另算） -->
          <ol class="launch-stages" aria-label="上线阶段">
            <li
              v-for="stage in stageStates"
              :key="stage.key"
              class="launch-stage"
              :class="{ 'is-done': stage.done }"
            >
              <span class="launch-stage__mark" aria-hidden="true">{{ stage.done ? '✓' : '' }}</span>
              <span class="launch-stage__label">{{ stage.label }}</span>
              <span class="launch-stage__meta">{{ stage.meta }}</span>
            </li>
          </ol>
        </UiCard>
      </template>

      <template #site>
        <a-descriptions :column="1" size="small" bordered>
          <a-descriptions-item label="站点">{{ siteName }}</a-descriptions-item>
          <a-descriptions-item label="站点编码（?site= 用的就是它）">{{ siteFieldValue(readings, site?.code, '—') }}</a-descriptions-item>
          <a-descriptions-item label="访问域名">{{ siteFieldValue(readings, site?.domain, '未绑定') }}</a-descriptions-item>
        </a-descriptions>
        <details class="launch-note">
          <summary class="launch-note__summary">说明</summary>
          <p class="hint">
            没绑域名时门户仍然可以按站点编码预览，但 <b>sitemap.xml 不会输出任何 URL</b>
            （绝对地址只能来自已配置域名，系统不会拿访问者的请求域名凑一个）。
          </p>
        </details>
        <p v-if="errors.site" class="error-line">{{ errors.site }}</p>
      </template>

      <template #company>
        <a-descriptions :column="1" size="small" bordered>
          <a-descriptions-item label="企业名称">{{ company?.companyName || (readings.tenantNotSelected ? '—' : readings.companyError ? '未取到' : '未填写') }}</a-descriptions-item>
          <a-descriptions-item label="简介">{{ company?.introduction || '未填写' }}</a-descriptions-item>
          <a-descriptions-item label="联系方式">{{ contactText(company) }}</a-descriptions-item>
        </a-descriptions>
        <details class="launch-note">
          <summary class="launch-note__summary">说明</summary>
          <p class="hint">
            门户的站名、页脚与 llms.txt 的站点摘要都读这张表（<code>portal_company_info</code>），
            改完门户即时生效。演示内容包里<b>故意不含企业信息</b>：那是事实数据，编一个比空着更糟。
          </p>
        </details>
        <p v-if="errors.company" class="error-line">{{ errors.company }}</p>
      </template>

      <template #demo>
        <a-descriptions v-if="demo" :column="2" size="small" bordered>
          <a-descriptions-item label="栏目">{{ demo.demo.columns }}</a-descriptions-item>
          <a-descriptions-item label="文章">{{ demo.demo.articles }}</a-descriptions-item>
          <a-descriptions-item label="案例">{{ demo.demo.cases }}</a-descriptions-item>
          <a-descriptions-item label="首页横幅">{{ demo.demo.banners }}</a-descriptions-item>
          <a-descriptions-item label="岗位">{{ demo.demo.jobs }}</a-descriptions-item>
          <a-descriptions-item label="标记">is_demo = 1</a-descriptions-item>
        </a-descriptions>
        <div class="launch-demo-actions">
          <a-select v-model:value="bootstrapMode" class="launch-demo-actions__mode" :options="MODE_OPTIONS" />
          <a-button :loading="acting === 'bootstrap'" :disabled="acting === 'bootstrap'" @click="runBootstrap">
            {{ demo && hasDemoContent ? '补齐演示内容' : '生成演示门户内容' }}
          </a-button>
          <a-popconfirm
            title="去掉演示标记后，这些内容会当成门户上的正式页面，并进 sitemap 与访问统计，确定继续？"
            ok-text="确定"
            cancel-text="取消"
            :disabled="!hasDemoContent"
            @confirm="runPublishDemo"
          >
            <a-button danger :disabled="!hasDemoContent" :loading="acting === 'publish'">
              转为正式内容
            </a-button>
          </a-popconfirm>
        </div>
        <a-alert v-if="actionResult" type="success" show-icon class="result" :message="actionResult" />
        <details class="launch-note">
          <summary class="launch-note__summary">说明</summary>
          <p class="hint">
            两种模式都只碰演示行，客户已有的真实内容不会被覆盖；标识撞车时该行会被跳过，
            并在返回的 conflicts 里说明。转正式内容<b>只去掉 is_demo 标记</b>，文章状态仍是原状态，
            要访客可见还得走审核 → 发布。
          </p>
        </details>
        <ul v-if="demoConflicts.length" class="conflict-list">
          <li v-for="item in demoConflicts" :key="item">{{ item }}</li>
        </ul>
        <p v-if="errors.demo" class="error-line">{{ errors.demo }}</p>
      </template>

      <template #readers>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-statistic title="门户文章列表返回的文章数" :value="visibility.articles ?? '未取到'" />
          </a-col>
          <a-col :span="12">
            <a-statistic title="门户案例列表返回的案例数" :value="visibility.cases ?? '未取到'" />
          </a-col>
        </a-row>
        <details class="launch-note">
          <summary class="launch-note__summary">说明</summary>
          <p class="hint">
            这两个数直接调用门户的公开接口，和访客打开列表页看到的是同一份结果（已发布 + 非演示），
            所以它比后台的文章总数更能说明「上线了没有」。
          </p>
        </details>
      </template>

      <template #seo>
        <ul class="file-list">
          <li v-for="file in SEO_FILES" :key="file.path">
            <span class="file-name">{{ file.name }}</span>
            <a v-if="fileUrl(file.path)" class="file-link" :href="fileUrl(file.path)" target="_blank">{{ file.path }}</a>
            <code v-else>{{ file.path }}</code>
            <span class="file-note">{{ file.note }}</span>
          </li>
        </ul>
        <details class="launch-note">
          <summary class="launch-note__summary">说明</summary>
          <p class="hint">
            这些文件由后端直接返回，不走前端路由。本地开发时前端与后端不同端口，
            需要在 <code>.env</code> 里配置 <code>VITE_BACKEND_ORIGIN</code> 才能给出可点击链接，
            否则只显示路径——给一个点开是 SPA 首页的假链接没有意义。
          </p>
          <p class="hint">
            人工浏览来自门户埋点，抓取量由服务端按 User-Agent 识别，两者口径不同不可相加。
          </p>
        </details>
      </template>
    </ChecklistPage>

    <!-- 失败原因与详细检查结果：右侧抽屉 -->
    <UiDrawer
      v-model:open="detailOpen"
      title="上线检查明细"
      subtitle="逐条念后端口径：哪一步齐了、哪一步没取到数、下一步去哪儿"
      :width="460"
    >
      <ul class="detail-list">
        <li
          v-for="(step, index) in steps"
          :key="step.key"
          class="detail-item"
          :class="`is-${step.level}`"
        >
          <div class="detail-item__head">
            <b class="detail-item__title">{{ index + 1 }} · {{ step.title }}</b>
            <span class="detail-item__state">{{ step.stateText }}</span>
          </div>
          <p v-if="step.gap" class="detail-item__gap">{{ step.gap }}</p>
          <p v-if="step.links?.length" class="detail-item__links">
            下一步：{{ step.links.map(link => link.label).join(' / ') }}
          </p>
        </li>
      </ul>
    </UiDrawer>

    <!-- 上线确认：Sheet -->
    <UiSheet
      v-model:open="launchSheetOpen"
      title="上线确认"
      :width="460"
      :confirm-text="verdict.tone === 'ready' ? '确认上线' : '重新检查'"
      :loading="launchChecking"
      @confirm="confirmLaunch"
    >
      <section class="launch-sheet">
        <h4 class="launch-sheet__label">当前结论</h4>
        <p class="launch-sheet__verdict" :class="`is-${verdict.tone}`">{{ verdict.title }}</p>
        <p class="launch-sheet__text">{{ verdict.desc }}</p>
        <h4 class="launch-sheet__label">还差什么</h4>
        <p class="launch-sheet__text">{{ pendingText || '没有还差的步骤' }}</p>
        <p v-if="notMeasuredText" class="launch-sheet__text">
          {{ notMeasuredText }}——没取到数的格子不算「确实缺」，先刷新重试。
        </p>
        <h4 class="launch-sheet__label">进度</h4>
        <p class="launch-sheet__text">{{ progressText }}；站点启用与内容发布仍按各步骤入口处理。</p>
        <p class="launch-sheet__note">确认后会按当前客户重新读一遍五步状态；读不到时如实摆「未取到」，不演成「确实缺」。</p>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import type { DemoMode, DemoTypeCounts } from '../../api/onboarding'
import { backendFileUrl, demoSiteApi } from '../../api/onboarding'
import ChecklistPage from '../../components/ChecklistPage.vue'
import {
  checklistNotMeasuredText,
  checklistPendingText,
  checklistProgress,
  checklistProgressText,
  type ChecklistStep
} from '../../components/checklistPageModel'
import { UiCard, UiDrawer, UiSheet, toast } from '../../components/ui'
import { ROBOT_PAGE_CARDS, ROBOT_SIGNAL_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { contactText, siteFieldValue } from './launchChecklist'
import { useLaunchReadings } from './useLaunchReadings'

const SEO_FILES = [
  { name: '爬虫协议', path: '/robots.txt', note: 'AI 爬虫白名单 + sitemap 地址' },
  { name: '站点地图', path: '/sitemap.xml', note: '只含已发布、非演示、且门户上真能打开的页面' },
  { name: 'AI 摘要清单', path: '/llms.txt', note: '站名/摘要 + 文章与案例的链接清单' },
  { name: 'AI 全文语料', path: '/llms-full.txt', note: '带正文的长文版，单篇按长度截断' },
]

const MODE_OPTIONS = [
  { label: '只补缺（skip）', value: 'skip' },
  { label: '覆盖同名演示内容（overwrite）', value: 'overwrite' },
]

/** 后端回的是「每种内容各几条」，界面上念成人话：总数 + 逐类（词与第 3 步那张卡一致） */
const DEMO_TYPE_LABELS: Record<string, string> = {
  columns: '栏目',
  articles: '文章',
  cases: '案例',
  banners: '首页横幅',
  jobs: '岗位',
}

function demoCountTotal(counts: DemoTypeCounts | undefined): number {
  return Object.values(counts || {}).reduce((sum, n) => sum + Number(n || 0), 0)
}

function demoCountsText(counts: DemoTypeCounts | undefined): string {
  const detail = Object.entries(counts || {})
    .filter(([, n]) => Number(n) > 0)
    .map(([key, n]) => `${DEMO_TYPE_LABELS[key] ?? key} ${Number(n)}`)
    .join('、')
  const total = demoCountTotal(counts)
  return total ? `${total} 条${detail ? `（${detail}）` : ''}` : '0 条'
}

// 五步的读数与三态全部走 useLaunchReadings：内容工作台那一屏的完成度带用的是同一个来源，
// 两处不许各写一套「读不到算什么」
const {
  authStore,
  loading,
  tenantNotSelected: missingTenant,
  readings,
  steps,
  site,
  siteName,
  company,
  demo,
  visibility,
  errors,
  reload: loadAll,
  loadDemo,
  describeError
} = useLaunchReadings()

const acting = ref<'bootstrap' | 'publish' | null>(null)
const bootstrapMode = ref<DemoMode>('skip')
const actionResult = ref('')
const demoConflicts = ref<string[]>([])

const launchSheetOpen = ref(false)
const detailOpen = ref(false)
const launchChecking = ref(false)

const progress = computed(() => checklistProgress(steps.value))
const progressText = computed(() => checklistProgressText(progress.value))
const pendingText = computed(() => checklistPendingText(progress.value))
const notMeasuredText = computed(() => checklistNotMeasuredText(progress.value))
const readyPercent = computed(() => {
  if (!progress.value.total) return 0
  return Math.round((progress.value.ready / progress.value.total) * 100)
})

/** 顶部结果卡那一句结论：齐了就「可以上线」，没齐只说还差哪几步 / 哪几格没取到数 */
const verdict = computed(() => {
  const current = progress.value
  if (!current.total) {
    return { tone: 'muted', title: '暂无可检查的上线项', desc: '还没有可检查的步骤，先刷新重试。' }
  }
  if (current.ready === current.total) {
    return { tone: 'ready', title: '可以上线', desc: '五步检查已全部齐备，门户可以对外上线。' }
  }
  if (current.pending.length) {
    const extra = current.notMeasured.length ? `；另有 ${current.notMeasured.length} 项还没取到数` : ''
    return {
      tone: 'warn',
      title: `还差 ${current.pending.length} 步才能上线`,
      desc: `还差：${current.pending.map(step => step.title).join('、')}${extra}。`,
    }
  }
  return {
    tone: 'unknown',
    title: `还有 ${current.notMeasured.length} 项没取到数`,
    desc: `还不知道：${current.notMeasured.map(step => step.title).join('、')}——这几格是没取到数，不是确实缺。`,
  }
})

/** 四段阶段条：内容准备 → 站点配置 → 发布检查 → 上线；完成度从同一份 steps 推出，不另算 */
const STAGES: Array<{ key: string; label: string; steps: string[] }> = [
  { key: 'content', label: '内容准备', steps: ['demo', 'readers'] },
  { key: 'site', label: '站点配置', steps: ['site', 'company'] },
  { key: 'checks', label: '发布检查', steps: ['readers', 'seo'] },
  { key: 'launch', label: '上线', steps: ['site', 'company', 'demo', 'readers', 'seo'] },
]

const stageStates = computed(() => {
  const byKey = new Map(steps.value.map(step => [step.key, step]))
  return STAGES.map((stage) => {
    const related = stage.steps
      .map(key => byKey.get(key))
      .filter((step): step is ChecklistStep => !!step)
    const readyCount = related.filter(step => step.level === 'ready').length
    const done = related.length > 0 && readyCount === related.length
    return {
      key: stage.key,
      label: stage.label,
      done,
      meta: done ? '已就绪' : `${readyCount}/${related.length}`,
    }
  })
})

const hasDemoContent = computed(() => {
  const counts = demo.value?.demo
  if (!counts) {
    return false
  }
  return counts.columns + counts.articles + counts.cases + counts.banners + counts.jobs > 0
})

function fileUrl(path: string): string | undefined {
  return backendFileUrl(path, site.value?.code || null) ?? undefined
}

function openLaunchSheet(): void {
  launchSheetOpen.value = true
}

async function confirmLaunch(): Promise<void> {
  launchChecking.value = true
  try {
    await loadAll()
    announceNextStep()
    const ready = progress.value.total > 0 && progress.value.ready === progress.value.total
    toast(ready ? '已复查：五步齐备，可以上线' : '已重新检查当前上线条件', { tone: ready ? 'success' : 'info' })
    launchSheetOpen.value = false
  } catch (error) {
    toast(describeError(error), { tone: 'error' })
  } finally {
    launchChecking.value = false
  }
}

function requireSelectedTenantId(): number {
  const id = authStore.selectedTenantId
  if (id === null) {
    throw new Error('请先在右上角选择客户')
  }
  return id
}

async function runBootstrap(): Promise<void> {
  acting.value = 'bootstrap'
  actionResult.value = ''
  try {
    const result = await demoSiteApi.bootstrap(requireSelectedTenantId(), bootstrapMode.value)
    demoConflicts.value = result.conflicts || []
    const changed = demoCountTotal(result.created) + demoCountTotal(result.updated)
    actionResult.value = `${changed ? '演示内容已生成' : '演示内容已经在，这一趟没有新增也没有更新'}：`
      + `新增 ${demoCountsText(result.created)}、更新 ${demoCountsText(result.updated)}、跳过 ${demoCountsText(result.skipped)}`
      + (demoConflicts.value.length ? `；有 ${demoConflicts.value.length} 条与已有内容标识冲突被跳过` : '')
    if (demoConflicts.value.length) {
      message.warning(`有 ${demoConflicts.value.length} 条演示内容与已有内容标识冲突，已跳过`)
    } else if (changed) {
      message.success('演示内容已生成')
    } else {
      message.info('演示内容已经在，这一趟没有新增')
    }
    await loadDemo()
  } catch (error) {
    message.error(describeError(error))
  } finally {
    acting.value = null
  }
}

async function runPublishDemo(): Promise<void> {
  acting.value = 'publish'
  actionResult.value = ''
  try {
    const result = await demoSiteApi.publish(requireSelectedTenantId())
    demoConflicts.value = []
    actionResult.value = result.notice
    message.success('演示标记已去掉，仍需按正常流程发布内容')
    await loadAll()
  } catch (error) {
    message.error(describeError(error))
  } finally {
    acting.value = null
  }
}

// 上线清单的「下一步」播报（R-7）：只报还差几步与第一步，正文留在页面
const robot = useRobotNotices()

function announceNextStep(): void {
  const progress = checklistProgress(steps.value)
  const first = progress.pending[0]
  if (!first) return
  const card = ROBOT_SIGNAL_CARDS['signal.launch.next']
  robot.announce(
    {
      key: 'signal.launch.next',
      category: 'task',
      priority: 'p2',
      text: card.text(progress.pending.length, first.title),
      detail: card.detail,
      once: 'day'
    },
    { ready: true }
  )
}

async function loadAndAnnounce(): Promise<void> {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.portal-launch.intro']
  robot.announce(
    { key: 'page.portal-launch.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await loadAll()
  announceNextStep()
}

onMounted(loadAndAnnounce)
</script>

<style scoped>
.launch-page {
  font-family: var(--ui-font-family, inherit);
  color: var(--ui-label, #1d1d1f);
}

/* ── 顶部大结果卡：纯白、不透明、无模糊（--ui-surface） ── */
.launch-status {
  margin-bottom: var(--ui-gap, 14px);
  animation: launchFade var(--ui-dur-fast, 0.16s) ease both;
}

.launch-status__grid {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.launch-status__main {
  flex: 1 1 420px;
  min-width: 0;
}

.launch-status__eyebrow {
  margin: 0 0 4px;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.launch-status__headline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  line-height: var(--ui-font-metric-line, 1.12);
  letter-spacing: -0.02em;
  color: var(--ui-label, #1d1d1f);
}

.launch-status__headline.is-ready {
  color: var(--ui-green-text, #1f7a36);
}

.launch-status__headline.is-warn {
  color: var(--ui-orange-text, #b76300);
}

.launch-status__headline.is-unknown,
.launch-status__headline.is-muted {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.launch-status__check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--ui-green-text, #1f7a36);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  animation: launchCheckPop 0.42s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

.launch-status__desc {
  margin: 6px 0 12px;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.launch-progress {
  height: 6px;
  overflow: hidden;
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  border-radius: var(--ui-radius-pill, 999px);
}

.launch-progress i {
  display: block;
  height: 100%;
  background: var(--ui-accent, #0071ec);
  border-radius: inherit;
  transition: width 0.55s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
}

.launch-status__readout {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 16px;
  margin-top: 10px;
}

.launch-status__count {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ui-label, #1d1d1f);
}

.launch-status__line {
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.launch-status__line.is-warn {
  color: var(--ui-orange-text, #b76300);
}

.launch-status__actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* 四段阶段条：内容准备 / 站点配置 / 发布检查 / 上线 */
.launch-stages {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 16px 0 0;
  padding: 12px 0 0;
  list-style: none;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.launch-stage {
  display: inline-flex;
  flex: 1 1 150px;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 7px 10px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
}

.launch-stage__mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 50%;
  background: var(--ui-surface, #ffffff);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}

.launch-stage.is-done .launch-stage__mark {
  border-color: transparent;
  background: var(--ui-green-text, #1f7a36);
  animation: launchCheckPop 0.42s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

.launch-stage__label {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-label, #1d1d1f);
}

.launch-stage__meta {
  margin-left: auto;
  font-size: var(--ui-font-micro, 11.5px);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.launch-stage.is-done .launch-stage__meta {
  color: var(--ui-green-text, #1f7a36);
}

/* ── 步骤卡（ChecklistPage 渲染的 a-card）：纯白 + --ui-* 令牌 ── */
.launch-page :deep(.checklist-page) {
  padding-bottom: 0;
}

.launch-page :deep(.checklist-page .checklist-page__summary-num) {
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  letter-spacing: -0.02em;
  color: var(--ui-label, #1d1d1f);
}

.launch-page :deep(.checklist-page .checklist-page__chip) {
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-color: var(--ui-hairline, rgba(60, 60, 67, 0.14));
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-caption, 12.5px);
}

.launch-page :deep(.checklist-page .checklist-page__chip em) {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.launch-page :deep(.checklist-page .checklist-page__chip-index) {
  background: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.launch-page :deep(.checklist-page .checklist-page__pending) {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
}

.launch-page :deep(.checklist-page .checklist-page__unknown) {
  color: var(--ui-orange-text, #b76300);
  font-size: var(--ui-font-caption, 12.5px);
}

.launch-page :deep(.checklist-page .checklist-page__step) {
  margin-bottom: var(--ui-gap, 14px);
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-card, 16px);
  box-shadow: var(--ui-shadow-card);
}

.launch-page :deep(.checklist-page .checklist-page__step .ant-card-head) {
  border-bottom-color: var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.launch-page :deep(.checklist-page .checklist-page__step .ant-card-head-title) {
  white-space: normal;
  word-break: break-word;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  color: var(--ui-label, #1d1d1f);
}

.launch-page :deep(.checklist-page .checklist-page__step .ant-card-body) {
  padding: 14px 18px 16px;
}

.launch-page :deep(.checklist-page .checklist-page__index) {
  background: var(--ui-accent, #0071ec);
  font-size: var(--ui-font-micro, 11.5px);
}

.launch-page :deep(.checklist-page .checklist-page__gap) {
  color: var(--ui-orange-text, #b76300);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

.launch-page :deep(.checklist-page .checklist-page__links),
.launch-page :deep(.checklist-page .checklist-page__link-plain) {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
}

.launch-page :deep(.checklist-page .checklist-page__link) {
  color: var(--ui-accent-text, #0062ce);
}

/* ── 各步正文里的说明与错误行 ── */
.launch-note {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.launch-note__summary {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  cursor: pointer;
}

.hint {
  margin: 6px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.error-line {
  margin: 8px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-danger-text, #d70015);
}

.conflict-list {
  margin: 8px 0 0;
  padding-left: 20px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-orange-text, #b76300);
}

.launch-demo-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: var(--ui-gap, 14px);
}

.launch-demo-actions__mode {
  width: 210px;
}

.result {
  margin-top: 10px;
}

.file-list {
  margin: 0;
  padding-left: 20px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label, #1d1d1f);
}

.file-list li {
  margin-bottom: 6px;
}

.file-name {
  display: inline-block;
  min-width: 96px;
  font-weight: 500;
}

.file-link {
  color: var(--ui-accent-text, #0062ce);
}

.file-note {
  margin-left: 8px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

/* ── 右侧抽屉：详细检查结果 ── */
.detail-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.detail-item {
  padding: 10px 12px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-field, 9px);
}

.detail-item__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.detail-item__title {
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.detail-item__state {
  flex: none;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.detail-item.is-ready .detail-item__state {
  color: var(--ui-green-text, #1f7a36);
}

.detail-item.is-todo .detail-item__state,
.detail-item.is-blocked .detail-item__state {
  color: var(--ui-orange-text, #b76300);
}

.detail-item__gap {
  margin: 5px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.detail-item__links {
  margin: 4px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-accent-text, #0062ce);
}

/* ── 上线确认 Sheet ── */
.launch-sheet {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.launch-sheet__label {
  margin: 8px 0 0;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.launch-sheet__verdict {
  margin: 0;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  color: var(--ui-label, #1d1d1f);
}

.launch-sheet__verdict.is-ready {
  color: var(--ui-green-text, #1f7a36);
}

.launch-sheet__verdict.is-warn {
  color: var(--ui-orange-text, #b76300);
}

.launch-sheet__text {
  margin: 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
  color: var(--ui-label, #1d1d1f);
}

.launch-sheet__note {
  margin: 10px 0 0;
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 1.55;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

@keyframes launchFade {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes launchCheckPop {
  0% {
    opacity: 0;
    transform: scale(0.4);
  }
  60% {
    opacity: 1;
    transform: scale(1.12);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@media (max-width: 768px) {
  .launch-status__actions {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .launch-status,
  .launch-status__check,
  .launch-stage.is-done .launch-stage__mark {
    animation: none;
  }

  .launch-progress i {
    transition: none;
  }
}
</style>
