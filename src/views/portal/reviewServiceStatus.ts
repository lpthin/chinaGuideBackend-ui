import type { ReviewServiceStatus } from '../../api/portalPageReview'

export type ReviewServiceState = ReviewServiceStatus['status']

export interface ReviewServiceBanner {
  type: 'error' | 'warning' | 'info'
  message: string
  description: string
}

const LABELS: Record<ReviewServiceState, string> = {
  ok: '审核服务正常',
  unreachable: '审核服务不可达',
  misconfigured: '令牌不一致',
  disabled: '渲染审核未启用',
  unknown: '状态未知'
}

const COLORS: Record<ReviewServiceState, string> = {
  ok: 'green',
  unreachable: 'red',
  misconfigured: 'orange',
  disabled: 'default',
  unknown: 'default'
}

export function reviewServiceLabel(status: ReviewServiceState | null): string {
  if (!status) return '正在检测…'
  return LABELS[status] ?? LABELS.unknown
}

export function reviewServiceColor(status: ReviewServiceState | null): string {
  if (!status) return 'default'
  return COLORS[status] ?? COLORS.unknown
}

/** 非 ok 的状态给一条可执行的横幅；ok 不新增噪音 */
export function reviewServiceBanner(status: ReviewServiceState | null): ReviewServiceBanner | null {
  switch (status) {
    case 'unreachable':
      return {
        type: 'error',
        message: '审核服务未启动或端口被占用',
        description: '请运行 start-review.bat 或 start-all.bat，然后点「重新检测」。'
      }
    case 'misconfigured':
      return {
        type: 'warning',
        message: '两侧令牌不一致',
        description: 'REVIEW_TOKEN 与 PORTAL_RENDER_AUDIT_TOKEN 必须同值。'
      }
    case 'disabled':
      return {
        type: 'warning',
        message: '渲染审核未启用',
        description: '发布会被拦下。请在后端配置中启用 app.portal.review.render-audit.enabled。'
      }
    case 'unknown':
      return {
        type: 'info',
        message: '状态未知',
        description: '状态检测接口没有返回结果，可继续操作；审核失败会按原有错误路径展示。'
      }
    default:
      return null
  }
}

/**
 * 状态非 ok 时禁用「开始审核 / 重新审核」：只保留「重新检测」，
 * 避免一次必然失败的点击。unknown（接口自身异常）不拦。
 */
export function reviewServiceBlocksAudit(status: ReviewServiceState | null): boolean {
  return status === 'unreachable' || status === 'misconfigured' || status === 'disabled'
}
