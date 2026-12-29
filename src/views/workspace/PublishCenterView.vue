<template>
  <div class="publish-center-page">
    <PageTitle />
    <!-- 发布候选 / 队列 / 记录都按客户分开存：平台档（超管没选客户）不发请求、写口全灰。
         这是前置条件，按 B 类改内联（SPEC-UI-11）。 -->
    <p v-if="isPlatformMode" class="scope-hint">
      发布候选、待发布队列与发布记录都按客户分开：请先在右上角切到「客户」并选一家，再读、再发。平台档这里不发业务请求。
    </p>
    <a-row :gutter="16" class="stat-row">
      <!-- 统计那一发没答回来时摆 `—` 不摆 0：0 说的是「查过了，结果就是空」，而那一发根本没答
           （M-P79，与 M-P77 聚类那一屏同一个缺陷形状）。 -->
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card stat-card--wait" hoverable @click="filterQueue('pending')">
          <a-statistic title="队列待发布" :value="queueCardsUnreadable ? '—' : queueStats.pending" />
        </a-card>
      </a-col>
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card stat-card--info" hoverable @click="filterQueue('publishing')">
          <a-statistic title="发布中" :value="queueCardsUnreadable ? '—' : queueStats.publishing" />
        </a-card>
      </a-col>
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card stat-card--fail" hoverable @click="filterQueue('failed')">
          <a-statistic title="发布失败" :value="queueCardsUnreadable ? '—' : queueStats.failed" />
        </a-card>
      </a-col>
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card">
          <a-statistic title="今日队列完成" :value="queueCardsUnreadable ? '—' : queueStats.todayPublished" />
        </a-card>
      </a-col>
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card stat-card--success" hoverable @click="filterRecords('success')">
          <a-statistic title="发布记录成功" :value="recordCardsUnreadable ? '—' : recordStats.successCount" />
        </a-card>
      </a-col>
      <a-col :xs="12" :sm="8" :md="4">
        <a-card class="stat-card stat-card--success">
          <a-statistic
            title="成功率"
            :value="recordCardsUnreadable ? '—' : recordStats.successRate"
            :suffix="recordCardsUnreadable ? '' : '%'"
            :precision="2"
          />
        </a-card>
      </a-col>
    </a-row>

    <a-card :bordered="false">
      <a-tabs v-model:activeKey="activeTab" @change="handleTabChange">
        <!-- ===================== 发布候选 ===================== -->
        <a-tab-pane key="candidates" tab="发布候选">
          <FilterBar class="toolbar">
            <!-- 发布口径（哪些能发、排期怎么执行）已搬进引导机器人：首访说一句，全文留在页头问号里 -->
            <template #actions>
              <a-space>
                <a-button :disabled="!selectedArticleIds.length || isPlatformMode" @click="openScheduleModal(selectedArticleIds)">
                  <template #icon><ClockCircleOutlined /></template>
                  批量定时发布{{ selectedArticleIds.length ? `(${selectedArticleIds.length})` : '' }}
                </a-button>
                <a-popconfirm
                  title="确定立即发布选中的文章吗？"
                  :disabled="!selectedArticleIds.length || isPlatformMode"
                  @confirm="batchPublishNow"
                >
                  <a-button type="primary" :disabled="submitting || !selectedArticleIds.length || isPlatformMode" :loading="submitting">
                    <template #icon><SendOutlined /></template>
                    批量立即发布
                  </a-button>
                </a-popconfirm>
              </a-space>
            </template>
          </FilterBar>

          <DataTable
            :scroll="{ x: 'max-content' }"
            row-key="id"
            :columns="candidateColumns"
            :data-source="candidates"
            :loading="candidateLoading"
            :pagination="candidatePagination"
            :row-selection="{ selectedRowKeys: selectedArticleIds, onChange: onArticleSelect }"
            @change="handleCandidateTableChange"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'title'">
                <a @click="viewArticle(record.id)">{{ record.title || '(无标题)' }}</a>
              </template>
              <template v-else-if="column.key === 'status'">
                <a-tag :color="articleStatusMeta(record.status).color">
                  {{ articleStatusMeta(record.status).label }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-space size="small">
                  <a-popconfirm title="立即发布该文章？" :disabled="isPlatformMode" @confirm="publishNow(record)">
                    <a-button type="link" size="small" :disabled="isPlatformMode" :loading="publishGuard.pending.value">立即发布</a-button>
                  </a-popconfirm>
                  <a-button type="link" size="small" :disabled="isPlatformMode" @click="openScheduleModal([record.id])">定时发布</a-button>
                  <a-button type="link" size="small" @click="viewArticle(record.id)">查看</a-button>
                </a-space>
              </template>
            </template>
            <template #emptyText>
              <!-- 这一格以前钉的是界面自己编的一句现成话，于是后端答「这一档读不到」「这一发读失败」
                   时界面照样念成「这一档没有」。哪一种空由后端答，界面逐字念（M-P79）。
                   「真的没有」那一档才摆那颗跳转按钮——读不到与翻过头都不是说「这一档还空着」。 -->
              <empty-list-hint
                :loading="candidateLoading"
                :read-failed="candidateReadFailed"
                :retry="loadCandidates"
                :empty-line="candidateEmptyLine"
                :empty-reason="candidateEmptyReason"
                can-create
                create-label="去审核管理通过文章"
                @create="goReview"
              />
            </template>
          </DataTable>
        </a-tab-pane>

        <!-- ===================== 待发布队列 ===================== -->
        <a-tab-pane key="queue" tab="待发布队列">
          <FilterBar class="toolbar">
            <a-form-item label="状态">
              <a-select
                v-model:value="queueQuery.status"
                placeholder="全部状态"
                allow-clear
                style="width: 150px"
                :options="queueStatusOptions"
                @change="loadQueue"
              />
            </a-form-item>
            <a-form-item label="标题">
              <a-input
                v-model:value="queueQuery.keyword"
                placeholder="搜索文章标题"
                allow-clear
                style="width: 220px"
                @press-enter="searchQueue"
              />
            </a-form-item>
            <template #actions>
              <a-space>
                <a-button @click="searchQueue">
                  <template #icon><SearchOutlined /></template>
                  搜索
                </a-button>
                <a-button @click="resetQueueQuery">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
                <a-button @click="refreshAll">
                  <template #icon><SyncOutlined /></template>
                  刷新
                </a-button>
              </a-space>
            </template>
          </FilterBar>

          <DataTable
            :scroll="{ x: 'max-content' }"
            row-key="id"
            :columns="queueColumns"
            :data-source="queueList"
            :loading="queueLoading"
            :pagination="queuePagination"
            @change="handleQueueTableChange"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'title'">
                <a @click="viewArticle(record.articleId)">{{ record.title || `文章 #${record.articleId}` }}</a>
              </template>
              <template v-else-if="column.key === 'platform'">
                <a-tag v-if="record.platform" color="blue">{{ record.platform }}</a-tag>
                <span v-else class="muted">未配置站点</span>
              </template>
              <template v-else-if="column.key === 'status'">
                <a-tag :color="queueStatusMeta(record.status).color">
                  {{ queueStatusMeta(record.status).label }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'priority'">
                <div class="priority-display">
                  <a-rate :value="record.priority" :count="10" disabled allow-half />
                  <span class="priority-value">{{ record.priority ?? '-' }}</span>
                </div>
              </template>
              <template v-else-if="column.key === 'scheduledTime'">
                {{ formatDateTime(record.scheduledTime) }}
              </template>
              <template v-else-if="column.key === 'publishTime'">
                {{ formatDateTime(record.publishTime) }}
              </template>
              <template v-else-if="column.key === 'errorMessage'">
                <a-tooltip v-if="record.errorMessage" :title="record.errorMessage">
                  <span class="error-text">{{ record.errorMessage }}</span>
                </a-tooltip>
                <span v-else class="muted">-</span>
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-space size="small">
                  <a-popconfirm
                    v-if="isQueueRetryable(record.status)"
                    title="立即执行这条队列任务？"
                    :disabled="isPlatformMode"
                    @confirm="runQueueItem(record)"
                  >
                    <a-button type="link" size="small" :disabled="isPlatformMode" :loading="publishGuard.pending.value">立即发布</a-button>
                  </a-popconfirm>
                  <a-button
                    v-if="record.status === 'pending'"
                    type="link"
                    size="small"
                    :disabled="isPlatformMode"
                    @click="openPriorityModal(record)"
                  >
                    改优先级
                  </a-button>
                  <a-popconfirm
                    v-if="record.status === 'pending' || record.status === 'publishing'"
                    title="取消后文章回到「审核通过」，可重新发布。确定取消？"
                    :disabled="isPlatformMode"
                    @confirm="cancelQueueItem(record)"
                  >
                    <a-button type="link" size="small" danger :disabled="isPlatformMode">取消</a-button>
                  </a-popconfirm>
                  <a-popconfirm
                    v-if="isQueueDeletable(record.status)"
                    title="删除这条队列记录？"
                    :disabled="isPlatformMode"
                    @confirm="removeQueueItem(record)"
                  >
                    <a-button type="link" size="small" danger :disabled="isPlatformMode" :loading="publishGuard.pending.value">删除</a-button>
                  </a-popconfirm>
                </a-space>
              </template>
            </template>
            <template #emptyText>
              <!-- 这一格以前钉的是界面自己编的一句现成话，于是后端答「这一档读不到」
                   「这一页翻过了头」时界面照样念成「队列是空的」。哪一种空由后端答，界面逐字念（M-P80）。
                   这一屏没有「新建队列任务」这个动作（任务是「发布候选」那一屏排进来的），所以不摆那颗按钮。
                   注：这一句注释里不许抄那四个字，模板注释会被测试的 html() 读到并当成界面真渲染过。 -->
              <empty-list-hint
                :loading="queueLoading"
                :read-failed="queueReadFailed"
                :retry="loadQueue"
                :empty-line="queueEmptyLine"
                :empty-reason="queueEmptyReason"
              />
            </template>
          </DataTable>
        </a-tab-pane>

        <!-- ===================== 发布记录 ===================== -->
        <a-tab-pane key="records" tab="发布记录">
          <FilterBar class="toolbar">
            <a-form-item label="结果">
              <a-select
                v-model:value="recordQuery.status"
                placeholder="全部结果"
                allow-clear
                style="width: 150px"
                :options="jobStatusOptions"
                @change="loadRecords"
              />
            </a-form-item>
            <template #actions>
              <a-space>
                <a-button @click="resetRecordQuery">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
                <a-button @click="refreshAll">
                  <template #icon><SyncOutlined /></template>
                  刷新
                </a-button>
              </a-space>
            </template>
          </FilterBar>

          <DataTable
            :scroll="{ x: 'max-content' }"
            row-key="id"
            :columns="recordColumns"
            :data-source="recordList"
            :loading="recordLoading"
            :pagination="recordPagination"
            @change="handleRecordTableChange"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'title'">
                <a @click="viewArticle(record.articleId)">{{ record.title || `文章 #${record.articleId}` }}</a>
              </template>
              <template v-else-if="column.key === 'status'">
                <a-tag :color="jobStatusMeta(record.status).color">
                  {{ jobStatusMeta(record.status).label }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'dryRun'">
                <a-tag v-if="record.dryRun">试运行</a-tag>
                <span v-else class="muted">-</span>
              </template>
              <template v-else-if="column.key === 'outputPath'">
                <span v-if="record.outputPath" class="mono">{{ record.outputPath }}</span>
                <span v-else class="muted">-</span>
              </template>
              <template v-else-if="column.key === 'errorMessage'">
                <a-tooltip v-if="record.errorMessage" :title="record.errorMessage">
                  <span class="error-text">{{ record.errorMessage }}</span>
                </a-tooltip>
                <span v-else class="muted">-</span>
              </template>
              <template v-else-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
              <template v-else-if="column.key === 'finishedAt'">
                {{ formatDateTime(record.finishedAt) }}
              </template>
            </template>
            <template #emptyText>
              <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这一家没发过东西」，
                   「读不到」与「真的没有」必须由后端答，界面不改写。
                   这一屏没有「新建发布记录」这个动作（记录是发布动作产生的），所以不摆新建按钮。 -->
              <empty-list-hint
                :loading="recordLoading"
                :read-failed="recordReadFailed"
                :retry="loadRecords"
                :empty-line="recordEmptyLine"
                :empty-reason="recordEmptyReason"
              />
            </template>
          </DataTable>
        </a-tab-pane>

        <!-- 发布设置已下线：它写的 publish_config 没有任何消费方，真实发布走队列定时与自动写稿配置 -->
      </a-tabs>
    </a-card>

    <!-- 定时发布（单条 / 批量共用） -->
    <a-modal
      v-model:open="scheduleModalVisible"
      title="定时发布"
      :confirm-loading="submitting"
      :mask-closable="false"
      ok-text="加入队列"
      @ok="confirmSchedule"
    >
      <a-form layout="vertical">
        <a-form-item :label="`将 ${scheduleArticleIds.length} 篇文章加入队列`">
          <a-date-picker
            v-model:value="scheduleForm.scheduledTime"
            show-time
            value-format="YYYY-MM-DDTHH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            placeholder="选择发布时间（须晚于当前时间）"
            style="width: 100%"
          />
        </a-form-item>
        <a-form-item label="优先级（1-10，数值越大越先发布）">
          <a-input-number v-model:value="scheduleForm.priority" :min="1" :max="10" style="width: 160px" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 队列优先级 -->
    <a-modal
      v-model:open="priorityModalVisible"
      title="调整优先级"
      :confirm-loading="prioritySaving"
      :mask-closable="false"
      @ok="confirmPriority"
    >
      <div v-if="currentQueueRecord" class="priority-modal">
        <div class="priority-modal-title">{{ currentQueueRecord.title }}</div>
        <a-slider v-model:value="priorityValue" :min="1" :max="10" :marks="priorityMarks" />
        <div class="priority-modal-input">
          <span>直接输入：</span>
          <a-input-number v-model:value="priorityValue" :min="1" :max="10" style="width: 120px" />
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import {
  ClockCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  SendOutlined,
  SyncOutlined,
} from '@ant-design/icons-vue'
import { useRouter } from 'vue-router'
import { articleApi, publishApi, publishQueueApi } from '../../api/workspace'
import { describeHttpError } from '../../api/http'
import { confirmStaleBeforePublish } from '../../composables/confirmStalePublish'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import type { PublishRecord, PublishTask } from '../../types/workspace'
import { articleStatusMeta, jobStatusMeta, queueStatusMeta } from '../../utils/contentStatus'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import { useAuthStore } from '../../stores/auth'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const router = useRouter()
const authStore = useAuthStore()
// 发布口径（哪些能发、排期怎么执行）只在 copy/robot.ts 写一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()

/** 这一屏的请求会打到哪一家：超管跟右上角走，租户用户由登录态定 */
const requestedTenantId = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
/** 平台档 = 超管没选客户：候选 / 队列 / 记录都按客户存，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)

const activeTab = ref<'candidates' | 'queue' | 'records'>('candidates')
const submitting = ref(false)
/** 发布 / 立即发布 / 删队列记录是同一类不可逆写入（SPEC-UI-9 B3）：在途一律只发一次 */
const publishGuard = createSubmitGuard()

const queueStats = reactive({ pending: 0, publishing: 0, todayPublished: 0, failed: 0 })
const recordStats = reactive({ total: 0, successCount: 0, failedCount: 0, cancelledCount: 0, todayCount: 0, successRate: 0 })
// 统计那一发有没有答回来：没答回来时那几张卡摆 `—`，不许停在 0 上（0 说的是「查过了，一条都没有」）
const queueStatsUnreadable = ref(false)
const recordStatsUnreadable = ref(false)

// ---------------- 发布候选 ----------------
const candidateLoading = ref(false)
const candidates = ref<any[]>([])
const selectedArticleIds = ref<number[]>([])
const candidateQuery = reactive({ page: 1, size: 10 })
const candidateTotal = ref(0)
const candidateEmptyLine = ref('')
const candidateEmptyReason = ref<EmptyReason>(null)
const candidateReadFailed = ref('')

// 现场补的第二种：选中身份在这张表里读不到时，顶部六张卡也不许停在 0 上。
// 判据取发布候选那一发的答语——这一发每次进屏、每次换身份都会发，是这一屏的探路读口。
// 与 AuditLogView / CategoriesPanel 那一屏同一条规则（读失败或读不到都摆 `—`）。
const identityUnreadable = computed(() => candidateEmptyReason.value === 'NOT_VISIBLE')
// 平台档没有「这一家」：六张卡一起摆 `—`，与「读回来是 0」分开
const queueCardsUnreadable = computed(() => isPlatformMode.value || queueStatsUnreadable.value || identityUnreadable.value)
const recordCardsUnreadable = computed(() => isPlatformMode.value || recordStatsUnreadable.value || identityUnreadable.value)

const candidateColumns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 90 },
  { title: '文章标题', key: 'title', ellipsis: true },
  { title: '栏目', dataIndex: 'categoryName', key: 'category', width: 130 },
  { title: '状态', key: 'status', width: 110 },
  { title: '字数', dataIndex: 'wordCount', key: 'wordCount', width: 90 },
  { title: 'AI 模型', dataIndex: 'aiModel', key: 'aiModel', width: 160 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', width: 220, fixed: 'right' as const },
]

const candidatePagination = computed(() => ({
  current: candidateQuery.page,
  pageSize: candidateQuery.size,
  total: candidateTotal.value,
  showSizeChanger: true,
  showTotal: (total: number) => `共 ${total} 条`,
}))

function onArticleSelect(keys: (string | number)[]) {
  selectedArticleIds.value = keys.map(Number)
}

function handleCandidateTableChange(pag: any) {
  candidateQuery.page = pag.current
  candidateQuery.size = pag.pageSize
  loadCandidates()
}

/** 「真的没有」那一档下面那颗按钮：这一屏没「新建文章」这个动作，能走的是去审核管理把文章通过 */
function goReview() {
  router.push({ name: 'workspace-review' })
}

async function loadCandidates() {
  // 平台档没有「这一家」：这一发不发，表清空（上面那句已写明去哪儿选）
  if (isPlatformMode.value) {
    candidates.value = []
    candidateTotal.value = 0
    candidateEmptyLine.value = ''
    candidateEmptyReason.value = null
    candidateReadFailed.value = ''
    return
  }
  candidateLoading.value = true
  candidateEmptyLine.value = ''
  candidateEmptyReason.value = null
  candidateReadFailed.value = ''
  try {
    const res = await articleApi.list({
      status: 'approved',
      page: candidateQuery.page,
      size: candidateQuery.size,
      tenantId: requestedTenantId.value ?? undefined,
    }) as any
    candidates.value = res?.records || []
    candidateTotal.value = res?.total || 0
    candidateEmptyLine.value = res?.emptyLine || ''
    candidateEmptyReason.value = asEmptyReason(res?.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(candidateEmptyReason.value, candidateQuery.page)) {
      candidateQuery.page = 1
      await loadCandidates()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error: any) {
    candidates.value = []
    candidateTotal.value = 0
    // 读失败与「这一档没有」是两件事：这一句只交给界面自己说，别让它落回那句硬编码的「没有审核通过的文章」
    candidateReadFailed.value = describeHttpError(error)
  } finally {
    candidateLoading.value = false
  }
}

async function publishNow(article: any) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  // 发布是不可逆写入（SPEC-UI-9 B3）：同一篇文章连点两次会造两条发布任务
  await publishGuard.run(async () => {
    if (!(await confirmStaleBeforePublish(article.id, requestedTenantId.value ?? undefined))) {
      return
    }
    try {
      const result = await publishApi.publish(article.id, { confirmStaleTranslations: true }, requestedTenantId.value ?? undefined)
      if (result?.status === 'success') {
        message.success(`「${article.title || article.id}」已发布`)
      } else {
        message.warning(`「${article.title || article.id}」发布未完成（状态：${result?.status || '未知'}）`)
      }
      refreshAll()
    } catch (error: any) {
      message.error(error?.message || '发布失败')
    }
  })
}

async function batchPublishNow() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!selectedArticleIds.value.length) return
  submitting.value = true
  try {
    const result = await articleApi.batchPublish(
      selectedArticleIds.value,
      undefined,
      requestedTenantId.value ?? undefined
    )
    reportBatchResult(result, '发布')
    selectedArticleIds.value = []
    refreshAll()
  } catch (error: any) {
    message.error(error?.message || '批量发布失败')
  } finally {
    submitting.value = false
  }
}

