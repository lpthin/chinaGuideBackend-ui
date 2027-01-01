<template>
  <div class="cluster-panel-page">
    <!-- 屏名只认路由那一份：原来这块页头自己写了「聚类蒸馏」，菜单和菜单名都不叫这个 -->
    <PageTitle :embedded="embedded" description="智能聚类，一键生成优质内容建议" />
    <a-spin :spinning="loading">

      <div class="topic-layout">
        <!-- 左 320px：种子词/筛选 + 统计/分布（可滚动） -->
        <aside class="topic-side">
          <UiCard class="side-card" padding="none">
            <div class="side-scroll">
              <section class="side-section">
                <div class="side-section__head">
                  <h3 class="side-title">找选题</h3>
                  <span class="side-sub">搜索聚类与关键词，按优先级筛选</span>
                </div>
                <div class="side-filters">
                  <a-input-search
                    v-model:value="searchText"
                    placeholder="搜索聚类 / 关键词"
                    allow-clear
                    class="side-field"
                    @search="filterClusters"
                  />
                  <a-select v-model:value="priorityFilter" class="side-field" placeholder="优先级" allowClear>
                    <a-select-option value="all">全部优先级</a-select-option>
                    <a-select-option value="high">高 (≥80)</a-select-option>
                    <a-select-option value="medium">中 (60-79)</a-select-option>
                    <a-select-option value="low">低 (&lt;60)</a-select-option>
                  </a-select>
                </div>
              </section>

              <section class="side-section">
                <div class="side-section__head">
                  <h3 class="side-title">聚类概览</h3>
                </div>
                <div class="stat-list">
                  <div
                    v-for="item in statItems"
                    :key="item.key"
                    class="stat-card"
                    :class="`stat-card--${item.color}`"
                  >
                    <span class="stat-card__icon"><component :is="item.icon" /></span>
                    <span class="stat-card__label">{{ item.label }}</span>
                    <span class="stat-card__value">{{ item.value }}</span>
                  </div>
                </div>
              </section>

              <section class="side-section">
                <div class="side-section__head">
                  <h3 class="side-title">质量与优先级分布</h3>
                </div>
                <div class="chart-block">
                  <div class="chart-title">
                    <RadarChartOutlined class="chart-title__icon chart-title__icon--accent" />
                    <span>聚类质量雷达图</span>
                  </div>
                  <div ref="radarChartRef" class="chart-container"></div>
                </div>
                <div class="chart-block">
                  <div class="chart-title">
                    <BarChartOutlined class="chart-title__icon chart-title__icon--green" />
                    <span>聚类优先级排行</span>
                  </div>
                  <div ref="priorityRankChartRef" class="chart-container"></div>
                </div>
              </section>
            </div>
          </UiCard>
        </aside>

        <!-- 右：聚类选题列表 -->
        <section class="topic-main">
          <UiCard class="list-card" padding="none">
            <template #header>
              <div class="list-head">
                <div class="list-head__titles">
                  <h3 class="list-title">聚类列表</h3>
                  <p class="list-sub">优先级高的排在前面；勾选后可批量生成建议或删除</p>
                </div>
                <div v-if="canManageKeywords" class="toolbar__actions">
                  <a-button
                    danger
                    :loading="clearing"
                    :disabled="selectedClusterKeys.length === 0"
                    @click="batchDeleteClusters"
                  >
                    <template #icon><DeleteOutlined /></template>
                    批量删除{{ selectedClusterKeys.length > 0 ? ` (${selectedClusterKeys.length})` : '' }}
                  </a-button>
                  <a-button :loading="generating" :disabled="generating" @click="generateAllSuggestions">
                    <template #icon><RocketOutlined /></template>
                    批量生成建议
                  </a-button>
                  <a-button
                    type="primary"
                    class="primary-action"
                    :loading="distilling"
                    :disabled="distilling"
                    @click="distillAll"
                  >
                    <template #icon><ExperimentOutlined /></template>
                    {{ distilling ? '蒸馏中...' : '一键智能蒸馏' }}
                  </a-button>
                </div>
              </div>
            </template>
            <div class="list-body">
        <!-- Cluster Table -->
        <DataTable
          :scroll="{ x: 1000 }"
          :columns="tableColumns"
          :data-source="filteredClusters"
          :loading="loading"
          :row-selection="canManageKeywords ? {
            selectedRowKeys: selectedClusterKeys,
            onChange: (keys: (string | number)[]) => selectedClusterKeys = keys,
            preserveSelectedRowKeys: true,
          } : undefined"
          :pagination="{ pageSize: 8, showSizeChanger: true, pageSizeOptions: ['8', '16', '32'] }"
          :row-key="(record: any) => record.id"
          size="middle"
          bordered
        >
          <!-- 这一格没行的那一句只认后端（M-P77）：这张表空会被读成「这一家没蒸馏过聚类」，
               「这一档读不到」「这一页翻过了头」与「真的没有」是三种完全不同的空，界面不改写、不合并。
               以前这里写死一句「暂无聚类数据，点击上方「一键智能蒸馏」开始」，三种念法念出来是同一句。 -->
          <template #emptyText>
            <empty-list-hint
              :loading="loading"
              :read-failed="clustersReadFailed"
              :retry="loadData"
              :empty-line="clustersEmptyLine"
              :empty-reason="clustersEmptyReason"
              :can-create="canManageKeywords"
              create-label="一键智能蒸馏"
              @create="distillAll"
            />
          </template>

          <!-- Priority column with progress -->
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'priority'">
              <div class="priority-cell">
                <a-progress
                  type="line"
                  :percent="record.priority || 0"
                  :show-info="false"
                  size="small"
                  :stroke-color="getPriorityColor(record.priority)"
                  style="width: 80px; margin-right: 8px"
                />
                <a-tag :color="getPriorityTagColor(record.priority)" class="priority-tag-sm">
                  P{{ record.priority || 0 }}
                </a-tag>
              </div>
            </template>

            <template v-else-if="column.key === 'suggestedColumn'">
              <a-tag v-if="columnLabel(record.suggestedCategory)" color="purple">
                {{ columnLabel(record.suggestedCategory) }}
              </a-tag>
              <span v-else class="gray-hint">—</span>
            </template>

            <template v-else-if="column.key === 'keywords'">
              <div class="kw-tag-cloud-sm">
                <a-tag
                  v-for="kw in (record.keywords || []).slice(0, 4)"
                  :key="kw"
                  size="small"
                  class="kw-tag-sm"
                >
                  {{ kw }}
                </a-tag>
                <a-tag v-if="(record.keywords || []).length > 4" size="small" class="more-kw-tag">
                  +{{ (record.keywords || []).length - 4 }}
                </a-tag>
                <span v-if="!record.keywords?.length" class="empty-hint">—</span>
              </div>
            </template>

            <template v-else-if="column.key === 'suggestions'">
              <span v-if="record.contentSuggestions?.length">
                <a-tag color="green" class="count-tag">
                  <BulbOutlined /> {{ record.contentSuggestions.length }}
                </a-tag>
                <a
                  class="expand-link"
                  @click.stop="showClusterDetail(record)"
                >
                  查看
                </a>
              </span>
              <span v-else class="gray-hint">—</span>
            </template>

            <template v-else-if="column.key === 'date'">
              <span class="gray-hint">{{ formatDate(record.createdAt) }}</span>
            </template>

            <template v-else-if="column.key === 'actions'">
              <a-space size="small">
                <a-tooltip v-if="canManageKeywords" title="查看/编辑内容建议">
                  <a-button type="link" size="small" @click="openSuggestionModal(record)">
                    <BulbOutlined />
                  </a-button>
                </a-tooltip>
                <a-tooltip v-if="canManageKeywords" title="生成文章">
                  <a-button type="link" size="small" @click="generateSingleArticle(record)">
                    <EditOutlined />
                  </a-button>
                </a-tooltip>
                <a-tooltip title="详情">
                  <a-button type="link" size="small" @click="showClusterDetail(record)">
                    <EyeOutlined />
                  </a-button>
                </a-tooltip>
                <a-dropdown v-if="canManageKeywords" :trigger="['click']">
                  <template #overlay>
                    <a-menu>
                      <a-menu-item danger @click="deleteCluster(record)">
                        <DeleteOutlined /> 删除
                      </a-menu-item>
                    </a-menu>
                  </template>
                  <a-button type="text" size="small"><MoreOutlined /></a-button>
                </a-dropdown>
              </a-space>
            </template>
          </template>
              </DataTable>
            </div>
          </UiCard>
        </section>
      </div>

      <!-- Modals -->
      <a-modal v-model:open="showClusterModal" title="聚类详情" width="700px" :footer="null">
        <div v-if="selectedCluster" class="cluster-detail">
          <div class="detail-row">
            <div class="detail-label">聚类名称</div>
            <div class="detail-value">{{ selectedCluster.name }}</div>
          </div>
          <div class="detail-row">
            <div class="detail-label">优先级</div>
            <div class="detail-value">
              <a-tag :color="getPriorityTagColor(selectedCluster.priority)">
                P{{ selectedCluster.priority }}
              </a-tag>
            </div>
          </div>
          <div class="detail-row">
            <div class="detail-label">搜索意图</div>
            <div class="detail-value">{{ selectedCluster.searchIntent || '-' }}</div>
          </div>
          <div class="detail-row">
            <div class="detail-label">文章方向</div>
            <div class="detail-value">{{ selectedCluster.articleDirection || '-' }}</div>
          </div>
          <div class="detail-row">
            <div class="detail-label">建议栏目</div>
            <div class="detail-value">
              <a-tag v-if="columnLabel(selectedCluster.suggestedCategory)" color="purple">
                {{ columnLabel(selectedCluster.suggestedCategory) }}
              </a-tag>
              <span v-else class="gray-hint">—</span>
            </div>
          </div>
          <div class="detail-row">
            <div class="detail-label">关键词列表</div>
            <div class="detail-value">
              <div class="kw-cloud">
                <a-tag
                  v-for="kw in (selectedCluster.keywords || []).slice(0, 10)"
                  :key="kw"
                  size="small"
                  class="kw-tag"
                >
                  {{ kw }}
                </a-tag>
                <a-tag v-if="(selectedCluster.keywords || []).length > 10" size="small" class="more-kw-tag">
                  +{{ (selectedCluster.keywords || []).length - 10 }}
                </a-tag>
              </div>
            </div>
          </div>
          <div class="detail-row">
            <div class="detail-label">创建时间</div>
            <div class="detail-value">{{ formatDate(selectedCluster.createdAt) }}</div>
          </div>
          <div class="detail-actions">
            <a-button type="primary" @click="generateSuggestions(selectedCluster)">
              <template #icon><BulbOutlined /></template>
              生成内容建议
            </a-button>
            <a-button @click="generateSingleArticle(selectedCluster)">
              <template #icon><EditOutlined /></template>
              生成文章
            </a-button>
          </div>
        </div>
      </a-modal>

      <!-- 内容建议编辑弹窗 -->
      <a-modal
        v-model:open="suggestionModalOpen"
        :title="`内容建议 · ${editingCluster?.name || ''}`"
        width="94vw"
        :footer="null"
        destroy-on-close
        :body-style="{ maxHeight: '78vh', overflowY: 'auto' }"
      >
        <div v-if="editingSuggestions.length === 0" class="suggestion-empty">
          <a-empty description="暂无内容建议，点击下方按钮重新生成" />
        </div>
        <div v-else>
          <a-row :gutter="[12, 12]">
            <a-col
              v-for="(sug, i) in pagedEditingSuggestions"
              :key="editingPage * 100 + i"
              :xs="24"
              :sm="8"
            >
              <div class="suggestion-card">
                <div class="suggestion-card__head">
                  <span class="suggestion-card__index">#{{ editingPage * editingPageSize + i + 1 }}</span>
                  <a-input v-model:value="sug.title" class="suggestion-card__title" borderless placeholder="标题" />
                  <a-tag :color="getScoreTagColor(sug.score)" size="small">{{ sug.score == null ? '-' : sug.score + '分' }}</a-tag>
                </div>
                <div class="suggestion-card__body">
                  <a-textarea
                    v-model:value="sug.contentPrompt"
                    :rows="3"
                    placeholder="生成提示词"
                    class="suggestion-card__textarea"
                  />
                  <a-input v-model:value="sug.reason" placeholder="生成依据（可选）" class="suggestion-card__reason" />
                </div>
              </div>
            </a-col>
          </a-row>
          <div v-if="editingTotalPages > 1" class="suggestion-pagination">
            <a-pagination
              v-model:current="editingPage"
              :total="editingSuggestions.length"
              :page-size="editingPageSize"
              size="small"
              show-less-items
            />
          </div>
        </div>
        <div class="suggestion-edit-footer">
          <a-button @click="suggestionModalOpen = false">取消</a-button>
          <a-button
            :loading="regeneratingSuggestions" :disabled="regeneratingSuggestions"
            @click="regenerateSuggestions"
          >
            <ReloadOutlined /> 重新生成
          </a-button>
          <a-button
            type="primary"
            :loading="savingSuggestions"
            :disabled="editingSuggestions.length === 0"
            @click="saveSuggestions"
          >
            <SaveOutlined /> 保存
          </a-button>
        </div>
      </a-modal>

      <!-- 两阶段蒸馏：抽屉（loading → 预览勾选 → 确认保存） -->
      <a-drawer
        v-model:open="distillDrawerOpen"
        @close="closeDistillDrawer"
        title="一键智能蒸馏 · 预览结果"
        width="980px"
        :mask-closable="false"
        :close-on-click-modal="false"
        destroy-on-close
      >
        <!-- 阶段 0：蒸馏 loading -->
        <div v-if="distillPhase === 'loading'" class="drawer-loading">
          <a-spin size="large" />
          <div class="drawer-loading__title">正在智能蒸馏…</div>
          <p class="drawer-loading__desc">
            {{ distillSource
              ? '正在按 ' + (distillSource === 'rule_fallback' ? '规则聚类' : 'AI模型') + ' 聚合关键词'
              : '正在拉取待蒸馏关键词、执行聚类算法与内容建议…' }}
          </p>
          <a-progress :percent="distillProgress" status="active" style="width: 380px" />
          <div class="drawer-loading__steps">阶段 {{ currentDistillStep }} / {{ totalDistillSteps }}</div>
        </div>

        <!-- 错误态（蒸馏失败/无词） -->
        <div v-else-if="distillError && previewClusters.length === 0" class="drawer-empty">
          <ExperimentOutlined class="empty-icon" />
          <div class="empty-title">蒸馏异常</div>
          <p class="empty-desc">{{ distillError }}</p>
          <a-space>
            <a-button @click="closeDistillDrawer"><CloseOutlined /> 关闭</a-button>
            <a-button type="primary" @click="distillAll"><ExperimentOutlined /> 重新蒸馏</a-button>
          </a-space>
        </div>

        <!-- 阶段 1：预览结果 -->
        <template v-else>
          <!-- 顶部：摘要 + 搜索筛选 -->
          <div class="drawer-summary">
            <a-row :gutter="[12, 12]">
              <a-col :xs="12" :sm="6">
                <div class="mini-stat mini-stat--total">
                  <div class="mini-stat__value">{{ previewStats.total }}</div>
                  <div class="mini-stat__label">识别聚类</div>
                </div>
              </a-col>
              <a-col :xs="12" :sm="6">
                <div class="mini-stat mini-stat--selected">
                  <div class="mini-stat__value">{{ previewStats.selected }}</div>
                  <div class="mini-stat__label">已选保存</div>
                </div>
              </a-col>
              <a-col :xs="12" :sm="6">
                <div class="mini-stat mini-stat--high">
                  <div class="mini-stat__value">{{ previewStats.high }}</div>
                  <div class="mini-stat__label">高优先级 (≥80)</div>
                </div>
              </a-col>
              <a-col :xs="12" :sm="6">
                <div class="mini-stat mini-stat--sugg">
                  <div class="mini-stat__value">{{ previewStats.suggestions }}</div>
                  <div class="mini-stat__label">内容建议数</div>
                </div>
              </a-col>
            </a-row>
            <a-alert
              class="drawer-alert"
              type="info"
              show-icon
              :message="
                (distillSource === 'rule_fallback'
                  ? '当前未配置 AI 模型，已按规则聚类生成预览。管理员配置 AI 模型后，可获得更精准的语义聚类。'
                  : '蒸馏完成！请勾选要保存的聚类（默认已全选），然后点击右下角「确认保存」合并到下方列表。') + distillBatchHint
              "
            />
          </div>

          <!-- 筛选工具栏 -->
          <div class="drawer-toolbar">
            <div class="drawer-toolbar__left">
              <a-input-search
                v-model:value="previewSearch"
                placeholder="搜索聚类/搜索意图/关键词"
                style="width: 280px"
                allow-clear
              />
              <a-select
                v-model:value="previewPriority"
                style="width: 160px; margin-left: 8px"
                allow-clear
                placeholder="按优先级筛选"
              >
                <a-select-option value="all">全部优先级</a-select-option>
                <a-select-option value="high">高 (≥80)</a-select-option>
                <a-select-option value="medium">中 (60–79)</a-select-option>
                <a-select-option value="low">低 (<60)</a-select-option>
              </a-select>
            </div>
            <div class="drawer-toolbar__right">
              <a-button @click="previewSelectedRowKeys = filteredPreviewClusters.map((c: any) => String(c.id))" size="small">
                全选当前筛选结果
              </a-button>
              <a-button @click="previewSelectedRowKeys = []" size="small" style="margin-left: 8px">
                清空选择
              </a-button>
            </div>
          </div>

          <!-- 预览表格（带行选 / 展开 suggestions / 列渲染） -->
          <DataTable
            :columns="previewDrawerTableColumns"
            :data-source="filteredPreviewClusters"
            :loading="distilling"
            :row-selection="{
              selectedRowKeys: previewSelectedRowKeys,
              onChange: onPreviewSelectChange,
              preserveSelectedRowKeys: true,
            }"
            :pagination="{ pageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }"
            :row-key="(record: any) => String(record.id)"
            size="small"
            bordered
            :scroll="{ x: 1000, y: 'calc(100vh - 520px)' }"
            style="margin-top: 12px"
          >
            <template #emptyText>
              <EmptyListHint :loading="distilling" own-line="按当前的搜索与优先级筛选，这一栏没有候选簇。" />
            </template>

            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'priority'">
                <div class="priority-cell">
                  <a-progress
                    type="line"
                    :percent="record.priority || 0"
                    :show-info="false"
                    size="small"
                    :stroke-color="getPriorityColor(record.priority)"
                    style="width: 70px; margin-right: 6px"
                  />
                  <a-tag :color="getPriorityTagColor(record.priority)" style="margin: 0">
                    P{{ record.priority || 0 }}
                  </a-tag>
                </div>
              </template>

              <template v-else-if="column.key === 'cat'">
                <a-tag v-if="columnLabel(record.suggestedCategory)" color="purple">
                  {{ columnLabel(record.suggestedCategory) }}
                </a-tag>
                <span v-else class="gray-hint">—</span>
              </template>

              <template v-else-if="column.key === 'sugg'">
                <a-tag v-if="record.contentSuggestions?.length" color="green">
                  <BulbOutlined /> {{ record.contentSuggestions.length }}
                </a-tag>
                <span v-else class="gray-hint">0</span>
              </template>

              <template v-else-if="column.key === 'kws'">
                <div class="kw-tag-cloud-sm">
                  <a-tag
                    v-for="(kw, i) in (record.keywords || []).slice(0, 3)"
                    :key="kw + i"
                    size="small"
                    class="kw-tag-sm"
                  >
                    {{ kw }}
                  </a-tag>
                  <a-tag
                    v-if="(record.keywords || []).length > 3"
                    size="small"
                    class="more-kw-tag"
                  >
                    +{{ (record.keywords || []).length - 3 }}
                  </a-tag>
                  <span v-if="!record.keywords?.length" class="gray-hint">—</span>
                </div>
              </template>
            </template>

            <!-- 展开行：显示内容建议列表 + 搜索意图 + 文章方向 -->
            <template #expandedRowRender="{ record }">
              <div class="preview-expand">
                <a-row :gutter="[12, 12]">
                  <a-col :xs="24" :md="12">
                    <div class="expand-block">
                      <div class="expand-block__title">搜索意图</div>
                      <p class="expand-block__text">{{ record.searchIntent || '—' }}</p>
                    </div>
                  </a-col>
                  <a-col :xs="24" :md="12">
                    <div class="expand-block">
                      <div class="expand-block__title">文章方向</div>
                      <p class="expand-block__text">{{ record.articleDirection || '—' }}</p>
                    </div>
                  </a-col>
                </a-row>
                <div class="expand-block">
                  <div class="expand-block__title">
                    内容建议
                    <a-tag color="green" style="margin-left: 8px">{{ (record.contentSuggestions || []).length }} 条</a-tag>
                  </div>
                  <a-row :gutter="[12, 12]" v-if="record.contentSuggestions?.length">
                    <a-col
                      :xs="24"
                      :sm="12"
                      v-for="(sug, i) in record.contentSuggestions"
                      :key="(sug.id ?? i) + '-' + (sug.title || i)"
                    >
                      <div class="suggestion-item">
                        <div class="suggestion-title-row">
                          <span class="suggestion-title">{{ sug.title }}</span>
                          <a-tag :color="getScoreTagColor(sug.score)" size="small">{{ sug.score == null ? '-' : sug.score + '分' }}</a-tag>
                        </div>
                        <p class="suggestion-desc">{{ sug.contentPrompt || sug.suggestion }}</p>
                        <div v-if="sug.reason" class="suggestion-reason">
                          <ClockCircleOutlined /> 生成依据：{{ sug.reason }}
                        </div>
                      </div>
                    </a-col>
                  </a-row>
                  <span v-else class="gray-hint">（未生成内容建议，保存后可在列表中再生成）</span>
                </div>
              </div>
            </template>
          </DataTable>
        </template>

        <!-- 底部：取消 / 仅保存选中 / 确认保存全部 -->
        <template #footer>
          <div class="drawer-footer">
            <a-button
              @click="closeDistillDrawer"
              :disabled="distillPhase === 'confirming'"
            >
              <CloseOutlined /> 关闭
            </a-button>
            <template v-if="!distillError || previewClusters.length">
              <a-button
                type="primary"
                :loading="distillPhase === 'confirming'"
                :disabled="distillPhase === 'loading'"
                ghost
                @click="confirmSave(true)"
              >
                <CheckOutlined /> 仅保存选中
                <span v-if="previewStats.selected" class="footer-sub"> ({{ previewStats.selected }} 条)</span>
              </a-button>
              <a-button
                type="primary"
                :loading="distillPhase === 'confirming'"
                :disabled="distillPhase === 'loading' || previewClusters.length === 0"
                @click="confirmSave(false)"
              >
                <CheckOutlined /> 确认保存全部 ({{ previewClusters.length }} 条)
              </a-button>
            </template>
          </div>
        </template>
      </a-drawer>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, reactive, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import { useAuthStore } from '../../stores/auth'
