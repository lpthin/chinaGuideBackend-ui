<template>
  <div class="portal-health-page">
    <PageTitle :summary="pageSummary">
      <template #extra>
        <div class="portal-health-tools">
          <UiPopover v-model:open="scopeOpen" placement="bottom-end" :width="272" aria-label="巡检范围">
            <template #trigger>
              <button type="button" class="glass-control" :aria-expanded="scopeOpen">
                <span class="glass-control__label">{{ scopeSummary }}</span>
                <DownOutlined class="glass-control__chev" />
              </button>
            </template>
            <div class="ph-scope">
              <p class="ph-scope__title">当前巡检范围</p>
              <div class="ph-scope__row"><span>站点</span><b>{{ scopeSiteText }}</b></div>
              <div class="ph-scope__row"><span>状态</span><b>{{ scopeStatusText }}</b></div>
              <div class="ph-scope__row"><span>类型</span><b>{{ scopeTypeText }}</b></div>
              <p class="ph-scope__note">站点 / 状态 / 类型在下方状态卡的筛选栏里切换，切换后自动重读。</p>
              <button type="button" class="ph-scope__reset" :disabled="!hasActiveFilter" @click="resetScope">
                清除筛选范围
              </button>
            </div>
          </UiPopover>
          <button type="button" class="glass-control" @click="sheetOpen = true">检查口径</button>
          <button type="button" class="glass-control" @click="drawerOpen = true">
            巡检历史
            <span v-if="scanHistory.length > 0" class="glass-control__count">{{ scanHistory.length }}</span>
          </button>
        </div>
      </template>
    </PageTitle>

    <!-- PLAT-01/Q8：定时巡检三项开关默认关闭；未全开时把「哪几项关着 + 开启方式」写在明处，
         手动扫描与逐条 AI 出手照常可用，不许让人以为这一屏整体坏了 -->
    <a-alert
      v-if="options?.capability?.enableHint"
      class="portal-health-page__capability"
      type="info"
      show-icon
      :message="options.capability.enableHint"
    />

    <!-- 顶部纯白状态卡：整体健康 + 真实计数 + 筛选范围 + 唯一主操作「重新巡检」 -->
    <UiCard class="ph-status" padding="md">
      <template #header>
        <div class="ph-status__head">
          <div class="ph-status__summary">
            <h3 class="ph-status__headline" :class="`is-${healthTone}`">{{ healthHeadline }}</h3>
            <p class="ph-status__desc">{{ healthDesc }}</p>
          </div>
          <div class="ph-status__actions">
            <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
            <a-popconfirm title="扫描只读页面与内容表，不会改动任何内容，确认开始？" @confirm="runScan">
              <a-button type="primary" :loading="scanning">重新巡检</a-button>
            </a-popconfirm>
          </div>
        </div>
      </template>

      <div class="ph-stat-grid">
        <UiStatTile
          label="整体健康"
          :value="healthValue"
          :hint="healthHint"
          :tone="healthTone === 'danger' ? 'orange' : 'green'"
        />
        <UiStatTile label="异常" :value="findingTotalText" hint="当前筛选下的巡检结果条数" tone="orange" />
        <UiStatTile label="待处理" :value="openCountText" hint="这批结果里仍为待处理的条数" tone="blue" />
        <UiStatTile label="上次巡检" :value="lastScanText" :hint="lastScanHint" tone="indigo" />
      </div>

      <div class="ph-filters">
        <span class="portal-health-page__filter-label">状态</span>
        <a-select
          v-model:value="filters.status"
          style="width: 130px"
          allow-clear
          :options="statusOptions"
          placeholder="待处理"
          @change="load"
        />
        <span class="portal-health-page__filter-label">类型</span>
        <a-select
          v-model:value="filters.type"
          style="width: 160px"
          allow-clear
          :options="typeOptions"
          placeholder="全部类型"
          @change="load"
        />
        <template v-if="siteOptions.length > 1">
          <span class="portal-health-page__filter-label">站点</span>
          <a-select v-model:value="filters.siteId" style="width: 180px" allow-clear :options="siteOptions" @change="load" />
        </template>
      </div>
    </UiCard>

    <!-- 页面口径已搬进机器人（SPEC-UI-11 R-9）：首访说一句，页头问号可复看全文 -->

    <a-alert v-if="pagesNote" type="warning" show-icon class="portal-health-page__notice">
      <template #message>{{ pagesNote }}</template>
    </a-alert>

    <site-validation-strip :site-id="filters.siteId" @scanned="onValidated" />

    <UiCard v-if="groupByPage.length > 0" class="ph-grouping" padding="sm" radius="tile">
      <p class="portal-health-page__grouping">
        <b>按页面看这一套：</b>
        <span v-for="group in groupByPage" :key="group.key" class="portal-health-page__group-item">
          {{ group.label }} {{ group.count }} 条
        </span>
        <span class="portal-health-page__muted">（同一页里几条是不同的毛病，各占一格，不按页合并计数）</span>
      </p>
    </UiCard>

    <UiCard class="ph-list" padding="md">
      <template #header>
        <div class="ph-list__head">
          <div class="ph-list__titles">
            <h3 class="ph-list__title">巡检发现</h3>
            <p class="ph-list__sub">
              逐条念后端返回的结果；点「查看建议 / 草稿」展开这一行看 AI 产出，点「去修改页面 / 去站点设置」直接跳到修复入口。
            </p>
          </div>
          <span class="ph-list__count">共 {{ findingTotalText }} 条</span>
        </div>
      </template>

      <data-table
      :key="listVersion"
      class="ph-list__table"
      :data-source="findings"
      :columns="columns"
      :loading="loading"
      row-key="id"
      size="middle"
      :scroll="{ x: 1320 }"
      v-model:expandedRowKeys="expandedKeys"
      :pagination="{ pageSize: 10, showTotal: (total: number) => `共 ${total} 条` }"
    >
      <template #emptyText>
        <!-- 这一格为什么是空的由后端那一发答，界面逐字念（M-P83）。
             换之前这里写死了一句「这个站没毛病」式的话，于是「选中的这一家读不到」和
             「那一发读失败」都被念成「这个站是健康的」。
             「还没扫过」是这一屏自己的下一步，不是后端的成因，所以另起一行：读失败时不摆，
             「这一档读不到」（NOT_VISIBLE）时也不摆——那一家连身份都认不出来，「这一站还没扫过」
             根本不成其为原因，摆出来等于给了人一条走不通的路。 -->
        <empty-list-hint
          :loading="loading"
          :read-failed="listReadFailed"
          :retry="load"
          :empty-line="listEmptyLine"
          :empty-reason="listEmptyReason"
        />
        <p v-if="!loading && !listReadFailed && listEmptyReason !== 'NOT_VISIBLE'"
           class="portal-health-page__empty-howto">
          这里没行也可能是选中的这一站还没扫过——点右上角「重新巡检」先扫一遍，扫出来的问题才会列在这里。
        </p>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'type'">
          <a-tag color="blue">{{ typeLabel(record.findingType) }}</a-tag>
        </template>
        <template v-else-if="column.key === 'page'">
          <span v-if="record.pageId">{{ pageTitle(record.pageId) }}</span>
          <span v-else class="portal-health-page__muted">站点级（不针对单个页面）</span>
        </template>
        <template v-else-if="column.key === 'message'">
          <div class="portal-health-page__message">{{ record.message }}</div>
        </template>
        <template v-else-if="column.key === 'status'">
          <status-tag domain="healthFinding" :status="record.status" :label="statusLabel(record.status)" />
        </template>
        <template v-else-if="column.key === 'seen'">
          <div>{{ formatDateTime(record.firstSeenAt) }}</div>
          <div class="portal-health-page__muted">最近 {{ formatDateTime(record.lastSeenAt) }}</div>
        </template>
        <template v-else-if="column.key === 'output'">
          <!-- 用按钮不用裸 a：没有 href 的 a 键盘够不着，而展开行是唯一能看到建议正文的入口 -->
          <a-button v-if="record.draftId" size="small" type="link" @click="expand(record.id)">
            草稿 #{{ record.draftId }}
          </a-button>
          <a-button v-else-if="record.suggestionJson" size="small" type="link" @click="expand(record.id)">
            查看建议
          </a-button>
          <span v-else class="portal-health-page__muted">{{ PH_DASH }}</span>
        </template>
        <template v-else-if="column.key === 'op'">
          <a-space size="4">
            <a-button
              v-if="record.pageId"
              size="small"
              type="link"
              @click="goEditPage(record.pageId)"
            >
              去修改页面
            </a-button>
            <a-button
              v-else
              size="small"
              type="link"
              @click="goSiteInfo"
            >
              去站点设置
            </a-button>
            <a-button
              v-if="canAskAi(record)"
              size="small"
              type="link"
              :disabled="!aiFixEnabled"
              @click="openAiFix(record)"
            >
              {{ aiFixLabel(record.findingType) }}
            </a-button>
            <a-button
              v-if="record.status === 'open'"
              size="small"
              type="link"
              @click="openDismiss(record)"
            >
              忽略
            </a-button>
            <a-popconfirm v-else title="重新打开后这条会回到待处理，确认？" @confirm="reopen(record.id)">
              <a-button size="small" type="link">重新打开</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>

      <template #expandedRowRender="{ record }">
        <div class="portal-health-page__detail">
          <div>
            <span class="portal-health-page__muted">判重键：</span>{{ record.dedupKey }}
          </div>
          <div>
            <span class="portal-health-page__muted">这类问题怎么处理：</span>{{ typeHint(record.findingType) }}
          </div>
          <div v-if="record.dismissReason">
            <span class="portal-health-page__muted">忽略理由：</span>{{ record.dismissReason }}
          </div>
          <div v-if="record.resolvedAt">
            <span class="portal-health-page__muted">消失于：</span>{{ formatDateTime(record.resolvedAt) }}
          </div>
          <template v-if="record.draftId">
            <a-divider orientation="left" class="portal-health-page__divider">AI 出的改版草稿</a-divider>
            <DraftReviewCard
              v-if="draftsById[record.draftId]"
              :draft="draftsById[record.draftId]"
              :page-id="record.pageId"
              @changed="onDraftChanged(record.draftId)"
            />
            <span v-else-if="!canReviewDrafts" class="portal-health-page__muted">
              草稿 #{{ record.draftId }} 已生成，但看它的内容需要 portal:build:review 权限（当前账号没有）。
            </span>
            <a-spin v-else :spinning="true" size="small" />
          </template>
          <template v-if="record.suggestionJson">
            <a-divider orientation="left" class="portal-health-page__divider">AI 给出的 SEO 建议</a-divider>
            <div v-if="suggestionFailed(record)">
              <a-alert type="error" show-icon message="建议内容读取失败" :description="record.suggestionJson" />
            </div>
            <div v-else class="portal-health-page__suggestion">
              <div v-for="field in suggestionFields(record)" :key="field.label">
                <span class="portal-health-page__muted">{{ field.label }}：</span>{{ field.value || '（空）' }}
                <a-button
                  v-if="field.value"
                  size="small"
                  type="link"
                  @click="copyText(field.value, `${field.label}已复制`)"
                >
                  复制
                </a-button>
              </div>
              <div v-if="suggestionOf(record)?.reason">
                <span class="portal-health-page__muted">依据：</span>{{ suggestionOf(record)?.reason }}
              </div>
              <a-alert
                v-for="(warning, index) in suggestionOf(record)?.warnings || []"
                :key="index"
                type="warning"
                show-icon
                class="portal-health-page__warning"
                :message="warning"
              />
              <div class="portal-health-page__apply">
                <template v-if="appliedOf(record)">
                  <span class="portal-health-page__muted">{{ appliedText(record) }}</span>
                  <a-popconfirm
                    v-if="canManagePages"
                    title="换回那次写入之前的三个值？"
                    ok-text="撤销"
                    cancel-text="先不"
                    @confirm="undoSuggestionApply(record)"
                  >
                    <a-button size="small" :loading="applying === record.id">撤销应用</a-button>
                  </a-popconfirm>
                </template>
                <template v-else-if="canManagePages">
                  <a-popconfirm
                    title="用这段建议覆盖这一页现有的 SEO 三条 meta？"
                    ok-text="应用到页面"
                    cancel-text="先不"
                    @confirm="applySuggestion(record)"
                  >
                    <a-button size="small" :loading="applying === record.id">应用到页面</a-button>
                  </a-popconfirm>
                  <span class="portal-health-page__muted">
                    这一步不烧 Token，也确实会改到已发布页面对外那份 meta；写入前的值会留着，可撤销。
                  </span>
                </template>
                <span v-else class="portal-health-page__muted">
                  当前账号没有 portal:build:manage，只能复制上面三段手工贴到「页面信息」里保存。
                </span>
              </div>
            </div>
          </template>
        </div>
      </template>

      </data-table>

      <!-- 通过项（已消失）默认折叠：异常与通过不再同等权重 -->
      <details v-if="passedFindings.length > 0" class="ph-pass">
        <summary class="ph-pass__summary">通过项（已消失 {{ passedFindings.length }} 条）</summary>
        <ul class="ph-pass__list">
          <li v-for="finding in passedFindings" :key="finding.id">
            <span class="ph-pass__dot" aria-hidden="true"></span>
            <b>{{ typeLabel(finding.findingType) }}</b>
            <span class="ph-pass__page">{{ finding.pageId ? pageTitle(finding.pageId) : '站点级（不针对单个页面）' }}</span>
            <span class="ph-pass__msg">{{ finding.message }}</span>
            <span class="portal-health-page__muted">消失于 {{ formatDateTime(finding.resolvedAt) }}</span>
          </li>
        </ul>
      </details>
    </UiCard>

    <a-modal v-model:open="dismissOpen" title="忽略这条巡检结果" :confirm-loading="saving" @ok="submitDismiss">
      <a-form layout="vertical">
        <a-form-item label="忽略理由" required>
          <a-textarea v-model:value="dismissForm.reason" :rows="3" :maxlength="300" placeholder="为什么不处理它，例如：这条栏目页下周整体改版" />
          <template #extra>不写理由后端不会接受：忽略就是把问题藏起来，得留下是谁的决定。</template>
        </a-form-item>
        <a-form-item>
          <span class="portal-health-page__muted">忽略后这条不会再出现在待处理里；下次扫描若问题还在，也不会自动把它翻回待处理。</span>
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      v-model:open="aiFixOpen"
      :title="aiFixLabel(activeFinding?.findingType)"
      :confirm-loading="saving"
      ok-text="确认并扣配额"
      @ok="submitAiFix"
    >
      <a-spin :spinning="estimating">
        <a-descriptions bordered size="small" :column="1">
          <a-descriptions-item label="这条问题">{{ activeFinding?.message }}</a-descriptions-item>
          <a-descriptions-item label="预计消耗">
            <span v-if="estimate">{{ estimate.estimatedTokens }} Token（当前余额 {{ estimate.remainingTokens }}）</span>
            <span v-else>{{ PH_DASH }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="产出形态">{{ outputShape }}</a-descriptions-item>
        </a-descriptions>
        <a-alert v-if="estimate?.notice" type="warning" show-icon class="portal-health-page__warning" :message="estimate.notice" />
        <!-- 上面那个「预计消耗」是字数除以 4 的下界；notice 那条讲的是受不受理，两件事不合并 -->
        <TokenBasisNote :text="estimate?.tokenBasis" />
        <a-form layout="vertical" class="portal-health-page__confirm">
          <a-form-item>
            <a-checkbox v-model:checked="aiFixForm.confirmed">
              我确认这次调用会扣掉上面的配额，且不会自动改动页面
            </a-checkbox>
          </a-form-item>
        </a-form>
      </a-spin>
    </a-modal>

    <!-- 巡检历史与详情：右侧玻璃抽屉 -->
    <UiDrawer v-model:open="drawerOpen" title="巡检历史与详情" :width="460">
      <section class="ph-drawer">
        <div class="ph-drawer__block">
          <h4 class="ph-drawer__label">当前巡检范围</h4>
          <p class="ph-drawer__text">{{ scopeSummary }}</p>
        </div>
        <div class="ph-drawer__block">
          <h4 class="ph-drawer__label">最近一次巡检回执（本次会话）</h4>
          <dl v-if="latestScan" class="ph-drawer__facts">
            <div><dt>站点</dt><dd>{{ latestScan.siteName || '全部站点' }}</dd></div>
            <div><dt>巡检时间</dt><dd>{{ formatDateTime(latestScan.scannedAt) }}</dd></div>
            <div><dt>扫了页面</dt><dd>{{ latestScan.pagesScanned }} 个</dd></div>
            <div><dt>新增</dt><dd>{{ latestScan.opened }} 条</dd></div>
            <div><dt>复现</dt><dd>{{ latestScan.reconfirmed }} 条</dd></div>
            <div><dt>消失</dt><dd>{{ latestScan.resolved }} 条</dd></div>
            <div><dt>忽略中</dt><dd>{{ latestScan.dismissed }} 条</dd></div>
          </dl>
          <p v-else class="ph-drawer__text ph-drawer__text--muted">
            本次会话还没有手动巡检记录：点右上角「重新巡检」跑一轮，回执会记在这里。
          </p>
        </div>
        <div v-if="scanHistory.length > 0" class="ph-drawer__block">
          <h4 class="ph-drawer__label">本次会话巡检记录</h4>
          <ul class="ph-drawer__history">
            <li v-for="(item, index) in scanHistory" :key="index">
              <b>{{ formatDateTime(item.scannedAt) }}</b>
              <span>
                {{ item.siteName || '全部站点' }} · 扫了 {{ item.pagesScanned }} 个页面，新增 {{ item.opened }}、复现
                {{ item.reconfirmed }}、消失 {{ item.resolved }}
              </span>
            </li>
          </ul>
        </div>
        <div class="ph-drawer__block">
          <h4 class="ph-drawer__label">这批结果详情</h4>
          <dl class="ph-drawer__facts">
            <div><dt>结果条数</dt><dd>{{ findingTotalText }}</dd></div>
            <div><dt>待处理</dt><dd>{{ openCountText }}</dd></div>
            <div><dt>已消失（通过项）</dt><dd>{{ passedFindings.length }} 条</dd></div>
            <div><dt>已忽略</dt><dd>{{ dismissedCount }} 条</dd></div>
          </dl>
        </div>
        <p class="ph-drawer__note">巡检只读页面与内容表，不会改动任何内容；所有计数都来自后端回执，界面不自己拼「已修复」。</p>
      </section>
    </UiDrawer>

    <!-- 检查口径：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="sheetOpen"
      title="检查口径"
      :width="520"
      confirm-text="知道了"
      :show-cancel="false"
      @confirm="sheetOpen = false"
    >
      <section class="ph-sheet">
        <h4 class="ph-drawer__label">这一屏查什么</h4>
        <p class="ph-drawer__text">
          巡检扫的是当前筛选范围内站点的公开页面与内容表，只读不改：只新增或复现待处理项，不会替人改页面。
          「按页面看这一套」只是把当前结果按页面归堆念条数，明细仍在下面逐条摆着。
        </p>
        <h4 class="ph-drawer__label">各类问题与处理口径</h4>
        <dl v-if="typeHintRows.length" class="ph-sheet__types">
          <div v-for="row in typeHintRows" :key="row.key">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.hint }}</dd>
          </div>
        </dl>
        <p v-else class="ph-drawer__text ph-drawer__text--muted">巡检词表还没读到，读不到就不摆口径。</p>
        <h4 class="ph-drawer__label">状态与 AI 出手</h4>
        <p class="ph-drawer__text">
          状态名与「哪类能交给 AI 出手」都来自后端 /portal/health/options：aiFixMode 为 none 的类型只给人工处理入口；
          让 AI 出手前先估算 Token，勾选确认后才会真正调用，且不会自动改动页面。
        </p>
      </section>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  HEALTH_AI_DRAFT,
  HEALTH_AI_NONE,
  portalHealthApi,
  seoSuggestionOf,
  suggestionAppliedOf,
  type HealthEstimate,
  type HealthFinding,
  type HealthOptions,
  type HealthScanResult
} from '../../api/portalHealth'
import { portalPagesApi } from '../../api/portalPages'
import { portalTicketsApi, type RevisionDraft } from '../../api/portalTickets'
import DraftReviewCard from './builder/DraftReviewCard.vue'
import SiteValidationStrip from './SiteValidationStrip.vue'
import { siteApi } from '../../api/workspace'
import { formatDateTime } from '../../utils/format'
import { PH_DASH } from '../../utils/display'
import { describeHttpError } from '../../api/http'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { DownOutlined } from '@ant-design/icons-vue'
import { UiCard, UiStatTile, UiPopover, UiDrawer, UiSheet } from '../../components/ui'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import StatusTag from '../../components/StatusTag.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

