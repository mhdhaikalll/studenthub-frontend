<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import TagInput from '@/components/common/TagInput.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { MAX_CONTENT_TAGS, normalizeAll } from '@/composables/useTags'
import { ApiError } from '@/lib/http'
import { WORKSPACE_LIMITS, workspacesApi, type WorkspaceVisibility } from '@/lib/workspaces-api'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * 06-workspaces.md §Page 2 — create a group. The creator becomes OWNER (the server
 * does that; the client never writes a role), and the visibility explainer states
 * what PRIVATE actually means before it is chosen.
 */
const router = useRouter()
const me = useMeStore()
const personalization = usePersonalizationStore()

const form = ref({
  name: '',
  description: '',
  courseCode: '',
  visibility: 'PUBLIC' as WorkspaceVisibility,
  tags: [] as string[],
})

const saving = ref(false)
const formError = ref('')
const fieldErrors = ref<Record<string, string>>({})
const tried = ref(false)

const name = computed(() => form.value.name.trim())
const description = computed(() => form.value.description.trim())
const nameLength = computed(() => name.value.length)
const descriptionLength = computed(() => description.value.length)

/**
 * Validation is local and explicit so each field can own its own message
 * (the create payload has no shared schema with the other modules).
 */
const errors = computed(() => {
  const out: Record<string, string> = {}
  if (nameLength.value < WORKSPACE_LIMITS.nameMin) {
    out.name = `At least ${WORKSPACE_LIMITS.nameMin} characters`
  } else if (nameLength.value > WORKSPACE_LIMITS.nameMax) {
    out.name = `At most ${WORKSPACE_LIMITS.nameMax} characters`
  }
  if (descriptionLength.value < WORKSPACE_LIMITS.descriptionMin) {
    out.description = 'Say what the group is for'
  } else if (descriptionLength.value > WORKSPACE_LIMITS.descriptionMax) {
    out.description = `At most ${WORKSPACE_LIMITS.descriptionMax.toLocaleString('en-GB')} characters`
  }
  if (form.value.courseCode.trim().length > WORKSPACE_LIMITS.courseCodeMax) {
    out.courseCode = `At most ${WORKSPACE_LIMITS.courseCodeMax} characters`
  }
  return out
})

const errorFor = (field: string) => (tried.value ? errors.value[field] ?? '' : '')

const visibilityNote = computed(() =>
  form.value.visibility === 'PRIVATE'
    ? 'Invite only. It will not appear in anyone else’s index; an owner or admin has to add each member by their student user ID.'
    : 'Public. Any student can find it in the index and join it themselves until it fills at 200 members.',
)

const dirty = computed(
  () => Boolean(name.value || description.value || form.value.courseCode.trim() || form.value.tags.length),
)

async function create() {
  if (saving.value) return
  tried.value = true
  formError.value = ''
  fieldErrors.value = {}
  if (Object.keys(errors.value).length) return
  if (nameLength.value < WORKSPACE_LIMITS.nameMin) return

  form.value.tags = normalizeAll(form.value.tags, MAX_CONTENT_TAGS)
  saving.value = true
  try {
    const payload: Parameters<typeof workspacesApi.create>[0] = {
      name: name.value,
      description: description.value,
      visibility: form.value.visibility,
    }
    if (form.value.courseCode.trim()) payload.courseCode = form.value.courseCode.trim()
    if (form.value.tags.length) payload.tags = [...form.value.tags]

    const created = await workspacesApi.create(payload)
    // A new group's tags are an affinity signal.
    personalization.invalidate()
    await router.replace(`/workspaces/${created.id}`)
  } catch (error) {
    applyFailure(error)
  } finally {
    saving.value = false
  }
}

/** The room navigates with `history.replaceState`-free routing: a real location change. */
function applyFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 400) {
      const message = error.message
      const key = /name/i.test(message)
        ? 'name'
        : /description/i.test(message)
          ? 'description'
          : /course/i.test(message)
            ? 'courseCode'
            : /tag/i.test(message)
              ? 'tags'
              : ''
      if (key) fieldErrors.value = { [key]: message }
      else formError.value = message
    } else if (error.status === 429) {
      formError.value = 'Too many requests. Wait a moment and try again.'
    } else {
      formError.value = error.status === 0 ? error.message : 'The group could not be created. Try again.'
    }
    return
  }
  formError.value = 'The group could not be created. Try again.'
}

function cancel() {
  if (dirty.value && !window.confirm('Discard this group?')) return
  void router.push('/workspaces')
}

onMounted(() => {
  if (!me.profile) void me.load().catch(() => undefined)
})

onBeforeUnmount(() => {
  tried.value = false
})
</script>

