<template>
  <div class="media-panel-page admin-page doc-library-page">
    <PageTitle description="创建项目，上传文档和图片，自动解析向量化">
      <template #extra>
        <a-button class="new-project-btn" :disabled="isPlatformMode" @click="openNewCategoryModal">
          <template #icon><PlusOutlined /></template>
          新建项目
        </a-button>
      </template>
    </PageTitle>

    <!-- 项目、资料、标签都按客户分开：平台档（超管没选客户）不发请求、写口全灰。
         这是前置条件，按 B 类改内联（SPEC-UI-11）。 -->
    <p v-if="isPlatformMode" class="scope-hint">
      项目、资料与标签都按客户分开：请先在右上角切到「客户」并选一家，再读、再传。平台档这里不发业务请求。
    </p>

    <!-- 平台档没有「这一家」：项目面板、资料与未归类入口都不渲染 -->
    <div v-if="!isPlatformMode" class="library-layout">
      <!-- 左侧 228px：资料项目列表（全部 / 未归类 / 各项目），纯白卡片独立滚动 -->
      <UiCard as="aside" class="project-panel" padding="none">
        <template #header>
          <div class="panel-head">
            <div class="panel-head__text">
              <h3 class="panel-title">资料项目</h3>
              <p class="panel-sub">按项目归档资料，点击进入</p>
            </div>
            <span v-if="categories.length" class="panel-count">{{ categories.length }}</span>
          </div>
        </template>

        <a-spin :spinning="loading" class="project-spin">
          <div class="project-list">
            <button
              type="button"
              class="project-all"
              :class="{ 'is-active': allDocumentsMode }"
              @click="enterAllDocuments"
            >
              <span class="project-icon"><AppstoreOutlined /></span>
              <span class="project-all__text">
                <strong class="project-all__title">全部</strong>
                <span class="project-desc">这一家的全部资料，不按项目分</span>
              </span>
            </button>

            <!-- 没归到任何项目的资料也要有路走：库里 category_id=NULL 的那几行，
                 项目列表按 categoryId 过滤时永远滤不到，界面上等于没有——
                 没有列表就没有「重新向量化」和「挪进项目」的把手（2026-10-13 走查缺口 (x)，doc 8 实测） -->
            <a-card
              v-if="unclassifiedCount !== 0"
              class="project-card project-card--unclassified"
              :class="{ 'is-active': unclassifiedMode }"
              hoverable
              :bordered="false"
              @click="enterUnclassified"
            >
              <div class="project-card__body">
                <span class="project-icon project-icon--inbox"><InboxOutlined /></span>
                <a-card-meta title="未归类">
                  <template #description>
                    <span v-if="unclassifiedCount === null" class="project-desc">没归到任何项目的资料，从这里找回</span>
                    <span v-else class="project-desc">{{ unclassifiedCount }} 份资料没归到任何项目</span>
                  </template>
                </a-card-meta>
              </div>
            </a-card>

            <template v-if="categories.length > 0 || unclassifiedCount !== 0">
              <a-card
                v-for="category in categories"
                :key="category.id"
                class="project-card"
                :class="{ 'is-active': currentCategoryId === category.id && !unclassifiedMode && !allDocumentsMode }"
                hoverable
                :bordered="false"
                @click="enterCategory(category.id)"
              >
                <div class="project-card__body">
                  <span class="project-icon"><FolderOpenOutlined /></span>
                  <a-card-meta :title="category.name">
                    <template #description>
                      <span class="project-desc">{{ category.description || '暂无描述' }}</span>
                    </template>
                  </a-card-meta>
                </div>
              </a-card>
            </template>
          </div>

          <div v-if="categories.length === 0" class="project-empty">
            <!-- 项目面板那一句只认后端（M-P75）：空会被读成「这一家没建过项目」，
                 而租户认不认得出是后端才知道的事，界面不改写、不硬编码。
                 原来这里写死了一句「暂无项目，点击新建项目创建」，选错一家时也念同一句。 -->
            <empty-list-hint
              :loading="loading"
              :read-failed="panelReadFailed"
              :retry="loadCategories"
              :empty-line="panelEmptyLine"
              :empty-reason="panelEmptyReason"
              can-create
              create-label="新建项目"
              @create="showNewCategoryModal = true"
            />
          </div>
        </a-spin>
      </UiCard>

      <!-- 右侧主区：纯白卡片，工具栏 + 文档列表/网格，点击行开右侧详情抽屉 -->
      <UiCard as="section" class="main-panel" padding="none">
        <!-- 分类详情视图 -->
        <template v-if="currentCategoryId || unclassifiedMode || allDocumentsMode">
          <div class="main-head">
            <div class="main-head__left">
              <a-button type="text" size="small" class="back-btn" @click="backToCategories">
                <template #icon><ArrowLeftOutlined /></template>
                返回
              </a-button>
              <div class="main-title-wrap">
                <h3 v-if="allDocumentsMode" class="main-title">全部</h3>
                <h3 v-else class="main-title">{{ unclassifiedMode ? '未归类' : getCategoryName(currentCategoryId) }}</h3>
                <p class="main-desc">
                  <template v-if="allDocumentsMode">这一家的全部资料，按项目归档但可集中查看</template>
                  <template v-else>{{ unclassifiedMode ? '没归到任何项目的资料，在这里重新归类或向量化' : (currentCategory?.description || '暂无描述') }}</template>
                </p>
              </div>
              <span v-if="unclassifiedMode" class="count-pill count-pill--warning">{{ pagination.total }} 份</span>
            </div>
            <span class="doc-count">共 {{ pagination.total }} 份资料</span>
          </div>

          <!-- 工具栏：搜索 + 文件类型分段 + 标签筛选 Popover + 视图切换；右侧唯一蓝色主按钮「上传文档」 -->
          <div class="doc-toolbar">
            <div class="doc-toolbar__filters">
              <a-input-search v-model:value="searchText" placeholder="搜索文件" class="doc-search" @search="loadDocuments" />
              <UiSegmented v-model="fileTypeFilter" :options="fileTypeOptions" size="md" aria-label="文件类型" />
              <UiFilterPopover
                label="标签"
                title="按标签筛选"
                :active-count="selectedTag ? 1 : 0"
                @reset="resetTagFilter"
              >
                <a-select
                  v-model:value="selectedTag"
                  placeholder="按标签筛选"
                  style="width: 100%"
                  allow-clear
                  @change="loadDocuments"
                >
                  <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
                    <a-tag :color="tag.color" style="margin-right: 0">{{ tag.name }}</a-tag>
                  </a-select-option>
                </a-select>
              </UiFilterPopover>
              <a-radio-group v-model:value="viewMode" size="small" class="view-switch" aria-label="视图切换">
                <a-radio-button value="grid">网格</a-radio-button>
                <a-radio-button value="list">列表</a-radio-button>
              </a-radio-group>
            </div>
            <div class="doc-toolbar__actions">
              <a-button v-if="selectedIds.length > 0" class="batch-trigger" @click="batchDrawerOpen = true">
                批量操作 ({{ selectedIds.length }})
              </a-button>
              <a-button
                type="primary"
                class="upload-trigger"
                :disabled="unclassifiedMode"
                @click="openUploadDrawer"
              >
                <template #icon><UploadOutlined /></template>
                上传文档
              </a-button>
            </div>
          </div>

          <!-- 网格视图 -->
          <div v-if="viewMode === 'grid'" class="media-grid-area">
            <a-spin :spinning="loading">
              <div v-if="filteredFiles.length > 0" class="media-grid">
                <a-card v-for="file in filteredFiles" :key="file.id" class="media-card" hoverable>
                  <template #cover>
                    <div class="media-preview" @click="toggleSelect(file.id)">
                      <a-checkbox :checked="selectedIds.includes(file.id)" class="media-checkbox" />
                      <img
                        v-if="isImageFile(file) && !failedImageIds.has(file.id) && getMediaFileUrl(file)"
                        :src="getMediaFileUrl(file)"
                        :alt="file.originalName || file.fileName"
                        @error="onImageError(file.id)"
                      />
                      <div v-else-if="isImageFile(file)" class="file-placeholder image-placeholder">
                        <PictureOutlined />
                      </div>
                      <div v-else-if="isVideoFile(file)" class="file-placeholder video-placeholder">
                        <VideoCameraOutlined />
                      </div>
                      <div v-else class="file-placeholder document-placeholder">
                        <FileTextOutlined />
                      </div>
                    </div>
                  </template>
                  <a-card-meta>
                    <template #title>
                      <a-typography-paragraph
                        :ellipsis="{ rows: 1 }"
                        :content="file.originalName || file.fileName"
                        class="doc-name-link"
                        @click="previewMediaFile(file)"
                      />
                    </template>
                    <template #description>
                      <div class="doc-meta-row">
                        <span class="file-size">{{ formatFileSize(file.fileSize) }}</span>
                        <span class="doc-time">{{ formatAbsoluteTime(file.createdAt) }}</span>
                      </div>
                      <div v-if="file.tags && file.tags.length" class="doc-tags">
                        <a-tag
                          v-for="tag in file.tags.filter((t: string) => t)"
                          :key="tag"
                          size="small"
                          :color="getTagColor(tag)"
                        >
                          {{ tag }}
                        </a-tag>
                      </div>
                      <div v-if="file.parseStatus" class="status-tags">
                        <span class="status-pill" :class="parseStatusTone(file.parseStatus)">
                          <span class="status-dot" aria-hidden="true"></span>
                          解析: {{ getParseStatusText(file.parseStatus) }}
                        </span>
                        <span v-if="file.vectorStatus" class="status-pill" :class="vectorStatusTone(file.vectorStatus)">
                          <span class="status-dot" aria-hidden="true"></span>
                          向量: {{ getVectorStatusText(file.vectorStatus) }}
                        </span>
                        <span v-if="vectorCountText(file)" class="vector-count">{{ vectorCountText(file) }}</span>
                      </div>
                    </template>
                  </a-card-meta>
                  <template #actions>
                    <a @click="previewMediaFile(file)">预览</a>
                    <a @click="downloadMediaFile(file)">下载</a>
                    <a-popconfirm title="确认删除？" @confirm="deleteMediaFile(file.id)">
                      <span class="danger-link">删除</span>
                    </a-popconfirm>
                  </template>
                </a-card>
              </div>
              <div v-else-if="!loading" class="content-empty">
                <!-- 服务端真回了空才让后端念成因；这一页有行、只是被搜索/标签在界面这边筛掉时，
                     念后端那句就成了谎报（后端那一发是有行的） -->
                <a-empty
                  v-if="documents.length > 0"
                  :description="`这一页读了 ${documents.length} 份，是被上面的搜索或标签筛掉的，不是「这个项目没资料」`"
                />
                <empty-list-hint
                  v-else
                  :loading="loading"
                  :read-failed="readFailed"
                  :retry="loadDocuments"
                  :empty-line="emptyLine"
                  :empty-reason="emptyReason"
                />
              </div>
            </a-spin>
          </div>

          <!-- 列表视图：点击行右侧开文档详情抽屉 -->
          <div v-else class="media-list-area">
            <DataTable
              :scroll="{ x: 'max-content' }"
              :columns="mediaColumns"
              :data-source="filteredFiles"
              :pagination="tablePagination"
              :loading="loading"
              row-key="id"
              :custom-row="docRow"
              :row-selection="{ selectedRowKeys: selectedIds, onChange: (keys: any) => selectedIds = keys }"
              @change="handleTableChange"
            >
              <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这个项目没资料」，
                   「读不到」与「真的没有」必须由后端答，界面不改写。
                   这里不摆新建按钮：这一屏的入口是「上传文档」那个文件选择框，未归类那一档本来就不许上传。 -->
              <template #emptyText>
                <a-empty
                  v-if="documents.length > 0"
                  :description="`这一页读了 ${documents.length} 份，是被上面的搜索或标签筛掉的，不是「这个项目没资料」`"
                />
                <empty-list-hint
                  v-else
                  :loading="loading"
                  :read-failed="readFailed"
                  :retry="loadDocuments"
                  :empty-line="emptyLine"
                  :empty-reason="emptyReason"
                />
              </template>
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'name'">
                  <a-space>
                    <FileImageOutlined v-if="isImageFile(record)" />
                    <VideoCameraOutlined v-else-if="isVideoFile(record)" />
                    <FileTextOutlined v-else />
                    <a class="doc-name-link" @click.stop="previewMediaFile(record)">{{ record.originalName || record.fileName }}</a>
                  </a-space>
                </template>
                <template v-if="column.key === 'tags'">
                  <template v-if="record.tags && record.tags.length">
                    <a-tag
                      v-for="tag in record.tags.filter((t: string) => t)"
                      :key="tag"
                      size="small"
                      :color="getTagColor(tag)"
                    >
                      {{ tag }}
                    </a-tag>
                  </template>
                  <span v-else>-</span>
                </template>
                <template v-if="column.key === 'size'">
                  {{ formatFileSize(record.fileSize) }}
                </template>
                <template v-if="column.key === 'parseStatus'">
                  <span v-if="record.parseStatus" class="status-pill" :class="parseStatusTone(record.parseStatus)">
                    <span class="status-dot" aria-hidden="true"></span>
                    {{ getParseStatusText(record.parseStatus) }}
                  </span>
                  <span v-else>-</span>
                </template>
                <template v-if="column.key === 'vectorStatus'">
                  <template v-if="record.vectorStatus">
                    <span class="status-pill" :class="vectorStatusTone(record.vectorStatus)">
                      <span class="status-dot" aria-hidden="true"></span>
                      {{ getVectorStatusText(record.vectorStatus) }}
                    </span>
                    <div v-if="vectorCountText(record)" class="vector-count">{{ vectorCountText(record) }}</div>
                  </template>
                  <span v-else>-</span>
                </template>
                <template v-if="column.key === 'createdAt'">
                  {{ formatAbsoluteTime(record.createdAt) }}
                </template>
                <template v-if="column.key === 'action'">
                  <a-space size="small">
                    <a-button type="link" size="small" @click.stop="previewMediaFile(record)">预览</a-button>
                    <a-button type="link" size="small" @click.stop="downloadMediaFile(record)">下载</a-button>
                    <a-button
                      v-if="record.vectorStatus === 'FAILED' || record.vectorStatus === 'PARTIAL'"
                      type="link"
                      size="small"
                      @click.stop="reVectorize(record.id)"
                    >
                      重新向量化
                    </a-button>
                    <a-popconfirm title="确认删除？" @confirm="deleteMediaFile(record.id)">
                      <a-button type="link" size="small" danger @click.stop>删除</a-button>
                    </a-popconfirm>
                  </a-space>
                </template>
              </template>
            </DataTable>
          </div>
        </template>

        <!-- 还没进项目时的引导：空态那一句归左侧项目面板，这里不摆 .empty-line / a-empty -->
        <div v-else class="main-overview">
          <span class="overview-icon"><FolderOpenOutlined /></span>
          <h3 class="overview-title">选择一个资料项目</h3>
          <p class="overview-desc">从左侧「资料项目」里点一个项目查看资料，或在右上角新建项目后上传文档与图片。</p>
        </div>
      </UiCard>
    </div>

    <!-- 新建项目弹窗 -->
    <a-modal v-model:open="showNewCategoryModal" title="新建项目" @ok="createCategory">
      <a-input v-model:value="newCategoryName" placeholder="请输入项目名称" @pressEnter="createCategory" />
    </a-modal>

    <!-- 上传文档抽屉（420px）：站点选择 + 文件选择 -->
    <UiDrawer
      v-model:open="uploadDrawerOpen"
      title="上传文档"
      :subtitle="`上传到「${getCategoryName(currentCategoryId)}」`"
      :width="420"
    >
      <div class="upload-panel">
        <div v-if="uploadSites.length" class="upload-field">
          <span class="upload-field__label">上传到站点</span>
          <a-select
            v-model:value="uploadSiteId"
            placeholder="上传到站点"
            style="width: 100%"
            :disabled="isPlatformMode"
          >
            <a-select-option v-for="site in uploadSites" :key="site.id" :value="site.id">
              {{ site.name }}{{ site.primary ? '（主站）' : '' }}
            </a-select-option>
          </a-select>
        </div>

        <a-upload
          v-if="!unclassifiedMode"
          :showUploadList="false"
          :multiple="true"
          :beforeUpload="handleBatchUpload"
          accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
        >
          <div class="upload-drop" :class="{ 'is-busy': uploading }">
            <span class="upload-drop__icon"><UploadOutlined /></span>
            <strong class="upload-drop__title">{{ uploading ? '正在上传...' : '选择文件上传' }}</strong>
            <span class="upload-drop__hint">支持图片、视频、PDF、Office、TXT，可一次多选</span>
          </div>
        </a-upload>

        <p v-if="unclassifiedMode" class="upload-note">
          「未归类」下的资料不能直接上传：新行必须有项目可落，请先进入某个项目再上传。
        </p>
        <p v-else class="upload-note">上传完成后自动解析并向量化，解析与向量化状态可在列表里查看。</p>
      </div>
    </UiDrawer>

    <!-- 批量操作抽屉（420px）：设置项目 / 设置标签 / 重新向量化 / 批量删除 -->
    <UiDrawer
      v-model:open="batchDrawerOpen"
      title="批量操作"
      :subtitle="`已选 ${selectedIds.length} 份资料`"
      :width="420"
    >
      <div class="batch-panel">
        <section class="batch-section">
          <h4 class="batch-section__title">归类与标签</h4>
          <div class="batch-actions">
            <a-button block :disabled="isPlatformMode" @click="showBatchCategoryModal">设置项目</a-button>
            <a-button block :disabled="isPlatformMode" @click="showBatchTagModal">设置标签</a-button>
          </div>
        </section>

        <section v-if="failedSelectedDocs.length > 0" class="batch-section">
          <h4 class="batch-section__title">重新向量化</h4>
          <p class="batch-hint">以下选中文档向量化失败或只完成了一部分，可逐份重新排队。</p>
          <ul class="batch-list">
            <li v-for="doc in failedSelectedDocs" :key="doc.id" class="batch-list__item">
              <span class="batch-list__name">{{ doc.originalName || doc.fileName }}</span>
              <span class="batch-list__status">{{ getVectorStatusText(doc.vectorStatus) }}</span>
              <a-button type="link" size="small" @click="reVectorize(doc.id)">重新向量化</a-button>
            </li>
          </ul>
        </section>

        <section class="batch-section">
          <h4 class="batch-section__title">危险操作</h4>
          <a-button danger block :disabled="isPlatformMode" @click="batchDelete">
            删除选中 ({{ selectedIds.length }})
          </a-button>
        </section>
      </div>
    </UiDrawer>

    <!-- 文档详情抽屉：点击列表行或网格卡标题从右侧滑出（分块与内容预览、重新解析、生成卡片、删除） -->
    <UiDrawer
      v-model:open="docPreviewVisible"
      :width="previewDrawerWidth"
      :title="previewDocData?.originalName || previewMediaData?.originalName || '文档详情'"
      :subtitle="previewDrawerSubtitle"
      @close="resetCardGenerationState"
    >
      <div v-if="previewLoading" class="preview-loading">
        <a-spin size="large" tip="加载中..." />
      </div>
      <div v-else class="preview-container">
        <div class="preview-toolbar">
          <a-button v-if="hasPrevDoc" size="small" :disabled="previewLoading" @click="prevDocument">
            <template #icon><LeftOutlined /></template>
            上一个
          </a-button>
          <a-button v-if="hasNextDoc" size="small" :disabled="previewLoading" @click="nextDocument">
            下一个
            <template #icon><RightOutlined /></template>
          </a-button>
          <span class="preview-toolbar__spacer"></span>
          <a-button v-if="previewFileId" size="small" :loading="reparsing" :disabled="reparsing" @click="reparseCurrentDoc">
            <template #icon><ReloadOutlined /></template>
            重新解析
          </a-button>
          <a-button size="small" :loading="cardGenerating" :disabled="cardGenerating" @click="startGenerateCards">
            <template #icon><FileSearchOutlined /></template>
            {{ cardGenerating ? '生成中...' : '生成知识卡片' }}
          </a-button>
          <a-button size="small" @click="downloadCurrentDoc">
            <template #icon><DownloadOutlined /></template>
            下载
          </a-button>
        </div>

        <div class="preview-meta">
          <span>{{ formatFileSize(previewDocData?.fileSize || previewMediaData?.fileSize) }}</span>
          <span class="meta-divider">·</span>
          <span>{{ previewDocData?.fileType || getFileExt(previewDocData?.originalName || previewMediaData?.originalName) }}</span>
          <span class="meta-divider">·</span>
          <span>{{ formatAbsoluteTime(previewDocData?.createdAt || previewMediaData?.createdAt) }}</span>
          <template v-if="vectorCountText(previewMediaData)">
            <span class="meta-divider">·</span>
            <span>{{ vectorCountText(previewMediaData) }}</span>
          </template>
        </div>

        <h4 class="drawer-section-label">分块与内容预览</h4>

        <div class="preview-body">
          <template v-if="currentPreviewType === 'image'">
            <div class="image-preview-wrapper">
              <template
                v-if="previewFileId && !failedImageIds.has(`preview-${previewFileId}`) && !mediaBlobErrors.has(previewFileId)"
              >
                <img
                  v-if="previewFileUrl"
                  :src="previewFileUrl"
                  :alt="previewDocData?.originalName || previewMediaData?.originalName"
                  class="preview-image"
                  @error="onImageError(`preview-${previewFileId}`)"
                />
                <div v-else class="preview-image-placeholder">
                  <a-spin tip="图片加载中..." />
                </div>
              </template>
              <div v-else class="preview-image-placeholder preview-image-placeholder--failed">
                <PictureOutlined class="placeholder-icon" />
                <p>图片加载失败</p>
                <a-button size="small" @click="retryPreviewFile">重试加载</a-button>
              </div>
            </div>
            <div v-if="previewMediaData?.ocrStatus === 'COMPLETED'" class="ocr-result-section">
              <div v-if="previewMediaData?.aiDescription" class="ocr-field">
                <span class="ocr-label">AI描述：</span>
                <span class="ocr-text">{{ previewMediaData.aiDescription }}</span>
              </div>
              <div v-if="previewMediaData?.ocrText" class="ocr-field">
                <span class="ocr-label">OCR文字：</span>
                <span class="ocr-text">{{ previewMediaData.ocrText }}</span>
              </div>
            </div>
            <div v-else-if="previewMediaData?.ocrStatus === 'ANALYZING' && !!previewFileUrl" class="ocr-result-section">
              <a-spin tip="图片分析中..." />
            </div>
            <div v-else-if="previewMediaData?.ocrStatus === 'FAILED'" class="ocr-result-section">
              <span class="danger-text">图片分析失败</span>
              <div class="ocr-retry-row">
                <a-button size="small" :loading="reparsing" :disabled="reparsing" @click="reparseCurrentDoc">重新分析图片</a-button>
                <span class="preview-failure-hint">若一直失败，请到「模型配置」确认视觉模型已启用</span>
              </div>
            </div>
          </template>

          <template v-else-if="currentPreviewType === 'pdf'">
            <div class="pdf-preview-wrapper">
              <iframe
                v-if="previewFileUrl"
                :src="previewFileUrl"
                class="preview-iframe"
                frameborder="0"
              />
              <div v-else-if="previewFileId && !mediaBlobErrors.has(previewFileId)" class="preview-image-placeholder">
                <a-spin tip="文件加载中..." />
              </div>
              <div v-else class="preview-image-placeholder preview-image-placeholder--failed">
                <FileTextOutlined class="placeholder-icon" />
                <p>文件加载失败</p>
                <a-button size="small" @click="retryPreviewFile">重试加载</a-button>
              </div>
            </div>
          </template>

          <template v-else-if="currentPreviewType === 'text'">
            <div class="text-preview-wrapper">
              <div v-if="previewDocData?.content" class="text-content">
                <pre>{{ previewDocData.content }}</pre>
              </div>
              <div v-else class="no-content-placeholder">
                <FileTextOutlined class="placeholder-icon" />
                <p>暂无文本内容</p>
                <p class="placeholder-hint">文档可能还未解析或不支持文本提取</p>
                <a-space style="margin-top: 12px">
                  <a-button size="small" :loading="reparsing" :disabled="reparsing" @click="reparseCurrentDoc">重新解析文档</a-button>
                  <a-button size="small" @click="downloadCurrentDoc">下载原文件</a-button>
                </a-space>
              </div>
            </div>
          </template>

          <template v-else-if="currentPreviewType === 'office'">
            <div class="office-preview-wrapper">
              <div class="office-preview-header">
                <a-alert message="文本预览" type="info" show-icon>
                  <template #description>
                    以下为文档解析后的文本内容，仅供快速预览。如需完整格式，请下载原文件。
                  </template>
                </a-alert>
              </div>
              <div v-if="previewDocData?.content" class="text-content">
                <pre>{{ previewDocData.content }}</pre>
              </div>
              <div v-else class="no-content-placeholder">
                <FileTextOutlined class="placeholder-icon" />
                <p>暂无解析内容</p>
                <p class="placeholder-hint">
                  <span v-if="previewDocData?.parseStatus === 'PENDING' || previewDocData?.parseStatus === 'PARSING'">
                    文档正在解析中，请稍后再试
                  </span>
                  <span v-else>文档可能还未解析或解析失败</span>
                </p>
                <a-space style="margin-top: 16px">
                  <a-button size="small" :loading="reparsing" :disabled="reparsing" @click="reparseCurrentDoc">重新解析文档</a-button>
                  <a-button size="small" @click="downloadCurrentDoc">
                    <template #icon><DownloadOutlined /></template>
                    下载原文件
                  </a-button>
                </a-space>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="other-preview-wrapper">
              <div class="file-info-card">
                <FileTextOutlined class="placeholder-icon" />
                <h3>{{ previewDocData?.originalName || previewMediaData?.originalName }}</h3>
                <p class="file-info-size">
                  {{ formatFileSize(previewDocData?.fileSize || previewMediaData?.fileSize) }}
                </p>
                <p v-if="previewDocData?.parseStatus" class="file-info-status">
                  <span class="status-pill" :class="parseStatusTone(previewDocData.parseStatus)">
                    <span class="status-dot" aria-hidden="true"></span>
                    解析状态: {{ getParseStatusText(previewDocData.parseStatus) }}
                  </span>
                </p>
                <a-button size="small" @click="downloadCurrentDoc">
                  <template #icon><DownloadOutlined /></template>
                  下载文件
                </a-button>
              </div>
            </div>
          </template>

          <!-- 卡片生成区域 -->
          <div
            v-if="cardGenerationStatus || generatedCards.length > 0"
            class="card-generation-section"
          >
            <div class="section-header">
              <h4 class="section-header__title">
                <FileSearchOutlined />
                知识卡片生成
              </h4>
              <span class="status-pill" :class="cardGenerationTone(cardGenerationStatus)">
                <span class="status-dot" aria-hidden="true"></span>
                {{ getCardGenerationStatusText(cardGenerationStatus) }}
              </span>
            </div>

            <!-- 生成状态 -->
            <div v-if="cardGenerationStatus && cardGenerationStatus !== 'COMPLETED'" class="status-info">
              <a-spin v-if="cardGenerating" size="small" style="margin-bottom: 12px" />
              <div v-if="cardGenerationMessage" class="status-item">
                <span class="status-text">{{ cardGenerationMessage }}</span>
              </div>
              <div v-if="cardGenerationError" class="status-item">
                <ExclamationCircleOutlined class="status-icon-error" />
                <span class="status-text danger-text">{{ cardGenerationError }}</span>
              </div>
            </div>

            <!-- 生成完成的卡片列表 -->
            <div v-if="generatedCards.length > 0">
              <a-alert
                v-if="cardGenerationStatus === 'COMPLETED'"
                message="卡片生成成功"
                :description="`已成功从文档中提取并生成 ${generatedCards.length} 张知识卡片`"
                type="success"
                show-icon
                class="generated-cards-alert"
              />
              <div class="generated-cards-grid">
                <a-card
                  v-for="card in generatedCards"
                  :key="card.id"
                  size="small"
                  class="generated-card-item"
                  @click="goToCardDetail(card.id)"
                >
                  <template #title>
                    <a-typography-paragraph :ellipsis="{ rows: 1 }" class="generated-card-title">
                      {{ card.title }}
                    </a-typography-paragraph>
                  </template>
                  <a-typography-paragraph :ellipsis="{ rows: 2 }" class="generated-card-content">
                    {{ card.content }}
                  </a-typography-paragraph>
                  <div v-if="card.tagList && card.tagList.length" class="generated-card-tags">
                    <a-tag
                      v-for="tag in card.tagList.slice(0, 3)"
                      :key="tag"
                      size="small"
                      color="blue"
                    >
                      {{ tag }}
                    </a-tag>
                  </div>
                </a-card>
              </div>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <a-popconfirm title="确认删除？" @confirm="onDeleteCurrentDoc">
          <a-button danger>删除</a-button>
        </a-popconfirm>
        <a-button @click="closePreviewModal">关闭</a-button>
      </template>
    </UiDrawer>

    <!-- 批量设置项目弹窗 -->
    <a-modal v-model:open="batchCategoryModalVisible" title="批量移动到项目" width="500px">
      <a-form layout="vertical">
        <a-form-item label="选择项目">
          <a-select
            v-model:value="batchCategoryId"
            placeholder="请选择项目"
            style="width: 100%"
            :allow-clear="true"
          >
            <a-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <p class="modal-note">
          将把选中的 {{ selectedIds.length }} 个文档移动到所选项目
        </p>
      </a-form>
      <template #footer>
        <a-space>
          <a-button @click="batchCategoryModalVisible = false">取消</a-button>
          <a-button type="primary" :loading="batchSaving" :disabled="batchSaving" @click="handleBatchSetCategory">
            确认设置
          </a-button>
        </a-space>
      </template>
    </a-modal>

    <!-- 批量设置标签弹窗 -->
    <a-modal v-model:open="batchTagModalVisible" title="批量设置标签" width="500px">
      <a-form layout="vertical">
        <a-form-item label="选择标签">
          <a-select
            v-model:value="batchTagValue"
            mode="tags"
            placeholder="输入或选择标签，回车添加"
            style="width: 100%"
          >
            <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
              {{ tag.name }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <p class="modal-note">
          将为选中的 {{ selectedIds.length }} 个文档设置标签（覆盖原有标签）
        </p>
      </a-form>
      <template #footer>
        <a-space>
          <a-button @click="batchTagModalVisible = false">取消</a-button>
          <a-button type="primary" :loading="batchTagSaving" :disabled="batchTagSaving" @click="handleBatchSetTags">
            确认设置
          </a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount, onMounted, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  PlusOutlined,
  UploadOutlined,
  ArrowLeftOutlined,
  FileImageOutlined,
  VideoCameraOutlined,
  FileTextOutlined,
  PictureOutlined,
  EyeOutlined,
  DownloadOutlined,
  DeleteOutlined,
  FolderOpenOutlined,
  InboxOutlined,
  AppstoreOutlined,
  ReloadOutlined,
  LeftOutlined,
  RightOutlined,
  FileSearchOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons-vue'
import { knowledgeDocumentApi, knowledgeCategoryApi, knowledgeTagApi, knowledgeCardApi, knowledgeTaskApi } from '../../api/knowledge'
import { portalSitesApi } from '../../api/portalSites'
import { describeHttpError } from '../../api/http'
import type { KnowledgeCategory, KnowledgeTag, KnowledgeCard, KnowledgeDocument } from '../../types/knowledge'
import { formatTime as formatAbsoluteTime, formatFileSize } from '@/utils/format'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiSegmented, UiDrawer, UiFilterPopover } from '../../components/ui'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'

