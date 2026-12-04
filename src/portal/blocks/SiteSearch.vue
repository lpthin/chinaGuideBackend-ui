<template>
  <div class="pb-search">
    <button type="button" class="pb-search__trigger" :aria-label="labels.open" @click="openPanel">
      <component :is="SearchOutlined" />
      <span class="pb-search__trigger-text">{{ labels.open }}</span>
    </button>

    <Teleport to="body">
      <div v-if="visible" class="pb-search__overlay" @click.self="closePanel">
        <div class="pb-search__panel" role="dialog" aria-modal="true" :aria-label="labels.title">
          <div class="pb-search__row">
            <component :is="SearchOutlined" class="pb-search__icon" />
            <input
              ref="inputEl"
              v-model="keyword"
              class="pb-search__input"
              type="search"
              :placeholder="labels.placeholder"
              autocomplete="off"
              @keydown.esc.prevent="closePanel"
              @keydown.enter.prevent="goFirst"
            />
            <button type="button" class="pb-search__close" :aria-label="labels.close" @click="closePanel">
              <component :is="CloseOutlined" />
            </button>
          </div>

          <p v-if="loading" class="pb-search__hint">{{ labels.loading }}</p>
          <ul v-else-if="results.length" class="pb-search__list">
            <li v-for="item in results" :key="item.kind + item.url">
              <router-link :to="item.url" class="pb-search__result" @click="closePanel">
                <span class="pb-search__kind">{{ item.kind }}</span>
                <strong class="pb-search__title">{{ item.title }}</strong>
                <span v-if="item.summary" class="pb-search__summary">{{ item.summary }}</span>
              </router-link>
            </li>
          </ul>
          <p v-else class="pb-search__hint">{{ keyword ? labels.empty : labels.hint }}</p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
/**
 * 站内搜索：门户的通用能力，挂在页头上，所有页面共用一份。
 *
 * 语料只取已发布的文章与案例（走门户公开接口，预览令牌在 URL 上时接口自己会带），
 * 再并上壳层导航里的页面；关键词匹配在浏览器里做——这个站规模小，先不引入检索服务。
 * 这层刻意不读意图/埋点：搜不到就明说搜不到，不做「猜你想搜」。
 */
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CloseOutlined, SearchOutlined } from '@ant-design/icons-vue'
import {
  fetchArticles,
  fetchCases,
  type PortalArticleItem,
  type PortalCaseItem,
  type PortalNavItem,
  type PortalSiteShell,
} from '../api/portalPublic'
import { isEnglishLocale } from '../copy'

const props = defineProps<{ shell: PortalSiteShell | null }>()

const router = useRouter()
const visible = ref(false)
const keyword = ref('')
const loading = ref(false)
const inputEl = ref<HTMLInputElement | null>(null)

const english = computed(() => isEnglishLocale(props.shell?.locale))

const labels = computed(() => (english.value
  ? {
    open: 'Search',
    title: 'Search this site',
    placeholder: 'Search pages, insights and scenarios',
    close: 'Close',
    loading: 'Loading…',
    empty: 'No results. Try another keyword.',
    hint: 'Type a keyword to search this site.',
  }
  : {
    open: '搜索',
    title: '站内搜索',
    placeholder: '搜索页面、洞察与场景',
    close: '关闭',
    loading: '正在读取站内内容…',
    empty: '没有找到相关内容，换个关键词试试。',
    hint: '输入关键词开始搜索。',
  }))

interface SearchEntry {
  kind: string
  title: string
  summary: string
  url: string
}

const corpus = ref<SearchEntry[]>([])
let corpusLoaded = false

/** 壳层导航就是页面目录：它已经把「哪些页面对外」这件事判过一遍，这里不再自己拉页面表 */
const navEntries = computed<SearchEntry[]>(() => (props.shell?.nav ?? [])
  .filter((item: PortalNavItem) => item.title && item.url)
  .map(item => ({
    kind: english.value ? 'Page' : '页面',
    title: item.title,
    summary: '',
    url: item.url,
  })))

const results = computed<SearchEntry[]>(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query) {
    return []
  }
  return [...navEntries.value, ...corpus.value]
    .filter(entry => entry.title.toLowerCase().includes(query) || entry.summary.toLowerCase().includes(query))
    .slice(0, 12)
})

