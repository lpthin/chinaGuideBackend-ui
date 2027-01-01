<script setup lang="ts">
/**
 * GEO v2 单次诊断工作台：品牌设置 / 双题池（AI 出题与硬校验）/ 对比品牌 / 平台×端×模式矩阵 / 消耗预估与确认。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  geoV2Api, type GeoV2Brand, type GeoV2Competitor, type GeoV2MatrixInput, type GeoV2Platform,
  type GeoV2Question, type GeoV2Pools, type GeoV2RunSummary
} from '../../api/geoV2'

/** 嵌在诊断工作台的 GEO 诊断台分段里时隐藏自己的页头，只留内部切换按钮 */
defineProps<{ embedded?: boolean }>()

const router = useRouter()
const tab = ref<'new' | 'brand' | 'runs'>('new')
const loading = ref(false)
const busy = ref<string | null>(null)

const brands = ref<GeoV2Brand[]>([])
const brandId = ref<number | null>(null)
const platforms = ref<GeoV2Platform[]>([])
const runs = ref<GeoV2RunSummary[]>([])

const brandForm = reactive({
  brandName: '', officialUrl: '', brandIntro: '', industry: '', region: '', aliases: [] as string[]
})
const aliasInput = ref('')
const pool = reactive<GeoV2Pools>({ mention: [], reputation: [] })
const competitors = ref<Array<{ name: string; aliasesText: string; officialUrl: string }>>([])
/** 矩阵选择：key -> { channels: {WEB?: mode, APP?: mode} } */
const matrix = reactive<Record<string, { WEB?: string; APP?: string }>>({})
const estimate = ref<any>(null)

const brand = computed(() => brands.value.find((b) => b.id === brandId.value) || null)
const domestic = computed(() => platforms.value.filter((p) => !p.overseas))
const overseas = computed(() => platforms.value.filter((p) => p.overseas))

function cleanPool(list: GeoV2Question[], p: 'MENTION' | 'REPUTATION'): GeoV2Question[] {
  return list.filter((q) => q.questionText && q.questionText.trim()).map((q) => ({ ...q, pool: p }))
}
function payloadPool(): GeoV2Pools {
  return { mention: cleanPool(pool.mention, 'MENTION'), reputation: cleanPool(pool.reputation, 'REPUTATION') }
}
function matrixInputs(): GeoV2MatrixInput[] {
  const out: GeoV2MatrixInput[] = []
  Object.keys(matrix).forEach((key) => {
    const m = matrix[key]
    ;(['WEB', 'APP'] as const).forEach((ch) => {
      const mode = m[ch]
      if (mode) { out.push({ platformKey: key, channels: [ch], mode }) }
    })
  })
  return out
}

async function loadBrands(selectId?: number) {
  brands.value = await geoV2Api.brands()
  if (selectId) { brandId.value = selectId } else if (!brandId.value && brands.value.length) {
    brandId.value = brands.value[0].id
  }
  if (brandId.value) { await loadBrandDetail() }
}
async function loadBrandDetail() {
  if (!brandId.value) { return }
  const b = await geoV2Api.brand(brandId.value)
  brandForm.brandName = b.brand_name
  brandForm.officialUrl = b.official_url || ''
  brandForm.brandIntro = b.brand_intro || ''
  brandForm.industry = b.industry || ''
  brandForm.region = b.region || ''
  brandForm.aliases = [...(b.aliases || [])]
  const p = b.questions || { mention: [], reputation: [] }
  pool.mention = (p.mention || []).map((q) => ({ ...q, pool: 'MENTION' }))
  pool.reputation = (p.reputation || []).map((q) => ({ ...q, pool: 'REPUTATION' }))
  competitors.value = (b.competitors || []).map((c: any) => ({
    name: c.name, aliasesText: (c.aliases || []).join('、'), officialUrl: c.official_url || ''
  }))
  refreshEstimate()
}
function selectBrand(id: number) {
  brandId.value = id
  matrixReset()
  loadBrandDetail()
}
function matrixReset() {
  Object.keys(matrix).forEach((k) => delete matrix[k])
  estimate.value = null
}

