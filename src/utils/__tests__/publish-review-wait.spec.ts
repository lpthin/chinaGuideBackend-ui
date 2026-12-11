import { describe, it, expect } from 'vitest'
import {
  isReviewRunningError,
  waitForPublishReview,
  type PublishReviewSnapshot
} from '../publishReviewWait'

/**
 * PUB-02：一次点击发布 → 撞上审核 RUNNING → 前端等结论 → 通过就自动续发。
 *
 * 这份钉的是「等」这段的判据：什么算通过（completed + decision=pass + 对得上当前草稿）、
 * 什么算没过、审核出错和超时怎么收口。界面文案在 page-builder-publish-wait.spec.ts 里钉。
 */

const running: PublishReviewSnapshot = { status: 'running', decision: null, matchesCurrentRevision: true }

function readerOf(...snapshots: PublishReviewSnapshot[]) {
  let index = 0
  return async () => snapshots[Math.min(index++, snapshots.length - 1)]
}

const noSleep = async () => {}

describe('waitForPublishReview', () => {
  it('审核还在跑就一轮轮读，completed+pass+对得上当前草稿即通过', async () => {
    let calls = 0
    const sleeps: number[] = []
    const result = await waitForPublishReview({
      read: async () => {
        calls += 1
        if (calls < 3) return running
        return { status: 'completed', decision: 'pass', matchesCurrentRevision: true }
      },
      sleep: async (ms) => {
        sleeps.push(ms)
      }
    })
    expect(result).toEqual({ outcome: 'pass' })
    expect(calls).toBe(3)
    // 每轮之间按 2 秒的间隔读，不空转
    expect(sleeps).toEqual([2000, 2000])
  })

  it('审核结论是 block：不自动发布', async () => {
    const result = await waitForPublishReview({
      read: readerOf({ status: 'completed', decision: 'block', matchesCurrentRevision: true }),
      sleep: noSleep
    })
    expect(result).toEqual({ outcome: 'block' })
  })

  it('结论 pass 但页面之后又改过（对不上当前草稿）也按没过处理', async () => {
    const result = await waitForPublishReview({
      read: readerOf({ status: 'completed', decision: 'pass', matchesCurrentRevision: false }),
      sleep: noSleep
    })
    expect(result).toEqual({ outcome: 'block' })
  })

  it('审核出错：把 failureReason 原样交回，不编一句「未知错误」', async () => {
    const result = await waitForPublishReview({
      read: readerOf({
        status: 'error',
        decision: null,
        matchesCurrentRevision: true,
        failureReason: '渲染审核服务连接超时'
      }),
      sleep: noSleep
    })
    expect(result).toEqual({ outcome: 'error', reason: '渲染审核服务连接超时' })
  })

  it('读接口偶发失败不当结论，下一轮读到了再判', async () => {
    let calls = 0
    const result = await waitForPublishReview({
      read: async () => {
        calls += 1
        if (calls === 1) throw new Error('网络抖动')
        return { status: 'completed', decision: 'pass', matchesCurrentRevision: true }
      },
      sleep: noSleep
    })
    expect(result).toEqual({ outcome: 'pass' })
    expect(calls).toBe(2)
  })

  it('超过时限仍无结论：回 timeout，并把已等秒数回报给界面', async () => {
    const progress: number[] = []
    const result = await waitForPublishReview({
      read: readerOf(running),
      timeoutMs: 1,
      intervalMs: 1,
      sleep: noSleep,
      onProgress: (seconds) => progress.push(seconds)
    })
    expect(result).toEqual({ outcome: 'timeout' })
    expect(progress.length).toBeGreaterThan(0)
  })
})

describe('isReviewRunningError', () => {
  it('只认后端 PAGE_REVIEW_RUNNING 这一码', () => {
    expect(isReviewRunningError(Object.assign(new Error('审核进行中'), { code: 'PAGE_REVIEW_RUNNING' }))).toBe(true)
    expect(isReviewRunningError(Object.assign(new Error('别的失败'), { code: 'PAGE_REVIEW_BLOCKED' }))).toBe(false)
    expect(isReviewRunningError(new Error('审核进行中'))).toBe(false)
    expect(isReviewRunningError(null)).toBe(false)
  })
})
