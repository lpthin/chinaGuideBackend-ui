<template>
  <div class="review-panel-page">
    <!-- 「这一页做什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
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
        <UiCard class="kpi-card" radius="tile" padding="sm">
          <div class="kpi-ico kpi-ico--pending">
            <ClockCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.pendingCount }}</div>
            <div class="kpi-label">待审核</div>
          </div>
        </UiCard>
        <UiCard class="kpi-card" radius="tile" padding="sm">
          <div class="kpi-ico kpi-ico--passed">
            <CheckCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.approvedCount }}</div>
            <div class="kpi-label">已通过</div>
          </div>
        </UiCard>
        <UiCard class="kpi-card" radius="tile" padding="sm">
          <div class="kpi-ico kpi-ico--rejected">
            <CloseCircleOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : stats.rejectedCount }}</div>
            <div class="kpi-label">已驳回</div>
          </div>
          <div v-if="rejectRateHint" class="kpi-extra">{{ rejectRateHint }}</div>
        </UiCard>
        <UiCard class="kpi-card" radius="tile" padding="sm">
          <div class="kpi-ico kpi-ico--rate">
            <DashboardOutlined />
          </div>
          <div class="kpi-body">
            <div class="stat-value">{{ cardsUnreadable ? '—' : `${stats.passRate}%` }}</div>
            <div class="kpi-label">通过率</div>
          </div>
        </UiCard>
      </div>

      <!-- 文章列表：点行打开右侧预览抽屉，点「审核」打开完整审核弹窗 -->
      <UiCard class="list-panel" padding="none">
        <div class="list-head">
          <div class="list-head-row">
            <div class="panel-title">
              <UnorderedListOutlined />
              <span>文章列表</span>
              <span class="list-count">{{ filteredArticles.length }}</span>
              <!-- 列表按 page/size 向后端分页读，全档条数是同一发回的 total。
                   不摆这一句时，那几行会被读成「待审就这么多篇」。 -->
              <span v-if="listTotal > articles.length" class="list-page-note">
                本页 {{ articles.length }} / 共 {{ listTotal }} 篇
              </span>
            </div>
            <div class="batch-bar">
              <span class="batch-count">已选 {{ selectedRows.length }} 篇</span>
              <a-button
                size="small"
                :loading="batchLoading"
                :disabled="!selectedRows.length || isPlatformMode"
                @click="batchPass"
              >
                <template #icon><CheckOutlined /></template>
                批量通过 ({{ selectedRows.length }})
              </a-button>
              <a-button
                size="small"
                danger
                :disabled="!selectedRows.length || isPlatformMode"
                @click="openBatchReject"
              >
                <template #icon><CloseOutlined /></template>
                批量驳回
              </a-button>
            </div>
          </div>
          <div class="list-tools">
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
            <div class="list-tools-actions">
              <a-select
                v-if="siteOptions.length"
                :value="siteFilter"
                class="site-filter"
                placeholder="全部站点"
                allow-clear
                :options="siteSelectOptions"
                @change="handleSiteChange"
              />
              <a-select
                :value="languageFilter"
                class="lang-filter"
                :options="languageFilterOptions"
                @change="handleLanguageChange"
              />
              <a-input-search
                v-model:value="searchKeyword"
                placeholder="搜索文章标题或审核人"
                class="list-search"
                enter-button
              />
            </div>
          </div>
        </div>
        <div class="list-table-wrap">
          <table class="article-table">
            <thead>
              <tr>
                <th class="col-check"></th>
                <th class="col-title">文章标题</th>
                <th>优先级</th>
                <th>状态</th>
                <th class="col-lang">语言</th>
                <th>所属栏目</th>
                <th>审核人</th>
                <th>字数</th>
                <th>提交时间</th>
                <th>AI 预审</th>
                <th class="col-action">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="article in filteredArticles"
                :key="article.id"
                class="article-card-item"
                :class="{ 'is-urgent': isUrgent(article) }"
                @click="openPreview(article)"
              >
                <td class="col-check" @click.stop>
                  <a-checkbox
                    :checked="selectedRows.some(r => r.id === article.id)"
                    @click.stop="toggleSelect(article)"
                  />
                </td>
                <td class="col-title">
                  <div class="title-text">{{ article.title }}</div>
                  <!-- 主题一致性闸门：无关的稿子不该等到点开详情才发现，列表上先标出来；
                       发布前体检不达标的也在这里标「待补齐」，不要等发布时才被拦 -->
                  <div
                    v-if="normalizedRelevance(article) !== 'relevant' || hasReadinessGap(article)"
                    class="title-tags"
                  >
                    <a-tag v-if="normalizedRelevance(article) === 'off_topic'" color="red" size="small">与站点无关</a-tag>
                    <a-tag v-else-if="normalizedRelevance(article) === 'unknown'" color="orange" size="small">相关性待确认</a-tag>
                    <a-tag v-if="hasReadinessGap(article)" color="orange" size="small">
                      发布前待补齐 {{ article.readiness.missingCount }} 项
                    </a-tag>
                  </div>
                </td>
                <td>
                  <a-tag :color="getPriorityColor(article.priority)">P{{ article.priority }}</a-tag>
                </td>
                <td>
                  <a-tag :color="articleStatusMeta(article.status).color">{{ articleStatusMeta(article.status).label }}</a-tag>
                </td>
                <td class="col-lang">
                  <span class="lang-chip">{{ languageLabel(article.sourceLocale) }}</span>
                </td>
                <td>{{ article.columnName || '未挂栏目' }}</td>
                <td>{{ article.reviewer || '未分配' }}</td>
                <td class="cell-num">{{ article.wordCount }} 字</td>
                <td class="cell-time">{{ formatDateTime(article.createdAt) }}</td>
                <td class="cell-scores">
                  <template v-if="article.originalScore != null || article.qualityScore != null">
                    <span
                      v-if="article.originalScore != null"
                      class="mini-score"
                      :style="{ color: getScoreColor(article.originalScore) }"
                      :title="`原创度: ${article.originalScore}%`"
                    >
                      <CopyOutlined /> {{ article.originalScore }}%
                    </span>
                    <span
                      v-if="article.qualityScore != null"
                      class="mini-score"
                      :style="{ color: getScoreColor(article.qualityScore) }"
                      :title="`质量分: ${article.qualityScore}分`"
                    >
                      <StarOutlined /> {{ article.qualityScore }}
                    </span>
                  </template>
                  <span v-else class="mini-score mini-score-empty">未预审</span>
                </td>
                <td class="col-action" @click.stop>
                  <a-button size="small" @click="openReview(article)">审核</a-button>
                </td>
              </tr>
            </tbody>
          </table>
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
        <!-- 分页：语言与相关性筛选都在后端收口，page/size 与 total 一一对应 -->
        <div v-if="listTotal > 0" class="list-pager">
          <a-pagination
            :current="page"
            :page-size="pageSize"
            :total="listTotal"
            :show-size-changer="true"
            :page-size-options="['10', '20', '50']"
            :show-total="paginationTotalText"
            @change="handlePageChange"
          />
        </div>
      </UiCard>

      <!-- 审核弹窗：阅读、AI 预审、挂栏目、意见与通过/驳回都在这一扇里完成 -->
      <a-modal
        v-model:open="reviewModalOpen"
        title="文章审核"
        width="1080px"
        :footer="null"
        centered
        @cancel="closeReview"
      >
        <div v-if="currentArticle" class="review-modal-body">
          <div class="review-modal-head">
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
              <span><GlobalOutlined /> 源语言：{{ languageLabel(currentArticle.sourceLocale) }}</span>
              <span v-if="currentArticle.localeStatuses">
                译文：
                <template v-for="(state, locale) in currentArticle.localeStatuses" :key="locale">
                  {{ langName(String(locale)) }}·{{ localeStateText(String(state)) }}；
                </template>
              </span>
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

          <div class="review-modal-grid">
            <!-- 左：正文阅读 -->
            <div class="modal-read-pane">
              <div class="article-kicker">正文预览</div>
              <div class="article-preview" v-html="highlightContent(currentArticle.content)"></div>
            </div>

            <!-- 右：AI 预审与审核意见 -->
            <div class="modal-inspect-pane">
              <!-- 发布前体检：发布口会拦下的缺项提前在这里报，并给出建议与 AI/手动修改入口 -->
              <div class="readiness-card">
                <div class="readiness-head">
                  <span class="readiness-ico"><SafetyOutlined /></span>
                  <b>发布前体检</b>
                  <template v-if="readiness">
                    <a-tag v-if="readiness.ready" color="success">已达标</a-tag>
                    <a-tag v-else color="warning">待补齐 {{ readiness.missingCount }} 项</a-tag>
                  </template>
                  <a-button
                    v-if="aiFixableItems.length"
                    size="small"
                    :loading="aiFixing && !aiFixingCode"
                    :disabled="isPlatformMode || aiFixing || readinessLoading"
                    @click="aiFixArticle()"
                  >
                    AI 一键修复
                  </a-button>
                </div>
                <a-alert
                  v-if="readinessError"
                  type="error"
                  show-icon
                  :message="`发布前体检读取失败：${readinessError}`"
                >
                  <template #description>
                    <a-button size="small" :loading="readinessLoading" :disabled="readinessLoading" @click="reloadPreflight">重试</a-button>
                  </template>
                </a-alert>
                <div v-else-if="readinessLoading && !readiness" class="readiness-loading">正在体检…</div>
                <template v-else-if="readiness">
                  <a-alert
                    v-if="readiness.ready"
                    type="success"
                    show-icon
                    message="发布前体检已达标，发布门禁不会拦这篇"
                  />
                  <ul v-else class="readiness-list">
                    <li v-for="item in readiness.items" :key="item.code" class="readiness-item">
                      <div class="readiness-item-main">
                        <div class="readiness-item-msg">{{ item.message }}</div>
                        <div class="readiness-item-suggestion">修改建议：{{ item.suggestion }}</div>
                      </div>
                      <div class="readiness-item-actions">
                        <a-button
                          v-if="item.aiFixable"
                          size="small"
                          :loading="aiFixingCode === item.code"
                          :disabled="isPlatformMode || aiFixing || readinessLoading"
                          @click="aiFixItem(item.code)"
                        >
                          AI 修改
                        </a-button>
                        <a-button
                          v-if="item.code === 'PRE_REVIEW_STALE'"
                          size="small"
                          :loading="preReviewing"
                          :disabled="isPlatformMode"
                          @click="runPreReview"
                        >
                          重新预审
                        </a-button>
                        <a-button
                          size="small"
                          :disabled="isPlatformMode"
                          @click="editArticle(currentArticle, item.target)"
                        >
                          手动修改
                        </a-button>
                      </div>
                    </li>
                  </ul>
                </template>
              </div>

              <div class="inspect-divider"></div>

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
                      <a-button size="small" type="link" style="padding: 0" @click="writeRiskFlagsToOpinion">
                        把风险点填入审核意见
                      </a-button>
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
          </div>

          <div class="modal-foot">
            <div class="foot-hint">
              <SafetyOutlined /> 通过后进入待发布队列，不会立即上线
            </div>
            <div class="foot-btns">
              <a-button
                danger
                size="large"
                class="reject-btn"
                :disabled="isPlatformMode"
                @click="showRejectModal = true"
              >
                驳回
              </a-button>
              <a-tooltip :title="passBlockedReason">
                <a-button
                  type="primary"
                  size="large"
                  class="pass-btn"
                  :disabled="isPlatformMode || normalizedRelevance(currentArticle) === 'off_topic' || readinessBlocked"
                  @click="passArticle"
                >
                  <template #icon><CheckCircleOutlined /></template>
                  通过审核
                </a-button>
              </a-tooltip>
            </div>
          </div>
        </div>
        <div v-else class="review-modal-empty">
          <a-empty description="没有可审核的文章" />
        </div>
      </a-modal>

      <!-- 文章预览抽屉：点列表行打开，右侧 440px；底部固定「驳回」（默认）与「通过」（唯一蓝色主按钮） -->
      <UiDrawer
        v-model:open="previewOpen"
        title="文章预览"
        :subtitle="currentArticle ? `P${currentArticle.priority} · ${articleStatusMeta(currentArticle.status).label}` : ''"
        :width="440"
      >
        <div v-if="currentArticle" class="preview-drawer">
          <div class="preview-tags">
            <a-tag :color="getPriorityColor(currentArticle.priority)">
              <FlagOutlined /> P{{ currentArticle.priority }}
            </a-tag>
            <a-tag :color="articleStatusMeta(currentArticle.status).color">
              {{ articleStatusMeta(currentArticle.status).label }}
            </a-tag>
            <a-tag v-if="normalizedRelevance(currentArticle) === 'off_topic'" color="red">与站点无关</a-tag>
            <a-tag v-else-if="normalizedRelevance(currentArticle) === 'unknown'" color="orange">相关性待确认</a-tag>
            <a-tag v-else color="green">与站点业务相关</a-tag>
          </div>
          <h2 class="preview-title">{{ currentArticle.title }}</h2>
          <div class="preview-meta">
            <span><UserOutlined /> {{ currentArticle.reviewer || '未分配' }}</span>
            <span><CalendarOutlined /> {{ formatDateTime(currentArticle.createdAt) }}</span>
            <span><GlobalOutlined /> {{ languageLabel(currentArticle.sourceLocale) }}</span>
            <span><FolderOutlined /> {{ currentArticle.columnName || '未挂栏目' }}</span>
            <span><FileTextOutlined /> {{ currentArticle.wordCount }} 字</span>
          </div>
          <div class="preview-hints">
            <div v-if="readinessLoading" class="preview-hint">发布前体检读取中…</div>
            <div v-else-if="readinessError" class="preview-hint is-bad">发布前体检读取失败：{{ readinessError }}</div>
            <div v-else-if="readiness && !readiness.ready" class="preview-hint is-warn">
              发布前待补齐 {{ readiness.missingCount }} 项，未达标前不能通过
            </div>
            <div v-else-if="readiness" class="preview-hint is-good">发布前体检已达标</div>
            <div
              v-if="currentArticle.originalScore != null || currentArticle.qualityScore != null"
              class="preview-hint"
            >
              原创度 {{ scoreText(currentArticle.originalScore, '%') }} · 质量分
              {{ scoreText(currentArticle.qualityScore, '分') }} · 相关性 {{ scoreText(currentArticle.relevanceScore, '分') }}
            </div>
          </div>
          <div class="preview-kicker">正文预览</div>
          <div class="preview-excerpt article-preview" v-html="highlightContent(currentArticle.content)"></div>
          <button type="button" class="preview-full-link" @click="openReview(currentArticle)">
            查看全文与发布前体检（AI 预审 / 栏目 / 审核意见）→
          </button>
        </div>
        <template #footer>
          <a-button danger :disabled="isPlatformMode || !currentArticle" @click="showRejectModal = true">
            驳回
          </a-button>
          <a-tooltip :title="previewPassBlockedReason">
            <a-button
              type="primary"
              class="preview-pass-btn"
              :disabled="isPlatformMode || !currentArticle || previewPassBlocked"
              @click="passArticle"
            >
              <template #icon><CheckCircleOutlined /></template>
              通过
            </a-button>
          </a-tooltip>
        </template>
      </UiDrawer>

      <!-- 驳回原因：小 Sheet，文案与逻辑沿用原驳回弹窗 -->
      <UiSheet
        v-model:open="showRejectModal"
        title="驳回原因"
        :width="420"
        confirm-text="确认驳回"
        @confirm="rejectArticle"
      >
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
      </UiSheet>

      <!-- 批量驳回：小 Sheet -->
      <UiSheet
        v-model:open="showBatchRejectModal"
        title="批量驳回"
        :width="420"
        confirm-text="确认驳回"
        :loading="batchLoading"
        @confirm="batchReject"
      >
        <a-alert message="提示" :description="`将批量驳回 ${selectedRows.length} 篇文章`" type="info" />
        <a-form layout="vertical">
          <a-form-item label="驳回原因">
            <a-select v-model:value="batchRejectReason" placeholder="选择原因" style="width: 100%">
              <a-select-option value="quality">文章质量不达标</a-select-option>
              <a-select-option value="sensitive">包含敏感内容</a-select-option>
            </a-select>
          </a-form-item>
        </a-form>
      </UiSheet>

      <!-- 优先级说明：小 Sheet -->
      <UiSheet v-model:open="showPriorityGuide" title="优先级说明" :width="420" :show-footer="false">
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
      </UiSheet>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import { useRouter } from 'vue-router'
