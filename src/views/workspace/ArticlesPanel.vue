<template>
  <div class="articles-panel-page">
    <PageTitle>
      <template #extra>
        <div class="article-command-bar">
          <a-button
            v-if="canManageArticles"
            type="primary"
            class="create-btn"
            :disabled="requestedTenantId === null"
            @click="showArticleEditor = true"
          >
            <template #icon><PlusOutlined /></template>
            新建文章
          </a-button>
          <a-button class="command-btn quick-entry-btn" :disabled="requestedTenantId === null" @click="goToDrafts">
            <FileTextOutlined class="command-btn__icon" />
            <span>草稿箱</span>
            <span class="entry-count">{{ statText(stats.draftCount) }} 篇</span>
          </a-button>
          <a-button class="command-btn quick-entry-btn" :disabled="requestedTenantId === null" @click="goToReview">
            <AuditOutlined class="command-btn__icon" />
            <span>待审核</span>
            <span class="entry-count">{{ statText(stats.pendingReview) }} 篇</span>
          </a-button>
          <a-dropdown :trigger="['click']" placement="bottomRight">
            <a-button class="command-btn recent-edits-btn">
              <ClockCircleOutlined class="command-btn__icon" />
              <span>最近编辑</span>
              <DownOutlined class="command-btn__caret" />
            </a-button>
            <template #overlay>
              <a-menu class="recent-edits-menu">
                <a-menu-item v-if="!recentEdits.length" disabled>暂无编辑记录</a-menu-item>
                <a-menu-item
                  v-for="item in recentEdits.slice(0, 6)"
                  :key="item.id"
                  class="recent-menu-item"
                  @click="canManageArticles ? editArticle(item) : viewArticle(item)"
                >
                  <div class="recent-menu-item__thumb">
                    <img v-if="item.coverImage" :src="item.coverImage" />
                    <FileTextOutlined v-else />
                  </div>
                  <div class="recent-menu-item__info">
                    <div class="recent-menu-item__title">{{ item.title }}</div>
                    <div class="recent-menu-item__time">{{ formatDate(item.updatedAt) }}</div>
                  </div>
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
      </template>
    </PageTitle>
    <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <!-- 发布被门禁拦下时的常驻红条：toast 一闪就没了，缺项清单得留在屏上直到补完（R0-4） -->
    <a-alert
      v-if="publishBlocked"
      type="error"
      show-icon
      closable
      class="publish-blocked-bar"
      style="margin-bottom: 16px"
      message="这篇文章还不能发布（发布门禁未通过）"
      @close="clearPublishBlocked"
    >
      <template #description>
        <div>《{{ publishBlocked.title }}》：{{ publishBlocked.detail }}</div>
        <div style="margin-top: 4px; color: rgba(0, 0, 0, 0.45)">
          缺一项都不会放行。补齐后重新提交审核，再发布。
        </div>
      </template>
      <template #action>
        <a-button v-if="canManageArticles" size="small" type="primary" @click="fixPublishBlocked">
          去修改这篇文章
        </a-button>
      </template>
    </a-alert>
    <a-spin :spinning="loading">

      <!-- 主内容区：列表占满整行，快捷动作都收进页头按钮 -->
      <div class="articles-main">
          <a-card class="main-card" :bordered="false">
            <!-- 方案二 · 搜索优先：主行只留搜索 + 高级筛选 + 重置 -->
            <div class="v2-toolbar">
              <div class="v2-search-row">
                <div class="v2-search">
                  <SearchOutlined class="v2-search__icon" />
                  <a-select
                    v-if="siteOptions.length > 1"
                    v-model:value="siteFilter"
                    class="v2-scope"
                    placeholder="全部站点"
                    allow-clear
                    :bordered="false"
                    :dropdown-match-select-width="false"
                    title="当前客户下的站点范围；选择后只看该站点的文章"
                    @change="onSiteChange"
                  >
                    <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
                      {{ s.name }}{{ s.archived ? '（已归档）' : '' }}
                    </a-select-option>
                  </a-select>
                  <a-input
                    v-model:value="filterForm.keyword"
                    class="v2-search__input"
                    placeholder="搜索标题、摘要或正文..."
                    allow-clear
                    :bordered="false"
                  />
                </div>
                <a-button
                  class="v2-filter-toggle"
                  :class="{ 'is-open': showAdvancedFilter }"
                  @click="showAdvancedFilter = !showAdvancedFilter"
                >
                  <template #icon><FilterOutlined /></template>
                  {{ showAdvancedFilter ? '收起筛选' : '高级筛选' }}
                  <span v-if="advancedActiveCount" class="v2-filter-count">{{ advancedActiveCount }}</span>
                </a-button>
                <a-button class="v2-reset-btn" title="重置筛选" @click="resetFilter">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
              </div>

              <!-- 高级筛选面板：站点 / 栏目 / 状态 / 作者 / 时间 / 标签 / 搜索范围 -->
              <div v-show="showAdvancedFilter" class="v2-advanced">
                <div class="v2-adv-grid">
                  <div v-if="siteOptions.length > 1" class="v2-field">
                    <label>所属站点 <span class="v2-field__tip">（按站点缩小范围，仅多站点时显示）</span></label>
                    <a-select
                      v-model:value="siteFilter"
                      style="width: 100%"
                      placeholder="全部站点"
                      allow-clear
                      @change="onSiteChange"
                    >
                      <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
                        {{ s.name }}{{ s.archived ? '（已归档）' : '' }}
                      </a-select-option>
                    </a-select>
                  </div>
                  <div v-if="canReadColumns" class="v2-field">
                    <label>所属栏目</label>
                    <a-tree-select
                      v-model:value="filterForm.columnPageId"
                      :tree-data="categoryTreeData"
                      placeholder="选择栏目"
                      style="width: 100%"
                      :tree-default-expand-all="true"
                      allow-clear
                    />
                  </div>
                  <div class="v2-field">
                    <label>文章状态</label>
                    <a-select
                      v-model:value="filterForm.status"
                      style="width: 100%"
                      allow-clear
                      placeholder="全部状态"
                    >
                      <a-select-option value="draft">草稿</a-select-option>
                      <a-select-option value="pending_review">待审核</a-select-option>
                      <a-select-option value="approved">审核通过</a-select-option>
                      <a-select-option value="scheduled">已排期</a-select-option>
                      <a-select-option value="published">已发布</a-select-option>
                      <a-select-option value="offline">已下架</a-select-option>
                      <a-select-option value="rejected">已驳回</a-select-option>
                    </a-select>
                  </div>
                  <div v-if="canReadUsers" class="v2-field">
                    <label>作者</label>
                    <a-select
                      v-model:value="filterForm.authorId"
                      style="width: 100%"
                      allow-clear
                      placeholder="选择作者"
                    >
                      <a-select-option v-for="a in authors" :key="a.id" :value="a.id">{{ a.name }}</a-select-option>
                    </a-select>
                  </div>
                  <div class="v2-field">
                    <label>时间范围</label>
                    <a-range-picker v-model:value="filterForm.dateRange" style="width: 100%" />
                  </div>
                  <div class="v2-field">
                    <label>标签</label>
                    <a-select
                      v-model:value="filterForm.tags"
                      mode="multiple"
                      style="width: 100%"
                      placeholder="选择标签"
                      allow-clear
                    >
                      <a-select-option v-for="tag in allTags" :key="tag" :value="tag">{{ tag }}</a-select-option>
                    </a-select>
                  </div>
                </div>
                <div class="v2-adv-foot">
                  <span class="v2-adv-hint">主行只保留最常用的搜索与状态，其余条件都在这里按需展开。</span>
                  <div class="v2-adv-actions">
                    <a-button @click="resetFilter">重置条件</a-button>
                    <a-button type="primary" @click="showAdvancedFilter = false">应用筛选</a-button>
                  </div>
                </div>
              </div>

              <!-- 状态页签 + 译文摘要胶囊 -->
              <div v-if="requestedTenantId !== null" class="v2-tabs">
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': !filterForm.status }"
                  @click="setQuickStatus('')"
                >
                  全部
                  <span class="status-count">{{ statText(stats.totalArticles) }}</span>
                </button>
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': filterForm.status === 'draft' }"
                  @click="setQuickStatus('draft')"
                >
                  草稿
                  <span class="status-count">{{ statusCounts.draft }}</span>
                </button>
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': filterForm.status === 'pending_review' }"
                  @click="setQuickStatus('pending_review')"
                >
                  待审核
                  <span class="status-count">{{ statusCounts.pending_review }}</span>
                </button>
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': filterForm.status === 'published' }"
                  @click="setQuickStatus('published')"
                >
                  已发布
                  <span class="status-count">{{ statusCounts.published }}</span>
                </button>
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': filterForm.status === 'offline' }"
                  @click="setQuickStatus('offline')"
                >
                  已下架
                  <span class="status-count">{{ statusCounts.offline }}</span>
                </button>
                <button
                  type="button"
                  class="v2-tab"
                  :class="{ 'is-active': filterForm.status === 'rejected' }"
                  @click="setQuickStatus('rejected')"
                >
                  已驳回
                  <span class="status-count">{{ statusCounts.rejected }}</span>
                </button>

                <div class="v2-tabs__right">
                  <button
                    v-if="serverMode || articles.length"
                    type="button"
                    class="v2-trans-chip"
                    :class="{ 'is-open': showTranslationPanel }"
                    title="查看译文详情与语言 / 译文状态筛选"
                    @click="showTranslationPanel = !showTranslationPanel"
                  >
                    <span class="v2-trans-chip__dot"></span>
                    <template v-if="serverMode">
                      译文 {{ langName(localeFilter || '') }} · 可用 {{ serverSummary.ok }} / 缺译 {{ serverSummary.missing }}
                    </template>
                    <template v-else>
                      译文 · 按已取的 {{ articles.length }} 篇
                    </template>
                    <DownOutlined class="v2-trans-chip__caret" />
                  </button>
                </div>
              </div>
            </div>


            <!-- 译文详情面板：每个语言 / 状态按钮都可点；语言名用中文，不再露 ZH / EN 短码 -->
            <div v-show="showTranslationPanel && requestedTenantId !== null && (serverMode || articles.length)" class="v2-detail-panel v2-lang-panel">
              <div class="v2-lang-row">
                <span class="v2-lang-label">查看语言</span>
                <div class="v2-lang-pills">
                  <button
                    v-for="loc in translationLocaleOptions"
                    :key="loc.code"
                    type="button"
                    class="v2-pill"
                    :class="{ 'is-active': sameLocale(activeTranslationLocale, loc.code) }"
                    @click="selectLocaleForView(loc.code)"
                  >
                    {{ loc.label }}
                    <span v-if="loc.source" class="v2-pill__tag">源</span>
                  </button>
                </div>
              </div>
              <div class="v2-lang-row">
                <span class="v2-lang-label">译文状态</span>
                <div class="v2-lang-pills">
                  <button
                    v-for="opt in translationStateOptions"
                    :key="opt.value"
                    type="button"
                    class="v2-pill v2-pill--state"
                    :class="[`v2-pill--${opt.value}`, { 'is-active': activeTranslationState === opt.value }]"
                    @click="selectTranslationStateForView(opt.value)"
                  >
                    {{ opt.label }}
                    <span class="v2-pill__count">{{ translationStateCount(opt.value) }}</span>
                  </button>
                </div>
              </div>
              <p class="v2-detail-hint">
                {{ serverMode ? `按当前站点口径统计（共 ${serverSummary.total} 篇）` : `按已取的 ${articles.length} 篇文章统计` }}；点语言看对应语种，点状态筛译文。
              </p>
            </div>

            <!-- 一行小字摘要：替代四张灰色大统计卡 -->
            <div class="v2-summary">
              <span>共 <b class="stat-value">{{ statText(stats.totalArticles) }}</b> 篇</span>
              <i>·</i>
              <span>已发布 <b class="stat-trend">{{ statText(stats.publishedCount) }}</b></span>
              <i>·</i>
              <span>今日新增 <b class="stat-value">{{ statText(stats.todayCount) }}</b></span>
              <i>·</i>
              <span>近 7 天 <b class="stat-trend">{{ statText(stats.weekCount) }}</b></span>
              <i>·</i>
              <span>待审核 <b class="stat-value">{{ statText(stats.pendingReview) }}</b></span>
              <i>·</i>
              <span>本月新增 <b class="stat-trend">{{ statText(stats.monthCreated) }}</b></span>
              <i>·</i>
              <span>前 {{ articles.length }} 篇最高阅读 <b class="stat-value">{{ statText(stats.topViews) }}</b></span>
              <i>·</i>
              <span>阅读合计 <b class="stat-trend">{{ statText(stats.viewsSum) }}</b></span>
            </div>

            <!-- 列表工具条：结果数 + 口径说明 + 视图切换 -->
            <div class="v2-listbar">
              <div class="view-info">
                <span class="view-count">
                  共 <strong>{{ requestedTenantId === null ? '—' : (serverMode ? serverTotal : filteredArticles.length) }}</strong> 篇文章
                  <span v-if="fetchedNote" class="view-note">（{{ fetchedNote }}）</span>
                </span>
                <span v-if="requestedTenantId !== null" class="status-tags-label">
                  {{ serverMode ? '按当前页统计' : `按已取的 ${articles.length} 篇统计` }}
                </span>
              </div>
              <a-space>
                <a-segmented v-model:value="viewMode" @change="changeViewMode"
                  :options="[
                    { value: 'list', label: () => h('span', {}, [h(UnorderedListOutlined), ' 列表视图']) },
                    { value: 'card', label: () => h('span', {}, [h(AppstoreOutlined), ' 卡片视图']) },
                    { value: 'thumbnail', label: () => h('span', {}, [h(PictureOutlined), ' 缩略图']) },
                  ]"
                />
              </a-space>
            </div>

            <!-- 批量操作区 -->
            <div v-if="canManageArticles && selectedRowKeys.length" class="batch-actions">
              <div class="batch-info">
                <CheckCircleOutlined />
                已选择 <strong>{{ selectedRowKeys.length }}</strong> 篇文章
              </div>
              <a-space>
                <a-button type="primary" size="small" @click="batchPublish">
                  <template #icon><SendOutlined /></template>
                  批量发布
                </a-button>
                <a-button size="small" @click="batchMove">
                  <template #icon><SwapOutlined /></template>
                  移动栏目
                </a-button>
                <a-button size="small" @click="batchSetTags">
                  <template #icon><TagsOutlined /></template>
                  设置标签
                </a-button>
                <a-button size="small" danger @click="batchDelete">
                  <template #icon><DeleteOutlined /></template>
                  批量删除
                </a-button>
                <a-button type="text" size="small" @click="clearSelection">取消选择</a-button>
              </a-space>
            </div>

            <!-- 列表视图 -->
            <div v-if="viewMode === 'list'" class="view-content">
              <DataTable
                :scroll="{ x: 'max-content' }"
                :data-source="filteredArticles"
                :columns="tableColumns"
                :pagination="tablePagination"
                :loading="loading"
                row-key="id"
                :row-selection="canManageArticles ? { selectedRowKeys, onChange: onSelectChange } : undefined"
                @change="handleTableChange"
                class="article-table"
              >
                <!-- 真的没内容时念后端那句成因；有内容只是被本屏的筛选条件筛掉时说筛选，别把两种空混成一句（N-05） -->
                <template #emptyText>
                  <empty-list-hint
                    v-if="articles.length === 0"
                    :loading="loading"
                    :read-failed="readFailed"
                    :retry="loadData"
                    :empty-line="emptyLine"
                    :empty-reason="emptyReason"
                    :not-sent="notSentLine"
                  />
                  <span v-else>没有符合当前筛选条件的文章。</span>
                </template>
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'title'">
                    <div class="article-title-cell">
                      <div class="article-thumb">
                        <img v-if="record.coverImage" :src="record.coverImage" />
                        <div v-else class="default-thumb">
                          <FileTextOutlined />
                        </div>
                      </div>
                      <div class="article-title-info">
                        <div class="title">
                          {{ record.titleInLocale || record.title }}
                          <span
                            v-if="serverMode && record.translationState"
                            class="translation-state-badge"
                            :class="`translation-state-badge--${record.translationState}`"
                          >{{ localeStateText(record.translationState) }}</span>
                          <DemoFlag :is-demo="record.isDemo" />
                          <!-- GEN-09：缺头图的稿子不等发布才暴露，列表上就标黄（发布门禁会拦） -->
                          <a-tooltip v-if="!record.coverImage && record.status !== 'published'"
                            title="缺少头图：发布门禁会拦下，请到文章编辑页「AI 补封面」或上传封面">
                            <a-tag color="warning">待补封面</a-tag>
                          </a-tooltip>
                        </div>
                        <div class="subtitle">{{ record.subtitle || '-' }}</div>
                      </div>
                    </div>
                  </template>
                  <template v-else-if="column.key === 'category'">
                    <a-tag v-if="categoryNameOf(record)" color="blue">{{ categoryNameOf(record) }}</a-tag>
                    <span v-else class="category-missing">-</span>
                  </template>
                  <template v-else-if="column.key === 'status'">
                    <a-tag :color="statusMeta(record.status).color">
                      <component :is="getStatusIcon(record.status)" />
                      {{ statusMeta(record.status).label }}
                    </a-tag>
                  </template>
                  <template v-else-if="column.key === 'locale'">
                    <span v-if="stampsOf(record).length" class="locale-stamps">
                      <a-tooltip v-for="stamp in stampsOf(record)" :key="stamp.locale" :title="stamp.tip">
                        <span class="locale-stamp" :class="`locale-stamp--${stamp.level}`">{{ stamp.code }}</span>
                      </a-tooltip>
                    </span>
                    <span v-else class="locale-stamps__note">—</span>
                  </template>
                  <template v-else-if="column.key === 'views'">
                    <span class="views-cell">
                      <EyeOutlined /> {{ record.viewCount || 0 }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'publishTime'">
                    {{ formatTime(record.publishedAt) }}
                  </template>
                  <template v-else-if="column.key === 'action'">
                    <a-space size="small">
                      <a-tooltip title="预览">
                        <a-button type="link" size="small" @click="viewArticle(record)">
                          <EyeOutlined />
                        </a-button>
                      </a-tooltip>
                      <a-tooltip v-if="canManageArticles" title="编辑">
                        <a-button type="link" size="small" @click="editArticle(record)">
                          <EditOutlined />
                        </a-button>
                      </a-tooltip>
                      <a-button
                        v-if="canManageArticles && serverMode && (record.translationState === 'missing' || record.translationState === 'failed')"
                        type="link"
                        size="small"
                        class="translate-gap-action"
                        :loading="translatingId === record.id"
                        @click="translateArticle(record)"
                      >去翻译</a-button>
                      <a-tooltip v-if="canManageArticles" title="复制">
                        <a-button type="link" size="small" @click="copyArticle(record)">
                          <CopyOutlined />
                        </a-button>
                      </a-tooltip>
                      <a-dropdown v-if="canManageArticles">
                        <a-button type="link" size="small">
                          <MoreOutlined />
                        </a-button>
                        <template #overlay>
                          <a-menu>
                            <a-menu-item @click="publishArticle(record)">
                              <SendOutlined /> 发布
                            </a-menu-item>
                            <a-menu-item @click="offlineArticle(record)">
                              <CloudDownloadOutlined /> 下架
                            </a-menu-item>
                            <a-menu-item @click="setTop(record)">
                              <VerticalAlignTopOutlined /> 置顶
                            </a-menu-item>
                            <a-menu-item @click="setRecommend(record)">
                              <StarOutlined /> 推荐
                            </a-menu-item>
                            <a-menu-divider />
                            <a-menu-item danger @click="deleteArticle(record)">
                              <DeleteOutlined /> 删除
                            </a-menu-item>
                          </a-menu>
                        </template>
                      </a-dropdown>
                    </a-space>
                  </template>
                </template>
              </DataTable>
            </div>

            <!-- 卡片视图 -->
            <div v-else-if="viewMode === 'card'" class="view-content card-view">
              <empty-list-hint
                v-if="filteredArticles.length === 0 && articles.length === 0"
                :loading="loading"
                :read-failed="readFailed"
                :retry="loadData"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
                :not-sent="notSentLine"
              />
              <span v-else-if="filteredArticles.length === 0">没有符合当前筛选条件的文章。</span>
              <div v-if="filteredArticles.length" class="article-card-grid">
                <article v-for="article in filteredArticles" :key="article.id" class="article-card">
                  <div class="card-cover" @click="viewArticle(article)">
                    <img v-if="article.coverImage" :src="article.coverImage" :alt="article.title" loading="lazy" />
                    <div v-else class="default-cover">
                      <FileTextOutlined />
                    </div>
                    <div class="card-status">
                      <a-tag :color="statusMeta(article.status).color" size="small">
                        {{ statusMeta(article.status).label }}
                      </a-tag>
                    </div>
                    <div v-if="article.isTop" class="card-badge top">置顶</div>
                    <div v-if="article.isRecommend" class="card-badge recommend">推荐</div>
                  </div>
                  <div class="card-content">
                    <h4 class="card-title" :title="article.titleInLocale || article.title" @click="viewArticle(article)">
                      {{ article.titleInLocale || article.title }}
                    </h4>
                    <p class="card-summary">{{ article.summary || '暂无摘要' }}</p>
                    <div class="card-tags">
                      <a-tag v-for="tag in article.tags?.slice(0, 3)" :key="tag" size="small">{{ tag }}</a-tag>
                    </div>
                    <div class="card-meta">
                      <span class="card-meta__author">
                        <UserOutlined /> {{ article.authorName || '未知' }}
                      </span>
                      <span class="card-meta__date">
                        <CalendarOutlined /> {{ formatDate(article.createdAt) }}
                      </span>
                    </div>
                  </div>
                  <div class="card-footer">
                    <div class="card-stats">
                      <span><EyeOutlined /> {{ article.viewCount || 0 }}</span>
                      <span><LikeOutlined /> {{ article.likes || 0 }}</span>
                      <span><MessageOutlined /> {{ article.comments || 0 }}</span>
                    </div>
                    <div v-if="canManageArticles" class="card-actions">
                      <a-checkbox :checked="selectedRowKeys.includes(article.id)" @change="(e: any) => toggleSelect(article, e.target.checked)" />
                      <a-button type="link" size="small" @click="editArticle(article)">
                        <EditOutlined /> 编辑
                      </a-button>
                      <a-button type="link" size="small" danger @click="deleteArticle(article)">
                        <DeleteOutlined /> 删除
                      </a-button>
                    </div>
                  </div>
                </article>
              </div>
            </div>

            <!-- 缩略图视图 -->
            <div v-else class="view-content thumbnail-view">
              <empty-list-hint
                v-if="filteredArticles.length === 0 && articles.length === 0"
                :loading="loading"
                :read-failed="readFailed"
                :retry="loadData"
                :empty-line="emptyLine"
                :empty-reason="emptyReason"
                :not-sent="notSentLine"
              />
              <span v-else-if="filteredArticles.length === 0">没有符合当前筛选条件的文章。</span>
              <a-row :gutter="[8, 8]">
                <a-col :xs="12" :sm="8" :md="6" :lg="4" :xl="3" v-for="article in filteredArticles" :key="article.id">
                  <a-card class="thumbnail-card" hoverable>
                    <div class="thumbnail-cover" @click="viewArticle(article)">
                      <img v-if="article.coverImage" :src="article.coverImage" :alt="article.title" />
                      <div v-else class="default-thumbnail">
                        <FileTextOutlined />
                      </div>
                      <div class="thumbnail-overlay">
                        <a-tag :color="statusMeta(article.status).color" size="small">{{ statusMeta(article.status).label }}</a-tag>
                      </div>
                    </div>
                    <div class="thumbnail-info">
                      <div class="thumbnail-title" :title="article.title">{{ article.title }}</div>
                      <div class="thumbnail-meta">
                        <span><EyeOutlined /> {{ article.viewCount || 0 }}</span>
                      </div>
                    </div>
                    <div v-if="canManageArticles" class="thumbnail-actions">
                      <a-checkbox :checked="selectedRowKeys.includes(article.id)" @change="(e: any) => toggleSelect(article, e.target.checked)">选择</a-checkbox>
                      <a-button type="link" size="small" @click="editArticle(article)">编辑</a-button>
                    </div>
                  </a-card>
                </a-col>
              </a-row>
            </div>
          </a-card>
      </div>

      <!-- 文章预览弹窗 -->
      <a-modal
        v-model:open="showArticlePreview"
        :title="previewArticle?.title || '文章预览'"
        width="80%"
        :footer="null"
        :destroy-on-close="true"
      >
        <div class="article-preview" v-if="previewArticle">
          <a-descriptions :column="2" bordered size="small" style="margin-bottom: 16px">
            <a-descriptions-item label="状态">
              <a-tag :color="statusMeta(previewArticle.status).color">{{ statusMeta(previewArticle.status).label }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="栏目">{{ categoryNameOf(previewArticle) || '-' }}</a-descriptions-item>
            <a-descriptions-item label="作者">{{ previewArticle.authorName || '-' }}</a-descriptions-item>
            <a-descriptions-item label="浏览量">{{ previewArticle.viewCount || 0 }}</a-descriptions-item>
            <a-descriptions-item label="创建时间">{{ formatTime(previewArticle.createdAt) }}</a-descriptions-item>
            <a-descriptions-item label="更新时间">{{ formatTime(previewArticle.updatedAt) }}</a-descriptions-item>
          </a-descriptions>
          <div v-if="previewArticle.summary" style="margin-bottom: 12px; color: var(--admin-text-secondary); font-style: italic;">{{ previewArticle.summary }}</div>
          <a-divider />
          <div class="preview-content" v-html="previewHtml"></div>
        </div>
      </a-modal>

      <!-- 文章编辑器弹窗 -->
      <a-modal
        v-model:open="showArticleEditor"
        :title="editingArticle ? '编辑文章' : '新建文章'"
        width="90%"
        :footer="null"
        :destroy-on-close="true"
      >
        <div class="editor-container">
          <a-form layout="vertical" :model="articleForm">
            <a-row :gutter="24">
              <a-col :xs="24" :lg="17">
                <a-form-item label="文章标题" required>
                  <a-input v-model:value="articleForm.title" placeholder="请输入文章标题" size="large" />
                </a-form-item>
                <a-form-item label="副标题">
                  <a-input v-model:value="articleForm.subtitle" placeholder="请输入副标题" />
                </a-form-item>
                <a-form-item label="文章摘要">
                  <a-textarea v-model:value="articleForm.summary" :rows="3" placeholder="请输入文章摘要" show-count :maxlength="200" />
                </a-form-item>
                <a-form-item label="文章内容">
                  <div class="editor-wrapper">
                    <textarea
                      v-model="articleForm.content"
                      placeholder="在这里编写文章内容，支持富文本编辑..."
                      class="simple-editor"
                    />
                  </div>
                </a-form-item>
              </a-col>
              <a-col :xs="24" :lg="7">
                <a-form-item label="所属栏目" required>
                  <a-tree-select
                    v-model:value="articleForm.columnPageId"
                    :tree-data="categoryTreeData"
                    placeholder="选择栏目"
                    style="width: 100%"
                    :tree-default-expand-all="true"
                  />
                </a-form-item>
                <a-form-item label="封面图片">
                  <div class="cover-upload">
                    <img v-if="articleForm.coverImage" :src="articleForm.coverImage" alt="封面预览" class="cover-upload__preview" />
                    <a-space>
                      <a-button size="small" @click="coverModalOpen = true">
                        {{ articleForm.coverImage ? '更换封面' : '上传 / 选择封面' }}
                      </a-button>
                      <a-button v-if="articleForm.coverImage" type="link" size="small" @click="articleForm.coverImage = ''">
                        清空
                      </a-button>
                    </a-space>
                    <p v-if="!articleForm.coverImage" class="cover-upload__hint">还没配封面：发布门禁会拦下。</p>
                  </div>
                </a-form-item>
                <a-form-item label="文章标签">
                  <a-select v-model:value="articleForm.tags" mode="tags" style="width: 100%" placeholder="输入标签回车添加">
                    <a-select-option v-for="tag in allTags" :key="tag" :value="tag">{{ tag }}</a-select-option>
                  </a-select>
                </a-form-item>
                <a-form-item label="作者">
                  <a-select v-model:value="articleForm.authorId" style="width: 100%" placeholder="选择作者">
                    <a-select-option v-for="a in authors" :key="a.id" :value="a.id">{{ a.name }}</a-select-option>
                  </a-select>
                </a-form-item>
                <a-row :gutter="12">
                  <a-col :span="12">
                    <a-form-item label="置顶">
                      <a-switch v-model:checked="articleForm.isTop" />
                    </a-form-item>
                  </a-col>
                  <a-col :span="12">
                    <a-form-item label="推荐">
                      <a-switch v-model:checked="articleForm.isRecommend" />
                    </a-form-item>
                  </a-col>
                </a-row>
              </a-col>
            </a-row>
          </a-form>
          <div class="editor-actions">
            <a-space>
              <a-button @click="saveDraft">
                <template #icon><SaveOutlined /></template>
                保存草稿
              </a-button>
              <a-button type="primary" @click="submitReview">
                <template #icon><AuditOutlined /></template>
                提交审核
              </a-button>
            </a-space>
          </div>
        </div>
      </a-modal>

      <MediaImageLibraryModal
        v-if="coverModalOpen"
        v-model:open="coverModalOpen"
        :tenant-id="requestedTenantId"
        title="选择或上传封面图片"
        @pick="onPickCover"
      />
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, h, watch } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import AForm from 'ant-design-vue/es/form'
import { FormItem as AFormItem } from 'ant-design-vue/es/form'
import ATreeSelect from 'ant-design-vue/es/tree-select'
import ASelect from 'ant-design-vue/es/select'
import ASpace from 'ant-design-vue/es/space'
import AButton from 'ant-design-vue/es/button'
import { marked } from 'marked'
import {
  FileTextOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  EyeOutlined,
  PlusCircleOutlined,
  CalendarOutlined,
  FireOutlined,
  ArrowUpOutlined,
  SearchOutlined,
  FilterOutlined,
  DownOutlined,
  UpOutlined,
  SaveOutlined,
  ReloadOutlined,
  UnorderedListOutlined,
  AppstoreOutlined,
  PictureOutlined,
  SendOutlined,
  SwapOutlined,
  TagsOutlined,
  DeleteOutlined,
  EditOutlined,
  UserOutlined,
  LikeOutlined,
  MessageOutlined,
  CopyOutlined,
  MoreOutlined,
  CloudDownloadOutlined,
  VerticalAlignTopOutlined,
  StarOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
} from '@ant-design/icons-vue'
import { adminApi, articleManageApi, dashboardApi } from '../../api'
import { confirmStaleBeforePublish } from '../../composables/confirmStalePublish'
import { portalPagesApi } from '../../api/portalPages'
import { portalSitesApi } from '../../api/portalSites'
import { formatTime, formatDate } from '../../utils/format'
import { entryStampLevel, langCode, langName, localeStateText, stateToStampLevel, stampTip, type StampLevel } from '../../utils/localeStamps'
import DataTable from '../../components/DataTable.vue'
import DemoFlag from '../../components/DemoFlag.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { articleStatusMeta as statusMeta } from '../../utils/contentStatus'
import { describeHttpError } from '../../api/http'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import PageTitle from '../../components/PageTitle.vue'
import MediaImageLibraryModal from '../../components/MediaImageLibraryModal.vue'

const auth = useAuthStore()
const route = useRoute()
/** 写操作与只读角色分离：VIEWER/HR/SEO 等没有 article:manage 时只看列表，不展示写入口 */
const canManageArticles = computed(() => auth.isSuperAdmin || auth.hasPermission('article:manage'))
/** 栏目筛选来自门户栏目页，接口要 portal:page:manage；没有权限就不发请求，避免整页 Promise.all 被 403 拖垮 */
const canReadColumns = computed(() => auth.isSuperAdmin || auth.hasPermission('portal:page:manage'))
/** 作者筛选来自后台用户清单，没有 user:manage 的角色不发请求 */
const canReadUsers = computed(() => auth.isSuperAdmin || auth.hasPermission('user:manage'))

/**
 * 这一屏摆的是「哪一家」的文章。没选客户时不再替人挑 1 号家：
 * 一条请求都不发，四张卡与列表都摆「—」，并说清「这不是这一家没有」。
 */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return auth.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的文章。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的文章。`
})

const notSentLine = ref('')

/**
 * 发布被门禁拦下的那篇：toast 一闪而过，缺项清单必须留在屏上（R0-4）。
 * 只在 code=PUBLISH_VALIDATION_FAILED 时挂，别的失败仍走 toast，免得把网络错误也说成内容问题。
 */
const publishBlocked = ref<{ id: number; title: string; detail: string } | null>(null)

function clearPublishBlocked() {
  publishBlocked.value = null
}

/** 被发布门禁拦下的那一篇：从红条直接打开它的编辑弹窗（列表里找不到时按 id 取详情） */
async function fixPublishBlocked() {
  const blocked = publishBlocked.value
  if (!blocked) return
  const inList = articles.value.find((item: any) => item.id === blocked.id)
  if (inList) {
    await editArticle(inList)
    return
  }
  await editArticle({ id: blocked.id, title: blocked.title })
}

function httpErrorCode(e: unknown): string {
  const data = (e as any)?.response?.data
  return typeof data?.code === 'string' ? data.code : ''
}

const loading = ref(false)
// 空态的那一句只认后端（N-05）：读失败 / 后端答了成因 / 后端没答，三件事分开说
const readFailed = ref('')
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const showArticleEditor = ref(false)
const showArticlePreview = ref(false)
const coverModalOpen = ref(false)

function onPickCover(url: string) {
  articleForm.coverImage = url
}
const editingArticle = ref<any>(null)
const previewArticle = ref<any>(null)
const previewHtml = ref('')
const viewMode = ref<'list' | 'card' | 'thumbnail'>('list')
const showAdvancedFilter = ref(false)
const showTranslationPanel = ref(false)

/**
 * 四个卡片的数全部取后端统计口（/workspace/dashboard/stats），不再拿本屏已取的那 100 篇冒充全量；
 * null 表示这一发没取到，界面念「—」，不许念 0
 */
const stats = reactive({
  totalArticles: null as number | null,
  publishedCount: null as number | null,
  draftCount: null as number | null,
  todayCount: null as number | null,
  weekCount: null as number | null,
  pendingReview: null as number | null,
  monthCreated: null as number | null,
  topViews: null as number | null,
  viewsSum: null as number | null,
})

const statText = (v: number | null) => (v === null ? '—' : String(v))

const filterForm = reactive({
  columnPageId: undefined as number | undefined,
  status: '',
  authorId: undefined as number | undefined,
  dateRange: [] as any[],
  tags: [] as string[],
  keyword: '',
})

/** 快速标签的口径 = 后端状态词表原值，不再把 approved/scheduled 混进「已发布」虚增数量 */
const statusCounts = computed(() => {
  const counts: Record<string, number> = {
    draft: 0,
    pending_review: 0,
    published: 0,
    offline: 0,
    rejected: 0,
  }
  for (const article of articles.value) {
    const s = String(article.status ?? '').toLowerCase()
    if (s in counts) counts[s] += 1
  }
  return counts
})

const articles = ref<any[]>([])
const categories = ref<any[]>([])
const authors = ref<any[]>([])
const allTags = ref<string[]>([])

/** 站点维度筛选：演示站数据与正式站同租户并存，列表默认只取前 100 篇，必须由后端按 siteId 过滤 */
const siteOptions = ref<Array<{
  id: number
  name: string
  archived?: boolean
  primary?: boolean
  defaultLocale?: string
  enabledLocales?: string[]
}>>([])
const siteFilter = ref<number | undefined>(undefined)

/** 查看语言默认取站点默认语言（中文站为主）；译文四态按服务端统计 */
const localeFilter = ref<string | undefined>(undefined)
const translationStateFilter = ref<string>('ok')
const localeSummary = ref<Record<string, number>>({})
const localeMeta = ref<any>(null)
const serverTotal = ref(0)
const translatingId = ref<number | null>(null)

const serverMode = computed(() => !!siteFilter.value && !!localeFilter.value)

/** 高级筛选里已经生效的条件数，只数收起面板后看不见的那些（状态页签在明面上，不重复计） */
const advancedActiveCount = computed(() => {
  let count = 0
  if (siteFilter.value) count++
  if (filterForm.columnPageId) count++
  if (filterForm.authorId !== undefined && filterForm.authorId !== null) count++
  if (filterForm.dateRange?.length) count++
  if (filterForm.tags?.length) count++
  return count
})

const currentSiteLocaleInfo = computed(() => {
  const site = siteOptions.value.find(s => s.id === siteFilter.value)
  const enabled = site?.enabledLocales ?? []
  const defaultLocale = site?.defaultLocale || enabled[0] || ''
  return { defaultLocale, enabledLocales: enabled }
})

const serverSummary = computed(() => {
  const s = localeSummary.value || {}
  const ok = Number(s.ok ?? 0)
  const stale = Number(s.stale ?? 0)
  const missing = Number(s.missing ?? 0)
  const failed = Number(s.failed ?? 0)
  return {
    // 后端四态计数口不单独给 total，合计由四态相加；兼容未来带 total 的返回
    total: Number(s.total ?? s.all ?? (ok + stale + missing + failed)),
    ok,
    stale,
    missing,
    failed,
  }
})

function parseLocaleList(raw: any): string[] {
  if (Array.isArray(raw)) return raw.map(x => String(x).trim()).filter(Boolean)
  return String(raw || '')
    .split(',')
    .map(x => x.trim())
    .filter(Boolean)
}

async function loadSiteOptions() {
  try {
    // 只列内容口径内、对访客开放且已交付的站点：候选 / 归档 / 开通占位站不进入内容页筛选
    const res = await portalSitesApi.listOptions({ scope: 'content' })
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows
      .filter((s: any) => s?.id != null && s.status !== 'archived' && s.isArchived !== true)
      .map((s: any) => {
        const enabledLocales = parseLocaleList(s.enabledLocales)
        return {
          id: Number(s.id),
          name: String(s.name || s.code || s.id),
          archived: s.status === 'archived' || s.isArchived === true,
          primary: s.primary === true,
          defaultLocale: String(s.defaultLocale || enabledLocales[0] || '').trim(),
          enabledLocales,
        }
      })
      .sort((a, b) => Number(b.primary) - Number(a.primary))
    // 内容口径下只有一套站点时直接锁定它（如单站多语言），省得再选一次；多站点才摆「全部站点」
    if (!siteFilter.value && siteOptions.value.length === 1) {
      const only = siteOptions.value[0]
      siteFilter.value = only.id
      if (!localeFilter.value) localeFilter.value = only.defaultLocale || only.enabledLocales?.[0] || undefined
      if (translationStateFilter.value === 'ok') translationStateFilter.value = 'all'
    }
  } catch {
    // 站点清单只是辅助筛选项，读不到就不显示下拉，不挡主列表
  }
}

function onSiteChange() {
  selectedRowKeys.value = []
  selectedRows.value = []
  tableCurrentPage.value = 1
  localeSummary.value = {}
  localeMeta.value = null
  serverTotal.value = 0
  if (siteFilter.value) {
    const info = siteOptions.value.find(s => s.id === siteFilter.value)
    const enabled = info?.enabledLocales?.length ? info.enabledLocales : []
    localeFilter.value = info?.defaultLocale || enabled[0] || undefined
    translationStateFilter.value = 'ok'
  } else {
    localeFilter.value = undefined
    translationStateFilter.value = 'ok'
  }
  loadData()
}

function onLocaleFilterChange(value: string) {
  localeFilter.value = value || undefined
  translationStateFilter.value = 'ok'
  tableCurrentPage.value = 1
  loadData()
}

function onTranslationStateChange(value: string) {
  translationStateFilter.value = value || 'ok'
  tableCurrentPage.value = 1
  loadData()
}

/**
 * 译文状态（只读）：键是文章 id，值来自 /articles/locale-statuses 的批量口。
 * 没读到就是空表——这一页宁可整条校样不出现，也不拿「没有数据」演成「都译好了」。
 */
const localeStatuses = ref<Record<number, any>>({})
const onlyTranslateGap = ref(false)

/** 读到过状态（哪怕每篇都没有别的语言）与压根没读到，是两句话，不能混 */
const localeRead = computed(() => Object.keys(localeStatuses.value).length > 0)

function sameLocale(a: string | undefined, b: string | undefined): boolean {
  const left = String(a || '').trim()
  const right = String(b || '').trim()
  if (!left || !right) return false
  return left.toLowerCase() === right.toLowerCase() || langCode(left) === langCode(right)
}

function stateMatchesLevel(level: StampLevel, state: string): boolean {
  if (!state || state === 'all') return true
  if (state === 'missing') return level === 'miss'
  return level === state
}

const sourceLocaleCode = computed(() => {
  if (localeMeta.value?.sourceLocale) return String(localeMeta.value.sourceLocale)
  for (const item of Object.values(localeStatuses.value)) {
    if (item?.sourceLocale) return String(item.sourceLocale)
  }
  return String(
    currentSiteLocaleInfo.value.defaultLocale ||
    localeFilter.value ||
    'zh-CN'
  )
})

/** 译文语言选项：站点语言方案 + 译文状态里出现过的语言；源语言排第一，名称用中文 */
const translationLocaleOptions = computed(() => {
  const seen = new Set<string>()
  const list: Array<{ code: string; label: string; source: boolean }> = []
  const source = sourceLocaleCode.value
  const push = (raw: any) => {
    const code = String(raw || '').trim()
    if (!code) return
    const key = langCode(code)
    if (seen.has(key)) return
    seen.add(key)
    list.push({ code, label: langName(code), source: sameLocale(code, source) })
  }
  push(source)
  for (const code of currentSiteLocaleInfo.value.enabledLocales || []) push(code)
  for (const code of siteOptions.value.find(s => s.id === siteFilter.value)?.enabledLocales || []) push(code)
  for (const code of localeMeta.value?.enabledLocales || []) push(code)
  for (const code of localeMeta.value?.targetLocales || []) push(code)
  for (const status of Object.values(localeStatuses.value)) {
    if (status?.sourceLocale) push(status.sourceLocale)
    for (const entry of status?.entries ?? []) push(entry?.locale)
  }
  if (localeFilter.value) push(localeFilter.value)
  return list
})

const translationStateOptions = [
  { value: 'all', label: '全部' },
  { value: 'ok', label: '可用' },
  { value: 'stale', label: '过期' },
  { value: 'missing', label: '缺译' },
  { value: 'failed', label: '失败' },
]

const activeTranslationLocale = computed(() => localeFilter.value || sourceLocaleCode.value)

const activeTranslationState = computed(() => {
  if (serverMode.value) return translationStateFilter.value || 'ok'
  if (!localeFilter.value) return 'all'
  return translationStateFilter.value || 'all'
})

function stateCountForLocale(locale: string, state: string): number {
  let count = 0
  for (const item of Object.values(localeStatuses.value)) {
    const entries = item?.entries ?? []
    const entry = entries.find((e: any) => sameLocale(e?.locale, locale))
    if (!entry) continue
    if (stateMatchesLevel(entryStampLevel(entry.present, entry.stale), state)) count += 1
  }
  return count
}

function translationStateCount(state: string): number {
  if (serverMode.value) {
    if (state === 'all') return serverSummary.value.total
    if (state === 'ok') return serverSummary.value.ok
    if (state === 'stale') return serverSummary.value.stale
    if (state === 'missing') return serverSummary.value.missing
    if (state === 'failed') return serverSummary.value.failed
    return 0
  }
  const active = activeTranslationLocale.value
  if (sameLocale(active, sourceLocaleCode.value)) {
    if (state === 'all') return articles.value.length
    let count = 0
    for (const article of articles.value) {
      if (state !== 'all' && stampsOf(article).some(s => stateMatchesLevel(s.level, state))) count += 1
    }
    return count
  }
  if (state === 'all') return stateCountForLocale(active, 'all')
  return stateCountForLocale(active, state)
}

function selectLocaleForView(locale: string) {
  if (!locale) return
  if (serverMode.value || siteFilter.value) {
    onLocaleFilterChange(locale)
    return
  }
  localeFilter.value = locale
  translationStateFilter.value = 'all'
  tableCurrentPage.value = 1
}

function selectTranslationStateForView(state: string) {
  if (serverMode.value) {
    onTranslationStateChange(state)
    return
  }
  if (!localeFilter.value) localeFilter.value = activeTranslationLocale.value
  translationStateFilter.value = state || 'all'
  tableCurrentPage.value = 1
}

/** 源语言：取任一篇文章报的 sourceLocale；每家站点一档，不在这里猜默认值 */
const sourceStamp = computed(() => {
  for (const item of Object.values(localeStatuses.value)) {
    if (item?.sourceLocale) {
      return { code: langCode(item.sourceLocale), label: langName(item.sourceLocale) }
    }
  }
  return null
})

/** 一篇文章的印章：优先用列表接口带回的四态；旧路径回退批量译文状态口 */
function stampsOf(article: any): Array<{ locale: string; code: string; level: StampLevel; tip: string }> {
  if (article?.localeStatuses && typeof article.localeStatuses === 'object' && Object.keys(article.localeStatuses).length) {
    return Object.entries(article.localeStatuses).map(([locale, state]) => {
      const level = stateToStampLevel(String(state))
      return {
        locale,
        code: langCode(locale),
        level,
        tip: `${langName(locale)} · ${localeStateText(String(state))}`,
      }
    })
  }
  const status = localeStatuses.value[article?.id]
  if (!status) return []
  return (status.entries ?? []).map((entry: any) => {
    const level = entryStampLevel(entry.present, entry.stale)
    return {
      locale: entry.locale,
      code: langCode(entry.locale),
      level,
      tip: stampTip(entry.locale, level, entry.title),
    }
  })
}

/** 一篇文章的最差档：有缺译算缺译，其次过期；没有状态返回 null（不参与缺口判定） */
function worstLevelOf(article: any): StampLevel | null {
  const stamps = stampsOf(article)
  if (!stamps.length) return null
  if (stamps.some(stamp => stamp.level === 'miss')) return 'miss'
  if (stamps.some(stamp => stamp.level === 'stale')) return 'stale'
  return 'ok'
}

const translateGapCount = computed(() => {
  let count = 0
  for (const article of articles.value) {
    const level = worstLevelOf(article)
    if (level !== null && level !== 'ok') count += 1
  }
  return count
})

/** 每种语言对这批文章的三档计数；提示给总数，不拿样例冒充结论 */
const localeProofs = computed(() => {
  const map = new Map<string, { code: string; name: string; ok: number; stale: number; miss: number; failed: number }>()
  for (const status of Object.values(localeStatuses.value)) {
    for (const entry of status?.entries ?? []) {
      const code = langCode(entry.locale)
      const row = map.get(code) ?? { code, name: langName(entry.locale), ok: 0, stale: 0, miss: 0, failed: 0 }
      row[entryStampLevel(entry.present, entry.stale)] += 1
      map.set(code, row)
    }
  }
  return [...map.values()].map(row => {
    const total = row.ok + row.stale + row.miss + row.failed
    const level: StampLevel = row.miss > 0 ? 'miss' : row.failed > 0 ? 'failed' : row.stale > 0 ? 'stale' : 'ok'
    return {
      ...row,
      total,
      level,
      tip: `${row.name}：按已取的 ${total} 篇，${row.ok} 篇已译、${row.stale} 篇过期、${row.miss} 篇缺译、${row.failed} 篇失败`,
    }
  })
})

/** 列表是这一屏的主读数，译文只在校样条与「译文」列里加注：读失败就清空、不把整屏打成错误 */
async function loadLocaleStatuses(ids: number[], tenantId: number) {
  if (!ids.length) {
    localeStatuses.value = {}
    return
  }
  try {
    const rows = await articleManageApi.localeStatuses(ids, tenantId)
    const next: Record<number, any> = {}
    for (const row of rows ?? []) {
      if (row?.articleId) next[row.articleId] = row
    }
    localeStatuses.value = next
  } catch (error) {
    localeStatuses.value = {}
    logError('workspace/articles-panel', error)
  }
}

/** 旧路径只取前 100 篇；服务端分页模式已由后端给全量口径，不再念这一句 */
const fetchedNote = computed(() => {
  if (serverMode.value) return ''
  const total = stats.totalArticles
  if (total === null || total <= articles.value.length) return ''
  return `这一屏只取了前 ${articles.value.length} 篇，这家共 ${total} 篇`
})

const selectedRowKeys = ref<number[]>([])
const selectedRows = ref<any[]>([])

const publishScheduledEnabled = ref(false)
const publishScheduledTime = ref<any>(null)

const articleForm = reactive({
  id: null as number | null,
  title: '',
  subtitle: '',
  summary: '',
  content: '',
  columnPageId: undefined as number | undefined,
  coverImage: '',
  tags: [] as string[],
  authorId: undefined as number | undefined,
  isTop: false,
  isRecommend: false,
})

const recentEdits = ref<any[]>([])

/** 创建时间戳，无 createdAt 时退到 updatedAt，都没有则返回 0（时间筛选会把它排除） */
function createdTimeOf(item: any): number {
  const raw = item?.createdAt || item?.updatedAt
  return raw ? new Date(raw).getTime() : 0
}

const filteredArticles = computed(() => {
  // 服务端筛选/分页模式：后端已经按语言、四态、栏目、关键词等过滤并切片，前端不再二次过滤
  if (serverMode.value) return articles.value
  let list = [...articles.value]

  if (filterForm.columnPageId) {
    list = list.filter(item => item.columnPageId === filterForm.columnPageId)
  }
  if (filterForm.status) {
    list = list.filter(item => item.status?.toLowerCase() === filterForm.status)
  }
  if (filterForm.authorId !== undefined && filterForm.authorId !== null) {
    const wantedAuthor = filterForm.authorId
    list = list.filter(item => wantedAuthor === 0 ? item.authorId == null : item.authorId === wantedAuthor)
  }
  // 时间范围按创建时间比较：后端列表接口不支持时间参数，只能在本页已加载的数据里筛
  const range = filterForm.dateRange
  if (range && range.length === 2 && range[0] && range[1]) {
    const from = new Date(String(range[0])).getTime()
    const endDay = new Date(String(range[1]))
    endDay.setHours(23, 59, 59, 999)
    const to = endDay.getTime()
    if (!Number.isNaN(from) && !Number.isNaN(to)) {
      list = list.filter(item => {
        const t = createdTimeOf(item)
        return t >= from && t <= to
      })
    }
  }
  if (filterForm.tags?.length) {
    list = list.filter(item => item.tags?.some((t: string) => filterForm.tags.includes(t)))
  }
  if (filterForm.keyword) {
    const kw = filterForm.keyword.trim().toLowerCase()
    list = list.filter(item =>
      [item.title, item.summary, item.content]
        .some(text => String(text || '').toLowerCase().includes(kw))
    )
  }
  // 未走服务端分页时，译文面板选中的语言 / 状态在本屏按已读到的译文状态过滤
  if (!serverMode.value) {
    const activeLocale = activeTranslationLocale.value
    const activeState = activeTranslationState.value
    if (activeLocale && activeState && activeState !== 'all') {
      const isSource = sameLocale(activeLocale, sourceLocaleCode.value)
      list = list.filter(item => {
        const stamps = stampsOf(item)
        if (!stamps.length) return false
        const candidates = isSource ? stamps : stamps.filter(s => sameLocale(s.locale, activeLocale))
        return candidates.some(s => stateMatchesLevel(s.level, activeState))
      })
    }
  }
  // 译文缺口只筛「已经读到状态」的文章：没读到的那几篇不算缺口，也不在这一轮里被误判
  if (onlyTranslateGap.value) {
    list = list.filter(item => {
      const level = worstLevelOf(item)
      return level !== null && level !== 'ok'
    })
  }

  return list
})

/** 分页必须是有状态的：原来 current 写死在 computed 里、@change 是空函数，第 2 页永远点不动 */
const tableCurrentPage = ref(1)
const tablePageSize = ref(20)

const tablePagination = computed(() => ({
  current: tableCurrentPage.value,
  pageSize: tablePageSize.value,
  total: serverMode.value ? serverTotal.value : filteredArticles.value.length,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 篇文章`,
}))

