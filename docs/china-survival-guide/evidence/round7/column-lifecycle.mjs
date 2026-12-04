// R7 栏目页生命周期（2026-11-17）：建临时栏目 → 公开/导航/sitemap/llms 可见 → 改 slug → 旧地址 404/新地址 200
// → 改版式生成版本 → 回滚版本 → 下线（全站撤下）→ 重新发布 → 删除 → 全站复原
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const SITE_CODE = 'brief-1690-a2-c2'
const ts = Date.now()
const SLUG = `csg-qa-col-${ts}`
const NEW_SLUG = `${SLUG}-renamed`

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

const results = []
let pageId = null
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
async function publicPage(slug) {
  const r = await fetch(`${API}/api/portal/public/p/${slug}?site=${SITE_CODE}`)
  const j = await r.json().catch(() => null)
  return { status: r.status, ok: r.status === 200 && j && j.success !== false }
}
async function text(path) {
  const r = await fetch(API + path, { headers: H })
  return await r.text()
}
async function findPage(slug) {
  const list = await call('GET', `/api/portal/pages?siteId=${SITE}&pageKind=column`)
  const rows = (list.data && (list.data.records || list.data)) || []
  return rows.find(p => p.slug === slug) || null
}
/** 精确数某个页面 URL 在文本中出现几次：不能拿 includes 查旧 slug（新 slug 以旧 slug 开头会假阳性） */
function pageUrlCount(txt, slug) {
  const re = new RegExp(`/p/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9-])`, 'g')
  return (txt.match(re) || []).length
}

