<template>
  <PortalPageShell v-slot="{ shell }">
    <div v-if="loading" class="portal-article__state">{{ portalCopy(shell?.locale).articleLoading }}</div>
    <div v-else-if="errorKind" class="portal-article__state">
      <h1>{{ errorKind === 'notFound' ? portalCopy(shell?.locale).articleNotFound : portalCopy(shell?.locale).articleLoadFailed }}</h1>
      <!-- 后端原话是中文；英文站只念上面那句本地化标题，不把中文错误串挂在英文页上 -->
      <p v-if="errorDetail && !isEnglishLocale(shell?.locale)" class="portal-article__detail">{{ errorDetail }}</p>
      <router-link to="/">{{ portalCopy(shell?.locale).backToHome }}</router-link>
    </div>
    <article v-else-if="article" class="portal-article">
      <nav class="portal-article__crumbs" aria-label="面包屑">
        <router-link to="/">{{ portalCopy(shell?.locale).breadcrumbHome }}</router-link>
        <span aria-hidden="true">/</span>
        <router-link v-if="article.categoryName" :to="categoryLink">{{ article.categoryName }}</router-link>
        <router-link v-else to="/news">{{ portalCopy(shell?.locale).breadcrumbCapabilities }}</router-link>
        <span aria-hidden="true">/</span>
        <span class="portal-article__crumbs-current">{{ article.title }}</span>
      </nav>
      <!-- 与 PortalDynamicPage 同一句身份横幅：预览的人在详情页也不能失去「这是哪一套」的线索。
           壳数据走同一条令牌，所以名字跟着内容一起变。 -->
      <p v-if="reviewActive" class="portal-article__identity">
        你现在看的是：{{ shell?.siteName || '（这一站没有站点名）' }}<template v-if="shell?.siteCode"> · 站码 {{ shell.siteCode }}</template>
      </p>
      <p v-if="reviewActive" class="portal-article__notice">{{ readonlyNotice }}</p>
      <header class="portal-article__header">
        <h1>{{ article.title }}</h1>
        <p v-if="article.summary" class="portal-article__summary">{{ article.summary }}</p>
        <ul class="portal-article__meta">
          <li v-if="article.publishedAt">{{ formatDate(article.publishedAt) }}</li>
          <li v-if="article.authorName">{{ article.authorName }}</li>
          <li v-if="article.categoryName">
            <router-link :to="categoryLink">{{ article.categoryName }}</router-link>
          </li>
          <li v-if="article.source">{{ portalCopy(shell?.locale).articleSource }}{{ article.source }}</li>
          <li v-if="article.verifiedAt">{{ portalCopy(shell?.locale).lastVerified }}{{ formatDate(article.verifiedAt) }}</li>
        </ul>
      </header>

      <img v-if="article.coverImage" :src="article.coverImage" :alt="article.title || '文章封面'" class="portal-article__cover" width="1200" height="675" decoding="async" />

      <section v-if="citationPoints.length" class="portal-article__keypoints">
        <h2>{{ portalCopy(shell?.locale).keyPoints }}</h2>
        <ul>
          <li v-for="point in citationPoints" :key="point">{{ point }}</li>
        </ul>
      </section>

      <div v-if="bodyHtml" class="portal-article__body" v-html="bodyHtml" />
      <p v-else class="portal-article__state">{{ portalCopy(shell?.locale).articleBodyEmpty }}</p>

      <ul v-if="article.tags?.length" class="portal-article__tags">
        <li v-for="tag in article.tags" :key="tag">{{ tag }}</li>
      </ul>

      <nav class="portal-article__neighbours">
        <router-link v-if="article.prev" :to="article.prev.link">{{ portalCopy(shell?.locale).previousArticle }}{{ article.prev.title }}</router-link>
        <span v-else />
        <router-link v-if="article.next" :to="article.next.link">{{ portalCopy(shell?.locale).nextArticle }}{{ article.next.title }}</router-link>
      </nav>

      <!-- 相关阅读：同交付线（分类）优先，最多 2 篇；取不到分类就取最新，仍剔除当前篇 -->
      <section v-if="related.length" class="portal-article__related">
        <h2>{{ portalCopy(shell?.locale).articleRelated }}</h2>
        <ul>
          <li v-for="item in related" :key="item.id">
            <router-link :to="item.link">{{ item.title }}</router-link>
            <span v-if="item.categoryName">{{ item.categoryName }}</span>
          </li>
        </ul>
      </section>

      <!-- 内容到线索的路：详情页尾部固定 CTA（Spec §3.3）。
           品牌名与联系方式只读企业资料（portal_company_info），AI 正文不写联系方式，避免写错或编造。 -->
      <section class="portal-article__cta">
        <h2>{{ portalCopy(shell?.locale).articleCtaTitle }}</h2>
        <p>{{ portalCopy(shell?.locale).articleCtaText(shell?.company?.name?.trim() || '') }}</p>
        <ul v-if="ctaContacts(shell).length" class="portal-article__cta-contacts">
          <li v-for="item in ctaContacts(shell)" :key="item.label">
            <span>{{ item.label }}</span>
            <a v-if="item.href" :href="item.href">{{ item.value }}</a>
            <span v-else>{{ item.value }}</span>
          </li>
        </ul>
        <router-link to="/contact" class="portal-article__cta-btn">{{ portalCopy(shell?.locale).articleCtaButton }}</router-link>
      </section>

      <!-- 评论与点赞能力保留在后端与组件里（含测试），但本期不对外开放：线上文章页不摆入口。
           能力本身仍可由预览/测试环境验证，不需要靠一个常驻界面占位。 -->
      <p v-if="isPreviewContext(shell)" class="portal-article__preview-note">
        {{ portalCopy(shell?.locale).articlePreviewNote }}
      </p>
    </article>
  </PortalPageShell>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useHead } from '@unhead/vue'
