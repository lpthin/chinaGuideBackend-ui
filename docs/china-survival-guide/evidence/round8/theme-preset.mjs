// Round8 主题皮肤写路径（2026-11-17）：临时栏目页 → 存皮肤 → 列表 → 应用到同页 → 删皮肤 → 删页
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const ts = Date.now()
const SLUG = `csg-qa-skin-${ts}`

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }
const results = []
let pageId = null, presetId = null
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
async function findPage(slug) {
  const list = await call('GET', `/api/portal/pages?siteId=${SITE}&pageKind=column`)
  const rows = (list.data && (list.data.records || list.data)) || []
  return rows.find(p => p.slug === slug) || null
}

try {
  const create = await call('POST', `/api/portal/pages/columns?siteId=${SITE}`, {
    columns: [{ slug: SLUG, title: `QA Skin Column ${ts}`, description: 'Temporary skin fixture.' }],
  })
  const row = (create.data || [])[0]
  log('建临时栏目页', create.success && row && row.created, JSON.stringify(row))
  const page = await findPage(SLUG)
  pageId = page && page.id
  log('找到临时页', !!pageId, `pageId=${pageId} version=${page && page.version}`)
  if (!pageId) throw new Error('临时页未建出')

  // 先给页面写一份合法主题，皮肤才有 token 可沉淀
  const themed = await call('PUT', `/api/portal/pages/${pageId}/layout`, {
    baseVersion: page.version, layoutJson: page.layoutJson,
    themeJson: '{"colorPrimary":"#0f766e","colorAccent":"#f59e0b"}', note: 'Round8 skin fixture',
  })
  log('写页面主题', themed.success, `version=${themed.data && themed.data.version}`)

  const skin = await call('POST', '/api/portal/theme-presets', { pageId, name: `QA Skin ${ts}` })
  presetId = skin.data && skin.data.id
  log('存皮肤', skin.success && !!presetId, `presetId=${presetId}`)
  const list = await call('GET', '/api/portal/theme-presets')
  const rows = (list.data && (list.data.records || list.data)) || []
  log('皮肤列表可见', rows.some(x => x.id === presetId), `items=${rows.length}`)

  const latest = await call('GET', `/api/portal/pages/${pageId}`)
  const applied = await call('POST', `/api/portal/theme-presets/${presetId}/apply`, {
    pageId, baseVersion: latest.data && latest.data.version,
  })
  log('应用皮肤', applied.success && applied.data.themeJson && applied.data.themeJson.includes('0f766e'),
    `version=${applied.data && applied.data.version}`)

  const delPreset = await call('DELETE', `/api/portal/theme-presets/${presetId}`)
  log('删皮肤', delPreset.success, `HTTP ${delPreset.status}`)
  presetId = null
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  if (presetId) { try { await call('DELETE', `/api/portal/theme-presets/${presetId}`) } catch {} }
  if (pageId) {
    try { await call('POST', `/api/portal/pages/${pageId}/offline`) } catch {}
    try { await call('DELETE', `/api/portal/pages/${pageId}`) } catch {}
  }
  log('清理临时页', pageId ? !(await findPage(SLUG)) : true, `pageId=${pageId}`)
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
