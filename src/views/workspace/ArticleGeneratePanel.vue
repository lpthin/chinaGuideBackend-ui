<template>
  <div class="article-generate-page">
    <!-- 屏名只认路由那一份：嵌进「写稿工作台」时屏名由外壳负责，这一块页头整个收掉 -->
    <PageTitle v-if="!embedded" :embedded="embedded" description="智能驱动，一键生成高质量内容" />
    <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="requestedTenantId === null" class="scope-hint">{{ scopeNotice }}</p>
    <a-spin :spinning="loading">

      <!-- 统计卡片 -->
      <a-row :gutter="16" class="stat-row">
        <a-col :xs="12" :sm="6" v-for="item in statItems" :key="item.key">
          <div class="stat-card" :class="`stat-card--${item.color}`" @click="navigateTo(item.path)">
            <div class="stat-card__icon"><component :is="item.icon" /></div>
            <div class="stat-card__body">
              <div class="stat-card__value">{{ requestedTenantId === null ? '—' : item.value }}<span v-if="requestedTenantId !== null" class="stat-card__unit">{{ item.unit }}</span></div>
              <div class="stat-card__label">{{ item.label }}</div>
            </div>
          </div>
        </a-col>
      </a-row>

      <!-- 写稿工作台：左 300px 草稿与历史 / 中 1fr 写稿画布 / 右 280px 题目与设置（可收起） -->
      <div class="ag-workbench" :class="{ 'is-settings-collapsed': settingsCollapsed }">

        <!-- 左：草稿与历史（最近 7 天的生成任务，点有稿子的那一条直接去看稿） -->
        <aside class="ag-aside ag-aside--history">
          <UiCard class="history-card" padding="md">
            <template #header>
              <div class="panel-head">
                <h3 class="panel-title">草稿与历史</h3>
                <span class="panel-meta">最近 7 天 · {{ generationTasks.length }} 条</span>
              </div>
            </template>
            <p v-if="generationTasks.length === 0" class="aside-empty">还没有生成记录，在中间选好题目后点「开始生成」。</p>
            <ul v-else class="history-list">
              <li
                v-for="task in generationTasks"
                :key="task.taskId"
                class="history-item"
                :class="{ 'is-clickable': !!task.articleId }"
                @click="task.articleId && viewArticle(task)"
              >
                <div class="history-item__head">
                  <span class="history-item__title">{{ task.title || task.topic || '-' }}</span>
                  <a-tag :color="taskStatusMeta(task.status).color" :title="task.status">
                    {{ taskStatusMeta(task.status).label }}
                  </a-tag>
                </div>
                <div class="history-item__meta">
                  <span>{{ driverLabel(task.driver) }}</span>
                  <span>{{ formatDate(task.createdAt) }}</span>
                </div>
              </li>
            </ul>
          </UiCard>
        </aside>

        <!-- 中：写稿画布（生成方式 + 各驱动表单 + 底部生成进度与主操作） -->
        <main class="ag-canvas">
          <UiCard class="generate-card" padding="md">
            <template #header>
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">写稿画布</h3>
                  <p class="panel-sub">选一种生成方式，填好题目与要求，底部「开始生成」。</p>
                </div>
              </div>
            </template>

            <UiSegmented
              class="driver-switch"
              size="md"
              :model-value="activeTab"
              :options="driverOptions"
              aria-label="生成方式"
              @change="onDriverTabChange"
            />

            <!-- 热词驱动 -->
            <div v-if="activeTab === 'keyword'" class="driver-pane">
            <a-form layout="vertical">
              <a-row :gutter="16">
                <a-col :span="8">
                  <a-form-item label="精选关键词">
                    <a-select v-model:value="selectedKeyword" placeholder="请选择" show-search option-label-prop="label">
                      <a-select-option v-for="kw in keywordsList" :key="kw.id" :value="kw.name" :label="kw.name">
                        <span style="display:inline-flex;align-items:center;gap:6px;width:100%;justify-content:space-between">
                          <span>{{ kw.name }}</span>
                          <span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0">
                            <a-tag v-if="kw.category" color="blue">{{ kw.category }}</a-tag>
                            <a-tag v-if="(kw.articleCount || 0) > 0" color="green">已生成文章</a-tag>
                            <a-tag v-else-if="(kw.suggestionCount || 0) > 0" color="orange">已有内容建议</a-tag>
                            <a-tag v-else color="default">未生产</a-tag>
                          </span>
                        </span>
                      </a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="文章体裁">
                    <a-select v-model:value="selectedTemplate">
                      <a-select-option value="default">默认模板</a-select-option>
                      <a-select-option value="guide">指南型</a-select-option>
                      <a-select-option value="review">评测型</a-select-option>
                      <a-select-option value="news">新闻型</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="写作模板">
                    <a-select
                      v-model:value="selectedPromptTemplate"
                      allow-clear
                      placeholder="默认模板（跟随站点设置）"
                    >
                      <a-select-option v-for="tpl in promptTemplateOptions" :key="tpl.name" :value="tpl.name">
                        {{ tpl.name }}{{ tpl.scope === 'site' ? '（本站）' : tpl.scope === 'tenant' ? '（本客户）' : '' }}
                      </a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="5">
                  <a-form-item label="字数">
                    <a-slider v-model:value="articleLength" :min="500" :max="3000" :step="100" />
                  </a-form-item>
                </a-col>
                <a-col :span="5">
                  <a-form-item label="风格">
                    <a-select v-model:value="articleStyle">
                      <a-select-option value="professional">专业严谨</a-select-option>
                      <a-select-option value="friendly">亲和易懂</a-select-option>
                      <a-select-option value="creative">创意活泼</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
              </a-row>
              <a-row :gutter="16">
                <a-col :span="12">
                  <a-form-item label="语气">
                    <a-radio-group v-model:value="articleTone" button-style="solid">
                      <a-radio-button value="neutral">中性客观</a-radio-button>
                      <a-radio-button value="positive">积极正向</a-radio-button>
                      <a-radio-button value="critical">批判性</a-radio-button>
                    </a-radio-group>
                  </a-form-item>
                </a-col>
                <a-col :span="12" style="text-align: right">
                  <a-button @click="showTemplatePreview = true"><EyeOutlined /> 预览模板</a-button>
                </a-col>
              </a-row>
            </a-form>
            </div>

            <!-- 案例驱动 -->
            <div v-if="activeTab === 'case'" class="driver-pane">
            <a-form layout="vertical">
              <a-row :gutter="16">
                <a-col :span="12">
                  <a-form-item label="选择案例">
                    <a-select v-model:value="selectedCase" placeholder="请选择案例" show-search
                      :filter-option="(input: string, option: any) => option?.children?.[0]?.children?.toLowerCase().includes(input.toLowerCase())">
                      <a-select-option v-for="c in casesList" :key="c.id" :value="c.id">{{ c.title }}</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="案例模板">
                    <a-select v-model:value="selectedCaseTemplate">
                      <a-select-option value="success">成功案例</a-select-option>
                      <a-select-option value="story">故事型</a-select-option>
                      <a-select-option value="data">数据驱动</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
              </a-row>
              <a-form-item label="亮点提取">
                <a-checkbox-group v-model:value="highlightOptions">
                  <a-checkbox value="data">数据亮点</a-checkbox>
                  <a-checkbox value="method">方法论</a-checkbox>
                  <a-checkbox value="result">成果展示</a-checkbox>
                  <a-checkbox value="challenge">挑战与克服</a-checkbox>
                </a-checkbox-group>
              </a-form-item>
              <div v-if="selectedCaseData" style="margin-top: 8px">
                <a-button @click="showCasePreview = true"><EyeOutlined /> 预览案例</a-button>
              </div>
            </a-form>
            </div>

            <!-- 文档驱动 -->
            <div v-if="activeTab === 'document'" class="driver-pane">
            <a-form layout="vertical">
              <!-- 这一格以前挂的是没有 action/customRequest 的 upload-dragger：拖进去只停在本地列表，
                   既不进资料库，提交时 docContent 又只传文件名。改为直接从资料库选已解析的文档 -->
              <a-form-item label="知识库文档">
                <a-select
                  v-model:value="selectedDocumentId"
                  show-search
                  allow-clear
                  option-label-prop="label"
                  :filter-option="filterKbDocument"
                  :loading="kbDocumentsLoading"
                  placeholder="从资料库选择一份已解析的文档"
                  @change="handleDocumentSelect"
                >
                  <a-select-option
                    v-for="doc in kbDocuments"
                    :key="doc.id"
                    :value="doc.id"
                    :label="doc.fileName"
                    :disabled="doc.parseStatus !== ParseStatus.SUCCESS"
                  >
                    <span style="display:inline-flex;align-items:center;gap:6px;width:100%;justify-content:space-between">
                      <span>{{ doc.fileName }}</span>
                      <a-tag :color="doc.parseStatus === ParseStatus.SUCCESS ? 'green' : 'default'" style="margin-right:0">
                        {{ doc.parseStatus === ParseStatus.SUCCESS ? '已解析' : '未解析' }}
                      </a-tag>
                    </span>
                  </a-select-option>
                </a-select>
                <p v-if="!kbDocumentsLoading && kbDocuments.length === 0" class="scope-hint" style="margin-top:8px">
                  资料库里还没有文档，<a @click="goToKnowledge">去资料库上传并解析</a>后再回来选。
                </p>
              </a-form-item>
              <a-form-item v-if="selectedDocument" label="正文预览">
                <a-spin :spinning="documentContentLoading">
                  <a-textarea :value="documentPreviewExcerpt" :rows="4" readonly
                    placeholder="解析后这里会显示文档正文" />
                  <span style="color: var(--ui-label-3); font-size: 12px">
                    {{ documentPreviewContent.length }} 字符
                    <template v-if="documentPreviewContent.length > DOC_CONTENT_LIMIT">，生成时取前 {{ DOC_CONTENT_LIMIT }} 字符</template>
                  </span>
                </a-spin>
              </a-form-item>
              <a-row :gutter="16">
                <a-col :span="6">
                  <a-form-item label="模板">
                    <a-select v-model:value="selectedDocumentTemplate">
                      <a-select-option value="default">默认</a-select-option>
                      <a-select-option value="guide">指南型</a-select-option>
                      <a-select-option value="review">评测型</a-select-option>
                      <a-select-option value="news">新闻型</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="字数">
                    <a-slider v-model:value="documentArticleLength" :min="500" :max="3000" :step="100" />
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="风格">
                    <a-select v-model:value="documentArticleStyle">
                      <a-select-option value="professional">专业严谨</a-select-option>
                      <a-select-option value="friendly">亲和易懂</a-select-option>
                      <a-select-option value="creative">创意活泼</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="语气">
                    <a-radio-group v-model:value="documentArticleTone" button-style="solid">
                      <a-radio-button value="neutral">中性</a-radio-button>
                      <a-radio-button value="positive">积极</a-radio-button>
                      <a-radio-button value="critical">批判</a-radio-button>
                    </a-radio-group>
                  </a-form-item>
                </a-col>
              </a-row>
            </a-form>
            </div>

            <!-- 自定义主题 -->
            <div v-if="activeTab === 'custom'" class="driver-pane">
            <a-form layout="vertical">
              <a-row :gutter="16">
                <a-col :span="12">
                  <a-form-item label="文章主题">
                    <a-textarea v-model:value="customTopic" :rows="3"
                      placeholder="输入文章主题，例如：数字化转型对中小企业的影响..." />
                  </a-form-item>
                </a-col>
                <a-col :span="12">
                  <a-form-item label="关键词">
                    <a-select v-model:value="customKeywords" mode="tags" placeholder="输入关键词后回车" />
                  </a-form-item>
                  <a-form-item label="目标受众">
                    <a-select v-model:value="targetAudience">
                      <a-select-option value="general">普通读者</a-select-option>
                      <a-select-option value="professional">专业人士</a-select-option>
                      <a-select-option value="business">企业决策者</a-select-option>
                      <a-select-option value="student">学生群体</a-select-option>
                      <a-select-option value="technical">技术人员</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
              </a-row>
              <a-row :gutter="16">
                <a-col :span="6">
                  <a-form-item label="模板">
                    <a-select v-model:value="selectedCustomTemplate">
                      <a-select-option value="default">默认</a-select-option>
                      <a-select-option value="guide">指南型</a-select-option>
                      <a-select-option value="review">评测型</a-select-option>
                      <a-select-option value="news">新闻型</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="字数">
                    <a-slider v-model:value="customArticleLength" :min="500" :max="3000" :step="100" />
                  </a-form-item>
                </a-col>
                <a-col :span="6">
                  <a-form-item label="风格">
                    <a-select v-model:value="customArticleStyle">
                      <a-select-option value="professional">专业严谨</a-select-option>
                      <a-select-option value="friendly">亲和易懂</a-select-option>
                      <a-select-option value="creative">创意活泼</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="6" style="display: flex; align-items: flex-end; justify-content: flex-end">
                  <a-button @click="showCustomPreview = true"><EyeOutlined /> 预览</a-button>
                </a-col>
              </a-row>
            </a-form>
            </div>

            <!-- 聚类建议驱动 -->
            <div v-if="activeTab === 'cluster'" class="driver-pane">

            <!-- 聚类选择器 -->
            <a-form layout="vertical">
              <a-row :gutter="16">
                <a-col :span="16">
                  <a-form-item label="选择聚类">
                    <a-select
                      v-model:value="selectedClusterId"
                      placeholder="请选择聚类"
                      show-search
                      :filter-option="(input: string, option: any) => option?.children?.[0]?.children?.toLowerCase().includes(input.toLowerCase())"
                      @change="onClusterSelect"
                    >
                      <a-select-option v-for="c in clusterList" :key="c.id" :value="c.id">
                        {{ c.name }} · 优先级{{ c.priority ?? '-' }}
                      </a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="8" style="text-align: right; padding-top: 32px">
                  <a-button @click="loadClusterList">刷新聚类</a-button>
                  <a-button type="link" @click="router.push({ name: 'workspace-content-studio', query: { tab: 'topics', view: 'clusters' } })">去聚类选题</a-button>
                </a-col>
              </a-row>
            </a-form>

            <div v-if="clusterInfo" class="cluster-info-bar">
              <div class="cluster-info-bar__name">{{ clusterInfo.name }}</div>
              <div class="cluster-info-bar__meta">
                <a-tag v-if="clusterInfo.category" color="blue">{{ clusterInfo.category }}</a-tag>
                <a-tag v-if="clusterInfo.searchIntent" color="green">{{ clusterInfo.searchIntent }}</a-tag>
                <span v-if="clusterInfo.articleDirection" class="cluster-info-bar__dir">{{ clusterInfo.articleDirection }}</span>
              </div>
            </div>

            <div v-if="clusterInfo && clusterSuggestions.length === 0" class="empty-cluster-suggestions">
              <a-empty description="该聚类暂无内容建议">
                <a-button :disabled="requestedTenantId === null" @click="generateSuggestionsForCluster">重新生成建议</a-button>
              </a-empty>
            </div>

            <a-row v-if="clusterSuggestions.length > 0" :gutter="[12, 12]">
              <a-col :xs="24" :sm="12" :lg="8" v-for="(sug, idx) in clusterSuggestions" :key="sug.id">
                <div
                  class="suggestion-pick-card"
                  :class="{ 'suggestion-pick-card--active': selectedSuggestionId === sug.id }"
                  @click="selectedSuggestionId = sug.id"
                >
                  <div class="suggestion-pick-card__head">
                    <span class="suggestion-pick-card__index">{{ idx + 1 }}</span>
                    <span class="suggestion-pick-card__title">{{ sug.title }}</span>
                    <CheckOutlined v-if="selectedSuggestionId === sug.id" class="suggestion-pick-card__check" />
                  </div>
                  <div class="suggestion-pick-card__prompt">{{ sug.contentPrompt || sug.reason || '—' }}</div>
                  <div class="suggestion-pick-card__footer">
                    <span v-if="sug.score" class="suggestion-pick-card__score">分数 {{ sug.score }}</span>
                    <span v-if="sug.status" class="suggestion-pick-card__status">{{ sug.status }}</span>
                  </div>
                </div>
              </a-col>
            </a-row>

            <a-row v-if="clusterSuggestions.length > 0" :gutter="16" style="margin-top: 16px">
              <a-col :span="6">
                <a-form-item label="文章体裁">
                  <a-select v-model:value="selectedTemplate">
                    <a-select-option value="default">默认模板</a-select-option>
                    <a-select-option value="guide">指南型</a-select-option>
                    <a-select-option value="review">评测型</a-select-option>
                    <a-select-option value="news">新闻型</a-select-option>
                  </a-select>
                </a-form-item>
              </a-col>
              <a-col :span="5">
                <a-form-item label="字数">
                  <a-slider v-model:value="articleLength" :min="500" :max="3000" :step="100" />
                </a-form-item>
              </a-col>
              <a-col :span="5">
                <a-form-item label="风格">
                  <a-select v-model:value="articleStyle">
                    <a-select-option value="professional">专业严谨</a-select-option>
                    <a-select-option value="friendly">亲和易懂</a-select-option>
                    <a-select-option value="creative">创意活泼</a-select-option>
                  </a-select>
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item label="语气">
                  <a-radio-group v-model:value="articleTone" button-style="solid">
                    <a-radio-button value="neutral">中性客观</a-radio-button>
                    <a-radio-button value="positive">积极正向</a-radio-button>
                    <a-radio-button value="critical">批判性</a-radio-button>
                  </a-radio-group>
                </a-form-item>
              </a-col>
            </a-row>
            <a-row v-if="clusterSuggestions.length > 0" :gutter="16" style="margin-top: 8px">
              <a-col :span="8">
                <a-form-item label="写作模板">
                  <a-select
                    v-model:value="selectedPromptTemplate"
                    allow-clear
                    placeholder="默认模板（跟随站点设置）"
                  >
                    <a-select-option v-for="tpl in promptTemplateOptions" :key="tpl.name" :value="tpl.name">
                      {{ tpl.name }}{{ tpl.scope === 'site' ? '（本站）' : tpl.scope === 'tenant' ? '（本客户）' : '' }}
                    </a-select-option>
                  </a-select>
                </a-form-item>
              </a-col>
            </a-row>
            </div>

            <template #footer>
              <div class="canvas-foot">
                <div class="canvas-foot__status">
                  <!-- 生成进度：到终态整块撤下 -->
                  <div v-if="generating" class="generating-progress">
                    <div class="progress-info">
                      <span class="progress-info__text">{{ progressText }}</span>
                      <span class="progress-info__pct">{{ Math.floor(generateProgress) }}%</span>
                      <a-button type="text" danger size="small" @click="cancelGeneration" :loading="isCanceling" :disabled="isCanceling">取消</a-button>
                    </div>
                    <a-progress :percent="Math.floor(generateProgress)" status="active" :show-info="false" />
                  </div>
                  <p v-else class="canvas-foot__hint">生成会消耗额度；提交后进度与任务会出现在下方记录里。</p>
                </div>
                <a-button type="primary" size="large" :loading="generating" :disabled="generating || requestedTenantId === null" @click="generateArticle">
                  <template #icon><RocketOutlined /></template>
                  {{ generating ? '生成中...' : '开始生成' }}
                </a-button>
              </div>
            </template>
          </UiCard>
        </main>

        <!-- 右：当前题目与模型设置（可收起） -->
        <aside class="ag-aside ag-aside--settings">
          <UiCard class="settings-card" padding="md">
            <template #header>
              <div class="panel-head">
                <h3 v-show="!settingsCollapsed" class="panel-title">题目与设置</h3>
                <button
                  type="button"
                  class="collapse-btn"
                  :aria-label="settingsCollapsed ? '展开题目与设置' : '收起题目与设置'"
                  :title="settingsCollapsed ? '展开题目与设置' : '收起题目与设置'"
                  :aria-expanded="!settingsCollapsed"
                  @click="settingsCollapsed = !settingsCollapsed"
                >
                  <RightOutlined v-if="settingsCollapsed" />
                  <LeftOutlined v-else />
                </button>
              </div>
            </template>
            <div v-show="!settingsCollapsed" class="settings-body">
              <div class="setting-group">
                <span class="setting-label">当前题目</span>
                <p class="setting-topic">{{ currentTopicText }}</p>
              </div>
              <div class="setting-group">
                <!-- 页面即栏目（2026-11-16）：出稿前先选挂到哪个栏目页，不选则由后端按缺口兜底并留痕 -->
                <label class="action-label setting-label" for="ag-target-column">目标栏目</label>
                <a-select
                  id="ag-target-column"
                  v-model:value="targetColumnPageId"
                  style="width: 100%"
                  placeholder="目标栏目（可留空，按缺口兜底）"
                  allow-clear
                  show-search
                  option-filter-prop="label"
                >
                  <a-select-option v-for="page in columnPages" :key="page.id" :value="page.id" :label="columnPageLabel(page)">
                    {{ columnPageLabel(page) }}
                  </a-select-option>
                </a-select>
                <p class="setting-note">不选则由后端按栏目缺口兜底。</p>
              </div>
              <div class="setting-group">
                <span class="setting-label">知识引用</span>
                <a-switch v-model:checked="useKnowledge" checked-children="知识库引用" un-checked-children="知识库引用" />
              </div>
              <div class="setting-actions">
                <a-button :disabled="requestedTenantId === null" @click="loadTokenStats">Token 统计</a-button>
                <a-button @click="openAnalysisDrawer">质量分析</a-button>
              </div>
            </div>
          </UiCard>
        </aside>
      </div>

      <!-- 生成任务：本会话提交的那几趟 + 最近 7 天的回填 -->
      <UiCard class="list-card" padding="md">
        <template #header>
          <div class="panel-head">
            <h3 class="panel-title">最近生成任务</h3>
            <span class="panel-meta">本页只负责生成，审核与发布在各自入口处理</span>
          </div>
        </template>
        <div class="toolbar">
          <a-space wrap size="middle" class="toolbar-fill">
            <span class="list-hint">
              <template v-if="requestedTenantId === null">{{ notSentLine }}</template>
              <template v-else>
                本页只负责生成：最近 7 天的任务共 {{ generationTasks.length }} 个（本页最多念 {{ RECENT_TASK_LIMIT }} 个），
                已生成 {{ generatedArticleCount }} 篇。
                审核请在「审核管理」处理，发布与删除请在「发布中心」或「文章列表」处理。
              </template>
            </span>
            <a-space>
              <span v-if="selectedRowKeys.length > 0" class="selected-count">已选 {{ selectedRowKeys.length }} 项</span>
              <a-button v-if="selectedRowKeys.length > 0" size="small" @click="batchSubmitReview">
                <template #icon><SendOutlined /></template>
                批量送审
              </a-button>
              <a-button size="small" @click="router.push({ name: 'workspace-articles' })">
                <template #icon><FileTextOutlined /></template>
                前往文章列表
              </a-button>
            </a-space>
          </a-space>
        </div>
        <DataTable :scroll="{ x: 'max-content' }" :data-source="generationTasks" :columns="taskColumns"
          row-key="taskId" :pagination="false" size="middle" :row-selection="taskRowSelection" :loading="loading"
          :error="generationTasks.length ? null : tasksError" :retry="loadRecentTasks">
          <template #emptyText>
            <EmptyListHint :not-sent="requestedTenantId === null ? notSentLine : ''" />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'driver'">
              <a-tag>{{ driverLabel(record.driver) }}</a-tag>
            </template>
            <template v-else-if="column.key === 'title'">
              <span>{{ record.title || record.topic || '-' }}</span>
            </template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="taskStatusMeta(record.status).color" :title="record.status">
                {{ taskStatusMeta(record.status).label }}
              </a-tag>
              <!-- GEN-09：封面没落成时任务终态不是「可发布」而是「需补图」，必须在行上标黄 -->
              <a-tag v-if="record.publishReadiness === 'NEEDS_COVER' || record.coverMissing"
                color="warning" style="margin-left: 4px">待补封面</a-tag>
              <div v-if="record.errorMessage" class="task-error">{{ record.errorMessage }}</div>
              <!-- 判拒那一档：闸判的是哪一类要点名（库里有这一格，改造前状态口不念） -->
              <div v-if="record.safetyCategories && record.safetyCategories.length" class="task-note">
                安全闸判的类别：{{ record.safetyCategories.join('、') }}
              </div>
              <!-- 降级放行：稿子已存为草稿，缺口要点名到行，不能只写在后端日志里 -->
              <div v-for="(note, noteIndex) in record.qualityNotes || []" :key="noteIndex" class="task-note">
                {{ note }}
              </div>
              <!-- 这一发引用了哪几份资料：判拒那一篇同样要念得出，编辑才知道该改稿还是该改资料 -->
              <div v-if="record.knowledgeReferences && record.knowledgeReferences.length" class="task-note">
                用了 {{ record.knowledgeReferences.length }} 份资料：
                {{ record.knowledgeReferences.map((r: ArticleKnowledgeSource) => `第${r.quoteIndex}份《${r.documentTitle || `资料#${r.documentId}`}》`).join('、') }}
              </div>
            </template>
            <template v-else-if="column.key === 'progress'">
              <a-progress :percent="Math.floor(record.progress || 0)" size="small" :show-info="false"
                style="width: 100px" />
            </template>
            <template v-else-if="column.key === 'stage'">
              <span>{{ record.stage || '-' }}</span>
            </template>
            <template v-else-if="column.key === 'articleStatus'">
              <a-tag v-if="record.articleStatus" :color="articleStatusMeta(record.articleStatus).color">
                {{ articleStatusMeta(record.articleStatus).label }}
              </a-tag>
              <span v-else>-</span>
            </template>
            <template v-else-if="column.key === 'wordCount'">
              <span>{{ record.wordCount ?? '-' }}</span>
            </template>
            <template v-else-if="column.key === 'createdAt'">
              <span>{{ formatDate(record.createdAt) }}</span>
            </template>
            <template v-else-if="column.key === 'action'">
              <a-button type="link" size="small" :disabled="!record.articleId" @click="viewArticle(record)">
                查看文章
              </a-button>
              <a-button type="link" size="small" :disabled="!canSubmitReview(record)" @click="submitForReview(record)">
                送审
              </a-button>
            </template>
          </template>
        </DataTable>
      </UiCard>

      <!-- 质量分析抽屉 -->
      <a-drawer title="生成记录与质量分析" v-model:open="showAnalysisDrawer" width="90%"
        @after-open="handleDrawerOpen">
        <a-row :gutter="16">
          <a-col :xs="24" :lg="10">
            <div class="chart-card">
              <h3>生成成功率趋势</h3>
              <div ref="trendChartRef" class="chart-container"></div>
            </div>
          </a-col>
          <a-col :xs="24" :lg="7">
            <div class="chart-card">
              <h3>模板使用统计</h3>
              <div ref="templateChartRef" class="chart-container"></div>
            </div>
          </a-col>
          <a-col :xs="24" :lg="7">
            <div class="chart-card">
              <h3>质量分布分析</h3>
              <div ref="qualityChartRef" class="chart-container"></div>
            </div>
          </a-col>
        </a-row>
      </a-drawer>

      <!-- 模板预览弹窗 -->
      <a-modal v-model:open="showTemplatePreview" title="模板预览" width="600px" :footer="null">
        <div class="preview-content">
          <p class="preview-title">【标题】{{ selectedKeyword || '关键词' }}的完整指南</p>
          <p class="preview-paragraph">【引言】介绍{{ selectedKeyword || '关键词' }}的背景和重要性...</p>
          <p class="preview-paragraph">【正文一】详细阐述{{ selectedKeyword || '关键词' }}的核心概念...</p>
          <p class="preview-paragraph">【正文二】深入分析{{ selectedKeyword || '关键词' }}的应用场景...</p>
          <p class="preview-paragraph">【结论】总结核心要点，展望未来...</p>
        </div>
      </a-modal>

      <!-- 案例预览弹窗 -->
      <a-modal v-model:open="showCasePreview" title="案例预览" width="600px" :footer="null">
        <div v-if="selectedCaseData">
          <h3>{{ selectedCaseData.title }}</h3>
          <div class="case-highlights">
            <div class="highlights-title">核心亮点</div>
            <div v-for="(p, i) in selectedCaseData.highlights" :key="i" class="highlight-item">
              <StarOutlined class="highlight-icon" /> {{ p }}
            </div>
          </div>
        </div>
      </a-modal>

      <!-- 文档预览弹窗 -->
      <a-modal v-model:open="showDocumentPreview" title="文档生成模板预览" width="600px" :footer="null">
        <div class="preview-content">
          <p class="preview-title">【标题】基于文档内容的深度分析</p>
          <p class="preview-paragraph">【引言】根据上传文档的核心内容，提炼关键信息...</p>
          <p class="preview-paragraph">【正文一】深入分析文档中的核心观点...</p>
          <p class="preview-paragraph">【正文二】结合文档数据和案例，展开论证...</p>
          <p class="preview-paragraph">【结论】总结文档要点，提出见解...</p>
        </div>
      </a-modal>

      <!-- 自定义预览弹窗 -->
      <a-modal v-model:open="showCustomPreview" title="自定义主题预览" width="600px" :footer="null">
        <div class="preview-content">
          <p class="preview-title">【标题】{{ customTopic || '自定义主题' }}</p>
          <p class="preview-paragraph">【关键词】{{ customKeywords.length > 0 ? customKeywords.join('、') : '暂无' }}</p>
          <p class="preview-paragraph">【目标受众】{{ getAudienceName(targetAudience) }}</p>
          <p class="preview-paragraph">【预期字数】{{ customArticleLength }} 字</p>
        </div>
      </a-modal>

      <!-- Token 统计弹窗 -->
      <a-modal v-model:open="showTokenStats" title="Token 消耗统计" width="720px" :footer="null">
        <div v-if="tokenStats" class="token-stats-content">
          <a-row :gutter="[16, 16]" style="margin-bottom: 16px">
            <a-col :span="6"><a-card size="small"><a-statistic title="总任务" :value="tokenStats.totalTasks" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="成功" :value="tokenStats.completedTasks" :value-style="{ color: 'var(--ui-green-text)' }" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="失败" :value="tokenStats.failedTasks" :value-style="{ color: 'var(--ui-danger-text)' }" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="总Token" :value="tokenStats.totalTokens" :value-style="{ color: 'var(--ui-accent-text)' }" /></a-card></a-col>
          </a-row>
          <a-row :gutter="[16, 16]" style="margin-bottom: 16px">
            <a-col :span="12"><a-card size="small"><a-statistic title="输入Token" :value="tokenStats.totalPromptTokens" /></a-card></a-col>
            <a-col :span="12"><a-card size="small"><a-statistic title="输出Token" :value="tokenStats.totalCompletionTokens" /></a-card></a-col>
          </a-row>
          <a-table :scroll="{ x: 'max-content' }" v-if="tokenStats.modelStats?.length > 0" :columns="tokenStatColumns"
            :data-source="tokenStats.modelStats" row-key="modelName" size="small" :pagination="false" />
          <a-empty v-else description="暂无数据" />
        </div>
        <a-spin v-else />
      </a-modal>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, reactive, nextTick, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  FileTextOutlined, EditOutlined, SendOutlined, ClockCircleOutlined,
  RocketOutlined, StarOutlined, EyeOutlined, CheckOutlined,
  LeftOutlined, RightOutlined,
} from '@ant-design/icons-vue'
import { useRouter, useRoute } from 'vue-router'
import { articleApi, dashboardApi, keywordApi, clusterApi } from '../../api'
import { knowledgeDocumentApi } from '../../api/knowledge'
import { ParseStatus, type KnowledgeDocument } from '../../types/knowledge'
import { portalPagesApi } from '../../api/portalPages'
import { customerCaseApi } from '../../api/operation'
import { formatDate } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { articleStatusMeta, ARTICLE_STATUS } from '../../utils/contentStatus'
import type { ArticleStatus } from '../../utils/contentStatus'
import type { ArticleKnowledgeSource } from '../../types/article'
import { columnGapApi, type GenerationTaskView } from '../../api/workspace'
import type { KeywordCluster, KeywordContentSuggestion } from '../../types/workspace'
import { logError } from '../../utils/errorLog'
import type { AuthEventSource } from '../../utils/authEventSource'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import { UiCard, UiSegmented } from '../../components/ui'
import { createSubmitGuard } from '../../utils/submitGuard'
import { ROBOT_SIGNAL_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌进「写稿工作台 → 写文章」时由外壳负责屏名，模板管理按钮仍留在本屏页头右侧（2026-11-25）
defineProps<{ embedded?: boolean }>()

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
// 生成跑完的一句话回执（R-8）：失败与质检缺口仍走页面里的错误块与提示，机器人只说结果与去处
const robot = useRobotNotices()

/**
 * 超管要选定一家客户才发请求；原来这里「没选就当 undefined」，请求头不带客户号，
 * 后端按 1 号家回——读的是 1 号家的词与任务，生成的文章也落进 1 号家、烧的是 1 号家的额度。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的词与任务。请在右上角选一家客户。'
      : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
  }
  return `这一屏只摆编号 ${id} 的客户的词与生成任务；在这里生成的文章与消耗的额度都算这一家。`
})

const notSentLine = ref('')
const tasksError = ref<string | null>(null)

/** 接口参数是 number | undefined，而 selectedTenantId 是 number | null，统一在此收敛 */
const tenantId = computed<number | undefined>(() => requestedTenantId.value ?? undefined)

const loading = ref(false)
const generating = ref(false)
/** 生成会真花钱（SPEC-UI-9 H2）：同一拍连点只发一次，第二拍由守卫直接拒 */
const generateGuard = createSubmitGuard()
const activeTab = ref('keyword')
/** 右侧「题目与设置」栏可收起：收起来把宽度让给写稿画布 */
const settingsCollapsed = ref(false)
const driverOptions = [
  { label: '热词驱动', value: 'keyword' },
  { label: '案例驱动', value: 'case' },
  { label: '文档驱动', value: 'document' },
  { label: '自定义主题', value: 'custom' },
  { label: '聚类建议', value: 'cluster' },
]
function onDriverTabChange(value: string | number) {
  activeTab.value = String(value)
}

// 聚类驱动模式
const clusterMode = ref(false)
const clusterInfo = ref<any>(null)
const clusterSuggestions = ref<KeywordContentSuggestion[]>([])
const selectedSuggestionId = ref<number | null>(null)
const clusterList = ref<KeywordCluster[]>([])
const selectedClusterId = ref<number | null>(null)
const showTemplatePreview = ref(false)
const showCasePreview = ref(false)
const showDocumentPreview = ref(false)
const showCustomPreview = ref(false)
const useKnowledge = ref(true)
/** 目标栏目页（页面即栏目）：选了就挂这一页，留空由后端按栏目缺口兜底 */
const targetColumnPageId = ref<number | null>(null)
const columnPages = ref<{ id: number; title: string; slug?: string; publishedCount?: number }[]>([])

/** 下拉文案带「已有 N 篇」：N 来自 /workspace/column-gaps，没取到就只念栏目名（不编 0） */
function columnPageLabel(page: { title: string; publishedCount?: number }) {
  return typeof page.publishedCount === 'number' ? `${page.title}（已有 ${page.publishedCount} 篇）` : page.title
}
const generateProgress = ref(0)
const progressText = ref('准备生成...')
const currentTaskId = ref<number | null>(null)
let pollTimer: any = null
let sseSource: AuthEventSource | null = null
/** GEN-14：轮询/SSE 共用一条上限，超时后停止自动刷新并提示去任务中心，不让界面无限转圈 */
const POLL_MAX_DURATION_MS = 10 * 60 * 1000
const POLL_TIMEOUT_TEXT = '任务可能卡住了：已停止自动刷新，请到任务中心查看'
let pollStartedAt = 0
const isCanceling = ref(false)
const selectedRowKeys = ref<number[]>([])
const highlightOptions = ref<string[]>(['data', 'result'])
const showAnalysisDrawer = ref(false)

// Token 统计
const showTokenStats = ref(false)
const tokenStats = ref<any>(null)
const tokenStatColumns = [
  { title: '模型名称', dataIndex: 'modelName', key: 'modelName' },
  { title: '任务数', dataIndex: 'taskCount', key: 'taskCount', width: 80 },
  { title: '输入Token', dataIndex: 'promptTokens', key: 'promptTokens' },
  { title: '输出Token', dataIndex: 'completionTokens', key: 'completionTokens' },
  { title: '总Token', dataIndex: 'totalTokens', key: 'totalTokens' },
]

// 生成任务表：会话内提交的那几趟 + 进页面从后端回填的最近 7 天（M-P16 #249）
type GenerationTask = {
  taskId: number
  driver: string
  topic: string
  status: string
  progress: number
  stage: string
  createdAt: string
  articleId?: number
  title?: string
  wordCount?: number
  errorMessage?: string
  /** 质检降级放行时后端点名的缺口（QualityCheckStep → resultJson.qualityNotes） */
  qualityNotes?: string[]
  /** 内容安全闸判的那几类（resultJson.safetyCategories），判拒那一档现在从状态口就念得到 */
  safetyCategories?: string[]
  /** 这一发引用了哪几份资料（resultJson.knowledgeReferences，位次与留痕表同一个算法） */
  knowledgeReferences?: ArticleKnowledgeSource[]
  /** GEN-09：封面没落成时后端把终态标成「需补图」，与「可发布」区分开 */
  coverMissing?: boolean
  publishReadiness?: string
  coverMissingReason?: string
  articleStatus?: ArticleStatus
}

/**
 * 生成任务状态来自 getGenerationStatus / SSE，取值是大写字符串，不属于文章状态词表。
 * 这份名单要对齐 ArticleGenerationService 里 updateTaskStatus 实际写过的每一个码——
 * 少认一个，界面就把英文码原样念出来，并且那一趟永远停在「生成中 + 取消」。
 */
const TASK_STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING: { label: '排队中', color: 'default' },
  PROCESSING: { label: '生成中', color: 'processing' },
  RETRYING: { label: '重试中', color: 'warning' },
  COMPLETED: { label: '已完成', color: 'success' },
  FAILED: { label: '失败', color: 'error' },
  CANCELLED: { label: '已取消', color: 'default' },
  TIMEOUT: { label: '超时', color: 'error' },
  CONTENT_REJECTED: { label: '内容审核不通过', color: 'warning' },
}

function taskStatusMeta(status?: string) {
  if (!status) return { label: '-', color: 'default' }
  // 认不出来的码不许把英文原样念给人看（现场：任务状态格 = CONTENT_REJECTED，同行「当前阶段」是中文）；
  // 但也不能编一个中文词盖过去，所以退成「未识别状态」，原文挂在 title 上
  return TASK_STATUS_META[status.toUpperCase()] ?? { label: '未识别状态', color: 'default' }
}

const DRIVER_LABELS: Record<string, string> = {
  keyword: '热词驱动',
  cluster: '聚类建议',
  case: '案例驱动',
  document: '文档驱动',
  custom: '自定义主题',
}

function driverLabel(driver?: string) {
  return (driver && DRIVER_LABELS[driver]) || '-'
}

const generationTasks = ref<GenerationTask[]>([])

const generatedArticleCount = computed(
  () => generationTasks.value.filter(t => !!t.articleId).length,
)

const taskColumns = [
  { title: '任务', dataIndex: 'taskId', key: 'taskId', width: 70 },
  { title: '生成入口', dataIndex: 'driver', key: 'driver', width: 100 },
  { title: '标题 / 主题', dataIndex: 'title', key: 'title', ellipsis: true },
  { title: '任务状态', dataIndex: 'status', key: 'status', width: 110 },
  { title: '进度', dataIndex: 'progress', key: 'progress', width: 130 },
  { title: '当前阶段', dataIndex: 'stage', key: 'stage', width: 140 },
  { title: '文章状态', dataIndex: 'articleStatus', key: 'articleStatus', width: 100 },
  { title: '字数', dataIndex: 'wordCount', key: 'wordCount', width: 80 },
  { title: '提交时间', dataIndex: 'createdAt', key: 'createdAt', width: 120 },
  { title: '操作', key: 'action', width: 160, fixed: 'right' as const },
]

const taskRowSelection = computed(() => ({
  selectedRowKeys: selectedRowKeys.value,
  onChange: (keys: Array<string | number>) => {
    selectedRowKeys.value = keys.filter((k): k is number => typeof k === 'number')
  },
  // 只有已生成、且仍是草稿（未送审）的任务可勾选，避免重复送审
  getCheckboxProps: (record: GenerationTask) => ({ disabled: !canSubmitReview(record) }),
}))

// 图表
const trendChartRef = ref<HTMLElement>()
const templateChartRef = ref<HTMLElement>()
const qualityChartRef = ref<HTMLElement>()
let trendChart: ECharts | null = null
let templateChart: ECharts | null = null
let qualityChart: ECharts | null = null

const stats = reactive({
  totalArticles: 0,
  draftCount: 0,
  publishedCount: 0,
  pendingCount: 0,
})

const statItems = computed(() => [
  { key: 'total', label: '文章总数', value: stats.totalArticles, unit: '篇', icon: FileTextOutlined, color: 'blue', path: '/workspace/articles' },
  { key: 'draft', label: `${ARTICLE_STATUS.draft.label}数`, value: stats.draftCount, unit: '篇', icon: EditOutlined, color: 'purple', path: '/workspace/articles?status=draft' },
  { key: 'published', label: ARTICLE_STATUS.published.label, value: stats.publishedCount, unit: '篇', icon: SendOutlined, color: 'green', path: '/workspace/articles?status=published' },
  { key: 'pending', label: ARTICLE_STATUS.pending_review.label, value: stats.pendingCount, unit: '篇', icon: ClockCircleOutlined, color: 'orange', path: '/workspace/articles?status=pending_review' },
])

function navigateTo(path: string) {
  router.push(path)
}

// 表单状态
const selectedKeyword = ref('')
const selectedTemplate = ref('default')
// GEN-02：体裁（articleGenre）与写作模板（templateName）分开。
// 过去这两个语义都塞在 templateType 里，后端把它当 purpose 查模板 ⇒ 永远查不到，每篇都静默回退默认提示词
const selectedPromptTemplate = ref('')
const promptTemplateOptions = ref<{ name: string; scope: string; version?: number }[]>([])
const articleLength = ref(1500)
const articleStyle = ref('professional')
const articleTone = ref('neutral')

const selectedCase = ref<number>()
const selectedCaseTemplate = ref('success')
const caseSearch = ref('')

// 文档驱动改吃资料库：列已上传的文档，选中后取真实正文提交
const kbDocuments = ref<KnowledgeDocument[]>([])
const kbDocumentsLoading = ref(false)
const selectedDocumentId = ref<number | undefined>(undefined)
const selectedDocument = computed(() => kbDocuments.value.find(d => d.id === selectedDocumentId.value) || null)
const documentPreviewContent = ref('')
const documentContentLoading = ref(false)
/** 生成接口的 docContent 限长：整份长文直接塞进去会拖垮提示词，按前 8000 字截断 */
const DOC_CONTENT_LIMIT = 8000
const documentPreviewExcerpt = computed(() => {
  const text = documentPreviewContent.value
  return text.length > 500 ? `${text.slice(0, 500)}…` : text
})
const selectedDocumentTemplate = ref('default')
const documentArticleLength = ref(1500)
const documentArticleStyle = ref('professional')
const documentArticleTone = ref('neutral')

const customTopic = ref('')
const customKeywords = ref<string[]>([])
const targetAudience = ref('general')
const selectedCustomTemplate = ref('default')
const customArticleLength = ref(1500)
const customArticleStyle = ref('professional')
const customArticleTone = ref('neutral')

type KeywordOption = {
  id: number
  name: string
  category?: string
  suggestionCount: number
  articleCount: number
  status?: string
}

const keywordsList = ref<KeywordOption[]>([])
const casesList = ref<{ id: number; title: string; highlights: string[] }[]>([])

const filteredCases = computed(() => {
  if (!caseSearch.value) return casesList.value
  return casesList.value.filter(c => c.title.includes(caseSearch.value))
})

const selectedCaseData = computed(() => {
  if (!selectedCase.value) return null
  return casesList.value.find(c => c.id === selectedCase.value)
})

function getAudienceName(audience: string) {
  const map: Record<string, string> = {
    general: '普通读者', professional: '专业人士',
    business: '企业决策者', student: '学生群体', technical: '技术人员',
  }
  return map[audience] || '-'
}

/** 右侧「当前题目」：只念当前这一种生成方式里已经选定/填写的那一份，没选就说没选 */
const currentTopicText = computed(() => {
  if (activeTab.value === 'keyword') return selectedKeyword.value || '尚未选择关键词'
  if (activeTab.value === 'case') return selectedCaseData.value?.title || '尚未选择案例'
  if (activeTab.value === 'document') return selectedDocument.value?.fileName || '尚未选择资料库文档'
  if (activeTab.value === 'custom') return customTopic.value.trim() || '尚未填写文章主题'
  if (activeTab.value === 'cluster') {
    const chosen = clusterSuggestions.value.find(s => s.id === selectedSuggestionId.value)
    return chosen?.title || clusterInfo.value?.name || '尚未选择内容建议'
  }
  return '-'
})

async function loadKbDocuments() {
  if (requestedTenantId.value === null) {
    kbDocuments.value = []
    return
  }
  kbDocumentsLoading.value = true
  try {
    const res = await knowledgeDocumentApi.list({
      tenantId: requestedTenantId.value,
      page: 1,
      size: 100,
    })
    kbDocuments.value = res?.records || []
  } catch (e) {
    kbDocuments.value = []
    logError('workspace/article-generate-panel', '加载资料库文档失败', e)
  } finally {
    kbDocumentsLoading.value = false
  }
}

function filterKbDocument(input: string, option: any) {
  return String(option?.label || '').toLowerCase().includes(input.toLowerCase())
}

async function handleDocumentSelect(docId: number | undefined) {
  documentPreviewContent.value = ''
  if (!docId) return
  documentContentLoading.value = true
  try {
    const res = await knowledgeDocumentApi.preview(docId)
    documentPreviewContent.value = (res?.content || '').trim()
    if (!documentPreviewContent.value) {
      message.warning('这份文档还没有可用的正文，请先在资料库完成解析')
    }
  } catch (e) {
    logError('workspace/article-generate-panel', '读取文档正文失败', e)
    message.error('读取文档正文失败')
  } finally {
    documentContentLoading.value = false
  }
}

function goToKnowledge() {
  router.push('/workspace/knowledge/documents')
}

/** RETRYING 不算终态：重试调度器还会把它推回生成中，这里停了轮询就永远看不到结果 */
const TERMINAL_STATUSES = ['COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT', 'CONTENT_REJECTED']

function isTerminal(status?: string) {
  return !!status && TERMINAL_STATUSES.includes(status.toUpperCase())
}

function addTask(taskId: number, driver: string, topic: string) {
  generationTasks.value.unshift({
    taskId,
    driver,
    topic,
    status: 'PENDING',
    progress: 0,
    stage: '任务已提交',
    createdAt: new Date().toISOString(),
  })
}

type TaskUpdate = Partial<Pick<GenerationTask,
  'status' | 'progress' | 'stage' | 'articleId' | 'title' | 'wordCount' | 'errorMessage' | 'qualityNotes'
  | 'safetyCategories' | 'knowledgeReferences' | 'coverMissing' | 'publishReadiness' | 'coverMissingReason'
>>

function applyTaskUpdate(taskId: number, patch: TaskUpdate) {
  const task = generationTasks.value.find(t => t.taskId === taskId)
  if (!task) return
  if (patch.status !== undefined) task.status = patch.status
  if (patch.progress !== undefined) task.progress = patch.progress
  if (patch.stage !== undefined) task.stage = patch.stage
  if (patch.articleId !== undefined) task.articleId = patch.articleId
  if (patch.title !== undefined) task.title = patch.title
  if (patch.wordCount !== undefined) task.wordCount = patch.wordCount
  if (patch.errorMessage !== undefined) task.errorMessage = patch.errorMessage
  if (patch.qualityNotes !== undefined) task.qualityNotes = patch.qualityNotes
  if (patch.safetyCategories !== undefined) task.safetyCategories = patch.safetyCategories
  if (patch.knowledgeReferences !== undefined) task.knowledgeReferences = patch.knowledgeReferences
  if (patch.coverMissing !== undefined) task.coverMissing = patch.coverMissing
  if (patch.publishReadiness !== undefined) task.publishReadiness = patch.publishReadiness
  if (patch.coverMissingReason !== undefined) task.coverMissingReason = patch.coverMissingReason
}

function findTask(taskId: number) {
  return generationTasks.value.find(t => t.taskId === taskId)
}

/** 文章状态只有后端知道，生成完成后回读一次，缺失就显示 '-'；quiet 给回填那一路用（十几行一起刷失败不许刷屏） */
async function refreshArticleStatus(task: GenerationTask, quiet = false) {
  if (!task.articleId) {
    if (quiet) return
    // SSE 的 complete 负载不一定带 articleId，回读任务状态补齐
    try {
      applyTaskUpdate(task.taskId, await articleApi.getGenerationStatus(task.taskId))
    } catch (error) {
      logError('workspace/article-generate-panel', error)
      message.error('回读生成任务失败')
    }
  }
  if (!task.articleId) return
  try {
    const article = await articleApi.get(task.articleId, tenantId.value)
    task.articleStatus = article?.status
    // 字数与标题走文章那一个读口（和「文章管理」列表同一处算法），不在这里自己数一遍
    if (article?.wordCount !== undefined) task.wordCount = article.wordCount
    if (!task.title && article?.title) task.title = article.title
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    if (!quiet) message.error('获取文章状态失败')
  }
}

/** 回填那一趟最多念这么多条、只看这么多天（与后端列表口的默认值同一档） */
const RECENT_TASK_DAYS = 7
const RECENT_TASK_LIMIT = 20
/** 跑动中的回填行自己往下走：5s 一趟，最多 72 趟（现测单趟成文 210~267 秒，6 分钟够看完） */
const FOLLOW_UP_INTERVAL_MS = 5000
const FOLLOW_UP_MAX_ROUNDS = 72

let followUpTimer: any = null
let followUpRounds = 0

/**
 * 最近几趟任务从后端回填进这张表（M-P16 #249）。
 *
 * 改造前那张表只活在当前会话里：导航去「文章管理」再回来就念「共 0 个任务」，
 * 那一行连带内那两格读数与「查看文章」把手一起没了——人关掉页面就找不到自己刚跑过什么。
 * 会话内正在跟踪的那几趟以本地为准，回填只补本地没有的 id。
 */
async function loadRecentTasks() {
  tasksError.value = null
  if (requestedTenantId.value === null) {
    generationTasks.value = []
    notSentLine.value = '这一发没发出去，所以这里的生成任务一条都不是（不是「这一家没有任务」）。请在右上角选一家客户。'
    return
  }
  notSentLine.value = ''
  let rows: GenerationTaskView[]
  try {
    rows = (await articleApi.getGenerationTasks({
      tenantId: tenantId.value, days: RECENT_TASK_DAYS, limit: RECENT_TASK_LIMIT,
    })) ?? []
  } catch (error) {
    // 回填读不到只说一声：本会话提交的那几趟照常摆着，整页转圈比空表更坏
    tasksError.value = (error as { message?: string })?.message || '最近生成任务读取失败'
    logError('workspace/article-generate-panel', error)
    message.warning('最近生成任务读取失败，本次会话内提交的任务照常显示')
    return
  }
  const tracked = new Set(generationTasks.value.map(t => t.taskId))
  const hydrated = rows
    .filter(r => !tracked.has(r.taskId))
    .map(r => ({
      taskId: r.taskId,
      driver: r.driver || r.mode || '',
      topic: r.topic || '',
      status: r.status,
      progress: r.progress ?? 0,
      stage: r.stage || '',
      createdAt: r.createdAt || '',
      articleId: r.articleId,
      title: r.title,
      wordCount: r.wordCount,
      errorMessage: r.errorMessage,
      qualityNotes: r.qualityNotes,
      safetyCategories: r.safetyCategories,
      knowledgeReferences: r.knowledgeReferences,
      coverMissing: r.coverMissing,
      publishReadiness: r.publishReadiness,
      coverMissingReason: r.coverMissingReason,
    }))
  if (hydrated.length === 0) return
  generationTasks.value.push(...hydrated)
  // 必须从数组里把行取回来再改：push 进去的那份是裸对象，模板读的是数组里的响应式代理，
  // 改裸对象界面一个字都不认（10-14 浏览器现场：回填那几行的「文章状态」「字数」全摆 '-'，
  // 而十几发 GET /articles/{id} 明明全回 200）。
  const pushed = hydrated.map(h => findTask(h.taskId) ?? h)
  await Promise.all(pushed.map(t => refreshArticleStatus(t, true)))
  followRunningTasks(pushed.filter(t => !isTerminal(t.status)))
}

/**
 * 回填里那一趟还在跑，这一行得自己往下走，不能冻在离开时那一步
 * （与 #246 补的向量化跟随同一个规矩：toast 不许承诺页面做不到的事）。
 *
 * 不碰进度条与取消把手——那两个只服务本会话刚提交的那一趟，这里的行只更新自己的读数。
 */
function followRunningTasks(running: GenerationTask[]) {
  if (running.length === 0 || followUpTimer) return
  followUpRounds = 0
  followUpTimer = setInterval(async () => {
    if (++followUpRounds > FOLLOW_UP_MAX_ROUNDS) {
      clearFollowUp()
      return
    }
    const alive = running.filter(t => !isTerminal(t.status))
    if (alive.length === 0) {
      clearFollowUp()
      return
    }
    for (const task of alive) {
      try {
        const res = await articleApi.getGenerationStatus(task.taskId)
        applyTaskUpdate(task.taskId, res)
        if (isTerminal(res.status)) await refreshArticleStatus(task, true)
      } catch (error) {
        logError('workspace/article-generate-panel', error)
      }
    }
  }, FOLLOW_UP_INTERVAL_MS)
}

function clearFollowUp() {
  if (followUpTimer) { clearInterval(followUpTimer); followUpTimer = null }
  followUpRounds = 0
}

async function loadStats() {
  if (requestedTenantId.value === null) {
    stats.totalArticles = 0
    stats.draftCount = 0
    stats.publishedCount = 0
    stats.pendingCount = 0
    return
  }
  loading.value = true
  try {
    const statsData = await dashboardApi.getStats(tenantId.value)
    stats.totalArticles = statsData?.totalArticles ?? 0
    stats.draftCount = statsData?.draftCount ?? 0
    stats.publishedCount = statsData?.publishedCount ?? 0
    stats.pendingCount = statsData?.pendingReview ?? 0
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    message.error('加载统计数据失败')
  } finally {
    loading.value = false
  }
}

async function cancelGeneration() {
  const taskId = currentTaskId.value
  if (!taskId) return
  isCanceling.value = true
  try {
    await articleApi.cancelGeneration(taskId)
    applyTaskUpdate(taskId, { status: 'CANCELLED', stage: '已取消' })
    message.info('已取消生成任务')
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    message.error('取消生成任务失败')
  } finally {
    isCanceling.value = false
    clearPolling()
    resetGenerationState()
  }
}

function clearPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  clearSSE()
}

function clearSSE() {
  if (sseSource) { sseSource.close(); sseSource = null }
}

function resetGenerationState() {
  generating.value = false
  generateProgress.value = 0
  progressText.value = '准备生成...'
  currentTaskId.value = null
}

async function handleTaskComplete(taskId: number, res: TaskUpdate) {
  clearPolling()
  applyTaskUpdate(taskId, res)
  resetGenerationState()
  const status = (res.status || '').toUpperCase()
  const task = findTask(taskId)
  if (status === 'COMPLETED') {
    const notes = task?.qualityNotes ?? []
    if (notes.length > 0) {
      // 不许在这里只报「成功」：质检放行是有缺口的，人要知道缺的是哪一项、去哪儿补
      message.warning(`文章已生成为草稿，但质检有 ${notes.length} 处缺口：${notes[0]}`, 8)
    } else {
      message.success('文章生成成功')
    }
  } else if (status === 'FAILED') {
    message.error(res.errorMessage || '生成失败')
  } else if (status === 'CANCELLED') {
    message.info('已取消生成任务')
  } else if (status === 'TIMEOUT') {
    message.error(res.errorMessage || '生成超时')
  } else if (status === 'CONTENT_REJECTED') {
    // 稿子已经按 Q-P7-5a 留成草稿了，这一发要的是人去审，不是「任务失败了请重来」
    message.warning(res.errorMessage || '内容审核不通过，稿子已存为草稿', 8)
  }
  if (status === 'COMPLETED') {
    const card = ROBOT_SIGNAL_CARDS['task.article.generated']
    robot.taskResult({
      key: 'task.article.generated',
      text: card.text,
      detail: card.detail,
      to: task?.articleId ? `/workspace/articles/edit/${task.articleId}` : '/workspace/articles',
      actionLabel: '去看稿子'
    })
  }
  // 到终态的不管哪一档都可能动过文章（草稿落库、判拒留档都算），统计卡与文章状态都要回读；
  // 只有 COMPLETED 才回读的话，判拒那一趟界面就永远停在进页面时那份读数
  if (status === 'CONTENT_REJECTED' && !res.knowledgeReferences) {
    // SSE 那一发只带进度，不带 result_json 里的引用清单；补一次状态口回读，行内那格不靠运气
    try {
      applyTaskUpdate(taskId, await articleApi.getGenerationStatus(taskId))
    } catch (error) {
      logError('workspace/article-generate-panel', error)
    }
  }
  if (task) await refreshArticleStatus(task)
  await loadStats()
}

function pollTaskStatus(taskId: number) {
  pollTimer = setInterval(async () => {
    // GEN-14：超过 10 分钟没有终态就收手，界面不再无限转圈；进度与任务列表保留，人去任务中心看
    if (Date.now() - pollStartedAt >= POLL_MAX_DURATION_MS) {
      clearPolling()
      generating.value = false
      progressText.value = POLL_TIMEOUT_TEXT
      message.warning(POLL_TIMEOUT_TEXT, 8)
      return
    }
    try {
      const res = await articleApi.getGenerationStatus(taskId)
      generateProgress.value = res.progress ?? 0
      progressText.value = res.stage || '处理中...'
      applyTaskUpdate(taskId, res)
      if (isTerminal(res.status)) await handleTaskComplete(taskId, res)
    } catch (error) {
      logError('workspace/article-generate-panel', error)
      clearPolling()
      resetGenerationState()
      message.error('查询生成进度失败，请到文章列表确认生成结果')
    }
  }, 2000)
}

async function trySSE(taskId: number): Promise<boolean> {
  if (typeof EventSource === 'undefined') return false
  return new Promise<boolean>((resolve) => {
    let resolved = false
    let fallbackTimer: any = null
    // GEN-14：SSE 也不能无限挂着——10 分钟没有终态就关流、给同一句提示
    let capTimer: any = null
    const stopCap = () => { if (capTimer) { clearTimeout(capTimer); capTimer = null } }
    try {
      const source = articleApi.streamGenerationStatus(taskId)
      sseSource = source
      capTimer = setTimeout(() => {
        if (resolved) return
        resolved = true
        clearSSE()
        generating.value = false
        progressText.value = POLL_TIMEOUT_TEXT
        message.warning(POLL_TIMEOUT_TEXT, 8)
        resolve(true)
      }, POLL_MAX_DURATION_MS)
      fallbackTimer = setTimeout(() => {
        if (!resolved) { resolved = true; stopCap(); clearSSE(); resolve(false) }
      }, 3000)
      source.addEventListener('connected', () => {
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null }
      })
      source.addEventListener('progress', (event: Event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data)
          generateProgress.value = data.progress ?? 0
          progressText.value = data.stage || '处理中...'
          applyTaskUpdate(taskId, data)
          // 终态自己认，不等对岸发哪一种事件：现场那趟判拒（task 5）后端把 CONTENT_REJECTED 只写在
          // progress 里、complete 从不发出，界面就永远停在 80% 还摆着「取消」，统计卡也不回读。
          if (isTerminal(data.status) && !resolved) {
            resolved = true
            if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null }
            stopCap()
            clearSSE()
            handleTaskComplete(taskId, data)
            resolve(true)
          }
        } catch (e) { logError('workspace/article-generate-panel', '解析 SSE progress 失败', e) }
      })
      source.addEventListener('complete', (event: Event) => {
        if (resolved) return
        resolved = true
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null }
        stopCap()
        try {
          const data = JSON.parse((event as MessageEvent).data)
          handleTaskComplete(taskId, data)
          resolve(true)
        } catch (e) {
          clearSSE(); resolve(false)
        }
      })
      source.addEventListener('error', () => {
        if (resolved) return
        resolved = true
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null }
        stopCap()
        clearSSE(); resolve(false)
      })
    } catch (e) {
      if (fallbackTimer) clearTimeout(fallbackTimer)
      stopCap()
      clearSSE(); resolve(false)
    }
  })
}

