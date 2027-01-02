<template>
  <div class="case-manage-page">
    <PageTitle />
    <!-- 没选定客户：这一屏的统计与案例都按客户记，前置条件只占一行灰字（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading && !tableLoading">
      <!-- 三张纯白指标卡：服务端全量统计，空态如实展示 0/'-' -->
      <div class="stat-grid">
        <UiCard radius="tile" padding="sm" class="stat-card stat-card--accent">
          <div class="stat-content">
            <span class="stat-icon"><TrophyOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.total) }}</div>
              <div class="stat-title">案例总数</div>
            </div>
          </div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-card stat-card--green">
          <div class="stat-content">
            <span class="stat-icon"><EyeOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.totalViews) }}</div>
              <div class="stat-title">总浏览量</div>
            </div>
          </div>
        </UiCard>
        <UiCard radius="tile" padding="sm" class="stat-card stat-card--orange">
          <div class="stat-content">
            <span class="stat-icon"><TagOutlined /></span>
            <div class="stat-info">
              <div class="stat-value">{{ requestedTenantId === null ? '—' : formatNumber(stats.industryCount) }}</div>
              <div class="stat-title">行业数</div>
            </div>
          </div>
        </UiCard>
      </div>

      <!-- 工具栏：玻璃只用于工具控件，内容卡片保持纯白；右上唯一蓝色实心主操作「新建案例」 -->
      <div class="gallery-toolbar">
        <a-input-search
          v-model:value="queryParams.keyword"
          class="toolbar-search"
          placeholder="搜索案例名称/客户名称"
          allow-clear
          @search="handleQueryChange"
        />

        <UiSegmented
          v-model="statusTab"
          :options="statusOptions"
          size="md"
          aria-label="发布状态"
        />

        <a-select
          v-if="siteOptions.length"
          :value="siteFilter"
          class="toolbar-select"
          style="width: 160px"
          placeholder="全部站点"
          allow-clear
          @change="onSiteFilterChange"
        >
          <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">{{ s.name }}</a-select-option>
        </a-select>
        <a-select
          v-model:value="queryParams.industry"
          class="toolbar-select"
          style="width: 150px"
          placeholder="选择行业"
          allowClear
          @change="handleQueryChange"
        >
          <a-select-option value="finance">金融科技</a-select-option>
          <a-select-option value="ecommerce">电子商务</a-select-option>
          <a-select-option value="education">在线教育</a-select-option>
          <a-select-option value="health">医疗健康</a-select-option>
          <a-select-option value="manufacture">智能制造</a-select-option>
        </a-select>
        <!-- 状态下拉的筛选口径与上面分段绑同一格（改条件回第一页再取）：这里保留同一条 @change 钩子，视觉交给分段 -->
        <a-select
          v-model:value="queryParams.status"
          class="toolbar-select hook-only"
          placeholder="状态"
          allowClear
          @change="handleQueryChange"
        >
          <a-select-option value="PUBLISHED">已发布</a-select-option>
          <a-select-option value="DRAFT">草稿</a-select-option>
        </a-select>

        <span class="toolbar-spacer"></span>

        <UiSegmented
          v-model="viewMode"
          :options="viewModeOptions"
          size="sm"
          aria-label="案例视图切换"
        />

        <a-button v-if="canManage" type="primary" :disabled="requestedTenantId === null" @click="showAddModal">
          <template #icon><PlusOutlined /></template>
          新建案例
        </a-button>
      </div>

      <content-locale-filter
        v-if="siteOptions.length && siteFilter"
        :site-id="siteFilter ?? null"
        :locale="localeFilter"
        :translation-state="translationStateFilter"
        :default-locale="currentSiteLocale.defaultLocale"
        :enabled-locales="currentSiteLocale.enabledLocales"
        :summary="localeSummary"
        @update:locale="onLocaleChange"
        @update:translation-state="onTranslationStateChange"
      />

      <!-- 后端这五张口（新增/编辑/删除/批量删除/AI 起草）挂的是 operation:case:manage，
           缺码的人只摆「查看」；不说这句等于让人以为页面坏了 -->
      <a-alert v-if="!canManage" type="info" show-icon class="permission-note"
               message="这个账号只有查看案例的权限（operation:case:view）"
               description="新建、编辑、删除和 AI 起草要 operation:case:manage，找有权限的同事或在角色页把这个码发给这个账号。" />

      <!-- 画廊：3 列纯白卡片（16:10 封面、标题、行业标签、发布状态、更新时间），点卡片开右侧预览抽屉 -->
      <div v-show="viewMode === 'card'" class="card-view">
        <div v-if="caseList.length" class="case-grid">
          <article
            v-for="record in caseList"
            :key="record.id"
            class="case-card"
            :class="{ 'is-selected': selectedRowKeys.includes(record.id) }"
            tabindex="0"
            @click="viewDetail(record)"
            @keydown.enter="viewDetail(record)"
          >
            <div v-if="canManage" class="case-card__check" @click.stop>
              <a-checkbox :checked="selectedRowKeys.includes(record.id)" @change="toggleSelect(record.id)" />
            </div>

            <div class="case-cover">
              <img
                v-if="record.coverImage"
                :src="record.coverImage"
                :alt="record.titleInLocale || record.title"
                class="case-cover__img"
                loading="lazy"
              />
              <div v-else class="case-cover__fallback">
                <span v-if="record.customerLogo" class="case-cover__logo-wrap">
                  <img :src="record.customerLogo" class="case-cover__logo" alt="" />
                </span>
                <span v-else class="case-cover__initial">{{ record.customerName?.charAt(0) || '案' }}</span>
              </div>
            </div>

            <div class="case-card__body">
              <div class="case-card__title-row">
                <h3 class="case-card__title">{{ record.titleInLocale || record.title }}</h3>
                <DemoFlag :is-demo="record.isDemo" />
              </div>
              <div class="case-card__client">
                {{ record.customerName }}
                <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
              </div>
              <p v-if="record.summary" class="case-card__summary">{{ record.summary }}</p>

              <div class="case-card__tags">
                <span v-if="record.industry" class="tag-chip tag-chip--accent">{{ getIndustryName(record.industry) }}</span>
                <span class="status-pill" :class="record.status === 'PUBLISHED' ? 'is-published' : 'is-draft'">
                  <i class="status-dot"></i>{{ getStatusName(record.status) }}
                </span>
              </div>

              <div class="case-card__footer">
                <span class="case-card__views"><EyeOutlined /> {{ formatNumber(record.viewCount) }}</span>
                <span class="case-card__time">更新于 {{ formatDateTime(record.updatedAt) }}</span>
              </div>
            </div>
          </article>
        </div>

        <!-- 没行的那一句只认后端，话术在 EmptyListHint 与后端词表各一份（M-P53 拍板「只保人会看错的屏」）。
             「真的没有」那一档下面摆的就是这一屏本就有的「新建案例」，同一条权限码守卫 -->
        <div v-else class="empty-panel">
          <empty-list-hint
            :loading="tableLoading"
            :read-failed="readFailed"
            :retry="loadCaseList"
            :empty-line="emptyLine"
            :empty-reason="emptyReason"
            :not-sent="notSentLine"
            :can-create="canManage && requestedTenantId !== null"
            create-label="新建案例"
            @create="showAddModal"
          />
        </div>

        <div v-if="paginationConfig.total > 0" class="pagination-wrapper">
          <a-pagination
            :current="paginationConfig.current"
            :page-size="paginationConfig.pageSize"
            :total="paginationConfig.total"
            :show-size-changer="true"
            :show-quick-jumper="true"
            :show-total="formatTotalText"
            @change="paginationConfig.onChange"
          />
        </div>
      </div>

      <!-- 列表视图：保留原来的表格口径（列、行内操作与空态），默认不占首屏 -->
      <UiCard v-show="viewMode === 'list'" class="table-card" padding="none">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="caseList"
          :pagination="paginationConfig"
          :loading="tableLoading"
          :row-key="(record: any) => record.id"
        >
          <template #emptyText>
            <empty-list-hint
              :loading="tableLoading"
              :read-failed="readFailed"
              :retry="loadCaseList"
              :empty-line="emptyLine"
              :empty-reason="emptyReason"
              :not-sent="notSentLine"
              :can-create="canManage && requestedTenantId !== null"
              create-label="新建案例"
              @create="showAddModal"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <div class="case-name">
                <img v-if="record.customerLogo" :src="record.customerLogo" class="case-logo" />
                <div class="case-logo-placeholder" v-else>{{ record.customerName?.charAt(0) }}</div>
                <div style="flex: 1; margin-left: 12px">
                  <div class="case-title">
                    {{ record.titleInLocale || record.title }}
                    <span v-if="record.translationState" class="locale-state-inline">{{ localeStateText(record.translationState) }}</span>
                    <DemoFlag :is-demo="record.isDemo" />
                  </div>
                  <div class="case-client">{{ record.customerName }}</div>
                </div>
              </div>
            </template>
            <template v-if="column.key === 'industry'">
              <a-tag color="blue">{{ getIndustryName(record.industry) }}</a-tag>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusName(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'viewCount'">
              {{ formatNumber(record.viewCount) }}
            </template>
            <template v-if="column.key === 'createdAt'">
              {{ formatDate(record.createdAt) }}
            </template>
            <template v-if="column.key === 'actions'">
              <a-space>
                <a-button type="link" size="small" @click="viewDetail(record)">查看</a-button>
                <template v-if="canManage">
                  <a-button type="link" size="small" @click="editCase(record)">编辑</a-button>
                  <a-button
                    v-if="siteFilter && localeFilter && (record.translationState === 'missing' || record.translationState === 'failed')"
                    type="link"
                    size="small"
                    @click="translateCase(record)"
                  >去翻译</a-button>
                  <a-button type="link" size="small" @click="openDraftModal(record)">AI 起草</a-button>
                  <a-button type="link" size="small" danger @click="handleDelete(record.id)">删除</a-button>
                </template>
              </a-space>
            </template>
          </template>
        </DataTable>
      </UiCard>
    </a-spin>

    <!-- 批量上架 / 下架：选中卡片后从底部浮出（玻璃只用于浮层） -->
    <Transition name="batch-bar">
      <div v-if="canManage && selectedRowKeys.length > 0" class="batch-bar" role="region" aria-label="批量操作">
        <span class="batch-bar__count">已选 {{ selectedRowKeys.length }} 个案例</span>
        <button
          type="button"
          class="batch-bar__btn"
          :disabled="batchLoading"
          @click="batchSetStatus('PUBLISHED')"
        >
          批量上架
        </button>
        <button
          type="button"
          class="batch-bar__btn"
          :disabled="batchLoading"
          @click="batchSetStatus('DRAFT')"
        >
          批量下架
        </button>
        <button type="button" class="batch-bar__btn batch-bar__btn--ghost" @click="clearSelection">
          取消选择
        </button>
      </div>
    </Transition>

    <!-- 案例预览 / 详情抽屉：点卡片打开，标题、摘要、正文、封面、SEO 全在 -->
    <UiDrawer
      v-model:open="detailVisible"
      :title="detailTitle"
      :subtitle="detailSubtitle"
      :width="480"
    >
      <template v-if="detailCase">
        <div v-if="detailCase.coverImage" class="preview-cover">
          <img :src="detailCase.coverImage" :alt="detailCase.title || '案例封面'" class="preview-cover__img" />
        </div>
        <div v-else class="preview-cover preview-cover--empty">
          <PictureOutlined />
          <span>还没有封面图</span>
        </div>

        <div class="preview-meta">
          <span class="status-pill" :class="detailCase.status === 'PUBLISHED' ? 'is-published' : 'is-draft'">
            <i class="status-dot"></i>{{ getStatusName(detailCase.status) }}
          </span>
          <span v-if="detailCase.industry" class="tag-chip tag-chip--accent">{{ getIndustryName(detailCase.industry) }}</span>
          <span v-if="detailCase.translationState" class="locale-state-inline">{{ localeStateText(detailCase.translationState) }}</span>
          <DemoFlag :is-demo="detailCase.isDemo" />
        </div>

        <section class="preview-section">
          <h4 class="preview-section__title">案例信息</h4>
          <dl class="preview-facts">
            <div>
              <dt>案例标题</dt>
              <dd>{{ detailCase.title || '-' }}</dd>
            </div>
            <div>
              <dt>客户名称</dt>
              <dd>
                <img v-if="detailCase.customerLogo" :src="detailCase.customerLogo" class="preview-logo" alt="" />
                {{ detailCase.customerName || '-' }}
              </dd>
            </div>
            <div>
              <dt>所属行业</dt>
              <dd>{{ detailCase.industry ? getIndustryName(detailCase.industry) : '-' }}</dd>
            </div>
            <div>
              <dt>标签</dt>
              <dd>{{ detailCase.tags || '-' }}</dd>
            </div>
            <div>
              <dt>浏览量</dt>
              <dd>{{ formatNumber(detailCase.viewCount) }}</dd>
            </div>
          </dl>
        </section>

        <section class="preview-section">
          <h4 class="preview-section__title">案例摘要</h4>
          <p class="preview-summary">{{ detailCase.summary || '-' }}</p>
        </section>

        <section class="preview-section">
          <h4 class="preview-section__title">案例内容</h4>
          <div class="detail-content">{{ detailCase.content || '-' }}</div>
        </section>

        <section class="preview-section">
          <h4 class="preview-section__title">对外 SEO 与结构化数据</h4>
          <dl class="preview-facts">
            <div>
              <dt>SEO 标题</dt>
              <dd>{{ detailCase.seoTitle || '（未填，门户这一页退回案例标题）' }}</dd>
            </div>
            <div>
              <dt>SEO 描述</dt>
              <dd>{{ detailCase.seoDescription || '（未填，门户这一页退回案例摘要）' }}</dd>
            </div>
            <div>
              <dt>SEO 关键词</dt>
              <dd>{{ detailCase.seoKeywords || '（未填。关键词没有退回来源：库里没填就是不填）' }}</dd>
            </div>
            <div>
              <dt>详情页结构化数据</dt>
              <dd>
                <pre v-if="detailCase.schemaJson" class="detail-schema">{{ detailCase.schemaJson }}</pre>
                <span v-else>（未填，首包不输出 schema）</span>
              </dd>
            </div>
          </dl>
        </section>

        <section class="preview-section">
          <h4 class="preview-section__title">时间</h4>
          <dl class="preview-facts">
            <div>
              <dt>创建时间</dt>
              <dd>{{ formatDateTime(detailCase.createdAt) }}</dd>
            </div>
            <div>
              <dt>更新时间</dt>
              <dd>{{ formatDateTime(detailCase.updatedAt) }}</dd>
            </div>
          </dl>
        </section>
      </template>
      <template #footer>
        <template v-if="canManage && detailCase">
          <button
            v-if="siteFilter && localeFilter && (detailCase.translationState === 'missing' || detailCase.translationState === 'failed')"
            type="button"
            class="drawer-btn"
            @click="translateFromPreview"
          >去翻译</button>
          <button type="button" class="drawer-btn drawer-btn--danger" @click="deleteFromPreview">删除</button>
          <button type="button" class="drawer-btn" @click="draftFromPreview">AI 起草</button>
          <button type="button" class="drawer-btn drawer-btn--accent" @click="editFromPreview">编辑</button>
        </template>
      </template>
    </UiDrawer>

    <!-- 新增 / 编辑抽屉：标题、摘要、正文、封面与基础字段 -->
    <UiDrawer
      v-model:open="editorVisible"
      :title="isEdit ? '编辑案例' : '新建案例'"
      :subtitle="editorSubtitle"
      :width="520"
    >
      <a-form :model="editForm" layout="vertical" class="editor-form">
        <a-form-item v-if="siteOptions.length" label="所属站点" required>
          <a-select v-model:value="editForm.siteId" placeholder="选择所属站点" :get-popup-container="popupInDrawer">
            <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
              {{ s.name }}{{ s.primary ? '（主站）' : '' }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="客户名称" required>
              <a-input v-model:value="editForm.customerName" placeholder="请输入客户名称" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="所属行业">
              <a-select v-model:value="editForm.industry" placeholder="选择行业" :get-popup-container="popupInDrawer">
                <a-select-option value="finance">金融科技</a-select-option>
                <a-select-option value="ecommerce">电子商务</a-select-option>
                <a-select-option value="education">在线教育</a-select-option>
                <a-select-option value="health">医疗健康</a-select-option>
                <a-select-option value="manufacture">智能制造</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="案例标题" required>
          <a-input v-model:value="editForm.title" placeholder="请输入案例标题" />
        </a-form-item>
        <a-form-item label="封面图片">
          <div class="cover-field">
            <MediaImagePicker v-model="editForm.coverImage" size="small" placeholder="案例列表与门户 case-card 用的那张图" />
          </div>
        </a-form-item>
        <a-form-item label="客户Logo">
          <MediaImagePicker v-model="editForm.customerLogo" size="small" placeholder="客户 Logo，可留空" />
        </a-form-item>
        <a-form-item label="案例摘要">
          <a-textarea v-model:value="editForm.summary" :rows="3" placeholder="请输入案例摘要" />
        </a-form-item>
        <a-form-item label="案例内容">
          <a-textarea v-model:value="editForm.content" :rows="6" placeholder="请输入案例详细内容" />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="标签">
              <a-input v-model:value="editForm.tags" placeholder="多个标签用逗号分隔" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="状态">
              <a-select v-model:value="editForm.status" :get-popup-container="popupInDrawer">
                <a-select-option value="PUBLISHED">已发布</a-select-option>
                <a-select-option value="DRAFT">草稿</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="排序">
          <a-input-number v-model:value="editForm.sort" :min="0" style="width: 200px" />
        </a-form-item>
        <a-alert
          v-if="isEdit"
          type="info"
          show-icon
          message="对外 SEO 三件套不在这里改：这一组列由列表行的「AI 起草」写入，改正文与状态都不会动它"
        />
      </a-form>
      <template #footer>
        <button type="button" class="drawer-btn" @click="editorVisible = false">取消</button>
        <button type="button" class="drawer-btn drawer-btn--accent" :disabled="saving" @click="handleSave">
          {{ isEdit ? '保存修改' : '创建案例' }}
        </button>
      </template>
    </UiDrawer>

    <!--
      AI 起草弹窗。顺序是刻意的：先把预估拿到手才让勾确认，勾了才让点确定——
      与改版工单、巡检建议那两条花钱的路同一个口径（决策 D4：执行前给租户看预计消耗）。
    -->
    <a-modal
      v-model:open="draftVisible"
      title="让 AI 重写这一条案例"
      width="640px"
      :confirm-loading="drafting"
      :ok-button-props="{ disabled: !estimate || !draftConfirmed }"
      @ok="runAiDraft"
      @cancel="draftVisible = false"
    >
      <a-spin :spinning="estimateLoading">
        <a-alert
          v-if="!estimate"
          type="info"
          show-icon
          message="正在估算这一条的 Token 消耗（这一步一次模型都不调，不花钱）"
        />
        <template v-else>
          <a-alert
            type="info"
            show-icon
            :message="`预计 ${estimate.estimatedTokens} Token，本站剩余配额 ${estimate.remainingTokens} Token`"
            :description="estimate.notice || (estimate.aiDraftEnabled ? null : '案例 AI 起草当前未开启（后端配置），确认也不会调用模型')"
          />
          <!-- 这一个数怎么量出来的（后端 TokenYardstick 一处给）：字数尺的下界，不是账单 -->
          <TokenBasisNote :text="estimate.tokenBasis" />
          <p class="draft-scope">
            确定后会覆盖这一条的<b>标题、摘要、正文与 SEO 三件套</b>；已发布的案例在门户上立刻换成新文案。
            状态、对外时间与浏览量都不动，所以草稿不会因为按了这个按钮就自己上线。
          </p>
          <a-form-item label="这一轮的额外要求（可空）">
            <a-textarea
              v-model:value="draftInstruction"
              :rows="3"
              placeholder="例如：把复查那一段写细一点；不要出现具体费用与地址"
            />
          </a-form-item>
          <a-checkbox v-model:checked="draftConfirmed">我确认消耗 Token 配额并覆盖当前文案</a-checkbox>
        </template>
      </a-spin>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import notification from 'ant-design-vue/es/notification'
import {
  TrophyOutlined,
  EyeOutlined,
  TagOutlined,
  PlusOutlined,
  PictureOutlined,
} from '@ant-design/icons-vue'
import { customerCaseApi } from '../../api/operation'
import { portalSitesApi } from '../../api/portalSites'
import { portalTranslationApi } from '../../api/portalTranslations'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
import { localeStateText } from '../../utils/localeStamps'
import type { CaseDraftEstimate } from '../../api/operation'
import type { CustomerCase, CustomerCaseForm } from '../../types/operation'
import { describeHttpError } from '../../api/http'
import { formatDate, formatDateTime, formatNumber } from '../../utils/format'
import { JUMP_BACK_NOTICE, asEmptyReason, shouldJumpBackToFirstPage, type EmptyReason } from '../../utils/emptyPage'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DemoFlag from '../../components/DemoFlag.vue'
import MediaImagePicker from '../../components/MediaImagePicker.vue'
import DataTable from '../../components/DataTable.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiDrawer } from '../../components/ui'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

// 超管要选定一家客户才发请求；原来这里用「没选就退回 1 号家」，案例的读、写、删除都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的案例。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的案例。`
})