/**
 * 门户页面巡检视图（Spec §8.2）。
 *
 * 三条刻意：
 * 1. 类型名、状态名、「这条能不能让 AI 出手」全部来自 `/portal/health/options`。
 *    之前有过一次教训：前端按类型自己硬编码按钮，后端把某个类型改成不烧钱后，
 *    按钮还亮着，点下去只有一个中文错误——所以这里只认 aiFixMode 这一个依据；
 * 2. 页面上没有任何一个入口能改页面内容：这个视图只 import 巡检接口与页面列表接口，
 *    「已修复」这三个字也就无从出现，只有扫描返回的计数；
 * 3. 忽略必须写理由、AI 出手必须先 estimate 再勾确认，和后端判的是同一件事。
 */

const auth = useAuthStore()
const router = useRouter()

/** 每条巡检发现都给一条能直接去改的入口：按页报的去页面搭建那一页，站点级的去站点设置 */
function goEditPage(pageId: number) {
  void router.push({ name: 'workspace-portal-pages', query: { pageId: String(pageId) } })
}

function goSiteInfo() {
  void router.push({ name: 'workspace-portal-site-info' })
}
const options = ref<HealthOptions | null>(null)
const findings = ref<HealthFinding[]>([])
const pages = ref<Array<{ id: number; title: string | null; slug: string | null }>>([])
const sites = ref<Array<{ id: number; name: string }>>([])
const pagesNote = ref('')
/** 这一格这一发没行时的三种念法，各一格：后端答的成因、后端没答、以及这一发读失败 */
const listEmptyLine = ref('')
const listEmptyReason = ref<EmptyReason>(null)
const listReadFailed = ref('')
const loading = ref(false)
const scanning = ref(false)
const saving = ref(false)
const aiFixEnabled = ref(true)
const expandedKeys = ref<number[]>([])
/** 每次读回新结果就换 key，让列表重放入场淡入（新结果覆盖时给一次反馈） */
const listVersion = ref(0)
/** 弹层与抽屉开关：范围 Popover / 巡检历史抽屉 / 检查口径 Sheet */
const scopeOpen = ref(false)
const drawerOpen = ref(false)
const sheetOpen = ref(false)
/**
 * 本次会话里手动巡检的回执。后端这一屏没有单独的「巡检历史」读口，
 * 所以这里只记本次会话真实拿到的 scan 回执，不编造跨会话历史。
 */
