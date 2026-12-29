import { ref } from 'vue'
import { interactionApi, isInteractionOpen, type InteractionConfig } from '../api/interaction'

/**
 * 「读者互动」是否已为当前租户开通（示例评论或虚拟点赞任一开关开启）。
 *
 * 侧栏菜单与路由守卫读同一条判据：没开通就没有这一项，直达地址也被拦回工作台。
 * 状态放在模块级：InteractionView 保存开关后同步一次，WorkspaceView 的菜单立刻跟着变，
 * 不用等刷新或换页。
 */
const readerInteractionOpen = ref(false)
let requestSeq = 0

/** 按租户缓存开通态：布局壳挂载、超管切租户、用户信息回填时容易连续触发同一次查询 */
const CACHE_TTL_MS = 60_000
const openCache = new Map<number, { open: boolean; at: number }>()
const inFlight = new Map<number, Promise<void>>()

export function useReaderInteractionOpen() {
  /** 按租户重取开通态；没租户、平台档、无读取权限或读取失败一律按没开通处理 */
  async function refreshReaderInteraction(tenantId?: number | null, allowed = true, force = false) {
    const seq = ++requestSeq
    if (!allowed || tenantId == null || tenantId <= 0) {
      readerInteractionOpen.value = false
      return
    }
    const cached = !force ? openCache.get(tenantId) : undefined
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      readerInteractionOpen.value = cached.open
      return
    }
    const pending = inFlight.get(tenantId)
    if (pending && !force) {
      await pending
      if (seq === requestSeq) {
        const latest = openCache.get(tenantId)
        if (latest) readerInteractionOpen.value = latest.open
      }
      return
    }
    let request: Promise<void> | null = null
    request = (async () => {
      try {
        const config = await interactionApi.config(tenantId)
        const open = isInteractionOpen(config)
        openCache.set(tenantId, { open, at: Date.now() })
        if (seq === requestSeq) {
          readerInteractionOpen.value = open
        }
      } catch {
        if (seq === requestSeq) {
          readerInteractionOpen.value = false
        }
      } finally {
        if (inFlight.get(tenantId) === request) inFlight.delete(tenantId)
      }
    })()
    inFlight.set(tenantId, request)
    await request
  }

  /** 已知最新配置时直接同步（保存设置后调用），顺带作废还在路上的旧请求 */
  function syncReaderInteraction(
    config: Pick<InteractionConfig, 'aiCommentEnabled' | 'virtualLikeEnabled'> | null | undefined
  ) {
    requestSeq += 1
    openCache.clear()
    readerInteractionOpen.value = isInteractionOpen(config)
  }

  return { readerInteractionOpen, refreshReaderInteraction, syncReaderInteraction }
}
