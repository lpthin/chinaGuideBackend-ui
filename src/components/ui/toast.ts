import { ref } from 'vue'

export interface UiToastItem {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
}

export const items = ref<UiToastItem[]>([])
let seq = 0

export function dismiss(id: number) {
  items.value = items.value.filter((item) => item.id !== id)
}

/**
 * 全站唯一轻提示。样式在 UiToastHost.vue，App.vue 里只挂一次。
 * 用法：toast('已保存'); toast('保存失败', { tone: 'error', duration: 2600 });
 */
export function toast(message: string, options: { tone?: UiToastItem['tone']; duration?: number } = {}) {
  if (!message) return -1
  const id = ++seq
  const item: UiToastItem = { id, message, tone: options.tone || 'info' }
  items.value = [...items.value, item]
  const duration = options.duration ?? 1800
  if (duration > 0) {
    setTimeout(() => dismiss(id), duration)
  }
  return id
}

export function useUiToast() {
  return { toast, items, dismiss }
}
