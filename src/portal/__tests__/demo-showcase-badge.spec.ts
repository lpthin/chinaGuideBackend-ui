import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SiteHeaderBlock from '../blocks/SiteHeaderBlock.vue'
import type { PortalSiteShell } from '../api/portalPublic'

/**
 * Q3 演示站标识：只有 site_type=demo_showcase 的站（壳里 demoShowcase=true）才挂「演示站」，
 * 普通客户站与候选站不挂。标识与「演示内容公开」走同一个后端判据，前端不自己猜。
 */
function shell(demoShowcase: boolean): PortalSiteShell {
  return {
    siteId: 1,
    siteName: '示例站点',
    siteCode: 'demo-dental',
    baseUrl: null,
    demoShowcase,
    company: {
      name: '示例公司',
      logo: null,
      description: null,
      copyright: null,
      phone: null,
      email: null,
      address: null
    },
    seo: null,
    nav: []
  } as unknown as PortalSiteShell
}

function mountHeader(demoShowcase: boolean) {
  return mount(SiteHeaderBlock, { props: { blockProps: {}, shell: shell(demoShowcase) } })
}

describe('演示站标识', () => {
  it('demoShowcase=true 时页头挂「演示站」', () => {
    const wrapper = mountHeader(true)
    expect(wrapper.find('.pb-header__demo').exists()).toBe(true)
    expect(wrapper.find('.pb-header__demo').text()).toBe('演示站')
  })

  it('普通站不挂标识', () => {
    const wrapper = mountHeader(false)
    expect(wrapper.find('.pb-header__demo').exists()).toBe(false)
  })
})
