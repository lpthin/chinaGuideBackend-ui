import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import http from '../http'

/**
 * 发布闸回的业务码（PAGE_REVIEW_RUNNING 等）必须跟着错误对象一起抛出去。
 * 旧拦截器只 retain 了 message：前端要判断「审核还在跑」只能拿中文文案去匹配，
 * 后端改一个字就断（PUB-02 的等待逻辑正是按 code 分支的）。
 */
const handler = (
  http.interceptors.response as unknown as {
    handlers: Array<{ fulfilled: (value: unknown) => unknown }>
  }
).handlers[0]

function responseOf(body: unknown) {
  return { data: body, headers: {}, status: 200, statusText: 'OK', config: {} }
}

describe('http 拦截器：业务失败保留 code', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('success=false 时错误上带后端 code，文案不动', async () => {
    const error = await Promise.resolve()
      .then(() =>
        handler.fulfilled(
          responseOf({ success: false, code: 'PAGE_REVIEW_RUNNING', message: '发布前审核正在进行' })
        )
      )
      .catch((rejected: unknown) => rejected)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('发布前审核正在进行')
    expect((error as Error & { code?: string }).code).toBe('PAGE_REVIEW_RUNNING')
  })

  it('成功仍按老形状只回 data', async () => {
    const data = await Promise.resolve()
      .then(() => handler.fulfilled(responseOf({ success: true, code: 'OK', data: { id: 3 } })))
    expect(data).toEqual({ id: 3 })
  })
})
