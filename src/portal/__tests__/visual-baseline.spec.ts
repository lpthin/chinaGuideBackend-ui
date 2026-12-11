import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 设计包视觉基线（2026-12-04 河南祈飞官网验收问题沉淀）。
 *
 * 这四条不是某一次验收的补丁，而是以后新增/修改设计包时必须一直成立的约束：
 * 1. 区块标题不挂序号眉标（01/02…），序号只留给有叙事含义的节点（如 .pb-story 章节号）；
 * 2. 首屏与紧随的数字条不靠负 margin 叠压，中间要留呼吸；
 * 3. 尾部 CTA 与页脚是相邻整幅色块，必须换色分层（RGB 距离 ≥ 30），页脚不画分隔线；
 * 4. 配图只用与主题相关的写实生图，禁止抽象航线/几何占位插画（由配图提示词约束，不在本文件）；
 * 5. 版心宽度只有一个来源（.pb-container 的 --portal-section-max-width）；正文列只收窄块内文字，
 *    任何区块都不能把与自己同元素的 .pb-container 再收窄（2026-12 关于页 about/team 宽度不一致）；
 * 6. 五站挂载的设计包必须覆盖页首（.pb-hero / .pb-page-hero）与尾部 CTA，淡底与页面底色同色系——
 *    缺覆盖会退回默认深色渐变/强调色底，奶油底上压出深蓝首屏或冷蓝文字带（2026-12 花间事复盘）。
 */
const raw = readFileSync(resolve(process.cwd(), 'src/portal/blocks/portal-design-packs.less'), 'utf8')
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '')
const blockSource = (name: string) => readFileSync(resolve(process.cwd(), `src/portal/blocks/${name}`), 'utf8')

/** SiteFooterBlock.vue 的默认页脚底色；设计包不覆盖页脚时就是它 */
const DEFAULT_FOOTER_BG = '#1f2937'
const PACK_NAMES = [
  'soft-album',
  'clean-clinic',
  'newsroom',
  'route-map',
  'tech-manual',
  'storybook',
  'care-calm',
  'workshop',
  'bright-pet',
  'flight-path'
]

/** 按设计包根 class 切块，每套只取第一次出现（文件末尾还有按套汇总的共享规则） */
function packBlocks(): Array<{ name: string; body: string }> {
  const re = /\.pbv__frame\.pb-style-([a-z-]+)\s*\{/g
  const hits: Array<{ name: string; index: number; bodyStart: number }> = []
  for (const match of css.matchAll(re)) {
    hits.push({ name: match[1], index: match.index as number, bodyStart: (match.index as number) + match[0].length })
  }
  const blocks: Array<{ name: string; body: string }> = []
  const seen = new Set<string>()
  for (let i = 0; i < hits.length; i += 1) {
    const hit = hits[i]
    if (seen.has(hit.name)) continue
    seen.add(hit.name)
    blocks.push({
      name: hit.name,
      body: css.slice(hit.bodyStart, i + 1 < hits.length ? hits[i + 1].index : css.length)
    })
  }
  return blocks
}

/** 从选择器出现处按大括号配对，取出整条规则的 body（包含嵌套规则） */
function ruleBodies(source: string, selector: RegExp): string[] {
  const bodies: string[] = []
  const pattern = new RegExp(selector.source, selector.flags.includes('g') ? selector.flags : `${selector.flags}g`)
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source)) !== null) {
    const open = source.indexOf('{', match.index)
    if (open < 0) break
    let depth = 0
    let end = open
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      else if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    bodies.push(source.slice(open + 1, end))
    pattern.lastIndex = end + 1
  }
  return bodies
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [0, 2, 4].map(i => Number.parseInt(value.slice(i, i + 2), 16)) as [number, number, number]
}

function rgbDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2)
}

