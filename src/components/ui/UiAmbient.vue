<script setup lang="ts">
/**
 * 背景光晕层：全站页面共用的淡蓝紫氛围底。
 * 放在外壳 / 登录页的根容器内，内容层提升 z-index 盖在上面。
 */
withDefaults(defineProps<{ fixed?: boolean }>(), { fixed: false })
</script>

<template>
  <div class="ui-ambient" :class="{ 'is-fixed': fixed }" aria-hidden="true" />
</template>

<style scoped lang="less">
.ui-ambient {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  // 2027-01-02：三团光晕与底色都走皮肤令牌（--ui-ambient-1/2/3、--ui-page-bg），
  // 不再跟系统 prefers-color-scheme——选哪套肤就画哪套氛围。
  background:
    radial-gradient(760px 520px at 4% -10%, var(--ui-ambient-1, rgba(190, 220, 255, 0.95)) 0%, transparent 62%),
    radial-gradient(640px 460px at 100% 0%, var(--ui-ambient-2, rgba(226, 210, 255, 0.9)) 0%, transparent 60%),
    radial-gradient(760px 560px at 58% 112%, var(--ui-ambient-3, rgba(204, 235, 255, 0.9)) 0%, transparent 64%),
    linear-gradient(180deg, var(--ui-page-bg, #f1f4fa) 0%, var(--ui-page-bg, #f1f4fa) 100%);

  &.is-fixed {
    position: fixed;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-ambient {
    background: var(--ui-page-bg, #f1f4fa);
  }
}
</style>
