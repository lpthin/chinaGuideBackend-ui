<template>
  <button
    v-show="visible"
    type="button"
    class="back-to-top"
    :aria-label="label"
    :title="label"
    @click="backToTop"
  >
    <svg class="back-to-top__ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle class="back-to-top__track" cx="24" cy="24" r="21" />
      <circle
        class="back-to-top__progress"
        cx="24"
        cy="24"
        r="21"
        :stroke-dasharray="ringLength"
        :stroke-dashoffset="ringOffset"
      />
    </svg>
    <span class="back-to-top__arrow" aria-hidden="true">↑</span>
  </button>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 回到顶部航线环（Spec §5.3 M9）：滚过一屏才出现，圆环按整页滚动进度填充，点击平滑回顶。
 * 只改 opacity / transform，滚动监听走 rAF 合帧；reduced-motion 下不做平滑滚动。
 */
withDefaults(defineProps<{ label?: string }>(), { label: '回到顶部' })

const visible = ref(false)
const progress = ref(0)
/** 与模板里 r=21 的圆周长保持一致 */
const ringLength = 2 * Math.PI * 21
const ringOffset = computed(() => ringLength * (1 - progress.value))
let ticking = false

function readScroll() {
  ticking = false
  const doc = document.documentElement
  const scrolled = window.scrollY || doc.scrollTop || 0
  const scrollable = doc.scrollHeight - window.innerHeight
  visible.value = scrolled > window.innerHeight
  progress.value = scrollable > 0 ? Math.min(1, Math.max(0, scrolled / scrollable)) : 0
}

function scheduleRead() {
  if (ticking) {
    return
  }
  ticking = true
  requestAnimationFrame(readScroll)
}

function backToTop() {
  const reduced = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

onMounted(() => {
  readScroll()
  window.addEventListener('scroll', scheduleRead, { passive: true })
  window.addEventListener('resize', scheduleRead, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleRead)
  window.removeEventListener('resize', scheduleRead)
})
</script>

<style scoped lang="less">
.back-to-top {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 40;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 1px solid #dbe3ef;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 8px 24px rgba(11, 31, 58, 0.16);
  cursor: pointer;
  opacity: 1;
  transform: translateY(0);
  transition: opacity 200ms ease, transform 200ms ease;

  &__ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  &__track,
  &__progress {
    fill: none;
    stroke-width: 2;
  }

  &__track {
    stroke: #e6ebf2;
  }

  &__progress {
    stroke: #1664ff;
    transform-origin: 50% 50%;
    transform: rotate(-90deg);
  }

  &__arrow {
    position: relative;
    z-index: 1;
    font-size: 18px;
    line-height: 48px;
    color: #0b1f3a;
  }

  &:hover {
    border-color: #1664ff;
  }

  &:focus-visible {
    outline: 2px solid #1664ff;
    outline-offset: 2px;
  }

  @media (hover: hover) {
    &:hover &__arrow {
      transform: translateY(-2px);
      transition: transform 180ms ease;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &__progress {
      transition: none;
    }
  }
}
</style>
