// 造一张草稿需求单（仅用于验收「内容栏目」勾选框的界面呈现），跑完可删
const API = 'http://127.0.0.1:8080'
const TENANT = 1070

async function main() {
  const t = (await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })).json()).data.token
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  const payload = {
    tenantId: TENANT,
    status: 'draft',
    candidateCount: 1,
    industry: '入境旅游',
    audiences: ['首次来华游客'],
    primaryGoal: 'inquiry',
    mustHave: ['contact', 'inquiry'],
    tone: 'professional',
    languages: ['en'],
    scale: 'standard',
    avoid: [],
    channels: ['email'],
    businessModel: 'lead',
    brandName: '验收草稿（可删）',
    businessScope: '中国生活指南',
    audienceNote: '第一次来中国的游客',
    uvp: '一份能落地的中国生存指南',
    trustAnchors: [],
    demoContentMode: 'none',
    pagePlan: [
      { key: 'home', slug: 'home', title: 'Home', purpose: '', sectionKey: null, blocks: [], priority: 'high', isColumn: false },
      { key: 'contact', slug: 'contact', title: 'Contact', purpose: '', sectionKey: 'contact', blocks: [], priority: 'medium', isColumn: false },
      { key: 'visa', slug: 'visa-column-uat', title: 'Visa Column (UAT)', purpose: '', sectionKey: null, blocks: [], priority: 'high', isColumn: true }
    ],
    homeLayout: [],
    notDoing: []
  }
  const r = await (await fetch(`${API}/api/admin/site-briefs`, { method: 'POST', headers: H, body: JSON.stringify(payload) })).json()
  console.log('create:', r.success, JSON.stringify(r.data || r.message).slice(0, 300))
  if (!r.success) { process.exitCode = 1; return }
  const id = r.data.id
  console.log('草稿需求单 id:', id)

  // 负例：把首页写成「内容栏目」必须被后端当面拒（前端也禁用了这一格）
  const bad = JSON.parse(JSON.stringify(payload))
  bad.pagePlan[0].isColumn = true
  const rejected = await (await fetch(`${API}/api/admin/site-briefs/${id}`, {
    method: 'PUT', headers: H, body: JSON.stringify(bad)
  })).json()
  console.log('首页勾内容栏目:', rejected.success, rejected.message)
  if (rejected.success) { console.log('FAIL 首页 isColumn 居然被接受'); process.exitCode = 1 }
  else if (!String(rejected.message || '').includes('不是内容栏目')) {
    console.log('FAIL 拒绝理由没点明「不是内容栏目」'); process.exitCode = 1
  }
  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
