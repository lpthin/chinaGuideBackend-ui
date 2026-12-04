// R7 定时发布真实到点（2026-11-17）：排期 +1 分钟，等调度器自己发，不点 publish-now
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const SITE_CODE = 'brief-1690-a2-c2'
const COLUMN = 7927
const ts = Date.now()
const SLUG = `csg-qa-scheduled-${ts}`

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }
const results = []
let articleId = null
let queueId = null
function log(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(ok ? 'OK  ' : 'FAIL', name, detail)
}
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  return { status: r.status, body: j, data: j && j.data, success: !!(j && j.success) }
}
function localPlus(minutes) {
  const d = new Date(Date.now() + minutes * 60000)
  const s = d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(' ', 'T')
  return s.length === 16 ? s + ':00' : s
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

const FIXTURE = [
  '# QA Scheduled Fire',
  'Temporary fixture for the scheduler acceptance; deleted after the run.',
  '## TL;DR', '- Fixture scheduled one minute ahead.', '- Should publish without operator action.',
  '## Who this is for', 'QA operators only.',
  '## Step by step', '1. Enqueue with a future time.', '2. Wait for the scheduler.', '3. Verify published.',
  'Filler text keeps the body above three hundred characters. The quick brown fox jumps over the lazy dog while this disposable paragraph repeats itself without factual claims.',
  '## Costs & timing', 'RMB ¥0 and USD $0. About one minute.',
  '## Common mistakes', '- Enqueueing without a column.', '- Assuming immediate publish.', '- Leaving the fixture behind.',
  '## FAQ', '### Is this real?', 'No.', '### Does it stay?', 'No.', '### Is it safe?', 'Yes, deleted after the run.',
  '## Sources', '- https://example.com/qa-scheduled-one', '- https://example.com/qa-scheduled-two',
].join('\n')

try {
  const created = await call('POST', `/api/articles?tenantId=${TENANT}`, {
    siteId: SITE, columnPageId: COLUMN, title: `CSG QA Scheduled ${ts}`, slug: SLUG, summary: 'temporary',
    seoTitle: `CSG QA Scheduled ${ts}`, seoDescription: 'Temporary scheduled-publish fixture.', keywords: 'qa,schedule',
    coverImage: '/uploads/1070/7546b546-1e90-4534-a6d2-d31ac69435cc.webp',
    faqJson: JSON.stringify({ mainEntity: [
      { name: 'Is this real?', acceptedAnswer: { text: 'No.' } },
      { name: 'Does it stay?', acceptedAnswer: { text: 'No.' } },
      { name: 'Is it safe?', acceptedAnswer: { text: 'Yes.' } },
    ] }),
    contentMd: FIXTURE,
  })
  articleId = created.data && created.data.id
  log('建临时稿', created.success && !!articleId, `id=${articleId}`)
  const submit = await call('POST', `/api/workspace/articles/${articleId}/submit-review?tenantId=${TENANT}`)
  const approve = await call('POST', `/api/workspace/reviews/${articleId}/approve?tenantId=${TENANT}`, { comment: 'scheduled fire' })
  log('送审+通过', submit.success && approve.success && approve.data.status === 'approved', `status=${approve.data && approve.data.status}`)

  const enq = await call('POST', `/api/publish-queue?tenantId=${TENANT}`, { articleId, scheduledTime: localPlus(1), priority: 5 })
  queueId = enq.data && enq.data.id
  log('排期 +1 分钟', enq.success && !!queueId, `queueId=${queueId} at=${localPlus(1)}`)

  let article = null
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) {
    await sleep(10000)
    article = await call('GET', `/api/articles/${articleId}?tenantId=${TENANT}`)
    if (article.data && article.data.status === 'published') break
  }
  log('调度器到点自动发布', article && article.data && article.data.status === 'published',
    `status=${article && article.data && article.data.status} 等待=${Math.round((Date.now() - (deadline - 150000)) / 1000)}s`)

  const queue = await call('GET', `/api/publish-queue?tenantId=${TENANT}&size=50`)
  const rows = (queue.data && (queue.data.records || queue.data)) || []
  const row = rows.find(x => x.id === queueId)
  log('队列状态已落成功', !!row && String(row.status).toLowerCase() !== 'pending', `status=${row && row.status}`)

  const pub = await fetch(`${API}/api/portal/public/articles/${articleId}?site=${SITE_CODE}`)
  log('公开读可见', pub.status === 200, `HTTP ${pub.status}`)

  // 已发布文章不能直接改 slug：先拒 → 下线后允许
  const renamePublished = await call('PUT', `/api/articles/${articleId}?tenantId=${TENANT}`, { slug: `${SLUG}-renamed` })
  log('已发布文章直接改名被拒', !renamePublished.success
    && String(renamePublished.body && renamePublished.body.code).includes('SLUG_IMMUTABLE'),
    `code=${renamePublished.body && renamePublished.body.code}`)
  const unpub = await call('POST', `/api/articles/${articleId}/unpublish?tenantId=${TENANT}`)
  log('下线', unpub.success, `status=${unpub.data && unpub.data.status}`)
  const renameAfterOffline = await call('PUT', `/api/articles/${articleId}?tenantId=${TENANT}`, { slug: `${SLUG}-renamed` })
  log('下线后改名', renameAfterOffline.success && renameAfterOffline.data.slug === `${SLUG}-renamed`,
    `slug=${renameAfterOffline.data && renameAfterOffline.data.slug}`)
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  try { if (articleId) await call('POST', `/api/articles/${articleId}/unpublish?tenantId=${TENANT}`) } catch {}
  try { if (articleId) await call('DELETE', `/api/articles/${articleId}?tenantId=${TENANT}`) } catch {}
  try { if (queueId) await call('DELETE', `/api/publish-queue/${queueId}?tenantId=${TENANT}`) } catch {}
  const gone = articleId ? await call('GET', `/api/articles/${articleId}?tenantId=${TENANT}`) : { success: false }
  log('清理临时稿', !gone.success, `id=${articleId}`)
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