const scanHistory = ref<HealthScanResult[]>([])
const latestScan = computed(() => scanHistory.value[0] ?? null)

/**
 * 草稿正文按展开惰性取（GET /portal/drafts/{id}），因为巡检接口本身只带 draftId。
 * 这份草稿不属于任何工单，而工单那条列表接口只按工单查草稿，所以这一页是它唯一的落脚点。
 */
const draftsById = reactive<Record<number, RevisionDraft>>({})
const canReviewDrafts = computed(() => auth.hasPermission('portal:build:review'))

watch(expandedKeys, keys => {
  keys.forEach(key => {
    const finding = findings.value.find(item => item.id === key)
    if (!finding?.draftId || !canReviewDrafts.value || draftsById[finding.draftId]) return
    portalTicketsApi
      .draft(finding.draftId)
      .then(draft => (draftsById[draft.id] = draft))
      .catch(error => message.error((error as Error).message || '草稿内容加载失败'))
  })
})

/** 应用/丢弃之后必须把这份草稿重新取一遍：卡片上的「已应用」判的就是它的 appliedAt */
async function onDraftChanged(draftId: number) {
  delete draftsById[draftId]
  await load()
  expandedKeys.value = expandedKeys.value.length ? [...expandedKeys.value] : expandedKeys.value
}
const route = useRoute()

