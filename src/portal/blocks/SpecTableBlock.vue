<template>
  <section v-if="entries.length" class="pb-section pb-spec">
    <div class="pb-container">
      <div v-if="heading || eyebrow || intro" class="pb-section-header pb-spec__header">
        <p v-if="eyebrow" class="pb-spec__eyebrow">{{ eyebrow }}</p>
        <h2 v-if="heading" class="pb-section-title">{{ heading }}</h2>
        <p v-if="intro" class="pb-spec__intro">{{ intro }}</p>
      </div>

      <div class="pb-spec__table-wrap">
        <table class="pb-spec__table">
          <thead>
            <tr>
              <th scope="col">序号</th>
              <th scope="col">{{ titleLabel }}</th>
              <th scope="col">说明</th>
              <th v-if="ctaText" scope="col" class="pb-spec__action-col">了解详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(entry, index) in entries" :key="index" class="pb-spec__row">
              <td data-label="序号" class="pb-spec__index">{{ String(index + 1).padStart(2, '0') }}</td>
              <td data-label="项目" class="pb-spec__name">
                <span class="pb-spec__name-text">{{ entry.title }}</span>
                <span v-if="entry.tag" class="pb-spec__tag">{{ entry.tag }}</span>
              </td>
              <td data-label="说明" class="pb-spec__desc">{{ entry.summary }}</td>
              <td v-if="ctaText" data-label="了解详情" class="pb-spec__action">
                <PortalBlockLink :url="entry.url || ctaLink" class="pb-spec__cta">{{ ctaText }} <span aria-hidden="true">↗</span></PortalBlockLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="note" class="pb-spec__note">{{ note }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { field, list, text } from './types'
import PortalBlockLink from './PortalBlockLink.vue'

/** 规格/项目对比表：桌面用语义表格，窄屏自动转为卡片行；悬停高亮当前行 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
const eyebrow = computed(() => text(props.blockProps, 'eyebrow'))
const intro = computed(() => text(props.blockProps, 'text'))
const note = computed(() => text(props.blockProps, 'note'))
const ctaText = computed(() => text(props.blockProps, 'ctaText'))
const ctaLink = computed(() => text(props.blockProps, 'ctaLink'))
const titleLabel = computed(() => text(props.blockProps, 'titleLabel') || '项目')
const limit = computed(() => {
  const value = props.blockProps?.limit
  return typeof value === 'number' && value > 0 ? Math.min(value, 12) : 8
})

const entries = computed(() => list(props.blockProps, 'items')
  .slice(0, limit.value)
  .map(item => ({
    title: field(item, 'title', 'name'),
    summary: field(item, 'summary', 'description'),
    tag: field(item, 'tag', 'category', 'year', 'industry'),
    url: field(item, 'link', 'url')
  }))
  .filter(entry => entry.title || entry.summary))
</script>

<style scoped lang="less">
.pb-spec {
  &__header {
    max-width: 760px;
    text-align: left;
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
    margin: 12px 0 0;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.85;
    color: var(--portal-color-muted);
    white-space: pre-line;
  }

  &__table-wrap {
    margin-top: calc(34px * var(--portal-spacing-scale));
    overflow: hidden;
    border: 1px solid var(--portal-color-border);
    border-radius: calc(var(--portal-radius-large, 16px) * 1.05);
    background: var(--portal-color-surface);
  }

  &__table {
    width: 100%;
    border-collapse: collapse;
    font-size: calc(14px * var(--portal-font-scale));

    th {
      padding: 14px 20px;
      text-align: left;
      font-size: calc(12px * var(--portal-font-scale));
      font-weight: 650;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--portal-color-muted);
      background: color-mix(in srgb, var(--portal-color-surface) 82%, var(--portal-color-bg));
      border-bottom: 1px solid var(--portal-color-border);
      white-space: nowrap;
    }

    td {
      padding: 20px;
      vertical-align: top;
      border-bottom: 1px solid var(--portal-color-border);
      color: var(--portal-color-text);
    }

    tr:last-child td {
      border-bottom: 0;
    }
  }

  &__row {
    position: relative;
    transition: background calc(0.28s * var(--portal-motion-speed)) ease;

    &:hover {
      background: color-mix(in srgb, var(--portal-color-accent) 7%, transparent);

      .pb-spec__name-text {
        color: var(--portal-color-accent);
      }
    }
  }

  &__index {
    width: 72px;
    font-family: var(--portal-font-heading);
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--portal-color-accent) !important;
  }

  &__name {
    min-width: 180px;
  }

  &__name-text {
    display: block;
    font-size: calc(16px * var(--portal-font-scale));
    font-weight: 650;
    color: var(--portal-color-heading);
    transition: color calc(0.28s * var(--portal-motion-speed)) ease;
  }

  &__tag {
    display: inline-flex;
    margin-top: 8px;
    padding: 3px 9px;
    border: 1px solid var(--portal-color-border);
    border-radius: var(--portal-radius-pill, 999px);
    font-size: calc(11px * var(--portal-font-scale));
    letter-spacing: 0.04em;
    color: var(--portal-color-muted);
  }

  &__desc {
    line-height: 1.8;
    color: var(--portal-color-muted) !important;
  }

  &__action-col {
    text-align: right !important;
  }

  &__action {
    white-space: nowrap;
    text-align: right;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: calc(13px * var(--portal-font-scale));
    font-weight: 600;
    color: var(--portal-color-accent);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  &__note {
    margin: 16px 0 0;
    font-size: calc(12px * var(--portal-font-scale));
    line-height: 1.7;
    color: var(--portal-color-muted);
  }
}

@media (max-width: 760px) {
  .pb-spec__table {
    thead {
      display: none;
    }

    tbody,
    tr,
    td {
      display: block;
      width: 100%;
    }

    tr {
      padding: 18px 18px 6px;
      border-bottom: 1px solid var(--portal-color-border);
    }

    td {
      padding: 0 0 12px;
      border: 0;

      &::before {
        content: attr(data-label);
        display: block;
        margin-bottom: 4px;
        font-size: calc(11px * var(--portal-font-scale));
        letter-spacing: 0.12em;
        color: var(--portal-color-muted);
      }
    }
  }

  .pb-spec__index {
    width: auto;
  }

  .pb-spec__action {
    text-align: left;
    padding-bottom: 16px;
  }
}
</style>
