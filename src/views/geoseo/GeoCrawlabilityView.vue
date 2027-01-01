<template>
  <div class="geo-crawlability-page">
    <!-- 「六项实测」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle :embedded="props.embedded">
      <template #extra>
        <div class="header-tools">
          <button
            type="button"
            class="glass-control"
            :class="{ 'is-spinning': loading }"
            :disabled="loading"
            aria-label="刷新"
            title="刷新"
            @click="loadAll"
          >
            <ReloadOutlined />
            <span>刷新</span>
          </button>
          <a-tooltip :title="BACKFILL_HINT">
            <a-button
              :disabled="!canRun || needsTenant || running || backfilling || !snapshot?.siteId"
              :loading="backfilling"
              @click="backfillSchema"
            >
              补齐结构化数据
            </a-button>
          </a-tooltip>
          <a-tooltip :title="RUN_HINT">
            <a-button type="primary" :disabled="!canRun || needsTenant" :loading="running" @click="runOnce">跑一次</a-button>
          </a-tooltip>
          <button type="button" class="glass-control" @click="basisSheetOpen = true">
            <InfoCircleOutlined />
            <span>口径说明</span>
          </button>
        </div>
      </template>
    </PageTitle>

    <!--
      超管没选定租户时这一页读不出六行（后端 `TENANT_REQUIRED`）。这一态单列在错误态之前：
      它的出路是「去右上角选定租户」，不是「稍后重试」——把前置条件画成读取失败就是替客户指错路。
    -->
    <state-block v-if="needsTenant" state="empty" :title="NO_TENANT_TITLE" :next="NO_TENANT_NEXT" />

    <a-spin v-else :spinning="loading">
      <div class="crawl-content">
        <state-block v-if="loadError" state="error" :detail="loadError" />

        <template v-else>
          <div v-if="(snapshot && !snapshot.neverRun) || !canRun" class="crawl-lead">
            <div v-if="snapshot && !snapshot.neverRun" class="audit-headline">{{ headline(snapshot) }}</div>
            <div v-if="!canRun" class="audit-permission-note">
              「跑一次」体检挂平台侧权限（seo:audit:run）；首包正文快照的缺失可由有页面管理权限
              （portal:page:manage）的账号自行补齐或重建。
            </div>
          </div>

          <UiCard v-if="snapshot?.neverRun" class="audit-never-run" padding="md">
            <state-block state="empty" :title="NEVER_RUN_TITLE" :next="NEVER_RUN_NEXT" />
          </UiCard>

          <!-- 四档计数工具条：玻璃只在这条筛选条与页头控件上，下面的内容卡仍是纯白不透明 -->
          <div v-if="countChips.length" class="audit-counts">
            <div class="audit-counts__chips">
              <button
                type="button"
                class="filter-chip"
                :class="{ 'is-active': verdictFilter === null }"
                data-filter="ALL"
                @click="verdictFilter = null"
              >
                全部 {{ rows.length }} 项
              </button>
              <button
                v-for="chip in countChips"
                :key="chip.key"
                type="button"
                class="filter-chip"
                :class="{ 'is-active': verdictFilter === chip.key }"
                :data-filter="chip.key"
                @click="toggleVerdictFilter(chip.key)"
              >
                {{ chip.text }}
              </button>
            </div>
            <span v-if="verdictFilter" class="audit-counts__hint">
              当前只看「{{ activeVerdictText }}」，点同一项或「全部」取消筛选
            </span>
          </div>

          <!-- 首包正文覆盖率（FR-08）：独立纯白卡片，与六项并列；缺失清单 ≤50 条，每行都能自己补/重建 -->
          <UiCard v-if="coverage" class="audit-coverage" padding="none">
            <template #header>
              <div class="card-head">
                <div class="card-head__names">
                  <h3 class="card-title"><span class="audit-row__label">首包正文覆盖率</span></h3>
                </div>
                <a-tooltip :title="REBUILD_HINT">
                  <a-button
                    size="small"
                    :disabled="!canFixSnapshot || rebuilding || !coverage.snapshotEnabled"
                    :loading="rebuilding"
                    @click="rebuildSnapshots"
                  >
                    重建本站快照
                  </a-button>
                </a-tooltip>
              </div>
            </template>

            <div class="audit-coverage__stats">
              <template v-if="coverage.snapshotEnabled">
                <span class="coverage-stat">已发布页面 {{ coverage.publishedPages }} 页 × 语言 {{ coverage.locales.length }} 档</span>
                <span class="coverage-stat">ok {{ coverage.ok }} / 已过期 {{ coverage.stale }} / 失败 {{ coverage.error }}</span>
                <span class="audit-coverage__ratio">
                  覆盖率 {{ coverage.coverage == null ? PH_DASH : `${coverage.coverage}%` }}
                </span>
              </template>
              <template v-else>
                <span class="coverage-disabled">
                  快照总开关没开，或这一站不在平台灰度名单里（app.portal.snapshot.enabled / site-ids）：
                  未启用时这里不列缺失项，避免把只能平台改的配置问题摆成客户的问题
                </span>
              </template>
            </div>

            <template v-if="coverage.snapshotEnabled">
              <div v-if="coverage.missing.length" class="audit-coverage__fixbar">
                <template v-if="canFixSnapshot">
                  <span data-action="select-all-missing">
                    <a-checkbox
                      :checked="allMissingSelected"
                      :indeterminate="someMissingSelected"
                      :disabled="healing || rebuilding || !!rebuildingEntryKey"
                      @change="(e: any) => toggleSelectAllMissing(!!e.target.checked)"
                    >
                      全选（{{ coverage.missing.length }} 条）
                    </a-checkbox>
                  </span>
                  <a-button
                    size="small"
                    :loading="healing"
                    :disabled="!selectedMissingEntries.length || healing || rebuilding || !!rebuildingEntryKey"
                    data-action="fix-selected-missing"
                    @click="fixSelectedMissing"
                  >
                    {{ fixMissingButtonText }}
                  </a-button>
                  <span v-if="healing" class="audit-coverage__current" data-testid="crawl-fix-current">
                    {{ latestFixLog || '正在提交重建任务…' }}
                  </span>
                  <span v-else-if="!selectedMissingEntries.length" class="audit-coverage__missing-hint">
                    勾选要修复的问题，或直接勾全选后再点一键修复
                  </span>
                </template>
                <span v-else class="audit-coverage__missing-hint">
                  补齐快照需要页面管理权限（portal:page:manage）
                </span>
                <span class="audit-coverage__missing-hint">
                  只重新渲染已发布页面生成首包正文快照，幂等、不调模型、不花配额
                </span>
              </div>

              <div v-if="healing || fixLogs.length" class="audit-coverage__log" data-testid="crawl-fix-log">
                <div class="audit-coverage__log-head">
                  <span class="audit-coverage__log-title">修复步骤日志</span>
                  <span class="audit-coverage__log-status" :class="{ 'is-running': healing }">
                    {{ healing ? '后端逐页重建中，实时更新…' : '已结束' }}
                  </span>
                </div>
                <div ref="fixLogRef" class="audit-coverage__log-body">
                  <div v-for="(line, idx) in fixLogs" :key="idx" class="audit-coverage__log-line">{{ line }}</div>
                </div>
              </div>

              <a-collapse
                v-if="coverage.missing.length"
                ghost
                class="audit-coverage__missing"
                :default-active-key="['missing']"
              >
                <a-collapse-panel key="missing" :header="`缺失与异常清单（${coverage.missing.length} 条）`">
                  <div v-if="missingChips.length > 1" class="audit-coverage__filters">
                    <button
                      v-for="chip in missingChips"
                      :key="chip.key"
                      type="button"
                      class="filter-chip"
                      :class="{ 'is-active': missingFilter === chip.key }"
                      :data-missing-filter="chip.key"
                      @click="missingFilter = chip.key"
                    >
                      {{ chip.text }}
                    </button>
                  </div>
                  <div
                    v-for="entry in visibleMissing"
                    :key="entryKey(entry)"
                    class="audit-coverage__missing-line"
                    :data-status="entry.status"
                  >
                    <a-checkbox
                      v-if="canFixSnapshot"
                      class="audit-coverage__missing-check"
                      :checked="isMissingSelected(entry)"
                      :disabled="healing || rebuilding || !!rebuildingEntryKey"
                      @change="() => toggleMissingSelection(entry)"
                    />
                    <a-tag :color="missingTagColor(entry.status)" class="audit-coverage__missing-status">
                      {{ missingStatusLabel(entry.status) }}
                    </a-tag>
                    <span class="audit-coverage__missing-path">
                      <template v-if="entry.title">{{ entry.title }} · </template>{{ entry.path }}
                    </span>
                    <span class="audit-coverage__missing-locale">{{ entry.locale }}</span>
                    <span class="audit-coverage__missing-reason">{{ missingStatusHint(entry) }}</span>
                    <a-button
                      v-if="canFixSnapshot && entry.slug"
                      size="small"
                      type="link"
                      class="audit-coverage__missing-action"
                      :loading="rebuildingEntryKey === entryKey(entry)"
                      :disabled="healing || rebuilding || !!rebuildingEntryKey"
                      @click="rebuildEntry(entry)"
                    >
                      {{ missingActionLabel(entry.status) }}
                    </a-button>
                    <span v-else-if="!canFixSnapshot" class="audit-coverage__missing-hint">需要页面管理权限</span>
                  </div>
                </a-collapse-panel>
              </a-collapse>
            </template>
          </UiCard>

          <!-- 六项实测：六格恒占六格，每格一张纯白卡；判据与证据按需展开，SSR 那一行不灰、不藏、不改档 -->
          <div class="audit-grid">
            <UiCard
              v-for="row in visibleRows"
              :key="row.checkKey"
              class="audit-row"
              :data-check-key="row.checkKey"
              :data-verdict="verdictOf(row) || 'absent'"
              padding="none"
            >
              <template #header>
                <div class="audit-row__head">
                  <span class="audit-row__label">{{ row.label }}</span>
                  <status-tag
                    domain="geoCrawlabilityVerdict"
                    :status="verdictOf(row)"
                    :label="verdictLabelOf(vocabulary, row)"
                  />
                </div>
              </template>

              <div class="audit-row__observed">
                <template v-if="row.kind === 'item'">
                  <span class="audit-row__observed-text">{{ row.item.observedValue || PH_DASH }}</span>
                  <span v-if="fractionText(row.item)" class="audit-row__fraction">{{ fractionText(row.item) }}</span>
                </template>
                <template v-else>
                  <span class="audit-row__observed-text">{{ PH_NOT_RUN }}</span>
                </template>
              </div>

              <p v-if="reasonText(row.kind === 'item' ? row.item : null)" class="audit-row__reason">
                {{ reasonText(row.kind === 'item' ? row.item : null) }}
              </p>

              <details
                v-if="verdictDefinitionOf(vocabulary, row) || howMeasuredOf(vocabulary, row) || passCriterionOf(vocabulary, row) || whyItMattersOf(vocabulary, row) || (row.kind === 'item' && row.item.measuredAt)"
                class="audit-row__criteria"
              >
                <summary>判据与口径</summary>
                <dl class="criteria-list">
                  <div v-if="verdictDefinitionOf(vocabulary, row)" class="criteria-item">
                    <dt>这一档说什么</dt>
                    <dd>{{ verdictDefinitionOf(vocabulary, row) }}</dd>
                  </div>
                  <div v-if="howMeasuredOf(vocabulary, row)" class="criteria-item">
                    <dt>怎么测的</dt>
                    <dd>{{ howMeasuredOf(vocabulary, row) }}</dd>
                  </div>
                  <div v-if="passCriterionOf(vocabulary, row)" class="criteria-item">
                    <dt>凭什么算通过</dt>
                    <dd>{{ passCriterionOf(vocabulary, row) }}</dd>
                  </div>
                  <div v-if="whyItMattersOf(vocabulary, row)" class="criteria-item">
                    <dt>为什么重要</dt>
                    <dd>{{ whyItMattersOf(vocabulary, row) }}</dd>
                  </div>
                  <div v-if="row.kind === 'item' && row.item.measuredAt" class="criteria-item">
                    <dt>测于</dt>
                    <dd>{{ measuredAtText(row.item) }}</dd>
                  </div>
                </dl>
              </details>

              <details
                v-if="row.kind === 'item' && evidenceLines(row.item).length"
                class="audit-row__evidence"
              >
                <summary>证据（这一行的原始读数）</summary>
                <div class="audit-row__evidence-list">
                  <div v-for="line in evidenceLines(row.item)" :key="line.key" class="audit-row__evidence-line">
                    <span class="audit-row__evidence-key">{{ line.key }}</span>
                    <span class="audit-row__evidence-value">{{ line.value }}</span>
                  </div>
                </div>
              </details>

              <div v-if="fixActionLabel(row)" class="audit-row__fix">
                <a-button
                  size="small"
                  :disabled="!canFixRow(row)"
                  :loading="(row.checkKey === 'schema_coverage' && backfilling) || (row.checkKey === 'ssr_first_packet' && rebuilding)"
                  @click="fixRow(row)"
                >
                  {{ fixActionLabel(row) }}
                </a-button>
                <span v-if="!canFixRow(row)" class="audit-row__fix-hint">{{ fixRowPermissionHint(row) }}</span>
              </div>
            </UiCard>
          </div>
        </template>
      </div>
    </a-spin>

    <!-- 口径说明：长提示与权限说明收进居中玻璃 Sheet，主屏只留一句读数与动作 -->
    <UiSheet
      v-model:open="basisSheetOpen"
      title="口径说明"
      :width="540"
      confirm-text="知道了"
      @confirm="basisSheetOpen = false"
    >
      <section class="sheet-section">
        <h4 class="sheet-section__label">这一屏怎么读</h4>
        <dl class="rule-list">
          <div class="rule-row">
            <dt>六项体检</dt>
            <dd>
              六项各占一格，库里缺哪项就写「未跑过」，不会静悄悄少一行；项名、判据、取数句与四档口径都来自后端词表与每行自带字段，界面不另抄一份中文。
            </dd>
          </div>
          <div class="rule-row">
            <dt>跑一次</dt>
            <dd>{{ RUN_HINT }}</dd>
          </div>
          <div class="rule-row">
            <dt>补齐结构化数据</dt>
            <dd>{{ BACKFILL_HINT }}</dd>
          </div>
          <div class="rule-row">
            <dt>重建首包正文快照</dt>
            <dd>{{ REBUILD_HINT }}</dd>
          </div>
          <div class="rule-row">
            <dt>权限</dt>
            <dd>
              「跑一次」体检挂平台侧权限（seo:audit:run）；首包正文快照的缺失可由有页面管理权限（portal:page:manage）的账号自行补齐或重建。
            </dd>
          </div>
        </dl>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
