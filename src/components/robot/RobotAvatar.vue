<script setup lang="ts">
/**
 * 机器人的形象（SPEC-UI-11 §9）。
 *
 * 纯内联 SVG + 纯 CSS 呼吸动画：不引 GIF、不引第三方插画、不新增运行时依赖。
 * 系统开了「减少动效」时动画整体关掉（见 RobotHost 的媒体查询），这里只负责画。
 *
 * 2026-11-11 起可拖：只负责把 pointer 事件原样上报（moved 超过阈值才算拖），
 * 位置计算与落库都在 Host——小球不知道自己在哪，只知道手在动。
 */
import { ref } from 'vue'
import { ROBOT_COPY } from '../../copy/robot'

defineProps<{
  /** 有话说但没说（被频率/忙碌挡住）时冒一个小角标 */
  badge?: boolean
  /** 正在说话：耳机灯换成实心，呼吸略快 */
  speaking?: boolean
  /** 拖动进行中：呼吸停掉，光标换成抓取 */
  dragging?: boolean
}>()

const emit = defineEmits<{
  (event: 'open'): void
  /** 位移越过阈值的那一下触发一次，之后每次移动都发 */
  (event: 'drag-start', pointer: PointerEvent): void
  (event: 'drag-move', pointer: PointerEvent): void
  (event: 'drag-end', pointer: PointerEvent): void
}>()

/** 位移超过这个像素才算「拖」，否则都还给 click */
const DRAG_THRESHOLD_PX = 4

const pressing = ref(false)
const moved = ref(false)
let startX = 0
let startY = 0

function onPointerDown(event: PointerEvent): void {
  const target = event.currentTarget
  // 只跟左键/单指；右键菜单、多指缩放都不掺和
  if (event.button !== 0 || !(target instanceof HTMLElement)) return
  pressing.value = true
  moved.value = false
  startX = event.clientX
  startY = event.clientY
  target.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!pressing.value) return
  const dx = event.clientX - startX
  const dy = event.clientY - startY
  if (!moved.value && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
    moved.value = true
    emit('drag-start', event)
  }
  if (moved.value) emit('drag-move', event)
}

function onPointerUp(event: PointerEvent): void {
  if (!pressing.value) return
  pressing.value = false
  const target = event.currentTarget
  if (target instanceof HTMLElement) target.releasePointerCapture(event.pointerId)
  if (moved.value) emit('drag-end', event)
}

function onClick(): void {
  // 拖完松手的那次 click 不算「打开」：用户是在放手，不是在点按钮
  if (moved.value) {
    moved.value = false
    return
  }
  emit('open')
}
</script>

<template>
  <button
    type="button"
    class="robot-avatar"
    :class="{ 'robot-avatar--speaking': speaking, 'robot-avatar--dragging': dragging }"
    :aria-label="ROBOT_COPY.avatarAria"
    data-testid="robot-avatar"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @click="onClick"
  >
    <svg class="robot-avatar__face" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ra-head" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff" />
          <stop offset="1" stop-color="#e4e9ff" />
        </linearGradient>
        <linearGradient id="ra-visor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#141b3f" />
          <stop offset="1" stop-color="#283474" />
        </linearGradient>
      </defs>
      <!-- 天线：灯珠带一圈柔光 -->
      <line x1="24" y1="10" x2="24" y2="6.6" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="24" cy="4.8" r="4.2" fill="#ffe27a" opacity="0.35" />
      <circle cx="24" cy="4.8" r="2.6" fill="#ffe27a" />
      <!-- 两侧耳罩 -->
      <rect x="3.6" y="19.5" width="5" height="11" rx="2.5" fill="#eef1ff" />
      <rect x="4.9" y="21.6" width="1.6" height="6.8" rx="0.8" fill="#9aa8ff" />
      <rect x="39.4" y="19.5" width="5" height="11" rx="2.5" fill="#eef1ff" />
      <rect x="41.5" y="21.6" width="1.6" height="6.8" rx="0.8" fill="#9aa8ff" />
      <!-- 头 -->
      <rect x="7" y="10" width="34" height="27" rx="11" fill="url(#ra-head)" />
      <!-- 面罩屏幕 -->
      <rect x="11.5" y="15" width="25" height="15.5" rx="7.5" fill="url(#ra-visor)" />
      <!-- 屏幕高光 -->
      <path d="M15 17.4 Q19 15.9 25 15.9" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" opacity="0.22" />
      <!-- 眼睛：圆角胶囊 + 高光点 -->
      <g class="robot-avatar__eyes">
        <rect x="16.2" y="19.6" width="4.4" height="5.4" rx="2.2" fill="#86f4ff" />
        <circle cx="17.5" cy="21.2" r="0.9" fill="#ffffff" />
        <rect x="27.4" y="19.6" width="4.4" height="5.4" rx="2.2" fill="#86f4ff" />
        <circle cx="28.7" cy="21.2" r="0.9" fill="#ffffff" />
      </g>
      <!-- 嘴：微笑弧线 -->
      <path d="M19.8 26.1 Q24 28.5 28.2 26.1" fill="none" stroke="#86f4ff" stroke-width="1.8" stroke-linecap="round" />
      <!-- 腮红 -->
      <circle cx="14" cy="29.4" r="1.6" fill="#ff9db5" opacity="0.6" />
      <circle cx="34" cy="29.4" r="1.6" fill="#ff9db5" opacity="0.6" />
      <!-- 背景星点 -->
      <path d="M40.4 8.4 L41.2 10.5 L43.3 11.3 L41.2 12.1 L40.4 14.2 L39.6 12.1 L37.5 11.3 L39.6 10.5 Z" fill="#ffffff" opacity="0.9" />
      <circle cx="8.2" cy="37.6" r="1.3" fill="#ffffff" opacity="0.55" />
      <circle cx="39.4" cy="38.2" r="1" fill="#ffffff" opacity="0.5" />
    </svg>
    <span v-if="badge" class="robot-avatar__badge" :aria-label="ROBOT_COPY.badgeAria" role="img"></span>
  </button>
