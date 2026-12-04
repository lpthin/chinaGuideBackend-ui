const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
const e = (await (await fetch(`${API}/api/admin/site-briefs/1755/estimate`, { method: 'POST', headers: H })).json()).data || {}
console.log(Object.keys(e).join(','))
for (const k of Object.keys(e)) {
  if (k !== 'requirementsSummary') console.log(k, '=', JSON.stringify(e[k]).slice(0, 300))
}