async function generateArticle() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，这一发没发出去（生成会烧额度）。请在右上角选一家客户。')
    return
  }
  // 提交守卫（SPEC-UI-9 H2）：同步在途判定，第二拍直接拒；
  // 只靠 :loading 要等下一个 microtask 才落到 DOM，连点挡不住
  // （10-13 走查现场：取证脚本一次提交造出 task 9/10 两笔逐字相同的单，两篇都真花了钱）
  await generateGuard.run(doGenerateArticle)
}

/** 真正发出去的那一半：守卫只管「只发一次」，这里保留原来的进度与结果面 */
async function doGenerateArticle() {
  generating.value = true
  generateProgress.value = 0
  isCanceling.value = false

  const initialTextMap: Record<string, string> = {
    keyword: '正在分析关键词...',
    cluster: '正在分析聚类建议...',
    case: '正在分析案例...',
    document: '正在解析文档...',
    custom: '正在分析主题...',
  }
  progressText.value = initialTextMap[activeTab.value] || '处理中...'

  try {
    let params: any = { useKnowledge: useKnowledge.value }
    let topic = ''

    if (activeTab.value === 'cluster') {
      if (!selectedSuggestionId.value) { message.warning('请先选择一条内容建议'); generating.value = false; return }
      const suggestion = clusterSuggestions.value.find(s => s.id === selectedSuggestionId.value)
      topic = suggestion?.title || clusterInfo.value?.name || `建议 #${selectedSuggestionId.value}`
      params.type = 'keyword'
      params.suggestionId = selectedSuggestionId.value
      params.articleGenre = selectedTemplate.value
      if (selectedPromptTemplate.value) {
        params.templateName = selectedPromptTemplate.value
        params.templatePurpose = 'article_draft'
      }
      params.articleLength = articleLength.value
      params.articleStyle = articleStyle.value
      params.articleTone = articleTone.value
    } else if (activeTab.value === 'keyword') {
      if (!selectedKeyword.value) { message.warning('请先选择关键词'); generating.value = false; return }
      topic = selectedKeyword.value
      params.type = 'keyword'
      params.keyword = selectedKeyword.value
      params.articleGenre = selectedTemplate.value
      if (selectedPromptTemplate.value) {
        params.templateName = selectedPromptTemplate.value
        params.templatePurpose = 'article_draft'
      }
      params.articleLength = articleLength.value
      params.articleStyle = articleStyle.value
      params.articleTone = articleTone.value
    } else if (activeTab.value === 'case') {
      if (!selectedCase.value) { message.warning('请先选择案例'); generating.value = false; return }
      topic = selectedCaseData.value?.title || `案例 #${selectedCase.value}`
      params.type = 'case'
      params.caseId = selectedCase.value
      params.articleGenre = selectedCaseTemplate.value
      params.highlights = highlightOptions.value
    } else if (activeTab.value === 'document') {
      if (!selectedDocument.value) { message.warning('请先从资料库选择文档'); generating.value = false; return }
      // docContent 必须是正文：后端拿它当生成素材，文件名没有任何信息量
      const content = documentPreviewContent.value.trim()
      if (!content) {
        message.warning('这份文档还没有可用的正文，请先在资料库完成解析')
        generating.value = false
        return
      }
      topic = selectedDocument.value.fileName || '-'
      params.type = 'document'
      params.docContent = content.slice(0, DOC_CONTENT_LIMIT)
      params.articleGenre = selectedDocumentTemplate.value
      params.articleLength = documentArticleLength.value
      params.articleStyle = documentArticleStyle.value
      params.articleTone = documentArticleTone.value
    } else if (activeTab.value === 'custom') {
      if (!customTopic.value.trim()) { message.warning('请输入主题'); generating.value = false; return }
      topic = customTopic.value
      params.type = 'custom'
      params.customTopic = customTopic.value
      params.keywords = customKeywords.value
      params.audience = targetAudience.value
      params.articleGenre = selectedCustomTemplate.value
      params.articleLength = customArticleLength.value
      params.articleStyle = customArticleStyle.value
      params.articleTone = customArticleTone.value
    }

    if (targetColumnPageId.value) {
      params.columnPageId = targetColumnPageId.value
    }

    const res = await articleApi.generateAsync(params, { tenantId: tenantId.value })

    currentTaskId.value = res.taskId
    addTask(res.taskId, activeTab.value, topic)
    generateProgress.value = 5
    progressText.value = '任务已提交'

    // GEN-14：无论走 SSE 还是轮询，都从提交这一拍开始计时，10 分钟后不再自动刷新
    pollStartedAt = Date.now()
    const sseOk = await trySSE(res.taskId)
    if (!sseOk) pollTaskStatus(res.taskId)
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    message.error('生成失败')
    resetGenerationState()
  }
}

