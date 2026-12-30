<template>
  <div class="articles-panel-page">
    <PageTitle />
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
      <!-- 顶部数据概览区 -->
      <a-row :gutter="[16, 16]" style="margin-bottom: 20px">
        <a-col :xs="24" :sm="12" :md="6">
          <a-card class="stat-card stat-card-blue" hoverable>
            <div class="stat-content">
              <div class="stat-icon">
                <FileTextOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(stats.totalArticles) }}</div>
                <div class="stat-title">文章总数</div>
              </div>
            </div>
            <div class="stat-footer">
              <span class="stat-trend">
                {{ statText(stats.publishedCount) }}
              </span>
              <span class="stat-label">已发布</span>
            </div>
          </a-card>
        </a-col>
        <a-col :xs="24" :sm="12" :md="6">
          <a-card class="stat-card stat-card-purple" hoverable>
            <div class="stat-content">
              <div class="stat-icon">
                <PlusCircleOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(stats.todayCount) }}</div>
                <div class="stat-title">今日新增</div>
              </div>
            </div>
            <div class="stat-footer">
              <span class="stat-trend">
                {{ statText(stats.weekCount) }}
              </span>
              <span class="stat-label">近 7 天新增</span>
            </div>
          </a-card>
        </a-col>
        <a-col :xs="24" :sm="12" :md="6">
          <a-card class="stat-card stat-card-green" hoverable>
            <div class="stat-content">
              <div class="stat-icon">
                <CalendarOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(stats.pendingReview) }}</div>
                <div class="stat-title">待审核</div>
              </div>
            </div>
            <div class="stat-footer">
              <span class="stat-trend">
                {{ statText(stats.monthCreated) }}
              </span>
              <span class="stat-label">本月新增</span>
            </div>
          </a-card>
        </a-col>
        <a-col :xs="24" :sm="12" :md="6">
          <a-card class="stat-card stat-card-orange" hoverable>
            <div class="stat-content">
              <div class="stat-icon">
                <FireOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ statText(stats.topViews) }}</div>
                <div class="stat-title">前 {{ articles.length }} 篇最高阅读量</div>
              </div>
            </div>
            <div class="stat-footer">
              <span class="stat-trend">
                {{ statText(stats.viewsSum) }}
              </span>
              <span class="stat-label">前 {{ articles.length }} 篇阅读合计</span>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <!-- 主内容区 -->
      <a-row :gutter="20">
        <!-- 左侧主内容 -->
        <a-col :xs="24" :xl="18">
          <a-card class="main-card" :bordered="false">
            <!-- 筛选与搜索区 -->
            <div class="filter-section">
              <!-- 筛选靠左、动作靠右，统一并进 FilterBar；不再单独占一行粗标题 -->
              <filter-bar>
                <a-select
                  v-if="siteOptions.length"
                  v-model:value="siteFilter"
                  class="site-filter"
                  placeholder="全部站点"
                  allow-clear
                  style="width: 180px; margin-right: 8px"
                  @change="onSiteChange"
                >
                  <a-select-option v-for="s in siteOptions" :key="s.id" :value="s.id">
                    {{ s.name }}{{ s.archived ? '（已归档）' : '' }}
                  </a-select-option>
                </a-select>
                <!-- 搜索框：类型下拉与输入框分开留缝，关键词命中即由 filteredArticles 响应式生效 -->
                <div class="search-row">
                  <a-select v-model:value="searchType" class="search-type">
                    <a-select-option value="title">标题</a-select-option>
                    <a-select-option value="content">内容</a-select-option>
                    <a-select-option value="all">全部</a-select-option>
                  </a-select>
                  <a-input
                    v-model:value="filterForm.keyword"
                    class="search-input"
                    placeholder="搜索文章标题或内容..."
                    allow-clear
                  >
                    <template #prefix><SearchOutlined /></template>
                  </a-input>
                </div>

                <template #actions>
                  <a-space>
                    <a-button @click="showAdvancedFilter = !showAdvancedFilter">
                      <template #icon><DownOutlined v-if="!showAdvancedFilter" /><UpOutlined v-else /></template>
                      {{ showAdvancedFilter ? '收起筛选' : '高级筛选' }}
                    </a-button>
                    <a-button @click="resetFilter">
                      <template #icon><ReloadOutlined /></template>
                      重置
                    </a-button>
                  </a-space>
                </template>
              </filter-bar>

              <!-- 站点内的查看语言与译文四态筛选：中文为主，英文按 lang 派生 -->
              <content-locale-filter
                v-if="requestedTenantId !== null && siteOptions.length && (siteFilter || localeFilter)"
                :site-id="siteFilter ?? null"
                :locale="localeFilter || ''"
                :translation-state="translationStateFilter"
                :default-locale="currentSiteLocaleInfo.defaultLocale"
                :enabled-locales="currentSiteLocaleInfo.enabledLocales"
                :summary="localeSummary"
                @update:locale="onLocaleFilterChange"
                @update:translation-state="onTranslationStateChange"
              />

              <!-- 状态快速标签：统一纸面细框，颜色只落在图标字形上 -->
              <div v-if="requestedTenantId !== null" class="status-tags">
                <span class="status-tags-label">{{ serverMode ? '按当前页统计：' : `按已取的 ${articles.length} 篇统计：` }}</span>
                <a-space wrap size="small">
                  <a-tag
                    :class="{ 'status-tag-active': !filterForm.status }"
                    class="status-tag"
                    @click="setQuickStatus('')"
                  >
                    全部
                  </a-tag>
                  <a-tag
                    :class="{ 'status-tag-active': filterForm.status === 'draft' }"
                    class="status-tag status-tag--draft"
                    @click="setQuickStatus('draft')"
                  >
                    <EditOutlined /> 草稿
                    <span class="status-count">{{ statusCounts.draft }}</span>
                  </a-tag>
                  <a-tag
                    :class="{ 'status-tag-active': filterForm.status === 'pending_review' }"
                    class="status-tag status-tag--pending_review"
                    @click="setQuickStatus('pending_review')"
                  >
                    <ClockCircleOutlined /> 待审核
                    <span class="status-count">{{ statusCounts.pending_review }}</span>
                  </a-tag>
                  <a-tag
                    :class="{ 'status-tag-active': filterForm.status === 'published' }"
                    class="status-tag status-tag--published"
                    @click="setQuickStatus('published')"
                  >
                    <CheckCircleOutlined /> 已发布
                    <span class="status-count">{{ statusCounts.published }}</span>
                  </a-tag>
                  <a-tag
                    :class="{ 'status-tag-active': filterForm.status === 'offline' }"
                    class="status-tag status-tag--offline"
                    @click="setQuickStatus('offline')"
                  >
                    <CloudDownloadOutlined /> 已下架
                    <span class="status-count">{{ statusCounts.offline }}</span>
                  </a-tag>
                  <a-tag
                    :class="{ 'status-tag-active': filterForm.status === 'rejected' }"
                    class="status-tag status-tag--rejected"
                    @click="setQuickStatus('rejected')"
                  >
                    <CloseCircleOutlined /> 已驳回
                    <span class="status-count">{{ statusCounts.rejected }}</span>
                  </a-tag>
                </a-space>
              </div>

              <!-- 高级筛选面板 -->
              <div v-show="showAdvancedFilter" class="advanced-filter">
                <a-form layout="horizontal" :label-col="{ span: 4 }" :wrapper-col="{ span: 20 }">
                  <a-row :gutter="24">
                    <a-col v-if="canReadColumns" :xs="24" :md="12">
                      <a-form-item label="所属栏目">
                        <a-tree-select
                          v-model:value="filterForm.columnPageId"
                          :tree-data="categoryTreeData"
                          placeholder="选择栏目"
                          style="width: 100%"
                          :tree-default-expand-all="true"
                          allow-clear
                        />
                      </a-form-item>
                    </a-col>
                    <a-col :xs="24" :md="12">
                      <a-form-item label="文章状态">
                        <a-select
                          v-model:value="filterForm.status"
                          style="width: 100%"
                          allow-clear
                          placeholder="选择状态"
                        >
                          <a-select-option value="draft">草稿</a-select-option>
                          <a-select-option value="pending_review">待审核</a-select-option>
                          <a-select-option value="approved">审核通过</a-select-option>
                          <a-select-option value="scheduled">已排期</a-select-option>
                          <a-select-option value="published">已发布</a-select-option>
                          <a-select-option value="offline">已下架</a-select-option>
                          <a-select-option value="rejected">已驳回</a-select-option>
                        </a-select>
                      </a-form-item>
                    </a-col>
                    <a-col v-if="canReadUsers" :xs="24" :md="12">
                      <a-form-item label="作者">
                        <a-select
                          v-model:value="filterForm.authorId"
                          style="width: 100%"
                          allow-clear
                          placeholder="选择作者"
                        >
                          <a-select-option v-for="a in authors" :key="a.id" :value="a.id">{{ a.name }}</a-select-option>
                        </a-select>
                      </a-form-item>
                    </a-col>
                    <a-col :xs="24" :md="12">
                      <a-form-item label="时间范围">
                        <a-range-picker
                          v-model:value="filterForm.dateRange"
                          style="width: 100%"
                        />
                      </a-form-item>
                    </a-col>
                    <a-col :xs="24" :md="12">
                      <a-form-item label="标签">
                        <a-select
                          v-model:value="filterForm.tags"
                          mode="multiple"
                          style="width: 100%"
                          placeholder="选择标签"
                          allow-clear
                        >
                          <a-select-option v-for="tag in allTags" :key="tag" :value="tag">{{ tag }}</a-select-option>
                        </a-select>
                      </a-form-item>
                    </a-col>
                  </a-row>
                </a-form>
              </div>
            </div>

            <!--
              译文校样条（方案 A）：与内容工作台同一套印章口径，但这里统计的是「已取的 N 篇」——
              列表只取前 100 篇，校样条不许说成全量。没读到就只留一句说明，不摆空章。
            -->
            <div v-if="requestedTenantId !== null && serverMode" class="translate-strip" data-translate-strip>
              <span class="translate-strip__kicker">
                译文 · {{ langName(localeFilter || '') }}（{{ langCode(localeFilter || '') }}）· 共 {{ serverSummary.total }} 篇
              </span>
              <span class="translate-strip__count" data-server-summary>
                可用 {{ serverSummary.ok }}<i>·</i>过期 {{ serverSummary.stale }}<i>·</i>缺译 {{ serverSummary.missing }}<i>·</i>失败 {{ serverSummary.failed }}
              </span>
              <span v-if="localeMeta?.sourceLocale" class="translate-strip__source">
                <span class="locale-stamp locale-stamp--src" :title="`源语言：${langName(localeMeta.sourceLocale)}`">{{ langCode(localeMeta.sourceLocale) }}</span>
                源
              </span>
            </div>
            <div v-else-if="requestedTenantId !== null && articles.length" class="translate-strip" data-translate-strip>
              <span class="translate-strip__kicker">译文 · 按已取的 {{ articles.length }} 篇</span>
              <span v-if="sourceStamp" class="translate-strip__source">
                <span class="locale-stamp locale-stamp--src" :title="`源语言：${sourceStamp.label}`">{{ sourceStamp.code }}</span>
                源
              </span>
              <a-tooltip v-for="locale in localeProofs" :key="locale.code" :title="locale.tip">
                <span class="translate-strip__lang">
                  <span class="locale-stamp" :class="`locale-stamp--${locale.level}`">{{ locale.code }}</span>
                  <span class="translate-strip__count">
                    已译 {{ locale.ok }}<i>·</i>过期 {{ locale.stale }}<i>·</i>缺译 {{ locale.miss }}<template v-if="locale.failed"><i>·</i>失败 {{ locale.failed }}</template>
                  </span>
                </span>
              </a-tooltip>
              <span v-if="!localeProofs.length" class="translate-strip__note">
                {{ localeRead ? '这一批没有别的语言需要校对' : '这一批文章的译文状态还没读到' }}
              </span>
              <a
                v-if="localeProofs.length"
                class="translate-strip__toggle"
                :class="{ 'translate-strip__toggle--on': onlyTranslateGap }"
                data-stale-toggle
                @click="onlyTranslateGap = !onlyTranslateGap"
              >{{ onlyTranslateGap ? '看全部文章' : `只看译文过期 / 缺译（${translateGapCount}）` }}</a>
            </div>

            <!-- 视图切换区 -->
            <div class="view-toolbar">
              <div class="view-info">
                <span class="view-count">
                  共 <strong>{{ requestedTenantId === null ? '—' : (serverMode ? serverTotal : filteredArticles.length) }}</strong> 篇文章
                  <span v-if="fetchedNote" class="view-note">（{{ fetchedNote }}）</span>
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
              <a-row :gutter="[16, 16]">
                <a-col :xs="24" :sm="12" :md="8" :xl="6" v-for="article in filteredArticles" :key="article.id">
                  <a-card class="article-card" hoverable>
                    <div class="card-cover" @click="viewArticle(article)">
                      <img v-if="article.coverImage" :src="article.coverImage" :alt="article.title" />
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
                      <h4 class="card-title" @click="viewArticle(article)">{{ article.titleInLocale || article.title }}</h4>
                      <p class="card-summary">{{ article.summary || '暂无摘要' }}</p>
                      <div class="card-meta">
                        <span>
                          <UserOutlined /> {{ article.authorName || '未知' }}
                        </span>
                        <span>
                          <CalendarOutlined /> {{ formatDate(article.createdAt) }}
                        </span>
                      </div>
                      <div class="card-stats">
                        <span><EyeOutlined /> {{ article.viewCount || 0 }}</span>
                        <span><LikeOutlined /> {{ article.likes || 0 }}</span>
                        <span><MessageOutlined /> {{ article.comments || 0 }}</span>
                      </div>
                      <div class="card-tags">
                        <a-tag v-for="tag in article.tags?.slice(0, 3)" :key="tag" size="small">{{ tag }}</a-tag>
                      </div>
                    </div>
                    <div v-if="canManageArticles" class="card-actions">
                      <a-checkbox :checked="selectedRowKeys.includes(article.id)" @change="(e: any) => toggleSelect(article, e.target.checked)">
                        选择
                      </a-checkbox>
                      <a-space>
                        <a-button type="link" size="small" @click="editArticle(article)">
                          <EditOutlined /> 编辑
                        </a-button>
                        <a-button type="link" size="small" danger @click="deleteArticle(article)">
                          <DeleteOutlined /> 删除
                        </a-button>
                      </a-space>
                    </div>
                  </a-card>
                </a-col>
              </a-row>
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
        </a-col>

        <!-- 右侧快捷操作侧边栏 -->
        <a-col :xs="24" :xl="6">
          <div class="sidebar">
            <!-- 新建文章按钮 -->
            <a-button v-if="canManageArticles" type="primary" size="large" block class="create-btn" :disabled="requestedTenantId === null" @click="showArticleEditor = true">
              <template #icon><EditOutlined /></template>
              新建文章
            </a-button>

            <!-- 快捷入口 -->
            <a-card class="sidebar-card" :bordered="false">
              <template #title>
                <div class="sidebar-title">快捷入口</div>
              </template>
              <div class="quick-entries">
                <div class="quick-entry" @click="goToDrafts">
                  <div class="entry-icon draft">
                    <FileTextOutlined />
                  </div>
                  <div class="entry-info">
                    <div class="entry-name">草稿箱</div>
                    <div class="entry-count">{{ statText(stats.draftCount) }} 篇</div>
                  </div>
                  <RightOutlined class="entry-arrow" />
                </div>
                <div class="quick-entry" @click="goToReview">
                  <div class="entry-icon review">
                    <AuditOutlined />
                  </div>
                  <div class="entry-info">
                    <div class="entry-name">待审核</div>
                    <div class="entry-count">{{ statText(stats.pendingReview) }} 篇</div>
                  </div>
                  <RightOutlined class="entry-arrow" />
                </div>
              </div>
            </a-card>

            <!-- 最近编辑记录 -->
            <a-card class="sidebar-card" :bordered="false">
              <template #title>
                <div class="sidebar-title">最近编辑</div>
              </template>
              <div class="recent-list">
                <div v-for="item in recentEdits" :key="item.id" class="recent-item" @click="canManageArticles ? editArticle(item) : viewArticle(item)">
                  <div class="recent-thumb">
                    <img v-if="item.coverImage" :src="item.coverImage" />
                    <div v-else class="recent-thumb-default">
                      <FileTextOutlined />
                    </div>
                  </div>
                  <div class="recent-info">
                    <div class="recent-title">{{ item.title }}</div>
                    <div class="recent-time">{{ formatDate(item.updatedAt) }}</div>
                  </div>
                </div>
                <a-empty v-if="!recentEdits.length" description="暂无编辑记录" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
              </div>
            </a-card>
          </div>
        </a-col>
      </a-row>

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
import Empty from 'ant-design-vue/es/empty'
import AForm from 'ant-design-vue/es/form'
import { FormItem as AFormItem } from 'ant-design-vue/es/form'
import ATreeSelect from 'ant-design-vue/es/tree-select'
import ASelect from 'ant-design-vue/es/select'
import ASpace from 'ant-design-vue/es/space'
import AButton from 'ant-design-vue/es/button'
import { marked } from 'marked'
import {
  FileTextOutlined,
  CheckCircleOutlined,
  EyeOutlined,
  PlusCircleOutlined,
  CalendarOutlined,
  FireOutlined,
  ArrowUpOutlined,
  SearchOutlined,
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
  RightOutlined,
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
import FilterBar from '../../components/FilterBar.vue'
import ContentLocaleFilter from '../../components/ContentLocaleFilter.vue'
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
const searchType = ref('all')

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

const currentSiteLocaleInfo = computed(() => {
  const site = siteOptions.value.find(s => s.id === siteFilter.value)
  const enabled = site?.enabledLocales ?? []
  const defaultLocale = site?.defaultLocale || enabled[0] || ''
  return { defaultLocale, enabledLocales: enabled }
})

const serverSummary = computed(() => {
  const s = localeSummary.value || {}
  return {
    total: Number(s.total ?? 0),
    ok: Number(s.ok ?? 0),
    stale: Number(s.stale ?? 0),
    missing: Number(s.missing ?? 0),
    failed: Number(s.failed ?? 0),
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
    const res = await portalSitesApi.listOptions()
    const rows = Array.isArray(res) ? res : []
    siteOptions.value = rows
      .filter((s: any) => s?.id != null)
      .map((s: any) => {
        const enabledLocales = parseLocaleList(s.enabledLocales)
        return {
          id: Number(s.id),
          name: String(s.name || s.code || s.id),
          archived: s.status === 'archived' || s.isArchived === true,
          defaultLocale: String(s.defaultLocale || enabledLocales[0] || '').trim(),
          enabledLocales,
        }
      })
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
  if (filterForm.authorId) {
    list = list.filter(item => item.authorId === filterForm.authorId)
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
    const kw = filterForm.keyword.toLowerCase()
    list = list.filter(item => {
      if (searchType.value === 'title') {
        return item.title?.toLowerCase().includes(kw)
      } else if (searchType.value === 'content') {
        return item.content?.toLowerCase().includes(kw)
      } else {
        return item.title?.toLowerCase().includes(kw) || item.content?.toLowerCase().includes(kw)
      }
    })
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
  () => [filterForm.columnPageId, filterForm.status, filterForm.authorId, filterForm.tags, filterForm.keyword, filterForm.dateRange, searchType.value, onlyTranslateGap.value],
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
  searchType.value = 'all'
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
      authorId: detail.authorId,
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
    const payload = { ...articleForm, status: 'draft' }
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
    const payload = { ...articleForm, status: 'pending_review' }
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
      if (filterForm.authorId) listParams.authorId = filterForm.authorId
      if (filterForm.keyword) {
        listParams.keyword = filterForm.keyword
        listParams.searchType = searchType.value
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
    authors.value = authorList.map((u: any) => ({
      id: u.id,
      name: u.nickname || u.username || u.name,
    }))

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
  () => {
    siteFilter.value = undefined
    loadSiteOptions()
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

.stat-card {
  cursor: pointer;
  transition: all 0.3s;
  border-radius: 12px;
  overflow: hidden;

  :deep(.ant-card-body) {
    padding: 20px;
  }

  &:hover {
    transform: translateY(-4px);
    box-shadow: var(--admin-shadow-hover);
  }

  &.stat-card-blue {
    .stat-icon {
      background: var(--admin-primary-soft);
      color: var(--admin-primary);
    }
  }

  &.stat-card-purple {
    .stat-icon {
      background: var(--admin-ai-bg);
      color: var(--admin-ai-text);
    }
  }

  &.stat-card-green {
    .stat-icon {
      background: var(--admin-success-bg);
      color: var(--admin-success-text);
    }
  }

  &.stat-card-orange {
    .stat-icon {
      background: var(--admin-wait-bg);
      color: var(--admin-burn-text);
    }
  }
}

.stat-content {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
}

.stat-icon {
  width: 56px;
  height: 56px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  box-shadow: var(--admin-shadow-soft);
}

.stat-info {
  flex: 1;
}

.stat-value {
  font-size: var(--admin-font-size-display);
  font-weight: 700;
  color: var(--admin-text-primary);
  line-height: 1.2;
}

.stat-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-muted);
  margin-top: 4px;
}

.stat-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--admin-border-soft);
}

.stat-trend {
  font-size: var(--admin-font-size-caption);
  font-weight: 500;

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
  .article-card {
    height: 100%;
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    overflow: hidden;
    transition: all 0.3s;

    :deep(.ant-card-body) {
      padding: 0;
      display: flex;
      flex-direction: column;
      height: 100%;
    }

    &:hover {
      transform: translateY(-4px);
      box-shadow: var(--admin-shadow-hover);
    }
  }

  .card-cover {
    position: relative;
    height: 160px;
    overflow: hidden;
    cursor: pointer;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.3s;
    }

    &:hover img {
      transform: scale(1.05);
    }

    .default-cover {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--admin-border-soft);
      font-size: 48px;
      color: var(--admin-text-muted);
    }

    .card-status {
      position: absolute;
      top: 12px;
      right: 12px;
    }

    .card-badge {
      position: absolute;
      top: 12px;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: var(--admin-font-size-caption);
      font-weight: 500;
      color: var(--admin-surface);

      &.top {
        left: 12px;
        background: var(--admin-danger-text);
      }

      &.recommend {
        left: 60px;
        background: var(--admin-burn-text);
      }
    }
  }

  .card-content {
    flex: 1;
    padding: 16px;
    display: flex;
    flex-direction: column;

    .card-title {
      font-size: var(--admin-font-size-title);
      font-weight: 600;
      margin-bottom: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
      color: var(--admin-text-primary);

      &:hover {
        color: var(--admin-primary);
      }
    }

    .card-summary {
      font-size: var(--admin-font-size-dense);
      color: var(--admin-text-muted);
      margin-bottom: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      line-height: 1.5;
    }

    .card-meta {
      display: flex;
      justify-content: space-between;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
      margin-bottom: 8px;
    }

    .card-stats {
      display: flex;
      gap: 16px;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
      margin-bottom: 8px;
    }

    .card-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
  }

  .card-actions {
    padding: 12px 16px;
    border-top: 1px solid var(--admin-border-soft);
    display: flex;
    justify-content: space-between;
    align-items: center;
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

.sidebar {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.create-btn {
  height: 44px;
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  border-radius: 2px;
  background: var(--admin-primary);
  border: 1px solid var(--admin-primary);
  box-shadow: none;

  &:hover {
    background: var(--admin-primary-2);
    border-color: var(--admin-primary-2);
  }
}

.sidebar-card {
  border-radius: 12px;

  :deep(.ant-card-head) {
    border-bottom: 1px solid var(--admin-border-soft);
    min-height: 44px;
    padding: 0 14px;
  }

  :deep(.ant-card-head-title) {
    padding: 10px 0;
  }

  :deep(.ant-card-body) {
    padding: 12px 14px;
  }
}

.sidebar-title {
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.quick-entries {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.quick-entry {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    background: var(--admin-border-soft);
  }

  .entry-icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    flex-shrink: 0;

    &.draft {
      background: var(--admin-primary-soft);
      color: var(--admin-primary);
    }

    &.review {
      background: var(--admin-wait-bg);
      color: var(--admin-burn-text);
    }
  }

  .entry-info {
    flex: 1;
    min-width: 0;
  }

  .entry-name {
    font-size: var(--admin-font-size-body);
    font-weight: 500;
    color: var(--admin-text-primary);
    margin-bottom: 2px;
    white-space: nowrap;
  }

  .entry-count {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    white-space: nowrap;
    font-variant-numeric: var(--admin-font-nums);
  }

  .entry-arrow {
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);
    flex-shrink: 0;
  }
}

.recent-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.recent-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    background: var(--admin-border-soft);
  }
}

.recent-thumb {
  width: 44px;
  height: 34px;
  border-radius: 4px;
  overflow: hidden;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .recent-thumb-default {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--admin-border-soft);
    font-size: 16px;
    color: var(--admin-text-muted);
  }
}

