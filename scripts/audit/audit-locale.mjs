#!/usr/bin/env node
// 双语站语言纯度审计（可复用）：换租户/站点只改参数，不写死任何内容。
//
// 用法：
//   node scripts/audit/audit-locale.mjs --site=<站点 code 或 id> --locale=en
//   node scripts/audit/audit-locale.mjs --site=brief-1690-a2-c2 --locale=zh-CN --tenant=1070
//
// 参数：
//   --site     必填。站点 code（推荐）或数字 id
//   --locale   必填。想审计的那一档语言（en / zh-CN …）
//   --tenant   可选。站点归属租户 id；不给则从库里的 site 记录推
//   --base     API 根，默认 http://localhost:8080
//   --mysql    mysql 客户端路径，默认 D:/tools/mysql-8.4.0-winx64/bin/mysql.exe
//   --db       库名，默认 geocms
//   --limit    最多扫多少页/篇（默认全量）
//   --strict   有发现时退出码 1（给 CI 用）
//
// 判据（只报「看起来是没翻译」的，不把专有名词当 bug）：
//   目标语言=en：字符串里汉字占比 ≥50% 记为 untranslated；≥20% 且长度 ≥20 记为 mixed（待人工复核）
//   目标语言=zh：整行没有汉字且 ≥3 个英文单词记为 untranslated（URL/邮箱/路径除外）
// 每一条都带容器路径（例如 blocks[2].items[0].title），便于直接定位到区块。

import { execFileSync } from 'node:child_process'

const args = new Map()
for (const raw of process.argv.slice(2)) {
  const [key, ...rest] = raw.replace(/^--/, '').split('=')
  args.set(key, rest.join('='))
}

const BASE = args.get('base') || 'http://localhost:8080'
const MYSQL = args.get('mysql') || 'D:/tools/mysql-8.4.0-winx64/bin/mysql.exe'
const DB = args.get('db') || 'geocms'
const SITE = args.get('site')
const LOCALE = args.get('locale')
const LIMIT = args.has('limit') ? Number(args.get('limit')) : null
const STRICT = args.has('strict')

if (!SITE || !LOCALE) {
  console.error('缺少参数：--site=<站点 code 或 id> --locale=<en|zh-CN>')
  process.exit(2)
}

const sql = (q) => execFileSync(MYSQL, ['--user=root', '--password=root', '--host=127.0.0.1',
  '--database=' + DB, '-N', '-e', q], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 })

const siteId = /^\d+$/.test(SITE)
  ? Number(SITE)
  : Number(sql(`SELECT id FROM site WHERE code='${SITE}' AND del_flag='0' ORDER BY id LIMIT 1;`).trim())
if (!siteId) {
  console.error(`找不到站点：${SITE}`)
  process.exit(2)
}
const tenantId = Number(args.get('tenant')
  || sql(`SELECT tenant_id FROM site WHERE id=${siteId} LIMIT 1;`).trim())
// ?site= 认的是站点 code（数字 id 不是对外标识），审计脚本统一用 code 拼请求
const siteCode = sql(`SELECT code FROM site WHERE id=${siteId} LIMIT 1;`).trim()

const CJK = /[\u3400-\u9fff]/g
const cjkCount = (s) => (s.match(CJK) || []).length
const latinWords = (s) => (s.match(/[A-Za-z][A-Za-z'-]+/g) || []).length
const visibleLength = (s) => [...s].filter((ch) => !/\s/.test(ch)).length
const IGNORABLE = (s) => /^(https?:|mailto:|tel:|www\.|\/uploads|\/en\/|\/[\w-]+\/)/.test(s.trim())
  || /^\/[\w\-./?=&%]+$/.test(s.trim())
  || /^[\w.+-]+@[\w.-]+$/.test(s.trim())
// 语言切换器按「母语自称」展示（中文 / English / 日本語 …），这不是未翻译文案
const LANGUAGE_ENDONYM = /^(中文|English|日本語|한국어|Español|Français|Deutsch)$/i
// 品牌英文别名（alternateName）与内容自带的 JSON-LD 是原文照录，不参与语言纯度判断
const ALIAS_OR_JSON_PATH = /(alternateName|schemaJson|faqJson)$/

const isEnglishTarget = /^en/i.test(LOCALE)

function classify(s, path) {
  if (typeof s !== 'string') return null
  const text = s.trim()
  if (!text || IGNORABLE(text)) return null
  if (ALIAS_OR_JSON_PATH.test(path)) return null
  if (LANGUAGE_ENDONYM.test(text) && /alternates\[\d+\]\.label$/.test(path)) return null
  if (isEnglishTarget) {
    const cjk = cjkCount(text)
    if (cjk < 2) return null
    const ratio = cjk / Math.max(1, visibleLength(text))
    if (ratio >= 0.5) return { kind: 'untranslated', path, sample: text.slice(0, 120) }
    if (ratio >= 0.2 && visibleLength(text) >= 20) return { kind: 'mixed', path, sample: text.slice(0, 120) }
    return null
  }
  if (cjkCount(text) > 0) return null
  if (latinWords(text) < 3) return null
  return { kind: 'untranslated', path, sample: text.slice(0, 120) }
}

function walk(node, path, out) {
  if (typeof node === 'string') {
    const finding = classify(node, path)
    if (finding) out.push(finding)
    return
  }
  if (Array.isArray(node)) {
    node.forEach((value, index) => walk(value, `${path}[${index}]`, out))
    return
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) walk(value, `${path}.${key}`, out)
  }
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'X-Tenant-Id': String(tenantId) } })
  if (!res.ok) return { error: `${res.status} ${url}` }
  return res.json()
}

