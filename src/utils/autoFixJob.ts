import { onUnmounted, ref } from 'vue'
import { describeHttpError } from '../api/http'
import seoDiagnosticApi from '../api/seoDiagnostic'
import type { SeoAutoFixJobLog, SeoAutoFixResult } from '../api/seoDiagnostic'

/**
 * 一键修复异步任务跟跑器：SEO 诊断台与 GEO 总览共用同一套轮询节奏。
 *
 * 后端一次修复可能逐条调十几次模型，POST 只受理返回 jobId；这里按固定间隔读进度口，
 * 每次把后端写的步骤日志整段换进 logs，完成后把回执交给调用方重载页面。
 */

export const AUTO_FIX_POLL_MS = 600

export interface AutoFixRunOptions {
  start: () => Promise<{ jobId: string }>
  onDone: (result: SeoAutoFixResult) => void | Promise<void>
  onFail?: (message: string) => void
}

export function useAutoFixJob() {
  const running = ref(false)
  const logs = ref<SeoAutoFixJobLog[]>([])
  let timer: ReturnType<typeof setInterval> | null = null
  let active = false
  let generation = 0

  function stop() {
    active = false
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    running.value = false
  }

  function fail(message: string, onFail?: (msg: string) => void) {
    stop()
    onFail?.(message)
  }

  async function run(options: AutoFixRunOptions) {
    if (running.value) return
    stop()
    running.value = true
    logs.value = []
    const myRun = ++generation
    try {
      const started = await options.start()
      if (myRun !== generation) return
      active = true
      const poll = async () => {
        if (!active || myRun !== generation) return
        try {
          const job = await seoDiagnosticApi.autoFixJob(started.jobId)
          if (!active || myRun !== generation) return
          logs.value = job.logs || []
          if (job.status === 'DONE' && job.result) {
            stop()
            await options.onDone(job.result)
          } else if (job.status === 'FAILED') {
            fail(job.error || '一键修复失败', options.onFail)
          }
        } catch (error) {
          fail(describeHttpError(error) || '查询修复进度失败', options.onFail)
        }
      }
      await poll()
      if (active && myRun === generation) {
        timer = setInterval(() => {
          void poll()
        }, AUTO_FIX_POLL_MS)
      }
    } catch (error) {
      fail(describeHttpError(error) || '发起一键修复失败', options.onFail)
    }
  }

  onUnmounted(() => {
    generation++
    stop()
  })

  return { running, logs, run, stop }
}