// ---------------- 定时发布 ----------------
const scheduleModalVisible = ref(false)
const scheduleArticleIds = ref<number[]>([])
const scheduleForm = reactive<{ scheduledTime: string | null; priority: number }>({ scheduledTime: null, priority: 5 })

function openScheduleModal(articleIds: number[]) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!articleIds.length) {
    message.warning('请先选择文章')
    return
  }
  scheduleArticleIds.value = [...articleIds]
  scheduleForm.scheduledTime = null
  scheduleForm.priority = 5
  scheduleModalVisible.value = true
}

async function confirmSchedule() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!scheduleForm.scheduledTime) {
    message.warning('请选择发布时间')
    return
  }
  submitting.value = true
  try {
    const options = { scheduledTime: scheduleForm.scheduledTime, priority: scheduleForm.priority }
    if (scheduleArticleIds.value.length === 1) {
      if (!(await confirmStaleBeforePublish(scheduleArticleIds.value[0], requestedTenantId.value ?? undefined))) {
        submitting.value = false
        return
      }
      const result = await publishApi.publish(scheduleArticleIds.value[0], {
        ...options,
        confirmStaleTranslations: true,
      }, requestedTenantId.value ?? undefined)
      if (result?.queueId) {
        message.success(`已加入队列，计划 ${formatDateTime(result.scheduledAt)} 发布`)
      } else if (result?.status === 'success') {
        message.success('所选时间已过期，文章已立即发布')
      } else {
        message.warning(`发布未完成（状态：${result?.status || '未知'}）`)
      }
    } else {
      const result = await articleApi.batchPublish(scheduleArticleIds.value, options, requestedTenantId.value ?? undefined)
      reportBatchResult(result, '入队')
    }
    scheduleModalVisible.value = false
    selectedArticleIds.value = []
    refreshAll()
  } catch (error: any) {
    message.error(error?.message || '定时发布设置失败')
  } finally {
    submitting.value = false
  }
}

