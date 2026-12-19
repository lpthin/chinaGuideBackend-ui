import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { DEFAULT_ADMIN_SKIN, useAdminSkinStore } from '../adminSkin'

describe('adminSkin store', () => {
  beforeEach(() => {
    localStorage.removeItem('cg-admin-skin')
    document.documentElement.removeAttribute('data-admin-skin')
    setActivePinia(createPinia())
  })

  it('首次进入默认霜白，init 时把皮肤落到 html 上', () => {
    const store = useAdminSkinStore()
    expect(store.skin).toBe(DEFAULT_ADMIN_SKIN)
    store.init()
    expect(document.documentElement.dataset.adminSkin).toBe('frost')
  })

  it('切换后写 localStorage 与 dataset，重新进店仍记得', () => {
    const store = useAdminSkinStore()
    store.setSkin('xuan')
    expect(localStorage.getItem('cg-admin-skin')).toBe('xuan')
    expect(document.documentElement.dataset.adminSkin).toBe('xuan')

    setActivePinia(createPinia())
    expect(useAdminSkinStore().skin).toBe('xuan')
  })

  it('三套品牌肤（Stripe / Linear / Notion）可切换并持久化', () => {
    for (const skin of ['stripe', 'linear', 'notion'] as const) {
      const store = useAdminSkinStore()
      store.setSkin(skin)
      expect(store.skin).toBe(skin)
      expect(localStorage.getItem('cg-admin-skin')).toBe(skin)
      expect(document.documentElement.dataset.adminSkin).toBe(skin)
    }
    setActivePinia(createPinia())
    expect(useAdminSkinStore().skin).toBe('notion')
  })

  it('存量非法值回落到默认霜白', () => {
    localStorage.setItem('cg-admin-skin', 'purple')
    const store = useAdminSkinStore()
    expect(store.skin).toBe(DEFAULT_ADMIN_SKIN)
  })
})
