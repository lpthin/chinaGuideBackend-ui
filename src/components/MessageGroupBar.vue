<template>
  <div class="message-group-bar" role="group" aria-label="消息分组">
    <div class="message-group-bar__item">
      <button
        type="button"
        class="message-group-pill"
        :class="{ 'message-group-pill--active': activeKey === '' }"
        :aria-pressed="activeKey === ''"
        @click="emit('select', '')"
      >
        <span class="message-group-pill__label">{{ allLabel }}</span>
        <span class="message-group-pill__total">{{ allTotal }}</span>
        <span v-if="allUnread > 0" class="message-group-pill__unread">{{ badgeText(allUnread) }}</span>
      </button>
      <button
        v-if="allUnread > 0"
        type="button"
        class="message-group-read"
        :disabled="disabled || loadingKey === ALL_KEY"
        @click="emit('read', '')"
      >
        {{ loadingKey === ALL_KEY ? '处理中' : allReadLabel }}
      </button>
    </div>

    <div v-for="group in groups" :key="group.key" class="message-group-bar__item">
      <button
        type="button"
        class="message-group-pill"
        :class="{ 'message-group-pill--active': activeKey === group.key }"
        :aria-pressed="activeKey === group.key"
        @click="emit('select', group.key)"
      >
        <span class="message-group-pill__label">{{ group.label }}</span>
        <span class="message-group-pill__total">{{ group.total }}</span>
        <span v-if="group.unread > 0" class="message-group-pill__unread">{{ badgeText(group.unread) }}</span>
      </button>
      <button
        v-if="group.unread > 0"
        type="button"
        class="message-group-read"
        :disabled="disabled || loadingKey === group.key"
        @click="emit('read', group.key)"
      >
        {{ loadingKey === group.key ? '处理中' : groupReadLabel }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 消息分组条 + 分组已读：站内信与待办通知共用一份交互。
 * 每组显示总数/未读数，点为筛到这一组，「整组已读」把这一组的未读一次性标掉；
 * 没未读的组不摆已读按钮，省得点一个什么都不会变的动作。
 */
export interface MessageGroupItem {
  key: string
  label: string
  total: number
  unread: number
}

const ALL_KEY = '*'

const props = withDefaults(defineProps<{
  groups: MessageGroupItem[]
  activeKey: string
  allTotal?: number
  allUnread?: number
  allLabel?: string
  allReadLabel?: string
  groupReadLabel?: string
  loadingKey?: string | null
  disabled?: boolean
}>(), {
  allTotal: 0,
  allUnread: 0,
  allLabel: '全部',
  allReadLabel: '全部已读',
  groupReadLabel: '整组已读',
  loadingKey: null,
  disabled: false
})

const emit = defineEmits<{
  (e: 'select', key: string): void
  (e: 'read', key: string): void
}>()

defineExpose({ ALL_KEY })

function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count)
}
</script>

<style scoped lang="less">
.message-group-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 16px;
  margin-bottom: 16px;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 8px;
  background: var(--ui-surface, #ffffff);
}

.message-group-bar__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.message-group-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: 15px;
  background: var(--ui-surface-subtle, #f7f8fb);
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    color: var(--ui-accent-text, #0062ce);
    border-color: var(--ui-accent, #0071ec);
  }
}

.message-group-pill--active {
  color: var(--ui-accent-text, #0062ce);
  border-color: var(--ui-accent, #0071ec);
  background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  font-weight: 600;
}

.message-group-pill__total {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: 12px;
}

.message-group-pill--active .message-group-pill__total {
  color: var(--ui-accent-text, #0062ce);
}

.message-group-pill__unread {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--ui-danger-text, #d70015);
  color: #fff;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}

.message-group-read {
  height: 24px;
  padding: 0 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ui-accent-text, #0062ce);
  font-size: 12px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  }

  &:disabled {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    cursor: not-allowed;
  }
}
</style>
