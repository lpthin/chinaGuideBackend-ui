<script setup lang="ts">
/**
 * GEO 诊断台（Spec-F §10-1，P2）。
 *
 * 这一页只回答三个问题：这个档案有没有计划、最近几轮跑成什么样、下一轮去哪儿开。
 * 两件事它刻意不做：
 * - <b>没有总分格</b>：GEO 总分在 P0 就已经下线（那一格今天的真话是「这里没有观测值可显示」），
 *   P2 有了观测值也不合并成一个数（§5 禁令 1）——要看率就去看分平台那几行；
 * - <b>不在这里起跑</b>：起跑的按钮在第⑤步的预估面板上，它前面必须先看过价（§6.2 两段式）。
 *   这一页的「跑新一轮」是跳转，不是执行。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import notification from 'ant-design-vue/es/notification'
import PageShell from '../../components/PageShell.vue'
import DataTable from '../../components/DataTable.vue'
import StateBlock from '../../components/StateBlock.vue'
import StatusTag from '../../components/StatusTag.vue'
import { UiCard } from '../../components/ui'
import MeasuredCount from '../geobrand/MeasuredCount.vue'
import { geoCampaignApi, geoRunIsInFlight, type GeoCampaign, type GeoVocabulary } from '../../api/geoCampaign'
import { geoBrandApi, type GeoBrandProfile } from '../../api/geoBrand'
import { portalSitesApi } from '../../api/portalSites'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { PH_DASH } from '../../utils/display'
import { campaignRunSummary, judgeCostText, runPhaseText, runPercent } from './geoCampaignModel'

/** 嵌在诊断工作台的 GEO 诊断台分段里时隐藏自己的页头，只留右上角动作 */
defineProps<{ embedded?: boolean }>()

const router = useRouter()

const sites = ref<Array<{ id: number; name: string }>>([])
const siteId = ref<number | null>(null)
const profiles = ref<GeoBrandProfile[]>([])
const profileId = ref<number | null>(null)
const vocabulary = ref<GeoVocabulary | null>(null)

