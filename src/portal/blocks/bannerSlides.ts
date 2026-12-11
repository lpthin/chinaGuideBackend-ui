/**
 * 横幅组件族共用的取数：后台「首页横幅」的一份内容，三种版式（轮播 / 整屏 / 视频）都读它。
 *
 * 这里只做「字段名收敛 + 可用性过滤」，不写任何兜底文案——文案兜底是各版式自己的事
 * （banner-hero 会用服务端补进来的 heroData 槽位，轮播不会）。
 */
import type { BlockProps, Item } from './types'
import { field, list } from './types'

export interface BannerSlide {
  id: string
  mediaType: 'IMAGE' | 'VIDEO'
  image: string
  video: string
  poster: string
  title: string
  subtitle: string
  description: string
  /** 眉标：三种横幅版式都读 */
  eyebrow: string
  /** 首屏版式专属的两处补充文案：其他版式不读 */
  secondaryCtaText: string
  secondaryLink: string
  note: string
  link: string
  ctaText: string
}

/** 只返回「这一屏真能画出来」的横幅：图片要有图，视频要有视频地址 */
export function bannerSlides(blockProps: BlockProps | undefined | null): BannerSlide[] {
  return list(blockProps, 'items')
    .map(mapSlide)
    .filter(slide => (slide.mediaType === 'VIDEO' ? slide.video : slide.image))
}

export function mapSlide(item: Item): BannerSlide {
  const isVideo = field(item, 'mediaType').toUpperCase() === 'VIDEO'
  const image = field(item, 'imageUrl', 'image', 'coverImage')
  return {
    id: field(item, 'id') || field(item, 'videoUrl', 'video') || image,
    mediaType: isVideo ? 'VIDEO' : 'IMAGE',
    image,
    video: isVideo ? field(item, 'videoUrl', 'video') : '',
    poster: field(item, 'posterUrl', 'poster') || image,
    title: field(item, 'title'),
    subtitle: field(item, 'subtitle'),
    description: field(item, 'description'),
    eyebrow: field(item, 'eyebrow'),
    secondaryCtaText: field(item, 'secondaryCtaText'),
    secondaryLink: field(item, 'secondaryLinkUrl', 'secondaryLink'),
    note: field(item, 'note'),
    link: field(item, 'linkUrl', 'link'),
    ctaText: field(item, 'ctaText')
  }
}
