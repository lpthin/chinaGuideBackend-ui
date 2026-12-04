import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'E:/qoder/chinaGuideBackend-ui/src'
const rows = []

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.vue')) {
      const src = readFileSync(p, 'utf8')
      const rel = p.replace('E:/qoder/chinaGuideBackend-ui/', '')
      let idx = 0
      while ((idx = src.indexOf('<a-alert', idx)) >= 0) {
        const openEnd = src.indexOf('>', idx)
        const attrs = src.slice(idx, openEnd + 1).replace(/\s+/g, ' ')
        const selfClosing = attrs.trimEnd().endsWith('/>')
        let blockEnd = openEnd + 1
        if (!selfClosing) {
          const close = src.indexOf('</a-alert>', openEnd)
          blockEnd = close >= 0 ? close + '</a-alert>'.length : src.length
        }
        const inner = src
          .slice(openEnd + 1, blockEnd)
          .replace(/<[^>]+>/g, ' ')
          .replace(/[{}]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
        const line = src.slice(0, idx).split('\n').length
        rows.push({
          rel,
          line,
          type: (attrs.match(/type="([^"]+)"/) || [])[1] || '',
          cond: /v-if/.test(attrs) ? 'conditional' : 'static',
          cls: (attrs.match(/class="([^"]+)"/) || [])[1] || '',
          text: inner.slice(0, 90)
        })
        idx = blockEnd
      }
    }
  }
}
walk(root)
rows.sort((a, b) => (a.rel + a.line).localeCompare(b.rel + b.line))
console.log(`TOTAL ${rows.length}`)
for (const r of rows) {
  console.log(`${r.rel}:${r.line} | ${r.type || 'no-type'} | ${r.cond} | ${r.cls} | ${r.text}`)
}