/**
 * 可抓取性体检（Spec-F §8 / §10-7 / §11.6，P5 前端）。
 *
 * 这一页是整个 Spec 里唯一能自证的一部分：前面那些率量的是「模型怎么说」，这六项量的是
 * 「我们的门开着没有」。所以三条渲染纪律直接写在这里，用例逐条钉：
 * 1. <b>六项恒占六格</b>：库里缺哪项就念「未跑过」，界面不静悄悄少一行，也不把空列表画成绿灯；
 * 2. <b>一句话都不自己写</b>：项名、判据、取数句子、四档口径全部来自 `vocabulary()` 与行自带字段
 *    （§5 单源——前端抄一份中文，下一次后端改判据时页面上留的就是旧说法）；
 * 3. <b>SSR 那一行不灰、不藏、不改档</b>：Q12「还是挂着吧」期间它合法地长期不通过，
 *    界面上就让它红着，并把服务端那句因果原样念出来（§11.6-3）。
 *
 * 「跑一次」只给平台（V153 只把 `seo:audit:view` 授给 SITE_ADMIN，`seo:audit:run` 留在超管那一档）。
 * 没有 `?tenantId=`：租户由登录上下文决定，前端传参数会造成「读按 A、写按 B」的错位留痕。
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import { InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import {
  geoCrawlabilityApi,
  portalSnapshotApi,
  type CrawlabilitySnapshot,
  type CrawlabilityVocabulary,
  type SnapshotCoverage,
} from '../../api/geoCrawlability'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { PH_DASH, PH_NOT_RUN } from '../../utils/display'
import {
  BACKFILL_HINT,
  NEVER_RUN_NEXT,
  NEVER_RUN_TITLE,
  NO_TENANT_NEXT,
  NO_TENANT_TITLE,
  REBUILD_HINT,
  RUN_HINT,
  displayRows,
  evidenceLines,
  filterMissing,
  filterRowsByVerdict,
  fractionText,
  headline,
  howMeasuredOf,
  measuredAtText,
  missingActionLabel,
  missingStatusCounts,
  missingStatusHint,
  missingStatusLabel,
  missingTagColor,
  passCriterionOf,
  reasonText,
  verdictCounts,
  verdictDefinitionOf,
  verdictLabelOf,
  verdictOf,
  whyItMattersOf,
  type MissingEntry,
  type MissingStatusFilter,
} from './geoCrawlabilityModel'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { UiCard, UiSheet } from '../../components/ui'

// 2026-12-20：本页收编进「诊断工作台 → SEO 诊断台」的「抓取与索引」页签；
// 内嵌时藏掉页头大标题，只保留右上角的「刷新 / 补齐 / 跑一次」动作，旧路由仍可直达。
const props = defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const auth = useAuthStore()
const router = useRouter()
const canRun = computed(() => auth.hasPermission('seo:audit:run'))
/**
 * 首包正文快照是站点交付产物不是体检证据：租户管理员（portal:page:manage）也能补齐/重建，
 * 不再只有平台那一码能点——否则客户看到「缺失 15 条」却一个按钮都按不动。
 */
