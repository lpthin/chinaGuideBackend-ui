import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import PortalArticleDetail from '../PortalArticleDetail.vue'
import BackToTopRing from '../BackToTopRing.vue'

const api = vi.hoisted(() => ({
  article: vi.fn(),
  articles: vi.fn(),
  shell: vi.fn(),
  context: vi.fn()
}))

vi.mock('../api/portalPublic', () => ({
  PREVIEW_TOKEN_PARAM: 'reviewToken',
  previewTokenOfUrl: vi.fn(() => ''),
  fetchArticle: (...args: unknown[]) => api.article(...args),
  fetchArticles: (...args: unknown[]) => api.articles(...args),
  fetchSiteShell: () => api.shell(),
  fetchReviewContext: (...args: unknown[]) => api.context(...args),
  fetchReviewIntentOptions: vi.fn(async () => ({})),
  fetchArticleComments: vi.fn(async () => []),
  likeArticle: vi.fn(),
  submitArticleComment: vi.fn(),
  PortalApiError: class extends Error {
    status: number
    code: string
    constructor(message: string, status: number, code: string) {
      super(message)
      this.status = status
      this.code = code
    }
  }
}))

const routeState = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  query: {} as Record<string, unknown>,
  name: '' as unknown
}))

// setup.ts 把 router-link 全局 stub 掉了（默认不渲插槽），包装用例要看链接文字，
// 这里换成会渲默认插槽、并把 to 落到 href 的替身
const RouterLinkStub = {
  props: ['to'],
  setup(props: { to?: string | { path?: string } }, { slots }: { slots: { default?: () => unknown } }) {
    const path = typeof props.to === 'string' ? props.to : props.to?.path || '#'
    return () => h('a', { href: path }, slots.default?.() as never)
  }
}

function mountArticle() {
  return mount(PortalArticleDetail, { global: { stubs: { 'router-link': RouterLinkStub } } })
}

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}))

const SHELL = {
  siteId: 1284,
  siteName: '河南祈飞科技有限公司',
  siteCode: 'henan-qifei',
  baseUrl: null,
  company: { name: '河南祈飞科技有限公司', logo: null, description: null, copyright: null, phone: null, email: null, address: null },
  seo: null,
  nav: [{ title: '首页', url: '/' }],
  previewAuthorized: false
}

const ARTICLE = {
  id: 1,
  title: '官网内容资产怎么搭',
  summary: '从内容生产到页面结构。',
  publishedAt: '2026-12-01T00:00:00',
  authorName: null,
  categoryName: '内容资产',
  categorySlug: 'content',
  source: null,
  coverImage: null,
  citationSummary: null,
  contentMd: '正文第一段。',
  tags: [],
  prev: null,
  next: null,
  seo: null,
  link: '/news/1'
}

const RELATED_PAGE = {
  records: [
    { id: 1, title: '官网内容资产怎么搭', link: '/news/1', categoryName: '内容资产', categorySlug: 'content' },
    { id: 2, title: '页面结构为什么先于配图', link: '/news/2', categoryName: '内容资产', categorySlug: 'content' },
    { id: 3, title: '交付前要固定哪三件事', link: '/news/3', categoryName: '内容资产', categorySlug: 'content' }
  ],
  total: 3,
  page: 1,
  size: 4
}

beforeEach(() => {
  vi.clearAllMocks()
  api.article.mockResolvedValue({ ...ARTICLE })
  api.articles.mockResolvedValue({ ...RELATED_PAGE })
  api.shell.mockResolvedValue({ ...SHELL })
  api.context.mockRejectedValue(new Error('no review'))
  routeState.params = { idOrSlug: '1' }
  routeState.query = {}
  routeState.name = 'portal-article-detail'
})

describe('文章详情页包装（Spec §4.4）', () => {
  it('面包屑按 首页/文章分类/当前文章 三层渲染（有分类时跳分类页）', async () => {
    const wrapper = mountArticle()
    await flushPromises()

    const crumbs = wrapper.find('.portal-article__crumbs')
    expect(crumbs.text()).toContain('首页')
    expect(crumbs.text()).toContain('内容资产')
    expect(crumbs.text()).toContain('官网内容资产怎么搭')
    expect(crumbs.find('a[href="/news?category=content"]').exists()).toBe(true)
  })

  it('相关阅读取同分类、剔除当前篇，最多两篇', async () => {
    const wrapper = mountArticle()
    await flushPromises()

    expect(api.articles).toHaveBeenCalledWith({ size: 12 })
    const related = wrapper.find('.portal-article__related')
    expect(related.exists()).toBe(true)
    expect(related.text()).toContain('相关阅读')
    expect(related.text()).toContain('页面结构为什么先于配图')
    expect(related.text()).toContain('交付前要固定哪三件事')
    expect(related.findAll('a')).toHaveLength(2)
  })

  it('尾部固定 CTA 带品牌名并指向 /contact', async () => {
    const wrapper = mountArticle()
    await flushPromises()

    const cta = wrapper.find('.portal-article__cta')
    expect(cta.exists()).toBe(true)
    expect(cta.text()).toContain('需要进一步帮助？')
    expect(cta.text()).toContain('河南祈飞科技有限公司')
    expect(cta.find('.portal-article__cta-btn').attributes('href')).toBe('/contact')
    // 企业资料没填电话邮箱时，不凭空渲染联系方式
    expect(cta.find('.portal-article__cta-contacts').exists()).toBe(false)
  })

  it('尾部固定 CTA 的联系方式只读企业资料（电话/邮箱），不来自正文', async () => {
    api.shell.mockResolvedValue({
      ...SHELL,
      company: {
        ...SHELL.company,
        phone: '13800138000',
        email: 'test@chinasurevivalguide.com'
      }
    })
    const wrapper = mountArticle()
    await flushPromises()

    const contacts = wrapper.find('.portal-article__cta-contacts')
    expect(contacts.exists()).toBe(true)
    expect(contacts.text()).toContain('电话')
    expect(contacts.text()).toContain('13800138000')
    expect(contacts.text()).toContain('邮箱')
    expect(contacts.text()).toContain('test@chinasurevivalguide.com')
    const links = contacts.findAll('a')
    expect(links[0].attributes('href')).toBe('tel:13800138000')
    expect(links[1].attributes('href')).toBe('mailto:test@chinasurevivalguide.com')
  })
})

describe('回到顶部航线环（M9）', () => {
  it('按钮带标签，点击平滑回顶', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const wrapper = mount(BackToTopRing, { props: { label: '回到顶部' } })
    expect(wrapper.find('button').attributes('aria-label')).toBe('回到顶部')

    await wrapper.find('button').trigger('click')
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    scrollTo.mockRestore()
  })

  it('reduced-motion 下直接跳转，不做平滑动画', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
    try {
      const wrapper = mount(BackToTopRing, { props: { label: '回到顶部' } })
      await wrapper.find('button').trigger('click')
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
    } finally {
      window.matchMedia = original
      scrollTo.mockRestore()
    }
  })
})
