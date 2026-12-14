<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import {
  CONTENT_REPORT_REASONS,
  REPORT_LIMITS,
  reportsApi,
  type ReportReason,
  type ReportTargetType,
} from '@/lib/reports-api'
import { ApiError } from '@/lib/http'

/**
 * 12-reports.md §1 — the one report flow for every module. The owner is derived
 * server-side and `targetUserId` is never sent; a 409 means the caller already
 * has an open report on this target, and that is stated, never retried.
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    targetType: ReportTargetType
    targetId: string
    contextId?: string
    targetLabel?: string
  }>(),
  { targetLabel: '' },
)

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const toast = useToast()

const NOUN: Record<ReportTargetType, string> = {
  RESOURCE: 'resource',
  DISCUSSION: 'discussion',
  WORKSPACE: 'group',
  MENTORING: 'mentoring space',
}

/**
 * Who the report is about, in the target's own words. The server derives the
 * owner from the target row, so the copy may name the kind of person but never
 * the person.
 */
const RECIPIENT_NOTE: Record<ReportTargetType, string> = {
  RESOURCE: 'Reports go to the campus admins, not to the uploader. You are not identified to them.',
  DISCUSSION: 'Reports go to the campus admins, not to the author. You are not identified to them.',
  WORKSPACE: 'Reports go to the campus admins, not to the group’s owner. You are not identified to them.',
  MENTORING: 'Reports go to the campus admins, not to the other student. You are not identified to them.',
}

const heading = computed(() => `Report this ${NOUN[props.targetType]}`)

const reason = ref<ReportReason | null>(null)
const details = ref('')
const sending = ref(false)
const failure = ref<'' | 'duplicate' | 'gone' | 'owner' | 'other'>('')
const failureText = ref('')

const length = computed(() => details.value.trim().length)
const canSend = computed(
  () => reason.value !== null && length.value >= REPORT_LIMITS.detailsMin && length.value <= REPORT_LIMITS.detailsMax,
)

function reset() {
  reason.value = null
  details.value = ''
  sending.value = false
  failure.value = ''
  failureText.value = ''
}

watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
)

/** Escape closes from anywhere; the dialog is a modal, not a route. */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open) close()
}

watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  },
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function close() {
  emit('update:open', false)
}

