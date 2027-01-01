import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import DiagnosticPublicReportView from '../DiagnosticPublicReportView.vue'

/**
 * 售前诊断报告的公开只读页（/diagnostic-report/:token）：
 * 1. 读的是公开只读口 `/diagnostic/public/{令牌}`，不带任何写动作；
 * 2. 白标开启时封面不摆服务商品牌区，封面与正文的眉题都换成「品牌诊断报告」；
 * 3. 令牌缺失 / 过期 / 撤销 / 不存在各说各的那句，认不出来的错误原样念；
 * 4. 分享弹层里的二维码与复制链接都用当前页地址，画不出二维码就明说、不摆破图。
 */

const { httpMock } = vi.hoisted(() => ({
  httpMock: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }
}))

vi.mock('../../../api/http', () => ({
  default: httpMock,
  describeHttpError: (e: unknown) => String(e instanceof Error ? e.message : e)
}))

const { routeMock } = vi.hoisted(() => ({
  routeMock: { params: {} as Record<string, string>, query: {}, meta: { title: '' } }
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeMock }
})

const { messageMock, qrToDataURL } = vi.hoisted(() => ({
  messageMock: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  qrToDataURL: vi.fn()
}))

vi.mock('ant-design-vue', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, message: messageMock }
})

vi.mock('qrcode', () => ({ default: { toDataURL: qrToDataURL } }))

const TOKEN = 'diag-token-9f3c'
const PUBLIC_URL = `/diagnostic/public/${TOKEN}`

function publicPayload(viewOver: Record<string, any> = {}, providerOver: Record<string, any> = {}) {
  return {
    meta: { version: 2, templateType: 'full', reportDate: '2026-10-20', expiresAt: '2026-11-20T10:00:00', viewCount: 3 },
    view: {
      templateType: 'full',
      reportDate: '2026-10-20',
      version: 2,
      brand: { name: '纳欣口腔', website: 'https://naxin.example', industry: '口腔诊所', region: '宁波' },
      provider: {
        companyName: '字节方舟代运营',
        contactName: '张顾问',
        phone: '400-000-0000',
        email: 'sales@example.com',
        whiteLabel: false,
        ...providerOver
      },
      summary: {
        seoGradeLabel: '良好',
        geoGradeLabel: '未测',
        headline: '官网基础健康，AI 可见度尚未测量',
        verdict: '先补齐案例页的结构化数据'
      },
      seo: {
        measured: true,
        score: 78,
        gradeLabel: '良好',
        posture: '基础可读性尚可',
        issues: [
          {
            title: '案例页缺少结构化数据',
            severity: 'high',
            verdict: 'fail',
            observed: '未检测到 schema',
            target: '至少 1 条',
            suggestion: '补充 FAQ 与案例 schema'
          }
        ]
      },
      geo: { measured: false, state: { message: '尚未执行 GEO 探测' } },
      methodology: { statement: '口径：仅基于本次公开采集。', dataSources: ['官网抓取'], limitations: ['样本有限'] },
      disclaimers: ['本报告仅用于售前诊断，不构成效果承诺'],
      sections: {},
      actionPlan: [
        { key: 'quick', label: '本周内', items: [{ title: '补齐案例 schema', basis: '实测缺失', action: '加结构化数据', expected: '提升抓取' }] }
      ],
      ...viewOver
    }
  }
}

function shareError(code: string, text = '链接不可用') {
  return Object.assign(new Error(text), { code })
}

function buttonsByText(wrapper: ReturnType<typeof mount>, text: string) {
  const target = text.replace(/\s+/g, '')
  return wrapper.findAll('button').filter((node: any) => (node.text() || '').replace(/\s+/g, '') === target)
}

const wrappers: Array<{ unmount: () => void }> = []

/** a-button 用真插槽的替件：默认 stump 不渲染文字，按文案找「分享 / 复制链接」会全部落空 */
const BUTTON_STUB = {
  name: 'AButton',
  props: ['type', 'size', 'disabled', 'loading', 'danger'],
  emits: ['click'],
  template:
    '<button type="button" class="button-stub" :data-type="type || \'default\'" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>'
}