/** 从待办通知跳过来时带着 siteId，直接按那个站点筛 */
function querySiteId(): number | null {
  const raw = Array.isArray(route.query.siteId) ? route.query.siteId[0] : route.query.siteId
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? num : null
}

const filters = reactive<{ status: string | undefined; type: string | undefined; siteId: number | null }>({
  status: undefined,
  type: undefined,
  siteId: querySiteId()
})

const columns = [
  { title: '编号', dataIndex: 'id', key: 'id', width: 72 },
  { title: '类型', key: 'type', width: 130 },
  { title: '页面', key: 'page', width: 170 },
  { title: '问题', key: 'message', width: 360 },
  { title: '状态', key: 'status', width: 100 },
  { title: '发现时间', key: 'seen', width: 190 },
  { title: 'AI 产出', key: 'output', width: 120 },
  { title: '操作', key: 'op', width: 210, fixed: 'right' as const }
]

const statusOptions = computed(() =>
  Object.entries(options.value?.statuses || {}).map(([value, label]) => ({ value, label }))
)

const typeOptions = computed(() =>
  Object.entries(options.value?.types || {}).map(([value, info]) => ({ value, label: info.label }))
)

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

function typeOf(findingType: string | null | undefined) {
  return findingType ? options.value?.types[findingType] : undefined
}

