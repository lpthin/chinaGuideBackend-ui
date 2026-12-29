import Modal from 'ant-design-vue/es/modal'
import message from 'ant-design-vue/es/message'
import { articleManageApi } from '../api/article'
import { portalPagesApi } from '../api/portalPages'
import { describeHttpError } from '../api/http'

/**
 * 发布前检查译文是否过期（2026-11-18）。
 *
 * <p>源稿改过、另一语言还没重译时，不允许静默发布旧译文：先弹「仍然按旧译文发布 / 先去重译」。
 * 返回 true = 继续发布（调用方需要带 confirmStaleTranslations=true，让后端也认这次确认）；
 * false = 用户选择先去重译，调用方直接中止。</p>
 *
 * <p>新鲜度读不到时按「读失败是错误」处理：不静默放行，暂停发布并说清原因。</p>
 */
export async function confirmStaleBeforePublish(articleId: number, tenantId?: number): Promise<boolean> {
  let freshness
  try {
    freshness = await articleManageApi.translationFreshness(articleId, tenantId)
  } catch (error) {
    message.error(`译文过期状态读取失败，已暂停发布：${describeHttpError(error)}`)
    return false
  }
  if (!freshness?.staleLocales?.length) {
    return true
  }
  return new Promise<boolean>(resolve => {
    Modal.confirm({
      title: '译文已过期',
      content: `源稿已更新，但以下语言的译文还没有重译：${
        freshness.staleLabels || freshness.staleLocales.join('、')
      }。按旧译文发布后，这些语言的访客会看到旧内容。`,
      okText: '仍然按旧译文发布',
      cancelText: '先去重译',
      onOk: () => resolve(true),
      onCancel: () => {
        message.info('请先在文章详情页点「生成/重译启用语言」，再回来发布')
        resolve(false)
      }
    })
  })
}

/** 页面版：页面/栏目页发布前检查译文是否过期（与后端 PAGE_TRANSLATIONS_STALE 同一判据） */
export async function confirmStalePageBeforePublish(pageId: number): Promise<boolean> {
  let freshness
  try {
    freshness = await portalPagesApi.translationFreshness(pageId)
  } catch (error) {
    message.error(`页面译文过期状态读取失败，已暂停发布：${describeHttpError(error)}`)
    return false
  }
  if (!freshness?.staleLocales?.length) {
    return true
  }
  return new Promise<boolean>(resolve => {
    Modal.confirm({
      title: '页面译文已过期',
      content: `页面已更新，但以下语言的译文还没有重译：${
        freshness.staleLabels || freshness.staleLocales.join('、')
      }。按旧译文发布后，这些语言的访客会看到旧页面。`,
      okText: '仍然按旧译文发布',
      cancelText: '先去重译',
      onOk: () => resolve(true),
      onCancel: () => {
        message.info('请先在页面编辑里点「翻译此页」，再回来发布')
        resolve(false)
      }
    })
  })
}
