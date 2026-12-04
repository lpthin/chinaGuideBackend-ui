import { describe, expect, it } from 'vitest'
import { contentSitesOf, localePlanLabel, openSitesOf } from '../portalSites'
import type { MySite } from '../../api/portalSites'

/**
 * 一个客户一套站：交付会在同一租户下留下占位站 + 交付站，
 * 内容维护下拉不能把两行同名站都摆出来（2026-11-19 现场问题）。
 */
function site(overrides: Partial<MySite>): MySite {
  return {
    id: 1,
    code: 'site-1',
    name: '站',
    domain: null,
    status: 'enabled',
    primary: false,
    ...overrides
  }
}

describe('contentSitesOf：内容维护只认交付的那一套', () => {
  it('有 primary 时只留交付站，占位站收进列表之外', () => {
    const rows = [
      site({ id: 1132, name: '占位站', status: 'enabled', primary: false }),
      site({ id: 1146, name: '交付站', status: 'enabled', primary: true })
    ]
    expect(contentSitesOf(rows).map(row => row.id)).toEqual([1146])
  })

  it('没走过交付的租户原样保留所有开着的站', () => {
    const rows = [
      site({ id: 1, status: 'enabled' }),
      site({ id: 2, status: 'legacy_active' })
    ]
    expect(contentSitesOf(rows).map(row => row.id)).toEqual([1, 2])
  })

  it('停用站不进下拉；状态缺失时不当成停用（旧回包/测试桩）', () => {
    const rows = [
      site({ id: 1, status: 'disabled' }),
      site({ id: 2, status: undefined as unknown as string })
    ]
    expect(contentSitesOf(rows).map(row => row.id)).toEqual([2])
  })
})

describe('openSitesOf：页面搭建要能看「全部站点」', () => {
  it('不收敛到 primary，只筛掉停用站', () => {
    const rows = [
      site({ id: 339, status: 'enabled', primary: true }),
      site({ id: 343, status: 'enabled', primary: false }),
      site({ id: 344, status: 'disabled' })
    ]
    expect(openSitesOf(rows).map(row => row.id)).toEqual([339, 343])
  })
})

describe('localePlanLabel：新建/清单上同一句话区分语言方案', () => {
  it('中文站 / 英文站 / 中英双语（两种主语言）', () => {
    expect(localePlanLabel('zh-CN', 'zh-CN')).toBe('中文站')
    expect(localePlanLabel('en', 'en')).toBe('英文站')
    expect(localePlanLabel('zh-CN', 'zh-CN,en')).toBe('中英双语（中文为主）')
    expect(localePlanLabel('en', 'en,zh-CN')).toBe('中英双语（英文为主）')
  })

  it('语言码大小写/下划线写法不影响结论；缺配置如实说', () => {
    expect(localePlanLabel('zh_cn', 'zh_cn,EN')).toBe('中英双语（中文为主）')
    expect(localePlanLabel(null, null)).toBe('未设语言')
  })
})