const notSentLine = ref('')

/** 会改内容或会花租户钱的那五张口在后端要这个码；界面跟着它摆不摆把手，与路由的 view 码同一分法 */
const canManage = computed(() => authStore.hasPermission('operation:case:manage'))

const loading = ref(false)
const tableLoading = ref(false)
const editorVisible = ref(false)
const saving = ref(false)
const isEdit = ref(false)
const detailVisible = ref(false)
const detailCase = ref<CustomerCase | null>(null)

// 画廊 / 列表两种形态：默认 3 列卡片画廊；列表保留原来的表格口径
const viewMode = ref<string>('card')
const viewModeOptions = [
  { label: '卡片', value: 'card' },
  { label: '列表', value: 'list' },
]

// 选中卡片后底部出现的批量上架 / 下架条
const selectedRowKeys = ref<number[]>([])
const batchLoading = ref(false)

// AI 起草这一条案例的那扇弹窗
const draftVisible = ref(false)
const drafting = ref(false)
const estimateLoading = ref(false)
const draftTarget = ref<CustomerCase | null>(null)
const estimate = ref<CaseDraftEstimate | null>(null)
const draftConfirmed = ref(false)
const draftInstruction = ref('')

// 服务端全量统计，空态如实展示 0/'-'
const stats = reactive({
  total: null as number | null,
  totalViews: null as number | null,
  industryCount: null as number | null,
})

