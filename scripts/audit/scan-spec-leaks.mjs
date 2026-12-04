import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'E:/qoder/chinaGuideBackend-ui/src'
const hits = []

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.vue')) {
      const src = readFileSync(p, 'utf8')
      const start = src.indexOf('<template>')
      const end = src.lastIndexOf('</template>')
      if (start < 0 || end < 0) continue
      let tpl = src.slice(start, end)
      const offset = src.slice(0, start).split('\n').length - 1
      tpl = tpl.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
      const re = /Spec-[A-Z]|M-P\d+|Q-\d+|N-\d|§/g
      let m
      while ((m = re.exec(tpl))) {
        const line = offset + tpl.slice(0, m.index).split('\n').length
        const ctx = tpl.slice(Math.max(0, m.index - 60), m.index + 80).replace(/\s+/g, ' ')
        hits.push(`${p.replace('E:/qoder/chinaGuideBackend-ui/', '')}:${line} | ${ctx}`)
      }
    }
  }
}

walk(root)
console.log(hits.length ? hits.join('\n') : 'NO HITS')
