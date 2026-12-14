import { computed, onUnmounted, ref } from 'vue'
import { ApiError } from '@/lib/http'

export function useCooldown(initial = 0) {
  const seconds = ref(initial)
  let timer: ReturnType<typeof setInterval> | null = null

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  function start(value: number) {
    stop()
    seconds.value = Math.max(0, Math.ceil(value))
    if (seconds.value <= 0) return
    timer = setInterval(() => {
      seconds.value -= 1
      if (seconds.value <= 0) stop()
    }, 1000)
  }

  const blocked = computed(() => seconds.value > 0)
  const label = computed(() => {
    if (!seconds.value) return ''
    return `${seconds.value}s`
  })

  onUnmounted(stop)

  return { seconds, blocked, label, start, stop }
}

export function retryAfter(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null
  const match = error.message.match(/(\d+)\s*(?:seconds?|s)/i)
  const seconds = match ? Number(match[1]) : 30
  return Number.isFinite(seconds) ? Math.min(Math.max(seconds, 5), 300) : 30
}