/** 查看 / 编辑文章归 文章管理，这里只做跳转 */
function viewArticle(task: GenerationTask) {
  if (!task.articleId) { message.warning('该任务尚未产出文章'); return }
  router.push({ name: 'workspace-article-edit', params: { id: task.articleId } })
}

/** 送审是本页唯一保留的下游动作（审核/发布/删除归审核管理与发布中心） */
function canSubmitReview(task?: GenerationTask) {
  return !!task?.articleId && (!task.articleStatus || task.articleStatus === 'draft')
}

async function submitForReview(task: GenerationTask) {
  if (!task.articleId) { message.warning('该任务尚未产出文章'); return }
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，提交审核这一发没发出去。请在右上角选一家客户。')
    return
  }
  try {
    await articleApi.submitReview(task.articleId, tenantId.value)
    message.success('已提交审核')
    await refreshArticleStatus(task)
    await loadStats()
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    message.error('提交审核失败')
  }
}

async function batchSubmitReview() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，提交审核这一发没发出去。请在右上角选一家客户。')
    return
  }
  const targets = generationTasks.value.filter(t => selectedRowKeys.value.includes(t.taskId) && canSubmitReview(t))
  if (!targets.length) { message.warning('请选择已生成且仍为草稿的文章'); return }
  const failed: string[] = []
  for (const task of targets) {
    try {
      await articleApi.submitReview(task.articleId as number, tenantId.value)
      await refreshArticleStatus(task)
    } catch (error) {
      logError('workspace/article-generate-panel', error)
      failed.push(task.title || task.topic || `任务 #${task.taskId}`)
    }
  }
  if (failed.length) message.error(`${failed.length} 篇提交审核失败：${failed.join('、')}`)
  else message.success(`已提交 ${targets.length} 篇进入审核`)
  selectedRowKeys.value = []
  await loadStats()
}

