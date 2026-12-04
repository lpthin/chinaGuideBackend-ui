import { getCurrentInstance } from 'vue'
import type { Router } from 'vue-router'

/**
 * 门户语言前缀的唯一前端口径（2026-11-20）。
 *
 * <p>后端规则：默认语言不带前缀，其余语言 `/{canonical}`（`zh-CN → zh-cn`、`en → en`）。
 * 以前这里只认 `/en`，所以把默认语言从中文切成英文之后，中文的新地址 `/zh-cn/**` 根本没有路由；
 * 页面里也只按 `/en` 拼前缀。全部收到这一份里，切换默认语言后 URL 才继续成立。</p>
 */
export const PORTAL_LOCALE_PREFIXES = ['zh-cn', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'ru', 'th', 'vi']

/** 路由里的语言段正则：`/:lang(zh-cn|en|ja|…)` */
export const PORTAL_LOCALE_ROUTE_PARAM = `(${PORTAL_LOCALE_PREFIXES.join('|')})`

/**
 * 访客手动切换语言后留下的偏好 cookie（与后端 `PortalLocales.PREFERENCE_COOKIE` 同一个名字）。
 * 无前缀地址按访问者语言猜测时，它优先于浏览器语言：自己选过的语言不该被浏览器盖掉。
 */
export const PORTAL_LOCALE_COOKIE = 'portal_locale'

/** 语言码 → URL 前缀（与后端 PortalLocales.canonical 同一口径） */
export function canonicalLocalePrefix(code?: string | null): string {
  const value = (code || '').trim().toLowerCase().replace('_', '-')
  if (!value) return ''
  if (value.startsWith('zh')) return 'zh-cn'
  if (value.startsWith('en')) return 'en'
  return value
}

