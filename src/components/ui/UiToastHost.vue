<script setup lang="ts">
import { dismiss, items } from './toast'
</script>

<template>
  <Teleport to="body">
    <div class="ui-toast-host" aria-live="polite" aria-atomic="false">
      <TransitionGroup name="ui-toast">
        <div
          v-for="item in items"
          :key="item.id"
          class="ui-toast"
          :class="`ui-toast--${item.tone}`"
          role="status"
          @click="dismiss(item.id)"
        >
          <span v-if="item.tone !== 'info'" class="ui-toast__dot" aria-hidden="true" />
          {{ item.message }}
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped lang="less">
.ui-toast-host {
  position: fixed;
  left: 50%;
  bottom: 26px;
  z-index: 2100;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  transform: translateX(-50%);
  pointer-events: none;
}

.ui-toast {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: min(440px, calc(100vw - 32px));
  padding: 9px 14px;
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-glass-popover-bg, rgba(255, 255, 255, 0.78));
  border: 1px solid var(--ui-glass-border, rgba(255, 255, 255, 0.82));
  border-radius: var(--ui-radius-popper, 12px);
  box-shadow: var(--ui-shadow-popover);
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  backdrop-filter: blur(var(--ui-glass-popover-blur, 22px)) saturate(var(--ui-glass-popover-saturate, 160%));
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-caption, 12.5px);
  font-weight: 500;
  line-height: 1.45;
  pointer-events: auto;
  cursor: pointer;

  &__dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ui-green-text, #1f7a36);
  }

  &--error &__dot {
    background: var(--ui-danger-text, #d70015);
  }
}

.ui-toast-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.32s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
}

.ui-toast-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.2s ease;
}

.ui-toast-enter-from,
.ui-toast-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .ui-toast-enter-active,
  .ui-toast-leave-active {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .ui-toast {
    background: var(--ui-surface, #ffffff);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
