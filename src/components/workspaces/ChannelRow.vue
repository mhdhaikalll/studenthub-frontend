<script setup lang="ts">
import { computed } from 'vue'
import { channelNumber } from '@/lib/workspace-query'
import type { WorkspaceCard } from '@/lib/workspaces-api'

/**
 * One row of the channel index (06-workspaces.md §Page 1): a numbered room with
 * what it is (course, role), who is in it, and one action that matches the
 * server's answer — Open, Join, or the "Invite only" fact when `POST /join`
 * would 404. The member count is a chip beside the name.
 */
const props = defineProps<{
  workspace: WorkspaceCard
  index: number
  active?: boolean
  joining?: boolean
}>()

const emit = defineEmits<{ join: [workspace: WorkspaceCard] }>()

const canJoin = computed(
  () => !props.workspace.viewerIsMember && props.workspace.visibility === 'PUBLIC' && !props.workspace.isLocked,
)

const roleLabel = computed(() => {
  if (props.workspace.viewerRole === 'OWNER') return { text: 'Owner', tone: 'owner' as const }
  if (props.workspace.viewerRole === 'ADMIN') return { text: 'Admin', tone: 'admin' as const }
  if (props.workspace.viewerRole === 'MEMBER') return { text: 'Member', tone: 'member' as const }
  return null
})

/** A room the viewer is not in is shown as invite-only; the server already decided it is visible. */
const inviteOnly = computed(() => !props.workspace.viewerIsMember)


const memberLabel = computed(
  () => `${props.workspace._count.members} ${props.workspace._count.members === 1 ? 'member' : 'members'}`,
)
</script>

<template>
  <li class="row" :class="active ? 'is-active' : ''">
    <RouterLink
      :to="`/workspaces/${workspace.id}`"
      class="row-link"
      :aria-current="active ? 'page' : undefined"
      :aria-label="`Open ${workspace.name}`"
    >
      <span class="num tnum" aria-hidden="true">{{ channelNumber(index) }}</span>

      <span class="main">
        <span class="name">
          <span class="name-text">{{ workspace.name }}</span>
          <span class="members-chip tnum" :title="memberLabel">
            <UIcon name="i-lucide-users" class="size-3" aria-hidden="true" />
            {{ workspace._count.members }}
            <span class="sr-only">{{ workspace._count.members === 1 ? 'member' : 'members' }}</span>
          </span>
          <UIcon v-if="workspace.isLocked" name="i-lucide-lock" class="size-3 shrink-0 text-[var(--signal)]" aria-label="Locked" />
        </span>
        <span class="meta">
          <span v-if="workspace.courseCode" class="course">{{ workspace.courseCode }}</span>
          <span v-if="workspace.courseCode && (roleLabel || inviteOnly)" aria-hidden="true">·</span>
          <span v-if="roleLabel" class="role" :class="`role-${roleLabel.tone}`">{{ roleLabel.text }}</span>
          <span v-if="inviteOnly" class="invite">Invite only</span>
          <span v-if="workspace.description" class="desc">{{ workspace.description }}</span>
        </span>
      </span>
    </RouterLink>

    <div class="tail">
      <button
        v-if="canJoin"
        type="button"
        class="join"
        :disabled="joining"
        :aria-label="`Join ${workspace.name}`"
        @click="emit('join', workspace)"
      >
        <UIcon v-if="joining" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
        <span>{{ joining ? 'Joining' : 'Join' }}</span>
      </button>
      <RouterLink v-else :to="`/workspaces/${workspace.id}`" class="open" :aria-label="`Open ${workspace.name}`">
        <span>Open</span>
        <UIcon name="i-lucide-arrow-right" class="size-3.5" />
      </RouterLink>
    </div>
  </li>
</template>
<style scoped>
.row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  border-bottom: 0.5px solid var(--line);
  background: var(--surface-top);
  transition: background-color var(--dur-hover) ease;
}

.row:hover {
  background: color-mix(in oklab, var(--ink-2) 80%, var(--surface-top));
}

.row.is-active {
  background: var(--accent-wash);
}

/* The active room is edged in the accent: the module's one accent, spent on place. */
.row.is-active::before {
  content: '';
  position: absolute;
  inset-block: 0;
  left: 0;
  width: 3px;
  background: var(--accent);
}

.row-link {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  padding: 12px 8px 12px 16px;
  min-width: 0;
  text-decoration: none;
  color: inherit;
}

.num {
  font-size: 18px;
  line-height: 20px;
  letter-spacing: -0.02em;
  color: var(--ink-9);
  align-self: start;
  padding-top: 1px;
}

.is-active .num {
  color: var(--accent-ink);
  font-weight: 600;
}

.main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.name-text {
  font-size: 17px;
  line-height: 20px;
  font-weight: 600;
  letter-spacing: -0.005em;
  color: var(--ink-12);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The count is a chip beside the name, not a column: it reads as one fact with the room. */
.members-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--ink-3) 70%, transparent);
  color: var(--ink-11);
  font-size: 14px;
  line-height: 18px;
  font-weight: 500;
}

.is-active .members-chip {
  background: color-mix(in oklab, var(--surface-top) 80%, transparent);
  color: var(--accent-ink);
}

.meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 15px;
  line-height: 16px;
  color: var(--ink-10);
}

.course {
  font-family: var(--font-mono);
  font-size: 14px;
  color: var(--ink-11);
  flex: none;
}

.role {
  flex: none;
  padding: 0 6px;
  height: 18px;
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

.invite {
  flex: none;
  padding: 0 6px;
  height: 18px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
  font-size: 14px;
  line-height: 18px;
}

.desc {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-10);
}

.desc::before {
  content: '·';
  margin-right: 6px;
  color: var(--ink-8);
}

.tail {
  display: flex;
  align-items: center;
  padding-right: 12px;
}

.join,
.open {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  transition: background-color var(--dur-hover), color var(--dur-hover), transform var(--dur-hover) var(--ease-out);
}

.join {
  background: var(--primary-bg);
  color: var(--primary-fg);
}

.join:hover:not(:disabled) {
  background: var(--primary-hover);
}

.join:active:not(:disabled) {
  transform: scale(0.97);
}

.join:disabled {
  opacity: 0.6;
}

.open {
  color: var(--ink-11);
}

.open:hover {
  background: var(--ink-3);
  color: var(--ink-12);
}

.is-active .open {
  color: var(--accent-ink);
}

@media (width < 64rem) {
  .row-link {
    grid-template-columns: 30px minmax(0, 1fr);
    gap: 10px;
    padding: 11px 4px 11px 13px;
  }

  .tail {
    padding-right: 8px;
  }
}

@media (width < 48rem) {
  /* Phone: one 64px row, with the count chip beside the name and the action on the right. */
  .row-link {
    padding: 12px 6px 12px 12px;
  }

  .desc {
    display: none;
  }

  .join,
  .open {
    height: 32px;
    padding: 0 12px;
  }

  .open span {
    display: none;
  }
}
</style>
