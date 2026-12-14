<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import * as z from 'zod'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import TagInput from '@/components/common/TagInput.vue'
import { MAX_CONTENT_TAGS, normalizeAll } from '@/composables/useTags'
import { ApiError } from '@/lib/http'
import { buildDiscussionPatch, hasDiscussionPatch, type DiscussionFormState } from '@/lib/discussion-diff'
import {
  DISCUSSION_LIMITS,
  discussionsApi,
  type CreateDiscussionPayload,
  type Discussion,
} from '@/lib/discussions-api'
import { useAuthStore } from '@/stores/auth'
import { useDiscussionVotes } from '@/stores/discussions'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
const votes = useDiscussionVotes()
const personalization = usePersonalizationStore()
const toast = useToast()

const editingId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isEditing = computed(() => Boolean(editingId.value))

const form = reactive<DiscussionFormState>({
  title: '',
  content: '',
  category: '',
  courseCode: '',
  tags: [],
})

const baseline = ref<DiscussionFormState>({ title: '', content: '', category: '', courseCode: '', tags: [] })
const loaded = ref<Discussion | null>(null)
const loading = ref(Boolean(editingId.value))
const loadFailed = ref(false)
const notFound = ref(false)
const denied = ref(false)

const saving = ref(false)
const formError = ref('')
const fieldErrors = reactive<Record<string, string>>({})

const schema = z.object({
  title: z
    .string()
    .trim()
    .min(DISCUSSION_LIMITS.titleMin, `At least ${DISCUSSION_LIMITS.titleMin} characters`)
    .max(DISCUSSION_LIMITS.titleMax, `At most ${DISCUSSION_LIMITS.titleMax} characters`),
  content: z
    .string()
    .trim()
    .min(DISCUSSION_LIMITS.contentMin, `At least ${DISCUSSION_LIMITS.contentMin} characters`)
    .max(DISCUSSION_LIMITS.contentMax, `At most ${DISCUSSION_LIMITS.contentMax.toLocaleString('en-GB')} characters`),
  category: z
    .string()
    .trim()
    .min(1, 'Pick a category')
    .max(DISCUSSION_LIMITS.categoryMax, `At most ${DISCUSSION_LIMITS.categoryMax} characters`),
  courseCode: z.string().trim().max(DISCUSSION_LIMITS.courseCodeMax, `At most ${DISCUSSION_LIMITS.courseCodeMax} characters`),
})

const SUGGESTED_CATEGORIES = ['Coursework', 'Exams', 'Projects', 'Internship', 'Campus life']

function snapshot(): DiscussionFormState {
  return {
    title: form.title,
    content: form.content,
    category: form.category,
    courseCode: form.courseCode,
    tags: [...form.tags],
  }
}

const titleLength = computed(() => form.title.trim().length)
const contentLength = computed(() => form.content.trim().length)
const dirty = computed(() => JSON.stringify(snapshot()) !== JSON.stringify(baseline.value))

function clearErrors() {
  formError.value = ''
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
}

async function load() {
  if (!editingId.value) {
    loading.value = false
    return
  }
  loading.value = true
  loadFailed.value = false
  notFound.value = false
  denied.value = false
  try {
    const discussion = await discussionsApi.detail(editingId.value)
    loaded.value = discussion

    // The server is authoritative on ownership; this only avoids showing a form
    // to someone who will certainly be refused.
    if (auth.isAuthenticated && !me.profile) await me.load().catch(() => undefined)
    const meId = me.profile?.id ?? auth.user?.id ?? null
    if (meId && discussion.authorId !== meId) {
      denied.value = true
      return
    }

    form.title = discussion.title
    form.content = discussion.content
    form.category = discussion.category
    form.courseCode = discussion.courseCode ?? ''
    form.tags = [...discussion.tags]
    baseline.value = snapshot()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => void load())

/** Explicit clear affordance: an empty input alone must not silently wipe data. */
function clearCourseCode() {
  form.courseCode = ''
}

function setCategory(value: string) {
  form.category = value
}

async function save() {
  if (saving.value) return
  clearErrors()

  const parsed = schema.safeParse({
    title: form.title,
    content: form.content,
    category: form.category,
    courseCode: form.courseCode,
  })

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return
  }

  form.tags = normalizeAll(form.tags, MAX_CONTENT_TAGS)
  saving.value = true

  try {
    if (isEditing.value && editingId.value) {
      const payload = buildDiscussionPatch(baseline.value, snapshot())
      if (!hasDiscussionPatch(payload)) {
        toast.add({ title: 'Nothing to save', description: 'No field was changed.', icon: 'i-lucide-info' })
        return
      }
      const updated = await discussionsApi.update(editingId.value, payload)
      votes.adopt(updated.id, updated.score, updated.viewerVote ?? 0)
      personalization.invalidate()
      toast.add({ title: 'Discussion updated', color: 'primary', icon: 'i-lucide-check' })
      await router.replace(`/discussions/${updated.id}?published=updated`)
      return
    }

    const payload: CreateDiscussionPayload = {
      title: form.title.trim(),
      content: form.content.trim(),
      category: form.category.trim(),
    }
    if (form.courseCode.trim()) payload.courseCode = form.courseCode.trim()
    if (form.tags.length) payload.tags = [...form.tags]

    const created = await discussionsApi.create(payload)
    votes.adopt(created.id, created.score, created.viewerVote ?? 0)
    personalization.invalidate()
    toast.add({ title: 'Discussion posted', color: 'primary', icon: 'i-lucide-check' })
    await router.replace(`/discussions/${created.id}?published=created`)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        formError.value = 'Too many posts. Wait a minute and try again.'
      } else if (error.status === 403) {
        formError.value = 'Only the author can edit this discussion.'
      } else if (error.status === 400) {
        // Never rebuild the message from the status: the API names the field.
        const message = error.message
        if (/title/i.test(message)) fieldErrors.title = message
        else if (/content/i.test(message)) fieldErrors.content = message
        else if (/category/i.test(message)) fieldErrors.category = message
        else if (/course/i.test(message)) fieldErrors.courseCode = message
        else if (/tag/i.test(message)) fieldErrors.tags = message
        else formError.value = message
      } else if (error.status === 404) {
        notFound.value = true
      } else {
        formError.value = error.status === 0 ? error.message : 'Could not save. Try again.'
      }
      return
    }
    formError.value = 'Could not save. Try again.'
  } finally {
    saving.value = false
  }
}

