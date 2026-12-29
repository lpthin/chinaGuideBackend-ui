import type { Router } from 'vue-router'

/**
 * 路由 chunk 空闲预取（SPEC 全站性能优化 P1-2）：只对已授权可见的菜单项、在空闲时逐条预取，
 * 限制并发与数量，弱网（saveData）时整体关闭，避免抢首屏带宽。
 */
const prefetched = new Set<string>()
let running = 0
const MAX_CONCURRENT = 2

function whenIdle(callback: () => void): void {
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number
  }
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(callback, { timeout: 2000 })
  } else {
    setTimeout(callback, 600)
  }
}

export function prefetchRoutes(router: Router, paths: string[], maxCount = 6): void {
  const nav = navigator as unknown as { connection?: { saveData?: boolean } }
  if (nav?.connection?.saveData) return
  const queue = paths
    .filter(path => path && !prefetched.has(path))
    .slice(0, maxCount)
  if (!queue.length) return

  const pump = () => {
    while (queue.length && running < MAX_CONCURRENT) {
      const path = queue.shift() as string
      prefetched.add(path)
      let loaders: Array<() => Promise<unknown>> = []
      try {
        const resolved = router.resolve(path)
        loaders = resolved.matched
          .flatMap(record => Object.values(record.components || {}))
          .filter((component): component is () => Promise<unknown> => typeof component === 'function')
      } catch {
        loaders = []
      }
      if (!loaders.length) continue
      running += 1
      Promise.allSettled(loaders.map(load => load())).finally(() => {
        running -= 1
        whenIdle(pump)
      })
    }
  }
  whenIdle(pump)
}
