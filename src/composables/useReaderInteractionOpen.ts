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

export function useReaderInteractionOpen() {
  /** 按租户重取开通态；没租户、平台档、无读取权限或读取失败一律按没开通处理 */
  async function refreshReaderInteraction(tenantId?: number | null, allowed = true) {
    const seq = ++requestSeq
    if (!allowed || tenantId == null || tenantId <= 0) {
      readerInteractionOpen.value = false
      return
    }
    try {
      const config = await interactionApi.config(tenantId)
      if (seq === requestSeq) {
        readerInteractionOpen.value = isInteractionOpen(config)
      }
    } catch {
      if (seq === requestSeq) {
        readerInteractionOpen.value = false
      }
    }
  }

  /** 已知最新配置时直接同步（保存设置后调用），顺带作废还在路上的旧请求 */
  function syncReaderInteraction(
    config: Pick<InteractionConfig, 'aiCommentEnabled' | 'virtualLikeEnabled'> | null | undefined
  ) {
    requestSeq += 1
    readerInteractionOpen.value = isInteractionOpen(config)
  }

  return { readerInteractionOpen, refreshReaderInteraction, syncReaderInteraction }
}
