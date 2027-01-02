<template>
  <div class="article-edit-page">
    <a-spin :spinning="loading">
      <header class="edit-toolbar">
        <div class="edit-toolbar__left">
          <button type="button" class="icon-btn" aria-label="返回" title="返回" @click="goBack">
            <ArrowLeftOutlined />
          </button>
          <div class="edit-heading">
            <input
              v-model="articleForm.title"
              class="title-input"
              placeholder="未命名文章"
              :maxlength="100"
              aria-label="文章标题"
            />
            <span class="title-count">{{ articleForm.title.length }}/100</span>
            <span class="status-pill" :class="`is-${statusTone}`">
              <span class="status-dot"></span>
              {{ statusText }}
            </span>
            <Transition name="fade">
              <span v-if="saveStateText" class="save-state">{{ saveStateText }}</span>
            </Transition>
          </div>
        </div>
        <div class="edit-toolbar__actions">
          <button type="button" class="tool-btn" @click="asideCollapsed = !asideCollapsed">
            {{ asideCollapsed ? '显示辅助栏' : '专注写作' }}
          </button>
          <button type="button" class="tool-btn" @click="aiDrawerOpen = true">
            <BulbOutlined />
            AI 助手
          </button>
          <a-dropdown :disabled="isPlatformMode">
            <button type="button" class="tool-btn" :disabled="isPlatformMode">
              更多操作
              <DownOutlined />
            </button>
            <template #overlay>
              <a-menu>
                <a-menu-item key="preview" @click="handlePreview">
                  <EyeOutlined /> 预览文章
                </a-menu-item>
                <a-menu-divider v-if="articleForm.status === 'approved'" />
                <a-menu-item key="publish" v-if="articleForm.status === 'approved'" @click="handlePublish">
                  <RocketOutlined /> 发布文章
                </a-menu-item>
                <a-menu-divider v-if="isEdit" />
                <a-menu-item key="delete" v-if="isEdit" @click="handleDelete" danger>
                  <DeleteOutlined /> 删除文章
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <button
            type="button"
            class="tool-btn"
            :disabled="isPlatformMode || savingDraft"
            @click="handleSaveDraft"
          >
            <LoadingOutlined v-if="savingDraft" spin />
            <CheckOutlined v-else-if="saveOk" />
            <SaveOutlined v-else />
            保存草稿
          </button>
          <button
            type="button"
            class="tool-btn tool-btn--primary"
            :disabled="isPlatformMode || submittingReview"
            @click="handleSubmitReview"
          >
            <LoadingOutlined v-if="submittingReview" spin />
            提交审核
          </button>
        </div>
      </header>

      <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
      <p class="scope-hint">{{ scopeNotice }}</p>

      <div class="edit-layout" :class="{ 'is-focus': asideCollapsed }">
        <main class="edit-main">
          <UiCard class="editor-card" padding="md">
            <a-form layout="vertical" :model="articleForm">
              <a-form-item label="文章摘要">
                <a-textarea
                  v-model:value="articleForm.summary"
                  placeholder="请输入文章摘要，建议150-200字"
                  :rows="3"
                  :maxlength="500"
                  show-count
                />
              </a-form-item>

              <a-form-item id="article-content-field" label="文章内容" required>
                <div class="editor-container">
                  <div class="editor-toolbar">
                    <button type="button" class="md-btn" title="加粗" @click="formatText('bold')">
                      <BoldOutlined />
                    </button>
                    <button type="button" class="md-btn" title="斜体" @click="formatText('italic')">
                      <ItalicOutlined />
                    </button>
                    <button type="button" class="md-btn" title="下划线" @click="formatText('underline')">
                      <UnderlineOutlined />
                    </button>
                    <span class="md-sep"></span>
                    <button type="button" class="md-btn md-btn--text" @click="formatText('h1')">H1</button>
                    <button type="button" class="md-btn md-btn--text" @click="formatText('h2')">H2</button>
                    <button type="button" class="md-btn md-btn--text" @click="formatText('h3')">H3</button>
                    <span class="md-sep"></span>
                    <button type="button" class="md-btn" title="无序列表" @click="formatText('ul')">
                      <UnorderedListOutlined />
                    </button>
                    <button type="button" class="md-btn" title="有序列表" @click="formatText('ol')">
                      <OrderedListOutlined />
                    </button>
                    <span class="md-sep"></span>
                    <button type="button" class="md-btn" title="插入图片" @click="handleInsertImage">
                      <PictureOutlined />
                    </button>
                    <button type="button" class="md-btn" title="插入视频" @click="showVideoModal = true">
                      <VideoCameraOutlined />
                    </button>
                    <button
                      type="button"
                      class="md-btn md-btn--text"
                      :disabled="isPlatformMode || !isEdit || backfillingImages"
                      @click="handleBackfillImages"
                    >
                      <LoadingOutlined v-if="backfillingImages" spin />
                      自动配图
                    </button>
                    <button type="button" class="md-btn" title="插入链接" @click="handleInsertLink">
                      <LinkOutlined />
                    </button>
                    <span class="md-sep"></span>
                    <button type="button" class="md-btn" title="预览" @click="handlePreview">
                      <EyeOutlined />
                    </button>
                    <button type="button" class="md-btn" title="全屏" @click="handleFullscreen">
                      <FullscreenOutlined />
                    </button>
                  </div>
                  <textarea
                    ref="contentEl"
                    v-model="articleForm.content"
                    class="editor-textarea"
                    placeholder="请输入文章内容..."
                    rows="25"
                  ></textarea>
                </div>
              </a-form-item>
            </a-form>
          </UiCard>

          <UiCard class="cover-card" padding="md">
            <template #header>
              <div class="section-heading">
                <h3 class="section-title">封面图片</h3>
                <p class="section-sub">建议尺寸：1200x600px</p>
              </div>
            </template>
            <div id="article-cover-field" class="cover-field">
              <!-- GEN-09：没封面不等发布才暴露；生成链路落下的稿子在这里直接看见当前封面/黄条 -->
              <div v-if="articleForm.coverImage" class="cover-preview">
                <img :src="articleForm.coverImage" alt="封面" />
              </div>
              <a-alert v-if="isEdit && !articleForm.coverImage" type="warning" show-icon
                message="这篇还没有封面，发布门禁会拦下"
                description="可以上传，或点下面「AI 补封面」按正文生成一张" style="margin-bottom: 8px" />
              <a-button v-if="isEdit && !articleForm.coverImage" size="small" :loading="generatingCover"
                :disabled="isPlatformMode" @click="handleGenerateCover">
                <PictureOutlined /> AI 补封面
              </a-button>
              <a-upload
                v-model:file-list="coverFileList"
                list-type="picture-card"
                :before-upload="beforeUpload"
                :max-count="1"
                accept="image/*"
              >
                <div class="cover-upload-trigger">
                  <PlusOutlined />
                  <div>上传封面</div>
                </div>
              </a-upload>
              <div class="form-tip">建议尺寸：1200x600px</div>
            </div>
          </UiCard>
        </main>

        <Transition name="aside-slide">
          <aside v-if="!asideCollapsed" class="edit-aside">
            <UiCard class="aside-card" padding="md">
              <template #header>
                <h3 class="section-title">发布设置</h3>
              </template>
              <a-form layout="vertical" :model="articleForm">
                <a-form-item label="文章状态">
                  <span class="status-pill" :class="`is-${statusTone}`">
                    <span class="status-dot"></span>
                    {{ statusText }}
                  </span>
                  <div class="status-flow-desc">
                    <a-steps :current="statusStepIndex" size="small" direction="vertical" class="status-steps">
                      <a-step title="草稿" description="编辑中，可随时保存" />
                      <a-step title="审核中" description="已提交，等待审核" />
                      <a-step title="已通过" description="审核通过，可发布" />
                      <a-step title="已发布" description="文章已上线" />
                      <a-step title="已下架" description="文章已下线，不再对外展示" />
                    </a-steps>
                  </div>
                  <div v-if="articleForm.status === 'rejected'" class="reject-reason">
                    <a-alert type="error" show-icon message="审核未通过">
                      <template #description>
                        {{ rejectReason || '请修改后重新提交审核' }}
                      </template>
                    </a-alert>
                  </div>
                </a-form-item>

                <a-form-item id="article-column-field" label="所属栏目" required>
                  <!-- 页面即栏目（2026-11-16）：栏目就是门户里的栏目页，这里直接选页面，不再选一份「分类」副本 -->
                  <a-select
                    v-model:value="articleForm.columnPageId"
                    style="width: 100%; min-width: 180px"
                    placeholder="选择栏目页"
                    show-search
                    option-filter-prop="label"
                    :dropdown-match-select-width="false"
                    :not-found-content="columnPageList.length ? undefined : '还没有栏目页，请先到「页面搭建」把栏目页建好'"
                  >
                    <a-select-option v-for="page in columnPageList" :key="page.id" :value="page.id"
                      :label="page.title">
                      {{ page.title }}
                    </a-select-option>
                  </a-select>
                </a-form-item>

                <a-form-item label="文章标签">
                  <a-select
                    v-model:value="selectedTags"
                    mode="tags"
                    style="width: 100%"
                    placeholder="输入标签后按回车"
                  >
                    <a-select-option v-for="tag in hotTags" :key="tag">{{ tag }}</a-select-option>
                  </a-select>
                </a-form-item>

                <a-form-item label="作者">
                  <a-input v-model:value="articleForm.author" placeholder="请输入作者名" />
                </a-form-item>
              </a-form>
            </UiCard>

            <UiCard id="article-seo-card" class="aside-card" padding="md">
              <template #header>
                <div class="aside-head">
                  <h3 class="section-title">SEO 设置</h3>
                  <a-button size="small" type="link" :loading="generatingSeo" :disabled="isPlatformMode" @click="handleGenerateSeo">
                    <BulbOutlined /> 智能生成
                  </a-button>
                </div>
              </template>
              <a-form layout="vertical" :model="seoForm">
                <a-form-item label="SEO标题">
                  <a-input
                    v-model:value="seoForm.title"
                    placeholder="默认为文章标题"
                    :maxlength="60"
                    show-count
                  />
                </a-form-item>
                <a-form-item label="SEO描述">
                  <a-textarea
                    v-model:value="seoForm.description"
                    placeholder="默认为文章摘要"
                    :maxlength="160"
                    :rows="2"
                    show-count
                  />
                </a-form-item>
                <a-form-item label="SEO关键词">
                  <a-select
                    v-model:value="seoKeywords"
                    mode="tags"
                    style="width: 100%"
                    placeholder="输入关键词后按回车"
                  />
                </a-form-item>
              </a-form>
            </UiCard>

            <UiCard class="aside-card" padding="md">
              <template #header>
                <h3 class="section-title">更多设置</h3>
              </template>
              <div class="aside-actions">
                <button type="button" class="aside-action" @click="advancedDrawerOpen = true">
                  <span>高级 SEO 与结构化数据</span>
                  <RightOutlined />
                </button>
                <button type="button" class="aside-action" @click="publishDrawerOpen = true">
                  <span>定时发布与发布属性</span>
                  <RightOutlined />
                </button>
              </div>
              <p class="aside-hint">高级 SEO、GEO 摘要与定时发布收进抽屉，正文区留给写作。</p>
            </UiCard>
          </aside>
        </Transition>
      </div>
    </a-spin>

    <!-- 高级 SEO / GEO 抽屉：AI 搜索引擎摘要、引用摘要与 JSON-LD 结构化数据 -->
    <UiDrawer
      v-model:open="advancedDrawerOpen"
      title="高级 SEO 与结构化数据"
      subtitle="GEO 字段帮助 AI 搜索引擎理解和引用你的内容"
      :width="480"
    >
      <div id="article-geo-card" class="geo-drawer">
        <div class="geo-head">
          <span class="section-title">GEO &amp; SEO 设置</span>
          <span v-if="geoForm.llmsSummary" class="meta-pill">已优化</span>
        </div>

        <a-collapse v-model:activeKey="activeGeoKeys" :bordered="false" ghost>
          <a-collapse-panel key="llmsSummary" header="AI搜索引擎摘要 (llmsSummary)">
            <template #extra>
              <span class="panel-count">{{ (geoForm.llmsSummary || '').length }}/200</span>
            </template>
            <a-textarea
              v-model:value="geoForm.llmsSummary"
              placeholder="200字以内的精炼摘要，用于AI搜索引擎理解页面内容。AI生成文章时会自动填充，可手动调整优化。"
              :rows="4"
              :maxlength="200"
              show-count
            />
          </a-collapse-panel>

          <a-collapse-panel key="geoCitationSummary" header="AI引用摘要 (geoCitationSummary)">
            <!-- GEO 四格口径已搬进引导机器人：首访说一句，全文留在页头问号里 -->
            <a-textarea
              v-model:value="geoForm.geoCitationSummary"
              placeholder="1-2句话的核心观点，便于AI搜索引擎直接引用。建议突出文章最核心的结论或数据。"
              :rows="3"
              :maxlength="300"
              show-count
            />
          </a-collapse-panel>

          <a-collapse-panel key="schemaJson" header="Schema.org 结构化数据">
            <a-textarea
              v-model:value="geoForm.schemaJson"
              placeholder='JSON-LD格式的Article schema，如：{"@context":"https://schema.org","@type":"Article","headline":"文章标题"...}'
              :rows="8"
              :maxlength="2000"
            />
            <a-space style="margin-top: 8px">
              <a-button size="small" @click="validateJson('schemaJson')">
                <template #icon><CheckCircleOutlined /></template>
                校验JSON
              </a-button>
              <a-button size="small" @click="formatJson('schemaJson')">
                格式化
              </a-button>
            </a-space>
          </a-collapse-panel>

          <a-collapse-panel key="faqJson" header="FAQ 问答结构化数据">
            <a-textarea
              v-model:value="geoForm.faqJson"
              placeholder='JSON-LD格式的FAQPage schema，如：{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[...]}'
              :rows="8"
              :maxlength="3000"
            />
            <a-space style="margin-top: 8px">
              <a-button size="small" @click="validateJson('faqJson')">
                <template #icon><CheckCircleOutlined /></template>
                校验JSON
              </a-button>
              <a-button size="small" @click="formatJson('faqJson')">
                格式化
              </a-button>
            </a-space>
          </a-collapse-panel>
        </a-collapse>
      </div>
    </UiDrawer>

    <!-- 定时发布与发布属性抽屉 -->
    <UiDrawer
      v-model:open="publishDrawerOpen"
      title="发布属性"
      subtitle="定时发布、来源与排序设置"
      :width="420"
    >
      <a-form layout="vertical" :model="articleForm">
        <a-form-item label="文章来源">
          <a-input v-model:value="articleForm.source" placeholder="原创/转载/翻译等" />
        </a-form-item>

        <a-form-item label="发布时间">
          <a-date-picker
            v-model:value="publishDate"
            show-time
            style="width: 100%"
            placeholder="选择发布时间"
          />
        </a-form-item>

        <a-form-item label="是否置顶">
          <a-switch v-model:value="articleForm.isTop" />
        </a-form-item>

        <a-form-item label="是否推荐">
          <a-switch v-model:value="articleForm.isRecommend" />
        </a-form-item>
      </a-form>

      <div class="timeline-block">
        <h4 class="section-title">操作记录</h4>
        <a-timeline>
          <a-timeline-item color="blue">
            <template #dot><EditOutlined /></template>
            <p>创建文章</p>
            <p class="time">2024-03-15 10:00:00</p>
          </a-timeline-item>
          <a-timeline-item color="green">
            <template #dot><SaveOutlined /></template>
            <p>保存草稿</p>
            <p class="time">2024-03-15 10:30:00</p>
          </a-timeline-item>
        </a-timeline>
      </div>
    </UiDrawer>

    <!-- AI 助手抽屉：可唤起，不常驻占屏 -->
    <UiDrawer
      v-model:open="aiDrawerOpen"
      title="AI 助手"
      subtitle="写稿与配图辅助，不常驻占屏"
      :width="420"
    >
      <div class="ai-panel">
        <p class="ai-hint">按当前标题、摘要与正文调用已有 AI 能力；生成结果会写回表单，保存草稿后生效。</p>
        <div class="ai-actions">
          <button
            type="button"
            class="ai-action"
            :disabled="isPlatformMode || generatingSeo"
            @click="handleGenerateSeo"
          >
            <BulbOutlined />
            <span>
              <strong>智能生成 SEO</strong>
              <small>按标题与正文生成 SEO 标题、描述与关键词</small>
            </span>
          </button>
          <button
            type="button"
            class="ai-action"
            :disabled="isPlatformMode || !isEdit || backfillingImages"
            @click="handleBackfillImages"
          >
            <PictureOutlined />
            <span>
              <strong>自动配图</strong>
              <small>按正文内容补齐正文配图</small>
            </span>
          </button>
          <button
            type="button"
            class="ai-action"
            :disabled="isPlatformMode || !isEdit || generatingCover"
            @click="handleGenerateCover"
          >
            <PictureOutlined />
            <span>
              <strong>AI 补封面</strong>
              <small>按正文生成一张封面图</small>
            </span>
          </button>
        </div>
      </div>
    </UiDrawer>

    <a-modal
      v-model:open="previewVisible"
      title="预览文章"
      width="1000px"
      :footer="null"
    >
      <div class="article-preview">
        <h1>{{ articleForm.title || '文章标题' }}</h1>
        <div class="preview-meta">
          <span>{{ articleForm.author || '作者' }}</span>
          <span>{{ getColumnName(articleForm.columnPageId) }}</span>
          <span>{{ formatDate(Date.now()) }}</span>
        </div>
        <div class="preview-summary" v-if="articleForm.summary">
          {{ articleForm.summary }}
        </div>
        <a-divider />
        <div class="preview-content" v-html="formatPreviewContent(articleForm.content)"></div>
      </div>
    </a-modal>

    <a-modal
      v-model:open="deleteVisible"
      title="删除确认"
      @ok="confirmDelete"
      ok-text="确认删除"
      ok-type="danger"
      cancel-text="取消"
    >
      <p>确定要删除这篇文章吗？删除后无法恢复。</p>
    </a-modal>

    <a-modal
      v-model:open="showLinkModal"
      title="插入链接"
      @ok="confirmInsertLink"
      @cancel="showLinkModal = false"
      ok-text="插入"
      cancel-text="取消"
    >
      <a-form layout="vertical">
        <a-form-item label="链接地址">
          <a-input v-model:value="linkUrl" placeholder="请输入URL" />
        </a-form-item>
        <a-form-item label="链接文本">
          <a-input v-model:value="linkText" placeholder="显示的文本（可选）" />
        </a-form-item>
      </a-form>
    </a-modal>

    <MediaImageLibraryModal
      v-if="showImageModal"
      v-model:open="showImageModal"
      title="插入图片"
      @pick="insertImageMarkdown"
    />
    <MediaImageLibraryModal
      v-if="showVideoModal"
      v-model:open="showVideoModal"
      title="插入视频"
      file-type="video"
      @pick="insertVideoMarkdown"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import {
  ArrowLeftOutlined,
  BoldOutlined,
  ItalicOutlined,
  UnderlineOutlined,
  UnorderedListOutlined,
  OrderedListOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  LinkOutlined,
  EyeOutlined,
  FullscreenOutlined,
  PlusOutlined,
  EditOutlined,
  SaveOutlined,
  DownOutlined,
  DeleteOutlined,
  RocketOutlined,
  BulbOutlined,
  RightOutlined,
  LoadingOutlined,
  CheckOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons-vue'
import { articleApi, publishApi, reviewApi } from '../../api/workspace'
import { confirmStaleBeforePublish } from '../../composables/confirmStalePublish'
import { portalPagesApi } from '../../api/portalPages'
import { customerCaseApi } from '../../api/operation'
import { aiGenerateApi } from '../../api/ai-model'
import { renderMarkdown } from '../../portal/portalMarkdown'
import { articleStatusMeta, type ArticleStatus } from '../../utils/contentStatus'
import { formatDate } from '../../utils/format'
import MediaImageLibraryModal from '../../components/MediaImageLibraryModal.vue'
import { logError } from '../../utils/errorLog'
import { createSubmitGuard } from '../../utils/submitGuard'
import { UiCard, UiDrawer } from '../../components/ui'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
// GEO 四格的口径只在 copy/robot.ts 一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()

/**
 * 这一屏的分类与热门标签属于谁。超管没选定客户就是 null ⇒ 这两发不发。
 *
 * 改前两处都是 `selectedTenantId || tenantId`：没选定客户时会被 `tenantId` 那个 getter
 * 悄悄带回登录账号名下那一家，下拉里摆的是那一家（1 号）的分类与标签。
 */
const requestedTenantId = computed<number | null>(() => {
  if (authStore.isSuperAdmin) return authStore.selectedTenantId ?? null
  return authStore.user?.tenantId ?? null
})

/** 平台档 = 超管没选客户：文章按客户存，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)

const scopeNotice = computed(() => {
  const id = requestedTenantId.value
  if (id === null) {
    return authStore.isSuperAdmin
      ? '当前没有选定客户，分类与热门标签这两发没发出去，下拉里不会有任何一家的选项。请在右上角选一家客户。'
      : '登录信息里没有客户编号，分类与热门标签这两发没发出去。'
  }
  const code = authStore.selectedTenantCode
  const label = code ? `客户 ${code}（编号 ${id}）` : `编号 ${id} 的客户`
  return `分类与热门标签只摆 ${label} 的那一份。`
})

const loading = ref(false)
const savingDraft = ref(false)
const submittingReview = ref(false)
const publishing = ref(false)
const generatingSeo = ref(false)
const backfillingImages = ref(false)
const generatingCover = ref(false)
const previewVisible = ref(false)
const deleteVisible = ref(false)
const rejectReason = ref('')
/** 抽屉与辅助栏：高级 SEO / 定时发布 / AI 助手收纳在右侧抽屉，辅助栏可收起进入专注写作 */
const advancedDrawerOpen = ref(false)
const publishDrawerOpen = ref(false)
const aiDrawerOpen = ref(false)
const asideCollapsed = ref(false)
/** 保存态与脏标记：只驱动顶栏状态文字淡入，不改变保存/提交接口行为 */
const saveOk = ref(false)
const dirty = ref(false)
let suppressDirty = false

const isEdit = computed(() => !!route.params.id)
const articleId = computed(() => Number(route.params.id) || 0)

const coverFileList = ref<any[]>([])
const selectedTags = ref<string[]>([])
const seoKeywords = ref<string[]>([])
const publishDate = ref<any>(null)
const isFullscreen = ref(false)
const showLinkModal = ref(false)
const showImageModal = ref(false)
const showVideoModal = ref(false)
const contentEl = ref<HTMLTextAreaElement | null>(null)
/** 审核弹窗「手动修改」带 ?focus= 过来时定位的缺项落点，并展开对应折叠面板 */
const activeGeoKeys = ref<string[]>([])
const linkUrl = ref('')
const linkText = ref('')

const articleForm = reactive({
  title: '',
  summary: '',
  content: '',
  /** 头图地址：缺图时编辑页标「待补封面」并给一键补封面（GEN-09） */
  coverImage: '',
  /** 所属栏目页（页面即栏目）：保存的是栏目页 id */
  columnPageId: null as number | null,
  source: '原创',
  author: '',
  isTop: false,
  isRecommend: false,
  status: 'draft' as ArticleStatus,
})

const seoForm = reactive({
  title: '',
  description: '',
})

const geoForm = reactive({
  llmsSummary: '',
  geoCitationSummary: '',
  schemaJson: '',
  faqJson: '',
})

const statusText = computed(() => articleStatusMeta(articleForm.status).label)

const statusTone = computed(() => {
  const status = articleForm.status
  if (status === 'published' || status === 'approved') return 'green'
  if (status === 'rejected') return 'danger'
  if (status === 'pending_review') return 'accent'
  if (status === 'draft' || status === 'scheduled' || status === 'offline') return 'orange'
  return 'neutral'
})

const saveStateText = computed(() => {
  if (savingDraft.value) return '保存中…'
  if (saveOk.value && !dirty.value) return '已保存'
  if (dirty.value) return '有未保存更改'
  return ''
})

watch(
  () => [
    articleForm.title,
    articleForm.summary,
    articleForm.content,
    articleForm.coverImage,
    articleForm.columnPageId,
    articleForm.source,
    articleForm.author,
    articleForm.isTop,
    articleForm.isRecommend,
    selectedTags.value,
    seoForm.title,
    seoForm.description,
    seoKeywords.value,
    geoForm.llmsSummary,
    geoForm.geoCitationSummary,
    geoForm.schemaJson,
    geoForm.faqJson,
  ],
  () => {
    if (suppressDirty) return
    dirty.value = true
    saveOk.value = false
  },
  { deep: true }
)

const statusStepIndex = computed(() => {
  const map: Record<ArticleStatus, number> = {
    draft: 0,
    pending_review: 1,
    rejected: 1,
    approved: 2,
    scheduled: 2,
    published: 3,
    offline: 4,
  }
  return map[articleForm.status] ?? 0
})

const columnPageList = ref<{ id: number; title: string }[]>([])

const hotTags = ref<string[]>([])

/**
 * 栏目页清单（页面即栏目）：只列已发布的 column 页——
 * 挂到草稿页的文章发出去也没有站内入口，等于自己造孤岛。
 */
async function loadColumnPageList() {
  // 平台档没选客户：栏目页是某一家的数据，这一口不发（与热门标签同一口径）
  if (requestedTenantId.value === null) {
    columnPageList.value = []
    return
  }
  try {
    const res = await portalPagesApi.list({ status: 'published', pageKind: 'column' }) as any
    // http 客户端已把 ApiResponse.data 拆掉一层：这里拿到的是 PagedRead（records）本身，
    // 读到 res.data.records 会永远空（2026-11-16 浏览器走查：下拉 0 项、只回显 id）
    const list = Array.isArray(res) ? res : (res?.records || res?.data?.records || res?.data?.list || res?.data || [])
    columnPageList.value = (Array.isArray(list) ? list : [])
      .filter((p: any) => p && p.pageKind === 'column' && p.isDemo !== true)
      .map((p: any) => ({ id: p.id as number, title: (p.title || p.slug || '') as string }))
  } catch (e) {
    logError('article/article-edit-view', '加载栏目页失败', e)
    columnPageList.value = []
  }
}

async function loadHotTags() {
  const tenantId = requestedTenantId.value
  if (tenantId === null) {
    hotTags.value = []
    return
  }
  try {
    const res = await customerCaseApi.hotTags(tenantId, 10) as any
    const list = Array.isArray(res) ? res : (res?.data || [])
    hotTags.value = list.map((t: any) => t.name || t)
  } catch (e) {
    logError('article/article-edit-view', '加载热门标签失败', e)
  }
}

function getColumnName(id: number | null): string {
  const page = columnPageList.value.find(p => p.id === id)
  return page?.title || '未挂栏目'
}

function formatText(type: string) {
  const formatMap: Record<string, { prefix: string; suffix: string }> = {
    bold: { prefix: '**', suffix: '**' },
    italic: { prefix: '*', suffix: '*' },
    underline: { prefix: '<u>', suffix: '</u>' },
    h1: { prefix: '\n# ', suffix: '\n' },
    h2: { prefix: '\n## ', suffix: '\n' },
    h3: { prefix: '\n### ', suffix: '\n' },
    ul: { prefix: '\n- ', suffix: '' },
    ol: { prefix: '\n1. ', suffix: '' },
  }
  
  const format = formatMap[type]
  if (format) {
    articleForm.content += format.prefix + (type === 'ul' || type === 'ol' ? '列表项' : '文本') + format.suffix
  }
}

function handleInsertImage() {
  showImageModal.value = true
}

/**
 * 一键补封面（GEN-09）：与自动生成共用后端同一支出图逻辑。
 * 回体带封面地址，写回表单后「保存草稿」才真正带上；失败原因原样展示，不再静默留空。
 */
async function handleGenerateCover() {
  if (!articleId.value) {
    message.warning('先把这篇存成草稿，再补封面')
    return
  }
  generatingCover.value = true
  try {
    const result = await articleApi.backfillCoverImage(articleId.value, requestedTenantId.value ?? undefined)
    if (result?.coverImage) {
      articleForm.coverImage = result.coverImage
    }
    message.success('封面已补上，保存后生效')
  } catch (error) {
    message.error((error as Error)?.message || '补封面失败')
  } finally {
    generatingCover.value = false
  }
}

/**
 * 自动配图：给已经生成好的稿子补齐正文配图。
 *
 * <p>回体带更新后的正文，必须<b>当场写回编辑器</b>：不写回的话，用户看到的是旧正文，
 * 下一次「保存草稿」会把刚补上的图整段覆盖回去（那正是这次要修的毛病）。</p>
 */
async function handleBackfillImages() {
  if (!articleId.value) {
    message.warning('先把这篇存成草稿，再补正文配图')
    return
  }
  backfillingImages.value = true
  try {
    const result = await articleApi.backfillInlineImages(articleId.value, requestedTenantId.value ?? undefined)
    if (result?.contentMd) {
      articleForm.content = result.contentMd
    }
    message.success(result?.added ? `已补 ${result.added} 张正文配图` : '正文已有配图，没有重复插入')
  } catch (error) {
    message.error((error as Error)?.message || '补图失败')
  } finally {
    backfillingImages.value = false
  }
}

/**
 * 挑中一张图后往正文里插一条 Markdown 图片语法。
 *
 * <p>alt 用文件名起头，并把光标停在 alt 上：alt 是爬虫和读屏软件唯一能读到的一句话，
 * 插入的人当场改最省事，留空等于这张图对搜索引擎不存在。</p>
 */
async function insertImageMarkdown(url: string, name?: string) {
  await insertMediaMarkdown(url, name || '图片说明')
}

/** 视频沿用图片语法：![说明](xxx.mp4)，门户与预览会按扩展名渲染成 <video controls> */
async function insertVideoMarkdown(url: string, name?: string) {
  await insertMediaMarkdown(url, name || '视频说明')
}

async function insertMediaMarkdown(url: string, altSource: string) {
  const alt = altSource.replace(/\.[a-z0-9]+$/i, '').replace(/[\[\]()]/g, '') || '图片说明'
  const snippet = `\n![${alt}](${url})\n`
  const el = contentEl.value
  const text = articleForm.content
  const start = el ? el.selectionStart : text.length
  const end = el ? el.selectionEnd : text.length
  articleForm.content = text.slice(0, start) + snippet + text.slice(end)
  await nextTick()
  if (!el) return
  const altStart = start + 3
  el.focus()
  el.setSelectionRange(altStart, altStart + alt.length)
}

function handleInsertLink() {
  showLinkModal.value = true
}

function confirmInsertLink() {
  if (!linkUrl.value.trim()) {
    message.warning('请输入链接地址')
    return
  }
  const text = linkText.value.trim() || linkUrl.value
  articleForm.content += `[${text}](${linkUrl.value})`
  showLinkModal.value = false
  linkUrl.value = ''
  linkText.value = ''
}

function handlePreview() {
  previewVisible.value = true
}

function handleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  if (isFullscreen.value) {
    document.documentElement.requestFullscreen?.()
    message.success('已进入全屏编辑模式')
  } else {
    document.exitFullscreen?.()
    message.success('已退出全屏编辑模式')
  }
}

