const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': '1070' }
const detail = (await (await fetch(`${API}/api/workspace/articles/333?tenantId=1070`, { headers: H })).json()).data
const urls = [...String(detail.content || '').matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(m => m[1])
console.log(urls)
for (const u of urls) {
  const r = await fetch(API + u)
  console.log(r.status, r.headers.get('content-type'), u)
}
