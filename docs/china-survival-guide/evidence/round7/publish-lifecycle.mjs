// R7 发布生命周期（2026-11-17）：建临时稿 → 送审 → 通过 → 定时入队 → 改优先级 → 取消 → 再入队 → 立即发布 → 公开可见 → 撤回 → 删除
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const SITE_CODE = 'brief-1690-a2-c2'
const COLUMN = 7927
const ts = Date.now()
const SLUG = `csg-qa-publish-${ts}`

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

const results = []
let articleId = null
const queueIds = []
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

try {
  // 1) 建临时稿
  const created = await call('POST', `/api/articles?tenantId=${TENANT}`, {
    siteId: SITE, columnPageId: COLUMN, title: `CSG QA Publish ${ts}`, slug: SLUG,
    summary: '临时验收稿，测完删除。',
    seoTitle: `CSG QA Publish ${ts}`,
    seoDescription: 'Temporary QA article for publish lifecycle acceptance; removed after the run.',
    keywords: 'qa,publish,lifecycle',
    coverImage: '/uploads/1070/7546b546-1e90-4534-a6d2-d31ac69435cc.webp',
    faqJson: JSON.stringify({ mainEntity: [
      { name: 'Is this a real article?', acceptedAnswer: { text: 'No, it is a temporary QA fixture.' } },
      { name: 'Will it stay online?', acceptedAnswer: { text: 'No, it is removed at the end of the run.' } },
      { name: 'Does it affect customers?', acceptedAnswer: { text: 'No, it is created and deleted inside one test.' } },
    ] }),
    contentMd: [
      '# QA Publish Lifecycle',
      '',
      'This article exists only for publish-lifecycle acceptance and is deleted at the end of the run.',
      '',
      '## TL;DR',
      '',
      '- Temporary fixture, never shown to readers.',
      '- Created, scheduled, cancelled, published and removed in one script.',
      '',
      '## Who this is for',
      '',
      'Only the QA operator running the acceptance script.',
      '',
      '## Step by step',
      '',
      '1. Create a draft and submit it for review.',
      '2. Approve it and enqueue it with a future publish time.',
      '3. Cancel the queue, re-enqueue it, then publish immediately.',
      '',
      'Detailed filler text follows so the body easily passes the three-hundred-character minimum. The quick brown fox jumps over the lazy dog, and this paragraph deliberately repeats itself without making any factual claim about travel in China.',
      '',
      '## Costs & timing',
      '',
      'Costs are zero for this fixture: RMB ¥0 and USD $0. Timing is a few seconds inside the test run.',
      '',
      '## Common mistakes',
      '',
      '- Forgetting to attach a column page before publishing.',
      '- Forgetting to provide SEO fields before enqueueing.',
      '- Leaving the temporary article behind after the test.',
      '',
      '## FAQ',
      '',
      '### Is this a real article?',
      '',
      'No. It is a temporary QA fixture.',
      '',
      '### Will it stay online?',
      '',
      'No. It is unpublished and deleted in the cleanup step.',
      '',
      '### Does it affect customer content?',
      '',
      'No. It is isolated and removed at the end of the run.',
      '',
      '## Sources',
      '',
      '- https://example.com/qa-fixture-source-one',
      '- https://example.com/qa-fixture-source-two',
      '',
    ].join('\n'),
    status: 'draft',
  })
  articleId = created.data && created.data.id
  log('建临时稿', created.success && !!articleId, `id=${articleId} status=${created.data && created.data.status}`)
  if (!articleId) throw new Error('临时稿创建失败：' + JSON.stringify(created.body))

  // 2) 送审 → 通过
  const submit = await call('POST', `/api/workspace/articles/${articleId}/submit-review?tenantId=${TENANT}`)
  log('送审', submit.success && submit.data && submit.data.status === 'pending_review', `status=${submit.data && submit.data.status}`)
  const approve = await call('POST', `/api/workspace/reviews/${articleId}/approve?tenantId=${TENANT}`, { comment: 'R7 自动验收' })
  log('审核通过', approve.success && approve.data && approve.data.status === 'approved', `status=${approve.data && approve.data.status}`)

  // 3) 入队缺发布时间：应被拒
  const noTime = await call('POST', `/api/publish-queue?tenantId=${TENANT}`, { articleId })
  log('入队缺 scheduledTime 被拒', !noTime.success && JSON.stringify(noTime.body).includes('SCHEDULED_TIME_REQUIRED'), `${noTime.body && (noTime.body.code || noTime.body.message)}`)

  // 4) 定时入队（本地时区 +10 分钟）
  const enq = await call('POST', `/api/publish-queue?tenantId=${TENANT}`, { articleId, scheduledTime: localPlus(10), priority: 5 })
  const qid = enq.data && enq.data.id
  if (qid) queueIds.push(qid)
  log('定时入队', enq.success && !!qid, `queueId=${qid} ${enq.success ? '' : JSON.stringify(enq.body)}`)

  const qlist = await call('GET', `/api/publish-queue?tenantId=${TENANT}&size=50`)
  const rows = (qlist.data && (qlist.data.records || qlist.data)) || []
  log('队列里能看到这一条', rows.some(x => x.id === qid), `队列条数=${rows.length}`)

  // 5) 改优先级
  const pri = await call('PUT', `/api/publish-queue/${qid}/priority?tenantId=${TENANT}`, { priority: 9 })
  log('改优先级', pri.success && pri.data && pri.data.priority === 9, `priority=${pri.data && pri.data.priority}`)

  // 6) 取消排队：文章退回 approved
  const cancel = await call('PUT', `/api/publish-queue/${qid}/cancel?tenantId=${TENANT}`)
  const afterCancel = await call('GET', `/api/articles/${articleId}?tenantId=${TENANT}`)
  log('取消排队', cancel.success && afterCancel.data && afterCancel.data.status === 'approved',
    `queue=${cancel.data && cancel.data.status} article=${afterCancel.data && afterCancel.data.status}`)

  // 7) 再入队 → 立即发布
  const enq2 = await call('POST', `/api/publish-queue?tenantId=${TENANT}`, { articleId, scheduledTime: localPlus(30), priority: 3 })
  const qid2 = enq2.data && enq2.data.id
  if (qid2) queueIds.push(qid2)
  const now = await call('POST', `/api/publish-queue/${qid2}/publish-now?tenantId=${TENANT}`)
  const afterPublish = await call('GET', `/api/articles/${articleId}?tenantId=${TENANT}`)
  log('publish-now 立即发布', now.success && afterPublish.data && afterPublish.data.status === 'published',
    `article=${afterPublish.data && afterPublish.data.status}`)

  // 8) 公开可见
  const pub = await fetch(`${API}/api/portal/public/articles/${articleId}?site=${SITE_CODE}`)
  const pubJson = await pub.json().catch(() => null)
  log('公开读可见', pub.status === 200 && pubJson && pubJson.success !== false, `HTTP ${pub.status}`)

  // 9) 撤回：公开读应 404
  const unpub = await call('POST', `/api/articles/${articleId}/unpublish?tenantId=${TENANT}`)
  const pub2 = await fetch(`${API}/api/portal/public/articles/${articleId}?site=${SITE_CODE}`)
  const pub2Json = await pub2.json().catch(() => null)
  log('撤回发布', unpub.success, `article=${unpub.data && unpub.data.status}`)
  log('撤回后公开读不可见', pub2.status === 404 || (pub2Json && pub2Json.success === false), `HTTP ${pub2.status}`)
} catch (e) {
  log('执行异常', false, e.message)
} finally {
  // 清理：先撤回（若已发布），再删文章；队列行逐条删
  try { if (articleId) await call('POST', `/api/articles/${articleId}/unpublish?tenantId=${TENANT}`) } catch {}
  try { if (articleId) await call('DELETE', `/api/articles/${articleId}?tenantId=${TENANT}`) } catch {}
  for (const qid of queueIds) { try { await call('DELETE', `/api/publish-queue/${qid}?tenantId=${TENANT}`) } catch {} }
  const leftover = articleId ? await call('GET', `/api/articles/${articleId}?tenantId=${TENANT}`) : { success: false }
  log('清理临时稿', !leftover.success, `读回=${leftover.success ? '仍存在' : '已删除'}`)
}

console.log(`\n通过 ${results.filter(r => r.ok).length}/${results.length}`)
console.log(results.some(r => !r.ok) ? 'RESULT: FAIL' : 'RESULT: PASS')