<template>
  <div class="mx-auto max-w-[56rem]">
    <RouterLink
      to="/workspaces"
      class="inline-flex items-center gap-2 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
    >
      <UIcon name="i-lucide-arrow-left" class="size-3.5" />
      Back to groups
    </RouterLink>

    <h1 class="mt-4 text-[length:var(--text-display)] leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
      Start a group
    </h1>
    <p class="mt-2 max-w-[60ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
      A group is a room with a conversation: the deadline, the file, the question, all in one place the course can
      find again next semester.
    </p>

    <AuthNotice v-if="formError" class="mt-6" title="Could not create the group" :body="formError" />

    <form class="mt-8 grid gap-x-8 gap-y-7 lg:grid-cols-[minmax(0,1fr)_20rem]" novalidate @submit.prevent="create">
      <div class="space-y-7">
        <UFormField
          name="name"
          label="Name"
          required
          size="md"
          :error="errorFor('name') || fieldErrors.name"
          :ui="{ label: 'mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]', error: 'mt-2 text-[length:var(--text-meta)] text-[var(--signal)]' }"
        >
          <input
            v-model="form.name"
            type="text"
            :maxlength="WORKSPACE_LIMITS.nameMax"
            placeholder="e.g. CSC584 Final Project — Group 3"
            class="create-field"
            :class="errorFor('name') || fieldErrors.name ? 'is-invalid' : ''"
          />
          <div class="mt-2 flex items-center justify-between gap-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            <span>Name it the way classmates would search for it.</span>
            <span class="tnum">{{ nameLength }}/{{ WORKSPACE_LIMITS.nameMax }}</span>
          </div>
        </UFormField>

        <UFormField
          name="description"
          label="What is this group for?"
          required
          size="md"
          :error="errorFor('description') || fieldErrors.description"
          :ui="{ label: 'mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]', error: 'mt-2 text-[length:var(--text-meta)] text-[var(--signal)]' }"
        >
          <textarea
            v-model="form.description"
            rows="5"
            :maxlength="WORKSPACE_LIMITS.descriptionMax"
            placeholder="The course, the goal, and how the group works — meet-ups, deadlines, what a member signs up to."
            class="create-field resize-y py-3 leading-[1.6]"
            :class="errorFor('description') || fieldErrors.description ? 'is-invalid' : ''"
          ></textarea>
          <div class="mt-2 flex items-center justify-between gap-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            <span>One short paragraph is enough.</span>
            <span class="tnum">{{ descriptionLength.toLocaleString('en-GB') }}/{{ WORKSPACE_LIMITS.descriptionMax.toLocaleString('en-GB') }}</span>
          </div>
        </UFormField>

        <div class="grid gap-6 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <UFormField
            name="courseCode"
            label="Course code"
            size="md"
            :error="errorFor('courseCode') || fieldErrors.courseCode"
            :ui="{ label: 'mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]', error: 'mt-2 text-[length:var(--text-meta)] text-[var(--signal)]' }"
          >
            <input
              v-model="form.courseCode"
              type="text"
              :maxlength="WORKSPACE_LIMITS.courseCodeMax"
              placeholder="CSC584"
              class="create-field tnum uppercase placeholder:normal-case"
              :class="errorFor('courseCode') || fieldErrors.courseCode ? 'is-invalid' : ''"
            />
            <p class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Optional.</p>
          </UFormField>

          <UFormField
            name="visibility"
            label="Visibility"
            size="md"
            :ui="{ label: 'mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]' }"
          >
            <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Visibility">
              <label class="visibility-option" :class="form.visibility === 'PUBLIC' ? 'is-chosen' : ''">
                <input v-model="form.visibility" type="radio" value="PUBLIC" class="sr-only" />
                <span class="flex items-center gap-2">
                  <UIcon name="i-lucide-globe" class="size-4" />
                  Public
                </span>
                <span class="option-note">Anyone can find and join</span>
              </label>
              <label class="visibility-option" :class="form.visibility === 'PRIVATE' ? 'is-chosen' : ''">
                <input v-model="form.visibility" type="radio" value="PRIVATE" class="sr-only" />
                <span class="flex items-center gap-2">
                  <UIcon name="i-lucide-lock" class="size-4" />
                  Private
                </span>
                <span class="option-note">Invite only, hidden from the index</span>
              </label>
            </div>
            <p class="mt-2.5 rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 py-2 text-[length:var(--text-meta)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ visibilityNote }}
            </p>
          </UFormField>
        </div>

        <section>
          <h2 class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Tags</h2>
          <TagInput
            v-model="form.tags"
            :max="MAX_CONTENT_TAGS"
            placeholder="Type a tag and press Enter"
            hint="Order matters: the first tag carries the most weight in the ranked index. Up to 5, optional."
          />
          <p v-if="fieldErrors.tags" class="mt-2 text-[length:var(--text-meta)] text-[var(--signal)]">{{ fieldErrors.tags }}</p>
        </section>
      </div>

      <!-- The preview is the row this group will become in the index -->
      <aside class="lg:sticky lg:top-[9.5rem] lg:self-start">
        <p class="text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">In the index</p>
        <div class="mt-2 overflow-hidden rounded-[var(--radius-container)] border-[length:var(--hairline)] border-[color:var(--line)] bg-[var(--surface-top)]">
          <div class="grid grid-cols-[28px_minmax(0,1fr)] gap-3 px-4 py-3.5">
            <span class="tnum pt-px text-[17px] text-[var(--accent-ink)]">01</span>
            <div class="min-w-0">
              <p class="truncate text-[16px] font-semibold text-[var(--ink-12)]">
                {{ name || 'Your group name' }}
              </p>
              <p class="mt-0.5 flex items-center gap-1.5 truncate text-[14px] text-[var(--ink-10)]">
                <span v-if="form.courseCode.trim()" class="font-mono text-[13px] text-[var(--ink-11)]">{{ form.courseCode.trim() }}</span>
                <span v-if="form.courseCode.trim()" aria-hidden="true">·</span>
                <span class="rounded-full bg-[var(--accent)] px-1.5 text-[13px] leading-[18px] text-[var(--on-accent)]">Owner</span>
                <span class="truncate">{{ form.visibility === 'PRIVATE' ? 'Invite only' : 'Public' }}</span>
              </p>
            </div>
            <div class="col-start-2 flex items-center gap-2 border-t border-[color:var(--line)] pt-2.5">
              <UserAvatar :name="me.profile?.fullName ?? 'You'" :avatar-url="me.profile?.avatarUrl ?? null" :size="22" tone="accent" />
              <span class="text-[14px] text-[var(--ink-10)]">You · <span class="tnum">1</span> member</span>
            </div>
          </div>
        </div>

        <ol v-if="form.tags.length" class="mt-3 flex flex-wrap gap-1.5">
          <li
            v-for="(tag, index) in form.tags"
            :key="tag"
            class="inline-flex h-5 items-center gap-1.5 rounded-full bg-[var(--root-ink-3)] px-2 text-[13px] text-[var(--ink-11)]"
          >
            <span class="tnum text-[var(--ink-9)]">{{ index + 1 }}</span>
            {{ tag }}
          </li>
        </ol>

        <p class="mt-4 text-[length:var(--text-meta)] leading-[var(--leading-body)] text-[var(--ink-10)]">
          You become the owner. You can rename it, change its visibility and tags, remove members, and transfer
          ownership later from Settings.
        </p>
      </aside>

      <div class="flex flex-wrap items-center justify-end gap-3 border-t border-[color:var(--line)] pt-5 lg:col-span-2">
        <button type="button" class="button-secondary" @click="cancel">Cancel</button>
        <button type="submit" class="button-primary" :disabled="saving">
          <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ saving ? 'Creating…' : 'Create group' }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.create-field {
  width: 100%;
  height: 44px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--ink-3);
  padding-inline: 14px;
  font: inherit;
  font-size: var(--text-field, 16px);
  color: var(--ink-12);
  outline: none;
  transition: background-color var(--dur-hover), box-shadow var(--dur-hover);
}

