// R12 基础并发读 + 幂等探针（2026-11-17）：200 次公开读 / 100 次工作台读；补图接口重复调用必须 0
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE_CODE = 'brief-1690-a2-c2'

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }
const results = []
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}
async function timedFetch(url, headers) {
  const start = performance.now()
  const r = await fetch(url, { headers })
  const body = await r.text()
  const ms = performance.now() - start
  return { ok: r.status === 200 && !body.includes('"success":false'), ms }
}
function pct(list, p) {
  const sorted = [...list].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}
async function burst(label, url, headers, total, concurrency) {
  const lat = []
  let bad = 0
  let next = 0
  async function worker() {
    while (next < total) {
      next++
      const r = await timedFetch(url, headers)
      lat.push(r.ms)
      if (!r.ok) bad++
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  log(label, bad === 0, `n=${total} 并发=${concurrency} avg=${Math.round(lat.reduce((a, b) => a + b, 0) / lat.length)}ms p95=${Math.round(pct(lat, 0.95))}ms max=${Math.round(Math.max(...lat))}ms 失败=${bad}`)
}

await burst('公开文章列表 200 次', `${API}/api/portal/public/articles?site=${SITE_CODE}&page=1&size=10`, {}, 200, 10)
await burst('工作台统计 100 次', `${API}/api/workspace/dashboard/stats?tenantId=${TENANT}`, H, 100, 5)

// 幂等：文章 329 已有 3 张正文图，补图接口再调两次都应回 0，且正文长度不变
async function inline(articleId) {
  const r = await fetch(`${API}/api/workspace/articles/${articleId}/inline-images?tenantId=${TENANT}`, {
    method: 'POST', headers: H, body: '{}',
  })
  const j = await r.json().catch(() => null)
  return { ok: r.status === 200 && j && j.success, added: j && j.data && j.data.added, content: j && j.data && j.data.contentMd }
}
const first = await inline(329)
const second = await inline(329)
log('补图幂等（已有图再补）', first.ok && second.ok && first.added === 0 && second.added === 0,
  `first=${first.added} second=${second.added}`)
log('补图后正文未被改写', (first.content || '').length === (second.content || '').length,
  `len1=${(first.content || '').length} len2=${(second.content || '').length}`)

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
