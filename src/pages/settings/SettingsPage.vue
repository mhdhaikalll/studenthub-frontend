<script setup lang="ts">
import { computed } from 'vue'
import { campusTime } from '@/composables/useCampusClock'
import { useCompanionStore } from '@/stores/companion'
import { usePushStore, type PushState } from '@/stores/push'

/**
 * `/settings` — what StudentHub does on this device, plus the one account-wide
 * setting (the daily digest, 15-companion.md), which says so in its own words. Laid out like
 * `/notifications`: the same sticky header band, the same 48rem column, and
 * rows inside one panel with the same padding and type steps.
 */
const push = usePushStore()
const clock = campusTime()

const SWITCH_ID = 'settings-push-switch'
const DIGEST_SWITCH_ID = 'settings-digest-switch'

const companion = useCompanionStore()
const digestOn = computed(() => companion.optedIn === true)

async function toggleDigest(next: boolean) {
  if (next) await companion.enable()
  else await companion.disable()
}

/** One sentence per state: what is true now, and what to do if it is not what you want. */
const STATUS: Record<PushState, { text: string; tone: 'quiet' | 'warn' }> = {
  on: {
    text: 'On. This device shows StudentHub notifications even when the app is closed.',
    tone: 'quiet',
  },
  off: {
    text: 'Off. Everything still arrives in the bell and on the Notifications page.',
    tone: 'quiet',
  },
  blocked: {
    text: 'Blocked in this browser’s site settings. Allow notifications for this site there, then come back to this page.',
    tone: 'warn',
  },
  install: {
    text: 'On iPhone and iPad, add StudentHub to your Home Screen first (Share, then Add to Home Screen) and open it from there.',
    tone: 'warn',
  },
  unsupported: {
    text: 'This browser cannot show push notifications. The bell and the Notifications page still work.',
    tone: 'warn',
  },
  insecure: {
    text: 'Push notifications need a secure (https) connection to StudentHub.',
    tone: 'warn',
  },
  unconfigured: {
    text: 'Push notifications are not set up on this server yet.',
    tone: 'warn',
  },
}

const status = computed(() => STATUS[push.state])
const on = computed(() => push.state === 'on')
const canToggle = computed(() => push.state === 'on' || push.state === 'off')

/** The header's one-line summary, like the unread count on /notifications. */
const summary = computed(() => {
  if (push.checking) return 'Checking this device…'
  if (on.value) return 'Push on for this device'
  if (canToggle.value) return 'Push off for this device'
  return 'Push unavailable on this device'
})

const statusIcon = computed(() => {
  if (status.value.tone === 'warn') return 'i-lucide-circle-alert'
  return on.value ? 'i-lucide-bell-ring' : 'i-lucide-bell-off'
})

async function toggle(next: boolean) {
  if (next) await push.enable()
  else await push.disable()
}
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-4 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-5 lg:-mt-11 lg:px-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1
            class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]"
          >
            Settings
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]" aria-live="polite">
            {{ summary }}
          </p>
        </div>

        <span
          class="hidden items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] xl:flex"
        >
          <UIcon name="i-lucide-clock" class="size-3.5" />
          <span class="tnum">Campus time {{ clock }}</span>
        </span>
      </div>
    </header>

    <div class="mx-auto w-full max-w-[48rem] pt-5">
      <section aria-labelledby="settings-notifications">
        <div class="flex h-[var(--control-h-pill)] items-center">
          <h2
            id="settings-notifications"
            class="text-[length:var(--text-meta)] font-semibold leading-[var(--leading-meta)] text-[var(--ink-11)]"
          >
            Notifications
          </h2>
        </div>

        <p
          v-if="push.error"
          role="alert"
          class="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-[3px] size-4 shrink-0" />
          {{ push.error }}
        </p>

        <ul
          class="tcard mt-4 divide-y divide-[color:var(--line)] overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-panel)]"
        >
          <!-- The control: same column rhythm as a notification row. -->
          <li class="flex items-start gap-3 px-3 py-3.5 sm:px-4">
            <span class="flex w-4 shrink-0 justify-center pt-[3px]">
              <UIcon name="i-lucide-bell" class="size-4 text-[var(--ink-10)]" aria-hidden="true" />
            </span>

            <div class="min-w-0 flex-1">
              <label
                :for="SWITCH_ID"
                class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
                :class="canToggle ? 'cursor-pointer' : ''"
              >
                Push notifications on this device
              </label>
              <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                Replies, mentoring updates, group invitations and planner reminders, delivered by your phone or
                computer like any other app. Signing out pauses them on this device; they come back when you sign
                in again.
              </p>
            </div>

            <USwitch
              :id="SWITCH_ID"
              class="mt-[3px] shrink-0"
              :model-value="on"
              :disabled="!canToggle || push.busy || push.checking"
              :loading="push.busy || push.checking"
              @update:model-value="toggle"
            />
          </li>

          <!-- What is true now, and the one follow-up action when it is on. -->
          <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-3 py-3 sm:px-4">
            <p
              class="flex min-w-0 flex-1 items-start gap-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
              :class="status.tone === 'warn' ? 'text-[var(--ink-12)]' : 'text-[var(--ink-11)]'"
              role="status"
            >
              <span class="flex w-4 shrink-0 justify-center pt-[2px]">
                <UIcon
                  :name="statusIcon"
                  class="size-3.5"
                  :class="status.tone === 'warn' ? 'text-[var(--signal)]' : 'text-[var(--ink-10)]'"
                  aria-hidden="true"
                />
              </span>
              <span>{{ status.text }}</span>
            </p>

            <button
              v-if="on"
              type="button"
              class="tone inline-flex h-[var(--control-h)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] sm:gap-2 sm:px-3.5"
              @click="push.sendSample()"
            >
              <UIcon name="i-lucide-send" class="size-4 shrink-0 text-[var(--ink-10)]" />
              Send a test
            </button>
          </li>
        </ul>
      </section>

      <!-- Account-wide, unlike the device rows above: the service keeps it per student. -->
      <section aria-labelledby="settings-digest" class="mt-8">
        <div class="flex h-[var(--control-h-pill)] items-center">
          <h2
            id="settings-digest"
            class="text-[length:var(--text-meta)] font-semibold leading-[var(--leading-meta)] text-[var(--ink-11)]"
          >
            Daily digest
          </h2>
        </div>

        <p
          v-if="companion.error"
          role="alert"
          class="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-[3px] size-4 shrink-0" />
          {{ companion.error }}
        </p>

        <ul
          class="tcard mt-4 overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-panel)]"
        >
          <li class="flex items-start gap-3 px-3 py-3.5 sm:px-4">
            <span class="flex w-4 shrink-0 justify-center pt-[3px]">
              <UIcon name="i-lucide-newspaper" class="size-4 text-[var(--ink-10)]" aria-hidden="true" />
            </span>

            <div class="min-w-0 flex-1">
              <label
                :for="DIGEST_SWITCH_ID"
                class="block cursor-pointer text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
              >
                Daily study digest
              </label>
              <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                Once a day, a short summary of overdue and upcoming tasks, unread notifications, active mentoring
                and new resources in your interests. Shown at the top of Home. Applies to your account on every
                device.
              </p>
            </div>

            <USwitch
              :id="DIGEST_SWITCH_ID"
              class="mt-[3px] shrink-0"
              :model-value="digestOn"
              :disabled="companion.busy || companion.checking"
              :loading="companion.busy || companion.checking"
              @update:model-value="toggleDigest"
            />
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