const canFixSnapshot = computed(
  () => auth.isSuperAdmin || auth.hasPermission('portal:page:manage') || auth.hasPermission('seo:audit:run')
)
/**
 * 超管视角没选定租户 = 这一问没有归属站点（P6-B 现场：后端回 `TENANT_REQUIRED`）。
 * 租户身份的账号永远带着自己的 tenantId，所以这一条只对超管成立，不是给租户加的一道闸。
 */
const needsTenant = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

const loading = ref(false)
const running = ref(false)
const backfilling = ref(false)
const rebuilding = ref(false)
const healing = ref(false)
const rebuildingEntryKey = ref<string | null>(null)
const loadError = ref<string | null>(null)
const vocabulary = ref<CrawlabilityVocabulary | null>(null)
const snapshot = ref<CrawlabilitySnapshot | null>(null)
/** 首包正文覆盖率（FR-08）：体检页自己的独立卡片；读不到（老后端/无站点）就不出这一格 */
const coverage = ref<SnapshotCoverage | null>(null)
/** 四档计数条点一下筛出对应档的行；null = 全部 */
const verdictFilter = ref<string | null>(null)
/** 缺失清单按状态筛选 */
const missingFilter = ref<MissingStatusFilter>('all')
/** 缺失清单勾选：只对勾选的条目执行一键修复 */
const selectedMissingKeys = ref<string[]>([])
const fixLogs = ref<string[]>([])
const fixLogRef = ref<HTMLElement | null>(null)
/** 口径说明 Sheet：长提示与权限说明收在这里，主屏不常驻 */
const basisSheetOpen = ref(false)
const latestFixLog = computed(() =>
  fixLogs.value.length ? fixLogs.value[fixLogs.value.length - 1] : ''
)

