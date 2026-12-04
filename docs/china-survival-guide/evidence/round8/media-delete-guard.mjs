// Round8 素材删除闸（2026-11-17）：被正文引用的素材不能删；未被引用的临时素材可以删
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) }
const results = []
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}
try {
  // 247 = 文章 329 正文里正在引用的图
  const blocked = await fetch(`${API}/api/media/247?tenantId=${TENANT}`, { method: 'DELETE', headers: H })
  const blockedJson = await blocked.json().catch(() => null)
  log('被正文引用的素材不能删', blockedJson && blockedJson.success === false
    && String(blockedJson.code).includes('MEDIA_IN_USE'), `code=${blockedJson && blockedJson.code}`)

  const fd = new FormData()
  fd.append('file', new Blob([Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'qa-delete-ok.png')
  const up = await fetch(`${API}/api/media/upload?tenantId=${TENANT}`, { method: 'POST', headers: H, body: fd })
  const upJson = await up.json().catch(() => null)
  const id = upJson && upJson.data && upJson.data.id
  log('上传临时素材', !!id, `id=${id}`)
  if (id) {
    const del = await fetch(`${API}/api/media/${id}?tenantId=${TENANT}`, { method: 'DELETE', headers: H })
    const delJson = await del.json().catch(() => null)
    log('未被引用的素材可以删', delJson && delJson.success === true, `code=${delJson && delJson.code}`)
  }
} catch (e) {
  log('执行异常', false, e.message)
}
console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