const queryParams = reactive({
  industry: undefined as string | undefined,
  status: undefined as string | undefined,
  keyword: '',
})

// 发布状态分段：与 queryParams.status 同口径，空表示「全部」
const statusOptions = [
  { label: '全部', value: 'all' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '草稿', value: 'DRAFT' },
]
const statusTab = computed({
  get: () => queryParams.status || 'all',
  set: (value: string | number) => {
    const next = String(value)
    queryParams.status = next === 'all' ? undefined : next
    handleQueryChange()
  },
})

/** P1 语言筛选：站点 + 查看语言 + 四态；未选语言时保持旧列表口径 */
const siteOptions = ref<Array<{ id: number; name: string; primary?: boolean; defaultLocale?: string; enabledLocales?: string[] }>>([])
const siteFilter = ref<number | undefined>(undefined)
/** 表单默认站点：优先当前筛选站点，其次主站，最后第一套可选站 */
function defaultFormSiteId(): number | undefined {
  return siteFilter.value ?? siteOptions.value.find(s => s.primary)?.id ?? siteOptions.value[0]?.id
}
const localeFilter = ref('')
const translationStateFilter = ref('ok')
const localeSummary = ref<Record<string, number>>({})
const currentSiteLocale = computed(() => {
  const site = siteOptions.value.find(s => s.id === siteFilter.value)
  const enabled = site?.enabledLocales ?? []
  return { defaultLocale: site?.defaultLocale || enabled[0] || '', enabledLocales: enabled }
})

