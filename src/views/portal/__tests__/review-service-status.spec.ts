import { describe, expect, it } from 'vitest'
import {
  reviewServiceBanner,
  reviewServiceBlocksAudit,
  reviewServiceColor,
  reviewServiceLabel
} from '../reviewServiceStatus'

describe('审核服务状态文案', () => {
  it('ok：绿色「审核服务正常」，无横幅，不拦审核', () => {
    expect(reviewServiceLabel('ok')).toBe('审核服务正常')
    expect(reviewServiceColor('ok')).toBe('green')
    expect(reviewServiceBanner('ok')).toBeNull()
    expect(reviewServiceBlocksAudit('ok')).toBe(false)
  })

  it('unreachable：红色「不可达」，横幅给出启动脚本', () => {
    expect(reviewServiceLabel('unreachable')).toBe('审核服务不可达')
    expect(reviewServiceColor('unreachable')).toBe('red')
    expect(reviewServiceBanner('unreachable')?.description).toContain('start-review.bat')
    expect(reviewServiceBlocksAudit('unreachable')).toBe(true)
  })

  it('misconfigured：橙色「令牌不一致」，横幅点名两个配置项', () => {
    expect(reviewServiceLabel('misconfigured')).toBe('令牌不一致')
    expect(reviewServiceColor('misconfigured')).toBe('orange')
    expect(reviewServiceBanner('misconfigured')?.description).toContain('PORTAL_RENDER_AUDIT_TOKEN')
    expect(reviewServiceBlocksAudit('misconfigured')).toBe(true)
  })

  it('disabled：灰色「渲染审核未启用」，横幅提示发布会被拦', () => {
    expect(reviewServiceLabel('disabled')).toBe('渲染审核未启用')
    expect(reviewServiceColor('disabled')).toBe('default')
    expect(reviewServiceBanner('disabled')?.description).toContain('render-audit.enabled')
    expect(reviewServiceBlocksAudit('disabled')).toBe(true)
  })

  it('unknown：状态接口自身失败时允许继续操作', () => {
    expect(reviewServiceLabel('unknown')).toBe('状态未知')
    expect(reviewServiceBanner('unknown')?.type).toBe('info')
    expect(reviewServiceBlocksAudit('unknown')).toBe(false)
  })

  it('尚未拿到状态时按「正在检测」，不拦审核', () => {
    expect(reviewServiceLabel(null)).toBe('正在检测…')
    expect(reviewServiceColor(null)).toBe('default')
    expect(reviewServiceBanner(null)).toBeNull()
    expect(reviewServiceBlocksAudit(null)).toBe(false)
  })
})
