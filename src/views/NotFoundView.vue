<template>
  <!--
    同一份 404 内容，两个出口：门户那一路把它摆进站点壳，管理侧维持今天这块裸卡片。

    为什么要分开：这个视图是 `/:pathMatch(.*)*` 兜底的，访客输错一个门户地址也会落到这里，
    而那里今天一个页头都没有——导航全丢，等于把来访的人送进一条死路（缺陷 #2）。
    挂上壳之后他看到的页头页脚与站内任何一页是同一份组件、同一条 shell.nav。

    管理侧（/workspace、/login、/admin、/brief/…）不挂：判据用的是 previewNavigation 里那条
    isPortalPath（与续预览令牌同一把尺），判否的一侧连 PortalPageShell 都不 mount，
    所以也不会多发一次 /site 请求——工作台看板上不该冒出访客页头，那是两个产品面。

    壳取不到时（站点没绑域名、接口失败）PortalPageShell 自己把 shell 留成 null：
    页头只剩站点名为空、导航一条都不渲，正文这块 404 照常摆出来，既不报错也不编假链接。
  -->
  <component :is="portalChrome ? PortalPageShell : 'div'">
    <div class="not-found-page" :class="{ 'not-found-page--framed': portalChrome }">
      <!-- 居中纯白卡片：一句实话「这页不在了」+ 说明 + 唯一的蓝色主按钮「回到工作台」 -->
      <section class="not-found-container" aria-labelledby="not-found-title">
        <p class="error-code">404 · 页面未找到</p>
        <h1 id="not-found-title" class="error-title">这页不在了</h1>
        <p class="error-desc">抱歉，您访问的页面不存在或已被移除。</p>
        <div class="error-actions">
          <a-button type="primary" size="large" @click="goHome">
            <template #icon><HomeOutlined /></template>
            回到工作台
          </a-button>
          <a-button size="large" @click="goBack">
            <template #icon><ArrowLeftOutlined /></template>
            返回上一页
          </a-button>
        </div>
      </section>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { HomeOutlined, ArrowLeftOutlined } from '@ant-design/icons-vue'
import PortalPageShell from '../portal/PortalPageShell.vue'
import { isPortalPath } from '../portal/previewNavigation'

const route = useRoute()
const router = useRouter()

/** 只有门户路径的 404 才配带站点壳：判据见上面那段，清单在 previewNavigation 里唯一一份 */
const portalChrome = computed(() => isPortalPath(route.path))

// 门户侧的 404 落在这里时，若没人改标题就会沿用 index.html 里的平台默认标题（「内容管理工作台」），
// 把内部平台名暴露给访客；这里按门户壳的同一把尺给一个面向访客的标题，管理侧维持原样。
watch(portalChrome, inPortal => {
  if (inPortal) document.title = '页面未找到'
}, { immediate: true })

const goHome = () => {
  router.push('/')
}

const goBack = () => {
  if (window.history.length > 1) {
    router.back()
  } else {
    router.push('/')
  }
}
</script>

<style scoped lang="less">
.not-found-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--ui-page-bg, #f1f4fa);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
  color: var(--ui-label, #1d1d1f);

  /**
   * 站进壳里的那一版只把 100vh 收掉，底色也交还给壳（.portal-shell 自带整页底）：
   * 撑满视口是壳在做的事，卡片再占一个 100vh 就是「页头 + 一屏 + 页脚」，
   * 访客刚落地就得先滚一段没意义的高；壳内再铺一层页面底就是两块底色叠着。
   * 那块卡片都不动——404 该说的还是同一句话，只是头上多了导航。
   */
  &--framed {
    min-height: 0;
    padding: 48px 20px;
    background: transparent;
  }
}

/* 纯白卡片：不透明、不做毛玻璃，一次淡入上移 8px（Spec v1.1 外围 · 空态） */
.not-found-container {
  width: 100%;
  max-width: 460px;
  padding: 36px 32px 32px;
  text-align: center;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-card, 16px);
  box-shadow: var(--ui-shadow-card);
  animation: not-found-card-in var(--ui-dur-popover, 0.24s) var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn, 7px);
  }
}

.error-code {
  display: inline-flex;
  align-items: center;
  margin: 0 0 14px;
  padding: 3px 10px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-micro, 11.5px);
  line-height: 1.5;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-pill, 999px);
}

.error-title {
  margin: 0 0 8px;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-page-title, 24px);
  font-weight: var(--ui-font-page-title-weight, 700);
  line-height: var(--ui-font-page-title-line, 28px);
  letter-spacing: -0.02em;
}

.error-desc {
  margin: 0 0 24px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-body, 13px);
  line-height: var(--ui-font-body-line, 1.45);
}

.error-actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

@keyframes not-found-card-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .not-found-container {
    animation: none;
  }
}
</style>
