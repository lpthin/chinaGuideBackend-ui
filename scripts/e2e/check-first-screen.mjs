// 生成后首屏巡检：任何分辨率下首屏必须完整落在一屏内，且不许横向滚动。
//
// 背景（2026-12 河南祈飞官网验收）：全屏 hero 没减页头高度、设计包写死 620/760px 地板、
// 窄屏把首屏切成「图带 + 文案卡」堆叠，都会让首屏底部多出一截——这类问题只有真浏览器量像素才算数。
//
// 这个脚本是「生成后的自动验收」：新站生成完成 / 夜间任务跑一遍，不达标直接红灯，
// 不再靠人工截图逐个分辨率发现。静态契约（visual-baseline.spec.ts / block-motion.spec.ts）
// 守的是模板写法，这里守的是最终渲染结果，两层互补。
//
// 用法：
//   node scripts/e2e/check-first-screen.mjs
//   环境变量：PORTAL_BASE_URL（默认 http://localhost:5190）
//            PORTAL_SITE（默认 henan-qifei）
//            PORTAL_FIRST_SCREEN_PAGES（默认 /,/about,/services,/contact）
//            PORTAL_FIRST_SCREEN_TOLERANCE（默认 1，像素）
//            PORTAL_FIRST_SCREEN_REQUIRED=1（前端不可达时把跳过当失败，夜间任务用）
//
// 判据（每个视口单独量）：
//   1. 首屏区块（.pb-hero / .pb-cinematic / .pb-banner）底部 ≤ 视口高 + 容差；
//   2. 横向无溢出：scrollWidth ≤ clientWidth + 容差；
//   3. __actions 里的按钮/标签成组同水平线（中心线差 ≤ 3px）。
// 页面上没有首屏区块时该页/该视口跳过；全部都没量到则判失败，
// 防止区块选择器被改名后巡检悄悄变成永绿。

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = (process.env.PORTAL_BASE_URL || 'http://localhost:5190').replace(/\/$/, '')
const SITE = process.env.PORTAL_SITE || 'henan-qifei'
const PAGES = (process.env.PORTAL_FIRST_SCREEN_PAGES || '/,/about,/services,/contact')
  .split(',').map(page => page.trim()).filter(Boolean)
const TOLERANCE = Number(process.env.PORTAL_FIRST_SCREEN_TOLERANCE || 1)
const ACTION_TOLERANCE = 3
const REQUIRED = process.env.PORTAL_FIRST_SCREEN_REQUIRED === '1'
const REPORT_DIR = process.env.E2E_REPORT_DIR || 'e2e-out'

/** 桌面宽屏 / 常见笔记本 / 手机竖屏 / 手机横屏：覆盖改版时踩过的每一种首屏塌陷 */
const VIEWPORTS = [
  { name: '1920×1080', width: 1920, height: 1080 },
  { name: '1440×900', width: 1440, height: 900 },
  { name: '1366×768', width: 1366, height: 768 },
  { name: '1280×720', width: 1280, height: 720 },
  { name: '390×844', width: 390, height: 844 },
  { name: '375×667', width: 375, height: 667 },
  { name: '844×390', width: 844, height: 390 }
]

async function loadPlaywright() {
  try {
    return await import('playwright')
  } catch {
    return await import('@playwright/test')
  }
}

async function launchBrowser(chromium) {
  // 本机只用真实 Chrome（Playwright 自带浏览器不一定装过）；CI 里装了 chromium 就退回去
  const channel = process.env.E2E_CHANNEL
  if (channel !== 'none') {
    try {
      return await chromium.launch({ channel: channel || 'chrome' })
    } catch {
      if (channel) throw new Error(`指定的浏览器通道 ${channel} 起不来`)
    }
  }
  return chromium.launch()
}

async function probe() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(5000) })
    return res.ok || res.status < 500
  } catch {
    return false
  }
}

async function waitPortalReady(page) {
  await page.waitForSelector('.portal-dynamic-page, .pbv__frame', { timeout: 15000 })
  await page.waitForTimeout(1200)
}

