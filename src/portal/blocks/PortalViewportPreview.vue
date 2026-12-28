<template>
  <div class="pbv">
    <div v-if="device !== null" class="pbv__toolbar">
      <a-button-group size="small">
        <a-button
          v-for="item in DEVICES"
          :key="item.value"
          :type="device === item.value ? 'primary' : 'default'"
          @click="emit('update:device', item.value)"
        >{{ item.label }}</a-button>
      </a-button-group>
      <span class="pbv__hint">断点按框宽（{{ frameWidth }}）生效，不是按浏览器窗口</span>
    </div>

    <div class="pbv__scroll" :class="device && device !== 'desktop' ? `pbv__scroll--${device}` : null">
      <component :is="landmark ? 'main' : 'div'" :ref="setFrameEl" class="pbv__frame" :class="packClass" :style="frameStyle">
        <!-- 区块序列里没有任何可渲染组件：通常是页面引用了已下线区块，留一句线索而不是白屏 -->
        <p v-if="!renderedBlocks.length" class="pbv__empty">该页面暂无可显示的内容</p>
        <template v-for="(block, index) in renderedBlocks" :key="block.instanceId + block.blockKey">
          <!-- 圈选壳只在批注模式下存在，访客正常浏览的 DOM 与不用本组件时一致 -->
          <div
            v-if="review"
            class="portal-review-target"
            :class="{ 'portal-review-target--picked': selection?.instanceId === block.instanceId }"
            :data-review-instance-id="block.instanceId"
            :data-review-block-key="block.blockKey"
            :data-review-path="pagePath || ''"
            :data-review-index="index + 1"
          >
            <component :is="rendererFor(block)" :block-props="block.props ?? {}" :shell="shell" />
          </div>
          <!-- 访客页面：内容区块包一层入场壳；页头/页脚/粘性区块这些靠自身布局的块不包，
               包了会把 position: sticky 的参照系变成壳，粘性失效。
               id 用 instanceId：/services#s-geo 这类跨页深链要落在这里（Spec §4.3），
               instanceId 是版式里唯一稳定的锚，别另起一套锚点清单 -->
          <div
            v-else-if="shouldReveal(block)"
            :id="block.instanceId"
            class="pbv__block"
          >
            <component :is="rendererFor(block)" :block-props="block.props ?? {}" :shell="shell" />
          </div>
          <component
            v-else
            :is="rendererFor(block)"
            :block-props="block.props ?? {}"
            :shell="shell"
          />
        </template>
      </component>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PortalSiteShell, RenderedBlock } from '../api/portalPublic'
import { resolveRenderer } from '../blocks/registry'
import { designPackClass, themeVars } from '../blocks/portalTheme'
import { useReviewMode } from '../useReviewMode'

/**
 * 门户区块的共用渲染框：访客页、搭建器预览、AI 草稿的改前/改后比对都渲染在它上面，
 * 「搭建器里看到的」和「客户在预览链接里看到的」才有可能是同一个东西——分成两套迟早一套先过期。
 *
 * 断点为什么用容器查询而不是 @media：手机框只有 375px 宽，而 @media 看的是浏览器窗口，
 * 在 1600px 的后台窗口里渲 375px 框仍会出桌面布局，那种「手机预览」是假的。
 * 所以 .pbv__frame 声明为 portal-viewport 容器，区块里的断点一律按框宽生效；
 * device=null（访客正常浏览）时框宽就是内容宽，容器查询与原来的窗口断点等价。
 */
const props = withDefaults(defineProps<{
  blocks: RenderedBlock[] | null
  device?: 'desktop' | 'tablet' | 'mobile' | null
  theme?: Record<string, string | number> | null
  shell?: PortalSiteShell | null
  /** 只有预览链接那条路为真：给区块套上可圈选的壳 */
  review?: boolean
  pagePath?: string | null
  /** 访客整页渲染时用 <main> 作内容地标；搭建器/预览框仍用普通 div */
  landmark?: boolean
}>(), {
  device: null,
  theme: null,
  shell: null,
  review: false,
  pagePath: null,
  landmark: false
})

const emit = defineEmits<{ (e: 'update:device', value: 'desktop' | 'tablet' | 'mobile'): void }>()

/** 定宽值与访客侧真实断点无关，只是取景框宽度；desktop 用自适应，不设假宽度 */
const DEVICES: Array<{ value: 'desktop' | 'tablet' | 'mobile'; label: string; width: number | null }> = [
  { value: 'desktop', label: '桌面', width: null },
  { value: 'tablet', label: '平板 768', width: 768 },
  { value: 'mobile', label: '手机 375', width: 375 }
]

