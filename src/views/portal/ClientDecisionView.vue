<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  clientBriefApi,
  clientBriefStatusLabel,
  clientCandidatesDifference,
  clientAutoCheckLabel,
  clientSkeletonLabel,
  resolvePreviewUrl,
  type ClientBriefCandidate,
  type ClientBriefView
} from '@/api/siteBriefDelivery'
import { APP_NAME } from '@/copy/brand'
import { UiAmbient, UiCard } from '@/components/ui'

/**
 * 客户选择页（Spec-C §7 新增页 ClientDecisionView、§5 的两行公开端点、§8 P4）。
 *
 * 三条硬口径，都写在这段注释里并被用例逐条钉住：
 * 1. **拍板 10「打开链接即可看，零身份表单」**：这一页不索取姓名、邮箱、手机号、公司名——
 *    令牌本身就是准入凭证（`ClientBriefView` 的类注释原话）。所以整页只有两个可填的东西：
 *    「选了哪一套」和「一句要改什么」。第三根 `website` 是蜜罐，藏在看不见的地方且永不初值。
 * 2. **失败不许演成成功，作废与加载失败是两句话**（拍板 3A + §9-7）：
 *    - 后端拿到无效/过期/已撤销/已转正的令牌时回的是 200 + 空 candidates（静默失败是刻意的），
 *      页面据此说「这条链接现在打不开方案」；
 *    - 请求本身没走通（网络不通、5xx）→ 明说「这不是链接作废」并给重试；
 *    - 真的拿回 404 → 后端原样那句挂出来，并说明 404 在这一条链路上的含义就是链接不再生效。
 *    三种形状各自一句文案，谁都不许冒充谁。
 * 3. **提交一次之后锁死**：`decide` 对所有情况都回同一个成功，前端没有可分支的信息，
 *    所以成功分支只写「这一页不再接受第二次答复」（本地锁）+「等平台转正」，
 *    绝不写「平台已收到」。正式地址来自交付回执的 `maintenanceUrl`，不在这份响应里，
 *    于是这一页只写这一句文案，不摆任何「查看正式地址」的按钮（§3.2 骂的就是那种假入口）。
 *
 * 页面形态：一屏并排列 N 套（每套各用自己的预览令牌在新标签打开）、一句「三套差在哪」、
 * 选定 + 一句意见、提交一次。没有侧边栏、没有租户/超管那套外壳——它挂在路由表最外层，
 * 菜单是从 `/workspace` 的 children 单源生成的，所以结构上进不了管理端导航（见路由那份用例）。
 */

const route = useRoute()

/** 与后端 ClientDecisionService.NOTE_MAX 同档：真正的闸在服务端（超长整条丢弃），这里只是不让人白写一遍 */
const NOTE_MAX = 2000

type PageState = 'no-token' | 'loading' | 'failed' | 'unavailable' | 'ready'

const state = ref<PageState>('loading')
const loadError = ref('')
const view = ref<ClientBriefView | null>(null)

const token = computed(() => {
  const fromPath = route.params.token
  if (typeof fromPath === 'string' && fromPath.trim()) return fromPath.trim()
  const query = route.query as Record<string, unknown>
  // 手抄链接的两种落点：预览地址带的是 reviewToken（SiteVisibilityGuard.PREVIEW_TOKEN_PARAM），
  // 有人把它直接贴到选择页地址上时不该白看一次「链接里没有凭证」
  for (const key of ['reviewToken', 'token']) {
    const value = query[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
})

function errText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error)
}

/**
 * 「这条链接不再生效」还是「这一发请求没走通」——两者的处置完全不同（一个重发链接、一个刷新页面），
 * 所以文案必须分开。判据只用错误原文里的事实（后端 404 的说法是「不存在/已被删除」），不做二次加工。
 */
const linkRevoked = computed(() => /404|不存在|已被删除|过期|失效/.test(loadError.value))

async function load() {
  if (!token.value) {
    view.value = null
    loadError.value = ''
    state.value = 'no-token'
    return
  }
  state.value = 'loading'
  loadError.value = ''
  try {
    const data = await clientBriefApi.fetch(token.value)
    view.value = data ?? null
    // 空 candidates 就是后端那份「与真数据同构、只是没有内容」的静默失败形状：
    // 它涵盖令牌无效/已撤销/已转正/重跑后作废/被限流——对这几种情况，这条链接现在确实打不开方案
    const count = data?.candidates?.length ?? 0
    state.value = count > 0 ? 'ready' : 'unavailable'
  } catch (error) {
    view.value = null
    loadError.value = errText(error)
    state.value = 'failed'
  }
}

