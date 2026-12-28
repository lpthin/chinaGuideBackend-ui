<template>
  <section v-if="heading || coverUrl || rawVideoUrl" class="pb-section pb-showreel">
    <div class="pb-container">
      <div v-if="eyebrow || heading || intro" class="pb-showreel__head">
        <div>
          <p v-if="eyebrow" class="pb-showreel__eyebrow">{{ eyebrow }}</p>
          <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        </div>
        <p v-if="intro" class="pb-showreel__intro">{{ intro }}</p>
      </div>

      <div class="pb-showreel__stage" :class="{ 'pb-showreel__stage--playable': Boolean(playableVideo) }">
        <img v-if="coverUrl" :src="coverUrl" :alt="heading || '影像封面'" class="pb-showreel__cover" width="1440" height="810" loading="lazy" decoding="async" />
        <div v-else class="pb-showreel__backdrop" aria-hidden="true">
          <span class="pb-showreel__beam pb-showreel__beam--a" />
          <span class="pb-showreel__beam pb-showreel__beam--b" />
          <span class="pb-showreel__word">{{ monogram }}</span>
        </div>
        <div class="pb-showreel__scrim" aria-hidden="true" />
        <div class="pb-showreel__meta">
          <span v-if="duration" class="pb-showreel__duration">{{ duration }}</span>
          <span v-if="caption" class="pb-showreel__caption">{{ caption }}</span>
        </div>
        <button v-if="playableVideo" type="button" class="pb-showreel__play" :aria-label="`播放${heading || '影像'}`" @click="open">
          <span class="pb-showreel__play-ring" aria-hidden="true" />
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
        </button>
        <p v-else-if="!coverUrl" class="pb-showreel__placeholder">影像资料整理中</p>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="playing" class="pb-showreel__modal" role="dialog" aria-modal="true" :aria-label="heading || '视频播放'" @click.self="close">
        <div class="pb-showreel__dialog">
          <button type="button" class="pb-showreel__close" aria-label="关闭视频" @click="close">×</button>
          <video :src="playableVideo" controls autoplay playsinline class="pb-showreel__video" />
        </div>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { BlockContext } from './types'
import { text } from './types'

/** 影像展映：大画幅封面 + 播放入口；仅当提供合法 http(s)/站内视频地址时才可播放 */
const props = defineProps<BlockContext>()

const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const heading = computed(() => text(props.blockProps, 'heading'))
const intro = computed(() => text(props.blockProps, 'text'))
const coverUrl = computed(() => text(props.blockProps, 'coverUrl'))
const rawVideoUrl = computed(() => text(props.blockProps, 'videoUrl'))
const duration = computed(() => text(props.blockProps, 'duration'))
const caption = computed(() => text(props.blockProps, 'caption'))
const playing = ref(false)

const playableVideo = computed(() => {
  const url = rawVideoUrl.value
  if (!url) return ''
  if (/^https?:\/\//i.test(url) || /^\/[^\s]*$/.test(url)) {
    return url
  }
  return ''
})

const monogram = computed(() => (heading.value || eyebrow.value || 'REEL').trim().slice(0, 6))

function open() {
  if (!playableVideo.value) return
  playing.value = true
  window.addEventListener('keydown', onKey)
}

function close() {
  playing.value = false
  window.removeEventListener('keydown', onKey)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close()
  }
}

onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped lang="less">
.pb-showreel {
  &__head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: calc(28px * var(--portal-spacing-scale));
  }

  &__eyebrow {
    margin: 0 0 10px;
    font-size: calc(12px * var(--portal-font-scale));
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--portal-color-accent);
  }

  &__intro {
    max-width: 460px;
    margin: 0;
    font-size: calc(14px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-line;
  }

  &__stage {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: calc(var(--portal-radius-large, 16px) * 1.35);
    background: #0d0f12;
    box-shadow: 0 40px 80px -48px rgba(0, 0, 0, 0.65);

    &--playable:hover .pb-showreel__cover {
      transform: scale(1.035);
    }

    &--playable:hover .pb-showreel__play {
      transform: translate(-50%, -50%) scale(1.08);
    }
  }

  &__cover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform calc(0.9s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1);
  }

  &__backdrop {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background:
      radial-gradient(circle at 18% 30%, color-mix(in srgb, var(--portal-color-accent) 58%, transparent), transparent 48%),
      radial-gradient(circle at 82% 72%, color-mix(in srgb, var(--portal-color-primary) 64%, transparent), transparent 52%),
      #0b0d11;
  }

  &__beam {
    position: absolute;
    width: 38%;
    height: 160%;
    background: linear-gradient(180deg, transparent, rgba(255, 255, 255, 0.12), transparent);
    filter: blur(18px);
    transform: rotate(22deg);

    &--a {
      left: 12%;
      animation: pb-reel-beam calc(9s * var(--portal-motion-speed)) ease-in-out infinite alternate;
    }

    &--b {
      right: 8%;
      animation: pb-reel-beam calc(11s * var(--portal-motion-speed)) ease-in-out infinite alternate-reverse;
    }
  }

  &__word {
    position: relative;
    font-family: var(--portal-font-heading);
    font-size: clamp(64px, 12vw, 180px);
    font-weight: 800;
    letter-spacing: -0.05em;
    color: rgba(255, 255, 255, 0.16);
    text-transform: uppercase;
  }

  &__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.08) 30%, rgba(0, 0, 0, 0.62) 100%);
  }

  &__meta {
    position: absolute;
    left: 24px;
    right: 24px;
    bottom: 22px;
    display: flex;
    align-items: center;
    gap: 14px;
    color: #fff;
    font-size: calc(12px * var(--portal-font-scale));
    letter-spacing: 0.08em;
  }

  &__duration {
    padding: 5px 11px;
    border: 1px solid rgba(255, 255, 255, 0.4);
    border-radius: var(--portal-radius-pill, 999px);
    font-variant-numeric: tabular-nums;
  }

  &__caption {
    opacity: 0.82;
  }

  &__play {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    display: grid;
    place-items: center;
    width: 88px;
    height: 88px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.92);
    color: #111;
    cursor: pointer;
    transition: transform calc(0.35s * var(--portal-motion-speed)) cubic-bezier(0.22, 1, 0.36, 1);
  }

  &__play-ring {
    position: absolute;
    inset: -12px;
    border: 1px solid rgba(255, 255, 255, 0.55);
    border-radius: 50%;
    animation: pb-reel-pulse calc(2.6s * var(--portal-motion-speed)) ease-out infinite;
  }

  &__placeholder {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    color: rgba(255, 255, 255, 0.55);
    font-size: calc(13px * var(--portal-font-scale));
    letter-spacing: 0.2em;
  }

  &__modal {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgba(4, 6, 10, 0.88);
    backdrop-filter: blur(8px);
  }

  &__dialog {
    position: relative;
    width: min(1080px, 100%);
  }

  &__video {
    display: block;
    width: 100%;
    max-height: 82vh;
    border-radius: 14px;
    background: #000;
  }

  &__close {
    position: absolute;
    top: -46px;
    right: 0;
    width: 36px;
    height: 36px;
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 50%;
    background: transparent;
    color: #fff;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
}

@keyframes pb-reel-pulse {
  0% { transform: scale(0.92); opacity: 0.9; }
  100% { transform: scale(1.3); opacity: 0; }
}

@keyframes pb-reel-beam {
  from { transform: translateX(-8%) rotate(22deg); opacity: 0.6; }
  to { transform: translateX(8%) rotate(22deg); opacity: 1; }
}

@media (max-width: 760px) {
  .pb-showreel__head {
    flex-direction: column;
    align-items: flex-start;
  }

  .pb-showreel__play {
    width: 64px;
    height: 64px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pb-showreel__beam,
  .pb-showreel__play-ring {
    animation: none;
  }
}
</style>
