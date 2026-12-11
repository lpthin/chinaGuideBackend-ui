import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * PUB-04 前端那一半：公开评论/点赞失败现在回真 4xx，`portalPublic.ts` 必须把
 * 响应体里的 message/code 原样交给界面，而不是当成「门户返回了无法识别的数据结构」。
 *
 * <p>后端这一组的状态码口径：站点不可见 404、文章不存在 404、限流 429、格式不合规 400；
 * 界面（{@code PortalArticleInteraction.vue}）只念 message，一个字都不自己编。</p>
 */

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  siteCode: { current: 'acme-portal' }
}))

vi.mock('axios', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    isAxiosError: (error: unknown) => Boolean((error as { isAxiosError?: boolean })?.isAxiosError)
  }
}))

vi.mock('../api/portalData', () => ({ resolveSiteCode: () => mocks.siteCode.current, resolvePortalLocale: () => '' }))

/** axios 的非 2xx 拒绝形状：响应体里就是后端的 ApiResponse.fail */
const rejected = (status: number, code: string, message: string) => {
  const error = new Error(`Request failed with status code ${status}`) as Error & {
    isAxiosError: boolean
    response: { status: number, data: { success: boolean, code: string, message: string } }
  }
  error.isAxiosError = true
  error.response = { status, data: { success: false, code, message } }
  return error
}

async function loadApi() {
  vi.resetModules()
  return import('../api/portalPublic')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.siteCode.current = 'acme-portal'
})

describe('评论/点赞失败按响应体原样抛 PortalApiError', () => {
  it('写评论 400：状态码、业务码、后端中文原因都保留', async () => {
    mocks.post.mockRejectedValue(rejected(400, 'COMMENT_TOO_SHORT', '评论至少写 2 个字'))
    const api = await loadApi()

    await expect(api.submitArticleComment('42', { content: '好' })).rejects.toMatchObject({
      name: 'Error',
      message: '评论至少写 2 个字',
      status: 400,
      code: 'COMMENT_TOO_SHORT'
    })
  })

  it('点赞 404：站点不可见/文章不存在时不再伪装成 200', async () => {
    mocks.post.mockRejectedValue(rejected(404, 'COMMENT_ARTICLE_NOT_FOUND', '这篇文章不存在或未发布'))
    const api = await loadApi()

    await expect(api.likeArticle('42')).rejects.toMatchObject({
      message: '这篇文章不存在或未发布',
      status: 404,
      code: 'COMMENT_ARTICLE_NOT_FOUND'
    })
  })

  it('限流 429：同样念后端那一句', async () => {
    mocks.post.mockRejectedValue(rejected(429, 'SPAM_RATE_LIMITED', '提交过于频繁，请稍后再试'))
    const api = await loadApi()

    await expect(api.submitArticleComment('42', { content: '写得好' })).rejects.toMatchObject({
      message: '提交过于频繁，请稍后再试',
      status: 429,
      code: 'SPAM_RATE_LIMITED'
    })
  })

  it('读评论 404：域名未绑站时按 404 报错，而不是摆一张空列表', async () => {
    mocks.get.mockRejectedValue(rejected(404, 'PORTAL_NOT_FOUND', '无法访问该站点：访问域名未绑定站点'))
    const api = await loadApi()

    await expect(api.fetchArticleComments('42', 1, 10)).rejects.toMatchObject({
      message: '无法访问该站点：访问域名未绑定站点',
      status: 404,
      code: 'PORTAL_NOT_FOUND'
    })
  })
})