// 筛选条件变了就回到第 1 页；服务端模式下同时重新按条件取一页
watch(
  () => [filterForm.columnPageId, filterForm.status, filterForm.authorId, filterForm.tags, filterForm.keyword, filterForm.dateRange, onlyTranslateGap.value],
  () => {
    tableCurrentPage.value = 1
    if (serverMode.value) loadData()
  },
)

const categoryTreeData = computed(() => buildTree(categories.value, null))

/** 列表和详情接口都会带 categoryName（栏目页标题）；本页栏目表只用来兜住极少数只回 id 的记录 */
const categoryNames = computed(() => new Map(categories.value.map((c: any) => [c.id, c.name])))

/** 返回空串表示真的没有栏目，界面显示 '-'，不能编一个「未分类」冒充接口数据 */
function categoryNameOf(record: any) {
  if (record?.categoryName) return record.categoryName
  return categoryNames.value.get(record?.columnPageId) || ''
}

const tableColumns = computed(() => [
  { title: serverMode.value && localeFilter.value ? `标题（${langName(localeFilter.value)}）` : '标题', dataIndex: 'title', key: 'title', width: 280, ellipsis: true },
  { title: '栏目', dataIndex: 'categoryName', key: 'category', width: 100 },
  { title: '状态', dataIndex: 'status', key: 'status', width: 100 },
  // 译文状态是加注列：没有状态时整格念「—」，不拿徽章占位
  { title: '译文', key: 'locale', width: 132 },
  { title: '作者', dataIndex: 'authorName', key: 'authorName', width: 90, ellipsis: true },
  { title: '浏览量', dataIndex: 'viewCount', key: 'views', width: 90 },
  { title: '发布时间', dataIndex: 'publishedAt', key: 'publishTime', width: 160 },
  { title: '操作', key: 'action', width: 190, fixed: 'right' as const },
])

