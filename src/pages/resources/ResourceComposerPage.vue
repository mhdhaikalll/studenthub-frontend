<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import * as z from 'zod'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import TagInput from '@/components/common/TagInput.vue'
import DuplicateDialog from '@/components/resources/DuplicateDialog.vue'
import FileDropField from '@/components/resources/FileDropField.vue'
import { MAX_CONTENT_TAGS, normalizeAll } from '@/composables/useTags'
import { ApiError } from '@/lib/http'
import { buildResourcePatch, hasResourcePatch, type ResourceFormState } from '@/lib/resource-diff'
import { formatFileSize } from '@/lib/resource-format'
import {
  RESOURCE_LIMITS,
  resourcesApi,
  type DuplicateRef,
  type Resource,
} from '@/lib/resources-api'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
const personalization = usePersonalizationStore()
const toast = useToast()

const editingId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isEditing = computed(() => Boolean(editingId.value))

const form = reactive<ResourceFormState>({
  title: '',
  description: '',
  category: '',
  courseCode: '',
  tags: [],
})

const baseline = ref<ResourceFormState>({
  title: '',
  description: '',
  category: '',
  courseCode: '',
  tags: [],
})
const loaded = ref<Resource | null>(null)
const loading = ref(Boolean(editingId.value))
const loadFailed = ref(false)
const notFound = ref(false)
const denied = ref(false)

const file = ref<File | null>(null)
const dropField = ref<{ openPicker: () => void } | null>(null)

const saving = ref(false)
const progress = ref(0)
const formError = ref('')
const fieldErrors = reactive<Record<string, string>>({})

const duplicateOpen = ref(false)
const duplicateLevel = ref<1 | 2 | 3>(1)
const duplicateItems = ref<DuplicateRef[]>([])

const SUGGESTED_CATEGORIES = ['Lecture notes', 'Past papers', 'Slides', 'Assignments', 'Lab reports', 'Reference']

const schema = z.object({
  title: z
    .string()
    .trim()
    .min(RESOURCE_LIMITS.titleMin, `At least ${RESOURCE_LIMITS.titleMin} characters`)
    .max(RESOURCE_LIMITS.titleMax, `At most ${RESOURCE_LIMITS.titleMax} characters`),
  description: z.string().trim().max(RESOURCE_LIMITS.descriptionMax, `At most 2,000 characters`),
  category: z
    .string()
    .trim()
    .min(1, 'Name the kind of document')
    .max(RESOURCE_LIMITS.categoryMax, `At most ${RESOURCE_LIMITS.categoryMax} characters`),
  courseCode: z.string().trim().max(RESOURCE_LIMITS.courseCodeMax, `At most ${RESOURCE_LIMITS.courseCodeMax} characters`),
})

function snapshot(): ResourceFormState {
  return {
    title: form.title,
    description: form.description,
    category: form.category,
    courseCode: form.courseCode,
    tags: [...form.tags],
  }
}

const titleLength = computed(() => form.title.trim().length)
const descriptionLength = computed(() => form.description.trim().length)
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
    const resource = await resourcesApi.detail(editingId.value)
    loaded.value = resource

    // The server is authoritative on ownership; this only avoids showing a form
    // that would certainly be refused.
    if (auth.isAuthenticated && !me.profile) await me.load().catch(() => undefined)
    const meId = me.profile?.id ?? auth.user?.id ?? null
    if (meId && resource.uploaderId !== meId) {
      denied.value = true
      return
    }

    form.title = resource.title
    form.description = resource.description ?? ''
    form.category = resource.category
    form.courseCode = resource.courseCode ?? ''
    form.tags = [...resource.tags]
    baseline.value = snapshot()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => void load())

function clearCourseCode() {
  form.courseCode = ''
}

function setCategory(value: string) {
  form.category = value
}

function mapFieldError(message: string) {
  if (/title/i.test(message)) fieldErrors.title = message
  else if (/description/i.test(message)) fieldErrors.description = message
  else if (/category/i.test(message)) fieldErrors.category = message
  else if (/course/i.test(message)) fieldErrors.courseCode = message
  else if (/tag/i.test(message)) fieldErrors.tags = message
  else formError.value = message
}

