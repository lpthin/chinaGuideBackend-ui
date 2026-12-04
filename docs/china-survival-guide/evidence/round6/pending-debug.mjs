const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': '1070' }
const r = await (await fetch(`${API}/api/workspace/reviews/pending?tenantId=1070`, { headers: H })).json()
console.log('success', r.success, 'keys', r.data && Object.keys(r.data))
const rows = r.data && (r.data.records || r.data)
console.log('rows', Array.isArray(rows) ? rows.length : rows)
if (Array.isArray(rows)) console.log(rows.slice(0, 3).map(a => `${a.id}:${a.slug}:${a.status}`))
