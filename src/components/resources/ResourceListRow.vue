<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import ResourcePlate from '@/components/resources/ResourcePlate.vue'
import { formatFileSize } from '@/lib/resource-format'
import type { Resource } from '@/lib/resources-api'

/**
 * List mode: a raised card of one record, plate on the left, actions at the
 * top right. Bookmark first (icon), then download: a labelled primary when the
 * file costs a point, an icon-only secondary when it is free for the viewer.
 *
 * `compact` (phones) drops the plate: at that width the thumbnail costs more
 * room than it buys.
 */
const props = withDefaults(
  defineProps<{
    resource: Resource
    /** False for anonymous callers: the download route needs a token. */
    authenticated: boolean
    accessGranted: boolean
    downloading: boolean
    bookmarking: boolean
    /** Bookmark optimism is owned by the page so the list stays consistent. */
    bookmarked: boolean
    /**
     * Set only on the Saved view: this is the reason the row is in the list.
     * On the library the row is not saved, so the slot stays empty.
     */
    savedBadge?: string
    compact?: boolean
  }>(),
  { compact: false },
)

const emit = defineEmits<{
  download: [resource: Resource]
  bookmark: [resource: Resource]
  signIn: []
}>()

const to = computed(() => `/resources/${props.resource.id}`)
/** The price, in points, is the copy on a paid download. */
const priceLabel = computed(() => `(${props.resource.downloadCost})`)
</script>

<template>
  <article
    class="tone group tcard flex flex-col rounded-[var(--radius-container)] bg-[var(--surface-top)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] shadow-[var(--shadow-card)]"
    :class="compact ? 'p-4' : 'p-5 sm:flex-row sm:items-start sm:gap-5'"
  >
    <RouterLink v-if="!compact" :to="to" class="hidden shrink-0 sm:block" tabindex="-1" aria-hidden="true">
      <ResourcePlate :file-type="resource.fileType" :file-name="resource.fileName" size="lg" />
    </RouterLink>

    <div class="min-w-0 flex-1">
      <div class="flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <h3 class="text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
            <RouterLink
              :to="to"
              class="rounded-[var(--radius-xs)] transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:text-[var(--accent-ink)]"
            >
              {{ resource.title }}
            </RouterLink>
          </h3>
          <p class="tnum mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ formatFileSize(resource.fileSize) }} · {{ resource.fileType.toUpperCase() }}
          </p>
          <p
            v-if="savedBadge"
            class="mt-1 flex items-center gap-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]"
          >
            <UIcon name="i-lucide-bookmark-check" class="size-3" />
            {{ savedBadge }}
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="tone grid size-[var(--control-h-compact)] touch-target place-items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100"
            :class="bookmarked ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-10)] hover:text-[var(--ink-12)]'"
            :disabled="bookmarking"
            :aria-pressed="bookmarked"
            :aria-label="bookmarked ? `Remove bookmark from ${resource.title}` : `Bookmark ${resource.title}`"
            :title="authenticated ? (bookmarked ? 'Remove bookmark' : 'Bookmark') : 'Sign in to bookmark'"
            @click="authenticated ? emit('bookmark', resource) : emit('signIn')"
          >
            <UIcon v-if="bookmarking" name="i-lucide-loader-circle" class="size-4 animate-spin" />
            <UIcon v-else :name="bookmarked ? 'i-lucide-bookmark-check' : 'i-lucide-bookmark'" class="size-4" />
          </button>

          <button
            v-if="authenticated"
            type="button"
            class="inline-flex shrink-0 items-center justify-center rounded-[var(--radius-control)] tracking-[var(--tracking-label)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] disabled:scale-100 disabled:opacity-60"
            :class="accessGranted ? 'size-[var(--control-h-compact)] touch-target bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-button)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]' : 'h-[var(--control-h-compact)] gap-1.5 px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] bg-[var(--primary-bg)] shadow-[var(--shadow-primary)] hover:bg-[var(--primary-hover)]'"
            :disabled="downloading"
            :aria-label="`Download ${resource.title}`"
            :title="accessGranted ? 'Download, free for you' : `Download, costs ${resource.downloadCost} point`"
            @click="emit('download', resource)"
          >
            <UIcon
              :name="downloading ? 'i-lucide-loader-circle' : 'i-lucide-download'"
              class="size-4"
              :class="downloading ? 'animate-spin' : ''"
            />
            <span v-if="!accessGranted" class="tnum">Download {{ priceLabel }}</span>
          </button>
          <RouterLink
            v-else
            to="/login"
            class="tone grid size-[var(--control-h-compact)] touch-target place-items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] shadow-[var(--shadow-button)] text-[var(--ink-10)] transition-[transform,scale,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:text-[var(--ink-12)] active:scale-[0.97] shadow-[var(--shadow-button)]"
            aria-label="Sign in to download"
            title="Sign in to download"
          >
            <UIcon name="i-lucide-log-in" class="size-4" />
          </RouterLink>
        </div>
      </div>

      <p
        v-if="resource.description"
        class="mt-2.5 line-clamp-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
      >
        {{ resource.description }}
      </p>
          <p
            v-if="savedBadge"
            class="mt-1 flex items-center gap-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]"
          >
            <UIcon name="i-lucide-bookmark-check" class="size-3" />
            {{ savedBadge }}
          </p>
      <p v-else class="mt-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
        No description yet. The title and tags are the only guide.
      </p>

      <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-[length:var(--text-body)] leading-[var(--leading-body)]">
        <span
          class="tone inline-flex h-[var(--badge-h)] items-center rounded-full bg-[var(--root-ink-3)] px-2.5 text-[length:var(--text-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)]"
        >
          {{ resource.category }}
        </span>
        <span
          v-if="resource.courseCode"
          class="tone tnum inline-flex h-[var(--badge-h)] items-center rounded-full bg-[var(--surface-top)] px-2.5 text-[length:var(--text-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)]"
        >
          {{ resource.courseCode }}
        </span>
        <TagList v-if="resource.tags.length" :tags="resource.tags" prefix="#" />
      </div>

      <div
        class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        :class="compact ? '' : 'border-t border-[color:var(--line)] pt-3.5'"
      >
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <span class="flex min-w-0 items-center gap-2">
            <UserAvatar :name="resource.uploader.fullName" :avatar-url="resource.uploader.avatarUrl" :size="20" tone="ink" />
            <RouterLink
              :to="`/users/${resource.uploader.id}`"
              class="truncate text-[var(--ink-11)] transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:text-[var(--ink-12)]"
            >
              {{ resource.uploader.fullName }}
            </RouterLink>
          </span>
          <span class="flex items-center gap-1.5" :title="`${resource._count.downloads} downloads`">
            <UIcon name="i-lucide-download" class="size-3.5" />
            <span class="tnum">{{ resource._count.downloads }}</span>
          </span>
          <span class="flex items-center gap-1.5" :title="`${resource._count.bookmarks} bookmarks`">
            <UIcon name="i-lucide-bookmark" class="size-3.5" />
            <span class="tnum">{{ resource._count.bookmarks }}</span>
          </span>
        </div>
        <RelativeTime :value="resource.createdAt" mode="relative" />
      </div>
    </div>
  </article>
</template>
