// 对外暴露面一致性：sitemap / llms 不含草稿与待审稿，且栏目页齐全
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) }

const data = async path => (await (await fetch(API + path, { headers: H })).json()).data
const sitemap = String(await data(`/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`))
const llms = String(await data(`/api/geoseo/config/preview/llms?tenantId=${TENANT}`))
const slugs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
let bad = []
const check = (ok, msg) => { console.log(ok ? 'OK  ' : 'FAIL', msg); if (!ok) bad.push(msg) }

const draftSlugs = ['mobile-data-setup-uat', '12306', 'high-speed-rail']
// 已发布文章用的是各自 slug；草稿/待审 334、335 的 slug 不应出现在对外面。
// 注意：审核待审列表不带 slug，这里改从文章读口取（DTO 有 slug）。
const pendingResp = await data(`/api/articles?tenantId=${TENANT}&status=pending_review&page=1&size=20`)
const pending = (pendingResp && (pendingResp.records || pendingResp)) || []
const pendingSlugs = pending.map(a => a.slug).filter(Boolean)
check(pendingSlugs.length === 5, `待审 5 篇（实际 ${pendingSlugs.length}）`)
for (const slug of pendingSlugs) {
  check(!sitemap.includes('/news/' + slug), `sitemap 不应包含待审稿 ${slug}`)
  check(!llms.includes('/news/' + slug), `llms 不应包含待审稿 ${slug}`)
}
check(!sitemap.includes('/news/334') && !sitemap.includes('/news/335'), 'sitemap 不应包含 334/335 的 id 路径')

// 12 个栏目页都在 sitemap 里
for (const slug of ['entry-visa', 'payments-money', 'mobile-connectivity', 'transport-trains',
  'accommodation', 'food-dining', 'city-guides', 'health-medical', 'safety-emergencies',
  'culture-etiquette', 'emergency-toolkit', 'long-term-living']) {
  check(sitemap.includes('/p/' + slug), `sitemap 含栏目页 /p/${slug}`)
}
console.log('sitemap URL 数:', slugs.length)
console.log(bad.length ? `RESULT: FAIL（${bad.length}）` : 'RESULT: PASS')