function firstBackground(body: string): string | null {
  const match = body.match(/background:\s*(#[0-9a-fA-F]{6})/)
  return match ? match[1].toLowerCase() : null
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = hexToRgb(hex).map(value => value / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { h: 0, s: 0, l }
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let h: number
  if (max === r) h = ((g - b) / delta + (g < b ? 6 : 0)) * 60
  else if (max === g) h = ((b - r) / delta + 2) * 60
  else h = ((r - g) / delta + 4) * 60
  return { h, s, l }
}

describe('设计包视觉基线', () => {
  const packs = packBlocks()

  it('十套设计包的根 class 都能切出来', () => {
    expect(packs.map(pack => pack.name)).toEqual(PACK_NAMES)
  })

  it('区块标题不挂序号眉标（01/02…）', () => {
    for (const pack of packs) {
      for (const body of ruleBodies(pack.body, /\.pb-section-title\s*\{/g)) {
        expect(body, `${pack.name} 的 .pb-section-title 不应出现计数器`).not.toContain('counter(')
      }
    }
  })

  it('数字条不被负 margin 拉进首屏，也不清零上下留白', () => {
    for (const pack of packs) {
      for (const body of ruleBodies(pack.body, /\.pb-stats\s*\{/g)) {
        expect(body, `${pack.name} 的 .pb-stats 不应使用负 margin`).not.toMatch(/margin(?:-top|-bottom)?:\s*-/)
        expect(body, `${pack.name} 的 .pb-stats 不应把 padding 清零`).not.toMatch(/padding:\s*0\s*;/)
      }
    }
  })

  it('尾部 CTA 与页脚必须换色分层，页脚不画分隔线', () => {
    for (const pack of packs) {
      const ctaBodies = ruleBodies(pack.body, /\.pb-cta\s*\{/g)
      if (ctaBodies.length === 0) continue

      const ctaBg = firstBackground(ctaBodies[0])
      const footerBodies = ruleBodies(pack.body, /\.pb-footer\s*\{/g)
      const footerBg = footerBodies.length > 0 ? firstBackground(footerBodies[0]) : DEFAULT_FOOTER_BG
      expect(ctaBg, `${pack.name} 的 CTA 应有明确底色`).not.toBeNull()
      expect(footerBg, `${pack.name} 的页脚应有明确底色`).not.toBeNull()

      const distance = rgbDistance(ctaBg as string, footerBg as string)
      expect(distance, `${pack.name} 的 CTA 与页脚同色或太接近（RGB 距离 ${distance.toFixed(1)}）`).toBeGreaterThanOrEqual(30)

      for (const body of footerBodies) {
        const borderTops = [...body.matchAll(/border-top:\s*([^;]+);/g)].map(match => match[1].trim())
        for (const value of borderTops) {
          expect(value, `${pack.name} 的页脚不应画分隔线`).toBe('none')
        }
      }
    }
  })
})

/**
 * 第 6 条的代码侧契约（2026-12 花间事「深蓝首屏 + 冷蓝文字带」复盘）。
 *
 * 这套站是奶油绘本风，但 storybook 包当时没有写 .pb-hero，首页首屏直接落回 HeroBlock
 * 的默认深海军蓝渐变；同一页的文字带又用了 #eef6ff 的冷蓝淡底。两处都不在包内，
 * 所以光靠看页面永远修不干净。把「五站实际挂载的包 × 已经出现的页首区块」和
 * 「淡底必须与页面底色同色系」钉成断言，下一套包漏写时测试先红。
 */
describe('设计包页首与淡底配色基线', () => {
  const packs = packBlocks()

  /** 五站（1375-1379）实际挂载的包，以及这些站已经出现的页首/尾部整幅区块 */
  const ACTIVE_SITE_COVERAGE: Record<string, Array<'hero' | 'page-hero' | 'cta'>> = {
    'soft-album': ['page-hero', 'cta'],
    'clean-clinic': ['hero', 'page-hero', 'cta'],
    storybook: ['hero', 'page-hero', 'cta'],
    'care-calm': ['hero', 'page-hero', 'cta'],
    'bright-pet': ['page-hero', 'cta']
  }

  it('挂载包都覆盖了页首与尾部区块，不退回默认深色/强调色底', () => {
    for (const [name, blocks] of Object.entries(ACTIVE_SITE_COVERAGE)) {
      const body = packs.find(pack => pack.name === name)?.body ?? ''
      expect(body, `缺少设计包 ${name}`).not.toBe('')
      for (const block of blocks) {
        expect(body, `${name} 缺 .pb-${block} 覆盖，页面会退回默认深色/强调色底`).toMatch(
          new RegExp(`\\.pb-${block}\\s*\\{`)
        )
      }
    }
  })

  it('淡底与页面底色保持同一色系，奶油底不再压蓝色块', () => {
    for (const pack of packs) {
      const sectionBody = ruleBodies(pack.body, /\.pb-section\s*\{/g)[0]
      if (!sectionBody) continue
      const base = firstBackground(sectionBody)
      const muted = firstBackground(ruleBodies(sectionBody, /&--muted\s*\{/g)[0] ?? '')
      if (!base || !muted) continue

      const baseHsl = hexToHsl(base)
      const mutedHsl = hexToHsl(muted)
      // 白纸、浅灰这类近中性底色不参与色相判断
      if (baseHsl.s < 0.12 || mutedHsl.s < 0.12) continue

      const gap = Math.min(Math.abs(baseHsl.h - mutedHsl.h), 360 - Math.abs(baseHsl.h - mutedHsl.h))
      expect(
        gap,
        `${pack.name} 的淡底 ${muted} 与底色 ${base} 色相差 ${gap.toFixed(0)}°，冷暖割裂`
      ).toBeLessThanOrEqual(60)
    }
  })
})

/**
 * 第 5 条的代码侧契约（2026-12 关于页 about-rich / team-grid 版心错位）。
 *
 * 光修 AboutRichBlock 里那一条 max-width 只能修好这一次：以后谁再给区块容器加个宽度、
 * 或者两个区块各自写死列宽，页面又会错。所以把「版心宽度唯一来源」钉成断言：
 * 与 .pb-container 同一元素上的类不得声明 max-width；要收窄可读性，只收窄块内文字。
 */
describe('版心宽度唯一来源基线', () => {
  const tokens = readFileSync(resolve(process.cwd(), 'src/styles/portal-tokens.less'), 'utf8')
  const container = readFileSync(resolve(process.cwd(), 'src/portal/blocks/portal-blocks.less'), 'utf8')
  const about = blockSource('AboutRichBlock.vue')
  const faq = blockSource('FaqAccordionBlock.vue')
  const band = blockSource('TextBandBlock.vue')
  const contact = blockSource('ContactBlock.vue')
  const blocksDir = resolve(process.cwd(), 'src/portal/blocks')

  it('正文列宽只有一个来源', () => {
    const defs = [...tokens.matchAll(/--portal-text-column:\s*(\d+)px/g)]
    expect(defs.length, '--portal-text-column 只能在 portal-tokens.less 定义一次').toBe(1)
    expect(Number(defs[0][1]), '正文列宽应为 860px').toBe(860)
    expect(tokens).toMatch(/-\-portal-spacing-scale:\s*1;/)
  })

  it('版心宽度也只有 .pb-container 一个来源', () => {
    expect(container, '.pb-container 应按主题版心宽度收敛').toMatch(
      /\.pb-container\s*\{[^{}]*?max-width:\s*var\(--portal-section-max-width\)/
    )
  })

  it('任何区块都不得给与 pb-container 同元素的类声明 max-width', () => {
    const violations: string[] = []
    for (const file of readdirSync(blocksDir).filter(name => name.endsWith('.vue'))) {
      const source = readFileSync(resolve(blocksDir, file), 'utf8')
      const sectionContainer = /<section[^>]*class="[^"]*\bpb-section\b[^"]*"[\s\S]*?<div class="pb-container(?:\s+([^"]+))?"/g
      for (const match of source.matchAll(sectionContainer)) {
        for (const className of (match[1] ?? '').trim().split(/\s+/).filter(Boolean)) {
          const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          // [^{}] 保证只看类自身这一层声明，嵌套的 &__text / &__desc 不算
          const own = new RegExp(`\\.${escaped}\\s*\\{[^{}]*?max-width\\s*:`)
          if (own.test(source)) {
            violations.push(`${file}: .${className} 与 pb-container 同一元素，却声明了 max-width`)
          }
        }
      }
    }
    expect(violations, '版心会被缩窄并居中，标题左边缘与相邻区块错位').toEqual([])
  })

  it('正文列只收窄块内文字，标题仍贴版心', () => {
    expect(about, 'about 段落应取正文列宽').toMatch(/&__p\s*\{[\s\S]*?max-width:\s*var\(--portal-text-column\)/)
    expect(faq, 'FAQ 列表应取正文列宽').toMatch(/\.pb-faq\s*\{[^{}]*?max-width:\s*var\(--portal-text-column\)/)
    expect(band, 'text-band 正文应取正文列宽').toMatch(/&__text\s*\{[\s\S]*?max-width:\s*var\(--portal-text-column\)/)
    expect(contact, '联系说明应取正文列宽').toMatch(/&__desc\s*\{[\s\S]*?max-width:\s*var\(--portal-text-column\)/)
  })

  it('联系区块不再把标题包进窄容器', () => {
    expect(contact, '标题必须与相邻区块同一左边缘').not.toContain('pb-contact__intro')
    expect(contact).toContain('<div v-if="heading" class="pb-section-header">')
  })
})

/**
 * 首屏高度契约（2026-12 首屏溢出复盘）。
 *
 * 全屏首屏必须按「视口高 − 页头高」伸缩：写死 620/760px 地板，或只写 100vh 不减页头，
 * 在矮屏/横屏都会把首屏底部顶出一截。静态契约只钉模板写法，真渲染结果由
 * scripts/e2e/check-first-screen.mjs 在多视口矩阵里量（生成后自动验收）。
 */
describe('设计包首屏高度基线', () => {
  const packs = packBlocks()
  const FIRST_SCREEN_RULES = [/\.pb-hero\s*\{/g, /\.pb-cinematic\s*\{/g, /\.pb-banner\s*\{/g]

  it('设计包首屏高度必须带视口上限，矮屏可收缩', () => {
    const violations: string[] = []
    for (const pack of packs) {
      for (const selector of FIRST_SCREEN_RULES) {
        for (const body of ruleBodies(pack.body, selector)) {
          for (const match of body.matchAll(/min-height:\s*([^;]+);/g)) {
            const value = match[1].trim()
            // 0 是区块内部元素在矮屏档里主动归零，不算地板
            if (value === '0' || value === 'none') continue
            if (value.includes('calc(100svh - var(--pb-header-h, 68px))')) continue
            violations.push(`${pack.name}: min-height: ${value}`)
          }
        }
      }
    }
    expect(
      violations,
      '首屏写死 px 地板或不减页头，矮屏/横屏会把首屏底部顶出一屏'
    ).toEqual([])
  })

  it('全屏组件高度都用视口高减页头', () => {
    expect(blockSource('CinematicHeroBlock.vue')).toMatch(
      /min-height:\s*calc\(100svh - var\(--pb-header-h, 68px\)\)/
    )
    expect(blockSource('BannerCarouselBlock.vue')).toMatch(
      /min-height:\s*calc\(100svh - var\(--pb-header-h, 68px\)\)/
    )
  })
})
