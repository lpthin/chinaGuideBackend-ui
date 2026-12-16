<template>
  <div class="review-panel-page">
    <PageTitle description="逐篇确认内容质量与站点相关性，通过后进入发布队列">
      <template #extra>
        <a-space>
          <a-tooltip title="优先级说明">
            <a-button @click="showPriorityGuide = true">
              <template #icon><InfoCircleOutlined /></template>
              优先级说明
            </a-button>
          </a-tooltip>
          <a-tooltip title="对已发布/排期/已批准/待审的存量文章逐篇重跑 AI 相关性预审：无关的已发布文章自动下架、排期中取消排期、待审积压直接退回（带理由），未确认的转人工待审">
            <a-button :loading="reauditLoading" :disabled="isPlatformMode" @click="startReaudit">
              存量重审
            </a-button>
          </a-tooltip>
        </a-space>
      </template>
    </PageTitle>
    <!-- 待审列表与审核统计都按客户分开：平台档（超管没选客户）不发请求、写口全灰。
         这是前置条件，按 B 类改内联（SPEC-UI-11）。 -->
    <p v-if="isPlatformMode" class="scope-hint">
      待审文章与审核统计都按客户分开：请先在右上角切到「客户」并选一家，再读、再审。平台档这里不发业务请求。
    </p>
    <a-spin :spinning="loading">
      <!-- 顶部数据概览区：全部取自 reviewApi.getReviewStats。
           那四张卡读的是另一支口，它对认不出的租户只回 0，所以「这一发读失败」或「选中那一家读不到」时
           一律摆 `—`，不摆 0（与发布中心、审计日志、栏目管理那几屏同一条规则，M-P79 定下）。 -->
      <div class="kpi-row">
        <div class="kpi-card">
          <div class="kpi-ico kpi-ico--pending">
            <ClockCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.pendingCount }}</div>
            <div class="kpi-label">待审核</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico kpi-ico--passed">
            <CheckCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.approvedCount }}</div>
            <div class="kpi-label">已通过</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico kpi-ico--rejected">
            <CloseCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.rejectedCount }}</div>
            <div class="kpi-label">已驳回</div>
          </div>
          <div v-if="rejectRateHint" class="kpi-extra">{{ rejectRateHint }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico kpi-ico--rate">
            <DashboardOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : `${stats.passRate}%` }}</div>
            <div class="kpi-label">通过率</div>
          </div>
        </div>
      </div>

      <!-- 三栏审阅台：左队列、中阅读、右审阅与操作 -->
      <div class="review-workspace">
        <!-- 左：待审队列 -->
        <section class="queue-pane">
          <div class="list-head">
            <div class="panel-title">
              <UnorderedListOutlined />
              <span>文章列表</span>
              <span class="list-count">{{ filteredArticles.length }}</span>
              <!-- 这一口一次只回一页（后端默认 20 行），全档条数是同一发回的 total。
                   不摆这一句时，那个数字会被读成「待审就这么多篇」。 -->
              <span v-if="listTotal > articles.length" class="list-page-note">
                本页 {{ articles.length }} / 共 {{ listTotal }} 篇
              </span>
            </div>
            <div class="seg">
              <a-tag
                v-for="opt in statusFilterOptions"
                :key="opt.value"
                :color="opt.color"
                :class="['filter-tag', { active: statusFilter === opt.value }]"
                @click="statusFilter = opt.value"
              >
                {{ opt.label }}
              </a-tag>
            </div>
            <a-input-search
              v-model:value="searchKeyword"
              placeholder="搜索文章标题或审核人"
              class="queue-search"
              enter-button
            />
            <div class="batch-bar">
              <span class="batch-count">已选 {{ selectedRows.length }} 篇</span>
              <a-button
                size="small"
                type="primary"
                :loading="batchLoading"
                :disabled="!selectedRows.length || isPlatformMode"
                @click="batchPass"
              >
                <template #icon><CheckOutlined /></template>
                批量通过 ({{ selectedRows.length }})
              </a-button>
              <a-button
                size="small"
                type="primary"
                danger
                :disabled="!selectedRows.length || isPlatformMode"
                @click="openBatchReject"
              >
                <template #icon><CloseOutlined /></template>
                批量驳回
              </a-button>
            </div>
          </div>
          <div class="queue-list">
            <div
              v-for="article in filteredArticles"
              :key="article.id"
              :class="[
                'article-card-item',
                'q-row',
                { active: currentArticle?.id === article.id, 'q-row--p0': isUrgent(article) }
              ]"
              @click="selectArticle(article)"
            >
              <a-checkbox
                class="q-check"
                :checked="selectedRows.some(r => r.id === article.id)"
                @click.stop="toggleSelect(article)"
              />
              <div class="q-body">
                <div class="q-top">
                  <a-tag :color="getPriorityColor(article.priority)" size="small">P{{ article.priority }}</a-tag>
                  <a-tag :color="articleStatusMeta(article.status).color" size="small">{{ articleStatusMeta(article.status).label }}</a-tag>
                  <span class="q-time"><ClockCircleOutlined /> {{ formatDateTime(article.createdAt) }}</span>
                </div>
                <div class="card-item-title">{{ article.title }}</div>
                <div class="q-meta">
                  <span><FolderOutlined /> {{ article.columnName || '未挂栏目' }}</span>
                  <span><FileTextOutlined /> {{ article.wordCount }}字</span>
                  <span><UserOutlined /> {{ article.reviewer || '未分配' }}</span>
                </div>
                <div class="q-chips">
                  <!-- 主题一致性闸门：无关的稿子不该等到点开详情才发现，列表上先标出来 -->
                  <a-tag v-if="normalizedRelevance(article) === 'off_topic'" color="red" size="small">与站点无关</a-tag>
                  <a-tag v-else-if="normalizedRelevance(article) === 'unknown'" color="orange" size="small">相关性待确认</a-tag>
                  <template v-if="article.originalScore != null || article.qualityScore != null">
                    <a-tooltip v-if="article.originalScore != null" :title="`原创度: ${article.originalScore}%`">
                      <span class="mini-score" :style="{ color: getScoreColor(article.originalScore) }">
                        <CopyOutlined /> {{ article.originalScore }}%
                      </span>
                    </a-tooltip>
                    <a-tooltip v-if="article.qualityScore != null" :title="`质量分: ${article.qualityScore}分`">
                      <span class="mini-score" :style="{ color: getScoreColor(article.qualityScore) }">
                        <StarOutlined /> {{ article.qualityScore }}
                      </span>
                    </a-tooltip>
                  </template>
                  <span v-else class="mini-score mini-score-empty">未预审</span>
                </div>
              </div>
            </div>
            <!-- 这一格为什么是空的，由后端那一发答，界面逐字念（M-P82）。
                 有行而筛选没命中是界面这一侧的过滤，不该记在后端的成因账上，所以另说一句。 -->
            <div v-if="!filteredArticles.length" class="empty-list">
              <empty-list-hint
                v-if="!articles.length"
                :loading="loading"
                :read-failed="listReadFailed"
                :retry="loadData"
                :empty-line="listEmptyLine"
                :empty-reason="listEmptyReason"
              />
              <p v-else class="filter-miss">
                这一页读到 {{ articles.length }} 篇，按现在的筛选（{{ filterLabel }}）没有匹配的行——不是这一档没有要审的文章。
              </p>
            </div>
          </div>
        </section>

        <template v-if="currentArticle">
          <!-- 中：阅读区 -->
          <section class="read-pane">
            <div class="read-head">
              <div class="read-flags">
                <a-tag :color="getPriorityColor(currentArticle.priority)">
                  <FlagOutlined /> 优先级 P{{ currentArticle.priority }}
                </a-tag>
                <a-tag :color="articleStatusMeta(currentArticle.status).color">
                  {{ articleStatusMeta(currentArticle.status).label }}
                </a-tag>
                <span class="posted"><CalendarOutlined /> {{ formatDateTime(currentArticle.createdAt) }}</span>
              </div>
              <h2 class="read-title">{{ currentArticle.title }}</h2>
              <div class="read-meta">
                <span><UserOutlined /> 审核人：{{ currentArticle.reviewer || '未分配' }}</span>
                <span><FolderOutlined /> 所属栏目：{{ currentArticle.columnName || '未挂栏目' }}</span>
                <span><FileTextOutlined /> {{ currentArticle.wordCount }} 字</span>
              </div>
              <div class="read-actions">
                <span class="read-action-label">挂到栏目</span>
                <a-select
                  v-model:value="selectedColumnPageId"
                  class="column-select"
                  allow-clear
                  show-search
                  option-filter-prop="label"
                  placeholder="挂到栏目（可留空）"
                  :options="columnPageOptions"
                />
                <a-button :disabled="isPlatformMode" @click="saveColumn">保存栏目</a-button>
                <a-button :disabled="isPlatformMode" @click="editArticle(currentArticle)">
                  <template #icon><EditOutlined /></template>
                  编辑文章
                </a-button>
              </div>
            </div>
            <div class="read-scroll">
              <div class="read-inner">
                <div class="article-kicker">正文预览</div>
                <div class="article-preview" v-html="highlightContent(currentArticle.content)"></div>
              </div>
            </div>
          </section>

          <!-- 右：AI 预审与审核操作 -->
          <section class="inspect-pane">
            <div class="inspect-scroll">
              <!-- AI 预审建议：评分/结论/风险点全部来自 article_ai_review，未预审时不再显示空白或假数据 -->
              <div class="ai-card">
                <div class="ai-head">
                  <span class="ai-ico"><RobotOutlined /></span>
                  <b>AI 预审建议</b>
                  <a-button size="small" :loading="preReviewing" :disabled="isPlatformMode" @click="runPreReview">
                    {{ hasPreReview(currentArticle) ? '重新预审' : '开始预审' }}
                  </a-button>
                </div>
                <a-alert
                  v-if="!hasPreReview(currentArticle)"
                  type="info"
                  show-icon
                  message="尚未预审"
                  description="AI 预审会给出原创度、质量分与风险点，供人工审核参考；评分由模型判断，不等同于查重结果。"
                />
                <template v-else>
                  <div :class="['verdict', `verdict--${verdictTone(currentArticle.aiVerdict)}`]">
                    <SafetyOutlined />
                    <span>{{ verdictText(currentArticle.aiVerdict) }}</span>
                  </div>

                  <!-- 主题一致性（SPEC 闸门）：这一块直接决定「通过审核」能不能按 -->
                  <a-alert
                    v-if="normalizedRelevance(currentArticle) === 'off_topic'"
                    class="relevance-alert"
                    type="error"
                    show-icon
                    :message="`与站点业务无关（相关性 ${scoreText(currentArticle.relevanceScore, '分')}）：不能审核通过`"
                    :description="currentArticle.relevanceReason || 'AI 预审判定这篇的主题与站点业务无关，请退回修改或换一个与站点业务相关的题。'"
                  />
                  <a-alert
                    v-else-if="normalizedRelevance(currentArticle) === 'unknown'"
                    class="relevance-alert"
                    type="warning"
                    show-icon
                    :message="`相关性待人工确认（相关性 ${scoreText(currentArticle.relevanceScore, '分')}）`"
                    :description="(currentArticle.relevanceReason || 'AI 无法确认这篇与站点业务相关') + '；通过审核前需要你勾选确认。'"
                  />
                  <a-alert
                    v-else
                    class="relevance-alert"
                    type="success"
                    show-icon
                    :message="`与站点业务相关（相关性 ${scoreText(currentArticle.relevanceScore, '分')}）`"
                    :description="currentArticle.relevanceReason || ''"
                  />

                  <div class="scores">
                    <div class="score-cell">
                      <div class="lab">原创度</div>
                      <div class="val" :style="{ color: getScoreColor(currentArticle.originalScore) }">
                        {{ scoreText(currentArticle.originalScore, '%') }}
                      </div>
                      <a-progress
                        :percent="currentArticle.originalScore || 0"
                        :show-info="false"
                        :stroke-color="getScoreColor(currentArticle.originalScore)"
                        size="small"
                      />
                    </div>
                    <div class="score-cell">
                      <div class="lab">质量分</div>
                      <div class="val" :style="{ color: getScoreColor(currentArticle.qualityScore) }">
                        {{ scoreText(currentArticle.qualityScore, '分') }}
                      </div>
                      <a-progress
                        :percent="currentArticle.qualityScore || 0"
                        :show-info="false"
                        :stroke-color="getScoreColor(currentArticle.qualityScore)"
                        size="small"
                      />
                    </div>
                    <div class="score-cell">
                      <div class="lab">相关性</div>
                      <div class="val">{{ scoreText(currentArticle.relevanceScore, '分') }}</div>
                      <a-progress
                        :percent="currentArticle.relevanceScore || 0"
                        :show-info="false"
                        :stroke-color="getScoreColor(currentArticle.relevanceScore)"
                        size="small"
                      />
                    </div>
                  </div>

                  <!-- 风险点：预审给出的具体问题，没有风险时不占版面 -->
                  <div v-if="currentArticle.aiRiskFlags?.length" class="ai-risk">
                    <AlertOutlined />
                    <div class="ai-risk-body">
                      <div class="ai-sub">风险点</div>
                      <div class="sensitive-words">
                        <a-tag v-for="(flag, i) in currentArticle.aiRiskFlags" :key="i" color="warning" class="sensitive-tag">
                          {{ flag }}
                        </a-tag>
                      </div>
                    </div>
                  </div>

                  <!-- 预审意见 -->
                  <template v-if="currentArticle.aiOpinion">
                    <div class="ai-sub"><BulbOutlined /> 预审意见</div>
                    <p class="ai-opinion">{{ currentArticle.aiOpinion }}</p>
                  </template>
                </template>
              </div>

              <div class="inspect-divider"></div>

              <!-- 审核意见 -->
              <div class="opinion-section">
                <div class="sec-title">
                  <MessageOutlined /> 审核意见
                  <span>通过时随结论记录</span>
                </div>
                <div class="tpl-row">
                  <a-tag
                    v-for="(tpl, i) in opinionTemplates"
                    :key="i"
                    class="template-tag"
                    @click="insertOpinion(tpl)"
                  >
                    {{ tpl }}
                  </a-tag>
                </div>
                <a-textarea
                  v-model:value="reviewOpinion"
                  :rows="4"
                  placeholder="请输入审核意见..."
                  class="opinion-input"
                />
              </div>
            </div>

            <div class="inspect-foot">
              <div class="foot-hint">
                <SafetyOutlined /> 通过后进入待发布队列，不会立即上线
              </div>
              <div class="foot-btns">
                <a-button
                  type="primary"
                  danger
                  size="large"
                  class="reject-btn"
                  :disabled="isPlatformMode"
                  @click="showRejectModal = true"
                >
                  驳回
                </a-button>
                <a-tooltip :title="normalizedRelevance(currentArticle) === 'off_topic' ? 'AI 预审判定与站点业务无关，不能审核通过' : ''">
                  <a-button
                    type="primary"
                    size="large"
                    class="pass-btn"
                    :disabled="isPlatformMode || normalizedRelevance(currentArticle) === 'off_topic'"
                    @click="passArticle"
                  >
                    <template #icon><CheckCircleOutlined /></template>
                    通过审核
                  </a-button>
                </a-tooltip>
              </div>
            </div>
          </section>
        </template>
        <div v-else class="empty-detail">
          <a-empty description="从左侧选一篇待审文章，这里会显示正文、AI 预审和通过/驳回操作" />
        </div>
      </div>

      <!-- 审核统计区（折叠面板） -->
      <a-collapse v-model:activeKey="statsPanelKey" class="stats-collapse">
        <a-collapse-panel key="1">
          <template #header>
            <span class="collapse-header">
              <BarChartOutlined />
              审核统计分析
            </span>
          </template>
          <a-row :gutter="16">
            <a-col :xs="24" :lg="12">
              <a-card title="驳回原因分布" :bordered="false" size="small">
                <div class="chart-body">
                  <div ref="rejectChartRef" class="chart-container"></div>
                  <div v-if="!rejectData.length" class="chart-empty-hint">暂无驳回数据</div>
                </div>
              </a-card>
            </a-col>
          </a-row>
        </a-collapse-panel>
      </a-collapse>

      <!-- 驳回弹窗 -->
      <a-modal v-model:open="showRejectModal" title="驳回原因" @ok="rejectArticle">
        <a-form layout="vertical">
          <a-form-item label="预设原因">
            <a-select v-model:value="rejectReason" placeholder="选择预设原因" style="width: 100%">
              <a-select-option value="quality">文章质量不达标</a-select-option>
              <a-select-option value="sensitive">包含敏感内容</a-select-option>
              <a-select-option value="structure">结构逻辑混乱</a-select-option>
              <a-select-option value="relevance">主题相关性不足</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item label="具体说明">
            <a-textarea v-model:value="rejectDetail" placeholder="请输入具体说明" :rows="4" />
          </a-form-item>
        </a-form>
      </a-modal>

      <!-- 批量驳回弹窗 -->
      <a-modal v-model:open="showBatchRejectModal" title="批量驳回" :confirm-loading="batchLoading" @ok="batchReject">
        <a-alert message="提示" :description="`将批量驳回 ${selectedRows.length} 篇文章`" type="info" style="margin-bottom: 16px" />
        <a-form layout="vertical">
          <a-form-item label="驳回原因">
            <a-select v-model:value="batchRejectReason" placeholder="选择原因" style="width: 100%">
              <a-select-option value="quality">文章质量不达标</a-select-option>
              <a-select-option value="sensitive">包含敏感内容</a-select-option>
            </a-select>
          </a-form-item>
        </a-form>
      </a-modal>

      <!-- 优先级说明弹窗 -->
      <a-modal v-model:open="showPriorityGuide" title="优先级说明" :footer="null" width="500px">
        <div class="priority-guide">
          <div class="priority-item">
            <a-tag color="red">P0</a-tag>
            <span>紧急 - 需立即审核，2小时内完成</span>
          </div>
          <div class="priority-item">
            <a-tag color="orange">P1</a-tag>
            <span>高优 - 当日完成审核</span>
          </div>
          <div class="priority-item">
            <a-tag color="blue">P2</a-tag>
            <span>普通 - 2个工作日内完成</span>
          </div>
          <div class="priority-item">
            <a-tag color="green">P3</a-tag>
            <span>低优 - 3个工作日内完成</span>
          </div>
        </div>
      </a-modal>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, reactive, watch, nextTick } from 'vue'