try {
  // 1) 建临时栏目页
  const create = await call('POST', `/api/portal/pages/columns?siteId=${SITE}`, {
    columns: [{ slug: SLUG, title: `QA Temp Column ${ts}`, description: 'Temporary QA column page; removed after the run.' }],
  })
  const createdRow = (create.data || [])[0]
  log('建临时栏目页', create.success && createdRow && createdRow.created === true, JSON.stringify(createdRow))
  const page = await findPage(SLUG)
  pageId = page && page.id
  log('列表里能找到这一页', !!pageId, `pageId=${pageId} status=${page && page.status} kind=${page && page.pageKind}`)
  log('建页自动补 SEO 描述', !!(page && page.seoDescription && page.seoDescription.trim()), `seoDescription=${page && page.seoDescription}`)
  if (!pageId) throw new Error('临时栏目页未建出：' + JSON.stringify(create.body))

  // 2) 公开页 / 导航 / sitemap / llms 都能看到
  log('公开页可打开', (await publicPage(SLUG)).ok, `/p/${SLUG}`)
  const nav = await call('GET', `/api/portal/public/nav?site=${SITE_CODE}`)
  const navText = JSON.stringify(nav.body)
  log('导航含这一页', navText.includes(`/p/${SLUG}`), `nav items=${JSON.stringify(nav.data).length}`)
  const sitemap1 = await text(`/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`)
  log('sitemap 含这一页', sitemap1.includes(`/p/${SLUG}`), `sitemap 长度=${sitemap1.length}`)
  const llms1 = await text(`/api/geoseo/config/preview/llms?tenantId=${TENANT}`)
  log('llms 含这一页', llms1.includes(`/p/${SLUG}`), `llms 长度=${llms1.length}`)

  // 3) SEO 描述补齐（发布门禁要用）
  const meta = await call('PUT', `/api/portal/pages/${pageId}`, {
    seoTitle: page.seoTitle || `QA Temp Column ${ts}`,
    seoDescription: 'Temporary QA column page for lifecycle acceptance.',
    title: page.title,
  })
  log('补 SEO 描述', meta.success, `seoTitle=${meta.data && meta.data.seoTitle}`)

  // 4) 已发布页不能直接改 slug：先被拒 → 下线 → 改名 → 重新发布
  const renameWhilePublished = await call('PUT', `/api/portal/pages/${pageId}`, { slug: NEW_SLUG, title: page.title })
  log('已发布页直接改名被拒', !renameWhilePublished.success
    && String(renameWhilePublished.body && renameWhilePublished.body.code).includes('SLUG_IMMUTABLE'),
    `code=${renameWhilePublished.body && renameWhilePublished.body.code}`)
  const offlineForRename = await call('POST', `/api/portal/pages/${pageId}/offline`)
  log('改名前下线', offlineForRename.success, `status=${offlineForRename.data && offlineForRename.data.status}`)
  const renamed = await call('PUT', `/api/portal/pages/${pageId}`, { slug: NEW_SLUG, title: page.title })
  log('改 slug', renamed.success && renamed.data && renamed.data.slug === NEW_SLUG, `slug=${renamed.data && renamed.data.slug}`)
  const republishAfterRename = await call('POST', `/api/portal/pages/${pageId}/publish`)
  log('改名后重新发布', republishAfterRename.success && republishAfterRename.data.status === 'published',
    `status=${republishAfterRename.data && republishAfterRename.data.status}`)
  log('旧地址 404', !(await publicPage(SLUG)).ok, `/p/${SLUG}`)
  log('新地址 200', (await publicPage(NEW_SLUG)).ok, `/p/${NEW_SLUG}`)
  const sitemap2 = await text(`/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`)
  log('sitemap 换到新地址', pageUrlCount(sitemap2, NEW_SLUG) > 0 && pageUrlCount(sitemap2, SLUG) === 0,
    `新=${pageUrlCount(sitemap2, NEW_SLUG)} 旧=${pageUrlCount(sitemap2, SLUG)}`)
  const llms2 = await text(`/api/geoseo/config/preview/llms?tenantId=${TENANT}`)
  log('llms 换到新地址', pageUrlCount(llms2, NEW_SLUG) > 0 && pageUrlCount(llms2, SLUG) === 0,
    `新=${pageUrlCount(llms2, NEW_SLUG)} 旧=${pageUrlCount(llms2, SLUG)}`)

  // 5) 改版式生成版本 → 回滚到第 1 版
  const before = await call('GET', `/api/portal/pages/${pageId}`)
  const originalTheme = before.data && before.data.themeJson
  const layoutUpdate = await call('PUT', `/api/portal/pages/${pageId}/layout`, {
    baseVersion: before.data && before.data.version,
    layoutJson: before.data && before.data.layoutJson,
    themeJson: '{"colorPrimary":"#123456"}',
    note: 'R7 版本回滚验收',
  })
  log('保存改版生成版本', layoutUpdate.success, `version=${layoutUpdate.data && layoutUpdate.data.version}`)
  const versions = await call('GET', `/api/portal/pages/${pageId}/versions`)
  const vrows = versions.data || []
  log('版本历史 >= 2', vrows.length >= 2, `versions=${vrows.length}`)
  const rollback = await call('POST', `/api/portal/pages/${pageId}/rollback/1`)
  const afterRollback = await call('GET', `/api/portal/pages/${pageId}`)
  log('回滚到第 1 版', rollback.success && (afterRollback.data.themeJson || '') === (originalTheme || ''),
    `theme=${afterRollback.data && afterRollback.data.themeJson}`)

  // 6) 下线：公开页与 sitemap/llms 都撤下
  const offline = await call('POST', `/api/portal/pages/${pageId}/offline`)
  log('下线', offline.success && offline.data.status === 'offline', `status=${offline.data && offline.data.status}`)
  log('下线后公开页 404', !(await publicPage(NEW_SLUG)).ok, `/p/${NEW_SLUG}`)
  const sitemap3 = await text(`/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`)
  const llms3 = await text(`/api/geoseo/config/preview/llms?tenantId=${TENANT}`)
  log('下线后 sitemap 撤下', !sitemap3.includes(`/p/${NEW_SLUG}`), `含=${sitemap3.includes(`/p/${NEW_SLUG}`)}`)
  log('下线后 llms 撤下', !llms3.includes(`/p/${NEW_SLUG}`), `含=${llms3.includes(`/p/${NEW_SLUG}`)}`)

  // 7) 重新发布：公开页恢复
  const republish = await call('POST', `/api/portal/pages/${pageId}/publish`)
  log('重新发布', republish.success && republish.data.status === 'published', `status=${republish.data && republish.data.status}`)
  log('重新发布后公开页 200', (await publicPage(NEW_SLUG)).ok, `/p/${NEW_SLUG}`)

  // 8) 已发布页不能直接删：先下线再删除；两处都消失
  const delPublished = await call('DELETE', `/api/portal/pages/${pageId}`)
  log('已发布页直接删除被拒', !delPublished.success, `${delPublished.body && delPublished.body.code}`)
  const offline2 = await call('POST', `/api/portal/pages/${pageId}/offline`)
  log('删除前下线', offline2.success, `status=${offline2.data && offline2.data.status}`)
  const del = await call('DELETE', `/api/portal/pages/${pageId}`)
  log('删除临时栏目页', del.success, `pageId=${pageId} ${del.success ? '' : JSON.stringify(del.body)}`)
  log('删除后公开页 404', !(await publicPage(NEW_SLUG)).ok, `/p/${NEW_SLUG}`)
  log('删除后列表找不到', !(await findPage(NEW_SLUG)), `slug=${NEW_SLUG}`)
  pageId = null
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  if (pageId) {
    try { await call('POST', `/api/portal/pages/${pageId}/offline`) } catch {}
    try { await call('DELETE', `/api/portal/pages/${pageId}`) } catch {}
    log('清理临时栏目页', !(await findPage(NEW_SLUG)), `pageId=${pageId}`)
  }
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