function formatPreviewContent(content: string): string {
  if (!content) {
    return '<p style="color: #8c8c8c; text-align: center; padding: 40px;">暂无内容</p>'
  }
  try {
    // 与门户详情页同一套渲染：白名单净化 + 视频语法转 <video>
    return renderMarkdown(content)
  } catch {
    return content
      .replace(/\n/g, '<br>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
  }
}

function beforeUpload(file: any) {
  const isImage = file.type.startsWith('image/')
  if (!isImage) {
    message.error('只能上传图片文件')
    return false
  }
  const isLt5M = file.size / 1024 / 1024 < 5
  if (!isLt5M) {
    message.error('图片大小不能超过 5MB')
    return false
  }
  return false
}

const validateJson = (field: 'schemaJson' | 'faqJson') => {
  const value = geoForm[field]
  if (!value || !value.trim()) {
    message.success('JSON为空，校验通过')
    return
  }
  try {
    JSON.parse(value)
    message.success('JSON格式正确')
  } catch (e) {
    message.error('JSON格式错误：' + (e as Error).message)
  }
}

const formatJson = (field: 'schemaJson' | 'faqJson') => {
  const value = geoForm[field]
  if (!value || !value.trim()) return
  try {
    const parsed = JSON.parse(value)
    geoForm[field] = JSON.stringify(parsed, null, 2)
    message.success('JSON已格式化')
  } catch (e) {
    message.error('JSON格式错误，无法格式化')
  }
}

function validateForm(): boolean {
  if (!articleForm.title.trim()) {
    message.error('请输入文章标题')
    return false
  }
  if (!articleForm.content.trim()) {
    message.error('请输入文章内容')
    return false
  }
  return true
}

async function handleSaveDraft() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!validateForm()) return

  savingDraft.value = true
  try {
    const data = {
      ...articleForm,
      status: 'draft' as ArticleStatus,
      tags: selectedTags.value,
      seoTitle: seoForm.title,
      seoDescription: seoForm.description,
      seoKeywords: seoKeywords.value,
      llmsSummary: geoForm.llmsSummary,
      geoCitationSummary: geoForm.geoCitationSummary,
      schemaJson: geoForm.schemaJson,
      faqJson: geoForm.faqJson,
    }

    if (isEdit.value) {
      await articleApi.update(articleId.value, data, requestedTenantId.value ?? undefined)
      message.success('草稿保存成功')
    } else {
      message.success('草稿保存成功（新建模式）')
    }
    articleForm.status = 'draft'
    saveOk.value = true
    dirty.value = false
  } catch (error: any) {
    // 后端会给出中文原因（例如结构化数据不是合法 JSON），吞成「保存失败」用户就不知道该改哪里
    message.error(error?.message || '保存失败')
  } finally {
    savingDraft.value = false
  }
}