async function loadSiteOptions() {
  try {
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows.filter((s: any) => s?.id != null).map((s: any) => {
      const enabledLocales = Array.isArray(s.enabledLocales)
        ? s.enabledLocales.map((x: any) => String(x).trim()).filter(Boolean)
        : String(s.enabledLocales || '').split(',').map((x: string) => x.trim()).filter(Boolean)
      return {
        id: Number(s.id),
        name: String(s.name || s.code || s.id),
        primary: s.primary === true,
        defaultLocale: String(s.defaultLocale || enabledLocales[0] || '').trim(),
        enabledLocales,
      }
    })
  } catch {
    siteOptions.value = []
  }
}

function onSiteFilterChange(value: unknown) {
  siteFilter.value = value == null || value === '' ? undefined : Number(value)
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  handleQueryChange()
}

function onLocaleChange(value: string) {
  localeFilter.value = value || ''
  translationStateFilter.value = 'ok'
  handleQueryChange()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  handleQueryChange()
}

async function translateCase(record: CustomerCase) {
  if (!localeFilter.value) return
  try {
    await portalTranslationApi.translate('case', record.id, localeFilter.value)
    message.success('已触发翻译')
    loadCaseList()
  } catch (error) {
    message.error(describeHttpError(error))
  }
}

const paginationConfig = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
  onChange: (page: number, pageSize: number) => {
    paginationConfig.current = page
    paginationConfig.pageSize = pageSize
    loadCaseList()
  },
})