import {
  ClockCircleOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DashboardOutlined,
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  InfoCircleOutlined,
  FileTextOutlined,
  FolderOutlined,
  UserOutlined,
  CopyOutlined,
  StarOutlined,
  FlagOutlined,
  GlobalOutlined,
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
import type { ReadinessResult } from '../../types/workspace'
import { portalPagesApi } from '../../api/portalPages'
import { portalSitesApi } from '../../api/portalSites'
import { vocabularyApi, findProfileQuestion, PROFILE_QUESTION_KEYS } from '../../api/siteBriefs'
import { describeHttpError } from '../../api/http'
import { langName, localeStateText } from '../../utils/localeStamps'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { UiCard, UiDrawer, UiSheet } from '../../components/ui'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { useAuthStore } from '../../stores/auth'
import { articleStatusMeta } from '../../utils/contentStatus'
import { formatDateTime, formatDecimal, formatPercent } from '../../utils/format'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const authStore = useAuthStore()
const router = useRouter()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()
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
/** 分页：这一口按 page/size 读，total 是全档条数 */
const page = ref(1)
const pageSize = ref(20)
/** 语言筛选：'all' 或源稿语言码（语言收口在后端分页里，本地不再按语言筛一遍） */
const languageFilter = ref('all')
const languageVocabularyOptions = ref<Array<{ code: string; label: string }>>([])

/** 站点筛选项；选中站点后按站点默认语言（中文源）审核，英文只在通过后自动派生 */
const siteOptions = ref<Array<{ id: number; name: string; defaultLocale?: string; enabledLocales?: string[] }>>([])
const siteFilter = ref<number | null>(null)
const siteSelectOptions = computed(() => siteOptions.value.map(site => ({
  value: site.id,
  label: site.name,
})))

const activeSite = computed(() => siteOptions.value.find(site => site.id === siteFilter.value) || null)

function parseSiteLocales(raw: any): string[] {
  if (Array.isArray(raw)) return raw.map((v: any) => String(v).trim()).filter(Boolean)
  return String(raw || '').split(',').map(v => v.trim()).filter(Boolean)
}

async function loadSiteOptions() {
  try {
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows
      .filter((s: any) => s?.id != null)
      .map((s: any) => {
        const enabledLocales = parseSiteLocales(s.enabledLocales)
        return {
          id: Number(s.id),
          name: String(s.name || s.code || s.id),
          defaultLocale: String(s.defaultLocale || enabledLocales[0] || 'zh-CN').trim(),
          enabledLocales,
        }
      })
  } catch {
    siteOptions.value = []
  }
}

function handleSiteChange(value: unknown) {
  const next = value == null || value === '' ? null : Number(value)
  if (next === siteFilter.value) return
  siteFilter.value = next
  if (next && activeSite.value) {
    const enabled = activeSite.value.enabledLocales || []
    languageFilter.value = activeSite.value.defaultLocale || enabled[0] || 'zh-CN'
  } else {
    languageFilter.value = 'all'
  }
  page.value = 1
  selectedRows.value = []
  loadData()
}
const reviewOpinion = ref('')
/** 审核在弹窗里做：打开哪一篇就把那一篇挂到 currentArticle 上 */
const reviewModalOpen = ref(false)
/** 点列表行打开右侧预览抽屉（440px），抽屉里展示预览与通过/驳回 */
const previewOpen = ref(false)
/** 发布前体检：发布口会拦下的缺项提前在审核阶段暴露，附修改建议与 AI/手动修改入口 */
const readiness = ref<ReadinessResult | null>(null)
const readinessLoading = ref(false)
const readinessError = ref('')
const aiFixing = ref(false)
const aiFixingCode = ref('')

const readinessBlocked = computed(() => !!readiness.value && !readiness.value.ready)
const aiFixableItems = computed(() => (readiness.value?.items || []).filter(item => item.aiFixable))
const passBlockedReason = computed(() => {
  if (normalizedRelevance(currentArticle.value) === 'off_topic') return 'AI 预审判定与站点业务无关，不能审核通过'
  if (readinessBlocked.value) {
    return `发布前体检还有 ${readiness.value?.missingCount ?? 0} 项未达标，请先按建议修改或让 AI 补齐`
  }
  return ''
})
/** 预览抽屉里的「通过」必须等发布前体检读到并达标后才放开 */
const previewPassBlocked = computed(() => {
  if (!currentArticle.value) return true
  if (normalizedRelevance(currentArticle.value) === 'off_topic') return true
  if (readinessLoading.value || !readiness.value) return true
  return !readiness.value.ready
})
const previewPassBlockedReason = computed(() => {
  if (!currentArticle.value) return ''
  if (normalizedRelevance(currentArticle.value) === 'off_topic') return 'AI 预审判定与站点业务无关，不能审核通过'
  if (readinessLoading.value || !readiness.value) {
    return readinessError.value
      ? `发布前体检读取失败：${readinessError.value}`
      : '发布前体检读取中，体检达标后才能通过'
  }
  if (!readiness.value.ready) {
    return `发布前体检还有 ${readiness.value.missingCount ?? 0} 项未达标，请先按建议修改或让 AI 补齐`
  }
  return ''
})

function hasReadinessGap(article: any) {
  return !!article?.readiness && article.readiness.ready === false
}

function applyReadinessSummary(article: any, result: ReadinessResult | null | undefined) {
  if (!article) return
  if (!result) {
    delete article.readiness
    return
  }
  article.readiness = {
    ready: result.ready,
    missingCount: result.missingCount,
    messages: (result.items || []).map(item => item.message),
  }
}

async function loadPreflight(article: any) {
  if (isPlatformMode.value || !article) {
    readiness.value = null
    readinessError.value = ''
    return
  }
  readinessLoading.value = true
  readinessError.value = ''
  try {
    const res = await reviewApi.preflight(articleIdOf(article), requestedTenantId.value ?? undefined)
    if (currentArticle.value !== article) return
    readiness.value = res
    applyReadinessSummary(article, res)
  } catch (error) {
    if (currentArticle.value !== article) return
    readiness.value = null
    readinessError.value = describeHttpError(error)
    logError('workspace/review-panel', error)
  } finally {
    readinessLoading.value = false
  }
}

function reloadPreflight() {
  if (currentArticle.value) loadPreflight(currentArticle.value)
}

/** 审核阶段「AI 修改」：codes 为空修所有可自动补齐项，传单个 code 只修那一项 */
async function aiFixArticle(codes?: string[]) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const article = currentArticle.value
  if (!article || aiFixing.value) return
  aiFixing.value = true
  aiFixingCode.value = codes && codes.length === 1 ? codes[0] : ''
  try {
    const res = await reviewApi.aiFix(articleIdOf(article), codes, requestedTenantId.value ?? undefined)
    if (res.title) article.title = res.title
    if (res.seoTitle) article.seoTitle = res.seoTitle
    if (res.seoDescription) article.seoDescription = res.seoDescription
    if (res.contentMd) article.content = res.contentMd
    if (res.faqJson) article.faqJson = res.faqJson
    if (res.coverImage) article.coverImage = res.coverImage
    const summary: ReadinessResult = res.readiness
    const row = articles.value.find(r => r.id === article.id || articleIdOf(r) === articleIdOf(article))
    if (row) {
      if (res.title) row.title = res.title
      applyReadinessSummary(row, summary)
    }
    if (currentArticle.value === article) {
      readiness.value = summary
      applyReadinessSummary(article, summary)
    }
    const appliedCount = res.applied?.length || 0
    if (appliedCount) {
      message.success(`AI 已补齐 ${appliedCount} 项`)
    }
    if (res.failed?.length) {
      message.warning(`AI 未能补齐：${res.failed.map(f => `${f.code}（${f.reason}）`).join('；')}`)
    }
    if (!appliedCount && !res.failed?.length) {
      message.info('AI 没有产生可回写的修改')
    }
  } catch (error) {
    message.error(`AI 修改失败：${describeHttpError(error)}`)
    logError('workspace/review-panel', error)
  } finally {
    aiFixing.value = false
    aiFixingCode.value = ''
  }
}

