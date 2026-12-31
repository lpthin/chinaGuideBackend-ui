<script setup lang="ts">
/**
 * GEO v2 单次诊断运行页：三段进度（采集/分析/报告）+ 题目×单元格实时状态；完成后在线预览独立 HTML 报告、
 * 分享（单活跃链接，可撤销）、下载。离开页面不会丢任务。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import { geoV2Api } from '../../api/geoV2'

const route = useRoute()
const router = useRouter()
const runId = computed(() => Number(route.params.runId))

const detail = ref<any>(null)
const loading = ref(true)
const html = ref('')
const htmlLoading = ref(false)
const shareOpen = ref(false)
const shares = ref<any[]>([])
const shareForm = ref({ expiresInDays: 14, allowDownload: true, showCost: false })
let timer: ReturnType<typeof setInterval> | null = null

const run = computed(() => detail.value?.run || null)
const terminal = computed(() => !!run.value && ['SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(run.value.status))
const progress = computed(() => detail.value?.progress || { collect: { pct: 0 }, analyze: { pct: 0 }, render: { pct: 0 } })

function statusText(s: string) {
  return ({ QUEUED: '排队中', RUNNING: '报告生成中', SUCCEEDED: '诊断成功', PARTIAL: '部分成功', FAILED: '诊断失败', CANCELLED: '已取消', DONE: '完成' } as Record<string, string>)[s] || s
}
function cellStatusText(s: string) {
  return ({ PENDING: '回答获取中', RUNNING: '回答获取中', DONE: '分析完成', PARTIAL: '部分完成', CANCELLED: '已取消' } as Record<string, string>)[s] || s
}
function replyOf(cellKey: string, questionIndex: number) {
  return (detail.value?.replies || []).find((r: any) => r.cellKey === cellKey && r.questionIndex === questionIndex)
}
function replyState(r: any) {
  if (!r) { return { text: '回答获取中', cls: 'pending', preview: '' } }
  const map: Record<string, [string, string]> = {
    PENDING: ['回答获取中', 'pending'], RETURNING: ['回答获取中', 'pending'],
    RETURNED: ['已返回，分析中', 'analyzing'], ANALYZING: ['已返回，分析中', 'analyzing'],
    ANALYZED: ['分析完成', 'done'], ANALYSIS_FAILED: ['分析失败', 'failed'],
    FAILED: ['获取失败', 'failed'], NOT_RETURNED: ['未返回', 'failed'], ABORTED: ['已取消', 'failed']
  }
  const x = map[r.status] || [r.status, 'pending']
  return { text: x[0], cls: x[1], preview: r.answerPreview || r.errorMessage || '' }
}
const mentionQuestions = computed(() => (detail.value?.questions || []).filter((q: any) => q.pool === 'MENTION'))
const reputationQuestions = computed(() => (detail.value?.questions || []).filter((q: any) => q.pool === 'REPUTATION'))

async function load() {
  try {
    detail.value = await geoV2Api.run(runId.value)
    if (terminal.value) {
      stopPoll()
      if (!html.value) { await loadHtml() }
      if (!shares.value.length) { loadShares() }
    }
  } catch (e: any) {
    message.error(e.message || '加载诊断失败')
  } finally { loading.value = false }
}
async function loadHtml() {
  htmlLoading.value = true
  try {
    const res: any = await geoV2Api.previewHtml(runId.value)
    html.value = typeof res === 'string' ? res : String(res)
  } catch (e: any) {
    message.error(e.message || '加载报告失败')
  } finally { htmlLoading.value = false }
}
function startPoll() { timer = setInterval(load, 3500) }
function stopPoll() { if (timer) { clearInterval(timer); timer = null } }

async function cancelRun() {
  Modal.confirm({
    title: '确认取消本次诊断？', content: '取消后已返回的回答仍保留在数据库，但本次轮次会标记为已取消、不再继续采集。',
    okText: '确认取消', cancelText: '继续诊断',
    onOk: async () => {
      try { detail.value = await geoV2Api.cancelRun(runId.value); message.success('已取消') }
      catch (e: any) { message.error(e.message || '取消失败') }
    }
  })
}
async function retryFailed() {
  const failed = (detail.value?.replies || []).filter((r: any) => ['FAILED', 'ANALYSIS_FAILED', 'NOT_RETURNED', 'ABORTED'].includes(r.status))
  if (!failed.length) { message.info('没有失败或未返回的回答需要重试'); return }
  try {
    detail.value = await geoV2Api.retryRun(runId.value, failed.map((r: any) => r.id))
    html.value = ''
    message.success(`已重新提交 ${failed.length} 条失败回答`)
    startPoll()
  } catch (e: any) { message.error(e.message || '重试失败') }
}
async function downloadHtml() {
  if (!html.value) { await loadHtml() }
  if (!html.value) { return }
  const name = `${(run.value?.brandName || '品牌')}-GEO诊断报告.html`
  const blob = new Blob([html.value], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
async function loadShares() {
  try { shares.value = await geoV2Api.shares(runId.value) } catch (e) { /* ignore */ }
}
async function createShare() {
  try {
    const s = await geoV2Api.createShare(runId.value, shareForm.value)
    message.success('分享链接已生成（旧链接自动失效）')
    await loadShares()
    copyText(s.url)
  } catch (e: any) { message.error(e.message || '生成分享链接失败') }
}
async function revokeShare(id: number) {
  try { await geoV2Api.revokeShare(runId.value, id); message.success('已撤销'); await loadShares() }
  catch (e: any) { message.error(e.message || '撤销失败') }
}
function copyText(t: string) {
  if (navigator.clipboard?.writeText) { navigator.clipboard.writeText(t).then(() => message.success('链接已复制')).catch(() => {}) }
  else { message.info(t) }
}
function back() { router.push({ name: 'workspace-geo-v2' }) }
function redo() { router.push({ name: 'workspace-geo-v2' }) }