function formatTotalText(total: number) {
  return `共 ${total} 条`
}

// 条件一改就回第一页重新取：留着旧页码，人看到的是「改了条件、列表还是老那一页」，会以为筛选没生效
function handleQueryChange() {
  paginationConfig.current = 1
  loadCaseList()
}

const columns = [
  { title: '案例信息', key: 'name', width: 280 },
  { title: '行业', key: 'industry', width: 120 },
  { title: '服务内容', dataIndex: 'summary', key: 'summary', width: 200 },
  { title: '浏览量', dataIndex: 'viewCount', key: 'viewCount', width: 100, align: 'center' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 250 },
]

const caseList = ref<CustomerCase[]>([])
/** 空态那句成因与「后端答了哪一种空」，话术的唯一出处在后端，界面只存不回抄 */
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
/** 这一发读失败了（它和「没行」是两件事，混在一起就是谎报） */
const readFailed = ref('')

const editForm = reactive<CustomerCaseForm>({
  tenantId: 0,
  siteId: undefined,
  customerName: '',
  customerLogo: '',
  industry: '',
  title: '',
  summary: '',
  content: '',
  coverImage: '',
  tags: '',
  sort: 0,
  status: 'draft',
})

const editorSubtitle = computed(() =>
  isEdit.value
    ? (editForm.customerName ? `正在修改「${editForm.customerName}」这一条案例` : '修改这一条案例')
    : '填好封面、摘要、正文与基础信息'
)

const detailTitle = computed(() => {
  const item = detailCase.value
  return item ? (item.titleInLocale || item.title || '案例预览') : '案例预览'
})

const detailSubtitle = computed(() => {
  const item = detailCase.value
  if (!item) return ''
  return [item.customerName, item.industry ? getIndustryName(item.industry) : ''].filter(Boolean).join(' · ')
})