// ==================== 知识库文档相关状态 ====================
const auth = useAuthStore()
/** 这一屏的请求会打到哪一家：超管跟右上角走，租户用户由登录态定 */
const requestedTenantId = computed(() => (auth.isSuperAdmin ? auth.selectedTenantId : auth.tenantId))
/** 平台档 = 超管没选客户：资料库按客户分开，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)
const loading = ref(false)
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
// 项目面板那三个跟上面那三个说的是两屏：那三个是「这个项目里的资料」，这一组是「这一家有没有项目」
const panelEmptyLine = ref('')
const panelEmptyReason = ref<EmptyReason>(null)
const panelReadFailed = ref('')
const uploading = ref(false)
/** 上传资料必须带站点，否则知识文档丢站点、同步媒体会错挂；多站租户在这里选目标站 */
const uploadSites = ref<Array<{ id: number; name: string; primary?: boolean }>>([])
const uploadSiteId = ref<number | undefined>(undefined)
const categories = ref<KnowledgeCategory[]>([])
const documents = ref<KnowledgeDocument[]>([])
const currentCategoryId = ref<number | null>(null)
/** 「未归类」那一档：看的是 category_id IS NULL 的行，跟任何项目都不是同一个查询 */
const unclassifiedMode = ref(false)
/** null = 还没读到数（卡照摆）；0 = 真读了且没有（卡撤下） */
const unclassifiedCount = ref<number | null>(null)
const viewMode = ref('grid')
const fileTypeFilter = ref('all')
const fileTypeOptions = [
  { label: '全部', value: 'all' },
  { label: '文档', value: 'document' },
  { label: '图片', value: 'image' },
  { label: '视频', value: 'video' }
]
/** 「全部」那一档：不带 categoryId 也不带 unclassified，看这一家的全部资料 */
const allDocumentsMode = ref(false)
const uploadDrawerOpen = ref(false)
const batchDrawerOpen = ref(false)
const searchText = ref('')
const selectedIds = ref<number[]>([])
const showNewCategoryModal = ref(false)
const newCategoryName = ref('')
const docPreviewVisible = ref(false)
const previewDocData = ref<any | null>(null)
const previewMediaData = ref<any | null>(null)
const previewIndex = ref(-1)
const savingCategory = ref(false)
const editingCategoryId = ref<number | null>(null)
const batchCategoryModalVisible = ref(false)
const batchCategoryId = ref<number | null>(null)
const batchSaving = ref(false)
const tags = ref<KnowledgeTag[]>([])
const selectedTag = ref<string>('')
const batchTagModalVisible = ref(false)
const batchTagValue = ref<string[]>([])
const batchTagSaving = ref(false)
const editingTags = ref<string[]>([])
const relatedCards = ref<KnowledgeCard[]>([])
const relatedCardsLoading = ref(false)
const pagination = ref({
  page: 1,
  size: 20,
  total: 0
})