import {
  ApartmentOutlined,
  BulbOutlined,
  ClockCircleOutlined,
  ExperimentOutlined,
  RocketOutlined,
  DeleteOutlined,
  FireOutlined,
  EditOutlined,
  EyeOutlined,
  MoreOutlined,
  RadarChartOutlined,
  BarChartOutlined,
  CheckOutlined,
  CloseOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons-vue'
import { clusterApi, suggestionApi } from '../../api'
import { portalPagesApi } from '../../api/portalPages'
import http, { describeHttpError } from '../../api/http'
import { formatDate } from '../../utils/format'
import { useRouter } from 'vue-router'
import type { KeywordCluster, KeywordContentSuggestion } from '../../types/workspace'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard } from '../../components/ui'

// 嵌进「写稿工作台 → 找选题 → 聚类选题」时由外壳负责屏名（2026-11-25）
defineProps<{ embedded?: boolean }>()

const authStore = useAuthStore()
const router = useRouter()
/** 只读角色（如 VIEWER 只有 keyword:view）可以看聚类结果，但不展示蒸馏/生成/删除等写入口 */
const canManageKeywords = computed(() => authStore.isSuperAdmin || authStore.hasPermission('keyword:manage'))

watch(() => authStore.selectedTenantId, () => {
  loadData()
  loadColumnPages()
})

