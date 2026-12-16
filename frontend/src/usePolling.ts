import { onMounted, onUnmounted, ref } from 'vue'

export function usePolling(load: (signal: AbortSignal) => Promise<void>) {
  const loading = ref(false)
  const error = ref('')
  const receivedAt = ref(0)
  const elapsedSeconds = ref(0)
  let active = true
  let pending: AbortController | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let clockTimer: ReturnType<typeof setInterval> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined

  function cancelPending() {
    clearTimeout(timeout)
    pending?.abort()
    pending = null
  }

  async function refresh() {
    if (!active) return
    // 主动查询抢占旧请求。定时器只在空闲时运行，避免慢请求被轮询反复取消。
    cancelPending()
    const request = new AbortController()
    pending = request
    loading.value = true
    timeout = setTimeout(() => request.abort(new Error('请求超时，请重试')), 8000)
    try {
      await load(request.signal)
      request.signal.throwIfAborted()
      if (pending !== request) return
      error.value = ''
      receivedAt.value = performance.now()
      elapsedSeconds.value = 0
    } catch (failure) {
      if (pending !== request) return
      const reason = request.signal.reason ?? failure
      error.value = reason instanceof Error ? reason.message : '连接失败，请重试'
    } finally {
      // 迟到的旧请求不能清除新请求的超时计时器或加载状态。
      if (pending === request) {
        clearTimeout(timeout)
        pending = null
        loading.value = false
      }
    }
  }
  onMounted(() => {
    void refresh()
    timer = setInterval(() => { if (!pending) void refresh() }, 5000)
    clockTimer = setInterval(() => { if (receivedAt.value) elapsedSeconds.value = (performance.now() - receivedAt.value) / 1000 }, 1000)
  })
  onUnmounted(() => { active = false; cancelPending(); clearInterval(timer); clearInterval(clockTimer) })
  return { loading, error, elapsedSeconds, refresh }
}
