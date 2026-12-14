<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import TagInput from '@/components/common/TagInput.vue'
import AvailabilityGrid from '@/components/mentoring/AvailabilityGrid.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LEVELS,
  MENTORING_LIMITS,
  WEEKDAYS,
  mentoringApi,
  type MentoringLevel,
  type MentoringProfile,
  type SlotPayload,
} from '@/lib/mentoring-api'
import { formatWindow, minutesOf, weekdayLabel } from '@/lib/mentoring-time'
import { useMentoringStore } from '@/stores/mentoring'

const toast = useToast()
const mentoring = useMentoringStore()

const profile = ref<MentoringProfile | null>(null)
const loading = ref(true)
const failed = ref(false)

const mode = ref<'view' | 'create' | 'edit'>('view')
const saving = ref(false)
const formError = ref('')
const slotErrors = ref<string[]>([])
const capacityError = ref('')

const form = reactive({
  expertise: [] as string[],
  description: '',
  availability: '',
  level: 'INTERMEDIATE' as MentoringLevel,
  courseCodesText: '',
  maxMentees: 2,
  slots: [] as SlotPayload[],
})

/** Snapshot of the saved slot grid, so an untouched grid is not re-sent. */
let savedSlots = ''
const slotsDirty = computed(() => serialiseSlots(form.slots) !== savedSlots)

function serialiseSlots(slots: SlotPayload[]): string {
  return JSON.stringify(
    slots
      .map((slot) => ({ weekday: slot.weekday, startTime: slot.startTime, endTime: slot.endTime }))
      .slice()
      .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)),
  )
}

const paragraphs = computed(() => form.description.trim().length)

function hydrate(next: MentoringProfile | null) {
  capacityError.value = ''
  formError.value = ''
  slotErrors.value = []
  if (!next) {
    Object.assign(form, {
      expertise: [],
      description: '',
      availability: '',
      level: 'INTERMEDIATE' as MentoringLevel,
      courseCodesText: '',
      maxMentees: 2,
      slots: [],
    })
    savedSlots = serialiseSlots(form.slots)
    return
  }
  Object.assign(form, {
    // Server order is positional weight: copied as-is, never sorted.
    expertise: [...next.expertise],
    description: next.description,
    availability: next.availability,
    level: next.level,
    courseCodesText: next.courseCodes.join(', '),
    maxMentees: next.maxMentees,
    slots: next.slots.map((slot) => ({ weekday: slot.weekday, startTime: slot.startTime, endTime: slot.endTime })),
  })
  savedSlots = serialiseSlots(form.slots)
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    const envelope = await mentoringApi.myProfile()
    profile.value = envelope.profile
    hydrate(envelope.profile)
    mode.value = envelope.profile ? 'view' : 'create'
  } catch (error) {
    failed.value = true
    void error
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  void mentoring.loadStats()
})

function startEdit() {
  hydrate(profile.value)
  mode.value = 'edit'
}
function cancel() {
  hydrate(profile.value)
  mode.value = profile.value ? 'view' : 'create'
}

// ── Slots grid ────────────────────────────────────────────────────────────
function addSlot() {
  if (form.slots.length >= MENTORING_LIMITS.slotCount) return
  form.slots.push({ weekday: 1, startTime: '20:00', endTime: '21:00' })
}

function removeSlot(index: number) {
  form.slots.splice(index, 1)
}

/** A stable accessor for a slot row: the template binds into a copy, not an index. */
function slotAt(index: number): SlotPayload {
  const slot = form.slots[index]
  if (!slot) {
    const fallback = { weekday: 1, startTime: '20:00', endTime: '21:00' }
    form.slots[index] = fallback
    return fallback
  }
  return slot
}

const sortedSlots = computed(() =>
  form.slots
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => a.slot.weekday - b.slot.weekday || minutesOf(a.slot.startTime) - minutesOf(b.slot.startTime)),
)

/** Local validation mirrors the server's, so the message appears before the request. */
function validateSlots(): boolean {
  const errors: string[] = []
  const seen = new Set<string>()
  for (const slot of form.slots) {
    if (minutesOf(slot.endTime) <= minutesOf(slot.startTime)) {
      errors.push(`${weekdayLabel(slot.weekday)} ${formatWindow(slot.startTime, slot.endTime)}: the end must be after the start.`)
    }
    const key = `${slot.weekday}-${slot.startTime}`
    if (seen.has(key)) {
      errors.push(`${weekdayLabel(slot.weekday)} ${slot.startTime}: two slots start at the same time.`)
    }
    seen.add(key)
  }
  slotErrors.value = errors
  return errors.length === 0
}