async function handleSubmitReview() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!isEdit.value) {
    message.warning('请先保存草稿，再提交审核')
    return
  }
  if (!validateForm()) return
  if (!articleForm.columnPageId) {
    message.error('请选择所属栏目（栏目页）')
    return
  }

  submittingReview.value = true
  try {
    const data = {
      ...articleForm,
      tags: selectedTags.value,
      seoTitle: seoForm.title,
      seoDescription: seoForm.description,
      seoKeywords: seoKeywords.value,
      llmsSummary: geoForm.llmsSummary,
      geoCitationSummary: geoForm.geoCitationSummary,
      schemaJson: geoForm.schemaJson,
      faqJson: geoForm.faqJson,
    }

    await articleApi.update(articleId.value, data, requestedTenantId.value ?? undefined)
    const result = await reviewApi.submitForReview(articleId.value, requestedTenantId.value ?? undefined)
    articleForm.status = (result?.status as ArticleStatus) || 'pending_review'
    saveOk.value = true
    dirty.value = false
    message.success('已提交审核')
  } catch (error: any) {
    message.error(error?.message || '提交审核失败')
  } finally {
    submittingReview.value = false
  }
}

async function handlePublish() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!isEdit.value) {
    message.warning('请先保存草稿，审核通过后才能发布')
    return
  }
  if (!validateForm()) return
  if (!articleForm.columnPageId) {
    message.error('请选择所属栏目（栏目页）')
    return
  }

  publishing.value = true
  if (!(await confirmStaleBeforePublish(articleId.value, requestedTenantId.value ?? undefined))) {
    publishing.value = false
    return
  }
  try {
    const data = {
      ...articleForm,
      tags: selectedTags.value,
      seoTitle: seoForm.title,
      seoDescription: seoForm.description,
      seoKeywords: seoKeywords.value,
      llmsSummary: geoForm.llmsSummary,
      geoCitationSummary: geoForm.geoCitationSummary,
      schemaJson: geoForm.schemaJson,
      faqJson: geoForm.faqJson,
    }

    await articleApi.update(articleId.value, data, requestedTenantId.value ?? undefined)
    // 发布统一走后端 PublishExecutor 出口，编辑页不再自己改状态
    const result = await publishApi.publish(articleId.value, { confirmStaleTranslations: true }, requestedTenantId.value ?? undefined)
    articleForm.status = result?.status === 'scheduled' ? 'scheduled' : 'published'
    message.success(result?.status === 'scheduled' ? '已加入发布队列' : '文章发布成功')
    router.push('/workspace/articles')
  } catch (error: any) {
    message.error(error?.message || '发布失败，仅审核通过的文章可发布')
  } finally {
    publishing.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

function handleDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    deleteVisible.value = true
  })
}

