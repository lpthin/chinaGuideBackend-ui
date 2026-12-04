// 从迁移脚本里抽出 prompt_template 的 INSERT/UPDATE 语句，拼成一份可重放的种子恢复 SQL。
// 清库时 site_brief_* / site_spec_* 的全局提示词行被物理删除了，这里按迁移顺序重放种子。
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATION_DIR = 'E:/qoder/chinaGuideBackend/src/main/resources/db/migration'
const OUT = 'E:/qoder/chinaGuideBackend-ui/docs/china-survival-guide/restore-prompt-seeds.sql'

/** 按版本号升序，只收真正含 prompt_template 写语句的迁移 */
const FILES = readdirSync(MIGRATION_DIR)
  .filter(f => /^V\d+__.*\.sql$/.test(f))
  .filter(f => /(INSERT INTO prompt_template|UPDATE prompt_template)/i.test(readFileSync(join(MIGRATION_DIR, f), 'utf8')))
  .sort((a, b) => Number(a.match(/^V(\d+)__/)[1]) - Number(b.match(/^V(\d+)__/)[1]))

/** 从 start 开始扫到第一个「引号外」的分号，返回语句文本 */
function readStatement(text, start) {
  let i = start
  let inQuote = false
  while (i < text.length) {
    const ch = text[i]
    if (ch === "'") {
      // SQL 里的单引号转义是两个连续单引号
      if (inQuote && text[i + 1] === "'") { i += 2; continue }
      inQuote = !inQuote
    } else if (ch === ';' && !inQuote) {
      return { sql: text.slice(start, i + 1), end: i + 1 }
    }
    i++
  }
  return null
}

const statements = []
for (const file of FILES) {
  const path = join(MIGRATION_DIR, file)
  if (!existsSync(path)) throw new Error(`missing ${file}`)
  const text = readFileSync(path, 'utf8')
  const re = /(?:^|\n)[ \t]*(INSERT INTO prompt_template|UPDATE prompt_template)/gi
  let m
  while ((m = re.exec(text)) !== null) {
    const start = m.index + m[0].indexOf(m[1])
    const stmt = readStatement(text, start)
    if (!stmt) throw new Error(`unterminated statement in ${file} near ${start}`)
    statements.push(`-- ${file}\n${stmt.sql.trim()}`)
    re.lastIndex = stmt.end
  }
}

const inserts = statements.filter(s => s.includes('INSERT INTO prompt_template')).length
const updates = statements.filter(s => s.includes('UPDATE prompt_template')).length
const header = [
  '-- 提示词种子恢复（由 scripts/audit/restore-prompt-seeds.mjs 从迁移脚本抽出）',
  '-- 只含 prompt_template 的 INSERT/UPDATE，不含任何 DDL；按迁移顺序重放，可重复执行。',
  `-- 共 ${statements.length} 条：INSERT ${inserts} / UPDATE ${updates}`,
  ''
].join('\n')
writeFileSync(OUT, header + statements.join('\n\n') + '\n', 'utf8')
console.log(JSON.stringify({ statements: statements.length, inserts, updates, out: OUT }))
