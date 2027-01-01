<template>
  <div class="article-detail-page">
    <a-spin :spinning="loading">
      <header class="detail-topbar">
        <div class="detail-topbar__main">
          <button type="button" class="icon-btn" aria-label="返回" title="返回" @click="goBack">
            <ArrowLeftOutlined />
          </button>
          <div class="detail-heading">
            <h1 class="detail-title">{{ article?.title || '文章详情' }}</h1>
            <div class="detail-status-row">
              <Transition name="fade" mode="out-in">
                <span v-if="article" :key="article.status || 'none'" class="status-pill" :class="`is-${statusTone}`">
                  <span class="status-dot"></span>
                  {{ articleStatusMeta(article.status).label }}
                </span>
              </Transition>
              <span v-if="article?.tenantName" class="tenant-pill">归属客户：{{ article.tenantName }}</span>
            </div>
          </div>
        </div>
        <div class="detail-topbar__actions">
          <a-button @click="copyLink">
            <template #icon><ShareAltOutlined /></template>
            复制本页链接
          </a-button>
          <a-button :loading="translating" :disabled="translating || !canWrite" @click="translateArticle">
            翻译
          </a-button>
          <a-button type="primary" :disabled="!canWrite" @click="goToEdit">
            <template #icon><EditOutlined /></template>
            编辑
          </a-button>
        </div>
      </header>

      <!-- 平台档能看这一篇、也能看出它属于哪家，但编辑/删除要落到某一家的账上：
           没选客户时先摆说明、按钮置灰，别让人点了才被后端拒 -->
      <!-- 读失败排在第一位：哪种档位下都要先把「没读到」说出来，不能被「只读」那条盖住。
           失败提示收成标题下一条紧凑 inline 条。 -->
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

      <div class="detail-layout">
        <main class="reading-column">
          <UiCard v-if="article" class="reading-panel reading-card" padding="lg">
            <div class="reading-meta">
              <span class="reading-meta__item">
                <UserOutlined /> {{ article.authorName || article.source || '未填写来源' }}
              </span>
              <span class="reading-meta__item">
                <EyeOutlined /> {{ article.viewCount }} 浏览
              </span>
              <span class="reading-meta__item">
                <LikeOutlined /> {{ article.likeCount }} 点赞
              </span>
              <span class="reading-meta__item">{{ formatTime(article.publishedAt) }}</span>
            </div>

            <div v-if="keywordList.length" class="article-keywords">
              <span v-for="keyword in keywordList" :key="keyword" class="tag-chip">
                {{ keyword }}
              </span>
            </div>

            <div v-if="localeVersions.length" class="reading-lang">
              <span class="reading-lang__label">阅读语言</span>
              <UiSegmented v-model="activeLocaleValue" :options="localeSwitchOptions" size="md" aria-label="阅读语言" />
              <span v-if="activeLocaleVersion" class="reading-lang__note">译文预览，修改请到右侧「语言档（译文）」</span>
            </div>

            <hr class="reading-rule" />

            <div v-if="displayedSummary" class="article-summary">
              <strong>摘要：</strong>{{ displayedSummary }}
            </div>

            <Transition name="reading-fade" mode="out-in">
              <div :key="activeLocaleValue" class="article-content" v-html="displayedContent"></div>
            </Transition>
          </UiCard>

          <UiCard v-else class="reading-panel reading-card" padding="lg">
            <!-- 读失败与「真的不存在」分开念：读不到时不许说成后者 -->
            <a-empty v-if="loadFailure" description="这一篇没读到，不代表文章已被删除" />
            <a-empty v-else description="文章不存在或已被删除" />
          </UiCard>

          <!-- M-P13 走查 #232：这一篇凭什么这么写，得能翻回当初喂给模型的那几份资料 -->
          <UiCard v-if="article" class="reading-panel knowledge-card" padding="md">
            <template #header>
              <div class="section-heading">
                <h3 class="section-title">用了哪几份资料</h3>
                <p class="section-sub">按当初喂给模型的顺序排列</p>
              </div>
            </template>
            <div v-for="source in knowledgeSources" :key="source.quoteIndex" class="source-row">
              <span class="source-index">第 {{ source.quoteIndex }} 份</span>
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
          </UiCard>
        </main>

        <aside class="meta-column">
          <UiCard class="meta-card" padding="md">
            <template #header>
              <h3 class="section-title">文章信息</h3>
            </template>
            <dl v-if="article" class="meta-list">
              <div class="meta-row">
                <dt>作者</dt>
                <dd>{{ article.authorName || article.source || '未填写来源' }}</dd>
              </div>
              <div class="meta-row">
                <dt>栏目</dt>
                <dd>
                  <span v-if="categoryName" class="meta-pill">{{ categoryName }}</span>
                  <span v-else class="meta-muted category-empty">栏目未设置</span>
                </dd>
              </div>
              <div class="meta-row">
                <dt>发布时间</dt>
                <dd class="meta-num">{{ formatTime(article.publishedAt) }}</dd>
              </div>
              <div class="meta-row">
                <dt>SEO 摘要</dt>
                <dd>{{ article.summary || '—' }}</dd>
              </div>
            </dl>
            <p v-else class="meta-muted">暂无文章信息</p>

            <div v-if="article" class="meta-actions">
              <button type="button" class="meta-action" @click="translationDrawerOpen = true">
                <TranslationOutlined />
                语言档（译文）
              </button>
              <button type="button" class="meta-action" @click="versionDrawerOpen = true">
                <HistoryOutlined />
                版本历史
              </button>
            </div>
          </UiCard>

          <!-- SEO/GEO 跟语言档走：源语言档的字段只在源语言下生效，英文另有自己的那一档 -->
          <UiCard
            v-if="article && (article.seoTitle || article.seoDescription || article.seoKeywords || article.llmsSummary || article.geoCitationSummary)"
            class="meta-card"
            padding="md"
          >
            <template #header>
              <h3 class="section-title">SEO / GEO（{{ article.sourceLocale || '源语言档' }}）</h3>
            </template>
            <div class="article-seo-geo">
              <div v-if="article.seoTitle" class="article-seo-geo__row"><b>SEO 标题：</b>{{ article.seoTitle }}</div>
              <div v-if="article.seoDescription" class="article-seo-geo__row"><b>SEO 描述：</b>{{ article.seoDescription }}</div>
              <div v-if="article.seoKeywords" class="article-seo-geo__row"><b>SEO 关键词：</b>{{ article.seoKeywords }}</div>
              <div v-if="article.llmsSummary" class="article-seo-geo__row"><b>AI 搜索引擎摘要：</b>{{ article.llmsSummary }}</div>
              <div v-if="article.geoCitationSummary" class="article-seo-geo__row"><b>AI 引用摘要：</b>{{ article.geoCitationSummary }}</div>
            </div>
          </UiCard>

          <UiCard v-if="article" class="meta-card" padding="md">
            <template #header>
              <h3 class="section-title">操作</h3>
            </template>
            <div class="meta-op-list">
              <a-button block :disabled="!canWrite" @click="goToEdit">
                <template #icon><EditOutlined /></template>
                编辑文章
              </a-button>
              <a-popconfirm
                title="确定要删除这篇文章吗？"
                :disabled="!canWrite"
                @confirm="handleDelete"
              >
                <a-button danger block :disabled="!canWrite">
                  <template #icon><DeleteOutlined /></template>
                  删除文章
                </a-button>
              </a-popconfirm>
              <div v-if="!canWrite" class="write-blocked-note">
                {{ isPlatformMode ? '当前没有选定客户，编辑/删除先选一家客户' : '这一篇没读到，先别改也别删' }}
              </div>
            </div>
          </UiCard>

          <UiCard class="meta-card" padding="md">
            <template #header>
              <h3 class="section-title">相关文章</h3>
            </template>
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
          </UiCard>
        </aside>
      </div>
    </a-spin>

    <!-- 语言档（译文）抽屉：默认只读摆出译稿本身，点「改」才变输入框 -->
    <UiDrawer
      v-model:open="translationDrawerOpen"
      title="语言档（译文）"
      subtitle="源语言决定审核发布，译文按语言档分别保存"
      :width="480"
    >
      <!-- 语言档口径（源语言决定审核发布、译文怎么来）已搬进引导机器人（页头问号可复看） -->
      <a-alert
        v-if="staleHint"
        type="warning"
        show-icon
        message="译文已过期"
        :description="`源稿已更新，但以下语言的译文尚未重译：${staleHint}。请先点下方「生成/重译启用语言」，再发布。`"
        class="drawer-alert"
      />
      <div class="drawer-toolbar">
        <a-button
          :loading="translating"
          :disabled="translating || !canWrite"
          @click="translateArticle"
        >
          生成/重译启用语言
        </a-button>
      </div>

      <div v-for="v in localeVersions" :key="v.id" class="locale-block">
        <div class="locale-head">
          <span class="locale-tag">{{ v.locale }}</span>
          <span v-if="v.translationStatus === 'translated'" class="locale-status is-green">机器已译</span>
          <span v-if="staleLocales.has(v.locale)" class="locale-status is-orange">译文过期</span>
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
            <a-button :loading="savingLocale" :disabled="savingLocale" @click="saveLocale(v)">保存这一档</a-button>
            <a-button @click="cancelEditLocale">取消</a-button>
          </a-space>
        </template>
      </div>
      <a-empty v-if="!localeVersions.length" description="还没有译文语言档" />
    </UiDrawer>

    <!-- 版本历史与当前状态抽屉 -->
    <UiDrawer
      v-model:open="versionDrawerOpen"
      title="版本历史"
      subtitle="按语言档列出最近更新时间"
      :width="420"
    >
      <div v-if="versions.length" class="version-list">
        <div v-for="v in versions" :key="v.id" class="version-item">
          <span class="version-dot" :class="{ 'is-source': v.translationStatus === 'source' }"></span>
          <div class="version-body">
            <div class="version-head">
              <strong class="version-locale">{{ v.locale }}</strong>
              <span v-if="v.translationStatus === 'source'" class="locale-status">源语言</span>
              <span v-else-if="v.translationStatus === 'translated'" class="locale-status is-green">机器已译</span>
              <span v-if="staleLocales.has(v.locale)" class="locale-status is-orange">译文过期</span>
            </div>
            <span class="version-title">{{ v.title || '（无标题）' }}</span>
            <small class="version-time">{{ v.aiModel || '模型未记录' }} · 更新于 {{ formatTime(v.updatedAt) }}</small>
          </div>
        </div>
      </div>
      <a-empty v-else description="还没有版本记录" />

      <div v-if="article" class="version-status">
        <h4 class="section-title">当前状态</h4>
        <dl class="meta-list">
          <div class="meta-row">
            <dt>状态</dt>
            <dd>{{ articleStatusMeta(article.status).label }}</dd>
          </div>
          <div class="meta-row">
            <dt>创建时间</dt>
            <dd class="meta-num">{{ formatTime(article.createdAt) }}</dd>
          </div>
          <div class="meta-row">
            <dt>最近更新</dt>
            <dd class="meta-num">{{ formatTime(article.updatedAt) }}</dd>
          </div>
        </dl>
      </div>
    </UiDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import {
  ArrowLeftOutlined,
  EyeOutlined,
  LikeOutlined,
  ShareAltOutlined,
  UserOutlined,
  EditOutlined,
  DeleteOutlined,
  TranslationOutlined,
  HistoryOutlined,
} from '@ant-design/icons-vue'
import { articleManageApi } from '../../api/article'
import { describeHttpError } from '../../api/http'
import { formatTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import { articleStatusMeta } from '../../utils/contentStatus'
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
import { UiCard, UiDrawer, UiSegmented } from '../../components/ui'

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

/** 右侧抽屉：翻译详情 / 版本历史，正文只留阅读所需 */
const translationDrawerOpen = ref(false)
const versionDrawerOpen = ref(false)

/** 阅读语言分段：默认源语言，有译文时可切过去只读预览；正文切换淡入 */
const activeLocaleValue = ref<string>('source')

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

const localeSwitchOptions = computed(() => [
  { label: article.value?.sourceLocale || '源语言', value: 'source' },
  ...localeVersions.value.map(v => ({ label: v.locale, value: `version-${v.id}` })),
])

const activeLocaleVersion = computed(() => {
  if (activeLocaleValue.value === 'source') return null
  return versions.value.find(v => `version-${v.id}` === activeLocaleValue.value) ?? null
})

watch(localeVersions, (list) => {
  if (activeLocaleValue.value === 'source') return
  if (!list.some(v => `version-${v.id}` === activeLocaleValue.value)) {
    activeLocaleValue.value = 'source'
  }
})

const statusTone = computed(() => {
  const status = article.value?.status || ''
  if (status === 'published' || status === 'approved') return 'green'
  if (status === 'rejected') return 'danger'
  if (status === 'pending_review') return 'accent'
  if (status === 'draft' || status === 'scheduled' || status === 'offline') return 'orange'
  return 'neutral'
})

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

const displayedSummary = computed(() => activeLocaleVersion.value?.summary || article.value?.summary || '')

const displayedContent = computed(() => {
  const version = activeLocaleVersion.value
  if (version) {
    const md = version.contentMd || ''
    try {
      return marked.parse(md) as string
    } catch {
      return md
    }
  }
  return renderedContent.value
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
  padding-bottom: 28px;

  &__notice {
    margin: 0 0 var(--ui-gap);
    padding: 6px 10px;
    border-radius: 12px;
  }

  &__hint {
    margin: 0 0 var(--ui-gap);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  .write-blocked-note {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }
}

.detail-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: flex-start;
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

  &__main {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
  }

  &__actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;

    :deep(.ant-btn) {
      height: var(--ui-control-height-md);
      border-radius: var(--ui-radius-btn);
      font-size: var(--ui-font-caption);
      box-shadow: var(--ui-shadow-control);
    }

    :deep(.ant-btn-primary) {
      color: #ffffff;
      background: var(--ui-accent-fill);
      border-color: transparent;
      box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);
    }

    :deep(.ant-btn-primary:not(:disabled):hover) {
      background: var(--ui-accent-hover);
    }

    :deep(.ant-btn-primary:disabled) {
      opacity: 0.55;
    }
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

.detail-heading {
  min-width: 0;
}

.detail-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-page-title);
  font-weight: var(--ui-font-page-title-weight);
  line-height: var(--ui-font-page-title-line);
  letter-spacing: -0.03em;
  word-break: break-word;
}

