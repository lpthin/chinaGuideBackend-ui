import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios'
import type { ApiResponse } from '../types'
import message from 'ant-design-vue/es/message'
import { router } from '../router'
import { useAuthStore } from '../stores/auth'
import { rememberRawDetail } from '../utils/errorRaw'
import { ERROR_COPY } from '../utils/errorText'
import { recordApiTiming } from '../utils/perfMetrics'
import { generateTraceId, rememberTrace, traceFromHeaders, traceHeaderName } from '../utils/trace'

let isRedirecting = false

/**
 * 业务失败的错误对象带上后端 code（如 PAGE_REVIEW_RUNNING）。
 * 调用方要按 code 分支时不靠文案猜测——中文文案改一个字就会把判断弄断。
 */
function businessError(message: string, code?: string | null, data?: any): Error & { code?: string; data?: any } {
  const error = new Error(message) as Error & { code?: string; data?: any }
  if (code) error.code = code
  if (data !== undefined && data !== null) error.data = data
  return error
}

function handleUnauthorized() {
  if (isRedirecting) return
  isRedirecting = true
  try {
    const auth = useAuthStore()
    auth.accessToken = ''
    auth.user = null
  } catch (e) {}
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('user_info')
  localStorage.removeItem('geocms_token')
  localStorage.removeItem('geocms_user')
  localStorage.removeItem('geocms_tenant_code')
  message.warning('登录状态已失效，请重新登录')
  const redirect = window.location.pathname + window.location.search
  const loginPath = '/login'
  if (!redirect.startsWith(loginPath)) {
    router.push({
      path: loginPath,
      query: { redirect }
    })
  } else {
    router.push(loginPath)
  }
  setTimeout(() => {
    isRedirecting = false
  }, 1000)
}

interface HttpClient {
  get<T = any>(url: string, config?: any): Promise<T>
  post<T = any>(url: string, data?: any, config?: any): Promise<T>
  put<T = any>(url: string, data?: any, config?: any): Promise<T>
  patch<T = any>(url: string, data?: any, config?: any): Promise<T>
  delete<T = any>(url: string, config?: any): Promise<T>
  interceptors: AxiosInstance['interceptors']
  defaults: AxiosInstance['defaults']
}

/**
 * 这一发回的不是本系统说的话（M-P38 拍板①，现场量过的形状见正档 §10.53）。
 *
 * <p>判据只有「回体是不是自家那一个形状」这一条：自家的每一发（含 M-P36 修好的容器 ERROR 派发）
 * 都带 {@code success} 或 {@code code}，而服务容器在请求进业务处理<em>之前</em>就拒掉的那一类
 * ——坏百分号编码的 URL、超长请求行、超长请求头——回的是它自己的 HTML 错误页。
 * 界面上把这一形念成「请求参数有误，请检查后重试」是把责任放错了地方：那一句话让人去改表单，
 * 而他改不动的东西（地址编码、请求尺寸）才是真原因。</p>
 *
 * <p>{@code X-Trace-Id} 在这里<em>不</em>做判据：读不到响应头那一层的自定义字段要靠
 * axios 的 header 白名单，量出来的差别只有回体形状这一条是稳的。</p>
 */
export function isContainerLevelRejection(error: unknown): boolean {
  const response = (error as AxiosError | undefined)?.response
  if (!response) {
    return false
  }
  const data = response.data as any
  if (data && typeof data === 'object' && ('success' in data || 'code' in data)) {
    return false
  }
  const contentType = String(response.headers?.['content-type'] ?? '')
  const body = typeof data === 'string' ? data : ''
  // 2026-12-14：开发代理在目标拒连时回 502 + text/plain 空体（Vite 实测），
  // 这类 5xx 同样不是业务接口给的答复；若不认出来，界面会把它念成「服务器处理失败」，
  // 看起来像后端业务报错，实际是后端根本没启动。判据仍按「回体形状」：
  // 自家 5xx 一定带 success/code（或至少带 message，那一支在 humanizeHttpError 里先被念出来）。
  if (response.status >= 500 && response.status <= 504) {
    return !/json/i.test(contentType)
  }
  return /text\/html/i.test(contentType) || /<html|<h1/i.test(body)
}

/**
 * 容器级拒绝那一句。要点三件：谁回的、说了什么、下一步做什么。
 *
 * <p>不写「参数有误」：表单里没有 URL 编码与请求尺寸这两样，让人去改一个改不动的东西。
 * 也不承诺「换直连就好」：走代理还是直连要现测，这一句只说得出「业务接口没有给答复」。
 * 「400 最常见的原因」那一支只在本批现场量过的那三型上成立（坏百分号编码、超长请求行、
 * 超长单枚请求头，三只回的是同一页），别的状态码不套用同一句原因。</p>
 */