function reportBatchResult(result: any, verb: string) {
  const scheduled = result?.scheduled ?? 0
  const published = result?.published ?? 0
  const failed = result?.failed ?? 0
  const firstError = result?.errors?.[0]?.message
  const summary = `成功 ${published + scheduled} 篇${failed ? `，失败 ${failed} 篇` : ''}`
  if (failed && !published && !scheduled) {
    message.error(`${summary}${firstError ? `：${firstError}` : ''}`)
  } else if (failed) {
    message.warning(`${summary}${firstError ? `，首个失败原因：${firstError}` : ''}`)
  } else {
    message.success(`${verb}完成，${summary}`)
  }
}

// ---------------- 待发布队列 ----------------
const queueLoading = ref(false)
const queueList = ref<PublishTask[]>([])
const queueQuery = reactive<{ status?: string; keyword: string; page: number; size: number }>({
  status: undefined,
  keyword: '',
  page: 1,
  size: 10,
})
const queueTotal = ref(0)
const queueEmptyLine = ref('')
const queueEmptyReason = ref<EmptyReason>(null)
const queueReadFailed = ref('')

const queueStatusOptions = [
  { value: 'pending', label: '待发布' },
  { value: 'publishing', label: '发布中' },
  { value: 'success', label: '发布成功' },
  { value: 'failed', label: '发布失败' },
  { value: 'validation_failed', label: '校验未通过' },
  { value: 'cancelled', label: '已取消' },
]