const { selection } = useReviewMode()

const renderedBlocks = computed(() => (props.blocks ?? []).filter(block => resolveRenderer(block.rendererKey)))

function rendererFor(block: RenderedBlock) {
  return resolveRenderer(block.rendererKey)
}

const frameWidth = computed(() => {
  const matched = DEVICES.find(item => item.value === props.device)
  return matched?.width ? `${matched.width}px` : '自适应宽度'
})

/** 设计包的根 class：只认枚举（见 portalTheme.designPackClass），认不出就是默认皮肤 */
const packClass = computed(() => designPackClass(props.theme))

const frameStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = { ...themeVars(props.theme) }
  const matched = DEVICES.find(item => item.value === props.device)
  if (matched?.width) {
    style.width = `${matched.width}px`
  }
  return style
})

/**
 * 逐块入场：访客页面上，内容区块进入视口时淡入上移，让整站不再是「一屏一屏硬切」。
 *
 * <p>只在访客正常浏览（device=null 且非圈选）时启用：搭建器预览、AI 改前/改后比对和批注
 * 都要求所见即所得，不能把还没滚到的内容藏起来。页头/页脚与靠自身布局的块不入场壳——
 * 包一层 div 会把 sticky 的参照系从页面换成壳，粘性就失效了。</p>
 *
 * <p>内容优先：没有 IntersectionObserver、访客开了 reduced-motion、或这一站把动效关到 0
 * （theme.motion=none），一律不藏内容，直接按静止页面显示。</p>
 */
const REVEAL_SKIP = new Set([
  'siteHeader', 'utilityBar', 'breadcrumb', 'siteFooter',
  'hero', 'pageHero', 'cinematicHero', 'bannerCarousel',
  'kineticTypeHero', 'galleryRailHero', 'splitRevealHero', 'ambientGlassHero', 'posterWallHero', 'editorialHero',
  'storyScroll', 'stickyChapter'
])

const revealActive = computed(() => !props.review && props.device === null)

function shouldReveal(block: RenderedBlock): boolean {
  return revealActive.value && !REVEAL_SKIP.has(block.rendererKey)
}

const frameEl = ref<HTMLElement | null>(null)

/** 动态标签可能是原生元素（main/div），也兼容拿到组件实例时取其根元素 */
function setFrameEl(el: unknown) {
  const instance = el as { $el?: HTMLElement } | HTMLElement | null
  frameEl.value = instance && '$el' in (instance as object)
    ? (instance as { $el?: HTMLElement }).$el ?? null
    : (instance as HTMLElement | null)
}
let revealObserver: IntersectionObserver | null = null
let revealRun = 0

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

function stopReveal() {
  revealRun += 1
  revealObserver?.disconnect()
  revealObserver = null
}

function nextFrame(): Promise<void> {
  return new Promise(resolve => {
    if (typeof requestAnimationFrame === 'undefined') {
      setTimeout(resolve, 16)
      return
    }
    requestAnimationFrame(() => resolve())
  })
}

async function startReveal() {
  stopReveal()
  const run = revealRun
  if (!revealActive.value || typeof window === 'undefined' || !frameEl.value) {
    return
  }
  const speed = getComputedStyle(frameEl.value).getPropertyValue('--portal-motion-speed').trim()
  if (speed === '0' || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    return
  }
  const shells = Array.from(frameEl.value.querySelectorAll<HTMLElement>('.pbv__block'))
  if (!shells.length) {
    return
  }
  // 区块渲染器是异步组件：数据刚回来时壳的高度还是 0，此时观察会把它们全判成「已在视口」，
  // 滚到下面时反而没有动画。先立即藏住（避免异步组件挂上来时闪一下），等它们长出子节点再算视口。
  shells.forEach((el, index) => {
    // 同屏最多错开三档，再往后延只会让人等，而不是更好看
    el.style.setProperty('--reveal-delay', `${Math.min(index, 3) * 60}ms`)
    el.classList.add('pbv__block--armed')
  })
  const deadline = performance.now() + 2000
  while (run === revealRun && performance.now() < deadline
    && !shells.every(el => el.childElementCount > 0)) {
    await nextFrame()
  }
  if (run !== revealRun) {
    return
  }
  try {
    revealObserver = new IntersectionObserver(records => {
      for (const record of records) {
        if (!record.isIntersecting) continue
        ;(record.target as HTMLElement).classList.add('pbv__block--in')
        revealObserver?.unobserve(record.target)
      }
    }, { threshold: 0.08, rootMargin: '0px 0px -8% 0px' })
  } catch {
    // 极少数内嵌 webview 的 IntersectionObserver 不可构造：宁可整页静止，也不能把内容藏起来
    shells.forEach(el => el.classList.remove('pbv__block--armed'))
    revealObserver = null
    return
  }
  shells.forEach(el => revealObserver?.observe(el))
}