function buildTree(list: any[], parentId: number | null): any[] {
  return list
    .filter(item => item.parentId === parentId)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map(item => ({
      title: item.name,
      value: item.id,
      children: buildTree(list, item.id),
    }))
}

function getStatusIcon(status?: string) {
  switch (status?.toLowerCase()) {
    case 'published':
    case 'approved': return CheckCircleOutlined
    case 'pending_review': return AuditOutlined
    case 'scheduled': return CalendarOutlined
    case 'draft': return FileTextOutlined
    case 'offline': return CloudDownloadOutlined
    case 'rejected': return CloseCircleOutlined
    default: return FileTextOutlined
  }
}

function changeViewMode() {
}

function setQuickStatus(status: string) {
  filterForm.status = status
}

function resetFilter() {
  filterForm.columnPageId = undefined
  filterForm.status = ''
  filterForm.authorId = undefined
  filterForm.dateRange = []
  filterForm.tags = []
  filterForm.keyword = ''
  onlyTranslateGap.value = false
  if (serverMode.value && localeFilter.value) {
    translationStateFilter.value = 'ok'
    tableCurrentPage.value = 1
  }
  message.success('已重置筛选条件')
}

function onSelectChange(keys: number[], rows: any[]) {
  selectedRowKeys.value = keys
  selectedRows.value = rows
}