/** 不认识的类型（库里脏数据或后端加了新类型还没更新词表）原样显示键名，不替后端编中文名 */
function typeLabel(findingType: string | null | undefined): string {
  return typeOf(findingType)?.label || findingType || '未知类型'
}

function typeHint(findingType: string | null | undefined): string {
  return typeOf(findingType)?.hint || '后端未给出这一类的处理说明'
}

function statusLabel(status: string | null | undefined): string {
  return options.value?.statuses[status || ''] || status || '未知'
}

function aiFixModeOf(findingType: string | null | undefined): string {
  return typeOf(findingType)?.aiFixMode || HEALTH_AI_NONE
}

function aiFixLabel(findingType: string | null | undefined): string {
  return aiFixModeOf(findingType) === HEALTH_AI_DRAFT ? '让 AI 出改版草稿' : '让 AI 出 SEO 建议'
}

/**
 * 「让 AI 出手」这个按钮什么时候该存在。最后一句「已经出过产出就不再给入口」与服务端 aiFix 里的
 * 判定是同一条：SEO 建议按 findingId 判重扣费，再点一次会真烧 token 而账面不再扣；草稿再出一份
 * 会让上一份从这一行上脱落，变成看不见但仍然可应用的行。已有的产出在「AI 产出」那一列点得开。
 */
function canAskAi(record: HealthFinding): boolean {
  return aiFixModeOf(record.findingType) !== HEALTH_AI_NONE
    && record.status === 'open'
    && !record.draftId
    && !record.suggestionJson
}

function pageTitle(pageId: number): string {
  const page = pages.value.find(item => item.id === pageId)
  if (!page) return `页面 #${pageId}`
  return `${page.title || page.slug || '未命名页面'}（#${pageId}）`
}

/**
 * 设计文档 §6 那句「按页面分组列」：只把当前这批结果按页归堆念一遍条数，
 * 明细仍在下面那张表里逐条摆着——归堆不改计数，也不替后端把 open/fixed 归纳成「能不能交付」。
 */
const groupByPage = computed(() => {
  const buckets = new Map<string, { key: string; label: string; count: number }>()
  for (const finding of findings.value) {
    const pageId = finding.pageId
    const key = pageId === null || pageId === undefined ? 'site' : `page-${pageId}`
    const label = pageId === null || pageId === undefined ? '站点级（不针对单页）' : pageTitle(pageId)
    const bucket = buckets.get(key)
    if (bucket) bucket.count += 1
    else buckets.set(key, { key, label, count: 1 })
  }
  return [...buckets.values()].sort((a, b) => b.count - a.count)
})

// ---------------- 顶部状态卡 / 范围 Popover / 抽屉与 Sheet 的派生读数 ----------------

const findingTotal = computed(() => findings.value.length)
const findingTotalText = computed(() => (listReadFailed.value ? PH_DASH : String(findingTotal.value)))
const openCount = computed(() => findings.value.filter(item => item.status === 'open').length)
const openCountText = computed(() => (listReadFailed.value ? PH_DASH : String(openCount.value)))
const dismissedCount = computed(() => findings.value.filter(item => item.status === 'dismissed').length)
/** 通过项 = 后端回执里已经消失（resolved）的那些；默认折叠，不和异常同等权重 */
const passedFindings = computed(() => findings.value.filter(item => item.status === 'resolved'))

const healthTone = computed(() => {
  if (listReadFailed.value) return 'danger'
  if (loading.value && findingTotal.value === 0) return 'muted'
  if (listEmptyReason.value === 'NOT_VISIBLE') return 'muted'
  if (openCount.value > 0) return 'danger'
  if (findingTotal.value > 0 || listEmptyReason.value === 'NONE') return 'ready'
  return 'muted'
})

const healthHeadline = computed(() => {
  if (listReadFailed.value) return '这一发读失败'
  if (loading.value && findingTotal.value === 0) return '正在读取巡检结果…'
  if (listEmptyReason.value === 'NOT_VISIBLE') return '这一档读不到'
  if (openCount.value > 0) return `异常 ${openCount.value} 项`
  if (findingTotal.value > 0) return `共 ${findingTotal.value} 项，没有待处理项`
  if (listEmptyReason.value === 'NONE') return '这一档没有巡检结果'
  return '这一格没有结果（后端没回是哪一种空）'
})

const healthValue = computed(() => {
  if (listReadFailed.value) return '读失败'
  if (loading.value && findingTotal.value === 0) return '读取中'
  if (listEmptyReason.value === 'NOT_VISIBLE') return '读不到'
  if (openCount.value > 0) return '异常'
  if (findingTotal.value > 0 || listEmptyReason.value === 'NONE') return '无待处理'
  return '待确认'
})

const healthHint = computed(() => {
  if (listReadFailed.value) return '列表这一发没读上来'
  if (listEmptyReason.value === 'NOT_VISIBLE') return '当前身份读不到这一档'
  if (loading.value && findingTotal.value === 0) return '正在读当前筛选下的巡检结果'
  if (openCount.value > 0) return `待处理 ${openCount.value} 项，共 ${findingTotal.value} 项`
  if (listEmptyReason.value === 'NONE') return '后端答这一档查过了'
  if (findingTotal.value > 0) return '这批结果里没有待处理项'
  return '后端未回是哪一种空'
})

const healthDesc = computed(() => {
  if (listReadFailed.value) return '下面不摆成「这个站是健康的」，请点「刷新」重试。'
  if (loading.value && findingTotal.value === 0) return '正在读当前筛选范围内的巡检结果。'
  if (listEmptyReason.value === 'NOT_VISIBLE') return '这一档读不到，界面不替它猜成「没有」。'
  if (openCount.value > 0) {
    return `当前筛选下共 ${findingTotal.value} 项，其中 ${openCount.value} 项待处理；逐条处理后重新巡检。`
  }
  if (findingTotal.value > 0) return `当前筛选下共 ${findingTotal.value} 项，没有待处理项。`
  if (listEmptyReason.value === 'NONE') return '后端答这一档查过了，一条都没有。'
  return '后端没回是哪一种空，界面不替它猜。'
})

