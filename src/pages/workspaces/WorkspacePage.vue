<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ChannelChat from '@/components/workspaces/ChannelChat.vue'
import ReportDialog from '@/components/moderation/ReportDialog.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import RosterPanel from '@/components/workspaces/RosterPanel.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import { describeActivity } from '@/lib/workspace-query'
import {
  workspacesApi,
  workspacePermissions,
  type WorkspaceActivityEntry,
  type WorkspaceDetail,
  type WorkspaceMessage,
} from '@/lib/workspaces-api'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * 06-workspaces.md §Page 3 — the room. Chat, roster and the record are four
 * leaves of one manual: the fore-edge tabs navigate, the plane holds the chat.
 * A 404 is deliberate non-disclosure and renders as not-found, never as
 * "forbidden" (private groups of others answer 404; so does a revoked member).
 */
const route = useRoute()
const me = useMeStore()
const personalization = usePersonalizationStore()

const id = computed(() => String(route.params.id ?? ''))

const workspace = ref<WorkspaceDetail | null>(null)
const activity = ref<WorkspaceActivityEntry[]>([])
const activityLoading = ref(false)
const activityFailed = ref(false)
const lastSpoke = ref<Record<string, WorkspaceMessage>>({})

const loading = ref(true)
const failed = ref(false)
const failureMessage = ref('')
const notFound = ref(false)
const revoked = ref(false)
const joining = ref(false)
const joinError = ref('')
const reportOpen = ref(false)

const can = computed(() => workspacePermissions(workspace.value?.viewerRole ?? null, workspace.value?.isLocked ?? false))
const isMember = computed(() => Boolean(workspace.value?.viewerIsMember))
const canJoin = computed(
  () => Boolean(workspace.value && !workspace.value.viewerIsMember && workspace.value.visibility === 'PUBLIC' && !workspace.value.isLocked),
)

const tabs = computed(() => {
  const base = `/workspaces/${id.value}`
  const items = [
    { key: 'chat', label: 'Chat', to: base, icon: 'i-lucide-message-circle' },
    { key: 'members', label: 'Members', to: `${base}/members`, icon: 'i-lucide-users' },
    { key: 'activity', label: 'Activity', to: `${base}/activity`, icon: 'i-lucide-history' },
  ]
  // Settings is owner/admin only, and the server refuses everyone else.
  if (can.value.update) items.push({ key: 'settings', label: 'Settings', to: `${base}/settings`, icon: 'i-lucide-settings-2' })
  return items
})

const activeTab = computed(() => (route.path.endsWith('/members') ? 'members' : route.path.endsWith('/activity') ? 'activity' : route.path.endsWith('/settings') ? 'settings' : 'chat'))

const roleLabel = computed(() => {
  const role = workspace.value?.viewerRole
  if (role === 'OWNER') return { text: 'Owner', tone: 'owner' as const }
  if (role === 'ADMIN') return { text: 'Admin', tone: 'admin' as const }
  if (role === 'MEMBER') return { text: 'Member', tone: 'member' as const }
  return null
})

async function load() {
  loading.value = workspace.value === null
  failed.value = false
  notFound.value = false
  failureMessage.value = ''
  try {
    const detail = await workspacesApi.detail(id.value)
    workspace.value = detail
    // `viewerIsMember` is read from `viewerRole` by `readDetail`; only a non-member
    // gets an empty roster and the "join" preview (06-workspaces.md §Page 3).
    if (detail.viewerIsMember) {
      void loadActivity()
      void loadLastSpoke()
    } else {
      activity.value = []
    }
  } catch (error) {
    workspace.value = null
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      notFound.value = true
    } else {
      failed.value = true
      failureMessage.value =
        error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The group could not be opened. Try again.'
    }
  } finally {
    loading.value = false
  }
}

/** The record is a preview on this page; the full history has its own page. */
async function loadActivity() {
  if (!workspace.value?.viewerIsMember) return
  activityLoading.value = true
  activityFailed.value = false
  try {
    const page = await workspacesApi.activity(id.value, 1, 6 as number)
    activity.value = page.data
  } catch {
    activityFailed.value = true
  } finally {
    activityLoading.value = false
  }
}