function toggleSelect(article: any, checked: boolean) {
  if (checked) {
    selectedRowKeys.value = [...selectedRowKeys.value, article.id]
    selectedRows.value = [...selectedRows.value, article]
  } else {
    selectedRowKeys.value = selectedRowKeys.value.filter(k => k !== article.id)
    selectedRows.value = selectedRows.value.filter(r => r.id !== article.id)
  }
}

function clearSelection() {
  selectedRowKeys.value = []
  selectedRows.value = []
}

function handleTableChange(pagination: any) {
  const nextPage = pagination?.current ?? 1
  const nextSize = pagination?.pageSize || tablePageSize.value
  const pageChanged = nextPage !== tableCurrentPage.value || nextSize !== tablePageSize.value
  tableCurrentPage.value = nextPage
  tablePageSize.value = nextSize
  if (serverMode.value && pageChanged) loadData()
}

async function translateArticle(article: any) {
  if (!localeFilter.value || translatingId.value !== null) return
  translatingId.value = article.id
  try {
    await articleManageApi.translate(article.id, localeFilter.value)
    message.success('已触发翻译，稍后刷新查看结果')
    loadData()
  } catch (error) {
    message.error(`翻译失败：${describeHttpError(error)}`)
  } finally {
    translatingId.value = null
  }
}

