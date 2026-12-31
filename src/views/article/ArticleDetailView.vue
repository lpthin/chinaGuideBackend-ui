<template>
  <div class="article-detail-page">
    <a-spin :spinning="loading">
      <PageTitle :title="article?.title">
        <template #extra>
          <a-space>
            <a-button @click="goBack">返回</a-button>
            <a-button @click="copyLink">
              <ShareAltOutlined /> 复制本页链接
            </a-button>
            <a-button type="primary" :disabled="!canWrite" @click="goToEdit">编辑</a-button>
          </a-space>
        </template>
      </PageTitle>
      <!-- 平台档能看这一篇、也能看出它属于哪家，但编辑/删除要落到某一家的账上：
           没选客户时先摆说明、按钮置灰，别让人点了才被后端拒 -->
      <!-- 读失败排在第一位：哪种档位下都要先把「没读到」说出来，不能被「只读」那条盖住 -->
      <a-alert
        v-if="loadFailure"
        type="error"
        show-icon
        class="article-detail-page__notice"
        :message="`这一篇没读到：${loadFailure}`"
        description="读不到不等于「文章已被删除」；恢复后请重新打开本页。"
      />
      <!-- 平台档「只读」说明属于前置条件，按 B 类改内联（SPEC-UI-11）：读失败那条仍留在上面。 -->
      <p v-else-if="isPlatformMode" class="article-detail-page__hint">
        当前没有选定客户，这一屏只读：可以看这一篇属于哪家客户；要编辑或删除，请先在右上角选那一家客户。
      </p>

      <a-row :gutter="24" style="margin-top: 16px">
        <a-col :span="18">
          <a-card :bordered="false" v-if="article">
            <div class="article-meta">
              <a-space>
                <a-tag v-if="article.tenantName" color="purple">归属客户：{{ article.tenantName }}</a-tag>
                <a-tag v-if="categoryName" color="blue">{{ categoryName }}</a-tag>
                <span v-else class="category-empty">栏目未设置</span>
                <span><UserOutlined /> {{ article.source || '未填写来源' }}</span>
                <span><EyeOutlined /> {{ article.viewCount }} 浏览</span>
                <span><LikeOutlined /> {{ article.likeCount }} 点赞</span>
                <span>{{ formatTime(article.publishedAt) }}</span>
              </a-space>
            </div>

            <div class="article-keywords">
              <a-tag v-for="keyword in keywordList" :key="keyword" color="cyan">
                {{ keyword }}
              </a-tag>
            </div>

            <a-divider />

            <div class="article-summary">
              <strong>摘要：</strong>{{ article.summary }}
            </div>

            <a-divider />

            <div class="article-content" v-html="renderedContent"></div>

            <!-- SEO/GEO 跟语言档走：源语言档的字段只在源语言下生效，英文另有自己的那一档 -->
            <div
              v-if="article.seoTitle || article.seoDescription || article.seoKeywords || article.llmsSummary || article.geoCitationSummary"
              class="article-seo-geo"
            >
              <div class="article-seo-geo__title">SEO / GEO（{{ article.sourceLocale || '源语言档' }}）</div>
              <div v-if="article.seoTitle" class="article-seo-geo__row"><b>SEO 标题：</b>{{ article.seoTitle }}</div>
              <div v-if="article.seoDescription" class="article-seo-geo__row"><b>SEO 描述：</b>{{ article.seoDescription }}</div>
              <div v-if="article.seoKeywords" class="article-seo-geo__row"><b>SEO 关键词：</b>{{ article.seoKeywords }}</div>
              <div v-if="article.llmsSummary" class="article-seo-geo__row"><b>AI 搜索引擎摘要：</b>{{ article.llmsSummary }}</div>
              <div v-if="article.geoCitationSummary" class="article-seo-geo__row"><b>AI 引用摘要：</b>{{ article.geoCitationSummary }}</div>
            </div>
          </a-card>

          <a-card v-else :bordered="false">
            <!-- 读失败与「真的不存在」分开念：读不到时不许说成后者 -->
            <a-empty v-if="loadFailure" description="这一篇没读到，不代表文章已被删除" />
            <a-empty v-else description="文章不存在或已被删除" />
          </a-card>

          <!-- Spec-K Q-P3 定稿 (a)：译稿在后台看得见、改得动（改造前只有 /versions 那条口读得到，界面上一个字都没有） -->
          <a-card
            title="语言档（译文）"
            :bordered="false"
            style="margin-top: 16px"
          >
            <!-- 语言档口径（源语言决定审核发布、译文怎么来）已搬进引导机器人（页头问号可复看） -->
            <a-alert
              v-if="staleHint"
              type="warning"
              show-icon
              message="译文已过期"
              :description="`源稿已更新，但以下语言的译文尚未重译：${staleHint}。请先点下方「生成/重译启用语言」，再发布。`"
              style="margin-bottom: 12px"
            />
            <a-button
              type="primary"
              size="small"
              style="margin-bottom: 12px"
              :loading="translating"
              :disabled="translating || !canWrite"
              @click="translateArticle"
            >
              生成/重译启用语言
            </a-button>

            <div v-for="v in localeVersions" :key="v.id" class="locale-block">
              <div class="locale-head">
                <a-tag color="geekblue">{{ v.locale }}</a-tag>
                <a-tag v-if="v.translationStatus === 'translated'" color="green">机器已译</a-tag>
                <a-tag v-if="staleLocales.has(v.locale)" color="orange">译文过期</a-tag>
                <span class="locale-meta">{{ v.aiModel || '模型未记录' }} · 更新于 {{ formatTime(v.updatedAt) }}</span>
                <a-button v-if="editingLocaleId !== v.id" size="small" @click="startEditLocale(v)">改</a-button>
              </div>

              <template v-if="editingLocaleId !== v.id">
                <div class="locale-title">{{ v.title }}</div>
                <div class="locale-summary">{{ v.summary }}</div>
                <div class="locale-seo">
                  <div><b>SEO 标题：</b>{{ v.seoTitle || '—' }}</div>
                  <div><b>SEO 描述：</b>{{ v.seoDescription || '—' }}</div>
                  <div><b>SEO 关键词：</b>{{ v.keywords || '—' }}</div>
                  <div><b>AI 搜索引擎摘要：</b>{{ v.llmsSummary || '—' }}</div>
                  <div><b>AI 引用摘要：</b>{{ v.geoCitationSummary || '—' }}</div>
                </div>
                <pre class="locale-body">{{ v.contentMd }}</pre>
              </template>
              <template v-else>
                <a-input v-model:value="localeDraft.title" placeholder="这一档的标题" style="margin-bottom: 8px" />
                <a-textarea
                  v-model:value="localeDraft.summary"
                  :rows="2"
                  placeholder="这一档的摘要"
                  style="margin-bottom: 8px"
                />
                <a-input v-model:value="localeDraft.seoTitle" placeholder="这一档的 SEO 标题" style="margin-bottom: 8px" />
                <a-textarea
                  v-model:value="localeDraft.seoDescription"
                  :rows="2"
                  placeholder="这一档的 SEO 描述"
                  style="margin-bottom: 8px"
                />
                <a-textarea
                  v-model:value="localeDraft.llmsSummary"
                  :rows="2"
                  placeholder="这一档的 AI 搜索引擎摘要"
                  style="margin-bottom: 8px"
                />
                <a-textarea
                  v-model:value="localeDraft.geoCitationSummary"
                  :rows="2"
                  placeholder="这一档的 AI 引用摘要"
                  style="margin-bottom: 8px"
                />
                <a-textarea
                  v-model:value="localeDraft.contentMd"
                  :rows="12"
                  placeholder="这一档的正文（Markdown）"
                  style="margin-bottom: 8px"
                />
                <a-space>
                  <a-button type="primary" :loading="savingLocale" :disabled="savingLocale" @click="saveLocale(v)">保存这一档</a-button>
                  <a-button @click="cancelEditLocale">取消</a-button>
                </a-space>
              </template>
            </div>
          </a-card>

          <!-- M-P13 走查 #232：这一篇凭什么这么写，得能翻回当初喂给模型的那几份资料 -->
          <a-card
            v-if="article"
            title="用了哪几份资料"
            :bordered="false"
            style="margin-top: 16px"
          >
            <!-- 资料引用口径（顺序＝当初喂给模型的顺序）已搬进引导机器人（页头问号可复看） -->
            <div v-for="source in knowledgeSources" :key="source.quoteIndex" class="source-row">
              <a-tag color="blue">第 {{ source.quoteIndex }} 份</a-tag>
              <span class="source-title">{{ source.documentTitle || `资料 #${source.documentId}（题名未记录）` }}</span>
              <span class="source-meta">
                {{ source.chunkId ? `分块 ${source.chunkIndex != null ? source.chunkIndex + 1 : '-'}` : '整份文档' }}
                · {{ source.sourceType === 'like' ? '向量不可用时降级检索' : '向量检索命中' }}
              </span>
            </div>
            <a-empty
              v-if="!knowledgeSources.length && !sourcesLoadFailed"
              description="这一篇没有资料引用留痕——生成时没勾「引用企业资料」（手工新建的文章本来就没有这一栏）"
            />
            <a-alert
              v-else-if="!knowledgeSources.length && sourcesLoadFailed"
              type="error"
              show-icon
              message="这一栏没读到，不代表这一篇没引用资料"
              description="上面那句话是「真的没有留痕」才说的；读失败时这里不摆任何一份，也别拿空的清单当证据。"
            />
          </a-card>
        </a-col>

        <a-col :span="6">
          <a-card title="相关文章" :bordered="false">
            <a-list size="small" :data-source="relatedArticles" :split="false">
              <template #renderItem="{ item }">
                <a-list-item>
                  <a @click="goToDetail(item.id)">{{ item.title }}</a>
                </a-list-item>
              </template>
              <template #empty>
                <a-empty description="同栏目暂无其他文章" />
              </template>
            </a-list>
          </a-card>

          <a-card title="操作" style="margin-top: 16px" :bordered="false" v-if="article">
            <a-space direction="vertical" style="width: 100%">
              <a-button type="primary" block :disabled="!canWrite" @click="goToEdit">
                <EditOutlined /> 编辑文章
              </a-button>
              <a-popconfirm
                title="确定要删除这篇文章吗？"
                :disabled="!canWrite"
                @confirm="handleDelete"
              >
                <a-button type="primary" danger block :disabled="!canWrite">
                  <DeleteOutlined /> 删除文章
                </a-button>
              </a-popconfirm>
              <div v-if="!canWrite" class="write-blocked-note">
                {{ isPlatformMode ? '当前没有选定客户，编辑/删除先选一家客户' : '这一篇没读到，先别改也别删' }}
              </div>
            </a-space>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  EyeOutlined,
  LikeOutlined,
  ShareAltOutlined,
  UserOutlined,
  EditOutlined,
  DeleteOutlined,
} from '@ant-design/icons-vue'
import { articleManageApi } from '../../api/article'
import { describeHttpError } from '../../api/http'
import { formatTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import type {
  Article,
  ArticleKnowledgeSource,
  ArticleLocaleEdit,
  ArticleLocaleVersion,
  ArticleTranslationFreshness,
} from '../../types/article'
import { useAuthStore } from '../../stores/auth'
import { marked } from 'marked'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import PageTitle from '../../components/PageTitle.vue'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
// 语言档与资料引用两块口径都在 copy/robot.ts 一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()
const loading = ref(false)
const article = ref<Article | null>(null)
/** 读失败与「真的不存在」是两件事：前者不许念成后者，也不许给可点的写按钮 */
const loadFailure = ref('')

/** 超管没选客户＝平台档：能看、能知道归属，但写动作要落到某一家的账上 */
const isPlatformMode = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)
const canWrite = computed(() => !isPlatformMode.value && !loadFailure.value && article.value !== null)
const versions = ref<ArticleLocaleVersion[]>([])
/** 译文过期状态：源稿改过、译文没跟上时，这里给详情页和发布前提示同一份结论 */
const freshness = ref<ArticleTranslationFreshness | null>(null)
const staleLocales = computed(() => new Set(freshness.value?.staleLocales ?? []))
const staleHint = computed(() => freshness.value?.staleLabels || '')
const knowledgeSources = ref<ArticleKnowledgeSource[]>([])
/** 读失败与「真的没有留痕」是两件事：失败了不许念成后者 */
const sourcesLoadFailed = ref(false)