/** Who spoke last, for the roster: one page of the tail is enough. */
async function loadLastSpoke() {
  if (!workspace.value?.viewerIsMember) return
  try {
    const page = await workspacesApi.messages(id.value, { limit: 50, order: 'desc' })
    const map: Record<string, WorkspaceMessage> = {}
    for (const message of page.data) {
      if (!map[message.sender.id]) map[message.sender.id] = message
    }
    lastSpoke.value = map
  } catch {
    lastSpoke.value = {}
  }
}

async function join() {
  if (joining.value) return
  joining.value = true
  joinError.value = ''
  try {
    const detail = await workspacesApi.join(id.value)
    workspace.value = detail
    personalization.invalidate()
    void loadActivity()
    void loadLastSpoke()
  } catch (error) {
    joinError.value =
      error instanceof ApiError
        ? error.status === 403
          ? 'This group is locked and cannot be joined right now.'
          : error.status === 400
            ? error.message
            : error.status === 404
              ? 'This group is no longer available to join.'
              : error.message
        : 'Could not join. Try again.'
  } finally {
    joining.value = false
  }
}

/** `workspace:revoked` and a 404 both mean the same thing: access is gone. */
function onRevoked() {
  revoked.value = true
  workspace.value = null
}

/** A public preview never renders chat history; only a member's room fetches it. */
const showsChat = computed(() => Boolean(workspace.value?.viewerIsMember))

const names = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}
  for (const member of workspace.value?.members ?? []) map[member.userId] = member.user.fullName
  if (me.profile) map[me.profile.id] = me.profile.fullName
  return map
})

const memberLabel = computed(() =>
  isMember.value ? ` ` : 'Members hidden until you join',
)

watch(id, () => {
  workspace.value = null
  revoked.value = false
  void load()
})

onMounted(() => {
  if (!me.profile) void me.load().catch(() => undefined)
  void load()
})

function rosterRetry() {
  void load()
}


const hasMoreActivity = computed(() => activity.value.length >= 6)
</script>

