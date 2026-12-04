<template>
  <div class="portal-dynamic-page" :style="pageStyle">
    <p v-if="loading" class="portal-dynamic-page__state">{{ copy.pageLoading }}</p>
    <p v-else-if="error" class="portal-dynamic-page__state">{{ english ? copy.pageLoadFailed : error }}</p>
    <template v-else-if="page">
      <!-- Q-P7-1(a)：令牌排在 `?site=` 前面是有意的设计（候选站不绑域名；SPA 会把 `?site=` 缓在
           sessionStorage，让缓存赢就是「内容对了、壳错了」），这条不改。改的是可见性：
           这里报的是**这次真的渲染出来的那一站**（壳数据也走同一条令牌，所以名字跟着内容一起变），
           客户指错套时一眼看得出错在哪。站名在建站那一步就带着「候选方案 N」，所以这一句同时答了「第几套」。 -->
      <p v-if="reviewActive && previewIdentity" class="portal-dynamic-page__identity">
        {{ previewIdentity }}
      </p>
      <!-- skippedBlocks 按后端契约是管理端线索（区块已下线这类），不该在访客页面上冒出来；
           只在预览链接里说，因为看到它的正是需要去把它换掉的人。 -->
      <p v-if="reviewActive && page.skippedBlocks?.length" class="portal-dynamic-page__state">
        本页有 {{ page.skippedBlocks.length }} 个区块当前不可显示，需要在「页面搭建」里替换掉
      </p>
      <p v-if="page.localeFallback" class="portal-dynamic-page__state">{{ copy.translationFallback }}</p>
      <!-- 渲染逻辑在 PortalViewportPreview 里和搭建器、AI 草稿比对视图共用：
           分两套写的话，「搭建器里看到的」和「客户在预览链接里看到的」迟早会不一致。
           圈选壳（区块外那圈虚线）只在真能圈选时套：整站预览没有写口，虚线框只会让客户
           以为每个区块都出了问题，而不表示「你可以圈它」。 -->
      <PortalViewportPreview
        :blocks="page.blocks"
        :theme="page.theme"
        :shell="shell"
        :review="canComment"
        :page-path="page.path"
      />
      <component :is="ReviewToolbar" v-if="canComment" />
      <!-- 这条链接不能提工单时（候选站整站预览按拍板 1A/R-3 没有写口，或作用域没问到），
           只把工具条藏起来是不够的：客户会以为「点了没反应」。当场说一句实话，
           他才知道要回平台答复，而不是在这页上反复圈。 -->
      <p v-else-if="reviewActive" class="portal-dynamic-page__notice">{{ readonlyNotice }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
// 区块样式必须全局生效：入口收敛到 styles/portal-preview.less（原先是本文件一份无 scoped 的 @import 副本）
import '@/styles/portal-preview.less'
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useHead } from '@vueuse/head'
import {
  fetchPublicPage,
  fetchReviewPage,
  fetchSiteShell,
  type PortalSiteShell,
  type RenderedPage
} from './api/portalPublic'
import PortalViewportPreview from './blocks/PortalViewportPreview.vue'
import { themeVars } from './blocks/portalTheme'
import { SITE_PREVIEW_NOTICE, reviewTokenOf, useReviewMode } from './useReviewMode'
import { applyDocumentLocale, isEnglishLocale, portalCopy } from './copy'
import { applyPortalLocaleRedirect } from './localePath'

/**
 * 页面模型的访客入口：按 slug（或预览令牌）取 RenderedPage，交给共用的区块渲染框。
 *
 * 数据仍要站点壳：页头导航、页脚联系方式这类全站信息只在 /site 里有一份，避免第二处真相。
 *
 * 带 ?reviewToken= 时先问一次 /context 拿这条令牌的作用域，再决定走哪条取数口——
 * 逐页令牌只能开它绑的那一页（/review/{token}/page），整站令牌开的是这一整套站，
 * 每一页都走公开取数口（后端已让令牌优先于域名，无域名的候选站也认得出自己）。
 * 工具条则跟着「能不能提工单」出现，候选站那条没有写口，摆出来就是演给客户看。
 * 而「这条链接开的是哪一套」不管能不能提工单都要说出来——见模板里 `__identity` 那一行。
 */
