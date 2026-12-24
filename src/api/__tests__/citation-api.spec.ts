import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 租户侧「引用与来源」只读接口的契约：
 * 1. 请求形状——租户侧 /portal/citations 全是 GET（问题七给的是「看」，不是「改」）；
 * 2. I-1 单源——状态、对象类型、命中强度的中文说法只能来自 /labels，
 *    扫这两个文件时任何一份第二来源都算红灯（抄一次，下一次后端改词表界面就不跟着变）。
 */

const httpMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))

vi.mock('../http', () => ({ default: httpMock }))

import { citationApi } from '../citation'

beforeEach(() => {
  httpMock.get.mockReset()
  httpMock.post.mockReset()
  httpMock.get.mockResolvedValue([])
  httpMock.post.mockResolvedValue({})
})

describe('租户侧：只读，回答「我被引用了几次、人从哪来」', () => {
  it('四个读口都在 /portal/citations 下，用的是 http.get', async () => {
    const params = { siteId: 7, from: '2026-09-01', to: '2026-09-25' }
    await citationApi.summary(params)
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/summary', { params })
    await citationApi.labels()
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/labels')
    await citationApi.trafficSources(params)
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/traffic-sources', { params })
    await citationApi.targets({ ...params, targetType: 'article' })
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/targets', {
      params: { ...params, targetType: 'article' }
    })
    // 问题七交付的是可见性，不是控制权：这一族一个写口都不许有
    expect(httpMock.post.mock.calls).toHaveLength(0)
  })

  it('证据按（对象类型 + 对象 id）定位，缺 targetId 也发得出去（整站行就是 null）', async () => {
    await citationApi.evidence({ siteId: 7, targetType: 'site', targetId: null })
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/evidence', {
      params: { siteId: 7, targetType: 'site', targetId: null }
    })
  })

  it('工作台便捷口也走租户只读侧，不传 siteId 时是空参数对象', async () => {
    await citationApi.summaryLatest()
    expect(httpMock.get).toHaveBeenLastCalledWith('/portal/citations/summary/latest', { params: {} })
  })
})

/**
 * 扫这两个文件（问题一 / 问题七 新写的）：源码当文本读回来逐条对单源纪律。
 * 按 basename 过滤，glob 的键在 VTU 下可能是绝对路径，写死键名会静默空转。
 */
const scanned = import.meta.glob(
  [
    '../citation.ts',
    '../../views/analytics/PortalCitationView.vue'
  ],
  { eager: true, query: '?raw', import: 'default' }
) as Record<string, string>

function readSources(include: string, expected: number): string {
  const hits = Object.entries(scanned).filter(([path]) => path.includes(include))
  if (hits.length !== expected) {
    throw new Error(`源码扫描没命中「${include}」：找到 ${hits.length} 个，应有 ${expected} 个`)
  }
  return hits.map(([, text]) => text).join('\n')
}

const scannedNames = Object.keys(scanned)
  .map((path) => path.split(/[\\/]/).pop() as string)
  .sort()

describe('I-1：前端不抄第二份词表', () => {
  it('扫到的就是这两个新文件（文件名写错时这里先红）', () => {
    expect(scannedNames).toEqual([
      'PortalCitationView.vue',
      'citation.ts'
    ].sort())
  })

  it('后端词表的中文说法在这两个文件里一份都没有（说法只来自 /labels）', () => {
    const raw =
      readSources('citation.ts', 1) +
      readSources('PortalCitationView.vue', 1)
    for (const label of ['排队中', '探测中', '需人工处理', '完整链接', '站内路径', '品牌名']) {
      expect(raw, `「${label}」来自后端词表，不该在这里出现第二份`).not.toContain(label)
    }
  })

  it('状态英文 key 也没有被就地映射成中文常量（映射表在 CitationStatuses）', () => {
    const raw =
      readSources('citation.ts', 1) +
      readSources('PortalCitationView.vue', 1)
    expect(
      new RegExp("(pending|running|needs_human|done|failed)\\s*:\\s*['\"][^'\"]*[\u4e00-\u9fa5]").test(
        raw
      )
    ).toBe(false)
  })

  it('请求路径没有多余的 /api 前缀（axios baseURL 已经带 /api）', () => {
    // 注释里写全 `/api/...` 是在说明后端真实端点，那是文档不是请求；扫之前先把注释剥掉
    const code = readSources('citation.ts', 1)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect([...code.matchAll(/['"`]\/api\/[^'"`]*['"`]/g)].map((match) => match[0])).toEqual([])
  })
})