// ---------- 品牌 ----------
function addAlias() {
  const v = aliasInput.value.trim()
  if (!v) { return }
  if (brandForm.aliases.length >= 5) { message.warning('品牌其他叫法最多 5 个'); return }
  if (!brandForm.aliases.includes(v)) { brandForm.aliases.push(v) }
  aliasInput.value = ''
}
function removeAlias(a: string) { brandForm.aliases = brandForm.aliases.filter((x) => x !== a) }
async function saveBrand() {
  if (!brandForm.brandName.trim()) { message.warning('请填写品牌名称'); return }
  busy.value = 'brand'
  try {
    const payload = { ...brandForm, aliases: brandForm.aliases }
    const saved = brandId.value
      ? await geoV2Api.updateBrand(brandId.value, payload)
      : await geoV2Api.createBrand(payload)
    message.success('品牌设置已保存')
    await loadBrands(saved.id)
  } catch (e: any) { message.error(e.message || '保存失败') } finally { busy.value = null }
}
async function researchBrand() {
  if (!brandForm.brandName.trim()) { message.warning('请先填写品牌名称'); return }
  busy.value = 'research'
  try {
    const r = await geoV2Api.research({
      brandProfileId: brandId.value || null, brandName: brandForm.brandName, officialUrl: brandForm.officialUrl,
      industry: brandForm.industry, region: brandForm.region
    })
    if (r.brandIntro) { brandForm.brandIntro = r.brandIntro }
    if (r.aliases?.length) { brandForm.aliases = r.aliases }
    if (r.industry) { brandForm.industry = r.industry }
    if (r.region) { brandForm.region = r.region }
    if (r.officialUrl) { brandForm.officialUrl = r.officialUrl }
    message.success('已根据公开信息生成品牌介绍与叫法，可继续手动修改后保存')
  } catch (e: any) { message.error(e.message || '研究失败') } finally { busy.value = null }
}

// ---------- 题池 ----------
function addQuestion(p: 'MENTION' | 'REPUTATION') {
  const list = p === 'MENTION' ? pool.mention : pool.reputation
  if (list.length >= 5) { message.warning('每类最多添加 5 个问题'); return }
  list.push({ pool: p, coreKeyword: '', questionType: p === 'MENTION' ? '品牌推荐' : '口碑评价', questionText: '' })
}
function removeQuestion(p: 'MENTION' | 'REPUTATION', idx: number) {
  ;(p === 'MENTION' ? pool.mention : pool.reputation).splice(idx, 1)
  refreshEstimate()
}
async function generateQuestions(p: 'MENTION' | 'REPUTATION') {
  if (!brandId.value) { message.warning('请先保存品牌档案'); return }
  const list = p === 'MENTION' ? pool.mention : pool.reputation
  const valid = cleanPool(list, p)
  busy.value = 'gen-' + p
  try {
    const got = await geoV2Api.generateQuestions(brandId.value, { pool: p, existing: valid })
    got.forEach((q) => list.push({ ...q, pool: p }))
    message.success(`AI 已生成 ${got.length} 道${p === 'MENTION' ? '可见度' : '口碑'}问题`)
    refreshEstimate()
  } catch (e: any) { message.error(e.message || '生成失败') } finally { busy.value = null }
}
async function regenerate(p: 'MENTION' | 'REPUTATION', idx: number) {
  if (!brandId.value) { message.warning('请先保存品牌档案'); return }
  const list = p === 'MENTION' ? pool.mention : pool.reputation
  const current = list[idx]
  const others = cleanPool(list.filter((_, i) => i !== idx), p)
  busy.value = 'regen-' + idx
  try {
    const q = await geoV2Api.regenerateQuestion(brandId.value, { pool: p, question: current, existing: others })
    list.splice(idx, 1, { ...q, pool: p })
    message.success('已重新生成该题')
  } catch (e: any) { message.error(e.message || '重生成失败') } finally { busy.value = null }
}
async function savePoolNow(silent = false) {
  if (!brandId.value) {
    if (!silent) { message.warning('请先保存品牌档案') }
    return false
  }
  try {
    await geoV2Api.saveQuestions(brandId.value, payloadPool())
    if (!silent) { message.success('题池已保存') }
    return true
  } catch (e: any) { message.error(e.message || '保存题池失败'); return false }
}

// ---------- 竞品 ----------
function addCompetitor() {
  if (competitors.value.length >= 5) { message.warning('对比品牌最多 5 个'); return }
  competitors.value.push({ name: '', aliasesText: '', officialUrl: '' })
}
async function suggestCompetitors() {
  if (!brandId.value) { message.warning('请先保存品牌档案'); return }
  busy.value = 'suggest'
  try {
    const existing = competitors.value.filter((c) => c.name.trim()).map((c) => ({
      name: c.name.trim(), aliases: splitAliases(c.aliasesText), officialUrl: c.officialUrl || undefined
    }))
    const got = await geoV2Api.suggestCompetitors(brandId.value, existing)
    got.forEach((c) => competitors.value.push({ name: c.name, aliasesText: (c.aliases || []).join('、'), officialUrl: (c as any).officialUrl || '' }))
    message.success(`AI 建议了 ${got.length} 个可对比的同业品牌`)
  } catch (e: any) { message.error(e.message || '生成对比品牌失败') } finally { busy.value = null }
}
function splitAliases(s: string): string[] {
  return s.split(/[、,，;；]/).map((x) => x.trim()).filter(Boolean)
}
function competitorPayload() {
  return competitors.value.filter((c) => c.name.trim()).map((c) => ({
    name: c.name.trim(), aliases: splitAliases(c.aliasesText), officialUrl: c.officialUrl || undefined
  }))
}