onMounted(async () => {
  await load()
  if (!terminal.value) { startPoll() }
})
onBeforeUnmount(stopPoll)
</script>

<template>
  <div class="geo-run-page">
    <header class="run-head">
      <div class="title">
        <h1>{{ run?.brandName || '品牌' }} GEO 报告</h1>
        <span v-if="run" class="badge" :class="run.status.toLowerCase()">{{ statusText(run.status) }}</span>
      </div>
      <div class="actions">
        <button class="btn ghost sm" @click="back">返回</button>
        <template v-if="terminal">
          <button class="btn ghost sm" @click="shareOpen = true; loadShares()">分享报告</button>
          <button class="btn ghost sm" :disabled="htmlLoading" @click="downloadHtml">下载报告</button>
          <button class="btn ghost sm" @click="redo">重新诊断</button>
        </template>
      </div>
    </header>

    <div v-if="loading" class="loading">加载中…</div>
    <template v-else-if="run">
      <div v-if="!terminal" class="progress-card card">
        <div class="hint-line">
          可以先离开，完成后可在诊断历史查看报告。计划采集 {{ run.planCount }} 条，已返回 {{ run.returnedCount }} 条。
          <button class="btn danger sm" @click="cancelRun">取消诊断</button>
        </div>
        <div class="stage-grid">
          <div class="stage">
            <div class="stage-top"><span>AI 回答采集</span><strong>{{ progress.collect.done }}/{{ progress.collect.total }} · {{ progress.collect.pct }}%</strong></div>
            <div class="bar"><div class="fill blue" :style="{ width: progress.collect.pct + '%' }" /></div>
          </div>
          <div class="stage">
            <div class="stage-top"><span>数据分析</span><strong>{{ progress.analyze.done }}/{{ progress.analyze.total }} · {{ progress.analyze.pct }}%</strong></div>
            <div class="bar"><div class="fill green" :style="{ width: progress.analyze.pct + '%' }" /></div>
          </div>
          <div class="stage">
            <div class="stage-top"><span>报告生成</span><strong>{{ progress.render.pct }}%</strong></div>
            <div class="bar"><div class="fill purple" :style="{ width: progress.render.pct + '%' }" /></div>
          </div>
        </div>
      </div>

      <div v-if="run.errorSummary" class="notice" :class="run.status.toLowerCase()">{{ run.errorSummary }}</div>

      <!-- 运行中：题目 × 单元格 -->
      <div v-if="!terminal" class="q-list">
        <div v-for="group in [{ title: 'AI 可见度问题', list: mentionQuestions }, { title: 'AI 品牌口碑问题', list: reputationQuestions }]" :key="group.title" class="q-group">
          <h2>{{ group.title }}</h2>
          <div v-for="q in group.list" :key="q.index" class="q-block">
            <div class="q-head">
              <span class="q-no">{{ String(q.index + 1).padStart(2, '0') }}</span>
              <div>
                <div class="q-text">{{ q.questionText }}</div>
                <div class="q-meta">{{ q.coreKeyword }} · {{ q.questionType }}</div>
              </div>
            </div>
            <div class="cell-row">
              <div v-for="c in detail.cells" :key="c.key" class="cell-card">
                <div class="c-head"><span>{{ c.platformName }} {{ c.channelLabel }}·{{ c.modeLabel }}</span></div>
                <template v-for="st in [replyState(replyOf(c.key, q.index))]" :key="c.key + q.index">
                  <span class="c-status" :class="st.cls">{{ st.text }}</span>
                  <div v-if="st.preview" class="c-preview">{{ st.preview }}…</div>
                  <div v-else class="c-skeleton" />
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 完成：在线预览（独立 HTML 报告，与分享/下载同一份渲染） -->
      <template v-else>
        <div v-if="run.failedCount > 0 || run.analysisFailedCount > 0" class="retry-bar card">
          <span>本轮有 {{ run.failedCount }} 条未返回、{{ run.analysisFailedCount }} 条分析失败；重试只补跑失败项，不会重复消耗已完成项。</span>
          <button class="btn sm" @click="retryFailed">重试失败回答</button>
        </div>
        <div v-if="htmlLoading" class="loading">正在生成在线报告预览…</div>
        <iframe v-else-if="html" class="report-frame" :srcdoc="html" title="GEO 诊断报告" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />
        <div v-else class="card empty">报告预览暂不可用，请点击「下载报告」重试。</div>
      </template>
    </template>

    <!-- 分享弹窗 -->
    <div v-if="shareOpen" class="modal-mask" @click.self="shareOpen = false">
      <div class="modal-card">
        <div class="modal-head"><h2>分享报告</h2><button class="btn ghost sm" @click="shareOpen = false">关闭</button></div>
        <p class="muted">同一轮诊断只保留一条有效分享链接；重新生成后旧链接立即失效。公开链接直接打开同一份独立 HTML 报告。</p>
        <div class="share-form">
          <label>有效期（天）<input v-model.number="shareForm.expiresInDays" type="number" min="1" max="90" /></label>
          <label class="ck"><input v-model="shareForm.allowDownload" type="checkbox" /> 允许下载 HTML</label>
          <label class="ck"><input v-model="shareForm.showCost" type="checkbox" /> 展示消耗（默认隐藏成本与内部模型名）</label>
          <button class="btn primary" @click="createShare">生成分享链接</button>
        </div>
        <div class="share-list">
          <div v-for="s in shares" :key="s.id" class="share-row" :class="{ revoked: s.status !== 'ACTIVE' }">
            <div class="share-main">
              <span class="share-url">{{ s.url }}</span>
              <span class="muted">状态 {{ s.status }} · 到期 {{ s.expiresAt || '—' }} · 浏览 {{ s.viewCount || 0 }} · 下载 {{ s.downloadCount || 0 }}</span>
            </div>
            <div class="share-ops">
              <button v-if="s.status === 'ACTIVE'" class="btn ghost sm" @click="copyText(s.url)">复制</button>
              <a v-if="s.status === 'ACTIVE'" class="btn ghost sm" :href="s.url" target="_blank" rel="noopener">打开</a>
              <button v-if="s.status === 'ACTIVE'" class="btn danger sm" @click="revokeShare(s.id)">撤销</button>
            </div>
          </div>
          <div v-if="!shares.length" class="muted">还没有分享链接。</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.geo-run-page { max-width: none; margin: 0; padding: 0 0 50px; color: var(--admin-text-primary); font-family: var(--admin-font-family); }