/**
 * 源语言那一档：后端写库时把它的 translation_status 记成 source，上面的正文卡摆的也是它。
 * 认不出来时退回「非 source 的都算译稿」，宁可少摆一档也不把源语言当译稿再摆一遍。
 */
const sourceVersion = computed(() => versions.value.find(v => v.translationStatus === 'source') ?? null)
const localeVersions = computed(() =>
  versions.value.filter(v => (sourceVersion.value ? v.id !== sourceVersion.value.id : v.translationStatus !== 'source'))
)
const editingLocaleId = ref<number | null>(null)
const localeDraft = ref<ArticleLocaleEdit>({})
const savingLocale = ref(false)

/** 后端详情接口会带 categoryName；没有就是真的没分类，不能写成「未分类」冒充 */
const categoryName = computed(() => article.value?.categoryName || '')

const keywordList = computed(() => {
  if (!article.value?.keywords) return []
  return article.value.keywords.split(',').filter(k => k.trim())
})

const renderedContent = computed(() => {
  if (!article.value?.content) return ''
  try {
    return marked.parse(article.value.content) as string
  } catch {
    return article.value.content
  }
})

const relatedArticles = ref<{ id: number; title: string }[]>([])

function goBack() {
  router.back()
}

function goToEdit() {
  if (isPlatformMode.value) {
    message.warning('当前没有选定客户，这一发没发出去（没有打开编辑）。请在右上角选一家客户。')
    return
  }
  if (!article.value || loadFailure.value) {
    message.warning('这一篇没读到，编辑打不开；请恢复后重新打开本页。')
    return
  }
  router.push({ name: 'workspace-article-edit', params: { id: article.value.id } })
}