async function loadTokenStats() {
  showTokenStats.value = true
  tokenStats.value = null
  if (requestedTenantId.value === null) return
  try {
    tokenStats.value = await articleApi.getTokenStats(7, tenantId.value)
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    message.error('加载 Token 统计失败')
  }
}

// 图表初始化
async function initTrendChart() {
  if (!trendChartRef.value) return
  const echarts = await loadECharts()
  if (!trendChartRef.value) return
  if (trendChart) trendChart.dispose()
  trendChart = echarts.init(trendChartRef.value)
  trendChart.setOption({
    tooltip: { trigger: 'axis', formatter: '{b}: {c}%' },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '10%', containLabel: true },
    xAxis: { type: 'category', boundaryGap: false, data: [] },
    yAxis: { type: 'value', min: 70, max: 100, axisLabel: { formatter: '{value}%' } },
    series: [{ name: '成功率', type: 'line', smooth: true, data: [],
      lineStyle: { color: '#1890ff', width: 3 }, itemStyle: { color: '#1890ff' },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: 'rgba(24,144,255,0.25)' }, { offset: 1, color: 'rgba(24,144,255,0.02)' },
      ]) },
      symbol: 'circle', symbolSize: 6,
    }],
  })
}

async function initTemplateChart() {
  if (!templateChartRef.value) return
  const echarts = await loadECharts()
  if (!templateChartRef.value) return
  if (templateChart) templateChart.dispose()
  templateChart = echarts.init(templateChartRef.value)
  templateChart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { orient: 'vertical', right: 5, top: 'center', textStyle: { fontSize: 12 } },
    series: [{ type: 'pie', radius: ['45%', '70%'], center: ['35%', '50%'], data: [],
      itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
      label: { show: false }, labelLine: { show: false },
    }],
  })
}