function courseCodes(): string[] {
  return form.courseCodesText
    .split(',')
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 30)
}

async function save() {
  formError.value = ''
  capacityError.value = ''
  slotErrors.value = []

  if (!form.expertise.length) {
    formError.value = 'Keep at least one expertise tag. The first one is what a search matches hardest.'
    return
  }
  if (form.description.trim().length < MENTORING_LIMITS.descriptionMin) {
    formError.value = `Describe your mentoring in at least ${MENTORING_LIMITS.descriptionMin} characters.`
    return
  }
  if (!validateSlots()) return

  saving.value = true
  try {
    const base = {
      expertise: form.expertise,
      description: form.description.trim(),
      availability: form.availability.trim(),
      level: form.level,
      courseCodes: courseCodes(),
      maxMentees: form.maxMentees,
    }

    const envelope =
      mode.value === 'create'
        ? await mentoringApi.createProfile({ ...base, slots: form.slots })
        : await mentoringApi.updateProfile({
            ...base,
            // Omitting leaves the stored grid; sending [] clears it.
            ...(slotsDirty.value ? { slots: form.slots } : {}),
          })

    const created = mode.value === 'create'
    profile.value = envelope.profile
    if (envelope.profile) hydrate(envelope.profile)
    savedSlots = serialiseSlots(form.slots)
    mode.value = 'view'
    toast.add({
      title: created ? 'Mentor profile published' : 'Mentor profile updated',
      description: 'Students can now find you under Mentors.',
      color: 'primary',
      icon: 'i-lucide-heart-handshake',
    })
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        formError.value = 'You already have a mentor profile. Reload the page to edit it.'
      } else if (error.status === 400 && /capacity/i.test(error.message)) {
        capacityError.value = `${error.message}. You cannot go below the mentees already assigned to you.`
      } else if (error.status === 400) {
        formError.value = error.message
      } else if (error.status === 404) {
        formError.value = 'Your profile no longer exists. Reload to start again.'
      } else if (error.status === 429) {
        formError.value = 'Too many changes. Wait a moment and try again.'
      } else {
        formError.value = error.message
      }
    } else {
      formError.value = 'The profile was not saved. Try again.'
    }
  } finally {
    saving.value = false
  }
}

// ── Deactivate / reactivate ───────────────────────────────────────────────
const confirmingStop = ref(false)
const stopping = ref(false)