function containerRejectionMessage(status: number): string {
  // 5xx 的容器/代理错误页：最常见的就是后端没启动、开发代理连不上目标。
  // 这里不再念「服务器处理失败」——那句话让人以为业务接口处理到一半挂了，
  // 而后端在这一次里一个字节都没收到。400 那一支仍按 M-P38 说明「不是本系统回的话」。
  if (status >= 500) {
    return `后端服务不可用（网关 ${status}），请确认服务已启动`
  }
  const cause = status === 400
    ? '这一形最常见的原因是地址里有不完整的百分号编码，或请求行、请求头过长：请把地址写完整、把请求缩短后重试。'
    : '请把请求重试一次；连续如此要看的是本系统前面那一层的日志，不是业务数据。'
  return `这一发不是本系统回的话（HTTP ${status}）：回来的是本系统前面的服务容器或网关自己的错误页，`
    + `业务接口没有给出答复。${cause}这不是数据或权限的问题，业务侧也不会留下这一次的记录。`
}

/** 给用户看的错误文案：axios/网关的英文原文（如 Request failed with status code 502）不能直接抛到界面上 */
export function describeHttpError(error: unknown): string {
  const humanText = humanizeHttpError(error)
  rememberRawDetail(humanText, rawDetailOfError(error))
  return humanText
}

/**
 * 原文材料（给工单用）：状态码、请求地址、请求 id、axios 代码、后端回的那段壳。
 * 它不上标题，只折叠在错误块里（拍板 Q5-A）。
 * SPEC-UI-8 G2：补请求 id —— 后端能按它定位那一次请求，没有就不编造。
 */
function rawDetailOfError(error: unknown): string {
  const axiosError = error as AxiosError<unknown>
  const lines: string[] = []
  const status = axiosError?.response?.status
  const requestId = requestIdOfError(axiosError)
  if (status) {
    const url = axiosError.config?.url || ''
    lines.push(`${axiosError.config?.method?.toUpperCase() || 'GET'} ${url} → HTTP ${status}`.trim())
  }
  if (requestId) lines.push(`requestId: ${requestId}`)
  if (axiosError?.code) lines.push(`code: ${axiosError.code}`)
  const body = axiosError?.response?.data
  if (body !== undefined && body !== null && typeof body !== 'string') {
    lines.push(JSON.stringify(body))
  } else if (typeof body === 'string' && body.trim()) {
    lines.push(body)
  }
  const message = (error as Error | null)?.message
  if (message && message !== lines[lines.length - 1]) lines.push(message)
  return lines.join('\n')
}

/** 请求 id 的来源：响应头 `x-request-id` 优先，其次后端回带的 `x-trace-id`/`trace_id`，再退响应体 `traceId` */
function requestIdOfError(error: AxiosError<unknown>): string | null {
  const fromHeader = error?.response?.headers?.['x-request-id']
  if (fromHeader) return String(fromHeader)
  const fromTraceHeader = traceFromHeaders(error?.response?.headers)
  if (fromTraceHeader) return fromTraceHeader
  const body = error?.response?.data as Record<string, unknown> | undefined
  const traceId = body && typeof body === 'object' ? body.traceId : undefined
  if (traceId !== undefined && traceId !== null && String(traceId).trim()) return String(traceId)
  return null
}

function humanizeHttpError(error: unknown): string {
  const axiosError = error as AxiosError<{ message?: string }>
  const bizMessage = axiosError?.response?.data?.message
  if (bizMessage) return bizMessage
  // 5 类的「发生了什么」只有 ERROR_COPY 一个出处（SPEC-UI-7 U1）；
  // 后端说了什么仍优先（上面那一支），但只顶替这一格，不挤掉下一步。
  if (axiosError?.code === 'ECONNABORTED') return ERROR_COPY.timeout.happened
  const status = axiosError?.response?.status
  if (!status) {
    // axios 自身的技术错误（Network Error 等）不能直接抛给界面；
    // 拦截器转抛的纯 Error 里带的是后端返回的中文业务文案，原样透出。
    if (axiosError?.isAxiosError) return ERROR_COPY.offline.happened
    return (error as Error | null)?.message || ERROR_COPY.offline.happened
  }
  if (isContainerLevelRejection(axiosError)) {
    return containerRejectionMessage(status)
  }
  switch (status) {
    case 400: return '请求参数有误，请检查后重试'
    // 401 / 403 / 5xx 归 5 类，句子从 ERROR_COPY 取；网关三型也算服务异常，
    // 具体状态仍留在「错误原文」里给工单看，标题上不重复。
    case 401: return ERROR_COPY.unauthorized.happened
    case 403: return ERROR_COPY.forbidden.happened
    case 404: return '请求的内容不存在或已被删除'
    case 409: return '数据已被他人修改，请刷新后重试'
    case 429: return '操作过于频繁，请稍后再试'
    case 500: return ERROR_COPY.server.happened
    case 502: return ERROR_COPY.server.happened
    case 503: return ERROR_COPY.server.happened
    case 504: return ERROR_COPY.server.happened
    default: return `请求失败（HTTP ${status}）`
  }
}

