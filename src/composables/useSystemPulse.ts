import { onBeforeUnmount, onMounted, ref } from 'vue'
import { adminApi, type SystemHealth, type SystemMetrics } from '@/lib/admin-api'

const POLL_MS = 20_000
/** The health probe answers within 2 s each; a wide gap past the poll interval goes stale. */
const STALE_AFTER_MS = POLL_MS * 3
/** Enough history for a readable shape without an unbounded array. */
const HISTORY = 40

/**
 * 13-admin.md §Page 1 — the overview polls metrics every 15–30 s while the tab
 * is visible and stops while it is hidden. Health is polled on the same tick, so
 * one interval drives both and neither is probed in a tight loop.
 *
 * `cpuPercent` is "since the previous call", so the first sample after a gap is
 * noisy: it is kept, but labelled "since last sample" wherever it is read.
 */
export function useSystemPulse() {
  const health = ref<SystemHealth | null>(null)
  const metrics = ref<SystemMetrics | null>(null)
  const loading = ref(true)
  const failed = ref(false)
  const failureMessage = ref('')
  const lastUpdated = ref<number | null>(null)

  const cpuHistory = ref<number[]>([])
  const lagHistory = ref<number[]>([])

  let timer: ReturnType<typeof setInterval> | null = null
  let visible = true
  let inFlight = false

  async function sample(force = false) {
    if (inFlight) return
    if (!force && !visible) return
    inFlight = true
    if (!health.value && !metrics.value) loading.value = true
    try {
      const [nextHealth, nextMetrics] = await Promise.all([adminApi.health(), adminApi.metrics()])
      health.value = nextHealth
      metrics.value = nextMetrics
      cpuHistory.value = [...cpuHistory.value, nextMetrics.cpuPercent].slice(-HISTORY)
      lagHistory.value = [...lagHistory.value, nextMetrics.eventLoopLagMs].slice(-HISTORY)
      lastUpdated.value = Date.now()
      failed.value = false
      failureMessage.value = ''
    } catch (error) {
      failed.value = true
      failureMessage.value =
        error instanceof Error && error.message ? error.message : 'The health probe could not be read.'
    } finally {
      loading.value = false
      inFlight = false
    }
  }

  function start() {
    stop()
    timer = setInterval(() => void sample(), POLL_MS)
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  function onVisibility() {
    visible = document.visibilityState === 'visible'
    if (visible) {
      // A hidden tab misses ticks; resync at once rather than waiting a full interval.
      void sample()
      start()
    } else {
      stop()
    }
  }

  function stale(): boolean {
    return lastUpdated.value !== null && Date.now() - lastUpdated.value > STALE_AFTER_MS
  }

  onMounted(() => {
    visible = document.visibilityState === 'visible'
    void sample(true)
    if (visible) start()
    document.addEventListener('visibilitychange', onVisibility)
  })

  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    health,
    metrics,
    loading,
    failed,
    failureMessage,
    lastUpdated,
    cpuHistory,
    lagHistory,
    refresh: () => sample(true),
    stale,
    intervalMs: POLL_MS,
  }
}