const loading = ref(false)
// 这一屏两张表各读一口，成因要分开记：聚类那一发的成因进空表那一句，
// 内容建议那一发只决定「已生成建议」那一格摆数字还是摆「—」（M-P77）。
const clustersEmptyLine = ref('')
const clustersEmptyReason = ref<EmptyReason>(null)
const clustersReadFailed = ref('')
const suggestionsEmptyReason = ref<EmptyReason>(null)
const suggestionsReadFailed = ref('')
const distilling = ref(false)
// 两阶段蒸馏：抽屉 + preview/confirm
const distillDrawerOpen = ref(false)
const distillPhase = ref<'loading' | 'ready' | 'confirming'>('loading')
const distillSource = ref<'ai_model' | 'rule_fallback' | 'empty' | ''>('')
const distillBatchHint = ref('')
const previewClusters = ref<KeywordCluster[]>([])
const previewSelectedRowKeys = ref<string[]>([])
const previewSearch = ref('')
const previewPriority = ref<string>('all')
const distillError = ref<string>('')
const generating = ref(false)
const clearing = ref(false)
const selectedClusterKeys = ref<(string | number)[]>([])
const searchText = ref('')
const priorityFilter = ref('all')
const distillProgress = ref(0)
const currentDistillStep = ref(0)
const totalDistillSteps = ref(0)