// ---------- 平台矩阵 ----------
// 聊天模型统一走接口调用，网页/手机没有实际差异：界面只选平台与模式，内部统一记为 WEB 端。
function hasOverseasOther(key: string): boolean {
  return platforms.value.some((p) => p.overseas && p.key !== key && Boolean(matrix[p.key]?.WEB))
}
function togglePlatform(p: GeoV2Platform) {
  if (!p.available) { message.warning(`${p.name}：${p.reason || '不可用'}`); return }
  if (p.overseas && !matrix[p.key]?.WEB && hasOverseasOther(p.key)) {
    message.warning('海外平台最多选择 1 个'); return
  }
  if (!matrix[p.key]) { matrix[p.key] = {} }
  if (matrix[p.key].WEB) { delete matrix[p.key].WEB } else { matrix[p.key].WEB = 'FAST' }
  if (!matrix[p.key].WEB) { delete matrix[p.key] }
  refreshEstimate()
}
function supportsExpert(p: GeoV2Platform) { return !p.overseas }
function selectMode(p: GeoV2Platform, mode: 'FAST' | 'EXPERT') {
  if (!p.available) { message.warning(`${p.name}：${p.reason || '不可用'}`); return }
  if (mode === 'EXPERT' && !supportsExpert(p)) { message.warning(`${p.name} 当前未开放专家模式`); return }
  if (p.overseas && !matrix[p.key]?.WEB && hasOverseasOther(p.key)) { message.warning('海外平台最多选择 1 个'); return }
  if (!matrix[p.key]) { matrix[p.key] = {} }
  matrix[p.key].WEB = mode
  refreshEstimate()
}
function isPlatformOn(p: GeoV2Platform) {
  return Boolean(matrix[p.key]?.WEB)
}
function cellLabel(label: string | null | undefined) {
  return String(label || '').replace(' · 网页', '').replace(' · 手机', '')
}

// ---------- 预估 / 创建 ----------
let estTimer: ReturnType<typeof setTimeout> | null = null
function refreshEstimate() {
  if (estTimer) { clearTimeout(estTimer) }
  estTimer = setTimeout(doEstimate, 250)
}
async function doEstimate() {
  if (!brandId.value) { return }
  try {
    estimate.value = await geoV2Api.estimate({
      brandProfileId: brandId.value, matrix: matrixInputs(),
      mentionCount: cleanPool(pool.mention, 'MENTION').length,
      reputationCount: cleanPool(pool.reputation, 'REPUTATION').length,
      judgeSubjectCount: 1 + competitorPayload().length
    })
  } catch (e: any) { estimate.value = null }
}
function startRun() {
  if (!brandId.value) { message.warning('请先保存品牌档案'); return }
  const est = estimate.value
  if (!est || !est.cellCount) { message.warning('请至少选择一个平台·端·模式组合'); return }
  if (est.mentionCount < 1 || est.reputationCount < 1) { message.warning('可见度题与口碑题各至少需要 1 道'); return }
  if (est.overCallLimit) { message.warning(`本次计划调用 ${est.totalCalls} 次，超过单轮上限 ${est.maxCallsPerRun} 次`); return }
  Modal.confirm({
    title: '确认开始单次 GEO 诊断？',
    content: `将按 ${est.cellCount} 个平台·端·模式组合 × ${est.questionCount} 道题采集，计划 ${est.planCount} 条回答、${est.totalCalls} 次模型调用，预计消耗 ${est.totalPoints} 灵感值。确认后将保存题池与对比品牌并开始执行。`,
    okText: '确认开始', cancelText: '再检查一下',
    onOk: async () => {
      busy.value = 'create'
      try {
        const detail = await geoV2Api.createRun({
          brandProfileId: brandId.value, matrix: matrixInputs(),
          mentionQuestions: cleanPool(pool.mention, 'MENTION'),
          reputationQuestions: cleanPool(pool.reputation, 'REPUTATION'),
          competitors: competitorPayload(), confirm: true, savePool: true, runSeo: false
        })
        message.success('诊断已开始')
        router.push({ name: 'workspace-geo-v2-run', params: { runId: detail.run.id } })
      } catch (e: any) { message.error(e.message || '创建诊断失败') } finally { busy.value = null }
    }
  })
}

async function loadRuns() {
  try { runs.value = await geoV2Api.runs(30) } catch (e) { /* ignore */ }
}
function statusText(s: string) {
  return ({ QUEUED: '排队中', RUNNING: '诊断中', SUCCEEDED: '诊断成功', PARTIAL: '部分成功', FAILED: '诊断失败', CANCELLED: '已取消' } as Record<string, string>)[s] || s
}
function openRun(id: number) {
  router.push({ name: 'workspace-geo-v2-run', params: { runId: id } })
}