<template>
  <div class="room-shell">
    <!-- The room page only ever hosts a room; /workspaces/new is its own route -->
    <div v-if="loading" class="room-loading" aria-busy="true" aria-live="polite">
      <div class="sk h-4 w-40"></div>
      <div class="mt-4 grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div class="tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
          <div v-for="n in 6" :key="n" class="flex gap-3">
            <div class="sk size-8 shrink-0 rounded-full"></div>
            <div class="min-w-0 flex-1 space-y-2">
              <div class="sk h-3 w-24"></div>
              <div class="sk h-3.5" :class="n % 2 ? 'w-4/5' : 'w-3/5'"></div>
            </div>
          </div>
        </div>
        <div class="tone tcard hidden h-72 rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)] lg:block"></div>
      </div>
    </div>
    <!-- A revoked member or an unknown/foreign id: the pane is removed, never left half-open -->
    <div v-else-if="revoked || notFound" class="room-state">
      <span class="state-icon"><UIcon :name="revoked ? 'i-lucide-door-closed' : 'i-lucide-search-x'" class="size-5" /></span>
      <h1>{{ revoked ? 'You no longer have access to this group' : 'Group not found' }}</h1>
      <p v-if="revoked">
        Your membership was removed, so the conversation is closed. Anything the group still holds is theirs; ask an
        admin to add you again.
      </p>
      <p v-else>
        This group does not exist, or it is private and you are not a member. Private groups are never listed to
        anyone outside them.
      </p>
      <RouterLink to="/workspaces" class="state-link">
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        Back to groups
      </RouterLink>
    </div>

    <ErrorState v-else-if="failed" title="The group could not be opened" :message="failureMessage" @retry="load" />

    <template v-else-if="workspace">
      <!-- Room head: one bar — where you are, what this room is, the one action allowed -->
      <header class="room-top">
        <div class="room-bar">
          <div class="room-bar-id">
            <RouterLink to="/workspaces" class="crumb-link">Groups</RouterLink>
            <UIcon name="i-lucide-chevron-right" class="crumb-sep size-3.5 text-[var(--ink-9)]" aria-hidden="true" />
            <h1 class="room-title">{{ workspace.name }}</h1>
            <span class="members-chip tnum" :title="memberLabel">
              <UIcon name="i-lucide-users" class="size-3" aria-hidden="true" />
              {{ isMember ? workspace._count.members : "—" }}
              <span class="sr-only">{{ isMember ? (workspace._count.members === 1 ? "member" : "members") : "members hidden" }}</span>
            </span>

            <span class="title-meta">
              <span v-if="roleLabel" class="role-chip" :class="`role-${roleLabel.tone}`">{{ roleLabel.text }}</span>
              <span v-if="workspace.courseCode" class="font-mono text-[13px] text-[var(--ink-11)]">{{ workspace.courseCode }}</span>
              <span class="visibility">
                <UIcon :name="workspace.visibility === 'PRIVATE' ? 'i-lucide-lock' : 'i-lucide-globe'" class="size-3" />
                {{ workspace.visibility === 'PRIVATE' ? 'Private' : 'Public' }}
              </span>
              <span v-if="workspace.isLocked" class="lock-chip">
                <UIcon name="i-lucide-lock" class="size-3" />
                Read-only
              </span>
            </span>
          </div>

          <div class="title-actions">
            <button v-if="canJoin" type="button" class="join-button" :disabled="joining" @click="join">
              <UIcon v-if="joining" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              <UIcon v-else name="i-lucide-log-in" class="size-4" />
              {{ joining ? 'Joining…' : 'Join group' }}
            </button>
            <button type="button" class="ghost-button" @click="reportOpen = true">
              <UIcon name="i-lucide-flag" class="size-3.5" />
              <span class="hidden sm:inline">Report</span>
            </button>
            <!--
              12-reports.md §Call sites — a group's report is filed from this bar,
              so the record of it is one step away from here too. A link, not a
              button: it opens another page, it does not act on this one.
            -->
            <RouterLink to="/reports" class="record-link" aria-label="Your reports" title="What you have reported">
              <UIcon name="i-lucide-inbox" class="size-3.5" />
              <span class="hidden sm:inline" aria-hidden="true">Your reports</span>
            </RouterLink>
          </div>
        </div>

        <p v-if="joinError" class="join-error" role="alert">{{ joinError }}</p>

        <!-- Fore-edge tabs: four leaves of the same room -->
        <nav class="fore-edge" aria-label="Group sections">
          <RouterLink
            v-for="tab in tabs"
            :key="tab.key"
            :to="tab.to"
            class="fore-tab"
            :class="activeTab === tab.key ? 'is-on' : ''"
            :aria-current="activeTab === tab.key ? 'page' : undefined"
          >
            <span class="tab-label">{{ tab.label }}</span>
            <span v-if="tab.key === 'members' && isMember" class="tnum tab-count">{{ workspace._count.members }}</span>
          </RouterLink>
        </nav>
      </header>

      <div class="room-grid">
        <div class="plane">
          <!-- The room's leaves: chat, members, activity and settings share one plane -->
          <template v-if="activeTab === 'chat'">
            <!-- A member's room: the chat owns its scroll region so the composer pins -->
            <ChannelChat v-if="showsChat" :workspace="workspace" :names="names" @revoked="onRevoked" />

            <!-- A non-member of a public group: the group's facts, then the way in -->
              <div v-else class="preview">
              <div class="preview-body">
                <p class="preview-kicker">Public group</p>
                <h2>{{ workspace.name }}</h2>
                <p class="preview-desc">{{ workspace.description }}</p>

                <dl class="preview-facts">
                  <div>
                    <dt>Members</dt>
                    <dd class="tnum">{{ workspace._count.members }}</dd>
                  </div>
                  <div v-if="workspace.courseCode">
                    <dt>Course</dt>
                    <dd class="font-mono text-[14px]">{{ workspace.courseCode }}</dd>
                  </div>
                  <div>
                    <dt>Created</dt>
                    <dd><RelativeTime :value="workspace.createdAt" mode="absolute" /></dd>
                  </div>
                </dl>

                <div v-if="workspace.tags.length" class="preview-tags">
                  <TagList :tags="workspace.tags" />
                </div>

                <p class="preview-owner">
                  Started by
                  <UserAvatar :name="workspace.owner.fullName" :avatar-url="workspace.owner.avatarUrl" :size="20" tone="ink" class="inline-grid align-[-5px]" />
                  <span>{{ workspace.owner.fullName }}</span>
                </p>

                <div class="preview-actions">
                  <button v-if="canJoin" type="button" class="join-button" :disabled="joining" @click="join">
                    <UIcon v-if="joining" name="i-lucide-loader-circle" class="size-4 animate-spin" />
                    <UIcon v-else name="i-lucide-log-in" class="size-4" />
                    {{ joining ? 'Joining…' : 'Join group' }}
                  </button>
                  <p v-else-if="workspace.isLocked" class="preview-note">
                    <UIcon name="i-lucide-lock" class="size-3.5" />
                    An admin locked this group, so it cannot be joined right now.
                  </p>
                  <p v-else class="preview-note">
                    This group is invite only. An owner or admin has to add you before you can read it.
                  </p>
                </div>
                <p v-if="joinError" class="preview-note is-error" role="alert">{{ joinError }}</p>
              </div>
                <p class="preview-stamp">
                  The conversation opens from the start once you join. Members hidden until then.
                </p>
              </div>
          </template>
          <RouterView v-else />
        </div>

        <aside class="right-rail">
          <RosterPanel
            :members="workspace.members"
            :is-member="isMember"
            :member-count="workspace._count.members"
            :viewer-role="workspace.viewerRole"
            :members-href="`/workspaces/${id}/members`"
            :last-spoke="lastSpoke"
            @open="rosterRetry"
          />

          <section class="activity-card" aria-labelledby="activity-preview">
            <div class="activity-head">
              <h2 id="activity-preview">Recent activity</h2>
              <RouterLink v-if="isMember" :to="`/workspaces/${id}/activity`" class="see-all">All</RouterLink>
            </div>

            <p v-if="!isMember" class="rail-quiet">The record opens once you are a member.</p>
            <div v-else-if="activityLoading" class="space-y-3" aria-busy="true">
              <div v-for="n in 3" :key="n" class="h-3.5 animate-pulse rounded-[3px] bg-[var(--ink-3)]" :class="n === 2 ? 'w-4/5' : 'w-full'"></div>
            </div>
            <p v-else-if="activityFailed" class="rail-quiet">The record could not be read.</p>
            <p v-else-if="!activity.length" class="rail-quiet">Nothing has happened here yet.</p>
            <ol v-else class="activity-list">
              <li v-for="entry in activity" :key="entry.id" class="activity-line">
                <UserAvatar :name="entry.actor?.fullName ?? 'Removed account'" :avatar-url="entry.actor?.avatarUrl" :size="20" tone="ink" />
                <div class="min-w-0">
                  <p>
                    <span class="actor">{{ entry.actor?.fullName ?? 'A former member' }}</span>
                    {{ describeActivity(entry.type, entry.metadata).template }}
                  </p>
                  <RelativeTime :value="entry.createdAt" mode="relative" class="activity-when" />
                </div>
              </li>
            </ol>
            <RouterLink v-if="isMember && hasMoreActivity" :to="`/workspaces/${id}/activity`" class="activity-more">
              Open the record
              <UIcon name="i-lucide-arrow-right" class="size-3" />
            </RouterLink>
          </section>
        </aside>
      </div>

      <ReportDialog v-model:open="reportOpen" target-type="WORKSPACE" :target-id="workspace.id" :target-label="workspace.name" />
    </template>
  </div>