const radarChartRef = ref<HTMLElement>()
const priorityRankChartRef = ref<HTMLElement>()
let radarChart: ECharts | null = null
let priorityRankChart: ECharts | null = null

// Table columns
const tableColumns = [
  { title: '聚类名称', dataIndex: 'name', key: 'name', ellipsis: true, width: 180 },
  { title: '建议栏目', dataIndex: 'suggestedCategory', key: 'suggestedColumn', width: 170, align: 'center' as const },
  { title: '优先级', dataIndex: 'priority', key: 'priority', width: 170, align: 'center' as const },
  { title: '关键词', dataIndex: 'keywords', key: 'keywords' },
  { title: '内容建议', dataIndex: 'suggestions', key: 'suggestions', width: 140, align: 'center' as const },
  { title: '关键词数', dataIndex: 'keywordCount', key: 'kwCount', width: 100, align: 'center' as const,
    customRender: ({ record }: any) =>
      record.keywordCount || record.keywords?.length || 0
  },
  { title: '创建时间', dataIndex: 'date', key: 'date', width: 120, align: 'center' as const },
  { title: '操作', dataIndex: 'actions', key: 'actions', width: 170, fixed: 'right' as const, align: 'center' as const },
]

// 基于真实聚类数据计算雷达图指标
const radarData = computed(() => {
  const list = clusters.value as any[]
  if (list.length === 0) {
    return {
      indicators: [
        { name: '聚类质量', max: 100 },
        { name: '关键词多样性', max: 100 },
        { name: '建议相关性', max: 100 },
        { name: '语义一致性', max: 100 },
        { name: '覆盖范围', max: 100 },
        { name: '时效性', max: 100 }
      ],
      values: [0, 0, 0, 0, 0, 0]
    }
  }

  const avgPriority = list.reduce((sum: number, c: any) => sum + (c.priority || 0), 0) / list.length

  // 关键词数取接口真实值：keywords 由后端 sourceKeywordIds 解析而来，keywordCount = keywords.length。
  // 原来写成 `c.keywords?.length || c.sourceKeywordIds ? 1 : 0`（先算 || 再判真值，且 DTO 根本没有
  // sourceKeywordIds），再把缺失的 0 兜成 5，等于凭空造数——缺失就是 0。
  const avgKeywords = list.reduce((sum: number, c: any) => {
    const kwCount = c.keywords?.length ?? (c.keywordCount || 0)
    return sum + Math.min(kwCount, 10)
  }, 0) / list.length
  const keywordDiversity = Math.round((avgKeywords / 10) * 100)

  const clustersWithSuggCount = Object.keys(suggestionsMap.value).length
  const suggestionRelevance = list.length > 0 ? Math.round((clustersWithSuggCount / list.length) * 100) : 0

  const withIntent = list.filter((c: any) => c.searchIntent && c.searchIntent.trim().length > 0).length
  const semanticConsistency = list.length > 0 ? Math.round((withIntent / list.length) * 100) : 0

  const withDirection = list.filter((c: any) => c.articleDirection && c.articleDirection.trim().length > 0).length
  const coverage = list.length > 0 ? Math.round((withDirection / list.length) * 100) : 0

  const sevenDaysAgo = new Date()
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
  const recent = list.filter((c: any) => {
    if (!c.createdAt) return false
    return new Date(c.createdAt) >= sevenDaysAgo
  }).length
  const timeliness = list.length > 0 ? Math.round((recent / list.length) * 100) : 0

  return {
    indicators: [
      { name: '聚类质量', max: 100 },
      { name: '关键词多样性', max: 100 },
      { name: '建议相关性', max: 100 },
      { name: '语义一致性', max: 100 },
      { name: '覆盖范围', max: 100 },
      { name: '时效性', max: 100 }
    ],
    values: [Math.round(avgPriority), keywordDiversity, suggestionRelevance, semanticConsistency, coverage, timeliness]
  }
})

// 聚类优先级排行：top 10 按优先级降序，横向柱状图
const priorityRankData = computed(() => {
  const list = clusters.value as any[]
  if (list.length === 0) {
    return { names: [] as string[], values: [] as number[], categories: [] as string[], keywordCounts: [] as number[], suggestionCounts: [] as number[] }
  }
  const sorted = [...list].sort((a, b) => (b.priority || 0) - (a.priority || 0)).slice(0, 10)
  return {
    names: sorted.map((c: any) => c.name?.length > 8 ? c.name.slice(0, 8) + '…' : (c.name || '未知')),
    values: sorted.map((c: any) => c.priority ?? 0),
    categories: sorted.map((c: any) => c.category || '综合'),
    keywordCounts: sorted.map((c: any) => c.keywordCount ?? 0),
    suggestionCounts: sorted.map((c: any) => (suggestionsMap.value[c.id!] || []).length),
  }
})

const stats = reactive({
  totalClusters: 0,
  hasSuggestions: 0,
})