import PortalPageShell from './PortalPageShell.vue'
import { fetchArticle, fetchArticles, PortalApiError, type PortalArticleDetail, type PortalArticleItem, type PortalSiteShell } from './api/portalPublic'
import { isPreviewContext } from './blocks/types'
import { renderMarkdown } from './portalMarkdown'
import { formatDate } from '../utils/format'
import { isEnglishLocale, portalCopy } from './copy'
import { SITE_PREVIEW_NOTICE, reviewTokenOf, useReviewMode } from './useReviewMode'

/**
 * 门户文章详情页。路由 /news/:idOrSlug 与 sitemap、llms.txt 里的链接同源（PortalUrls），
 * 爬虫按 sitemap 抓过来必须能看到正文，而不是一个 200 的空壳首页。
 */
const route = useRoute()
const article = ref<PortalArticleDetail | null>(null)
/** 同交付线的 2 篇相关阅读（Spec §4.4）；取不到就整块不出现 */
const related = ref<PortalArticleItem[]>([])
const loading = ref(true)
/**
 * 读失败分成两档：404 与其它（后端 message）。文案由模板按站点语言取（脚本这层不揣测语言），
 * `errorDetail` 只留给后端原话——真错照原样念，正是本仓库对读失败的一贯口径。
 */
const errorKind = ref<'notFound' | 'failed' | null>(null)
const errorDetail = ref('')

// 预览态也要接：一是把地址栏里的令牌重新「记住」，路由守卫才能把后续每一跳的地址补上
// （列表页卸载时会把记住的令牌清掉，详情页不接就是断链的第一现场）；二是横幅在详情页不缺席。
const { activate, enabled: reviewEnabled, sitePreview } = useReviewMode()
const reviewActive = computed(() => reviewEnabled.value && !!article.value)
const readonlyNotice = computed(() => (sitePreview.value
  ? SITE_PREVIEW_NOTICE
  : '这条预览链接是只读的：页面上能翻，但修改意见不能在这里提交。'))

/** 评论区要用同一个 key 去要评论：数字 id 与中文 slug 两条路后端都认（ReaderCommentService 判 \d+） */
const idOrSlug = computed(() => String(route.params.idOrSlug || ''))

const bodyHtml = computed(() => renderMarkdown(article.value?.contentMd))

const categoryLink = computed(() => `/news?category=${encodeURIComponent(article.value?.categorySlug || '')}`)

interface CtaContact {
  label: string
  value: string
  href?: string
}

/**
 * 文末固定 CTA 展示的联系方式只读企业资料（portal_company_info 经站点壳下发），
 * AI 正文一律不写联系方式——事实源唯一，改资料即可全站生效，也不会被模型编错。
 */
function ctaContacts(shell?: PortalSiteShell | null): CtaContact[] {
  const copy = portalCopy(shell?.locale)
  const company = shell?.company
  const items: CtaContact[] = []
  const phone = company?.phone?.trim()
  if (phone) {
    items.push({ label: copy.contactPhone, value: phone, href: `tel:${phone}` })
  }
  const email = company?.email?.trim()
  if (email) {
    items.push({ label: copy.contactEmail, value: email, href: `mailto:${email}` })
  }
  return items
}

/** geo_citation_summary 是一行式要点，拆成列表更好读；一条都拆不出来就不显示这块 */
const citationPoints = computed<string[]>(() => {
  const raw = article.value?.citationSummary?.trim()
  if (!raw) {
    return []
  }
  return raw
    .split(/[；;\n]/)
    .map((item) => item.replace(/[。.]\s*$/, '').trim())
    .filter(Boolean)
})

