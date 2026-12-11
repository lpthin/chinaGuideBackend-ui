import { config } from '@vue/test-utils'
import { vi } from 'vitest'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { createHead } from '@unhead/vue/client'

/**
 * Node 26 在 globalThis 上预留了一个未启用的 localStorage（没带 --localstorage-file 时读到 undefined），
 * happy-dom 的同名实现因此盖不上去，auth/http/导航折叠这些模块一取就炸。这里补一档内存实现，
 * 只为测试环境兜底，不改变浏览器里的行为。
 */
if (!(globalThis as any).localStorage) {
  const fallbackStore = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (fallbackStore.has(key) ? fallbackStore.get(key)! : null),
      setItem: (key: string, value: string) => { fallbackStore.set(key, String(value)) },
      removeItem: (key: string) => { fallbackStore.delete(key) },
      clear: () => { fallbackStore.clear() },
      key: (index: number) => Array.from(fallbackStore.keys())[index] ?? null,
      get length() { return fallbackStore.size },
    },
  })
}

setActivePinia(createPinia())

const router = createRouter({
  history: createMemoryHistory(),
  routes: [],
})

// 门户组件里用了 useHead（页面标题/meta），不装插件的话每个用例都会喷 injection 警告
config.global.plugins = [router, createHead()]
config.global.stubs = {
  'router-link': true,
  'router-view': true,
  'a-space': true,
  'a-card': true,
  'a-button': true,
  'a-checkbox': true,
  'a-checkbox-group': true,
  'a-tag': true,
  'a-progress': true,
  'a-select': true,
  'a-select-option': true,
  'a-input-search': true,
  'a-popconfirm': true,
  'a-table': true,
  'a-alert': true,
  'a-textarea': true,
  'a-modal': true,
  'a-slider': true,
  'a-form-item': true,
  'a-form': true,
  'a-spin': true,
  'a-row': true,
  'a-col': true,
  'a-switch': true,
  'a-tabs': true,
  'a-tab-pane': true,
  'a-collapse': true,
  'a-collapse-panel': true,
  'a-statistic': true,
  'a-tooltip': true,
  'a-empty': true,
  'a-divider': true,
}

// Mock ResizeObserver
;(globalThis as any).ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}))

// Mock IntersectionObserver
;(globalThis as any).IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}))