/** a-table 认的是 current/pageSize，这一屏自己那份是 page/size，给它现拼一格（M-P74） */
const tablePagination = computed(() => ({
  current: pagination.value.page,
  pageSize: pagination.value.size,
  total: pagination.value.total,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 份`,
}))

/** 当前进入的项目（头部展示项目名与说明）；未归类那一档没有对应项目 */
const currentCategory = computed(() => categories.value.find(c => c.id === currentCategoryId.value) || null)

// 卡片生成相关状态
const cardGenerating = ref(false)
const cardGenerationStatus = ref<'RUNNING' | 'COMPLETED' | 'FAILED' | null>(null)
const cardGenerationMessage = ref('')
const cardGenerationError = ref('')
const generatedCards = ref<KnowledgeCard[]>([])

const previewLoading = ref(false)

// 记录加载失败的图片 key，用于触发占位图标渲染
const failedImageIds = ref<Set<string | number>>(new Set())

function onImageError(key: string | number) {
  if (!failedImageIds.value.has(key)) {
    failedImageIds.value = new Set(failedImageIds.value).add(key)
  }
}

const mediaColumns = [
  { title: '文件名', key: 'name' },
  { title: '标签', key: 'tags', width: 200 },
  { title: '大小', key: 'size', width: 120 },
  { title: '解析状态', key: 'parseStatus', width: 120 },
  { title: '向量化状态', key: 'vectorStatus', width: 130 },
  { title: '上传时间', key: 'createdAt', width: 180 },
  { title: '操作', key: 'action', width: 200 }
]

const filteredFiles = computed(() => {
  let result = documents.value as any[]
  if (fileTypeFilter.value !== 'all') {
    result = result.filter((f: any) => getDocKind(f) === fileTypeFilter.value)
  }
  if (searchText.value) {
    return result.filter((f: any) => 
      (f.originalName || f.fileName || '').includes(searchText.value)
    )
  }
  if (selectedTag.value) {
    return result.filter((f: any) => {
      const fileTags = Array.isArray(f.tags) ? f.tags : (f.tags ? f.tags.split(',') : [])
      return fileTags.includes(selectedTag.value)
    })
  }
  return result
})

/** 选中文档里向量化失败或只完成了一部分的行，供批量抽屉里逐份重新排队 */
const failedSelectedDocs = computed(() =>
  (documents.value as any[]).filter(
    (d: any) => selectedIds.value.includes(d.id) && (d.vectorStatus === 'FAILED' || d.vectorStatus === 'PARTIAL')
  )
)

const previewModalWidth = computed(() => {
  const type = currentPreviewType.value
  if (type === 'image' || type === 'pdf') return '90vw'
  if (type === 'text' || type === 'office') return '800px'
  return '600px'
})

const currentPreviewType = computed(() => {
  if (previewDocData.value?.previewType) {
    return previewDocData.value.previewType
  }
  const docData = previewDocData.value || previewMediaData.value
  if (docData) {
    const fileName = docData.originalName || docData.fileName || ''
    const ext = fileName.split('.').pop()?.toLowerCase() || ''
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)) return 'image'
    if (ext === 'pdf') return 'pdf'
    if (['txt', 'md', 'json', 'xml', 'html', 'htm', 'css', 'js', 'csv', 'log', 'yaml', 'yml'].includes(ext)) return 'text'
    if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf'].includes(ext)) return 'office'
  }
  return 'other'
})

const previewDrawerWidth = computed(() => {
  const type = currentPreviewType.value
  if (type === 'image' || type === 'pdf') return 'min(820px, calc(100vw - 12px))'
  return 520
})

const previewDrawerSubtitle = computed(() => {
  const data = previewDocData.value || previewMediaData.value
  if (!data) return ''
  return [
    formatFileSize(data.fileSize),
    data.fileType || getFileExt(data.originalName || data.fileName || ''),
    formatAbsoluteTime(data.createdAt),
  ].filter(Boolean).join(' · ')
})

const hasPrevDoc = computed(() => previewIndex.value > 0)
const hasNextDoc = computed(() => previewIndex.value >= 0 && previewIndex.value < filteredFiles.value.length - 1)

// ==================== 知识库文档相关方法 ====================
async function loadCategories() {
  // 平台档没有「这一家」：项目面板、未归类那张卡一起空着，这一发不发
  if (isPlatformMode.value) {
    categories.value = []
    unclassifiedCount.value = null
    panelEmptyLine.value = ''
    panelEmptyReason.value = null
    panelReadFailed.value = ''
    loading.value = false
    return
  }
  loading.value = true
  panelEmptyLine.value = ''
  panelEmptyReason.value = null
  panelReadFailed.value = ''
  try {
    const result = await knowledgeCategoryApi.all(requestedTenantId.value!)
    categories.value = result.records
    panelEmptyLine.value = result.emptyLine || ''
    panelEmptyReason.value = asEmptyReason(result.emptyReason)
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载分类失败:', e)
    categories.value = []
    panelReadFailed.value = describeHttpError(e)
  } finally {
    loading.value = false
  }
  await loadUnclassifiedCount()
}

/**
 * 「未归类」那张卡上摆的数（走查缺口 (x)，2026-10-13）。
 *
 * <p>null = 这一趟没读到，卡照摆（读不到数不等于没有孤儿行，别把唯一的出口藏起来）；
 * 0 = 真读了且一条都没有，卡撤下。</p>
 */
async function loadUnclassifiedCount() {
  if (isPlatformMode.value) {
    unclassifiedCount.value = null
    return
  }
  try {
    const result = await knowledgeDocumentApi.list({
      tenantId: requestedTenantId.value!,
      unclassified: true,
      page: 1,
      size: 1
    }) as any
    unclassifiedCount.value = result.total
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载未归类资料数失败:', e)
    unclassifiedCount.value = null
  }
}

async function loadDocuments() {
  if (!allDocumentsMode.value) {
    if (!currentCategoryId.value && !unclassifiedMode.value) return
  }
  // 平台档没有「这一家」：列表、总数、空态一并清掉，这一发不发
  if (isPlatformMode.value) {
    documents.value = []
    pagination.value.total = 0
    emptyLine.value = ''
    emptyReason.value = null
    readFailed.value = ''
    loading.value = false
    return
  }
  loading.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const params: any = {
      tenantId: requestedTenantId.value!,
      page: pagination.value.page,
      size: pagination.value.size
    }
    // 二选一：「未归类」那一档走后端 isNull(category_id)，不许两头都传；「全部」两样都不带
    if (allDocumentsMode.value) {
      // 全部资料：不带 categoryId，也不带 unclassified
    } else if (unclassifiedMode.value) {
      params.unclassified = true
    } else {
      params.categoryId = currentCategoryId.value
    }
    if (searchText.value) {
      params.keyword = searchText.value
    }
    if (selectedTag.value) {
      params.tag = selectedTag.value
    }
    const result = await knowledgeDocumentApi.list(params)
    documents.value = result.records
    pagination.value.total = result.total
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不是一句解释就完事：翻回第一页再读一遍，最多多发一发
    if (shouldJumpBackToFirstPage(emptyReason.value, pagination.value.page)) {
      pagination.value.page = 1
      await loadDocuments()
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载文档列表失败:', e)
    documents.value = []
    pagination.value.total = 0
    readFailed.value = describeHttpError(e)
  } finally {
    loading.value = false
  }
}

function enterCategory(categoryId: number) {
  allDocumentsMode.value = false
  unclassifiedMode.value = false
  currentCategoryId.value = categoryId
  selectedIds.value = []
  pagination.value.page = 1
  loadDocuments()
}

function enterAllDocuments() {
  unclassifiedMode.value = false
  currentCategoryId.value = null
  allDocumentsMode.value = true
  selectedIds.value = []
  pagination.value.page = 1
  loadDocuments()
}

function enterUnclassified() {
  currentCategoryId.value = null
  unclassifiedMode.value = true
  allDocumentsMode.value = false
  selectedIds.value = []
  pagination.value.page = 1
  loadDocuments()
}

function backToCategories() {
  unclassifiedMode.value = false
  allDocumentsMode.value = false
  currentCategoryId.value = null
  documents.value = []
  selectedIds.value = []
  loadCategories()
}

function openNewCategoryModal() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  showNewCategoryModal.value = true
}

async function createCategory() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  const name = newCategoryName.value.trim()
  if (!name) {
    message.warning('请输入项目名称')
    return
  }
  showNewCategoryModal.value = false
  newCategoryName.value = ''
  try {
    await knowledgeCategoryApi.create({
      tenantId: requestedTenantId.value!,
      name,
      icon: 'folder',
      description: ''
    })
    message.success(`项目「${name}」已创建`)
    await loadCategories()
  } catch (e) {
    logError('knowledge/knowledge-document-view', '创建分类失败:', e)
    message.error('创建项目失败')
  }
}

/** 工具栏唯一的蓝色主按钮：打开 420px 上传抽屉（站点选择与文件选择都收在里面） */
function openUploadDrawer() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (unclassifiedMode.value) {
    message.warning('「未归类」下的资料不能直接上传，请先进入某个项目')
    return
  }
  uploadDrawerOpen.value = true
}

/** 标签筛选 Popover 的重置：清掉标签后重新读这一页 */
function resetTagFilter() {
  if (!selectedTag.value) return
  selectedTag.value = ''
  loadDocuments()
}

/** 文档详情抽屉里点删除：删完把抽屉收起（confirm 已由 a-popconfirm 拦过） */
function onDeleteCurrentDoc() {
  const id = previewDocData.value?.id || previewMediaData.value?.id
  if (!id) return
  deleteMediaFile(Number(id))
  closePreviewModal()
}

async function handleBatchUpload(file: File): Promise<boolean> {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return false
  }
  if (!currentCategoryId.value) return false

  uploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    await knowledgeDocumentApi.upload(
      requestedTenantId.value!,
      formData,
      undefined,
      currentCategoryId.value,
      uploadSiteId.value
    )
    message.success(`${file.name} 上传成功`)
    await loadDocuments()
  } catch (e) {
    logError('knowledge/knowledge-document-view', '上传失败:', e)
    message.error(`${file.name} 上传失败`)
  } finally {
    uploading.value = false
  }
  return false
}

function toggleSelect(id: number) {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) {
    selectedIds.value.splice(idx, 1)
  } else {
    selectedIds.value.push(id)
  }
}

async function downloadMediaFile(file: any) {
  if (!file || !file.id) return
  const id = Number(file.id)
  try {
    const cached = mediaBlobData.get(id)
    const blob = cached || await fetchProtectedBlob(`/api/knowledge/documents/${id}/file`)
    if (!cached) mediaBlobData.set(id, blob)
    triggerDownload(blob, file.originalName || file.fileName)
  } catch (e) {
    logError('knowledge/knowledge-document-view', '下载失败:', e)
    message.error('下载失败')
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function deleteMediaFile(id: number) {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await knowledgeDocumentApi.delete(id)
      message.success('删除成功')
      await loadDocuments()
    } catch (e) {
      logError('knowledge/knowledge-document-view', '删除失败:', e)
      message.error('删除失败')
    }
  })
}

/**
 * 向量化失败/只成了一半时的那根重跑把手。
 *
 * <p>后端的 {@code POST /knowledge/documents/{id}/vectorize} 一直就有，但界面上以前没有任何地方调它：
 * 现场给新租户传了一份企业资料，解析成功、向量化失败（本地模型冷启那一次外呼被断开，
 * ai_call_log 两行 embedding 都是 success=0），那一行就永远停在「失败」——唯一的出路是删了重传，
 * 而删了重传还会撞上同一个模型。失败不可怕，可怕的是界面上一根重跑的手指头都不给。</p>
 */
async function reVectorize(id: number) {
  try {
    const result = await knowledgeDocumentApi.vectorize(id) as any
    const taskId = result?.taskId
    message.success(taskId
      ? `已重新排队向量化（任务 ${taskId}），这一行的状态会自己往下走`
      : '已重新排队向量化（后端没回任务号），这一行的状态会自己往下走')
    // GEN-10：请求里带的模型不可用时后端会回退默认并带中文原因，别让这次回退静默发生
    if (result?.modelFallbackReason) message.warning(result.modelFallbackReason)
    await followVectorization(id)
  } catch (e: any) {
    logError('knowledge/knowledge-document-view', '重新向量化失败:', e)
    message.error(`重新向量化没排队成功：${e?.message || e?.response?.data?.message || '后端没给原因'}`)
  }
}

/**
 * 那句「会自己往下走」得真的有人去读（M-P15 (x) 收口时现场撞出来的）。
 *
 * <p>排队完只刷一次，读到的必然是刚写下的「向量化中」；库里那一行 7 秒后就翻成 COMPLETED，
 * 界面上却一个字都不再动——运营只能凭猜等，或者整页刷新。这一趟按 5 秒一次回读，
 * 落到终态（或读不到这一行）就停，最多两分钟。</p>
 */
let vectorFollowTimer: ReturnType<typeof setTimeout> | null = null

function stopVectorFollow() {
  if (vectorFollowTimer) {
    clearTimeout(vectorFollowTimer)
    vectorFollowTimer = null
  }
}

async function followVectorization(id: number, attempt = 0) {
  stopVectorFollow()
  await loadDocuments()
  const doc = documents.value.find((d: any) => d.id === id) as any
  if (!doc || doc.vectorStatus !== 'PENDING' && doc.vectorStatus !== 'PROCESSING') return
  if (attempt >= 24) return
  vectorFollowTimer = setTimeout(() => followVectorization(id, attempt + 1), 5000)
}

async function batchDelete() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (selectedIds.value.length === 0) return
  Modal.confirm({
    title: '确认批量删除',
    content: `确定要删除选中的 ${selectedIds.value.length} 个文档吗？此操作不可恢复。`,
    okText: '确定删除',
    cancelText: '取消',
    okType: 'danger',
    onOk: async () => {
      try {
        await knowledgeDocumentApi.batchDelete(selectedIds.value)
        message.success(`已删除 ${selectedIds.value.length} 个文档`)
        selectedIds.value = []
        await loadDocuments()
      } catch (e) {
        logError('knowledge/knowledge-document-view', '批量删除失败:', e)
        message.error('批量删除失败')
      }
    },
  })
}

// ==================== 标签相关方法 ====================
async function loadTags() {
  // 标签也按客户分开：平台档没有「这一家」，标签下拉空着，这一发不发
  if (isPlatformMode.value) {
    tags.value = []
    return
  }
  try {
    const result = await knowledgeTagApi.list({ tenantId: requestedTenantId.value! }) as any
    tags.value = Array.isArray(result) ? result : (result as any).records || []
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载标签失败:', e)
    message.error('加载标签失败')
    tags.value = []
  }
}

function getTagColor(tagName: string): string {
  const tag = tags.value.find(t => t.name === tagName)
  return tag?.color || 'blue'
}

function previewMediaFile(file: any) {
  previewMediaData.value = file
  editingCategoryId.value = file.categoryId || null
  editingTags.value = Array.isArray(file.tags) ? file.tags.filter((t: string) => t) : (file.tags ? file.tags.split(',').filter((t: string) => t) : [])
  
  const idx = filteredFiles.value.findIndex((f: any) => f.id === file.id)
  previewIndex.value = idx
  
  docPreviewVisible.value = true
  loadPreviewData(file.id)
  loadRelatedCards(file.id)
}

async function loadPreviewData(docId: number) {
  previewLoading.value = true
  previewDocData.value = null
  try {
    const data = await knowledgeDocumentApi.preview(docId)
    previewDocData.value = data
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载预览数据失败:', e)
  } finally {
    previewLoading.value = false
  }
}

const reparsing = ref(false)

/** 预览里图片/PDF 加载失败时的重试：把这一份的错误标记与旧 blob 清掉后重新取 */
async function retryPreviewFile() {
  const id = previewFileId.value
  if (!id) return
  failedImageIds.value = new Set(
    [...failedImageIds.value].filter(key => key !== id && key !== `preview-${id}`)
  )
  mediaBlobErrors.value = new Set([...mediaBlobErrors.value].filter(key => key !== id))
  const nextUrls = { ...mediaBlobUrls.value }
  delete nextUrls[id]
  mediaBlobUrls.value = nextUrls
  await loadPreviewData(id)
}

/** 解析/分析失败时的自助重试：走文档 parse 口（图片文档同一条口会重跑视觉分析） */
async function reparseCurrentDoc() {
  const id = previewFileId.value
  if (!id || reparsing.value) return
  reparsing.value = true
  try {
    await knowledgeDocumentApi.parse(id)
    message.success(currentPreviewType.value === 'image' ? '已重新提交图片分析' : '已重新提交解析')
    await loadPreviewData(id)
    loadDocuments()
  } catch (e) {
    message.error((e as Error).message || '重新提交解析失败')
  } finally {
    reparsing.value = false
  }
}

function prevDocument() {
  if (!hasPrevDoc.value) return
  const newIndex = previewIndex.value - 1
  const file = filteredFiles.value[newIndex]
  if (file) {
    previewIndex.value = newIndex
    previewMediaData.value = file
    editingCategoryId.value = file.categoryId || null
    editingTags.value = Array.isArray(file.tags) ? file.tags.filter((t: string) => t) : (file.tags ? file.tags.split(',').filter((t: string) => t) : [])
    loadPreviewData(file.id)
    loadRelatedCards(file.id)
  }
}

function nextDocument() {
  if (!hasNextDoc.value) return
  const newIndex = previewIndex.value + 1
  const file = filteredFiles.value[newIndex]
  if (file) {
    previewIndex.value = newIndex
    previewMediaData.value = file
    editingCategoryId.value = file.categoryId || null
    editingTags.value = Array.isArray(file.tags) ? file.tags.filter((t: string) => t) : (file.tags ? file.tags.split(',').filter((t: string) => t) : [])
    loadPreviewData(file.id)
    loadRelatedCards(file.id)
  }
}

async function downloadCurrentDoc() {
  const id = previewDocData.value?.id || previewMediaData.value?.id
  if (!id) return
  const numericId = Number(id)
  const filename = previewDocData.value?.originalName || previewMediaData.value?.originalName
  try {
    const cached = mediaBlobData.get(numericId)
    const blob = cached || await fetchProtectedBlob(`/api/knowledge/documents/${numericId}/file`)
    if (!cached) mediaBlobData.set(numericId, blob)
    triggerDownload(blob, filename)
  } catch (e) {
    logError('knowledge/knowledge-document-view', '下载失败:', e)
    message.error('下载失败')
  }
}

function getFileToken(): string {
  return auth.accessToken || localStorage.getItem('access_token') || localStorage.getItem('geocms_token') || ''
}

/** 带 Authorization 取受保护的文件（不再把 JWT 拼进 `?token=` 查询串） */
async function fetchProtectedBlob(url: string): Promise<Blob> {
  const token = getFileToken()
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!response.ok) {
    throw new Error(`下载失败（HTTP ${response.status}）`)
  }
  return response.blob()
}

function triggerDownload(blob: Blob, filename?: string) {
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename || 'download'
  link.click()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

// 受保护图片/PDF 的预览地址按 id 懒加载成 blob URL；请求失败记进 mediaBlobErrors，界面显示占位
const mediaBlobUrls = ref<Record<number, string>>({})
const mediaBlobErrors = ref<Set<number>>(new Set())
const mediaBlobLoading = new Set<number>()
const mediaBlobData = new Map<number, Blob>()

function getMediaFileUrl(file: any): string {
  if (!file || !file.id) return ''
  const id = Number(file.id)
  const cached = mediaBlobUrls.value[id]
  if (cached) return cached
  if (mediaBlobErrors.value.has(id) || mediaBlobLoading.has(id)) return ''
  mediaBlobLoading.add(id)
  fetchProtectedBlob(`/api/knowledge/documents/${id}/file`)
    .then((blob) => {
      mediaBlobData.set(id, blob)
      mediaBlobUrls.value = { ...mediaBlobUrls.value, [id]: URL.createObjectURL(blob) }
    })
    .catch((e) => {
      logError('knowledge/knowledge-document-view', '加载文件预览失败:', e)
      mediaBlobErrors.value = new Set(mediaBlobErrors.value).add(id)
    })
    .finally(() => {
      mediaBlobLoading.delete(id)
    })
  return ''
}

const previewFileId = computed(() => {
  const id = previewDocData.value?.id || previewMediaData.value?.id
  return id ? Number(id) : null
})

const previewFileUrl = computed(() => {
  if (!previewFileId.value) return ''
  return getMediaFileUrl({ id: previewFileId.value })
})

function getFileExt(fileName: string): string {
  if (!fileName || !fileName.includes('.')) return ''
  return fileName.substring(fileName.lastIndexOf('.') + 1).toUpperCase()
}

async function loadRelatedCards(docId: number) {
  if (!docId) return
  relatedCardsLoading.value = true
  try {
    const cards = await knowledgeDocumentApi.getCards(docId) as any
    relatedCards.value = cards
  } catch (e) {
    logError('knowledge/knowledge-document-view', '加载关联卡片失败:', e)
    relatedCards.value = []
  } finally {
    relatedCardsLoading.value = false
  }
}

function goToCardDetail(cardId: number) {
  docPreviewVisible.value = false
  window.open(`/knowledge/card/${cardId}`, '_blank')
}

// 生成知识卡片：后端提交异步任务，前端轮询任务状态（同步接口会超过 30s 超时）
async function startGenerateCards() {
  const docId = previewDocData.value?.id || previewMediaData.value?.id
  if (!docId) {
    message.error('无法获取文档ID')
    return
  }

  // 重置状态
  cardGenerating.value = true
  cardGenerationStatus.value = 'RUNNING'
  cardGenerationMessage.value = '正在分析文档内容并提取知识卡片，请稍候...'
  cardGenerationError.value = ''
  generatedCards.value = []

  try {
    const { taskId } = await knowledgeDocumentApi.generateCards(docId)
    const task = await waitForCardTask(taskId)
    if (task.status === 'FAILED') {
      throw new Error(task.errorMessage || '模型生成卡片失败')
    }
    const cards = await knowledgeDocumentApi.getCards(docId)
    generatedCards.value = cards || []
    cardGenerating.value = false
    if (generatedCards.value.length > 0) {
      cardGenerationStatus.value = 'COMPLETED'
      cardGenerationMessage.value = ''
      message.success(`成功生成 ${generatedCards.value.length} 张知识卡片`)
      loadRelatedCards(docId)
    } else {
      cardGenerationStatus.value = 'FAILED'
      cardGenerationError.value = '模型未返回可用卡片，可能全部与已有卡片重复或校验不通过'
      message.warning('未能生成知识卡片，请检查文档内容或稍后重试')
    }
  } catch (e: any) {
    logError('knowledge/knowledge-document-view', '生成卡片失败:', e)
    cardGenerating.value = false
    cardGenerationStatus.value = 'FAILED'
    cardGenerationError.value = describeHttpError(e)
    message.error(cardGenerationError.value)
  }
}

// 轮询卡片生成任务，最多等 3 分钟
async function waitForCardTask(taskId: number) {
  for (let i = 0; i < 90; i++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    const task = await knowledgeTaskApi.get(taskId)
    if (task.status === 'SUCCESS' || task.status === 'FAILED') {
      return task
    }
    const progress = task.total > 0 ? `（${task.completed}/${task.total}）` : ''
    cardGenerationMessage.value = `正在分析文档内容并提取知识卡片${progress}，请稍候...`
  }
  throw new Error('卡片生成超时，请稍后到卡片列表查看结果')
}

// 获取卡片生成状态颜色
function getCardGenerationStatusColor(status: string | null): string {
  const map: Record<string, string> = {
    RUNNING: 'processing',
    COMPLETED: 'success',
    FAILED: 'error'
  }
  return map[status || ''] || 'default'
}

// 获取卡片生成状态文本
function getCardGenerationStatusText(status: string | null): string {
  const map: Record<string, string> = {
    RUNNING: '生成中',
    COMPLETED: '已完成',
    FAILED: '失败'
  }
  return map[status || ''] || '未知状态'
}

// 重置卡片生成状态（关闭预览弹窗时调用）
function resetCardGenerationState() {
  cardGenerating.value = false
  cardGenerationStatus.value = null
  cardGenerationMessage.value = ''
  cardGenerationError.value = ''
  generatedCards.value = []
}

// 关闭预览弹窗
function closePreviewModal() {
  resetCardGenerationState()
  docPreviewVisible.value = false
}

async function saveDocumentInfo() {
  if (!previewMediaData.value) return
  savingCategory.value = true
  try {
    await knowledgeDocumentApi.update(previewMediaData.value.id, {
      categoryId: editingCategoryId.value || 0,
      tags: editingTags.value.join(',')
    } as any)
    message.success('保存成功')
    if (previewMediaData.value) {
      previewMediaData.value.categoryId = editingCategoryId.value
      previewMediaData.value.tags = editingTags.value.join(',')
    }
    docPreviewVisible.value = false
    await loadDocuments()
  } catch (e) {
    logError('knowledge/knowledge-document-view', '保存失败:', e)
    message.error('保存失败')
  } finally {
    savingCategory.value = false
  }
}

function showBatchCategoryModal() {
  batchCategoryId.value = null
  batchCategoryModalVisible.value = true
}

function showBatchTagModal() {
  batchTagValue.value = []
  batchTagModalVisible.value = true
}

async function handleBatchSetTags() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (selectedIds.value.length === 0) return
  batchTagSaving.value = true
  try {
    await knowledgeDocumentApi.batchSetTags(selectedIds.value, batchTagValue.value.join(','))
    message.success(`已批量设置 ${selectedIds.value.length} 个文档的标签`)
    batchTagModalVisible.value = false
    await loadDocuments()
  } catch (e) {
    logError('knowledge/knowledge-document-view', '批量设置标签失败:', e)
    message.error('批量设置标签失败')
  } finally {
    batchTagSaving.value = false
  }
}

async function handleBatchSetCategory() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (selectedIds.value.length === 0) return
  batchSaving.value = true
  try {
    await knowledgeDocumentApi.batchSetCategory(selectedIds.value, batchCategoryId.value || null)
    message.success(`已移动 ${selectedIds.value.length} 个文档到项目`)
    batchCategoryModalVisible.value = false
    selectedIds.value = []
    await loadDocuments()
  } catch (e) {
    logError('knowledge/knowledge-document-view', '批量设置分类失败:', e)
    message.error('批量移动到项目失败')
  } finally {
    batchSaving.value = false
  }
}

// ==================== 工具方法 ====================
function isImage(mimeType: string): boolean {
  return mimeType?.startsWith('image/') ?? false
}

function isImageFile(file: any): boolean {
  const fileName = file?.originalName || file?.fileName || ''
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)
}

function isVideo(mimeType: string): boolean {
  return mimeType?.startsWith('video/') ?? false
}

function isVideoFile(file: any): boolean {
  const fileName = file?.originalName || file?.fileName || ''
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  return ['mp4', 'webm', 'ogg', 'mov', 'avi', 'mkv'].includes(ext)
}

/** 工具栏「文件类型」分段用的粗分类：图片 / 视频 / 其余按文档 */
function getDocKind(file: any): string {
  if (isImageFile(file)) return 'image'
  if (isVideoFile(file)) return 'video'
  return 'document'
}

function getCategoryName(categoryId: number | null): string {
  if (!categoryId) return '-'
  const category = categories.value.find(c => c.id === categoryId)
  return category?.name || '-'
}

function handleTableChange(pag: any) {
  // 参数从前叫 pagination，把外层那份 ref 挡住了：`pagination.value` 在参数上是 undefined，
  // 点翻页就是 TypeError，列表视图的页码一直翻不动（vue-tsc 认不出，因为参数标了 any）
  pagination.value.page = pag.current
  pagination.value.size = pag.pageSize
  loadDocuments()
}

/** 列表行点击：点在按钮/链接/勾选框上不抢它们的动作，其余位置打开右侧文档详情抽屉 */
function docRow(record: any) {
  return {
    onClick: (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target && target.closest('button, a, .ant-checkbox-wrapper, .ant-popconfirm')) return
      previewMediaFile(record)
    }
  }
}

function isDocument(fileName: string): boolean {
  const ext = fileName?.split('.').pop()?.toLowerCase() || ''
  return ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt'].includes(ext)
}

function getParseStatusColor(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'default',
    PARSING: 'processing',
    SUCCESS: 'success',
    FAILED: 'error',
    parsed: 'success'
  }
  return map[status] || 'default'
}

function getParseStatusText(status: string): string {
  const map: Record<string, string> = {
    PENDING: '待解析',
    PARSING: '解析中',
    SUCCESS: '成功',
    FAILED: '失败',
    parsed: '已解析'
  }
  return map[status] || status
}

function getVectorStatusColor(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'default',
    PROCESSING: 'processing',
    COMPLETED: 'success',
    PARTIAL: 'warning',
    FAILED: 'error',
    NOT_VECTORIZED: 'default',
    VECTORIZING: 'processing',
    VECTORIZED: 'success'
  }
  return map[status] || 'default'
}

function getVectorStatusText(status: string): string {
  const map: Record<string, string> = {
    PENDING: '待向量化',
    PROCESSING: '向量化中',
    COMPLETED: '已完成',
    PARTIAL: '部分完成',
    FAILED: '失败',
    NOT_VECTORIZED: '未向量化',
    VECTORIZING: '向量化中',
    VECTORIZED: '已向量化'
  }
  return map[status] || status
}

/** 状态胶囊的语气：成功走 --ui-green-text，部分完成走 --ui-orange-text，失败走 --ui-danger-text */
function parseStatusTone(status: string): string {
  if (status === 'SUCCESS' || status === 'parsed') return 'is-success'
  if (status === 'FAILED') return 'is-danger'
  if (status === 'PARSING') return 'is-accent'
  return 'is-neutral'
}

function vectorStatusTone(status: string): string {
  if (status === 'COMPLETED' || status === 'VECTORIZED') return 'is-success'
  if (status === 'FAILED') return 'is-danger'
  if (status === 'PARTIAL') return 'is-warning'
  if (status === 'PROCESSING' || status === 'VECTORIZING') return 'is-accent'
  return 'is-neutral'
}

function cardGenerationTone(status: string | null): string {
  if (status === 'COMPLETED') return 'is-success'
  if (status === 'FAILED') return 'is-danger'
  if (status === 'RUNNING') return 'is-accent'
  return 'is-neutral'
}

// 状态只说「齐不齐」，具体几格有向量要说得出数：全败的文档念「失败 0/5」才不冤枉人
function vectorCountText(record: any): string {
  if (!record?.chunkCount) return ''
  return `向量 ${record.vectorCount || 0}/${record.chunkCount} 格`
}

function getOcrStatusColor(status: string): string {
  const map: Record<string, string> = {
    ANALYZING: 'processing',
    COMPLETED: 'success',
    FAILED: 'error',
  }
  return map[status] || 'default'
}

function getOcrStatusText(status: string): string {
  const map: Record<string, string> = {
    ANALYZING: '分析中',
    COMPLETED: '已分析',
    FAILED: '分析失败',
  }
  return map[status] || status
}

watch(
  requestedTenantId,
  async () => {
    stopVectorFollow()
    currentCategoryId.value = null
    unclassifiedMode.value = false
    allDocumentsMode.value = false
    documents.value = []
    selectedIds.value = []
    await loadCategories()
    await loadTags()
    await loadUploadSites()
  }
)

/** 上传站点选项：只打租户只读选项口，不依赖门户资料页权限；默认主站优先 */
async function loadUploadSites() {
  try {
    const list = await portalSitesApi.listOptions()
    uploadSites.value = (Array.isArray(list) ? list : []).map(site => ({
      id: site.id,
      name: site.name || site.code || String(site.id),
      primary: site.primary === true,
    }))
    if (!uploadSites.value.some(site => site.id === uploadSiteId.value)) {
      uploadSiteId.value = uploadSites.value.find(site => site.primary)?.id ?? uploadSites.value[0]?.id
    }
  } catch {
    uploadSites.value = []
    uploadSiteId.value = undefined
  }
}

onMounted(async () => {
  await loadCategories()
  await loadTags()
  await loadUploadSites()
})

onBeforeUnmount(stopVectorFollow)

onBeforeUnmount(() => {
  Object.values(mediaBlobUrls.value).forEach((url) => URL.revokeObjectURL(url))
})
</script>

<style lang="less" scoped>
.media-panel-page {
  /* 留白归外壳（.workspace-area 给一次 32px）：admin-page 在这里只负责页底色，不再叠第二层 padding
     （同 components/PageShell.vue 的做法） */
  &.admin-page {
    padding: 0;
  }

  display: flex;
  flex-direction: column;
  height: calc(100vh - 124px);
  min-height: 620px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    flex: none;
    margin-bottom: var(--ui-gap);
  }
}

/* 前置条件：一行内联小字（SPEC-UI-11 B 类），不占色块 */
.scope-hint {
  flex: none;
  margin: 0 0 var(--ui-gap);
  padding: 0 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.new-project-btn.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 12px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    color: var(--ui-label);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    color: var(--ui-label-3);
    background: var(--ui-fill);
    border-color: var(--ui-hairline);
    box-shadow: none;
  }
}

/* ── 整屏两栏：左 228px 资料项目 + 右主区 ── */
.library-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 228px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
  min-height: 0;
}

/* ── 左侧：资料项目列表（纯白卡片，独立滚动） ── */
.project-panel {
  min-width: 0;
  min-height: 0;
  overflow: hidden;

  :deep(.ui-card__header) {
    display: block;
    margin-bottom: 0;
    padding: 14px 14px 10px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: 8px 8px 10px;
  }

  .panel-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  .panel-title {
    margin: 0;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  .panel-sub {
    margin: 2px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  .panel-count {
    flex: none;
    min-width: 22px;
    padding: 0 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 20px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    background: var(--ui-fill);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-pill);
  }

  .project-spin {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;

    :deep(.ant-spin-container) {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }
  }

  .project-list {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
  }

  .project-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 16px 8px;
  }
}

.project-all {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  color: var(--ui-label);
  font-family: inherit;
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: -2px;
  }

  &.is-active {
    background: var(--ui-accent-soft);

    .project-icon {
      color: var(--ui-accent-text);
    }

    .project-all__title {
      color: var(--ui-accent-text);
    }
  }

  &__text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
  }
}

.project-card {
  margin: 0;
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  box-shadow: none;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease;

  :deep(.ant-card-body) {
    padding: 9px 10px;
  }

  :deep(.ant-card-meta) {
    flex: 1;
    min-width: 0;
  }

  :deep(.ant-card-meta-title) {
    margin-bottom: 1px;
    overflow: hidden;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.ant-card-meta-description) {
    min-width: 0;
  }

  &:hover {
    background: var(--ui-fill-hover);
    border-color: transparent;
    box-shadow: none;
  }

  &.is-active {
    background: var(--ui-accent-soft);
    border-color: transparent;

    :deep(.ant-card-meta-title) {
      color: var(--ui-accent-text);
    }

    .project-icon {
      color: var(--ui-accent-text);
    }
  }
}

.project-card__body {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.project-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--ui-label-2);
  font-size: 15px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 9px;
}

.project-icon--inbox {
  color: var(--ui-orange-text);
}

.project-desc {
  display: block;
  overflow: hidden;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── 右侧：主内容区（纯白卡片） ── */
.main-panel {
  min-width: 0;
  min-height: 0;
  overflow: hidden;

  :deep(.ui-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: 0;
  }
}

.main-head {
  display: flex;
  flex: none;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px 10px;
}

.main-head__left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.back-btn.ant-btn {
  flex: none;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);

  &:hover {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }
}

.main-title-wrap {
  min-width: 0;
}

.main-title {
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.main-desc {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.count-pill {
  flex: none;
  padding: 1px 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 18px;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;

  &--warning {
    color: var(--ui-orange-text);
    background: rgba(183, 99, 0, 0.1);
  }
}

.doc-count {
  flex: none;
  padding: 2px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 20px;
  white-space: nowrap;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

/* ── 工具栏 ── */
.doc-toolbar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 0 18px 12px;
  border-bottom: 1px solid var(--ui-hairline);
}

.doc-toolbar__filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.doc-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.doc-search {
  width: 210px;

  :deep(.ant-input) {
    height: var(--ui-control-height-md);
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn) 0 0 var(--ui-radius-btn);
    box-shadow: none;

    &::placeholder {
      color: var(--ui-placeholder);
    }
  }

  :deep(.ant-input:hover) {
    border-color: var(--ui-accent);
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }

  :deep(.ant-input-group-addon) {
    background: transparent;
  }

  :deep(.ant-input-search-button) {
    height: var(--ui-control-height-md);
    color: var(--ui-label-2);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: 0 var(--ui-radius-btn) var(--ui-radius-btn) 0;
    box-shadow: var(--ui-shadow-control);

    &:hover {
      color: var(--ui-accent-text);
    }
  }
}

.view-switch {
  :deep(.ant-radio-button-wrapper) {
    height: var(--ui-control-height-sm);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: calc(var(--ui-control-height-sm) - 2px);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);

    &:first-child {
      border-radius: var(--ui-radius-btn) 0 0 var(--ui-radius-btn);
    }

    &:last-child {
      border-radius: 0 var(--ui-radius-btn) var(--ui-radius-btn) 0;
    }

    &:hover {
      color: var(--ui-label);
    }

    &::before {
      background: var(--ui-hairline);
    }
  }

  :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) {
    color: var(--ui-label);
    background: var(--ui-control-bg);
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-control);
  }
}

.upload-trigger.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  color: #ffffff;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: var(--ui-accent-fill);
  border: 0;
  border-radius: var(--ui-radius-btn);
  box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    color: #ffffff;
    background: var(--ui-accent-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    color: rgba(255, 255, 255, 0.82);
    background: var(--ui-fill-strong);
    box-shadow: none;
  }
}

.batch-trigger.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 11px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
    border-color: var(--ui-control-border);
  }
}

/* ── 列表 / 网格滚动区 ── */
.media-grid-area,
.media-list-area {
  flex: 1;
  min-height: 0;
  padding: 14px 18px 18px;
  overflow-y: auto;
}

.content-empty {
  padding: 36px 16px;
}

/* ── 网格视图 ── */
.media-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: var(--ui-gap);
}

.media-card {
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    box-shadow: var(--ui-shadow-card-hover);
  }

  :deep(.ant-card-cover) {
    height: 140px;
    overflow: hidden;
  }

  :deep(.ant-card-body) {
    padding: 12px;
  }

  :deep(.ant-card-meta) {
    min-height: 0;
  }

  :deep(.ant-card-actions) {
    background: transparent;
    border-top-color: var(--ui-hairline);
  }
}

.media-preview {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 140px;
  overflow: hidden;
  cursor: pointer;
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .file-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 44px;
  }

  .image-placeholder {
    color: var(--ui-label-3);
  }

  .video-placeholder {
    color: var(--ui-accent-text);
  }

  .document-placeholder {
    color: var(--ui-accent-text);
  }

  .media-checkbox {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 1;
  }
}

.doc-name-link {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 500;
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-text);
  }
}

.doc-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.file-size {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.doc-time {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
}

.doc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 5px 0 0;
}

.status-tags {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
}

.vector-count {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

/* 状态胶囊：语义色统一走 --ui-green-text / --ui-orange-text / --ui-danger-text */
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
  padding: 1px 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 18px;
  white-space: nowrap;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  .status-dot {
    flex: none;
    width: 6px;
    height: 6px;
    background: currentColor;
    border-radius: 50%;
  }

  &.is-success {
    color: var(--ui-green-text);
    background: rgba(31, 122, 54, 0.1);
  }

  &.is-warning {
    color: var(--ui-orange-text);
    background: rgba(183, 99, 0, 0.1);
  }

  &.is-danger {
    color: var(--ui-danger-text);
    background: rgba(215, 0, 21, 0.08);
  }

  &.is-accent {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);

    .status-dot {
      animation: status-pulse 1.4s var(--ui-ease-press) infinite;
    }
  }

  &.is-neutral {
    color: var(--ui-label-2);
  }
}

@keyframes status-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }

  50% {
    opacity: 0.35;
    transform: scale(0.82);
  }
}

.danger-link {
  color: var(--ui-danger-text);
  cursor: pointer;
}

.danger-text {
  color: var(--ui-danger-text);
}

/* ── 列表视图 ── */
.media-list-area {
  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: transparent;
  }

  :deep(.ant-table-thead > tr > th) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);

    &::before {
      background: var(--ui-hairline);
    }
  }

  :deep(.ant-table-tbody > tr > td) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr:hover > td),
  :deep(.ant-table-tbody > tr.ant-table-row:hover > td) {
    background: var(--ui-fill-hover);
  }

  :deep(.ant-table-tbody > tr) {
    cursor: pointer;
  }

  :deep(.ant-table-placeholder) {
    background: transparent;
    border-bottom: 0;
  }

  :deep(.ant-pagination) {
    margin: 14px 0 0;
  }
}

/* ── 未进项目时的引导 ── */
.main-overview {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 24px 16px;
  text-align: center;

  .overview-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 56px;
    margin-bottom: 16px;
    color: var(--ui-label-3);
    font-size: 24px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
  }

  .overview-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    letter-spacing: -0.015em;
  }

  .overview-desc {
    max-width: 360px;
    margin: 6px 0 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 上传抽屉内容 ── */
.upload-panel {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.upload-field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 500;
  }
}

.upload-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 28px 16px;
  text-align: center;
  cursor: pointer;
  background: var(--ui-surface-subtle);
  border: 1px dashed var(--ui-control-border);
  border-radius: var(--ui-radius-tile);
  transition:
    border-color var(--ui-dur-fast) ease,
    background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-control-bg-hover);
    border-color: var(--ui-accent);
  }

  &.is-busy {
    pointer-events: none;
    opacity: 0.7;
  }

  &__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--ui-accent-text);
    font-size: 18px;
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__hint {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }
}

.upload-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 批量操作抽屉内容 ── */
.batch-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.batch-section {
  display: flex;
  flex-direction: column;
  gap: 10px;

  &__title {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.02em;
  }
}

.batch-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.batch-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.batch-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  &__item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: 10px;
  }

  &__name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__status {
    flex: none;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-micro);
  }
}

/* ── 文档详情抽屉内容 ── */
.preview-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
}

.preview-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.preview-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;

  &__spacer {
    flex: 1;
  }
}

.preview-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);

  .meta-divider {
    color: var(--ui-label-3);
  }
}

.drawer-section-label {
  margin: 4px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.preview-body {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .image-preview-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 260px;
    padding: 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);

    .preview-image {
      max-width: 100%;
      max-height: 56vh;
      object-fit: contain;
      border-radius: var(--ui-radius-sm);
      box-shadow: var(--ui-shadow-card);
    }
  }

  .preview-image-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px 16px;
    color: var(--ui-label-3);
    text-align: center;

    p {
      margin: 0;
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
    }
  }

  .preview-image-placeholder--failed {
    width: 100%;
    min-height: 240px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  .placeholder-icon {
    color: var(--ui-label-3);
    font-size: 40px;
    line-height: 1;
  }

  .pdf-preview-wrapper {
    width: 100%;
    height: 56vh;
    min-height: 320px;
    overflow: hidden;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  .preview-iframe {
    width: 100%;
    height: 100%;
    border: none;
  }

  .text-preview-wrapper,
  .office-preview-wrapper {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .text-content {
      max-height: 52vh;
      padding: 14px;
      overflow: auto;
      background: var(--ui-surface-subtle);
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-tile);

      pre {
        margin: 0;
        color: var(--ui-label);
        font-family: var(--ui-font-family);
        font-size: var(--ui-font-body);
        line-height: 1.6;
        white-space: pre-wrap;
        word-wrap: break-word;
      }
    }

    .no-content-placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 36px 16px;
      text-align: center;

      p {
        margin: 0;
        color: var(--ui-label);
        font-size: var(--ui-font-body);
      }

      .placeholder-hint {
        color: var(--ui-label-2);
        font-size: var(--ui-font-caption);
      }
    }
  }

  .other-preview-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 260px;
    padding: 14px;

    .file-info-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 32px 24px;
      text-align: center;

      h3 {
        margin: 0;
        color: var(--ui-label);
        font-size: var(--ui-font-section-title);
        font-weight: var(--ui-font-section-title-weight);
        word-break: break-all;
      }
    }

    .file-info-size {
      margin: 0;
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
    }

    .file-info-status {
      margin: 0;
    }
  }
}

.ocr-result-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.ocr-field {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}

.ocr-label {
  color: var(--ui-label-2);
  font-weight: 500;
}

.ocr-text {
  color: var(--ui-label);
}

.ocr-retry-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.preview-failure-hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.card-generation-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .section-header__title {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  .status-info {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .status-item {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .status-icon-error {
    color: var(--ui-danger-text);
    font-size: 15px;
  }

  .status-text {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  .generated-cards-alert {
    margin-bottom: 10px;
    border-radius: var(--ui-radius-tile);
  }

  .generated-cards-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;

    .generated-card-item {
      cursor: pointer;
      border-radius: var(--ui-radius-tile);
      transition:
        box-shadow var(--ui-dur-fast) ease,
        transform var(--ui-dur-popover) var(--ui-ease-spring);

      &:hover {
        transform: translateY(-1px);
        box-shadow: var(--ui-shadow-card-hover);
      }
    }
  }

  .generated-card-title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 500;
  }

  .generated-card-content {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  .generated-card-tags {
    margin-top: 8px;
  }
}

.modal-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 响应式 ── */
@media (max-width: 1100px) {
  .media-panel-page {
    height: auto;
    min-height: 0;

    .library-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .project-panel,
    .main-panel {
      max-height: 620px;
    }

    .main-overview {
      min-height: 300px;
    }
  }
}

@media (max-width: 768px) {
  .doc-toolbar {
    padding: 0 12px 10px;
  }

  .main-head {
    padding: 12px 12px 8px;
  }

  .media-grid-area,
  .media-list-area {
    padding: 12px;
  }

  .doc-search {
    width: 100%;
  }

  .doc-toolbar__actions {
    width: 100%;
    justify-content: flex-end;
  }

  .preview-toolbar__spacer {
    flex-basis: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-pill.is-accent .status-dot {
    animation: none;
  }
}
</style>
