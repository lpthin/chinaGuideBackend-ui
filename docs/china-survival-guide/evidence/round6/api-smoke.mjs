// 全模块接口烟雾验收（2026-11-17）：只读，逐口检查 200 + success；关键清单要求非空
const API = 'http://127.0.0.1:8080'
const TENANT = 1070
const SITE = 1146
const SITE_CODE = 'brief-1690-a2-c2'

const token = (await (await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()).data.token
const H = { Authorization: 'Bearer ' + token, 'X-Tenant-Id': String(TENANT) }

let pass = 0
const failed = []
async function check(label, path, opts = {}) {
  try {
    const r = await fetch(API + path, { headers: H })
    const body = await r.json().catch(() => null)
    const ok = r.status === 200 && body && body.success !== false
    const data = body && body.data
    const count = typeof data === 'string' ? data.length
      : Array.isArray(data) ? data.length
      : (data && (data.records || data.list)) ? (data.records || data.list).length
      : (data && typeof data === 'object') ? Object.keys(data).length : 0
    if (!ok) {
      failed.push(`${label}: HTTP ${r.status} ${body && (body.code || body.message)}`)
    } else if (opts.nonEmpty && count === 0) {
      failed.push(`${label}: success 但数据为空`)
    } else {
      pass++
    }
    console.log(ok ? 'OK  ' : 'FAIL', label, `(items=${count})`)
  } catch (e) {
    failed.push(`${label}: ${e.message}`)
    console.log('FAIL', label, e.message)
  }
}

// 公开面
await check('公开站点', `/api/portal/public/site?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开导航', `/api/portal/public/nav?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开文章列表', `/api/portal/public/articles?site=${SITE_CODE}&page=1&size=10`, { nonEmpty: true })
await check('公开文章详情', `/api/portal/public/articles/329?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开栏目词表', `/api/portal/public/categories?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开栏目页', `/api/portal/public/p/entry-visa?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开栏目页 head', `/api/portal/public/p/entry-visa/head?site=${SITE_CODE}`, { nonEmpty: true })
await check('公开案例', `/api/portal/public/cases?site=${SITE_CODE}`)
await check('公开招聘', `/api/portal/public/jobs?site=${SITE_CODE}`)
await check('公开评论', `/api/portal/public/articles/329/comments?site=${SITE_CODE}`)

// 工作台内容
await check('工作台统计', `/api/workspace/dashboard/stats?tenantId=${TENANT}`, { nonEmpty: true })
await check('工作台图表', `/api/workspace/dashboard/charts?tenantId=${TENANT}&days=7`, { nonEmpty: true })
await check('文章列表', `/api/workspace/articles?tenantId=${TENANT}&page=1&size=10`, { nonEmpty: true })
await check('文章详情 329', `/api/workspace/articles/329?tenantId=${TENANT}`, { nonEmpty: true })
await check('待审列表', `/api/workspace/reviews/pending?tenantId=${TENANT}`, { nonEmpty: true })
await check('审核统计', `/api/workspace/reviews/stats?tenantId=${TENANT}`, { nonEmpty: true })
await check('关键词列表', `/api/workspace/keywords?tenantId=${TENANT}&page=1&size=10`, { nonEmpty: true })
await check('关键词统计', `/api/workspace/keywords/stats?tenantId=${TENANT}`, { nonEmpty: true })
await check('词库统计', `/api/workspace/keywords/library-stats?tenantId=${TENANT}`, { nonEmpty: true })
await check('聚类列表', `/api/workspace/clusters?tenantId=${TENANT}&page=1&size=10`)
await check('生成任务', `/api/workspace/articles/generate/tasks?tenantId=${TENANT}&days=7`)
await check('每日出稿配置', `/api/workspace/daily-output/config?tenantId=${TENANT}`, { nonEmpty: true })
await check('每日出稿留痕', `/api/workspace/daily-output/runs?tenantId=${TENANT}`, { nonEmpty: true })
await check('栏目缺口', `/api/workspace/column-gaps?tenantId=${TENANT}`, { nonEmpty: true })
await check('素材库', `/api/media?tenantId=${TENANT}&page=1&size=10`, { nonEmpty: true })
await check('门户页面', `/api/portal/pages?siteId=${SITE}`, { nonEmpty: true })
await check('站点列表', `/api/portal/sites?tenantId=${TENANT}`, { nonEmpty: true })
await check('Banner', `/api/portal/banners?tenantId=${TENANT}&page=1&size=10`)
await check('展示内容', `/api/portal/showcase?tenantId=${TENANT}&page=1&size=10`)
await check('门店', `/api/portal/stores?tenantId=${TENANT}&page=1&size=10`)
await check('招聘管理', `/api/portal/jobs?tenantId=${TENANT}&page=1&size=10`)
await check('站点信息', `/api/portal/site-info?tenantId=${TENANT}`, { nonEmpty: true })
await check('门户巡检', `/api/portal/health/findings?tenantId=${TENANT}&page=1&size=10`)

// 运营
await check('运营看板', `/api/operation/dashboard?tenantId=${TENANT}`, { nonEmpty: true })
await check('栏目分布', `/api/operation/category/distribution?tenantId=${TENANT}`, { nonEmpty: true })
await check('流量趋势', `/api/operation/traffic/trend?tenantId=${TENANT}`)
await check('流量来源', `/api/operation/traffic/source?tenantId=${TENANT}`)
await check('设备分布', `/api/operation/device/distribution?tenantId=${TENANT}`)
await check('运营统计', `/api/operation/stats?tenantId=${TENANT}`, { nonEmpty: true })
await check('最新报表', `/api/operation/reports/latest?tenantId=${TENANT}&limit=5`)
await check('案例统计', `/api/operation/cases/statistics?tenantId=${TENANT}`)

// GEO / 平台
await check('GEO 品牌', `/api/geo/brand/list?tenantId=${TENANT}&page=1&size=10`)
await check('GEO 可抓取', `/api/geoseo/crawlability/latest?tenantId=${TENANT}`)
await check('GEO sitemap 预览', `/api/geoseo/config/preview/sitemap?tenantId=${TENANT}`, { nonEmpty: true })
await check('GEO robots 预览', `/api/geoseo/config/preview/robots?tenantId=${TENANT}`, { nonEmpty: true })
await check('GEO llms 预览', `/api/geoseo/config/preview/llms?tenantId=${TENANT}`, { nonEmpty: true })
await check('租户列表', '/api/admin/tenants', { nonEmpty: true })
await check('权限列表', '/api/admin/permissions', { nonEmpty: true })
await check('站点管理', '/api/admin/sites', { nonEmpty: true })

console.log(`\n通过 ${pass} 项，失败 ${failed.length} 项`)
for (const item of failed) console.log(' -', item)
console.log(failed.length ? 'RESULT: FAIL' : 'RESULT: PASS')