const pageSummary = computed(() => {
  if (listReadFailed.value) return `巡检结果读失败：${listReadFailed.value}`
  if (loading.value && findingTotal.value === 0) return '正在读取巡检结果…'
  if (openCount.value > 0) {
    const scanPart = latestScan.value ? ` · 上次巡检 ${formatDateTime(latestScan.value.scannedAt)}` : ''
    return `共 ${findingTotal.value} 项巡检结果，${openCount.value} 项待处理${scanPart}`
  }
  if (findingTotal.value > 0) return `共 ${findingTotal.value} 项巡检结果，暂无待处理项`
  return '当前筛选下暂无待处理巡检项'
})

const scopeSiteText = computed(() => {
  if (filters.siteId === null) return '全部可见站点'
  const matched = siteOptions.value.find(option => option.value === filters.siteId)
  return matched?.label || `站点 #${filters.siteId}`
})
const scopeStatusText = computed(() => (filters.status ? statusLabel(filters.status) : '待处理（默认）'))
const scopeTypeText = computed(() => (filters.type ? typeLabel(filters.type) : '全部类型'))
const scopeSummary = computed(() => `${scopeSiteText.value} · ${scopeStatusText.value}`)
const hasActiveFilter = computed(() => !!filters.status || !!filters.type || filters.siteId !== null)

function resetScope() {
  filters.status = undefined
  filters.type = undefined
  filters.siteId = null
  scopeOpen.value = false
  void load()
}

const lastScanText = computed(() =>
  latestScan.value ? formatDateTime(latestScan.value.scannedAt).slice(5) : PH_DASH
)
const lastScanHint = computed(() =>
  latestScan.value
    ? `${latestScan.value.siteName || '全部站点'} · 扫了 ${latestScan.value.pagesScanned} 个页面`
    : '本次会话还没点过重新巡检'
)

/** 检查口径 Sheet 里逐类念后端给的修法说明，不在前端抄第二份 */
const typeHintRows = computed(() =>
  Object.entries(options.value?.types || {}).map(([key, info]) => ({
    key,
    label: info.label || key,
    hint: info.hint || '后端未给出这一类的处理说明'
  }))
)

function suggestionOf(finding: HealthFinding) {
  return seoSuggestionOf(finding)
}

/** 有建议却解析不出来：显式报错，不能当成「没有建议」静默藏起来 */
function suggestionFailed(finding: HealthFinding): boolean {
  return !!finding.suggestionJson && !seoSuggestionOf(finding)
}

function suggestionFields(finding: HealthFinding): Array<{ label: string; value: string }> {
  const suggestion = seoSuggestionOf(finding)
  if (!suggestion) return []
  return [
    { label: 'seoTitle', value: String(suggestion.seoTitle ?? '') },
    { label: 'seoDescription', value: String(suggestion.seoDescription ?? '') },
    { label: 'seoKeywords', value: String(suggestion.seoKeywords ?? '') }
  ]
}

function expand(id: number) {
  expandedKeys.value = expandedKeys.value.includes(id)
    ? expandedKeys.value.filter(key => key !== id)
    : [...expandedKeys.value, id]
}

async function copyText(text: string, okMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    message.success(okMessage)
  } catch {
    message.error('浏览器不允许写入剪贴板，请手动选中复制')
  }
}

async function load() {
  loading.value = true
  listReadFailed.value = ''
  listEmptyLine.value = ''
  listEmptyReason.value = null
  try {
    const read = await portalHealthApi.findings({
      siteId: filters.siteId,
      status: filters.status,
      type: filters.type
    })
    findings.value = read?.records || []
    listEmptyLine.value = read?.emptyLine || ''
    listEmptyReason.value = asEmptyReason(read?.emptyReason)
  } catch (error) {
    // 读失败与「这一档没有」是两件事：旧行要清掉，否则界面一边摆着上一发的行、一边念「读失败」
    findings.value = []
    listReadFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
    listVersion.value += 1
  }
}

async function runScan() {
  scanning.value = true
  try {
    const result = await portalHealthApi.scan(filters.siteId)
    scanHistory.value = [result, ...scanHistory.value].slice(0, 20)
    // 结论只有这四个数，都是从后端响应里抄的：扫描不改内容，所以这里没有任何「已修复」的说法
    message.success(
      `巡检完成：扫了 ${result.pagesScanned} 个页面，新增 ${result.opened} 条、复现 ${result.reconfirmed} 条、` +
        `消失 ${result.resolved} 条（忽略中的 ${result.dismissed} 条）`
    )
    await load()
  } catch (error) {
    message.error((error as Error).message || '巡检失败')
  } finally {
    scanning.value = false
  }
}

/**
 * 摘要条上「现在重查一遍」落账之后重新拉一次清单：校验那一跑合并进 portal_health_finding 的
 * 就是下面这些行（跨页那三条也在里面），界面不自己把回执里的条数拼成一张表。
 */
async function onValidated() {
  await load()
}

// ---------------- 忽略 ----------------
const dismissOpen = ref(false)
const activeFinding = ref<HealthFinding | null>(null)
const dismissForm = reactive({ reason: '' })

function openDismiss(finding: HealthFinding) {
  activeFinding.value = finding
  dismissForm.reason = ''
  dismissOpen.value = true
}

async function submitDismiss() {
  const finding = activeFinding.value
  if (!finding) return
  if (!dismissForm.reason.trim()) {
    message.warning('请写清忽略理由')
    return
  }
  saving.value = true
  try {
    await portalHealthApi.dismiss(finding.id, dismissForm.reason.trim())
    dismissOpen.value = false
    message.success('已忽略')
    await load()
  } catch (error) {
    message.error((error as Error).message || '忽略失败')
  } finally {
    saving.value = false
  }
}

async function reopen(id: number) {
  try {
    await portalHealthApi.reopen(id)
    message.success('已重新打开')
    await load()
  } catch (error) {
    message.error((error as Error).message || '重新打开失败')
  }
}

// ---------------- 把建议写进页面（Q5：零复制粘贴） ----------------

const applying = ref<number | null>(null)
/** 「应用到页面」真的改 portal_page 的结构与 meta，后端那一发挂的还是建设码 */
const canManagePages = computed(() => auth.hasPermission('portal:build:manage'))
/** 页面下拉只是读清单：Q-P7-3 之后读页挂 portal:page:manage，不再是建设码 */
const canReadPages = computed(() => auth.hasPermission('portal:page:manage'))

function appliedOf(finding: HealthFinding) {
  return suggestionAppliedOf(finding)
}