</template>

<style scoped>
.room-shell {
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* Never wider than the page frame, whatever the viewport does. */
  max-width: 100%;
  /* Fill the shell between the header and the page padding, so the chat can own its scroll. */
  height: calc(100dvh - 3.25rem - 4.5rem);
  margin-block: -0.5rem;
}

.preview {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.preview-body {
  max-width: 36rem;
  margin: 0 auto;
  padding: 40px 24px 16px;
  width: 100%;
}

.preview-kicker {
  font-size: 14px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent-ink);
}

.preview-body h2 {
  margin-top: 6px;
  font-family: var(--font-display);
  font-size: 25px;
  line-height: 29px;
  letter-spacing: -0.02em;
  color: var(--ink-12);
}

.preview-desc {
  margin-top: 8px;
  font-size: 17px;
  line-height: 23px;
  color: var(--ink-11);
  white-space: pre-line;
}

.preview-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0;
  margin-top: 20px;
  border-block: 0.5px solid var(--line);
}

.preview-facts > div {
  padding: 10px 12px 10px 0;
}

.preview-facts dt {
  font-size: 14px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-10);
}

.preview-facts dd {
  margin-top: 2px;
  font-size: 18px;
  color: var(--ink-12);
}

.preview-tags {
  margin-top: 16px;
}

