<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import * as z from 'zod'
import AuthField from '@/components/auth/AuthField.vue'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import TagInput from '@/components/common/TagInput.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { MAX_INTERESTS } from '@/composables/useTags'
import { ApiError } from '@/lib/http'
import { buildProfilePatch, hasPatch, type ProfileFormState } from '@/lib/profile-diff'
import type { UpdateProfilePayload } from '@/lib/types'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

const router = useRouter()
const me = useMeStore()
const personalization = usePersonalizationStore()
const toast = useToast()

const BIO_MAX = 1000
const AVATAR_MAX = 2048

const form = reactive({
  fullName: '',
  yearOfStudy: 1,
  bio: '',
  avatarUrl: '',
  interest: [] as string[],
})

/** Deep clone of the loaded profile — the diff base for dirty tracking. */
const baseline = ref<ProfileFormState>({
  fullName: '',
  yearOfStudy: 1,
  bio: '',
  avatarUrl: '',
  interest: [],
})
const loading = ref(true)
const failed = ref(false)
const saving = ref(false)
const formError = ref('')
const fieldErrors = reactive<Record<string, string>>({})
const previewBroken = ref(false)
const savedNotice = ref(false)

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name').max(120, 'At most 120 characters'),
  yearOfStudy: z.number().int().min(1, 'Between 1 and 10').max(10, 'Between 1 and 10'),
  bio: z.string().max(BIO_MAX, `At most ${BIO_MAX} characters`),
  avatarUrl: z
    .string()
    .trim()
    .max(AVATAR_MAX, `At most ${AVATAR_MAX} characters`)
    .refine((value) => value === '' || /^https?:\/\/\S+$/i.test(value), 'Use a full URL starting with http:// or https://'),
  interest: z.array(z.string()).max(MAX_INTERESTS, `At most ${MAX_INTERESTS} interests`),
})

function snapshot(): ProfileFormState {
  return {
    fullName: form.fullName,
    yearOfStudy: form.yearOfStudy,
    bio: form.bio,
    avatarUrl: form.avatarUrl,
    interest: [...form.interest],
  }
}

function hydrate() {
  const profile = me.profile
  if (!profile) return
  form.fullName = profile.fullName
  form.yearOfStudy = profile.yearOfStudy
  form.bio = profile.bio ?? ''
  form.avatarUrl = profile.avatarUrl ?? ''
  form.interest = [...profile.interest]
  baseline.value = snapshot()
  previewBroken.value = false
}

async function load(force = false) {
  loading.value = true
  failed.value = false
  try {
    await me.load(force)
    if (!me.profile) {
      failed.value = true
      return
    }
    hydrate()
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      me.reset()
      await router.replace('/login')
      return
    }
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (me.profile) {
    hydrate()
    loading.value = false
  } else {
    void load()
  }
})

watch(
  () => form.avatarUrl,
  () => {
    previewBroken.value = false
  },
)

const dirty = computed(() => JSON.stringify(snapshot()) !== JSON.stringify(baseline.value))
const bioLength = computed(() => form.bio.length)
const previewUrl = computed(() => form.avatarUrl.trim())

/** Only the fields the user actually changed go into the PATCH body. */
function buildPayload(): UpdateProfilePayload {
  return buildProfilePatch(baseline.value, snapshot())
}

function clearErrors() {
  formError.value = ''
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
}

