import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 设计包的样式真相只在 portal-design-packs.less 里长出来（Spec §6.1）：
 * theme_json 的枚举值最终要真的有一支 CSS 分支，否则访客页挂上 class 也只是默认皮肤。
 *
 * 这里钉两件事：
 * 1) 第 10 套 flight-path 的分支存在，且带自己的首屏航线；
 * 2) 分支里的动效有 prefers-reduced-motion 收口——动效再轻，也不能绕过平台的减弱动效守卫。
 */
const css = readFileSync(resolve(process.cwd(), 'src/portal/blocks/portal-design-packs.less'), 'utf8')

describe('flight-path 设计包样式', () => {
  it('有独立的根 class 分支与首屏航线', () => {
    expect(css).toContain('.pbv__frame.pb-style-flight-path')
    expect(css).toContain('animation: fp-route-in')
  })

  it('首屏深色、尾部 CTA 浅色、页脚更深，三段明确分层', () => {
    expect(css).toContain('background: #0b1f3a')
    expect(css).toContain('background: #eef5fa')
    expect(css).toContain('background: #071a30')
    expect(css).toContain('background: #1664ff')
  })

  it('有 prefers-reduced-motion 守卫，关掉动效后航线仍完整显示', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
    expect(css).toContain('.pb-cinematic::after')
  })
})