async function save() {
  if (saving.value) return
  clearErrors()

  const parsed = schema.safeParse({
    title: form.title,
    description: form.description,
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

  if (isEditing.value && editingId.value) await saveEdit()
  else await saveUpload()
}

async function saveEdit() {
  if (!editingId.value) return
  const payload = buildResourcePatch(baseline.value, snapshot())
  if (!hasResourcePatch(payload)) {
    toast.add({ title: 'Nothing to save', description: 'No field was changed.', icon: 'i-lucide-info' })
    return
  }

  saving.value = true
  try {
    const updated = await resourcesApi.update(editingId.value, payload)
    personalization.invalidate()
    toast.add({ title: 'Details updated', color: 'primary', icon: 'i-lucide-check' })
    await router.replace(`/resources/${updated.id}`)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 403) formError.value = 'Only the student who uploaded this file can edit it.'
      else if (error.status === 404) notFound.value = true
      else if (error.status === 400) mapFieldError(error.message)
      else if (error.status === 429) formError.value = 'Too many changes. Wait a minute and try again.'
      else formError.value = error.status === 0 ? error.message : 'Could not save. Try again.'
    } else {
      formError.value = 'Could not save. Try again.'
    }
  } finally {
    saving.value = false
  }
}

async function saveUpload() {
  if (!file.value) {
    formError.value = 'Choose the document to upload.'
    dropField.value?.openPicker()
    return
  }

  saving.value = true
  progress.value = 0

  const body = new FormData()
  // The File part goes first; the browser supplies the multipart boundary.
  body.append('file', file.value, file.value.name)
  body.append('title', form.title.trim())
  if (form.description.trim()) body.append('description', form.description.trim())
  if (form.courseCode.trim()) body.append('courseCode', form.courseCode.trim())
  body.append('category', form.category.trim())
  // A JSON array string under one key avoids repeated-key ambiguity on multipart.
  body.append('tags', JSON.stringify(form.tags))

  try {
    const created = await resourcesApi.upload(body, (event) => {
      progress.value = event.percent
    })
    // The uploader earned 2 points server-side; only /users/me knows the balance.
    await me.load(true).catch(() => undefined)
    personalization.invalidate()
    toast.add({
      title: 'Uploaded',
      description: 'The file is in the library.',
      color: 'primary',
      icon: 'i-lucide-check',
    })
    await router.replace(`/resources/${created.id}`)
    return
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        duplicateLevel.value = (error.level ?? 1) as 1 | 2 | 3
        duplicateItems.value = error.duplicates ?? []
        duplicateOpen.value = true
      } else if (error.status === 413 || (error.status === 400 && /exceeds/i.test(error.message))) {
        fieldErrors.file = 'The file is over the 20 MB limit. Compress it, or split the document.'
      } else if (error.status === 400) {
        mapFieldError(error.message)
      } else if (error.status === 429) {
        formError.value = 'Too many uploads. Wait a minute and try again.'
      } else if (error.status === 0) {
        formError.value = error.message
      } else {
        formError.value = 'The upload did not finish. Nothing was saved — try again.'
      }
    } else {
      formError.value = 'The upload did not finish. Nothing was saved — try again.'
    }
  } finally {
    saving.value = false
    progress.value = 0
  }
}

function editMetadataFromDuplicate() {
  duplicateOpen.value = false
  const el = document.getElementById('resource-title') as HTMLInputElement | null
  el?.focus()
  el?.select()
}

function cancel() {
  if (dirty.value && !window.confirm('Discard your unsaved changes?')) return
  void router.push(isEditing.value && editingId.value ? `/resources/${editingId.value}` : '/resources')
}
</script>

