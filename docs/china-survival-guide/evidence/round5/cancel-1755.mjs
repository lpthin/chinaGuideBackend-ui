const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
const r = await (await fetch(`${API}/api/admin/site-briefs/1755/cancel`, {
  method: 'POST', headers: H, body: JSON.stringify({ reason: 'UAT 验收完成，清理测试候选' })
})).json()
console.log(r.success, JSON.stringify(r.data || r.message).slice(0, 240))