/**
 * 「一屏」要把页头算进去：页头在文档流里占掉一截，而 100svh 不含它；
 * 首屏若照旧撑满 100svh，底部的标签、横条就正好被切在屏幕外。
 * 量出页头的静态高度写进 --pb-header-h，首屏组件用 calc(100svh - var(--pb-header-h)) 撑满剩下的一屏。
 */
let headerObserver: ResizeObserver | null = null

function syncHeaderHeight() {
  const frame = frameEl.value
  if (!frame) {
    return
  }
  const header = frame.querySelector<HTMLElement>('.pb-header')
  if (!header) {
    frame.style.removeProperty('--pb-header-h')
    return
  }
  // 滚动后页头会收成 56px；首屏要的是常态高度，所以量之前先把滚动态摘掉
  const scrolled = header.classList.contains('pb-header--scrolled')
  if (scrolled) {
    header.classList.remove('pb-header--scrolled')
  }
  const height = Math.round(header.getBoundingClientRect().height)
  if (scrolled) {
    header.classList.add('pb-header--scrolled')
  }
  if (height > 0) {
    frame.style.setProperty('--pb-header-h', `${height}px`)
  }
}

function watchHeaderHeight() {
  syncHeaderHeight()
  if (typeof ResizeObserver === 'undefined' || !frameEl.value) {
    return
  }
  headerObserver?.disconnect()
  // 区块渲染器是异步组件，页头要晚一拍才长出内容：盯住框的高度，等它稳定后再量一次
  // 测试环境把 ResizeObserver 桩成不可 new 的 mock，构造失败就退回「挂载时量一次」
  try {
    headerObserver = new ResizeObserver(syncHeaderHeight)
    headerObserver.observe(frameEl.value)
  } catch {
    headerObserver = null
  }
}

onMounted(() => {
  nextTick(() => {
    startReveal()
    watchHeaderHeight()
  })
})

watch([() => props.blocks, revealActive], () => {
  nextTick(() => {
    startReveal()
    syncHeaderHeight()
  })
})

onBeforeUnmount(() => {
  stopReveal()
  headerObserver?.disconnect()
  headerObserver = null
})
</script>

<style scoped lang="less">
.pbv {
  &__toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    padding: 0 0 12px;
  }

  &__hint {
    color: rgba(0, 0, 0, 0.45);
    font-size: 12px;
  }

  &__scroll {
    display: flex;
    justify-content: center;
  }

  // 只有切到平板/手机档位才套后台取景框的灰底与圆角：
  // 访客正常浏览（device=null）时必须一点装饰都不加，否则门户页面会多出后台才该有的边框和留白。
  &__scroll--tablet,
  &__scroll--mobile {
    padding: 16px;
    background: #f5f5f5;
    max-height: 70vh;
    overflow: auto;
  }

  &__frame {
    width: 100%;
    min-height: 400px;
    background: var(--portal-color-bg, #fff);
    color: var(--portal-color-text, inherit);
    // 容器声明：区块内部所有 @container portal-viewport 断点以此为基准
    container-type: inline-size;
    container-name: portal-viewport;
  }

  &__scroll--tablet &__frame,
  &__scroll--mobile &__frame {
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  }

  &__empty {
    padding: 80px 24px;
    text-align: center;
    color: var(--portal-color-muted, rgba(0, 0, 0, 0.45));
  }

  // 入场壳平时只是个占位 div；armed 后先藏住，观察器命中再加 --in，过渡才从 0 跑到 1。
  // 时长跟全站动效档位走（motion=none 时 JS 根本不 armed，页面保持静止可读）。
  &__block {
    transition:
      opacity calc(0.65s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) var(--reveal-delay, 0ms),
      transform calc(0.65s * var(--portal-motion-speed, 1)) cubic-bezier(0.16, 1, 0.3, 1) var(--reveal-delay, 0ms);
  }

  &__block--armed {
    opacity: 0;
    transform: translateY(24px);
  }

  &__block--armed.pbv__block--in {
    opacity: 1;
    transform: none;
  }

  @media (prefers-reduced-motion: reduce) {
    &__block--armed {
      opacity: 1;
      transform: none;
    }
  }
}

.portal-review-target {
  outline: 1px dashed rgba(22, 119, 255, 0.35);
  outline-offset: -1px;

  &:hover {
    outline-color: #1677ff;
    cursor: crosshair;
  }

  &--picked {
    outline: 2px solid #1677ff;
  }
}
</style>