/** 抽屉里的下拉要挂回抽屉里，否则弹层落在玻璃抽屉下面看不见 */
function popupInDrawer(node: HTMLElement) {
  return (node?.closest?.('.ui-drawer') as HTMLElement) || document.body
}

function getIndustryName(industry: string): string {
  const nameMap: Record<string, string> = {
    finance: '金融科技',
    ecommerce: '电子商务',
    education: '在线教育',
    health: '医疗健康',
    manufacture: '智能制造',
  }
  return nameMap[industry] || industry
}

function getStatusColor(status: string): string {
  // 后端落库前统一转大写，这里必须按大写匹配，否则表格里永远显示原始码值
  const colorMap: Record<string, string> = {
    PUBLISHED: 'green',
    DRAFT: 'default',
  }
  return colorMap[status] || 'default'
}

function getStatusName(status: string): string {
  const nameMap: Record<string, string> = {
    PUBLISHED: '已发布',
    DRAFT: '草稿',
  }
  return nameMap[status] || status
}

async function loadCaseList() {
  const tenantId = requestedTenantId.value
  // 换了一轮清单，上一轮的勾选不能继续算在头上
  selectedRowKeys.value = []
  if (tenantId === null) {
    // 没选定客户：不发这一发，把上一家的行与总条数一起清掉，并说清「一条都不是」
    caseList.value = []
    paginationConfig.total = 0
    emptyLine.value = ''
    emptyReason.value = null
    readFailed.value = ''
    notSentLine.value = authStore.isSuperAdmin
      ? '当前没有选定客户，案例这一发没发出去，所以这里一条都不是（不是「这一家没有案例」）。请在右上角选一家客户。'
      : '登录信息里没有客户编号，案例这一发没发出去，所以这里一条都不是。'
    tableLoading.value = false
    return
  }
  notSentLine.value = ''
  tableLoading.value = true
  // 每一发先把自己擦干净：留着上一轮那句成因，失败的那一发就会念成上一轮的空态
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: any = {
      tenantId,
      page: paginationConfig.current,
      size: paginationConfig.pageSize,
    }
    if (queryParams.industry) params.industry = queryParams.industry
    if (queryParams.status) params.status = queryParams.status
    if (queryParams.keyword) params.keyword = queryParams.keyword
    if (siteFilter.value) params.siteId = siteFilter.value
    if (siteFilter.value && localeFilter.value) {
      params.locale = localeFilter.value
      params.translationState = translationStateFilter.value || 'ok'
    }

    const res = await customerCaseApi.list(params)
    caseList.value = res.records || []
    paginationConfig.total = res.total || 0
    localeSummary.value = siteFilter.value && localeFilter.value ? ((res as any).translationSummary || {}) : {}
    emptyLine.value = res.emptyLine || ''
    emptyReason.value = asEmptyReason(res.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：人多半是要看这一档的案例，所以界面自己翻回第一页再读一遍。
    // 判据要 current>1，所以回到第一页那一发不可能再触发它——最多多发一发，不会来回跳。
    if (shouldJumpBackToFirstPage(emptyReason.value, paginationConfig.current)) {
      paginationConfig.current = 1
      await loadCaseList()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
    logError('operation/case-manage-view', error)
    caseList.value = []
  } finally {
    tableLoading.value = false
  }
}

async function loadStats() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    stats.total = null
    stats.totalViews = null
    stats.industryCount = null
    return
  }
  try {
    const res = await customerCaseApi.statistics(tenantId)
    stats.total = res.total
    stats.totalViews = res.totalViews
    stats.industryCount = res.industryCount
  } catch (error) {
    logError('operation/case-manage-view', 'Failed to load case statistics:', error)
    stats.total = null
    stats.totalViews = null
    stats.industryCount = null
  }
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    logError('operation/case-manage-view', error)
  } finally {
    loading.value = false
  }
}

function showAddModal() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，新建这一发没发出去。请在右上角选一家客户。')
    return
  }
  isEdit.value = false
  resetForm()
  editorVisible.value = true
}

function editCase(record: CustomerCase) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，改案例这一发没发出去。请在右上角选一家客户。')
    return
  }
  isEdit.value = true
  Object.assign(editForm, {
    id: record.id,
    tenantId: record.tenantId,
    siteId: record.siteId ?? defaultFormSiteId(),
    customerName: record.customerName,
    customerLogo: record.customerLogo,
    industry: record.industry,
    title: record.title,
    summary: record.summary,
    content: record.content,
    coverImage: record.coverImage,
    tags: record.tags,
    sort: record.sort,
    status: record.status,
  })
  editorVisible.value = true
}

function viewDetail(record: CustomerCase) {
  detailCase.value = record
  detailVisible.value = true
}

function toggleSelect(id: number) {
  const idx = selectedRowKeys.value.indexOf(id)
  if (idx >= 0) {
    selectedRowKeys.value.splice(idx, 1)
  } else {
    selectedRowKeys.value.push(id)
  }
}

function clearSelection() {
  selectedRowKeys.value = []
}

/** 选中案例批量上架 / 下架：沿用单条更新的接口与同一份表单字段，只改 status */
function toFormPayload(record: CustomerCase): CustomerCaseForm {
  return {
    id: record.id,
    tenantId: record.tenantId,
    siteId: record.siteId ?? defaultFormSiteId(),
    customerName: record.customerName,
    customerLogo: record.customerLogo,
    industry: record.industry,
    title: record.title,
    summary: record.summary,
    content: record.content,
    coverImage: record.coverImage,
    tags: record.tags,
    sort: record.sort,
    status: record.status,
  }
}