/** 量首屏区块、横向溢出与按钮组水平线；放 page.evaluate 里是为了拿到真实布局像素 */
function measureFirstScreen() {
  const root = document.scrollingElement || document.documentElement
  const viewportWidth = document.documentElement.clientWidth
  const viewportHeight = window.innerHeight
  const overflowX = Math.max(0, Math.round((root.scrollWidth - viewportWidth) * 10) / 10)
  const frame = document.querySelector('.pbv__frame') || document.body
  // 预览态顶部可能有身份条（reviewToken 提示），不属于站点自身首屏；
  // 以 frame 顶部为基准量，站点首屏才不会被身份条整体下移而误判溢出。
  const frameTop = Math.round(frame.getBoundingClientRect().top * 10) / 10
  const visible = el => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return !(style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0)
  }

  // 首屏区块 = 文档顺序里第一个可见的 hero/cinematic/banner；
  // 它在文档流里排在页头之后，相对 frame 顶部的底部直接对 innerHeight 比即可（页头高度已占掉）
  const hero = Array.from(frame.querySelectorAll('.pb-hero, .pb-cinematic, .pb-banner, .pb-page-hero'))
    .find(visible) || null
  let heroInfo = null
  if (hero) {
    const rect = hero.getBoundingClientRect()
    heroInfo = {
      className: (typeof hero.className === 'string' ? hero.className : '').trim().split(/\s+/)[0] || 'hero',
      top: Math.round(rect.top * 10) / 10,
      bottom: Math.round(rect.bottom * 10) / 10,
      height: Math.round(rect.height * 10) / 10
    }
  }

  // 按钮/标签组：同一行容器里的控件中心线必须对齐（错位超过 3px 就是「不在一个水平线上」）
  const actionRows = []
  for (const box of hero ? hero.querySelectorAll('[class*="__actions"]') : []) {
    if (!visible(box)) continue
    const controls = Array.from(box.querySelectorAll('a, button')).filter(visible)
    if (controls.length < 2) continue
    const centers = controls.map(el => {
      const rect = el.getBoundingClientRect()
      return Math.round((rect.top + rect.height / 2) * 10) / 10
    })
    actionRows.push({
      className: (typeof box.className === 'string' ? box.className : '').trim().split(/\s+/)[0] || 'actions',
      controls: controls.length,
      minCenter: Math.min(...centers),
      maxCenter: Math.max(...centers),
      spread: Math.round((Math.max(...centers) - Math.min(...centers)) * 10) / 10
    })
  }

  return { viewportWidth, viewportHeight, overflowX, frameTop, hero: heroInfo, actionRows }
}

async function checkPage(browser, path) {
  const page = await browser.newPage({ viewport: VIEWPORTS[1] })
  const url = `${BASE}${path}${path.includes('?') ? '&' : '?'}site=${encodeURIComponent(SITE)}`
  const results = []
  try {
    // 入场位移会让首屏元素停在 translateY(...) 上，量静止版式才和访客最终看到的一致
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await waitPortalReady(page)

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      // 容器查询/媒体查询按新视口重排，等一帧再量
      await page.waitForTimeout(350)
      const data = await page.evaluate(measureFirstScreen)
      const problems = []
      if (data.overflowX > TOLERANCE) {
        problems.push(`横向溢出 ${data.overflowX}px（视口 ${data.viewportWidth}px）`)
      }
      if (data.hero && data.hero.bottom - data.frameTop > data.viewportHeight + TOLERANCE) {
        problems.push(`首屏「${data.hero.className}」底部 ${data.hero.bottom}px（站点顶 ${data.frameTop}px），超出站点首屏 ${Math.round((data.hero.bottom - data.frameTop - data.viewportHeight) * 10) / 10}px`)
      }
      for (const row of data.actionRows) {
        if (row.spread > ACTION_TOLERANCE) {
          problems.push(`「${row.className}」${row.controls} 个控件中心线相差 ${row.spread}px（容差 ${ACTION_TOLERANCE}px）`)
        }
      }
      // 没有首屏区块也照样量横向溢出：溢出是任何页面都不该有的失败，不能借「没有 hero」跳过
      results.push({
        viewport: viewport.name,
        viewportHeight: viewport.height,
        status: problems.length ? 'fail' : (!data.hero ? 'skipped' : 'pass'),
        overflowX: data.overflowX,
        hero: data.hero,
        actionRows: data.actionRows,
        problems
      })
    }
  } catch (error) {
    return [{ path, viewport: '-', status: 'fail', problems: [`页面打不开或渲染失败：${error.message}`] }]
  } finally {
    await page.close()
  }
  return results.map(result => ({ path, ...result }))
}

async function main() {
  if (!(await probe())) {
    const message = `前端 ${BASE} 不可达，跳过首屏巡检`
    console.warn(message)
    process.exit(REQUIRED ? 1 : 0)
  }

  const { chromium } = await loadPlaywright()
  const browser = await launchBrowser(chromium)
  const all = []
  try {
    for (const path of PAGES) {
      const results = await checkPage(browser, path)
      all.push(...results)
      for (const result of results) {
        if (result.status === 'skipped') {
          console.log(`SKIP  ${result.path}  ${result.viewport}  页面上没有可见的首屏区块`)
          continue
        }
        const detail = result.hero
          ? `hero=${result.hero.className} bottom=${result.hero.bottom} vh=${result.viewportHeight} overflowX=${result.overflowX}`
          : `overflowX=${result.overflowX}`
        if (result.status === 'pass') console.log(`PASS  ${result.path}  ${result.viewport}  ${detail}`)
        else console.log(`FAIL  ${result.path}  ${result.viewport}  ${detail}  ${result.problems.join('；')}`)
      }
    }
  } finally {
    await browser.close()
  }

  const failed = all.filter(result => result.status === 'fail')
  const compared = all.filter(result => result.status !== 'skipped')
  mkdirSync(REPORT_DIR, { recursive: true })
  const reportPath = join(REPORT_DIR, 'first-screen.json')
  writeFileSync(reportPath, JSON.stringify({ base: BASE, site: SITE, tolerance: TOLERANCE, results: all }, null, 2))
  console.log(`报告：${reportPath}`)

  if (failed.length > 0) process.exit(1)
  if (compared.length === 0) {
    console.error('所有页面/viewport 都没有可见的首屏区块：请检查站点/页面配置或区块选择器是否被改名')
    process.exit(1)
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
