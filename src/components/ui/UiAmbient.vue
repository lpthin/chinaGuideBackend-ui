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
  background:
    radial-gradient(760px 520px at 4% -10%, rgba(190, 220, 255, 0.95) 0%, rgba(190, 220, 255, 0) 62%),
    radial-gradient(640px 460px at 100% 0%, rgba(226, 210, 255, 0.9) 0%, rgba(226, 210, 255, 0) 60%),
    radial-gradient(760px 560px at 58% 112%, rgba(204, 235, 255, 0.9) 0%, rgba(204, 235, 255, 0) 64%),
    linear-gradient(180deg, var(--ui-page-bg, #f1f4fa) 0%, var(--ui-page-bg, #f1f4fa) 100%);

  &.is-fixed {
    position: fixed;
  }
}

@media (prefers-color-scheme: dark) {
  :root:not([data-ui-theme='light']) .ui-ambient {
    background:
      radial-gradient(760px 520px at 4% -10%, rgba(30, 64, 130, 0.55) 0%, rgba(30, 64, 130, 0) 62%),
      radial-gradient(640px 460px at 100% 0%, rgba(72, 46, 120, 0.45) 0%, rgba(72, 46, 120, 0) 60%),
      radial-gradient(760px 560px at 58% 112%, rgba(24, 80, 120, 0.42) 0%, rgba(24, 80, 120, 0) 64%),
      linear-gradient(180deg, var(--ui-page-bg, #0d1117) 0%, var(--ui-page-bg, #0d1117) 100%);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-ambient {
    background: var(--ui-page-bg, #f1f4fa);
  }
}
</style>