onMounted(load)

const candidates = computed<ClientBriefCandidate[]>(() => view.value?.candidates ?? [])

const headerTitle = computed(() => {
  const data = view.value
  if (!data) return '建站方案'
  if (data.title) return data.title
  return '建站方案'
})

const difference = computed(() => clientCandidatesDifference(candidates.value))

/** 状态码念成中文给客户听：这一页不许把 `decided` 这种内部码原样印出去（走查第 5 条） */
const briefStatusLabel = computed(
  () => clientBriefStatusLabel(view.value?.briefStatus) || '这条链接没说明这一单现在算什么状态'
)

/** 预览地址：绝对的原样用，相对的按当前 origin 拼（后端注释把这一步明确交给前端） */
function previewHref(candidate: ClientBriefCandidate): string {
  return resolvePreviewUrl(candidate.previewUrl)
}

function candidateLabel(candidate: ClientBriefCandidate, index: number): string {
  const no = candidate.candidateNo ?? index + 1
  const name = (candidate.name || '').trim()
  return name ? `第 ${no} 套 · ${name}` : `第 ${no} 套`
}

/** 这一份响应里有没有「这套侧重什么」的原话（拍板 5A 要的那句）；没有就照实说没有 */
const hasDifferentiationCopy = computed(() =>
  candidates.value.some(candidate => !!(candidate.focus || '').trim())
)

// ------------------------------------------------------------------
// 提交：选哪套 + 一句要改什么，一次
// ------------------------------------------------------------------

/** 选中的 siteId；0 = 「先不选，只写意见」（后端明列的合法形状：chosen_site_id 为空） */
const chosenSiteId = ref<number>(0)
const clientNote = ref('')
/** 蜜罐：不初值、访客看不见；机器人填了它，后端会演一次成功并丢掉这条答复（口径同留资） */
const honeypot = ref('')

const submitting = ref(false)
const submitError = ref('')
/** 本地锁：这一页只交一次。它不代表「平台已收到」——那件事前端无从知道 */
const submitted = ref(false)
/** PUB-06 幂等回执：true = 后端说这一单此前已答过（本次没落库），界面显示「已处理」 */
const serverAlreadyDecided = ref(false)
/** 后端 200 回执里带的那句中文；本地不编第二份，取不到时用后端定稿同义的一句 */
const receiptMessage = ref('')

const noteTooLong = computed(() => clientNote.value.trim().length > NOTE_MAX)
const nothingToSend = computed(
  () => chosenSiteId.value === 0 && !clientNote.value.trim()
)

/** 已经交过一次答复的两种证据：本地刚交过，或这份响应里的需求单状态已是「客户已答复」 */
const alreadyDecided = computed(() => view.value?.briefStatus === 'decided')
const formLocked = computed(() => submitted.value || alreadyDecided.value)

/** 锁定后那块回执的抬头：三种证据三句话，重复决策那一档要让人一眼看到「已处理」 */
const receiptTitle = computed(() => {
  if (serverAlreadyDecided.value) return '这一单已处理过：无需重复提交'
  if (submitted.value) return '已经提交过了：这一页不再接受第二次答复'
  return '这条链接上已经交过一次答复'
})

const canSubmit = computed(
  () => state.value === 'ready' && !formLocked.value && !submitting.value && !nothingToSend.value && !noteTooLong.value
)

