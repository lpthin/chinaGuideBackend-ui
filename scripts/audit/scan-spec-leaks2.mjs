import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'E:/qoder/chinaGuideBackend-ui/src'
const hits = []
const JARGON = /Spec-[A-Z]|M-P\d+|Q-\d+|N-\d|§/g

function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*(?:\/\/|\*).*$/gm, (line) => line.replace(/[^\n]/g, ' '))
}

function scan(rel, text) {
  for (const m of text.matchAll(JARGON)) {
    const line = text.slice(0, m.index).split('\n').length
    const ctx = text.slice(Math.max(0, m.index - 70), m.index + 90).replace(/\s+/g, ' ')
    hits.push(`${rel}:${line} | ${ctx}`)
  }
}

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.vue') || e.name.endsWith('.ts')) {
      if (e.name.endsWith('.spec.ts')) continue
      const rel = p.replace('E:/qoder/chinaGuideBackend-ui/', '')
      const src = readFileSync(p, 'utf8')
      if (e.name.endsWith('.vue')) {
        const s = src.indexOf('<script')
        const e2 = src.lastIndexOf('</script>')
        if (s >= 0 && e2 > s) scan(rel + ' [script]', stripJsComments(src.slice(s, e2)))
      } else {
        scan(rel, stripJsComments(src))
      }
    }
  }
}

walk(root)
console.log(hits.length ? hits.join('\n') : 'NO HITS')
