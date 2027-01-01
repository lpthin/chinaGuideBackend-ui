<template>
  <div class="spec-page">
    <!-- 标题只认路由 meta.title 那一份：菜单与页面同字，不靠这一页自己抄（Spec-M UIB-3）；
         「这份文档是什么」的口径已搬进引导机器人（SPEC-UI-11 R-9） -->
    <PageTitle>
      <template #extra>
        <div v-if="headerActionsVisible" class="spec-page__head-actions">
          <a-button @click="copyAll">复制全文</a-button>
          <UiPopover v-model:open="exportOpen" placement="bottom-end" :width="236" aria-label="导出选项">
            <template #trigger>
              <button type="button" class="spec-page__glass-trigger" :aria-expanded="exportOpen">
                导出
                <span class="spec-page__glass-caret" aria-hidden="true">▾</span>
              </button>
            </template>
            <div class="spec-export-menu" role="menu">
              <button type="button" role="menuitem" class="spec-export-menu__item" @click="exportAs('md')">
                导出为 Markdown（.md）
              </button>
              <button type="button" role="menuitem" class="spec-export-menu__item" @click="exportAs('txt')">
                导出为纯文本（.txt）
              </button>
              <p class="spec-export-menu__note">导出当前输入框里的这一份（含还没保存的改动），不经过后端。</p>
            </div>
          </UiPopover>
        </div>
      </template>
    </PageTitle>

    <!-- 没单号 / 没权限 / 读失败：三态都只摆一句真话，不演正文 -->
    <UiCard v-if="briefId === null" class="spec-page__card" padding="lg">
      <p class="spec-page__muted">
        没有需求单编号：说明书是按需求单开的，没有单号就没有可读写的对象，所以这一页一颗按钮都不给。
      </p>
    </UiCard>

    <UiCard v-else-if="denied" class="spec-page__card" padding="lg">
      <a-alert type="warning" show-icon>
        <template #message>{{ denied }}</template>
      </a-alert>
    </UiCard>

    <UiCard v-else-if="loadError" class="spec-page__card" padding="lg">
      <a-alert type="error" show-icon>
        <template #message>说明书没读到（后端原话：{{ loadError }}）：读不到就当没读过，下面不演任何内容。</template>
      </a-alert>
    </UiCard>

    <template v-else>
      <a-spin :spinning="loading">
        <div class="spec-page__layout">
          <!-- 左侧目录：章节顺序与标题全部来自后端回包，不另抄段清单 -->
          <aside v-if="sections.length" class="spec-page__toc" aria-label="章节目录">
            <p class="spec-page__toc-title">目录</p>
            <ul class="spec-page__toc-list">
              <li v-for="section in sections" :key="section.key">
                <a
                  class="spec-page__toc-link"
                  :class="{ 'is-active': activeKey === section.key }"
                  :href="`#spec-section-${section.key}`"
                  @click.prevent="jumpToSection(section.key)"
                >{{ section.title }}</a>
              </li>
            </ul>
          </aside>

          <div class="spec-page__doc">
            <!-- 状态与门禁卡：状态标签 + 运行中/失败/空/阻塞 + 动作 -->
            <UiCard class="spec-page__status" padding="md">
              <template #header>
                <div class="spec-page__status-head">
                  <div class="spec-page__status-main">
                    <h3 class="spec-page__status-title">这一份说明书</h3>
                    <a-tag :color="statusColor">{{ doc?.statusLabel || '读不出来' }}</a-tag>
                    <a-tag v-if="draftRunning" color="processing">出初稿中</a-tag>
                  </div>
                  <button type="button" class="spec-page__glass-trigger" @click="paramSheetOpen = true">
                    生成参数与版本
                  </button>
                </div>
              </template>

              <p class="spec-page__meta-line">
                <span>已确认版本：{{ doc?.exists ? `第 ${doc?.specVersion} 版` : '还没有确认过版本' }}</span>
                <span>签字人：{{ doc?.confirmedBy || '没人签过' }}</span>
                <span>签字时间：{{ formatDateTime(doc?.confirmedAt) || '—' }}</span>
              </p>

              <!-- 异步那一发的进度（M-P33 拍板 ⑨）：读数只有 GET /spec 这一个出口，这里不另列第二套字段 -->
              <a-alert v-if="draftRunning" type="info" show-icon class="spec-page__notice">
            <template #message>
              <div>这一发正在异步线程里跑，{{ waitedText }}；每 {{ DRAFT_POLL_MS / 1000 }} 秒读一次进度。</div>
              <div v-if="doc?.draftLatencyNote" class="spec-page__muted">{{ doc.draftLatencyNote }}</div>
              <div>
                跑成之前七段保持原样，跑成之后整份替换——所以现在正在输入但没保存的字会被盖掉，
                要留的字请先存那一段。
              </div>
            </template>
          </a-alert>

          <a-alert v-else-if="doc?.draftStatus === 'FAILED'" type="warning" show-icon class="spec-page__notice">
            <template #message>
              <div>上一次那一发「AI 出初稿」没跑成，原来那一版七段一个字都没被改动。后端原话：</div>
              <p class="spec-page__draft-reason">{{ doc.draftErrorMessage || '后端没给原因' }}</p>
            </template>
          </a-alert>

          <a-alert v-if="doc && !doc.exists" type="info" show-icon class="spec-page__notice">
            <template #message>
              这一单还没有说明书。可以先点「AI 出初稿」，也可以七段直接自己写——
              两段路都要人逐段看过再确认。
            </template>
          </a-alert>

          <a-alert v-if="blockers.length" type="warning" show-icon class="spec-page__notice">
            <template #message>
              <div>现在还不能确认、也不能拿去生成：</div>
              <ul class="spec-page__blockers">
                <li v-for="line in blockers" :key="line">{{ line }}</li>
              </ul>
            </template>
          </a-alert>

          <ul v-if="notices.length" class="spec-page__notices">
            <li v-for="line in notices" :key="line">{{ line }}</li>
          </ul>

          <div class="spec-page__actions">
            <a-button @click="load">重新读取</a-button>
            <a-button @click="diffOpen = true">版本对比</a-button>
            <a-tooltip :title="draftTip">
              <a-button :disabled="!canWrite || busy || draftRunning" :loading="drafting" @click="askDraft">
                AI 出初稿
              </a-button>
            </a-tooltip>
            <a-button
              type="primary"
              :disabled="!canWrite || !doc || blockers.length > 0 || busy || draftRunning"
              :loading="confirming"
              @click="askConfirm"
            >
              确认这一版
            </a-button>
          </div>
          <p v-if="!canWrite" class="spec-page__muted">
            这个账号没有 site_spec:edit：这一页只给看，三个动作一个都不摆出去按。
          </p>
            </UiCard>

            <!-- 七段编辑区从头部那张卡里搬出来：以前是「一张卡套七张卡」，现场量到 755 字 / 2218px 高的一整块
                 （§10.15 体检表那一行）。同一句「不替你截断」的说明也只说一遍，不再每段抄一次摆七遍。 -->
            <template v-if="sectionsVisible && sections.length">
              <p class="spec-page__muted spec-page__sections-note">
                每一段存进去多少字，模型将来读到的就是多少字：系统不替你截断，超上限只会在确认与生成时拦下并点名那一段。
              </p>
              <div v-for="section in sections" :id="`spec-section-${section.key}`" :key="section.key" class="spec-page__section">
                <UiCard padding="md">
                  <template #header>
                    <div class="spec-page__section-head">
                      <span class="spec-page__section-title">{{ section.title }}</span>
                      <a-tag v-if="section.blank" color="orange">空的</a-tag>
                      <a-tag v-else-if="section.overLimit" color="red">超上限</a-tag>
                      <a-tag v-if="isDirty(section.key)" color="blue">未保存</a-tag>
                    </div>
                  </template>

                  <a-textarea
                    v-model:value="drafts[section.key]"
                    :rows="6"
                    :placeholder="placeholderFor(section)"
                  />
                  <div class="spec-page__section-foot">
                    <span :class="{ 'spec-page__over': section.overLimit }">
                      {{ (drafts[section.key] || '').length }} / {{ doc?.maxSectionChars }} 字
                    </span>
                    <a-button
                      size="small"
                      type="primary"
                      :disabled="!canWrite || !isDirty(section.key) || savingKey !== ''"
                      :loading="savingKey === section.key"
                      @click="save(section.key)"
                    >
                      保存本段
                    </a-button>
                  </div>
                </UiCard>
              </div>
            </template>
          </div>
        </div>
      </a-spin>
    </template>

    <UiSheet v-model:open="paramSheetOpen" title="生成参数与版本" :show-footer="false" :width="440">
      <dl class="spec-param-list">
        <div><dt>AI 初稿出处</dt><dd>{{ draftSource || '这一份没有用过 AI 初稿' }}</dd></div>
        <div><dt>初稿时间</dt><dd>{{ formatDateTime(doc?.aiDraftAt) || '—' }}</dd></div>
        <div><dt>出初稿这一发</dt><dd>{{ doc?.draftStatusLabel || '读不出来' }}</dd></div>
        <div><dt>上限</dt><dd>每段最多 {{ doc?.maxSectionChars ?? '—' }} 字</dd></div>
      </dl>
    </UiSheet>

    <a-drawer v-model:open="diffOpen" title="说明书版本对比" placement="right" :width="960">
      <p class="spec-page__muted">
        存档只在人点「确认」那一刻落：草稿的中间态不存，所以这里能看到的每一版都是签过字的。
        右边那一栏默认是主表当前全文，含还没签字的改动。
      </p>
      <SpecVersionDiff v-if="diffOpen && briefId !== null" :brief-id="briefId" />
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Modal from 'ant-design-vue/es/modal'
import message from 'ant-design-vue/es/message'
import { siteSpecApi, type SpecDocumentView, type SpecSection } from '../../api/siteSpec'
import SpecVersionDiff from './SpecVersionDiff.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiPopover, UiSheet } from '../../components/ui'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 建站说明书编辑页（Spec-M D1/D7 的 P0 第一版）。
 *
 * 五条刻意：
 * 1. 段名、顺序、上限全部来自后端回包：这一页不认识「七段」这件事本身，抄一份清单就会有两份真相；
 * 2. 进页面只发那一条 GET。出初稿（真花钱 + 整份覆盖）与确认（让它成为生成输入）都只在人明确点按钮时发；
 *    点下去之后这一页会按 5 秒一次<em>只读</em>那条 GET 追进度（M-P33 拍板 ⑨：写口只管受理，
 *    进度出口与文档读数同一支，不另开第二张嘴）；
 * 3. 「确认」按不动的理由永远摆在页面上（blockers 那一列），不让人猜为什么点了没反应；
 * 4. 字数只报数不裁剪：超限照样能存，红着提示，拦住的是确认与生成；
 * 5. 每次写回来的 doc 都要重新对齐本地草稿，否则「已确认」被落回草稿时，界面还拿着旧签字那一份在编辑。
 */

