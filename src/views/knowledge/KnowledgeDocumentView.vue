<template>
  <div class="media-panel-page admin-page">
    <PageTitle description="创建项目，上传文档和图片，自动解析向量化">
      <template #extra>
        <a-button type="primary" :disabled="isPlatformMode" @click="openNewCategoryModal">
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
      <!-- 左侧：资料项目面板 -->
      <aside class="project-panel panel-card">
        <div class="panel-head">
          <div class="panel-head__text">
            <h3 class="panel-title">资料项目</h3>
            <p class="panel-sub">按项目归档资料，点击进入</p>
          </div>
          <span v-if="categories.length" class="panel-count">{{ categories.length }}</span>
        </div>

        <a-spin :spinning="loading" class="project-spin">
          <div v-if="categories.length > 0 || unclassifiedCount !== 0" class="project-list">
            <a-card
              v-for="category in categories"
              :key="category.id"
              class="project-card"
              :class="{ 'is-active': currentCategoryId === category.id && !unclassifiedMode }"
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
      </aside>

      <!-- 右侧：主内容卡 -->
      <section class="main-panel panel-card">
        <!-- 分类详情视图 -->
        <template v-if="currentCategoryId || unclassifiedMode">
          <div class="main-head">
            <div class="main-head__left">
              <a-button type="text" size="small" class="back-btn" @click="backToCategories">
                <template #icon><ArrowLeftOutlined /></template>
                返回
              </a-button>
              <div class="main-title-wrap">
                <h3 class="main-title">{{ unclassifiedMode ? '未归类' : getCategoryName(currentCategoryId) }}</h3>
                <p class="main-desc">
                  {{ unclassifiedMode ? '没归到任何项目的资料，在这里重新归类或向量化' : (currentCategory?.description || '暂无描述') }}
                </p>
              </div>
              <a-tag v-if="unclassifiedMode" color="orange">{{ pagination.total }} 份</a-tag>
            </div>
            <span class="doc-count">共 {{ pagination.total }} 份资料</span>
          </div>

          <!-- 视图切换/标签筛选/搜索原先分挂卡外 header 和卡片 #extra 两处，合并成一个 FilterBar -->
          <filter-bar>
            <a-select
              v-model:value="selectedTag"
              placeholder="按标签筛选"
              style="width: 160px"
              allow-clear
              @change="loadDocuments"
            >
              <a-select-option v-for="tag in tags" :key="tag.name" :value="tag.name">
                <a-tag :color="tag.color" style="margin-right: 0">{{ tag.name }}</a-tag>
              </a-select-option>
            </a-select>
            <a-input-search v-model:value="searchText" placeholder="搜索文件" style="width: 200px" @search="loadDocuments" />
            <a-radio-group v-model:value="viewMode" size="small">
              <a-radio-button value="grid">网格</a-radio-button>
              <a-radio-button value="list">列表</a-radio-button>
            </a-radio-group>
            <template #actions>
              <a-space>
                <template v-if="selectedIds.length > 0">
                  <a-button size="small" :disabled="isPlatformMode" @click="showBatchCategoryModal">
                    设置项目
                  </a-button>
                  <a-button size="small" :disabled="isPlatformMode" @click="showBatchTagModal">
                    设置标签
                  </a-button>
                  <a-button danger size="small" :disabled="isPlatformMode" @click="batchDelete">
                    删除选中 ({{ selectedIds.length }})
                  </a-button>
                </template>
                <!-- 未归类这一档不许上传：新行必须有项目可落，handleBatchUpload 在
                     currentCategoryId 为空时是直接 return false 的，摆着等于一根按了没反应的手指头 -->
                <a-select
                  v-if="uploadSites.length"
                  v-model:value="uploadSiteId"
                  placeholder="上传到站点"
                  style="width: 150px"
                  :disabled="isPlatformMode"
                >
                  <a-select-option v-for="site in uploadSites" :key="site.id" :value="site.id">
                    {{ site.name }}{{ site.primary ? '（主站）' : '' }}
                  </a-select-option>
                </a-select>
                <a-upload
                  v-if="!unclassifiedMode"
                  :showUploadList="false"
                  :multiple="true"
                  :beforeUpload="handleBatchUpload"
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                >
                  <a-button type="primary" :loading="uploading" :disabled="isPlatformMode">
                    <template #icon><UploadOutlined /></template>
                    批量上传
                  </a-button>
                </a-upload>
              </a-space>
            </template>
          </filter-bar>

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
                      <a-typography-paragraph :ellipsis="{ rows: 1 }" :content="file.originalName || file.fileName" style="margin: 0; font-size: var(--admin-font-size-dense)" />
                    </template>
                    <template #description>
                      <span class="file-size">{{ formatFileSize(file.fileSize) }}</span>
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
                        <a-tag :color="getParseStatusColor(file.parseStatus)" size="small">
                          解析: {{ getParseStatusText(file.parseStatus) }}
                        </a-tag>
                        <a-tag v-if="file.vectorStatus" :color="getVectorStatusColor(file.vectorStatus)" size="small">
                          向量: {{ getVectorStatusText(file.vectorStatus) }}
                        </a-tag>
                        <span v-if="vectorCountText(file)" class="vector-count">{{ vectorCountText(file) }}</span>
                      </div>
                    </template>
                  </a-card-meta>
                  <template #actions>
                    <a @click="previewMediaFile(file)">预览</a>
                    <a @click="downloadMediaFile(file)">下载</a>
                    <a-popconfirm title="确认删除？" @confirm="deleteMediaFile(file.id)">
                      <span style="color: var(--admin-danger-text)">删除</span>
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

          <!-- 列表视图 -->
          <div v-else class="media-list-area">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="mediaColumns"
            :data-source="filteredFiles"
            :pagination="tablePagination"
            :loading="loading"
            row-key="id"
            :row-selection="{ selectedRowKeys: selectedIds, onChange: (keys: any) => selectedIds = keys }"
            @change="handleTableChange"
          >
            <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这个项目没资料」，
                 「读不到」与「真的没有」必须由后端答，界面不改写。
                 这里不摆新建按钮：这一屏的入口是「批量上传」那个文件选择框，未归类那一档本来就不许上传。 -->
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
                  <span>{{ record.originalName || record.fileName }}</span>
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
                <a-tag v-if="record.parseStatus" :color="getParseStatusColor(record.parseStatus)">
                  {{ getParseStatusText(record.parseStatus) }}
                </a-tag>
                <span v-else>-</span>
              </template>
              <template v-if="column.key === 'vectorStatus'">
                <template v-if="record.vectorStatus">
                  <a-tag :color="getVectorStatusColor(record.vectorStatus)">
                    {{ getVectorStatusText(record.vectorStatus) }}
                  </a-tag>
                  <div v-if="vectorCountText(record)" class="vector-count">{{ vectorCountText(record) }}</div>
                </template>
                <span v-else>-</span>
              </template>
              <template v-if="column.key === 'createdAt'">
                {{ formatAbsoluteTime(record.createdAt) }}
              </template>
              <template v-if="column.key === 'action'">
                <a-space size="small">
                  <a-button type="link" size="small" @click="previewMediaFile(record)">预览</a-button>
                  <a-button type="link" size="small" @click="downloadMediaFile(record)">下载</a-button>
                  <a-button
                    v-if="record.vectorStatus === 'FAILED' || record.vectorStatus === 'PARTIAL'"
                    type="link"
                    size="small"
                    @click="reVectorize(record.id)"
                  >
                    重新向量化
                  </a-button>
                  <a-popconfirm title="确认删除？" @confirm="deleteMediaFile(record.id)">
                    <a-button type="link" size="small" danger>删除</a-button>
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
      </section>
    </div>

    <!-- 新建项目弹窗 -->
    <a-modal v-model:open="showNewCategoryModal" title="新建项目" @ok="createCategory">
      <a-input v-model:value="newCategoryName" placeholder="请输入项目名称" @pressEnter="createCategory" />
    </a-modal>

    <!-- 文档预览弹窗 -->
    <a-modal
      v-model:open="docPreviewVisible"
      :footer="null"
      :width="previewModalWidth"
      :body-style="{ padding: 0 }"
      centered
      class="doc-preview-modal"
    >
      <div v-if="previewLoading" class="preview-loading">
        <a-spin size="large" tip="加载中..." />
      </div>
      <div v-else class="preview-container">
        <div class="preview-header">
          <div class="preview-title-section">
            <FileTextOutlined class="preview-icon" />
            <div class="preview-title-info">
              <h3 class="preview-filename">{{ previewDocData?.originalName || previewMediaData?.originalName }}</h3>
              <div class="preview-meta">
                <span>{{ formatFileSize(previewDocData?.fileSize || previewMediaData?.fileSize) }}</span>
                <span class="meta-divider">·</span>
                <span>{{ previewDocData?.fileType || getFileExt(previewDocData?.originalName || previewMediaData?.originalName) }}</span>
                <span class="meta-divider">·</span>
                <span>{{ formatAbsoluteTime(previewDocData?.createdAt || previewMediaData?.createdAt) }}</span>
              </div>
            </div>
          </div>
          <div class="preview-actions">
            <a-space>
              <a-button v-if="hasPrevDoc" @click="prevDocument" :disabled="previewLoading">
                <template #icon><LeftOutlined /></template>
                上一个
              </a-button>
              <a-button v-if="hasNextDoc" @click="nextDocument" :disabled="previewLoading">
                下一个
                <template #icon><RightOutlined /></template>
              </a-button>
              <a-button 
                type="primary" 
                @click="startGenerateCards" 
                :loading="cardGenerating" :disabled="cardGenerating"
              >
                <template #icon><FileSearchOutlined /></template>
                {{ cardGenerating ? '生成中...' : '生成知识卡片' }}
              </a-button>
              <a-button type="primary" @click="downloadCurrentDoc">
                <template #icon><DownloadOutlined /></template>
                下载
              </a-button>
              <a-button @click="closePreviewModal">
                关闭
              </a-button>
            </a-space>
          </div>
        </div>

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
              <div v-else class="preview-image-placeholder">
                <PictureOutlined style="font-size: 64px; color: var(--admin-border-soft)" />
                <p style="margin-top: 12px; color: var(--admin-text-muted)">图片加载失败</p>
                <a-button size="small" style="margin-top: 8px" @click="retryPreviewFile">重试加载</a-button>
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
            <div v-else-if="previewMediaData?.ocrStatus === 'ANALYZING'" class="ocr-result-section">
              <a-spin tip="图片分析中..." />
            </div>
            <div v-else-if="previewMediaData?.ocrStatus === 'FAILED'" class="ocr-result-section">
              <span style="color: var(--admin-danger-text)">图片分析失败</span>
              <div style="margin-top: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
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
              <div v-else class="preview-image-placeholder">
                <FileTextOutlined style="font-size: 64px; color: var(--admin-border-soft)" />
                <p style="margin-top: 12px; color: var(--admin-text-muted)">文件加载失败</p>
                <a-button size="small" style="margin-top: 8px" @click="retryPreviewFile">重试加载</a-button>
              </div>
            </div>
          </template>

          <template v-else-if="currentPreviewType === 'text'">
            <div class="text-preview-wrapper">
              <div v-if="previewDocData?.content" class="text-content">
                <pre>{{ previewDocData.content }}</pre>
              </div>
              <div v-else class="no-content-placeholder">
                <FileTextOutlined style="font-size: 48px; color: var(--admin-border-soft); margin-bottom: 16px" />
                <p>暂无文本内容</p>
                <p style="font-size: var(--admin-font-size-caption); color: var(--admin-text-muted)">文档可能还未解析或不支持文本提取</p>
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
                <a-alert message="文本预览" type="info" show-icon style="margin-bottom: 16px">
                  <template #description>
                    以下为文档解析后的文本内容，仅供快速预览。如需完整格式，请下载原文件。
                  </template>
                </a-alert>
              </div>
              <div v-if="previewDocData?.content" class="text-content">
                <pre>{{ previewDocData.content }}</pre>
              </div>
              <div v-else class="no-content-placeholder">
                <FileTextOutlined style="font-size: 48px; color: var(--admin-border-soft); margin-bottom: 16px" />
                <p>暂无解析内容</p>
                <p style="font-size: var(--admin-font-size-caption); color: var(--admin-text-muted)">
                  <span v-if="previewDocData?.parseStatus === 'PENDING' || previewDocData?.parseStatus === 'PARSING'">
                    文档正在解析中，请稍后再试
                  </span>
                  <span v-else>文档可能还未解析或解析失败</span>
                </p>
                <a-space style="margin-top: 16px">
                  <a-button size="small" :loading="reparsing" :disabled="reparsing" @click="reparseCurrentDoc">重新解析文档</a-button>
                  <a-button type="primary" @click="downloadCurrentDoc">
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
                <FileTextOutlined style="font-size: 64px; color: var(--admin-text-muted); margin-bottom: 24px" />
                <h3>{{ previewDocData?.originalName || previewMediaData?.originalName }}</h3>
                <p style="color: var(--admin-text-muted); margin: 8px 0">
                  {{ formatFileSize(previewDocData?.fileSize || previewMediaData?.fileSize) }}
                </p>
                <p v-if="previewDocData?.parseStatus" style="margin-bottom: 16px">
                  <a-tag :color="getParseStatusColor(previewDocData.parseStatus)">
                    解析状态: {{ getParseStatusText(previewDocData.parseStatus) }}
                  </a-tag>
                </p>
                <a-button type="primary" size="large" @click="downloadCurrentDoc">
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
              <h4>
                <FileSearchOutlined />
                知识卡片生成
              </h4>
              <a-tag :color="getCardGenerationStatusColor(cardGenerationStatus)">
                {{ getCardGenerationStatusText(cardGenerationStatus) }}
              </a-tag>
            </div>

            <!-- 生成状态 -->
            <div v-if="cardGenerationStatus && cardGenerationStatus !== 'COMPLETED'" class="status-info">
              <a-spin v-if="cardGenerating" size="small" style="margin-bottom: 12px" />
              <div v-if="cardGenerationMessage" class="status-item">
                <span class="status-text">{{ cardGenerationMessage }}</span>
              </div>
              <div v-if="cardGenerationError" class="status-item">
                <ExclamationCircleOutlined class="status-icon-error" />
                <span class="status-text" style="color: var(--admin-danger-text)">{{ cardGenerationError }}</span>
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
                style="margin-bottom: 16px"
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
                    <a-typography-paragraph :ellipsis="{ rows: 1 }" style="margin: 0; font-weight: 500">
                      {{ card.title }}
                    </a-typography-paragraph>
                  </template>
                  <a-typography-paragraph :ellipsis="{ rows: 2 }" style="margin: 0; font-size: var(--admin-font-size-dense); color: var(--admin-text-secondary)">
                    {{ card.content }}
                  </a-typography-paragraph>
                  <div v-if="card.tagList && card.tagList.length" style="margin-top: 8px">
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
    </a-modal>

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
        <p style="color: var(--admin-text-muted); font-size: var(--admin-font-size-caption)">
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
        <p style="color: var(--admin-text-muted); font-size: var(--admin-font-size-caption)">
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
import FilterBar from '../../components/FilterBar.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import DataTable from '../../components/DataTable.vue'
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
  const result = documents.value as any[]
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
  if (!currentCategoryId.value && !unclassifiedMode.value) return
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
    // 二选一：「未归类」那一档走后端 isNull(category_id)，不许两头都传
    if (unclassifiedMode.value) {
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
  unclassifiedMode.value = false
  currentCategoryId.value = categoryId
  selectedIds.value = []
  pagination.value.page = 1
  loadDocuments()
}

