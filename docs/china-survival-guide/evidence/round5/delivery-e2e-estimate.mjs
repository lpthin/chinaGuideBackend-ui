// 建站交付 isColumn 端到端（第一步）：在预销售租户 1 造需求单 → 估价，打印是否可执行
const API = 'http://127.0.0.1:8080'
const TENANT = 1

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
  brandName: 'UAT Delivery Column',
  businessScope: '中国生活指南',
  audienceNote: '第一次来中国的游客',
  uvp: '一份能落地的中国生存指南',
  trustAnchors: [],
  demoContentMode: 'none',
  pagePlan: [
    { key: 'home', slug: 'home', title: 'Home', purpose: '', sectionKey: null, blocks: [], priority: 'high', isColumn: false },
    { key: 'contact', slug: 'contact', title: 'Contact', purpose: '', sectionKey: 'contact', blocks: [], priority: 'medium', isColumn: false },
    { key: 'visa', slug: 'visa-column-uat', title: 'Visa Column UAT', purpose: '入境与签证内容栏目', sectionKey: null, blocks: [], priority: 'high', isColumn: true },
    { key: 'pay', slug: 'pay-column-uat', title: 'Payment Column UAT', purpose: '支付与钱内容栏目', sectionKey: null, blocks: [], priority: 'high', isColumn: true }
  ],
  homeLayout: [],
  notDoing: []
}

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

const created = await (await fetch(`${API}/api/admin/site-briefs`, { method: 'POST', headers: H, body: JSON.stringify(payload) })).json()
console.log('brief create:', created.success, created.success ? created.data.id : created.message)
if (!created.success) process.exit(1)
const briefId = created.data.id

const estimate = await (await fetch(`${API}/api/admin/site-briefs/${briefId}/estimate`, { method: 'POST', headers: H })).json()
console.log('estimate:', estimate.success, JSON.stringify(estimate.data || estimate.message).slice(0, 500))
