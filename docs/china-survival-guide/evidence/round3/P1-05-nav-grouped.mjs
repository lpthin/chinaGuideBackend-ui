// GAP-P1-05 验收证据：一级导航收敛为分组下拉（桌面 + 移动）
import { chromium } from 'playwright'

const BASE = 'http://127.0.0.1:5190'
const SITE = 'brief-1690-a2-c2'
const OUT = 'E:/qoder/chinaGuideBackend-ui/docs/china-survival-guide/evidence/round3'

const browser = await chromium.launch({ headless: true, channel: 'chrome' })

async function collect(viewport, tag) {
  const ctx = await browser.newContext({ viewport, locale: 'en-US' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
  await page.goto(`${BASE}/?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.waitForTimeout(1000)

  const top = await page.evaluate(() => {
    const nav = document.querySelector('.pb-header__nav')
    return {
      links: Array.from(nav.querySelectorAll(':scope > .pb-header__link')).map(a => a.textContent.trim()),
      groups: Array.from(nav.querySelectorAll(':scope > .pb-header__group')).map(g => ({
        label: g.querySelector('.pb-header__group-btn').textContent.trim(),
        items: Array.from(g.querySelectorAll('.pb-header__link--sub')).map(a => a.textContent.trim())
      })),
      grouped: nav.classList.contains('pb-header__nav--grouped'),
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth
    }
  })

  if (viewport.width > 900) {
    // 点开 Guides，确认下拉真的展开且能点到模块页
    const btn = page.locator('.pb-header__group-btn', { hasText: 'Guides' }).first()
    await btn.click()
    await page.waitForTimeout(400)
    const panelOpen = await page.locator('.pb-header__group--open .pb-header__group-panel').first().isVisible()
    const firstSub = page.locator('.pb-header__group--open .pb-header__link--sub').first()
    const firstSubHref = await firstSub.evaluate(a => a.getAttribute('href'))
    await page.screenshot({ path: `${OUT}/P1-05-nav-grouped-${tag}.png`, fullPage: false })
    return { ...top, panelOpen, firstSubHref, errors }
  }

  // 移动端：打开汉堡菜单，确认分组标题与二级项都在
  await page.locator('.pb-header__toggle').click()
  await page.waitForTimeout(400)
  const mobile = await page.evaluate(() => ({
    groupLabels: Array.from(document.querySelectorAll('.pb-header__mobile-group')).map(e => e.textContent.trim()),
    items: Array.from(document.querySelectorAll('.pb-header__mobile-link')).length
  }))
  await page.screenshot({ path: `${OUT}/P1-05-nav-grouped-${tag}.png`, fullPage: false })
  await ctx.close()
  return { ...top, mobile, errors }
}

const desktop = await collect({ width: 1440, height: 900 }, 'desktop')
const mobile = await collect({ width: 375, height: 667 }, 'mobile-375')

const fs = await import('fs')
fs.writeFileSync(`${OUT}/P1-05-nav-grouped.json`, JSON.stringify({ desktop, mobile }, null, 2))
console.log(JSON.stringify({ desktop, mobile }, null, 2))
await browser.close()
