import { computed, ref } from 'vue'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'studenthub.theme'
const system = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

function readStored(): ThemeMode | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === 'light' || raw === 'dark' ? raw : null
  } catch {
    return null
  }
}

function apply(mode: ThemeMode) {
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.classList.toggle('light', mode === 'light')
  root.style.colorScheme = mode

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#0e1207' : '#f7f8f2')
}

const stored = readStored()
const mode = ref<ThemeMode>(stored ?? (system?.matches ? 'dark' : 'light'))

/** The visitor asked for a mode explicitly; the OS preference stops applying. */
const explicit = ref(Boolean(stored))

if (typeof window !== 'undefined') {
  apply(mode.value)
  system?.addEventListener('change', (event) => {
    if (explicit.value) return
    mode.value = event.matches ? 'dark' : 'light'
    apply(mode.value)
  })
}

export function useTheme() {
  const isDark = computed(() => mode.value === 'dark')

  function set(next: ThemeMode) {
    mode.value = next
    explicit.value = true
    apply(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* storage unavailable; the mode still applies for this session */
    }
  }

  function toggle() {
    set(mode.value === 'dark' ? 'light' : 'dark')
  }

  return { mode, isDark, set, toggle }
}
