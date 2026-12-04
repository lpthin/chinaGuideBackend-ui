// 页面即栏目（V217）上线后数据核对：77 篇是否全部挂上栏目页、12 页是否升格 column、导航是否无重复入口
const API = 'http://127.0.0.1:8080'
const TENANT = { 'X-Tenant-Id': '1070' }
const SITE_ID = 1146

async function token() {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })
  return (await r.json()).data.token
}

async function main() {
  const t = await token()
  const H = { Authorization: 'Bearer ' + t, ...TENANT }

  // 1) 页面：本站 pageKind 分布
  const pages = await (await fetch(`${API}/api/portal/pages?siteId=${SITE_ID}&tenantId=1070`, { headers: H })).json()
  const list = pages.data || []
  const kinds = {}
  const columns = []
  for (const p of list) {
    kinds[p.pageKind] = (kinds[p.pageKind] || 0) + 1
    if (p.pageKind === 'column') columns.push({ id: p.id, slug: p.slug, title: p.title, status: p.status, navSort: p.navSort })
  }

  // 2) 文章：本站有多少篇、多少篇没有栏目页
  let total = 0, missing = 0, drafts = 0
  const byColumn = {}
  for (let page = 1; page <= 20; page++) {
    const r = await (await fetch(`${API}/api/article?tenantId=1070&siteId=${SITE_ID}&page=${page}&size=50`, { headers: H })).json()
    const rows = (r.data && (r.data.records || r.data.list)) || []
    if (rows.length === 0) break
    total += rows.length
    for (const a of rows) {
      if (a.columnPageId == null) {
        missing++
        if (a.status === 'draft') drafts++
      } else {
        byColumn[a.columnPageId] = (byColumn[a.columnPageId] || 0) + 1
      }
    }
    if (rows.length < 50) break
  }

  // 3) 公开面：兼容过滤地址仍可打开
  const host = { Host: 'chinasurevivalguide.com' }
  const news = await (await fetch(`${API}/api/portal/public/articles?category=entry-visa&size=5`, { headers: host })).json()
  const nav = await (await fetch(`${API}/api/portal/public/nav`, { headers: host })).json()
  const navItems = (nav.data && nav.data.items) || nav.data || []
  const urls = navItems.map(i => i.url)
  const dupUrls = urls.filter((u, i) => urls.indexOf(u) !== i)

  const result = {
    pages: { total: list.length, kinds, columns: columns.length, columnList: columns },
    articles: { total, missingColumn: missing, missingAndDraft: drafts, byColumn },
    publicNewsByCategory: { success: news.success, code: news.code, total: news.data && news.data.total },
    publicNav: { success: nav.success, items: navItems.length, dupUrls, groups: navItems.reduce((m, i) => { const g = i.group || '(none)'; m[g] = (m[g] || 0) + 1; return m }, {}) }
  }
  console.log(JSON.stringify(result, null, 2))
}

main().catch(e => { console.error(e); process.exit(1) })