async function submit() {
  if (!canSend.value || sending.value || !reason.value) return
  sending.value = true
  failure.value = ''
  try {
    await reportsApi.create({
      targetType: props.targetType,
      targetId: props.targetId,
      ...(props.contextId ? { contextId: props.contextId } : {}),
      reason: reason.value,
      details: details.value.trim(),
    })
    toast.add({
      title: 'Report submitted',
      description: 'An admin will review it.',
      color: 'primary',
      icon: 'i-lucide-shield-check',
    })
    close()
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        failure.value = 'duplicate'
        failureText.value = 'You already reported this. An admin is looking at it.'
      } else if (error.status === 404) {
        failure.value = 'gone'
        failureText.value = 'This item can no longer be reported.'
      } else if (error.status === 400 && /own/i.test(error.message)) {
        failure.value = 'owner'
        failureText.value = error.message
      } else {
        failure.value = 'other'
        failureText.value =
          error.status === 429 ? 'Too many reports. Wait a moment and try again.' : error.message
      }
    } else {
      failure.value = 'other'
      failureText.value = 'The report was not sent. Try again.'
    }
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[var(--rail)]/50 px-5 py-9 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="report-title"
    @click.self="close"
    @keydown.esc="close"
  >
    <div class="min-w-0 w-full max-w-[30rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-6 tone surface-overlay shadow-[var(--shadow-modal)]">
      <div class="flex items-start justify-between gap-5">
        <div class="min-w-0">
          <h2 id="report-title" class="text-[1.15rem] font-semibold tracking-[-0.015em]">{{ heading }}</h2>
          <p v-if="targetLabel" class="mt-2 truncate text-[15px] text-[var(--ink-faint)] font-medium">{{ targetLabel }}</p>
        </div>
        <button
          type="button"
          class="grid size-7 shrink-0 place-items-center rounded-[5px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)]"
          aria-label="Close"
          @click="close"
        >
          <UIcon name="i-lucide-x" class="size-4" />
        </button>
      </div>

      <p class="mt-3.5 text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">
        {{ RECIPIENT_NOTE[targetType] }}
      </p>

      <!-- Terminal states: the reason and details disappear; there is nothing left to send. -->
      <div
        v-if="failure === 'duplicate' || failure === 'gone'"
        class="mt-5 rounded-[6px] border border-[var(--rule)] bg-[var(--canvas-sunk)] px-4.5 py-4"
      >
        <p class="text-[15px] font-medium">
          {{ failure === 'duplicate' ? 'Already reported' : 'No longer reportable' }}
        </p>
        <p class="mt-2 text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">{{ failureText }}</p>
      </div>

      <form v-else class="mt-5 space-y-4.5" novalidate @submit.prevent="submit">
        <fieldset>
          <legend class="mb-3 text-[15px] font-medium">What is wrong with it?</legend>
          <div class="grid gap-2.5 sm:grid-cols-2">
            <label
              v-for="option in CONTENT_REPORT_REASONS"
              :key="option.value"
              class="flex cursor-pointer items-center gap-3 rounded-[6px] border px-3.5 py-3 text-[15px] transition-colors font-medium"
              :class="
                reason === option.value
                  ? 'border-[var(--accent-ink)] bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                  : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--ink-faint)] hover:text-[var(--ink)]'
              "
            >
              <input v-model="reason" type="radio" :value="option.value" class="sr-only" />
              <span
                class="grid size-3.5 shrink-0 place-items-center rounded-full border"
                :class="reason === option.value ? 'border-[var(--accent-ink)]' : 'border-[var(--ink-faint)]'"
                aria-hidden="true"
              >
                <span v-if="reason === option.value" class="size-1.5 rounded-full bg-[var(--accent-ink)]"></span>
              </span>
              {{ option.label }}
            </label>
          </div>
        </fieldset>

        <div>
          <label for="report-details" class="mb-2.5 block text-[15px] font-medium">What should the admin know?</label>
          <textarea
            id="report-details"
            v-model="details"
            rows="4"
            :maxlength="REPORT_LIMITS.detailsMax"
            placeholder="Point at the specific part. A sentence or two is enough."
            class="w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4 py-3.5 text-[17px] leading-[1.6] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] outline-none transition-[box-shadow] placeholder:text-[var(--ink-faint)] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)] font-medium"
          ></textarea>
          <div class="mt-2 flex items-center justify-between gap-4 text-[15px] font-medium">
            <span :class="failure === 'owner' || failure === 'other' ? 'text-[var(--signal)]' : 'text-[var(--ink-faint)]'">
              {{ failure === 'owner' || failure === 'other' ? failureText : `${REPORT_LIMITS.detailsMin} characters minimum.` }}
            </span>
            <span class="tnum text-[var(--ink-faint)]">{{ length }}/{{ REPORT_LIMITS.detailsMax }}</span>
          </div>
        </div>

        <div class="flex items-center justify-end gap-3 border-t border-[var(--rule)] pt-4.5">
          <button
            type="button"
            class="inline-flex h-9 items-center rounded-[6px] px-4 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)]"
            @click="close"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="inline-flex h-9 items-center gap-2.5 rounded-[6px] bg-[var(--signal)] px-4.5 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!canSend || sending"
          >
            <UIcon v-if="sending" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            {{ sending ? 'Sending…' : 'Send report' }}
          </button>
        </div>
      </form>

      <div v-if="failure === 'duplicate' || failure === 'gone'" class="mt-5 flex justify-end">
        <button
          type="button"
          class="inline-flex h-9 items-center rounded-[6px] border border-[var(--rule)] px-4.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
          @click="close"
        >
          Close
        </button>
      </div>
    </div>
  </div>
</template>