async function initQualityChart() {
  if (!qualityChartRef.value) return
  const echarts = await loadECharts()
  if (!qualityChartRef.value) return
  if (qualityChart) qualityChart.dispose()
  qualityChart = echarts.init(qualityChartRef.value)
  qualityChart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '10%', containLabel: true },
    xAxis: { type: 'category', data: [], axisLabel: { fontSize: 12, interval: 0, rotate: 25 } },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', data: [],
      itemStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: '#1890ff' }, { offset: 1, color: '#91d5ff' },
      ]), borderRadius: [4, 4, 0, 0] },
      barWidth: '55%',
    }],
  })
}

function initCharts() {
  initTrendChart()
  initTemplateChart()
  initQualityChart()
}

function handleDrawerOpen() {
  nextTick(() => {
    initCharts()
    setTimeout(() => handleResize(), 100)
  })
}

function openAnalysisDrawer() {
  showAnalysisDrawer.value = true
}

function handleResize() {
  trendChart?.resize()
  templateChart?.resize()
  qualityChart?.resize()
}

async function loadKeywords() {
  if (requestedTenantId.value === null) {
    keywordsList.value = []
    return
  }
  try {
    const tid = requestedTenantId.value
    // 企业关键词库 SOT：按意图价值倒序 + 搜索量 取前 100（比 size:50 扩大 1 倍），
    // 优先展示高转化意图词（价格/选择/效果/本地服务）。
    const res = await keywordApi.list({
      page: 1,
      size: 100,
      tenantId: tid,
    }) as any
    const records: KeywordOption[] = (res?.records || []).map((k: any) => ({
      id: k.id,
      name: k.rawKeyword || k.normalizedKeyword || '',
      category: k.category,
      suggestionCount: Number(k.suggestionCount || 0),
      articleCount: Number(k.articleCount || 0),
      status: k.status,
    }))
    // 没生成过内容的优先（把词表消化掉），其次建议数多的先来。
    // 这里从前按「意图价值 → 搜索量」排，那两列在后端已停写（I-8），
    // 留下它们只会得到一个由 0 组成的稳定顺序，却让人以为排过序。
    records.sort((a, b) => {
      const produced = (a.articleCount > 0 ? 1 : 0) - (b.articleCount > 0 ? 1 : 0)
      if (produced !== 0) return produced
      return b.suggestionCount - a.suggestionCount
    })
    keywordsList.value = records
  } catch (e) { logError('workspace/article-generate-panel', '加载关键词失败', e) }
}