async function batchSetStatus(status: 'PUBLISHED' | 'DRAFT') {
  if (batchLoading.value) return
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，批量改状态这一发没发出去。请在右上角选一家客户。')
    return
  }
  const targets = caseList.value.filter(item => selectedRowKeys.value.includes(item.id))
  if (!targets.length) return
  const actionName = status === 'PUBLISHED' ? '上架' : '下架'
  batchLoading.value = true
  try {
    for (const record of targets) {
      await customerCaseApi.update(record.id, { ...toFormPayload(record), status })
    }
    message.success(`已${actionName} ${targets.length} 个案例`)
    selectedRowKeys.value = []
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    message.error(`批量${actionName}失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    batchLoading.value = false
  }
}

function editFromPreview() {
  const target = detailCase.value
  if (!target) return
  detailVisible.value = false
  editCase(target)
}

function draftFromPreview() {
  const target = detailCase.value
  if (!target) return
  detailVisible.value = false
  void openDraftModal(target)
}

function deleteFromPreview() {
  const target = detailCase.value
  if (!target) return
  detailVisible.value = false
  void handleDelete(target.id)
}

function translateFromPreview() {
  const target = detailCase.value
  if (!target) return
  detailVisible.value = false
  void translateCase(target)
}

/** 打开这扇窗时只做一件事：取预估。这一发一次模型都不调，所以不存在「顺手把钱花了」 */
async function openDraftModal(record: CustomerCase) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，AI 起草这一发没发出去（也没花钱）。请在右上角选一家客户。')
    return
  }
  draftTarget.value = record
  estimate.value = null
  draftConfirmed.value = false
  draftInstruction.value = ''
  draftVisible.value = true
  estimateLoading.value = true
  try {
    estimate.value = await customerCaseApi.estimateAiDraft(record.id)
  } catch (error) {
    message.error(`预估失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    estimateLoading.value = false
  }
}

