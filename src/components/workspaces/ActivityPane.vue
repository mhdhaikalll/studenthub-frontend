<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import { describeActivity } from '@/lib/workspace-query'
import {
  workspacesApi,
  type WorkspaceActivityEntry,
  type WorkspaceDetail,
  type WorkspaceRole,
} from '@/lib/workspaces-api'

/**
 * 06-workspaces.md §Page 5 — the record. Append-only, newest first, offset
 * paginated, members only. `metadata` has no fixed shape: known keys are rendered,
 * everything else falls back to a plain sentence rather than being invented.
 */
const props = defineProps<{ workspace: WorkspaceDetail }>()

const PAGE = 20

const entries = ref<WorkspaceActivityEntry[]>([])
const meta = ref<{ page: number; limit: number; total: number; totalPages: number } | null>(null)
const page = ref(1)
const loading = ref(true)
const failed = ref(false)
const failureMessage = ref('')

const names = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const member of props.workspace.members) map[member.userId] = member.user.fullName
  return map
})

/** The event's mark: what kind of change the line reports, not who made it. */
function mark(type: WorkspaceActivityEntry['type']): { icon: string; tone: string } {
  switch (type) {
    case 'WORKSPACE_CREATED':
      return { icon: 'i-lucide-flag', tone: 'accent' }
    case 'WORKSPACE_UPDATED':
      return { icon: 'i-lucide-pencil', tone: 'ink' }
    case 'MEMBER_ADDED':
    case 'MEMBER_JOINED':
      return { icon: 'i-lucide-user-plus', tone: 'accent' }
    case 'MEMBER_LEFT':
    case 'MEMBER_REMOVED':
      return { icon: 'i-lucide-user-minus', tone: 'warn' }
    case 'ROLE_CHANGED':
      return { icon: 'i-lucide-shield-check', tone: 'ink' }
    case 'OWNERSHIP_TRANSFERRED':
      return { icon: 'i-lucide-crown', tone: 'accent' }
    default:
      return { icon: 'i-lucide-circle', tone: 'ink' }
  }
}

/** A subject named in metadata is shown by name when the roster knows it. */
function subject(fact: ReturnType<typeof describeActivity>): string | null {
  const detail = fact.detail
  if (!detail) return null
  const known = names.value[detail]
  if (known) return known
  const hit = Object.entries(names.value).find(([id]) => id.startsWith(detail.replace('…', '')))
  return hit ? hit[1] : detail
}

function roleWord(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const role = value.toUpperCase() as WorkspaceRole
  return role === 'OWNER' ? 'owner' : role === 'ADMIN' ? 'admin' : role === 'MEMBER' ? 'member' : null
}

async function load() {
  loading.value = entries.value.length === 0
  failed.value = false
  failureMessage.value = ''
  try {
    const result = await workspacesApi.activity(props.workspace.id, page.value, PAGE)
    entries.value = result.data
    meta.value = result.meta
  } catch (error) {
    failed.value = true
    entries.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 404
        ? 'This record is not available to you.'
        : 'The record could not be read. Try again.'
  } finally {
    loading.value = false
  }
}

function goToPage(next: number) {
  page.value = next
  void load()
}

onMounted(() => void load())

defineExpose({ reload: load })
</script>