async function save() {
  if (saving.value || !dirty.value) return
  clearErrors()

  const parsed = schema.safeParse({
    fullName: form.fullName,
    yearOfStudy: Number(form.yearOfStudy),
    bio: form.bio,
    avatarUrl: form.avatarUrl,
    interest: form.interest,
  })

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return
  }

  const payload = buildPayload()
  if (!hasPatch(payload)) return

  saving.value = true
  try {
    await me.save(payload)

    if (payload.interest) personalization.invalidate()

    hydrate()
    savedNotice.value = true
    toast.add({
      title: 'Profile saved',
      description: payload.interest ? 'Your ranked feeds will refresh with the new interests.' : 'Your changes are live.',
      color: 'primary',
      icon: 'i-lucide-check',
    })
    window.setTimeout(() => {
      savedNotice.value = false
    }, 4000)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        formError.value = 'Too many saves. Wait a moment and try again.'
      } else if (error.status === 400) {
        // Field-level detail when the API names the field, otherwise a form-level message.
        const message = error.message
        if (/avatar/i.test(message)) fieldErrors.avatarUrl = message
        else if (/interest/i.test(message)) fieldErrors.interest = message
        else if (/fullName/i.test(message)) fieldErrors.fullName = message
        else formError.value = message
      } else {
        formError.value = error.status === 0 ? error.message : 'Your changes could not be saved. Try again.'
      }
      return
    }
    formError.value = 'Your changes could not be saved. Try again.'
  } finally {
    saving.value = false
  }
}

function cancel() {
  if (dirty.value && !window.confirm('Discard your unsaved changes?')) return
  void router.push('/profile')
}
</script>

