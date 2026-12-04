// 验收数据清理：删掉 UAT 草稿需求单 1754（只留证据）、删手动生成的草稿文章 333、把租户 1 的候选方案归档
const API = 'http://127.0.0.1:8080'
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': '1070', 'Content-Type': 'application/json' }

const del = await (await fetch(`${API}/api/workspace/articles/333?tenantId=1070`, { method: 'DELETE', headers: H })).json()
console.log('删除草稿文章 333:', del.success, del.message || '')

const cancel = await (await fetch(`${API}/api/admin/site-briefs/1755/cancel`, {
  method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}'
})).json()
console.log('归档候选需求单 1755:', cancel.success, JSON.stringify(cancel.data || cancel.message).slice(0, 200))