function normalizePreviewMarkdown(raw: string) {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\\\/g, '\\')
}

async function viewArticle(article: any) {
  previewArticle.value = article
  previewHtml.value = marked(normalizePreviewMarkdown(article.contentMd || article.content || '')) as string
  showArticlePreview.value = true
  // 列表行带的正文可能停在页面打开那一刻：预览再拉一次详情，避免「后台已修好、预览还是旧图」。
  try {
    const detail = await articleManageApi.get(article.id)
    const fresh = detail?.contentMd || detail?.content || ''
    if (fresh) {
      previewArticle.value = { ...article, ...detail }
      previewHtml.value = marked(normalizePreviewMarkdown(fresh)) as string
    }
  } catch {
    // 拉不到详情就保留列表里的内容，不在预览上打扰用户
  }
}

async function editArticle(article: any) {
  if (!canManageArticles.value) {
    viewArticle(article)
    return
  }
  loading.value = true
  try {
    const detail = await articleManageApi.get(article.id)
    editingArticle.value = detail
    Object.assign(articleForm, {
      id: detail.id,
      title: detail.title,
      subtitle: detail.subtitle || '',
      summary: detail.summary || '',
      content: detail.contentMd || detail.content || '',
      columnPageId: detail.columnPageId,
      coverImage: detail.coverImage || '',
      tags: detail.tags || [],
      authorId: detail.authorId ?? (authors.value.some(a => a.id === 0) ? 0 : undefined),
      isTop: !!detail.isTop,
      isRecommend: !!detail.isRecommend,
    })
    showArticleEditor.value = true
  } catch (error) {
    message.error('加载文章详情失败')
  } finally {
    loading.value = false
  }
}

function copyArticle(article: any) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，这一发没发出去（没有复制）。请在右上角选一家客户。')
    return
  }
  Modal.confirm({
    title: '确认复制',
    content: `确定要复制文章"${article.title}"吗？`,
    onOk: async () => {
      try {
        const { id, ...rest } = article
        await articleManageApi.create({
          ...rest,
          title: `${article.title} (副本)`,
          status: 'draft'
        } as any)
        message.success('复制成功')
        loadData()
      } catch (e) {
        message.error(`复制失败：${describeHttpError(e)}`)
      }
    },
  })
}

async function publishArticle(article: any) {
  publishScheduledEnabled.value = false
  publishScheduledTime.value = null
  Modal.confirm({
    title: '发布文章',
    content: () => h('div', { style: { marginBottom: '16px' } }, [
      h('div', { style: { marginBottom: '8px' } }, `确定要发布文章"${article.title}"吗？`),
      h('a-switch', {
        checked: publishScheduledEnabled.value,
        'onUpdate:checked': (checked: boolean) => {
          publishScheduledEnabled.value = checked
        },
        'checked-children': '定时发布',
        'un-checked-children': '立即发布',
      }),
      publishScheduledEnabled.value ? h('a-date-picker', {
        style: { width: '100%', marginTop: '12px' },
        showTime: true,
        format: 'YYYY-MM-DD HH:mm',
        valueFormat: 'YYYY-MM-DDTHH:mm:ss',
        placeholder: '选择发布时间',
        value: publishScheduledTime.value,
        'onUpdate:value': (date: any) => {
          publishScheduledTime.value = date
        }
      }) : null
    ]),
    onOk: async () => {
      const scheduledTime = publishScheduledEnabled.value ? publishScheduledTime.value : null
      if (publishScheduledEnabled.value && !scheduledTime) {
        message.warning('请选择发布时间')
        return Promise.reject()
      }
      if (!(await confirmStaleBeforePublish(article.id, article.tenantId))) {
        return
      }
      try {
        const result: any = await articleManageApi.publish(article.id, {
          ...(scheduledTime ? { scheduledTime } : {}),
          confirmStaleTranslations: true,
        })
        // 后端按时间是否晚于当前决定入队还是立即发布，提示以返回结果为准
        if (result?.queueId) {
          message.success(`已加入队列，计划 ${formatTime(result.scheduledAt)} 发布`)
          article.status = 'scheduled'
        } else {
          message.success('发布成功')
          article.status = 'published'
        }
        publishScheduledEnabled.value = false
        publishScheduledTime.value = null
        loadData()
      } catch (e) {
        if (httpErrorCode(e) === 'PUBLISH_VALIDATION_FAILED') {
          // 门禁拦截：这句话是「补什么」而不是「失败了」，留在屏上直到关掉
          publishBlocked.value = {
            id: article.id,
            title: article.title,
            detail: describeHttpError(e),
          }
        } else {
          message.error(`发布失败：${describeHttpError(e)}`)
        }
      }
    },
  })
}

async function offlineArticle(article: any) {
  Modal.confirm({
    title: '确认下架',
    content: `确定要下架文章"${article.title}"吗？下架后门户不再展示，重新发布需要先回到审核流程。`,
    onOk: async () => {
      try {
        await articleManageApi.unpublish(article.id)
        message.success('已撤回发布')
        loadData()
      } catch (e) {
        message.error(`撤回失败：${describeHttpError(e)}`)
      }
    },
  })
}

function setTop(article: any) {
  articleManageApi.update(article.id, { isTop: !article.isTop } as any).then(() => {
    message.success(!article.isTop ? '已设置置顶' : '已取消置顶')
    article.isTop = !article.isTop
  }).catch(() => message.error('操作失败'))
}

function setRecommend(article: any) {
  articleManageApi.update(article.id, { isRecommend: !article.isRecommend } as any).then(() => {
    message.success(!article.isRecommend ? '已设置推荐' : '已取消推荐')
    article.isRecommend = !article.isRecommend
  }).catch(() => message.error('操作失败'))
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求（也不会叠出两个确认框）
const deleteGuard = createSubmitGuard()

function deleteArticle(article: any) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    Modal.confirm({
      title: '确认删除',
      content: `确定要删除文章"${article.title}"吗？删除后无法恢复。`,
      okType: 'danger',
      onOk: async () => {
        try {
          await articleManageApi.delete(article.id)
          message.success('删除成功')
          loadData()
        } catch (e) {
          message.error(`删除失败：${describeHttpError(e)}`)
        }
      },
    })
  })
}

function batchPublish() {
  Modal.confirm({
    title: '确认批量发布',
    content: `确定要发布选中的 ${selectedRowKeys.value.length} 篇文章吗？`,
    onOk: async () => {
      try {
        // 批量发布同样先说清哪些文章的译文过期，避免一整个批次被后端拦在半路
        const staleIds: number[] = []
        for (const id of selectedRowKeys.value) {
          const freshness = await articleManageApi.translationFreshness(id)
          if (freshness?.staleLocales?.length) staleIds.push(id)
        }
        if (staleIds.length) {
          const proceed = await new Promise<boolean>(resolve => {
            Modal.confirm({
              title: '部分文章译文已过期',
              content: `选中的 ${staleIds.length} 篇文章源稿已更新但译文未重译，继续将按旧译文发布。`,
              okText: '仍然按旧译文发布',
              cancelText: '先去重译',
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            })
          })
          if (!proceed) {
            message.info('请先在文章详情重译这几篇，再批量发布')
            return
          }
        }
        for (const id of selectedRowKeys.value) {
          await articleManageApi.publish(id, { confirmStaleTranslations: true })
        }
        message.success(`批量发布 ${selectedRowKeys.value.length} 篇文章成功`)
        selectedRowKeys.value = []
        selectedRows.value = []
        loadData()
      } catch (e) {
        message.error(`批量发布失败：${describeHttpError(e)}`)
      }
    },
  })
}