function cancel() {
  if (dirty.value && !window.confirm('Discard your unsaved changes?')) return
  void router.push(isEditing.value && editingId.value ? `/discussions/${editingId.value}` : '/discussions')
}
</script>

<template>
  <div class="mx-auto max-w-[52rem]">
    <!-- Loading (edit mode) -->
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <div v-else-if="notFound" class="py-13">
      <ErrorState
        title="This discussion no longer exists"
        message="It may have been removed while you were away."
        @retry="router.push('/discussions')"
      />
    </div>

    <div v-else-if="loadFailed" class="py-13">
      <ErrorState title="Could not open the editor" message="Try again in a moment." @retry="load" />
    </div>

    <div v-else-if="denied">
      <div class="max-w-[44rem] rounded-[10px] border border-[var(--rule)] px-6 py-6">
        <h1 class="text-[1.15rem] font-semibold tracking-[-0.015em]">This discussion is not yours to edit</h1>
        <p class="mt-3 text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
          Only the student who posted the thread can change it. You can still read it and reply.
        </p>
        <RouterLink
          :to="`/discussions/${editingId}`"
          class="mt-5 inline-flex h-9 items-center gap-2.5 rounded-[6px] border border-[var(--rule)] px-4.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
        >
          <UIcon name="i-lucide-arrow-left" class="size-3.5" />
          Open the discussion
        </RouterLink>
      </div>
    </div>

    <template v-else>
      <button
        type="button"
        class="inline-flex items-center gap-2.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
        @click="cancel"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        {{ isEditing ? 'Back to the discussion' : 'Back to discussions' }}
      </button>

      <h1 class="mt-4 text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em]">
        {{ isEditing ? 'Edit your discussion' : 'Ask a question' }}
      </h1>
      <p class="mt-2.5 max-w-[62ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
        {{
          isEditing
            ? 'Only the fields you change are sent. Clearing a course code or tag list is an explicit action.'
            : 'One specific question gets specific answers. Say what you tried and where it broke.'
        }}
      </p>

      <AuthNotice v-if="formError" class="mt-6" title="Could not save" :body="formError" />

      <form class="mt-7 space-y-6" novalidate @submit.prevent="save">
        <UFormField
          name="title"
          label="Title"
          required
          size="md"
          :error="fieldErrors.title"
          :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
        >
          <UInput
            v-model="form.title"
            type="text"
            :maxlength="DISCUSSION_LIMITS.titleMax"
            placeholder="What exactly are you stuck on?"
            variant="none"
            size="md"
            class="w-full"
            :aria-invalid="fieldErrors.title ? 'true' : undefined"
            :ui="{
              base: 'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4.5 text-[18px] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
            }"
          />
          <div class="mt-2.5 flex items-center justify-between gap-4 text-[15px] font-medium">
            <span class="text-[var(--ink-faint)]">Searchable, so use the words a classmate would type.</span>
            <span class="tnum" :class="titleLength < DISCUSSION_LIMITS.titleMin ? 'text-[var(--ink-faint)]' : 'text-[var(--ink-soft)]'">
              {{ titleLength }}/{{ DISCUSSION_LIMITS.titleMax }}
            </span>
          </div>
        </UFormField>

        <UFormField
          name="content"
          label="Your question"
          required
          size="md"
          :error="fieldErrors.content"
          :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
        >
          <UTextarea
            v-model="form.content"
            :rows="12"
            :maxlength="DISCUSSION_LIMITS.contentMax"
            placeholder="Context, what you tried, and what happened. Plain text keeps line breaks; markdown is not rendered."
            variant="none"
            size="md"
            class="w-full"
            :aria-invalid="fieldErrors.content ? 'true' : undefined"
            :ui="{
              base: 'w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4.5 py-4 text-[18px] leading-[1.65] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
            }"
          />
          <div class="mt-2.5 flex items-center justify-between gap-4 text-[15px] font-medium">
            <span class="text-[var(--ink-faint)]">
              {{ DISCUSSION_LIMITS.contentMin }}–{{ DISCUSSION_LIMITS.contentMax.toLocaleString('en-GB') }} characters.
            </span>
            <span class="tnum" :class="contentLength < DISCUSSION_LIMITS.contentMin ? 'text-[var(--ink-faint)]' : 'text-[var(--ink-soft)]'">
              {{ contentLength.toLocaleString('en-GB') }}
            </span>
          </div>
        </UFormField>

        <div class="grid gap-6 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <UFormField
            name="category"
            label="Category"
            required
            size="md"
            :error="fieldErrors.category"
            :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
          >
            <UInput
              v-model="form.category"
              type="text"
              :maxlength="DISCUSSION_LIMITS.categoryMax"
              placeholder="e.g. Coursework"
              variant="none"
              size="md"
              class="w-full"
              :aria-invalid="fieldErrors.category ? 'true' : undefined"
              :ui="{
                base: 'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4.5 text-[18px] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
              }"
            />
            <div class="mt-3 flex flex-wrap gap-2.5">
              <button
                v-for="option in SUGGESTED_CATEGORIES"
                :key="option"
                type="button"
                class="inline-flex h-6 items-center rounded-[4px] border px-3 text-[15px] font-medium transition-colors"
                :class="
                  form.category === option
                    ? 'border-[var(--accent-ink)] bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                    : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--ink-faint)] hover:text-[var(--ink)]'
                "
                @click="setCategory(option)"
              >
                {{ option }}
              </button>
            </div>
          </UFormField>

          <UFormField
            name="courseCode"
            label="Course code"
            size="md"
            :error="fieldErrors.courseCode"
            :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
          >
            <UInput
              v-model="form.courseCode"
              type="text"
              :maxlength="DISCUSSION_LIMITS.courseCodeMax"
              placeholder="CSC584"
              variant="none"
              size="md"
              class="w-full"
              :aria-invalid="fieldErrors.courseCode ? 'true' : undefined"
              :ui="{
                base: 'tnum h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4.5 text-[18px] uppercase text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:normal-case placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
              }"
            />
            <button
              v-if="isEditing && (form.courseCode || baseline.courseCode)"
              type="button"
              class="mt-2.5 text-[15px] font-medium text-[var(--ink-soft)] underline decoration-[var(--rule)] underline-offset-[3px] transition-colors hover:text-[var(--signal)] hover:decoration-[var(--signal)]"
              @click="clearCourseCode"
            >
              Clear course code
            </button>
            <p v-else-if="!isEditing" class="mt-2.5 text-[15px] leading-[1.5] text-[var(--ink-faint)] font-medium">Optional.</p>
          </UFormField>
        </div>

        <section>
          <h2 class="mb-2.5 text-[15px] font-medium text-[var(--ink)]">Tags</h2>
          <TagInput
            v-model="form.tags"
            :max="MAX_CONTENT_TAGS"
            prefix=""
            placeholder="Type a tag and press Enter"
            hint="First tag carries the most weight. Up to 5, optional."
            :described-by="fieldErrors.tags ? 'tags-error' : undefined"
          />
          <p v-if="fieldErrors.tags" id="tags-error" class="mt-2 text-[15px] text-[var(--signal)] font-medium">
            {{ fieldErrors.tags }}
          </p>
        </section>

        <div class="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] bg-[var(--canvas)]/95 px-2 py-5 backdrop-blur-sm">
          <p class="text-[15px] text-[var(--ink-faint)] font-medium">
            <span v-if="isEditing">{{ dirty ? 'Unsaved changes' : 'Nothing changed yet' }}</span>
            <span v-else>Posting adds a thread to the campus board.</span>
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
              :disabled="saving || (isEditing && !dirty)"
            >
              <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              {{ saving ? 'Saving…' : isEditing ? 'Save changes' : 'Post discussion' }}
            </button>
          </div>
        </div>
      </form>
    </template>
  </div>
</template>