.recent-info {
  flex: 1;
  min-width: 0;
}

.recent-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-bottom: 4px;
}

.recent-time {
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
  :deep(.page-title__text) {
    font-family: var(--admin-font-serif);
    font-size: var(--admin-font-size-display-lg);
    font-weight: 600;
    letter-spacing: 0.02em;
  }
}

/* 四张统计卡：去浮起、去圆角、去阴影，只留上下两条账本线与衬线数字 */
.stat-card {
  background: transparent;
  border: 0;
  border-top: 1px solid var(--admin-border-soft);
  border-bottom: 1px solid var(--admin-border-soft);
  border-radius: 0;
  box-shadow: none;

  &:hover {
    transform: none;
    background: var(--admin-fill-hover);
    box-shadow: none;
  }

  :deep(.ant-card-body) {
    padding: 14px 0;
  }

  // 四色图标块压成细框小方章：颜色只在字形上，底不再铺色
  &.stat-card-blue .stat-icon,
  &.stat-card-purple .stat-icon,
  &.stat-card-green .stat-icon,
  &.stat-card-orange .stat-icon {
    width: 40px;
    height: 40px;
    font-size: 20px;
    border-radius: 2px;
    border: 1px solid var(--admin-border-soft);
    background: transparent;
    box-shadow: none;
  }
}

.stat-content {
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
}

.stat-value {
  font-family: var(--admin-font-serif);
  font-size: var(--admin-font-size-display-lg);
  font-weight: 600;
  line-height: 1.15;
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

/* 卡片与缩略图视图同样不再浮起：hover 只把描边压到纸色上 */
.card-view .article-card,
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

  .stat-value {
    font-size: var(--admin-font-size-display);
  }

  .stat-card :deep(.ant-card-body) {
    padding: 12px 0;
  }

  .translate-strip__toggle {
    margin-left: 0;
  }
}
</style>
