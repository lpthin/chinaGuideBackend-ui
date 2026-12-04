// R7/R10 门户内容写路径 + 深水区只读巡检（2026-11-17）
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const ts = Date.now()
const TAG = `qa-tag-${ts}`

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
let bannerId = null, tagId = null
try {
  // ---------- Banner 全生命周期 ----------
  const created = await call('POST', '/api/portal/banners', {
    siteId: SITE, title: `QA Banner ${ts}`, subtitle: 'temporary', imageUrl: '/uploads/1070/7546b546-1e90-4534-a6d2-d31ac69435cc.webp',
    linkUrl: '', linkType: 'NONE', status: 'ENABLED', sortOrder: 0,
  })
  bannerId = created.data && created.data.id
  log('Banner 新建', created.success && !!bannerId, `id=${bannerId} status=${created.data && created.data.status}`)
  const got = await call('GET', `/api/portal/banners/${bannerId}`)
  log('Banner 详情', got.success && got.data.title === `QA Banner ${ts}`, `title=${got.data && got.data.title}`)
  const updated = await call('PUT', `/api/portal/banners/${bannerId}`, { title: `QA Banner ${ts} v2` })
  log('Banner 编辑', updated.success && updated.data.title === `QA Banner ${ts} v2`, `title=${updated.data && updated.data.title}`)
  const disabled = await call('POST', `/api/portal/banners/${bannerId}/disable`)
  log('Banner 停用', disabled.success && disabled.data.status === 'DISABLED', `status=${disabled.data && disabled.data.status}`)
  const enabled = await call('POST', `/api/portal/banners/${bannerId}/enable`)
  log('Banner 启用', enabled.success && enabled.data.status === 'ENABLED', `status=${enabled.data && enabled.data.status}`)
  const sorted = await call('POST', '/api/portal/banners/sort', [{ id: bannerId, sortOrder: 3 }])
  const afterSort = await call('GET', `/api/portal/banners/${bannerId}`)
  log('Banner 排序', sorted.success && afterSort.data.sort === 3, `sort=${afterSort.data && afterSort.data.sort}`)
  const del = await call('DELETE', `/api/portal/banners/${bannerId}`)
  const gone = await call('GET', `/api/portal/banners/${bannerId}`)
  log('Banner 删除', del.success && !gone.success, `读回=${gone.success ? '仍存在' : '已删除'}`)
  bannerId = null

  // ---------- 知识标签写路径 ----------
  const tagCreated = await call('POST', '/api/knowledge/tags', { name: TAG, color: '#123456', description: 'QA temporary tag' })
  tagId = tagCreated.data && tagCreated.data.id
  log('知识标签新建', tagCreated.success && !!tagId, `id=${tagId}`)
  const tagDel = await call('DELETE', `/api/knowledge/tags/${tagId}`)
  log('知识标签删除', tagDel.success, `code=${tagDel.body && tagDel.body.code}`)
  tagId = null
  const tags = await call('GET', `/api/knowledge/tags?tenantId=${TENANT}`)
  const used = ((tags.data && (tags.data.records || tags.data)) || []).find(t => (t.useCount || 0) > 0)
  if (used) {
    const delUsed = await call('DELETE', `/api/knowledge/tags/${used.id}`)
    log('已使用标签删除被拒', !delUsed.success && JSON.stringify(delUsed.body).includes('使用'), `tag=${used.name} code=${used && delUsed.body && delUsed.body.code}`)
  } else {
    log('已使用标签删除被拒（当前无已使用标签，N/A）', true, '知识库当前没有已被使用的标签')
  }

  // ---------- 深水区只读巡检：能读回就记 OK，404/500 记 FAIL ----------
  const reads = [
    ['知识卡片', `/api/knowledge/cards?tenantId=${TENANT}&page=1&size=10`],
    ['知识图谱', `/api/knowledge/graph?tenantId=${TENANT}`],
    ['知识分类', `/api/knowledge/categories/all?tenantId=${TENANT}`],
    ['知识任务', `/api/knowledge/tasks?tenantId=${TENANT}`],
    ['知识检索', `/api/knowledge/search?keyword=visa&tenantId=${TENANT}`],
    ['站点区块', `/api/admin/sites/${SITE}/sections`],
    ['骨架库', `/api/admin/portal/skeletons?siteId=${SITE}`],
    ['主题皮肤', '/api/portal/theme-presets'],
    ['主题变量', '/api/portal/theme-presets/tokens'],
    ['站点装配任务', `/api/admin/portal/assemble-jobs?siteId=${SITE}`],
    ['参考站', '/api/portal/reference-sites'],
    ['引用探测', `/api/admin/portal/citation-probes?siteId=${SITE}&limit=10`],
    ['引用统计', `/api/portal/citations/summary?siteId=${SITE}`],
    ['运营客户', `/api/billing/customers?tenantId=${TENANT}&page=1&size=10`],
    ['运营案例', `/api/operation/cases?tenantId=${TENANT}&page=1&size=10`],
    ['GEO 活动', `/api/geo/campaign/list?tenantId=${TENANT}&page=1&size=10`],
    ['GEO 词表', '/api/geo/campaign/vocabulary'],
    ['通知', `/api/notifications?tenantId=${TENANT}&page=1&size=10`],
    ['报警规则', `/api/admin/alert/rules?tenantId=${TENANT}`],
    ['报警记录', `/api/admin/alert/records?tenantId=${TENANT}&page=1&size=10`],
    ['审计日志', `/api/admin/audit-logs?tenantId=${TENANT}&page=1&size=10`],
    ['AI 模型配置', `/api/ai/model-configs?tenantId=${TENANT}`],
    ['提示词模板', `/api/admin/sites/${SITE}/prompt-templates`],
    ['钱包', `/api/billing/wallet?tenantId=${TENANT}`],
    ['发票', `/api/billing/invoices?tenantId=${TENANT}&page=1&size=10`],
    ['流水', `/api/billing/transactions?tenantId=${TENANT}&page=1&size=10`],
    ['媒体存储配置', '/api/media/storage/config'],
    ['门户巡检', `/api/portal/health/findings?tenantId=${TENANT}&page=1&size=10`],
    ['工单', `/api/portal/tickets?tenantId=${TENANT}&page=1&size=10`],
    ['客服会话', `/api/portal/support-tickets/admin/list?tenantId=${TENANT}&page=1&size=10`],
  ]
  for (const [name, path] of reads) {
    const r = await call('GET', path)
    const count = r.data == null ? 0 : Array.isArray(r.data) ? r.data.length : (r.data.records ? r.data.records.length : Object.keys(r.data).length)
    log(`读口：${name}`, r.status === 200 && r.success, `HTTP ${r.status} code=${r.body && r.body.code} items=${count}`)
  }
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  if (bannerId) { try { await call('DELETE', `/api/portal/banners/${bannerId}`) } catch {} }
  if (tagId) { try { await call('DELETE', `/api/knowledge/tags/${tagId}`) } catch {} }
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