<template>
  <div class="record">
    <header class="record-head">
      <div>
        <h2 class="record-title">Activity</h2>
        <p class="record-meta">
          Everything that happened here, newest first. Entries are kept — nothing is edited or deleted.
        </p>
      </div>
      <span v-if="meta" class="record-count tnum">{{ meta.total }} {{ meta.total === 1 ? 'entry' : 'entries' }}</span>
    </header>

    <div v-if="loading" class="skeleton" aria-busy="true">
      <div v-for="n in 6" :key="n" class="skeleton-row">
        <div class="size-6 animate-pulse rounded-full bg-[var(--ink-3)]"></div>
        <div class="h-3.5 flex-1 animate-pulse rounded-[3px] bg-[var(--ink-3)]" :class="n % 3 ? 'max-w-[60%]' : 'max-w-[40%]'"></div>
      </div>
    </div>

    <ErrorState v-else-if="failed" title="The record could not be read" :message="failureMessage" @retry="load" />

    <EmptyState
      v-else-if="!entries.length"
      icon="i-lucide-history"
      title="Nothing recorded yet"
      description="Joining, adding members, role changes and edits will appear here in order."
    />

    <ol v-else class="timeline">
      <li v-for="entry in entries" :key="entry.id" class="entry">
        <span class="mark" :class="`mark-${mark(entry.type).tone}`">
          <UIcon :name="mark(entry.type).icon" class="size-3" />
        </span>
        <div class="entry-body">
          <p class="entry-line">
            <span class="actor">
              <UserAvatar
                :name="entry.actor?.fullName ?? 'Removed account'"
                :avatar-url="entry.actor?.avatarUrl"
                :size="16"
                class="inline-avatar"
              />
              {{ entry.actor?.fullName ?? 'A former member' }}
            </span>
            {{ describeActivity(entry.type, entry.metadata).template }}
            <span v-if="subject(describeActivity(entry.type, entry.metadata))" class="subject">
              {{ subject(describeActivity(entry.type, entry.metadata)) }}
            </span>
            <span v-if="roleWord(entry.metadata?.role)" class="subject">{{ roleWord(entry.metadata?.role) }}</span>
          </p>
          <ul v-if="describeActivity(entry.type, entry.metadata).fields?.length" class="fields">
            <li v-for="field in describeActivity(entry.type, entry.metadata).fields" :key="field.label">
              <span class="field-label">{{ field.label }}</span>
              <span>{{ field.value }}</span>
            </li>
          </ul>
          <RelativeTime :value="entry.createdAt" mode="absolute" class="entry-time" />
        </div>
      </li>
    </ol>

    <PaginationBar v-if="meta" :meta="meta" :model-value="page" label="Activity pages" class="mt-4" @update:model-value="goToPage" />
  </div>
</template>

<style scoped>
.record {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  padding: 16px;
}

.record-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 0.5px solid var(--line);
}

.record-title {
  font-family: var(--font-display);
  font-size: 21px;
  line-height: 24px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.record-meta {
  margin-top: 2px;
  max-width: 60ch;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.record-count {
  flex: none;
  font-size: 15px;
  color: var(--ink-10);
}

.skeleton {
  margin-top: 8px;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 0.5px solid var(--line);
}

/* A ruled timeline: the mark hangs off a hairline, the entry reads as one sentence */
.timeline {
  position: relative;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.entry {
  position: relative;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 0;
  border-bottom: 0.5px solid var(--line);
}

.mark {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  margin-top: 1px;
}

.mark-accent {
  background: var(--accent-wash);
  color: var(--accent-ink);
}

.mark-ink {
  background: var(--ink-3);
  color: var(--ink-11);
}

.mark-warn {
  background: var(--warn-wash);
  color: var(--warn-ink);
}

.entry-line {
  font-size: 16px;
  line-height: 20px;
  color: var(--ink-11);
}

.actor {
  color: var(--ink-12);
  font-weight: 600;
}

.subject {
  margin-left: 2px;
  color: var(--ink-12);
  font-weight: 600;
  font-family: var(--font-mono);
  font-size: 15px;
}

.inline-avatar {
  display: inline-grid;
  vertical-align: -3px;
  margin-right: 2px;
}

.fields {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  font-size: 15px;
}

.field-label {
  margin-right: 6px;
  color: var(--ink-10);
}

.entry-time {
  display: block;
  margin-top: 2px;
  font-size: 14px;
  line-height: 16px;
  color: var(--ink-10);
}

@media (width < 48rem) {
  .record {
    padding: 14px;
  }

  .record-count {
    display: none;
  }
}
</style>