const queueColumns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
  { title: '文章标题', key: 'title', ellipsis: true },
  { title: '发布站点', key: 'platform', width: 140 },
  { title: '状态', key: 'status', width: 110 },
  { title: '优先级', key: 'priority', width: 200 },
  { title: '计划发布时间', key: 'scheduledTime', width: 180 },
  { title: '实际发布时间', key: 'publishTime', width: 180 },
  { title: '失败原因', key: 'errorMessage', width: 180 },
  { title: '操作', key: 'actions', width: 220, fixed: 'right' as const },
]

const queuePagination = computed(() => ({
  current: queueQuery.page,
  pageSize: queueQuery.size,
  total: queueTotal.value,
  showSizeChanger: true,
  showTotal: (total: number) => `共 ${total} 条`,
}))

function isQueueRetryable(status?: string) {
  return status === 'pending' || status === 'failed' || status === 'validation_failed'
}

function isQueueDeletable(status?: string) {
  return status === 'cancelled' || status === 'validation_failed' || status === 'success'
}

function searchQueue() {
  queueQuery.page = 1
  loadQueue()
}

function resetQueueQuery() {
  queueQuery.status = undefined
  queueQuery.keyword = ''
  queueQuery.page = 1
  loadQueue()
}

function handleQueueTableChange(pag: any) {
  queueQuery.page = pag.current
  queueQuery.size = pag.pageSize
  loadQueue()
}

