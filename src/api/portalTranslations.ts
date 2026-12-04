import http from './http'

/**
 * 门户内容翻译（中英双语改造）。
 *
 * <p>文章有自己的版本模型，走 `/articles/{id}/translate`；其余内容（页面/企业信息/案例/招聘/横幅/展示内容）
 * 走统一的 `/portal/translations/{type}/{id}/translate`。类型与后端 PortalTranslationController 同一份词表。</p>
 */

export type PortalTranslationType = 'page' | 'company' | 'case' | 'job' | 'banner' | 'showcase'

export interface PortalPageTranslation {
  id: number
  pageId: number
  locale: string
  title: string | null
  navTitle: string | null
  layoutJson: string | null
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string | null
  translationStatus: string
  translatedAt: string | null
}

export const portalTranslationApi = {
  list: (type: PortalTranslationType, id: number) =>
    http.get<unknown[]>(`/portal/translations/${type}/${id}`),

  translate: (type: PortalTranslationType, id: number, locale?: string) =>
    http.post<{ type: string; id: number; targetLocales: string[]; translations: unknown[] }>(
      `/portal/translations/${type}/${id}/translate`,
      locale ? { locale } : {}
    )
}

export const portalPageTranslationApi = {
  list: (pageId: number) => http.get<PortalPageTranslation[]>(`/portal/pages/${pageId}/translations`),

  save: (pageId: number, locale: string, body: Partial<PortalPageTranslation>) =>
    http.put<PortalPageTranslation>(`/portal/pages/${pageId}/translations/${encodeURIComponent(locale)}`, body),

  translate: (pageId: number, locale?: string) =>
    http.post<{ pageId: number; translations: PortalPageTranslation[] }>(
      `/portal/pages/${pageId}/translate`,
      locale ? { locale } : {}
    )
}

/** 全站补译结果：一次最多翻 limit 个，remaining 表示还要再点几次 */
export interface TranslateMissingResult {
  siteId: number
  targetLocales: string[]
  pages: number
  translated: number
  failed: number
  skipped: number
  remaining: number
  errors: Array<{ pageId: number; slug: string; locale: string; message: string }>
}

export const portalSiteTranslationApi = {
  /** 把已发布页面里缺第二种语言的逐页翻一遍（站点清单那颗「翻译缺失页」） */
  translateMissingPages: (siteId: number, limit = 25) =>
    http.post<TranslateMissingResult>(`/portal/translations/site/${siteId}/translate-missing`, { limit })
}
