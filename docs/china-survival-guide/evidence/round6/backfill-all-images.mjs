// 存量文章批量补正文配图（2026-11-17）：逐篇调用系统补图接口，已有图的跳过
const API = 'http://127.0.0.1:8080'
const TENANT = 1070

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }
const images = md => (String(md || '').match(/!\[/g) || []).length
const sleep = ms => new Promise(r => setTimeout(r, ms))

const ids = []
for (let page = 1; page <= 5; page++) {
  const resp = await (await fetch(`${API}/api/articles?tenantId=${TENANT}&page=${page}&size=100`, { headers: H })).json()
  const rows = (resp.data && (resp.data.records || resp.data)) || []
  for (const row of rows) ids.push(row.id)
  if (rows.length < 100) break
}
console.log('文章总数:', ids.length)

let skipped = 0, filled = 0, zero = 0, failed = 0, totalAdded = 0
for (const id of ids) {
  try {
    const detail = await (await fetch(`${API}/api/workspace/articles/${id}?tenantId=${TENANT}`, { headers: H })).json()
    const before = images(detail.data && detail.data.content)
    if (before > 0) { skipped++; continue }
    const r = await (await fetch(`${API}/api/workspace/articles/${id}/inline-images?tenantId=${TENANT}`, {
      method: 'POST', headers: H, body: '{}'
    })).json()
    if (!r.success) { failed++; console.log('FAIL', id, r.message); continue }
    const added = Number(r.data && r.data.added) || 0
    totalAdded += added
    if (added > 0) { filled++; console.log(`OK ${id} 新增 ${added} 张`) } else { zero++; console.log(`ZERO ${id} 无可配图小节或生图不可用`) }
  } catch (e) {
    failed++
    console.log('ERR', id, e.message)
  }
  await sleep(150)
}
console.log(`总结：跳过(已有图) ${skipped}，补图成功 ${filled}，补 0 张 ${zero}，失败 ${failed}，共新增 ${totalAdded} 张`)
console.log(failed || zero ? 'RESULT: PARTIAL' : 'RESULT: PASS')
