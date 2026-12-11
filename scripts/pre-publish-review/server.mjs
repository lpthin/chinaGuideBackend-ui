// 发布前渲染审核服务（P0）
//
// 后端在「点发布」时把一张签名草稿预览地址交给这里，由真实 Chrome 打开、量像素、回问题清单。
// 规则集：
//   PR-R01  同一页区块版心对齐：所有 .pb-section .pb-container 左边缘差 ≤ 2px——拦级
//   PR-R02  页脚分层：页脚不被上一区块压住；有尾部 CTA 时两区块底色要分得开——影子，只提醒
//   PR-R03  横向溢出 / 相邻区块纵向重叠（桌面与手机两个视口）——影子，只提醒
//   PR-R04  图片运行时加载失败（naturalWidth=0）——影子，只提醒
//   PR-R05  正文文字对比度（正文 < 4.5:1、大字 < 3:1）——影子，只提醒
//   PR-R06  首屏完整落在一屏内：多视口量首屏底部、横向溢出、同组按钮水平线——拦级
// PR-R01 在静态测试里只能保证 CSS 写法没退化，量不出容器被区块缩窄/覆盖导致的真实错位，
// 所以只有真浏览器算数。P1 新增的四条先跑影子模式：只记录、只提醒，不参与发布拦截。
//
// 启动：
//   REVIEW_TOKEN=xxx node scripts/pre-publish-review/server.mjs
// 环境变量：
//   REVIEW_PORT（默认 7071）
//   REVIEW_TOKEN（设置后请求必须带 X-Review-Token；不设则只允许本机调用）
//   REVIEW_ALLOWED_BASE（默认 http://localhost:5190，只允许审这个源的预览地址）
//   REVIEW_PUBLIC_BASE_URL（截图证据对后端/前端可见的地址，默认 http://127.0.0.1:$REVIEW_PORT）
//   E2E_CHANNEL（默认 chrome；设为 none 则用 Playwright 自带 chromium）
//   REVIEW_ARTIFACT_DIR（截图目录，默认 scripts/pre-publish-review/artifacts）

import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const HERE = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.REVIEW_PORT || 7071)
const TOKEN = (process.env.REVIEW_TOKEN || '').trim()
const ALLOWED_ORIGIN = originOf(process.env.REVIEW_ALLOWED_BASE || 'http://localhost:5190')
const ARTIFACT_DIR = process.env.REVIEW_ARTIFACT_DIR || join(HERE, 'artifacts')
const CHANNEL = process.env.E2E_CHANNEL || 'chrome'
const ALIGN_TOLERANCE = Number(process.env.REVIEW_ALIGN_TOLERANCE || 2)
const OVERFLOW_TOLERANCE = Number(process.env.REVIEW_OVERFLOW_TOLERANCE || 2)
const OVERLAP_TOLERANCE = Number(process.env.REVIEW_OVERLAP_TOLERANCE || 4)
/** 尾部 CTA 与页脚底色的最小 RGB 距离：低于它就是「两块同色，看不出换了层」 */
const CTA_FOOTER_MIN_RGB_GAP = Number(process.env.REVIEW_CTA_FOOTER_MIN_RGB_GAP || 30)
const MOBILE_VIEWPORT = { width: 390, height: 844 }
const DEFAULT_VIEWPORT = { width: 1440, height: 1000 }
/** 首屏巡检矩阵：宽屏、常见笔记本、手机竖屏与横屏；改版踩过的每一种首屏塌陷都要覆盖 */
const FIRST_SCREEN_VIEWPORTS = [
  { name: '1920×1080', width: 1920, height: 1080 },
  { name: '1440×900', width: 1440, height: 900 },
  { name: '1366×768', width: 1366, height: 768 },
  { name: '390×844', width: 390, height: 844 },
  { name: '375×667', width: 375, height: 667 },
  { name: '844×390', width: 844, height: 390 }
]
const FIRST_SCREEN_TOLERANCE = Number(process.env.REVIEW_FIRST_SCREEN_TOLERANCE || 1)
const ACTION_ALIGN_TOLERANCE = Number(process.env.REVIEW_ACTION_ALIGN_TOLERANCE || 3)

const RULE_IDS = ['PR-R01', 'PR-R02', 'PR-R03', 'PR-R04', 'PR-R05', 'PR-R06']
/** 影子规则：产出 severity=warn 的问题，后端发布闸只认 blocking，所以永不拦发布 */
const SHADOW_RULE_IDS = new Set(['PR-R02', 'PR-R03', 'PR-R04', 'PR-R05'])

mkdirSync(ARTIFACT_DIR, { recursive: true })

async function loadPlaywright() {
  try {
    return await import('playwright')
  } catch {
    return await import('@playwright/test')
  }
}

