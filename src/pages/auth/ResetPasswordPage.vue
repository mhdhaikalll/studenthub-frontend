<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import * as z from 'zod'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHeading from '@/components/auth/AuthHeading.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import { retryAfter, useCooldown } from '@/composables/useCooldown'
import { authApi } from '@/lib/auth-api'
import { ApiError } from '@/lib/http'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const cooldown = useCooldown()

const token = typeof route.query.token === 'string' ? route.query.token : ''
const state = reactive({ password: '', confirm: '' })
const submitting = ref(false)
const error = ref('')
const tokenInvalid = ref(false)
const showPassword = ref(false)

const schema = computed(() =>
  z
    .object({
      password: z.string().min(8, 'At least 8 characters').max(72, 'At most 72 characters'),
      confirm: z.string(),
    })
    .refine((data) => data.password === data.confirm, {
      message: 'Both passwords must match',
      path: ['confirm'],
    }),
)

const length = computed(() => state.password.length)
const matches = computed(() => Boolean(state.confirm) && state.password === state.confirm)

async function submit() {
  if (submitting.value || cooldown.blocked.value || !token) return
  error.value = ''
  submitting.value = true
  try {
    await authApi.resetPassword(token, state.password)
    auth.logout()
    await router.replace({ path: '/login', query: { reset: '1' } })
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) {
      tokenInvalid.value = true
      return
    }
    if (e instanceof ApiError && e.status === 429) {
      const wait = retryAfter(e) ?? 30
      cooldown.start(wait)
      error.value = `Too many attempts. Try again in ${wait} seconds.`
      return
    }
    error.value = e instanceof ApiError && e.status === 0 ? e.message : 'Could not reset the password. Try again.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-8">
    <template v-if="!token || tokenInvalid">
      <AuthHeading
        title="This reset link is not valid"
        description="Reset links expire 15 minutes after they are sent, and each one works only once."
      />
      <AuthNotice
        title="Ask for a fresh link"
        body="Requesting a new link cancels nothing — it simply issues one that works."
      />
      <RouterLink
        to="/forgot-password"
        class="flex h-11 w-full items-center justify-center rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
      >
        Request a new link
      </RouterLink>
    </template>

    <template v-else>
      <AuthHeading
        title="Choose a new password"
        description="Setting it signs you out everywhere else. That is deliberate — the old password is dead."
      />

      <AuthNotice v-if="error" title="Could not reset the password" :body="error" />

      <UForm :schema="schema" :state="state" class="space-y-5" @submit="submit">
        <AuthField
          v-model="state.password"
          name="password"
          label="New password"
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

        <AuthField
          v-model="state.confirm"
          name="confirm"
          label="Confirm new password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          placeholder="Type it again"
          required
        />

        <div class="flex items-center justify-between text-[15px] text-[var(--ink-faint)] font-medium">
          <span class="tnum">{{ length }}/72 characters</span>
          <span v-if="state.confirm" :class="matches ? 'text-[var(--accent-ink)]' : 'text-[var(--signal)]'">
            {{ matches ? 'Passwords match' : 'Not matching yet' }}
          </span>
        </div>

        <button
          type="submit"
          class="!mt-6 flex h-11 w-full items-center justify-center gap-3 rounded-[6px] bg-[var(--accent)] text-[18px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-55"
          :disabled="submitting || cooldown.blocked.value || !matches"
        >
          <UIcon v-if="submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ submitting ? 'Saving…' : 'Set new password' }}
        </button>
      </UForm>


    </template>
  </div>
</template>
