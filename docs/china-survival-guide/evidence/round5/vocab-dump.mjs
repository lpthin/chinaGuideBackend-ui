const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const v = (await (await fetch(`${API}/api/portal/vocabulary`, {
  headers: { Authorization: 'Bearer ' + token }
})).json()).data
for (const q of v.questions || []) {
  if (q.select === 'pages' || q.select === 'textarea' || q.select === 'text') continue
  console.log(q.key, '=>', (q.options || []).map(o => o.code).join(' | '))
}
console.log('demo keys:', Object.keys(v).join(','))
console.log('demoModes:', JSON.stringify(v.demoContentModes || v.demoContentMode || v.demoModes || '').slice(0, 400))
