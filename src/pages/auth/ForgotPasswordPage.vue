<script setup lang="ts">
import { reactive, ref } from 'vue'
import * as z from 'zod'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHeading from '@/components/auth/AuthHeading.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import { retryAfter, useCooldown } from '@/composables/useCooldown'
import { authApi } from '@/lib/auth-api'
import { ApiError } from '@/lib/http'

const state = reactive({ email: '' })
const submitting = ref(false)
const sent = ref(false)
const error = ref('')
const cooldown = useCooldown()

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
})

async function submit() {
  if (submitting.value || cooldown.blocked.value) return
  error.value = ''
  submitting.value = true
  try {
    await authApi.forgotPassword(state.email.trim().toLowerCase())
    sent.value = true
    cooldown.start(60)
  } catch (e) {
    const wait = retryAfter(e)
    if (wait) {
      cooldown.start(wait)
      error.value = `Too many requests. Try again in ${wait} seconds.`
    } else if (e instanceof ApiError && e.status === 0) {
      error.value = e.message
    } else {
      sent.value = true
      cooldown.start(60)
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-8">
    <AuthHeading
      title="Reset your password"
      description="We will email a reset link. It stays valid for 15 minutes."
    />

    <AuthNotice v-if="error" title="Could not send the link" :body="error" />

    <div v-if="sent" class="space-y-6">
      <AuthNotice
        tone="success"
        title="If that address has an account, a link is on its way"
        body="We do not confirm whether an account exists. Check the inbox for your student address."
      />
      <p class="text-[15px] leading-relaxed text-[var(--ink-faint)] font-medium">
        Nothing arrived after a few minutes? Check spam, then wait
        <span class="tnum">{{ cooldown.label.value || '60s' }}</span> before trying the form again.
      </p>
      <button
        type="button"
        class="flex h-11 w-full items-center justify-center rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] text-[18px] font-medium transition-colors hover:border-[var(--ink-faint)] disabled:opacity-55"
        :disabled="cooldown.blocked.value"
        @click="sent = false"
      >
        {{ cooldown.blocked.value ? `Try again in ${cooldown.label.value}` : 'Use a different address' }}
      </button>
    </div>

    <UForm v-else :schema="schema" :state="state" class="space-y-5" @submit="submit">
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
      <button
        type="submit"
        class="flex h-11 w-full items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-55"
        :disabled="submitting || cooldown.blocked.value"
      >
        <UIcon v-if="submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
        {{ submitting ? 'Sending…' : 'Send reset link' }}
      </button>
    </UForm>


  </div>
</template>