async function aiFixItem(code: string) {
  await aiFixArticle([code])
}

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

/** 与后端 PortalLocales.canonical 同一口径：小写、下划线转连字符，中文/英文各写法归一 */
function canonicalLocale(locale?: string | null): string {
  const value = String(locale || '').trim().toLowerCase().replace(/_/g, '-')
  if (!value) return ''
  if (value.startsWith('zh')) return 'zh-cn'
  if (value.startsWith('en')) return 'en'
  return value
}

/** 语言显示名：优先用后端词表里的 label，词表没有这个码就按公共语言名露出来，缺值摆 `—` */
function languageLabel(locale?: string | null): string {
  const raw = String(locale || '').trim()
  if (!raw) return '—'
  const key = canonicalLocale(raw)
  const matched = languageVocabularyOptions.value.find(option => canonicalLocale(option.code) === key)
  return matched?.label || langName(raw)
}

/** 语言筛选项：词表给的语言 + 当前页里读到但词表没给的语言（不编造没出现过的选项） */
const languageFilterOptions = computed(() => {
  const options: Array<{ value: string; label: string }> = [{ value: 'all', label: '全部语言' }]
  const seen = new Set<string>([''])
  // 选中站点时优先摆该站点启用的源语言档位（站点默认语言在前）
  const site = activeSite.value
  const siteLocales = site
    ? [site.defaultLocale || '', ...(site.enabledLocales || [])].filter(Boolean)
    : []
  for (const code of siteLocales) {
    const key = canonicalLocale(code)
    if (seen.has(key)) continue
    seen.add(key)
    options.push({ value: code, label: langName(code) })
  }
  for (const option of languageVocabularyOptions.value) {
    const key = canonicalLocale(option.code)
    if (seen.has(key)) continue
    seen.add(key)
    options.push({ value: option.code, label: option.label || langName(option.code) })
  }
  for (const article of articles.value) {
    const raw = String(article?.sourceLocale || '').trim()
    const key = canonicalLocale(raw)
    if (!key || seen.has(key)) continue
    seen.add(key)
    options.push({ value: raw, label: langName(raw) })
  }
  return options
})

