// 建站交付 isColumn 端到端（第二步）：确认执行 → 等候选站出完 → 核对两个栏目页真的是 column
const API = 'http://127.0.0.1:8080'
const BRIEF = 1755
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  const token = (await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })).json()).data.token
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

  const estimate = (await (await fetch(`${API}/api/admin/site-briefs/${BRIEF}/estimate`, { method: 'POST', headers: H })).json()).data
  const body = { confirm: true, estimateId: estimate.estimateId, expectedTokens: estimate.estimate.estimatedTokens }
  console.log('确认执行:', estimate.estimate.estimatedTokens, 'tokens')
  const started = await (await fetch(`${API}/api/admin/site-briefs/${BRIEF}/generate`, {
    method: 'POST', headers: H, body: JSON.stringify(body)
  })).json()
  console.log('generate:', started.success, JSON.stringify(started.data || started.message).slice(0, 200))
  if (!started.success) { process.exitCode = 1; return }

  let rows = []
  for (let i = 0; i < 160; i++) {
    rows = (await (await fetch(`${API}/api/admin/site-briefs/${BRIEF}/progress`, { headers: H })).json()).data || []
    if (i % 8 === 0) console.log('进度:', rows.map(r => `${r.candidateNo}:${r.status}/${r.stage}`).join(' | '))
    if (rows.length && rows.every(r => ['succeeded', 'failed'].includes(r.status))) break
    await sleep(15000)
  }
  console.log('终态:', JSON.stringify(rows).slice(0, 600))
  if (!rows.length || rows.some(r => r.status !== 'succeeded')) {
    console.log('FAIL 候选没有全部成功'); process.exitCode = 1; return
  }

  // 候选站页面核对
  for (const row of rows) {
    const pagesResp = await (await fetch(`${API}/api/portal/pages?siteId=${row.siteId}`, { headers: H })).json()
    const pages = (pagesResp.data && (pagesResp.data.records || pagesResp.data)) || []
    console.log(`站点 ${row.siteId} 页面 ${pages.length} 个:`, pages.map(p => `${p.slug}(${p.pageKind})`).join(', '))
    const columns = pages.filter(p => p.pageKind === 'column')
    const visa = columns.find(p => p.slug === 'visa-column-uat')
    const pay = columns.find(p => p.slug === 'pay-column-uat')
    if (!visa || !pay) { console.log('FAIL 两个内容栏目页没有都建成 column'); process.exitCode = 1; continue }
    if (visa.status !== 'published' || pay.status !== 'published') { console.log('FAIL 栏目页不是已发布'); process.exitCode = 1 }
    for (const page of [visa, pay]) {
      const layout = String(page.layoutJson || '')
      if (!layout.includes('news-list')) { console.log(`FAIL ${page.slug} 没有本栏目列表区块`); process.exitCode = 1 }
    }
    console.log('栏目页版式:', visa.slug, '含 news-list =', String(visa.layoutJson || '').includes('news-list'))
  }
  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
