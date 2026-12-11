import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import BannerHeroBlock from '../blocks/BannerHeroBlock.vue'
import BannerVideoBlock from '../blocks/BannerVideoBlock.vue'
import BannerCarouselBlock from '../blocks/BannerCarouselBlock.vue'
import type { BlockProps } from '../blocks/types'
import type { PortalSiteShell } from '../api/portalPublic'

/**
 * 三种横幅版式的字段取数（2026-12-06 审计修复）。
 *
 * 钉住两件事：
 * 1. 眉标读后台横幅自己的 eyebrow，缺省才回退服务端补进来的 fallbackEyebrow；
 * 2. 轮播多屏的按钮文案只取本屏自己的 ctaText，不共用全局兜底按钮（避免「有文案点不动」）。
 */

const shell = { siteId: 1, siteName: '示例', siteCode: 'acme', baseUrl: null } as unknown as PortalSiteShell

// setup.ts 把 router-link 糊成了空壳桩，CTA 文案长在 slot 里，这里恢复成会渲染 slot 的桩
const mountOptions = {
  props: { shell },
  global: { stubs: { 'router-link': { template: '<a><slot /></a>' } } }
}

function mountBlock(component: typeof BannerHeroBlock, blockProps: BlockProps) {
  return mount(component, { ...mountOptions, props: { blockProps, shell } })
}

describe('横幅版式读取后台横幅字段', () => {
  it('banner-hero：眉标取横幅自己的 eyebrow，不走面板兜底', () => {
    const wrapper = mountBlock(BannerHeroBlock, {
      items: [{ mediaType: 'IMAGE', imageUrl: '/uploads/a.jpg', title: '横幅标题', eyebrow: '后台眉标' }],
      fallbackEyebrow: '公司名',
      fallbackTitle: '版式旧标题',
      fallbackButtonText: '旧按钮',
      fallbackButtonLink: '/old'
    })

    expect(wrapper.find('.pb-banner__eyebrow').text()).toBe('后台眉标')
    expect(wrapper.find('.pb-banner__title').text()).toBe('横幅标题')
  })

  it('banner-hero：横幅没填眉标时才回退兜底槽位', () => {
    const wrapper = mountBlock(BannerHeroBlock, {
      items: [{ mediaType: 'IMAGE', imageUrl: '/uploads/a.jpg', title: '横幅标题', eyebrow: '' }],
      fallbackEyebrow: '公司名'
    })

    expect(wrapper.find('.pb-banner__eyebrow').text()).toBe('公司名')
  })

  it('banner-video：眉标取横幅自己的 eyebrow', () => {
    const wrapper = mountBlock(BannerVideoBlock, {
      items: [{ mediaType: 'VIDEO', videoUrl: '/uploads/v.mp4', title: '视频标题', eyebrow: '视频眉标' }],
      fallbackEyebrow: '公司名'
    })

    expect(wrapper.find('.pb-banner__eyebrow').text()).toBe('视频眉标')
  })

  it('banner-carousel 单屏：眉标取横幅自己的 eyebrow', () => {
    const wrapper = mountBlock(BannerCarouselBlock, {
      items: [{ mediaType: 'IMAGE', imageUrl: '/uploads/a.jpg', title: '单屏标题', eyebrow: '单屏眉标' }],
      fallbackEyebrow: '公司名'
    })

    expect(wrapper.find('.pb-banner__eyebrow').text()).toBe('单屏眉标')
  })

  it('banner-carousel 多屏：每屏显示自己的眉标，按钮文案不共用全局兜底', () => {
    const wrapper = mountBlock(BannerCarouselBlock, {
      items: [
        { mediaType: 'IMAGE', imageUrl: '/uploads/a.jpg', title: '横幅 A', eyebrow: '眉标 A', ctaText: '预约 A' },
        { mediaType: 'IMAGE', imageUrl: '/uploads/b.jpg', title: '横幅 B', eyebrow: '眉标 B' }
      ],
      fallbackEyebrow: '公司名',
      fallbackButtonText: '旧按钮'
    })

    const eyebrows = wrapper.findAll('.pb-banner__eyebrow').map(node => node.text())
    expect(eyebrows).toEqual(['眉标 A', '眉标 B'])
    expect(wrapper.findAll('.pb-banner__cta').map(node => node.text())).toEqual(['预约 A'])
  })
})
