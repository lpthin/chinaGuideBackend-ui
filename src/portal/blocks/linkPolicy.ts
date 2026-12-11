/**
 * 区块链接的取值规则（纯函数，便于单测）。
 *
 * 链接一律来自后端或站点配置：站内路径交给 router；带 {@code site=} 的站内路径换的是整套站，
 * 必须整页导航（见 {@link isSiteSwitchPath}）；站外只放行 http(s)，
 * javascript: / data: 这类协议在这里就被判为「无链接」，组件不会渲染成可点元素。
 */

export function isInternalPath(url: string | null | undefined): url is string {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')
}

export function safeExternal(url: string | null | undefined): string {
  if (typeof url !== 'string') return ''
  const value = url.trim()
  return /^https?:\/\//i.test(value) ? value : ''
}

/**
 * 站内路径里带 {@code site=} 的那一种：它换的是<em>整套站</em>，不是当前站的某一页。
 *
 * <p>门户的站点身份只在启动时解析一次（{@code PortalDynamicPage} 只 watch slug 与令牌，
 * 壳只在 mount 取一次），所以把这种地址交给 router 只会改地址栏，页面还停在原站。
 * 它必须和 `/showcase` 卡片一样整页打开，由浏览器带着 {@code ?site=} 重新启动整个门户。</p>
 */
export function isSiteSwitchPath(url: string | null | undefined): boolean {
  if (!isInternalPath(url)) return false
  const value = url.trim()
  const query = value.split('#')[0].split('?')[1] ?? ''
  const site = new URLSearchParams(query).get('site')
  return Boolean(site && site.trim())
}

export interface ResolvedLink {
  kind: 'route' | 'external' | 'page' | 'none'
  /** kind=route 时是 { path, query, hash }；external 时是完整 URL；page 时是同源整页地址（相对路径） */
  target: string | { path: string; query?: Record<string, string>; hash?: string } | null
}

/** '/news?category=公司动态' 里的中文查询参数在浏览器里已经是解码态，直接拆即可 */
export function resolveLink(url: string | null | undefined): ResolvedLink {
  if (typeof url !== 'string' || !url.trim()) {
    return { kind: 'none', target: null }
  }
  const value = url.trim()
  if (isSiteSwitchPath(value)) {
    // 换整套站不能交给 SPA 路由：保留原始相对地址，由组件渲染成普通 <a> 整页打开
    return { kind: 'page', target: value }
  }
  if (isInternalPath(value)) {
    // hash 要留给 router：/services#s-geo 这类深链靠它把页面滚到对应段落，
    // 当成 path 的一部分会被路由判成不存在的地址（Spec §4.3 的「场景 → 能力」就靠这条）
    const [pathAndQuery, fragment] = value.split('#')
    const [path, query] = pathAndQuery.split('?')
    const target: { path: string; query?: Record<string, string>; hash?: string } = { path }
    if (query) {
      target.query = Object.fromEntries(new URLSearchParams(query).entries())
    }
    if (fragment) {
      target.hash = `#${fragment}`
    }
    return { kind: 'route', target }
  }
  const external = safeExternal(value)
  return external ? { kind: 'external', target: external } : { kind: 'none', target: null }
}