async function loadLanguageVocabulary() {
  try {
    const vocabulary = await vocabularyApi.portalVocabulary()
    const question = findProfileQuestion(vocabulary, PROFILE_QUESTION_KEYS.languages)
    languageVocabularyOptions.value = (question?.options || [])
      .filter(option => option && option.code)
      .map(option => ({ code: String(option.code), label: String(option.label || option.code) }))
  } catch (error) {
    // 词表取不到时只露语言码与公共语言名，不编一份语言清单
    languageVocabularyOptions.value = []
    logError('workspace/review-panel', error)
  }
}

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
    await loadPreflight(article)
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
    logError('workspace/review-panel', error)
  }
}

// 待审列表这一发读回来的成因（M-P82）：那一句「这一种空是哪一种」由后端答，界面逐字念。
// 列表按 page/size 向后端分页读，total 是全档条数；翻过头时退回最后一页重读一次。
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
  if (languageFilter.value !== 'all') {
    parts.push(`${siteFilter.value ? '源语言' : '语言'}＝${languageLabel(languageFilter.value)}`)
  }
  if (siteFilter.value && activeSite.value) {
    parts.unshift(`站点＝${activeSite.value.name}`)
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
  if (s >= 80) return 'var(--ui-green-text)'
  if (s >= 60) return 'var(--ui-orange-text)'
  return 'var(--ui-danger-text)'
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
    // 重新预审会消掉「预审结论过期」这类缺项，顺手刷新发布前体检
    await loadPreflight(article)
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
  readiness.value = null
  readinessError.value = ''
  aiFixingCode.value = ''
  if (!isPlatformMode.value) loadColumnPages()
}