function enterUnclassified() {
  currentCategoryId.value = null
  unclassifiedMode.value = true
  selectedIds.value = []
  pagination.value.page = 1
  loadDocuments()
}

function backToCategories() {
  unclassifiedMode.value = false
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

  :deep(.page-title) {
    flex: none;
  }

  /* 前置条件这一条是状态不是解释文字（SPEC-UI-11 B 类），保留常驻；套上信息底色让它有出处 */
  .scope-hint {
    margin: 0 0 16px;
    padding: 10px 14px;
    background: var(--admin-info-bg);
    border: 1px solid var(--admin-info-line);
    border-radius: 12px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-dense);
    line-height: 20px;
  }
}

.library-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 272px minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
  min-height: 0;
}

.panel-card {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

/* ── 左侧：资料项目 ── */
.project-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 16px 12px 12px;
  overflow: hidden;

  .panel-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 0 4px 12px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--admin-border-soft);
  }

  .panel-title {
    margin: 0;
    font-family: var(--admin-font-family);
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    line-height: 22px;
    color: var(--admin-text-primary);
  }

  .panel-sub {
    margin: 2px 0 0;
    font-size: var(--admin-font-size-caption);
    line-height: 18px;
    color: var(--admin-text-muted);
  }

  .panel-count {
    flex: none;
    min-width: 22px;
    padding: 0 6px;
    border: 1px solid var(--admin-border-soft);
    border-radius: 99px;
    background: var(--admin-surface-subtle);
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 20px;
    text-align: center;
    font-variant-numeric: var(--admin-font-nums);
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
    gap: 4px;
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

.project-card {
  margin: 0;
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  box-shadow: none;
  transition: background 0.18s ease, border-color 0.18s ease;

  :deep(.ant-card-body) {
    padding: 10px;
  }

  :deep(.ant-card-meta) {
    flex: 1;
    min-width: 0;
  }

  :deep(.ant-card-meta-title) {
    margin-bottom: 2px;
    font-family: var(--admin-font-family);
    font-size: var(--admin-font-size-body);
    font-weight: 600;
    line-height: 20px;
    color: var(--admin-text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.ant-card-meta-description) {
    min-width: 0;
  }

  &:hover {
    background: var(--admin-fill-hover);
    border-color: var(--admin-border-soft);
    box-shadow: none;
  }

  &.is-active {
    background: var(--admin-primary-soft);
    border-color: var(--admin-primary-line);

    .project-icon {
      color: var(--admin-primary);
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
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 8px;
  background: var(--admin-surface-subtle);
  color: var(--admin-text-secondary);
  font-size: 16px;
}

.project-icon--inbox {
  color: var(--admin-burn-text);
}

.project-desc {
  display: block;
  font-size: var(--admin-font-size-caption);
  line-height: 18px;
  color: var(--admin-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── 右侧：主内容 ── */
.main-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 16px 20px 16px;
  overflow: hidden;
}

.main-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
}

.main-head__left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.back-btn {
  flex: none;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
}

.main-title-wrap {
  min-width: 0;
}

.main-title {
  margin: 0;
  font-family: var(--admin-font-family);
  font-size: var(--admin-font-size-title);
  font-weight: 600;
  line-height: 22px;
  color: var(--admin-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.main-desc {
  margin: 2px 0 0;
  font-size: var(--admin-font-size-caption);
  line-height: 18px;
  color: var(--admin-text-muted);
}

.doc-count {
  flex: none;
  padding: 2px 10px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 99px;
  background: var(--admin-surface-subtle);
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
  font-variant-numeric: var(--admin-font-nums);
  white-space: nowrap;
}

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
    border: 1px solid var(--admin-border-soft);
    border-radius: 16px;
    background: var(--admin-surface-subtle);
    color: var(--admin-text-muted);
    font-size: 24px;
  }

  .overview-title {
    margin: 0;
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    color: var(--admin-text-primary);
  }

  .overview-desc {
    margin: 6px 0 0;
    max-width: 360px;
    font-size: var(--admin-font-size-dense);
    line-height: 20px;
    color: var(--admin-text-muted);
  }
}

.content-empty {
  padding: 36px 16px;
}

/* 主卡内部滚动：资料多时在卡片内翻，不把整页撑出屏 */
.media-grid-area,
.media-list-area {
  flex: 1;
  min-height: 0;
  margin-top: 12px;
  padding-right: 2px;
  overflow-y: auto;
}

/* ── 网格视图 ── */
.media-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 14px;
}

.media-card {
  margin: 0;
  overflow: hidden;
  border-radius: 12px;

  :deep(.ant-card-cover) {
    height: 148px;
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
    border-top-color: var(--admin-border-soft);
  }
}

.file-size {
  font-size: var(--admin-font-size-caption);
}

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

@media (max-width: 960px) {
  .library-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.media-preview {
  height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--admin-border-soft);
  position: relative;
  cursor: pointer;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .file-placeholder {
    font-size: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .image-placeholder {
    color: var(--admin-text-muted);
  }

  .video-placeholder {
    color: var(--admin-ai-text);
  }

  .document-placeholder {
    color: var(--admin-primary);
  }

  .media-checkbox {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 1;
  }
}

.document-preview {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;

  p {
    margin: 0 0 16px 0;
    font-size: var(--admin-font-size-title);
    color: var(--admin-text-secondary);
  }
}

.status-tags {
  margin-top: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.vector-count {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.doc-tags {
  margin: 4px 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.related-cards-section {
  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;

    h4 {
      margin: 0;
      font-size: var(--admin-font-size-title);
      font-weight: 600;
      color: var(--admin-text-primary);
    }
  }

  .related-cards-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .related-card-item {
    cursor: pointer;
    transition: all 0.3s;

    &:hover {
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
      transform: translateY(-1px);
    }

    .card-meta-tags {
      margin-top: 8px;
    }
  }
}

.preview-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 400px;
}

.preview-container {
  display: flex;
  flex-direction: column;
  max-height: 85vh;
  overflow: hidden;
}

.preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid var(--admin-border-soft);
  background: var(--admin-surface-subtle);

  .preview-title-section {
    display: flex;
    align-items: center;
    gap: 12px;

    .preview-icon {
      font-size: 28px;
      color: var(--admin-primary);
    }

    .preview-title-info {
      .preview-filename {
        margin: 0 0 4px 0;
        font-size: var(--admin-font-size-title);
        font-weight: 600;
        color: var(--admin-text-primary);
        max-width: 400px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .preview-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: var(--admin-font-size-caption);
        color: var(--admin-text-muted);

        .meta-divider {
          color: var(--admin-border-soft);
        }
      }
    }
  }
}

.preview-body {
  flex: 1;
  overflow: auto;
  background: var(--admin-surface);

  .image-preview-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 400px;
    padding: 24px;
    background: var(--admin-surface-subtle);

    .preview-image {
      max-width: 100%;
      max-height: 70vh;
      object-fit: contain;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    }

    .preview-image-placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 48px;

      p {
        margin: 12px 0 0 0;
        color: var(--admin-text-muted);
      }
    }
  }

  .pdf-preview-wrapper {
    height: 75vh;
    width: 100%;

    .preview-iframe {
      width: 100%;
      height: 100%;
      border: none;
    }
  }

  .text-preview-wrapper,
  .office-preview-wrapper {
    padding: 24px;

    .text-content {
      background: var(--admin-surface-subtle);
      border: 1px solid var(--admin-border-soft);
      border-radius: 4px;
      padding: 16px;
      max-height: 60vh;
      overflow: auto;

      pre {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        font-size: var(--admin-font-size-body);
        line-height: 1.6;
        color: var(--admin-text-primary);
        white-space: pre-wrap;
        word-wrap: break-word;
      }
    }

    .no-content-placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 48px;
      text-align: center;

      p {
        margin: 0 0 4px 0;
        font-size: var(--admin-font-size-body);
        color: var(--admin-text-secondary);
      }
    }
  }

  .office-preview-wrapper {
    .office-preview-header {
      margin-bottom: 16px;
    }
  }

  .other-preview-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 400px;
    padding: 24px;

    .file-info-card {
      text-align: center;
      padding: 48px;

      h3 {
        margin: 0 0 8px 0;
        font-size: var(--admin-font-size-title);
        color: var(--admin-text-primary);
        word-break: break-all;
      }

      p {
        margin: 0;
      }
    }
  }
}

