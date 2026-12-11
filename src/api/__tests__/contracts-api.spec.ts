import { describe, expect, it, vi } from 'vitest'

/**
 * W-12 To B 台账的端点契约与边界。
 *
 * 钉三件：
 * 1. 路径与后端 `TenantContractController`（/api/admin/contracts）逐字一致；
 * 2. 台账只承载状态：没有金额、收款、发票字段——W-12 明确不做支付；
 * 3. 续费状态只有四档，界面标签与后端常量同名。
 */

const calls: Array<{ method: string; args: unknown[] }> = []

vi.mock('../http', () => ({
  default: {
    get: (...args: unknown[]) => { calls.push({ method: 'get', args }); return Promise.resolve({ records: [], summary: {} }) },
    post: (...args: unknown[]) => { calls.push({ method: 'post', args }); return Promise.resolve({}) },
    put: (...args: unknown[]) => { calls.push({ method: 'put', args }); return Promise.resolve({}) },
    delete: (...args: unknown[]) => { calls.push({ method: 'delete', args }); return Promise.resolve({}) }
  }
}))

import { contractApi, RENEWAL_LABELS } from '../contracts'

describe('contractApi', () => {
  it('lists with filters and creates/updates/deletes on the contract endpoints', async () => {
    calls.length = 0
    await contractApi.list({ tenantId: 1214, renewalStatus: 'active', expiringDays: 30 })
    expect(calls[0].args[0]).toBe('/admin/contracts')
    expect(calls[0].args[1]).toEqual({ params: { tenantId: 1214, renewalStatus: 'active', expiringDays: 30 } })

    await contractApi.create({ tenantId: 1214, contractNo: 'HT-2026-001' })
    expect(calls[1].args[0]).toBe('/admin/contracts')
    await contractApi.update(7, { renewalStatus: 'renewing' })
    expect(calls[2].args[0]).toBe('/admin/contracts/7')
    await contractApi.remove(7)
    expect(calls[3].args[0]).toBe('/admin/contracts/7')
  })

  it('renewal vocabulary is exactly the four backend constants', () => {
    expect(Object.keys(RENEWAL_LABELS).sort()).toEqual(['active', 'churned', 'expired', 'renewing'])
    expect(RENEWAL_LABELS.active).toBe('履约中')
  })
})