/** 结构化数据配坏了就不进 head，宁可少一份 JSON-LD，也不要给爬虫一段解析不了的脚本 */
function isJsonDocument(raw: string | null | undefined): raw is string {
  if (!raw) {
    return false
  }
  try {
    JSON.parse(raw)
    return true
  } catch {
    return false
  }
}

useHead({
  title: computed(() => article.value?.seo?.seoTitle || article.value?.title || '文章'),
  meta: computed(() => {
    const seo = article.value?.seo
    const items: Record<string, string>[] = []
    if (seo?.seoDescription) items.push({ name: 'description', content: seo.seoDescription })
    if (seo?.seoKeywords) items.push({ name: 'keywords', content: seo.seoKeywords })
    // 后端回 404 的内容必须告诉爬虫别收录，否则等于把软 404 又养回来
    items.push({ name: 'robots', content: article.value ? (seo?.robotsMeta || 'index,follow') : 'noindex,follow' })
    if (seo?.ogTitle) items.push({ property: 'og:title', content: seo.ogTitle })
    if (seo?.ogDescription) items.push({ property: 'og:description', content: seo.ogDescription })
    if (seo?.ogImage) items.push({ property: 'og:image', content: seo.ogImage })
    return items
  }),
  link: computed(() => (article.value?.seo?.canonicalUrl
      ? [{ rel: 'canonical', href: article.value.seo.canonicalUrl }]
      : [])),
  script: computed(() => {
    // Article 与 FAQPage 是两份独立的 schema，合并成一段会让爬虫读到混合类型，所以各出一个 ld+json
    const docs = [article.value?.seo?.schemaJson, article.value?.seo?.faqJson]
    return docs.filter(isJsonDocument).map((raw) => ({
      type: 'application/ld+json',
      // JSON 字符串里的 </ 会提前闭合这段脚本，转义成 <\/ 之后 JSON 依然合法
      innerHTML: raw.replace(/<\//g, '<\\/'),
    }))
  })
})

async function loadRelated(item: PortalArticleDetail) {
  related.value = []
  try {
    // 分类筛选依赖栏目页在线（columnPageIdOf）；/capabilities 按 D5 下线后，带 category 取数会 404。
    // 所以这里取最新一页，再在本地按「同分类优先」排，仍剔除当前篇、最多两篇。
    const page = await fetchArticles({ size: 12 })
    // 路由可能已经换到下一篇：只认「发起这次请求的那一篇」仍在屏上的结果
    if (article.value?.id !== item.id) {
      return
    }
    const others = page.records.filter((row) => row.id !== item.id)
    const sameCategory = item.categorySlug
      ? others.filter((row) => row.categorySlug === item.categorySlug)
      : []
    related.value = [...sameCategory, ...others.filter((row) => row.categorySlug !== item.categorySlug)].slice(0, 2)
  } catch {
    related.value = []
  }
}

async function load(idOrSlug: string) {
  loading.value = true
  related.value = []
  errorKind.value = null
  errorDetail.value = ''
  try {
    article.value = await fetchArticle(idOrSlug)
    // 不阻塞正文渲染：相关阅读是尾部增强， 取不到也不影响文章可读
    void loadRelated(article.value)
  } catch (error) {
    article.value = null
    if (error instanceof PortalApiError && error.status === 404) {
      errorKind.value = 'notFound'
    } else {
      errorKind.value = 'failed'
      errorDetail.value = (error as Error).message || ''
    }
  } finally {
    loading.value = false
    window.scrollTo({ top: 0 })
  }
}

onMounted(() => load(idOrSlug.value))
watch(() => route.params.idOrSlug, value => {
  if (route.name === 'portal-article-detail') {
    load(String(value || ''))
  }
})
// 与 PortalDynamicPage 同一套口径：令牌只认地址栏，进来就激活、地址上没了就整体退出。
// 离开门户的清场在路由层 afterEach（不能放在 onUnmounted：切页时新页先挂、旧页后卸，
// 卸载钩子会把下一页刚激活的预览态一起抹掉——这正是断链的第一现场）。
const reviewToken = computed(() => reviewTokenOf(route.query))
watch(reviewToken, token => activate(token), { immediate: true })
</script>

<style scoped lang="less">
.portal-article {
  background: #fff;
  border-radius: 8px;
  padding: 40px;
  color: #1f2937;

  &__identity {
    margin: 0 0 16px;
    padding: 8px 16px;
    background: rgba(22, 119, 255, 0.08);
    border: 1px solid rgba(22, 119, 255, 0.25);
    border-radius: 6px;
    color: #0958d9;
    font-size: 13px;
    font-weight: 600;
  }

  &__notice {
    margin: 0 0 24px;
    padding: 10px 14px;
    border: 1px dashed #d9d9d9;
    border-radius: 10px;
    background: #fffef7;
    font-size: 13px;
    color: #4b5563;
  }

  &__state {
    background: #fff;
    border-radius: 8px;
    padding: 48px;
    text-align: center;
    color: #6b7280;
  }

  &__detail {
    margin: 8px 0 16px;
    font-size: 13px;
    color: #9ca3af;
  }

  &__crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 0 0 20px;
    font-size: 13px;
    color: #9ca3af;

    a {
      color: #2563eb;
      text-decoration: none;

      &:hover {
        text-decoration: underline;
      }
    }

    &-current {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #6b7280;
    }
  }

  &__header h1 {
    font-size: 30px;
    line-height: 1.35;
    margin: 0 0 12px;
  }

  &__summary {
    font-size: 16px;
    color: #4b5563;
    margin: 0 0 16px;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    list-style: none;
    margin: 0 0 24px;
    padding: 0;
    font-size: 13px;
    color: #9ca3af;

    a {
      color: #2563eb;
      text-decoration: none;
    }
  }

  &__cover {
    width: 100%;
    height: auto;
    border-radius: 6px;
    margin-bottom: 24px;
  }

  &__keypoints {
    margin-bottom: 28px;
    padding: 16px 20px;
    border-left: 3px solid #2563eb;
    background: #f8fafc;
    border-radius: 0 6px 6px 0;

    h2 {
      font-size: 15px;
      margin: 0 0 8px;
      color: #1f2937;
    }

    ul {
      margin: 0;
      padding-left: 20px;
      font-size: 15px;
      line-height: 1.8;
      color: #374151;
    }
  }

  &__body {
    font-size: 16px;
    line-height: 1.9;

    :deep(h2) {
      font-size: 22px;
      margin: 32px 0 12px;
    }

    :deep(h3) {
      font-size: 18px;
      margin: 28px 0 10px;
    }

    :deep(p), :deep(li) {
      margin: 0 0 14px;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
    }

    :deep(video) {
      display: block;
      max-width: 100%;
      height: auto;
      margin: 0 0 16px;
      background: #000;
      border-radius: 8px;
    }

    :deep(pre) {
      background: #f3f4f6;
      padding: 16px;
      border-radius: 6px;
      overflow-x: auto;
    }

    :deep(blockquote) {
      margin: 0 0 16px;
      padding-left: 16px;
      border-left: 3px solid #e5e7eb;
      color: #6b7280;
    }
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    list-style: none;
    padding: 0;
    margin: 28px 0 0;

    li {
      background: #f3f4f6;
      border-radius: 4px;
      padding: 4px 10px;
      font-size: 13px;
      color: #4b5563;
    }
  }

  &__related {
    margin-top: 40px;
    padding-top: 24px;
    border-top: 1px solid #eef0f3;

    h2 {
      margin: 0 0 16px;
      font-size: 18px;
      color: #1f2937;
    }

    ul {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 8px 12px;
      padding: 14px 16px;
      border: 1px solid #e5e7eb;
      border-radius: 8px;

      a {
        color: #1f2937;
        font-size: 15px;
        font-weight: 600;
        text-decoration: none;

        &:hover {
          color: #2563eb;
        }
      }

      span {
        font-size: 12px;
        color: #9ca3af;
      }
    }
  }

  &__cta {
    margin-top: 40px;
    padding: 28px 32px;
    border-radius: 10px;
    background: #0b1f3a;
    color: #fff;

    h2 {
      margin: 0 0 8px;
      font-size: 22px;
      color: #fff;
    }

    p {
      margin: 0 0 18px;
      font-size: 15px;
      line-height: 1.8;
      color: rgba(255, 255, 255, 0.78);
    }

    &-contacts {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 24px;
      margin: 0 0 18px;
      padding: 0;
      list-style: none;

      li {
        display: flex;
        align-items: baseline;
        gap: 8px;
        font-size: 15px;
      }

      span {
        font-size: 13px;
        color: rgba(255, 255, 255, 0.6);
      }

      a {
        color: #fff;
        font-weight: 600;
        text-decoration: none;

        &:hover {
          text-decoration: underline;
        }
      }
    }

    &-btn {
      display: inline-block;
      padding: 10px 24px;
      border-radius: 999px;
      background: #1664ff;
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;

      &:hover {
        background: #0f55e0;
      }
    }
  }

  &__preview-note {
    margin: 36px 0 0;
    padding: 16px 20px;
    border-left: 3px solid #2563eb;
    background: #f8fafc;
    border-radius: 0 6px 6px 0;
    font-size: 14px;
    color: #4b5563;
  }

  &__neighbours {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: 36px;
    padding-top: 20px;
    border-top: 1px solid #eef0f3;
    font-size: 14px;

    a {
      color: #2563eb;
      text-decoration: none;
      max-width: 45%;
    }
  }
}
</style>