function goToDetail(id: number) {
  router.push(`/workspace/articles/${id}`)
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    message.success('链接已复制')
  } catch {
    message.error('浏览器不允许复制，请手动复制地址栏链接')
  }
}

async function loadRelated(current: Article) {
  // 页面即栏目（V218 起文章分类已删除）：同栏目只看栏目页 id
  const columnPageId = current.columnPageId
  if (!columnPageId) {
    relatedArticles.value = []
    return
  }
  try {
    const data: any = await articleManageApi.list({ tenantId: current.tenantId, columnPageId, page: 1, size: 6 })
    relatedArticles.value = (data?.records || [])
      .filter((item: any) => item.id !== current.id)
      .slice(0, 5)
      .map((item: any) => ({ id: item.id, title: item.title }))
  } catch {
    // 相关文章只是补充信息，加载失败就留空，不用假数据顶替
    relatedArticles.value = []
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function handleDelete() {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    if (isPlatformMode.value) {
      message.warning('当前没有选定客户，这一发没发出去（没有删除）。请在右上角选一家客户。')
      return
    }
    if (!article.value || loadFailure.value) {
      message.warning('这一篇没读到，删除没有执行；请恢复后重新打开本页。')
      return
    }
    try {
      await articleManageApi.delete(article.value.id)
      message.success('删除成功')
      router.push('/workspace/articles')
    } catch (error) {
      message.error(`删除失败：${describeHttpError(error)}`)
    }
  })
}

