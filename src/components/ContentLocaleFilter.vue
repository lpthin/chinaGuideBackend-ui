<template>
  <div class="content-locale-filter" data-content-locale-filter>
    <div class="content-locale-filter__row">
      <span class="content-locale-filter__label">查看语言</span>
      <a-select
        :value="locale"
        class="content-locale-filter__select"
        style="width: 130px"
        :disabled="!siteId"
        :placeholder="siteId ? '选择语言' : '先选站点'"
        @change="onLocaleChange"
      >
        <a-select-option v-for="item in localeOptions" :key="item" :value="item">
          {{ langName(item) }}（{{ langCode(item) }}）
        </a-select-option>
      </a-select>
      <span v-if="siteId && locale" class="content-locale-filter__hint">
        默认语言：{{ langName(defaultLocale || locale) }}
      </span>
      <span v-else-if="!siteId" class="content-locale-filter__hint">
        选中站点后可按语言与译文状态筛选
      </span>
    </div>
    <div v-if="siteId && locale" class="content-locale-filter__states">
      <span class="content-locale-filter__label">译文状态</span>
      <button
        v-for="option in stateOptions"
        :key="option.value"
        type="button"
        class="locale-state-pill"
        :class="[`locale-state-pill--${option.value}`, { 'locale-state-pill--active': translationState === option.value }]"
        :data-state="option.value"
        @click="emit('update:translationState', option.value)"
      >
        {{ option.label }}
        <span class="locale-state-pill__count">{{ countOf(option.value) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { langCode, langName } from '../utils/localeStamps'
import type { ArticleTranslationSummary } from '../types/article'

const props = withDefaults(defineProps<{
  siteId?: number | null
  locale?: string
  translationState?: string
  defaultLocale?: string
  enabledLocales?: string[]
  summary?: ArticleTranslationSummary | null
}>(), {
  siteId: null,
  locale: '',
  translationState: 'ok',
  defaultLocale: '',
  enabledLocales: () => [],
  summary: null,
})

const emit = defineEmits<{
  (e: 'update:locale', value: string): void
  (e: 'update:translationState', value: string): void
}>()

const stateOptions = [
  { value: 'ok', label: '可用' },
  { value: 'stale', label: '过期' },
  { value: 'missing', label: '缺译' },
  { value: 'failed', label: '失败' },
  { value: 'all', label: '全部' },
]

const localeOptions = computed(() => {
  const list = [...(props.enabledLocales || [])]
  if (props.defaultLocale && !list.includes(props.defaultLocale)) list.unshift(props.defaultLocale)
  if (props.locale && !list.includes(props.locale)) list.push(props.locale)
  return Array.from(new Set(list))
})

function countOf(value: string): number {
  const s = props.summary || {}
  if (value === 'all') return Number(s.total ?? 0)
  return Number((s as Record<string, any>)[value] ?? 0)
}

function onLocaleChange(value: string) {
  emit('update:locale', value)
}
</script>

<style scoped lang="less">
.content-locale-filter {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border: 1px solid var(--admin-border, #e5e7eb);
  border-radius: 6px;
  background: var(--admin-bg-subtle, #fafafa);
}

.content-locale-filter__row,
.content-locale-filter__states {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.content-locale-filter__label {
  color: var(--admin-text-muted, #6b7280);
  font-size: 13px;
}

.content-locale-filter__hint {
  color: var(--admin-text-muted, #6b7280);
  font-size: 12px;
}

.locale-state-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border: 1px solid var(--admin-border, #e5e7eb);
  border-radius: 999px;
  background: #fff;
  color: var(--admin-text, #1f2937);
  font-size: 12px;
  line-height: 22px;
  cursor: pointer;
}

.locale-state-pill__count {
  font-weight: 600;
}

.locale-state-pill--active {
  border-color: #2563eb;
  color: #2563eb;
  background: rgba(37, 99, 235, 0.08);
}

.locale-state-pill--missing.locale-state-pill--active,
.locale-state-pill--failed.locale-state-pill--active {
  border-color: #d46b08;
  color: #d46b08;
  background: rgba(212, 107, 8, 0.08);
}
</style>
