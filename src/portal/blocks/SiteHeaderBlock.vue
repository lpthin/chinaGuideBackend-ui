<template>
  <header class="pb-header" :class="{ 'pb-header--scrolled': scrolled }">
    <div class="pb-container pb-header__bar">
      <router-link :to="homePath" class="pb-header__brand">
        <img v-if="logo" :src="logo" :alt="siteName || '站点标志'" />
        <span v-if="siteName">{{ siteName }}</span>
      </router-link>

      <span v-if="props.shell?.demoShowcase" class="pb-header__demo">演示站</span>

      <nav class="pb-header__nav" :class="{ 'pb-header__nav--grouped': hasGroups }">
        <template v-for="entry in navEntries" :key="entryKey(entry)">
          <router-link
            v-if="entry.kind === 'link'"
            :to="entry.item.url"
            class="pb-header__link"
            :class="{ 'pb-header__link--active': isActive(entry.item.url) }"
          >
            {{ entry.item.title }}
          </router-link>
          <div
            v-else
            class="pb-header__group"
            :class="{ 'pb-header__group--open': openGroup === entry.label }"
          >
            <button
              type="button"
              class="pb-header__group-btn"
              :aria-expanded="openGroup === entry.label ? 'true' : 'false'"
              @click="toggleGroup(entry.label)"
            >
              {{ entry.label }}
              <span class="pb-header__group-caret" aria-hidden="true"></span>
            </button>
            <div class="pb-header__group-panel">
              <router-link
                v-for="item in entry.items"
                :key="item.url + item.title"
                :to="item.url"
                class="pb-header__link pb-header__link--sub"
                :class="{ 'pb-header__link--active': isActive(item.url) }"
                @click="openGroup = null"
              >
                {{ item.title }}
              </router-link>
            </div>
          </div>
        </template>
      </nav>

      <SiteSearch :shell="props.shell ?? null" />

      <PortalLanguageSwitch :shell="props.shell ?? null" />

      <a-button
        class="pb-header__toggle"
        type="text"
        :aria-expanded="mobileOpen"
        aria-controls="pb-header-mobile"
        :aria-label="mobileOpen ? 'Close navigation' : 'Open navigation'"
        @click="mobileOpen = !mobileOpen"
      >
        <component :is="MenuOutlined" />
      </a-button>
    </div>

    <div v-if="mobileOpen" id="pb-header-mobile" class="pb-header__mobile">
      <template v-for="entry in navEntries" :key="'m' + entryKey(entry)">
        <router-link
          v-if="entry.kind === 'link'"
          :to="entry.item.url"
          class="pb-header__mobile-link"
          @click="mobileOpen = false"
        >
          {{ entry.item.title }}
        </router-link>
        <template v-else>
          <span class="pb-header__mobile-group">{{ entry.label }}</span>
          <router-link
            v-for="item in entry.items"
            :key="'m' + item.url + item.title"
            :to="item.url"
            class="pb-header__mobile-link pb-header__mobile-link--sub"
            @click="mobileOpen = false"
          >
            {{ item.title }}
          </router-link>
        </template>
        <PortalLanguageSwitch :shell="props.shell ?? null" />
      </template>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { MenuOutlined } from '@ant-design/icons-vue'
import PortalLanguageSwitch from './PortalLanguageSwitch.vue'
import SiteSearch from './SiteSearch.vue'
import type { BlockContext } from './types'
import { text } from './types'
import { canonicalLocalePrefix } from '../localePath'
import type { PortalNavItem } from '../api/portalPublic'

/**
 * 页头：站点名/标志可由区块槽位覆盖，导航只有一份——来自后端 portal_page（PortalContentService.nav），
 * 前端不再自带六条硬编码链接，这正是旧模板「导航与页面脱节」的根因。
 * 这里也不放「联系我们」按钮：它会和导航里的同名项重复，而且路由写死在数据驱动的区块里。
 *
 * 滚动态：这个组件一直只在 <header> 上绑一个 `pb-header--scrolled` 类（滚动监听是下面那一条，
 * passive，不额外加 rAF），而过去整仓库没有一条对应规则——类换了、什么都看不见。
 * 规则现在在 portal-blocks.less 里（收紧导航条高度 + 实心底 + 一条投影），
 * 组件这边只交出那两个值的口子：类的静态外观与滚动态外观各有一处归属，但都不必互相压权重。
 */
const props = defineProps<BlockContext>()

const route = useRoute()
const mobileOpen = ref(false)
const scrolled = ref(false)