async function launchBrowser(chromium) {
  if (CHANNEL !== 'none') {
    try {
      return await chromium.launch({ channel: CHANNEL })
    } catch (error) {
      throw new Error(`浏览器通道 ${CHANNEL} 起不来：${error.message}`)
    }
  }
  return chromium.launch()
}

function originOf(raw) {
  try {
    const url = new URL(raw)
    return url.origin
  } catch {
    return null
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function authorized(req) {
  if (!TOKEN) {
    // 没配令牌时只允许本机：避免一个空配置的服务暴露到内网后被任意调用
    const remote = req.socket.remoteAddress || ''
    return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  }
  return (req.headers['x-review-token'] || '').toString() === TOKEN
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', chunk => {
      raw += chunk
      if (raw.length > 1024 * 1024) {
        reject(new Error('请求体过大'))
        req.destroy()
      }
    })
    req.on('end', () => resolve(raw))
    req.on('error', reject)
  })
}

async function waitPortalReady(page) {
  await page.waitForSelector('.portal-dynamic-page, .pbv__frame', { timeout: 20000 })
  // 门户数据来自公开读口：根挂载后再给数据一点时间，等不到区块就按「该页没有」处理
  await page.waitForTimeout(1500)
}

/**
 * PR-R01：版心对齐（拦级）。
 *
 * 判据是「同一页所有 .pb-section 里的 .pb-container 左边缘一致」，而不是只比较联系区块与文字段落的标题。
 * 2026-12 关于页 about-rich 把容器收窄到 820px、team-grid 仍是主题版心 1180px，标题左边缘差 180px；
 * 旧规则在页面没有联系区块时直接判「不适用」，所以这类错位一路通过审核。
 * 容器宽度只能由 .pb-container 决定；块内文字收窄（--portal-text-column）不会改变容器左边缘，不会被误判。
 */
