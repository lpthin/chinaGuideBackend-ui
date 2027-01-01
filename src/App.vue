<script setup lang="ts">
/**
 * 根组件（SPEC-UI-9 H1）。
 *
 * 除了 `<router-view />` 之外只挂三样全局兜底：
 * - 断网横幅：只念「网络」这一件事，哪一页/哪个操作仍由页面错误块说；
 * - 路由级渲染兜底：白屏的第一个出口；
 * - 分包加载失败的全屏提示：发版后老标签页唯一的自救动作是刷新。
 */
import { onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import RouteErrorBoundary from './components/RouteErrorBoundary.vue'
import UiToastHost from './components/ui/UiToastHost.vue'
import { isOnline, networkRecovered, setupConnectivity } from './utils/connectivity'
import { chunkLoadNoticeVisible, reloadPageForChunkFailure } from './utils/chunkLoad'
import { routeLoading } from './utils/perfMetrics'

const route = useRoute()
const stopConnectivity = setupConnectivity()
onUnmounted(stopConnectivity)

function reloadForNetwork(): void {
  window.location.reload()
}
</script>

<template>
  <div class="app-root">
    <!-- 路由切换慢时（>120ms）顶部进度条：只给轻反馈，不遮内容 -->
    <div v-if="routeLoading" class="app-route-progress" role="progressbar" aria-label="页面加载中">
      <span />
    </div>

    <!-- 断网 / 恢复：全局只有这一条，页面错误块继续说「哪一页、哪个操作」 -->
    <div
      v-if="!isOnline"
      class="app-network-banner app-network-banner--offline"
      role="status"
      aria-live="polite"
    >
      网络已断开，操作会失败；恢复后请重试
    </div>
    <div
      v-else-if="networkRecovered"
      class="app-network-banner app-network-banner--online"
      role="status"
      aria-live="polite"
    >
      <span>网络已恢复，刚才没读出来的内容可以重新加载</span>
      <!-- 恢复后只说「恢复了」等于把下一步丢给用户（SPEC-UI-10 G-7） -->
      <a-button type="link" size="small" class="app-network-banner__action" @click="reloadForNetwork">
        重新加载本页
      </a-button>
    </div>

    <RouteErrorBoundary :reset-key="route.fullPath">
      <router-view />
    </RouteErrorBoundary>

    <!-- 全站轻提示（toast(...) 的唯一宿主） -->
    <UiToastHost />

    <!-- 分包加载失败（发版后老标签页）：只提示一次，动作只有刷新 -->
    <div
      v-if="chunkLoadNoticeVisible"
      class="app-chunk-notice"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-chunk-notice-title"
    >
      <div class="app-chunk-notice__panel">
        <div id="app-chunk-notice-title" class="app-chunk-notice__title">页面版本已更新，刷新后继续</div>
        <p class="app-chunk-notice__body">
          这一页是在旧版本上打开的，刷新一次就能拿到最新内容。刷新不会丢已经提交的数据。
        </p>
        <a-button type="primary" @click="reloadPageForChunkFailure">刷新页面</a-button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.app-root {
  min-height: 100%;
}

.app-route-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: 1070;
  overflow: hidden;
  pointer-events: none;

  span {
    display: block;
    height: 100%;
    width: 40%;
    background: linear-gradient(90deg, transparent, var(--ui-accent, #0071ec), transparent);
    animation: app-route-progress-slide 1s ease-in-out infinite;
  }
}

@keyframes app-route-progress-slide {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(300%); }
}

.app-network-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1050;
  padding: 6px 16px;
  font-size: 13px;
  text-align: center;

  &__action {
    margin-left: 8px;
    padding: 0;
    height: auto;
    font-size: 13px;
    text-decoration: underline;
  }

  &--offline {
    color: #fff;
    background: var(--ui-danger-text, #d70015);
  }

  &--online {
    color: #fff;
    background: var(--ui-green-text, #1f7a36);
  }
}

.app-chunk-notice {
  position: fixed;
  inset: 0;
  z-index: 1060;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ui-backdrop, rgba(20, 30, 50, 0.2));

  &__panel {
    width: min(420px, calc(100vw - 32px));
    padding: 32px;
    border-radius: var(--ui-radius-card, 16px);
    background: var(--ui-surface, #ffffff);
    text-align: center;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  }

  &__title {
    font-size: 16px;
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  &__body {
    margin: 16px 0 24px;
    font-size: 13px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }
}
</style>