async function loadVersions(id: number) {
  try {
    const data = await articleManageApi.versions(id)
    versions.value = Array.isArray(data) ? (data as ArticleLocaleVersion[]) : []
  } catch (error) {
    // 读不到就整块不摆，也不拿源语言那一版冒充「有译文」——但必须说人话，不能静默
    versions.value = []
    message.warning(`语言档读取失败：${describeHttpError(error)}`)
  }
}

const translating = ref(false)
async function translateArticle() {
  if (!article.value || translating.value) {
    return
  }
  translating.value = true
  try {
    const result = await articleManageApi.translate(article.value.id)
    message.success(`已生成译文：${(result.targetLocales || []).join(' / ') || '无目标语言'}`)
    await loadVersions(article.value.id)
    await loadFreshness(article.value.id)
  } catch (error) {
    message.error(`翻译失败：${describeHttpError(error)}`)
  } finally {
    translating.value = false
  }
}

/** 译文过期状态单独读：读失败只说这一格，不把语言档一起判死 */
async function loadFreshness(id: number, tenantId?: number) {
  try {
    freshness.value = await articleManageApi.translationFreshness(id, tenantId)
  } catch (error) {
    freshness.value = null
    message.warning(`译文过期状态读取失败：${describeHttpError(error)}`)
  }
}

async function loadKnowledgeSources(id: number) {
  try {
    const data = await articleManageApi.knowledgeSources(id)
    knowledgeSources.value = Array.isArray(data) ? (data as ArticleKnowledgeSource[]) : []
    sourcesLoadFailed.value = false
  } catch (error) {
    // 读失败不许念成「这一篇没引用资料」：那一格的话只在真的读通了且是空的时候说
    knowledgeSources.value = []
    sourcesLoadFailed.value = true
  }
}

function startEditLocale(version: ArticleLocaleVersion) {
  editingLocaleId.value = version.id
  localeDraft.value = {
    title: version.title ?? '',
    summary: version.summary ?? '',
    contentMd: version.contentMd ?? '',
    seoTitle: version.seoTitle ?? '',
    seoDescription: version.seoDescription ?? '',
    llmsSummary: version.llmsSummary ?? '',
    geoCitationSummary: version.geoCitationSummary ?? '',
  }
}