function batchMove() {
  Modal.confirm({
    title: '批量移动栏目',
    content: `确定要将选中的 ${selectedRowKeys.value.length} 篇文章移动到指定栏目吗？`,
    okText: '选择栏目',
    onOk: () => {
      Modal.info({
        title: '批量移动',
        content: () => {
          const targetCategoryId = ref<number | null>(null)
          return h('div', null, [
            h(AForm, null, {
              default: () => h(AFormItem, { label: '目标栏目' }, {
                default: () => h(ATreeSelect, {
                  'v-model:value': targetCategoryId,
                  'tree-data': categoryTreeData.value,
                  placeholder: '请选择栏目',
                  style: { width: '100%' },
                  'tree-default-expand-all': true,
                })
              })
            }),
            h(ASpace, { style: { marginTop: '16px', float: 'right' } }, [
              h(AButton, { onClick: () => Modal.destroyAll() }, '取消'),
              h(AButton, { type: 'primary', onClick: async () => {
                if (!targetCategoryId.value) {
                  message.error('请选择目标栏目')
                  return
                }
                try {
                  for (const id of selectedRowKeys.value) {
                    await articleManageApi.update(id, { columnPageId: targetCategoryId.value } as any)
                  }
                  message.success(`批量移动 ${selectedRowKeys.value.length} 篇文章成功`)
                  selectedRowKeys.value = []
                  selectedRows.value = []
                  loadData()
                  Modal.destroyAll()
                } catch (e) {
                  message.error(`批量移动失败：${describeHttpError(e)}`)
                }
              }}, '确定移动')
            ])
          ])
        },
        footer: null,
      })
    },
  })
}

function batchSetTags() {
  Modal.confirm({
    title: '批量设置标签',
    content: `确定要为选中的 ${selectedRowKeys.value.length} 篇文章设置标签吗？`,
    okText: '设置标签',
    onOk: () => {
      Modal.info({
        title: '批量设置标签',
        content: () => {
          const newTags = ref<string[]>([])
          return h('div', null, [
            h(AForm, null, {
              default: () => h(AFormItem, { label: '标签' }, {
                default: () => h(ASelect, {
                  'v-model:value': newTags,
                  mode: 'tags',
                  placeholder: '输入标签回车添加',
                  style: { width: '100%' },
                })
              })
            }),
            h(ASpace, { style: { marginTop: '16px', float: 'right' } }, [
              h(AButton, { onClick: () => Modal.destroyAll() }, '取消'),
              h(AButton, { type: 'primary', onClick: async () => {
                if (!newTags.value.length) {
                  message.error('请至少添加一个标签')
                  return
                }
                try {
                  for (const id of selectedRowKeys.value) {
                    await articleManageApi.update(id, { tags: newTags.value } as any)
                  }
                  message.success(`批量设置标签成功`)
                  selectedRowKeys.value = []
                  selectedRows.value = []
                  loadData()
                  Modal.destroyAll()
                } catch (e) {
                  message.error(`批量设置标签失败：${describeHttpError(e)}`)
                }
              }}, '确定设置')
            ])
          ])
        },
        footer: null,
      })
    },
  })
}

function batchDelete() {
  Modal.confirm({
    title: '确认删除',
    content: `确定要删除选中的 ${selectedRowKeys.value.length} 篇文章吗？删除后无法恢复。`,
    okType: 'danger',
    onOk: async () => {
      try {
        await articleManageApi.batchDelete(selectedRowKeys.value)
        message.success('批量删除成功')
        selectedRowKeys.value = []
        selectedRows.value = []
        loadData()
      } catch (e) {
        message.error(`批量删除失败：${describeHttpError(e)}`)
      }
    },
  })
}

async function saveDraft() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，这一发没发出去（草稿没有保存）。请在右上角选一家客户。')
    return
  }
  try {
    const payload = { ...articleForm, authorId: articleForm.authorId === 0 ? null : articleForm.authorId, status: 'draft' }
    if (articleForm.id) {
      await articleManageApi.update(articleForm.id, payload as any)
    } else {
      await articleManageApi.create(payload as any)
    }
    message.success('草稿已保存')
    showArticleEditor.value = false
    loadData()
  } catch (e) {
    message.error(`保存失败：${describeHttpError(e)}`)
  }
}

async function submitReview() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，这一发没发出去（没有提交审核）。请在右上角选一家客户。')
    return
  }
  try {
    const payload = { ...articleForm, authorId: articleForm.authorId === 0 ? null : articleForm.authorId, status: 'pending_review' }
    if (articleForm.id) {
      await articleManageApi.update(articleForm.id, payload as any)
    } else {
      await articleManageApi.create(payload as any)
    }
    message.success('已提交审核')
    showArticleEditor.value = false
    loadData()
  } catch (e) {
    message.error(`提交失败：${describeHttpError(e)}`)
  }
}

/** 快捷入口只是切换状态筛选（列表是响应式的），没有跳转动作，所以不再 toast */
function goToDrafts() {
  filterForm.status = 'draft'
}

function goToReview() {
  filterForm.status = 'pending_review'
}

async function loadData() {
  loading.value = true
  readFailed.value = ''
  emptyLine.value = ''
  emptyReason.value = null
  // 译文状态跟着这一发重取：先清空，避免上一家的印章留在这一家的行上
  localeStatuses.value = {}
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    articles.value = []
    categories.value = []
    authors.value = []
    allTags.value = []
    recentEdits.value = []
    selectedRowKeys.value = []
    selectedRows.value = []
    for (const key of Object.keys(stats) as (keyof typeof stats)[]) stats[key] = null
    notSentLine.value = '这一发没发出去，所以这里的文章一条都不是（不是「这一家没有文章」）。请在右上角选一家客户。'
    loading.value = false
    return
  }
  notSentLine.value = ''
  const server = !!siteFilter.value && !!localeFilter.value
  try {
    const listParams: Record<string, any> = { tenantId }
    if (server) {
      listParams.siteId = siteFilter.value
      listParams.locale = localeFilter.value
      listParams.translationState = translationStateFilter.value || 'ok'
      listParams.page = tableCurrentPage.value
      listParams.size = tablePageSize.value
      if (filterForm.columnPageId) listParams.columnPageId = filterForm.columnPageId
      if (filterForm.status) listParams.status = filterForm.status
      if (filterForm.authorId !== undefined && filterForm.authorId !== null) listParams.authorId = filterForm.authorId
      if (filterForm.keyword) {
        listParams.keyword = filterForm.keyword
      }
      const range = filterForm.dateRange
      if (range && range.length === 2 && range[0] && range[1]) {
        const fmt = (v: any) => (v?.format ? v.format('YYYY-MM-DD') : new Date(String(v)).toISOString().slice(0, 10))
        listParams.startDate = fmt(range[0])
        listParams.endDate = fmt(range[1])
      }
      if (filterForm.tags?.length) listParams.tag = filterForm.tags.join(',')
    } else {
      listParams.page = 1
      listParams.size = 100
      if (siteFilter.value) listParams.siteId = siteFilter.value
    }

    const [articlesData, categoriesData, authorsData, dashboardStats] = await Promise.all([
      articleManageApi.list(listParams as any),
      // 页面即栏目（2026-11-16）：栏目筛选的清单就是门户里的栏目页，不再读「文章分类」那份副本
      canReadColumns.value
        ? portalPagesApi.list({
            status: 'published',
            pageKind: 'column',
            ...(siteFilter.value ? { siteId: siteFilter.value } : {}),
          } as any).catch(() => [])
        : Promise.resolve({ records: [] } as any),
      canReadUsers.value ? adminApi.users.list({ tenantId }).catch(() => []) : Promise.resolve([]),
      dashboardApi.getStats(tenantId).catch(() => null),
    ])

    const articleList = (articlesData as any)?.records || (articlesData as any) || []
    const pageList = categoriesData?.records || categoriesData || []
    const categoryList = (Array.isArray(pageList) ? pageList : [])
      .filter((p: any) => p && p.pageKind === 'column' && p.isDemo !== true)
      .map((p: any) => ({ id: p.id, name: p.title || p.slug || '', parentId: null }))
    const authorList = (authorsData as any)?.records || (authorsData as any) || []

    // 这一屏的空会被读成「这家没有内容」，所以整页没行时只念后端那句成因
    emptyLine.value = (articlesData as any)?.emptyLine || ''
    emptyReason.value = asEmptyReason((articlesData as any)?.emptyReason)

    articles.value = articleList
    if (server) {
      serverTotal.value = Number((articlesData as any)?.total ?? articleList.length)
      localeMeta.value = (articlesData as any)?.localeMeta || null
      localeSummary.value = (articlesData as any)?.translationSummary || {}
    } else {
      serverTotal.value = articleList.length
      localeMeta.value = null
      localeSummary.value = {}
    }
    // 译文状态是加注，不挡主读数：不 await，回来之前校样条只说「还没读到」
    void loadLocaleStatuses(articleList.map((a: any) => a.id), tenantId)
    categories.value = categoryList
    // 作者选项只认这批文章里真实出现过的作者：AI 生成（authorId 为空）+ 实际写过文章的管理员/租户用户；
    // 不再把这家客户下所有用户（含测试号）一股脑铺进下拉。
    const userNameById = new Map<number, string>()
    for (const u of authorList) {
      if (u?.id != null) {
        userNameById.set(Number(u.id), String(u.nickname || u.username || u.name || `用户 #${u.id}`))
      }
    }
    const realAuthors = new Map<number, string>()
    let hasAiAuthor = false
    for (const a of articleList) {
      if (a.authorId == null) {
        hasAiAuthor = true
        continue
      }
      const id = Number(a.authorId)
      if (!realAuthors.has(id)) {
        realAuthors.set(id, String(a.authorName || userNameById.get(id) || `用户 #${id}`))
      }
    }
    if (!articleList.length) hasAiAuthor = true
    authors.value = [
      ...(hasAiAuthor ? [{ id: 0, name: 'AI 生成' }] : []),
      ...[...realAuthors.entries()].map(([id, name]) => ({ id, name })),
    ]

    const tagSet = new Set<string>()
    articleList.forEach((a: any) => {
      if (a.tags && Array.isArray(a.tags)) {
        a.tags.forEach((t: string) => tagSet.add(t))
      }
      if (a.keywords) {
        String(a.keywords).split(/[,，]/).filter(Boolean).forEach((k: string) => tagSet.add(k.trim()))
      }
    })
    allTags.value = Array.from(tagSet)

    recentEdits.value = [...articleList]
      .sort((a: any, b: any) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
      .slice(0, 5)

    // 前三张卡片认后端统计口（整家口径）；这一发没取到就念「—」，不拿本屏这 100 篇补
    const ds = dashboardStats
    const num = (v: number | null | undefined) => (typeof v === 'number' ? v : null)
    stats.totalArticles = num(ds?.totalArticles) ?? num((articlesData as any)?.total)
    stats.publishedCount = num(ds?.publishedCount)
    stats.draftCount = num(ds?.draftCount)
    stats.todayCount = num(ds?.todayCount)
    stats.weekCount = num(ds?.articlesWeek)
    stats.pendingReview = num(ds?.pendingReview)
    stats.monthCreated = num(ds?.monthCount)
    // 阅读量没有「全站最高一篇」的统计口，第四张卡片只数本屏已取的前 100 篇（标题已写明范围）
    stats.viewsSum = articleList.reduce((n: number, a: any) => n + (a.viewCount || 0), 0)
    const topArticle = articleList.reduce((max: any, a: any) => (a.viewCount || 0) > (max?.viewCount || 0) ? a : max, null)
    stats.topViews = topArticle?.viewCount || 0
  } catch (error) {
    readFailed.value = describeHttpError(error)
    logError('workspace/articles-panel', error)
  } finally {
    loading.value = false
  }
}

watch(
  requestedTenantId,
  async () => {
    siteFilter.value = undefined
    localeFilter.value = undefined
    translationStateFilter.value = 'ok'
    await loadSiteOptions()
    loadData()
  }
)

/**
 * 内容工作台的「去维护」带着栏目页 id 跳进来：预置栏目筛选并展开高级筛选。
 * 栏目行维护的是「这个栏目下的文章」，落地就该是筛好的列表，而不是让人再选一次。
 */
function applyColumnFilterFromQuery() {
  const raw = route.query.columnPageId
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  if (!Number.isFinite(id) || id <= 0) return
  filterForm.columnPageId = id
  showAdvancedFilter.value = true
}

function queryStringOf(raw: unknown): string {
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value.trim() : ''
}

