<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ROLE_RANK, type WorkspaceMessage, type WorkspaceRole } from '@/lib/workspaces-api'

/**
 * The room's roster preview (06-workspaces.md §Page 3 right rail). For a member the
 * roster is real; for a non-member of a public group the server returns `[]`, which
 * is rendered as "Members hidden" — never as "0 members".
 */
const props = defineProps<{
  members: { userId: string; role: WorkspaceRole; joinedAt: string; user: { fullName: string; avatarUrl: string | null } }[]
  isMember: boolean
  memberCount: number
  viewerRole: WorkspaceRole | null
  membersHref: string
  /** Newest message per member, so the roster says who spoke last and when. */
  lastSpoke: Record<string, WorkspaceMessage>
}>()

const emit = defineEmits<{ open: [] }>()

const ordered = computed(() =>
  [...props.members].sort((a, b) =>
    ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.joinedAt.localeCompare(b.joinedAt),
  ),
)

const shown = computed(() => ordered.value.slice(0, 8))

const roleWord = (role: WorkspaceRole) => (role === 'OWNER' ? 'Owner' : role === 'ADMIN' ? 'Admin' : '')

const rosterLabel = computed(() => {
  if (!props.isMember) return `${props.memberCount} ${props.memberCount === 1 ? 'member' : 'members'} in this group`
  return 'Members'
})
</script>

<template>
  <aside class="roster" aria-labelledby="roster-title">
    <div class="roster-head">
      <h2 id="roster-title" class="title">{{ rosterLabel }}</h2>
      <RouterLink v-if="isMember" :to="membersHref" class="manage">
        Manage
        <UIcon name="i-lucide-arrow-right" class="size-3" />
      </RouterLink>
    </div>

    <!-- Members only: the server sends the roster. Non-members get []. -->
    <ul v-if="isMember && shown.length" class="people">
      <li v-for="member in shown" :key="member.userId" class="person">
        <UserAvatar
          :name="member.user.fullName"
          :avatar-url="member.user.avatarUrl"
          :size="28"
          :tone="member.role === 'OWNER' ? 'accent' : 'ink'"
        />
        <div class="who">
          <span class="name">{{ member.user.fullName }}</span>
          <span v-if="lastSpoke[member.userId]" class="last">
            <RelativeTime :value="lastSpoke[member.userId]!.createdAt" mode="relative" />
          </span>
          <span v-else class="last">Not yet spoken</span>
        </div>
        <span v-if="roleWord(member.role)" class="role" :class="`r-${member.role.toLowerCase()}`">{{ roleWord(member.role) }}</span>
      </li>
      <li v-if="members.length > shown.length" class="more">
        <RouterLink :to="membersHref" class="more-link">
          <span class="tnum">+{{ members.length - shown.length }}</span> more
        </RouterLink>
      </li>
    </ul>

    <div v-else-if="isMember" class="empty-roster">
      <p>The roster could not be read yet.</p>
      <button type="button" class="link" @click="emit('open')">Try again</button>
    </div>

    <div v-else class="hidden-roster">
      <UIcon name="i-lucide-eye-off" class="size-4 text-[var(--ink-9)]" />
      <p>
        Members hidden until you join. <span class="tnum">{{ memberCount }}</span>
        {{ memberCount === 1 ? 'person is' : 'people are' }} in this group.
      </p>
    </div>

    <div v-if="viewerRole" class="your-role">
      <span class="label">Your role</span>
      <span class="value">{{ viewerRole === 'OWNER' ? 'Owner' : viewerRole === 'ADMIN' ? 'Admin' : 'Member' }}</span>
    </div>

    <p class="stamp">
      <UIcon name="i-lucide-clock" class="size-3" />
      Times in Asia/Kuala Lumpur
    </p>
  </aside>
</template>

<style scoped>
.roster {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 14px 16px;
  border: 0.5px solid var(--line);
  border-radius: var(--radius-container);
  background: var(--surface-top);
  box-shadow: var(--shadow-panel);
}

.roster-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.title {
  font-size: 15px;
  line-height: 16px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-10);
}

.manage {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 15px;
  color: var(--ink-11);
  text-decoration: none;
}

.manage:hover {
  color: var(--ink-12);
}

.people {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.person {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  border-radius: var(--radius-control);
}

.person:hover {
  background: var(--ink-2);
}

.who {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.name {
  font-size: 16px;
  line-height: 17px;
  color: var(--ink-12);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.last {
  font-size: 14px;
  line-height: 14px;
  color: var(--ink-10);
}

.role {
  font-size: 13px;
  line-height: 16px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 0 6px;
  border-radius: 999px;
}

.r-owner {
  background: var(--accent);
  color: var(--on-accent);
}

.r-admin {
  background: var(--accent-wash);
  color: var(--accent-ink);
}

.more {
  padding: 2px 4px 0;
}

.more-link {
  font-size: 15px;
  color: var(--ink-11);
  text-decoration: none;
}

.more-link:hover {
  color: var(--accent-ink);
}

.empty-roster,
.hidden-roster {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-radius: var(--radius-control);
  background: var(--ink-2);
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-11);
}

.hidden-roster {
  flex-direction: row;
  align-items: flex-start;
  gap: 8px;
}

.link {
  align-self: flex-start;
  font-size: 15px;
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.your-role {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 0.5px solid var(--line);
  padding-top: 10px;
  font-size: 15px;
}

.label {
  color: var(--ink-10);
}

.value {
  color: var(--ink-12);
  font-weight: 600;
}

.stamp {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  font-size: 14px;
  line-height: 15px;
  color: var(--ink-9);
}
</style>