function cancelEditLocale() {
  editingLocaleId.value = null
  localeDraft.value = {}
}

async function saveLocale(version: ArticleLocaleVersion) {
  if (!article.value) return
  savingLocale.value = true
  try {
    const saved = await articleManageApi.updateVersion(article.value.id, version.id, localeDraft.value)
    const merged = { ...version, ...(saved as ArticleLocaleVersion) }
    versions.value = versions.value.map(item => (item.id === version.id ? merged : item))
    editingLocaleId.value = null
    localeDraft.value = {}
    message.success(`${version.locale} 这一档已保存`)
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingLocale.value = false
  }
}

async function loadArticle() {
  const id = route.params.id
  if (!id) {
    message.error('文章ID不存在')
    return
  }

  loading.value = true
  loadFailure.value = ''
  try {
    const data = await articleManageApi.get(Number(id))
    article.value = data as Article
    loadRelated(data as Article)
    loadVersions(Number(id))
    loadFreshness(Number(id), (data as Article).tenantId)
    loadKnowledgeSources(Number(id))
  } catch (error) {
    article.value = null
    loadFailure.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  const card = ROBOT_PAGE_CARDS['article.detail.intro']
  robot.announce(
    { key: 'article.detail.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadArticle()
})
</script>

<style scoped lang="less">
.article-detail-page {
  width: 100%;

  &__notice {
    margin-bottom: 12px;
  }

  &__hint {
    margin-bottom: 12px;
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-dense);
    line-height: 20px;
  }

  .write-blocked-note {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    line-height: 1.6;
  }
}

.locale-block {
  padding: 12px 0;
  border-top: 1px solid var(--admin-border-soft);

  &:first-of-type {
    border-top: none;
  }

  .locale-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;

    .locale-meta {
      flex: 1;
      font-size: var(--admin-font-size-caption);
      color: var(--admin-text-muted);
    }
  }

  .locale-title {
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    color: var(--admin-text-primary);
    margin-bottom: 6px;
  }

  .locale-summary {
    font-size: var(--admin-font-size-dense);
    color: var(--admin-text-secondary);
    margin-bottom: 8px;
  }

  .locale-body {
    max-height: 260px;
    overflow-y: auto;
    background: var(--admin-surface-subtle);
    padding: 12px;
    font-size: var(--admin-font-size-dense);
    line-height: 1.7;
    white-space: pre-wrap;
    color: #434343;
  }
}

.source-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 8px 0;
  border-top: 1px solid var(--admin-border-soft);
  font-size: var(--admin-font-size-dense);

  &:first-of-type {
    border-top: none;
  }

  .source-title {
    flex: 1;
    color: var(--admin-text-primary);
  }

  .source-meta {
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);
  }
}

.article-meta {
  font-size: var(--admin-font-size-body);
  color: var(--admin-text-muted);
  margin-bottom: 16px;

  .category-empty {
    color: var(--admin-text-muted);
  }
}

.article-keywords {
  margin-bottom: 16px;
}

.article-summary {
  padding: 16px;
  background: var(--admin-border-soft);
  border-radius: 4px;
  font-size: var(--admin-font-size-body);
  line-height: 1.8;
  color: var(--admin-text-secondary);
}

.article-content {
  font-size: var(--admin-font-size-body);
  line-height: 2;
  color: var(--admin-text-primary);

  h2 {
    font-size: var(--admin-font-size-page);
    font-weight: 600;
    margin: 32px 0 16px;
    color: var(--admin-text-primary);
    padding-bottom: 8px;
    border-bottom: 2px solid var(--admin-primary);
  }

  h3 {
    font-size: var(--admin-font-size-title);
    font-weight: 600;
    margin: 24px 0 12px;
    color: var(--admin-text-primary);
  }

  p {
    margin: 16px 0;
    text-indent: 2em;
  }

  ul,
  ol {
    margin: 16px 0;
    padding-left: 2em;
  }

  li {
    margin: 8px 0;
  }

  pre {
    background: var(--admin-border-soft);
    padding: 16px;
    border-radius: 4px;
    overflow-x: auto;
    margin: 16px 0;
  }

  code {
    font-family: 'Consolas', 'Monaco', monospace;
    font-size: var(--admin-font-size-body);
  }

  strong {
    color: var(--admin-primary);
  }
}
</style>