const highPriorityCount = computed(() =>
  (clusters.value as any[]).filter((c: any) => (c.priority || 0) >= 80).length
)

const statItems = computed(() => {
  const pendingCount = Math.max(stats.totalClusters - stats.hasSuggestions, 0)
  // 「读不到」与「读失败」这两档不许摆 0：0 的意思是「查过了，一家都没有」，
  // 而那一发根本没读回来，或者选中的身份在这张表里没有行（M-P77）。
  const dash = '—'
  return [
    { key: 'total', value: clustersUnreadable.value ? dash : stats.totalClusters, label: '聚类总数', icon: ApartmentOutlined, color: 'blue' },
    { key: 'high', value: clustersUnreadable.value ? dash : highPriorityCount.value, label: '高优先级', icon: FireOutlined, color: 'red' },
    { key: 'suggestions', value: suggestionsUnreadable.value ? dash : stats.hasSuggestions, label: '已生成建议', icon: BulbOutlined, color: 'green' },
    { key: 'pending', value: clustersUnreadable.value || suggestionsUnreadable.value ? dash : pendingCount, label: '待蒸馏', icon: ClockCircleOutlined, color: 'orange' },
  ]
})

/** 这一发到底读回来了没有：读失败，或者后端答「这一档读不到」 */
function unreadable(readFailed: string, emptyReason: EmptyReason) {
  return !!readFailed || emptyReason === 'NOT_VISIBLE'
}
const clustersUnreadable = computed(() => unreadable(clustersReadFailed.value, clustersEmptyReason.value))
const suggestionsUnreadable = computed(() => unreadable(suggestionsReadFailed.value, suggestionsEmptyReason.value))

const clusters = ref<KeywordCluster[]>([])
const suggestionsMap = ref<Record<number, KeywordContentSuggestion[]>>({})
// 「建议栏目」的唯一真相是本站已发布的栏目页：聚类里存的 suggestedCategory 是蒸馏当时的 slug 或标题，
// 直接把 slug 贴到屏上，管理员看不出它对应哪一栏。匹配不到就回退原值，绝不凭空换成一个栏目名。
const columnPages = ref<{ id: number; slug: string; title: string }[]>([])

async function loadColumnPages() {
  if (authStore.selectedTenantId === null) {
    columnPages.value = []
    return
  }
  try {
    const res = await portalPagesApi.list({ status: 'published', pageKind: 'column' })
    const records = Array.isArray(res?.records) ? res.records : []
    columnPages.value = records
      .filter((page: any) => page && page.pageKind === 'column' && page.isDemo !== true)
      .map((page: any) => ({
        id: page.id as number,
        slug: (page.slug || '') as string,
        title: (page.title || page.slug || '') as string,
      }))
  } catch (error) {
    columnPages.value = []
    logError('workspace/cluster-panel', '加载栏目页失败', error)
  }
}

function columnLabel(suggested?: string | null) {
  const value = (suggested || '').trim()
  if (!value) return ''
  const page = columnPages.value.find(
    item => item.slug === value || item.title === value
  )
  return page ? page.title : value
}

const clustersWithSuggestions = computed(() => {
  return clusters.value.map((cluster: any) => ({
    ...cluster,
    contentSuggestions: cluster.contentSuggestions?.length
      ? cluster.contentSuggestions
      : (suggestionsMap.value[cluster.id!] || []),
  }))
})

const filteredClusters = computed(() => {
  let list = [...clustersWithSuggestions.value]
  // sort: high priority first
  list.sort((a: any, b: any) => (b.priority || 0) - (a.priority || 0))
  if (searchText.value) {
    list = list.filter(
      (item: any) =>
        (item.name && item.name.includes(searchText.value)) ||
        (item.keywords && item.keywords.some((kw: string) => kw.includes(searchText.value)))
    )
  }
  if (priorityFilter.value && priorityFilter.value !== 'all') {
    list = list.filter((item: any) => {
      const p = item.priority || 0
      if (priorityFilter.value === 'high') return p >= 80
      if (priorityFilter.value === 'medium') return p >= 60 && p < 80
      return p < 60
    })
  }
  return list
})

function getPriorityTagColor(priority?: number) {
  const p = priority || 0
  if (p >= 80) return 'red'
  if (p >= 60) return 'orange'
  return 'green'
}

function getPriorityColor(priority?: number) {
  const p = priority || 0
  if (p >= 80) return '#d70015'
  if (p >= 60) return '#b76300'
  return '#1f7a36'
}

function getScoreTagColor(score?: number) {
  const s = score || 0
  if (s >= 90) return 'success'
  if (s >= 80) return 'processing'
  return 'default'
}

function filterClusters() {
  loadData()
}

const showClusterModal = ref(false)
const selectedCluster = ref<KeywordCluster | null>(null)

// 内容建议编辑弹窗
const suggestionModalOpen = ref(false)
const editingCluster = ref<KeywordCluster | null>(null)
const editingSuggestions = ref<any[]>([])
const regeneratingSuggestions = ref(false)
const savingSuggestions = ref(false)
const editingPage = ref(1)
const editingPageSize = 6

const pagedEditingSuggestions = computed(() => {
  const start = (editingPage.value - 1) * editingPageSize
  return editingSuggestions.value.slice(start, start + editingPageSize)
})

const editingTotalPages = computed(() =>
  Math.ceil(editingSuggestions.value.length / editingPageSize)
)

function showClusterDetail(item: any) {
  selectedCluster.value = item
  showClusterModal.value = true
}

async function loadData() {
  loading.value = true
  // 两发分开认：以前用 Promise.all，任何一发挂了都算「整屏读失败」，另一发其实读回来的行也被抹掉，
  // 而且屏上说不出是哪一发没读回来（M-P77）。
  const [clustersRes, suggestionsRes] = await Promise.allSettled([
    clusterApi.list({ tenantId: authStore.selectedTenantId || undefined }),
    suggestionApi.list({ tenantId: authStore.selectedTenantId || undefined }),
  ])

  clusters.value = []
  suggestionsMap.value = {}
  stats.totalClusters = 0
  stats.hasSuggestions = 0
  clustersEmptyLine.value = ''
  clustersEmptyReason.value = null
  suggestionsEmptyReason.value = null

  if (clustersRes.status === 'fulfilled') {
    const res = clustersRes.value
    const rows = (res?.records ?? []) as any[]
    clusters.value = rows
    // 以前这一格摆的是本页行数：这一发只回前 20 条时，界面上「聚类总数」就念 20。
    // 总条数后端本来就答得出来，认它那份。
    stats.totalClusters = res?.total ?? rows.length
    clustersEmptyLine.value = res?.emptyLine || ''
    clustersEmptyReason.value = asEmptyReason(res?.emptyReason)
    clustersReadFailed.value = ''
  } else {
    clustersReadFailed.value = describeHttpError(clustersRes.reason)
    logError('workspace/cluster-panel', '聚类那一发读失败', clustersRes.reason)
  }

  if (suggestionsRes.status === 'fulfilled') {
    const rows = (suggestionsRes.value?.records ?? []) as any[]
    const map: Record<number, KeywordContentSuggestion[]> = {}
    rows.forEach((s: any) => {
      const cid = s.keywordClusterId || s.clusterId
      if (cid) {
        if (!map[cid]) map[cid] = []
        map[cid].push(s)
      }
    })
    suggestionsMap.value = map
    stats.hasSuggestions = Object.keys(map).length
    suggestionsEmptyReason.value = asEmptyReason(suggestionsRes.value?.emptyReason)
    suggestionsReadFailed.value = ''
  } else {
    suggestionsReadFailed.value = describeHttpError(suggestionsRes.reason)
    logError('workspace/cluster-panel', '内容建议那一发读失败', suggestionsRes.reason)
  }

  if (clustersReadFailed.value || suggestionsReadFailed.value) {
    message.error(`这一发读失败：${clustersReadFailed.value || suggestionsReadFailed.value}`)
  }
  loading.value = false
}

