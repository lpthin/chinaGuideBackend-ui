<script setup lang="ts">
import { ref } from 'vue'

/**
 * 行内口径说明（SPEC-管理台界面优化 §3.2）：
 * 一句话能说清的「这个数是怎么来的」，用一颗感叹号收进去，悬浮展开；
 * 文字保持挂载——守卫测试锚着的口径句一个字不丢，只是不再常驻占屏。
 */
defineProps<{
  /** 展开的解释文字（悬浮提示）。允许后端回包原话，组件不拼句。 */
  text: string
  /** 图标前的短标签（可选）：「口径」「来源」这类两个字的话 */
  label?: string
}>()

const hovering = ref(false)
</script>

<template>
  <span
    class="adm-hint"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <span v-if="label" class="adm-hint__label">{{ label }}</span>
    <span class="adm-hint__mark" aria-label="说明">!</span>
    <!-- 原文常挂文档（守卫测试按 textContent 取），视觉上只在悬浮时露出 -->
    <span class="adm-hint__pop" :class="{ 'is-open': hovering }" role="tooltip">{{ text }}</span>
  </span>
</template>

<style scoped>
.adm-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  position: relative;
  max-width: 100%;
  vertical-align: top;
}
.adm-hint__label {
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
}
.adm-hint__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  color: var(--ui-accent-text, #0062ce);
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 700;
  cursor: help;
  flex: none;
}
.adm-hint__pop {
  position: absolute;
  top: 20px;
  left: 0;
  z-index: 20;
  /* 气泡挂在 .adm-hint 这个窄定位块里：不写 width 会被收缩到标签宽度、中文一字一行。
     按内容定宽、再用 max-width 封顶换行。 */
  width: max-content;
  max-width: min(420px, 80vw);
  padding: 8px 10px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(17, 24, 39, 0.12);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  white-space: normal;
  word-break: break-word;
  visibility: hidden;
  opacity: 0;
  transition: opacity 0.15s ease;
}
.adm-hint__pop.is-open {
  visibility: visible;
  opacity: 1;
}
</style>
