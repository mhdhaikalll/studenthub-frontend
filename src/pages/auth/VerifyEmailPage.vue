<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHeading from '@/components/auth/AuthHeading.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import { authApi } from '@/lib/auth-api'
import { ApiError } from '@/lib/http'

const route = useRoute()
const state = reactive({ token: '' })
const status = ref<'idle' | 'checking' | 'done' | 'invalid'>('idle')
const manual = ref(false)
const submitting = ref(false)

async function verify(token: string) {
  if (!token.trim() || submitting.value) return
  submitting.value = true
  status.value = 'checking'
  try {
    await authApi.verifyEmail(token.trim())
    status.value = 'done'
  } catch (error) {
    status.value = error instanceof ApiError && error.status === 400 ? 'invalid' : 'invalid'
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  const token = typeof route.query.token === 'string' ? route.query.token : ''
  if (token) {
    state.token = token
    void verify(token)
  } else {
    manual.value = true
  }
})
</script>

<template>
  <div class="space-y-8">
    <template v-if="status === 'done'">
      <AuthHeading title="Email verified" description="Your account is open. Sign in to start using it." />
      <AuthNotice tone="success" title="Verification complete" body="This link cannot be used again — that is expected." />
      <RouterLink
        to="/login"
        class="flex h-11 w-full items-center justify-center rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
      >
        Sign in
      </RouterLink>
    </template>

    <template v-else-if="status === 'checking'">
      <AuthHeading title="Checking your link" description="One moment while the token is confirmed." />
      <div class="flex items-center gap-4 rounded-[6px] border border-[var(--rule)] bg-[var(--canvas-sunk)] px-5 py-6">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin text-[var(--ink-soft)]" />
        <span class="text-[17px] text-[var(--ink-soft)] font-medium">Verifying…</span>
      </div>
    </template>

    <template v-else-if="status === 'invalid'">
      <AuthHeading title="This link is no longer valid" description="Verification links are single-use and expire 24 hours after they are sent." />
      <AuthNotice
        title="Link expired or already used"
        body="Sign in to request a fresh link, or paste the token from a newer email below."
      />
      <div class="flex flex-col gap-3.5 sm:flex-row">
        <RouterLink
          to="/login"
          class="flex h-11 flex-1 items-center justify-center rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
        >
          Sign in and resend
        </RouterLink>
        <button
          type="button"
          class="flex h-11 flex-1 items-center justify-center rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] text-[18px] font-medium transition-colors hover:border-[var(--ink-faint)]"
          @click="manual = !manual"
        >
          Paste a token instead
        </button>
      </div>
    </template>

    <template v-else>
      <AuthHeading
        title="Paste your verification token"
        description="The link in your email did not include a token. Copy the code from the message and paste it here."
      />
    </template>

    <UForm v-if="manual && status !== 'done'" :state="state" class="space-y-5" @submit="verify(state.token)">
      <AuthField
        v-model="state.token"
        name="token"
        label="Verification token"
        placeholder="9f2c1c0d8a1b4e5f9a7c3d2e1f0a9b8c"
        hint="from the email"
      />
      <button
        type="submit"
        class="flex h-11 w-full items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-55"
        :disabled="submitting || !state.token.trim()"
      >
        <UIcon v-if="submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
        Verify email
      </button>
    </UForm>

    <p v-if="!manual && status === 'idle'" class="text-[17px] text-[var(--ink-soft)] font-medium">
      Back to
      <RouterLink to="/login" class="font-medium text-[var(--ink)] underline decoration-[var(--rule)] underline-offset-[3px]">
        sign in
      </RouterLink>
    </p>
  </div>
</template>
