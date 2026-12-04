// 存量补图后全量核对（2026-11-17）：逐篇取正文图 URL，逐个确认可打开且是图片
const API = 'http://127.0.0.1:8080'
const TENANT = 1070

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) }

const list = (await (await fetch(`${API}/api/workspace/articles?tenantId=${TENANT}&page=1&size=100`, { headers: H })).json()).data
const rows = list.records || []
console.log('文章数:', rows.length)

const perArticle = []
const urls = new Set()
for (const row of rows) {
  const detail = (await (await fetch(`${API}/api/workspace/articles/${row.id}?tenantId=${TENANT}`, { headers: H })).json()).data
  const found = [...String(detail.content || '').matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(m => m[1])
  perArticle.push({ id: row.id, status: row.status, count: found.length })
  found.forEach(u => urls.add(u))
}

const zero = perArticle.filter(a => a.count === 0)
const covered = perArticle.length - zero.length
const listUrls = [...urls]
console.log(`有正文图文章: ${covered}/${perArticle.length}，正文图总数: ${listUrls.length}`)
if (zero.length) console.log('无正文图:', zero.map(a => `${a.id}(${a.status})`).join(', '))

const failed = []
for (const u of listUrls) {
  let r = await fetch(API + u, { method: 'HEAD' })
  if (r.status === 405 || r.status === 501) r = await fetch(API + u)
  const type = r.headers.get('content-type') || ''
  if (r.status !== 200 || !type.startsWith('image/')) failed.push(`${u} → ${r.status} ${type}`)
}
console.log(`图片可打开: ${listUrls.length - failed.length}/${listUrls.length}`)
for (const f of failed) console.log('FAIL', f)
console.log(failed.length ? 'RESULT: FAIL' : 'RESULT: PASS')
