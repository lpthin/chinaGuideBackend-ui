// 后台皮肤（2026-11-26）：霜白 / 宣纸 / 青石 / 墨蓝四套；
// 2026-12-19 补三套品牌设计语言：Stripe（靛紫渐变）/ Linear（深色工程）/ Notion（暖白粉彩）。
// 这里只记「选了哪一套」，不存任何色值——颜色整族在 styles/admin-tokens.less 里按
// html[data-admin-skin] 覆盖；存色值等于给令牌层再造一份出处。
import { ref } from 'vue'
import { defineStore } from 'pinia'

export type AdminSkin = 'frost' | 'xuan' | 'stone' | 'ink' | 'stripe' | 'linear' | 'notion'

export const ADMIN_SKINS: AdminSkin[] = ['frost', 'xuan', 'stone', 'ink', 'stripe', 'linear', 'notion']
/** 默认切浅色：深色墨蓝保留为可选项，不再是首屏默认 */
export const DEFAULT_ADMIN_SKIN: AdminSkin = 'frost'

const STORAGE_KEY = 'cg-admin-skin'

function isAdminSkin(value: string | null): value is AdminSkin {
  return value !== null && (ADMIN_SKINS as string[]).includes(value)
}

function readStoredSkin(): AdminSkin {
  const stored = localStorage.getItem(STORAGE_KEY)
  return isAdminSkin(stored) ? stored : DEFAULT_ADMIN_SKIN
}

function applySkin(skin: AdminSkin) {
  document.documentElement.dataset.adminSkin = skin
}

export const useAdminSkinStore = defineStore('adminSkin', () => {
  const skin = ref<AdminSkin>(readStoredSkin())

  function setSkin(next: AdminSkin) {
    if (!isAdminSkin(next)) return
    skin.value = next
    localStorage.setItem(STORAGE_KEY, next)
    applySkin(next)
  }

  /** mount 之前落一次 dataset：首屏直接是记住的那套肤，不会先闪一下墨蓝 */
  function init() {
    applySkin(skin.value)
  }

  return { skin, setSkin, init }
})
