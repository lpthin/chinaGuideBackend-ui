/**
 * 全站页面速度巡检（SPEC 全站性能优化 P1-3 门禁）。
 *
 * 用法：
 *   node scripts/qa/speed-scan.mjs --base http://127.0.0.1:4174 --tenant 1214
 * 可选环境变量/参数：
 *   --user admin --password admin123 --out perf-report.json --route-threshold 3000 --api-threshold 1000
 *
 * 口径：生产构建（vite build 产物）下登录后以 SPA 暖导航逐页切换，
 * 统计「点击到页面 loading 消失」耗时与每页最慢接口；超过阈值标红，存在超阈值页面时退出码 1。
 */
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

function arg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`)
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback
}

const base = arg('base', 'http://127.0.0.1:4174')
const username = arg('user', 'admin')
const password = arg('password', 'admin123')
const tenantId = arg('tenant', '')
const outFile = arg('out', 'perf-report.json')
const ROUTE_THRESHOLD = Number(arg('route-threshold', '3000'))
const API_THRESHOLD = Number(arg('api-threshold', '1000'))
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const browser = await chromium.launch({ headless: true, executablePath: chromePath })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()

// 正在进行的 API 请求（每页开始时清空，避免上页遗留/浏览器事件丢失的 in-flight 污染本页）
const pending = new Map()
page.on('request', (req) => {
  const type = req.resourceType()
  if ((type === 'xhr' || type === 'fetch') && req.url().includes('/api/')) {
    pending.set(req, { url: req.url().replace(base, ''), at: Date.now() })
  }
})
const done = (req) => pending.delete(req)
page.on('requestfinished', done)
page.on('requestfailed', done)

await page.goto(base + '/login', { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForSelector('#login-username', { timeout: 20000 })
await page.fill('#login-username', username)
await page.fill('#login-password', password)
await page.click('.login-button')
await page.waitForTimeout(3500)
if (tenantId) {
  await page.evaluate((id) => localStorage.setItem('selected_tenant_id', id), tenantId)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)
}

const routes = await page.evaluate(() => {
  const router = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$router
  return router.getRoutes()
    .filter(r => r.meta && r.meta.title && !r.path.includes(':') && r.path.startsWith('/workspace'))
    .map(r => ({ path: r.path, title: String(r.meta.title) }))
})

// 预热首页与公共异步块，排除冷启动
await page.evaluate(async () => {
  const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router
  await router.push('/workspace/dashboard')
})
await page.waitForTimeout(2500)

async function settle(maxMs = 12000) {
  const start = performance.now()
  let quietSince = null
  while (performance.now() - start < maxMs) {
    const spinning = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.ant-spin-spinning, .ant-skeleton')]
      return els.some(el => {
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity || '1') > 0
      })
    }).catch(() => false)
    if (pending.size === 0 && !spinning) {
      if (quietSince === null) quietSince = performance.now()
      if (performance.now() - quietSince >= 300) return { ms: Math.round(performance.now() - start), timedOut: false }
    } else {
      quietSince = null
    }
    await new Promise(r => setTimeout(r, 60))
  }
  return { ms: Math.round(performance.now() - start), timedOut: true }
}

const results = []
for (const r of routes) {
  await page.evaluate(() => performance.clearResourceTimings())
  pending.clear()
  const t0 = performance.now()
  try {
    await page.evaluate(async (p) => {
      const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router
      await router.push(p)
      // 等新路由页首次渲染/挂载完成（重模板页面挂载前主线程可能被占用数百毫秒），否则会在 loading 起来前误判已安静
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, r.path)
  } catch (e) { /* 路由守卫拦截等 */ }
  const routeMs = Math.round(performance.now() - t0)
  const s = await settle()
  const total = Math.round(performance.now() - t0)
  const apis = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(e => e.name.includes('/api/'))
    .map(e => ({ url: e.name.replace(location.origin, ''), ms: Math.round(e.duration) }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 4))
  const routeOver = total > ROUTE_THRESHOLD
  const apiOver = apis.length > 0 && apis[0].ms > API_THRESHOLD
  const record = { path: r.path, title: r.title, ms: total, routeMs, timedOut: s.timedOut, routeOver, apiOver, apis }
  results.push(record)
  console.log(
    String(total).padStart(6) + 'ms  ' +
    (s.timedOut ? 'TIMEOUT ' : (routeOver ? 'ROUTE!  ' : '        ')) +
    r.path + '  ' + r.title +
    (apis[0] ? '  [slowest ' + apis[0].ms + 'ms ' + apis[0].url + ']' : '')
  )
  if (s.timedOut) {
    const stuck = [...pending.values()].map(p => `${p.url} (${Date.now() - p.at}ms)`)
    console.log('        STUCK_PENDING=' + JSON.stringify(stuck))
  }
}

fs.writeFileSync(path.resolve(outFile), JSON.stringify({
  generatedAt: new Date().toISOString(),
  base,
  thresholds: { routeMs: ROUTE_THRESHOLD, apiMs: API_THRESHOLD },
  summary: {
    total: results.length,
    routeOverCount: results.filter(r => r.routeOver).length,
    apiOverCount: results.filter(r => r.apiOver).length,
    timeoutCount: results.filter(r => r.timedOut).length
  },
  results
}, null, 2))

const slow = [...results].sort((a, b) => b.ms - a.ms)
console.log('\n=== TOP 20 SLOWEST ===')
for (const r of slow.slice(0, 20)) {
  console.log(`${String(r.ms).padStart(6)}ms  ${r.path}  ${r.title}`)
  for (const a of r.apis) console.log(`          api ${String(a.ms).padStart(5)}ms  ${a.url}`)
}
const overCount = results.filter(r => r.routeOver).length
console.log(`OVER_${ROUTE_THRESHOLD}=${overCount} / ${results.length}`)
await browser.close()
process.exit(overCount > 0 ? 1 : 0)