async function initFromQueryAndLoad() {
  applyColumnFilterFromQuery()
  const rawSite = route.query.site ?? route.query.siteId
  const siteId = Number(Array.isArray(rawSite) ? rawSite[0] : rawSite)
  if (Number.isInteger(siteId) && siteId > 0) siteFilter.value = siteId
  const queryLocale = queryStringOf(route.query.locale)
  const queryState = queryStringOf(route.query.translationState)
  if (queryLocale) localeFilter.value = queryLocale
  if (queryState && ['ok', 'stale', 'missing', 'failed', 'all'].includes(queryState)) {
    translationStateFilter.value = queryState
  }
  await loadSiteOptions()
  if (siteFilter.value && !localeFilter.value) {
    const info = siteOptions.value.find(s => s.id === siteFilter.value)
    localeFilter.value = info?.defaultLocale || info?.enabledLocales?.[0] || undefined
  }
  loadData()
}

onMounted(() => {
  void initFromQueryAndLoad()
})
</script>

<style scoped lang="less">
.translation-state-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 18px;
  color: #1d39c4;
  background: rgba(29, 57, 196, 0.08);
}

.translation-state-badge--stale {
  color: #d46b08;
  background: rgba(212, 107, 8, 0.1);
}

.translation-state-badge--missing,
.translation-state-badge--failed {
  color: #cf1322;
  background: rgba(207, 19, 34, 0.08);
}

.locale-stamp--failed {
  color: #cf1322;
  border-color: rgba(207, 19, 34, 0.35);
}

.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.articles-panel-page {
  width: 100%;
  padding: 8px 0;
}

.card-title {
  display: flex;
  align-items: center;
  font-size: var(--admin-font-size-title);
  font-weight: 600;
  color: var(--admin-text-primary);

  .title-icon {
    margin-right: 8px;
    color: var(--admin-primary);
  }
}

/* 指标带：一条细框横栏分四格，贴着纸面走，不再用四张大卡片 */
.article-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border: 1px solid var(--admin-border-soft);
  margin-bottom: 18px;
}

.stat-card {
  min-width: 0;
  padding: 14px 18px 12px;
  border-left: 1px solid var(--admin-border-soft);
  transition: background 0.2s ease;

  &:first-child {
    border-left: 0;
  }

  &:hover {
    background: var(--admin-fill-hover);
  }

  &.stat-card-blue .stat-icon {
    color: var(--admin-primary);
  }

  &.stat-card-purple .stat-icon {
    color: var(--admin-ai-text);
  }

  &.stat-card-green .stat-icon {
    color: var(--admin-success-text);
  }

  &.stat-card-orange .stat-icon {
    color: var(--admin-burn-text);
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.stat-icon {
  width: 34px;
  height: 34px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
  background: transparent;
}

.stat-info {
  flex: 1;
  min-width: 0;
}

.stat-value {
  font-family: var(--admin-font-serif);
  font-size: var(--admin-font-size-display-lg);
  font-weight: 600;
  color: var(--admin-text-primary);
  line-height: 1.15;
  font-variant-numeric: var(--admin-font-nums);
}

.stat-title {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat-footer {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px dashed var(--admin-border-soft);
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.stat-trend {
  font-size: var(--admin-font-size-caption);
  font-weight: 600;
  color: var(--admin-text-primary);
  font-variant-numeric: var(--admin-font-nums);

  &.up {
    color: var(--admin-success-text);
  }

  &.down {
    color: var(--admin-danger-text);
  }
}

.stat-label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}

.main-card {
  border-radius: 12px;

  :deep(.ant-card-body) {
    padding: 20px;
  }
}

.filter-section {
  margin-bottom: 20px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--admin-border-soft);
}

.filter-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 280px;
  min-width: 220px;
  max-width: 560px;
  margin-bottom: 0;

  .search-type {
    width: 92px;
    flex-shrink: 0;
  }

  .search-input {
    flex: 1;
    min-width: 0;
  }
}

.advanced-filter {
  padding-top: 16px;
  border-top: 1px dashed var(--admin-border-soft);
}

.view-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.view-info {
  .view-count {
    font-size: var(--admin-font-size-body);
    color: var(--admin-text-secondary);

    strong {
      color: var(--admin-primary);
      font-size: var(--admin-font-size-title);
    }
  }

  .view-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }
}

.batch-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: var(--admin-primary-soft);
  border: 1px solid var(--admin-primary-line);
  border-radius: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;

  .batch-info {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--admin-primary);
    font-size: var(--admin-font-size-body);

    strong {
      font-size: var(--admin-font-size-title);
    }
  }
}

.view-content {
  min-height: 400px;
}

.article-table {
  :deep(.ant-table) {
    border-radius: 8px;
    overflow: hidden;
  }
}

.article-title-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.article-thumb {
  width: 56px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .default-thumb {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--admin-border-soft);
    font-size: 20px;
    color: var(--admin-border-soft);
  }
}

.article-title-info {
  flex: 1;
  min-width: 0;

  .title {
    font-weight: 500;
    color: var(--admin-text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .subtitle {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.views-cell {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--admin-text-secondary);
}

.category-missing {
  color: var(--admin-text-muted);
}

.card-view {
  /* 自动换行的固定卡宽网格：不再依赖 24 栅格断点，任何宽度都排成规整卡片，封面统一 16:9 */
  .article-card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 16px;
    align-items: stretch;
  }

  .article-card {
    min-width: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--admin-border-soft);
    border-radius: 2px;
    background: var(--admin-bg-card, transparent);
    overflow: hidden;
    transition: border-color 0.2s ease;

    &:hover {
      border-color: var(--admin-primary-line);
    }
  }

  .card-cover {
    position: relative;
    flex: 0 0 auto;
    width: 100%;
    aspect-ratio: 16 / 9;
    height: auto;
    max-height: 190px;
    overflow: hidden;
    cursor: pointer;
    background: var(--admin-border-soft);

    img {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.35s ease;
    }

    &:hover img {
      transform: scale(1.04);
    }

    .default-cover {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--admin-border-soft);
      font-size: 40px;
      color: var(--admin-text-muted);
    }

    .card-status {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 2;
    }

    .card-badge {
      position: absolute;
      top: 10px;
      z-index: 2;
      padding: 2px 8px;
      border-radius: 2px;
      font-size: var(--admin-font-size-caption);
      font-weight: 500;
      color: var(--admin-surface);

      &.top {
        left: 10px;
        background: var(--admin-danger-text);
      }

      &.recommend {
        left: 54px;
        background: var(--admin-burn-text);
      }
    }
  }

  .card-content {
    flex: 1;
    min-width: 0;
    padding: 14px 16px 10px;
    display: flex;
    flex-direction: column;
  }

  .card-title {
    margin: 0 0 6px;
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    line-height: 1.4;
    color: var(--admin-text-primary);
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;

    &:hover {
      color: var(--admin-primary);
    }
  }

  .card-summary {
    margin: 0 0 10px;
    min-height: 3em;
    font-size: var(--admin-font-size-dense);
    line-height: 1.5;
    color: var(--admin-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .card-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 10px;
    min-height: 22px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  .card-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-top: auto;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);

    span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 16px;
    border-top: 1px solid var(--admin-border-soft);
    min-height: 42px;
  }

  .card-stats {
    display: flex;
    gap: 12px;
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;

    span {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
  }

  .card-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    white-space: nowrap;

    :deep(.ant-btn) {
      padding-inline: 4px;
      height: 24px;
    }
  }
}

.thumbnail-view {
  .thumbnail-card {
    border-radius: 8px;
    overflow: hidden;

    :deep(.ant-card-body) {
      padding: 0;
    }

    &:hover {
      box-shadow: var(--admin-shadow-soft);
    }
  }

  .thumbnail-cover {
    position: relative;
    height: 120px;
    overflow: hidden;
    cursor: pointer;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .default-thumbnail {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--admin-border-soft);
      font-size: 32px;
      color: var(--admin-border-soft);
    }

    .thumbnail-overlay {
      position: absolute;
      top: 8px;
      right: 8px;
    }
  }

  .thumbnail-info {
    padding: 8px 12px;
  }

  .thumbnail-title {
    font-size: var(--admin-font-size-dense);
    font-weight: 500;
    color: var(--admin-text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-bottom: 4px;
  }

  .thumbnail-meta {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
  }

  .thumbnail-actions {
    padding: 8px 12px;
    border-top: 1px solid var(--admin-border-soft);
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--admin-font-size-caption);
  }
}

/* 页头快捷动作：新建 / 草稿箱 / 待审核 / 最近编辑 全部收成一行按钮，不再占右侧整列 */
.article-command-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.create-btn {
  height: 34px;
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  border-radius: 2px;
  background: var(--admin-primary);
  border: 1px solid var(--admin-primary);
  box-shadow: none;
  white-space: nowrap;

  &:hover {
    background: var(--admin-primary-2);
    border-color: var(--admin-primary-2);
  }
}

.command-btn {
  height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border-radius: 2px;
  border-color: var(--admin-border-soft);
  background: transparent;
  color: var(--admin-text-secondary);
  box-shadow: none;
  font-size: var(--admin-font-size-dense);
  white-space: nowrap;

  &:hover:not(:disabled),
  &:focus:not(:disabled) {
    color: var(--admin-text-primary);
    border-color: var(--admin-primary);
    background: var(--admin-fill-hover);
  }

  .command-btn__icon {
    color: var(--admin-text-muted);
    font-size: 14px;
  }

  .command-btn__caret {
    margin-left: 2px;
    font-size: 10px;
    color: var(--admin-text-muted);
  }

  .entry-count {
    margin-left: 2px;
    padding: 0 6px;
    border-radius: 2px;
    background: var(--admin-border-soft);
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-caption);
    line-height: 20px;
    font-variant-numeric: var(--admin-font-nums);
    white-space: nowrap;
  }
}

/* 下拉菜单走 teleport 挂到 body，作用域样式够不到，只能用 :global */
:global(.recent-edits-menu) {
  min-width: 280px;
  max-width: 340px;
  padding: 4px;
}

:global(.recent-edits-menu .recent-menu-item) {
  height: auto !important;
  padding: 8px 10px !important;
  line-height: 1.4 !important;
  display: flex !important;
  align-items: center;
  gap: 10px;
  white-space: normal;
}

:global(.recent-menu-item__thumb) {
  width: 44px;
  height: 32px;
  border-radius: 2px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--admin-border-soft);
  color: var(--admin-text-muted);
  font-size: 14px;
}

:global(.recent-menu-item__thumb img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

:global(.recent-menu-item__info) {
  flex: 1;
  min-width: 0;
}

:global(.recent-menu-item__title) {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:global(.recent-menu-item__time) {
  margin-top: 2px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.editor-container {
  padding: 8px;
}

.cover-upload {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cover-upload__preview {
  width: 100%;
  max-width: 260px;
  height: 120px;
  object-fit: cover;
  border: 1px solid var(--admin-border-soft);
  border-radius: 6px;
  background: var(--admin-surface-subtle);
}

.cover-upload__hint {
  margin: 0;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-caption);
}

.preview-content {
  line-height: 1.8;
  font-size: var(--admin-font-size-body);
  color: var(--admin-text-primary);

  :deep(h1), :deep(h2), :deep(h3) {
    margin-top: 16px;
    margin-bottom: 8px;
  }

  :deep(img) {
    max-width: 100%;
    border-radius: 4px;
  }

  :deep(p) {
    margin-bottom: 12px;
  }
}

.editor-wrapper {
  border: 1px solid var(--admin-border-soft);
  border-radius: 8px;
  padding: 12px;
  min-height: 300px;
  background: var(--admin-surface-subtle);

  .simple-editor {
    width: 100%;
    min-height: 280px;
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    font-size: var(--admin-font-size-body);
    line-height: 1.8;
  }
}

.editor-actions {
  margin-top: 24px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--admin-border-soft);
}

@media (max-width: 1200px) {
  .filter-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
}

/**
 * ===== 方案 A · 编辑台视觉层（2026-12）=====
 *
 * 与内容工作台同一张纸：刊头走衬线、统计与列表走账本细线、译文走小方章。
 * 这一层排在全部旧样式之后，只覆盖形状与字面；颜色仍只引用 admin-tokens 的语义槽，
 * 暖纸底由宣纸肤（html[data-admin-skin='xuan']）自己给，这里不写死任何色值。
 */
.articles-panel-page {
  :deep(.page-title__head) {
    align-items: flex-start;
    gap: 12px 16px;
  }

  :deep(.page-title__names) {
    flex: 1 1 140px;
    min-width: 0;
  }

  :deep(.page-title__text) {
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-display-lg);
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
}

/* 主卡退成一张纸：列表自己带账本线，不再套一层圆角卡 */
.main-card {
  background: transparent;
  border-radius: 0;
  box-shadow: none;

  :deep(.ant-card-body) {
    padding: 4px 0 0;
  }
}

/**
 * 状态快速标签：一行可点的批注，统一细框不铺彩底，颜色只落在图标字形上；
 * 选中时边框与字色落到主字色，与译文校样条同一种「划线」语气。
 */
.status-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 0 12px;
  border-top: 1px dashed var(--admin-border-soft);
}

.status-tags-label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-inline-end: 0;
  padding: 0 8px;
  font-size: var(--admin-font-size-caption);
  line-height: 22px;
  border-radius: 2px;
  border-color: var(--admin-border-soft);
  background: transparent;
  color: var(--admin-text-secondary);
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s, background 0.2s;

  &:hover {
    color: var(--admin-text-primary);
    border-color: var(--admin-text-muted);
  }

  :deep(.anticon) {
    font-size: var(--admin-font-size-caption);
  }
}