function pushFixLog(message: string) {
  const now = new Date()
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(part => String(part).padStart(2, '0'))
    .join(':')
  fixLogs.value = [...fixLogs.value, `${time} ${message}`]
  nextTick(() => {
    const el = fixLogRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

const rows = computed(() => displayRows(vocabulary.value, snapshot.value))
const visibleRows = computed(() => filterRowsByVerdict(rows.value, verdictFilter.value))

function toggleVerdictFilter(key: string) {
  verdictFilter.value = verdictFilter.value === key ? null : key
}

const visibleMissing = computed(() => filterMissing(coverage.value?.missing ?? [], missingFilter.value))

const missingChips = computed<Array<{ key: MissingStatusFilter; text: string }>>(() => {
  const missing = coverage.value?.missing ?? []
  if (!missing.length) return []
  const counts = missingStatusCounts(missing)
  const chips: Array<{ key: MissingStatusFilter; text: string }> = [
    { key: 'all', text: `全部 ${missing.length} 条` },
  ]
  if (counts.missing) chips.push({ key: 'missing', text: `未生成 ${counts.missing}` })
  if (counts.stale) chips.push({ key: 'stale', text: `内容已过期 ${counts.stale}` })
  if (counts.error) chips.push({ key: 'error', text: `生成失败 ${counts.error}` })
  return chips
})

function entryKey(entry: MissingEntry): string {
  return `${entry.locale}|${entry.path}`
}

function isMissingSelected(entry: MissingEntry): boolean {
  return selectedMissingKeys.value.includes(entryKey(entry))
}

const selectedMissingEntries = computed(() =>
  (coverage.value?.missing ?? []).filter(entry => isMissingSelected(entry))
)

const allMissingSelected = computed(() => {
  const all = coverage.value?.missing ?? []
  return all.length > 0 && selectedMissingEntries.value.length === all.length
})

const someMissingSelected = computed(() => {
  const all = coverage.value?.missing ?? []
  return selectedMissingEntries.value.length > 0 && selectedMissingEntries.value.length < all.length
})

const fixMissingButtonText = computed(() => {
  const total = coverage.value?.missing.length ?? 0
  if (allMissingSelected.value) return `一键修复全部（${total}条）`
  return `一键修复所选（${selectedMissingEntries.value.length}条）`
})

function toggleMissingSelection(entry: MissingEntry) {
  const key = entryKey(entry)
  selectedMissingKeys.value = isMissingSelected(entry)
    ? selectedMissingKeys.value.filter(item => item !== key)
    : [...selectedMissingKeys.value, key]
}

function toggleSelectAllMissing(checked: boolean) {
  selectedMissingKeys.value = checked ? (coverage.value?.missing ?? []).map(entryKey) : []
}

/**
 * 每一项未通过时给一个能真正去做的动作：
 * 结构化数据 → 补齐；首包正文 → 重建快照；robots / sitemap / llms → 站点设置。
 * 通过项不再摆动作（没有问题就不用「修」）。
 */
function fixActionLabel(row: any): string {
  if (!row || verdictOf(row) === 'PASS') return ''
  const key = String(row.checkKey || '')
  if (key === 'schema_coverage') return '补齐结构化数据'
  if (key === 'ssr_first_packet') return '重建本站快照'
  if (['ai_search_group', 'training_group', 'llms_txt', 'sitemap'].includes(key)) return '去站点设置'
  return ''
}

/** 首包正文那一行已经放开给页面管理权限，其余（补齐结构化数据）仍是平台写码 */
function canFixRow(row: any): boolean {
  return row?.checkKey === 'ssr_first_packet' ? canFixSnapshot.value : canRun.value
}

function fixRowPermissionHint(row: any): string {
  return row?.checkKey === 'ssr_first_packet'
    ? '需要页面管理权限（portal:page:manage）或平台权限（seo:audit:run）'
    : '修复动作需要平台侧权限（seo:audit:run）'
}

function fixRow(row: any) {
  const key = String(row?.checkKey || '')
  if (key === 'schema_coverage') {
    backfillSchema()
    return
  }
  if (key === 'ssr_first_packet') {
    rebuildSnapshots()
    return
  }
  void router.push({ name: 'workspace-portal-site-info' })
}

/** 四档各几行：分开摆，不合并成一个数（§5 禁令 1）。中文名念词表，本地不译 */
const countChips = computed(() => {
  if (!snapshot.value || snapshot.value.neverRun) {
    return []
  }
  const counts = verdictCounts(rows.value)
  const chips: Array<{ key: string; text: string; color: string }> = []
  for (const verdict of ['PASS', 'WARN', 'FAIL', 'NOT_MEASURED']) {
    const n = counts[verdict] ?? 0
    if (n === 0) {
      continue
    }
    chips.push({
      key: verdict,
      text: `${vocabulary.value?.verdicts?.[verdict] || verdict} ${n} 项`,
      color: verdict === 'PASS' ? 'green' : verdict === 'WARN' ? 'gold' : verdict === 'FAIL' ? 'red' : 'default',
    })
  }
  const absent = counts.ABSENT ?? 0
  if (absent > 0) {
    chips.push({ key: 'ABSENT', text: `${PH_NOT_RUN} ${absent} 项`, color: 'default' })
  }
  return chips
})

const activeVerdictText = computed(() => {
  if (!verdictFilter.value) return ''
  const chip = countChips.value.find(item => item.key === verdictFilter.value)
  return chip ? chip.text : verdictFilter.value
})

async function loadAll() {
  // 没选定租户时这一发请求注定是 TENANT_REQUIRED：不发，界面上直接念那一态与出路
  if (needsTenant.value) {
    loadError.value = null
    return
  }
  loading.value = true
  loadError.value = null
  verdictFilter.value = null
  missingFilter.value = 'all'
  selectedMissingKeys.value = []
  try {
    const [v, s] = await Promise.all([geoCrawlabilityApi.vocabulary(), geoCrawlabilityApi.latest()])
    vocabulary.value = v
    snapshot.value = s
    // 覆盖率是附属卡片：读不到不打断体检主列表（老后端 / 没有对公众开着的站）
    coverage.value = s.siteId == null ? null : await portalSnapshotApi.coverage(s.siteId).catch(() => null)
  } catch (error) {
    loadError.value = describeHttpError(error) || '读取体检结果失败'
    logError('geoseo-crawlability-load', error)
  } finally {
    loading.value = false
  }
}

async function runOnce() {
  running.value = true
  loadError.value = null
  try {
    snapshot.value = await geoCrawlabilityApi.run()
    message.success('这一轮六项已现测并各留一行')
  } catch (error) {
    loadError.value = describeHttpError(error) || '跑体检失败'
    logError('geoseo-crawlability-run', error)
  } finally {
    running.value = false
  }
}

/** 只重读覆盖率卡片：修完快照立刻看新覆盖率，不等整页刷新 */
async function refreshCoverageOnly() {
  const siteId = coverage.value?.siteId ?? snapshot.value?.siteId
  if (siteId == null) return
  const next = await portalSnapshotApi.coverage(siteId).catch(() => null)
  if (next) {
    coverage.value = next
    // 修好的条目从清单里消失后，勾选项里不能残留不存在的 key
    const existing = new Set(next.missing.map(entryKey))
    selectedMissingKeys.value = selectedMissingKeys.value.filter(key => existing.has(key))
  }
}

/** 勾选名单 + 一键修复：按勾选项逐条重建（幂等、不调模型、不花配额），最后汇总成功/失败数 */
async function fixSelectedMissing() {
  const site = coverage.value?.siteId
  const entries = selectedMissingEntries.value
  if (!site || !entries.length || healing.value) return
  healing.value = true
  loadError.value = null
  let updated = 0
  let failed = 0
  let skippedNoSlug = 0
  fixLogs.value = []
  try {
    pushFixLog(`开始逐页重建首包快照（共 ${entries.length} 条）…`)
    let index = 0
    for (const entry of entries) {
      index++
      const label = `${entry.locale} ${entry.path}`
      if (!entry.slug) {
        skippedNoSlug += 1
        pushFixLog(`（${index}/${entries.length}）缺少页面定位，跳过 ${label}`)
        continue
      }
      pushFixLog(`（${index}/${entries.length}）正在调用后端重建 ${label}…`)
      try {
        const result = await portalSnapshotApi.rebuild(site, entry.locale, entry.slug, 10)
        if (result.failed > 0) {
          failed += result.failed
          pushFixLog(`（${index}/${entries.length}）渲染失败 ${label}：${result.failed} 档失败`)
        } else if (result.updated > 0) {
          updated += 1
          pushFixLog(`（${index}/${entries.length}）已生成快照 ${label}`)
        } else {
          failed += 1
          pushFixLog(`（${index}/${entries.length}）未生成快照 ${label}：后端返回 0 档更新`)
        }
      } catch (error) {
        failed += 1
        logError('geoseo-crawlability-fix-selected', error)
        pushFixLog(`（${index}/${entries.length}）重建失败 ${label}：${(error as Error).message || '请求失败'}`)
      }
    }
    pushFixLog(`修复完成：成功 ${updated} 条，失败 ${failed} 条${skippedNoSlug > 0 ? `，缺定位跳过 ${skippedNoSlug} 条` : ''}`)
    if (failed > 0) {
      message.warning(`修复完成：成功 ${updated} 条，失败 ${failed} 条${skippedNoSlug > 0 ? `，缺定位跳过 ${skippedNoSlug} 条` : ''}`)
    } else {
      message.success(`已修复 ${updated} 条首包快照${skippedNoSlug > 0 ? `，缺定位跳过 ${skippedNoSlug} 条` : ''}`)
    }
    await refreshAfterSnapshotFix()
  } finally {
    healing.value = false
  }
}

/** 快照修完：先刷新覆盖率；有平台跑码的账号再跑一轮体检让 ssr_first_packet 读数跟上 */
async function refreshAfterSnapshotFix() {
  await refreshCoverageOnly()
  if (canRun.value) {
    await runOnce()
    await refreshCoverageOnly()
  }
}

/** 单行修复：按 locale + slug 只重建这一页这一档快照 */
async function rebuildEntry(entry: MissingEntry) {
  const site = coverage.value?.siteId
  if (!site || !entry.slug || rebuildingEntryKey.value) return
  rebuildingEntryKey.value = entryKey(entry)
  loadError.value = null
  try {
    const result = await portalSnapshotApi.rebuild(site, entry.locale, entry.slug, 10)
    if (result.scanned === 0) {
      message.warning('没找到这一页：可能刚被下线或 slug 已变，点「刷新」看最新清单')
    } else if (result.failed > 0) {
      message.warning('这一页重建仍失败：' + (entry.reason || '请看刷新后清单里的原因'))
    } else if (result.updated === 0) {
      message.warning('这一页没有生成快照：非默认语言缺译文时按规则跳过，请先补译文')
    } else {
      message.success(`已生成「${entry.title || entry.path}」（${entry.locale}）的首包快照`)
    }
    await refreshAfterSnapshotFix()
  } catch (error) {
    message.error(describeHttpError(error) || '重建这一页快照失败')
    logError('geoseo-crawlability-rebuild-entry', error)
  } finally {
    rebuildingEntryKey.value = null
  }
}

/**
 * 存量补结构化数据：体检里覆盖率那一行只读列，补完必须再跑一次才看得到新读数。
 * 这一发不调模型、不花配额，所以确认框里照实说；只补空值，已有值不覆盖。
 */
function backfillSchema() {
  const site = snapshot.value?.siteId
  if (!site) {
    message.warning('先跑一次体检，确认要补哪一套站的结构化数据')
    return
  }
  Modal.confirm({
    title: '补齐已发布文章的结构化数据？',
    content: '只从已有正文与摘要生成 schema / FAQ / llmsSummary，不调用模型、不花配额；只补空值，已有值不覆盖。补完会自动再跑一次体检。',
    okText: '开始补齐',
    cancelText: '取消',
    onOk: async () => {
      backfilling.value = true
      loadError.value = null
      try {
        const result = await geoCrawlabilityApi.backfillSchema(site)
        message.success(
          `处理 ${result.scanned} 条：写入 ${result.updated} 条，跳过 ${result.skipped} 条，剩余 ${result.remaining} 条`
        )
        if (result.remaining > 0) {
          message.info('还有剩余的行，可以再点一次补齐')
        }
        await runOnce()
      } catch (error) {
        loadError.value = describeHttpError(error) || '补齐结构化数据失败'
        logError('geoseo-crawlability-backfill', error)
      } finally {
        backfilling.value = false
      }
    },
  })
}

/**
 * 重建本站快照（FR-08/FR-10）：枚举已发布页面逐条渲染并 upsert，幂等、不调模型、不花配额。
 * 重建完自动刷新覆盖率并再跑一次体检——ssr_first_packet 是否升 PASS 要看最新一轮。
 */
function rebuildSnapshots() {
  const site = coverage.value?.siteId
  if (!site) {
    message.warning('先跑一次体检，确认要重建哪一套站的快照')
    return
  }
  Modal.confirm({
    title: '重建本站的正文快照？',
    content: '枚举已发布页面重新生成 head/body 片段，幂等；不调用模型、不花配额。重建完会自动刷新覆盖率并再跑一次体检。',
    okText: '开始重建',
    cancelText: '取消',
    onOk: async () => {
      rebuilding.value = true
      loadError.value = null
      try {
        const result = await portalSnapshotApi.rebuild(site)
        message.success(`扫描 ${result.scanned} 页：更新 ${result.updated} 档，失败 ${result.failed} 档，剩余 ${result.remaining} 页`)
        if (result.failed > 0) {
          message.warning('有生成失败的档，缺失清单里可见原因')
        }
        await refreshAfterSnapshotFix()
      } catch (error) {
        loadError.value = describeHttpError(error) || '重建快照失败'
        logError('geoseo-crawlability-rebuild', error)
      } finally {
        rebuilding.value = false
      }
    },
  })
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.geo-crawlability.intro']
  robot.announce(
    { key: 'page.geo-crawlability.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadAll()
})
</script>

<style scoped lang="less">
/* 留白归外壳（.workspace-area 给一次 32px）：本页只负责排版，不再叠第二层 padding */
.geo-crawlability-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

.header-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* 页头玻璃控件（刷新 / 口径说明）：玻璃只在这类工具控件、筛选条与 Sheet 上，内容卡仍是纯白 */
.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 11px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  svg {
    color: var(--ui-label-2);
  }

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-spinning svg {
    animation: crawl-spin 0.9s linear infinite;
  }
}

@keyframes crawl-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 筛选筹码：原生按钮，选中态用主色浅底而不是第二颗蓝色实心主按钮 */
.filter-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--ui-control-height-sm);
  padding: 0 11px;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-pill);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
    color: var(--ui-label);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-active {
    color: var(--ui-accent-text);
    font-weight: 600;
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }
}