function openReview(article: any) {
  previewOpen.value = false
  selectArticle(article)
  reviewModalOpen.value = true
  loadPreflight(article)
}

function openPreview(article: any) {
  selectArticle(article)
  previewOpen.value = true
  loadPreflight(article)
}

function closeReview() {
  reviewModalOpen.value = false
  currentArticle.value = null
}

// 点遮罩/右上角关弹窗同样把选中态清掉，避免下次打开残留上一篇的意见与栏目
watch(reviewModalOpen, (open) => {
  if (!open && !previewOpen.value) currentArticle.value = null
})

// 关预览抽屉时同样清掉选中态（如果完整审核弹窗没开着）
watch(previewOpen, (open) => {
  if (!open && !reviewModalOpen.value) currentArticle.value = null
})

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

/** AI 预审给出的风险点一键写进审核意见，退回/驳回时可直接用，不用手打 */
function writeRiskFlagsToOpinion() {
  const flags: string[] = currentArticle.value?.aiRiskFlags || []
  if (!flags.length) return
  insertOpinion(`风险点：${flags.join('；')}`)
}

function editArticle(record: any, focus?: string) {
  if (!record) return
  router.push({
    name: 'workspace-article-edit',
    params: { id: record.articleId ?? record.id },
    ...(focus ? { query: { focus } } : {}),
  })
}