const http = axios.create({
  baseURL: '/api',
  timeout: 30000
}) as unknown as HttpClient

/** 蒸馏、批量建议等一次 AI 调用就要一分多钟，30s 默认超时会让前端先于后端放弃 */
export const AI_REQUEST_TIMEOUT = 180000

export function currentAuthToken(): string | null {
  const auth = useAuthStore()
  return auth.accessToken
    || localStorage.getItem('access_token')
    || localStorage.getItem('geocms_token')
}

/**
 * 「我在替哪家租户做事」这件事只有 auth store 一个来源（#233）。
 *
 * 超管看的是选中的那家（selectedTenantId / selectedTenantCode），普通用户看的是自己
 * 登录态里那家（tenantId）。抽成一支函数是为了让 axios 拦截器与 knowledge 那条绕过拦截器
 * 的 SSE 共用同一份算法——以前两处各读一遍 geocms_tenant_id，切了租户后那条 SSE 仍拿旧号，
 * 读回来的是别家的数据，而界面上看不出任何原因。
 *
 * 普通用户这侧的 X-Tenant-Code 仍读 geocms_tenant_code：那是登录时随账号写死的自家租户码，
 * 一个人只有一个租户，不存在「切了不刷新」的串号；要收成单一来源的是超管那侧的范围。
 */
export function tenantScopeHeaders(): Record<string, string> {
  const auth = useAuthStore()
  const headers: Record<string, string> = {}
  if (auth.isSuperAdmin) {
    if (auth.selectedTenantId !== null) {
      headers['X-Tenant-Id'] = String(auth.selectedTenantId)
      if (auth.selectedTenantCode) {
        headers['X-Tenant-Code'] = auth.selectedTenantCode
      }
    }
  } else {
    headers['X-Tenant-Id'] = String(auth.tenantId)
    const tenantCode = localStorage.getItem('geocms_tenant_code')
    if (tenantCode) {
      headers['X-Tenant-Code'] = tenantCode
    }
  }
  return headers
}

http.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    ;(config as InternalAxiosRequestConfig & { __perfStart?: number }).__perfStart =
      typeof performance !== 'undefined' ? performance.now() : Date.now()
    const token = currentAuthToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    Object.assign(config.headers, tenantScopeHeaders())

    // 每次请求带一枚前端生成的链路编号：后端 TraceIdFilter 沿用并回带，日志/慢 SQL 记录都可按它检索
    const headerName = traceHeaderName()
    const existingTrace = (config.headers as Record<string, unknown>)[headerName]
      ?? (config.headers as Record<string, unknown>)[headerName.toLowerCase()]
    const traceId = existingTrace ? String(existingTrace) : generateTraceId()
    ;(config.headers as Record<string, unknown>)[headerName] = traceId
    ;(config as InternalAxiosRequestConfig & { __traceId?: string }).__traceId = traceId
    rememberTrace({
      traceId,
      method: (config.method || 'get').toUpperCase(),
      url: config.url || '',
      at: Date.now()
    })

    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

/**
 * 从响应头里读出「后端认不出这个租户」那一句（Spec-F §13-13 / P6-B 拍板 A）。
 *
 * 单独成一个函数是为了能被钉住：axios 会把响应头一律转成小写，写成
 * headers['X-Tenant-Unresolved'] 就永远读不到，而那次失败在界面上是完全静默的
 * ——客户看到的还是一句「这家真的没有数据」。没带头回 null，表示这一问认出来了。
 */