const campaigns = ref<GeoCampaign[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const loading = ref(false)
const error = ref<string | null>(null)

const siteOptions = computed(() => sites.value.map((site) => ({ value: site.id, label: site.name })))
const profileOptions = computed(() => profiles.value.map((profile) => ({ value: profile.id, label: profile.brandName })))
const selectedProfile = computed(() => profiles.value.find((item) => item.id === profileId.value) ?? null)

/** 最近 3 轮：每个计划只报它自己那一条最近的，界面上说清是哪一轮（§9.6 不拿局部当整体） */
const recentRuns = computed(() =>
  campaigns.value
    .filter((campaign) => campaign.latestRun)
    .map((campaign) => ({ campaign, run: campaign.latestRun as NonNullable<GeoCampaign['latestRun']> }))
    .sort((a, b) => b.run.id - a.run.id)
    .slice(0, 3),
)

const columns = computed(() => [
  { title: '计划', dataIndex: 'name', key: 'name', width: 200 },
  { title: '这一轮问什么', key: 'shape', width: 220 },
  { title: '确认态', dataIndex: 'confirmState', key: 'confirmState', width: 100 },
  { title: '最近一轮', key: 'latestRun' },
  { title: '操作', key: 'actions', width: 200 },
])

function statusLabel(status: string | null | undefined): string {
  if (!status) return PH_DASH
  return vocabulary.value?.runStatuses?.[status] || status
}

async function loadSites() {
  try {
    const list = await portalSitesApi.listOptions({ scope: 'content' })
    sites.value = (list || []).map((site: any) => ({ id: site.id, name: site.name }))
    siteId.value = sites.value[0]?.id ?? null
  } catch (e) {
    logError('geocampaign/工作台', e)
  }
}

async function loadProfiles() {
  if (!siteId.value) {
    profiles.value = []
    profileId.value = null
    return
  }
  try {
    const data = await geoBrandApi.listProfiles({ siteId: siteId.value, page: 1, size: 100 })
    profiles.value = data.records || []
    profileId.value = profiles.value[0]?.id ?? null
  } catch (e) {
    notification.error({ message: '品牌档案清单读取失败', description: describeHttpError(e) })
    logError('geocampaign/工作台', e)
  }
}

async function loadCampaigns() {
  if (!profileId.value) {
    campaigns.value = []
    total.value = 0
    return
  }
  loading.value = true
  error.value = null
  try {
    const data = await geoCampaignApi.listCampaigns({ brandProfileId: profileId.value, page: page.value, size: size.value })
    campaigns.value = data.records || []
    total.value = data.total || 0
  } catch (e) {
    error.value = describeHttpError(e)
    logError('geocampaign/工作台', e)
  } finally {
    loading.value = false
  }
}

function onTableChange(pagination: { current?: number; pageSize?: number }) {
  page.value = pagination.current || 1
  size.value = pagination.pageSize || 20
  loadCampaigns()
}

/** 诊断向导 2026-12-26 起并入诊断工作台的 GEO 诊断台分段（section=wizard），不再有独立路由名 */
function wizardLocation(extra: Record<string, string> = {}) {
  return {
    path: '/workspace/geo/diagnostic',
    query: {
      tab: 'campaign',
      section: 'wizard',
      ...(profileId.value ? { profileId: String(profileId.value) } : {}),
      ...extra,
    },
  }
}

/** 「跑新一轮」= 去第⑤步看价，不是在这儿直接起跑（两段式的第二段必须有预估在前） */
function goRunNew(campaignId?: number) {
  router.push(wizardLocation({ step: 'platform', ...(campaignId ? { campaignId: String(campaignId) } : {}) }))
}

function goReport(runId: number) {
  router.push({ name: 'workspace-geo-campaign-report', params: { runId: String(runId) } })
}

function goWizard() {
  router.push(wizardLocation())
}

watch([siteId], async () => {
  await loadProfiles()
  page.value = 1
  await loadCampaigns()
})
watch(profileId, async () => {
  page.value = 1
  await loadCampaigns()
})

onMounted(async () => {
  try {
    vocabulary.value = await geoCampaignApi.vocabulary()
  } catch (e) {
    // 词表读不到只是标签变回原样字符串，账还是那一本账，不值得拦整页
    logError('geocampaign/词表', e)
  }
  await loadSites()
  await loadProfiles()
  await loadCampaigns()
})
</script>

<template>
  <PageShell
    title="GEO 诊断台"
    subtitle="查看诊断计划与最近几轮结果"
    :embedded="embedded"
  >
    <template #actions>
      <!-- 同屏只留一颗蓝色实心主按钮：有档案时归「进入诊断向导」，空档案时让给「从第①步开始」 -->
      <a-button :type="profiles.length ? 'primary' : 'default'" @click="goWizard()">进入诊断向导</a-button>
    </template>

    <div class="geo-workbench">
      <UiCard v-if="!profiles.length" class="geo-workbench__empty" padding="lg">
        <StateBlock
          state="empty"
          title="还没有品牌档案"
        >
          <a-button type="primary" @click="goWizard()">从第①步开始</a-button>
        </StateBlock>
      </UiCard>

      <template v-else>
        <!-- 玻璃工具条：只在这条工具栏上做毛玻璃，下面的内容卡仍是纯白不透明 -->
        <div class="geo-workbench__bar" role="search" aria-label="诊断计划筛选">
          <div class="geo-workbench__bar-row">
            <span class="geo-workbench__field">
              <span class="geo-workbench__field-label">站点</span>
              <a-select
                v-model:value="siteId"
                :options="siteOptions"
                placeholder="站点"
                class="geo-workbench__select geo-workbench__select--site"
              />
            </span>
            <span class="geo-workbench__field">
              <span class="geo-workbench__field-label">品牌档案</span>
              <a-select
                v-model:value="profileId"
                :options="profileOptions"
                placeholder="品牌档案"
                class="geo-workbench__select geo-workbench__select--profile"
              />
            </span>
            <span class="geo-workbench__bar-spacer" />
            <a-button @click="loadCampaigns">刷新</a-button>
          </div>
        </div>

        <section v-if="recentRuns.length" class="geo-workbench__recent" aria-label="最近 3 轮">
          <div class="geo-workbench__recent-heading">
            <h4 class="geo-workbench__recent-title">最近 3 轮</h4>
            <span class="geo-workbench__recent-sub">每个计划只报它自己最近的一轮，按轮次从新到旧</span>
          </div>
          <div class="geo-workbench__recent-cards">
            <article v-for="item in recentRuns" :key="item.run.id" class="geo-workbench__recent-card">
              <div class="geo-workbench__recent-head">
                <StatusTag domain="geoRun" :status="item.run.status" :label="statusLabel(item.run.status)" />
                <StatusTag domain="geoJudgeState" :status="item.run.judgeState" :label="item.run.judgeStateLabel" />
                <span class="geo-workbench__recent-name">{{ item.campaign.name }} · 轮次 {{ item.run.id }}</span>
              </div>
              <p class="geo-workbench__recent-meta">
                {{ item.run.questionCount ?? PH_DASH }} 题 × {{ item.run.platformCount ?? PH_DASH }} 平台 ×
                {{ item.run.repeatTimes ?? PH_DASH }} 次 · 取到 <MeasuredCount :value="item.run.callCount" /> 次 ·
                未取到 <MeasuredCount :value="item.run.failedCallCount" /> 次 · {{ runPhaseText(item.run) }}
              </p>
              <p class="geo-workbench__recent-meta">{{ judgeCostText(item.run) }}</p>
              <p v-if="item.run.stageText" class="geo-workbench__recent-stage">{{ item.run.stageText }}</p>
              <a-progress v-if="geoRunIsInFlight(item.run.status)" :percent="runPercent(item.run)" size="small" />
              <p v-if="item.run.stalledReason" class="geo-workbench__recent-stalled">{{ item.run.stalledReason }}</p>
              <p v-if="item.run.judgeStalledReason" class="geo-workbench__recent-stalled">
                {{ item.run.judgeStalledReason }}
              </p>
              <p v-if="item.run.errorMessage" class="geo-workbench__recent-error">{{ item.run.errorMessage }}</p>
              <p v-if="item.run.judgeErrorMessage" class="geo-workbench__recent-error">
                {{ item.run.judgeErrorMessage }}
              </p>
              <div
                v-if="item.run.status === 'SUCCEEDED' || item.run.status === 'PARTIAL'"
                class="geo-workbench__recent-foot"
              >
                <a-button
                  size="small"
                  type="link"
                  @click="goReport(item.run.id)"
                >看报告</a-button>
              </div>
            </article>
          </div>
        </section>

        <UiCard class="geo-workbench__plans" padding="none">
          <template #header>
            <div class="geo-workbench__plans-head">
              <div class="geo-workbench__plans-heading">
                <h3 class="geo-workbench__plans-title">诊断计划</h3>
                <p class="geo-workbench__plans-sub">按品牌档案列出投放计划与最近一轮结果。</p>
              </div>
              <span class="geo-workbench__plans-count">共 {{ total }} 条</span>
            </div>
          </template>

          <div class="geo-workbench__table">
            <DataTable
              :data-source="campaigns"
              :loading="loading"
              :error="error"
              :retry="loadCampaigns"
              empty-line="还没有可查看的投放计划。"
              :columns="columns"
              :pagination="{ current: page, pageSize: size, total }"
              row-key="id"
              @change="onTableChange"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'shape'">
                  <span class="geo-workbench__shape">
                    {{ (record as GeoCampaign).questionCount }} 题 × {{ (record as GeoCampaign).platformCount }} 平台 ×
                    {{ (record as GeoCampaign).repeatTimes }} 次
                    <span class="geo-workbench__shape-estimate">
                      预估提问 {{ (record as GeoCampaign).costEstimateCalls }} 次 /
                      {{ (record as GeoCampaign).costEstimateTokens }} Token（判定另算）
                    </span>
                  </span>
                </template>
                <template v-else-if="column.key === 'confirmState'">
                  <StatusTag
                    domain="geoConfirmState"
                    :status="(record as GeoCampaign).confirmState"
                    :label="(record as GeoCampaign).confirmStateLabel"
                  />
                </template>
                <template v-else-if="column.key === 'latestRun'">
                  <span class="geo-workbench__run">{{ campaignRunSummary(record as GeoCampaign) }}</span>
                </template>
                <template v-else-if="column.key === 'actions'">
                  <span class="geo-workbench__row-actions">
                    <a-button size="small" @click="goRunNew((record as GeoCampaign).id)">跑新一轮</a-button>
                    <a-button
                      v-if="(record as GeoCampaign).latestRun"
                      size="small"
                      type="link"
                      @click="goReport((record as GeoCampaign).latestRun!.id)"
                    >最近一轮报告</a-button>
                  </span>
                </template>
              </template>
            </DataTable>
          </div>
        </UiCard>
      </template>
    </div>
  </PageShell>
</template>

<style scoped lang="less">
.geo-workbench {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
    transition:
      transform var(--ui-dur-press) var(--ui-ease-press),
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }
  }

  &__empty {
    min-width: 0;
  }

  /* ── 玻璃工具条：玻璃只在这条工具条上，内容卡仍是纯白不透明 ── */
  &__bar {
    position: sticky;
    top: 8px;
    z-index: 5;
    padding: 7px 10px;
    background: var(--ui-glass-popover-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
    backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  }

  &__bar-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    min-height: calc(var(--ui-control-height-md) + 2px);
  }

  &__bar-spacer {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__field {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  &__field-label {
    flex: none;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    white-space: nowrap;
  }

  &__select {
    min-width: 0;

    :deep(.ant-select-selector) {
      border-radius: var(--ui-radius-field);
    }
  }

  &__select--site {
    width: 220px;
    max-width: 100%;
  }

  &__select--profile {
    width: 200px;
    max-width: 100%;
  }

  /* ── 最近 3 轮：三张纯白内容卡（不透明、不模糊） ── */
  &__recent {
    min-width: 0;
    animation: geo-workbench-in var(--ui-dur-popover) var(--ui-ease-spring) both;
  }

  &__recent-heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin: 2px 0 10px;
  }

  &__recent-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  &__recent-sub {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__recent-cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: var(--ui-gap);
  }

  &__recent-card {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 14px 16px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    transition:
      transform var(--ui-dur-popover) var(--ui-ease-spring),
      box-shadow var(--ui-dur-fast) ease;

    &:hover {
      transform: translateY(-2px);
      box-shadow: var(--ui-shadow-card-hover);
    }
  }

  &__recent-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  &__recent-name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    word-break: break-word;
  }

  &__recent-meta,
  &__recent-stage {
    margin: 8px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.6;
    font-variant-numeric: tabular-nums;
  }

  &__recent-stage {
    color: var(--ui-label-3);
  }

  &__recent-card :deep(.ant-progress) {
    margin: 10px 0 0;
  }

  /* 失败原因与「停着不动」各念各的：色只借语义令牌，状态词一个字不改 */
  &__recent-error {
    margin: 8px 0 0;
    padding: 6px 10px;
    color: var(--ui-danger-text);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-danger-text);
    border-radius: 0 var(--ui-radius-sm) var(--ui-radius-sm) 0;
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }

  // 「停着不动」是警告不是失败：状态词一个字没改（#108），这里只补那句出路
  &__recent-stalled {
    margin: 8px 0 0;
    padding: 6px 10px;
    color: var(--ui-orange-text);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 var(--ui-radius-sm) var(--ui-radius-sm) 0;
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }

  &__recent-foot {
    margin-top: auto;
    padding-top: 10px;
  }

  /* ── 计划表：纯白内容卡，表头与行分隔走 hairline ── */
  &__plans {
    min-width: 0;
    overflow: hidden;
    animation: geo-workbench-in var(--ui-dur-popover) var(--ui-ease-spring) both;
  }

  &__plans-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__plans-heading {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  &__plans-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  &__plans-sub {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__plans-count {
    flex: none;
    padding: 2px 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    background: var(--ui-fill-hover);
    border-radius: var(--ui-radius-pill);
    font-variant-numeric: tabular-nums;
  }

  &__table {
    min-width: 0;

    :deep(.ant-table) {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      background: var(--ui-surface);
      border-radius: 0;
    }

    :deep(.ant-table-thead > tr > th) {
      padding: 9px 12px;
      color: var(--ui-label-2) !important;
      font-size: var(--ui-font-caption);
      font-weight: 600;
      background: var(--ui-surface-subtle) !important;
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ant-table-tbody > tr > td) {
      height: var(--ui-row-height);
      padding: 8px 12px;
      font-size: var(--ui-font-body);
      vertical-align: middle;
      border-bottom: 1px solid var(--ui-hairline);
      transition: background var(--ui-dur-fast) ease;
    }

    :deep(.ant-table-tbody > tr:hover > td) {
      background: var(--ui-fill-hover) !important;
    }

    :deep(.ant-table-placeholder) {
      background: var(--ui-surface);
    }

    :deep(.ant-pagination) {
      padding: 0 12px;
    }
  }

  &__shape {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-variant-numeric: tabular-nums;
  }

  &__shape-estimate {
    display: block;
    margin-top: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  &__run {
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    line-height: 1.6;
  }

  &__row-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
  }
}

@keyframes geo-workbench-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 760px) {
  .geo-workbench__recent-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .geo-workbench__field {
    flex: 1 1 100%;
  }

  .geo-workbench__select--site,
  .geo-workbench__select--profile {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-workbench__recent,
  .geo-workbench__plans {
    animation: none;
  }

  .geo-workbench__recent-card {
    transition: none;

    &:hover {
      transform: none;
    }
  }

  .geo-workbench :deep(.ant-btn) {
    transition: none;

    &:active:not(:disabled) {
      transform: none;
    }
  }
}
</style>