import { message, Modal } from 'ant-design-vue'
import * as echarts from 'echarts'
import { useRouter } from 'vue-router'
import {
  ClockCircleOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DashboardOutlined,
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  BarChartOutlined,
  InfoCircleOutlined,
  FileTextOutlined,
  FolderOutlined,
  UserOutlined,
  CopyOutlined,
  StarOutlined,
  FlagOutlined,
  RobotOutlined,
  SafetyOutlined,
  AlertOutlined,
  BulbOutlined,
  MessageOutlined,
  CloseCircleOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons-vue'
import { reviewApi } from '../../api'
import { articleApi } from '../../api/workspace'
import { portalPagesApi } from '../../api/portalPages'
import { describeHttpError } from '../../api/http'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { useAuthStore } from '../../stores/auth'
import { articleStatusMeta } from '../../utils/contentStatus'
import { formatDateTime, formatDecimal, formatPercent } from '../../utils/format'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'

const authStore = useAuthStore()
const router = useRouter()
/** 这一屏的请求会打到哪一家：超管跟右上角走，租户用户由登录态定 */
const requestedTenantId = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
/** 平台档 = 超管没选客户：待审与统计都按客户存，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)
const loading = ref(false)
const batchLoading = ref(false)
const reauditLoading = ref(false)
const showRejectModal = ref(false)
const showBatchRejectModal = ref(false)
const showPriorityGuide = ref(false)
const statusFilter = ref('all')
const searchKeyword = ref('')
const reviewOpinion = ref('')
const statsPanelKey = ref<string | string[]>(['1'])

const rejectChartRef = ref<HTMLElement>()
let rejectChart: echarts.ECharts | null = null

const rejectData = ref<{ name: string; value: number }[]>([])

const opinionTemplates = [
  '内容质量优秀，审核通过',
  '格式规范，信息准确',
  '需补充更多案例数据',
  '建议优化文章结构',
  '语言表达需更加严谨',
]

/** 快速筛选项：状态取值与文案都来自 contentStatus，避免手写映射漂移；
 * 「相关性未判定」不是文章状态（它在 article_ai_review 里），走后端 relevance=unjudged 分页筛选，
 * 单独给一项，不能混进本地 status 比对 */
const statusFilterOptions = computed(() => {
  const options = (['all', 'pending_review', 'approved', 'rejected'] as const).map(value =>
    value === 'all' ? { value, label: '全部', color: undefined as string | undefined } : { value, ...articleStatusMeta(value) }
  )
  return [...options, { value: 'relevance_unjudged', label: '相关性未判定', color: 'orange' }]
})

const stats = reactive({
  pendingCount: 0,
  approvedCount: 0,
  rejectedCount: 0,
  passRate: 0,
})

const articles = ref<any[]>([])
const currentArticle = ref<any>(null)
const selectedRows = ref<any[]>([])

/** 所属栏目（页面即栏目）：属性从 pendingList 的 columnPageId/columnName 来，下拉只列已发布、非演示的栏目页 */
const columnPages = ref<Array<{ id: number; title: string }>>([])
const selectedColumnPageId = ref<number | null>(null)
const columnPagesLoaded = ref(false)
const columnPageOptions = computed(() =>
  columnPages.value.map(page => ({ value: page.id, label: page.title }))
)

async function loadColumnPages() {
  if (columnPagesLoaded.value) return
  columnPagesLoaded.value = true
  try {
    const res = await portalPagesApi.list({ status: 'published', pageKind: 'column' }) as any
    const list = Array.isArray(res) ? res : (res?.records || [])
    columnPages.value = (Array.isArray(list) ? list : [])
      .filter((page: any) => page && page.pageKind === 'column' && page.isDemo !== true)
      .map((page: any) => ({ id: page.id as number, title: (page.title || page.slug || '') as string }))
  } catch (error) {
    columnPages.value = []
    logError('workspace/review-panel', error)
  }
}

async function saveColumn() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const article = currentArticle.value
  if (!article) return
  try {
    await articleApi.update(
      articleIdOf(article),
      { columnPageId: selectedColumnPageId.value ?? null },
      requestedTenantId.value ?? undefined
    )
    const picked = columnPages.value.find(page => page.id === selectedColumnPageId.value)
    article.columnPageId = selectedColumnPageId.value ?? null
    article.columnName = picked?.title || ''
    message.success('栏目已保存')
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
    logError('workspace/review-panel', error)
  }
}

