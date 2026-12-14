<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as z from 'zod'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import TagInput from '@/components/common/TagInput.vue'
import { MAX_CONTENT_TAGS, normalizeAll } from '@/composables/useTags'
import { ApiError } from '@/lib/http'
import { buildWorkspacePatch, hasWorkspacePatch, type WorkspaceFormState } from '@/lib/workspace-diff'
import {
  WORKSPACE_LIMITS,
  workspacesApi,
  type WorkspaceDetail,
} from '@/lib/workspaces-api'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * 06-workspaces.md §Page 6 — settings. PATCH sends only the fields that changed
 * (`tags: []` clears, omitting leaves them). Delete and transfer are the owner's
 * two irreversible moves and each states its consequence before it happens.
 */
const props = defineProps<{ workspace: WorkspaceDetail }>()

const emit = defineEmits<{ changed: [] }>()

const router = useRouter()
const personalization = usePersonalizationStore()

const form = reactive<WorkspaceFormState>({
  name: props.workspace.name,
  description: props.workspace.description,
  courseCode: props.workspace.courseCode ?? '',
  visibility: props.workspace.visibility,
  tags: [...props.workspace.tags],
})

const baseline = ref<WorkspaceFormState>({
  name: props.workspace.name,
  description: props.workspace.description,
  courseCode: props.workspace.courseCode ?? '',
  visibility: props.workspace.visibility,
  tags: [...props.workspace.tags],
})

const saving = ref(false)
const formError = ref('')
const savedNote = ref('')
const fieldErrors = reactive<Record<string, string>>({})

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(WORKSPACE_LIMITS.nameMin, `At least ${WORKSPACE_LIMITS.nameMin} characters`)
    .max(WORKSPACE_LIMITS.nameMax, `At most ${WORKSPACE_LIMITS.nameMax} characters`),
  description: z
    .string()
    .trim()
    .min(WORKSPACE_LIMITS.descriptionMin, 'Say what the group is for')
    .max(WORKSPACE_LIMITS.descriptionMax, `At most ${WORKSPACE_LIMITS.descriptionMax.toLocaleString('en-GB')} characters`),
  courseCode: z.string().trim().max(WORKSPACE_LIMITS.courseCodeMax, `At most ${WORKSPACE_LIMITS.courseCodeMax} characters`),
})

const snapshot = (): WorkspaceFormState => ({
  name: form.name,
  description: form.description,
  courseCode: form.courseCode,
  visibility: form.visibility,
  tags: [...form.tags],
})

const dirty = computed(() => JSON.stringify(snapshot()) !== JSON.stringify(baseline.value))
const isOwner = computed(() => props.workspace.viewerRole === 'OWNER')
const memberCandidates = computed(() => props.workspace.members.filter((member) => member.role !== 'OWNER'))

const nameLength = computed(() => form.name.trim().length)
const descriptionLength = computed(() => form.description.trim().length)

function clearErrors() {
  formError.value = ''
  savedNote.value = ''
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
}

async function save() {
  if (saving.value) return
  clearErrors()
  const parsed = schema.safeParse({ name: form.name, description: form.description, courseCode: form.courseCode })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return
  }

  form.tags = normalizeAll(form.tags, MAX_CONTENT_TAGS)
  const patch = buildWorkspacePatch(baseline.value, snapshot())
  if (!hasWorkspacePatch(patch)) {
    savedNote.value = 'Nothing changed.'
    return
  }

  saving.value = true
  try {
    const updated = await workspacesApi.update(props.workspace.id, patch)
    form.name = updated.name
    form.description = updated.description
    form.courseCode = updated.courseCode ?? ''
    form.visibility = updated.visibility
    form.tags = [...updated.tags]
    baseline.value = snapshot()
    savedNote.value = 'Saved. New members will see this immediately; how the group works for existing members does not change.'
    personalization.invalidate()
    emit('changed')
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 400) {
        const message = error.message
        if (/name/i.test(message)) fieldErrors.name = message
        else if (/description/i.test(message)) fieldErrors.description = message
        else if (/course/i.test(message)) fieldErrors.courseCode = message
        else if (/tag/i.test(message)) fieldErrors.tags = message
        else formError.value = message
      } else if (error.status === 403) {
        formError.value = 'Only an owner or admin can change these settings.'
      } else {
        formError.value = error.status === 0 ? error.message : 'The changes were not saved. Try again.'
      }
      return
    }
    formError.value = 'The changes were not saved. Try again.'
  } finally {
    saving.value = false
  }
}

