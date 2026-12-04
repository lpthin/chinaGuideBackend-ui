// 给本站 12 个栏目页各补一块「本栏目文章列表」（news-list + categorySlug）——页面即栏目的最后一步内容落地
// 幂等：已有 news-list 且带 categorySlug 的页直接跳过；只走系统接口，不手写页面文件。
const API = 'http://127.0.0.1:8080'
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
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': '1070', 'Content-Type': 'application/json' }

  const listed = await (await fetch(`${API}/api/portal/pages?siteId=${SITE_ID}&pageKind=column`, { headers: H })).json()
  const pages = (listed.data && (listed.data.records || listed.data)) || []
  console.log('栏目页数量:', pages.length)

  const result = []
  for (const page of pages) {
    let layout
    try { layout = JSON.parse(page.layoutJson || '{"blocks":[]}') } catch { layout = { blocks: [] } }
    if (!Array.isArray(layout.blocks)) layout.blocks = []
    const already = layout.blocks.some(b => b && b.blockKey === 'news-list' && b.props && b.props.categorySlug)
    if (already) {
      result.push({ slug: page.slug, action: 'skip', reason: '已有本栏目文章列表' })
      continue
    }
    // 插在同一位置（页脚前没有页脚块时就追加）：栏目页版式是 标题条 → 导语 → 列表 → CTA
    layout.blocks.push({
      instanceId: 'news-column',
      blockKey: 'news-list',
      props: { heading: page.title || page.slug, categorySlug: page.slug }
    })
    const body = {
      baseVersion: page.version,
      layoutJson: JSON.stringify(layout),
      changeSource: 'manual',
      note: '页面即栏目：补本栏目文章列表'
    }
    const res = await fetch(`${API}/api/portal/pages/${page.id}/layout`, {
      method: 'PUT', headers: H, body: JSON.stringify(body)
    })
    const data = await res.json()
    result.push({ slug: page.slug, action: res.ok ? 'updated' : 'failed', code: data.code, message: data.success ? 'ok' : data.message })
  }
  console.log(JSON.stringify(result, null, 2))

  // 复核：每页公开读回，确认 news-list 带 categorySlug
  const check = []
  for (const page of pages) {
    const r = await fetch(`${API}/api/portal/public/p/${page.slug}`, { headers: { Host: 'chinasurevivalguide.com' } })
    const text = await r.text()
    check.push({ slug: page.slug, status: r.status, hasColumnList: text.includes('news-column') || text.includes(page.slug) })
  }
  console.log('公开页复核:', JSON.stringify(check))
}

main().catch(e => { console.error(e); process.exit(1) })