</template>

<style scoped>
.robot-avatar {
  position: relative;
  width: 48px;
  height: 48px;
  padding: 0;
  border: none;
  border-radius: 50%;
  /* 2026-12-19 重做形象：靛紫→青蓝渐变球 + 面罩屏机器人，纯 SVG/CSS，不引外部插画 */
  background:
    radial-gradient(120% 120% at 22% 12%, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0) 46%),
    linear-gradient(145deg, #7d8bff 0%, #7458ff 52%, #2bb8ff 100%);
  color: #fff;
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.7),
    0 8px 20px -4px rgba(88, 78, 255, 0.55),
    0 2px 6px rgba(10, 20, 60, 0.18),
    inset 0 1px 1px rgba(255, 255, 255, 0.55);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 待机呼吸：幅度只有 2px，够让人知道它醒着，不至于像在抖 */
  animation: robot-breathe 4.2s ease-in-out infinite;
  transition: box-shadow 0.2s ease, filter 0.2s ease;
  /* 拖动是 pointer 事件驱动的：不拦住触摸滚动，拖就没法做 */
  touch-action: none;
}

.robot-avatar--dragging {
  animation: none;
  cursor: grabbing;
  transform: scale(1.06);
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.85),
    0 16px 32px -6px rgba(88, 78, 255, 0.7),
    0 4px 10px rgba(10, 20, 60, 0.24),
    inset 0 1px 1px rgba(255, 255, 255, 0.6);
}

.robot-avatar:hover {
  filter: brightness(1.05);
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.85),
    0 12px 26px -6px rgba(88, 78, 255, 0.7),
    0 3px 8px rgba(10, 20, 60, 0.2),
    inset 0 1px 1px rgba(255, 255, 255, 0.6);
}

.robot-avatar:focus-visible {
  outline: 2px solid var(--admin-primary, #1890ff);
  outline-offset: 3px;
}

.robot-avatar--speaking {
  animation-duration: 2.1s;
}

/* 说话时从球边扩散一圈青色声波 */
.robot-avatar::after {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  border: 2px solid rgba(134, 244, 255, 0);
  pointer-events: none;
}

.robot-avatar--speaking::after {
  border-color: rgba(134, 244, 255, 0.75);
  animation: robot-ring 1.4s ease-out infinite;
}

.robot-avatar__face {
  width: 40px;
  height: 40px;
  position: relative;
  z-index: 1;
}

/* 屏幕里的眼睛偶尔眨一下 */
.robot-avatar__eyes {
  transform-box: fill-box;
  transform-origin: center;
  animation: robot-blink 5.2s ease-in-out infinite;
}

.robot-avatar__badge {
  position: absolute;
  top: 1px;
  right: 1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #ff4d4f;
  border: 2px solid #fff;
  box-sizing: content-box;
  box-shadow: 0 2px 6px rgba(255, 77, 79, 0.45);
  z-index: 2;
}

@keyframes robot-breathe {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-2px);
  }
}

@keyframes robot-ring {
  0% {
    transform: scale(0.96);
    opacity: 0.9;
  }
  100% {
    transform: scale(1.3);
    opacity: 0;
  }
}

@keyframes robot-blink {
  0%,
  92%,
  100% {
    transform: scaleY(1);
  }
  95% {
    transform: scaleY(0.12);
  }
}

@media (prefers-reduced-motion: reduce) {
  .robot-avatar,
  .robot-avatar--speaking,
  .robot-avatar--speaking::after,
  .robot-avatar__eyes {
    animation: none;
  }
}
</style>
