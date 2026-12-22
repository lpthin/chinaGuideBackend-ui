<template>
  <div class="portal-dynamic-page" :style="pageStyle">
    <p v-if="loading" class="portal-dynamic-page__state">{{ copy.pageLoading }}</p>
    <!-- 下线的栏目（如 /jobs）与归档/不存在站点统一走门户标准 404 壳，而不是留一句内联报错 -->
    <NotFoundView v-else-if="notFound" />
    <p v-else-if="error" class="portal-dynamic-page__state">{{ english ? copy.pageLoadFailed : error }}</p>
    <template v-else-if="page">
      <!-- PUB-08：壳服务 503/连不上与「这一页不存在」是两件事。正文能取到就照常渲染，
           但缺了页头导航与页脚联系方式这件事必须说清楚——静默吞掉只会让 503 看起来像内容被删。 -->
      <p v-if="shellUnavailable" class="portal-dynamic-page__unavailable" role="status">
        {{ copy.siteUnavailable }}
      </p>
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
        landmark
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
import { useHead } from '@unhead/vue'
import {
  fetchPublicPage,
  fetchReviewPage,
  fetchSiteShell,
  PortalApiError,
  type PortalSiteShell,
  type RenderedPage
} from './api/portalPublic'
import PortalViewportPreview from './blocks/PortalViewportPreview.vue'
import NotFoundView from '../views/NotFoundView.vue'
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
/** 后端明确回 404（页面不存在/已下线、站点归档或未绑定）时切到标准 404 壳 */
const notFound = ref(false)
/**
 * 站点壳这一口是不是「服务暂时不可用」（503 或根本连不上）。
 *
 * <p>与「域名没绑站 / 站点不可见」的 404 严格分开：前者是整条服务在故障，正文可能还取得到，
 * 只是页头导航与页脚那份全站信息缺了一块；后者是这一站/这一页本来就不存在。
 * 两种都说成「页面不存在」，排障的人会被引到内容上去，访客也会以为内容被删了。</p>
 */
const shellUnavailable = ref(false)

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
  title: computed(() => notFound.value
    ? '页面未找到'
    : (page.value?.seo?.title || page.value?.title || shell.value?.siteName || '企业门户')),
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
  notFound.value = false
  shellUnavailable.value = false
  const token = reviewToken.value
  try {
    // 作用域问明白了再取数：拿「有没有令牌」当作用域，逐页令牌会被派去走公开取数口，
    // 客户看到的是「该域名未绑定站点」，而这条链接本来是有效的。
    const context = await ensureContext(token)
    const siteScoped = context?.scope === 'site'
    const [rendered, siteShell] = await Promise.all([
      token && !siteScoped ? fetchReviewPage(token) : fetchPublicPage(props.slug),
      // 壳失败不再一律吞成 null（PUB-08）：503/连不上是服务故障，404 才是「这一站/这一页不存在」。
      // 前者要摆一句「站点服务暂时不可用」，并往控制台报一条（访客侧唯一能被采集到的通道）——
      // 只写 console.error，不往埋点口塞：那条口只收 pageview/duration，塞进去会被后端整条拒掉。
      fetchSiteShell().catch((err: unknown) => {
        const status = err instanceof PortalApiError ? err.status : 0
        if (status === 503 || status === 0) {
          shellUnavailable.value = true
          console.error('[portal] 站点壳服务暂时不可用', status, err)
        }
        return null
      })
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
    if (!shellUnavailable.value && err instanceof PortalApiError && err.status === 404) {
      notFound.value = true
      return
    }
    // 服务整体不可用（壳那一口 503/连不上）时，正文这条错只是同一场故障的第二张脸：
    // 该说「稍后重试」，不该把访客和排障的人往「页面没了」那条路上引
    error.value = shellUnavailable.value
      ? copy.value.siteUnavailable
      // 后端给的是中文消息（如「页面不存在或未发布」「预览链接无效或已过期」「该域名未绑定站点」），
      // 原样展示，不编一条"加载失败"盖掉线索
      : err instanceof Error && err.message ? err.message : '页面加载失败'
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

  // PUB-08：服务暂时不可用的横幅。用提醒色而不是错误红：正文还好好的，
  // 这里要避免的正是「内容没了」那种误报。
  &__unavailable {
    margin: 0;
    padding: 10px 24px;
    background: #fff7e6;
    border-bottom: 1px solid #ffd591;
    color: #ad6800;
    font-size: 13px;
    text-align: center;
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