.preview-owner {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 16px;
  font-size: 15px;
  color: var(--ink-10);
}

.preview-owner span {
  color: var(--ink-12);
  font-weight: 600;
}

.preview-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 22px;
}

.preview-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-11);
}

.preview-note.is-error {
  color: var(--signal);
  margin-top: 10px;
}

.preview-stamp {
  margin-top: auto;
  padding: 16px 24px 20px;
  text-align: center;
  font-size: 14px;
  line-height: 16px;
  color: var(--ink-9);
}

@media (width < 48rem) {
  .preview-body {
    padding: 24px 16px 12px;
  }

  .preview-body h2 {
    font-size: 22px;
    line-height: 26px;
  }
}

.room-loading {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.room-state {
  margin: auto;
  max-width: 30rem;
  padding: 2rem 1.25rem;
  text-align: center;
}

.state-icon {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
}

.room-state h1 {
  margin-top: 1rem;
  font-family: var(--font-display);
  font-size: 23px;
  line-height: 28px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.room-state p {
  margin-top: 0.5rem;
  font-size: 17px;
  line-height: 22px;
  color: var(--ink-11);
}

.state-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 1.25rem;
  height: 36px;
  padding-inline: 14px;
  border-radius: var(--radius-control);
  background: var(--surface-top);
  box-shadow: var(--shadow-button);
  font-size: 16px;
  font-weight: 600;
  color: var(--ink-12);
  text-decoration: none;
}

.room-top {
  flex: none;
}

/* Chip beside the name: the member count belongs to the room's identity, not its figures. */
.members-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
  font-size: 14px;
  line-height: 20px;
  align-self: center;
}

/* One room bar: where you are, what the room is, and the single action allowed. */
.room-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 48px;
  border-bottom: 0.5px solid var(--line);
}

.room-bar-id {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

.join-error {
  margin-top: 8px;
  font-size: 15px;
  line-height: 18px;
  color: var(--signal);
}

.crumb-link {
  flex: none;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
  text-decoration: none;
}

.crumb-link:hover {
  color: var(--accent-ink);
}

.room-title {
  font-family: var(--font-display);
  font-size: 23px;
  line-height: 28px;
  letter-spacing: -0.02em;
  color: var(--ink-12);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 46ch;
}

.title-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.role-chip {
  height: 18px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 14px;
  line-height: 18px;
}

.role-owner {
  background: var(--accent);
  color: var(--on-accent);
}

.role-admin {
  background: var(--accent-wash);
  color: var(--accent-ink);
}

.role-member {
  background: var(--ink-3);
  color: var(--ink-11);
}

.visibility,
.lock-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.lock-chip {
  color: var(--signal);
  font-weight: 600;
}

.title-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.join-button,
.ghost-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding-inline: 13px;
  border-radius: var(--radius-control);
  font-size: 16px;
  font-weight: 600;
  transition: background-color var(--dur-hover), transform var(--dur-hover) var(--ease-out), opacity var(--dur-hover);
}

.join-button {
  background: var(--primary-bg);
  color: var(--primary-fg);
  box-shadow: var(--shadow-primary);
}

.join-button:hover:not(:disabled) {
  background: var(--primary-hover);
}

.join-button:active:not(:disabled) {
  transform: scale(0.97);
}

.join-button:disabled {
  opacity: 0.6;
}

.ghost-button {
  background: var(--surface-top);
  color: var(--ink-11);
  box-shadow: var(--shadow-button);
}

.ghost-button:hover {
  color: var(--ink-12);
}

/* The record link beside the report action: quiet, no fill, no shadow. */
.record-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding-inline: 9px;
  border-radius: var(--radius-control);
  font-size: 16px;
  color: var(--ink-10);
  transition: background-color var(--dur-hover), color var(--dur-hover);
}

.record-link:hover {
  background: var(--ink-2);
  color: var(--ink-12);
}