async function confirmDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (isPlatformMode.value) {
      message.warning('请先在右上角选择客户')
      return
    }
    if (!isEdit.value) {
      deleteVisible.value = false
      return
    }

    try {
      await articleApi.delete(articleId.value, requestedTenantId.value ?? undefined)
      message.success('删除成功')
      deleteVisible.value = false
      router.push('/workspace/articles')
    } catch (error) {
      message.error('删除失败')
    }
  })
}

async function handleGenerateSeo() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!articleForm.title.trim() && !articleForm.content.trim()) {
    message.warning('请先填写文章标题或内容')
    return
  }

  generatingSeo.value = true
  try {
    const result = await aiGenerateApi.generateSeo({
      tenantId: requestedTenantId.value ?? undefined,
      title: articleForm.title,
      content: articleForm.summary || articleForm.content,
      keywords: selectedTags.value.join(','),
    })

    seoForm.title = result.seoTitle
    seoForm.description = result.seoDescription
    if (result.seoKeywords && Array.isArray(result.seoKeywords)) {
      seoKeywords.value = result.seoKeywords
    }

    message.success('SEO 智能生成成功')
  } catch (error: any) {
    logError('article/article-edit-view', 'SEO generate failed:', error)
    message.error(error?.message || '生成失败，请重试')
  } finally {
    generatingSeo.value = false
  }
}