// 待审列表这一发读回来的成因（M-P82）：那一句「这一种空是哪一种」由后端答，界面逐字念。
// 这一屏没有分页控件、每次只读第一页，所以「这一页翻过了头」那一档在这一屏读不到；
// total 只用来标明「屏幕上这几行是全档的一页」，不许它被读成待审总数。
const listTotal = ref(0)
const listEmptyLine = ref('')
const listEmptyReason = ref<EmptyReason>(null)
const listReadFailed = ref('')

// 顶部四张卡读的是另一支口（getReviewStats），它对认不出的租户只回 0，
// 所以这一发读失败或读不到时摆 `—`，不摆 0
const cardsUnreadable = computed(
  () => isPlatformMode.value || !!listReadFailed.value || listEmptyReason.value === 'NOT_VISIBLE'
)
/** 驳回率由已通过/已驳回两数现算（与 passRate 同一发口径），读不到时不摆 */
const rejectRateHint = computed(() => {
  if (cardsUnreadable.value) return ''
  const decided = stats.approvedCount + stats.rejectedCount
  if (decided <= 0) return ''
  return `驳回率 ${Math.round((stats.rejectedCount / decided) * 100)}%`
})

const rejectReason = ref('')
const rejectDetail = ref('')
const batchRejectReason = ref('')

