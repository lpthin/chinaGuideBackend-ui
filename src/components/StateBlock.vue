<script setup lang="ts">
/**
 * 三态块（Spec-F §9.2-4）：空 / 错 / 未取到，三态语义不许互换（display.ts 的 PH_NONE / PH_NOT_MEASURED），
 * 每态自带一条「下一步做什么」，消灭 v-if 整块消失后用户面对空白。
 */
import { computed } from 'vue'
import { PH_NONE, PH_NOT_MEASURED } from '../utils/display'
import { errorRawDetail } from '../utils/errorRaw'
import { errorAdviceOfText } from '../utils/errorText'
import ErrorHelpActions from './ErrorHelpActions.vue'

const props = defineProps<{
  state: 'empty' | 'error' | 'not-measured'
  title?: string
  detail?: string
  next?: string
  /** 读口连续失败后的加一句（U3）：由调用方数次数，这里只负责摆出来 */
  hint?: string
}>()

const TEXTS = {
  empty: { title: PH_NONE, next: '调整筛选条件，或新建一条记录' },
  error: { title: '读取失败', next: '稍后重试；持续失败请把页面上的原因或 traceId 提交工单' },
  'not-measured': { title: PH_NOT_MEASURED, next: '完成一次诊断/取数后这里才会出数，空着不代表是 0' },
} as const

const shownTitle = computed(() => props.title || TEXTS[props.state].title)
/**
 * 读失败按 5 类文案库分流（SPEC-UI-7 U1）：detail 是「发生了什么」，
 * next 是「可以做什么」，help 是「要不要找人」。认不出来的一律回落通用句，
 * 不把业务提示硬说成服务异常。
 */
const advice = computed(() => (props.state === 'error' ? errorAdviceOfText(props.detail) : null))
const shownNext = computed(() => {
  if (props.next) return props.next
  return advice.value?.canDo || TEXTS[props.state].next
})
const shownHelp = computed(() => (props.next ? '' : advice.value?.askHelp || ''))

/** 原文材料折叠在错误块里（拍板 Q5-A）：人话是标题，原始技术串给工单用 */
const rawDetail = computed(() => (props.state === 'error' ? errorRawDetail(props.detail) : null))
</script>

<template>
  <div
    class="admin-state-block"
    :data-state="state"
    :role="state === 'error' ? 'status' : undefined"
    :aria-live="state === 'error' ? 'polite' : undefined"
    :aria-atomic="state === 'error' ? 'true' : undefined"
  >
    <div class="admin-state-block__title">{{ shownTitle }}</div>
    <div v-if="detail" class="admin-state-block__detail">{{ detail }}</div>
    <div class="admin-state-block__next">{{ shownNext }}</div>
    <div v-if="shownHelp" class="admin-state-block__help">{{ shownHelp }}</div>
    <!-- 403 / 401 的求助动作（SPEC-UI-7 U2）：念了「找管理员」就得给出入口 -->
    <div v-if="state === 'error' && detail" class="admin-state-block__help-actions">
      <ErrorHelpActions :text="detail" />
    </div>
    <div v-if="hint" class="admin-state-block__hint">{{ hint }}</div>
    <!-- 复制单条 / 导出整包 / 找管理员都收口在 ErrorHelpActions（SPEC-UI-9 H3），
         这里只留原始技术串本身 -->
    <details v-if="rawDetail" class="admin-state-block__raw">
      <summary>错误原文（排查用，可复制给工单）</summary>
      <pre class="admin-state-block__rawtext">{{ rawDetail }}</pre>
    </details>
    <div v-if="$slots.default" class="admin-state-block__extra">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="less">
/* 状态块是内嵌占位块（不是卡片）：保持轻量，不加强投影 / 卡片底，只做令牌迁移（--ui-*，Spec v1.1）。 */
.admin-state-block {
  padding: 24px;
  text-align: center;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));

  /* 标题比正文深一档：正文 --ui-label-2，标题 --ui-label。 */
  &__title {
    font-size: var(--ui-font-body, 13px);
    font-weight: 600;
    color: var(--ui-label, #1d1d1f);
  }

  &__detail {
    margin-top: 8px;
    font-size: var(--ui-font-caption, 12.5px);
  }

  &__next {
    margin-top: 8px;
    font-size: var(--ui-font-caption, 12.5px);
  }

  &__help {
    margin-top: 4px;
    font-size: var(--ui-font-caption, 12.5px);
  }

  &__help-actions {
    margin-top: 8px;
  }

  &__hint {
    margin-top: 4px;
    font-size: var(--ui-font-caption, 12.5px);
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  }

  &__extra {
    margin-top: 16px;
  }

  &__raw {
    margin-top: 8px;
    text-align: left;
    font-size: var(--ui-font-caption, 12.5px);

    summary {
      cursor: pointer;
      color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    }

    summary:focus-visible {
      outline: 2px solid var(--ui-accent, #0071ec);
      outline-offset: 2px;
    }
  }

  &__rawtext {
    margin: 8px 0;
    padding: 8px;
    max-height: 160px;
    overflow: auto;
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));
    border-radius: var(--ui-radius-sm, 6px);
    font-size: var(--ui-font-caption, 12.5px);
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