const props = defineProps<{ slug: string }>()

const ReviewToolbar = defineAsyncComponent(() => import('./review/ReviewToolbar.vue'))

const route = useRoute()
const {
  activate,
  ensureContext,
  enabled: reviewEnabled,
  sitePreview,
  ticketWritable
} = useReviewMode()

const page = ref<RenderedPage | null>(null)
const shell = ref<PortalSiteShell | null>(null)

/**
 * 界面文案跟站点语言走：后端 404/403 的原文是中文（「页面不存在或未发布」「预览链接无效或已过期」），
 * 英文站原样念就是中文残留；这里只把英文站那一支换成英文文案，中文站仍原样念后端原话。
 */
const copy = computed(() => portalCopy(shell.value?.locale))
const english = computed(() => isEnglishLocale(shell.value?.locale))
const loading = ref(true)
const error = ref('')

const reviewToken = computed(() => reviewTokenOf(route.query))
const reviewActive = computed(() => reviewEnabled.value && !!page.value)
const canComment = computed(() => reviewActive.value && ticketWritable.value)

/** 只读那句实话：整站预览有专门的一句，作用域没问到时也只说「这里提不了意见」，不编原因 */
const readonlyNotice = computed(() => {
  if (sitePreview.value) {
    return SITE_PREVIEW_NOTICE
  }
  return '这条预览链接是只读的：页面上能翻，但修改意见不能在这里提交。'
})

/**
 * 这一条预览链接真正打开的是哪一站（Q-P7-1a）。
 *
 * <p>只念后端壳数据里真有的两格：`siteName` 在建站那一步就写成「{主体} 候选方案 {N}」，
 * 所以站名本身带第几套；`siteCode` 给的是「地址栏那个 `?site=` 到底落到了哪一站」的对账线索。
 * 两格都没有就不摆这一行——留一句「你现在看的是：（空）」比没有这句更容易让人以为页面坏了。</p>
 */
const previewIdentity = computed(() => {
  const name = shell.value?.siteName || shell.value?.company?.name || ''
  const code = shell.value?.siteCode || ''
  if (!name && !code) {
    return ''
  }
  return `你现在看的是：${name || '（这一站没有站点名）'}${code ? ` · 站码 ${code}` : ''}`
})

// 主题变量落在页面根上：整页背景要跟着换肤，写满视口，不能只有内容那么高
const pageStyle = computed<Record<string, string>>(() => themeVars(page.value?.theme))

/**
 * 分享卡片图：页面版式里声明 ogImage 的区块（cinematic-hero 的图槽）优先，
 * 没声明才回落到站点壳给的图——与后端首包 PortalPageDocument#headFragment 同一口径，
 * 两边都从这里读，不各认一套。
 */