const filteredArticles = computed(() => {
  let result = articles.value
  // relevance_unjudged 已经是后端筛过的一页，本地只再按关键词收一遍
  if (statusFilter.value !== 'all' && statusFilter.value !== 'relevance_unjudged') {
    result = result.filter(a => a.status === statusFilter.value)
  }
  if (searchKeyword.value) {
    const keyword = searchKeyword.value.toLowerCase()
    result = result.filter(a =>
      (a.title || '').toLowerCase().includes(keyword) ||
      (a.reviewer || '').toLowerCase().includes(keyword)
    )
  }
  return result
})

/** 筛选没命中那一句话要把「按什么筛的」念出来，否则那一句说不清是谁把行挡住 */
const filterLabel = computed(() => {
  const parts: string[] = []
  if (statusFilter.value === 'relevance_unjudged') {
    parts.push('相关性＝未判定')
  } else if (statusFilter.value !== 'all') {
    parts.push(`状态＝${articleStatusMeta(statusFilter.value as 'pending_review').label}`)
  }
  if (searchKeyword.value) {
    parts.push(`关键词「${searchKeyword.value}」`)
  }
  return parts.join('、')
})

function getPriorityColor(priority?: number) {
  const p = priority || 0
  if (p >= 80) return 'red'
  if (p >= 60) return 'orange'
  if (p >= 40) return 'blue'
  return 'green'
}

/** 旧口径里红色那一档就是 P0 紧急：队列左缘给它一条红条 */
function isUrgent(article: any) {
  return getPriorityColor(article?.priority) === 'red'
}

