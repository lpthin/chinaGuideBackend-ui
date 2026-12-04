// 语义验收（2026-11-17）：页面/文章/导航/分布/公开面是否真的按「页面即栏目」在跑
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const SITE_CODE = 'brief-1690-a2-c2'

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) }
const PUBLIC = { }

let bad = []
function expect(cond, message) { if (!cond) { bad.push(message); console.log('FAIL', message) } else { console.log('OK  ', message) } }
const json = async (path, headers = H) => (await (await fetch(API + path, { headers })).json())
const dataOf = body => body && body.data

// 1) 门户页面：pageKind 只有已知值，没有 legacy category 页
const pages = dataOf(await json(`/api/portal/pages?siteId=${SITE}`)) || []
const pageRows = pages.records || pages
const kinds = [...new Set(pageRows.map(p => p.pageKind))]
console.log('页面类型:', kinds.join(','))
expect(!kinds.includes('category'), '门户页面里不应再有 pageKind=category')
expect(pageRows.filter(p => p.pageKind === 'column').length === 12, `栏目页应为 12，实际 ${pageRows.filter(p => p.pageKind === 'column').length}`)
expect(pageRows.every(p => p.title && p.slug), '每个页面都有标题与 slug')

// 2) 文章列表：不再回 categoryId，且栏目字段存在
const list = dataOf(await json(`/api/workspace/articles?tenantId=${TENANT}&page=1&size=20`)) || {}
const rows = list.records || []
expect(rows.length === 20, `文章列表本页 20 条，实际 ${rows.length}`)
const sample = rows[0] || {}
console.log('文章列表字段:', Object.keys(sample).join(','))
expect(!('categoryId' in sample), '文章列表不应再回 categoryId')
expect(rows.every(a => a.columnPageId != null), '本页文章都应已挂栏目')
expect(rows.every(a => a.categoryName && a.categoryName !== '未挂栏目'), '本页文章的栏目名都应有值')

// 3) 待审列表：5 条且栏目名非空
const pending = dataOf(await json(`/api/workspace/reviews/pending?tenantId=${TENANT}`)) || {}
const pendingRows = pending.records || pending
expect(pendingRows.length === 5, `待审应为 5，实际 ${pendingRows.length}`)
expect(pendingRows.every(a => a.columnPageId && a.columnName), '每条待审都带 columnPageId/columnName')

// 4) 公开栏目词表：12 个、slug 与页面一致
const cats = dataOf(await json(`/api/portal/public/categories?site=${SITE_CODE}`, PUBLIC)) || []
const slugs = cats.map(c => c.slug || c.categorySlug).filter(Boolean)
expect(cats.length === 12, `公开栏目应为 12，实际 ${cats.length}`)
expect(slugs.every(s => pageRows.some(p => p.slug === s)), '公开栏目 slug 都能在门户页面里找到')
expect(cats.every(c => (c.name || c.title) && String(c.name || c.title).trim()), '每个栏目都有名字')

// 5) 导航 24 条、URL 不重复、每条可达
const nav = dataOf(await json(`/api/portal/public/nav?site=${SITE_CODE}`, PUBLIC)) || []
const urls = []
function collect(items) { for (const item of items || []) { if (item.url) urls.push(item.url); collect(item.children) } }
collect(nav)
expect(urls.length === 24, `导航叶子应为 24，实际 ${urls.length}`)
expect(new Set(urls).size === urls.length, `导航 URL 不应重复（实际 ${urls.length} 条 / ${new Set(urls).size} 唯一）`)
const notReachable = []
for (const url of urls) {
  if (url.startsWith('/p/')) {
    const slug = url.slice(3)
    const page = await json(`/api/portal/public/p/${slug}?site=${SITE_CODE}`, PUBLIC)
    if (!page.success) notReachable.push(url)
  }
}
expect(notReachable.length === 0, `导航里的栏目页都应可打开（打不开：${notReachable.join(',') || '无'}）`)