async function loadClusterData(clusterId: number) {
  if (requestedTenantId.value === null) return
  try {
    loading.value = true
    const res = await clusterApi.get(clusterId, { tenantId: tenantId.value })
    clusterInfo.value = res
    clusterSuggestions.value = res?.contentSuggestions || []
    if (clusterSuggestions.value.length > 0) {
      selectedSuggestionId.value = clusterSuggestions.value[0].id
    }
    clusterMode.value = true
    activeTab.value = 'cluster'
    // 聚类自带建议栏目：带过来省一次手选；栏目页还没读完就先不动，读完 loadColumnGaps 会再认一次
    applyClusterColumn()
  } catch (e) {
    logError('workspace/article-generate-panel', '加载聚类数据失败', e)
    message.error('加载聚类数据失败')
  } finally {
    loading.value = false
  }
}

async function loadClusterList() {
  if (requestedTenantId.value === null) {
    clusterList.value = []
    return
  }
  try {
    const res = await clusterApi.list({ tenantId: tenantId.value, page: 1, size: 100 })
    clusterList.value = res?.records || []
  } catch (e) {
    logError('workspace/article-generate-panel', '加载聚类列表失败', e)
    message.error('加载聚类列表失败')
  }
}

async function onClusterSelect(clusterId: number) {
  if (!clusterId) {
    clusterInfo.value = null
    clusterSuggestions.value = []
    selectedSuggestionId.value = null
    return
  }
  await loadClusterData(clusterId)
}

