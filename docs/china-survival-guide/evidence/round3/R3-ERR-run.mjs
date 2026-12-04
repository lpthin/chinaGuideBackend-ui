// R3 错误与降级 ERR-01~05（Playwright 故障注入），并复核 ERR-02 英文 404 文案
import { chromium } from 'playwright'

const API = 'http://127.0.0.1:8080'
const BASE = 'http://127.0.0.1:5190'
const SITE = 'brief-1690-a2-c2'
const OUT = 'E:/qoder/chinaGuideBackend-ui/docs/china-survival-guide/evidence/round3'
const hasChinese = s => /[\u4e00-\u9fa5]/.test(s || '')

async function adminToken() {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })
  return (await r.json()).data.token
}

async function main() {
  const token = await adminToken()
  const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': '1070', 'Content-Type': 'application/json' }

  // 造一个「有栏目但零文章」的分类，用来验 ERR-04 空态；结束时删掉
  let tempCategoryId = null
  const created = await fetch(API + '/api/article/categories?tenantId=1070', {
    method: 'POST', headers: H,
    body: JSON.stringify({ name: 'QA Empty Category', slug: 'qa-empty-category', siteId: 1146, sortOrder: 99, status: 'active' })
  })
  const cj = await created.json()
  if (cj.success && cj.data) {
    tempCategoryId = cj.data.id
  }
  console.log('temp category:', created.status, cj.code, tempCategoryId)

  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  const results = {}

  async function run(name, fn) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
    try {
      results[name] = await fn(page, errors)
    } catch (e) {
      results[name] = { exception: String(e).slice(0, 300) }
    }
    await page.screenshot({ path: `${OUT}/R3-${name}.png` })
    await ctx.close()
  }

  await run('ERR-02-404-article', async (page, errors) => {
    await page.goto(`${BASE}/news/no-such-article-xyz?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.waitForTimeout(800)
    const state = await page.evaluate(() => {
      const el = document.querySelector('.portal-article__state')
      return el ? { title: el.querySelector('h1')?.textContent?.trim(), detail: el.querySelector('.portal-article__detail')?.textContent?.trim() || null, text: el.innerText } : null
    })
    return { state, englishNoChinese: Boolean(state) && !hasChinese(state.text), pageErrors: errors }
  })

  await run('ERR-04-empty-category', async (page, errors) => {
    await page.goto(`${BASE}/news?category=qa-empty-category&site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.waitForTimeout(800)
    const state = await page.evaluate(() => {
      const empty = document.querySelector('.pb-block-state--empty')
      const err = document.querySelector('.pb-block-state--error')
      const cards = document.querySelectorAll('a[href*="/news/"]').length
      return {
        emptyText: empty?.textContent?.trim() || null,
        errorText: err?.textContent?.trim() || null,
        cards
      }
    })
    return { state, englishNoChinese: !hasChinese(state.emptyText || state.errorText || ''), pageErrors: errors }
  })

  await run('ERR-01-list-api-down', async (page, errors) => {
    await page.route('**/api/portal/public/articles*', route => route.abort('failed'))
    await page.goto(`${BASE}/?site=${SITE}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForTimeout(1200)
    const state = await page.evaluate(() => {
      const err = document.querySelector('.pb-block-state--error')
      return {
        headerVisible: Boolean(document.querySelector('.pb-header')),
        heroVisible: Boolean(document.querySelector('.pb-hero')),
        errorText: err?.textContent?.trim() || null,
        bodyChars: document.body.innerText.length
      }
    })
    return { state, englishNoChinese: !hasChinese(state.errorText || ''), pageErrors: errors }
  })

  await run('ERR-03-504-article', async (page, errors) => {
    await page.route('**/api/portal/public/articles/*', route => route.fulfill({ status: 504, contentType: 'application/json', body: '{"success":false,"code":"UPSTREAM_TIMEOUT","message":"网关超时"}' }))
    await page.goto(`${BASE}/news/278?site=${SITE}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForTimeout(1000)
    const state = await page.evaluate(() => {
      const el = document.querySelector('.portal-article__state')
      return el ? { title: el.querySelector('h1')?.textContent?.trim(), detail: el.querySelector('.portal-article__detail')?.textContent?.trim() || null, text: el.innerText } : null
    })
    return { state, englishNoChinese: Boolean(state) && !hasChinese(state.text), pageErrors: errors }
  })

  await run('ERR-05-comments-down', async (page, errors) => {
    await page.route('**/api/portal/public/articles/*/comments*', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"code":"SERVER_ERROR","message":"评论服务异常"}' }))
    await page.goto(`${BASE}/news/278?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.waitForTimeout(1000)
    const state = await page.evaluate(() => {
      const h1 = document.querySelector('article h1')?.textContent?.trim() || null
      const body = document.querySelector('article')?.innerText?.length || 0
      const commentErr = document.querySelector('.portal-interaction__error')?.textContent?.trim() || null
      return { articleTitle: h1, articleChars: body, commentErr }
    })
    return { state, bodyStillReadable: Boolean(state.articleTitle) && state.articleChars > 800, englishNoChinese: !hasChinese(state.commentErr || ''), pageErrors: errors }
  })

  // SEC-03 UI：评论里的 HTML/脚本按文本渲染，不执行
  const xss = await fetch(API + `/api/portal/public/articles/278/comments?site=${SITE}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authorName: 'XSS Probe', content: 'Hello <script>window.__xss=1</script><img src=x onerror="window.__xss=2"> end' })
  })
  const xssJson = await xss.json()
  const xssId = xssJson?.data?.id
  // 审核通过（前端只展示 approved）
  if (xssJson?.data?.accepted) {
    const q = await fetch(API + '/api/workspace/interaction/comments?tenantId=1070&page=1&size=20&status=pending', { headers: H })
    const qj = await q.json()
    const rows = (qj.data && (qj.data.items || qj.data.records)) || []
    const target = rows.find(c => c.authorName === 'XSS Probe')
    if (target) {
      await fetch(API + `/api/workspace/interaction/comments/${target.id}/moderate?tenantId=1070`, {
        method: 'POST', headers: H, body: JSON.stringify({ action: 'approve' })
      })
    }
  }
  await run('SEC-03-comment-injection', async (page, errors) => {
    await page.goto(`${BASE}/news/278?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.waitForTimeout(1200)
    const state = await page.evaluate(() => ({
      xssRan: Boolean(window.__xss),
      injectedImg: document.querySelectorAll('article img[src="x"]').length,
      scriptTagsInArticle: document.querySelectorAll('article script').length,
      probeVisible: document.querySelector('article')?.innerText?.includes('Hello <script>') || document.querySelector('article')?.innerText?.includes('Hello')
    }))
    return { state, pageErrors: errors }
  })

  await browser.close()

  // 清理临时分类
  if (tempCategoryId) {
    const del = await fetch(API + `/api/article/categories/${tempCategoryId}?tenantId=1070`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token, 'X-Tenant-Id': '1070' } })
    console.log('temp category deleted:', del.status, (await del.json()).success)
  }

  const fs = await import('fs')
  fs.writeFileSync(`${OUT}/R3-ERR-results.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
}

main().catch(e => { console.error(e); process.exit(1) })