export function tenantUnresolvedFromHeaders(headers: unknown): string | null {
  const bag = headers as Record<string, unknown> | undefined
  if (!bag) return null
  const raw = bag['x-tenant-unresolved'] ?? bag['X-Tenant-Unresolved']
  if (raw === undefined || raw === null) return null
  const text = String(raw)
  return text === '' ? null : text
}

http.interceptors.response.use(
  (response) => {
    const perfConfig = response.config as InternalAxiosRequestConfig & { __perfStart?: number; __traceId?: string }
    const traceId = traceFromHeaders(response.headers) || perfConfig?.__traceId || ''
    if (perfConfig?.__perfStart) {
      const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - perfConfig.__perfStart
      recordApiTiming(response.config.method || 'GET', response.config.url || '', ms, response.status, traceId)
    }
    // 自动接收后端刷新的 token
    const newToken = response.headers?.['x-new-token']
    if (newToken) {
      const auth = useAuthStore()
      auth.accessToken = newToken
      localStorage.setItem('access_token', newToken)
    }

    // 「这次点的租户后端认不出来」是响应头给的（Spec-F §13-13 / P6-B 拍板 A）：
    // 读接口回的是正常成功的空列表，body 里没有地方说这件事。每一问都回话——没带头就是认出来了，
    // 顺手把上一问的那句话撤下，免得一次错号挂在界面上一直念。
    useAuthStore().markTenantUnresolved(tenantUnresolvedFromHeaders(response.headers))

    const body = response.data as any
    if (body && typeof body === 'object') {
      const code = body.code !== undefined && body.code !== null ? String(body.code) : null
      if (code === 'UNAUTHORIZED' || code === '401') {
        handleUnauthorized()
        return Promise.reject(new Error(body.message || '登录状态已失效，请重新登录'))
      }
      if (typeof body.success === 'boolean') {
        if (!body.success) {
          return Promise.reject(businessError(body.message || String(body.code) || '请求失败', code, body.data))
        }
        return body.data
      }
      if (code !== null) {
        if (code !== '0' && code !== 'OK') {
          return Promise.reject(businessError(body.message || code || '请求失败', code, body.data))
        }
        return body.data
      }
    }
    return response.data
  },
  (error: AxiosError<{ message?: string; code?: string; data?: any }>) => {
    const perfConfig = error.config as (InternalAxiosRequestConfig & { __perfStart?: number; __traceId?: string }) | undefined
    const traceId = traceFromHeaders(error.response?.headers) || perfConfig?.__traceId || ''
    if (perfConfig?.__perfStart) {
      const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - perfConfig.__perfStart
      recordApiTiming(perfConfig.method || 'GET', perfConfig.url || '', ms, error.response?.status || 0, traceId)
    }
    if (error.response?.status === 401) {
      handleUnauthorized()
    }
    const wrapped = new Error(describeHttpError(error)) as Error & { code?: string; data?: any; traceId?: string }
    // 非 2xx 也把后端结构化 code/data 透传出来（如 429/423 的 retryAfterSeconds）
    const body = error.response?.data
    if (body && typeof body === 'object') {
      if (body.code !== undefined && body.code !== null) wrapped.code = String(body.code)
      if (body.data !== undefined && body.data !== null) wrapped.data = body.data
    }
    if (traceId) {
      wrapped.traceId = traceId
      if (typeof console !== 'undefined') {
        console.error(`[trace] ${perfConfig?.method?.toUpperCase() || 'GET'} ${perfConfig?.url || ''} 失败，trace_id=${traceId}`)
      }
    }
    return Promise.reject(wrapped)
  }
)

// 并发 GET 去重：同一时刻页面多个组件请求同一地址（读接口、带相同租户头）只发一次。
// 仅合并「在途」请求，不缓存结果，写完再读仍会拿到新数据。
const inflightGet = new Map<string, Promise<any>>()
const inflightTokens = new Map<string, symbol>()
const rawGet = http.get.bind(http)
http.get = ((url: string, config?: any) => {
  if (config?.noDedupe) return rawGet(url, config)
  const scope = JSON.stringify(tenantScopeHeaders())
  const params = config?.params ? JSON.stringify(config.params) : ''
  const key = `${scope}|${url}|${params}`
  const existing = inflightGet.get(key)
  if (existing) return existing
  const token = Symbol(key)
  inflightTokens.set(key, token)
  const request = rawGet(url, config).finally(() => {
    if (inflightTokens.get(key) === token) {
      inflightGet.delete(key)
      inflightTokens.delete(key)
    }
  })
  inflightGet.set(key, request)
  return request
}) as HttpClient['get']

export default http