.crawl-content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.crawl-lead {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.audit-headline {
  padding: 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.audit-permission-note {
  padding: 0 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 玻璃筛选工具条：玻璃只在这里，下面内容卡仍是纯白不透明 */
.audit-counts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 8px 10px;
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

  &__chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  &__hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 首包正文覆盖率卡片（FR-08）：独立纯白卡，与六项并列 ── */
.audit-coverage {
  :deep(.ui-card__header) {
    align-items: center;
    padding: 12px 16px 10px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    min-width: 0;
    padding: 14px 16px 16px;
  }

  &__stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__ratio {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
  }

  &__fixbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }

  &__filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
  }

  &__missing-hint,
  &__fix-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__current {
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__log {
    margin-top: 10px;
    padding: 8px 10px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
  }

  &__log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__log-title {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  &__log-status {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);

    &.is-running {
      color: var(--ui-accent-text);
    }
  }

  &__log-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 160px;
    overflow-y: auto;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  &__log-line {
    word-break: break-all;
  }

  &__missing {
    margin-top: 10px;

    :deep(.ant-collapse-header) {
      align-items: center !important;
      padding: 8px 2px !important;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      font-weight: 600;
    }

    :deep(.ant-collapse-content-box) {
      padding: 0 2px !important;
    }
  }

  &__missing-line {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 0;
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    border-top: 1px solid var(--ui-hairline);
  }

  &__missing-status {
    flex-shrink: 0;
    margin-right: 0;
  }

  &__missing-path {
    color: var(--ui-label);
    word-break: break-all;
  }

  &__missing-locale {
    flex-shrink: 0;
    color: var(--ui-label-3);
  }

  &__missing-reason {
    color: var(--ui-orange-text);
  }

  &__missing-action {
    flex-shrink: 0;
    height: auto;
    margin-left: auto;
    padding: 0;
  }

  &__missing-check {
    flex-shrink: 0;
  }
}

.coverage-stat {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
}

.coverage-disabled {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.card-head__names {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.card-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;

  .audit-row__label {
    font-size: inherit;
  }
}

/* ── 六项实测：两列纯白卡片（窄屏单列） ── */
.audit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-gap);
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.audit-row {
  overflow: hidden;

  :deep(.ui-card__header) {
    align-items: center;
    padding: 12px 14px 10px;
    margin-bottom: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    min-width: 0;
    padding: 12px 14px 14px;
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
  }

  &__label {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: -0.01em;
  }

  &__observed {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__observed-text {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.015em;
    word-break: break-word;
  }

  &__fraction {
    flex: none;
    padding: 1px 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-pill);
  }

  &__reason {
    margin: 10px 0 0;
    padding: 8px 10px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
    background: var(--ui-surface-subtle);
    border-left: 2px solid var(--ui-orange-text);
    border-radius: var(--ui-radius-sm);
  }

  &__criteria,
  &__evidence {
    margin-top: 10px;
    font-size: var(--ui-font-caption);
    line-height: 1.5;

    summary {
      color: var(--ui-label-2);
      font-weight: 500;
      cursor: pointer;
      transition: color var(--ui-dur-fast) ease;
    }

    summary:hover {
      color: var(--ui-label);
    }
  }

  &__evidence-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 8px;
    padding: 8px 10px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
  }

  &__evidence-line {
    display: flex;
    gap: 8px;
    font-size: var(--ui-font-caption);
  }

  &__evidence-key {
    flex-shrink: 0;
    color: var(--ui-label-3);
  }

  &__evidence-value {
    color: var(--ui-label-2);
    word-break: break-all;
  }

  &__fix {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }

  &__fix-hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.criteria-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0 0;
  padding: 8px 10px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.criteria-item {
  display: flex;
  flex-direction: column;
  gap: 1px;

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  dd {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
    word-break: break-word;
  }
}

/* ── 口径说明 Sheet ── */
.sheet-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sheet-section__label {
  margin: 0 0 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
}

.rule-list {
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.rule-row {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: 10px;
  padding: 9px 12px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  dt {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  dd {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .glass-control,
  .audit-counts {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .glass-control,
  .filter-chip,
  .audit-row__criteria summary,
  .audit-row__evidence summary {
    transition: none;
  }

  .glass-control.is-spinning svg {
    animation: none;
  }
}
</style>