async function distillAll() {
  // 一键智能蒸馏：打开抽屉，进入 loading → preview → 用户勾选 → confirm 落库
  distillDrawerOpen.value = true
  distillPhase.value = 'loading'
  distillSource.value = ''
  distillBatchHint.value = ''
  previewClusters.value = []
  previewSelectedRowKeys.value = []
  distillError.value = ''
  distilling.value = true
  distillProgress.value = 10
  currentDistillStep.value = 1
  totalDistillSteps.value = 2

  try {
    const res = await clusterApi.distill({
      tenantId: authStore.selectedTenantId || undefined,
      preview: true,
    })
    distillProgress.value = 90
    previewClusters.value = res.clusters || []
    distillSource.value = (res.distillSource as any) || (res.usedRuleFallback ? 'rule_fallback' : 'ai_model')
    distillBatchHint.value = res.remainingKeywords
      ? `本批只处理了 ${res.processedKeywords ?? 0} 个待聚类词，剩余 ${res.remainingKeywords} 个仍是待处理状态，再点一次「一键智能蒸馏」可继续。`
      : ''
    if (res.clusterCount === 0 || previewClusters.value.length === 0) {
      distillError.value = '没有可蒸馏的关键词：这一家「热词库」里还没有待处理的词。请先到「热词库」点「导入关键词」补一批，再点一次「一键智能蒸馏」。'
      distillPhase.value = 'ready'
      distillProgress.value = 100
      currentDistillStep.value = 2
      return
    }
    // 不默认选中，由用户按需勾选
    previewSelectedRowKeys.value = []
    distillPhase.value = 'ready'
    distillProgress.value = 100
    currentDistillStep.value = 2
  } catch (error: any) {
    distillError.value = error?.message || '蒸馏失败'
    distillPhase.value = 'ready'
    message.error('蒸馏失败：' + (error?.message || '系统异常'))
    logError('workspace/cluster-panel', error)
  } finally {
    distilling.value = false
  }
}

function onPreviewSelectChange(keys: (string | number)[]) {
  previewSelectedRowKeys.value = keys.map(String)
}

const filteredPreviewClusters = computed(() => {
  let list = previewClusters.value.slice()
  const q = previewSearch.value.trim().toLowerCase()
  if (q) {
    list = list.filter((c: any) => {
      const text = `${c.name || ''} ${c.searchIntent || ''} ${c.suggestedCategory || ''} ${(c.keywords || []).join(' ')}`.toLowerCase()
      return text.includes(q)
    })
  }
  if (previewPriority.value === 'high') {
    list = list.filter((c: any) => (c.priority || 0) >= 80)
  } else if (previewPriority.value === 'medium') {
    list = list.filter((c: any) => {
      const p = c.priority || 0
      return p >= 60 && p < 80
    })
  } else if (previewPriority.value === 'low') {
    list = list.filter((c: any) => (c.priority || 0) < 60)
  }
  // 按优先级倒序排列（高分在前）
  list.sort((a: any, b: any) => (b.priority || 0) - (a.priority || 0))
  return list
})

const previewStats = computed(() => {
  const total = previewClusters.value.length
  // 只统计当前筛选结果中被选中的数量（与用户实际看到的一致）
  const filteredIds = new Set(filteredPreviewClusters.value.map(c => String(c.id)))
  const selected = previewSelectedRowKeys.value.filter(k => filteredIds.has(String(k))).length
  const high = previewClusters.value.filter((c: any) => (c.priority || 0) >= 80).length
  const suggestions = previewClusters.value.reduce((sum, c: any) => sum + ((c.contentSuggestions || []).length), 0)
  return { total, selected, high, suggestions }
})

function closeDistillDrawer() {
  if (distillPhase.value === 'confirming') return
  if (previewClusters.value.length && !distillError.value) {
    Modal.confirm({
      title: '关闭蒸馏结果',
      content: `当前有 ${previewStats.value.selected || previewClusters.value.length} 条聚类尚未保存，关闭后会丢失，确定关闭吗？`,
      okText: '确定关闭',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => {
        distillDrawerOpen.value = false
      },
    })
  } else {
    distillDrawerOpen.value = false
  }
}

function getSelectedPreviewClusters(): KeywordCluster[] {
  const selIds = new Set(previewSelectedRowKeys.value.map(k => String(k)))
  if (selIds.size === 0) return []
  // 只从当前筛选结果中取选中的，与用户实际看到的一致
  return filteredPreviewClusters.value.filter(c => selIds.has(String(c.id)))
}

async function confirmSave(onlySelected = true) {
  const toSave = onlySelected ? getSelectedPreviewClusters() : previewClusters.value.slice()
  if (!toSave.length) {
    message.warning('请先勾选要保存的聚类（至少 1 条）')
    return
  }
  distillPhase.value = 'confirming'
  try {
    const res = await clusterApi.confirmDistill(
      { clusters: toSave },
      { tenantId: authStore.selectedTenantId || undefined }
    )
    message.success(`已保存 ${res.clusterCount || 0} 条聚类到列表`)
    distillDrawerOpen.value = false
    await loadData()
  } catch (error) {
    message.error('保存失败，请重试')
    logError('workspace/cluster-panel', error)
  } finally {
    distillPhase.value = 'ready'
  }
}

const previewDrawerTableColumns = [
  { title: '聚类名称', dataIndex: 'name', key: 'name', width: 260, ellipsis: true },
  { title: '优先级', dataIndex: 'priority', key: 'priority', width: 150, align: 'center' as const },
  { title: '建议栏目', dataIndex: 'suggestedCategory', key: 'cat', width: 170, align: 'center' as const },
  { title: '搜索意图', dataIndex: 'searchIntent', key: 'intent', ellipsis: true },
  { title: '内容建议', dataIndex: 'contentSuggestions', key: 'sugg', width: 110, align: 'center' as const },
  { title: '涉及关键词', dataIndex: 'keywords', key: 'kws', width: 230 },
]

async function generateAllSuggestions() {
  generating.value = true
  try {
    for (const cluster of clusters.value) {
      await clusterApi.generateSuggestions(cluster.id, { tenantId: authStore.selectedTenantId || undefined })
    }
    message.success('内容建议生成完成！')
    await loadData()
  } catch (error) {
    message.error('生成建议失败')
    logError('workspace/cluster-panel', error)
  } finally {
    generating.value = false
  }
}

async function generateSuggestions(cluster: KeywordCluster) {
  try {
    await clusterApi.generateSuggestions(cluster.id, { tenantId: authStore.selectedTenantId || undefined })
    message.success('内容建议生成完成！')
    await loadData()
  } catch (error) {
    message.error('生成建议失败')
    logError('workspace/cluster-panel', error)
  }
}

// 打开内容建议编辑弹窗
function openSuggestionModal(cluster: KeywordCluster) {
  editingCluster.value = cluster
  editingSuggestions.value = (cluster.contentSuggestions || []).map((s: any) => ({ ...s }))
  editingPage.value = 1
  suggestionModalOpen.value = true
}

// 重新生成内容建议
async function regenerateSuggestions() {
  if (!editingCluster.value) return
  regeneratingSuggestions.value = true
  try {
    const res = await clusterApi.generateSuggestions(editingCluster.value.id, { tenantId: authStore.selectedTenantId || undefined })
    const newSugs = Array.isArray(res) ? res : (editingCluster.value.contentSuggestions || [])
    editingSuggestions.value = newSugs.map((s: any) => ({ ...s }))
    message.success('内容建议已重新生成')
  } catch (error) {
    message.error('重新生成失败')
    logError('workspace/cluster-panel', error)
  } finally {
    regeneratingSuggestions.value = false
  }
}