async function loadReviewStats() {
  // 统计按客户算：平台档没有「这一家」，这一发不发（四张卡由 cardsUnreadable 摆 `—`）
  if (isPlatformMode.value) return
  try {
    const res = (siteFilter.value
      ? await reviewApi.getReviewStats(requestedTenantId.value ?? undefined, {
          siteId: siteFilter.value,
          sourceLocale: languageFilter.value,
        })
      : await reviewApi.getReviewStats(requestedTenantId.value ?? undefined)) as any
    if (res) {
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

function handleLanguageChange(value: unknown) {
  const next = String(value || 'all')
  if (next === languageFilter.value) return
  languageFilter.value = next
  page.value = 1
  selectedRows.value = []
  loadData()
}

function handlePageChange(nextPage: number, nextSize?: number) {
  const normalizedSize = Number(nextSize) || pageSize.value
  if (normalizedSize !== pageSize.value) {
    pageSize.value = normalizedSize
    page.value = 1
  } else {
    const target = Number(nextPage) || 1
    if (target === page.value) return
    page.value = target
  }
  selectedRows.value = []
  loadData()
}

function paginationTotalText(total: number, range: [number, number]) {
  return `第 ${range[0]}-${range[1]} 条 / 共 ${total} 篇`
}

async function loadData() {
  // 待审按客户分开存：平台档没有「这一家」，这一发不发、旧行清掉（四张卡一并摆 `—`）
  if (isPlatformMode.value) {
    articles.value = []
    currentArticle.value = null
    reviewModalOpen.value = false
    previewOpen.value = false
    selectedRows.value = []
    page.value = 1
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
    const sourceMode = !!siteFilter.value
    const articlesRes = await reviewApi.pendingList({
      page: page.value,
      size: pageSize.value,
      tenantId: requestedTenantId.value ?? undefined,
      ...(unjudged ? { relevance: 'unjudged' } : {}),
      ...(sourceMode
        ? { siteId: siteFilter.value!, sourceLocale: languageFilter.value || 'all' }
        : (languageFilter.value !== 'all' ? { locale: languageFilter.value } : {})),
    }) as any
    const fetchedTotal = Number(articlesRes?.total) || 0
    const lastPage = Math.max(1, Math.ceil(fetchedTotal / pageSize.value))
    // 审完最后一页最后一篇后旧页号可能已经翻过头：退回最后一页重读一次
    if (fetchedTotal > 0 && page.value > lastPage) {
      page.value = lastPage
      await loadData()
      return
    }
    if (fetchedTotal === 0 && page.value > 1) {
      page.value = 1
      await loadData()
      return
    }
    articles.value = articlesRes?.records || []
    listTotal.value = fetchedTotal
    // 这一档的空是「筛出来的这一档没有」，把后端那句通用空态换成这筛选自己的话
    const unjudgedEmptyLine = languageFilter.value !== 'all'
      ? `当前没有语言为「${languageLabel(languageFilter.value)}」且「相关性未判定」的待审文章`
      : '当前没有「相关性未判定」的待审文章'
    listEmptyLine.value = unjudged && !articles.value.length
      ? unjudgedEmptyLine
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
    const res = await reviewApi.approve(
      articleIdOf(article),
      reviewOpinion.value,
      requestedTenantId.value ?? undefined,
      confirmRelevance
    ) as any
    const task = res?.translationTask
    if (task?.status === 'translating' && task.targetLocales?.length) {
      message.success(`审核通过，正在自动补译：${task.targetLocales.map((l: string) => langName(l)).join('、')}`)
    } else if (task?.status === 'failed') {
      message.warning(`审核通过，但自动补译未完成：${task.message || '请到文章列表手动翻译'}`)
    } else {
      message.success('审核通过')
    }
    reviewModalOpen.value = false
    previewOpen.value = false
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
  if (readinessBlocked.value) {
    message.warning(`发布前体检还有 ${readiness.value?.missingCount ?? 0} 项未达标，请先按建议修改或让 AI 补齐`)
    loadPreflight(article)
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
    reviewModalOpen.value = false
    previewOpen.value = false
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
  if (!rows.length) return
  // 发布前体检未达标的稿子不进批量通过：否则发布时照样被门禁拦下
  const readinessReady = rows.filter(row => row.readiness?.ready !== false)
  const readinessBlockedCount = rows.length - readinessReady.length
  const passable = readinessReady.filter(row => normalizedRelevance(row) === 'relevant')
  const blocked = readinessReady.length - passable.length
  if (!passable.length) {
    if (readinessBlockedCount === rows.length) {
      message.warning(`选中的 ${rows.length} 篇发布前体检还有未达标项，不能批量通过，请逐篇打开按建议修改`)
      return
    }
    // 批量通过不替人做相关性确认：unknown / off_topic 的稿子必须逐篇核对，
    // 否则「人工确认」这一跳被一个批量按钮绕过去了。
    message.warning(`选中的 ${rows.length} 篇都没有「与站点业务相关」的 AI 结论（无关或待确认），不能批量通过，请逐篇核对`)
    return
  }
  await batchReview('approve', reviewOpinion.value || '批量通过', '通过', passable)
  if (blocked > 0) {
    message.info(`另有 ${blocked} 篇相关性待确认或判定无关，未批量通过，请逐篇核对`)
  }
  if (readinessBlockedCount > 0) {
    message.info(`另有 ${readinessBlockedCount} 篇发布前体检未达标，未批量通过，请逐篇打开补齐`)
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

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['workspace.review-panel.intro']
  robot.announce(
    { key: 'workspace.review-panel.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadLanguageVocabulary()
  loadSiteOptions()
  loadData()
})

// 顶栏切客户不会重挂这一屏：待审列表与统计都是那一家的，切过去要跟着换；
// 语言与翻页都是那一家的口径，切客户时回到第一页、清掉站点与语言筛选
watch(requestedTenantId, () => {
  page.value = 1
  siteFilter.value = null
  languageFilter.value = 'all'
  selectedRows.value = []
  loadSiteOptions()
  loadData()
})

// 「相关性未判定」是后端筛选（分页/total 都由后端算），进出这一档要回到第一页重读；
// 其余状态项仍在本地过滤，不必重发请求
watch(statusFilter, (next, prev) => {
  const entering = next === 'relevance_unjudged'
  const leaving = prev === 'relevance_unjudged'
  if (entering || leaving) {
    page.value = 1
    selectedRows.value = []
    loadData()
  }
})

</script>

<style scoped lang="less">
.review-panel-page {
  width: 100%;
  padding: 0;
  font-family: var(--ui-font-family);
  color: var(--ui-label);

  .scope-hint {
    margin-bottom: var(--ui-gap);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* 顶部 KPI 条：四格等宽纯白指标卡，数据口径同 reviewApi.getReviewStats */
.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
}

.kpi-row .kpi-card {
  position: relative;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  border-radius: var(--ui-radius-tile);
}

.kpi-ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  font-size: 18px;
}

.kpi-ico--pending {
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
}

.kpi-ico--passed {
  background: color-mix(in srgb, var(--ui-green-text) 12%, var(--ui-surface));
  color: var(--ui-green-text);
}

.kpi-ico--rejected {
  background: color-mix(in srgb, var(--ui-danger-text) 12%, var(--ui-surface));
  color: var(--ui-danger-text);
}

.kpi-ico--rate {
  background: color-mix(in srgb, var(--ui-orange-text) 12%, var(--ui-surface));
  color: var(--ui-orange-text);
}

.kpi-body {
  min-width: 0;
}

.stat-value {
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

.kpi-label {
  margin-top: 2px;
  font-size: var(--ui-font-micro);
  color: var(--ui-label-2);
}

.kpi-extra {
  position: absolute;
  right: 14px;
  bottom: 10px;
  font-size: var(--ui-font-micro);
  color: var(--ui-label-3);
  font-variant-numeric: tabular-nums;
}

/* 文章列表：纯白内容卡，玻璃只留给浮层与控件 */
.list-panel {
  overflow: hidden;
  border-radius: var(--ui-radius-card);
}

.list-head {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--ui-hairline);
}

.list-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.panel-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  color: var(--ui-label);
}

.list-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.list-page-note {
  font-size: var(--ui-font-caption);
  font-weight: 400;
  color: var(--ui-label-3);
  white-space: nowrap;
}

.batch-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.batch-count {
  margin-right: 4px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.list-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.seg {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.seg .filter-tag {
  margin-inline-end: 0;
  border-radius: var(--ui-radius-pill);
  font-size: var(--ui-font-caption);
  cursor: pointer;
  user-select: none;
  transition: box-shadow var(--ui-dur-fast) ease;
}

.seg .filter-tag.active {
  box-shadow: 0 0 0 2px var(--ui-focus-ring);
}

.list-tools-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.lang-filter {
  width: 140px;
}

.list-search {
  width: 280px;
  max-width: 100%;
}

.list-table-wrap {
  overflow-x: auto;
}

.article-table {
  width: 100%;
  min-width: 1120px;
  border-collapse: collapse;
  table-layout: auto;
}

.article-table thead th {
  padding: 10px 14px;
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  color: var(--ui-label-2);
  text-align: left;
  white-space: nowrap;
}

.article-table tbody td {
  padding: 10px 14px;
  border-bottom: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label-2);
  vertical-align: middle;
}

.article-card-item {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.article-card-item:hover td {
  background: var(--ui-fill-hover);
}

.article-card-item.is-urgent td:first-child {
  box-shadow: inset 3px 0 0 var(--ui-danger-text);
}

.col-check {
  width: 44px;
  padding-right: 0 !important;
}

.col-title {
  min-width: 280px;
  max-width: 460px;
}

.col-lang {
  white-space: nowrap;
}

.lang-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
}

.col-action {
  width: 84px;
  white-space: nowrap;
}

.title-text {
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

.title-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.title-tags .ant-tag {
  margin-inline-end: 0;
}

.cell-num,
.cell-time {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.cell-scores {
  white-space: nowrap;
}

.cell-scores .mini-score {
  margin-right: 8px;
}

.article-table td .ant-tag {
  margin-inline-end: 0;
}

.mini-score {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.mini-score-empty {
  color: var(--ui-label-3);
}

.empty-list {
  padding: 44px 16px;
}

.filter-miss {
  margin: 0;
  text-align: center;
  font-size: var(--ui-font-body);
  line-height: 1.7;
  color: var(--ui-label-2);
}

.list-pager {
  display: flex;
  justify-content: flex-end;
  padding: 10px 16px;
  border-top: 1px solid var(--ui-hairline);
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
  font-size: var(--ui-font-body);
  color: var(--ui-label-2);
}

@media (max-width: 1080px) {
  .kpi-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}


/* 审核弹窗（完整审核：正文、发布前体检、AI 预审、意见与结论） */
.review-modal-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.review-modal-head {
  flex: none;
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
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.read-title {
  margin: 0 0 8px;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-page-title);
  font-weight: var(--ui-font-page-title-weight);
  line-height: var(--ui-font-page-title-line);
  color: var(--ui-label);
}

.read-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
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
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  white-space: nowrap;
}

.column-select {
  width: 220px;
}

.review-modal-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: var(--ui-gap);
  height: min(56vh, 560px);
  min-height: 360px;
}

.modal-read-pane {
  min-width: 0;
  overflow-y: auto;
  padding-right: 16px;
  border-right: 1px solid var(--ui-hairline);
}

.modal-inspect-pane {
  min-width: 0;
  overflow-y: auto;
  padding-right: 4px;
}

.article-kicker {
  margin-bottom: 8px;
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 1px;
  color: var(--ui-label-3);
}

.article-preview {
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: 1.85;
  color: var(--ui-label);
  word-break: break-word;

  :deep(h1) {
    margin: 0 0 16px;
    font-size: var(--ui-font-page-title);
    font-weight: var(--ui-font-page-title-weight);
    line-height: var(--ui-font-page-title-line);
  }

  :deep(h2) {
    margin: 24px 0 12px;
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.4;
  }

  :deep(h3) {
    margin: 16px 0 8px;
    font-size: var(--ui-font-body);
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
    border-radius: var(--ui-radius-field);
  }

  :deep(blockquote) {
    margin: 0 0 16px;
    padding: 8px 16px;
    border-left: 3px solid var(--ui-accent);
    background: var(--ui-surface-subtle);
    color: var(--ui-label-2);
  }

  :deep(a) {
    color: var(--ui-accent-text);
  }

  :deep(pre) {
    margin: 0 0 16px;
    padding: 12px;
    overflow-x: auto;
    border-radius: var(--ui-radius-field);
    background: var(--ui-surface-subtle);
    font-size: var(--ui-font-caption);
  }

  :deep(code) {
    font-size: var(--ui-font-caption);
  }

  :deep(table) {
    width: 100%;
    margin-bottom: 16px;
    border-collapse: collapse;
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-caption);
  }

  :deep(th),
  :deep(td) {
    padding: 8px;
    border: 1px solid var(--ui-hairline);
    text-align: left;
  }
}

/* 发布前体检：发布口会拦下的缺项在审核弹窗里提前露出 */
.readiness-card {
  padding: 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.readiness-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.readiness-ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
  font-size: 14px;
}

.readiness-head b {
  font-size: var(--ui-font-body);
  color: var(--ui-label);
}

.readiness-head .ant-btn {
  margin-left: auto;
}

.readiness-loading {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.readiness-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.readiness-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--ui-hairline);

  &:first-child {
    border-top: none;
    padding-top: 0;
  }
}

.readiness-item-main {
  min-width: 0;
}

.readiness-item-msg {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

.readiness-item-suggestion {
  margin-top: 4px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.readiness-item-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 6px;
}

.ai-card {
  padding: 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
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
  border-radius: 50%;
  background: var(--ui-surface);
  color: var(--ui-accent-text);
  font-size: 14px;
  box-shadow: var(--ui-shadow-control);
}

.ai-head b {
  font-size: var(--ui-font-body);
  color: var(--ui-label);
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
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.verdict--good {
  background: color-mix(in srgb, var(--ui-green-text) 12%, var(--ui-surface));
  color: var(--ui-green-text);
}

.verdict--warn {
  background: color-mix(in srgb, var(--ui-orange-text) 12%, var(--ui-surface));
  color: var(--ui-orange-text);
}

.verdict--bad {
  background: color-mix(in srgb, var(--ui-danger-text) 12%, var(--ui-surface));
  color: var(--ui-danger-text);
}

.verdict--neutral {
  background: var(--ui-fill);
  color: var(--ui-label-2);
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
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface);
}

.score-cell .lab {
  margin-bottom: 4px;
  font-size: var(--ui-font-micro);
  color: var(--ui-label-2);
  white-space: nowrap;
}

.score-cell .val {
  margin-bottom: 4px;
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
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
  font-size: var(--ui-font-micro);
  font-weight: 600;
  color: var(--ui-label-2);
}

.ai-opinion {
  margin: 0;
  font-size: var(--ui-font-body);
  line-height: 1.7;
  color: var(--ui-label);
}

.ai-risk {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: var(--ui-radius-sm);
  background: color-mix(in srgb, var(--ui-orange-text) 12%, var(--ui-surface));
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
}

.ai-risk > .anticon {
  flex: none;
  margin-top: 2px;
  color: var(--ui-orange-text);
}

.ai-risk-body {
  min-width: 0;
}

.ai-risk .ai-sub {
  margin: 0 0 8px;
  color: var(--ui-orange-text);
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
  margin: 14px 0;
  background: var(--ui-hairline);
}

.sec-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
}

.sec-title span {
  font-size: var(--ui-font-caption);
  font-weight: 400;
  color: var(--ui-label-3);
}

.tpl-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.tpl-row .template-tag {
  margin-inline-end: 0;
  border-radius: var(--ui-radius-pill);
  cursor: pointer;
}

.opinion-input {
  width: 100%;
}

.modal-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}

.foot-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.foot-hint .anticon {
  color: var(--ui-accent-text);
}

.foot-btns {
  display: flex;
  gap: 8px;
  min-width: 280px;
}

.foot-btns .pass-btn {
  flex: 1;
}

.foot-btns .reject-btn {
  flex: 0 0 96px;
}

.review-modal-empty {
  padding: 32px 0;
}

/* 右侧 440px 预览抽屉：点击列表行打开，底部固定 驳回 / 通过 */
.preview-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.preview-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.preview-tags .ant-tag {
  margin-inline-end: 0;
}

.preview-title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.4;
  color: var(--ui-label);
}

.preview-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.preview-meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.preview-hints {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.preview-hint {
  padding: 7px 10px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);

  &.is-good {
    border-color: color-mix(in srgb, var(--ui-green-text) 24%, transparent);
    color: var(--ui-green-text);
  }

  &.is-warn {
    border-color: color-mix(in srgb, var(--ui-orange-text) 24%, transparent);
    color: var(--ui-orange-text);
  }

  &.is-bad {
    border-color: color-mix(in srgb, var(--ui-danger-text) 24%, transparent);
    color: var(--ui-danger-text);
  }
}

.preview-kicker {
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 1px;
  color: var(--ui-label-3);
}

.preview-excerpt {
  max-height: 260px;
  overflow: hidden;
  padding: 12px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.preview-full-link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-pressed);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: var(--ui-radius-sm);
  }
}

.preview-pass-btn {
  min-width: 96px;
}

@media (max-width: 960px) {
  .review-modal-grid {
    grid-template-columns: 1fr;
    height: auto;
    min-height: 0;
  }

  .modal-read-pane {
    max-height: 360px;
    padding-right: 0;
    padding-bottom: 16px;
    border-right: none;
    border-bottom: 1px solid var(--ui-hairline);
  }

  .modal-inspect-pane {
    overflow: visible;
  }
}
</style>