@media (max-width: 768px) {
  .preview-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;

    .preview-title-section {
      .preview-title-info {
        .preview-filename {
          max-width: 250px;
        }
      }
    }

    .preview-actions {
      width: 100%;
      
      :deep(.ant-space) {
        width: 100%;
        flex-wrap: wrap;
      }
    }
  }
}

.ocr-result-section {
  padding: 16px 24px;
  background: var(--admin-surface-subtle);
  border-top: 1px solid var(--admin-border-soft);
}
.ocr-field {
  margin-bottom: 8px;
  font-size: var(--admin-font-size-body);
  line-height: 1.6;
}
.ocr-label {
  font-weight: 500;
  color: var(--admin-text-secondary);
}
.ocr-text {
  color: var(--admin-text-primary);
}

.card-generation-section {
  border-top: 1px solid var(--admin-border-soft);
  background: var(--admin-surface-subtle);

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;

    h4 {
      margin: 0;
      font-size: var(--admin-font-size-title);
      font-weight: 600;
      color: var(--admin-text-primary);
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }

  .status-info {
    margin-bottom: 16px;

    .status-item {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;

      .status-icon-success {
        color: var(--admin-success-text);
        font-size: 16px;
      }

      .status-icon-error {
        color: var(--admin-danger-text);
        font-size: 16px;
      }

      .status-text {
        font-size: var(--admin-font-size-body);
        color: var(--admin-text-secondary);
      }
    }
  }

  .generated-cards-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;

    .generated-card-item {
      cursor: pointer;
      transition: all 0.3s;

      &:hover {
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
        transform: translateY(-1px);
      }
    }
  }
}
</style>