<template>
  <div class="mx-auto max-w-[54rem]">
    <!-- Loading (edit mode) -->
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <div v-else-if="notFound" class="py-13">
      <ErrorState
        title="This resource no longer exists"
        message="It may have been removed while you were away."
        @retry="router.push('/resources')"
      />
    </div>

    <div v-else-if="loadFailed" class="py-13">
      <ErrorState title="Could not open the editor" message="Try again in a moment." @retry="load" />
    </div>

    <div v-else-if="denied">
      <div class="max-w-[44rem] rounded-[10px] border border-[var(--rule)] px-6 py-6">
        <h1 class="text-[1.15rem] font-semibold tracking-[-0.015em]">This file is not yours to edit</h1>
        <p class="mt-3 max-w-[54ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
          Only the student who uploaded a file can change how it is described. You can still read it and download it.
        </p>
        <RouterLink
          :to="`/resources/${editingId}`"
          class="mt-5 inline-flex h-9 items-center gap-2.5 rounded-[6px] border border-[var(--rule)] px-4.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
        >
          <UIcon name="i-lucide-arrow-left" class="size-3.5" />
          Open the resource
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
        {{ isEditing ? 'Back to the resource' : 'Back to the library' }}
      </button>

      <header class="mt-4 flex flex-col gap-4 border-b border-[var(--rule)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em]">
            {{ isEditing ? 'Edit how this file is described' : 'Share a document' }}
          </h1>
          <p class="mt-2.5 max-w-[58ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
            {{
              isEditing
                ? 'Only the fields you change are sent. The file itself stays exactly as it was uploaded.'
                : 'A title that names the course and the week is what makes a file findable six months from now.'
            }}
          </p>
        </div>

        <p
          v-if="!isEditing"
          class="inline-flex shrink-0 items-center gap-2.5 self-start rounded-[5px] border border-[var(--accent-ink)]/25 bg-[var(--accent-wash)] px-3.5 py-2.5 text-[15px] font-medium text-[var(--accent-ink)] sm:self-auto"
        >
          <UIcon name="i-lucide-coins" class="size-3.5" />
          Uploading earns 2 points
        </p>
      </header>

      <AuthNotice v-if="formError" class="mt-6" title="Could not save" :body="formError" />

      <form class="mt-7 space-y-6" novalidate @submit.prevent="save">
        <!-- The file panel: upload mode gets the drop field, edit mode the immutable record -->
        <section v-if="!isEditing" aria-labelledby="file-heading">
          <div class="mb-3 flex items-baseline justify-between gap-4">
            <h2 id="file-heading" class="text-[15px] font-medium">The document</h2>
            <span class="text-[15px] text-[var(--ink-faint)] font-medium">Required</span>
          </div>
          <FileDropField ref="dropField" v-model="file" />
          <p v-if="fieldErrors.file" class="mt-2.5 text-[15px] text-[var(--signal)] font-medium" role="alert">
            {{ fieldErrors.file }}
          </p>
        </section>

        <section
          v-else-if="loaded"
          aria-labelledby="immutable-heading"
          class="rounded-[10px] border border-[var(--rule)] bg-[var(--canvas-sunk)]/60 px-5 py-4.5"
        >
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <UIcon name="i-lucide-file-lock-2" class="size-4 shrink-0 text-[var(--ink-soft)]" />
            <h2 id="immutable-heading" class="text-[15px] font-medium">The file cannot be replaced</h2>
            <span class="tnum rounded-[3px] border border-[var(--rule)] bg-[var(--canvas)] px-2.5 text-[15px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-soft)]">
              {{ loaded.fileType }}
            </span>
          </div>
          <p class="mt-2.5 text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
            <span class="font-medium text-[var(--ink)]">{{ loaded.fileName }}</span>
            <span class="tnum text-[var(--ink-faint)]"> · {{ formatFileSize(loaded.fileSize) }}</span>
          </p>
          <p class="mt-2 text-[15px] leading-[1.5] text-[var(--ink-faint)] font-medium">
            Students who downloaded this file keep the version they received. To publish a new file, upload it as a
            separate resource.
          </p>
        </section>

        <UFormField
          name="title"
          label="Title"
          required
          size="md"
          :error="fieldErrors.title"
          :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
        >
          <UInput
            id="resource-title"
            v-model="form.title"
            type="text"
            :maxlength="RESOURCE_LIMITS.titleMax"
            placeholder="e.g. CSC584 Database Systems — Week 6 normalisation notes"
            variant="none"
            size="md"
            class="w-full"
            :aria-invalid="fieldErrors.title ? 'true' : undefined"
            :ui="{
              base: 'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4.5 text-[18px] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
            }"
          />
          <div class="mt-2.5 flex items-center justify-between gap-4 text-[15px] font-medium">
            <span class="text-[var(--ink-faint)]">Name the course and what the file covers.</span>
            <span class="tnum" :class="titleLength < RESOURCE_LIMITS.titleMin ? 'text-[var(--ink-faint)]' : 'text-[var(--ink-soft)]'">
              {{ titleLength }}/{{ RESOURCE_LIMITS.titleMax }}
            </span>
          </div>
        </UFormField>

        <UFormField
          name="description"
          label="What is in it"
          size="md"
          :error="fieldErrors.description"
          :ui="{ label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]', error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]' }"
        >
          <UTextarea
            v-model="form.description"
            :rows="4"
            :maxlength="RESOURCE_LIMITS.descriptionMax"
            placeholder="Which topics it covers, what it is good for, anything a classmate should know before opening it."
            variant="none"
            size="md"
            class="w-full"
            :aria-invalid="fieldErrors.description ? 'true' : undefined"
            :ui="{
              base: 'w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4.5 py-4 text-[18px] leading-[1.65] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)] transition-[box-shadow] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]',
            }"
          />
          <div class="mt-2.5 flex items-center justify-between gap-4 text-[15px] font-medium">
            <span class="text-[var(--ink-faint)]">Searched alongside the title. Optional.</span>
            <span class="tnum text-[var(--ink-faint)]">{{ descriptionLength.toLocaleString('en-GB') }}/2,000</span>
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
              :maxlength="RESOURCE_LIMITS.categoryMax"
              placeholder="e.g. Lecture notes"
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
              :maxlength="RESOURCE_LIMITS.courseCodeMax"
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
            :described-by="fieldErrors.tags ? 'resource-tags-error' : undefined"
          />
          <p v-if="fieldErrors.tags" id="resource-tags-error" class="mt-2 text-[15px] text-[var(--signal)] font-medium">
            {{ fieldErrors.tags }}
          </p>
        </section>

        <div class="sticky bottom-0 -mx-1 border-t border-[var(--rule)] bg-[var(--canvas)]/95 px-2 pb-2 pt-5 backdrop-blur-sm">
          <!-- Upload progress is part of the action, not a separate toast -->
          <div v-if="saving && !isEditing" class="mb-4">
            <div class="flex items-center justify-between gap-4 text-[15px] font-medium">
              <span class="font-medium">{{ progress < 100 ? 'Uploading…' : 'Checking for duplicates…' }}</span>
              <span class="tnum text-[var(--ink-faint)]">{{ progress }}%</span>
            </div>
            <div class="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--canvas-sunk)]" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
              <div class="h-full rounded-full bg-[var(--accent-ink)] transition-[width] duration-200" :style="{ width: `${Math.max(3, progress)}%` }"></div>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-4">
            <p class="text-[15px] text-[var(--ink-faint)] font-medium">
              <span v-if="isEditing">{{ dirty ? 'Unsaved changes' : 'Nothing changed yet' }}</span>
              <span v-else>
                {{ file ? formatFileSize(file.size) : 'No file chosen' }} · adds +2 points once accepted
              </span>
            </p>

            <div class="flex items-center gap-3.5">
              <button
                type="button"
                class="flex h-10 items-center rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] px-5 text-[17px] font-medium transition-colors hover:border-[var(--ink-faint)] disabled:opacity-55"
                :disabled="saving"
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
                {{ saving ? (isEditing ? 'Saving…' : 'Uploading…') : isEditing ? 'Save changes' : 'Upload resource' }}
              </button>
            </div>
          </div>
        </div>
      </form>
    </template>

    <DuplicateDialog
      v-model:open="duplicateOpen"
      :level="duplicateLevel"
      :duplicates="duplicateItems"
      @edit="editMetadataFromDuplicate"
    />
  </div>
</template>