async function generateSuggestionsForCluster() {
  if (!selectedClusterId.value) return
  try {
    loading.value = true
    const res = await clusterApi.generateSuggestions(selectedClusterId.value, { tenantId: tenantId.value })
    clusterSuggestions.value = res || []
    if (clusterSuggestions.value.length > 0) {
      selectedSuggestionId.value = clusterSuggestions.value[0].id
    }
    message.success(`已生成 ${clusterSuggestions.value.length} 条内容建议`)
  } catch (e) {
    logError('workspace/article-generate-panel', '生成内容建议失败', e)
    message.error('生成内容建议失败')
  } finally {
    loading.value = false
  }
}

async function loadCases() {
  if (requestedTenantId.value === null) {
    casesList.value = []
    return
  }
  try {
    const res = await customerCaseApi.list({ page: 1, size: 10, status: 'PUBLISHED' } as any) as any
    const records = res?.records || res?.data?.records || []
    casesList.value = records.map((c: any) => ({
      id: c.id, title: c.title || c.customerName || '',
      highlights: c.tags ? (Array.isArray(c.tags) ? c.tags : c.tags.split(',').map((t: string) => t.trim()).filter(Boolean)) : [],
    }))
  } catch (e) { logError('workspace/article-generate-panel', '加载案例失败', e) }
}

async function loadColumnPages() {
  // 平台档没选客户：栏目页是某一家的数据，这一口不发
  if (requestedTenantId.value === null) {
    columnPages.value = []
    return
  }
  try {
    const res = await portalPagesApi.list({ status: 'published', pageKind: 'column' }) as any
    const records = res?.records || res?.data?.records || []
    columnPages.value = (Array.isArray(records) ? records : [])
      .filter((p: any) => p && p.pageKind === 'column' && p.isDemo !== true)
      .map((p: any) => ({
        id: p.id as number,
        title: (p.title || p.slug || '') as string,
        slug: (p.slug || '') as string,
      }))
    await loadColumnGaps()
  } catch (e) { logError('workspace/article-generate-panel', '加载栏目页失败', e) }
}

/**
 * 栏目缺口：每栏已发几篇。默认把目标栏目落在篇数最少的那一栏（只在不覆盖用户手选时）。
 * 取不到就保持「留空按缺口兜底」，界面不编一个 0。
 */
async function loadColumnGaps() {
  const tid = requestedTenantId.value
  if (tid === null) return
  try {
    const gaps = await columnGapApi.list(tid)
    const gapList = Array.isArray(gaps) ? gaps : []
    const counts = new Map(gapList.map(gap => [gap.id, gap.publishedCount]))
    columnPages.value = columnPages.value.map(page => ({ ...page, publishedCount: counts.get(page.id) }))
    if (targetColumnPageId.value === null) {
      // 聚类带来的建议栏目优先于缺口兜底：先认它，认不到才退回篇数最少那一栏
      if (applyClusterColumn()) return
      const withCounts = columnPages.value.filter(page => typeof page.publishedCount === 'number')
      if (withCounts.length) {
        const smallest = withCounts.reduce((left, right) =>
          (left.publishedCount as number) <= (right.publishedCount as number) ? left : right
        )
        targetColumnPageId.value = smallest.id
      }
    }
  } catch (e) { logError('workspace/article-generate-panel', '加载栏目缺口失败', e) }
}

/** 聚类里的 suggestedCategory 是蒸馏当时的 slug 或栏目标题，按两者精确匹配回栏目页 id */
function suggestionColumnId(suggested?: string | null) {
  const value = (suggested || '').trim()
  if (!value) return null
  const page = columnPages.value.find(item => item.slug === value || item.title === value)
  return page ? page.id : null
}

/** 选聚类后把目标栏目带过来；匹配不到就保持原选择，不硬塞一个栏目 */
function applyClusterColumn() {
  const columnId = suggestionColumnId(clusterInfo.value?.suggestedCategory)
  if (!columnId) return false
  targetColumnPageId.value = columnId
  return true
}

onMounted(() => {
  loadStats()
  loadKeywords()
  loadCases()
  loadClusterList()
  loadRecentTasks()
  loadColumnPages()
  loadKbDocuments()
  loadPromptTemplateOptions()
  const cid = route.query.clusterId
  if (cid) {
    selectedClusterId.value = Number(cid)
    loadClusterData(Number(cid))
  }
  window.addEventListener('resize', handleResize)
})

// 同一路由换 query 时 onMounted 不会重跑：聚类里点「生成单篇文章」现在是就地切 tab，
// 已经挂载过这一屏的人也要能拿到新推过来的 clusterId（2026-11-25）
watch(() => route.query.clusterId, (cid) => {
  if (!cid) return
  const next = Number(cid)
  if (!next || next === selectedClusterId.value) return
  selectedClusterId.value = next
  loadClusterData(next)
})