// 保存内容建议
async function saveSuggestions() {
  if (!editingSuggestions.value.length) {
    message.warning('暂无内容建议可保存')
    return
  }
  savingSuggestions.value = true
  try {
    for (const sug of editingSuggestions.value) {
      if (!sug.id || sug.id < 0) continue
      const payload: any = {
        title: sug.title || '',
        contentPrompt: sug.contentPrompt || sug.suggestion || '',
        reason: sug.reason || '',
        status: sug.status || 'candidate',
      }
      if (sug.score != null) payload.score = sug.score
      await suggestionApi.update(sug.id, payload)
    }
    message.success('内容建议已保存')
    suggestionModalOpen.value = false
    await loadData()
  } catch (error) {
    message.error('保存失败')
    logError('workspace/cluster-panel', error)
  } finally {
    savingSuggestions.value = false
  }
}

function generateSingleArticle(cluster: any) {
  // 写稿工作台把「聚类 → 写文章」收进同一页：换 query 切 tab，不再跳一张独立路由
  router.push({
    name: 'workspace-content-studio',
    query: {
      tab: 'writing',
      clusterId: cluster.id,
    },
  })
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

async function deleteCluster(cluster: KeywordCluster) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    Modal.confirm({
      title: '确认删除聚类',
      content: `确定要删除聚类「${cluster.name}」吗？此操作会同时删除相关的内容建议，无法恢复。`,
      okText: '确定',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await http.delete(`/workspace/clusters/${cluster.id}`)
          message.success('聚类删除成功')
          await loadData()
        } catch (error) {
          message.error('删除失败')
          logError('workspace/cluster-panel', error)
        }
      },
    })
  })
}

async function batchDeleteClusters() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    const count = selectedClusterKeys.value.length
    if (count === 0) {
      message.warning('请先勾选要删除的聚类')
      return
    }
    Modal.confirm({
      title: '确认批量删除',
      content: `确定要删除选中的 ${count} 条聚类吗？此操作会同时删除相关的内容建议，无法恢复。`,
      okText: '确定',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        clearing.value = true
        try {
          await http.delete('/workspace/clusters/batch', { data: selectedClusterKeys.value })
          message.success(`已删除 ${count} 条聚类`)
          selectedClusterKeys.value = []
          await loadData()
        } catch (error) {
          message.error('删除失败')
          logError('workspace/cluster-panel', error)
        } finally {
          clearing.value = false
        }
      },
    })
  })
}

const initRadarChart = async () => {
  if (!radarChartRef.value) return
  const echarts = await loadECharts()
  if (!radarChartRef.value) return
  radarChart = echarts.init(radarChartRef.value)

  const d = radarData.value
  const option: EChartsOption = {
    tooltip: { trigger: 'item', backgroundColor: 'rgba(255,255,255,0.96)', borderColor: '#ececf0', textStyle: { color: '#1d1d1f' } },
    radar: {
      indicator: d.indicators,
      shape: 'polygon',
      radius: '62%',
      splitNumber: 5,
      axisName: { color: '#6e6e73', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(0,113,236,0.12)' } },
      splitArea: { show: true, areaStyle: { color: ['rgba(0,113,236,0.02)', 'rgba(0,113,236,0.05)'] } },
      axisLine: { lineStyle: { color: 'rgba(0,113,236,0.15)' } }
    },
    series: [{
      type: 'radar',
      data: [{
        value: d.values,
        name: '质量评分',
        areaStyle: { color: 'rgba(0,113,236,0.18)' },
        lineStyle: { color: '#0071ec', width: 2 },
        itemStyle: { color: '#0071ec' }
      }]
    }]
  }
  radarChart.setOption(option)
}

const initPriorityRankChart = async () => {
  if (!priorityRankChartRef.value) return
  const echarts = await loadECharts()
  if (!priorityRankChartRef.value) return
  // 复用已有实例，避免重复 init 导致 zrender 叠加
  priorityRankChart = echarts.getInstanceByDom(priorityRankChartRef.value) || echarts.init(priorityRankChartRef.value)

  const d = priorityRankData.value as any
  if (d.names.length === 0) {
    priorityRankChart.setOption({ title: { text: '暂无数据，先点击一键智能蒸馏', left: 'center', top: 'center', textStyle: { color: '#94a3b8', fontSize: 14 } } }, true)
    return
  }

  // 按优先级着色：≥80 红、60-79 橙、<60 蓝
  const barColors = d.values.map((v: number) => {
    if (v >= 80) return '#d70015'
    if (v >= 60) return '#ff9f0a'
    return '#0071ec'
  })

  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: any) => {
        const idx = params[0].dataIndex
        const name = d.names[idx]
        const val = d.values[idx]
        const cat = d.categories[idx]
        const kw = d.keywordCounts[idx]
        const sugg = d.suggestionCounts[idx]
        return `<b>${name}</b><br/>优先级：<b>${val}</b><br/>分类：${cat}<br/>关键词数：${kw}<br/>内容建议：${sugg} 条`
      },
      backgroundColor: 'rgba(255,255,255,0.96)',
      borderColor: '#ececf0',
      borderWidth: 1,
      textStyle: { color: '#1d1d1f' }
    },
    grid: { left: '2%', right: '8%', top: '4%', bottom: '4%', containLabel: true },
    xAxis: {
      type: 'value',
      max: 100,
      axisLabel: { fontSize: 11, color: '#8e8e93' },
      splitLine: { lineStyle: { color: '#ececf0' } },
    },
    yAxis: {
      type: 'category',
      data: d.names,
      axisLabel: { fontSize: 11, color: '#6e6e73' },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    series: [{
      type: 'bar',
      data: d.values.map((v: number, i: number) => ({
        value: v,
        itemStyle: { color: barColors[i], borderRadius: [0, 4, 4, 0] }
      })),
      barWidth: '60%',
      label: {
        show: true,
        position: 'right',
        formatter: (p: any) => `P${p.value}`,
        fontSize: 11,
        color: '#6e6e73',
      },
      emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.15)' } },
    }]
  }
  priorityRankChart.setOption(option, true)
}

const handleResize = () => {
  radarChart?.resize()
  priorityRankChart?.resize()
}

watch([radarData, priorityRankData], () => {
  if (radarChart) {
    const d = radarData.value
    radarChart.setOption({
      tooltip: { trigger: 'item' },
      radar: { indicator: d.indicators, shape: 'polygon', splitNumber: 5 },
      series: [{
        type: 'radar',
        data: [{
          value: d.values,
          name: '质量评分',
          areaStyle: { color: 'rgba(0,113,236,0.18)' },
          lineStyle: { color: '#0071ec', width: 2 },
          itemStyle: { color: '#0071ec' }
        }]
      }]
    }, true)
  }
  if (priorityRankChart) {
    initPriorityRankChart()
  }
}, { deep: true })

onMounted(() => {
  loadData()
  loadColumnPages()
  setTimeout(() => {
    initRadarChart()
    initPriorityRankChart()
    window.addEventListener('resize', handleResize)
  }, 100)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  radarChart?.dispose()
  priorityRankChart?.dispose()
})
</script>

<style scoped lang="less">
.cluster-panel-page {
  width: 100%;
  padding: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

.topic-layout {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

.topic-side,
.topic-main {
  min-width: 0;
}

.side-card,
.list-card {
  overflow: hidden;
}

.side-scroll {
  max-height: calc(100vh - 180px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--ui-fill-strong) transparent;
}

.side-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: var(--ui-gap);
}

.side-section + .side-section {
  border-top: 1px solid var(--ui-hairline);
}

.side-section__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.side-title {
  margin: 0;
  font-size: var(--ui-font-body);
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ui-label);
}

