// 真实 keyword_distill 验收：模型给出的 suggestedCategory 必须落在本站 12 个栏目 slug 内
const API = 'http://127.0.0.1:8080'
const TENANT = 1070

async function main() {
  const t = (await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })).json()).data.token
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  const pages = await (await fetch(`${API}/api/portal/pages?siteId=1146&pageKind=column&status=published`, { headers: H })).json()
  const slugs = ((pages.data && (pages.data.records || pages.data)) || []).map(p => p.slug)
  console.log('本站栏目 slug:', slugs.join(', '))

  const started = Date.now()
  const result = await (await fetch(`${API}/api/workspace/clusters/distill?tenantId=${TENANT}&preview=true`, {
    method: 'POST', headers: H, body: '{}'
  })).json()
  console.log('蒸馏耗时(ms):', Date.now() - started, 'success:', result.success)
  if (!result.success) { console.log('FAIL 蒸馏', result.message); process.exitCode = 1; return }
  const data = result.data || {}
  const clusters = data.clusters || []
  console.log('聚类数:', clusters.length, '来源:', data.distillSource, '规则兜底:', data.usedRuleFallback)

  const bad = []
  let matched = 0
  for (const cluster of clusters) {
    const suggested = (cluster.suggestedCategory || '').trim()
    if (!suggested) continue
    if (slugs.includes(suggested)) matched++
    else bad.push(`${cluster.name} -> ${suggested}`)
  }
  console.log('建议栏目命中:', matched, '/', clusters.length, '；越界:', bad.length)
  if (bad.length) {
    console.log('越界清单:', bad.join(' | '))
    process.exitCode = 1
  }
  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