// 6) 公开文章详情：正文含图、栏目名来自栏目页
const art = dataOf(await json(`/api/portal/public/articles/329?site=${SITE_CODE}`, PUBLIC)) || {}
const imgCount = (String(art.contentMd || '').match(/!\[/g) || []).length
expect(imgCount >= 2, `公开文章 329 正文图片应 >=2，实际 ${imgCount}`)
expect(!!art.categoryName, '公开文章应带栏目名（categoryName 来自栏目页）')
expect(!('categoryId' in art) || art.categoryId === null, '公开文章不应再回旧 categoryId')

// 7) 运营分布：12 栏、名字来自栏目页、合计与已发布数一致
const dist = dataOf(await json(`/api/operation/category/distribution?tenantId=${TENANT}`)) || []
const distTotal = dist.reduce((sum, row) => sum + Number(row.count || 0), 0)
console.log('分布:', dist.map(r => `${r.categoryName}:${r.count}`).join(' / '), '合计', distTotal)
expect(dist.length === 12, `分布应为 12 栏，实际 ${dist.length}`)
expect(dist.every(r => pageRows.some(p => p.title === r.categoryName)), '分布里的名字都来自门户栏目页标题')
const published = (dataOf(await json(`/api/workspace/articles?tenantId=${TENANT}&page=1&size=100`)) || {}).records || []
const publishedWithColumn = published.filter(a => a.status === 'published' && a.columnPageId)
expect(distTotal === publishedWithColumn.length, `分布合计 ${distTotal} 应等于已发布且挂栏目 ${publishedWithColumn.length}`)

// 8) 新生成的两篇：栏目、正文图、封面齐全
for (const [id, col] of [[334, 7937], [335, 7937]]) {
  const d = dataOf(await json(`/api/workspace/articles/${id}?tenantId=${TENANT}`)) || {}
  const imgs = (String(d.content || '').match(/!\[/g) || []).length
  expect(d.columnPageId === col, `文章 ${id} 栏目应为 ${col}（实际 ${d.columnPageId}）`)
  expect(imgs >= 2, `文章 ${id} 正文图片应 >=2，实际 ${imgs}`)
  expect(!!d.coverImage, `文章 ${id} 应有封面`)
}

// 9) GEO robots/llms/sitemap 不含旧分类路径
const robots = dataOf(await json(`/api/geoseo/config/preview/robots?tenantId=${TENANT}`)) || ''
const llms = dataOf(await json(`/api/geoseo/config/preview/llms?tenantId=${TENANT}`)) || ''
const sitemap = dataOf(await json(`/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`)) || ''
expect(!String(robots).includes('/categories/'), 'robots 不含旧 /categories/')
expect(!String(llms).includes('/categories/'), 'llms 不含旧 /categories/')
expect(!String(sitemap).includes('/categories/'), 'sitemap 不含旧 /categories/')
expect(String(sitemap).includes('/p/entry-visa'), 'sitemap 含栏目页 /p/entry-visa')
expect(String(llms).includes('/p/entry-visa'), 'llms 含栏目页 /p/entry-visa')
expect(!String(llms).includes('/articles/'), 'llms 文章链接不应再用旧 /articles/ 路径（应为 /news/）')

// 10) 历史聚类里不应再有中文旧分类（看已落库的 suggestedCategory）
const clusters = (dataOf(await json(`/api/workspace/clusters?tenantId=${TENANT}&page=1&size=100`)) || {}).records || []
const legacyNames = ['价格', '选择', '对比', '效果', '攻略', '综合']
const legacy = clusters.filter(c => legacyNames.includes(String(c.suggestedCategory || '').trim()))
expect(legacy.length === 0, `历史聚类还有旧中文分类：${legacy.map(c => c.name).join(',') || '无'}`)

console.log(bad.length ? `RESULT: FAIL（${bad.length} 项）` : 'RESULT: PASS')