async function runPrR01(page) {
  const containers = await page.evaluate(() => {
    const rows = []
    const seen = new Set()
    for (const el of document.querySelectorAll('.pb-section .pb-container')) {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (rect.width <= 0 || rect.height <= 0) continue
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const key = Array.from(el.classList).find(name => name !== 'pb-container') || 'pb-container'
      const row = {
        key,
        x: Math.round(rect.x * 10) / 10,
        y: Math.round(rect.y * 10) / 10,
        width: Math.round(rect.width * 10) / 10
      }
      const dedupe = `${row.key}|${row.x}|${row.width}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      rows.push(row)
    }
    return rows
  })
  if (containers.length < 2) {
    return {
      issues: [],
      compared: false,
      note: '页面上可比较的区块版心不足两个，PR-R01 按不适用处理'
    }
  }
  const minX = Math.min(...containers.map(row => row.x))
  const maxX = Math.max(...containers.map(row => row.x))
  const diff = Math.round((maxX - minX) * 10) / 10
  if (diff <= ALIGN_TOLERANCE) {
    return {
      issues: [],
      compared: true,
      note: `全部 ${containers.length} 个区块版心左边缘一致（${minX}px，差 ${diff}px）`
    }
  }

  const narrowest = containers.find(row => row.x === maxX)
  const widest = containers.find(row => row.x === minX)
  const evidence = {
    ruleId: 'PR-R01',
    selectors: ['.pb-section .pb-container'],
    containers,
    diff,
    tolerance: ALIGN_TOLERANCE,
    metric: 'container-left-edge'
  }
  const screenshot = narrowest && widest ? await captureEvidence(page, widest, narrowest) : null
  if (screenshot) {
    // 直接内联 data URL：截图跟着审核行走，前端不用再去访问审核服务的内网地址
    evidence.screenshot = screenshot
  }
  return {
    compared: true,
    issues: [{
      ruleId: 'PR-R01',
      severity: 'blocking',
      title: '同一页的区块版心宽度不一致',
      detail: `「${narrowest?.key}」版心左边缘 ${narrowest?.x}px，与「${widest?.key}」的 ${widest?.x}px 相差 ${diff}px（容差 ${ALIGN_TOLERANCE}px）。区块容器宽度只能由 .pb-container（--portal-section-max-width）决定，不要把 max-width 写在区块自己的容器上；要收窄可读性请只收窄块内文字（--portal-text-column）。`,
      evidence
    }],
    note: `PR-R01 未通过：diff=${diff}px`
  }
}

async function captureEvidence(page, band, contact) {
  try {
    const top = Math.max(0, Math.min(band.y, contact.y) - 60)
    const height = Math.min(760, Math.abs(contact.y - band.y) + 260)
    const viewport = page.viewportSize() || { width: 1440, height: 1000 }
    const file = `pr-r01-${Date.now()}-${randomUUID().slice(0, 8)}.png`
    const path = join(ARTIFACT_DIR, file)
    await page.screenshot({
      path,
      clip: { x: 0, y: top, width: viewport.width, height }
    })
    // 文件留一份便于复现；返给后端的是内联 data URL，截图跟着审核结论走
    return `data:image/png;base64,${readFileSync(path).toString('base64')}`
  } catch {
    return null
  }
}

// ---------------- P1 影子规则（只出 warn，不拦发布） ----------------

/** PR-R02：页脚分层。页脚不能被上一区块压住；有尾部 CTA 时两块底色要拉开距离 */
async function runPrR02(page) {
  const data = await page.evaluate(() => {
    const frame = document.querySelector('.pbv__frame') || document.body
    const footer = frame.querySelector('.pb-footer')
    if (!footer) {
      return { footerFound: false }
    }
    // 区块可能包在圈选壳/入场壳里：从页脚向上找到 frame 的直接子节点，才是「上一区块」
    let footerTop = footer
    while (footerTop.parentElement && footerTop.parentElement !== frame) {
      footerTop = footerTop.parentElement
    }
    const labelOf = el => {
      const key = el.getAttribute('data-review-block-key')
      if (key) return key
      const cls = typeof el.className === 'string' ? (el.className.trim().split(/\s+/)[0] || '') : ''
      if (cls && cls !== 'pbv__block' && cls !== 'portal-review-target') return cls
      const inner = el.firstElementChild
      if (inner) {
        const innerCls = typeof inner.className === 'string' ? (inner.className.trim().split(/\s+/)[0] || '') : ''
        return innerCls || inner.tagName.toLowerCase()
      }
      return el.tagName.toLowerCase()
    }
    const blocks = Array.from(frame.children).filter(el => {
      if (el === footerTop) return false
      if (el.classList.contains('pbv__empty')) return false
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return rect.height > 0 && style.position !== 'fixed' && style.position !== 'sticky'
    })
    const last = blocks.length ? blocks[blocks.length - 1] : null
    const lastRect = last ? last.getBoundingClientRect() : null
    const footerRect = footer.getBoundingClientRect()
    const overlapPx = lastRect
      ? Math.round(Math.max(0, lastRect.bottom - footerRect.top) * 10) / 10
      : 0

    const parseColor = value => {
      const matched = /rgba?\(([^)]+)\)/.exec(value || '')
      if (!matched) return null
      const parts = matched[1].split(',').map(part => parseFloat(part.trim()))
      if (parts.length < 3 || parts.slice(0, 3).some(Number.isNaN)) return null
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 }
    }
    const blend = (top, bottom) => {
      const alpha = top.a + bottom.a * (1 - top.a)
      if (alpha === 0) return { r: 255, g: 255, b: 255, a: 1 }
      return {
        r: Math.round((top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / alpha),
        g: Math.round((top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / alpha),
        b: Math.round((top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / alpha),
        a: 1
      }
    }
    // 从元素自身向上合成底色；路上遇到背景图就放弃（量出来的色块不代表眼睛看到的）
    const effectiveColor = el => {
      const layers = []
      let node = el
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node)
        if (style.backgroundImage && style.backgroundImage !== 'none') return null
        const color = parseColor(style.backgroundColor)
        if (color && color.a > 0) layers.push(color)
        if (color && color.a >= 1) break
        node = node.parentElement
      }
      let base = { r: 255, g: 255, b: 255, a: 1 }
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        base = blend(layers[index], base)
      }
      return base
    }
    const cta = frame.querySelector('.pb-cta')
    const footerColor = effectiveColor(footer)
    const ctaColor = cta ? effectiveColor(cta) : null
    let colorGap = null
    if (footerColor && ctaColor) {
      colorGap = Math.round(Math.sqrt(
        (footerColor.r - ctaColor.r) ** 2
        + (footerColor.g - ctaColor.g) ** 2
        + (footerColor.b - ctaColor.b) ** 2
      ) * 10) / 10
    }
    return {
      footerFound: true,
      ctaFound: !!cta,
      lastBlock: last ? labelOf(last) : null,
      overlapPx,
      footerColor,
      ctaColor,
      colorGap,
      colorNote: cta && (!footerColor || !ctaColor) ? 'CTA 或页脚背景含图片，换色分层无法量' : null
    }
  })
  if (!data.footerFound) {
    return { issues: [], compared: false, note: '页面上没有 .pb-footer，PR-R02 无法检查（按不适用处理）' }
  }
  const problems = []
  if (data.overlapPx > OVERLAP_TOLERANCE) {
    problems.push(`页脚被上一区块「${data.lastBlock || '未知区块'}」压住 ${data.overlapPx}px（容差 ${OVERLAP_TOLERANCE}px）`)
  }
  if (data.ctaFound && data.colorGap !== null && data.colorGap < CTA_FOOTER_MIN_RGB_GAP) {
    problems.push(`尾部 CTA 与页脚底色 RGB 距离只有 ${data.colorGap}（要求 ≥ ${CTA_FOOTER_MIN_RGB_GAP}），两块看起来是同一层`)
  }
  if (!problems.length) {
    const parts = [`页脚未被上一区块压住（重叠 ${data.overlapPx}px）`]
    if (data.ctaFound && data.colorGap !== null) parts.push(`CTA/页脚底色距离 ${data.colorGap}`)
    if (data.colorNote) parts.push(data.colorNote)
    return { issues: [], compared: true, note: `PR-R02 通过：${parts.join('；')}` }
  }
  return {
    compared: true,
    note: `PR-R02 影子提醒：${problems.join('；')}`,
    issues: [{
      ruleId: 'PR-R02',
      severity: 'warn',
      title: '页脚与尾部区块没有形成分层',
      detail: `${problems.join('；')}。页脚是页面收口，和上方区块重叠或同色会让访客以为内容没渲染完。`,
      evidence: {
        metric: 'footer-layering',
        lastBlock: data.lastBlock,
        overlapPx: data.overlapPx,
        overlapTolerance: OVERLAP_TOLERANCE,
        ctaFound: data.ctaFound,
        ctaColor: data.ctaColor,
        footerColor: data.footerColor,
        colorGap: data.colorGap,
        colorGapMin: CTA_FOOTER_MIN_RGB_GAP
      }
    }]
  }
}

/** 在浏览器里量横向溢出与相邻区块纵向重叠；桌面/手机各调一次 */
function measureLayout() {
  const root = document.scrollingElement || document.documentElement
  const viewportWidth = document.documentElement.clientWidth
  const overflowX = Math.max(0, Math.round((root.scrollWidth - viewportWidth) * 10) / 10)
  const frame = document.querySelector('.pbv__frame') || document.body
  const labelOf = el => {
    const key = el.getAttribute('data-review-block-key')
    if (key) return key
    const cls = typeof el.className === 'string' ? (el.className.trim().split(/\s+/)[0] || '') : ''
    if (cls && cls !== 'pbv__block' && cls !== 'portal-review-target') return cls
    const inner = el.firstElementChild
    if (inner) {
      const innerCls = typeof inner.className === 'string' ? (inner.className.trim().split(/\s+/)[0] || '') : ''
      return innerCls || inner.tagName.toLowerCase()
    }
    return el.tagName.toLowerCase()
  }
  const blocks = Array.from(frame.children)
    .filter(el => !el.classList.contains('pbv__empty'))
    .map(el => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return {
        label: labelOf(el),
        top: Math.round(rect.top * 10) / 10,
        bottom: Math.round(rect.bottom * 10) / 10,
        height: rect.height,
        position: style.position,
        // 页脚与上一块的压叠交给 PR-R02，这里只管正文区块之间，避免同一处提醒两遍
        isFooter: el.classList.contains('pb-footer') || !!el.querySelector('.pb-footer')
      }
    })
    .filter(block => block.height > 0 && block.position !== 'fixed' && block.position !== 'sticky')
  const overlaps = []
  for (let index = 1; index < blocks.length; index += 1) {
    const overlapPx = Math.round((blocks[index - 1].bottom - blocks[index].top) * 10) / 10
    if (overlapPx > 0 && !blocks[index].isFooter) {
      overlaps.push({
        previous: blocks[index - 1].label,
        next: blocks[index].label,
        overlapPx
      })
    }
  }
  return { viewportWidth, overflowX, overlaps: overlaps.slice(0, 5), overlapCount: overlaps.length }
}

/** PR-R03：横向溢出 / 相邻区块重叠。桌面 1440 与手机 390 各量一次 */
async function runPrR03(page, viewport) {
  const desktop = await page.evaluate(measureLayout)
  let mobile = null
  try {
    await page.setViewportSize(MOBILE_VIEWPORT)
    await page.waitForTimeout(350)
    mobile = await page.evaluate(measureLayout)
  } finally {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(250)
  }
  const problems = []
  if (desktop.overflowX > OVERFLOW_TOLERANCE) {
    problems.push(`桌面 ${desktop.viewportWidth}px 视口横向溢出 ${desktop.overflowX}px`)
  }
  if (mobile && mobile.overflowX > OVERFLOW_TOLERANCE) {
    problems.push(`手机 ${mobile.viewportWidth}px 视口横向溢出 ${mobile.overflowX}px`)
  }
  const overlaps = [
    ...desktop.overlaps.filter(item => item.overlapPx > OVERLAP_TOLERANCE).map(item => ({ ...item, viewport: 'desktop' })),
    ...(mobile ? mobile.overlaps : []).filter(item => item.overlapPx > OVERLAP_TOLERANCE).map(item => ({ ...item, viewport: 'mobile' }))
  ]
  for (const item of overlaps.slice(0, 3)) {
    problems.push(`${item.viewport === 'mobile' ? '手机' : '桌面'}视口里「${item.next}」被「${item.previous}」压住 ${item.overlapPx}px`)
  }
  if (!problems.length) {
    return {
      issues: [],
      compared: true,
      note: `PR-R03 通过：桌面溢出 ${desktop.overflowX}px，手机溢出 ${mobile ? mobile.overflowX : '未量'}px；重叠 ${overlaps.length} 处`
    }
  }
  return {
    compared: true,
    note: `PR-R03 影子提醒：${problems.join('；')}`,
    issues: [{
      ruleId: 'PR-R03',
      severity: 'warn',
      title: '页面存在横向溢出或区块重叠',
      detail: `${problems.join('；')}。横向滚动和区块压字会直接破坏阅读，建议先在对应断点下修版式。`,
      evidence: {
        metric: 'layout-overflow-overlap',
        overflowTolerance: OVERFLOW_TOLERANCE,
        overlapTolerance: OVERLAP_TOLERANCE,
        desktop,
        mobile
      }
    }]
  }
}

/** PR-R04：可见图片/视频封面运行时加载失败。lazy 且尚未开始加载的图片跳过；视频本体不按「坏图」判 */
async function runPrR04(page) {
  const data = await page.evaluate(async () => {
    const frame = document.querySelector('.pbv__frame') || document.body
    const broken = []
    let checked = 0
    let skipped = 0
    const visible = el => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return !(style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0)
    }
    for (const img of frame.querySelectorAll('img')) {
      if (!visible(img)) {
        skipped += 1
        continue
      }
      // 未加载完成的多半是离开视口的 lazy 图：跳过，避免把「还没轮到它」判成失败
      if (!img.complete) {
        skipped += 1
        continue
      }
      checked += 1
      if (img.naturalWidth === 0) {
        broken.push({
          src: img.currentSrc || img.src || '(空地址)',
          alt: img.alt || '(无 alt)'
        })
      }
    }
    // 视频横幅的封面挂在 video[poster] 上，不是 <img>：单独探一次地址。
    // 视频本体（video.src）不在这里判：解码失败在浏览器里表现为「不播」，不是一张坏图，
    // 而且 Range/编码问题让 video 元素天然容易短暂报错，判成坏图会天天假报。
    const posterCache = new Map()
    const probePoster = url => {
      if (!posterCache.has(url)) {
        posterCache.set(url, new Promise(resolve => {
          const probe = new Image()
          probe.onload = () => resolve(probe.naturalWidth > 0)
          probe.onerror = () => resolve(false)
          probe.src = url
        }))
      }
      return posterCache.get(url)
    }
    for (const video of frame.querySelectorAll('video')) {
      const poster = video.getAttribute('poster') || ''
      if (!poster || !visible(video)) {
        skipped += 1
        continue
      }
      checked += 1
      if (!(await probePoster(poster))) {
        broken.push({ src: poster, alt: '视频封面' })
      }
    }
    return { checked, skipped, broken: broken.slice(0, 5), brokenCount: broken.length }
  })
  if (data.checked === 0) {
    return { issues: [], compared: false, note: '页面上没有已完成加载的可见图片或视频封面，PR-R04 按不适用处理' }
  }
  if (data.brokenCount === 0) {
    return { issues: [], compared: true, note: `PR-R04 通过：${data.checked} 张可见图片/视频封面均已加载（跳过 ${data.skipped} 项未完成/lazy/无封面）` }
  }
  const samples = data.broken.slice(0, 3).map(item => `${item.src}（alt: ${item.alt}）`).join('；')
  return {
    compared: true,
    note: `PR-R04 影子提醒：${data.brokenCount} 张图片/视频封面加载失败`,
    issues: [{
      ruleId: 'PR-R04',
      severity: 'warn',
      title: '有图片或视频封面在浏览器里加载失败',
      detail: `发现 ${data.brokenCount} 张可见图片/视频封面 naturalWidth=0（地址存在但取不到图）：${samples}。请换可用素材或修地址。`,
      evidence: {
        metric: 'image-natural-width',
        checked: data.checked,
        skipped: data.skipped,
        brokenCount: data.brokenCount,
        broken: data.broken
      }
    }]
  }
}

/** PR-R05：正文文字对比度。只提示不拦，避免品牌色被误判成缺陷 */
async function runPrR05(page) {
  const data = await page.evaluate(() => {
    const frame = document.querySelector('.pbv__frame') || document.body
    const parseColor = value => {
      const matched = /rgba?\(([^)]+)\)/.exec(value || '')
      if (!matched) return null
      const parts = matched[1].split(',').map(part => parseFloat(part.trim()))
      if (parts.length < 3 || parts.slice(0, 3).some(Number.isNaN)) return null
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 }
    }
    const blend = (top, bottom) => {
      const alpha = top.a + bottom.a * (1 - top.a)
      if (alpha === 0) return { r: 255, g: 255, b: 255, a: 1 }
      return {
        r: Math.round((top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / alpha),
        g: Math.round((top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / alpha),
        b: Math.round((top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / alpha),
        a: 1
      }
    }
    const channel = value => {
      const v = value / 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    const luminance = color => 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
    const contrastOf = (front, back) => {
      const a = luminance(front)
      const b = luminance(back)
      const lighter = Math.max(a, b)
      const darker = Math.min(a, b)
      return (lighter + 0.05) / (darker + 0.05)
    }
    // 背景向上合成；遇到背景图就放弃（渐变/照片上的文字量不准）
    const backgroundOf = el => {
      const layers = []
      let node = el
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node)
        if (style.backgroundImage && style.backgroundImage !== 'none') return null
        const color = parseColor(style.backgroundColor)
        if (color && color.a > 0) layers.push(color)
        if (color && color.a >= 1) break
        node = node.parentElement
      }
      let base = { r: 255, g: 255, b: 255, a: 1 }
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        base = blend(layers[index], base)
      }
      return base
    }
    // 文字压在图/视频/遮罩层上（电影感首屏、视频横幅这类）时，底色链量不到最上面那层，直接跳过，
    // 避免白字配浅色 section 底色这种误报。遮罩层 = 覆盖文字的绝对定位元素（渐变、纯色），
    // 以及图片/视频本身——视频横幅的 video 在多屏轮播里是普通流内元素，不能只认 absolute。
    const overlayRects = Array.from(frame.querySelectorAll('*'))
      .filter(node => {
        const isMedia = node.tagName === 'IMG' || node.tagName === 'VIDEO'
        const style = getComputedStyle(node)
        const positioned = style.position === 'absolute' || style.position === 'fixed'
        if (!isMedia && !positioned) return false
        const rect = node.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return false
        if (isMedia) return true
        if (style.backgroundImage && style.backgroundImage !== 'none') return true
        const color = parseColor(style.backgroundColor)
        return !!color && color.a > 0
      })
      .map(node => node.getBoundingClientRect())
    const coveredByOverlay = rect => overlayRects.some(layer =>
      layer.left <= rect.left + 2 && layer.right >= rect.right - 2
      && layer.top <= rect.top + 2 && layer.bottom >= rect.bottom - 2)
    const failures = []
    const skipped = { hidden: 0, backgroundImage: 0, overlayImage: 0, unreadable: 0, limit: false }
    let checked = 0
    const candidates = frame.querySelectorAll('p,span,a,li,h1,h2,h3,h4,h5,h6,div,td,th,label,strong,em,small,blockquote')
    for (const el of candidates) {
      if (checked >= 400) {
        skipped.limit = true
        break
      }
      const directText = Array.from(el.childNodes)
        .filter(node => node.nodeType === 3)
        .map(node => node.textContent || '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
      if (!directText || directText.length < 2) continue
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0
          || rect.width === 0 || rect.height === 0) {
        skipped.hidden += 1
        continue
      }
      if (coveredByOverlay(rect)) {
        skipped.overlayImage += 1
        continue
      }
      const background = backgroundOf(el)
      if (!background) {
        skipped.backgroundImage += 1
        continue
      }
      const rawColor = parseColor(style.color)
      if (!rawColor) {
        skipped.unreadable += 1
        continue
      }
      const textColor = blend(rawColor, background)
      const fontSize = parseFloat(style.fontSize) || 16
      const weightRaw = style.fontWeight
      const weight = weightRaw === 'bold' ? 700 : (parseInt(weightRaw, 10) || 400)
      const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700)
      const threshold = large ? 3 : 4.5
      const ratio = contrastOf(textColor, background)
      checked += 1
      if (ratio < threshold) {
        failures.push({
          text: directText.length > 40 ? `${directText.slice(0, 40)}…` : directText,
          node: el.tagName.toLowerCase(),
          className: typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '',
          section: el.closest('section') ? (el.closest('section').className || '').split(/\s+/)[0] : '',
          fontSize,
          fontWeight: weight,
          large,
          color: `rgb(${textColor.r}, ${textColor.g}, ${textColor.b})`,
          background: `rgb(${background.r}, ${background.g}, ${background.b})`,
          ratio: Math.round(ratio * 10) / 10,
          threshold
        })
      }
    }
    return { checked, skipped, failures: failures.slice(0, 3), failureCount: failures.length }
  })
  if (data.checked === 0) {
    const reasons = []
    const overlayCount = data.skipped.backgroundImage + data.skipped.overlayImage
    if (overlayCount) reasons.push(`${overlayCount} 条文字压在图/渐变上`)
    return { issues: [], compared: false, note: `没有可量的纯色背景文字，PR-R05 按不适用处理${reasons.length ? `（${reasons.join('，')}）` : ''}` }
  }
  if (data.failureCount === 0) {
    return {
      issues: [],
      compared: true,
      note: `PR-R05 通过：${data.checked} 条文字对比度均达标（跳过 ${data.skipped.backgroundImage + data.skipped.overlayImage} 条背景图文字）`
    }
  }
  const samples = data.failures.map(item =>
    `「${item.text}」${item.ratio}:1（要求 ${item.threshold}:1，字号 ${item.fontSize}px）`).join('；')
  return {
    compared: true,
    note: `PR-R05 影子提醒：${data.failureCount} 条文字对比度偏低`,
    issues: [{
      ruleId: 'PR-R05',
      severity: 'warn',
      title: '部分文字与背景对比度偏低',
      detail: `发现 ${data.failureCount} 条文字对比度低于 WCAG 门槛：${samples}。对比度不足会让正文在阳光下或低亮度屏幕上读不清。`,
      evidence: {
        metric: 'text-contrast',
        thresholdNormal: 4.5,
        thresholdLarge: 3,
        checked: data.checked,
        skipped: data.skipped,
        failureCount: data.failureCount,
        failures: data.failures
      }
    }]
  }
}

/** 在浏览器里量首屏区块、横向溢出与按钮组水平线；PR-R06 每个视口调一次 */
function measureFirstScreen() {
  const root = document.scrollingElement || document.documentElement
  const viewportWidth = document.documentElement.clientWidth
  const viewportHeight = window.innerHeight
  const overflowX = Math.max(0, Math.round((root.scrollWidth - viewportWidth) * 10) / 10)
  const frame = document.querySelector('.pbv__frame') || document.body
  // 审查态页面顶部有身份条（reviewToken 提示），它不属于站点自身首屏；
  // 以 frame 顶部为测量基准，站点首屏才不会被身份条整体下移而误判溢出。
  const frameTop = Math.round(frame.getBoundingClientRect().top * 10) / 10
  const visible = el => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return !(style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0)
  }
  // 首屏区块在文档流里排在页头之后，相对 frame 顶部的底部直接对 innerHeight 比即可（页头高度已占掉）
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
  // 同组按钮/标签中心线错位超过阈值就是「不在一个水平线上」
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
      spread: Math.round((Math.max(...centers) - Math.min(...centers)) * 10) / 10
    })
  }
  return { viewportWidth, viewportHeight, overflowX, frameTop, hero: heroInfo, actionRows }
}

/**
 * PR-R06：首屏完整性（拦级）。
 *
 * 2026-12 河南祈飞验收：全屏 hero 没减页头高度、设计包写死 620/760px 地板、窄屏把首屏切成
 * 「图带 + 文案卡」堆叠，都会让首屏底部多出一截。静态测试只能钉模板写法，最终像素只有
 * 多视口真浏览器量得准——所以这里把「首屏底部 ≤ 视口高、横向不溢出、按钮同水平线」做成发布闸。
 */
async function runPrR06(page, viewport) {
  const rows = []
  try {
    for (const candidate of FIRST_SCREEN_VIEWPORTS) {
      await page.setViewportSize({ width: candidate.width, height: candidate.height })
      // 容器查询/媒体查询按新视口重排，等一帧再量
      await page.waitForTimeout(350)
      const data = await page.evaluate(measureFirstScreen)
      const problems = []
      if (data.overflowX > OVERFLOW_TOLERANCE) {
        problems.push(`横向溢出 ${data.overflowX}px（视口 ${data.viewportWidth}px）`)
      }
      if (data.hero && data.hero.bottom - data.frameTop > data.viewportHeight + FIRST_SCREEN_TOLERANCE) {
        const over = Math.round((data.hero.bottom - data.frameTop - data.viewportHeight) * 10) / 10
        problems.push(`首屏「${data.hero.className}」底部 ${data.hero.bottom}px（站点顶 ${data.frameTop}px），超出站点首屏 ${over}px`)
      }
      for (const row of data.actionRows) {
        if (row.spread > ACTION_ALIGN_TOLERANCE) {
          problems.push(`「${row.className}」${row.controls} 个控件中心线相差 ${row.spread}px（容差 ${ACTION_ALIGN_TOLERANCE}px）`)
        }
      }
      rows.push({ viewport: candidate.name, ...data, problems })
    }
  } finally {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(250)
  }
  const measured = rows.filter(row => row.hero)
  const problems = rows.flatMap(row => row.problems.map(problem => `${row.viewport}：${problem}`))
  if (!measured.length && !problems.length) {
    return {
      issues: [],
      compared: false,
      note: '页面没有可见的首屏区块（hero/cinematic/banner/page-hero），PR-R06 按不适用处理'
    }
  }
  if (!problems.length) {
    return {
      issues: [],
      compared: true,
      note: `PR-R06 通过：${measured.length} 个视口首屏均完整落在视口内，无横向溢出与按钮错位`
    }
  }
  return {
    compared: true,
    note: `PR-R06 未通过：${problems.slice(0, 4).join('；')}`,
    issues: [{
      ruleId: 'PR-R06',
      severity: 'blocking',
      title: '首屏在部分分辨率下没有完整落在一屏内',
      detail: `${problems.join('；')}。首屏溢出、横向滚动或同组按钮错位会直接破坏交付质量，请先在对应断点下修好版式再发布。注：审查态顶部身份条不计入站点首屏，判据按「首屏底部相对站点顶部」计量。`,
      evidence: {
        metric: 'first-screen-fit',
        measureBasis: 'hero.bottom - frameTop',
        bottomTolerance: FIRST_SCREEN_TOLERANCE,
        overflowTolerance: OVERFLOW_TOLERANCE,
        actionAlignTolerance: ACTION_ALIGN_TOLERANCE,
        viewports: rows
      }
    }]
  }
}

const RULE_RUNNERS = {
  'PR-R01': (page) => runPrR01(page),
  'PR-R02': (page) => runPrR02(page),
  'PR-R03': (page, viewport) => runPrR03(page, viewport),
  'PR-R04': (page) => runPrR04(page),
  'PR-R05': (page) => runPrR05(page),
  'PR-R06': (page, viewport) => runPrR06(page, viewport)
}

async function audit(body) {
  let url
  try {
    url = new URL(body.url)
  } catch {
    return { ok: false, failureReason: 'url 不是合法地址' }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, failureReason: '只接受 http/https 预览地址' }
  }
  if (ALLOWED_ORIGIN && url.origin !== ALLOWED_ORIGIN) {
    return { ok: false, failureReason: `预览地址必须来自 ${ALLOWED_ORIGIN}，收到 ${url.origin}` }
  }
  if (!url.searchParams.get('reviewToken')) {
    return { ok: false, failureReason: '预览地址缺少 reviewToken：审核服务只审签名草稿，不抓任意网页' }
  }

  const startedAt = Date.now()
  const viewport = body.viewport || DEFAULT_VIEWPORT
  const { chromium } = await loadPlaywright()
  const browser = await launchBrowser(chromium)
  const page = await browser.newPage({ viewport })
  try {
    // 大面积使用入场位移的页面，元素没滚到视口时还停在 translateY(24px)：量出来区块会「重叠」。
    // 统一按减少动效渲染，量的是静止版式，和访客最终看到的一致。
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 })
    await waitPortalReady(page)
    const issues = []
    const results = []
    const rules = Array.isArray(body.rules) && body.rules.length ? body.rules : RULE_IDS
    for (const rule of rules) {
      const runner = RULE_RUNNERS[rule]
      if (!runner) {
        results.push({ ruleId: rule, compared: false, note: '未知规则，跳过' })
        continue
      }
      const result = await runner(page, viewport)
      issues.push(...result.issues)
      results.push({
        ruleId: rule,
        mode: SHADOW_RULE_IDS.has(rule) ? 'shadow' : 'blocking',
        compared: result.compared,
        note: result.note
      })
    }
    return {
      ok: true,
      issues,
      meta: { durationMs: Date.now() - startedAt, rules: results, viewport }
    }
  } catch (error) {
    return { ok: false, failureReason: `页面打不开或渲染失败：${error.message}` }
  } finally {
    await page.close().catch(() => {})
    await browser.close().catch(() => {})
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`)

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, {
      ok: true,
      service: 'pre-publish-review',
      rules: RULE_IDS,
      shadowRules: [...SHADOW_RULE_IDS],
      // 只自述「是否要求令牌」，绝不回显令牌值：后端拿它与自身配置比对，提前发现两侧漂移
      tokenRequired: Boolean(TOKEN)
    })
  }

  if (req.method !== 'POST' || url.pathname !== '/audit') {
    return json(res, 404, { ok: false, failureReason: 'not found' })
  }

  if (!authorized(req)) {
    return json(res, 401, { ok: false, failureReason: 'X-Review-Token 缺失或与 REVIEW_TOKEN 不一致' })
  }

  let payload
  try {
    payload = JSON.parse(await readBody(req))
  } catch (error) {
    return json(res, 200, { ok: false, failureReason: `请求体不是合法 JSON：${error.message}` })
  }

  try {
    const result = await audit(payload || {})
    return json(res, 200, result)
  } catch (error) {
    return json(res, 200, { ok: false, failureReason: `审核服务内部错误：${error.message}` })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[pre-publish-review] listening on http://127.0.0.1:${PORT}`)
  console.log(`[pre-publish-review] allowed origin=${ALLOWED_ORIGIN} token=${TOKEN ? 'on' : 'local-only'}`)
})
