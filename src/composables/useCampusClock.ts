import { onUnmounted, ref } from 'vue'

const KL = 'Asia/Kuala_Lumpur'

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: KL,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: KL,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const shortDateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: KL,
  day: 'numeric',
  month: 'short',
})

export function campusTime(date = new Date()) {
  return timeFmt.format(date)
}

export function campusDate(date = new Date()) {
  return dateFmt.format(date)
}

export function campusShortDate(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  return shortDateFmt.format(date)
}

const monthYearFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: KL,
  month: 'long',
  year: 'numeric',
})

const longDateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: KL,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function campusMonthYear(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  return monthYearFmt.format(date)
}

export function campusLongDate(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  return longDateFmt.format(date)
}

export function campusInstant(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  return `${shortDateFmt.format(date)}, ${timeFmt.format(date).slice(0, 5)}`
}

export function useCampusClock() {
  const time = ref(campusTime())
  const date = ref(campusDate())
  const id = setInterval(() => {
    const now = new Date()
    time.value = campusTime(now)
    date.value = campusDate(now)
  }, 1000)
  onUnmounted(() => clearInterval(id))
  return { time, date }
}
