import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'E:/qoder/chinaGuideBackend-ui/src'
const CONTAINERS = new Set(['a-modal', 'a-drawer', 'a-card', 'a-collapse', 'a-tabs', 'a-tab-pane', 'a-form', 'a-descriptions', 'a-table'])
const READ_FAIL = /没读到|没取到|读不出来|读不到|取不到|没取到|加载失败|请求失败|读口/
const rows = []

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.vue')) scanFile(p)
  }
}

function scanFile(file) {
  const src = readFileSync(file, 'utf8')
  const rel = file.replace('E:/qoder/chinaGuideBackend-ui/', '')
  const TAG = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g
  const stack = []
  let idx = 0
  for (const m of src.matchAll(TAG)) {
    if (src.startsWith('<!--', m.index)) continue
    const [, closing, tag, attrs] = m
    const name = tag.toLowerCase()
    if (closing) {
      const at = stack.map(i => i.tag).lastIndexOf(name)
      if (at >= 0) stack.length = at
      // 记录 alert 块结束
      if (name === 'a-alert' && stack.alert) {
        stack.alert.endIdx = m.index
        const { startIdx, endIdx, attrs: a, inContainer } = stack.alert
        const inner = src.slice(startIdx, endIdx).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        rows.push({
          rel,
          line: src.slice(0, startIdx).split('\n').length,
          type: (a.match(/type="([^"]+)"/) || [])[1] || '',
          conditional: /v-if/.test(a),
          inContainer,
          readFail: READ_FAIL.test(inner),
          text: inner.slice(0, 80)
        })
        stack.alert = null
      }
      continue
    }
    if (name !== 'a-alert') {
      if (!attrs.trimEnd().endsWith('/')) stack.push({ tag: name, attrs })
      continue
    }
    const inContainer = stack.some(i => CONTAINERS.has(i.tag))
    const selfClosing = attrs.trimEnd().endsWith('/')
    const alertInfo = {
      startIdx: m.index + m[0].length,
      endIdx: selfClosing ? m.index + m[0].length : src.length,
      attrs,
      inContainer
    }
    if (!selfClosing) stack.alert = alertInfo
    if (selfClosing) {
      rows.push({ rel, line: src.slice(0, m.index).split('\n').length, type: (attrs.match(/type="([^"]+)"/) || [])[1] || '', conditional: /v-if/.test(attrs), inContainer, readFail: false, text: '' })
    }
  }
}

walk(root)
const filtered = rows.filter(r => !r.inContainer && (r.type === 'error' || r.type === 'warning' || r.type === 'info'))
console.log(`TOTAL ${rows.length}; page-level error/warn/info ${filtered.length}`)
for (const r of filtered) console.log(`${r.rel}:${r.line} | ${r.type} | ${r.conditional ? 'cond' : 'static'} | ${r.readFail ? 'READFAIL ' : ''}| ${r.text}`)