const route = useRoute()
const auth = useAuthStore()

const doc = ref<SpecDocumentView | null>(null)
const loading = ref(false)
const drafting = ref(false)
const confirming = ref(false)
const savingKey = ref('')
const loadError = ref('')
const denied = ref('')
const drafts = reactive<Record<string, string>>({})
/** 版本对比那一屏每次点开都重新挂载：它读的是历史表，与七段草稿是不是脏了没关系，不该长期驻留 */
const diffOpen = ref(false)
const exportOpen = ref(false)
const paramSheetOpen = ref(false)
const activeKey = ref('')
const headerActionsVisible = computed(() => briefId.value !== null && !denied.value && !loadError.value && doc.value !== null)

/** 章节跳转：只滚动到对应卡片，不改变页面路由 */
function jumpToSection(key: string) {
  activeKey.value = key
  const target = document.getElementById(`spec-section-${key}`)
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

/** 复制全文：按当前输入框里的版本拼，未保存的改动也算在内 */
async function copyAll() {
  const text = sections.value
    .map(section => `${section.title}\n\n${drafts[section.key] ?? section.content ?? ''}`)
    .join('\n\n')
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    }
    message.success('已复制全文')
  } catch {
    message.error('复制失败：浏览器没有给剪贴板权限')
  }
}