function scanHead(fragment, out) {
  if (typeof fragment !== 'string') return
  const title = fragment.match(/<title>([\s\S]*?)<\/title>/)?.[1]
  if (title) {
    const finding = classify(title.replace(/&amp;/g, '&'), 'head.title')
    if (finding) out.push(finding)
  }
  for (const meta of fragment.matchAll(/<meta [^>]*content="([^"]*)"/g)) {
    const finding = classify(meta[1].replace(/&amp;/g, '&'), 'head.meta')
    if (finding) out.push(finding)
  }
  for (const ld of fragment.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      walk(JSON.parse(ld[1]), 'head.ld', out)
    } catch {
      // 残缺 JSON 不归语言审计管
    }
  }
}

const scene = (s) => s.startsWith('/en/') ? s.slice(3) : s

const slugs = sql(`SELECT slug FROM portal_page WHERE site_id=${siteId} AND status='published' AND del_flag='0' ORDER BY id;`)
  .split('\n').map((s) => s.trim()).filter(Boolean)
const articleIds = sql(`SELECT id FROM article WHERE site_id=${siteId} AND tenant_id=${tenantId} AND status='published' AND del_flag='0' ORDER BY id;`)
  .split('\n').map((s) => Number(s.trim())).filter(Boolean)

const pages = LIMIT ? slugs.slice(0, LIMIT) : slugs
const articles = LIMIT ? articleIds.slice(0, LIMIT) : articleIds

const report = []
let pageFindings = 0
let articleFindings = 0

for (const slug of pages) {
  const page = await getJson(`${BASE}/api/portal/public/p/${scene(slug)}?site=${encodeURIComponent(siteCode)}&locale=${encodeURIComponent(LOCALE)}`)
  if (page.error) {
    report.push(`[page ${slug}] 读取失败：${page.error}`)
    continue
  }
  const findings = []
  walk(page.data || {}, 'page', findings)
  const head = await getJson(`${BASE}/api/portal/public/p/${scene(slug)}/head?site=${encodeURIComponent(siteCode)}&locale=${encodeURIComponent(LOCALE)}`)
  if (!head.error) scanHead(head.data, findings)
  if (findings.length) {
    pageFindings += findings.length
    report.push(`\n[page ${slug}] ${findings.length}`)
    findings.slice(0, 8).forEach((f) => report.push(`  ${f.kind} @ ${f.path}: ${f.sample}`))
  }
}

for (const id of articles) {
  const detail = await getJson(`${BASE}/api/portal/public/articles/${id}?site=${encodeURIComponent(siteCode)}&locale=${encodeURIComponent(LOCALE)}`)
  if (detail.error) {
    report.push(`[article ${id}] 读取失败：${detail.error}`)
    continue
  }
  const findings = []
  walk(detail.data || {}, 'article', findings)
  const lines = String(detail.data?.contentMd || '').split(/\r?\n/).map((s) => s.trim())
  lines.forEach((line, index) => {
    const finding = classify(line, `article.contentMd[${index}]`)
    if (finding && finding.kind === 'untranslated') findings.push(finding)
  })
  if (findings.length) {
    articleFindings += findings.length
    report.push(`\n[article ${id}] ${findings.length}`)
    findings.slice(0, 6).forEach((f) => report.push(`  ${f.kind} @ ${f.path}: ${f.sample}`))
  }
}

console.log(`site=${siteId}(${siteCode}) tenant=${tenantId} locale=${LOCALE} pages=${pages.length} articles=${articles.length}`)
console.log(report.join('\n') || '\n没有发现疑似未翻译内容。')
console.log(`\n合计：页面 ${pageFindings} 条，文章 ${articleFindings} 条`)

if (STRICT && pageFindings + articleFindings > 0) process.exit(1)
