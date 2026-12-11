import http from './http'

/**
 * To B 合同/交付/续费台账（W-12）。
 * 只承载状态，不承载支付：金额、收款、发票仍在合同与财务，系统不写第二本账。
 */
export interface TenantContractRow {
  id: number
  tenantId: number
  tenantName?: string | null
  contractNo: string
  signedDate?: string | null
  deliveredAt?: string | null
  expiresAt?: string | null
  renewalStatus: string
  owner?: string | null
  note?: string | null
}

export interface ContractLedger {
  records: TenantContractRow[]
  summary: { total: number; notDelivered: number; expiringSoon: number }
}

export interface ContractQuery {
  tenantId?: number
  renewalStatus?: string
  expiringDays?: number
}

export const contractApi = {
  list: (query: ContractQuery = {}) => http.get<ContractLedger>('/admin/contracts', { params: query }),
  create: (row: Partial<TenantContractRow>) => http.post<TenantContractRow>('/admin/contracts', row),
  update: (id: number, row: Partial<TenantContractRow>) => http.put<TenantContractRow>(`/admin/contracts/${id}`, row),
  remove: (id: number) => http.delete<{ id: number; deleted: boolean }>(`/admin/contracts/${id}`)
}

export const RENEWAL_LABELS: Record<string, string> = {
  active: '履约中',
  renewing: '续费中',
  expired: '已到期',
  churned: '已流失'
}