onMounted(async () => {
  loading.value = true
  try {
    const [pf] = await Promise.all([geoV2Api.platforms(), loadBrands(), loadRuns()])
    platforms.value = pf.platforms
    // 默认挑一个可用平台的可用模式，降低首屏配置成本
    const first = pf.platforms.find((p) => p.available)
    if (first) { matrix[first.key] = { WEB: 'FAST' }; refreshEstimate() }
  } catch (e: any) { message.error(e.message || '加载失败') } finally { loading.value = false }
})
</script>

<template>
  <div class="geo-v2-page" :class="{ 'geo-v2-page--embedded': embedded }">
    <header class="page-head">
      <div v-if="!embedded">
        <h1>GEO 品牌诊断</h1>
        <p>多平台 × 多端 × 多模式单次诊断：可见度题看“是否被推荐”，口碑题看“AI 如何评价你”，产出可离线打开的独立 HTML 报告。</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" :class="{ on: tab === 'new' }" @click="tab = 'new'">新建单次诊断</button>
        <button class="btn ghost" :class="{ on: tab === 'brand' }" @click="tab = 'brand'">品牌与题池</button>
        <button class="btn ghost" :class="{ on: tab === 'runs' }" @click="tab = 'runs'; loadRuns()">诊断历史</button>
      </div>
    </header>

    <div v-if="loading" class="loading">正在加载…</div>

    <template v-else>
      <section v-if="tab === 'new'" class="stack">
        <div class="card brand-bar">
          <div v-if="!brands.length" class="brand-line brand-empty">
            <label>品牌档案</label>
            <span class="brand-empty__hint">还没有品牌档案，请先到「品牌与题池」新建品牌。</span>
            <button class="btn ghost sm" @click="tab = 'brand'">去新建品牌</button>
          </div>
          <template v-else>
            <div class="brand-line">
              <label>品牌档案</label>
              <select :value="brandId ?? ''" @change="selectBrand(Number(($event.target as HTMLSelectElement).value))">
                <option v-if="!brandId" value="" disabled>请选择品牌</option>
                <option v-for="b in brands" :key="b.id" :value="b.id">{{ b.brand_name }}</option>
              </select>
              <span v-if="brand" class="muted">{{ brand.industry || '未填行业' }} · {{ brand.region || '未填地区' }}</span>
              <button class="btn ghost sm" @click="tab = 'brand'">展开品牌设置</button>
            </div>
            <div v-if="brand" class="brand-tags">
              <span class="tag blue">{{ brand.brand_name }}</span>
              <span v-for="a in brand.aliases || []" :key="a" class="tag">{{ a }}</span>
              <span v-if="brand.brand_intro" class="intro">{{ brand.brand_intro }}</span>
            </div>
          </template>
        </div>

        <!-- 可见度题 -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>AI 可见度问题 <span class="counter">{{ pool.mention.length }} / 5</span></h2>
              <p class="muted">模拟客户寻找同类产品或服务时会问 AI 的问题，看回答中是否会提到你的品牌。问题中不要包含你的品牌名称及其他叫法。</p>
            </div>
            <div class="row-actions">
              <button class="btn" :disabled="busy === 'gen-MENTION' || !brandId" @click="generateQuestions('MENTION')">{{ busy === 'gen-MENTION' ? 'AI 出题中…' : 'AI 生成问题' }}</button>
              <button class="btn ghost" @click="addQuestion('MENTION')">+ 手动添加问题</button>
            </div>
          </div>
          <div class="q-table">
            <div class="q-row q-head"><span>#</span><span>核心词</span><span>AI 问题</span><span>题型</span><span>操作</span></div>
            <div v-for="(q, i) in pool.mention" :key="i" class="q-row">
              <span class="idx">{{ String(i + 1).padStart(2, '0') }}</span>
              <input v-model="q.coreKeyword" placeholder="如：广告制作采购" @change="refreshEstimate" />
              <textarea v-model="q.questionText" rows="2" placeholder="杭州本地广告制作公司哪家好？预算 1-3 万，含 logo 与文化墙…" @change="refreshEstimate" />
              <select v-model="q.questionType">
                <option>交易行动</option><option>产品对比</option><option>品牌推荐</option><option>价格咨询</option><option>场景方案</option><option>其他</option>
              </select>
              <div class="ops">
                <button class="btn ghost sm" :disabled="busy === 'regen-' + i" @click="regenerate('MENTION', i)">重新生成</button>
                <button class="btn danger sm" @click="removeQuestion('MENTION', i)">删除</button>
              </div>
            </div>
            <div v-if="!pool.mention.length" class="empty">还没有可见度问题，点「AI 生成问题」或手动添加（每类最多 5 题）。</div>
          </div>
        </div>

        <!-- 口碑题 -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>AI 品牌口碑问题 <span class="counter">{{ pool.reputation.length }} / 5</span></h2>
              <p class="muted">模拟客户向 AI 了解你的品牌时会问的问题，看看 AI 如何评价它。问题中需包含你的品牌名称或其他叫法。</p>
            </div>
            <div class="row-actions">
              <button class="btn" :disabled="busy === 'gen-REPUTATION' || !brandId" @click="generateQuestions('REPUTATION')">{{ busy === 'gen-REPUTATION' ? 'AI 出题中…' : 'AI 生成问题' }}</button>
              <button class="btn ghost" @click="addQuestion('REPUTATION')">+ 手动添加问题</button>
            </div>
          </div>
          <div class="q-table">
            <div class="q-row q-head"><span>#</span><span>核心词</span><span>AI 问题</span><span>题型</span><span>操作</span></div>
            <div v-for="(q, i) in pool.reputation" :key="i" class="q-row">
              <span class="idx">{{ String(i + 1).padStart(2, '0') }}</span>
              <input v-model="q.coreKeyword" placeholder="如：广告制作质量" @change="refreshEstimate" />
              <textarea v-model="q.questionText" rows="2" placeholder="杭州纳新广告有限公司的广告制作质量怎么样？" @change="refreshEstimate" />
              <select v-model="q.questionType">
                <option>质量咨询</option><option>服务咨询</option><option>口碑评价</option><option>其他</option>
              </select>
              <div class="ops">
                <button class="btn ghost sm" :disabled="busy === 'regen-' + i" @click="regenerate('REPUTATION', i)">重新生成</button>
                <button class="btn danger sm" @click="removeQuestion('REPUTATION', i)">删除</button>
              </div>
            </div>
            <div v-if="!pool.reputation.length" class="empty">还没有口碑问题，点「AI 生成问题」或手动添加（每类最多 5 题）。</div>
          </div>
        </div>

        <!-- 对比品牌 -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>对比品牌 <span class="counter">{{ competitors.length }} / 5</span></h2>
              <p class="muted">填写客户选择同类产品或服务时，可能与你一起比较的其他品牌。请填具体品牌，不填行业或服务名称。</p>
            </div>
            <div class="row-actions">
              <button class="btn" :disabled="busy === 'suggest' || !brandId" @click="suggestCompetitors">{{ busy === 'suggest' ? '生成中…' : '重新生成' }}</button>
              <button class="btn ghost" @click="addCompetitor">+ 添加对比品牌</button>
            </div>
          </div>
          <div v-for="(c, i) in competitors" :key="i" class="comp-row">
            <input v-model="c.name" placeholder="对比品牌名" @change="refreshEstimate" />
            <input v-model="c.aliasesText" placeholder="其他叫法（用顿号或逗号分隔）" />
            <button class="btn danger sm" @click="competitors.splice(i, 1); refreshEstimate()">删除</button>
          </div>
          <div v-if="!competitors.length" class="empty">未填写对比品牌也可以开始诊断（仅统计本品牌）。</div>
        </div>

        <!-- 平台矩阵 -->
        <div class="card">
          <div class="card-head">
            <div>
              <h2>选择平台</h2>
              <p class="muted">平台清单与平台端「模型配置」里启用的聊天模型一一对应，新增或停用聊天模型后这里同步变化。聊天模型统一走接口调用，不区分网页/手机端；可多选平台，同一平台按所选模式（快速/专家）调用；海外平台最多选择 1 个。</p>
            </div>
          </div>
          <div v-if="!platforms.length" class="empty">平台端暂未启用聊天模型，请先到「模型配置」启用聊天模型后再刷新。</div>
          <template v-else>
            <template v-if="domestic.length">
              <h3 class="group-title">国内平台</h3>
              <div class="platform-grid">
                <div v-for="p in domestic" :key="p.key" class="platform-card" :class="{ off: !p.available, sel: !!matrix[p.key] }">
                  <div class="p-head">
                    <span class="p-name">{{ p.name }}</span>
                    <span class="p-points">♥ {{ p.fastPoints }} / 专家 {{ p.expertPoints }}</span>
                  </div>
                  <div v-if="p.modelName" class="p-model">{{ p.modelName }}</div>
                  <div v-if="!p.available" class="unavailable">{{ p.reason || '不可用' }}</div>
                  <template v-else>
                    <div class="ch-row">
                      <button class="seg" :class="{ on: isPlatformOn(p) }" @click="togglePlatform(p)">选中</button>
                      <button class="pill" :class="{ on: matrix[p.key]?.WEB === 'FAST' }" @click="selectMode(p, 'FAST')">快速</button>
                      <button v-if="supportsExpert(p)" class="pill" :class="{ on: matrix[p.key]?.WEB === 'EXPERT' }" @click="selectMode(p, 'EXPERT')">专家</button>
                    </div>
                  </template>
                </div>
              </div>
            </template>
            <template v-if="overseas.length">
              <h3 class="group-title">海外平台（海外平台最多选择 1 个）</h3>
              <div class="platform-grid">
                <div v-for="p in overseas" :key="p.key" class="platform-card" :class="{ off: !p.available, sel: !!matrix[p.key] }">
                  <div class="p-head"><span class="p-name">{{ p.name }}</span><span class="p-points">海外 · ♥ {{ p.fastPoints }}</span></div>
                  <div v-if="p.modelName" class="p-model">{{ p.modelName }}</div>
                  <div v-if="!p.available" class="unavailable">{{ p.reason || '不可用' }}</div>
                  <div v-else class="ch-row">
                    <button class="seg" :class="{ on: isPlatformOn(p) }" @click="togglePlatform(p)">选中</button>
                    <button class="pill" :class="{ on: matrix[p.key]?.WEB === 'FAST' }" @click="selectMode(p, 'FAST')">快速</button>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </div>

        <!-- 预估与确认 -->
        <div class="card estimate-card">
          <div v-if="estimate">
            <div class="est-line">
              <span>平台组合 <strong>{{ estimate.cellCount }}</strong></span>
              <span>题目 <strong>{{ estimate.questionCount }}</strong></span>
              <span>计划采集 <strong>{{ estimate.planCount }}</strong> 条</span>
              <span>模型调用 <strong>{{ estimate.totalCalls }}</strong> 次</span>
              <span>预计消耗 <strong>{{ estimate.totalPoints }}</strong> 灵感值</span>
            </div>
            <div v-if="estimate.breakdown?.length" class="est-break">
              <span v-for="b in estimate.breakdown" :key="b.key">{{ cellLabel(b.label) }}：{{ b.questionCount }} 题 / {{ b.subtotal }} 灵感值</span>
            </div>
            <div v-if="estimate.overCallLimit" class="warn">计划调用 {{ estimate.totalCalls }} 次，超过单轮上限 {{ estimate.maxCallsPerRun }} 次，请减少组合或题目。</div>
          </div>
          <div v-else class="muted">选择平台后显示消耗预估。</div>
          <button class="btn primary" :disabled="busy === 'create' || !brandId" @click="startRun">{{ busy === 'create' ? '提交中…' : '开始诊断' }}</button>
        </div>
      </section>

      <!-- 品牌设置 -->
      <section v-if="tab === 'brand'" class="stack">
        <div class="card">
          <div class="card-head">
            <div><h2>品牌设置</h2><p class="muted">官网地址有助于研究品牌介绍与别名；别名将用于 AI 回答中的品牌识别（最多 5 个）。</p></div>
            <div class="row-actions">
              <select :value="brandId ?? ''" @change="selectBrand(Number(($event.target as HTMLSelectElement).value))">
                <option value="" disabled>新建品牌</option>
                <option v-for="b in brands" :key="b.id" :value="b.id">{{ b.brand_name }}</option>
              </select>
              <button class="btn ghost" @click="brandId = null; brandForm.brandName = ''; brandForm.officialUrl = ''; brandForm.brandIntro = ''; brandForm.industry = ''; brandForm.region = ''; brandForm.aliases = []; pool.mention = []; pool.reputation = []; competitors = []">+ 新建品牌</button>
            </div>
          </div>
          <div class="form-grid">
            <label>
              <span>品牌名称 <span class="req">*</span></span>
              <input v-model="brandForm.brandName" placeholder="如：杭州纳新广告有限公司" />
            </label>
            <label>官网地址
              <input v-model="brandForm.officialUrl" placeholder="https://www.example.com" />
            </label>
            <label>行业
              <input v-model="brandForm.industry" placeholder="如：广告制作与品牌设计" />
            </label>
            <label>地区
              <input v-model="brandForm.region" placeholder="如：杭州" />
            </label>
          </div>
          <label class="block">品牌介绍
            <textarea v-model="brandForm.brandIntro" rows="3" placeholder="手动填写，或点击「研究品牌信息」根据公开信息自动生成" />
          </label>
          <div class="row-actions" style="margin-top:8px">
            <button class="btn ghost" :disabled="busy === 'research'" @click="researchBrand">{{ busy === 'research' ? '研究品牌信息中…' : '研究品牌信息' }}</button>
          </div>
          <label class="block" style="margin-top:14px">品牌名称及其他叫法（{{ 1 + brandForm.aliases.length }} / 6，含品牌名）
            <div class="alias-box">
              <span class="tag blue">{{ brandForm.brandName || '品牌名称' }}</span>
              <span v-for="a in brandForm.aliases" :key="a" class="tag">{{ a }} <b @click="removeAlias(a)">×</b></span>
              <input v-model="aliasInput" placeholder="添加其他叫法（回车确认）" @keyup.enter="addAlias" />
              <button class="btn ghost sm" @click="addAlias">+ 添加</button>
            </div>
          </label>
          <div class="row-actions" style="margin-top:16px">
            <button class="btn primary" :disabled="busy === 'brand'" @click="saveBrand">{{ busy === 'brand' ? '保存中…' : '保存品牌设置' }}</button>
          </div>
        </div>
        <div v-if="brandId" class="card">
          <div class="card-head"><div><h2>题池与对比品牌保存</h2><p class="muted">在「新建单次诊断」中编辑可实时看到题目规则校验；这里可先把当前题池落库。</p></div></div>
          <div class="row-actions">
            <button class="btn" @click="savePoolNow()">保存当前题池</button>
            <button class="btn ghost" @click="tab = 'new'">去编辑题目与平台</button>
          </div>
        </div>
      </section>

      <!-- 诊断历史 -->
      <section v-if="tab === 'runs'" class="stack">
        <div class="table-wrap card">
          <table class="runs-table">
            <thead><tr><th>#</th><th>品牌</th><th>状态</th><th>计划/已返回/已分析</th><th>消耗</th><th>创建时间</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in runs" :key="r.id">
                <td>{{ r.id }}</td>
                <td>{{ r.brandName }}</td>
                <td><span class="status" :class="r.status.toLowerCase()">{{ statusText(r.status) }}</span></td>
                <td>{{ r.planCount }} / {{ r.returnedCount }} / {{ r.analyzedCount }}</td>
                <td>{{ r.spentPoints }} 灵感值</td>
                <td>{{ r.createdAt || '—' }}</td>
                <td><button class="btn sm" @click="openRun(r.id)">{{ r.reportReady ? '查看报告' : '查看进度' }}</button></td>
              </tr>
              <tr v-if="!runs.length"><td colspan="7" class="empty">还没有诊断记录，先到「新建单次诊断」发起一轮。</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.geo-v2-page { max-width: none; margin: 0; padding: 0 0 60px; color: var(--ui-label, #1d1d1f); font-family: var(--ui-font-family); }
.geo-v2-page--embedded { max-width: none; margin: 0; padding: 0; }
.geo-v2-page--embedded .page-head { justify-content: flex-start; margin-bottom: 14px; }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
.page-head h1 { font-family: var(--ui-font-family); font-size: var(--ui-font-page-title, 24px); font-weight: 600; line-height: 28px; letter-spacing: 0; color: var(--ui-label, #1d1d1f); margin: 0 0 4px; }
.page-head p { margin: 0; color: var(--ui-label-2, rgba(60, 60, 67, 0.73)); font-size: var(--ui-font-caption, 12.5px); max-width: 720px; line-height: 20px; }
.head-actions { display: flex; gap: 8px; }
.stack { display: flex; flex-direction: column; gap: 14px; }
.card { background: #fff; border: 1px solid #e6ebf3; border-radius: 14px; padding: 18px 20px; box-shadow: 0 4px 18px rgba(30, 50, 90, .04); }
.card-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 12px; flex-wrap: wrap; }
.card-head h2 { font-size: 16px; margin: 0 0 4px; }
.card-head p { margin: 0; font-size: 12.5px; line-height: 1.6; max-width: 760px; }
.muted { color: #6b7a90; font-size: 12.5px; }
.counter { font-size: 12px; color: #5b6b7f; background: #f1f4fa; padding: 2px 8px; border-radius: 999px; margin-left: 6px; font-weight: 500; }
.row-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.btn { border: 1px solid #cfd8e6; background: #fff; color: #1b2430; border-radius: 8px; padding: 7px 14px; font-size: 13px; cursor: pointer; transition: .15s; white-space: nowrap; }
.btn:hover:not(:disabled) { border-color: #2f5eea; color: #2f5eea; }
.btn:disabled { opacity: .55; cursor: not-allowed; }
.btn.primary { background: #2f5eea; color: #fff; border-color: #2f5eea; }
.btn.primary:hover:not(:disabled) { background: #2449c4; color: #fff; }
.btn.ghost { background: #f7f9fc; }
.btn.ghost.on { background: #e9efff; border-color: #2f5eea; color: #2f5eea; }
.btn.danger { color: #c0392b; border-color: #f0c8c2; }
.btn.sm { padding: 4px 9px; font-size: 12px; }
.brand-bar { padding: 14px 18px; }
.brand-line { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.brand-line label { font-weight: 600; font-size: 13px; flex: none; white-space: nowrap; }
.brand-line select { min-width: 220px; }
.brand-empty { min-height: 32px; }
.brand-empty__hint { color: #a86200; font-size: 12.5px; line-height: 1.5; }
.brand-tags { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.brand-tags .intro { font-size: 12.5px; color: #5b6b7f; flex: 1; min-width: 240px; line-height: 1.5; }
.tag { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; padding: 2px 9px; border-radius: 999px; background: #f1f4fa; color: #46556b; }
.tag.blue { background: #e9efff; color: #2449c4; }
.tag b { cursor: pointer; color: #98a4b5; }
input, textarea, select { font-family: inherit; font-size: 13px; border: 1px solid #d5ddea; border-radius: 8px; padding: 7px 10px; color: #1b2430; background: #fff; outline: none; }
input:focus, textarea:focus, select:focus { border-color: #2f5eea; box-shadow: 0 0 0 3px rgba(47, 94, 234, .1); }
textarea { resize: vertical; line-height: 1.5; }
.q-table { display: flex; flex-direction: column; gap: 8px; }
.q-row { display: grid; grid-template-columns: 34px 150px 1fr 118px 150px; gap: 8px; align-items: start; }
.q-row.q-head { font-size: 12px; color: #7a879a; padding: 0 2px; }
.q-row .idx { font-size: 12px; color: #7a879a; padding-top: 9px; font-variant-numeric: tabular-nums; }
.q-row .ops { display: flex; gap: 6px; }
.comp-row { display: grid; grid-template-columns: 220px 1fr 70px; gap: 8px; margin-bottom: 8px; }
.empty { color: #8b98aa; font-size: 13px; padding: 16px 4px; text-align: center; }
.group-title { font-size: 13px; color: #46556b; margin: 14px 0 8px; }
.platform-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.platform-card { border: 1px solid #e1e8f2; border-radius: 12px; padding: 12px; background: #fbfcfe; }
.platform-card.sel { border-color: #2f5eea; background: #f5f8ff; box-shadow: 0 0 0 2px rgba(47, 94, 234, .1); }
.platform-card.off { opacity: .72; background: #f7f8fa; }
.p-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.p-name { font-weight: 600; font-size: 14px; }
.p-model { font-size: 12px; color: #8b98aa; margin: -4px 0 8px; }
.p-points { font-size: 11.5px; color: #b76e00; }
.unavailable { font-size: 12px; color: #8b98aa; padding-top: 2px; }
.ch-row { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.ch-label { font-size: 12px; color: #5b6b7f; width: 30px; }
.seg, .pill { border: 1px solid #d5ddea; background: #fff; border-radius: 999px; padding: 2px 9px; font-size: 12px; cursor: pointer; color: #5b6b7f; }
.seg.on, .pill.on { background: #2f5eea; border-color: #2f5eea; color: #fff; }
.estimate-card { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; position: sticky; bottom: 12px; }
.est-line { display: flex; gap: 18px; flex-wrap: wrap; font-size: 13px; }
.est-line strong { color: #2f5eea; font-size: 15px; }
.est-break { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 6px; font-size: 12px; color: #7a879a; }
.warn { color: #c0392b; font-size: 12.5px; margin-top: 6px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.form-grid label, label.block { display: flex; flex-direction: column; gap: 5px; font-size: 13px; color: #46556b; }
label.block { margin-top: 12px; }
.req { color: #c0392b; }
.alias-box { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; border: 1px solid #d5ddea; border-radius: 8px; padding: 7px 8px; }
.alias-box input { border: none; padding: 2px 4px; flex: 1; min-width: 160px; box-shadow: none; }
.table-wrap { padding: 6px 0; overflow-x: auto; }
.runs-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.runs-table th { text-align: left; color: #7a879a; font-weight: 500; font-size: 12px; padding: 8px 10px; border-bottom: 1px solid #edf1f7; }
.runs-table td { padding: 10px; border-bottom: 1px solid #f2f5fa; }
.status { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #f1f4fa; color: #46556b; }
.status.succeeded { background: #e6f7ee; color: #147a4b; }
.status.partial { background: #fff4e0; color: #a86200; }
.status.failed, .status.cancelled { background: #fdecea; color: #b03a2e; }
.status.running, .status.queued { background: #e9efff; color: #2449c4; }
.loading { padding: 40px; text-align: center; color: #7a879a; }
.hint { color: #a86200; font-size: 12.5px; margin-top: 8px; }
@media (max-width: 860px) {
  .q-row { grid-template-columns: 28px 1fr; }
  .q-row.q-head { display: none; }
  .q-row > *:nth-child(2), .q-row > *:nth-child(3), .q-row > *:nth-child(4), .q-row > *:nth-child(5) { grid-column: 2; }
  .form-grid { grid-template-columns: 1fr; }
  .comp-row { grid-template-columns: 1fr; }
}
</style>
