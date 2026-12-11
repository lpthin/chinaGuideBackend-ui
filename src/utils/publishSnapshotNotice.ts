import type { PublishResult } from '../api/portalPages'

/**
 * PUB-03：发布成功但首包快照没落成时，给界面的那句提示（没有失败回 null）。
 *
 * 为什么单独拎出来：这句话要把「页面已经发出去了」和「快照还是旧的」两件事同时说清楚。
 * 只说「发布失败」会让人以为页面没上线；只说「已发布」又会让快照坏了没人知道。
 * 快照生成失败不影响发布结果，所以用 warning 而不是 error。
 */
export function snapshotFailureNotice(result: PublishResult | null | undefined): string | null {
  if (!result || result.snapshotStatus !== 'failed') {
    return null
  }
  const failures = result.snapshotFailures ?? []
  const detail = failures.length
    ? failures.map((failure) => `${failure.locale}：${failure.reason}`).join('；')
    : '原因未返回'
  return `已发布，但 ${failures.length || 1} 档语言的首包快照重试后仍失败：${detail}。线上继续使用上一份有效快照，可到 GEO 体检页手动重建`
}
