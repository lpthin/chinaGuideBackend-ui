import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import CinematicHeroBlock from '../blocks/CinematicHeroBlock.vue'
import type { BlockProps } from '../blocks/types'
import type { PortalSiteShell } from '../api/portalPublic'

/**
 * 电影感首屏与后台「首页横幅」的绑定（2026-12-06）。
 *
 * 这张用例钉住河南祈飞那次「网站首屏与后台横幅两份真相」的返工：
 * 1. 版式绑了 items 后，首屏的图与全部文案（含眉标/次级按钮/底部说明）必须取后台横幅，
 *    版式里的旧值不再生效；
 * 2. 后台把横幅停用/清空时首屏跟着收起，不拿版式里的旧文案顶上；
 * 3. 没绑 items 的存量页面照旧读静态槽位，行为不变。
 */

const shell = { siteId: 1, siteName: '示例', siteCode: 'acme', baseUrl: null } as unknown as PortalSiteShell

function mountCinematic(blockProps: BlockProps) {
  // setup.ts 把 router-link 糊成了不渲 slot 的空壳桩，而 CTA 的文案长在 slot 里
  return mount(CinematicHeroBlock, {
    props: { blockProps, shell },
    global: { stubs: { 'router-link': { template: '<a><slot /></a>' } } }
  })
}

const staticCopy = {
  eyebrow: '版式里的旧眉标',
  title: '版式里的旧标题',
  subtitle: '版式里的旧副标题',
  primaryText: '旧按钮',
  primaryLink: '/old',
  secondaryText: '版式里的旧副按钮',
  secondaryLink: '/old-secondary',
  note: '版式里的旧说明',
  imageUrl: '/uploads/old.jpg'
}

const banner = {
  id: 14,
  mediaType: 'IMAGE',
  imageUrl: '/uploads/1214/hero-qifei.jpg',
  title: '官网不是展板，是一套会生长的内容资产',
  subtitle: '后台维护的副标题',
  description: '后台维护的描述',
  eyebrow: '企业官网 · AI 内容 · GEO',
  ctaText: '预约一次官网诊断',
  linkUrl: '/contact',
  secondaryCtaText: '看三条交付线',
  secondaryLinkUrl: '/services',
  note: '郑州本地团队 · 支持远程沟通'
}

describe('电影感首屏绑定后台横幅', () => {
  it('绑了 items：图与全部文案取后台横幅，版式里的旧值不再生效', () => {
    const wrapper = mountCinematic({ ...staticCopy, items: [banner] })

    expect(wrapper.find('.pb-cinematic__image').attributes('src')).toBe(banner.imageUrl)
    expect(wrapper.find('.pb-cinematic__title').text()).toBe(banner.title)
    expect(wrapper.find('.pb-cinematic__subtitle').text()).toBe(banner.subtitle)
    expect(wrapper.find('.pb-cinematic__text').text()).toBe(banner.description)
    expect(wrapper.find('.pb-cinematic__eyebrow').text()).toBe(banner.eyebrow)
    expect(wrapper.find('.pb-cinematic__cta').text()).toBe(banner.ctaText)
    expect(wrapper.find('.pb-cinematic__cta--ghost').text()).toBe(banner.secondaryCtaText)
    expect(wrapper.find('.pb-cinematic__note').text()).toBe(banner.note)
  })

  it('绑了 items 但横幅没填可选文案：对应元素不渲染，不回落到版式旧值', () => {
    const minimal = {
      ...banner,
      eyebrow: '',
      secondaryCtaText: '',
      secondaryLinkUrl: '',
      note: ''
    }
    const wrapper = mountCinematic({ ...staticCopy, items: [minimal] })

    expect(wrapper.find('.pb-cinematic__eyebrow').exists()).toBe(false)
    expect(wrapper.find('.pb-cinematic__cta--ghost').exists()).toBe(false)
    expect(wrapper.find('.pb-cinematic__note').exists()).toBe(false)
  })

  it('绑了 items 但后台没有可用图片横幅：整块收起，不拿旧文案顶上', () => {
    const wrapper = mountCinematic({ ...staticCopy, items: [] })

    expect(wrapper.find('.pb-cinematic').exists()).toBe(false)
  })

  it('没绑 items 的存量页面：照旧读静态槽位', () => {
    const wrapper = mountCinematic({ ...staticCopy })

    expect(wrapper.find('.pb-cinematic__title').text()).toBe(staticCopy.title)
    expect(wrapper.find('.pb-cinematic__image').attributes('src')).toBe(staticCopy.imageUrl)
    expect(wrapper.find('.pb-cinematic__eyebrow').text()).toBe(staticCopy.eyebrow)
    expect(wrapper.find('.pb-cinematic__note').text()).toBe(staticCopy.note)
  })
})
