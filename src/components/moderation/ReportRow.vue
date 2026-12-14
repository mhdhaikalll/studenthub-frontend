<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import { campusInstant } from '@/composables/useCampusClock'
import type { FiledReport } from '@/lib/reports-api'
import {
  isResolved,
  REPORT_REASON_LABEL,
  REPORT_STATUS_COPY,
  REPORT_TARGET_COPY,
} from '@/lib/reports-copy'
import { statusToneClass } from '@/lib/mentoring-status'

/**
 * One filed report, as a ruled row. The status is the leading column — the
 * reader's first question is "has anything happened?" — and the reason, the
 * target and the age sit on one meta line beneath it. The details are clamped
 * until the row is opened, so a long account never turns the log into a wall.
 *
 * A resolved row is read-only and says so: there is no withdraw action because
 * no endpoint exists for one.
 */
const props = defineProps<{
  report: FiledReport
  open: boolean
  linkTarget: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()
const status = computed(() => REPORT_STATUS_COPY[props.report.status])
const target = computed(() => REPORT_TARGET_COPY[props.report.targetType])
const resolved = computed(() => isResolved(props.report.status))
const targetPath = computed(() => target.value.path(props.report.targetId))
const filedAt = computed(() => campusInstant(props.report.createdAt))
const hasOutcome = computed(() => Boolean(props.report.adminNote || props.report.actionTaken))
</script>

<template>
  <li>
    <button
      type="button"
      class="group flex w-full items-start gap-3.5 px-4 py-3.5 text-left transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)]"
      :aria-expanded="open"
      :aria-controls="`report-${report.id}`"
      @click="emit('toggle')"
    >
      <!-- Status leads, because whether it has been handled is the whole question. -->
      <span
        class="tone mt-px inline-flex h-[var(--badge-h)] shrink-0 items-center gap-1 rounded-full px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
        :class="statusToneClass(status.tone)"
      >
        <UIcon :name="status.icon" class="size-3 shrink-0" aria-hidden="true" />
        <span class="hidden sm:inline">{{ status.label }}</span>
      </span>

      <span class="min-w-0 flex-1">
        <span class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
            {{ REPORT_REASON_LABEL[report.reason] }}
          </span>
          <span class="inline-flex items-center gap-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            <UIcon :name="target.icon" class="size-3 shrink-0" aria-hidden="true" />
            {{ target.label }}
          </span>
          <!-- Phones lose the chip's word, so the status is stated once here. -->
          <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] sm:hidden">
            {{ status.label }}
          </span>
        </span>

        <span
          class="mt-1 block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
          :class="open ? 'whitespace-pre-line' : 'line-clamp-1'"
        >
          {{ report.details }}
        </span>
      </span>

      <span class="flex shrink-0 flex-col items-end gap-1">
        <RelativeTime
          :value="report.createdAt"
          mode="relative"
          class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        />
        <UIcon
          name="i-lucide-chevron-down"
          class="size-3.5 text-[var(--ink-9)] transition-transform duration-[var(--dur-hover)]"
          :class="open ? 'rotate-180' : ''"
          aria-hidden="true"
        />
        <span class="sr-only">{{ open ? 'Hide details' : 'Show details' }}</span>
      </span>
    </button>

    <div
      v-if="open"
      :id="`report-${report.id}`"
      class="border-t border-[color:var(--line)] bg-[var(--ink-1)] px-4 py-4"
    >
      <dl class="grid gap-x-8 gap-y-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] sm:grid-cols-2">
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-[var(--ink-10)]">Filed</dt>
          <dd class="tnum text-right text-[var(--ink-11)]">{{ filedAt }}</dd>
        </div>
        <div v-if="report.reviewedAt" class="flex items-baseline justify-between gap-4">
          <dt class="text-[var(--ink-10)]">Reviewed</dt>
          <dd class="tnum text-right text-[var(--ink-11)]">{{ campusInstant(report.reviewedAt) }}</dd>
        </div>
      </dl>

      <p class="mt-3 max-w-[68ch] whitespace-pre-line text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">
        {{ report.details }}
      </p>

      <div v-if="hasOutcome" class="mt-3.5 space-y-2">
        <p
          v-if="report.adminNote"
          class="rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
        >
          <span class="text-[var(--ink-10)]">From the admins: </span>{{ report.adminNote }}
        </p>
        <p
          v-if="report.actionTaken"
          class="flex items-start gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
        >
          <UIcon name="i-lucide-shield-check" class="mt-[3px] size-3 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
          {{ report.actionTaken }}
        </p>
      </div>

      <div class="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-3">
        <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ resolved ? 'A report that has been read cannot be withdrawn.' : status.meaning }}
        </p>
        <RouterLink
          v-if="resolved && linkTarget"
          :to="targetPath"
          class="inline-flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
        >
          Open the {{ target.label.toLowerCase() }}
          <UIcon name="i-lucide-arrow-up-right" class="size-3" aria-hidden="true" />
        </RouterLink>
      </div>
    </div>
  </li>
</template>
