// 每日出稿真实运行验收（2026-11-17）：等调度触发 → 检查留痕、栏目归属、正文配图
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const TODAY = '2026-11-17'
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  const t = (await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })).json()).data.token
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  let run = null
  for (let i = 0; i < 80; i++) {
    const runs = await (await fetch(`${API}/api/workspace/daily-output/runs?tenantId=${TENANT}`, { headers: H })).json()
    const rows = (runs.data && (runs.data.records || runs.data)) || []
    run = rows.find(r => String(r.runDate || '').slice(0, 10) === TODAY)
    if (run) { console.log('出现留痕:', JSON.stringify(run).slice(0, 240)) }
    if (run && ['DONE', 'PARTIAL', 'SKIPPED', 'FAILED'].includes(run.status)) break
    await sleep(15000)
  }
  if (!run) { console.log('FAIL 没有出现今天的留痕'); process.exitCode = 1; return }
  console.log('终态:', run.status, 'planned:', run.planned, 'produced:', run.produced, 'skip:', run.skipReason)
  console.log('note:', run.note)
  if (run.status === 'SKIPPED') { process.exitCode = 1; return }
  if (!['DONE', 'PARTIAL'].includes(run.status)) { process.exitCode = 1; return }

  const taskIds = String(run.taskIds || '').split(',').map(s => Number(s.trim())).filter(Boolean)
  console.log('任务:', taskIds.join(','))
  let checked = 0
  const columns = []
  for (const taskId of taskIds) {
    const status = await (await fetch(`${API}/api/workspace/articles/generate/${taskId}/status?tenantId=${TENANT}`, { headers: H })).json()
    const view = status.data || {}
    console.log(`任务 ${taskId}:`, view.status, 'articleId:', view.articleId)
    if (!view.articleId) continue
    const detail = await (await fetch(`${API}/api/workspace/articles/${view.articleId}?tenantId=${TENANT}`, { headers: H })).json()
    const article = detail.data || {}
    const images = (String(article.content || '').match(/!\[/g) || []).length
    console.log(`  文章 ${view.articleId}: column=${article.columnPageId} 正文图=${images} 封面=${article.coverImage ? '有' : '无'}`)
    columns.push(article.columnPageId)
    if (!article.columnPageId) { console.log('FAIL 文章没有栏目'); process.exitCode = 1 }
    if (images < 2) { console.log('FAIL 正文配图不足'); process.exitCode = 1 }
    if (!article.coverImage) { console.log('FAIL 没有封面'); process.exitCode = 1 }
    checked++
  }
  console.log('已核对文章:', checked, '栏目分布:', columns.join(','))
  if (checked === 0) { console.log('FAIL 没有产出文章'); process.exitCode = 1 }
  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
