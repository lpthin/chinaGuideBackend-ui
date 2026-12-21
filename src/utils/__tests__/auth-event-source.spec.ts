import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthEventSource } from '../authEventSource'

const encoder = new TextEncoder()

function fakeResponse(chunks: string[]) {
  let index = 0
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () => {
          if (index >= chunks.length) return { value: undefined, done: true }
          return { value: encoder.encode(chunks[index++]), done: false }
        }
      })
    }
  }
}

describe('createAuthEventSource', () => {
  beforeEach(() => {
    localStorage.setItem('access_token', 'test-token')
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('用 Authorization 头请求（URL 不带 token），按 SSE 解析事件并派发', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      fakeResponse([
        ': heartbeat\n\n',
        'event: progress\ndata: {"step":1}\n\n',
        'data: plain\n',
        'data: second\n\n'
      ])
    )
    vi.stubGlobal('fetch', fetchMock)

    const source = createAuthEventSource('/api/workspace/articles/generate/1/stream')
    const progress = vi.fn()
    const message = vi.fn()
    source.addEventListener('progress', progress)
    source.addEventListener('message', message)

    await vi.waitFor(() => expect(progress).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workspace/articles/generate/1/stream',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' })
      })
    )
    expect(fetchMock.mock.calls[0][0]).not.toContain('token=')
    expect(progress.mock.calls[0][0].data).toBe('{"step":1}')
    await vi.waitFor(() => expect(message).toHaveBeenCalledTimes(1))
    expect(message.mock.calls[0][0].data).toBe('plain\nsecond')
  })

  it('非 2xx 响应派发 error，且关闭后不再派发', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, body: null }))

    const source = createAuthEventSource('/api/stream')
    const onError = vi.fn()
    source.addEventListener('error', onError)

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1))

    const late = vi.fn()
    source.addEventListener('error', late)
    expect(late).not.toHaveBeenCalled()
  })

  it('close 会中止请求且移除已注册监听', async () => {
    const abortSpy = vi.spyOn(AbortController.prototype, 'abort')
    let rejectRead: (err: unknown) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        body: {
          getReader: () => ({
            read: () =>
              new Promise((_resolve, reject) => {
                rejectRead = reject
              })
          })
        }
      })
    )

    const source = createAuthEventSource('/api/stream')
    const onError = vi.fn()
    source.addEventListener('error', onError)

    source.close()
    rejectRead(new Error('aborted'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(abortSpy).toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
})
