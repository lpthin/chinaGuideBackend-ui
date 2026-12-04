<template>
  <div v-if="options.length > 1" class="pb-lang">
    <router-link
      v-for="option in options"
      :key="option.code"
      :to="pathFor(option)"
      class="pb-lang__item"
      :class="{ 'pb-lang__item--active': isActive(option) }"
      :title="option.label"
      @click="rememberLocalePreference(option.code)"
    >
      {{ shortLabel(option) }}
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { rememberLocalePreference, splitPortalLocale, withPortalLocale } from '../localePath'
import type { PortalLocaleOption, PortalSiteShell } from '../api/portalPublic'

/**
 * 页头语言切换（中英双语改造）。
 *
 * <p>地址就是语言：默认语言不带前缀，其余语言 `/{code}`。切换时只换前缀、保留当前路径，
 * 所以 `/news/x` ↔ `/en/news/x`、`/p/entry-visa` ↔ `/en/p/entry-visa` 都落在同一内容上。
 * 可用语言由后端壳给（{@code enabledLocales}），前端不写死「只有中英」。</p>
 */
const props = defineProps<{ shell: PortalSiteShell | null }>()
const route = useRoute()

const options = computed<PortalLocaleOption[]>(() => {
  const list = props.shell?.enabledLocales ?? []
  if (list.length > 0) {
    return list
  }
  // 老站点/演示壳没有 enabledLocales：只显示默认语言，不制造一个切不动的入口
  return []
})

const activeCode = computed(() => props.shell?.locale || '')
const defaultCode = computed(() => props.shell?.defaultLocale || '')

function isActive(option: PortalLocaleOption) {
  return option.code === activeCode.value
}

function shortLabel(option: PortalLocaleOption) {
  const code = (option.code || '').toLowerCase()
  if (code.startsWith('zh')) {
    return '中文'
  }
  if (code.startsWith('en')) {
    return 'EN'
  }
  return option.label || option.code
}

/** 当前完整地址去掉语言前缀后的那一份（保留 ?site= / reviewToken，否则切换会丢站点与预览身份） */
function barePath(): string {
  return splitPortalLocale(route.fullPath || '/').bare
}

function pathFor(option: PortalLocaleOption): string {
  return withPortalLocale(barePath(), option.code, defaultCode.value)
}
</script>

<style scoped lang="less">
.pb-lang {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
  padding: 3px;
  border: 1px solid var(--portal-color-border);
  border-radius: 999px;
  background: #fff;

  &__item {
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 13px;
    line-height: 1.4;
    color: #64748b;
    text-decoration: none;
    white-space: nowrap;

    &:hover {
      color: var(--portal-color-primary);
    }

    &--active {
      background: var(--portal-color-primary);
      color: #fff;
      font-weight: 600;
    }
  }
}
</style>