function getScoreColor(score?: number) {
  const s = score || 0
  if (s >= 80) return '#52c41a'
  if (s >= 60) return '#faad14'
  return '#ff4d4f'
}

/** 预审分数是模型给出的估计，缺结果时显示占位而不是 0 分 */
function scoreText(score?: number | null, suffix = '') {
  if (score === null || score === undefined) return '-'
  return suffix === '%' ? formatPercent(Number(score), 0, true) : `${formatDecimal(Number(score), 0)}${suffix}`
}

const VERDICT_TEXT: Record<string, string> = { pass: '建议通过', caution: '需关注', reject: '建议驳回' }
const VERDICT_TONE: Record<string, string> = { pass: 'good', caution: 'warn', reject: 'bad' }

function verdictText(verdict?: string | null) {
  return (verdict && VERDICT_TEXT[verdict]) || '无结论'
}

/** 预审结论的色档交给样式里的语义令牌，不在脚本里拼色值 */
function verdictTone(verdict?: string | null) {
  return (verdict && VERDICT_TONE[verdict]) || 'neutral'
}

function hasPreReview(article: any) {
  return !!article && (article.originalScore != null || article.qualityScore != null)
}

/** 后端三值口径：relevant / off_topic / unknown；老预审没有这一列或字段为空，一律按 unknown（需人工确认） */
function normalizedRelevance(article: any): 'relevant' | 'off_topic' | 'unknown' {
  const verdict = article?.relevanceVerdict
  if (verdict === 'relevant' || verdict === 'off_topic') return verdict
  return 'unknown'
}

const preReviewing = ref(false)

async function runPreReview() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const article = currentArticle.value
  if (!article) {
    message.warning('请先选择一篇文章')
    return
  }
  preReviewing.value = true
  try {
    const result = await reviewApi.preReview(articleIdOf(article), requestedTenantId.value ?? undefined) as any
    Object.assign(article, result)
    message.success('AI 预审完成')
  } catch (e: any) {
    message.error(`AI 预审失败：${e?.message || '未知错误'}`)
  } finally {
    preReviewing.value = false
  }
}

function selectArticle(article: any) {
  currentArticle.value = article
  selectedColumnPageId.value = article?.columnPageId ?? null
  reviewOpinion.value = ''
  if (!isPlatformMode.value) loadColumnPages()
}

function toggleSelect(article: any) {
  const index = selectedRows.value.findIndex(r => r.id === article.id)
  if (index > -1) {
    selectedRows.value.splice(index, 1)
  } else {
    selectedRows.value.push(article)
  }
}

function highlightContent(content: string) {
  if (!currentArticle.value?.sensitiveWords) return content
  let result = content
  currentArticle.value.sensitiveWords.forEach((w: any) => {
    const regex = new RegExp(w.word, 'g')
    result = result.replace(regex, `<span class="highlight">${w.word}</span>`)
  })
  return result
}

function insertOpinion(text: string) {
  reviewOpinion.value = reviewOpinion.value ? `${reviewOpinion.value}\n${text}` : text
}

function editArticle(record: any) {
  if (!record) return
  router.push({ name: 'workspace-article-edit', params: { id: record.articleId ?? record.id } })
}

async function loadReviewStats() {
  // 统计按客户算：平台档没有「这一家」，这一发不发（四张卡由 cardsUnreadable 摆 `—`）
  if (isPlatformMode.value) return
  try {
    const res = await reviewApi.getReviewStats(requestedTenantId.value ?? undefined) as any
    if (res) {
      if (res.rejectDistribution) {
        rejectData.value = res.rejectDistribution
        updateRejectChartData()
      }
      if (typeof res.pendingCount === 'number') {
        stats.pendingCount = res.pendingCount
      }
      if (typeof res.approvedCount === 'number') {
        stats.approvedCount = res.approvedCount
      }
      if (typeof res.rejectedCount === 'number') {
        stats.rejectedCount = res.rejectedCount
      }
      if (typeof res.approvedCount === 'number' && typeof res.rejectedCount === 'number') {
        const total = res.approvedCount + res.rejectedCount
        stats.passRate = total > 0 ? Math.round((res.approvedCount / total) * 100) : 0
      }
    }
  } catch (error) {
    message.error('审核统计数据加载失败')
    logError('workspace/review-panel', error)
  }
}

async function loadData() {
  // 待审按客户分开存：平台档没有「这一家」，这一发不发、旧行清掉（四张卡一并摆 `—`）
  if (isPlatformMode.value) {
    articles.value = []
    currentArticle.value = null
    selectedRows.value = []
    listTotal.value = 0
    listReadFailed.value = ''
    listEmptyLine.value = ''
    listEmptyReason.value = null
    loading.value = false
    return
  }
  loading.value = true
  listReadFailed.value = ''
  listEmptyLine.value = ''
  listEmptyReason.value = null
  try {
    const unjudged = statusFilter.value === 'relevance_unjudged'
    const articlesRes = await reviewApi.pendingList({
      tenantId: requestedTenantId.value ?? undefined,
      ...(unjudged ? { relevance: 'unjudged' } : {}),
    }) as any
    articles.value = articlesRes?.records || []
    listTotal.value = articlesRes?.total || 0
    // 这一档的空是「筛出来的这一档没有」，把后端那句通用空态换成这筛选自己的话
    listEmptyLine.value = unjudged && !articles.value.length
      ? '当前没有「相关性未判定」的待审文章'
      : (articlesRes?.emptyLine || '')
    listEmptyReason.value = asEmptyReason(articlesRes?.emptyReason)
    await loadReviewStats()
  } catch (error) {
    // 读失败与「这一档没有」是两件事：旧行要清掉，否则界面一边摆着上一发的行、一边念「读失败」
    articles.value = []
    listTotal.value = 0
    listReadFailed.value = describeHttpError(error)
    logError('workspace/review-panel', error)
  } finally {
    loading.value = false
  }
}

/** 审核接口的路径参数是文章 ID：pendingList 返回 ReviewItem，articleId 优先于审核记录自身的 id */
function articleIdOf(row: any) {
  return row?.articleId ?? row?.id
}

async function doApprove(confirmRelevance: boolean) {
  const article = currentArticle.value
  if (!article) return
  try {
    await reviewApi.approve(
      articleIdOf(article),
      reviewOpinion.value,
      requestedTenantId.value ?? undefined,
      confirmRelevance
    )
    message.success('审核通过')
    await loadData()
    currentArticle.value = null
  } catch (error) {
    message.error((error as Error)?.message || '操作失败')
    logError('workspace/review-panel', error)
  }
}

