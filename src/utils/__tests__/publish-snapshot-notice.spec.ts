import { describe, expect, it } from 'vitest'
import { snapshotFailureNotice } from '../publishSnapshotNotice'
import type { PublishResult } from '../../api/portalPages'

/**
 * PUB-03：快照失败提示必须同时说清两件事——页面已经发出去了；线上首包还是旧的那份。
 * 只说「发布失败」会让人以为页面没上线；只说「已发布」又会让快照坏了没人知道。
 */
function resultOf(partial: Partial<PublishResult>): PublishResult {
  return {
    page: {} as PublishResult['page'],
    snapshotStatus: 'ok',
    snapshotFailures: [],
    ...partial
  }
}

describe('snapshotFailureNotice', () => {
  it('失败时带上语言与原因，并指出线上仍是旧快照、可去体检页重建', () => {
    const notice = snapshotFailureNotice(
      resultOf({
        snapshotStatus: 'failed',
        snapshotFailures: [
          { locale: 'zh-CN', reason: '模板渲染器忙' },
          { locale: 'en', reason: '模板渲染器忙' }
        ]
      })
    )
    expect(notice).toContain('已发布')
    expect(notice).toContain('2 档语言')
    expect(notice).toContain('zh-CN：模板渲染器忙')
    expect(notice).toContain('en：模板渲染器忙')
    expect(notice).toContain('线上继续使用上一份有效快照')
    expect(notice).toContain('手动重建')
  })

  it('响应没带明细也不能吞掉：按「原因未返回」说清楚', () => {
    const notice = snapshotFailureNotice(resultOf({ snapshotStatus: 'failed', snapshotFailures: [] }))
    expect(notice).toContain('原因未返回')
  })

  it('ok / skipped / 空响应都不打扰用户', () => {
    expect(snapshotFailureNotice(resultOf({ snapshotStatus: 'ok' }))).toBeNull()
    expect(snapshotFailureNotice(resultOf({ snapshotStatus: 'skipped' }))).toBeNull()
    expect(snapshotFailureNotice(null)).toBeNull()
    expect(snapshotFailureNotice(undefined)).toBeNull()
  })
})