function articleEntry(article: PortalArticleItem): SearchEntry {
  return {
    kind: english.value ? 'Insight' : '洞察',
    title: article.title || '',
    summary: article.summary || '',
    url: article.link,
  }
}

function caseEntry(item: PortalCaseItem): SearchEntry {
  return {
    kind: english.value ? 'Scenario' : '场景',
    title: item.title || '',
    summary: item.summary || '',
    url: item.link,
  }
}

async function loadCorpus() {
  if (corpusLoaded) {
    return
  }
  loading.value = true
  try {
    const [articles, cases] = await Promise.all([
      fetchArticles({ size: 200 }),
      fetchCases({ size: 200 }),
    ])
    corpus.value = [
      ...(articles.records ?? []).filter(article => article.title).map(articleEntry),
      ...(cases.records ?? []).filter(item => item.title).map(caseEntry),
    ]
    corpusLoaded = true
  } catch {
    // 站点未发布或接口不可用时，至少还能搜壳层导航里那些页面
    corpus.value = []
  } finally {
    loading.value = false
  }
}

function openPanel() {
  visible.value = true
  keyword.value = ''
  void loadCorpus()
  nextTick(() => inputEl.value?.focus())
}

function closePanel() {
  visible.value = false
  keyword.value = ''
}

function goFirst() {
  const first = results.value[0]
  if (!first) {
    return
  }
  closePanel()
  void router.push(first.url)
}
</script>

<style scoped lang="less">
.pb-search {
  display: inline-flex;
}

.pb-search__trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--portal-color-text);
  font-size: calc(14px * var(--portal-font-scale));
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: color-mix(in srgb, var(--portal-color-primary) 10%, transparent);
    color: var(--portal-color-primary);
  }

  :deep(svg) {
    font-size: 16px;
  }
}

.pb-search__trigger-text {
  @media (max-width: 860px) {
    display: none;
  }
}

.pb-search__overlay {
  position: fixed;
  inset: 0;
  z-index: 240;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12vh 20px 20px;
  background: color-mix(in srgb, var(--portal-color-text) 42%, transparent);
  backdrop-filter: blur(3px);
}

.pb-search__panel {
  width: min(680px, 100%);
  max-height: 72vh;
  overflow: auto;
  padding: 18px 20px 20px;
  border-radius: calc(var(--portal-radius) * 1.6);
  background: var(--portal-color-bg);
  box-shadow: 0 30px 60px color-mix(in srgb, #000 26%, transparent);
}

.pb-search__row {
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--portal-color-border);
  padding-bottom: 12px;
}

.pb-search__icon {
  color: var(--portal-color-muted);
  font-size: 18px;
}

.pb-search__input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--portal-color-text);
  font-size: calc(17px * var(--portal-font-scale));
  outline: none;

  &::placeholder {
    color: var(--portal-color-muted);
  }
}

.pb-search__close {
  border: 0;
  background: transparent;
  color: var(--portal-color-muted);
  cursor: pointer;
  font-size: 16px;

  &:hover {
    color: var(--portal-color-text);
  }
}

.pb-search__list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.pb-search__list li + li {
  border-top: 1px solid color-mix(in srgb, var(--portal-color-text) 8%, transparent);
}

.pb-search__result {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  row-gap: 4px;
  padding: 12px 4px;
  color: inherit;
  text-decoration: none;

  &:hover {
    .pb-search__title {
      color: var(--portal-color-primary);
    }
  }
}

.pb-search__kind {
  grid-row: 1 / span 2;
  align-self: start;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--portal-color-primary) 10%, transparent);
  color: var(--portal-color-primary);
  font-size: 12px;
  white-space: nowrap;
}

.pb-search__title {
  font-size: calc(15px * var(--portal-font-scale));
  font-weight: 600;
  line-height: 1.4;
  transition: color 0.2s ease;
}

.pb-search__summary {
  grid-column: 2;
  color: var(--portal-color-muted);
  font-size: calc(13px * var(--portal-font-scale));
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pb-search__hint {
  margin: 18px 4px 6px;
  color: var(--portal-color-muted);
  font-size: calc(14px * var(--portal-font-scale));
}
</style>