async function loadQueue() {
  // 队列按客户分开存：平台档没有「这一家」，这一发不发（六张卡一并摆 `—`）
  if (isPlatformMode.value) {
    queueList.value = []
    queueTotal.value = 0
    queueEmptyLine.value = ''
    queueEmptyReason.value = null
    queueReadFailed.value = ''
    queueLoading.value = false
    return
  }
  queueLoading.value = true
  queueEmptyLine.value = ''
  queueEmptyReason.value = null
  queueReadFailed.value = ''
  try {
    const res = await publishQueueApi.list({
      status: queueQuery.status,
      keyword: queueQuery.keyword || undefined,
      page: queueQuery.page,
      size: queueQuery.size,
      tenantId: requestedTenantId.value ?? undefined,
    }) as any
    queueList.value = res?.records || []
    queueTotal.value = res?.total || 0
    queueEmptyLine.value = res?.emptyLine || ''
    queueEmptyReason.value = asEmptyReason(res?.emptyReason)
    if (shouldJumpBackToFirstPage(queueEmptyReason.value, queueQuery.page)) {
      queueQuery.page = 1
      await loadQueue()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error: any) {
    queueList.value = []
    queueTotal.value = 0
    // 读失败与「队列是空的」是两件事：这一句只交给界面自己说，别再落回那句硬编码的「队列中暂无任务」
    queueReadFailed.value = describeHttpError(error)
  } finally {
    queueLoading.value = false
  }
}

async function runQueueItem(record: PublishTask) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  // 队列里点「立即发布」同样不可逆（SPEC-UI-9 B3）
  await publishGuard.run(async () => {
    try {
      const result = await publishQueueApi.publishNow(record.id, requestedTenantId.value ?? undefined)
      if (result?.status === 'success') {
        message.success(`已发布，完成时间 ${formatDateTime(result.publishTime)}`)
      } else {
        message.error(`发布未成功（${queueStatusMeta(result?.status).label}）：${result?.errorMessage || '见队列失败原因'}`)
      }
      refreshAll()
    } catch (error: any) {
      message.error(error?.message || '触发发布失败')
    }
  })
}