function goBack() {
  router.back()
}

async function loadArticleDetail() {
  if (!isEdit.value) return
  // 平台档没有「这一家」：文章按客户存，这一发不发（scopeNotice 已把去哪儿选写在屏上）
  if (isPlatformMode.value) {
    loading.value = false
    return
  }

  loading.value = true
  suppressDirty = true
  try {
    const article = await articleApi.get(articleId.value, requestedTenantId.value ?? undefined)

    articleForm.title = article.title || ''
    articleForm.summary = article.summary || ''
    articleForm.coverImage = article.coverImage || ''
    let content = article.content || ''
    content = content.replace(/\\n/g, '\n')
    content = content.replace(/\\r/g, '\r')
    content = content.replace(/\\\\/g, '\\')
    articleForm.content = content
    articleForm.columnPageId = article.columnPageId || null
    articleForm.source = article.source || '原创'
    articleForm.author = article.author || ''
    articleForm.isTop = article.isTop || false
    articleForm.isRecommend = article.isRecommend || false
    articleForm.status = (article.status as ArticleStatus) || 'draft'

    if (article.tags && Array.isArray(article.tags)) {
      selectedTags.value = article.tags
    }

    seoForm.title = article.seoTitle || article.title || ''
    seoForm.description = article.seoDescription || article.summary || ''

    if (article.seoKeywords && Array.isArray(article.seoKeywords)) {
      seoKeywords.value = article.seoKeywords
    }

    geoForm.llmsSummary = article.llmsSummary || ''
    geoForm.geoCitationSummary = article.geoCitationSummary || ''
    geoForm.schemaJson = article.schemaJson || ''
    geoForm.faqJson = article.faqJson || ''
  } catch (error) {
    message.error('加载文章详情失败')
  } finally {
    loading.value = false
  }
  await nextTick()
  suppressDirty = false
  dirty.value = false
  saveOk.value = false
  applyFocusTarget()
}

