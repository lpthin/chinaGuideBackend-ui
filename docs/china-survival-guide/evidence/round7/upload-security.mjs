// R12 上传安全探针（2026-11-17）：SVG/HTML 伪扩展名与文本文件，验证是否被类型闸拦、落盘后以什么 Content-Type 服务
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
const created = []
async function upload(name, type, content) {
  const fd = new FormData()
  fd.append('file', new Blob([content], { type }), name)
  const r = await fetch(`${API}/api/media/upload?tenantId=${TENANT}`, { method: 'POST', headers: H, body: fd })
  const j = await r.json().catch(() => null)
  if (j && j.data && j.data.id) created.push(j.data.id)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
async function servedType(path) {
  const r = await fetch(API + path)
  return { status: r.status, type: r.headers.get('content-type') }
}
try {
  const png = await upload('qa-ok.png', 'image/png', Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  log('正常 PNG 仍可上传', png.success, `HTTP ${png.status} mime=${png.data && png.data.mimeType} url=${png.data && png.data.url}`)

  const svg = await upload('qa-probe.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  log('SVG 上传', !svg.success, `HTTP ${svg.status} code=${svg.body && svg.body.code} mime=${svg.data && svg.data.mimeType}`)
  if (svg.success && svg.data && svg.data.url) {
    const s = await servedType(svg.data.url)
    log('SVG 落盘后的 Content-Type', !String(s.type).includes('svg'), `${s.type} url=${svg.data.url}`)
  }

  const html = await upload('qa-probe.html', 'text/html', '<html><body><script>alert(1)</script></body></html>')
  log('HTML 上传', !html.success, `HTTP ${html.status} code=${html.body && html.body.code} mime=${html.data && html.data.mimeType}`)
  if (html.success && html.data && html.data.url) {
    const s = await servedType(html.data.url)
    log('HTML 落盘后的 Content-Type', !String(s.type).includes('html'), `${s.type} url=${html.data.url}`)
  }

  const txt = await upload('qa-probe.txt', 'text/plain', 'plain text probe')
  log('TXT 上传', !txt.success, `HTTP ${txt.status} code=${txt.body && txt.body.code} mime=${txt.data && txt.data.mimeType}`)

  const traversal = await upload('../../qa-traversal.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"/>')
  log('路径穿越文件名', !traversal.success || !String(traversal.data && traversal.data.url || '').includes('..'),
    `HTTP ${traversal.status} url=${traversal.data && traversal.data.url} mime=${traversal.data && traversal.data.mimeType}`)
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  for (const id of created) { try { await fetch(`${API}/api/media/${id}?tenantId=${TENANT}`, { method: 'DELETE', headers: H }) } catch {} }
  log('清理测试素材', true, `deleted=${created.length}`)
}
console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