async function submit() {
  if (!token.value || formLocked.value) return
  if (nothingToSend.value) {
    submitError.value = '两格都空着的那一发，后端会当成误触直接丢掉，所以这里不会替你发出去：'
      + '要么选一套，要么写一句要改什么。'
    return
  }
  if (noteTooLong.value) {
    submitError.value = `这句意见超过 ${NOTE_MAX} 字：后端对超长的答复整条丢弃（截半句的引语比空白更危险），请先删短。`
    return
  }
  submitting.value = true
  submitError.value = ''
  try {
    const receipt = await clientBriefApi.decide(token.value, {
      chosenSiteId: chosenSiteId.value === 0 ? null : chosenSiteId.value,
      clientNote: clientNote.value.trim() ? clientNote.value.trim() : null,
      website: honeypot.value || undefined
    })
    // PUB-06：唯一的可断言信号是「此前答过」。alreadyDecided=false 仍可能是收下了或按静默姿态丢了，
    // 所以这一页不拿它演「平台已确认」；只有重复决策那一档改成「已处理」的口径
    serverAlreadyDecided.value = receipt?.alreadyDecided === true
    receiptMessage.value = (receipt?.message || '').trim()
    submitted.value = true
  } catch (error) {
    // 网络不通，或后端明确拒绝（选项已失效 409 / 校验未过 400）：不锁死、不演成功，
    // 错误原文挂着并允许再试——客户要么刷新重选，要么改一句再发
    submitError.value = `这一句没发出去：${errText(error)}`
  } finally {
    submitting.value = false
  }
}

/** 底部确认条的「留言」：把阅读位置带回意见框并聚焦，不新增任何提交路径 */
const noteRef = ref<HTMLTextAreaElement | null>(null)
function focusNote() {
  const node = noteRef.value
  if (!node) return
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  node.focus({ preventScroll: true })
  node.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
}
</script>

