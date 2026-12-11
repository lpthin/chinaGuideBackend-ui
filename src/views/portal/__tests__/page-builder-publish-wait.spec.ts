import { describe, it, expect } from 'vitest'

/**
 * PUB-02 接线：PageBuilderView 不再把「请等审核完成后再点发布」当失败弹窗。
 * 第一次发布撞上 RUNNING 就进等待态（按钮显示已等秒数），等结论出来后：
 * 通过 → 自动再发一次；blocked / 出错 / 超时才报错。
 *
 * 「等」的判据本身在 utils/__tests__/publish-review-wait.spec.ts 里测；
 * 这一格只钉界面接住了哪几支、说的话对不对。
 */
const source = String(
  (import.meta.glob('../PageBuilderView.vue', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>)[
    '../PageBuilderView.vue'
  ] ?? ''
)

describe('PUB-02：发布等待审核后自动续发', () => {
  it('源码扫到了（glob 写错会让整份用例静默通过）', () => {
    expect(source.length).toBeGreaterThan(1000)
  })

  it('确认发布按后端 code 分支，不再靠文案猜', () => {
    expect(source).toMatch(/isReviewRunningError\(error\)/)
    expect(source).toMatch(/await waitReviewThenPublish\(\)/)
  })

  it('等待态有进度：按钮显示已等秒数，且不把它当失败', () => {
    expect(source).toMatch(/waitingReview = ref\(false\)/)
    expect(source).toMatch(/publishWaitSeconds = ref\(0\)/)
    expect(source).toMatch(/等待审核完成（' \+ publishWaitSeconds \+ 's）/)
    expect(source).toMatch(/发布前审核还在进行，正在等结果；审核通过后会自动继续发布，无需再点一次/)
  })

  it('审核通过自动续发，不是让用户再点第二次', () => {
    expect(source).toMatch(/if \(result\.outcome === 'pass'\)[\s\S]*await publishNow\(\)/)
    expect(source).toMatch(/async function publishNow\(\)/)
  })

  it('blocked / 出错 / 超时三种收口都有明确中文原因', () => {
    expect(source).toMatch(/发布前审核未通过，请按审核详情逐项修复后重新审核/)
    expect(source).toMatch(/发布前审核没能完成：\$\{result\.reason\}/)
    expect(source).toMatch(/发布前审核超过 60 秒仍没有结论/)
  })
})

describe('PUB-03：发布响应的快照失败可见', () => {
  it('发布结果按 snapshotStatus 分支，失败用 warning 而不是 error（页面已经发出去了）', () => {
    expect(source).toMatch(/const result = await portalPagesApi\.publish\(/)
    expect(source).toMatch(/snapshotFailureNotice\(result\)/)
    expect(source).toMatch(/message\.warning\(\{ content: snapshotNotice, duration: 8 \}\)/)
  })

  it('没有快照失败才报「已发布」成功', () => {
    expect(source).toMatch(/if \(snapshotNotice\) \{[\s\S]*message\.warning[\s\S]*\} else \{[\s\S]*message\.success\('已发布'\)/)
  })
})
