import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ContactBlock from '../blocks/ContactBlock.vue'
import type { PortalSiteShell } from '../api/portalPublic'

/**
 * 联系方式区块的标签要跟站点主语言走。
 *
 * <p>真跑现场：英文站的页脚联系区仍然写着「电话 / 邮箱 / 地址」——空态与翻页修完之后，
 * 这一处是站点上仅剩的中文。值仍来自站点壳，这里只验标签。</p>
 */
function shell(locale?: string): PortalSiteShell {
  return {
    siteId: 1,
    siteName: 'China Survival Guide',
    siteCode: 'csg',
    locale,
    baseUrl: null,
    company: {
      name: 'China Survival Guide',
      phone: '13800138000',
      email: 'test@chinasurevivalguide.com',
      address: 'Beijing, China'
    },
    seo: null,
    nav: []
  } as unknown as PortalSiteShell
}

function mountBlock(locale?: string) {
  return mount(ContactBlock, { props: { blockProps: { heading: 'Contact Us' }, shell: shell(locale) } })
}

describe('联系方式区块的界面标签', () => {
  it('英文站点输出 Phone / Email / Address', () => {
    const wrapper = mountBlock('en')
    expect(wrapper.text()).toContain('Phone')
    expect(wrapper.text()).toContain('Email')
    expect(wrapper.text()).toContain('Address')
    expect(wrapper.text()).not.toContain('电话')
  })

  it('没有 locale 的历史站点仍走中文', () => {
    const wrapper = mountBlock(undefined)
    expect(wrapper.text()).toContain('电话')
  })

  it('描述是分段数组时按段拼成一句话', () => {
    const wrapper = mount(ContactBlock, {
      props: {
        blockProps: {
          heading: '加入我们',
          description: ['您可通过电话 ', '13800138000', ' 或微信 ', 'csg', ' 投递简历']
        },
        shell: shell('zh-CN')
      }
    })
    expect(wrapper.find('.pb-contact__desc').text()).toBe('您可通过电话 13800138000 或微信 csg 投递简历')
  })
})