<template>
  <div class="client-decision-page">
    <UiAmbient fixed />
    <main class="client-decision">
      <header class="client-decision__head client-decision__reveal" style="--reveal-index: 0">
        <div class="client-decision__brand">
          <span class="client-decision__brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <defs>
                <linearGradient id="clientDecisionBrandGrad" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
                  <stop class="client-decision__brand-grad-start" />
                  <stop class="client-decision__brand-grad-end" offset="1" />
                </linearGradient>
              </defs>
              <rect width="40" height="40" rx="11" fill="url(#clientDecisionBrandGrad)" />
              <rect x="0.6" y="0.6" width="38.8" height="38.8" rx="10.4" stroke="rgba(255, 255, 255, 0.24)" stroke-width="1.2" />
              <rect x="9.2" y="9.4" width="14.2" height="21.4" rx="3.2" fill="#fff" />
              <path class="client-decision__brand-line" d="M12.8 15.6h7M12.8 19.7h7M12.8 23.8h4.2" stroke-width="1.8" stroke-linecap="round" />
              <path
                d="M30 6.2c.65 3.35 2.45 5.15 5.8 5.8-3.35.65-5.15 2.45-5.8 5.8-.65-3.35-2.45-5.15-5.8-5.8 3.35-.65 5.15-2.45 5.8-5.8Z"
                fill="#fff"
              />
            </svg>
          </span>
          <span class="client-decision__brand-name">{{ APP_NAME }}</span>
          <span class="client-decision__brand-chip">建站方案确认</span>
        </div>
        <h1>{{ headerTitle }}</h1>
        <p class="client-decision__sub">这几套是照着你提的需求做出来的站点，点开任意一套都能直接看整站；
          看中哪一套就在下面选一选，再写一句要改什么。</p>
      </header>

      <!-- 地址里根本没有令牌：不是链接作废，是这条地址抄错了 -->
      <UiCard v-if="state === 'no-token'" as="section" class="client-decision__panel client-decision__reveal" style="--reveal-index: 1">
        <h2>这条地址里没有凭证</h2>
        <p>方案链接是「地址本身就带钥匙」的：请回平台发给你的那条完整链接里点进来。
          这一页不问姓名、邮箱、手机号——拿到链接的人就是你，凭证抄错了才会打不开。</p>
      </UiCard>

      <UiCard v-else-if="state === 'loading'" as="section" class="client-decision__panel client-decision__reveal" style="--reveal-index: 1">
        <p>正在读这一单的方案……</p>
      </UiCard>

      <!-- 请求没走通 vs. 后端回了 404：两种实话两句说法，谁都不演谁 -->
      <UiCard v-else-if="state === 'failed'" as="section" class="client-decision__panel client-decision__reveal" style="--reveal-index: 1">
        <h2>{{ linkRevoked ? '这条链接已经不再生效' : '方案没读出来：这一发请求没走通' }}</h2>
        <p class="client-decision__quote">这一页打不开时，服务器回的那一句：{{ loadError }}</p>
        <p v-if="linkRevoked">改过需求重跑、或已经选定并交付之后，旧的那几条链接会被作废（这是刻意的：
          作废的方案不能再被点开）。要新的链接请找平台对接人。</p>
        <template v-else>
          <p>这不是链接作废：服务或网络通了就能再看。先重试一次，还是不行再找平台。</p>
          <button type="button" class="client-decision__button" @click="load">重新读取</button>
        </template>
      </UiCard>

      <!-- 后端对「令牌无效/已撤销/已转正/重跑后作废/被限流」回的是同一个空清单：
           对这几种情况这句话都成立，所以它不是假话，也不比别人多知道一点 -->
      <UiCard v-else-if="state === 'unavailable'" as="section" class="client-decision__panel client-decision__reveal" style="--reveal-index: 1">
        <h2>这条链接现在打不开方案</h2>
        <p>链接无效、已过期（预览链接 14 天有效）、或这一单已经交付或收掉了——旧链接作废之后就是这个样子。
          要重看请找平台对接人要一条新链接。</p>
        <p class="client-decision__muted">这一页不显示任何「看起来像成功」的东西：没有候选、也没有提交入口。</p>
      </UiCard>

      <template v-else>
        <!-- 结论：客户一进来先看到这一单到哪一步、三套差在哪 -->
        <UiCard as="section" class="client-decision__panel client-decision__conclusion client-decision__reveal" style="--reveal-index: 1">
          <template #header>
            <div class="client-decision__section-head">
              <span class="client-decision__eyebrow">结论</span>
              <h2>先看这一单的结论</h2>
            </div>
          </template>
          <p class="client-decision__status">
            <span class="client-decision__status-dot" aria-hidden="true"></span>
            <span>{{ briefStatusLabel }}</span>
          </p>
          <p class="client-decision__diff" :class="{ 'client-decision__diff--weak': !difference.visible }">
            {{ difference.text }}
          </p>
          <p v-if="!hasDifferentiationCopy" class="client-decision__muted">
            上面这一句只用了这条链接真带回来的信息（每套的名字、骨架与预览地址）；
            「这套侧重什么」那句说明由出方案那一步产出，还没随这条链接带过来时，这里宁可空着也不替它写一句。
          </p>
        </UiCard>

        <!-- 范围：这一次摆出来的几套方案，各自纯白卡片，阅读式单栏依次往下 -->
        <section class="client-decision__scope">
          <div class="client-decision__section-head client-decision__scope-head client-decision__reveal" style="--reveal-index: 2">
            <span class="client-decision__eyebrow">范围</span>
            <h2>这一次摆出来给你看的 {{ candidates.length }} 套</h2>
          </div>
          <div class="client-decision__grid">
            <UiCard
              v-for="(candidate, index) in candidates"
              :key="`${candidate.siteId}-${index}`"
              as="article"
              class="client-decision__card client-decision__reveal"
              :style="`--reveal-index: ${index + 3}`"
            >
              <h3 class="client-decision__card-title">{{ candidateLabel(candidate, index) }}</h3>
              <p v-if="clientSkeletonLabel(candidate)" class="client-decision__line">
                <b>这一套是什么骨架：</b>{{ clientSkeletonLabel(candidate) }}
              </p>
              <p v-if="(candidate.focus || '').trim()" class="client-decision__line">
                <b>这套侧重什么：</b>{{ candidate.focus }}
              </p>
              <p v-if="(candidate.tone || '').trim()" class="client-decision__line">
                <b>这一套的语气：</b>{{ candidate.tone }}
              </p>
              <!-- 项数只念后端下发的那一个数；没通过自检的那套后端不会发下来，这里也就不替它说「已通过」 -->
              <p v-if="clientAutoCheckLabel(candidate)" class="client-decision__notice client-decision__notice--ok">
                {{ clientAutoCheckLabel(candidate) }}
              </p>
              <p v-if="previewHref(candidate)" class="client-decision__line client-decision__preview">
                <!-- 每套各用自己的预览令牌：令牌绑站不绑页，点进去就是完整的一套站（含演示内容） -->
                <a :href="previewHref(candidate)" target="_blank" rel="noopener noreferrer">在新标签打开这一套</a>
              </p>
              <p v-else class="client-decision__muted">这条链接没带这一套的预览地址：不摆一条打不开的链接。</p>
              <label class="client-decision__pick">
                <input v-model="chosenSiteId" type="radio" name="chosen-site" :value="candidate.siteId" :disabled="formLocked">
                <span>就这套</span>
              </label>
            </UiCard>
          </div>
        </section>

        <!-- 确认与留言：没有报价字段就不编报价，第三张卡只摆真能做的事 -->
        <UiCard as="section" class="client-decision__panel client-decision__panel--answer client-decision__reveal" style="--reveal-index: 8">
          <template #header>
            <div class="client-decision__section-head">
              <span class="client-decision__eyebrow">确认</span>
              <h2>最后一步：选一选，再写一句要改什么</h2>
            </div>
          </template>
          <p class="client-decision__muted client-decision__form-hint">这里不问姓名、电话、邮箱——你手里这条链接本身就是凭证。</p>

          <label class="client-decision__pick client-decision__pick--note">
            <input v-model="chosenSiteId" type="radio" name="chosen-site" :value="0" :disabled="formLocked">
            <span>先不选，只写意见</span>
          </label>

          <p class="client-decision__label">要改什么（可空，一句就够；最多 {{ NOTE_MAX }} 字）</p>
          <!-- 这里刻意不给 maxlength：超长的答复在后端是「整条丢掉」而不是截半句，
               悄悄截断等于替客户改口供；让它看得见自己超了多少字（闸仍在服务端） -->
          <textarea
            ref="noteRef"
            v-model="clientNote"
            class="client-decision__textarea"
            rows="4"
            :disabled="formLocked"
            placeholder="例如：第二套的语气太硬，案例想放到首页第一屏"
          />
          <p v-if="noteTooLong" class="client-decision__error">这句意见超过了 {{ NOTE_MAX }} 字：太长的答复会被整条丢掉，请先删短。</p>

          <!-- 蜜罐：留在源码里给机器人读，访客看不见、Tab 走不到，也永远没有初值 -->
          <div class="client-decision__honeypot" aria-hidden="true">
            <label for="cd-website">网站</label>
            <input id="cd-website" v-model="honeypot" name="website" type="text" tabindex="-1" autocomplete="off">
          </div>

          <p v-if="nothingToSend && !submitted" class="client-decision__muted">
            还没选、也没写意见：这样的答复会被当成误触丢掉，所以按钮是灭的。
          </p>
          <p v-if="submitError" class="client-decision__error">{{ submitError }}</p>

          <!-- 交付后的三件事，只按响应/回执真说过的写 -->
          <div v-if="formLocked" class="client-decision__receipt">
            <h3>{{ receiptTitle }}</h3>
            <p v-if="serverAlreadyDecided" class="client-decision__muted">
              {{ receiptMessage || '这一单已经收到过你的答复，无需重复提交' }}（这次没有再记一遍）。
              要改主意请找平台对接人，这一页没有自助修改的入口。
            </p>
            <p v-else-if="submitted" class="client-decision__muted">
              这一句说的只是「我们不会再替你改」：提交之后回的那句话，对所有情况都长成同一个成功，
              这一页并不能替你确认平台到底收到没有——要确认，请找平台对接人，别把这一句当成平台的确认。
            </p>
            <p v-else class="client-decision__muted">
              依据是这条链接带回来的单子状态：{{ briefStatusLabel }}。答复已经记在单子上了，
              要改主意请找平台对接人，这一页没有自助修改的入口。
            </p>
            <p><b>接下来：</b>等平台把这一套交付给你。交付之前这一套只有拿着这条链接的人能看。</p>
            <p><b>正式地址：</b>要等平台把这一套交付之后才会有，这条链接里没有——
              所以这一页今天既没有正式地址可显示，也不摆一个「查看正式地址」的按钮。
              交付后平台会把能打开的地址发给你。</p>
          </div>
        </UiCard>

        <!-- 收纳：两句随链接回来的法务原话收进折叠区，没随链接回来时照实说没带 -->
        <details class="client-decision__fold client-decision__reveal" style="--reveal-index: 9">
          <summary>说明与备注</summary>
          <div class="client-decision__fold-body">
            <p v-if="view?.demoNotice" class="client-decision__notice">{{ view.demoNotice }}</p>
            <p v-else class="client-decision__muted">这条链接没带演示内容的说明：那句话没随链接回来，这里不替它编一句。</p>
            <p v-if="view?.previewNotice" class="client-decision__notice">{{ view.previewNotice }}</p>
          </div>
        </details>
      </template>
    </main>

    <!-- 底部固定确认条：全页唯一蓝色实心主按钮；玻璃只在这条固定条上 -->
    <div v-if="state === 'ready'" class="client-decision__bar">
      <div class="client-decision__bar-inner">
        <p class="client-decision__bar-hint">选好后点右侧按钮，只交一次。</p>
        <button type="button" class="client-decision__button" :disabled="formLocked" @click="focusNote">留言</button>
        <button
          type="button"
          class="client-decision__button client-decision__button--primary"
          :disabled="!canSubmit"
          :aria-busy="submitting || undefined"
          @click="submit"
        >
          <span v-if="submitting" class="client-decision__spinner" aria-hidden="true"></span>
          {{ submitting ? '正在提交……' : '提交这一次答复' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.client-decision-page {
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Microsoft YaHei', sans-serif);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
  background: var(--ui-page-bg, #f1f4fa);
}

.client-decision {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  width: 100%;
  max-width: 840px;
  margin: 0 auto;
  padding: 28px 20px 124px;
}

.client-decision__head {
  margin-bottom: 20px;
}

.client-decision__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  margin-bottom: 18px;
}

.client-decision__brand-mark {
  display: block;
  flex: 0 0 34px;
  width: 34px;
  height: 34px;
  overflow: hidden;
  border-radius: 10px;
  box-shadow: var(--ui-shadow-control);
}

.client-decision__brand-mark svg {
  display: block;
  width: 100%;
  height: 100%;
}

.client-decision__brand-grad-start {
  stop-color: var(--ui-accent, #0071ec);
}

.client-decision__brand-grad-end {
  stop-color: var(--ui-accent-pressed, #005fc9);
}

.client-decision__brand-line {
  stroke: var(--ui-surface, #ffffff);
}

.client-decision__brand-name {
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.2;
  white-space: nowrap;
}

.client-decision__brand-chip {
  flex: 0 0 auto;
  padding: 3px 9px;
  color: var(--ui-accent-text, #0062ce);
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  line-height: 1.4;
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border-radius: var(--ui-radius-pill, 999px);
  white-space: nowrap;
}

.client-decision__head h1 {
  margin: 0 0 8px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-page-title, 24px);
  font-weight: var(--ui-font-page-title-weight, 700);
  line-height: var(--ui-font-page-title-line, 28px);
  letter-spacing: -0.02em;
}

.client-decision__sub {
  margin: 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: var(--ui-font-caption-line, 1.5);
}

.client-decision__muted {
  margin: 10px 0 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
}

.client-decision__panel {
  margin-bottom: 16px;
}

.client-decision__panel h2 {
  margin: 0 0 8px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  line-height: 1.35;
}

.client-decision__panel p {
  margin: 8px 0 0;
}

.client-decision__section-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.client-decision__eyebrow {
  color: var(--ui-accent-text, #0062ce);
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
}

.client-decision__section-head h2 {
  margin: 0;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  line-height: 1.35;
}

.client-decision__status {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  padding: 10px 12px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-body, 13px);
  line-height: 1.5;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
}

.client-decision__status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  background: var(--ui-accent, #0071ec);
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
}

.client-decision__diff {
  margin: 12px 0 0;
  padding: 10px 12px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  word-break: break-word;
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-left: 3px solid var(--ui-accent, #0071ec);
  border-radius: var(--ui-radius-tile, 14px);
}

.client-decision__diff--weak {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-surface-subtle, #f7f8fb);
  border-left-color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.client-decision__notice {
  margin: 10px 0 0;
  padding: 10px 12px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-left: 3px solid var(--ui-orange-text, #b76300);
  border-radius: var(--ui-radius-tile, 14px);
}

.client-decision__notice--ok {
  border-left-color: var(--ui-green-text, #1f7a36);
}

.client-decision__scope {
  margin-bottom: 16px;
}

.client-decision__scope-head {
  margin: 0 0 12px;
  padding: 0 2px;
}

.client-decision__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  align-items: start;
}

.client-decision__card {
  min-width: 0;
}

.client-decision__card-title {
  margin: 0;
  color: var(--ui-label, #1d1d1f);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
}

.client-decision__line {
  margin: 8px 0 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  word-break: break-word;
}

.client-decision__line b {
  color: var(--ui-label, #1d1d1f);
  font-weight: 600;
}

.client-decision__preview a {
  color: var(--ui-accent-text, #0062ce);
  font-weight: 600;
  text-decoration: none;
  border-bottom: 1px solid var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  transition:
    color var(--ui-dur-fast, 0.16s) ease,
    border-color var(--ui-dur-fast, 0.16s) ease;
}

.client-decision__preview a:hover {
  color: var(--ui-accent, #0071ec);
  border-bottom-color: var(--ui-accent, #0071ec);
}

.client-decision__preview a:focus-visible {
  outline: 3px solid var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
  outline-offset: 2px;
  border-radius: 2px;
}

.client-decision__pick {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 8px 12px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-body, 13px);
  line-height: 1.3;
  background: var(--ui-control-bg, #ffffff);
  border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
  border-radius: var(--ui-radius-field, 9px);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  user-select: none;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    border-color var(--ui-dur-fast, 0.16s) ease;
}

.client-decision__pick:hover {
  background: var(--ui-control-bg-hover, #f7f8fb);
}

.client-decision__pick:focus-within {
  border-color: var(--ui-accent, #0071ec);
  box-shadow: var(--ui-shadow-focus);
}

.client-decision__pick:has(input:checked) {
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border-color: var(--ui-accent, #0071ec);
}

.client-decision__pick:has(input:disabled) {
  opacity: 0.6;
  cursor: not-allowed;
}

.client-decision__pick input[type='radio'] {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--ui-accent, #0071ec);
  cursor: pointer;
}

.client-decision__pick input[type='radio']:disabled {
  cursor: not-allowed;
}

.client-decision__pick--note {
  display: flex;
  width: fit-content;
}

.client-decision__label {
  margin: 14px 0 6px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  line-height: 1.4;
}

.client-decision__textarea {
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-height: 96px;
  padding: 10px 12px;
  color: var(--ui-label, #1d1d1f);
  font-family: inherit;
  font-size: var(--ui-font-body, 13px);
  line-height: 1.6;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
  border-radius: var(--ui-radius-field, 9px);
  resize: vertical;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    border-color var(--ui-dur-fast, 0.16s) ease,
    box-shadow var(--ui-dur-fast, 0.16s) ease;
}

.client-decision__textarea::placeholder {
  color: var(--ui-placeholder, rgba(60, 60, 67, 0.62));
}

.client-decision__textarea:hover {
  border-color: var(--ui-accent, #0071ec);
}

.client-decision__textarea:focus {
  outline: none;
  background: var(--ui-control-bg, #ffffff);
  border-color: var(--ui-accent, #0071ec);
  box-shadow: var(--ui-shadow-focus);
}

.client-decision__textarea:disabled {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
  cursor: not-allowed;
}

.client-decision__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-sizing: border-box;
  min-height: var(--ui-control-height-lg, 36px);
  padding: 0 16px;
  color: var(--ui-label, #1d1d1f);
  font-family: inherit;
  font-size: var(--ui-font-body, 13px);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg, #ffffff);
  border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
  border-radius: var(--ui-radius-btn, 7px);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    border-color var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1)),
    opacity var(--ui-dur-fast, 0.16s) ease;
}

.client-decision__button:hover:not([disabled]) {
  background: var(--ui-control-bg-hover, #f7f8fb);
}

.client-decision__button:active:not([disabled]) {
  transform: scale(0.97);
}

.client-decision__button:focus-visible {
  outline: 3px solid var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
  outline-offset: 2px;
}

.client-decision__button--primary {
  color: #ffffff;
  background: var(--ui-accent-fill, #0071ec);
  border-color: var(--ui-accent-fill, #0071ec);
  box-shadow: var(--ui-shadow-control);
}

.client-decision__button--primary:hover:not([disabled]) {
  background: var(--ui-accent-hover, #0068dc);
  border-color: var(--ui-accent-hover, #0068dc);
}

.client-decision__button--primary:active:not([disabled]) {
  background: var(--ui-accent-pressed, #005fc9);
  border-color: var(--ui-accent-pressed, #005fc9);
}

.client-decision__button[disabled] {
  opacity: 0.55;
  box-shadow: none;
  cursor: not-allowed;
}

.client-decision__spinner {
  flex: none;
  width: 12px;
  height: 12px;
  border: 1.6px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: client-decision-spin 0.7s linear infinite;
}

@keyframes client-decision-spin {
  to {
    transform: rotate(360deg);
  }
}

.client-decision__error {
  margin: 10px 0 0;
  color: var(--ui-danger-text, #d70015);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
}

.client-decision__quote {
  margin: 10px 0 0;
  padding: 10px 12px;
  color: var(--ui-label, #1d1d1f);
  font-family: 'SFMono-Regular', Consolas, monospace;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  word-break: break-word;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-left: 3px solid var(--ui-danger-text, #d70015);
  border-radius: var(--ui-radius-tile, 14px);
}

.client-decision__receipt {
  margin-top: 16px;
  padding: 12px 14px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
}

.client-decision__receipt h3 {
  margin: 0 0 8px;
  color: var(--ui-label, #1d1d1f);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

.client-decision__receipt p {
  margin: 6px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
}

.client-decision__receipt b {
  color: var(--ui-label, #1d1d1f);
  font-weight: 600;
}

.client-decision__receipt .client-decision__muted {
  margin: 0 0 6px;
}

.client-decision__fold {
  margin: 16px 0 0;
  padding: 0 16px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-card, 16px);
  box-shadow: var(--ui-shadow-card);
}

.client-decision__fold summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 0;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  line-height: 1.4;
  cursor: pointer;
  list-style: none;
}

.client-decision__fold summary::-webkit-details-marker {
  display: none;
}

.client-decision__fold summary::after {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  margin-left: 12px;
  border-right: 1.6px solid var(--ui-label-3, rgba(60, 60, 67, 0.5));
  border-bottom: 1.6px solid var(--ui-label-3, rgba(60, 60, 67, 0.5));
  transform: rotate(45deg);
  transition: transform var(--ui-dur-fast, 0.16s) ease;
}

.client-decision__fold[open] summary::after {
  transform: rotate(-135deg);
}

.client-decision__fold summary:focus-visible {
  outline: 3px solid var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
  outline-offset: 2px;
  border-radius: var(--ui-radius-sm, 6px);
}

.client-decision__fold-body {
  padding: 0 0 14px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.client-decision__fold-body p {
  margin: 10px 0 0;
}

.client-decision__bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  box-sizing: border-box;
  padding: 10px 20px calc(10px + env(safe-area-inset-bottom, 0px));
  background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  box-shadow: var(--ui-shadow-popover);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
}

.client-decision__bar-inner {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  max-width: 840px;
  margin: 0 auto;
}

.client-decision__bar-hint {
  flex: 1;
  min-width: 0;
  margin: 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.4;
}

/* 蜜罐留在源码里，但访客看不到、也 Tab 不到（同门户留资那一块的口径） */
.client-decision__honeypot {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

.client-decision__reveal {
  animation: client-decision-fade-in var(--ui-dur-sheet, 0.36s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
  animation-delay: calc(var(--reveal-index, 0) * 55ms);
}

@keyframes client-decision-fade-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 560px) {
  .client-decision {
    padding: 20px 14px 118px;
  }

  .client-decision__brand-chip {
    display: none;
  }

  .client-decision__bar {
    padding-right: 14px;
    padding-left: 14px;
  }

  .client-decision__bar-hint {
    display: none;
  }

  .client-decision__bar-inner {
    justify-content: stretch;
  }

  .client-decision__bar-inner .client-decision__button {
    flex: 1;
  }

  .client-decision__bar-inner .client-decision__button--primary {
    flex: 1.6;
  }
}

@media (prefers-reduced-motion: reduce) {
  .client-decision__reveal {
    animation: none;
  }

  .client-decision__button,
  .client-decision__pick,
  .client-decision__textarea,
  .client-decision__preview a,
  .client-decision__fold summary::after {
    transition: none;
  }

  .client-decision__button:active:not([disabled]),
  .client-decision__button--primary:active:not([disabled]) {
    transform: none;
  }

  .client-decision__spinner {
    animation: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .client-decision__bar {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
