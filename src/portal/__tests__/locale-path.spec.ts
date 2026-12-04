import { beforeEach, describe, expect, it } from 'vitest'
import {
  applyPortalLocaleRedirect,
  preferredLocale,
  readLocalePreference,
  rememberLocalePreference,
  splitPortalLocale,
  withPortalLocale
} from '../localePath'

/**
 * 地址语言口径（2026-11-20）：前缀换算、默认语言旧前缀、以及「按访问者语言猜」。
 *
 * <p>猜测这一组钉的是「什么时候跳、跳到哪、什么时候不跳」：站点只有一种语言不猜；
 * 手动切换留下的 cookie 优先于浏览器语言；浏览器首选就是默认语言时不跳；
 * 区域标签按主语言回退；没有依据时不跳。</p>
 */
describe('语言前缀换算', () => {
  it('默认语言不带前缀，其余语言带规范前缀', () => {
    expect(withPortalLocale('/', 'en', 'zh-CN')).toBe('/en')
    expect(withPortalLocale('/about?a=1', 'en', 'zh-CN')).toBe('/en/about?a=1')
    expect(withPortalLocale('/en/about?a=1', 'en', 'en')).toBe('/about?a=1')
    expect(withPortalLocale('/en/about?a=1', 'zh-CN', 'en')).toBe('/zh-cn/about?a=1')
    expect(withPortalLocale('/news/x', 'ja', 'zh-CN')).toBe('/ja/news/x')
  })

  it('只认词表里的前缀，普通路径不被误判成语言段', () => {
    expect(splitPortalLocale('/news/x').locale).toBeNull()
    expect(splitPortalLocale('/en/news/x')).toEqual({ locale: 'en', bare: '/news/x' })
    expect(splitPortalLocale('/zh-cn/about?x=1').bare).toBe('/about?x=1')
  })
})

describe('按访问者语言猜', () => {
  const enabled = ['zh-CN', 'en']

  it('站点只有一种语言时不猜', () => {
    expect(preferredLocale('zh-CN', ['zh-CN'], { cookie: null, languages: ['en-US'] })).toBeNull()
    expect(preferredLocale('zh-CN', [], { cookie: null, languages: ['en-US'] })).toBeNull()
  })

  it('浏览器语言命中非默认语言时返回站点那一份原样码', () => {
    expect(preferredLocale('zh-CN', enabled, { cookie: null, languages: ['en-US', 'en'] })).toBe('en')
  })

  it('浏览器首选就是默认语言时不跳', () => {
    expect(preferredLocale('zh-CN', enabled, { cookie: null, languages: ['zh-CN', 'en'] })).toBe('zh-CN')
  })

  it('手动切换留下的 cookie 优先于浏览器语言', () => {
    expect(preferredLocale('zh-CN', enabled, { cookie: 'zh-CN', languages: ['en-US'] })).toBe('zh-CN')
    expect(preferredLocale('zh-CN', enabled, { cookie: 'en', languages: ['zh-CN'] })).toBe('en')
  })

  it('区域标签按主语言回退，未知语言与星号不猜', () => {
    expect(preferredLocale('zh-CN', ['zh-CN', 'de'], { cookie: null, languages: ['de-AT'] })).toBe('de')
    expect(preferredLocale('zh-CN', enabled, { cookie: null, languages: ['fr-FR'] })).toBeNull()
    expect(preferredLocale('zh-CN', enabled, { cookie: null, languages: [] })).toBeNull()
  })

  it('cookie 写了本站没启用的语言时，继续看浏览器语言', () => {
    expect(preferredLocale('zh-CN', enabled, { cookie: 'fr', languages: ['en-US'] })).toBe('en')
  })

  it('没有 router 时客户端规范化安静跳过（单测/无路由环境）', () => {
    expect(applyPortalLocaleRedirect({ defaultLocale: 'zh-CN', enabledLocales: [{ code: 'zh-CN' }, { code: 'en' }] }))
      .toBe(false)
  })
})

describe('语言偏好 cookie', () => {
  beforeEach(() => {
    document.cookie = 'portal_locale=; path=/; max-age=0'
  })

  it('手动切换会写下偏好，读回来是原样语言码', () => {
    rememberLocalePreference('en')
    expect(readLocalePreference()).toBe('en')
  })

  it('选了默认语言也会记下来（表示「别再替我猜了」）', () => {
    rememberLocalePreference('zh-CN')
    expect(readLocalePreference()).toBe('zh-CN')
  })

  it('空值不写', () => {
    rememberLocalePreference('')
    expect(readLocalePreference()).toBeNull()
  })
})
