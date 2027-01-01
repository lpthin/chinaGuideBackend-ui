<script setup lang="ts">
import { ref } from 'vue'

/**
 * 折叠说明（SPEC-管理台界面优化 §3.2）：
 * 多行的纪律/背景/为什么解释，默认收成一行「▸ 标题」，点开才见全文。
 * 内容用 v-show 保持挂载——守卫测试锚定的原话一个字不丢，只是不再常驻占屏。
 * 操作后果警示（会花钱/不可逆）不许用这个组件藏起来，那类必须常驻。
 */
defineProps<{
  /** 折叠行上那一句短标题（如「为什么这里只读」「这一格的口径」） */
  summary: string
}>()

const open = ref(false)
</script>

<template>
  <div class="adm-fold" :class="{ 'is-open': open }">
    <button type="button" class="adm-fold__toggle" @click="open = !open">
      <span class="adm-fold__arrow">▸</span>
      {{ summary }}
    </button>
    <div v-show="open" class="adm-fold__body">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.adm-fold {
  margin-top: 8px;
}
.adm-fold__toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: none;
  padding: 2px 0;
  color: var(--ui-accent-text, #0062ce);
  font-size: var(--ui-font-body, 13px);
  cursor: pointer;
  text-align: left;
}
.adm-fold__toggle:hover {
  text-decoration: underline;
}
.adm-fold__arrow {
  display: inline-block;
  transition: transform 0.15s ease;
}
.is-open .adm-fold__arrow {
  transform: rotate(90deg);
}
.adm-fold__body {
  margin: 8px 0 0 2px;
  padding: 8px 10px 8px 12px;
  border-left: 2px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-body, 13px);
  line-height: 1.7;
}
</style>