async function stopAccepting() {
  stopping.value = true
  try {
    const envelope = await mentoringApi.deactivateProfile()
    profile.value = envelope.profile
    if (envelope.profile) hydrate(envelope.profile)
    confirmingStop.value = false
    toast.add({
      title: 'You are no longer listed',
      description: 'Your history and current programs are unchanged.',
      color: 'primary',
      icon: 'i-lucide-pause',
    })
  } catch (error) {
    toast.add({
      title: 'Could not stop requests',
      description: error instanceof ApiError ? error.message : 'Try again in a moment.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    stopping.value = false
  }
}

const reactivating = ref(false)

async function reactivate() {
  reactivating.value = true
  try {
    const envelope = await mentoringApi.updateProfile({ isActive: true })
    profile.value = envelope.profile
    if (envelope.profile) hydrate(envelope.profile)
    toast.add({
      title: 'You are listed again',
      description: 'Your weekly slots are still published.',
      color: 'primary',
      icon: 'i-lucide-play',
    })
  } catch (error) {
    toast.add({
      title: 'Could not reactivate',
      description: error instanceof ApiError ? error.message : 'Try again in a moment.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    reactivating.value = false
  }
}

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] focus-visible:outline-none'
const labelClass = 'block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
const hintClass = 'mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]'
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Your mentoring profile
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            What a student reads before asking you for help
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <RouterLink
            v-if="!loading && mode !== 'create'"
            :to="profile ? `/mentors/${profile.userId}` : '/mentoring/requests'"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-eye" class="size-4" />
            {{ profile ? 'See public page' : 'Your requests' }}
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[52rem] pt-6">
      <div v-if="loading" aria-busy="true" aria-live="polite">
        <SkeletonBlock />
      </div>

      <ErrorState
        v-else-if="failed"
        title="Your mentoring profile could not be loaded"
        message="Try again in a moment."
        @retry="load"
      />

      <!-- View mode: the saved profile, plus the state that changes it -->
      <template v-else-if="mode === 'view' && profile">
        <section
          class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]"
          aria-labelledby="state-heading"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
              <h2 id="state-heading" class="flex items-center gap-2 text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
                <span
                  class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
                  :class="profile.isActive ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--root-ink-3)] text-[var(--ink-11)]'"
                >
                  <UIcon :name="profile.isActive ? 'i-lucide-circle-dot' : 'i-lucide-pause'" class="size-3" />
                  {{ profile.isActive ? 'Listed' : 'Not accepting new mentees' }}
                </span>
              </h2>
              <p class="mt-1.5 max-w-[58ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                <template v-if="profile.isActive">
                  Students can find you under Mentors and request a place. You can take up to {{ profile.maxMentees }} at once.
                </template>
                <template v-else>
                  You are hidden from discovery. Your history and current programs stay exactly as they are, and mentees you already have can still schedule.
                </template>
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <button
                v-if="!profile.isActive"
                type="button"
                class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97] disabled:opacity-60"
                :disabled="reactivating"
                @click="reactivate"
              >
                <UIcon :name="reactivating ? 'i-lucide-loader-circle' : 'i-lucide-play'" class="size-3.5" :class="reactivating ? 'animate-spin' : ''" />
                Start accepting again
              </button>
              <button
                v-else
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
                @click="confirmingStop = true"
              >
                <UIcon name="i-lucide-pause" class="size-3.5" />
                Stop accepting
              </button>
              <button
                type="button"
                class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
                @click="startEdit"
              >
                <UIcon name="i-lucide-pen-line" class="size-3.5" />
                Edit
              </button>
            </div>
          </div>

          <div
            v-if="confirmingStop"
            class="mt-4 rounded-[var(--radius-control)] bg-[var(--warn-wash)] px-4 py-3"
            role="alertdialog"
            aria-labelledby="stop-title"
          >
            <p id="stop-title" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--warn-ink)]">
              Stop accepting new mentees? Your history and current programs stay. You keep your published slots and can start again any time.
            </p>
            <div class="mt-2.5 flex items-center gap-3">
              <button
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--warn-ink)] px-3 text-[length:var(--text-body)] text-[var(--surface-top)] transition-opacity hover:opacity-90 disabled:opacity-60"
                :disabled="stopping"
                @click="stopAccepting"
              >
                <UIcon v-if="stopping" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
                Stop accepting
              </button>
              <button
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
                @click="confirmingStop = false"
              >
                Keep as is
              </button>
            </div>
          </div>
        </section>

        <section class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="profile-heading">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="profile-heading" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
              {{ profile.description ? 'How you mentor' : 'Your profile' }}
            </h2>
            <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              {{ profile.maxMentees }} places · Up to {{ profile.maxMentees }} at once
            </span>
          </div>
          <p class="mt-3 max-w-[68ch] whitespace-pre-line text-[length:var(--text-body)] leading-[1.7] text-[var(--ink-12)]">
            {{ profile.description }}
          </p>
          <p v-if="profile.availability" class="mt-3 flex items-start gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
            <UIcon name="i-lucide-clock" class="mt-px size-3.5 shrink-0" />
            {{ profile.availability }}
          </p>
          <div v-if="profile.expertise.length" class="mt-3 flex flex-wrap gap-2">
            <span
              v-for="(tag, index) in profile.expertise"
              :key="tag"
              class="tone inline-flex h-[var(--badge-h)] items-center gap-2 rounded-full bg-[var(--root-ink-3)] px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
            >
              <span class="tnum text-[var(--ink-10)]">{{ index + 1 }}</span>
              #{{ tag }}
            </span>
          </div>
          <p v-if="profile.courseCodes.length" class="tnum mt-3 flex flex-wrap items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            <UIcon name="i-lucide-book-open" class="size-3.5" />
            <span v-for="code in profile.courseCodes" :key="code" class="rounded-[var(--radius-xs)] bg-[var(--root-ink-3)] px-1.5 py-0.5">{{ code }}</span>
          </p>
        </section>

        <section class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="slots-heading">
          <h2 id="slots-heading" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
            Your week
          </h2>
          <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            These are the windows your mentees can propose sessions inside.
          </p>
          <div class="mt-4">
            <AvailabilityGrid :slots="profile.slots" />
          </div>
        </section>
      </template>

      <!-- Create / edit: "Become a mentor" is an empty state, never a 404 -->
      <form v-else novalidate class="space-y-5" @submit.prevent="save">
        <section v-if="mode === 'create'" class="rounded-[var(--radius-container)] bg-[var(--accent-wash)] p-5">
          <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--accent-ink)]">
            Become a mentor
          </h2>
          <p class="mt-1.5 max-w-[62ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
            You know a course well enough to explain it. This is where you say what you can help with, how many students you can take,
            and when you are usually free. Nothing you write here is a promise of continuous availability.
          </p>
        </section>

        <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="basics-heading">
          <h2 id="basics-heading" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">What you help with</h2>

          <div class="mt-4 space-y-4">
            <div>
              <span :class="labelClass">Expertise</span>
              <div class="mt-1.5">
                <TagInput
                  v-model="form.expertise"
                  :max="MENTORING_LIMITS.expertiseCount"
                  prefix="#"
                  placeholder="e.g. algorithms"
                  :disabled="false"
                  hint="Order matters: the first tag counts most when a student is matched to you."
                />
              </div>
            </div>

            <div>
              <label for="mentor-description" :class="labelClass">How you mentor</label>
              <textarea
                id="mentor-description"
                v-model="form.description"
                rows="5"
                :maxlength="MENTORING_LIMITS.descriptionMax"
                placeholder="What do you help with, and how do you run a session? Be specific: “past papers one question at a time” tells more than “helpful”."
                class="mt-1.5 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
              ></textarea>
              <div class="mt-1.5 flex items-center justify-between gap-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                <span>{{ MENTORING_LIMITS.descriptionMin }}–{{ MENTORING_LIMITS.descriptionMax }} characters</span>
                <span class="tnum">{{ paragraphs }}/{{ MENTORING_LIMITS.descriptionMax }}</span>
              </div>
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <span :class="labelClass">Your level</span>
                <div class="mt-1.5 grid gap-1.5">
                  <label
                    v-for="option in MENTORING_LEVELS"
                    :key="option.value"
                    class="flex cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border px-3 py-2.5 transition-colors"
                    :class="form.level === option.value ? 'border-[var(--accent-ink)] bg-[var(--accent-wash)]' : 'border-[color:var(--line)] hover:border-[var(--ink-8)]'"
                  >
                    <input v-model="form.level" type="radio" :value="option.value" class="sr-only" />
                    <span
                      class="grid size-4 shrink-0 place-items-center rounded-full border"
                      :class="form.level === option.value ? 'border-[var(--accent-ink)]' : 'border-[var(--ink-8)]'"
                      aria-hidden="true"
                    >
                      <span v-if="form.level === option.value" class="size-2 rounded-full bg-[var(--accent-ink)]"></span>
                    </span>
                    <span class="min-w-0">
                      <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ option.label }}</span>
                      <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ option.hint }}</span>
                    </span>
                  </label>
                </div>
              </div>

              <div class="space-y-4">
                <div>
                  <label for="mentor-codes" :class="labelClass">Courses you cover</label>
                  <UInput
                    id="mentor-codes"
                    v-model="form.courseCodesText"
                    type="text"
                    placeholder="CSC248, CSC645"
                    variant="none"
                    class="mt-1.5 w-full"
                    :ui="{ base: `${well} tnum uppercase placeholder:normal-case` }"
                  />
                  <p :class="hintClass">Comma separated. Stored in capitals.</p>
                </div>

                <div>
                  <label for="mentor-capacity" :class="labelClass">Students at once</label>
                  <div class="mt-1.5 flex items-center rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Students at once">
                    <button
                      v-for="n in [1, 2, 3]"
                      :key="n"
                      type="button"
                      class="tnum h-[var(--control-h-pill)] flex-1 rounded-full text-[length:var(--text-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
                      :class="form.maxMentees === n ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
                      :aria-pressed="form.maxMentees === n"
                      @click="form.maxMentees = n"
                    >
                      {{ n }}
                    </button>
                  </div>
                  <p :class="hintClass">
                    1–3. This is how many programs you can run at the same time, not how many sessions.
                  </p>
                  <p v-if="capacityError" class="mt-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]" role="alert">
                    {{ capacityError }}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label for="mentor-availability" :class="labelClass">In your words: when you are usually free</label>
              <UInput
                id="mentor-availability"
                v-model="form.availability"
                type="text"
                :maxlength="MENTORING_LIMITS.availabilityMax"
                placeholder="e.g. Weekday evenings after 8 pm, longer blocks on Saturday"
                variant="none"
                class="mt-1.5 w-full"
                :ui="{ base: well }"
              />
            </div>
          </div>
        </section>

        <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="grid-heading">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="grid-heading" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Your weekly slots</h2>
              <p class="mt-1 max-w-[52ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                Wall-clock in Asia/Kuala Lumpur. A mentee can only propose a session that fits inside one of these.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex h-[var(--control-h-compact)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-55"
              :disabled="form.slots.length >= MENTORING_LIMITS.slotCount"
              @click="addSlot"
            >
              <UIcon name="i-lucide-plus" class="size-3.5" />
              Add a slot
            </button>
          </div>

          <p v-if="!form.slots.length" class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            No slots yet. Without slots, students cannot propose a time and will only see which days you are free.
          </p>

          <ul v-else class="mt-4 space-y-2">
            <li
              v-for="entry in sortedSlots"
              :key="entry.index"
              class="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-2.5 py-2"
            >
              <USelect
                :model-value="String(slotAt(entry.index).weekday)"
                :items="WEEKDAYS.map((d) => ({ label: d.long, value: String(d.value) }))"
                variant="none"
                class="w-[8.5rem] shrink-0"
                aria-label="Weekday"
                :ui="{ base: 'h-[var(--control-h-compact)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-2 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] pr-7' }"
                @update:model-value="slotAt(entry.index).weekday = Number($event)"
              />
              <UInput
                v-model="slotAt(entry.index).startTime"
                type="time"
                variant="none"
                class="w-[7.25rem] shrink-0"
                aria-label="Start time"
                :ui="{ base: 'h-[var(--control-h-compact)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-2 tnum text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)]' }"
              />
              <span class="text-[length:var(--text-meta)] text-[var(--ink-10)]">to</span>
              <UInput
                v-model="slotAt(entry.index).endTime"
                type="time"
                variant="none"
                class="w-[7.25rem] shrink-0"
                aria-label="End time"
                :ui="{ base: 'h-[var(--control-h-compact)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-2 tnum text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)]' }"
              />
              <span class="tnum ml-auto text-[length:var(--text-meta)] text-[var(--ink-10)]">
                {{ formatWindow(slotAt(entry.index).startTime, slotAt(entry.index).endTime) }}
              </span>
              <button
                type="button"
                class="grid size-[var(--control-h-icon)] touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--signal-wash)] hover:text-[var(--signal)] active:scale-[0.92]"
                :aria-label="`Remove the ${weekdayLabel(slotAt(entry.index).weekday)} slot`"
                @click="removeSlot(entry.index)"
              >
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </li>
          </ul>

          <ul v-if="slotErrors.length" class="mt-3 space-y-1" role="alert">
            <li v-for="(message, index) in slotErrors" :key="index" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
              {{ message }}
            </li>
          </ul>

          <div v-if="form.slots.length" class="mt-4">
            <AvailabilityGrid :slots="form.slots" dense />
          </div>
        </section>

        <div v-if="formError" class="rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-4 py-3" role="alert">
          <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">{{ formError }}</p>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-5">
          <button
            v-if="profile"
            type="button"
            class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
            @click="cancel"
          >
            Cancel
          </button>
          <span v-else />
          <div class="flex items-center gap-3">
            <span v-if="mode === 'edit' && slotsDirty" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              Slot changes will be saved
            </span>
            <button
              type="submit"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,opacity,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60 disabled:active:scale-100"
              :disabled="saving"
            >
              <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              {{ saving ? 'Saving…' : mode === 'create' ? 'Publish my profile' : 'Save changes' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
</template>








