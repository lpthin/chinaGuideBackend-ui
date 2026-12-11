/**
 * PUB-02：点一次发布，等在跑的发布前审核出结论，通过就自动接着发。
 *
 * 背景：发布闸在第一次点发布时会顺带发起一轮审核（渲染项要真起浏览器，十几秒才完），
 * 那一次请求必然回 PAGE_REVIEW_RUNNING。旧界面把这句当成失败弹窗，用户只能干等一会儿
 * 再点第二次「确认发布」。这里把「等」挪进代码：按 2 秒一问读到 completed，
 * 通过且仍对得上当前草稿就自动重发，blocked / 出错 / 60 秒没结论才把原因摆到界面上。
 *
 * 为什么不在后端挂起等：浏览器请求默认 30 秒超时，而审核允许跑到 60 秒；挂起必然出现
 * 「前端报超时、后端其实已经发出去」的分叉。轮询把等待放在前端，进度和取消都可控。
 */

export const PUBLISH_REVIEW_WAIT_TIMEOUT_MS = 60_000
export const PUBLISH_REVIEW_WAIT_INTERVAL_MS = 2_000

/** 后端发布闸「审核还在跑」的业务码（PrePublishReviewService.gate 的 Gate.code） */
export const PAGE_REVIEW_RUNNING_CODE = 'PAGE_REVIEW_RUNNING'

export type PublishReviewSnapshot = {
  status?: string | null
  decision?: string | null
  /** false = 审核后页面又改过，这份结论不能代表当前草稿，不能据此自动发布 */
  matchesCurrentRevision: boolean
  failureReason?: string | null
}

export type PublishReviewWaitResult =
  | { outcome: 'pass' }
  | { outcome: 'block' }
  | { outcome: 'error'; reason: string }
  | { outcome: 'timeout' }

/** 业务错误上带的 code 是判据；没有 code 的对象（网络错误等）一律不算这一支 */
export function isReviewRunningError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return code === PAGE_REVIEW_RUNNING_CODE
}

/**
 * 读到「可以据此发布」或等够上限为止。
 *
 * @param read       读最近一轮审核（含是否对得上当前草稿）
 * @param timeoutMs  最多等多久，默认 60 秒
 * @param intervalMs 每隔多久读一次，默认 2 秒
 * @param sleep      注入点，测试里换成不动时钟的空实现
 * @param onProgress 每轮读之前回报已等秒数，界面用来显示进度
 */
export async function waitForPublishReview(options: {
  read: () => Promise<PublishReviewSnapshot>
  timeoutMs?: number
  intervalMs?: number
  sleep?: (ms: number) => Promise<void>
  onProgress?: (waitedSeconds: number) => void
}): Promise<PublishReviewWaitResult> {
  const timeoutMs = options.timeoutMs ?? PUBLISH_REVIEW_WAIT_TIMEOUT_MS
  const intervalMs = options.intervalMs ?? PUBLISH_REVIEW_WAIT_INTERVAL_MS
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const startedAt = Date.now()
  const deadline = startedAt + timeoutMs

  while (true) {
    try {
      const snapshot = await options.read()
      if (snapshot.status === 'completed') {
        // 结论对不上当前草稿时按「没过」处理：拿一份旧结论放行，比让人重审一遍危险得多
        return snapshot.matchesCurrentRevision && snapshot.decision === 'pass'
          ? { outcome: 'pass' }
          : { outcome: 'block' }
      }
      if (snapshot.status === 'error') {
        return { outcome: 'error', reason: snapshot.failureReason || '审核服务没有给出失败原因' }
      }
    } catch {
      // 读失败不当作结论：审核还在跑，下一轮再读；连续失败由总时限兜底
    }

    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      return { outcome: 'timeout' }
    }
    options.onProgress?.(Math.floor((Date.now() - startedAt) / 1000))
    await sleep(Math.min(intervalMs, remaining))
  }
}
