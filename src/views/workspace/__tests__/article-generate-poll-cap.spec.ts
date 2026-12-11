import { describe, expect, it } from 'vitest'

/**
 * GEN-14 / TEST-FE-03：生成轮询与 SSE 共用一条 10 分钟上限。
 *
 * 为什么钉源码而不是挂假时钟跑一遍：这两条上限是 10 分钟的真实时间常量，
 * 用假时钟把整页的轮询、消息提示、表格刷新一起推进十分钟，测到的多半是桩件的时序，
 * 不是「到点停手」这条判据本身。这里只认三件事，任何一件改回旧形状就翻红：
 * 1. 上限只有一个常量（10 分钟），轮询与 SSE 都读它；
 * 2. 轮询到点必须 clearPolling + 把进度文案换成那句出口提示；
 * 3. 那句提示必须把人指去「任务中心」。
 */

const panel = import.meta.glob('../ArticleGeneratePanel.vue',
  { eager: true, query: '?raw', import: 'default' }) as Record<string, string>

const view = String(Object.values(panel)[0] ?? '')

describe('GEN-14：生成轮询的 10 分钟上限', () => {
  it('扫到了面板文件本身（glob 写错会让这一整份用例静默通过）', () => {
    expect(view).not.toBe('')
  })

  it('上限是一个 10 分钟常量，轮询与 SSE 都读同一份', () => {
    expect(view).toMatch(/const POLL_MAX_DURATION_MS = 10 \* 60 \* 1000/)
    const pollBody = view.slice(view.indexOf('function pollTaskStatus'))
    expect(pollBody).toMatch(/Date\.now\(\) - pollStartedAt >= POLL_MAX_DURATION_MS/)
    const sseBody = view.slice(view.indexOf('async function trySSE'))
    expect(sseBody).toMatch(/setTimeout\([\s\S]{0,400}?POLL_MAX_DURATION_MS\)/)
  })

  it('轮询到点先停定时器、再把进度文案换成出口提示', () => {
    const pollBody = view.slice(view.indexOf('function pollTaskStatus'), view.indexOf('async function trySSE'))
    expect(pollBody).toMatch(/POLL_MAX_DURATION_MS\)\s*\{\s*clearPolling\(\)[\s\S]{0,200}?progressText\.value = POLL_TIMEOUT_TEXT/)
  })

  it('那句提示把人指去任务中心，不是只说一句「失败」', () => {
    expect(view).toMatch(/const POLL_TIMEOUT_TEXT = '任务可能卡住了：已停止自动刷新，请到任务中心查看'/)
    expect(view).not.toMatch(/const POLL_TIMEOUT_TEXT = '生成失败'/)
  })
})