/** 那句话整句在这里拼：模板里对可能为 null 的对象做属性链，类型检查只会逼着写一堆断言 */
function appliedText(finding: HealthFinding): string {
  const applied = suggestionAppliedOf(finding)
  if (!applied) return ''
  const who = applied.by ? `由 ${applied.by} ` : ''
  return `已于 ${who}${formatDateTime(applied.at)} 写进这一页的元信息。下次巡检若这条 meta 还在，这一条会自动变成「已消失」。`
}

/**
 * 应用与撤销共用一个收尾：都重新拉一次列表。
 * 后端在那一步改的是 portal_page，而这一行的 applied 节点是它写完才挂上的，
 * 本地拼一份「看起来已应用」的状态只会让界面和库里两个真相。
 */
async function submitApply(finding: HealthFinding, undo: boolean) {
  applying.value = finding.id
  try {
    if (undo) await portalHealthApi.undoApply(finding.id, true)
    else await portalHealthApi.applySuggestion(finding.id, true)
    message.success(undo ? '已换回应用前的元信息' : '已写入这一页的元信息')
    await load()
  } catch (error) {
    message.error((error as Error).message || (undo ? '撤销失败' : '应用失败'))
  } finally {
    applying.value = null
  }
}

const applySuggestion = (finding: HealthFinding) => submitApply(finding, false)
const undoSuggestionApply = (finding: HealthFinding) => submitApply(finding, true)

// ---------------- AI 出手 ----------------
const aiFixOpen = ref(false)
const estimating = ref(false)
const estimate = ref<HealthEstimate | null>(null)
const aiFixForm = reactive({ confirmed: false })

const outputShape = computed(() => {
  if (!estimate.value) return '—'
  return estimate.value.aiFixMode === HEALTH_AI_DRAFT
    ? '页面改版草稿：产出后展开这一行看字段级 diff，确认无误再点「应用到页面」（这份草稿会立刻占掉页面新版本，可回滚）'
    : '一段 SEO 建议：写在这条巡检结果上，展开这一行点「应用到页面」才写进元信息（页面在这一点之前没被动过）'
})

async function openAiFix(finding: HealthFinding) {
  activeFinding.value = finding
  estimate.value = null
  aiFixForm.confirmed = false
  aiFixOpen.value = true
  estimating.value = true
  try {
    // 先估算：这一步一次模型都不调，只是把「大概花多少、开关开没开」摆出来
    estimate.value = await portalHealthApi.estimate(finding.id)
    aiFixEnabled.value = estimate.value.aiFixEnabled
  } catch (error) {
    message.error((error as Error).message || '预估失败')
  } finally {
    estimating.value = false
  }
}

async function submitAiFix() {
  const finding = activeFinding.value
  if (!finding) return
  if (!aiFixForm.confirmed) {
    message.warning('请先确认这次调用会扣配额')
    return
  }
  saving.value = true
  try {
    const updated = await portalHealthApi.aiFix(finding.id, true)
    aiFixOpen.value = false
    if (updated.draftId) {
      message.success(`草稿 #${updated.draftId} 已生成，这条仍是待处理——页面没有被动过`)
    } else if (updated.suggestionJson) {
      message.success('建议已写在这条结果上，展开这一行可点「应用到页面」（页面没有被动过）')
    } else {
      message.warning('这次没有产出可用结果，原因见后端返回')
    }
    await load()
    // 结果就写在这条 finding 上，展开它才有下一步（应用/复制），不然人还得自己找那一行
    expandedKeys.value = Array.from(new Set([...expandedKeys.value, finding.id]))
  } catch (error) {
    // 被门禁拦下时后端给的是中文原因，且这一条不扣配额
    message.error((error as Error).message || 'AI 处理失败')
  } finally {
    saving.value = false
  }
}

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

onMounted(async () => {
  const card = ROBOT_PAGE_CARDS['portal.health.intro']
  robot.announce(
    {
      key: 'portal.health.intro',
      category: 'scope',
      text: card.text,
      detail: card.detail,
      once: 'session'
    },
    { ready: true }
  )
  try {
    options.value = await portalHealthApi.options()
  } catch (error) {
    message.error((error as Error).message || '巡检词表加载失败')
  }
  // 页面下拉走 portal:page:manage（Q-P7-3：读页不再是建设码），站点下拉走 /api/admin/sites 那棵 portal:build:manage。
  // 这一页按 portal:build:health 放行，两码都可能缺，所以分开判、分开说：
  // 缺的东西如实写在这一格里，而不是报成「巡检词表加载失败」。
  if (canReadPages.value) {
    try {
      const pageList = await portalPagesApi.list()
      pages.value = (pageList.records || []).map(page => ({ id: page.id, title: page.title, slug: page.slug }))
    } catch (error) {
      message.error((error as Error).message || '页面列表加载失败')
    }
  }
  if (canManagePages.value) {
    try {
      const siteList = await siteApi.list({ scope: 'content' })
      sites.value = (siteList || []).map(site => ({ id: site.id, name: site.name }))
    } catch {
      // 站点下拉只是给超管筛选用，拿不到就把这一格留空，不让它把整页变成错误态
    }
  }
  const missing: string[] = []
  if (!canReadPages.value) {
    missing.push('portal:page:manage（读不到页面清单）')
  }
  if (!canManagePages.value) {
    missing.push('portal:build:manage（读不到站点清单）')
  }
  if (missing.length) {
    pagesNote.value = `这个账号缺 ${missing.join('、')}：按页面/站点筛选用不了，巡检结果与 AI 处理照常`
  }
  await load()
})
</script>

<style scoped>
.portal-health-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap, 14px);
  width: 100%;
  min-width: 0;
}

.portal-health-page :deep(.page-title) {
  margin-bottom: 0;
}

/* ── 顶部工具栏（玻璃只用于这里的浮层触发器与按钮） ── */
.portal-health-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg, rgba(246, 246, 248, 0.72));
  border: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: var(--ui-radius-btn, 7px);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur, 22px)) saturate(var(--ui-glass-nav-saturate, 160%));
  backdrop-filter: blur(var(--ui-glass-nav-blur, 22px)) saturate(var(--ui-glass-nav-saturate, 160%));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1));
}

