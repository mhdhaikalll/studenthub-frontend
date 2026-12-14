<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as z from 'zod'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHeading from '@/components/auth/AuthHeading.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import { retryAfter, useCooldown } from '@/composables/useCooldown'
import { useLegal } from '@/composables/useLegal'
import { authApi } from '@/lib/auth-api'
import { ApiError } from '@/lib/http'

const router = useRouter()
const cooldown = useCooldown()
const { openLegal } = useLegal()

const state = reactive({
  fullName: '',
  email: '',
  studentId: '',
  program: '',
  yearOfStudy: 1,
  password: '',
})

const showPassword = ref(false)
const submitting = ref(false)
const formError = ref('')
const conflict = ref(false)
const done = ref(false)
const resending = ref(false)
const resent = ref(false)

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  studentId: z.string().trim().min(1, 'Enter your student ID').max(30),
  program: z.string().trim().min(1, 'Enter your programme').max(120),
  yearOfStudy: z.coerce.number().int().min(1, 'Between 1 and 10').max(10, 'Between 1 and 10'),
  password: z.string().min(8, 'At least 8 characters').max(72, 'At most 72 characters'),
})

const passwordLength = computed(() => state.password.length)

const strength = computed(() => {
  const value = state.password
  if (!value) return { label: '', width: '0%' }
  if (value.length < 8) return { label: `${8 - value.length} more characters needed`, width: `${(value.length / 8) * 45}%` }
  const varied = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(value)).length
  if (varied >= 3 && value.length >= 12) return { label: 'Strong', width: '100%' }
  if (varied >= 2) return { label: 'Reasonable', width: '72%' }
  return { label: 'Meets the minimum', width: '55%' }
})

async function submit() {
  if (submitting.value || cooldown.blocked.value) return
  formError.value = ''
  conflict.value = false
  submitting.value = true

  try {
    await authApi.register({
      email: state.email.trim().toLowerCase(),
      password: state.password,
      fullName: state.fullName.trim(),
      studentId: state.studentId.trim(),
      program: state.program.trim(),
      yearOfStudy: Number(state.yearOfStudy),
    })
    done.value = true
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        conflict.value = true
        formError.value = error.message
        return
      }
      if (error.status === 429) {
        const wait = retryAfter(error) ?? 30
        cooldown.start(wait)
        formError.value = `Too many attempts. Try again in ${wait} seconds.`
        return
      }
      formError.value = error.status === 0 ? error.message : 'Could not create the account. Check the fields and try again.'
      return
    }
    formError.value = 'Could not create the account. Try again.'
  } finally {
    submitting.value = false
  }
}

async function resend() {
  if (resending.value || cooldown.blocked.value) return
  resending.value = true
  try {
    await authApi.resendVerification(state.email.trim().toLowerCase())
  } finally {
    resent.value = true
    cooldown.start(60)
    resending.value = false
  }
}
</script>