async function passArticle() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const article = currentArticle.value
  if (!article) return
  const verdict = normalizedRelevance(article)
  if (verdict === 'off_topic') {
    message.error('AI 预审判定这篇与站点业务无关，不能审核通过')
    return
  }
  if (verdict === 'relevant') {
    await doApprove(false)
    return
  }
  // unknown（含没有预审记录）：AI 没有给出「相关」的结论，必须由人当面确认一次；
  // 确认动作与确认人由后端写进 article_relevance_audit，所以自动批（system）永远走不到这里。
  Modal.confirm({
    title: '这篇还没有确认与站点业务相关',
    content: `AI 判定：${article.relevanceReason || '没有可用的相关性结论'}。通过审核即表示你已人工核对，确认这篇与本站业务相关，确认记录会写入审计留痕。`,
    okText: '我已确认，通过审核',
    cancelText: '再看看',
    onOk: () => doApprove(true),
  })
}

async function rejectArticle() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!currentArticle.value) return
  try {
    await reviewApi.reject(
      articleIdOf(currentArticle.value),
      rejectDetail.value || rejectReason.value,
      requestedTenantId.value ?? undefined
    )
    message.success('已驳回')
    showRejectModal.value = false
    await loadData()
    currentArticle.value = null
  } catch (error) {
    message.error('操作失败')
    logError('workspace/review-panel', error)
  }
}

/** 批量：逐条调用审核接口，如实汇报成功/失败条数（全部失败时不报成功） */
async function batchReview(mode: 'approve' | 'reject', comment: string, label: string, rowsOverride?: any[]) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return { succeeded: 0, failed: 0 }
  }
  const rows = (rowsOverride ?? selectedRows.value).slice()
  if (!rows.length) return { succeeded: 0, failed: 0 }
  batchLoading.value = true
  let succeeded = 0
  let failed = 0
  for (const row of rows) {
    try {
      if (mode === 'approve') {
        await reviewApi.approve(articleIdOf(row), comment, requestedTenantId.value ?? undefined)
      } else {
        await reviewApi.reject(articleIdOf(row), comment, requestedTenantId.value ?? undefined)
      }
      succeeded++
    } catch (error) {
      failed++
      logError('workspace/review-panel', error)
    }
  }
  batchLoading.value = false
  if (succeeded && failed) {
    message.success(`已${label} ${succeeded} 篇，失败 ${failed} 篇`)
  } else if (succeeded) {
    message.success(`已${label} ${succeeded} 篇文章`)
  } else {
    message.error(`批量${label}失败，${failed} 篇均未生效`)
  }
  if (succeeded) {
    const doneIds = new Set(rows.map(row => row.id))
    selectedRows.value = selectedRows.value.filter(row => !doneIds.has(row.id))
    await loadData()
  }
  return { succeeded, failed }
}

async function batchPass() {
  const rows = selectedRows.value.slice()
  const passable = rows.filter(row => normalizedRelevance(row) === 'relevant')
  const blocked = rows.length - passable.length
  if (!rows.length) return
  if (!passable.length) {
    // 批量通过不替人做相关性确认：unknown / off_topic 的稿子必须逐篇核对，
    // 否则「人工确认」这一跳被一个批量按钮绕过去了。
    message.warning(`选中的 ${rows.length} 篇都没有「与站点业务相关」的 AI 结论（无关或待确认），不能批量通过，请逐篇核对`)
    return
  }
  await batchReview('approve', reviewOpinion.value || '批量通过', '通过', passable)
  if (blocked > 0) {
    message.info(`另有 ${blocked} 篇相关性待确认或判定无关，未批量通过，请逐篇核对`)
  }
}

function openBatchReject() {
  if (!selectedRows.value.length || isPlatformMode.value) return
  showBatchRejectModal.value = true
}

async function batchReject() {
  const { succeeded } = await batchReview('reject', batchRejectReason.value, '驳回')
  if (succeeded) showBatchRejectModal.value = false
}

/**
 * 存量重审（SPEC 拍板③ / DATA-01）：一次性对当前客户范围最多 10 篇存量文章重跑相关性预审。
 * 处置口径由后端按三值分流（无关→下架/取消排期/待审退回，未确认→转待审），界面只报数。
 */
async function startReaudit() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  Modal.confirm({
    title: '重审存量文章的主题相关性',
    content: '将按当前客户范围逐篇重跑 AI 预审，本次最多处理 10 篇（单次上限 30 篇）。判定与站点业务无关的：已发布文章自动下架、排期中取消排期、待审积压直接退回（驳回理由会写进文章记录）；相关性未确认的转人工待审。不删除、不重写正文。',
    okText: '开始重审',
    cancelText: '再想想',
    onOk: async () => {
      reauditLoading.value = true
      try {
        const res = await reviewApi.reaudit({ tenantId: requestedTenantId.value ?? undefined, limit: 10 })
        message.success(
          `重审 ${res.scanned} 篇：保留 ${res.kept}，无关 ${res.offTopic}（下架/取消排期 ${res.offlined}，待审退回 ${res.rejected ?? 0}），` +
          `待确认 ${res.unknown}（转待审 ${res.toReview}），失败 ${res.failed}`
        )
        await loadData()
      } catch (error) {
        message.error(`存量重审失败：${(error as Error)?.message || '未知错误'}`)
        throw error
      } finally {
        reauditLoading.value = false
      }
    },
  })
}

const initRejectChart = () => {
  if (!rejectChartRef.value) return
  // 复用已有实例，避免重复 init 导致图表叠加
  rejectChart = echarts.getInstanceByDom(rejectChartRef.value) || echarts.init(rejectChartRef.value)
  updateRejectChartData()
}

const updateRejectChartData = () => {
  if (!rejectChart) return
  
  const option: echarts.EChartsOption = {
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c} ({d}%)'
    },
    legend: {
      orient: 'vertical',
      right: 10,
      top: 'center',
      textStyle: {
        fontSize: 12
      }
    },
    series: [
      {
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['35%', '50%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 8,
          borderColor: '#fff',
          borderWidth: 2
        },
        label: {
          show: false,
          position: 'center'
        },
        emphasis: {
          label: {
            show: true,
            fontSize: 12,
            fontWeight: 'bold'
          }
        },
        labelLine: {
          show: false
        },
        data: rejectData.value.map((item, index) => ({
          ...item,
          itemStyle: {
            color: ['#ff4d4f', '#fa8c16', '#faad14', '#fadb14', '#a0d911', '#36cfc9'][index % 6]
          }
        }))
      }
    ]
  }
  
  rejectChart.setOption(option)
}