.glass-control:hover {
  background: var(--ui-control-bg, #ffffff);
}

.glass-control:active {
  transform: scale(0.97);
}

.glass-control:focus-visible {
  outline: 3px solid var(--ui-accent, #0071ec);
  outline-offset: 2px;
}

.glass-control__label {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.glass-control__chev {
  flex: none;
  font-size: 10px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.glass-control__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ui-accent-text, #0062ce);
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border-radius: var(--ui-radius-pill, 999px);
  font-variant-numeric: tabular-nums;
}

/* ── 范围 Popover 面板 ── */
.ph-scope {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px 10px;
}

.ph-scope__title {
  margin: 0 0 4px;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.ph-scope__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: var(--ui-font-caption, 12.5px);
}

.ph-scope__row span {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.ph-scope__row b {
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  text-align: right;
}

.ph-scope__note {
  margin: 6px 0 0;
  padding-top: 6px;
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.ph-scope__reset {
  align-self: flex-start;
  margin-top: 6px;
  height: 26px;
  padding: 0 10px;
  font-family: inherit;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-accent-text, #0062ce);
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  border: 0;
  border-radius: var(--ui-radius-btn, 7px);
  cursor: pointer;
  transition: background var(--ui-dur-fast, 0.16s) ease;
}

.ph-scope__reset:hover:not(:disabled) {
  background: var(--ui-fill, rgba(120, 120, 128, 0.12));
}

.ph-scope__reset:disabled {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  background: transparent;
  cursor: not-allowed;
}

.ph-scope__reset:focus-visible {
  outline: 3px solid var(--ui-accent, #0071ec);
  outline-offset: 2px;
}

/* ── 顶部纯白状态卡 ── */
.ph-status__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  width: 100%;
}

.ph-status__summary {
  min-width: 0;
}

.ph-status__headline {
  margin: 0;
  font-size: var(--ui-font-metric, 22px);
  font-weight: var(--ui-font-metric-weight, 650);
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ui-label, #1d1d1f);
}

.ph-status__headline.is-danger {
  color: var(--ui-danger-text, #d70015);
}

.ph-status__headline.is-ready {
  color: var(--ui-green-text, #1f7a36);
}

.ph-status__headline.is-muted {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.ph-status__desc {
  margin: 4px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.ph-status__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
}

.ph-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.ph-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.portal-health-page__filter-label {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
}

.portal-health-page__capability,
.portal-health-page__notice {
  margin-bottom: 0;
}

.portal-health-page__muted {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-health-page__grouping {
  margin: 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
}

.portal-health-page__grouping b {
  color: var(--ui-label, #1d1d1f);
  font-weight: 600;
}

.portal-health-page__group-item {
  margin-right: 10px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

/* ── 列表卡 ── */
.ph-list__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.ph-list__titles {
  min-width: 0;
}

.ph-list__title {
  margin: 0;
  font-size: var(--ui-font-section-title, 16px);
  font-weight: var(--ui-font-section-title-weight, 600);
  letter-spacing: -0.015em;
  color: var(--ui-label, #1d1d1f);
}

.ph-list__sub {
  margin: 3px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

.ph-list__count {
  flex: none;
  padding: 2px 9px;
  font-size: var(--ui-font-micro, 11.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-pill, 999px);
  font-variant-numeric: tabular-nums;
}

.ph-list__table {
  animation: phListFade 0.32s ease both;
}

@keyframes phListFade {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.ph-list :deep(.ant-table) {
  background: transparent;
  font-size: var(--ui-font-body, 13px);
}

.ph-list :deep(.ant-table-thead > tr > th) {
  background: var(--ui-surface-subtle, #f7f8fb) !important;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73)) !important;
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.ph-list :deep(.ant-table-tbody > tr > td) {
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  color: var(--ui-label, #1d1d1f);
}

.ph-list :deep(.ant-table-tbody > tr:hover > td) {
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08)) !important;
}

/* 后端那句成因下面的这一行：怎么让这里有行，是这一屏自己的下一步 */
.portal-health-page__empty-howto {
  margin: 6px 0 0;
  text-align: center;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.portal-health-page__message {
  white-space: pre-wrap;
}

.portal-health-page__detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--ui-font-caption, 12.5px);
}

.portal-health-page__suggestion {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.portal-health-page__divider {
  margin: 8px 0;
}

.portal-health-page__apply {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.portal-health-page__warning,
.portal-health-page__confirm {
  margin-top: 8px;
}

/* ── 通过项（默认折叠） ── */
.ph-pass {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.ph-pass__summary {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  cursor: pointer;
  list-style: none;
}

.ph-pass__summary::-webkit-details-marker {
  display: none;
}

.ph-pass__summary::before {
  content: '▸';
  display: inline-block;
  margin-right: 6px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  transition: transform var(--ui-dur-fast, 0.16s) ease;
}

.ph-pass[open] .ph-pass__summary::before {
  transform: rotate(90deg);
}

.ph-pass__summary:focus-visible {
  outline: 3px solid var(--ui-accent, #0071ec);
  outline-offset: 2px;
  border-radius: var(--ui-radius-sm, 6px);
}

.ph-pass__list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ph-pass__list li {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  padding: 8px 10px;
  font-size: var(--ui-font-caption, 12.5px);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-surface-subtle, #f7f8fb);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-sm, 6px);
}

.ph-pass__list b {
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.ph-pass__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-green-text, #1f7a36);
}

.ph-pass__page {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.ph-pass__msg {
  color: var(--ui-label, #1d1d1f);
}

/* ── 抽屉与 Sheet 内容 ── */
.ph-drawer,
.ph-sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ph-drawer__block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ph-drawer__label {
  margin: 0;
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.ph-drawer__text {
  margin: 0;
  font-size: var(--ui-font-body, 13px);
  line-height: 1.55;
  color: var(--ui-label, #1d1d1f);
}

.ph-drawer__text--muted,
.ph-drawer__note {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.55;
}

.ph-drawer__note {
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.ph-drawer__facts {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ph-drawer__facts > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: var(--ui-font-caption, 12.5px);
}

.ph-drawer__facts dt {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.ph-drawer__facts dd {
  margin: 0;
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.ph-drawer__history {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ph-drawer__history li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-sm, 6px);
}

.ph-drawer__history b {
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.ph-sheet__types {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ph-sheet__types > div {
  padding: 8px 10px;
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-sm, 6px);
}

.ph-sheet__types dt {
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 600;
  color: var(--ui-label, #1d1d1f);
}

.ph-sheet__types dd {
  margin: 2px 0 0;
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.5;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
}

@media (max-width: 900px) {
  .ph-stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .ph-list__table {
    animation: none;
  }

  .glass-control,
  .ph-scope__reset {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .glass-control {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
