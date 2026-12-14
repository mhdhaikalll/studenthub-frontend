import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/**
 * Reads `load` now, then every `intervalMs` while the tab is visible, and stops
 * while it is hidden (the same rhythm as useSystemPulse). A failed read keeps the
 * last good value on screen and only flags `failed`, so a blip never blanks a panel.
 */
export function useVisiblePoll<T>(load: () => Promise<T>, intervalMs: number) {
  const data = ref<T | null>(null) as Ref<T | null>
  const loading = ref(true)
  const failed = ref(false)
  const lastUpdated = ref<number | null>(null)

  let timer: ReturnType<typeof setInterval> | null = null
  let inFlight = false
  const listeners: ((value: T) => void)[] = []

  async function read(force = false) {
    if (inFlight) return
    if (!force && document.visibilityState !== 'visible') return
    inFlight = true
    try {
      const value = await load()
      data.value = value
      failed.value = false
      lastUpdated.value = Date.now()
      for (const listener of listeners) listener(value)
    } catch {
      failed.value = true
    } finally {
      loading.value = false
      inFlight = false
    }
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  function start() {
    stop()
    timer = setInterval(() => void read(), intervalMs)
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') {
      void read()
      start()
    } else {
      stop()
    }
  }

  onMounted(() => {
    void read(true)
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
  })

  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    data,
    loading,
    failed,
    lastUpdated,
    refresh: () => read(true),
    /** Called after every successful read, for history the caller keeps. */
    onRead: (listener: (value: T) => void) => void listeners.push(listener),
  }
}
