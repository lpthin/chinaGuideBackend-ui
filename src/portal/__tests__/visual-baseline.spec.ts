import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 设计包视觉基线（2026-12-04 河南祈飞官网验收问题沉淀）。
 *
 * 这四条不是某一次验收的补丁，而是以后新增/修改设计包时必须一直成立的约束：
 * 1. 区块标题不挂序号眉标（01/02…），序号只留给有叙事含义的节点（如 .pb-story 章节号）；
 * 2. 首屏与紧随的数字条不靠负 margin 叠压，中间要留呼吸；
 * 3. 尾部 CTA 与页脚是相邻整幅色块，必须换色分层（RGB 距离 ≥ 30），页脚不画分隔线；
 * 4. 配图只用与主题相关的写实生图，禁止抽象航线/几何占位插画（由配图提示词约束，不在本文件）。
 */
const raw = readFileSync(resolve(process.cwd(), 'src/portal/blocks/portal-design-packs.less'), 'utf8')
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '')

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
