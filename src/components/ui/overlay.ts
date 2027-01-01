import { onBeforeUnmount, watch } from 'vue'

/**
 * 浮层公共行为：打开时锁 body 滚动、Esc 关闭、关闭后把焦点还给触发元素。
 * Sheet / Drawer / Popover 共用，避免每个浮层各写一份监听与清理。
 */
let lockCount = 0
let previousBodyOverflow = ''

function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (lockCount === 0) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1
  let released = false
  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0) document.body.style.overflow = previousBodyOverflow
  }
}

export interface OverlayLayerOptions {
  /** 打开后把焦点放到哪个元素（一般是面板或主按钮） */
  onOpen?: () => void
  /** 是否锁 body 滚动，Popover 默认不锁 */
  lockScroll?: boolean
  /** Esc 关闭是否启用 */
  escape?: boolean
}

/**
 * 统一浮层生命周期。`isOpen` 传 getter，避免丢失响应式。
 * 返回 `setClose` 可在组件内替换关闭回调（保留最新 props/emit）。
 */
export function useOverlayLayer(
  source: (() => boolean) | { value: boolean },
  close: () => void,
  options: OverlayLayerOptions = {}
) {
  const isOpen = typeof source === 'function' ? source : () => Boolean(source.value)
  const { onOpen, lockScroll = true, escape = true } = options
  let releaseScroll: (() => void) | null = null
  let previousFocus: HTMLElement | null = null
  let closeHandler = close

  const onKeydown = (event: KeyboardEvent) => {
    if (!escape || event.key !== 'Escape') return
    event.stopPropagation()
    closeHandler()
  }

  const bind = () => {
    if (typeof document === 'undefined') return
    if (lockScroll) releaseScroll = lockBodyScroll()
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.addEventListener('keydown', onKeydown)
    onOpen?.()
  }

  const unbind = () => {
    if (typeof document === 'undefined') return
    if (releaseScroll) {
      releaseScroll()
      releaseScroll = null
    }
    document.removeEventListener('keydown', onKeydown)
    if (previousFocus && document.contains(previousFocus) && typeof previousFocus.focus === 'function') {
      previousFocus.focus()
    }
    previousFocus = null
  }

  watch(
    () => isOpen(),
    (open) => {
      if (open) bind()
      else unbind()
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    if (isOpen()) unbind()
  })

  return {
    setClose(next: () => void) {
      closeHandler = next
    },
    close: () => closeHandler()
  }
}

/** 焦点陷阱：Tab 在浮层内循环（Sheet / Drawer 使用） */
export function trapTabKey(event: KeyboardEvent, container: HTMLElement | null | undefined) {
  if (event.key !== 'Tab' || !container) return
  const focusable = Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute('aria-hidden') && el.tabIndex !== -1)
  if (!focusable.length) {
    event.preventDefault()
    container.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  if (event.shiftKey) {
    if (active === first || active === container || !container.contains(active)) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault()
    first.focus()
  }
}
