<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import InsufficientPointsDialog from '@/components/resources/InsufficientPointsDialog.vue'
import ResourcePlate from '@/components/resources/ResourcePlate.vue'
import ReportDialog from '@/components/moderation/ReportDialog.vue'
import { campusInstant } from '@/composables/useCampusClock'
import { useResourceDownload } from '@/composables/useResourceDownload'
import { ApiError } from '@/lib/http'
import { fileTypeSpec, formatFileSize, plural } from '@/lib/resource-format'
import { resourcesApi, type Resource } from '@/lib/resources-api'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
const personalization = usePersonalizationStore()
const toast = useToast()

const resource = ref<Resource | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)

const meId = computed(() => me.profile?.id ?? auth.user?.id ?? null)
const isOwner = computed(() => Boolean(resource.value && meId.value && resource.value.uploaderId === meId.value))
const spec = computed(() => (resource.value ? fileTypeSpec(resource.value.fileType) : null))

const {
  downloadingId,
  pointsRequired,
  pointsBalance,
  pointsOpen,
  hasAccess,
  download,
} = useResourceDownload()

const bookmarked = ref(false)
const bookmarkPending = ref(false)
const bookmarkCount = ref(0)

const reportOpen = ref(false)

const confirmingDelete = ref(false)
const deleting = ref(false)
const deleteError = ref('')

const ownerMenuOpen = ref(false)

const descriptionParagraphs = computed(() => {
  const raw = resource.value?.description ?? ''
  return raw
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
})

const timeTitle = (value: string) => campusInstant(value)

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  resource.value = null

  try {
    const data = await resourcesApi.detail(String(route.params.id ?? ''))
    resource.value = data
    bookmarked.value = data.viewerHasBookmarked
    bookmarkCount.value = data._count.bookmarks
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  if (auth.isAuthenticated && !me.profile) void me.load().catch(() => undefined)
})

watch(
  () => route.params.id,
  () => {
    if (route.name === 'resource') void load()
  },
)

