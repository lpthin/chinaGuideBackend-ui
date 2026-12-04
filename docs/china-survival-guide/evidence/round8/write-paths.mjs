// Round8 写路径补测（2026-11-17）：计费客户、知识卡片、运营案例、客服工单
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const ts = Date.now()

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
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
const ids = {}

try {
  // 1) 计费客户
  const c1 = await call('POST', `/api/billing/customers?tenantId=${TENANT}`, {
    companyName: `QA Billing ${ts}`, contactPerson: 'QA', phone: '13800000000', email: `qa${ts}@example.com`, level: 'normal', status: 'active',
  })
  ids.billing = c1.data && c1.data.id
  log('计费客户新建', c1.success && !!ids.billing, `id=${ids.billing}`)
  const c1get = await call('GET', `/api/billing/customers/${ids.billing}`)
  log('计费客户详情', c1get.success && c1get.data.companyName === `QA Billing ${ts}`, `name=${c1get.data && c1get.data.companyName}`)
  const c1upd = await call('PUT', `/api/billing/customers/${ids.billing}`, {
    companyName: `QA Billing ${ts} v2`, contactPerson: 'QA2', phone: '13800000001', email: `qa${ts}@example.com`, status: 'active',
  })
  log('计费客户编辑', c1upd.success && c1upd.data.companyName === `QA Billing ${ts} v2`, `name=${c1upd.data && c1upd.data.companyName}`)
  const c1status = await call('PATCH', `/api/billing/customers/${ids.billing}/status`, { status: 'disabled' })
  log('计费客户停用', c1status.success, `status=${c1status.status}`)
  const c1del = await call('DELETE', `/api/billing/customers/${ids.billing}`)
  const c1gone = await call('GET', `/api/billing/customers/${ids.billing}`)
  log('计费客户删除', c1del.success && !c1gone.success, `读回=${c1gone.success ? '仍存在' : '已删除'}`)
  ids.billing = null

  // 2) 知识卡片
  const k1 = await call('POST', '/api/knowledge/cards', {
    title: `QA Knowledge Card ${ts}`, summary: 'temporary', content: 'Round8 write-path fixture', status: 'active', tags: 'qa,temp',
  })
  ids.card = k1.data && k1.data.id
  log('知识卡片新建', k1.success && !!ids.card, `id=${ids.card}`)
  const k1get = await call('GET', `/api/knowledge/cards/${ids.card}`)
  log('知识卡片详情', k1get.success && k1get.data.title === `QA Knowledge Card ${ts}`, `title=${k1get.data && k1get.data.title}`)
  const k1upd = await call('PUT', `/api/knowledge/cards/${ids.card}`, { title: `QA Knowledge Card ${ts} v2`, content: 'updated' })
  const k1after = await call('GET', `/api/knowledge/cards/${ids.card}`)
  log('知识卡片编辑', k1upd.success && k1after.data.title === `QA Knowledge Card ${ts} v2`, `title=${k1after.data && k1after.data.title}`)
  const k1del = await call('DELETE', `/api/knowledge/cards/${ids.card}`)
  log('知识卡片删除', k1del.success, `HTTP ${k1del.status}`)
  ids.card = null

  // 3) 运营案例
  const op1 = await call('POST', '/api/operation/cases', {
    customerName: `QA Case Customer ${ts}`, industry: 'travel', title: `QA Case ${ts}`, summary: 'temporary', content: 'Round8 case fixture', status: 'DRAFT', tags: 'qa',
  })
  ids.case = op1.data && op1.data.id
  log('运营案例新建', op1.success && !!ids.case, `id=${ids.case}`)
  const opGet = await call('GET', `/api/operation/cases/${ids.case}`)
  log('运营案例详情', opGet.success && opGet.data.customerName === `QA Case Customer ${ts}`, `name=${opGet.data && opGet.data.customerName}`)
  const opUpd = await call('PUT', `/api/operation/cases/${ids.case}`, { customerName: `QA Case Customer ${ts}`, title: `QA Case ${ts} v2` })
  const opAfter = await call('GET', `/api/operation/cases/${ids.case}`)
  log('运营案例编辑', opUpd.success && opAfter.data.title === `QA Case ${ts} v2`, `title=${opAfter.data && opAfter.data.title}`)
  const opDel = await call('DELETE', `/api/operation/cases/${ids.case}`)
  const opGone = await call('GET', `/api/operation/cases/${ids.case}`)
  log('运营案例删除', opDel.success && !opGone.success, `读回=${opGone.success ? '仍存在' : '已删除'}`)
  ids.case = null

  // 4) 客服工单：提交 → 我的列表 → 平台回复 → 关闭
  const t1 = await call('POST', '/api/portal/support-tickets', {
    topic: `QA Ticket ${ts}`, content: 'Round8 support ticket fixture', siteId: SITE,
  })
  ids.ticket = t1.data && t1.data.id
  log('工单提交', t1.success && !!ids.ticket, `id=${ids.ticket} status=${t1.data && t1.data.status}`)
  const mine = await call('GET', '/api/portal/support-tickets')
  const mineRows = (mine.data && (mine.data.records || mine.data)) || []
  log('我的工单列表可见', mineRows.some(x => x.id === ids.ticket), `items=${mineRows.length}`)
  const reply = await call('PUT', `/api/portal/support-tickets/admin/${ids.ticket}/reply`, { replyContent: 'QA auto reply' })
  log('平台回复', reply.success && reply.data.replyContent === 'QA auto reply', `reply=${reply.data && reply.data.replyContent}`)
  const close = await call('PUT', `/api/portal/support-tickets/admin/${ids.ticket}/close`)
  log('平台关闭工单', close.success && String(close.data.status).toLowerCase().includes('closed'), `status=${close.data && close.data.status}`)
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  if (ids.billing) { try { await call('DELETE', `/api/billing/customers/${ids.billing}`) } catch {} }
  if (ids.card) { try { await call('DELETE', `/api/knowledge/cards/${ids.card}`) } catch {} }
  if (ids.case) { try { await call('DELETE', `/api/operation/cases/${ids.case}`) } catch {} }
  log('测试数据清理（工单保留 id 供外部清理）', true, `ticket=${ids.ticket || '无'}`)
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
