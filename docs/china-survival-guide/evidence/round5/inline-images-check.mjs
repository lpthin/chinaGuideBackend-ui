// 正文配图的运行期验收（2026-11-17）：给旧稿补图 + 新生成一篇看是否自动配图
// 只走系统接口：补图 POST /api/workspace/articles/{id}/inline-images；生成走 generate-async。
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE_CODE = 'brief-1690-a2-c2'
const COLUMN_PAGE_ID = 7926 // Entry & Visa

async function login() {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })
  return (await r.json()).data.token
}

function fail(step, detail) { console.log('FAIL', step, detail); process.exitCode = 1 }
const images = md => (String(md || '').match(/!\[/g) || []).length
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  const t = await login()
  const H = { Authorization: 'Bearer ' + t, 'X-Tenant-Id': String(TENANT), 'Content-Type': 'application/json' }

  // 1) 旧稿补图：329 是已发布文章，补完能在公开面看到图
  const before = await (await fetch(`${API}/api/workspace/articles/329?tenantId=${TENANT}`, { headers: H })).json()
  const beforeImages = images(before.data && before.data.content)
  console.log('329 补图前正文图片数:', beforeImages)
  const fill = await (await fetch(`${API}/api/workspace/articles/329/inline-images?tenantId=${TENANT}`, {
    method: 'POST', headers: H
  })).json()
  console.log('329 补图结果:', fill.success, fill.data && JSON.stringify(fill.data).slice(0, 160))
  if (!fill.success) fail('329 补图', fill.message)
  const afterFill = images(fill.data && fill.data.contentMd)
  console.log('329 补图后正文图片数:', afterFill)
  if (afterFill < 2) fail('329 补图数量', `期望 >=2，实际 ${afterFill}`)

  // 公开面同一条正文
  const pub = await (await fetch(`${API}/api/portal/public/articles/329?site=${SITE_CODE}`)).json()
  const pubImages = images(pub.data && (pub.data.contentMd || pub.data.content))
  console.log('公开面 329 图片数:', pubImages)
  if (pubImages < 2) fail('公开面配图', `实际 ${pubImages}`)

  // 2) 新生成一篇：正文应自动带图
  const submit = await (await fetch(`${API}/api/workspace/articles/generate-async?tenantId=${TENANT}`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ keyword: 'China SIM card and mobile data setup for foreigners', columnPageId: COLUMN_PAGE_ID })
  })).json()
  if (!submit.success) { fail('提交生成', JSON.stringify(submit).slice(0, 200)); return }
  const taskId = submit.data.taskId
  console.log('生成任务:', taskId, submit.data.status)

  let view = null
  for (let i = 0; i < 120; i++) {
    await sleep(5000)
    const st = await (await fetch(`${API}/api/workspace/articles/generate/${taskId}/status?tenantId=${TENANT}`, { headers: H })).json()
    view = st.data
    if (i % 6 === 0) console.log('轮询:', view && view.status, view && view.progress)
    if (view && ['COMPLETED', 'FAILED', 'CONTENT_REJECTED', 'CANCELLED', 'TIMEOUT'].includes(view.status)) break
  }
  console.log('生成终态:', view && view.status, 'articleId:', view && view.articleId)
  if (!view || view.status !== 'COMPLETED') { fail('生成任务', view && (view.errorMessage || view.status)); return }
  const articleId = view.articleId
  if (!articleId) { fail('生成任务没有 articleId', JSON.stringify(view).slice(0, 200)); return }

  const detail = await (await fetch(`${API}/api/workspace/articles/${articleId}?tenantId=${TENANT}`, { headers: H })).json()
  const newImages = images(detail.data && detail.data.content)
  const cover = detail.data && detail.data.coverImage
  console.log('新文章', articleId, '正文图片数:', newImages, '封面:', cover)
  if (newImages < 2) fail('新文章正文配图', `期望 >=2，实际 ${newImages}`)
  if (!cover) fail('新文章封面', '封面为空')

  // 3) 素材库确实多出 article-inline 分类的图（写回素材库，可复用）
  const media = await (await fetch(`${API}/api/media?tenantId=${TENANT}&category=article-inline&size=50`, { headers: H })).json()
  const rows = media.data && (media.data.records || media.data) || []
  console.log('素材库 article-inline:', rows.length, '张')
  if (!rows.length) fail('素材库入库', 'article-inline 分类没有图片')

  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS')
}

main().catch(e => { console.error(e); process.exitCode = 1 })