async function cancelQueueItem(record: PublishTask) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  try {
    await publishQueueApi.cancel(record.id, requestedTenantId.value ?? undefined)
    message.success('已取消发布，文章回到审核通过状态')
    refreshAll()
  } catch (error: any) {
    message.error(error?.message || '取消失败')
  }
}

async function removeQueueItem(record: PublishTask) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  // 删队列记录是删除类不可逆写入（SPEC-UI-9 B3）
  await publishGuard.run(async () => {
    try {
      await publishQueueApi.remove(record.id, requestedTenantId.value ?? undefined)
      message.success('队列记录已删除')
      refreshAll()
    } catch (error: any) {
      message.error(error?.message || '删除失败')
    }
  })
}

const priorityModalVisible = ref(false)
const prioritySaving = ref(false)
const priorityValue = ref(5)
const currentQueueRecord = ref<PublishTask | null>(null)

const priorityMarks = { 1: '低', 5: '中', 10: '高' }

function openPriorityModal(record: PublishTask) {
  currentQueueRecord.value = record
  priorityValue.value = record.priority ?? 5
  priorityModalVisible.value = true
}

async function confirmPriority() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!currentQueueRecord.value) return
  prioritySaving.value = true
  try {
    await publishQueueApi.adjustPriority(currentQueueRecord.value.id, priorityValue.value, requestedTenantId.value ?? undefined)
    message.success('优先级已调整')
    priorityModalVisible.value = false
    loadQueue()
  } catch (error: any) {
    message.error(error?.message || '调整优先级失败')
  } finally {
    prioritySaving.value = false
  }
}