/** 按审核阶段缺项的 target 定位到编辑页对应区域（无 focus 参数时什么都不做） */
async function applyFocusTarget() {
  const target = String(route.query.focus || '').trim()
  if (!target) return
  if (target === 'faq') {
    advancedDrawerOpen.value = true
    activeGeoKeys.value = Array.from(new Set([...activeGeoKeys.value, 'faqJson']))
  } else if (target === 'seo' || target === 'column' || target === 'cover') {
    asideCollapsed.value = false
  }
  await nextTick()
  let element: HTMLElement | null = null
  if (target === 'faq') {
    element = document.getElementById('article-geo-card')
  } else if (target === 'seo') {
    element = document.getElementById('article-seo-card')
  } else if (target === 'cover') {
    element = document.getElementById('article-cover-field')
  } else if (target === 'column') {
    element = document.getElementById('article-column-field')
  } else {
    element = document.getElementById('article-content-field')
  }
  if (!element) return
  element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  if (target === 'content' && contentEl.value) {
    contentEl.value.focus({ preventScroll: true })
  }
}

onMounted(() => {
  const card = ROBOT_PAGE_CARDS['article.edit.geo.intro']
  robot.announce(
    { key: 'article.edit.geo.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadArticleDetail()
  loadColumnPageList()
  loadHotTags()
})

// 顶栏切客户不会重挂这一屏：分类与热门标签是那一家的，切过去要跟着换（null 时自然清空、不发）
watch(requestedTenantId, () => {
  loadColumnPageList()
  loadHotTags()
})
</script>

<style scoped lang="less">
.article-edit-page {
  width: 100%;
  padding-bottom: 28px;
}

.edit-toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: var(--ui-gap);
  padding: 10px 14px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__actions {
    flex: none;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
}

.icon-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--ui-label-2);
  font-size: 13px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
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

.edit-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.title-input {
  width: 260px;
  max-width: 42vw;
  height: 30px;
  padding: 0 8px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--ui-radius-btn);
  outline: none;
  transition:
    background var(--ui-dur-fast) ease,
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease;

  &::placeholder {
    color: var(--ui-placeholder);
    font-weight: 500;
  }

  &:hover {
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
  }

  &:focus {
    background: var(--ui-control-bg);
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.title-count {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.save-state {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);

  &.is-green {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &.is-orange {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
  }

  &.is-danger {
    color: var(--ui-danger-text);
    background: color-mix(in srgb, var(--ui-danger-text) 12%, transparent);
  }

  &.is-accent {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }
}

.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 12px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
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

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* 每屏唯一一颗蓝色实心主按钮 */
  &--primary {
    color: #ffffff;
    background: var(--ui-accent-fill);
    border-color: transparent;
    box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);
  }

  &--primary:hover:not(:disabled) {
    background: var(--ui-accent-hover);
  }
}

.scope-hint {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.edit-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: var(--ui-gap);
  align-items: start;
  transition: grid-template-columns var(--ui-dur-sheet) var(--ui-ease-spring);

  &.is-focus {
    grid-template-columns: minmax(0, 1fr);

    .edit-main {
      width: 100%;
      max-width: 920px;
      margin: 0 auto;
    }
  }
}

.edit-main {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.editor-card,
.cover-card {
  :deep(.ant-form-item) {
    margin-bottom: 16px;
  }

  :deep(.ant-form-item:last-child) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-lg),
  :deep(.ant-input-affix-wrapper) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused),
  :deep(.ant-input-affix-wrapper-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.editor-container {
  overflow: hidden;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-tile);
  transition:
    border-color var(--ui-dur-fast) ease,
    box-shadow var(--ui-dur-fast) ease;

  &:hover {
    border-color: var(--ui-accent);
  }

  &:focus-within {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.editor-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 7px 10px;
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);
}

.md-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-fill);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }

  &--text {
    padding: 0 8px;
  }
}

