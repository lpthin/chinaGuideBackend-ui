import { describe, it, expect } from 'vitest'

/**
 * GEN-09：封面没生成成功必须在生成结果就看得见，而不是等到发布门禁才暴露。
 *
 * 背景：封面失败原先只写日志、任务恒 COMPLETED，稿子在列表里与「一切正常」无异，
 * 直到点发布被「缺少头图」拦下才发现。现在后端在 resultJson 里回
 * `coverMissing / publishReadiness(READY|NEEDS_COVER) / coverMissingReason`，
 * 这一格钉的是前端三处接住了这三个键，并且有一条能补图的入口。
 *
 * 手法照 article-quality-notes-ui.spec.ts：断言落在源码上，改回旧形状会当场翻红。
 */

const sources = import.meta.glob(
  ['../ArticleGeneratePanel.vue', '../ArticlesPanel.vue', '../../article/ArticleEditView.vue'],
  { eager: true, query: '?raw', import: 'default' }
) as Record<string, string>

function sourceOf(name: string) {
  const entry = Object.entries(sources).find(([path]) => path.includes(name))
  return String(entry?.[1] ?? '')
}

const panel = sourceOf('ArticleGeneratePanel.vue')
const list = sourceOf('ArticlesPanel.vue')
const edit = sourceOf('ArticleEditView.vue')

describe('GEN-09：生成任务行与文章列表都能看到「待补封面」', () => {
  it('三份文件都扫到了（glob 写错会让这一整份用例静默通过）', () => {
    expect(panel).not.toBe('')
    expect(list).not.toBe('')
    expect(edit).not.toBe('')
  })

  it('任务类型、增量更新与历史回填都带三个键，名字与后端 resultJson 逐字相同', () => {
    expect(panel).toMatch(/coverMissing\?:\s*boolean/)
    expect(panel).toMatch(/publishReadiness\?:\s*string/)
    expect(panel).toMatch(/coverMissingReason\?:\s*string/)
    expect(panel).toMatch(/'coverMissing'\s*\|\s*'publishReadiness'/)
    expect(panel).toMatch(/if \(patch\.coverMissing !== undefined\) task\.coverMissing = patch\.coverMissing/)
    expect(panel).toMatch(/if \(patch\.publishReadiness !== undefined\) task\.publishReadiness = patch\.publishReadiness/)
    expect(panel).toMatch(/if \(patch\.coverMissingReason !== undefined\) task\.coverMissingReason = patch\.coverMissingReason/)
    expect(panel).toMatch(/coverMissing:\s*r\.coverMissing/)
    expect(panel).toMatch(/publishReadiness:\s*r\.publishReadiness/)
    expect(panel).toMatch(/coverMissingReason:\s*r\.coverMissingReason/)
  })

  it('任务行状态列标黄，生成结果处即可见，不必去翻后端日志', () => {
    expect(panel).toMatch(/record\.publishReadiness === 'NEEDS_COVER' \|\| record\.coverMissing/)
    expect(panel).toMatch(/<a-tag[^>]*color="warning"[^>]*>待补封面<\/a-tag>/)
  })

  it('文章列表：没有封面且尚未发布的稿子挂「待补封面」，已发布的不误报', () => {
    expect(list).toMatch(/!record\.coverImage && record\.status !== 'published'/)
    expect(list).toMatch(/缺少头图：发布门禁会拦下/)
    expect(list).toMatch(/<a-tag color="warning">待补封面<\/a-tag>/)
  })
})

describe('GEN-09：编辑页黄条与一键补封面', () => {
  it('编辑态无封面时给出黄条，按钮走 backfillCoverImage 且带租户号', () => {
    expect(edit).toMatch(/isEdit && !articleForm\.coverImage/)
    expect(edit).toMatch(/这篇还没有封面，发布门禁会拦下/)
    expect(edit).toMatch(/AI 补封面/)
    expect(edit).toMatch(/articleApi\.backfillCoverImage\(articleId\.value, requestedTenantId\.value \?\? undefined\)/)
  })

  it('补图成功写回封面地址并提示保存后生效', () => {
    const handler = edit.slice(edit.indexOf('async function handleGenerateCover'))
    expect(handler).toMatch(/if \(result\?\.coverImage\) \{[\s\S]*articleForm\.coverImage = result\.coverImage[\s\S]*message\.success\(/)
    expect(handler).toMatch(/message\.error\(\(error as Error\)\?\.message \|\| '补封面失败'\)/)
    expect(handler).toMatch(/generatingCover\.value = false/)
  })

  it('详情加载把 coverImage 读进表单，保存/发布才能带上已有封面', () => {
    expect(edit).toMatch(/coverImage:\s*''/)
    expect(edit).toMatch(/articleForm\.coverImage = article\.coverImage \|\| ''/)
  })
})