async function mountReport() {
  const wrapper = mount(DiagnosticPublicReportView, {
    global: { stubs: { 'a-button': BUTTON_STUB, teleport: true, transition: false } }
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  routeMock.params = { token: TOKEN }
  document.title = ''
  vi.mocked(qrToDataURL).mockResolvedValue('data:image/png;base64,QR')
  vi.mocked(httpMock.get).mockResolvedValue(publicPayload())
})

afterEach(() => {
  while (wrappers.length) wrappers.pop()!.unmount()
})

describe('带令牌打开：只读公开口，正文念的是报告里的数', () => {
  it('只打 /diagnostic/public/{令牌} 一次，写动作一个都没有', async () => {
    const wrapper = await mountReport()

    expect(httpMock.get).toHaveBeenCalledTimes(1)
    expect(httpMock.get).toHaveBeenCalledWith(PUBLIC_URL)
    expect(httpMock.post).not.toHaveBeenCalled()
    expect(httpMock.put).not.toHaveBeenCalled()
    expect(httpMock.delete).not.toHaveBeenCalled()

    expect(document.title).toBe('纳欣口腔 · 品牌 SEO 与 GEO 诊断报告')
    const text = wrapper.text()
    expect(text).toContain('纳欣口腔')
    expect(text).toContain('官网基础健康，AI 可见度尚未测量')
    expect(text).toContain('先补齐案例页的结构化数据')
    expect(text).toContain('案例页缺少结构化数据')
    expect(wrapper.find('.pub-layout').exists()).toBe(true)
  })

  it('未测项写「未测」不写 0：GEO 没探测就不摆那块指标', async () => {
    const wrapper = await mountReport()

    expect(wrapper.find('.pub-not-measured').exists()).toBe(true)
    expect(wrapper.text()).toContain('尚未执行 GEO 探测')
    expect(wrapper.find('.pub-metrics').exists()).toBe(false)
    expect(wrapper.find('.pub-stat__value').text()).toBe('78 分')
  })

  it('非白标：封面品牌区摆的是报告品牌（服务商），眉题是「品牌 SEO 与 GEO 诊断报告」', async () => {
    const wrapper = await mountReport()

    const provider = wrapper.find('.pub-cover__provider')
    expect(provider.exists()).toBe(true)
    expect(provider.text()).toContain('字节方舟代运营')
    expect(provider.text()).toContain('张顾问')
    expect(wrapper.find('.pub-cover__eyebrow').text()).toBe('品牌 SEO 与 GEO 诊断报告')
    expect(wrapper.find('.rp-eyebrow').text()).toBe('品牌 SEO 与 GEO 诊断报告')
  })
})

describe('白标：封面与正文都不露服务商品牌', () => {
  it('白标开启时封面品牌区整块不摆，眉题两边都换成「品牌诊断报告」', async () => {
    vi.mocked(httpMock.get).mockResolvedValue(publicPayload({}, { whiteLabel: true, companyName: '', contactName: '', phone: '', email: '' }))
    const wrapper = await mountReport()

    expect(wrapper.find('.pub-cover__provider').exists()).toBe(false)
    expect(wrapper.find('.pub-cover__eyebrow').text()).toBe('品牌诊断报告')
    expect(wrapper.find('.rp-eyebrow').text()).toBe('品牌诊断报告')
    expect(wrapper.find('.pub-cover__title').text()).toBe('纳欣口腔')
    // 品牌名照旧留在封面上：白标去的是服务商，不是客户品牌
    expect(wrapper.text()).toContain('纳欣口腔')
  })

  it('白标开启时报告联系人也整块不摆，正文里同样的口径', async () => {
    vi.mocked(httpMock.get).mockResolvedValue(publicPayload({}, { whiteLabel: true, companyName: '', contactName: '', phone: '', email: '' }))
    const wrapper = await mountReport()

    expect(wrapper.find('.rp-provider-footer').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('字节方舟代运营')
  })
})

describe('失效链接：各说各的那句，不泄露内部信息', () => {
  it('地址里没有令牌：不发请求，直接说「分享链接无效」', async () => {
    routeMock.params = { token: '' }
    const wrapper = await mountReport()

    expect(httpMock.get).not.toHaveBeenCalled()
    expect(wrapper.find('.pub-state h2').text()).toBe('分享链接无效')
    expect(wrapper.text()).toContain('地址中缺少分享令牌')
    expect(wrapper.find('.pub-layout').exists()).toBe(false)
  })

  it.each([
    ['DIAGNOSTIC_SHARE_NOT_FOUND', '分享链接不存在'],
    ['DIAGNOSTIC_SHARE_REVOKED', '分享链接已停用'],
    ['DIAGNOSTIC_SHARE_EXPIRED', '分享链接已过期']
  ])('后端回 %s：标题念「%s」', async (code, title) => {
    vi.mocked(httpMock.get).mockRejectedValue(shareError(code))
    const wrapper = await mountReport()

    expect(wrapper.find('.pub-state h2').text()).toBe(title)
    expect(wrapper.find('.pub-layout').exists()).toBe(false)
    expect(wrapper.findAll('.pub-bar-actions')).toHaveLength(0)
  })

  it('认不出的错误：标题回落「报告无法打开」，原因原样念，不编一句话', async () => {
    vi.mocked(httpMock.get).mockRejectedValue(new Error('诊断服务暂时不可用'))
    const wrapper = await mountReport()

    expect(wrapper.find('.pub-state h2').text()).toBe('报告无法打开')
    expect(wrapper.find('.pub-state p').text()).toBe('诊断服务暂时不可用')
    expect(wrapper.find('.pub-state p').text()).not.toContain('过期')
  })

  it('点「重新尝试」会再读一次：读到了就换成报告本体', async () => {
    vi.mocked(httpMock.get).mockRejectedValueOnce(new Error('诊断服务暂时不可用'))
    const wrapper = await mountReport()
    expect(wrapper.find('.pub-state').exists()).toBe(true)

    vi.mocked(httpMock.get).mockResolvedValue(publicPayload())
    const retry = buttonsByText(wrapper, '重新尝试')
    expect(retry).toHaveLength(1)
    await retry[0].trigger('click')
    await flushPromises()

    expect(httpMock.get).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.pub-layout').exists()).toBe(true)
  })
})

describe('分享：二维码与复制链接都用当前页地址', () => {
  it('点「分享」弹出的 Sheet 里画出二维码，扫码地址就是当前页', async () => {
    const wrapper = await mountReport()
    expect(wrapper.find('.share-qr').exists()).toBe(false)

    await buttonsByText(wrapper, '分享')[0].trigger('click')
    await flushPromises()

    expect(qrToDataURL).toHaveBeenCalledTimes(1)
    expect(qrToDataURL).toHaveBeenCalledWith(window.location.href, { width: 240, margin: 1 })
    const img = wrapper.find('.share-qr img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('data:image/png;base64,QR')
    expect(wrapper.find('.share-link').text()).toContain(window.location.href)
  })

  it('二维码画不出来：不摆破图，明说「请直接复制链接」并提示', async () => {
    vi.mocked(qrToDataURL).mockRejectedValue(new Error('canvas unsupported'))
    const wrapper = await mountReport()

    await buttonsByText(wrapper, '分享')[0].trigger('click')
    await flushPromises()

    expect(wrapper.find('.share-qr img').exists()).toBe(false)
    expect(wrapper.find('.share-qr').text()).toContain('二维码生成失败，请直接复制链接')
    expect(messageMock.error).toHaveBeenCalledWith('二维码生成失败，请直接复制链接')
  })

  it('复制链接：写进剪贴板后给一句「链接已复制」', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const wrapper = await mountReport()

    await buttonsByText(wrapper, '分享')[0].trigger('click')
    await flushPromises()
    await buttonsByText(wrapper, '复制链接')[0].trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(window.location.href)
    expect(messageMock.success).toHaveBeenCalledWith('链接已复制')
  })

  it('浏览器不让写剪贴板：不装成功，改念「请手动复制地址栏链接」', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const wrapper = await mountReport()

    await buttonsByText(wrapper, '分享')[0].trigger('click')
    await flushPromises()
    await buttonsByText(wrapper, '复制链接')[0].trigger('click')
    await flushPromises()

    expect(messageMock.success).not.toHaveBeenCalled()
    expect(messageMock.warning).toHaveBeenCalledWith('当前浏览器不支持自动复制，请手动复制地址栏链接')
  })
})