<template>
  <div v-if="!done" class="space-y-8">
    <AuthHeading
      title="Create your account"
      description="Your email is checked before the account opens, so the space stays members-only."
    />

    <AuthNotice v-if="formError" title="Could not create the account" :body="formError" />

    <UForm :schema="schema" :state="state" class="space-y-5" @submit="submit">
      <AuthField
        v-model="state.fullName"
        name="fullName"
        label="Full name"
        autocomplete="name"
        placeholder="Alex Tan"
        required
      />

      <div class="grid gap-5 sm:grid-cols-2">
        <AuthField
          v-model="state.studentId"
          name="studentId"
          label="Student ID"
          placeholder="2023123456"
          :invalid="conflict"
          required
        />
        <AuthField
          v-model="state.email"
          name="email"
          label="Email"
          type="email"
          inputmode="email"
          autocomplete="username"
          placeholder="you@example.com"
          :invalid="conflict"
          required
        />
      </div>

      <AuthField
        v-model="state.program"
        name="program"
        label="Programme"
        placeholder="Computer Science"
        required
      />

      <UFormField
        name="yearOfStudy"
        label="Year of study"
        required
        size="md"
        :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]' }"
      >
        <USelect
          v-model="state.yearOfStudy"
          :items="[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ label: `Year ${n}`, value: n }))"
          variant="none"
          size="md"
          class="w-full"
          :ui="{
            base: 'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4 text-[18px] ring-1 ring-inset ring-[var(--rule)] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
          }"
        />
      </UFormField>

      <div>
        <AuthField
          v-model="state.password"
          name="password"
          label="Password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          placeholder="At least 8 characters"
          required
        >
          <template #trailing>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-[4px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)]"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
              @click="showPassword = !showPassword"
            >
              <UIcon :name="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-4" />
            </button>
          </template>
        </AuthField>

        <div class="mt-3 flex items-center gap-3.5">
          <div class="h-[3px] flex-1 overflow-hidden rounded-full bg-[var(--rule)]">
            <div
              class="h-full rounded-full transition-[width,background-color] duration-300"
              :class="strength.width === '100%' ? 'bg-[var(--accent)]' : 'bg-[var(--ink-faint)]'"
              :style="{ width: strength.width }"
            ></div>
          </div>
          <span class="tnum shrink-0 text-[15px] text-[var(--ink-faint)] font-medium">
            {{ passwordLength }}/72
          </span>
        </div>
        <p class="mt-2.5 text-[15px] text-[var(--ink-faint)] font-medium">
          8 to 72 characters. No symbol requirement — we only check the length.
        </p>
      </div>

      <button
        type="submit"
        class="!mt-6 flex h-11 w-full items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-[background-color,transform] duration-150 hover:bg-[var(--accent-deep)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
        :disabled="submitting || cooldown.blocked.value"
      >
        <UIcon v-if="submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
        {{ submitting ? 'Creating account…' : 'Create account' }}
      </button>

      <!-- Notice at the point of agreement: what makes the terms binding on sign-up. -->
      <p class="text-center text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
        By creating an account you confirm you are 18 or over and agree to the
        <a href="#terms" class="text-[var(--ink-soft)] underline underline-offset-[3px] hover:text-[var(--ink)]" @click.prevent="openLegal('terms')">Terms of use</a>
        and
        <a href="#privacy" class="text-[var(--ink-soft)] underline underline-offset-[3px] hover:text-[var(--ink)]" @click.prevent="openLegal('privacy')">Privacy notice</a>.
      </p>
    </UForm>


  </div>

  <div v-else class="reveal space-y-7">
    <AuthHeading
      title="Check your email"
      description="Your account exists but stays closed until the address is confirmed."
    />

    <div class="rounded-[6px] border border-[var(--rule)] bg-[var(--canvas-sunk)] p-5">
      <div class="flex items-start gap-4">
        <span class="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--accent-wash)]">
          <UIcon name="i-lucide-mail" class="size-4 text-[var(--accent-ink)]" />
        </span>
        <div class="min-w-0 text-[17px] leading-[1.6] font-medium">
          <p>
            We sent a verification link to
            <span class="font-medium break-all">{{ state.email.trim().toLowerCase() }}</span>.
          </p>
          <p class="mt-2.5 text-[var(--ink-soft)]">
            The link is single-use and valid for 24 hours. Signing in before verifying will fail.
          </p>
        </div>
      </div>
    </div>

    <div class="flex flex-col gap-3.5 sm:flex-row">
      <button
        type="button"
        class="flex h-11 flex-1 items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-55"
        @click="router.push('/login')"
      >
        Go to sign in
      </button>
      <button
        type="button"
        class="flex h-11 flex-1 items-center justify-center gap-3 rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] text-[18px] font-medium transition-colors hover:border-[var(--ink-faint)] disabled:opacity-55"
        :disabled="resending || cooldown.blocked.value"
        @click="resend"
      >
        <UIcon v-if="resending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
        {{ cooldown.blocked.value ? `Resend in ${cooldown.label.value}` : 'Resend link' }}
      </button>
    </div>

    <p v-if="resent" class="text-[15px] text-[var(--accent-ink)] font-medium">
      If that address still needs verification, a fresh link has been sent.
    </p>

    <p class="border-t border-[var(--rule)] pt-6 text-[15px] leading-relaxed text-[var(--ink-faint)] font-medium">
      Wrong address? Reload this page and register again with the correct one. Duplicate emails and student IDs
      both return the same message, so the existing account is never disclosed.
    </p>
  </div>
</template>