const handleResize = () => {
  rejectChart?.resize()
}

const initCharts = () => {
  nextTick(() => {
    setTimeout(() => {
      // 容器有宽度才初始化，避免折叠面板未展开时渲染成 0 尺寸
      if (rejectChartRef.value && rejectChartRef.value.clientWidth > 0) initRejectChart()
    }, 300)
  })
}

onMounted(() => {
  loadData()
  window.addEventListener('resize', handleResize)
  // 延迟初始化图表，确保DOM已渲染
  setTimeout(() => {
    if (statsPanelKey.value && (statsPanelKey.value === '1' || (Array.isArray(statsPanelKey.value) && statsPanelKey.value.includes('1')))) {
      initCharts()
    }
  }, 500)
})

watch(statsPanelKey, (val) => {
  if (val && (val === '1' || (Array.isArray(val) && val.includes('1')))) {
    initCharts()
  }
})

// 顶栏切客户不会重挂这一屏：待审列表与统计都是那一家的，切过去要跟着换
watch(requestedTenantId, () => {
  loadData()
})

// 「相关性未判定」是后端筛选（分页/total 都由后端算），进出这一档要重新读那一页；
// 其余状态项仍在本地过滤，不必重发请求
watch(statusFilter, (next, prev) => {
  const entering = next === 'relevance_unjudged'
  const leaving = prev === 'relevance_unjudged'
  if (entering || leaving) {
    loadData()
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  rejectChart?.dispose()
})
</script>

<style scoped lang="less">
.review-panel-page {
  width: 100%;
  padding: 8px 0;

  .scope-hint {
    margin-bottom: 16px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-dense);
    line-height: 20px;
  }
}

/* 顶部 KPI 条：四格等宽，数据口径同 reviewApi.getReviewStats */
.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.kpi-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

.kpi-ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: var(--admin-radius-control);
  font-size: var(--admin-font-size-page);
}

.kpi-ico--pending {
  background: var(--admin-primary-soft);
  color: var(--admin-primary);
}

.kpi-ico--passed {
  background: var(--admin-success-bg);
  color: var(--admin-success-text);
}

.kpi-ico--rejected {
  background: var(--admin-fail-bg);
  color: var(--admin-danger-text);
}

.kpi-ico--rate {
  background: var(--admin-wait-bg);
  color: var(--admin-burn-text);
}

.kpi-body {
  min-width: 0;
}

.stat-value {
  font-size: var(--admin-font-size-display);
  font-weight: 700;
  line-height: 1.2;
  color: var(--admin-text-primary);
  font-variant-numeric: var(--admin-font-nums);
}

.kpi-label {
  margin-top: 4px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.kpi-extra {
  position: absolute;
  right: 16px;
  bottom: 12px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  font-variant-numeric: var(--admin-font-nums);
}

/* 三栏审阅台：队列 / 阅读 / 审阅操作 */
.review-workspace {
  display: grid;
  grid-template-columns: 336px minmax(0, 1fr) 354px;
  height: calc(100vh - 310px);
  min-height: 520px;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
  overflow: hidden;
}

.queue-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--admin-border-soft);
  background: var(--admin-surface);
}

.list-head {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 8px;
  padding: 16px 16px 12px;
  border-bottom: 1px solid var(--admin-border-soft);
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.list-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--admin-primary-soft);
  color: var(--admin-primary);
  font-size: var(--admin-font-size-caption);
  font-weight: 600;
  font-variant-numeric: var(--admin-font-nums);
}

.list-page-note {
  margin-left: auto;
  font-size: var(--admin-font-size-caption);
  font-weight: 400;
  color: var(--admin-text-muted);
  white-space: nowrap;
}

.seg {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.seg .filter-tag {
  margin-inline-end: 0;
  border-radius: 999px;
  font-size: var(--admin-font-size-caption);
  cursor: pointer;
  user-select: none;
}

.seg .filter-tag.active {
  box-shadow: 0 0 0 2px var(--admin-primary-glow);
}

.queue-search {
  width: 100%;
}

.batch-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.batch-count {
  margin-right: auto;
  white-space: nowrap;
  font-variant-numeric: var(--admin-font-nums);
}

.queue-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.q-row {
  position: relative;
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--admin-border-soft);
  cursor: pointer;
  transition: background 0.12s;
}

.q-row:hover {
  background: var(--admin-fill-hover);
}

.q-row.active {
  background: var(--admin-primary-soft);
}

.q-row.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--admin-primary);
}

.q-row--p0::after {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--admin-danger-text);
}

.q-row--p0.active::after {
  display: none;
}

.q-check {
  margin-top: 2px;
}

.q-body {
  min-width: 0;
}

.q-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.q-top .ant-tag {
  margin-inline-end: 0;
}

.q-time {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  font-variant-numeric: var(--admin-font-nums);
  white-space: nowrap;
}

.card-item-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  line-height: 1.45;
  color: var(--admin-text-primary);
}

.q-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.q-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.q-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.q-chips .ant-tag {
  margin-inline-end: 0;
  font-size: var(--admin-font-size-caption);
}

.mini-score {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--admin-font-size-caption);
  font-weight: 500;
  font-variant-numeric: var(--admin-font-nums);
}

.mini-score-empty {
  color: var(--admin-text-muted);
}

.empty-list {
  padding: 32px 16px;
}

.filter-miss {
  margin: 0;
  text-align: center;
  font-size: var(--admin-font-size-dense);
  line-height: 1.7;
  color: var(--admin-text-secondary);
}

/* 阅读区 */
.read-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--admin-surface);
}

.read-head {
  flex: none;
  padding: 16px 24px 12px;
  border-bottom: 1px solid var(--admin-border-soft);
}

.read-flags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.read-flags .ant-tag {
  margin-inline-end: 0;
}

.posted {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.read-title {
  margin: 0 0 8px;
  font-family: var(--admin-font-serif);
  font-size: var(--admin-font-size-display);
  font-weight: 700;
  line-height: 1.35;
  color: var(--admin-text-primary);
}

.read-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.read-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.read-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.read-action-label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
  white-space: nowrap;
}

.column-select {
  width: 220px;
}

.read-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 32px 48px;
}

.read-inner {
  max-width: 680px;
  margin: 0 auto;
}

.article-kicker {
  margin-bottom: 8px;
  font-size: var(--admin-font-size-caption);
  font-weight: 600;
  letter-spacing: 1px;
  color: var(--admin-text-muted);
}

