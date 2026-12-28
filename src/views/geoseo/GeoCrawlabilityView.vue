<template>
  <div class="geo-crawlability-page">
    <!-- 「六项实测」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle :embedded="props.embedded">
      <template #extra>
        <a-space>
          <a-button :loading="loading" :disabled="loading" @click="loadAll">刷新</a-button>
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
        </a-space>
      </template>
    </PageTitle>

    <!--
      超管没选定租户时这一页读不出六行（后端 `TENANT_REQUIRED`）。这一态单列在错误态之前：
      它的出路是「去右上角选定租户」，不是「稍后重试」——把前置条件画成读取失败就是替客户指错路。
    -->
    <state-block v-if="needsTenant" state="empty" :title="NO_TENANT_TITLE" :next="NO_TENANT_NEXT" />

    <a-spin v-else :spinning="loading">
      <state-block v-if="loadError" state="error" :detail="loadError" />

      <template v-else>
        <div v-if="snapshot && !snapshot.neverRun" class="audit-headline">{{ headline(snapshot) }}</div>
        <div v-if="!canRun" class="audit-permission-note">
          这一页只给读。「跑一次」挂的是平台侧那一码，客户点不到——留痕要能当证据用，
          就不能由被体检的一方随时重跑。
        </div>

        <div v-if="snapshot?.neverRun" class="audit-never-run">
          <state-block state="empty" :title="NEVER_RUN_TITLE" :next="NEVER_RUN_NEXT" />
        </div>

        <div v-if="countChips.length" class="audit-counts">
          <a-tag v-for="chip in countChips" :key="chip.key" :color="chip.color">{{ chip.text }}</a-tag>
        </div>

        <!-- 首包正文覆盖率（FR-08）：独立卡片，与六项并列；缺失清单 ≤50 条，超出的只给状态分布 -->
        <a-card v-if="coverage" class="audit-row audit-coverage" size="small">
          <template #title>
            <span class="audit-row__label">首包正文覆盖率</span>
          </template>
          <template #extra>
            <a-tooltip :title="REBUILD_HINT">
              <a-button
                size="small"
                :disabled="!canRun || rebuilding || !coverage.snapshotEnabled"
                :loading="rebuilding"
                @click="rebuildSnapshots"
              >
                重建本站快照
              </a-button>
            </a-tooltip>
          </template>
          <div class="audit-coverage__stats">
            <template v-if="coverage.snapshotEnabled">
              <span>已发布页面 {{ coverage.publishedPages }} 页 × 语言 {{ coverage.locales.length }} 档</span>
              <span>ok {{ coverage.ok }} / stale {{ coverage.stale }} / error {{ coverage.error }}</span>
              <span class="audit-coverage__ratio">
                覆盖率 {{ coverage.coverage == null ? PH_DASH : `${coverage.coverage}%` }}
              </span>
            </template>
            <template v-else>
              <span>快照开关未开启，或这一站不在灰度名单里（app.portal.snapshot.enabled / site-ids）</span>
            </template>
          </div>
          <a-collapse v-if="coverage.missing.length" ghost class="audit-coverage__missing">
            <a-collapse-panel key="missing" :header="`缺失与异常清单（${coverage.missing.length} 条）`">
              <div class="audit-coverage__missing-fix">
                <a-button
                  v-if="canRun"
                  size="small"
                  type="primary"
                  :loading="rebuilding"
                  :disabled="rebuilding"
                  @click="rebuildSnapshots"
                >
                  重建本站快照（补缺失 / 过期）
                </a-button>
                <span v-else class="audit-coverage__missing-hint">重建快照需要平台侧权限（seo:audit:run）</span>
              </div>
              <div v-for="entry in coverage.missing" :key="`${entry.locale}|${entry.path}`" class="audit-coverage__missing-line">
                <a-tag
                  :color="entry.status === 'stale' ? 'gold' : entry.status === 'error' ? 'red' : 'default'"
                  class="audit-coverage__missing-status"
                >
                  {{ entry.status }}
                </a-tag>
                <span class="audit-coverage__missing-path">{{ entry.path }}</span>
                <span class="audit-coverage__missing-locale">{{ entry.locale }}</span>
                <span v-if="entry.reason" class="audit-coverage__missing-reason">{{ entry.reason }}</span>
              </div>
            </a-collapse-panel>
          </a-collapse>
        </a-card>

        <a-card
          v-for="row in rows"
          :key="row.checkKey"
          class="audit-row"
          :data-check-key="row.checkKey"
          :data-verdict="verdictOf(row) || 'absent'"
          size="small"
        >
          <template #title>
            <span class="audit-row__label">{{ row.label }}</span>
          </template>
          <template #extra>
            <status-tag
              domain="geoCrawlabilityVerdict"
              :status="verdictOf(row)"
              :label="verdictLabelOf(vocabulary, row)"
            />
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

          <a-descriptions :column="1" size="small" class="audit-row__criteria">
            <a-descriptions-item v-if="verdictDefinitionOf(vocabulary, row)" label="这一档说什么">
              {{ verdictDefinitionOf(vocabulary, row) }}
            </a-descriptions-item>
            <a-descriptions-item v-if="howMeasuredOf(vocabulary, row)" label="怎么测的">
              {{ howMeasuredOf(vocabulary, row) }}
            </a-descriptions-item>
            <a-descriptions-item v-if="passCriterionOf(vocabulary, row)" label="凭什么算通过">
              {{ passCriterionOf(vocabulary, row) }}
            </a-descriptions-item>
            <a-descriptions-item v-if="whyItMattersOf(vocabulary, row)" label="为什么重要">
              {{ whyItMattersOf(vocabulary, row) }}
            </a-descriptions-item>
            <a-descriptions-item v-if="row.kind === 'item' && row.item.measuredAt" label="测于">
              {{ measuredAtText(row.item) }}
            </a-descriptions-item>
          </a-descriptions>

          <a-collapse v-if="row.kind === 'item' && evidenceLines(row.item).length" ghost class="audit-row__evidence">
            <a-collapse-panel key="evidence" header="证据（这一行的原始读数）">
              <div v-for="line in evidenceLines(row.item)" :key="line.key" class="audit-row__evidence-line">
                <span class="audit-row__evidence-key">{{ line.key }}</span>
                <span class="audit-row__evidence-value">{{ line.value }}</span>
              </div>
            </a-collapse-panel>
          </a-collapse>

          <div v-if="fixActionLabel(row)" class="audit-row__fix">
            <a-button
              size="small"
              type="primary"
              :disabled="!canRun"
              :loading="(row.checkKey === 'schema_coverage' && backfilling) || (row.checkKey === 'ssr_first_packet' && rebuilding)"
              @click="fixRow(row)"
            >
              {{ fixActionLabel(row) }}
            </a-button>
            <span v-if="!canRun" class="audit-row__fix-hint">修复动作需要平台侧权限（seo:audit:run）</span>
          </div>
        </a-card>
      </template>
    </a-spin>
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
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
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
  fractionText,
  headline,
  howMeasuredOf,
  measuredAtText,
  passCriterionOf,
  reasonText,
  verdictCounts,
  verdictDefinitionOf,
  verdictLabelOf,
  verdictOf,
  whyItMattersOf,
} from './geoCrawlabilityModel'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 2026-12-20：本页收编进「诊断工作台 → SEO 诊断台」的「抓取与索引」页签；
// 内嵌时藏掉页头大标题，只保留右上角的「刷新 / 补齐 / 跑一次」动作，旧路由仍可直达。
const props = defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const auth = useAuthStore()
const router = useRouter()
const canRun = computed(() => auth.hasPermission('seo:audit:run'))
/**
 * 超管视角没选定租户 = 这一问没有归属站点（P6-B 现场：后端回 `TENANT_REQUIRED`）。
 * 租户身份的账号永远带着自己的 tenantId，所以这一条只对超管成立，不是给租户加的一道闸。
 */