/* Fore edge: the room's tabs, sitting on the plane's top edge */
.fore-edge {
  display: flex;
  gap: 2px;
  margin-top: 10px;
  padding-left: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.fore-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding-inline: 14px;
  border-radius: 8px 8px 0 0;
  background: color-mix(in oklab, var(--ink-3) 70%, var(--canvas));
  color: var(--ink-11);
  font-size: 16px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  border-bottom: 0.5px solid var(--line);
  transition: background-color var(--dur-hover), color var(--dur-hover);
}

.fore-tab:hover {
  background: var(--ink-3);
  color: var(--ink-12);
}

.fore-tab.is-on {
  background: var(--surface-top);
  color: var(--ink-12);
  box-shadow: inset 0 2px 0 var(--accent);
  border-bottom-color: transparent;
}

.tab-count {
  min-width: 18px;
  height: 18px;
  padding-inline: 5px;
  border-radius: 999px;
  background: var(--ink-3);
  font-size: 14px;
  line-height: 18px;
  text-align: center;
  color: var(--ink-11);
}

.room-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.plane {
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--line);
  border-top: 0;
  border-radius: 0 0 var(--radius-container) var(--radius-container);
  background: var(--surface-top);
  overflow: hidden;
}

.right-rail {
  display: none;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 4px;
}

.activity-card {
  border: 0.5px solid var(--line);
  border-radius: var(--radius-container);
  background: var(--surface-top);
  padding: 14px;
  box-shadow: var(--shadow-panel);
}

.activity-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.activity-head h2 {
  font-size: 15px;
  line-height: 16px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-10);
}

.see-all {
  font-size: 15px;
  color: var(--ink-11);
  text-decoration: none;
}

.see-all:hover {
  color: var(--accent-ink);
}

.rail-quiet {
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.activity-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.activity-line {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  font-size: 15px;
  line-height: 17px;
  color: var(--ink-11);
}

.actor {
  color: var(--ink-12);
  font-weight: 600;
}

.activity-when {
  display: block;
  margin-top: 1px;
  font-size: 14px;
  color: var(--ink-10);
}

.activity-more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 0.5px solid var(--line);
  width: 100%;
  font-size: 15px;
  color: var(--ink-11);
  text-decoration: none;
}

.activity-more:hover {
  color: var(--accent-ink);
}

@media (width >= 80rem) {
  .room-grid {
    grid-template-columns: minmax(0, 1fr) 17rem;
  }

  .right-rail {
    display: flex;
    padding-top: 12px;
  }
}

@media (width < 64rem) {
  .room-shell {
    height: calc(100dvh - 3.25rem - 4.5rem);
  }

  .right-rail {
    display: none;
  }
}

@media (width < 48rem) {
  /* The room owns the phone viewport: one screen for the conversation. */
  .room-shell {
    height: calc(100dvh - 3.25rem - 2rem);
    margin-block: -1rem 0;
    /* Cancel the shell's px-4 so the full-bleed room keeps the viewport width. */
    padding-inline: 1rem;
    margin-inline: -1rem;
    max-width: 100vw;
  }

  .room-top {
    padding: 8px 16px 0;
  }

  .room-title {
    font-size: 22px;
    line-height: 26px;
  }

  .fore-edge {
    margin-top: 10px;
    padding-left: 8px;
  }

  .fore-tab {
    height: 36px;
    padding-inline: 12px;
  }

  .plane {
    border-inline: 0;
    border-radius: 0;
    /* The shell goes edge to edge on a phone, so the plane must be allowed to shrink to its track. */
    min-width: 0;
  }

  .title-actions .ghost-button span {
    display: none;
  }

  /* One line of identity on a phone: the name and the count. The rest lives on desktop. */
  .room-bar {
    min-height: 44px;
    gap: 8px;
  }

  .room-bar-id {
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
  }

  .crumb-link,
  .crumb-sep,
  .record-link {
    display: none;
  }

  .room-title {
    font-size: 18px;
    line-height: 24px;
  }

  .title-meta > :not(.lock-chip) {
    display: none;
  }

  .title-meta {
    flex-wrap: nowrap;
    font-size: 13px;
  }

  .fore-edge {
    margin-top: 6px;
  }

  .fore-tab {
    height: 32px;
    padding-inline: 10px;
    font-size: 14px;
  }

  .ghost-button {
    width: 34px;
    padding: 0;
    justify-content: center;
  }
}
</style>