// 栏目页生命周期与兼容别名（只读/应被拒的动作，不会真的删改数据）
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE_CODE = 'brief-1690-a2-c2'

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }
let bad = []
function expect(cond, msg) { console.log(cond ? 'OK  ' : 'FAIL', msg); if (!cond) bad.push(msg) }

// 1) 有文章的栏目页：删除/下线都必须被拒
const del = await (await fetch(`${API}/api/portal/pages/7926`, { method: 'DELETE', headers: H })).json()
expect(!del.success && String(del.message || '').includes('文章'), `有文章的栏目页删除应被拒（实际：${del.success} ${del.message || ''}）`)
const offline = await (await fetch(`${API}/api/portal/pages/7926/offline`, { method: 'POST', headers: H })).json()
expect(!offline.success && String(offline.message || '').includes('文章'), `有文章的栏目页下线应被拒（实际：${offline.success} ${offline.message || ''}）`)

// 2) 批量建栏目页：重复 slug 只跳过、不重复建
const dup = await (await fetch(`${API}/api/portal/pages/columns?siteId=1146`, {
  method: 'POST', headers: H, body: JSON.stringify({ columns: [{ slug: 'entry-visa', title: '重复建（应跳过）' }] })
})).json()
const dupRows = Array.isArray(dup.data) ? dup.data : []
expect(dup.success && dupRows.length === 1 && dupRows[0].created === false, `重复 slug 应 created=false（实际 ${JSON.stringify(dupRows)}）`)

// 3) 兼容别名 /news?category= 仍按栏目解析
const alias = await (await fetch(`${API}/api/portal/public/articles?category=entry-visa&site=${SITE_CODE}`)).json()
const aliasRows = (alias.data && (alias.data.records || alias.data)) || []
expect(alias.success && aliasRows.length === 7, `公开兼容别名 entry-visa 应 7 篇（实际 ${aliasRows.length}）`)
expect(aliasRows.every(a => (a.categoryName || '').trim()), '兼容别名的文章都应带栏目名')

// 4) 按栏目过滤后台读口
const byColumn = await (await fetch(`${API}/api/articles?tenantId=${TENANT}&columnPageId=7937&page=1&size=20`, { headers: H })).json()
const byColRows = (byColumn.data && (byColumn.data.records || byColumn.data)) || []
console.log('Long-Term Living 后台文章:', byColRows.length)
expect(byColumn.success && byColRows.length >= 3, `按栏目读口应至少 3 篇（实际 ${byColRows.length}）`)
expect(byColRows.every(a => a.columnPageId === 7937), '按栏目读口不应混入别的栏目')

console.log(bad.length ? `RESULT: FAIL（${bad.length}）` : 'RESULT: PASS')