const siteName = computed(() => text(props.blockProps, 'siteName') || props.shell?.company?.name || props.shell?.siteName || '')
// 2026-10-22 产品口径「客户提供 logo 就用用户的，没有才用 AI 生成的」：客户在企业资料里上传的那一张优先，
// 区块槽位里那一张是建站出图那一步写的，只在客户没给图时兜底。判「全站是不是同一张」的三处后端也读同一个口径
// （CompanyInfoService.providedLogoUrl），否则检测层会按渲染不到的那一张报警。
const logo = computed(() => props.shell?.company?.logo || text(props.blockProps, 'logoUrl') || '')
const navItems = computed(() => (props.shell?.nav ?? []).filter(item => item.title && item.url))
/** 品牌回到首页：英文站回 /en，默认语言回 /；不写死 '/' 免得英文站一点 logo 就掉回中文 */
const homePath = computed(() => {
  const shell = props.shell
  if (!shell?.locale || !shell?.defaultLocale) {
    return '/'
  }
  const current = canonicalLocalePrefix(shell.locale)
  const fallback = canonicalLocalePrefix(shell.defaultLocale)
  return !current || current === fallback ? '/' : '/' + current
})

/**
 * 一级导航的两种形态：单条链接，或一个分组下拉。
 *
 * <p>分组只是把后端标了 {@code group} 的条目「按第一次出现的位置」折起来：整组插在它第一条的位置、
 * 组内保持后端给的先后。一级因此从 24 条收敛成 6 条（Home / About / Articles / Contact / Guides / Cities），
 * 而二级一条不少——页脚与面包屑读的仍是完整清单，可达性不变。组显示名读后端的 {@code groupLabel}（中文站就是中文）。</p>
 */
type NavEntry =
  | { kind: 'link'; item: PortalNavItem }
  | { kind: 'group'; label: string; items: PortalNavItem[] }

const navEntries = computed<NavEntry[]>(() => {
  const entries: NavEntry[] = []
  const seenGroups = new Set<string>()
  for (const item of navItems.value) {
    const group = item.group
    if (!group) {
      entries.push({ kind: 'link', item })
      continue
    }
    if (seenGroups.has(group)) {
      continue
    }
    seenGroups.add(group)
    entries.push({
      kind: 'group',
      label: item.groupLabel || group,
      items: navItems.value.filter(i => i.group === group)
    })
  }
  return entries
})

const hasGroups = computed(() => navEntries.value.some(entry => entry.kind === 'group'))
const openGroup = ref<string | null>(null)

function toggleGroup(label: string) {
  openGroup.value = openGroup.value === label ? null : label
}

function entryKey(entry: NavEntry) {
  return entry.kind === 'link' ? entry.item.url + entry.item.title : 'group:' + entry.label
}

// 点导航跳页时菜单要跟着收：手机上加一条路由变化就收起，免得访客到了新页还看见旧菜单占首屏
watch(() => route.path, () => {
  mobileOpen.value = false
  openGroup.value = null
})

function isActive(url: string) {
  return route.path === url
}

function onScroll() {
  scrolled.value = window.scrollY > 24
}

window.addEventListener('scroll', onScroll, { passive: true })
onUnmounted(() => window.removeEventListener('scroll', onScroll))
</script>

