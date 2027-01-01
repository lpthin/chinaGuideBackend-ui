import { beforeEach, describe, it, expect, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import IndustryShowcaseView from '../IndustryShowcaseView.vue'
import { fetchIndustryShowcase } from '@/portal/api/portalPublic'
import type { IndustryShowcaseItem } from '@/portal/api/portalPublic'

/**
 * 建站样板间（/showcase）的公开面：三件事必须钉住。
 * 1. 有数据就摆卡片，给的是行业、一句话亮点、演示标签与可点的演示站外链；
 * 2. 没数据 / 取不到时摆空态（并给重来那一发），不摆假卡片也不留白屏；
 * 3. 整页只有一颗蓝色主按钮「联系平台」，点了走真实工单路由 workspace-portal-support
 *    ——公开面唯一的对外联系口，多一颗蓝就等于多一个没人接的入口。
 */

vi.mock('@/portal/api/portalPublic', () => ({
  fetchIndustryShowcase: vi.fn()
}))

const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: routerPush }) }
})

/** a-button 的替件要回填 type，主按钮计数才有意义；默认 stump（不渲染插槽）在这里量不出「唯一主按钮」 */
const BUTTON_STUB = {
  name: 'AButton',
  props: ['type', 'size', 'disabled', 'loading', 'danger'],
  emits: ['click'],
  template:
    '<button type="button" class="button-stub" :data-type="type || \'default\'" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>'
}

function mountView() {
  return mount(IndustryShowcaseView, {
    global: { stubs: { 'a-button': BUTTON_STUB, teleport: true, transition: false } }
  })
}

function item(over: Partial<IndustryShowcaseItem> = {}): IndustryShowcaseItem {
  return {
    recipeKey: 'dental-v1',
    recipeName: '口腔诊所标准配方',
    industryCode: 'dental',
    industryLabel: '口腔诊所',
    tagline: '宁波纳欣口腔 · 让邻居放心的家庭牙医',
    siteCode: 'demo-dental',
    siteName: '纳欣口腔',
    brandName: '纳欣口腔',
    url: '/?site=demo-dental',
    demoLabel: '演示站',
    ...over
  }
}

function primaryButtons(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.button-stub[data-type="primary"]')
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('有样板时：卡片、外链与演示标签都在', () => {
  it('渲染清单：行业、一句话亮点、演示标签与演示站外链（新窗口打开）', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([
      item(),
      item({
        recipeKey: 'law-v1',
        industryCode: 'law',
        industryLabel: '律师事务所',
        recipeName: '律所标准配方',
        tagline: '明理律所 · 把复杂的事讲清楚',
        siteCode: 'demo-law',
        siteName: '明理律所',
        brandName: '明理律所',
        url: '/?site=demo-law',
        demoLabel: '演示站'
      })
    ])
    const wrapper = mountView()
    await flushPromises()

    const cards = wrapper.findAll('.showcase__grid--items .showcase__card')
    expect(cards).toHaveLength(2)
    expect(cards[0].text()).toContain('口腔诊所')
    expect(cards[0].text()).toContain('宁波纳欣口腔 · 让邻居放心的家庭牙医')
    expect(cards[0].text()).toContain('演示站')
    expect(cards[1].text()).toContain('明理律所 · 把复杂的事讲清楚')

    const links = wrapper.findAll('a.showcase__cta')
    expect(links.filter((a) => a.text().includes('查看演示站'))).toHaveLength(2)
    expect(links[0].attributes('href')).toBe('/?site=demo-dental')
    expect(links[0].attributes('target')).toBe('_blank')
    expect(links[0].attributes('rel')).toBe('noopener')

    expect(wrapper.find('.showcase__grid--loading').exists()).toBe(false)
    expect(document.title).toBe('行业样板间 · 建站样板')
  })

  it('演示站没绑域名：不摆死链，改念一句「尚未绑定访问域名」', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([item({ url: null })])
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('a.showcase__cta').exists()).toBe(false)
    expect(wrapper.text()).toContain('演示站尚未绑定访问域名')
    expect(wrapper.findAll('.showcase__grid--items .showcase__card')).toHaveLength(1)
  })
})

describe('没数据 / 取不到：摆空态，不摆假卡片也不留白', () => {
  it('接口回空数组：空态说的是「样板站正在准备中」，不剩加载骨架', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([])
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('.showcase__state .ui-empty__title').text()).toBe('样板站正在准备中')
    expect(wrapper.text()).toContain('行业配方已经发布')
    expect(wrapper.find('.showcase__grid--items').exists()).toBe(false)
    expect(wrapper.find('.showcase__grid--loading').exists()).toBe(false)
  })

  it('取不到清单：念后端那句，并给「重新加载」那一发，点了能重来', async () => {
    vi.mocked(fetchIndustryShowcase).mockRejectedValueOnce(new Error('样板站清单读取超时'))
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('样板站清单暂时取不到')
    expect(wrapper.text()).toContain('样板站清单读取超时')
    expect(wrapper.find('.showcase__grid--items').exists()).toBe(false)

    vi.mocked(fetchIndustryShowcase).mockResolvedValue([item()])
    const retry = wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, '') === '重新加载')
    expect(retry).toBeTruthy()
    await retry!.trigger('click')
    await flushPromises()

    expect(fetchIndustryShowcase).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('.showcase__grid--items .showcase__card')).toHaveLength(1)
  })
})

describe('对外联系口：整页只有一颗蓝色主按钮', () => {
  it('有样板时只有「联系平台」是 primary，其余按钮（含重试类）都是 default', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([item(), item({ recipeKey: 'law-v1', industryLabel: '律师事务所' })])
    const wrapper = mountView()
    await flushPromises()

    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text().replace(/\s+/g, '')).toBe('联系平台')
  })

  it('空态下同样只有这一颗 primary —— 没有数据也不多冒第二颗蓝', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([])
    const wrapper = mountView()
    await flushPromises()

    const primaries = primaryButtons(wrapper)
    expect(primaries).toHaveLength(1)
    expect(primaries[0].text().replace(/\s+/g, '')).toBe('联系平台')
  })

  it('点「联系平台」走真实工单路由 workspace-portal-support，不另造入口', async () => {
    vi.mocked(fetchIndustryShowcase).mockResolvedValue([item()])
    const wrapper = mountView()
    await flushPromises()

    await wrapper.find('.showcase__contact').trigger('click')
    expect(routerPush).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledWith({ name: 'workspace-portal-support' })
  })
})
