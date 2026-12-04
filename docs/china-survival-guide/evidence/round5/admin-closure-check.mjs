// 管理员视角收尾的运行期复核（2026-11-16）：栏目缺口接口、待审列表栏目名、审核门禁、权限残留
// 只读为主；唯一一次写是「把 330 暂置无栏目 → 审核应被拒 → 立刻还原」，用来证明门禁真的在线上生效。
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146

async function token() {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })
  return (await r.json()).data.token
}

function fail(step, detail) {
  console.log('FAIL', step, detail)
  process.exitCode = 1
}

async function main() {
  const t = await token()
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  // 1) 栏目缺口：12 条、按已发布篇数升序
  const gaps = await (await fetch(`${API}/api/workspace/column-gaps?tenantId=${TENANT}`, { headers: H })).json()
  const gapRows = Array.isArray(gaps.data) ? gaps.data : []
  console.log('column-gaps:', gapRows.length, '条', gapRows.slice(0, 3).map(r => `${r.title}:${r.publishedCount}`).join(' / '))
  if (gapRows.length !== 12) fail('column-gaps 条数', `期望 12，实际 ${gapRows.length}`)
  for (let i = 1; i < gapRows.length; i++) {
    if (gapRows[i].publishedCount < gapRows[i - 1].publishedCount) {
      fail('column-gaps 排序', `第 ${i} 条比前一条小`)
      break
    }
  }
  const demoIds = await (await fetch(`${API}/api/portal/pages?siteId=${SITE}&pageKind=column`, { headers: H })).json()
  const demoPages = ((demoIds.data && (demoIds.data.records || demoIds.data)) || []).filter(p => p.isDemo)
  if (demoPages.some(p => gapRows.some(r => r.id === p.id))) fail('演示页混入缺口', demoPages.map(p => p.slug).join(','))

  // 2) 待审列表：每条带 columnPageId / columnName
  const pending = await (await fetch(`${API}/api/workspace/reviews/pending?tenantId=${TENANT}`, { headers: H })).json()
  const items = (pending.data && (pending.data.records || pending.data)) || []
  const missing = items.filter(a => !a.columnPageId || !a.columnName)
  console.log('pending:', items.length, '条；缺栏目名:', missing.length)
  if (missing.length) fail('pending 栏目名', missing.map(a => a.id).join(','))

  // 3) 审核门禁：把 330 暂置无栏目 → approve 应被拒 → 还原
  const detail = await (await fetch(`${API}/api/workspace/articles/330?tenantId=${TENANT}`, { headers: H })).json()
  const original = detail.data && detail.data.columnPageId
  console.log('330 原栏目:', original)
  const cleared = await (await fetch(`${API}/api/workspace/articles/330`, {
    method: 'PUT', headers: H, body: JSON.stringify({ columnPageId: null })
  })).json()
  if (!cleared.success) fail('清空栏目', JSON.stringify(cleared).slice(0, 200))
  const approved = await (await fetch(`${API}/api/workspace/reviews/330/approve?tenantId=${TENANT}`, {
    method: 'POST', headers: H, body: JSON.stringify({ comment: '门禁复核（不真的批）' })
  })).json()
  console.log('无栏目时 approve:', approved.success, approved.message || approved.error)
  if (approved.success) fail('审核门禁', '无栏目的稿子居然通过了')
  const restored = await (await fetch(`${API}/api/workspace/articles/330`, {
    method: 'PUT', headers: H, body: JSON.stringify({ columnPageId: original })
  })).json()
  console.log('还原栏目:', restored.success)
  if (!restored.success) fail('还原栏目', JSON.stringify(restored).slice(0, 200))

  // 4) 公开读不受影响（公开口按访问域名解析站点；本地直连用 ?site=<站点 code> 预览口）
  const publicArticles = await (await fetch(`${API}/api/portal/public/articles?category=entry-visa&site=brief-1690-a2-c2`)).json()
  const pubItems = (publicArticles.data && (publicArticles.data.records || publicArticles.data)) || []
  console.log('公开 entry-visa:', pubItems.length, '篇')

  // 5) 权限残留（软删后不应再出现）
  const perms = await (await fetch(`${API}/api/admin/permissions`, { headers: H })).json()
  const list = Array.isArray(perms.data) ? perms.data : ((perms.data && perms.data.records) || [])
  const leftovers = list.filter(p => p.code === 'category:manage' && String(p.delFlag ?? '0') === '0')
  console.log('category:manage 残留:', leftovers.length)
  if (leftovers.length) fail('权限残留', 'category:manage 仍在')

  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