<template>
  <div class="mx-auto max-w-[46rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <ErrorState
      v-else-if="failed"
      title="Your profile could not be loaded"
      message="Nothing was changed. Try again."
      @retry="load(true)"
    />

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            class="inline-flex items-center gap-2.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
            @click="cancel"
          >
            <UIcon name="i-lucide-arrow-left" class="size-3.5" />
            Back to profile
          </button>
          <h1 class="mt-3 text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em]">Edit profile</h1>
          <p class="mt-2.5 max-w-[52ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
            Your name, year and interests. These interests are the explicit input to every ranked feed.
          </p>
        </div>
      </div>

      <AuthNotice
        v-if="savedNotice"
        tone="success"
        title="Profile saved"
        body="The changes below are now what classmates and the ranking see."
        class="mt-7"
      />

      <AuthNotice v-if="formError" title="Could not save" :body="formError" class="mt-7" />

      <form class="mt-8 space-y-9" novalidate @submit.prevent="save">
        <!-- Read-only identity block -->
        <section>
          <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Identity</h2>
          <dl class="mt-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[15px] sm:grid sm:grid-cols-3 sm:divide-y-0 sm:divide-x font-medium">
            <div class="py-4 sm:px-5 sm:py-4.5 sm:first:pl-0">
              <dt class="text-[15px] text-[var(--ink-faint)] font-medium">Student ID</dt>
              <dd class="tnum mt-2 font-medium">{{ me.profile?.studentId }}</dd>
            </div>
            <div class="py-4 sm:px-5 sm:py-4.5">
              <dt class="text-[15px] text-[var(--ink-faint)] font-medium">Programme</dt>
              <dd class="mt-2 font-medium">{{ me.profile?.program }}</dd>
            </div>
            <div class="py-4 sm:px-5 sm:py-4.5">
              <dt class="text-[15px] text-[var(--ink-faint)] font-medium">Email</dt>
              <dd class="mt-2 break-all font-medium">{{ me.profile?.email }}</dd>
            </div>
          </dl>
          <p class="mt-3.5 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
            Contact an admin to change your student ID or role. These fields are never sent with a save.
          </p>
        </section>

        <section class="space-y-5">
          <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Profile</h2>

          <AuthField
            v-model="form.fullName"
            name="fullName"
            label="Full name"
            autocomplete="name"
            :error="fieldErrors.fullName"
            :invalid="Boolean(fieldErrors.fullName)"
            required
          />

          <UFormField
            name="yearOfStudy"
            label="Year of study"
            required
            size="md"
            :error="fieldErrors.yearOfStudy"
            :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]' }"
          >
            <USelect
              v-model="form.yearOfStudy"
              :items="[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ label: `Year ${n}`, value: n }))"
              variant="none"
              size="md"
              class="w-full"
              :ui="{
                base: 'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4 text-[18px] ring-1 ring-inset ring-[var(--rule)] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
              }"
            />
          </UFormField>

          <UFormField
            name="bio"
            label="Bio"
            size="md"
            :error="fieldErrors.bio"
            :ui="{
              label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]',
              error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]',
            }"
          >
            <UTextarea
              v-model="form.bio"
              :rows="5"
              :maxlength="BIO_MAX"
              variant="none"
              size="md"
              placeholder="What you study, what you are working on, what you can help with."
              class="w-full"
              :ui="{
                base: 'w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4.5 py-4 text-[18px] leading-[1.6] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
              }"
            />
            <div class="mt-2.5 flex items-center justify-between text-[15px] font-medium">
              <span class="text-[var(--ink-faint)]">Plain text. Line breaks are kept; markdown is not rendered.</span>
              <span class="tnum" :class="bioLength > BIO_MAX ? 'text-[var(--signal)]' : 'text-[var(--ink-faint)]'">
                {{ bioLength }}/{{ BIO_MAX }}
              </span>
            </div>
          </UFormField>
        </section>

        <section class="space-y-5">
          <div>
            <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Avatar</h2>
            <p class="mt-2.5 max-w-[52ch] text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
              There is no upload here — paste a link to an image. If it will not load, initials are shown instead.
            </p>
          </div>

          <div class="flex items-start gap-5">
            <div class="pt-7">
              <UserAvatar
                v-if="previewUrl && !previewBroken"
                :name="form.fullName"
                :avatar-url="previewUrl"
                :size="56"
              />
              <UserAvatar v-else :name="form.fullName" :size="56" />

              <p v-if="previewUrl && !previewBroken" class="mt-2.5 text-center text-[15px] text-[var(--ink-faint)] font-medium">
                Preview
              </p>
              <p v-else-if="previewUrl && previewBroken" class="mt-2.5 max-w-[6rem] text-center text-[15px] leading-tight text-[var(--signal)] font-medium">
                Image not loaded
              </p>
            </div>

            <div class="min-w-0 flex-1">
              <AuthField
                v-model="form.avatarUrl"
                name="avatarUrl"
                label="Avatar URL"
                placeholder="https://…"
                autocomplete="url"
                :error="fieldErrors.avatarUrl"
                :invalid="Boolean(fieldErrors.avatarUrl)"
                hint="Absolute URL with http:// or https://"
              />
              <p class="mt-2.5 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
                Saving is never blocked by a slow image; only the URL itself is validated.
              </p>
            </div>
          </div>
        </section>

        <section class="space-y-4">
          <div>
            <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Interests</h2>
            <p class="mt-2.5 max-w-[56ch] text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
              Up to {{ MAX_INTERESTS }}. Order is the weight — the first tag matters most. Use the arrows to move a tag
              up, which is meaningful, not cosmetic.
            </p>
          </div>

          <TagInput
            v-model="form.interest"
            :max="MAX_INTERESTS"
            prefix="#"
            placeholder="Type an interest and press Enter"
            :hint="fieldErrors.interest ?? 'e.g. #webdev, #machine-learning'"
            :described-by="fieldErrors.interest ? 'interest-error' : undefined"
          />
          <p v-if="fieldErrors.interest" id="interest-error" class="text-[15px] text-[var(--signal)] font-medium">
            {{ fieldErrors.interest }}
          </p>
        </section>

        <div class="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] bg-[var(--canvas)]/95 px-2 py-5 backdrop-blur-sm">
          <p class="text-[15px] text-[var(--ink-faint)] font-medium">
            <span v-if="dirty">Unsaved changes</span>
            <span v-else>Everything is saved</span>
          </p>

          <div class="flex items-center gap-3.5">
            <button
              type="button"
              class="flex h-10 items-center rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] px-5 text-[17px] font-medium transition-colors hover:border-[var(--ink-faint)]"
              @click="cancel"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="flex h-10 items-center gap-3 rounded-[6px] bg-[var(--accent)] px-6 text-[17px] font-medium text-[var(--on-accent)] transition-[background-color,transform] duration-150 hover:bg-[var(--accent-deep)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
              :disabled="saving || !dirty"
            >
              <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              {{ saving ? 'Saving…' : 'Save changes' }}
            </button>
          </div>
        </div>
      </form>
    </template>
  </div>
</template>


