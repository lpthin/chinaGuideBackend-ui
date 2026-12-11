import { describe, expect, it, vi } from 'vitest'

/**
 * W-05 发布前体检的端点契约。
 *
 * 钉的是「界面只读这一处、修复只发这两个动作」：路径逐字取自
 * `PublishReadinessController`（`@RequestMapping("/api/portal/publish-readiness")` + `GET` + `POST /fix`），
 * http 的 baseURL 是 `/api`，所以这里断言去掉 `/api` 之后那一段。
 */

const calls: Array<{ method: string; args: unknown[] }> = []

vi.mock('../../../api/http', () => ({
  default: {
    get: (...args: unknown[]) => {
      calls.push({ method: 'get', args })
      return Promise.resolve({ sites: [], summary: { total: 0, ready: 0, blocked: 0 } })
    },
    post: (...args: unknown[]) => {
      calls.push({ method: 'post', args })
      return Promise.resolve({ siteId: 1146, ready: false, blockers: [] })
    }
  }
}))

import { publishReadinessApi } from '../../../api/publishReadiness'

describe('publishReadinessApi', () => {
  it('scan reads the single preflight endpoint, with optional siteId', async () => {
    calls.length = 0
    await publishReadinessApi.scan()
    expect(calls[0].args[0]).toBe('/portal/publish-readiness')
    await publishReadinessApi.scan(1146)
    expect(calls[1].args[0]).toBe('/portal/publish-readiness')
    expect(calls[1].args[1]).toEqual({ params: { siteId: 1146 } })
  })

  it('fix only posts the two whitelisted actions with siteId', async () => {
    calls.length = 0
    await publishReadinessApi.fix(1146, 'enable_site')
    expect(calls[0].args[0]).toBe('/portal/publish-readiness/fix')
    expect(calls[0].args[1]).toEqual({ siteId: 1146, action: 'enable_site' })
    await publishReadinessApi.fix(1146, 'ensure_pages')
    expect(calls[1].args[1]).toEqual({ siteId: 1146, action: 'ensure_pages' })
  })
})