.detail-status-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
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

.tenant-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
}

.detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: var(--ui-gap);
  align-items: start;
}

.reading-column {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.reading-panel {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}

.reading-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);

  &__item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
  }
}

.article-keywords {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 10px;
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
}

.reading-lang {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;

  &__label {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__note {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }
}

.reading-rule {
  height: 1px;
  margin: 14px 0;
  background: var(--ui-hairline);
  border: 0;
}

.article-summary {
  padding: 12px 14px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  line-height: 1.75;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.article-content {
  margin-top: 14px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.85;
  word-break: break-word;

  :deep(h1),
  :deep(h2) {
    margin: 28px 0 12px;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: -0.015em;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(h3) {
    margin: 22px 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.4;
  }

  :deep(p) {
    margin: 14px 0;
  }

  :deep(ul),
  :deep(ol) {
    margin: 14px 0;
    padding-left: 22px;
  }

  :deep(li) {
    margin: 6px 0;
  }

  :deep(pre) {
    margin: 14px 0;
    padding: 14px;
    overflow-x: auto;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }

  :deep(code) {
    font-family: 'Consolas', 'Monaco', monospace;
    font-size: var(--ui-font-caption);
  }

  :deep(strong) {
    color: var(--ui-label);
    font-weight: 600;
  }

  :deep(img) {
    max-width: 100%;
    border-radius: var(--ui-radius-tile);
  }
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

.source-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 0;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);

  &:first-of-type {
    border-top: none;
  }

  .source-index {
    flex: none;
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    color: var(--ui-accent-text);
    font-size: var(--ui-font-micro);
    background: var(--ui-accent-soft);
    border-radius: var(--ui-radius-pill);
  }

  .source-title {
    flex: 1;
    min-width: 0;
    color: var(--ui-label);
  }

  .source-meta {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }
}

.meta-column {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.meta-card {
  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 10px;
  }
}

.meta-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}

.meta-row {
  display: flex;
  flex-direction: column;
  gap: 5px;

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

.meta-num {
  color: var(--ui-label-2) !important;
  font-variant-numeric: tabular-nums;
}

.meta-muted {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.meta-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}

.meta-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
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
}

.article-seo-geo {
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__row {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
    word-break: break-word;

    b {
      color: var(--ui-label);
      font-weight: 600;
    }
  }
}

.meta-op-list {
  display: flex;
  flex-direction: column;
  gap: 8px;

  :deep(.ant-btn) {
    height: var(--ui-control-height-md);
    border-radius: var(--ui-radius-btn);
    font-size: var(--ui-font-caption);
    box-shadow: var(--ui-shadow-control);
  }
}

/* 抽屉通用 */
.drawer-alert {
  margin-bottom: 12px;
  border-radius: 12px;
}

.drawer-toolbar {
  margin-bottom: 12px;

  :deep(.ant-btn) {
    height: var(--ui-control-height-md);
    border-radius: var(--ui-radius-btn);
    font-size: var(--ui-font-caption);
    box-shadow: var(--ui-shadow-control);
  }
}

.locale-block {
  padding: 12px 0;
  border-top: 1px solid var(--ui-hairline);

  &:first-of-type {
    border-top: none;
  }

  .locale-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;

    .locale-meta {
      flex: 1;
      min-width: 0;
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
      font-variant-numeric: tabular-nums;
    }
  }

  .locale-title {
    margin-bottom: 6px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  .locale-summary {
    margin-bottom: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.6;
  }

  .locale-seo {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    b {
      color: var(--ui-label);
      font-weight: 600;
    }
  }

  .locale-body {
    max-height: 260px;
    margin: 0;
    padding: 12px;
    overflow-y: auto;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
    white-space: pre-wrap;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
  }
}

.locale-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.locale-status {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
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
}

.version-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 2px 0;
}

.version-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.version-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  background: var(--ui-accent);
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--ui-accent-soft);

  &.is-source {
    background: var(--ui-green-text);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--ui-green-text) 14%, transparent);
  }
}

.version-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.version-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.version-locale {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.version-title {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  word-break: break-word;
}

.version-time {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.version-status {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-hairline);

  .section-title {
    margin-bottom: 10px;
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

.reading-fade-enter-active,
.reading-fade-leave-active {
  transition: opacity var(--ui-dur-fast) ease;
}

.reading-fade-enter-from,
.reading-fade-leave-to {
  opacity: 0;
}

@media (max-width: 1024px) {
  .detail-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .meta-column {
    position: static;
  }
}

@media (prefers-reduced-motion: reduce) {
  .icon-btn,
  .meta-action,
  .fade-enter-active,
  .fade-leave-active,
  .reading-fade-enter-active,
  .reading-fade-leave-active {
    transition: none;
  }
}
</style>