.md-sep {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--ui-hairline);
}

.editor-textarea {
  display: block;
  width: 100%;
  min-height: 400px;
  padding: 14px 16px;
  color: var(--ui-label);
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: var(--ui-font-body);
  line-height: 1.75;
  background: transparent;
  border: none;
  outline: none;
  resize: vertical;
}

.cover-field {
  display: flex;
  flex-direction: column;
  align-items: flex-start;

  :deep(.ant-alert) {
    width: 100%;
    border-radius: 12px;
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }

  :deep(.ant-upload-wrapper),
  :deep(.ant-upload-list) {
    margin-top: 10px;
  }
}

.cover-preview {
  margin-bottom: 10px;

  img {
    display: block;
    max-width: 240px;
    max-height: 160px;
    object-fit: cover;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }
}

.cover-upload-trigger {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.form-tip {
  margin-top: 8px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.edit-aside {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.aside-card {
  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 10px;
  }

  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item:last-child) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-select-selector) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-field) !important;
  }
}

.aside-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

.section-heading {
  min-width: 0;
}

.section-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.section-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.status-flow-desc {
  margin-top: 12px;
  padding: 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.status-steps {
  :deep(.ant-steps-item) {
    padding-bottom: 12px;
  }

  :deep(.ant-steps-item-title) {
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-steps-item-description) {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }
}

.reject-reason {
  margin-top: 12px;
}

.aside-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.aside-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  height: 32px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  text-align: left;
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
    transform: scale(0.98);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  :deep(.anticon) {
    color: var(--ui-label-3);
    font-size: 10px;
  }
}