/** 导出当前输入框里的版本，不经过后端 */
function exportAs(kind: 'md' | 'txt') {
  const lines = sections.value.map(section => {
    const body = drafts[section.key] ?? section.content ?? ''
    return kind === 'md' ? `## ${section.title}\n\n${body}` : `${section.title}\n\n${body}`
  })
  const blob = new Blob([lines.join('\n\n')], { type: kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `建站说明书-${briefId.value ?? ''}.${kind}`
  link.click()
  URL.revokeObjectURL(url)
  exportOpen.value = false
}

/** 需求单号：路由参数（详情页跳过来带的就是它），地址里可独立打开，也兼容按 query 传 */
const briefId = computed<number | null>(() => {
  const raw = route.params.brief ?? route.params.id ?? route.query.brief
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
})

const canWrite = computed(() => auth.hasPermission('site_spec:edit'))
const sections = computed<SpecSection[]>(() => doc.value?.sections ?? [])
/**
 * 七段编辑区什么时候摆出来，和头部那三态（没单号 / 没权限 / 读失败）是同一件事的两面：
 * 判断只写这一处，模板里不重复念第二遍——搬出卡外之后靠它守住「读失败就不演输入框」那条口径。
 */
const sectionsVisible = computed(() => briefId.value !== null && !denied.value && !loadError.value)
const blockers = computed<string[]>(() => doc.value?.blockers ?? [])
const notices = computed<string[]>(() => doc.value?.notices ?? [])
const busy = computed(() => loading.value || drafting.value || confirming.value || savingKey.value !== '')
/**
 * 这一发正在异步线程里跑（M-P33 拍板 ⑨）。
 *
 * <p>认的是后端那一格 {@code draftStatus}，不是本地的 {@code drafting}：后者跟着请求线程，
 * 请求早就回来了。按钮 disable 只是好看——真正的闸是后端幂等闸，两个标签页各绕过一个按钮也没用。</p>
 */
const draftRunning = computed(() => doc.value?.draftStatus === 'RUNNING')
const draftSource = computed(() => {
  if (!doc.value?.aiDraftModel && !doc.value?.aiDraftProvider) {
    return ''
  }
  return `${doc.value?.aiDraftProvider || '未知提供方'} / ${doc.value?.aiDraftModel || '未知模型'}`
})
const statusColor = computed(() => {
  if (doc.value?.status === 'CONFIRMED') return 'green'
  if (doc.value?.status === 'AI_DRAFTED') return 'gold'
  return 'default'
})
const hasAnyContent = computed(() => sections.value.some(section => !section.blank))
const draftTip = computed(() =>
  hasAnyContent.value
    ? '七段里已经有内容：初稿是整份覆盖的，点下去会先问你一次要不要覆盖'
    : '按这张需求单的前采内容出七段初稿（会调用模型、消耗配额）'
)

/**
 * 「已经等了多久」那句：秒数取后端现算的那一格（{@code draftWaitMs}），界面不自己拿本地时钟减。
 *
 * <p>为什么不自己算：{@code draft_started_at} 是后端那一台的 LocalDateTime，浏览器时区与它不同源，
 * 自己减会造出一个「等了三小时」的假读数。代价是这一格每轮询一次才更新一次，
 * 所以下面写的是「到上一次读数为止」，不写成秒针在走的计时器。</p>
 */
const waitedText = computed(() => {
  const ms = doc.value?.draftWaitMs
  if (ms == null) {
    return '还没读到现在等了多久'
  }
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) {
    return `到上一次读数为止约 ${seconds} 秒`
  }
  return `到上一次读数为止约 ${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
})

function placeholderFor(section: SpecSection) {
  return section.blank ? `这一段还没有内容：确认时会被点名（第 ${section.order} 段）` : ''
}

/**
 * 「改过没改过」只比一样东西：输入框里的字与后端那一份原文。
 * 以前这里记的是一个「失焦时才打上」的名单，于是打字快、直接点保存的人按下去什么都不发（10-16 走查现场）。
 */
function isDirty(key: string) {
  const original = sections.value.find(section => section.key === key)?.content ?? ''
  return (drafts[key] ?? '') !== original
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN', { hour12: false })
}

/** 后端回包 → 本地草稿：一个字都不加工，也不在这里比「人改过没改过」以外的任何事 */
function sync(next: SpecDocumentView) {
  doc.value = next
  for (const section of next.sections) {
    drafts[section.key] = section.content ?? ''
  }
  followDraftProgress(next)
}

/**
 * 进度轮询：这一发改成异步受理之后，「跑成没跑成」只剩 {@code GET /spec} 这一个读数出口（M-P16 #248 立的规矩），
 * 所以这里不去另开一支口，只把这一口按 5 秒一次读。
 *
 * <p>5 秒不是随手取的：一趟初稿实测最长 216 秒（正档 §10.44 ①），跑成的那一刻最坏晚 5 秒才被看见，
 * 而每一眼只是一条不调模型的 GET。再密（1 秒）就把一条只读链打成小压力，再疏（30 秒）人又开始怀疑卡死。</p>
 *
 * <p>关键的一条：<b>轮询不许走 {@link sync}</b>。sync 会把七段逐段回写进输入框，
 * 人在那一发跑的时候正在打字，两次轮询之间敲进去的字会被上一份服务端原文盖掉。
 * 所以 RUNNING 期间只并 {@code doc}（进度那几格跟着新读数走，textarea 绑的是本地 drafts，不动），
 * 进终态那一刻才逐段对齐——那时候七段真的是那一发的结果。</p>
 */
const DRAFT_POLL_MS = 5000
let draftPollTimer: ReturnType<typeof setInterval> | null = null

function followDraftProgress(next: SpecDocumentView) {
  if (next.draftStatus === 'RUNNING') {
    if (!draftPollTimer) {
      draftPollTimer = setInterval(pollDraftProgress, DRAFT_POLL_MS)
    }
    return
  }
  if (draftPollTimer) {
    clearInterval(draftPollTimer)
    draftPollTimer = null
  }
}

async function pollDraftProgress() {
  if (briefId.value === null) {
    if (draftPollTimer) {
      clearInterval(draftPollTimer)
      draftPollTimer = null
    }
    return
  }
  try {
    const next = await siteSpecApi.read(briefId.value)
    if (next.draftStatus === 'RUNNING') {
      doc.value = next
      return
    }
    // 进终态：七段真的是那一发的结果了，这一刻才逐段对齐（sync 里顺带把表停掉）
    sync(next)
    if (next.draftStatus === 'SUCCEEDED') {
      message.success('初稿跑成了：七段已经是模型出的那一版，逐段看过再确认（AI 那一版不是签字版）', 8)
    } else {
      // 后端那句人话一个字都不改写：跑坏的原因（模型没答 / 门禁整单拒 / 进程重启被回收）下一步完全不同
      message.error(`初稿这一发没跑成（后端原话：${next.draftErrorMessage || '后端没给原因'}）：`
        + '原来那一版七段一个字都没被改动', 10)
    }
  } catch (error: any) {
    // 读进度本身失败：不停表，下一轮再读；只是把这一轮的失败原话报出来（一条只读 GET 失败不等于那一发死了）
    message.warning(`进度这一眼没读到（后端原话：${error?.message || '未知原因'}），下一轮再读`, 6)
  }
}

onUnmounted(() => {
  if (draftPollTimer) {
    clearInterval(draftPollTimer)
    draftPollTimer = null
  }
})

async function load() {
  if (briefId.value === null) {
    return
  }
  if (!auth.hasPermission('site_spec:edit')) {
    doc.value = null
    denied.value = '这个账号没有 site_spec:edit：说明书连读都不给读，这里不演任何内容，'
      + '既不是「读失败」也不是「这份说明书是空的」。'
    loadError.value = ''
    return
  }
  denied.value = ''
  loading.value = true
  loadError.value = ''
  try {
    sync(await siteSpecApi.read(briefId.value))
  } catch (error: any) {
    doc.value = null
    loadError.value = error?.message || '未知原因'
  } finally {
    loading.value = false
  }
}

async function save(key: string) {
  if (briefId.value === null) {
    return
  }
  savingKey.value = key
  try {
    sync(await siteSpecApi.saveSection(briefId.value, key, drafts[key] ?? ''))
    message.success('这一段已经逐字存下')
  } catch (error: any) {
    message.error(`没存进去（后端原话：${error?.message || '未知原因'}）：这一段的内容还留在输入框里`)
  } finally {
    savingKey.value = ''
  }
}

/** 覆盖人写过的字必须先问一次：初稿是整份覆盖的，这一发的代价是钱 + 别人的编辑 */
function askDraft() {
  if (briefId.value === null) {
    return
  }
  if (!hasAnyContent.value) {
    void runDraft(false)
    return
  }
  Modal.confirm({
    title: 'AI 出初稿会覆盖七段现有的内容',
    content: '这一发会调用模型、消耗这个客户的配额，而且七段是整份替换的：'
      + '超级管理员改过的字会被初稿盖掉，确认状态也会落回草稿。确定要覆盖就点「覆盖并重出」。',
    okText: '覆盖并重出',
    cancelText: '先不覆盖',
    onOk: () => runDraft(true)
  })
}

async function runDraft(overwrite: boolean) {
  if (briefId.value === null) {
    return
  }
  drafting.value = true
  try {
    // 这一发只「受理」：回包里 draftStatus 就是 RUNNING，七段还是原来那一版，进度由表轮询读
    const accepted = await siteSpecApi.draft(briefId.value, overwrite)
    sync(accepted)
    message.success('已受理：这一发在异步线程里跑，跑成之前七段保持原样（本次请求没有等模型，也没有多花一分钱）', 8)
  } catch (error: any) {
    // 后端被拦下的那几种（开关没开 / 已经有一发在跑 / 会覆盖但没带 overwrite / 没有模板 / 余额不够 / 队列满）
    // 都带着中文原话，这里一个字都不改写：这几种含义对应的下一步完全不同，归纳成「生成失败」就没人知道该做什么
    message.error(`这一发出初稿没有被受理（后端原话：${error?.message || '未知原因'}）：一个模型都没调，也没扣费`, 8)
    await load()
  } finally {
    drafting.value = false
  }
}

function askConfirm() {
  if (briefId.value === null) {
    return
  }
  Modal.confirm({
    title: `确认第 ${(doc.value?.specVersion ?? 0) + 1} 版说明书`,
    content: '确认之后，下一轮出方案读的就是这一版七段全文（不截断）。'
      + '之后再改任何一段，确认状态都会落回草稿、要重新签一次。',
    okText: '确认并放行生成',
    cancelText: '再看看',
    onOk: () => runConfirm()
  })
}

async function runConfirm() {
  if (briefId.value === null) {
    return
  }
  confirming.value = true
  try {
    sync(await siteSpecApi.confirm(briefId.value))
    message.success('已确认：下一轮生成以这一版为准')
  } catch (error: any) {
    message.error(`没签下来（后端原话：${error?.message || '未知原因'}）`, 8)
    await load()
  } finally {
    confirming.value = false
  }
}

watch(briefId, () => {
  void load()
})

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.spec-document.intro']
  robot.announce(
    { key: 'page.spec-document.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void load()
})
</script>

<style scoped>
.spec-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.spec-page__head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.spec-page__glass-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  background: var(--ui-glass-popover-bg);
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  box-shadow: var(--ui-shadow-control);
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  cursor: pointer;
}

.spec-page__glass-trigger:hover {
  background: var(--ui-control-bg-hover);
}

.spec-page__glass-caret {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.spec-export-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.spec-export-menu__item {
  padding: 8px 10px;
  border: 0;
  border-radius: var(--ui-radius-sm);
  background: transparent;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  text-align: left;
  cursor: pointer;
}

.spec-export-menu__item:hover {
  background: var(--ui-fill-hover);
}

.spec-export-menu__note {
  margin: 6px 10px 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.spec-page__layout {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.spec-page__toc {
  position: sticky;
  top: 16px;
  padding: 12px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-card);
}

.spec-page__toc-title {
  margin: 0 0 8px;
  padding: 0 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.03em;
}

.spec-page__toc-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.spec-page__toc-link {
  display: block;
  padding: 7px 8px;
  border-radius: var(--ui-radius-sm);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.4;
  text-decoration: none;
}

.spec-page__toc-link:hover {
  background: var(--ui-fill-hover);
  color: var(--ui-label);
}

.spec-page__toc-link.is-active {
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
  font-weight: 600;
}

.spec-page__doc {
  min-width: 0;
  max-width: 820px;
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.spec-page__status-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.spec-page__status-main {
  display: flex;
  align-items: center;
  gap: 8px;
}

.spec-page__status-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
}

.spec-page__meta-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.spec-page__muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.spec-page__notice {
  margin-top: 12px;
}
/* 后端那句失败原话是一整段人话（106 字起），不许被省略号截半（M-P27 那条同型缺陷）：整段折行摆出来 */
.spec-page__draft-reason {
  margin: 6px 0;
  white-space: pre-wrap;
  word-break: break-word;
}
.spec-page__blockers,
.spec-page__notices {
  margin: 6px 0 0;
  padding-left: 18px;
}
.spec-page__notices {
  margin-top: 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}
.spec-page__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.spec-page__section {
  margin-top: 0;
  scroll-margin-top: 16px;
}
.spec-page__section-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.spec-page__sections-note {
  margin: 0;
}
.spec-page__section-title {
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
}
.spec-page__section-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}
.spec-page__over {
  color: var(--ui-danger-text);
  font-weight: 600;
}

.spec-param-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spec-param-list div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-body);
}

.spec-param-list dt {
  color: var(--ui-label-3);
}

.spec-param-list dd {
  margin: 0;
  color: var(--ui-label);
  text-align: right;
}

@media (max-width: 1024px) {
  .spec-page__layout {
    grid-template-columns: 1fr;
  }
  .spec-page__toc {
    position: static;
  }
}
</style>