async function toggleBookmark() {
  if (!resource.value || bookmarkPending.value) return
  if (!auth.isAuthenticated) {
    void router.push('/login')
    return
  }
  bookmarkPending.value = true
  const next = !bookmarked.value
  try {
    if (next) await resourcesApi.bookmark(resource.value.id)
    else await resourcesApi.unbookmark(resource.value.id)
    bookmarked.value = next
    bookmarkCount.value = Math.max(0, bookmarkCount.value + (next ? 1 : -1))
    personalization.invalidate()
  } catch (error) {
    toast.add({
      title: 'Bookmark not saved',
      description: error instanceof ApiError ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    bookmarkPending.value = false
  }
}

function onDownload() {
  if (!resource.value) return
  if (!auth.isAuthenticated) {
    void router.push('/login')
    return
  }
  void download(resource.value)
}

async function removeResource() {
  if (!resource.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await resourcesApi.remove(resource.value.id)
    personalization.invalidate()
    toast.add({ title: 'Resource deleted', color: 'primary', icon: 'i-lucide-trash-2' })
    void router.replace('/resources')
  } catch (error) {
    deleteError.value = error instanceof ApiError && error.message ? error.message : 'Could not delete this resource.'
    deleting.value = false
  }
}

function closeOwnerMenu() {
  ownerMenuOpen.value = false
}
</script>

<template>
  <div class="mx-auto max-w-[78rem]">
    <!-- Loading -->
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>


    <!-- 404: hidden, deleted, or malformed id — never "forbidden" -->
    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-file-question"
        title="This resource is not available"
        description="It may have been removed, or the link may be wrong."
        action-label="Back to the library"
        @action="router.push('/resources')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This resource could not be loaded"
      message="Try again in a moment."
      @retry="load"
    />

    <article v-else-if="resource" class="grid gap-x-11 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div class="min-w-0">
        <RouterLink
          to="/resources"
          class="inline-flex items-center gap-2.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
        >
          <UIcon name="i-lucide-arrow-left" class="size-3.5" />
          All resources
        </RouterLink>

        <header class="mt-5 border-b border-[var(--rule)] pb-7">
          <div class="flex items-start gap-5">
            <ResourcePlate :file-type="resource.fileType" :file-name="resource.fileName" size="lg" class="hidden sm:inline-grid" />

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-2.5 text-[15px] font-medium">
                <span
                  class="inline-flex h-5 items-center rounded-[4px] bg-[var(--canvas-sunk)] px-2.5 text-[15px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-soft)]"
                >
                  {{ resource.category }}
                </span>
                <span
                  v-if="resource.courseCode"
                  class="tnum inline-flex h-5 items-center rounded-[4px] border border-[var(--rule)] px-2.5 font-medium text-[var(--ink-faint)]"
                >
                  {{ resource.courseCode }}
                </span>
                <span class="tnum inline-flex h-5 items-center rounded-[4px] border border-[var(--rule)] px-2.5 font-medium uppercase text-[var(--ink-faint)]">
                  {{ resource.fileType }}
                </span>
                <span class="tnum text-[var(--ink-faint)]">{{ formatFileSize(resource.fileSize) }}</span>
              </div>

              <h1 class="mt-3.5 max-w-[60rem] text-[1.72rem] font-semibold leading-[1.18] tracking-[-0.022em] text-balance">
                {{ resource.title }}
              </h1>

              <p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-[var(--ink-faint)] font-medium">
                <span class="truncate font-mono">{{ resource.fileName }}</span>
                <span aria-hidden="true">·</span>
                <time :datetime="resource.createdAt" :title="timeTitle(resource.createdAt)">
                  Added <RelativeTime :value="resource.createdAt" mode="relative" />
                </time>
              </p>
            </div>
          </div>

          <!-- Action bar: one solid primary action, everything else is a bordered control -->
          <div class="mt-6 flex flex-wrap items-center gap-3">
            <button
              v-if="auth.isAuthenticated"
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:scale-100 disabled:opacity-60"
              :disabled="downloadingId === resource.id"
              @click="onDownload"
            >
              <UIcon
                :name="downloadingId === resource.id ? 'i-lucide-loader-circle' : 'i-lucide-download'"
                class="size-4"
                :class="downloadingId === resource.id ? 'animate-spin' : ''"
              />
              <span v-if="downloadingId === resource.id">Fetching…</span>
              <template v-else>
                {{ hasAccess(resource) ? 'Download' : `Download (${resource.downloadCost})` }}
              </template>
            </button>
            <RouterLink
              v-else
              to="/login"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
            >
              <UIcon name="i-lucide-log-in" class="size-4" />
              Sign in to download
            </RouterLink>

            <button
              type="button"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:scale-100 disabled:opacity-60"
              :class="
                bookmarked
                  ? 'text-[var(--accent-ink)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :disabled="bookmarkPending"
              :aria-pressed="bookmarked"
              @click="toggleBookmark"
            >
              <UIcon
                :name="bookmarkPending ? 'i-lucide-loader-circle' : bookmarked ? 'i-lucide-bookmark-check' : 'i-lucide-bookmark'"
                class="size-4"
                :class="bookmarkPending ? 'animate-spin' : ''"
              />
              {{ bookmarked ? 'Bookmarked' : 'Bookmark' }}
            </button>

            <button
              v-if="auth.isAuthenticated && !isOwner"
              type="button"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
              :aria-expanded="reportOpen"
              aria-controls="resource-report-note"
              @click="reportOpen = true"
            >
              <UIcon name="i-lucide-flag" class="size-3.5" />
              Report
            </button>

            <!-- Owner menu: edit and the one destructive action live together -->
            <div v-if="isOwner" class="relative ml-auto">
              <button
                type="button"
                class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
                :aria-expanded="ownerMenuOpen"
                aria-haspopup="menu"
                aria-controls="owner-menu"
                @click="ownerMenuOpen = !ownerMenuOpen"
              >
                <UIcon name="i-lucide-user-round-check" class="size-3.5 text-[var(--accent-ink)]" />
                Your file
                <UIcon name="i-lucide-chevron-down" class="size-3.5 text-[var(--ink-faint)]" />
              </button>

              <div
                v-if="ownerMenuOpen"
                id="owner-menu"
                role="menu"
                class="absolute right-0 top-full z-30 mt-2.5 w-56 tone surface-overlay rounded-[var(--radius-container)] bg-[var(--surface-top)] p-1.5 shadow-[var(--shadow-menu)]"
              >
                <RouterLink
                  :to="`/resources/${resource.id}/edit`"
                  role="menuitem"
                  class="flex h-9 items-center gap-3 rounded-[5px] px-3.5 text-[15px] font-medium transition-colors hover:bg-[var(--canvas-sunk)]"
                  @click="closeOwnerMenu"
                >
                  <UIcon name="i-lucide-pen-line" class="size-3.5 text-[var(--ink-faint)]" />
                  Edit details
                </RouterLink>
                <button
                  type="button"
                  role="menuitem"
                  class="flex h-9 w-full items-center gap-3 rounded-[5px] px-3.5 text-[15px] font-medium text-[var(--signal)] transition-colors hover:bg-[var(--signal-wash)]"
                  @click="ownerMenuOpen = false; confirmingDelete = true"
                >
                  <UIcon name="i-lucide-trash-2" class="size-3.5" />
                  Delete file
                </button>
                <p class="mt-2 border-t border-[var(--rule)] px-3.5 pb-2 pt-3 text-[15px] leading-[1.5] text-[var(--ink-faint)] font-medium">
                  The file cannot be replaced; only its description changes.
                </p>
              </div>
            </div>
          </div>
        </header>

        <div class="pt-7">
          <section aria-labelledby="about-heading">
            <h2 id="about-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              About this file
            </h2>
            <div v-if="descriptionParagraphs.length" class="mt-4 space-y-3.5">
              <p
                v-for="(block, index) in descriptionParagraphs"
                :key="index"
                class="max-w-[70ch] whitespace-pre-line text-[18px] leading-[1.68] text-[var(--ink)]"
              >
                {{ block }}
              </p>
            </div>
            <p v-else class="mt-4 max-w-[52ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
              The uploader did not write a description. The title and tags are the only guide to what is inside.
            </p>

            <div v-if="resource.tags.length" class="mt-5">
              <TagList :tags="resource.tags" prefix="#" size="md" />
            </div>
          </section>

          <!-- Price context sits where the decision is made, not in a tooltip -->
          <section
            v-if="auth.isAuthenticated && !hasAccess(resource)"
            class="mt-7 rounded-[8px] border border-[var(--panel-line)] bg-[var(--panel)]/50 px-5 py-4"
            aria-labelledby="cost-heading"
          >
            <h2 id="cost-heading" class="flex items-center gap-2.5 text-[15px] font-medium">
              <UIcon name="i-lucide-coins" class="size-3.5 text-[var(--accent-ink)]" />
              This download costs {{ resource.downloadCost }} point
            </h2>
            <!--
              The explanation used to sit in panel-soft on the panel's own tint,
              which is 3.16:1 — under the floor for body text. It is a sentence a
              student must read before spending a point, so it takes ink-soft.
            -->
            <p class="mt-2 max-w-[60ch] text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
              It is charged once. Downloading it again later is free, and your own uploads never cost anything.
              Uploading a file earns 2 points.
            </p>
          </section>

          <section v-else-if="auth.isAuthenticated" class="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-[var(--ink-faint)] font-medium">
            <UIcon name="i-lucide-check-circle-2" class="size-3.5 text-[var(--accent-ink)]" />
            <span v-if="isOwner">This is your upload, so downloading it is free.</span>
            <span v-else>You already unlocked this file. Downloading it again is free.</span>
          </section>

          <!--
            12-reports.md §Call sites — the file is the reportable target. The
            statement sits under the decision about the file, where a reader who
            has a problem with it is already looking, not in a footer.
          -->
          <section
            id="resource-report-note"
            v-if="auth.isAuthenticated"
            class="mt-7 rounded-[8px] border border-[var(--rule)] px-5 py-4"
            aria-labelledby="report-heading"
          >
            <h2 id="report-heading" class="text-[15px] font-semibold">Reporting this file</h2>
            <p v-if="isOwner" class="mt-2 text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
              This is your upload, so it cannot be reported from here. If the details are wrong, edit them from the
              menu above.
            </p>
            <p v-else class="mt-2 max-w-[60ch] text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
              A report reaches the campus admins, not the uploader. Use it for the file itself: a wrong description, a
              stolen copy, or content that does not belong in the library.
            </p>
            <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                v-if="!isOwner"
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
                @click="reportOpen = true"
              >
                <UIcon name="i-lucide-flag" class="size-3.5" />
                Report this file
              </button>
              <RouterLink
                to="/reports"
                class="inline-flex items-center gap-1.5 text-[15px] leading-[1.5] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
              >
                What you have reported
                <UIcon name="i-lucide-arrow-up-right" class="size-3" />
              </RouterLink>
            </div>
          </section>

          <!-- Uploader -->
          <section class="mt-9 border-t border-[var(--rule)] pt-6" aria-labelledby="uploader-heading">
            <h2 id="uploader-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              Shared by
            </h2>
            <RouterLink
              :to="`/users/${resource.uploader.id}`"
              class="mt-3.5 flex w-fit items-center gap-4 rounded-[8px] border border-transparent p-2.5 pr-4 transition-colors hover:border-[var(--rule)] hover:bg-[var(--canvas-sunk)]/60"
            >
              <UserAvatar :name="resource.uploader.fullName" :avatar-url="resource.uploader.avatarUrl" :size="36" />
              <span class="min-w-0">
                <span class="block text-[17px] font-medium">{{ resource.uploader.fullName }}</span>
                <span class="block text-[15px] text-[var(--ink-faint)] font-medium">View their profile and uploads</span>
              </span>
              <UIcon name="i-lucide-arrow-up-right" class="size-3.5 text-[var(--ink-faint)]" />
            </RouterLink>
          </section>
        </div>
      </div>

      <!-- Context rail -->
      <aside class="mt-11 space-y-6 border-t border-[var(--rule)] pt-7 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-9 lg:pt-0">
        <section aria-labelledby="file-facts">
          <h2 id="file-facts" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
            The file
          </h2>
          <dl class="mt-3.5 divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[15px] font-medium">
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Format</dt>
              <dd class="font-medium">{{ spec?.label }} · {{ spec?.description }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Size</dt>
              <dd class="tnum font-medium">{{ formatFileSize(resource.fileSize) }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Downloads</dt>
              <dd class="tnum font-medium">{{ resource._count.downloads }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Bookmarks</dt>
              <dd class="tnum font-medium">{{ bookmarkCount }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Added</dt>
              <dd class="text-right font-medium">
                <RelativeTime :value="resource.createdAt" mode="absolute" />
              </dd>
            </div>
            <div v-if="resource.updatedAt !== resource.createdAt" class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Details edited</dt>
              <dd class="text-right font-medium">
                <RelativeTime :value="resource.updatedAt" mode="absolute" />
              </dd>
            </div>
          </dl>
        </section>

        <section v-if="resource.tags.length">
          <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Tags</h2>
          <p class="mt-3 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
            In the order the uploader set them. The first carries the most weight in ranking.
          </p>
          <div class="mt-3">
            <TagList :tags="resource.tags" prefix="#" />
          </div>
        </section>

        <p class="text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
          The file is served only through an authenticated download. There is no public link to it.
        </p>
      </aside>
    </article>

    <InsufficientPointsDialog
      v-model:open="pointsOpen"
      :required="pointsRequired"
      :balance="pointsBalance"
      @upload="router.push('/resources/upload')"
    />

    <ReportDialog
      v-if="resource"
      v-model:open="reportOpen"
      target-type="RESOURCE"
      :target-id="resource.id"
      :target-label="resource.title"
    />

    <!-- Delete: consequences stated before the action -->
    <div
      v-if="confirmingDelete && resource"
      class="fixed inset-0 z-50 grid place-items-center bg-black/30 px-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-resource-title"
      @click.self="confirmingDelete = false"
    >
      <div class="w-full max-w-[27rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-6 tone surface-overlay shadow-[var(--shadow-modal)]">
        <h2 id="delete-resource-title" class="text-[1.15rem] font-semibold tracking-[-0.015em]">Delete this file?</h2>
        <p class="mt-3 text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">
          This deletes the file permanently. Points you earned are not returned and buyers are not refunded.
        </p>
        <p class="mt-2.5 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
          {{ resource._count.downloads }} {{ plural(resource._count.downloads, 'student') }} downloaded it, and
          {{ bookmarkCount }} {{ plural(bookmarkCount, 'bookmark') }} will point at nothing.
        </p>
        <p v-if="deleteError" class="mt-3 text-[15px] text-[var(--signal)] font-medium">{{ deleteError }}</p>
        <div class="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            class="tone inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
            @click="confirmingDelete = false"
          >
            Keep it
          </button>
          <button
            type="button"
            class="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-3.5 text-[length:var(--text-body)] text-white transition-[transform,scale,opacity] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:brightness-95 active:scale-[0.97] disabled:scale-100 disabled:opacity-60"
            :disabled="deleting"
            @click="removeResource"
          >
            <UIcon v-if="deleting" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            {{ deleting ? 'Deleting…' : 'Delete file' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>