// ---------------- 发布记录 ----------------
const recordLoading = ref(false)
const recordList = ref<PublishRecord[]>([])
const recordEmptyLine = ref('')
const recordEmptyReason = ref<EmptyReason>(null)
const recordReadFailed = ref('')
const recordQuery = reactive<{ status?: string; page: number; size: number }>({ status: undefined, page: 1, size: 10 })
const recordTotal = ref(0)

const jobStatusOptions = [
  { value: 'success', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'cancelled', label: '已取消' },
  { value: 'pending', label: '待执行' },
]

const recordColumns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
  { title: '文章标题', key: 'title', ellipsis: true },
  { title: '结果', key: 'status', width: 100 },
  { title: '模式', key: 'dryRun', width: 90 },
  { title: '输出路径', key: 'outputPath', width: 240 },
  { title: '失败原因', key: 'errorMessage', width: 180 },
  { title: '创建时间', key: 'createdAt', width: 180 },
  { title: '完成时间', key: 'finishedAt', width: 180 },
]

const recordPagination = computed(() => ({
  current: recordQuery.page,
  pageSize: recordQuery.size,
  total: recordTotal.value,
  showSizeChanger: true,
  showTotal: (total: number) => `共 ${total} 条`,
}))

function resetRecordQuery() {
  recordQuery.status = undefined
  recordQuery.page = 1
  loadRecords()
}

function handleRecordTableChange(pag: any) {
  recordQuery.page = pag.current
  recordQuery.size = pag.pageSize
  loadRecords()
}