<style scoped lang="less">
.pb-header {
  position: sticky;
  top: 0;
  z-index: 100;
  // 这两个值都是「口子」：静态态就是这里的默认值，滚动态（pb-header--scrolled）在
  // portal-blocks.less 里换变量的值——那边写死 height/background 会被这条 scoped 规则的权重压住，
  // 换成变量谁都不必跟谁抢。类绑在模板第 2 行，规则今天真的存在（见那份 .less 的注释）。
  background: var(--pb-header-bg, rgba(255, 255, 255, 0.92));
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--portal-color-border);

  &__bar {
    display: flex;
    align-items: center;
    gap: 20px;
    height: var(--pb-header-bar-height, 68px);
  }

  &__brand {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 0 0 auto;
    font-size: calc(19px * var(--portal-font-scale));
    font-weight: 700;
    color: var(--portal-color-text);
    text-decoration: none;

    img {
      height: 32px;
      width: auto;
    }
  }

  /**
   * Q3 演示站标识：只在 site_type=demo_showcase 的站上出现，普通客户站与候选站不渲染。
   * 与页头品牌同一行，窄屏也不隐藏——「这是演示站」必须比导航更早被看见。
   */
  &__demo {
    flex: 0 0 auto;
    padding: 2px 9px;
    border: 1px solid var(--portal-color-accent);
    border-radius: 999px;
    font-size: 11px;
    line-height: 1.5;
    letter-spacing: 0.04em;
    color: var(--portal-color-accent);
    white-space: nowrap;
  }

  /**
   * 导航项来多少条由后端壳给（内置页 + 全部分类，这个站是 20 条），一行排不下时
   * 只允许「导航条自己横向滑动」，不许把整页撑宽：`flex: 0 1 auto` + `min-width: 0`
   * 让它按可用宽度收缩并出滚动条，页面宽度（scrollWidth）因此永远等于视口。
   * 以前这里是 `margin-left: auto` 的纯内容宽度，1440 视口实测文档宽 1993px——
   * 首屏右侧多出一整块空白，`/news` 与详情页同病。滚动条隐掉（键盘 Tab 仍会把获得焦点的项滚进视野）。
   */
  &__nav {
    margin-left: auto;
    display: flex;
    gap: 32px;
    flex: 0 1 auto;
    min-width: 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    /**
     * 有分组时不能再让导航条自己横向滚动：`overflow-x: auto` 会连带裁掉纵向的下拉面板
     * （CSS 里一个方向不是 visible，另一个方向就跟着变成剪裁）。分组后一级只有 6 条，宽度够用；
     * 没有分组的站（栏目还没建模块页）仍保留上面那条滚动兜底。
     */
    &--grouped {
      overflow-x: visible;
    }
  }

  &__group {
    position: relative;
    flex: 0 0 auto;
  }

  &__group-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    background: none;
    border: none;
    cursor: pointer;
    color: #475569;
    font: inherit;
    font-size: calc(15px * var(--portal-font-scale));
    white-space: nowrap;

    &:hover {
      color: var(--portal-color-primary);
    }
  }

  &__group-caret {
    width: 7px;
    height: 7px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: translateY(-2px) rotate(45deg);
  }

  /**
   * 下拉面板：hover / 键盘焦点 / 点击三种都能打开。
   * 与按钮之间留的 18px 缝隙由 `::before` 填平，否则鼠标从按钮移到面板的半路会离开 hover 区、面板闪退。
   */
  &__group-panel {
    display: none;
    position: absolute;
    top: calc(100% + 18px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 30;
    min-width: 240px;
    padding: 10px;
    background: #fff;
    border: 1px solid var(--portal-color-border);
    border-radius: 12px;
    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.14);

    &::before {
      content: '';
      position: absolute;
      top: -18px;
      left: 0;
      right: 0;
      height: 18px;
    }
  }

  &__group:hover &__group-panel,
  &__group:focus-within &__group-panel,
  &__group--open &__group-panel {
    display: grid;
    gap: 2px;
  }

  &__link {
    flex: 0 0 auto;
    white-space: nowrap;
    color: #475569;
    font-size: calc(15px * var(--portal-font-scale));
    text-decoration: none;
    position: relative;

    &:hover,
    &--active {
      color: var(--portal-color-primary);
    }

    &::after {
      content: '';
      position: absolute;
      bottom: -6px;
      left: 0;
      width: 0;
      height: 2px;
      background: var(--portal-color-primary);
      transition: width 0.25s ease;
    }

    &:hover::after,
    &--active::after {
      width: 100%;
    }

    /** 下拉里的二级链接：整行可点、不要那条 2px 下划线（它属于一级导航的「当前页」提示） */
    &--sub {
      padding: 9px 12px;
      border-radius: 8px;
      font-weight: 500;

      &:hover {
        background: #f4f7fc;
      }

      &::after {
        display: none;
      }
    }
  }

  &__toggle {
    display: none;
  }

  &__mobile {
    display: none;
    padding: 8px 0 16px;
    border-top: 1px solid var(--portal-color-border);
  }

  &__mobile-link {
    display: block;
    padding: 12px 0;
    color: #475569;
    text-decoration: none;

    /** 手机上的二级项缩进一档、字号略小：分组名与条目是两层，视觉上要分得开 */
    &--sub {
      padding: 10px 0 10px 16px;
      font-size: calc(14px * var(--portal-font-scale));
    }
  }

  &__mobile-group {
    display: block;
    padding: 14px 0 4px;
    font-size: calc(13px * var(--portal-font-scale));
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--portal-color-muted);
  }
}

/* 1080px：导航条目多的站（如宠物洗护站 7 条）在 1024 宽下会被挤到横向裁切、
   搜索文字被压成竖排；提前收进汉堡菜单，别把「加入我们」切一半留在页头 */
@container portal-viewport (max-width: 1080px) {
  .pb-header {
    &__nav {
      display: none;
    }

    &__toggle {
      display: inline-flex;
      margin-left: auto;
    }

    &__mobile {
      display: block;
    }
  }
}

/* ≤420px：品牌名长度来自后台，不受控；放不下时先截断品牌名，
   不许它把搜索和汉堡菜单顶出屏幕（否则整页会出现横向滚动） */
@container portal-viewport (max-width: 420px) {
  .pb-header__bar {
    gap: 12px;
  }

  .pb-header__brand {
    flex: 0 1 auto;
    min-width: 0;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
</style>