function revert() {
  form.name = baseline.value.name
  form.description = baseline.value.description
  form.courseCode = baseline.value.courseCode
  form.visibility = baseline.value.visibility
  form.tags = [...baseline.value.tags]
  clearErrors()
}

function clearCourseCode() {
  form.courseCode = ''
}

// ── delete (owner only, name typed) ────────────────────────────────────────
const deleteOpen = ref(false)
const deleteConfirm = ref('')
const deleting = ref(false)
const deleteError = ref('')
const deleteReady = computed(() => deleteConfirm.value.trim() === props.workspace.name)

async function confirmDelete() {
  if (!deleteReady.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await workspacesApi.remove(props.workspace.id)
    personalization.invalidate()
    void router.replace('/workspaces')
  } catch (error) {
    deleteError.value =
      error instanceof ApiError && error.status === 403
        ? 'Only the owner can delete this group.'
        : 'The group was not deleted. Try again.'
  } finally {
    deleting.value = false
  }
}

// ── transfer (owner only) ──────────────────────────────────────────────────
const transferOpen = ref(false)
const transferTarget = ref('')
const transferring = ref(false)
const transferError = ref('')

async function confirmTransfer() {
  if (!transferTarget.value || transferring.value) return
  transferring.value = true
  transferError.value = ''
  try {
    await workspacesApi.transfer(props.workspace.id, transferTarget.value)
    transferOpen.value = false
    transferTarget.value = ''
    emit('changed')
  } catch (error) {
    transferError.value =
      error instanceof ApiError
        ? error.status === 400
          ? error.message
          : error.status === 403
            ? 'Only the owner can transfer ownership.'
            : error.message
        : 'Ownership was not transferred. Try again.'
  } finally {
    transferring.value = false
  }
}

const visibilityNote = computed(() =>
  form.visibility === props.workspace.visibility
    ? form.visibility === 'PRIVATE'
      ? 'Invite only. It is not listed to anyone outside the group.'
      : 'Public. Any student can find it in the index and join.'
    : form.visibility === 'PRIVATE'
      ? 'Future discovery only: it stops appearing in the index, but everyone already inside keeps access.'
      : 'It becomes discoverable in the index, and any student can join until 200 members.',
)

onMounted(() => {
  savedNote.value = ''
})
</script>