function splitSuffix(fullPath: string): { path: string; suffix: string } {
  const index = fullPath.search(/[?#]/)
  return index < 0
    ? { path: fullPath, suffix: '' }
    : { path: fullPath.slice(0, index), suffix: fullPath.slice(index) }
}

/**
 * 把完整地址拆成「语言前缀 + 去掉前缀的地址（含 query/hash）」。
 * 前缀必须是站点语言词表里的那几种，否则 `/news` 这种正常路径会被误当成语言段。
 */
export function splitPortalLocale(fullPath: string): { locale: string | null; bare: string } {
  const raw = fullPath || '/'
  const { path, suffix } = splitSuffix(raw)
  const match = /^\/([a-z]{2}(?:-[a-z]{2})?)(?=\/|$)/i.exec(path)
  const prefix = match ? match[1].toLowerCase() : ''
  if (!prefix || !PORTAL_LOCALE_PREFIXES.includes(prefix)) {
    return { locale: null, bare: raw }
  }
  const restPath = path.slice(match![0].length) || '/'
  return { locale: prefix, bare: restPath + suffix }
}

/** 同一内容换一种语言：默认语言去前缀，其余语言加 `/{canonical}`；query/hash 原样保留 */
export function withPortalLocale(fullPath: string, targetCode?: string | null, defaultCode?: string | null): string {
  const { bare } = splitPortalLocale(fullPath)
  const target = canonicalLocalePrefix(targetCode)
  if (!target || target === canonicalLocalePrefix(defaultCode)) {
    return bare
  }
  const { path, suffix } = splitSuffix(bare)
  const base = path === '/' ? '' : path
  return '/' + target + base + suffix
}

/** 从当前组件实例拿全局 router：单测里常常没装 router，拿不到就安静跳过 */
function currentRouter(): Router | undefined {
  const globals = getCurrentInstance()?.appContext.app.config.globalProperties as { $router?: Router } | undefined
  return globals?.$router
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) {
    return null
  }
  for (const part of document.cookie.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const key = part.slice(0, index).trim()
    if (key === name) {
      const value = part.slice(index + 1).trim()
      // 被删掉的 cookie 在部分环境里还会以空值出现：空值等于「没有偏好」
      return value ? decodeURIComponent(value) : null
    }
  }
  return null
}

/** 记住访客手动选择的语言（语言切换器调用；默认语言也会记，表示「别再替我猜了」） */
export function rememberLocalePreference(code?: string | null): void {
  const value = (code || '').trim()
  if (!value || typeof document === 'undefined') {
    return
  }
  document.cookie = `${PORTAL_LOCALE_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`
}

/** 读访客手动选择留下的偏好；没有就返回 null */
export function readLocalePreference(): string | null {
  return readCookie(PORTAL_LOCALE_COOKIE)
}

/**
 * 按访问者语言猜「这次该看哪一种」：cookie（手动切换过的选择）优先，其次浏览器语言列表。
 *
 * <p>只返回站点启用语言里的原样码。猜中默认语言时返回默认语言（调用方据此不跳）；
 * 站点只有一种语言、或没有任何依据（无浏览器语言、只写了本站没启用的语言）时返回 null。</p>
 *
 * <p>不允许按 UA 嗅探：没有浏览器语言的爬虫自然就不会被跳走，默认语言的无前缀地址仍可被收录。</p>
 */
export function preferredLocale(
  defaultCode?: string | null,
  enabledCodes: Array<string | null | undefined> = [],
  source?: { cookie?: string | null; languages?: readonly string[] | null }
): string | null {
  const enabled = enabledCodes.filter((code): code is string => !!code && code.trim().length > 0)
  if (enabled.length < 2) {
    return null
  }
  const match = (tag?: string | null): string | null => {
    const canonical = canonicalLocalePrefix(tag)
    if (!canonical) return null
    const exact = enabled.find(code => canonicalLocalePrefix(code) === canonical)
    if (exact) return exact
    const primary = canonical.split('-')[0]
    return enabled.find(code => canonicalLocalePrefix(code).split('-')[0] === primary) ?? null
  }
  const cookie = source ? source.cookie : readLocalePreference()
  const byCookie = match(cookie)
  if (byCookie) {
    return byCookie
  }
  const languages = source
    ? source.languages
    : typeof navigator !== 'undefined'
      ? (navigator.languages || (navigator.language ? [navigator.language] : []))
      : []
  for (const tag of languages || []) {
    const hit = match(tag)
    if (hit) {
      return hit
    }
  }
  return null
}

/**
 * 默认语言的带前缀地址是旧写法（切换默认语言后会出现 `/en/...` 或 `/zh-cn/...`）：
 * 客户端在这一步把它换成无前缀的规范地址，避免同一页出现两条 URL。
 * @returns 是否发生了跳转
 */
export function redirectOffDefaultLocalePrefix(defaultLocale?: string | null): boolean {
  const router = currentRouter()
  const current = router?.currentRoute.value
  if (!router || !current) {
    return false
  }
  const { locale, bare } = splitPortalLocale(current.fullPath)
  const defaultPrefix = canonicalLocalePrefix(defaultLocale)
  if (!locale || !defaultPrefix || locale !== defaultPrefix) {
    return false
  }
  void router.replace(bare)
  return true
}

/** 客户端规范化要读的壳字段（后端 `/site` 给的那两份） */
export interface PortalLocaleShell {
  defaultLocale?: string | null
  enabledLocales?: Array<{ code: string }> | null
}

/**
 * 门户地址的语言规范化与猜测（2026-11-20）：
 *
 * <ol>
 *   <li>默认语言却带前缀（切换默认语言后的旧地址）→ 换成无前缀规范地址；</li>
 *   <li>无前缀地址且站点启用了多种语言 → 按访问者语言（cookie 优先、其次浏览器）302 式地
 *       换成对应前缀；猜中默认语言或猜不到就不动。</li>
 * </ol>
 *
 * <p>后端托管层（`PortalShellRoutes`）做的是同一套规则（真实 302）。这一份是纯 SPA 托管时
 * （没有 HTML 壳）的客户端等价实现：没有 302 状态码，效果是路由换一次地址。</p>
 * @returns 是否发生了跳转
 */
export function applyPortalLocaleRedirect(shell?: PortalLocaleShell | null): boolean {
  if (redirectOffDefaultLocalePrefix(shell?.defaultLocale)) {
    return true
  }
  const router = currentRouter()
  const current = router?.currentRoute.value
  if (!router || !current) {
    return false
  }
  const { locale, bare } = splitPortalLocale(current.fullPath)
  // 已经带语言前缀：这是访客明确打开的地址，不再猜
  if (locale) {
    return false
  }
  const enabled = (shell?.enabledLocales ?? []).map(option => option?.code)
  const preferred = preferredLocale(shell?.defaultLocale, enabled)
  if (!preferred) {
    return false
  }
  const target = withPortalLocale(bare, preferred, shell?.defaultLocale)
  if (target === current.fullPath) {
    return false
  }
  void router.replace(target)
  return true
}
