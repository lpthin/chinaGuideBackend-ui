import { currentAuthToken } from '../api/http'

/**
 * 带 Authorization 头的 SSE 客户端（替代 EventSource）。
 *
 * EventSource 不能自定义请求头，旧实现只能把 JWT 拼进 `?token=` 查询串，
 * 既会进访问日志又已被后端移除。这里用 fetch + ReadableStream 按 SSE 协议解析，
 * 对外保持 addEventListener / removeEventListener / close 三个把手，调用方不需要知道底层。
 */
export interface AuthEventSource {
  addEventListener(type: string, listener: (event: MessageEvent) => void): void
  removeEventListener(type: string, listener: (event: MessageEvent) => void): void
  close(): void
}

type Listener = (event: MessageEvent) => void

export function createAuthEventSource(url: string): AuthEventSource {
  const listeners = new Map<string, Set<Listener>>()
  const controller = new AbortController()
  let closed = false

  const dispatch = (type: string, data: string) => {
    if (closed) return
    const handlers = listeners.get(type)
    if (!handlers) return
    handlers.forEach((fn) => fn(new MessageEvent(type, { data })))
  }

  const fail = () => {
    if (closed) return
    dispatch('error', '')
    closed = true
  }

  const run = async () => {
    const token = currentAuthToken()
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: controller.signal,
      })
      if (!response.ok || !response.body) {
        fail()
        return
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let buffer = ''
      let eventType = ''
      let dataLines: string[] = []

      const flush = () => {
        if (dataLines.length === 0) {
          eventType = ''
          return
        }
        const data = dataLines.join('\n')
        const type = eventType || 'message'
        eventType = ''
        dataLines = []
        dispatch(type, data)
      }

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let index = buffer.indexOf('\n')
        while (index >= 0) {
          let line = buffer.slice(0, index)
          buffer = buffer.slice(index + 1)
          if (line.endsWith('\r')) line = line.slice(0, -1)
          if (line === '') {
            flush()
          } else if (line.startsWith(':')) {
            // 心跳/注释行
          } else if (line.startsWith('event:')) {
            eventType = line.slice(6).trim()
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart())
          }
          index = buffer.indexOf('\n')
        }
      }
      flush()
      // 服务端在客户端未关闭时结束流：按错误处理，让调用方退回轮询或重连
      fail()
    } catch {
      fail()
    }
  }

  void run()

  return {
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(listener)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    close() {
      closed = true
      controller.abort()
      listeners.clear()
    },
  }
}