.aside-hint {
  margin: 10px 0 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.6;
}

/* 抽屉内：高级 SEO / GEO */
.geo-drawer {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.geo-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.panel-count {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.geo-drawer {
  :deep(.ant-collapse-header) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 500;
  }

  :deep(.ant-input) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.timeline-block {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);

  .section-title {
    margin-bottom: 10px;
  }

  p {
    margin: 0 0 2px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
  }

  .time {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }
}

/* 抽屉内：AI 助手 */
.ai-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ai-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.65;
}

.ai-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ai-action {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 12px;
  color: var(--ui-label);
  font-family: inherit;
  text-align: left;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.99);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  > :deep(.anticon) {
    flex: none;
    margin-top: 2px;
    color: var(--ui-accent-text);
    font-size: 15px;
  }

  span {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  strong {
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  small {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }
}

/* 预览弹窗 */
.article-preview {
  padding: 24px;

  h1 {
    margin: 0 0 16px;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-page-title);
    font-weight: var(--ui-font-page-title-weight);
    line-height: var(--ui-font-page-title-line);
    letter-spacing: -0.03em;
    text-align: center;
  }

  .preview-meta {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 24px;
    margin-bottom: 24px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  .preview-summary {
    padding: 12px 14px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    line-height: 1.75;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  .preview-content {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: 1.85;
    word-break: break-word;

    h2 {
      margin: 28px 0 12px;
      color: var(--ui-label);
      font-size: 18px;
      font-weight: 600;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--ui-hairline);
    }

    h3 {
      margin: 22px 0 10px;
      color: var(--ui-label);
      font-size: var(--ui-font-section-title);
      font-weight: var(--ui-font-section-title-weight);
    }

    p {
      margin: 14px 0;
    }

    ul,
    ol {
      margin: 14px 0;
      padding-left: 22px;
    }

    li {
      margin: 6px 0;
    }

    pre {
      margin: 14px 0;
      padding: 14px;
      overflow-x: auto;
      background: var(--ui-surface-subtle);
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-field);
    }

    code {
      font-family: 'Consolas', 'Monaco', monospace;
      font-size: var(--ui-font-caption);
    }

    strong {
      color: var(--ui-label);
      font-weight: 600;
    }

    em {
      color: var(--ui-label-2);
    }
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--ui-dur-fast) ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.aside-slide-enter-active,
.aside-slide-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-sheet) var(--ui-ease-spring);
}

.aside-slide-enter-from,
.aside-slide-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

@media (max-width: 1024px) {
  .edit-layout,
  .edit-layout.is-focus {
    grid-template-columns: minmax(0, 1fr);
  }

  .edit-aside {
    order: 2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .icon-btn,
  .tool-btn,
  .aside-action,
  .ai-action,
  .edit-layout,
  .fade-enter-active,
  .fade-leave-active,
  .aside-slide-enter-active,
  .aside-slide-leave-active {
    transition: none;
  }
}
</style>