// 客户切换时重新加载数据；生成任务与客户绑定，切换后清空再按新家回填
watch(requestedTenantId, () => {
  loadStats()
  loadKeywords()
  loadClusterList()
  loadCases()
  selectedSuggestionId.value = null
  clusterInfo.value = null
  clusterSuggestions.value = []
  selectedClusterId.value = null
  // 资料库也是按客户分开的：切客户要重读，已选文档与正文一起清掉
  selectedDocumentId.value = undefined
  documentPreviewContent.value = ''
  loadKbDocuments()
  clearFollowUp()
  generationTasks.value = []
  selectedRowKeys.value = []
  loadRecentTasks()
  // 栏目页与缺口都是那一家的：切客户要重读，手选的栏目也随旧家一起清掉
  targetColumnPageId.value = null
  loadColumnPages()
  // 写作模板按客户/站点分家，旧客户的选择不许带去新客户（GEN-02）
  selectedPromptTemplate.value = ''
  promptTemplateOptions.value = []
  loadPromptTemplateOptions()
})

/**
 * 写作模板选项（GEN-02）：真正的提示词模板清单，按「站点覆盖 → 客户自定义 → 平台默认」排序。
 * 拉不到就保留空清单——面板照常可生成（默认模板兜底），不因这个读口挂掉而挡生成。
 */
async function loadPromptTemplateOptions() {
  if (requestedTenantId.value === null) {
    promptTemplateOptions.value = []
    return
  }
  try {
    const rows = await articleApi.listGenerationTemplates({ tenantId: requestedTenantId.value })
    promptTemplateOptions.value = rows || []
  } catch (error) {
    logError('workspace/article-generate-panel', error)
    promptTemplateOptions.value = []
  }
}

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  trendChart?.dispose()
  templateChart?.dispose()
  qualityChart?.dispose()
  clearPolling()
  clearFollowUp()
})
</script>

<style scoped lang="less">
/* 全站 UI 升级 Spec v1.1：只读 --ui-* 令牌；内容卡片一律纯白（--ui-surface），不透明不模糊 */
.article-generate-page {
  width: 100%;
  min-width: 0;
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 统计卡片：四张纯白小卡（radius 14） */
.stat-row {
  margin-bottom: var(--ui-gap);
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--ui-radius-tile);
  border: 1px solid var(--ui-hairline);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-card);
  cursor: pointer;
  transition:
    transform var(--ui-dur-popover) var(--ui-ease-spring),
    box-shadow var(--ui-dur-fast) ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--ui-shadow-card-hover);
  }

  &__icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    flex-shrink: 0;
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &--green &__icon {
    color: var(--ui-green-text);
    background: var(--ui-fill);
  }

  &--orange &__icon {
    color: var(--ui-orange-text);
    background: var(--ui-fill);
  }

  &__body {
    min-width: 0;
  }

  &__value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }

  &__unit {
    font-size: var(--ui-font-caption);
    font-weight: 400;
    color: var(--ui-label-3);
    margin-left: 2px;
  }

  &__label {
    margin-top: 2px;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }
}

/* 三栏工作台：左 300px 草稿与历史 / 中 1fr 写稿画布 / 右 280px 题目与设置（可收起） */
.ag-workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr) 280px;
  align-items: start;
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);

  &.is-settings-collapsed {
    grid-template-columns: 300px minmax(0, 1fr) auto;
  }
}

.ag-aside,
.ag-canvas {
  min-width: 0;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  width: 100%;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.panel-meta {
  flex: none;
  font-size: var(--ui-font-micro);
  color: var(--ui-label-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 左栏：草稿与历史 */
.history-card {
  :deep(.ui-card__body) {
    max-height: 620px;
    overflow: auto;
  }
}

.aside-empty {
  margin: 0;
  padding: 18px 4px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-3);
}

.history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.history-item {
  padding: 9px 10px;
  border-radius: var(--ui-radius-field);
  border: 1px solid var(--ui-hairline);
  background: var(--ui-surface);
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &.is-clickable {
    cursor: pointer;

    &:hover {
      background: var(--ui-surface-subtle);
      border-color: var(--ui-accent);
    }
  }

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  &__title {
    flex: 1;
    min-width: 0;
    font-size: var(--ui-font-body);
    font-weight: 500;
    line-height: var(--ui-font-body-line);
    color: var(--ui-label);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    word-break: break-word;
  }

  &__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
    font-size: var(--ui-font-micro);
    color: var(--ui-label-3);
  }
}

/* 中栏：写稿画布 */
.driver-switch {
  display: flex;
  width: 100%;
  margin-bottom: var(--ui-gap);

  :deep(.ui-segmented__item) {
    flex: 1;
  }
}

.driver-pane {
  min-width: 0;
  animation: ag-pane-in var(--ui-dur-popover) var(--ui-ease-spring) both;
}

@keyframes ag-pane-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.canvas-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-gap);
  flex-wrap: wrap;
}

.canvas-foot__status {
  flex: 1;
  min-width: 220px;
}

.canvas-foot__hint {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-3);
}

/* 右栏：题目与设置（可收起） */
.collapse-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--ui-label-2);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.settings-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.setting-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.setting-label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.setting-topic {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--ui-radius-field);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
  word-break: break-word;
}

.setting-note {
  margin: 0;
  font-size: var(--ui-font-micro);
  line-height: 1.45;
  color: var(--ui-label-3);
}

.setting-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  :deep(.ant-btn) {
    flex: 1;
    min-width: 96px;
  }
}

/* 生成区：字段密度按桌面 13px，标签走次级文字色，不抢题目 */
.generate-card {
  :deep(.ant-form-item) {
    margin-bottom: 14px;
  }

  :deep(.ant-form-item-label > label) {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  :deep(.ant-select-selector),
  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-input-number),
  :deep(.ant-picker) {
    border-radius: var(--ui-radius-field) !important;
    border-color: var(--ui-control-border) !important;
    background: var(--ui-control-bg) !important;
  }

  :deep(.ant-select-focused .ant-select-selector),
  :deep(.ant-input:focus) {
    border-color: var(--ui-accent) !important;
    box-shadow: var(--ui-shadow-focus) !important;
  }

  :deep(.ant-radio-button-wrapper) {
    border-color: var(--ui-control-border);
    color: var(--ui-label-2);

    &:first-child {
      border-start-start-radius: var(--ui-radius-btn);
      border-end-start-radius: var(--ui-radius-btn);
    }

    &:last-child {
      border-start-end-radius: var(--ui-radius-btn);
      border-end-end-radius: var(--ui-radius-btn);
    }
  }

  :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
    border-color: var(--ui-accent);
  }

  :deep(.ant-slider-track) {
    background: var(--ui-accent);
  }
}

/* 「目标栏目」这几个字必须可见：只有一个没有标签的下拉，人不知道它在选什么。
   窄屏下不许被压成竖排（曾经在 599px 视口里变成一列字） */
.action-label {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  flex: none;
  white-space: nowrap;
}

/* 生成进度：只在 generating 期间出现，到终态整块撤下 */
.generating-progress {
  padding: 10px 12px;
  border-radius: var(--ui-radius-field);
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);

  .progress-info {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  .progress-info__text {
    flex: 1;
    min-width: 0;
    color: var(--ui-label);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .progress-info__pct {
    font-variant-numeric: tabular-nums;
    color: var(--ui-label-2);
  }
}

/* 文章列表 / 最近生成任务 */
.list-card {
  :deep(.ant-table) {
    font-size: var(--ui-font-body);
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
    color: var(--ui-label);
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover);
  }
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 8px;

  .toolbar-fill {
    align-items: center;
  }

  .list-hint {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  .selected-count {
    font-size: var(--ui-font-caption);
    color: var(--ui-accent-text);
    font-weight: 500;
  }
}

.task-error {
  font-size: var(--ui-font-caption);
  color: var(--ui-danger-text);
  margin-top: 2px;
}

/* 质检降级放行的缺口：这一格必须是警示色 */
.task-note {
  font-size: var(--ui-font-caption);
  color: #d48806;
  margin-top: 2px;
}

/* 图表（质量分析抽屉） */
.chart-card {
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  padding: 16px;

  h3 {
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
    margin: 0 0 12px 0;
  }
}

.chart-container {
  width: 100%;
  height: 320px;
}

/* 预览内容 */
.preview-content {
  padding: 16px;

  .preview-title {
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    margin-bottom: 12px;
    color: var(--ui-label);
  }

  .preview-paragraph {
    font-size: var(--ui-font-body);
    color: var(--ui-label-2);
    line-height: 1.8;
    margin-bottom: 8px;
  }
}

/* 案例亮点 */
.case-highlights {
  margin-top: 12px;

  .highlights-title {
    font-weight: 600;
    margin-bottom: 8px;
    color: var(--ui-label);
  }

  .highlight-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 0;
    font-size: var(--ui-font-body);
    color: var(--ui-label-2);

    .highlight-icon {
      color: var(--ui-orange-text);
    }
  }
}

/* 聚类信息条与建议选择卡片 */
.cluster-info-bar {
  background: var(--ui-accent-soft);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  padding: 12px 16px;
  margin-bottom: var(--ui-gap);

  &__name {
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    color: var(--ui-label);
    margin-bottom: 8px;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__dir {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }
}

.empty-cluster-suggestions {
  padding: 32px 0;
  text-align: center;
}

.suggestion-pick-card {
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  padding: 14px 16px;
  cursor: pointer;
  background: var(--ui-surface);
  height: 100%;
  transition:
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-1px);
  }

  &--active {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
    box-shadow: var(--ui-shadow-card);
  }

  &__head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  &__index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--ui-accent-fill);
    color: #ffffff;
    font-size: var(--ui-font-micro);
    font-weight: 600;
    flex-shrink: 0;
  }

  &__title {
    font-weight: 600;
    font-size: var(--ui-font-body);
    color: var(--ui-label);
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__check {
    color: var(--ui-accent-text);
    font-size: var(--ui-font-section-title);
  }

  &__prompt {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
    line-height: 1.6;
    margin-bottom: 8px;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--ui-font-caption);
  }

  &__score {
    color: var(--ui-orange-text);
    font-weight: 600;
  }

  &__status {
    color: var(--ui-label-3);
  }
}

/* 窄屏：三栏收成一栏，画布在前，设置与历史在后 */
@media (max-width: 1280px) {
  .ag-workbench {
    grid-template-columns: 260px minmax(0, 1fr) 240px;

    &.is-settings-collapsed {
      grid-template-columns: 260px minmax(0, 1fr) auto;
    }
  }
}

@media (max-width: 1080px) {
  .ag-workbench,
  .ag-workbench.is-settings-collapsed {
    grid-template-columns: minmax(0, 1fr);
  }

  .ag-canvas {
    order: 0;
  }

  .ag-aside--settings {
    order: 1;
  }

  .ag-aside--history {
    order: 2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .suggestion-pick-card,
  .collapse-btn {
    transition: none;

    &:hover {
      transform: none;
    }
  }

  .driver-pane {
    animation: none;
  }
}
</style>