const needsTenant = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

const loading = ref(false)
const running = ref(false)
const backfilling = ref(false)
const rebuilding = ref(false)
const loadError = ref<string | null>(null)
const vocabulary = ref<CrawlabilityVocabulary | null>(null)
const snapshot = ref<CrawlabilitySnapshot | null>(null)
/** 首包正文覆盖率（FR-08）：体检页自己的独立卡片；读不到（老后端/无站点）就不出这一格 */
const coverage = ref<SnapshotCoverage | null>(null)

const rows = computed(() => displayRows(vocabulary.value, snapshot.value))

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

async function loadAll() {
  // 没选定租户时这一发请求注定是 TENANT_REQUIRED：不发，界面上直接念那一态与出路
  if (needsTenant.value) {
    loadError.value = null
    return
  }
  loading.value = true
  loadError.value = null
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
        await runOnce()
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
.audit-headline {
  margin-bottom: 12px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
}

.audit-permission-note,
.audit-never-run {
  margin-bottom: 12px;
}

.audit-permission-note {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.audit-counts {
  margin-bottom: 16px;
}

.audit-row__fix {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.audit-row__fix-hint {
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

/* 首包正文覆盖率卡片（FR-08）：与六项并列的独立卡片，不在行内挤 */
.audit-coverage {
  margin-bottom: 12px;

  &__missing-fix {
    margin-bottom: 8px;
  }

  &__missing-hint,
  &__fix-hint {
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);
  }

  &__stats {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-dense);
  }

  &__ratio {
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  &__missing {
    margin-top: 8px;

    &-line {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding: 2px 0;
      font-size: var(--admin-font-size-caption);
    }

    &-status {
      flex-shrink: 0;
      margin-right: 0;
    }

    &-path {
      color: var(--admin-text-primary);
      word-break: break-all;
    }

    &-locale {
      color: var(--admin-text-muted);
      flex-shrink: 0;
    }

    &-reason {
      color: var(--admin-burn-text);
    }
  }
}

.audit-row {
  margin-bottom: 12px;

  &__label {
    font-weight: 600;
  }

  &__observed {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  &__observed-text {
    color: var(--admin-text-primary);
  }

  &__fraction {
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);
  }

  &__reason {
    margin: 8px 0 0;
    color: var(--admin-burn-text);
  }

  &__criteria {
    margin-top: 12px;
  }

  &__evidence-line {
    display: flex;
    gap: 8px;
    font-size: var(--admin-font-size-caption);
  }

  &__evidence-key {
    color: var(--admin-text-muted);
    flex-shrink: 0;
  }

  &__evidence-value {
    color: var(--admin-text-primary);
    word-break: break-all;
  }
}
</style>
