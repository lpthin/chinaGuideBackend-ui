import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { smartQAApi } from '../knowledge'

vi.mock('../http', () => ({
  default: {},
  currentAuthToken: () => null,
  tenantScopeHeaders: () => ({})
}))

/** 造一个 SSE 响应：按行吐出 data: 事件，读完后 done */
function sseResponse(lines: string[]) {
  let index = 0
  const encoder = new TextEncoder()
  const cancel = vi.fn(async () => undefined)
  const reader = {
    read: async () => {
      if (index < lines.length) {
        return { done: false, value: encoder.encode(lines[index++] + '\n\n') }
      }
      return { done: true, value: undefined }
    },
    cancel
  }
  return {
    reader,
    response: { ok: true, status: 200, body: { getReader: () => reader } }
  }
}

/**
 * GEN-08：流式问答的事件契约。
 * 改前 `error` 事件在 api 层被直接丢弃，页面只能等 done —— 空问题/初始化失败就永久转圈；
 * 后端直接关流时也一样。这里钉三件事：error 立即回告、30 秒空转超时、空流不算成功。
 */
describe('流式问答的结束口径', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('收到 error 事件：立刻回告中文原因并结束，不等 done', async () => {
    const { reader, response } = sseResponse([
      'data: {"type":"content","content":"半"}',
      'data: {"type":"error","message":"问题不能为空"}',
      'data: {"type":"done"}'
    ])
    const fetchMock = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetchMock)

    const onMessage = vi.fn()
    const onDone = vi.fn()
    const onError = vi.fn()
    smartQAApi.streamQA(1, '问题', 5, { onMessage, onDone, onError })

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error)
    expect((onError.mock.calls[0][0] as Error).message).toBe('问题不能为空')
    expect(onMessage).toHaveBeenCalledWith('半')
    expect(onDone).not.toHaveBeenCalled()
    expect(reader.cancel).toHaveBeenCalled()
  })

  it('30 秒没有任何事件：自动结束并提示超时', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)))

    const onError = vi.fn()
    const onDone = vi.fn()
    smartQAApi.streamQA(1, '问题', 5, { onError, onDone })

    await vi.advanceTimersByTimeAsync(30000)

    expect(onError).toHaveBeenCalledTimes(1)
    expect((onError.mock.calls[0][0] as Error).message).toContain('30 秒')
    expect(onDone).not.toHaveBeenCalled()
  })

  it('服务端直接关流且一条事件都没发：按失败回告，不静默转圈', async () => {
    const { response } = sseResponse([])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))

    const onError = vi.fn()
    const onDone = vi.fn()
    smartQAApi.streamQA(1, '问题', 5, { onError, onDone })

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect((onError.mock.calls[0][0] as Error).message).toContain('未返回任何内容')
    expect(onDone).not.toHaveBeenCalled()
  })

  it('正常 done：带上引用回调一次，不走 error', async () => {
    const { response } = sseResponse([
      'data: {"type":"content","content":"答案"}',
      'data: {"type":"references","data":[{"documentId":9,"title":"简介"}]}',
      'data: {"type":"done"}'
    ])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))

    const onError = vi.fn()
    const onDone = vi.fn()
    smartQAApi.streamQA(1, '问题', 5, { onError, onDone })

    await vi.waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(onDone.mock.calls[0][0]).toEqual([{ documentId: 9, title: '简介' }])
    expect(onError).not.toHaveBeenCalled()
  })
})