async function runAiDraft() {
  const target = draftTarget.value
  if (!target || !estimate.value || !draftConfirmed.value || drafting.value) return
  drafting.value = true
  try {
    const result = await customerCaseApi.aiDraft(
      target.id,
      true,
      draftInstruction.value.trim() || undefined,
    )
    draftVisible.value = false
    message.success(
      `AI 已重写这一条案例：第 ${result.attempts} 版可用，本次扣 ${result.tokensCharged} Token（留档 #${result.draftId}）`,
    )
    // 门禁 4 的 warn 档不拦落地，但「疑似照抄参考站 / 引用了外部素材」必须让人看见，不能吞掉
    if (result.warnings?.length) {
      notification.warning({
        message: 'AI 产出的素材来源提示',
        description: result.warnings.join('；'),
        duration: 0,
      })
    }
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    // 被门禁拦下的那些轮一次都不扣配额，所以这里不需要任何补偿动作
    message.error(`AI 起草失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    drafting.value = false
  }
}

function resetForm() {
  const tenantId = requestedTenantId.value
  editForm.id = undefined
  editForm.tenantId = tenantId ?? 0
  editForm.siteId = defaultFormSiteId()
  editForm.customerName = ''
  editForm.customerLogo = ''
  editForm.industry = ''
  editForm.title = ''
  editForm.summary = ''
  editForm.content = ''
  editForm.coverImage = ''
  editForm.tags = ''
  editForm.sort = 0
  editForm.status = 'draft'
}

async function handleSave() {
  if (saving.value) return
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，保存这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (siteOptions.value.length && !editForm.siteId) {
    message.warning('请选择所属站点')
    return
  }
  saving.value = true
  try {
    if (isEdit.value && editForm.id) {
      await customerCaseApi.update(editForm.id, editForm)
      message.success('更新成功')
    } else {
      await customerCaseApi.create(editForm)
      message.success('创建成功')
    }
    editorVisible.value = false
    await Promise.all([loadCaseList(), loadStats()])
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
    logError('operation/case-manage-view', error)
  } finally {
    saving.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

async function handleDelete(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (requestedTenantId.value === null) {
      message.warning('当前没有选定客户，删除这一发没发出去。请在右上角选一家客户。')
      return
    }
    Modal.confirm({
      title: '确定要删除这个案例吗？',
      onOk: async () => {
        try {
          await customerCaseApi.delete(id)
          message.success('删除成功')
          await Promise.all([loadCaseList(), loadStats()])
        } catch (error) {
          message.error(`删除失败：${describeHttpError(error)}`)
          logError('operation/case-manage-view', error)
        }
      },
    })
  })
}

watch(requestedTenantId, () => {
  siteFilter.value = undefined
  localeFilter.value = ''
  translationStateFilter.value = 'ok'
  localeSummary.value = {}
  loadSiteOptions()
  loadAll()
})

/** 从 SEO 诊断台「去修改」带 edit=案例id 进来：读到案例就直接开编辑抽屉（不在第一页时按 id 取详情） */
async function openEditFromQuery() {
  const editId = Number(route.query.edit)
  if (!Number.isFinite(editId) || editId <= 0) return
  if (requestedTenantId.value === null) return
  const inList = caseList.value.find(item => item.id === editId)
  const target = inList || await customerCaseApi.get(editId).catch(() => null)
  if (target) editCase(target)
  const rest = { ...route.query }
  delete rest.edit
  void router.replace({ query: rest })
}

onMounted(async () => {
  loadSiteOptions()
  await loadAll()
  await openEditFromQuery()
})
</script>

<style scoped lang="less">
.case-manage-page {
  width: 100%;
  padding-bottom: 24px;
}

/* 前置条件说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

/* 三张纯白指标卡 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 12px;
}

.stat-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  font-size: 18px;
}

.stat-card--accent .stat-icon {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
}

.stat-card--green .stat-icon {
  color: var(--ui-green-text);
  background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
}

.stat-card--orange .stat-icon {
  color: var(--ui-orange-text);
  background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
}

.stat-info {
  flex: 1;
  min-width: 0;
}

.stat-value {
  color: var(--ui-label);
  font-size: var(--ui-font-metric);
  font-weight: var(--ui-font-metric-weight);
  line-height: var(--ui-font-metric-line);
  font-variant-numeric: tabular-nums;
}

.stat-title {
  margin-top: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 工具栏：玻璃只用于工具控件，内容卡片保持纯白 */
.gallery-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: var(--ui-gap);
}

.toolbar-search {
  width: min(280px, 100%);

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-input::placeholder) {
    color: var(--ui-placeholder);
  }
}

.toolbar-select {
  :deep(.ant-select-selector) {
    height: var(--ui-control-height-md) !important;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-btn) !important;
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-select-selection-item),
  :deep(.ant-select-selection-placeholder) {
    line-height: calc(var(--ui-control-height-md) - 2px) !important;
  }
}

/* 状态下拉与分段同一格筛选口径：视觉交给分段，这里只留钩子 */
.hook-only {
  display: none;
}

.toolbar-spacer {
  flex: 1;
  min-width: 0;
}

.permission-note {
  margin-bottom: var(--ui-gap);
}

/* 卡片画廊：内容卡片一律纯白、不透明、不模糊 */
.card-view {
  padding: 2px 0;
}

.case-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.case-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  color: var(--ui-label);
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    border-color var(--ui-dur-fast) ease;
  animation: case-card-in 0.28s var(--ui-ease-spring) both;

  &:hover,
  &:focus-visible {
    box-shadow: var(--ui-shadow-card-hover);
    border-color: color-mix(in srgb, var(--ui-accent) 24%, transparent);
    transform: translateY(-2px);
    outline: none;
  }

  &.is-selected {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-control), 0 0 0 1px var(--ui-accent);
  }
}

@keyframes case-card-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.case-card__check {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 2;
  padding: 2px 4px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

/* 封面固定 16:10 */
.case-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);
}

.case-cover__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.case-cover__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

.case-cover__initial {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  color: var(--ui-accent-text);
  font-size: 20px;
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.case-cover__logo-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  padding: 8px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.case-cover__logo {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.case-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 148px;
  padding: 14px 16px 12px;
}

.case-card__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.case-card__title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.case-card__client {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.case-card__summary {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.case-card__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: auto;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &--accent {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.is-published {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &.is-draft {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
  }
}

.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
}

.case-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  border-top: 1px solid var(--ui-hairline);
}

.case-card__views {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.case-card__time {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.locale-state-inline {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  line-height: 18px;
  background: var(--ui-accent-soft);
  border-radius: 4px;
}

.empty-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: 28px 20px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--ui-gap);
}

.table-card {
  overflow: hidden;
}

/* 列表视图里的旧行内样式（保留原表格口径） */
.case-name {
  display: flex;
  align-items: center;
}

.case-logo {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid var(--ui-hairline);
}

.case-logo-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  color: var(--ui-accent-text);
  font-size: 20px;
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 8px;
}

.case-title {
  margin-bottom: 4px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
}

.case-client {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

/* 底部悬浮批量操作条（玻璃只用于浮层/工具条） */
.batch-bar {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 900;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px 8px 14px;
  color: var(--ui-label);
  background: var(--ui-glass-popover-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-pill);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  transform: translateX(-50%);

  &__count {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__btn {
    height: 28px;
    padding: 0 11px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1;
    white-space: nowrap;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      background: var(--ui-control-bg-hover);
    }

    &:active {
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

    &--ghost {
      color: var(--ui-label-2);
      background: transparent;
      box-shadow: none;
    }
  }
}

.batch-bar-enter-active,
.batch-bar-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);
}

.batch-bar-enter-from,
.batch-bar-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(12px);
}

/* 抽屉：案例预览 */
.preview-cover {
  width: 100%;
  aspect-ratio: 16 / 10;
  margin-bottom: 14px;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &--empty {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

.preview-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.preview-section {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);

  &__title {
    margin: 0 0 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }
}

.preview-summary {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
  word-break: break-word;
}

.preview-facts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;

  > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  dd {
    margin: 0;
    min-width: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    text-align: right;
    word-break: break-word;
  }
}

.preview-logo {
  width: 18px;
  height: 18px;
  margin-right: 4px;
  object-fit: contain;
  vertical-align: -4px;
  border-radius: 4px;
}

.detail-content {
  max-height: 260px;
  overflow-y: auto;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.detail-schema {
  margin: 0;
  max-height: 180px;
  overflow-y: auto;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  text-align: left;
  white-space: pre-wrap;
  word-break: break-all;
}

/* 抽屉：编辑表单 */
.editor-form {
  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }
}

/* 封面上传预览淡入 */
.cover-field {
  :deep(.media-field__preview) {
    animation: cover-preview-in 0.24s var(--ui-ease-spring) both;
  }
}

@keyframes cover-preview-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.drawer-btn {
  height: 30px;
  padding: 0 14px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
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

  &--accent {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: color-mix(in srgb, var(--ui-accent) 34%, transparent);
    box-shadow: none;
  }

  &--danger {
    color: var(--ui-danger-text);
  }
}

.draft-scope {
  margin: 12px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

@media (max-width: 1180px) {
  .case-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .stat-grid,
  .case-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-spacer {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .case-card,
  .cover-field :deep(.media-field__preview),
  .batch-bar-enter-active,
  .batch-bar-leave-active {
    animation: none;
    transition: none;
  }
}
</style>