.status-tag--draft :deep(.anticon) {
  color: var(--admin-text-muted);
}

.status-tag--pending_review :deep(.anticon) {
  color: var(--admin-burn-text);
}

.status-tag--published :deep(.anticon) {
  color: var(--admin-success-text);
}

.status-tag--offline :deep(.anticon) {
  color: var(--admin-warning-text);
}

.status-tag--rejected :deep(.anticon) {
  color: var(--admin-danger-text);
}

.status-tag-active {
  border-color: var(--admin-text-primary);
  color: var(--admin-text-primary);
  background: var(--admin-fill-hover);
}

.status-count {
  margin-left: 4px;
  font-variant-numeric: var(--admin-font-nums);
}

/**
 * 译文校样条：与内容工作台同一条语气，只是这里统计的是「已取的 N 篇」。
 * 没读到就不摆章，只留一句说明。
 */
.translate-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-bottom: 16px;
  padding: 10px 0 12px;
  border-top: 1px solid var(--admin-border-soft);
  border-bottom: 1px solid var(--admin-border-soft);
}

.translate-strip__kicker {
  font-family: var(--admin-font-serif);
  font-size: var(--admin-font-size-dense);
  letter-spacing: 0.12em;
  color: var(--admin-text-secondary);
}

.translate-strip__source {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.translate-strip__lang {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: default;
}

.translate-strip__count {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  font-variant-numeric: var(--admin-font-nums);

  i {
    font-style: normal;
    margin: 0 2px;
    color: var(--admin-text-muted);
  }
}

.translate-strip__note {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.translate-strip__toggle {
  margin-left: auto;
  padding-bottom: 1px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
  border-bottom: 1px solid var(--admin-border-soft);
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: var(--admin-primary);
    border-bottom-color: var(--admin-primary);
  }

  &--on {
    color: var(--admin-primary);
    border-bottom-color: var(--admin-primary);
  }
}

/**
 * 语言印章：22×20 的小方章。状态交给边框与浅底，字仍用主字色——
 * 12px 的琥珀/绿色字压在浅底上读不清，色只做记号，不做正文。
 */
.locale-stamp {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 4px;
  font-size: var(--admin-font-size-caption);
  line-height: 1;
  letter-spacing: 0.08em;
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-primary);
  background: transparent;
  border: 1px solid var(--admin-border-soft);
  border-radius: 2px;

  &--src {
    color: var(--admin-surface);
    background: var(--admin-text-primary);
    border-color: var(--admin-text-primary);
  }

  &--ok {
    background: var(--admin-success-bg);
    border-color: var(--admin-success-text);
  }

  &--stale {
    background: var(--admin-wait-bg);
    border-color: var(--admin-warning-text);
  }

  &--miss {
    background: var(--admin-fail-bg);
    border-color: var(--admin-danger-text);
  }
}

.locale-stamps {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}

.locale-stamps__note {
  color: var(--admin-text-muted);
}

/* 表格：表头变成一条粗线，行与行之间只留细线 */
.article-table {
  :deep(.ant-table) {
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    background: transparent;
    border-bottom: 1px solid var(--admin-text-primary);
    padding-top: 10px;
    padding-bottom: 10px;
    font-size: var(--admin-font-size-caption);
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--admin-text-secondary);
  }

  :deep(.ant-table-tbody > tr > td) {
    border-bottom: 1px solid var(--admin-border-soft);
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--admin-fill-hover);
  }
}

.view-info .view-count strong {
  font-family: var(--admin-font-serif);
}

/* 缩略图视图同样不再浮起：hover 只把描边压到纸色上 */
.thumbnail-view .thumbnail-card {
  border-radius: 0;

  &:hover {
    transform: none;
    box-shadow: none;
    border-color: var(--admin-primary-line);
  }
}

.batch-actions {
  border-radius: 2px;
}

@media (max-width: 768px) {
  .articles-panel-page {
    padding: 4px 0;
  }

  .view-toolbar {
    flex-direction: column;
    align-items: flex-start;
  }

  .batch-actions {
    flex-direction: column;
    align-items: flex-start;
  }

  .article-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .stat-card {
    border-top: 1px solid var(--admin-border-soft);

    &:nth-child(-n + 2) {
      border-top: 0;
    }

    &:nth-child(odd) {
      border-left: 0;
    }
  }

  .stat-value {
    font-size: var(--admin-font-size-display);
  }

  .article-command-bar {
    justify-content: flex-start;
  }

  .translate-strip__toggle {
    margin-left: 0;
  }
}
/* ============================================================
 * 方案二 · 搜索优先（2026-12-31）
 * 页头收紧；主行只留搜索框 + 高级筛选 + 重置；状态用下划线页签；
 * 译文详情与其余筛选全部按需展开，画布不再铺大块灰底。
 * ============================================================ */
.articles-panel-page {
  padding: 4px 0;

  :deep(.page-title__head) {
    align-items: center;
    gap: 10px 16px;
    margin-bottom: 10px;
  }

  :deep(.page-title__names) {
    flex: 1 1 auto;
    min-width: 0;
  }

  :deep(.page-title__text) {
    font-family: var(--admin-font-sans, inherit);
    font-size: 17px;
    font-weight: 600;
    letter-spacing: 0;
    line-height: 1.3;
    white-space: nowrap;
  }
}

.article-command-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.article-command-bar .create-btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 12.5px;
  white-space: nowrap;
}

.article-command-bar .command-btn {
  height: 32px;
  padding: 0 9px;
  border-color: transparent;
  border-radius: 6px;
  background: transparent;
  font-size: 12.5px;
  white-space: nowrap;

  .entry-count {
    margin-left: 1px;
    padding: 0 5px;
    border-radius: 4px;
    background: var(--admin-border-soft);
    font-size: 11px;
    line-height: 18px;
  }
}

.v2-toolbar {
  margin-bottom: 8px;
}

.v2-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.v2-search {
  flex: 1 1 360px;
  min-width: 220px;
  height: 42px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  background: var(--admin-bg-card, #fff);
  border: 1.5px solid var(--admin-border-soft);
  border-radius: 10px;
  box-shadow: var(--admin-shadow-soft, none);
  transition: border-color 0.2s ease;

  &:focus-within {
    border-color: var(--admin-primary);
  }
}

.v2-search__icon {
  flex: none;
  font-size: 15px;
  color: var(--admin-text-muted);
}

.v2-scope {
  flex: 0 0 auto;
  min-width: 96px;
  max-width: 180px;

  :deep(.ant-select-selector) {
    height: 26px !important;
    padding: 0 8px !important;
    border: 0 !important;
    border-radius: 6px !important;
    background: var(--admin-surface-subtle, var(--admin-border-soft)) !important;
    box-shadow: none !important;
  }

  :deep(.ant-select-selection-item),
  :deep(.ant-select-selection-placeholder) {
    line-height: 26px !important;
    font-size: 11.5px;
  }
}

.v2-search__input {
  flex: 1;
  min-width: 0;

  :deep(.ant-input-affix-wrapper),
  :deep(.ant-input) {
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    font-size: 13px;
  }
}

.v2-filter-toggle,
.v2-reset-btn {
  height: 42px !important;
  padding: 0 13px !important;
  border-radius: 10px !important;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  white-space: nowrap;
}

.v2-filter-toggle.is-open {
  border-color: var(--admin-primary);
  color: var(--admin-primary);
  background: var(--admin-primary-soft);
}

.v2-filter-count {
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--admin-primary);
  color: #fff;
  font-size: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.v2-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 18px;
  padding: 0 2px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--admin-border-soft);
}

.v2-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-bottom: -1px;
  padding: 8px 0 9px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--admin-text-secondary);
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;

  .status-count {
    margin-left: 0;
    color: var(--admin-text-muted);
    font-size: 11px;
    font-weight: 500;
  }

  &:hover {
    color: var(--admin-text-primary);
  }

  &.is-active {
    color: var(--admin-text-primary);
    font-weight: 600;
    border-bottom-color: var(--admin-primary);

    .status-count {
      color: var(--admin-primary);
    }
  }
}

.v2-tabs__right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 4px;
}

.v2-trans-chip {
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: transparent;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--admin-text-secondary);
  font-size: 11.5px;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.2s ease, color 0.2s ease;

  &:hover,
  &.is-open {
    border-color: var(--admin-primary);
    color: var(--admin-text-primary);
  }
}

.v2-trans-chip__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--admin-success-text);
}

.v2-trans-chip__caret {
  font-size: 10px;
  color: var(--admin-text-muted);
}

.v2-advanced,
.v2-detail-panel {
  padding: 14px 16px;
  margin-bottom: 10px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 8px;
  background: var(--admin-bg-card, #fff);
}

.v2-advanced {
  box-shadow: var(--admin-shadow-soft, none);
}

.v2-detail-panel {
  :deep(.content-locale-filter) {
    margin: 0 0 10px;
    padding: 0;
    border: 0;
    background: transparent;
  }

  .translate-strip {
    margin: 0;
    padding: 0;
    border: 0;
  }
}

.v2-detail-hint {
  margin: 8px 0 0;
  font-size: 11.5px;
  color: var(--admin-text-muted);
}

.v2-adv-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 12px;
}

.v2-field {
  min-width: 0;

  label {
    display: block;
    margin-bottom: 5px;
    font-size: 11px;
    color: var(--admin-text-muted);
  }
}

.v2-field__tip {
  opacity: 0.8;
}

.v2-adv-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--admin-border-soft);
}

.v2-adv-hint {
  font-size: 11.5px;
  color: var(--admin-text-muted);
}

.v2-adv-actions {
  display: flex;
  gap: 8px;
}

.v2-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 0 2px 8px;
  font-size: 11.5px;
  color: var(--admin-text-muted);

  i {
    font-style: normal;
    color: var(--admin-border-soft);
  }

  b {
    font-weight: 600;
    color: var(--admin-text-secondary);
    font-variant-numeric: var(--admin-font-nums);
  }

  .stat-value {
    font-family: inherit;
    font-size: 12px;
    line-height: 1.2;
    color: var(--admin-text-primary);
  }

  .stat-trend {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--admin-text-secondary);
  }
}

.v2-listbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 10px;

  .view-info {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  .view-count {
    font-size: 12.5px;
    color: var(--admin-text-secondary);

    strong {
      font-family: var(--admin-font-serif);
      font-size: 14px;
      color: var(--admin-text-primary);
    }
  }

  .view-note,
  .status-tags-label {
    font-size: 11px;
    color: var(--admin-text-muted);
  }
}

@media (max-width: 900px) {
  .v2-adv-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .v2-adv-grid {
    grid-template-columns: 1fr;
  }

  .v2-tabs {
    gap: 2px 12px;
  }

  .v2-tabs__right {
    margin-left: 0;
    width: 100%;
    padding-bottom: 8px;
  }

  .v2-adv-foot {
    flex-direction: column;
    align-items: flex-start;
  }
}
.v2-search,
.v2-advanced,
.v2-detail-panel {
  border-radius: 12px;
}

.v2-lang-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.v2-lang-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.v2-lang-label {
  min-width: 56px;
  font-size: 11.5px;
  color: var(--admin-text-muted);
}

.v2-lang-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.v2-pill {
  height: 30px;
  padding: 0 13px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: var(--admin-bg-card, #fff);
  color: var(--admin-text-secondary);
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;

  &:hover {
    border-color: var(--admin-primary);
    color: var(--admin-text-primary);
  }

  &.is-active {
    border-color: var(--admin-primary);
    color: var(--admin-primary);
    background: var(--admin-primary-soft);
    font-weight: 600;
  }
}

.v2-pill__tag {
  padding: 0 5px;
  border-radius: 999px;
  background: var(--admin-border-soft);
  color: var(--admin-text-muted);
  font-size: 10px;
  font-weight: 500;
  line-height: 16px;
}

.v2-pill.is-active .v2-pill__tag {
  background: var(--admin-primary);
  color: #fff;
}

.v2-pill__count {
  font-size: 11px;
  color: var(--admin-text-muted);
  font-variant-numeric: var(--admin-font-nums);
}

.v2-pill.is-active .v2-pill__count {
  color: var(--admin-primary);
}
</style>
