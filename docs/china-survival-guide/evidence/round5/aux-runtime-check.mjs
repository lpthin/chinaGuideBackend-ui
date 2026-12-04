// 辅助面验收：GEO sitemap 预览、公开栏目页、演示站状态接口的键名（只读）
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE_CODE = 'brief-1690-a2-c2'

async function main() {
  const t = (await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })).json()).data.token
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  // 1) GEO 预览 sitemap：栏目地址必须是 /p/<slug>
  const sitemap = await (await fetch(`${API}/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`, { headers: H })).json()
  const text = String(sitemap.data || '')
  const hasColumnLinks = text.includes('/p/entry-visa')
  const hasLegacyLinks = text.includes('/categories/')
  console.log('sitemap: 含 /p/entry-visa =', hasColumnLinks, '；含旧 /categories/ =', hasLegacyLinks, '；行数:', text.split('\n').filter(Boolean).length)
  if (!hasColumnLinks) { console.log('FAIL sitemap 没有栏目页链接'); process.exitCode = 1 }
  if (hasLegacyLinks) { console.log('FAIL sitemap 仍在出旧分类链接'); process.exitCode = 1 }

  // 2) 公开栏目页 200
  const page = await (await fetch(`${API}/api/portal/public/p/entry-visa?site=${SITE_CODE}`)).json()
  console.log('公开 /p/entry-visa:', page.success, page.data && page.data.title)
  if (!page.success) { console.log('FAIL 栏目页打不开'); process.exitCode = 1 }

  // 3) 演示站状态：接口可读，且不再出现旧 categories 键（bootstrap 的键名迁移由 DemoSiteServiceTest 钉住）
  const demo = await (await fetch(`${API}/api/admin/tenants/${TENANT}/demo-status`, { headers: H })).json()
  const data = demo.data || {}
  console.log('demo-status keys:', Object.keys(data).join(','), '；demo =', JSON.stringify(data.demo))
  if (!demo.success) { console.log('FAIL demo-status 读不到'); process.exitCode = 1 }
  // 演示内容的键已从 categories 改成 columns：两个键都不能再出现旧名字
  if (!data.demo || !Object.prototype.hasOwnProperty.call(data.demo, 'columns')) {
    console.log('FAIL demo-status.demo 没有 columns 键'); process.exitCode = 1
  }
  if (data.demo && Object.prototype.hasOwnProperty.call(data.demo, 'categories')) {
    console.log('FAIL demo-status.demo 仍回 categories 旧键'); process.exitCode = 1
  }

  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
