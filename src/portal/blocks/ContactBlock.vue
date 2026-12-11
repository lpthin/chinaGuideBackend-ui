<template>
  <!-- 一项联系方式都没有、也没有说明时整块不渲染：只剩一个「联系方式」标题的空盒子，
       比不放这一块更像故障（P0 资料未齐时联系页正是这个状态）。 -->
  <section v-if="entries.length || description" class="pb-section">
    <div class="pb-container pb-contact">
      <!-- 标题贴版心左边缘，和相邻区块同一个起点；说明只按正文列收窄，卡片网格保持全宽居中。
           不要把标题+说明再包进一个窄容器：那会让本区标题相对其它区块向内缩进（2026-12 版心错位）。 -->
      <div v-if="heading" class="pb-section-header">
        <h2 class="pb-section-title">{{ heading }}</h2>
      </div>
      <p v-if="description" class="pb-contact__desc">{{ description }}</p>
      <div v-if="entries.length" class="pb-contact__grid">
        <component :is="row.href ? 'a' : 'div'"
                   v-for="row in entries"
                   :key="row.label"
                   class="pb-contact__item"
                   :href="row.href || undefined">
          <span class="pb-contact__label">{{ row.label }}</span>
          <span class="pb-contact__value">{{ row.value }}</span>
        </component>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { BlockContext } from './types'
import { text } from './types'
import { portalCopy } from '../copy'

/**
 * 联系方式。
 *
 * 值只来自站点壳（portal_company_info）；一项都没填且没写说明时整块不渲染，
 * 绝不写死 400-800-1234 / demo@example.com 这类占位号码——那是旧模板留给访客的假信息。
 */
const props = defineProps<BlockContext>()

const heading = computed(() => text(props.blockProps, 'heading'))
/**
 * 描述可能是「一段串」，也可能是模型写成的「分段数组」：
 * ["您可通过电话 ", {"$data":"contactInfo.phone"}, ...]。
 * 绑定在服务端已逐段解析成值，这里按段拼回一句话；对象段（没解析出来）丢掉，不把 JSON 印到页面上。
 */
const description = computed(() => {
  const raw = props.blockProps?.description
  if (Array.isArray(raw)) {
    return raw.filter((segment): segment is string => typeof segment === 'string').join('')
  }
  return text(props.blockProps, 'description')
})
const copy = computed(() => portalCopy(props.shell?.locale))

const entries = computed(() => {
  const company = props.shell?.company
  return [
    { label: copy.value.contactPhone, value: company?.phone ?? '', href: company?.phone ? `tel:${company.phone}` : '' },
    { label: copy.value.contactEmail, value: company?.email ?? '', href: company?.email ? `mailto:${company.email}` : '' },
    { label: copy.value.contactAddress, value: company?.address ?? '', href: '' }
  ].filter(row => row.value)
})
</script>

<style scoped lang="less">
.pb-contact {
  text-align: center;

  /* 说明限制在正文列并左对齐，与标题、相邻文字区块同一左边缘。
     容器本身不收窄：宽度只由 .pb-container 决定。 */
  &__desc {
    max-width: var(--portal-text-column);
    margin: 0 0 28px;
    text-align: left;
    font-size: calc(15px * var(--portal-font-scale));
    line-height: 1.8;
    color: var(--portal-color-muted);
    white-space: pre-wrap;
  }

  &__grid {
    display: flex;
    flex-wrap: wrap;
    gap: calc(24px * var(--portal-spacing-scale));
    justify-content: center;
  }

  &__item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 200px;
    padding: calc(22px * var(--portal-spacing-scale));
    border: 1px solid var(--portal-color-border);
    border-radius: var(--portal-radius);
    text-decoration: none;
  }

  &__label {
    font-size: calc(13px * var(--portal-font-scale));
    color: var(--portal-color-muted);
  }

  &__value {
    font-size: calc(16px * var(--portal-font-scale));
    font-weight: 600;
    color: var(--portal-color-text);
  }
}
</style>