.side-sub {
  font-size: var(--ui-font-micro);
  color: var(--ui-label-3);
}

.side-filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.side-field {
  width: 100%;
}

.stat-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    box-shadow: var(--ui-shadow-card);
    transform: translateY(-1px);
  }
}

.stat-card__icon {
  width: 32px;
  height: 32px;
  border-radius: var(--ui-radius-pill);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  font-size: 15px;
  background: var(--ui-fill);
  color: var(--ui-label-2);
}

.stat-card__label {
  flex: 1;
  min-width: 0;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  color: var(--ui-label);
}

.stat-card__value {
  flex: none;
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  letter-spacing: -0.02em;
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
}

.stat-card--blue .stat-card__icon {
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
}

.stat-card--red .stat-card__icon {
  color: var(--ui-danger-text);
}

.stat-card--green .stat-card__icon {
  color: var(--ui-green-text);
}

.stat-card--orange .stat-card__icon {
  color: var(--ui-orange-text);
}

.chart-block {
  padding: 8px 6px 4px;
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);

  + .chart-block {
    margin-top: 8px;
  }
}

.chart-title {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px 2px;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label-2);
}

.chart-title__icon {
  font-size: 13px;
}

.chart-title__icon--accent {
  color: var(--ui-accent-text);
}

.chart-title__icon--green {
  color: var(--ui-green-text);
}

.chart-container {
  width: 100%;
  height: 220px;
  padding: 4px;
  box-sizing: border-box;
}

.list-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  width: 100%;
  padding: 12px 16px 10px;
}

.list-head__titles {
  min-width: 0;
  flex: 1 1 200px;
}

.list-title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  letter-spacing: -0.01em;
  color: var(--ui-label);
}

.list-sub {
  margin: 2px 0 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.toolbar__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

/* 全屏唯一蓝色实心主按钮：一键智能蒸馏 */
.primary-action.ant-btn-primary {
  background: var(--ui-accent);
  border-color: transparent;
  box-shadow: var(--ui-shadow-control);

  &:hover,
  &:focus {
    background: var(--ui-accent-hover);
    border-color: transparent;
  }

  &:active {
    background: var(--ui-accent-pressed);
  }
}

.list-body {
  padding: 4px 10px 10px;

  :deep(.ant-table) {
    background: transparent;
  }

  :deep(.ant-table-thead > tr > th) {
    background: var(--ui-surface-subtle);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    border-bottom: 1px solid var(--ui-hairline);
  }
}

// Priority cell
.priority-cell {
  display: flex;
  align-items: center;
  justify-content: center;
}

.priority-tag-sm {
  margin: 0;
  min-width: 42px;
  text-align: center;
}

// Keywords cloud (in table)
.kw-tag-cloud-sm {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.kw-tag-sm {
  margin: 0;
}

.more-kw-tag {
  margin: 0;
  background: var(--ui-fill);
  color: var(--ui-label-2);
  border: none;
}

.count-tag {
  margin: 0;
}

.expand-link {
  font-size: var(--ui-font-caption);
  margin-left: 6px;
  color: var(--ui-accent-text);
  cursor: pointer;

  &:hover {
    color: var(--ui-accent);
    text-decoration: underline;
  }
}

.gray-hint {
  color: var(--ui-label-3);
}

.empty-hint {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

// Expanded suggestion
.suggestion-item {
  padding: 12px 14px;
  background: var(--ui-surface-subtle);
  border-radius: var(--ui-radius-tile);
  border: 1px solid var(--ui-hairline);
  border-left: 2px solid var(--ui-accent);
  height: 100%;
  display: flex;
  flex-direction: column;
}

.suggestion-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  gap: 8px;
}

.suggestion-title {
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.suggestion-desc {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  margin: 0 0 10px 0;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}

// Suggestion Edit Modal
.suggestion-empty {
  padding: 32px 0;
  text-align: center;
}

.suggestion-card {
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
  overflow: hidden;
  transition: box-shadow var(--ui-dur-fast) ease;

  &:hover {
    box-shadow: var(--ui-shadow-card);
  }

  &__head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__index {
    font-weight: 600;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-body);
    flex-shrink: 0;
  }

  &__title {
    flex: 1;
    font-weight: 500;
    font-size: var(--ui-font-body);

    :deep(.ant-input) {
      padding: 0 4px;
      font-weight: 500;
    }
  }

  &__body {
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__textarea {
    :deep(.ant-input) {
      font-size: var(--ui-font-body);
    }
  }

  &__reason {
    :deep(.ant-input) {
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }
  }
}

.suggestion-pagination {
  display: flex;
  justify-content: center;
  margin-top: 12px;
}

.suggestion-edit-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
  margin-top: 4px;
}

// Cluster Detail Modal
.cluster-detail {
  .detail-row {
    display: flex;
    margin-bottom: 14px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--ui-hairline);

    &:last-of-type:not(.detail-actions) {
      border-bottom: none;
      margin-bottom: 0;
      padding-bottom: 0;
    }
  }

  .detail-label {
    width: 100px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label-2);
    flex-shrink: 0;
  }

  .detail-value {
    flex: 1;
    font-size: var(--ui-font-body);
    color: var(--ui-label);
  }

  .kw-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .detail-actions {
    display: flex;
    gap: 10px;
    border-top: 1px solid var(--ui-hairline);
    padding-top: 16px;
    margin-top: 4px;
  }
}

:deep(.ant-table-row-expand-icon) {
  cursor: pointer;
}

/* ============ 蒸馏抽屉样式 ============ */
.drawer-loading {
  min-height: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--ui-label-2);

  &__title {
    margin-top: 8px;
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__desc {
    margin: 0;
    color: var(--ui-label-2);
  }

  &__steps {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

.drawer-empty {
  min-height: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--ui-label-2);

  .empty-icon {
    font-size: 48px;
    color: var(--ui-label-3);
  }

  .empty-title {
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    color: var(--ui-label);
  }

  .empty-desc {
    max-width: 540px;
    text-align: center;
    margin: 0;
  }
}

.drawer-summary {
  .mini-stat {
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;

    &__value {
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      color: var(--ui-label);
    }

    &__label {
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }
  }

  .mini-stat--total .mini-stat__value {
    color: var(--ui-accent-text);
  }

  .mini-stat--selected .mini-stat__value {
    color: var(--ui-green-text);
  }

  .mini-stat--high .mini-stat__value {
    color: var(--ui-danger-text);
  }

  .mini-stat--sugg .mini-stat__value {
    color: var(--ui-orange-text);
  }

  .drawer-alert {
    margin-top: 12px;
  }
}

.drawer-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 12px;

  &__left,
  &__right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
}

.drawer-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;

  .footer-sub {
    font-size: var(--ui-font-caption);
    opacity: 0.92;
    margin-left: 2px;
  }
}

.preview-expand {
  padding: 4px 8px 8px;

  .expand-block {
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    padding: 10px 12px;
    margin-top: 8px;

    &__title {
      font-size: var(--ui-font-body);
      font-weight: 600;
      color: var(--ui-label);
      margin-bottom: 6px;
    }

    &__text {
      margin: 0;
      color: var(--ui-label-2);
      line-height: 1.65;
    }
  }
}

.suggestion-reason {
  margin-top: 6px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  display: flex;
  align-items: center;
  gap: 4px;
}

@media (max-width: 1024px) {
  .topic-layout {
    grid-template-columns: 1fr;
  }

  .side-scroll {
    max-height: none;
    overflow: visible;
  }
}

@media (max-width: 768px) {
  .chart-container {
    height: 200px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .suggestion-card {
    transition: none;
  }

  .stat-card:hover {
    transform: none;
  }
}
</style>
