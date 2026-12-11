<template>
  <section v-if="heading || body || items.length || links.length" class="pb-section pb-section--muted">
    <div class="pb-container pb-band">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <p v-if="body" class="pb-band__text">{{ body }}</p>
      <ul v-if="items.length" class="pb-band__list">
        <li v-for="(item, index) in items" :key="index">
          <strong v-if="field(item, 'title', 'name')">{{ field(item, 'title', 'name') }}</strong>
          <span>{{ field(item, 'summary', 'description') }}</span>
        </li>
      </ul>
      <!-- Spec §4.3 的 link-band：正文末尾那排「还能去哪」。字面 links 槽，不走数据绑定 -->
      <ul v-if="links.length" class="pb-band__links">
        <li v-for="(link, index) in links" :key="index">
          <PortalBlockLink class="pb-band__link" :url="field(link, 'url')">
            {{ field(link, 'text', 'title') }}
          </PortalBlockLink>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 通用文字段落：文字来自 layout_json 的字面值，条目来自数据绑定，两者都不许塞 HTML */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const body = computed(() => text(props.blockProps, 'text'))
const items = computed(() => list(props.blockProps, 'items'))
// 缺 text 或 url 的条目直接丢掉：宁可少一个入口，也不出一行点不动的字
const links = computed(() =>
  list(props.blockProps, 'links').filter(link => field(link, 'text') && field(link, 'url'))
)
</script>

<style scoped lang="less">
/* 容器宽度由 .pb-container 统一；只把文字列收窄，标题保持版心左边缘。
   整块收窄会让本区标题比相邻区块向内缩进（2026-12 版心错位）。 */
.pb-band {
  &__text {
    max-width: var(--portal-text-column);
    margin: 0 0 20px;
    font-size: calc(16px * var(--portal-font-scale));
    line-height: 1.9;
    color: var(--portal-color-muted);
    white-space: pre-wrap;
  }

  &__list {
    max-width: var(--portal-text-column);
    margin: 0;
    padding-left: 20px;
    color: var(--portal-color-text);
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 2;

    span {
      margin-left: 8px;
      color: var(--portal-color-muted);
    }
  }

  &__links {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 28px;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  &__link {
    color: var(--portal-color-primary);
    font-size: calc(15px * var(--portal-font-scale));
    text-decoration: underline;
    text-underline-offset: 4px;

    &:hover {
      text-decoration-thickness: 2px;
    }

    &:focus-visible {
      outline: 2px solid var(--portal-color-primary);
      outline-offset: 3px;
      border-radius: 4px;
    }
  }
}
</style>
