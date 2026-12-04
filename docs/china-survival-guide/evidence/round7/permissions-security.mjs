// R8 权限与账号安全（2026-11-17）：只读角色能否写内容、跨租户读写、未登录、重置密码/禁用/锁定
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const VIEWER_ROLE = 7
const ts = Date.now()
const U1 = `qa_viewer_${ts}`
const U2 = `qa_lock_${ts}`
const U3 = `qa_editor_${ts}`
const P1 = 'Qa123456'
const P2 = 'Qa654321'

async function login(username, password) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, token: j && j.data && j.data.token, data: j && j.data, success: !!(j && j.success) }
}
async function call(method, path, token, body, tenantHeader = TENANT) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (tenantHeader != null) headers['X-Tenant-Id'] = String(tenantHeader)
  const r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
async function uploadPng(token) {
  const fd = new FormData()
  fd.append('file', new Blob([Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'qa-role.png')
  const r = await fetch(`${API}/api/media/upload?tenantId=${TENANT}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) },
    body: fd,
  })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
const results = []
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}

const adminToken = (await login('admin', 'admin123')).token
let u1Id = null, u2Id = null, u3Id = null, tempArticleId = null, tempMediaId = null

try {
  // 1) 建只读用户并授 VIEWER
  const created = await call('POST', `/api/admin/users?tenantId=${TENANT}`, adminToken, {
    username: U1, nickname: 'QA Viewer', password: P1, email: `${U1}@example.com`,
  })
  u1Id = created.data && created.data.id
  log('建只读用户', created.success && !!u1Id, `id=${u1Id}`)
  const role = await call('POST', `/api/admin/users/${u1Id}/roles?tenantId=${TENANT}`, adminToken, { roleIds: [VIEWER_ROLE] })
  log('授予 VIEWER 角色', role.success, `roles=${JSON.stringify((await call('GET', `/api/admin/users/${u1Id}/roles?tenantId=${TENANT}`, adminToken)).data)}`)

  const viewer = await login(U1, P1)
  log('只读用户可登录', viewer.success && !!viewer.token, `permissions=${(viewer.data && viewer.data.permissions || []).length}`)
  const vt = viewer.token

  // 2) 读：自家文章 / 门户页
  const readArticles = await call('GET', `/api/articles?tenantId=${TENANT}&page=1&size=5`, vt)
  log('只读用户可读文章列表', readArticles.success && readArticles.data, `items=${((readArticles.data && readArticles.data.records) || []).length}`)
  const readPages = await call('GET', `/api/portal/pages?siteId=1146&pageKind=column`, vt)
  log('只读用户读门户页（应 403）', !readPages.success, `HTTP ${readPages.status} code=${readPages.body && readPages.body.code}`)

  // 3) 写：文章创建（关键越权探针）
  const writeArticle = await call('POST', `/api/articles?tenantId=${TENANT}`, vt, {
    siteId: 1146, columnPageId: 7927, title: `QA Viewer Write ${ts}`, slug: `qa-viewer-write-${ts}`,
    summary: '权限探针', contentMd: '# probe\n\npermission probe',
  })
  tempArticleId = writeArticle.data && writeArticle.data.id
  log('只读用户写文章（应 403）', !writeArticle.success, `HTTP ${writeArticle.status} code=${writeArticle.body && writeArticle.body.code} articleId=${tempArticleId}`)

  const writePage = await call('POST', `/api/portal/pages/columns?siteId=1146`, vt, {
    columns: [{ slug: `qa-viewer-page-${ts}`, title: 'QA Viewer Page' }],
  })
  log('只读用户建栏目页（应 403）', !writePage.success, `HTTP ${writePage.status} code=${writePage.body && writePage.body.code}`)
  const viewerUpload = await uploadPng(vt)
  log('只读用户上传素材（应 403）', !viewerUpload.success, `HTTP ${viewerUpload.status} code=${viewerUpload.body && viewerUpload.body.code}`)

  // 4) 非超管重置密码（应 403）
  const viewerReset = await call('PUT', `/api/admin/users/1/password?tenantId=${TENANT}`, vt, { newPassword: 'Hacked123' })
  log('只读用户重置他人密码（应 403）', !viewerReset.success, `HTTP ${viewerReset.status} code=${viewerReset.body && viewerReset.body.code}`)

  // 5) 未登录
  const anonArticles = await call('GET', `/api/articles?tenantId=${TENANT}`, null, undefined, null)
  log('未登录读文章（应 401/403）', anonArticles.status === 401 || anonArticles.status === 403 || !anonArticles.success,
    `HTTP ${anonArticles.status} code=${anonArticles.body && anonArticles.body.code}`)
  const anonPages = await call('GET', `/api/portal/pages?siteId=1146`, null, undefined, null)
  log('未登录读门户页（应 401/403）', anonPages.status === 401 || anonPages.status === 403 || !anonPages.success,
    `HTTP ${anonPages.status}`)

  // 6) 跨租户：拿 9999 读/写 1070 的文章
  const crossRead = await call('GET', `/api/articles/335?tenantId=9999`, adminToken, undefined, 9999)
  log('跨租户读文章被拒', !crossRead.success, `code=${crossRead.body && crossRead.body.code}`)
  if (tempArticleId) {
    const crossWrite = await call('PUT', `/api/articles/${tempArticleId}?tenantId=9999`, adminToken,
      { title: 'cross tenant write probe' }, 9999)
    log('跨租户写文章被拒', !crossWrite.success, `code=${crossWrite.body && crossWrite.body.code}`)
  }

  // 7) 管理员重置密码：旧密码失效、新密码可登录
  const reset = await call('PUT', `/api/admin/users/${u1Id}/password?tenantId=${TENANT}`, adminToken, { newPassword: P2 })
  log('管理员重置密码', reset.success, `code=${reset.body && reset.body.code}`)
  log('旧密码失效', !(await login(U1, P1)).success, 'old password should fail')
  const newLogin = await login(U1, P2)
  log('新密码可登录', newLogin.success, 'new password should work')

  // 8) 自重置被拒
  const selfReset = await call('PUT', `/api/admin/users/1/password?tenantId=${TENANT}`, adminToken, { newPassword: 'AdminNew123' })
  log('超管重置自己密码被拒', !selfReset.success, `code=${selfReset.body && selfReset.body.code}`)

  // 9) 禁用后登录被拒
  const disable = await call('PATCH', `/api/admin/users/${u1Id}/status?tenantId=${TENANT}`, adminToken, { status: 'disabled' })
  log('禁用用户', disable.success, `status=${disable.status}`)
  const disabledLogin = await login(U1, P2)
  log('禁用后登录被拒', !disabledLogin.success, `code=${disabledLogin.body && disabledLogin.body.code}`)

  // 9b) 内容编辑角色：不能因为加闸被误伤（可建稿/读栏目/传图）
  const created3 = await call('POST', `/api/admin/users?tenantId=${TENANT}`, adminToken, {
    username: U3, nickname: 'QA Editor', password: P1,
  })
  u3Id = created3.data && created3.data.id
  log('建内容编辑用户', created3.success && !!u3Id, `id=${u3Id}`)
  const role3 = await call('POST', `/api/admin/users/${u3Id}/roles?tenantId=${TENANT}`, adminToken, { roleIds: [3] })
  log('授予 CONTENT_EDITOR', role3.success, '')
  const editor = await login(U3, P1)
  log('内容编辑可登录', editor.success, `permissions=${(editor.data && editor.data.permissions || []).length}`)
  const et = editor.token
  const editorPages = await call('GET', `/api/portal/pages?siteId=1146&pageKind=column`, et)
  log('内容编辑可读栏目页', editorPages.success, `HTTP ${editorPages.status}`)
  const editorCreate = await call('POST', `/api/articles?tenantId=${TENANT}`, et, {
    siteId: 1146, columnPageId: 7927, title: `QA Editor Write ${ts}`, slug: `qa-editor-write-${ts}`,
    summary: 'editor probe', contentMd: '# probe\n\neditor write probe',
  })
  const editorArticleId = editorCreate.data && editorCreate.data.id
  log('内容编辑可建稿', editorCreate.success && !!editorArticleId, `articleId=${editorArticleId}`)
  if (editorArticleId) {
    const editorDelete = await call('DELETE', `/api/articles/${editorArticleId}?tenantId=${TENANT}`, et)
    log('内容编辑可删自己建的空稿', editorDelete.success, `HTTP ${editorDelete.status}`)
  }
  const editorUpload = await uploadPng(et)
  tempMediaId = editorUpload.data && editorUpload.data.id
  log('内容编辑可上传素材', editorUpload.success && !!tempMediaId, `mediaId=${tempMediaId}`)

  // 10) 登录失败锁定：另建一个用户测
  const created2 = await call('POST', `/api/admin/users?tenantId=${TENANT}`, adminToken, {
    username: U2, nickname: 'QA Lock', password: P1,
  })
  u2Id = created2.data && created2.data.id
  log('建锁定测试用户', created2.success && !!u2Id, `id=${u2Id}`)
  // dev profile 的 max-failures=10（prod 是 5），这里按 11 次连续失败来撞锁
  let lastBad = null
  for (let i = 0; i < 11; i++) lastBad = await login(U2, 'WrongPass1')
  const locked = await login(U2, P1)
  log('连续失败后锁定', !locked.success && String(locked.body && locked.body.code).includes('ACCOUNT_LOCKED'),
    `最后失败=${lastBad && lastBad.body && lastBad.body.code} 正确密码=${locked.body && locked.body.code}`)
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  if (tempArticleId) { try { await call('DELETE', `/api/articles/${tempArticleId}?tenantId=${TENANT}`, adminToken) } catch {} }
  if (tempMediaId) { try { await fetch(`${API}/api/media/${tempMediaId}?tenantId=${TENANT}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + adminToken, 'X-Tenant-Id': String(TENANT) } }) } catch {} }
  if (u1Id) { try { await call('DELETE', `/api/admin/users/${u1Id}?tenantId=${TENANT}`, adminToken) } catch {} }
  if (u2Id) { try { await call('DELETE', `/api/admin/users/${u2Id}?tenantId=${TENANT}`, adminToken) } catch {} }
  if (u3Id) { try { await call('DELETE', `/api/admin/users/${u3Id}?tenantId=${TENANT}`, adminToken) } catch {} }
  const users = await call('GET', `/api/admin/users?tenantId=${TENANT}&keyword=qa_&page=1&size=50`, adminToken)
  const rows = ((users.data && (users.data.records || users.data)) || []).filter(u => [U1, U2, U3].includes(u.username))
  log('清理临时用户', rows.length === 0, `残留=${rows.length} probeArticle=${tempArticleId ? '已删' : '无'}`)
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
