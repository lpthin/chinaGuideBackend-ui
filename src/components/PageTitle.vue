<script setup lang="ts">
/**
 * 页标题：文字只取路由 `meta.title` 那一份（Spec-M UIB-3）。
 *
 * <p>左侧菜单、侧边面包屑和页面大标题读的都是同一条字符串，所以「菜单写着 A、点进去页面写着 B」
 * 这一类缺陷在结构上就不可能发生——建站那一组实测过一次（菜单「参考站摄取」，页面却没有标题，
 * 抽屉里另有一句「参考站拆解」）。页面自己再抄一遍菜单名，就是下一次改菜单名时漏改的那一处。</p>
 *
 * <p>路由没配 `meta.title` 时整块不渲：宁可少一行标题，也不摆一个编出来的名字。</p>
 *
 * <p>`description` 与 `#extra` 是给原来用 `a-page-header` 摆屏名的那 10 屏留的位置：副标题和右侧按钮照摆，
 * 只有标题那一行字换成菜单名那一份。</p>
 */
import { computed, getCurrentInstance } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps<{ title?: string; description?: string; summary?: string; embedded?: boolean }>()

/** 单元测试里 mount 不带 router，这里先确认 router 存在；显式传入的 title 优先（详情/编辑这类动态屏名） */
const instance = getCurrentInstance()
const route = instance?.appContext.config.globalProperties.$router ? useRoute() : null
const title = computed(() => {
  // 嵌进「写稿工作台」这类外壳的 tab 时，屏名由外壳那一份页头负责，里面不再重复一遍；
  // 升成独立路由时照旧读 meta.title（2026-11-25 收口 AI 写稿菜单）
  if (props.embedded) return ''
  if (props.title) return props.title
  const raw = route?.meta?.title
  return typeof raw === 'string' ? raw : ''
})
</script>

<template>
  <div v-if="title || props.description || props.summary || $slots.default || $slots.extra" class="page-title">
    <div class="page-title__head">
      <div class="page-title__names">
        <h3 v-if="title" class="page-title__text">{{ title }}</h3>
        <p v-if="props.description" class="page-title__desc">{{ props.description }}</p>
        <p v-if="props.summary" class="page-title__summary" :title="props.summary">{{ props.summary }}</p>
      </div>
      <div v-if="$slots.extra" class="page-title__extra">
        <slot name="extra" />
      </div>
    </div>
    <slot />
  </div>
</template>

<style scoped lang="less">
.page-title {
  margin-bottom: 16px;

  /* 全站页标题唯一定式：不随右侧按钮有无、说明有无而上下漂移（此前 align-items:center
     会让没有说明的页标题被 32px 按钮顶下去约 5px，各页标题基线对不齐）。 */
  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  &__names {
    min-width: 0;
  }

  &__extra {
    flex: none;
  }

  &__text {
    margin: 0;
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-page-title, 24px);
    font-weight: var(--ui-font-page-title-weight, 700);
    line-height: var(--ui-font-page-title-line, 28px);
    letter-spacing: -0.03em;
    color: var(--ui-label, #1d1d1f);
  }

  &__desc,
  &__summary {
    margin: 3px 0 0;
    font-size: var(--ui-font-caption, 12.5px);
    line-height: var(--ui-font-caption-line, 1.5);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__summary {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: min(100%, 860px);
  }
}
</style>