.run-head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.run-head .title { display: flex; align-items: center; gap: 10px; flex: 1; min-height: 28px; }
.run-head h1 { font-family: var(--admin-font-family); font-size: var(--admin-font-size-page); font-weight: 600; line-height: 28px; letter-spacing: 0; color: var(--admin-text-primary); margin: 0; }
.badge { font-size: 12px; padding: 3px 10px; border-radius: 999px; background: #e9efff; color: #2449c4; }
.badge.succeeded { background: #e6f7ee; color: #147a4b; }
.badge.partial { background: #fff4e0; color: #a86200; }
.badge.failed, .badge.cancelled { background: #fdecea; color: #b03a2e; }
.actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.btn { border: 1px solid #cfd8e6; background: #fff; color: #1b2430; border-radius: 8px; padding: 7px 14px; font-size: 13px; cursor: pointer; }
.btn:hover:not(:disabled) { border-color: #2f5eea; color: #2f5eea; }
.btn.primary { background: #2f5eea; border-color: #2f5eea; color: #fff; }
.btn.ghost { background: #f7f9fc; }
.btn.danger { color: #c0392b; border-color: #f0c8c2; }
.btn.sm { padding: 4px 10px; font-size: 12px; }
.card { background: #fff; border: 1px solid #e6ebf3; border-radius: 14px; padding: 16px 18px; box-shadow: 0 4px 18px rgba(30, 50, 90, .04); }
.hint-line { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 13px; color: #46556b; flex-wrap: wrap; }
.stage-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 14px; }
.stage-top { display: flex; justify-content: space-between; font-size: 12.5px; color: #46556b; margin-bottom: 6px; }
.bar { height: 8px; border-radius: 999px; background: #eef2f8; overflow: hidden; }
.fill { height: 100%; border-radius: 999px; transition: width .5s ease; }
.fill.blue { background: #2f5eea; } .fill.green { background: #18a058; } .fill.purple { background: #7c5cff; }
.notice { margin: 12px 0; padding: 10px 14px; border-radius: 10px; background: #fff4e0; color: #a86200; font-size: 13px; }
.notice.failed { background: #fdecea; color: #b03a2e; }
.q-list { margin-top: 16px; display: flex; flex-direction: column; gap: 20px; }
.q-group h2 { font-size: 15px; margin: 0 0 10px; }
.q-block { background: #fff; border: 1px solid #e6ebf3; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
.q-head { display: flex; gap: 10px; margin-bottom: 10px; }
.q-no { font-size: 12px; color: #7a879a; font-variant-numeric: tabular-nums; padding-top: 2px; }
.q-text { font-size: 14px; font-weight: 500; line-height: 1.5; }
.q-meta { font-size: 12px; color: #7a879a; margin-top: 3px; }
.cell-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
.cell-card { border: 1px solid #e4eaf3; border-radius: 10px; padding: 10px; background: #fbfcfe; min-height: 92px; }
.c-head { font-size: 12px; color: #46556b; font-weight: 600; margin-bottom: 5px; }
.c-status { font-size: 11.5px; padding: 1px 7px; border-radius: 999px; background: #f1f4fa; color: #6b7a90; }
.c-status.done { background: #e6f7ee; color: #147a4b; }
.c-status.analyzing { background: #e9efff; color: #2449c4; }
.c-status.failed { background: #fdecea; color: #b03a2e; }
.c-preview { font-size: 12px; color: #5b6b7f; line-height: 1.5; margin-top: 6px; max-height: 54px; overflow: hidden; }
.c-skeleton { height: 34px; margin-top: 8px; border-radius: 6px; background: linear-gradient(90deg, #eef2f8, #f7f9fc, #eef2f8); background-size: 200% 100%; animation: shine 1.4s infinite; }
@keyframes shine { to { background-position: -200% 0; } }
.retry-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; font-size: 13px; flex-wrap: wrap; }
.report-frame { width: 100%; height: calc(100vh - 130px); min-height: 720px; border: 1px solid #e6ebf3; border-radius: 14px; background: #fff; }
.loading { padding: 40px; text-align: center; color: #7a879a; }
.empty { text-align: center; color: #8b98aa; padding: 30px; }
.muted { color: #6b7a90; font-size: 12.5px; }
.modal-mask { position: fixed; inset: 0; background: rgba(20, 30, 50, .45); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 20px; }
.modal-card { background: #fff; border-radius: 16px; padding: 20px 22px; width: 640px; max-width: 100%; max-height: 86vh; overflow: auto; }
.modal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.modal-head h2 { font-size: 17px; margin: 0; }
.share-form { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 14px 0; font-size: 13px; }
.share-form label { display: flex; align-items: center; gap: 6px; }
.share-form input[type="number"] { width: 70px; border: 1px solid #d5ddea; border-radius: 8px; padding: 6px 8px; }
.ck input { width: 15px; height: 15px; }
.share-list { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.share-row { display: flex; justify-content: space-between; gap: 10px; align-items: center; border: 1px solid #e6ebf3; border-radius: 10px; padding: 10px 12px; flex-wrap: wrap; }
.share-row.revoked { opacity: .55; }
.share-main { display: flex; flex-direction: column; gap: 3px; min-width: 220px; }
.share-url { font-size: 12.5px; word-break: break-all; color: #2449c4; }
.share-ops { display: flex; gap: 6px; }
@media (max-width: 760px) { .stage-grid { grid-template-columns: 1fr; } }
</style>
