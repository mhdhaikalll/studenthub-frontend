<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import * as z from 'zod'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHeading from '@/components/auth/AuthHeading.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import { useCooldown, retryAfter } from '@/composables/useCooldown'
import { authApi } from '@/lib/auth-api'
import { ApiError } from '@/lib/http'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const cooldown = useCooldown()

const state = reactive({ email: '', password: '' })
const showPassword = ref(false)
const submitting = ref(false)
const formError = ref('')
const unverified = ref(false)
const resendSent = ref(false)
const resending = ref(false)

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  password: z.string().min(1, 'Enter your password'),
})

const expired = route.query.expired === '1'
const justReset = route.query.reset === '1'

function emailLooksValid() {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(state.email.trim())
}

async function submit() {
  if (submitting.value || cooldown.blocked.value) return
  formError.value = ''
  unverified.value = false
  submitting.value = true

  try {
    const user = await auth.login({ email: state.email.trim().toLowerCase(), password: state.password })
    const requested = typeof route.query.next === 'string' ? route.query.next : ''
    // An admin signing in goes straight to their console. An explicit `next`
    // (an expired page they were reading) still wins, and a deep `next` into
    // the console is honoured for admins only.
    // Landing on the root after signing in means "take me in", never "show me
    // the marketing page again".
    const next = requested.startsWith('/') && requested !== '/'
      ? requested
      : user.role === 'ADMIN'
        ? '/admin'
        : '/home'
    await router.replace(next)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401 && /verify your email/i.test(error.message)) {
        unverified.value = true
        return
      }
      if (error.status === 401) {
        formError.value = 'That email and password do not match. Try again.'
        state.password = ''
        return
      }
      if (error.status === 429) {
        const wait = retryAfter(error) ?? 30
        cooldown.start(wait)
        formError.value = `Too many attempts. Try again in ${wait} seconds.`
        return
      }
      formError.value = error.status === 0 ? error.message : 'Could not sign in. Try again.'
      return
    }
    formError.value = 'Could not sign in. Try again.'
  } finally {
    submitting.value = false
  }
}

async function resend() {
  if (resending.value || cooldown.blocked.value) return
  resending.value = true
  try {
    await authApi.resendVerification(state.email.trim().toLowerCase())
    resendSent.value = true
    cooldown.start(60)
  } catch (error) {
    const wait = retryAfter(error)
    if (wait) cooldown.start(wait)
    resendSent.value = true
  } finally {
    resending.value = false
  }
}
</script>

<template>
  <div class="space-y-8">
    <AuthHeading
      title="Sign in"
      description="Your email, your password, and you are back where you left off."
    />

    <AuthNotice
      v-if="expired && !formError"
      tone="info"
      title="Your session ended"
      body="Sign in again to continue."
    />

    <AuthNotice
      v-else-if="justReset && !formError"
      tone="success"
      title="Password updated"
      body="Every other session was signed out. Sign in with the new password."
    />

    <AuthNotice
      v-if="formError"
      title="Could not sign in"
      :body="formError"
    />

    <div v-if="unverified" class="rounded-[6px] border border-[var(--rule)] bg-[var(--canvas-sunk)] p-5">
      <div class="flex items-start gap-3.5">
        <UIcon name="i-lucide-mail-check" class="mt-px size-4 shrink-0 text-[var(--ink-soft)]" />
        <div class="min-w-0">
          <p class="text-[17px] font-medium">Verify your email to continue</p>
          <p class="mt-2 text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
            We sent a link to
            <span class="font-medium text-[var(--ink)]">{{ state.email.trim() || 'your address' }}</span>. It expires
            24 hours after it was sent.
          </p>
          <p v-if="resendSent" class="mt-3 text-[15px] text-[var(--accent-ink)] font-medium">
            If that address has an unverified account, a new link is on its way.
          </p>
          <button
            type="button"
            class="mt-4 inline-flex h-8 items-center gap-2.5 rounded-[5px] border border-[var(--rule)] bg-[var(--canvas)] px-3.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)] disabled:opacity-60"
            :disabled="resending || cooldown.blocked.value || !emailLooksValid()"
            @click="resend"
          >
            <UIcon v-if="resending" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            {{ cooldown.blocked.value ? `Resend in ${cooldown.label.value}` : 'Resend verification link' }}
          </button>
        </div>
      </div>
    </div>

    <UForm :schema="schema" :state="state" class="space-y-5" @submit="submit">
      <AuthField
        v-model="state.email"
        name="email"
        label="Email"
        type="email"
        inputmode="email"
        autocomplete="username"
        placeholder="you@example.com"
        required
      />

      <AuthField
        v-model="state.password"
        name="password"
        label="Password"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="current-password"
        placeholder="Your password"
        required
      >
        <template #trailing>
          <button
            type="button"
            class="grid size-8 place-items-center rounded-[4px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)]"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            :aria-pressed="showPassword"
            @click="showPassword = !showPassword"
          >
            <UIcon :name="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-4" />
          </button>
        </template>
      </AuthField>

      <div class="-mt-2 flex items-center justify-between text-[15px] font-medium">
        <RouterLink
          to="/forgot-password"
          class="font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
        >
          Forgot your password?
        </RouterLink>
        <span v-if="cooldown.blocked.value" class="tnum text-[var(--ink-faint)]">
          Retry in {{ cooldown.label.value }}
        </span>
      </div>

      <button
        type="submit"
        class="mt-2 flex h-11 w-full items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-[background-color,transform] duration-150 hover:bg-[var(--accent-deep)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
        :disabled="submitting || cooldown.blocked.value"
      >
        <UIcon v-if="submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
        {{ submitting ? 'Signing in…' : 'Sign in' }}
      </button>
    </UForm>


  </div>
</template>