async function loadRecords() {
  // 发布记录按客户分开存：平台档没有「这一家」，这一发不发（六张卡一并摆 `—`）
  if (isPlatformMode.value) {
    recordList.value = []
    recordTotal.value = 0
    recordEmptyLine.value = ''
    recordEmptyReason.value = null
    recordReadFailed.value = ''
    recordLoading.value = false
    return
  }
  recordLoading.value = true
  recordEmptyLine.value = ''
  recordEmptyReason.value = null
  recordReadFailed.value = ''
  try {
    const res = await publishApi.records({
      status: recordQuery.status,
      page: recordQuery.page,
      size: recordQuery.size,
      tenantId: requestedTenantId.value ?? undefined,
    })
    recordList.value = res?.records || []
    recordTotal.value = res?.total || 0
    recordEmptyLine.value = res.emptyLine || ''
    recordEmptyReason.value = asEmptyReason(res.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(recordEmptyReason.value, recordQuery.page)) {
      recordQuery.page = 1
      await loadRecords()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error: any) {
    recordList.value = []
    recordTotal.value = 0
    recordReadFailed.value = describeHttpError(error)
  } finally {
    recordLoading.value = false
  }
}

// ---------------- 统计 ----------------
async function loadStats() {
  // 队列与记录统计都按客户算：平台档没有「这一家」，这一发不发（六张卡由 isPlatformMode 摆 `—`）
  if (isPlatformMode.value) return
  const tenantId = requestedTenantId.value ?? undefined
  // 两发统计并行：以前先 await 队列统计才发记录统计，队列那发一慢，记录统计就排在后面干等
  const [queueResult, recordResult] = await Promise.allSettled([
    publishQueueApi.getStats(tenantId),
    publishApi.recordStats({ tenantId })
  ])
  if (queueResult.status === 'fulfilled') {
    const data = queueResult.value as any
    queueStatsUnreadable.value = !data
    if (data) {
      queueStats.pending = data.pending ?? 0
      queueStats.publishing = data.publishing ?? 0
      queueStats.todayPublished = data.todayPublished ?? 0
      queueStats.failed = data.failed ?? 0
    }
  } else {
    queueStatsUnreadable.value = true
    message.error((queueResult.reason as any)?.message || '加载队列统计失败')
  }
  if (recordResult.status === 'fulfilled') {
    const data = recordResult.value as any
    recordStatsUnreadable.value = !data
    if (data) {
      recordStats.total = data.total ?? 0
      recordStats.successCount = data.successCount ?? 0
      recordStats.failedCount = data.failedCount ?? 0
      recordStats.cancelledCount = data.cancelledCount ?? 0
      recordStats.todayCount = data.todayCount ?? 0
      recordStats.successRate = data.successRate ?? 0
    }
  } else {
    recordStatsUnreadable.value = true
    message.error((recordResult.reason as any)?.message || '加载发布记录统计失败')
  }
}

// ---------------- 公共 ----------------
function filterQueue(status: string) {
  activeTab.value = 'queue'
  queueQuery.status = status
  queueQuery.page = 1
  loadQueue()
}

function filterRecords(status: string) {
  activeTab.value = 'records'
  recordQuery.status = status
  recordQuery.page = 1
  loadRecords()
}

function handleTabChange(key: string | number) {
  selectedArticleIds.value = []
  if (key === 'candidates') loadCandidates()
  else if (key === 'queue') loadQueue()
  else loadRecords()
  loadStats()
}

function viewArticle(id: number) {
  if (!id) return
  router.push({ name: 'workspace-article-detail', params: { id } })
}

function refreshAll() {
  loadStats()
  if (activeTab.value === 'candidates') loadCandidates()
  else if (activeTab.value === 'queue') loadQueue()
  else if (activeTab.value === 'records') loadRecords()
}

onMounted(() => {
  // 口径与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['workspace.publish-center.intro']
  robot.announce(
    { key: 'workspace.publish-center.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadStats()
  loadCandidates()
  // 待发布队列与发布记录是隐藏页签：首屏只取当前「发布候选」，切页签时 handleTabChange 会再拉对应列表。
  // 以前挂载就三张表全拉，既拖慢首屏，切过去还会立刻重拉一遍。
})

// 顶栏切客户不会重挂这一屏：候选 / 队列 / 记录 / 统计都是那一家的，切过去要跟着换
watch(requestedTenantId, () => {
  refreshAll()
})
</script>

<style scoped lang="less">
.publish-center-page {
  width: 100%;

  .scope-hint {
    margin-bottom: 16px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-dense);
    line-height: 20px;
  }
}

.stat-row {
  margin-bottom: 16px;

  .stat-card {
    cursor: default;
    min-height: 92px;
    border-left: 3px solid transparent;
    transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;

    &.ant-card-hoverable {
      cursor: pointer;
    }

    :deep(.ant-card-body) {
      padding: 18px 20px;
    }

    :deep(.ant-statistic-title) {
      font-size: var(--admin-font-size-caption);
      letter-spacing: 0.02em;
      color: var(--admin-text-secondary);
      margin-bottom: 6px;
    }

    :deep(.ant-statistic-content) {
      font-size: var(--admin-font-size-display);
      font-weight: 700;
      line-height: 1.2;
      font-variant-numeric: var(--admin-font-nums);
      color: var(--admin-text-primary);
    }

    &:hover {
      transform: translateY(-2px);
      border-color: var(--admin-primary-line);
      box-shadow: var(--admin-shadow-hover);
    }

    &--wait {
      border-left-color: var(--admin-warning-text);

      :deep(.ant-statistic-content) { color: var(--admin-warning-text); }
    }

    &--info {
      border-left-color: var(--admin-primary);

      :deep(.ant-statistic-content) { color: var(--admin-primary); }
    }

    &--fail {
      border-left-color: var(--admin-danger-text);

      :deep(.ant-statistic-content) { color: var(--admin-danger-text); }
    }

    &--success {
      border-left-color: var(--admin-success-text);

      :deep(.ant-statistic-content) { color: var(--admin-success-text); }
    }
  }
}

.toolbar {
  width: 100%;
  margin-bottom: 12px;
}

.priority-display {
  display: flex;
  align-items: center;
  gap: 8px;

  .priority-value {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
  }
}

.priority-modal {
  .priority-modal-title {
    margin-bottom: 8px;
    font-weight: 500;
  }

  .priority-modal-input {
    margin-top: 24px;
    display: flex;
    align-items: center;
    gap: 12px;
  }
}

.error-text {
  display: inline-block;
  max-width: 160px;
  color: var(--admin-danger-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.muted {
  color: var(--admin-text-muted);
}

.mono {
  font-family: Consolas, Monaco, 'Courier New', monospace;
  font-size: var(--admin-font-size-caption);
}
</style>