const ogImage = computed(() => {
  for (const block of page.value?.blocks ?? []) {
    const value = block.props?.ogImage
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return shell.value?.seo?.ogImage || ''
})

useHead({
  title: computed(() => page.value?.seo?.title || page.value?.title || shell.value?.siteName || '企业门户'),
  // 站点图标读企业资料那一格（后端壳 company.favicon，企业没填回落到租户）；
  // 不在这里放第二份默认图标，没有就是没有，浏览器用自己那一枚。
  link: computed(() => {
    const favicon = shell.value?.company?.favicon
    return favicon ? [{ rel: 'icon', href: favicon }] : []
  }),
  meta: computed(() => {
    const seo = page.value?.seo
    const entries = [
      // 预览链接不该被搜索引擎收：草稿一旦进索引，客户看到的就是「线上莫名多出半成品页」。
      // 令牌页面本身不在站点地图里，这里再补一层 noindex 是防御，不是替代。
      ...(reviewToken.value ? [{ name: 'robots', content: 'noindex,nofollow' }] : []),
      // 页面没单独填 SEO 描述时用站点企业介绍兜底：那是页面上已经真实存在的一段话，不是占位文案；
      // 描述位留空只会让搜索引擎自己编摘要，对租户没有好处。
      { name: 'description', content: (seo?.description || shell.value?.company?.description || '') },
      { name: 'keywords', content: seo?.keywords || '' },
      // OG 图只有真配了才输出：输出一个空 og:image 比不输出更糟，分享卡片会显示成空白框
      ...(ogImage.value ? [{ property: 'og:image', content: ogImage.value }] : [])
    ]
    return entries
  })
})

async function load() {
  loading.value = true
  error.value = ''
  const token = reviewToken.value
  try {
    // 作用域问明白了再取数：拿「有没有令牌」当作用域，逐页令牌会被派去走公开取数口，
    // 客户看到的是「该域名未绑定站点」，而这条链接本来是有效的。
    const context = await ensureContext(token)
    const siteScoped = context?.scope === 'site'
    const [rendered, siteShell] = await Promise.all([
      token && !siteScoped ? fetchReviewPage(token) : fetchPublicPage(props.slug),
      fetchSiteShell().catch(() => null)
    ])
    page.value = rendered
    shell.value = siteShell
    applyPortalLocaleRedirect(siteShell)
    applyDocumentLocale(rendered.locale || siteShell?.locale)
    if (token) {
      activate(token, rendered.reviewLabel)
    }
  } catch (err) {
    page.value = null
    // 后端给的是中文消息（如「页面不存在或未发布」「预览链接无效或已过期」「该域名未绑定站点」），
    // 原样展示，不编一条"加载失败"盖掉线索
    error.value = err instanceof Error && err.message ? err.message : '页面加载失败'
  } finally {
    loading.value = false
  }
}

// 令牌只在地址栏活着：地址上没有令牌就整体退出批注模式（授权范围是「这一页」，不跨页续期）。
// 「离开门户」的清场不在这里做（onUnmounted）——切页时新页先挂载、旧页后卸载（2026-11-05 现场实测），
// 卸载钩子会把下一页刚激活的预览态连同记住的令牌一起抹掉，详情页整条续链就是这么断的。
// 清场挪到了路由层 afterEach：去了非门户路径才退出（router/index.ts）。
watch(reviewToken, token => activate(token, page.value?.reviewLabel), { immediate: true })
// 从导航在同类页面间跳转时（/about → /services 都是本组件）不会重新挂载，必须跟着 slug 或令牌变化重取
watch([() => props.slug, reviewToken], load, { immediate: true })
</script>

<style scoped lang="less">
.portal-dynamic-page {
  min-height: 100vh;
  background: var(--portal-color-bg);
  color: var(--portal-color-text);
  /* 栈由 --portal-font-body 给（默认值在 portal-tokens.less，站点下发的标识翻译成栈在 portalTheme.ts）：
     这一行曾经写死一份栈，scoped 属性选择器的优先级比全局规则高，站点选了字体也压不过它 */
  font-family: var(--portal-font-body);

  &__state {
    padding: 120px 24px;
    text-align: center;
    color: var(--portal-color-muted);
  }

  // 预览身份那一行：贴在正文最上面，滚动时也留在视口顶部——客户翻到第三屏才发现「看错了套」就没意义了
  &__identity {
    position: sticky;
    top: 0;
    z-index: 80;
    margin: 0;
    padding: 8px 24px;
    background: rgba(22, 119, 255, 0.08);
    border-bottom: 1px solid rgba(22, 119, 255, 0.25);
    color: #0958d9;
    font-size: 13px;
    font-weight: 600;
  }

  // 只读预览那句实话要挂在页底显眼处，但不许长得像工具条：客户会以为那里能提意见
  &__notice {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 90;
    max-width: min(420px, calc(100vw - 32px));
    margin: 0;
    padding: 10px 14px;
    border: 1px dashed #d9d9d9;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.92);
    color: rgba(0, 0, 0, 0.55);
    font-size: 13px;
    line-height: 1.6;
  }
}
</style>
