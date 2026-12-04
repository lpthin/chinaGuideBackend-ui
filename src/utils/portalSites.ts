import type { MySite } from '../api/portalSites'

/**
 * 租户侧站点下拉的两种口径（2026-11-19）。
 *
 * <p>一次交付会在同一租户下留下占位站 + 交付站，后端已经把候选/归档滤掉了，但占位站
 * 仍是 enabled。内容维护类下拉直接拿全量，就会让「一个客户」读出两三行同名站
 * （现场：栏目开通下拉列出七八行）。这两种口径只在纯函数里定义一次，各页面不再各自 filter。</p>
 */

/** 开着的站（enabled / legacy_active）；状态缺失时不判停用，避免旧回包被误伤 */
export function openSitesOf(rows: MySite[] | null | undefined): MySite[] {
  return (rows || []).filter(row =>
    !row.status || row.status === 'enabled' || row.status === 'legacy_active')
}

/**
 * 内容维护下拉：只留客户点头交付的那一套。
 *
 * <p>判据与后端 `PrimarySitePicker` 同一口径：有 primary 就只留它；没走过交付的租户
 * （自建站、存量租户）原样返回所有开着的站。</p>
 */
export function contentSitesOf(rows: MySite[] | null | undefined): MySite[] {
  const open = openSitesOf(rows)
  const primary = open.find(row => row.primary)
  return primary ? [primary] : open
}

/**
 * 站点语言方案的中文说法（默认语言 + 启用语言 → 中文站 / 英文站 / 中英双语）。
 *
 * <p>新建客户、站点清单、栏目开通都要在同一句话上说清「这套站是哪一种」，
 * 不再让人靠站名猜（2026-11-19 现场：新建客户页看不出要做中文还是中英双语）。</p>
 */
export function localePlanLabel(defaultLocale?: string | null, enabledLocales?: string | null): string {
  const canonical = (code: string) => {
    const value = code.trim().toLowerCase().replace('_', '-')
    if (value.startsWith('zh')) return 'zh'
    if (value.startsWith('en')) return 'en'
    return value
  }
  const codes = (enabledLocales || defaultLocale || '')
    .split(',').map(code => code.trim()).filter(Boolean)
  if (codes.length === 0) {
    return '未设语言'
  }
  const hasZh = codes.some(code => canonical(code) === 'zh')
  const hasEn = codes.some(code => canonical(code) === 'en')
  if (hasZh && hasEn) {
    return canonical(defaultLocale || 'zh-CN') === 'en' ? '中英双语（英文为主）' : '中英双语（中文为主）'
  }
  if (hasEn) return '英文站'
  if (hasZh) return '中文站'
  return codes.join(' / ')
}
