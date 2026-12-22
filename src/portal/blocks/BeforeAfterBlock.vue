<template>
  <section v-if="showSection" class="pb-section">
    <div class="pb-container">
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <p v-if="intro" class="pb-ba__intro">{{ intro }}</p>
      <div class="pb-ba" :style="{ '--pb-ba-split': split + '%' }">
        <img :src="beforeImageUrl" :alt="beforeLabel || '改造前'" class="pb-ba__image pb-ba__before" width="1200" height="800" loading="lazy" decoding="async" />
        <img :src="afterImageUrl" :alt="afterLabel || '改造后'" class="pb-ba__image pb-ba__after" width="1200" height="800" loading="lazy" decoding="async" />
        <span class="pb-ba__divider" aria-hidden="true"><i /></span>
        <span class="pb-ba__label pb-ba__label--before">{{ beforeLabel }}</span>
        <span class="pb-ba__label pb-ba__label--after">{{ afterLabel }}</span>
        <input
          v-model.number="split"
          class="pb-ba__range"
          type="range"
          min="0"
          max="100"
          step="1"
          :aria-label="heading ? heading + '：拖动查看前后对比' : '拖动查看前后对比'"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockContext } from './types'
import { text } from './types'

/**
 * 前后对比（Phase 2）：同一场景的改造前 / 改造后两张图 + 可拖动分隔线。
 *
 * <p>两张图缺一张整块不渲染（不拿一张图演「前后」）；中间是原生 range，
 * 键盘左右键也能推。动效只给分隔线一点过渡，reduced-motion 下关掉。</p>
 */
const props = defineProps<BlockContext>()
const heading = computed(() => text(props.blockProps, 'heading'))
const intro = computed(() => text(props.blockProps, 'text'))
const beforeImageUrl = computed(() => text(props.blockProps, 'beforeImageUrl'))
const afterImageUrl = computed(() => text(props.blockProps, 'afterImageUrl'))
const beforeLabel = computed(() => text(props.blockProps, 'beforeLabel') || '之前')
const afterLabel = computed(() => text(props.blockProps, 'afterLabel') || '之后')
const showSection = computed(() => Boolean(beforeImageUrl.value && afterImageUrl.value))
const split = ref(50)
</script>

<style scoped lang="less">
.pb-ba {
  position: relative;
  overflow: hidden;
  margin-top: calc(18px * var(--portal-spacing-scale));
  border-radius: var(--portal-radius);
  background: #111;
  aspect-ratio: var(--portal-image-ratio);
  user-select: none;

  &__image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  &__after {
    clip-path: inset(0 0 0 var(--pb-ba-split));
  }

  &__divider {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--pb-ba-split);
    width: 2px;
    background: rgba(255, 255, 255, 0.78);
    transform: translateX(-1px);
    pointer-events: none;
    transition: left calc(0.08s * var(--portal-motion-speed)) linear;
  }

  &__divider i {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 38px;
    height: 38px;
    border: 2px solid rgba(255, 255, 255, 0.9);
    border-radius: 50%;
    background: rgba(10, 16, 14, 0.28);
    transform: translate(-50%, -50%);
  }

  &__label {
    position: absolute;
    top: 14px;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(10, 16, 14, 0.5);
    color: #fff;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.04em;
    pointer-events: none;

    &--before {
      left: 14px;
    }

    &--after {
      right: 14px;
    }
  }

  &__range {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
  }
}

.pb-ba__intro {
  max-width: 720px;
  margin: 0;
  color: var(--portal-color-muted);
  font-size: calc(15px * var(--portal-font-scale));
  line-height: 1.8;
}

@media (prefers-reduced-motion: reduce) {
  .pb-ba__divider {
    transition: none;
  }
}
</style>
