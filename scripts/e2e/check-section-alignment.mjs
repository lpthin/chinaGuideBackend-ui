// 生成后渲染巡检：区块标题列对齐（2026-12 关于页「联系我们」左突事故）。
//
// 静态契约测试（src/portal/__tests__/visual-baseline.spec.ts）只能保证 CSS 写法没退回去，
// 查不出「这一页实际渲染出来两列错位」——设计包、页面覆盖、容器宽度都可能让最终像素变样。
// 这里真的打开生成后的门户页，量 .pb-contact 与 .pb-band 两个标题的左边缘，差超过 2px 就红灯。
//
// 用法：
//   node scripts/e2e/check-section-alignment.mjs
//   环境变量：PORTAL_BASE_URL（默认 http://localhost:5190）
//            PORTAL_SITE（默认 henan-qifei）
//            PORTAL_ALIGN_PAGES（默认 /,/about,/contact,/services）
//            PORTAL_ALIGN_TOLERANCE（默认 2，像素）
//            PORTAL_ALIGN_REQUIRED=1（前端不可达时把跳过当失败，夜间任务用）
//
// 页面上没有同时出现这两个区块时该页跳过；全部页面都无法比较则判失败，
// 防止选择器或区块被改名后巡检悄悄变成永绿。

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = (process.env.PORTAL_BASE_URL || 'http://localhost:5190').replace(/\/$/, '')
const SITE = process.env.PORTAL_SITE || 'henan-qifei'
const PAGES = (process.env.PORTAL_ALIGN_PAGES || '/,/about,/contact,/services').split(',').map(p => p.trim()).filter(Boolean)
const TOLERANCE = Number(process.env.PORTAL_ALIGN_TOLERANCE || 2)
const REQUIRED = process.env.PORTAL_ALIGN_REQUIRED === '1'
const REPORT_DIR = process.env.E2E_REPORT_DIR || 'e2e-out'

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

/** 取某个标题可见时的左边缘；没有这个标题就返回 null */
async function titleLeft(page, selector) {
  const locator = page.locator(selector).first()
  if ((await locator.count()) === 0) return null
  const box = await locator.boundingBox()
  return box ? Math.round(box.x * 10) / 10 : null
}

async function waitPortalReady(page) {
  // 门户数据来自公开读口：先等页面根挂载，再给数据留一小段时间；等不到区块就按「该页没有」处理
  await page.waitForSelector('.portal-dynamic-page, .pbv__frame', { timeout: 15000 })
  await page.waitForTimeout(1200)
}

async function checkPage(browser, path) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const url = `${BASE}${path}${path.includes('?') ? '&' : '?'}site=${encodeURIComponent(SITE)}`
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await waitPortalReady(page)

    const bandX = await titleLeft(page, '.pb-band .pb-section-title:visible')
    const contactX = await titleLeft(page, '.pb-contact .pb-section-title:visible')

    if (bandX === null || contactX === null) {
      const missing = [bandX === null ? '.pb-band' : null, contactX === null ? '.pb-contact' : null]
        .filter(Boolean)
        .join(' / ')
      return { path, status: 'skipped', reason: `页面上没有 ${missing} 的标题，无法比较` }
    }

    const diff = Math.round(Math.abs(contactX - bandX) * 10) / 10
    const pass = diff <= TOLERANCE
    return {
      path,
      status: pass ? 'pass' : 'fail',
      bandX,
      contactX,
      diff,
      reason: pass ? '' : `联系区块标题左边缘 ${contactX} 与文字段落 ${bandX} 相差 ${diff}px（容差 ${TOLERANCE}px）`
    }
  } catch (error) {
    return { path, status: 'fail', reason: `页面打不开或渲染失败：${error.message}` }
  } finally {
    await page.close()
  }
}

async function main() {
  if (!(await probe())) {
    const message = `前端 ${BASE} 不可达，跳过渲染巡检`
    console.warn(message)
    process.exit(REQUIRED ? 1 : 0)
  }

  const { chromium } = await loadPlaywright()
  const browser = await launchBrowser(chromium)
  let compared = 0
  const results = []
  try {
    for (const path of PAGES) {
      const result = await checkPage(browser, path)
      results.push(result)
      if (result.status === 'skipped') {
        console.log(`SKIP  ${result.path}  ${result.reason}`)
      } else {
        compared += 1
        const detail = `band=${result.bandX} contact=${result.contactX} diff=${result.diff}px`
        if (result.status === 'pass') console.log(`PASS  ${result.path}  ${detail}`)
        else console.log(`FAIL  ${result.path}  ${detail}  ${result.reason}`)
      }
    }
  } finally {
    await browser.close()
  }

  const failed = results.filter(result => result.status === 'fail')
  mkdirSync(REPORT_DIR, { recursive: true })
  const reportPath = join(REPORT_DIR, 'section-alignment.json')
  writeFileSync(reportPath, JSON.stringify({ base: BASE, site: SITE, tolerance: TOLERANCE, results }, null, 2))
  console.log(`报告：${reportPath}`)

  if (failed.length > 0) process.exit(1)
  if (compared === 0) {
    console.error('所有页面都没有可比较的两类区块：请检查站点/页面配置或区块选择器是否被改名')
    process.exit(1)
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