<template>
  <div class="settings">
    <header class="settings-head">
      <div>
        <h2 class="settings-title">Settings</h2>
        <p class="settings-meta">Rename the group, change who can find it, and control what it becomes. Only changed fields are sent.</p>
      </div>
      <Transition name="fade">
        <span v-if="savedNote" class="saved" role="status">
          <UIcon name="i-lucide-check" class="size-3.5" />
          {{ savedNote }}
        </span>
      </Transition>
    </header>

    <AuthNotice v-if="formError" class="mt-4" title="Could not save" :body="formError" />

    <form class="settings-form" novalidate @submit.prevent="save">
      <UFormField
        name="name"
        label="Name"
        size="md"
        :error="fieldErrors.name"
        :ui="{ label: 'mb-2 text-[14px] leading-[16px] text-[var(--ink-11)]', error: 'mt-2 text-[14px] text-[var(--signal)]' }"
      >
        <input v-model="form.name" type="text" :maxlength="WORKSPACE_LIMITS.nameMax" class="field" :class="fieldErrors.name ? 'is-invalid' : ''" />
        <p class="counter tnum">{{ nameLength }}/{{ WORKSPACE_LIMITS.nameMax }}</p>
      </UFormField>

      <UFormField
        name="description"
        label="What is this group for?"
        size="md"
        :error="fieldErrors.description"
        :ui="{ label: 'mb-2 text-[14px] leading-[16px] text-[var(--ink-11)]', error: 'mt-2 text-[14px] text-[var(--signal)]' }"
      >
        <textarea
          v-model="form.description"
          rows="5"
          :maxlength="WORKSPACE_LIMITS.descriptionMax"
          class="field resize-y py-2.5 leading-[1.6]"
          :class="fieldErrors.description ? 'is-invalid' : ''"
        ></textarea>
        <p class="counter tnum">{{ descriptionLength.toLocaleString('en-GB') }}/{{ WORKSPACE_LIMITS.descriptionMax.toLocaleString('en-GB') }}</p>
      </UFormField>

      <div class="two-up">
        <UFormField
          name="courseCode"
          label="Course code"
          size="md"
          :error="fieldErrors.courseCode"
          :ui="{ label: 'mb-2 text-[14px] leading-[16px] text-[var(--ink-11)]', error: 'mt-2 text-[14px] text-[var(--signal)]' }"
        >
          <input
            v-model="form.courseCode"
            type="text"
            :maxlength="WORKSPACE_LIMITS.courseCodeMax"
            placeholder="CSC584"
            class="field tnum uppercase placeholder:normal-case"
            :class="fieldErrors.courseCode ? 'is-invalid' : ''"
          />
          <button
            v-if="form.courseCode || baseline.courseCode"
            type="button"
            class="clear"
            @click="clearCourseCode"
          >
            Clear course code
          </button>
        </UFormField>

        <UFormField
          name="visibility"
          label="Visibility"
          size="md"
          :ui="{ label: 'mb-2 text-[14px] leading-[16px] text-[var(--ink-11)]' }"
        >
          <div class="visibility" role="radiogroup" aria-label="Visibility">
            <label class="vis-option" :class="form.visibility === 'PUBLIC' ? 'is-chosen' : ''">
              <input v-model="form.visibility" type="radio" value="PUBLIC" class="sr-only" />
              <UIcon name="i-lucide-globe" class="size-4" />
              Public
            </label>
            <label class="vis-option" :class="form.visibility === 'PRIVATE' ? 'is-chosen' : ''">
              <input v-model="form.visibility" type="radio" value="PRIVATE" class="sr-only" />
              <UIcon name="i-lucide-lock" class="size-4" />
              Private
            </label>
          </div>
          <p class="note">{{ visibilityNote }}</p>
        </UFormField>
      </div>

      <section>
        <h3 class="section-label">Tags</h3>
        <TagInput
          v-model="form.tags"
          :max="MAX_CONTENT_TAGS"
          prefix=""
          placeholder="Type a tag and press Enter"
          hint="Order matters: the first tag carries the most weight in the ranked index. Removing every tag clears them."
        />
        <p v-if="fieldErrors.tags" class="mt-2 text-[14px] text-[var(--signal)]">{{ fieldErrors.tags }}</p>
      </section>

      <div class="save-row">
        <p class="save-note">{{ dirty ? 'Unsaved changes' : 'All changes saved' }}</p>
        <div class="flex gap-2">
          <button type="button" class="secondary" :disabled="!dirty || saving" @click="revert">Discard</button>
          <button type="submit" class="primary" :disabled="!dirty || saving">
            <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-4 animate-spin" />
            {{ saving ? 'Saving…' : 'Save changes' }}
          </button>
        </div>
      </div>
    </form>

    <!-- Owner's irreversible zone: each move states its consequence first -->
    <section v-if="isOwner" class="danger-zone" aria-labelledby="danger-title">
      <h3 id="danger-title" class="section-label">Owner controls</h3>

      <div class="control-row">
        <div>
          <p class="control-title">Transfer ownership</p>
          <p class="control-note">You become an admin; they become the owner. They are notified and only they can transfer it back.</p>
        </div>
        <button type="button" class="secondary" :disabled="!memberCandidates.length" @click="transferOpen = true">
          Transfer
        </button>
      </div>

      <div class="control-row danger">
        <div>
          <p class="control-title">Delete this group</p>
          <p class="control-note">This permanently deletes all messages and history for everyone. It cannot be undone.</p>
        </div>
        <button type="button" class="destructive-outline" @click="deleteOpen = true">Delete</button>
      </div>
    </section>

    <p v-else class="member-note">
      You can edit the group's details as an admin. Only the owner can transfer ownership or delete the group.
    </p>

    <!-- Delete: typed confirmation, because it destroys the record -->
    <div v-if="deleteOpen" class="overlay" role="dialog" aria-modal="true" aria-labelledby="delete-title" @click.self="deleteOpen = false">
      <div class="dialog">
        <h2 id="delete-title">Delete “{{ workspace.name }}”?</h2>
        <p>This permanently deletes all messages and history. Members lose access immediately and the record cannot be recovered.</p>
        <label for="delete-confirm" class="label">
          Type the group name to confirm
        </label>
        <input
          id="delete-confirm"
          v-model="deleteConfirm"
          type="text"
          autocomplete="off"
          :placeholder="workspace.name"
          class="field"
        />
        <p v-if="deleteError" class="is-error" role="alert">{{ deleteError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="deleteOpen = false">Cancel</button>
          <button type="button" class="destructive" :disabled="!deleteReady || deleting" @click="confirmDelete">
            {{ deleting ? 'Deleting…' : 'Delete group' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="transferOpen" class="overlay" role="dialog" aria-modal="true" aria-labelledby="transfer-title" @click.self="transferOpen = false">
      <div class="dialog">
        <h2 id="transfer-title">Transfer ownership</h2>
        <p>You become an admin; they become the owner. They are notified, and they can transfer it back.</p>
        <label for="transfer-select" class="label">New owner</label>
        <select id="transfer-select" v-model="transferTarget" class="select">
          <option value="" disabled>Choose a member</option>
          <option v-for="member in memberCandidates" :key="member.userId" :value="member.userId">
            {{ member.user.fullName }} — {{ member.role === 'ADMIN' ? 'Admin' : 'Member' }}
          </option>
        </select>
        <p v-if="transferError" class="is-error" role="alert">{{ transferError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="transferOpen = false">Cancel</button>
          <button type="button" class="primary" :disabled="!transferTarget || transferring" @click="confirmTransfer">
            {{ transferring ? 'Transferring…' : 'Transfer ownership' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings {
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  padding: 16px;
}

.settings-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 0.5px solid var(--line);
}

.settings-title {
  font-family: var(--font-display);
  font-size: 21px;
  line-height: 24px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.settings-meta {
  margin-top: 2px;
  max-width: 60ch;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.saved {
  display: inline-flex;
  align-items: flex-start;
  gap: 5px;
  max-width: 26rem;
  font-size: 15px;
  line-height: 17px;
  color: var(--accent-ink);
}

.settings-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 46rem;
  padding-top: 16px;
}

.field {
  width: 100%;
  height: 38px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--ink-3);
  padding-inline: 12px;
  font: inherit;
  font-size: 17px;
  color: var(--ink-12);
  outline: none;
  transition: background-color var(--dur-hover), box-shadow var(--dur-hover);
}

.field::placeholder {
  color: var(--ink-10);
}

.field:focus {
  background: var(--ink-4);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

textarea.field {
  height: auto;
  min-height: 6rem;
}

.field.is-invalid {
  box-shadow: 0 0 0 1px var(--signal);
}

.counter {
  margin-top: 4px;
  text-align: right;
  font-size: 14px;
  color: var(--ink-10);
}

.two-up {
  display: grid;
  gap: 18px;
}

.clear {
  margin-top: 6px;
  font-size: 15px;
  color: var(--ink-11);
  text-decoration: underline;
  text-decoration-color: var(--line);
  text-underline-offset: 3px;
}

.clear:hover {
  color: var(--signal);
  text-decoration-color: var(--signal);
}

.visibility {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.vis-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  border-radius: var(--radius-control);
  background: var(--ink-2);
  box-shadow: inset 0 0 0 0.5px var(--line);
  font-size: 16px;
  color: var(--ink-11);
  cursor: pointer;
  transition: background-color var(--dur-hover), color var(--dur-hover), box-shadow var(--dur-hover);
}

.vis-option.is-chosen {
  background: var(--accent-wash);
  color: var(--accent-ink);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.note {
  margin-top: 6px;
  font-size: 15px;
  line-height: 17px;
  color: var(--ink-10);
}

.section-label {
  margin-bottom: 8px;
  font-size: 15px;
  line-height: 16px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-10);
}

.save-row {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  border-top: 0.5px solid var(--line);
  background: var(--surface-top);
}

.save-note {
  font-size: 15px;
  color: var(--ink-10);
}

.primary,
.secondary,
.destructive,
.destructive-outline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding-inline: 12px;
  border-radius: var(--radius-control);
  font-size: 16px;
  font-weight: 600;
  transition: background-color var(--dur-hover), transform var(--dur-hover) var(--ease-out), opacity var(--dur-hover);
}

.primary {
  background: var(--primary-bg);
  color: var(--primary-fg);
  box-shadow: var(--shadow-primary);
}

.primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.secondary {
  background: var(--surface-top);
  color: var(--ink-12);
  box-shadow: var(--shadow-button);
}

.secondary:hover:not(:disabled) {
  background: var(--ink-2);
}

.destructive {
  background: var(--signal);
  color: #fff;
}

.destructive-outline {
  background: transparent;
  color: var(--signal);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--signal) 40%, transparent);
}

.destructive-outline:hover {
  background: var(--signal-wash);
}

.primary:disabled,
.secondary:disabled,
.destructive:disabled,
.destructive-outline:disabled {
  opacity: 0.5;
}

.danger-zone {
  max-width: 46rem;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 0.5px solid var(--line);
}

.control-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 0.5px solid var(--line);
}

.control-row.danger {
  border-bottom: 0;
}

.control-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink-12);
}

.control-note {
  margin-top: 2px;
  max-width: 52ch;
  font-size: 15px;
  line-height: 17px;
  color: var(--ink-10);
}

.member-note {
  max-width: 46rem;
  margin-top: 20px;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(0 0 0 / 0.32);
}

.dialog {
  width: 100%;
  max-width: 28rem;
  border-radius: var(--radius-container);
  background: var(--surface-top);
  padding: 20px;
  box-shadow: var(--shadow-modal);
}

.dialog h2 {
  font-family: var(--font-display);
  font-size: 20px;
  line-height: 24px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.dialog p {
  margin-top: 8px;
  font-size: 16px;
  line-height: 20px;
  color: var(--ink-11);
}

.label {
  display: block;
  margin: 14px 0 6px;
  font-size: 15px;
  color: var(--ink-11);
}

.select {
  width: 100%;
  height: 38px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--ink-3);
  padding-inline: 10px;
  font: inherit;
  font-size: 16px;
  color: var(--ink-12);
}

.is-error {
  color: var(--signal);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--dur-swap) ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (width >= 48rem) {
  .two-up {
    grid-template-columns: 12rem minmax(0, 1fr);
  }
}

@media (width < 48rem) {
  .settings {
    padding: 14px;
  }

  .save-row {
    flex-direction: column;
    align-items: stretch;
  }

  .save-row .flex {
    justify-content: flex-end;
  }
}
</style>
