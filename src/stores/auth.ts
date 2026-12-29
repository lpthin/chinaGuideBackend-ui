// 认证状态管理
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi } from '../api'
import type { UserInfo } from '../types'

// Storage keys
const TOKEN_KEY = 'access_token'
const REFRESH_TOKEN_KEY = 'refresh_token'
const USER_KEY = 'user_info'
const SELECTED_TENANT_ID_KEY = 'selected_tenant_id'
const SELECTED_TENANT_CODE_KEY = 'selected_tenant_code'

function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}

function getStoredUser(): UserInfo | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as UserInfo
  } catch {
    return null
  }
}

function getStoredSelectedTenantId(): number | null {
  const raw = localStorage.getItem(SELECTED_TENANT_ID_KEY)
  if (!raw) return null
  try {
    return Number(raw)
  } catch {
    return null
  }
}

function getStoredSelectedTenantCode(): string | null {
  return localStorage.getItem(SELECTED_TENANT_CODE_KEY)
}

const SUPER_ADMIN_ROLE = 'SUPER_ADMIN'

export const useAuthStore = defineStore('auth', () => {
  // State
  const accessToken = ref<string>(getStoredToken())
  const user = ref<UserInfo | null>(getStoredUser())
  const selectedTenantId = ref<number | null>(getStoredSelectedTenantId())
  const selectedTenantCode = ref<string | null>(getStoredSelectedTenantCode())
  /**
   * 后端回话「你这次点的租户我认不出来」（响应头 X-Tenant-Unresolved）时记着原样那串。
   *
   * 为什么要有这一位：认不出租户时后端读的是空结果，而空列表在界面上与「这家真的没有数据」
   * 长得一模一样——客户会得出「我们门户没人引用」这种假结论（Spec-F §13-13 / P6-B 拍板 A）。
   * 只有超管会被标上：普通用户的租户来自登录态，那两个头本来就不发。
   */
  const tenantUnresolvedDeclaration = ref<string | null>(null)
  const loading = ref(false)
  /** /auth/me 的短期缓存与并发合并：避免进布局壳、切租户时重复打同一个接口 */
  let lastFetchedAt = 0
  let inFlightFetch: Promise<UserInfo> | null = null
  const CURRENT_USER_TTL_MS = 30_000

  // Getters
  const isLoggedIn = computed(() => !!accessToken.value)
  const isSuperAdmin = computed(() => roles.value.includes(SUPER_ADMIN_ROLE))
  const username = computed(() => user.value?.username || '')
  const nickname = computed(() => user.value?.nickname || '')
  const avatar = computed(() => user.value?.avatar || '')
  // 没有归属就是 0，不再偷偷算成 1 号客户：登录口已经不让无客户账号进来（M-P106 第 4 批）。
  const tenantId = computed(() => user.value?.tenantId ?? 0)
  const roles = computed(() => user.value?.roles || [])
  const permissions = computed(() => user.value?.permissions || [])

  // Actions
  /** 只清理本地登录态（令牌已被后端吊销或不再可用时使用，不再调用 logout 接口） */
  function clearSession(): void {
    accessToken.value = ''
    user.value = null
    selectedTenantId.value = null
    selectedTenantCode.value = null
    tenantUnresolvedDeclaration.value = null
    lastFetchedAt = 0
    inFlightFetch = null
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    localStorage.removeItem(SELECTED_TENANT_ID_KEY)
    localStorage.removeItem(SELECTED_TENANT_CODE_KEY)
    // 兼容 v1 的旧 key
    localStorage.removeItem('geocms_token')
    localStorage.removeItem('geocms_user')
    localStorage.removeItem('geocms_tenant_code')
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } catch (error) {
      console.error('Logout API error:', error)
    } finally {
      // Clear local state regardless of API success
      clearSession()
    }
  }

  /**
   * 拉取当前用户。默认带 30s 短期缓存与并发合并：
   * - 登录后刚拉过一次，进入 /workspace 布局壳时不再重复打 /auth/me；
   * - 同一时刻多处调用共享同一个请求；
   * - 显式刷新 / 登录后首次拉取传 force=true 绕过缓存。
   */
  async function fetchCurrentUser(force = false): Promise<UserInfo> {
    if (!force) {
      if (inFlightFetch) return inFlightFetch
      if (user.value && Date.now() - lastFetchedAt < CURRENT_USER_TTL_MS) {
        return user.value
      }
    }
    const request = authApi.getCurrentUser().then(response => {
      user.value = response
      lastFetchedAt = Date.now()
      localStorage.setItem(USER_KEY, JSON.stringify(response))
      return response
    }).finally(() => {
      if (inFlightFetch === request) inFlightFetch = null
    })
    inFlightFetch = request
    return request
  }

  function updateUserInfo(updates: Partial<UserInfo>): void {
    if (!user.value) return
    user.value = { ...user.value, ...updates }
    localStorage.setItem(USER_KEY, JSON.stringify(user.value))
  }

  function hasPermission(permissionCode: string): boolean {
    return permissions.value.includes(permissionCode)
  }

  function hasAnyPermission(permissionCodes: string[]): boolean {
    return permissionCodes.some(code => permissions.value.includes(code))
  }

  function hasRole(roleCode: string): boolean {
    return roles.value.includes(roleCode)
  }

  function hasAnyRole(roleCodes: string[]): boolean {
    return roleCodes.some(code => roles.value.includes(code))
  }

  function switchTenant(tenantId: number | null, tenantCode?: string | null): void {
    selectedTenantId.value = tenantId
    // 换过一次选择就把「上一次没认出来」那句话清掉：它是上一次请求的回执，不是这一次的
    tenantUnresolvedDeclaration.value = null
    if (tenantId !== null) {
      localStorage.setItem(SELECTED_TENANT_ID_KEY, String(tenantId))
    } else {
      localStorage.removeItem(SELECTED_TENANT_ID_KEY)
    }

    if (tenantId === null) {
      selectedTenantCode.value = null
      localStorage.removeItem(SELECTED_TENANT_CODE_KEY)
    } else if (tenantCode !== undefined) {
      selectedTenantCode.value = tenantCode
      if (tenantCode !== null) {
        localStorage.setItem(SELECTED_TENANT_CODE_KEY, tenantCode)
      } else {
        localStorage.removeItem(SELECTED_TENANT_CODE_KEY)
      }
    }
  }

  /** 后端在响应头里点名「这一串我没认出来」；传 null 表示这一次认出来了，把上一句撤下 */
  function markTenantUnresolved(declaration: string | null): void {
    tenantUnresolvedDeclaration.value = declaration === null || declaration === '' ? null : declaration
  }

  return {
    // State
    accessToken,
    user,
    selectedTenantId,
    selectedTenantCode,
    tenantUnresolvedDeclaration,
    loading,
    
    // Getters
    isLoggedIn,
    isSuperAdmin,
    username,
    nickname,
    avatar,
    tenantId,
    roles,
    permissions,
    
    // Actions
    logout,
    clearSession,
    fetchCurrentUser,
    updateUserInfo,
    hasPermission,
    hasAnyPermission,
    hasRole,
    hasAnyRole,
    switchTenant,
    markTenantUnresolved,
  }
})