.article-preview {
  font-family: var(--admin-font-serif);
  font-size: var(--admin-font-size-title);
  line-height: 1.85;
  color: var(--admin-text-primary);
  word-break: break-word;

  :deep(h1) {
    margin: 0 0 16px;
    font-size: var(--admin-font-size-display);
    font-weight: 700;
    line-height: 1.35;
  }

  :deep(h2) {
    margin: 24px 0 12px;
    font-size: var(--admin-font-size-page);
    font-weight: 700;
    line-height: 1.4;
  }

  :deep(h3) {
    margin: 16px 0 8px;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
  }

  :deep(p) {
    margin: 0 0 16px;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 16px;
    padding-left: 24px;
  }

  :deep(li) {
    margin-bottom: 8px;
  }

  :deep(img) {
    max-width: 100%;
    border-radius: var(--admin-radius-control);
  }

  :deep(blockquote) {
    margin: 0 0 16px;
    padding: 8px 16px;
    border-left: 3px solid var(--admin-primary-line);
    background: var(--admin-surface-subtle);
    color: var(--admin-text-secondary);
  }

  :deep(a) {
    color: var(--admin-primary);
  }

  :deep(pre) {
    margin: 0 0 16px;
    padding: 12px;
    overflow-x: auto;
    border-radius: var(--admin-radius-control);
    background: var(--admin-surface-subtle);
    font-size: var(--admin-font-size-dense);
  }

  :deep(code) {
    font-size: var(--admin-font-size-dense);
  }

  :deep(table) {
    width: 100%;
    margin-bottom: 16px;
    border-collapse: collapse;
    font-family: var(--admin-font-family);
    font-size: var(--admin-font-size-dense);
  }

  :deep(th),
  :deep(td) {
    padding: 8px;
    border: 1px solid var(--admin-border-soft);
    text-align: left;
  }
}

/* 右侧审阅区 */
.inspect-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-left: 1px solid var(--admin-border-soft);
  background: var(--admin-surface);
}

.inspect-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}

.ai-card {
  padding: 16px;
  border: 1px solid var(--admin-info-line);
  border-radius: var(--admin-radius-card);
  background: var(--admin-info-bg);
}

.ai-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.ai-ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface);
  color: var(--admin-ai-text);
  font-size: var(--admin-font-size-title);
}

.ai-head b {
  font-size: var(--admin-font-size-body);
  color: var(--admin-text-primary);
}

.ai-head .ant-btn {
  margin-left: auto;
}

.verdict {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border-radius: var(--admin-radius-control);
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
}

.verdict--good {
  background: var(--admin-success-bg);
  color: var(--admin-success-text);
}

.verdict--warn {
  background: var(--admin-wait-bg);
  color: var(--admin-burn-text);
}

.verdict--bad {
  background: var(--admin-fail-bg);
  color: var(--admin-danger-text);
}

.verdict--neutral {
  background: var(--admin-surface-subtle);
  color: var(--admin-text-secondary);
}

.relevance-alert {
  margin-bottom: 8px;
}

.scores {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 8px 0;
}

.score-cell {
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface);
}

.score-cell .lab {
  margin-bottom: 4px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
  white-space: nowrap;
}

.score-cell .val {
  margin-bottom: 4px;
  font-size: var(--admin-font-size-title);
  font-weight: 700;
  color: var(--admin-text-primary);
  font-variant-numeric: var(--admin-font-nums);
  white-space: nowrap;
}

.score-cell :deep(.ant-progress) {
  margin: 0;
}

.ai-sub {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 12px 0 8px;
  font-size: var(--admin-font-size-caption);
  font-weight: 600;
  color: var(--admin-text-secondary);
}

.ai-opinion {
  margin: 0;
  font-size: var(--admin-font-size-dense);
  line-height: 1.7;
  color: var(--admin-text-primary);
}

.ai-risk {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: var(--admin-radius-control);
  background: var(--admin-wait-bg);
  color: var(--admin-text-primary);
  font-size: var(--admin-font-size-caption);
}

.ai-risk > .anticon {
  flex: none;
  margin-top: 2px;
  color: var(--admin-burn-text);
}

.ai-risk-body {
  min-width: 0;
}

.ai-risk .ai-sub {
  margin: 0 0 8px;
  color: var(--admin-burn-text);
}

.sensitive-words {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.sensitive-words .ant-tag {
  margin-inline-end: 0;
}

.inspect-divider {
  height: 1px;
  margin: 16px 0;
  background: var(--admin-border-soft);
}

.sec-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.sec-title span {
  font-size: var(--admin-font-size-caption);
  font-weight: 400;
  color: var(--admin-text-muted);
}

.tpl-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.tpl-row .template-tag {
  margin-inline-end: 0;
  border-radius: 999px;
  cursor: pointer;
}

.opinion-input {
  width: 100%;
}

.inspect-foot {
  flex: none;
  padding: 12px 16px 16px;
  border-top: 1px solid var(--admin-border-soft);
  background: var(--admin-surface);
}

.foot-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.foot-hint .anticon {
  color: var(--admin-primary);
}

.foot-btns {
  display: flex;
  gap: 8px;
}

.foot-btns .pass-btn {
  flex: 1;
}

.foot-btns .reject-btn {
  flex: 0 0 96px;
}

.empty-detail {
  grid-column: 2 / -1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding: 32px;
}

/* 折叠统计区 */
.stats-collapse {
  margin-top: 16px;
  overflow: hidden;
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

.collapse-header {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.chart-body {
  position: relative;
}

.chart-container {
  width: 100%;
  height: 280px;
}

.chart-empty-hint {
  margin-top: 8px;
  text-align: center;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.priority-guide {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.priority-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-secondary);
}

@media (max-width: 1360px) {
  .review-workspace {
    grid-template-columns: 300px minmax(0, 1fr) 320px;
  }
}

@media (max-width: 1080px) {
  .kpi-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .review-workspace {
    grid-template-columns: 1fr;
    height: auto;
    min-height: 0;
  }

  .queue-pane {
    max-height: 480px;
    border-right: none;
    border-bottom: 1px solid var(--admin-border-soft);
  }

  .read-pane {
    border-bottom: 1px solid var(--admin-border-soft);
  }

  .read-scroll {
    max-height: 520px;
  }

  .inspect-pane {
    border-left: none;
  }

  .inspect-scroll {
    overflow: visible;
  }

  .empty-detail {
    grid-column: 1 / -1;
    min-height: 240px;
  }
}
</style>