.create-field::placeholder {
  color: var(--ink-10);
}

.create-field:focus {
  background: var(--ink-4);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

textarea.create-field {
  height: auto;
  min-height: 7rem;
}

.create-field.is-invalid {
  box-shadow: 0 0 0 1px var(--signal);
}

.visibility-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--ink-2);
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-11);
  cursor: pointer;
  font-size: 16px;
  transition: background-color var(--dur-hover), box-shadow var(--dur-hover), color var(--dur-hover);
}

.visibility-option:hover {
  color: var(--ink-12);
}

.visibility-option:focus-within {
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.visibility-option.is-chosen {
  background: var(--accent-wash);
  color: var(--accent-ink);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.option-note {
  font-size: 15px;
  color: var(--ink-10);
}

.visibility-option.is-chosen .option-note {
  color: var(--accent-ink);
  opacity: 0.85;
}

.button-primary,
.button-secondary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: var(--control-h);
  padding-inline: 18px;
  border-radius: var(--radius-control);
  font-size: 16px;
  font-weight: 600;
  transition: background-color var(--dur-hover), transform var(--dur-hover) var(--ease-out), opacity var(--dur-hover);
}

.button-primary {
  background: var(--primary-bg);
  color: var(--primary-fg);
  box-shadow: var(--shadow-primary);
}

.button-primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.button-primary:active:not(:disabled) {
  transform: scale(0.97);
}

.button-primary:disabled {
  opacity: 0.6;
}

.button-secondary {
  background: var(--surface-top);
  color: var(--ink-12);
  box-shadow: var(--shadow-button);
}

.button-secondary:hover {
  background: var(--ink-2);
}
</style>
