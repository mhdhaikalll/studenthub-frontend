<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import {
  WORKSPACE_LIMITS,
  outranks,
  workspacesApi,
  type AssignableRole,
  type WorkspaceDetail,
  type WorkspaceMember,
  type WorkspaceRole,
} from '@/lib/workspaces-api'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * 06-workspaces.md §Page 4 — the roster, ordered OWNER → ADMIN → MEMBER then join
 * order by the server. The UI hides what the server would refuse (an admin cannot
 * touch a peer admin; only the owner grants ADMIN), and states the limits before
 * they are hit: 200 members, 10 admins, the owner must transfer or delete.
 */
const props = defineProps<{ workspace: WorkspaceDetail }>()

const emit = defineEmits<{ changed: [] }>()

const me = useMeStore()
const personalization = usePersonalizationStore()

const roster = ref<WorkspaceMember[]>([...props.workspace.members])
const loading = ref(false)
const failed = ref(false)
const failureMessage = ref('')

/** 'add' asks a userId; no user-search endpoint exists, so the field is explicit. */
const addOpen = ref(false)
const addId = ref('')
const adding = ref(false)
const addError = ref('')

const busyId = ref<string | null>(null)
const roleError = ref('')
const removeTarget = ref<WorkspaceMember | null>(null)
const removing = ref(false)
const removeError = ref('')

const transferOpen = ref(false)
const transferTarget = ref<string>('')
const transferError = ref('')
const transferring = ref(false)

const viewerRole = computed<WorkspaceRole | null>(() => props.workspace.viewerRole)
const isOwner = computed(() => viewerRole.value === 'OWNER')
const canAdd = computed(() => viewerRole.value === 'OWNER' || viewerRole.value === 'ADMIN')
const myId = computed(() => me.profile?.id ?? null)

const countsComputed = computed(() => ({
  owner: roster.value.filter((member) => member.role === 'OWNER').length,
  admin: roster.value.filter((member) => member.role === 'ADMIN').length,
  member: roster.value.filter((member) => member.role === 'MEMBER').length,
}))

/** Only the owner may change a role, and only below their own rank. */
function canChangeRole(member: WorkspaceMember): boolean {
  return isOwner.value && member.role !== 'OWNER' && member.userId !== myId.value
}

/** Removal follows `canActOn`: strictly higher rank, or self-leave when not the owner. */
function canRemove(member: WorkspaceMember): boolean {
  if (!viewerRole.value) return false
  if (member.role === 'OWNER') return false
  if (member.userId === myId.value) return true
  return outranks(viewerRole.value, member.role)
}

const self = computed(() => roster.value.find((member) => member.userId === myId.value) ?? null)
const adminsFull = computed(() => countsComputed.value.admin >= WORKSPACE_LIMITS.admins)
const membersFull = computed(() => roster.value.length >= WORKSPACE_LIMITS.members)

const transferCandidates = computed(() => roster.value.filter((member) => member.role !== 'OWNER'))

async function refresh() {
  loading.value = roster.value.length === 0
  failed.value = false
  try {
    roster.value = await workspacesApi.members(props.workspace.id)
    emit('changed')
  } catch (error) {
    failed.value = true
    failureMessage.value =
      error instanceof ApiError && error.status === 404
        ? 'This group is no longer available to you.'
        : 'The roster could not be read. Try again.'
  } finally {
    loading.value = false
  }
}

async function addMember() {
  const userId = addId.value.trim()
  if (!userId || adding.value) return
  adding.value = true
  addError.value = ''
  try {
    roster.value = await workspacesApi.addMember(props.workspace.id, userId)
    addId.value = ''
    addOpen.value = false
    emit('changed')
  } catch (error) {
    if (error instanceof ApiError) {
      addError.value =
        error.status === 409
          ? 'That student is already a member.'
          : error.status === 404
            ? 'No student with that user ID, or they cannot be added.'
            : error.status === 400
              ? error.message
              : error.status === 403
                ? 'Only an owner or admin can add members.'
                : error.message
    } else {
      addError.value = 'The member was not added. Try again.'
    }
  } finally {
    adding.value = false
  }
}

async function setRole(member: WorkspaceMember, role: AssignableRole) {
  if (busyId.value) return
  busyId.value = member.userId
  roleError.value = ''
  try {
    roster.value = await workspacesApi.changeRole(props.workspace.id, member.userId, role)
    emit('changed')
  } catch (error) {
    roleError.value =
      error instanceof ApiError
        ? error.status === 400
          ? error.message
          : error.status === 403
            ? 'Only the owner can change roles.'
            : error.message
        : 'The role was not changed. Try again.'
  } finally {
    busyId.value = null
  }
}

function askRemove(member: WorkspaceMember) {
  removeTarget.value = member
  removeError.value = ''
}

async function confirmRemove() {
  const member = removeTarget.value
  if (!member || removing.value) return
  removing.value = true
  removeError.value = ''
  const leaving = member.userId === myId.value
  try {
    await workspacesApi.removeMember(props.workspace.id, member.userId)
    removeTarget.value = null
    if (leaving) {
      personalization.invalidate()
      // Self-leave needs a real navigation; the room is no longer ours.
      window.location.assign('/workspaces')
      return
    }
    await refresh()
  } catch (error) {
    removeError.value =
      error instanceof ApiError
        ? error.status === 403
          ? error.message
          : error.status === 404
            ? 'That member is no longer in this group.'
            : error.message
        : 'The member was not removed. Try again.'
  } finally {
    removing.value = false
  }
}

async function confirmTransfer() {
  if (!transferTarget.value || transferring.value) return
  transferring.value = true
  transferError.value = ''
  try {
    await workspacesApi.transfer(props.workspace.id, transferTarget.value)
    transferOpen.value = false
    transferTarget.value = ''
    // Roles changed for the whole room: the page must refetch before it trusts flags.
    emit('changed')
    await refresh()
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

onMounted(() => {
  if (!me.profile) void me.load().catch(() => undefined)
  if (props.workspace.members.length === 0) void refresh()
})

const roleName = (role: WorkspaceRole) => (role === 'OWNER' ? 'Owner' : role === 'ADMIN' ? 'Admin' : 'Member')
</script>

<template>
  <div class="roster-page">
    <header class="rp-head">
      <div class="min-w-0">
        <h2 class="rp-title">Members</h2>
        <p class="rp-meta tnum">
          {{ roster.length }} of {{ WORKSPACE_LIMITS.members }} ·
          {{ countsComputed.owner }} owner ·
          {{ countsComputed.admin }} of {{ WORKSPACE_LIMITS.admins }} admins
        </p>
      </div>
      <button v-if="canAdd" type="button" class="primary" :disabled="membersFull" @click="addOpen = !addOpen">
        <UIcon :name="addOpen ? 'i-lucide-x' : 'i-lucide-user-plus'" class="size-4" />
        {{ addOpen ? 'Close' : 'Add member' }}
      </button>
    </header>

    <!-- Add: the server takes a userId, and no user search endpoint exists -->
    <form v-if="addOpen && canAdd" class="add-panel" @submit.prevent="addMember">
      <label for="add-member-id" class="label">Student user ID</label>
      <div class="add-row">
        <input
          id="add-member-id"
          v-model="addId"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="Paste the student's user ID"
          class="add-field font-mono"
          :aria-invalid="addError ? 'true' : undefined"
        />
        <button type="submit" class="primary" :disabled="adding || !addId.trim()">
          <UIcon v-if="adding" name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ adding ? 'Adding…' : 'Add' }}
        </button>
      </div>
      <p class="hint" :class="addError ? 'is-error' : ''" role="status">
        {{ addError || 'Invite by the ID on the student’s profile. Someone already in the group gets a conflict; the owner cannot be re-added.' }}
      </p>
      <p v-if="membersFull" class="hint is-error">This group is full at {{ WORKSPACE_LIMITS.members }} members.</p>
    </form>

    <p v-if="roleError" class="role-error" role="alert">{{ roleError }}</p>

    <div v-if="loading" class="skeleton" aria-busy="true">
      <div v-for="n in 5" :key="n" class="skeleton-row">
        <div class="size-8 animate-pulse rounded-full bg-[var(--ink-3)]"></div>
        <div class="flex-1 space-y-2">
          <div class="h-3.5 w-1/3 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
          <div class="h-3 w-1/4 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
        </div>
      </div>
    </div>

    <ErrorState v-else-if="failed" title="The roster could not be read" :message="failureMessage" @retry="refresh" />

    <EmptyState v-else-if="!roster.length" title="No members to show" description="The roster is empty or hidden." />

    <ol v-else class="roster-list">
      <li v-for="member in roster" :key="member.id" class="member-row">
        <UserAvatar
          :name="member.user.fullName"
          :avatar-url="member.user.avatarUrl"
          :size="34"
          :tone="member.role === 'OWNER' ? 'accent' : 'ink'"
        />
        <div class="member-main">
          <p class="member-name">
            {{ member.user.fullName }}
            <span v-if="member.userId === myId" class="you">You</span>
          </p>
          <p class="member-meta">
            <span class="tnum font-mono text-[13px]">{{ member.user.studentId }}</span>
            <span aria-hidden="true">·</span>
            <span>Joined <RelativeTime :value="member.joinedAt" mode="relative" /></span>
          </p>
        </div>

        <span class="role-badge" :class="`role-${member.role.toLowerCase()}`">{{ roleName(member.role) }}</span>

        <div class="member-actions">
          <template v-if="member.role !== 'OWNER'">
            <div v-if="canChangeRole(member)" class="role-switch" role="group" :aria-label="`Role for ${member.user.fullName}`">
              <button
                type="button"
                :disabled="busyId === member.userId || (adminsFull && member.role !== 'ADMIN')"
                :class="member.role === 'ADMIN' ? 'is-on' : ''"
                :title="adminsFull && member.role !== 'ADMIN' ? `At most ${WORKSPACE_LIMITS.admins} admins` : undefined"
                @click="setRole(member, 'ADMIN')"
              >
                Admin
              </button>
              <button type="button" :disabled="busyId === member.userId" :class="member.role === 'MEMBER' ? 'is-on' : ''" @click="setRole(member, 'MEMBER')">
                Member
              </button>
            </div>

            <button
              v-if="canRemove(member)"
              type="button"
              class="icon-button danger"
              :aria-label="member.userId === myId ? 'Leave the group' : `Remove ${member.user.fullName}`"
              @click="askRemove(member)"
            >
              <UIcon :name="member.userId === myId ? 'i-lucide-log-out' : 'i-lucide-user-minus'" class="size-3.5" />
            </button>
          </template>
        </div>
      </li>
    </ol>

    <footer v-if="isOwner || self" class="rp-foot">
      <div v-if="isOwner" class="foot-block">
        <h3>Ownership</h3>
        <p>You own this group. Transfer it, or delete the group from Settings — the owner cannot leave.</p>
        <button v-if="transferCandidates.length" type="button" class="secondary" @click="transferOpen = true">
          <UIcon name="i-lucide-arrow-left-right" class="size-3.5" />
          Transfer ownership
        </button>
      </div>

      <div v-if="self && self.role !== 'OWNER'" class="foot-block">
        <h3>Your membership</h3>
        <p>{{ self.role === 'ADMIN' ? 'As an admin you can leave; the group continues without you.' : 'You joined this group yourself, so you can leave at any time.' }}</p>
        <button type="button" class="secondary danger-text" @click="askRemove(self)">
          <UIcon name="i-lucide-log-out" class="size-3.5" />
          Leave group
        </button>
      </div>
    </footer>

    <!-- Remove: a dialog because it removes access another person is using -->
    <div v-if="removeTarget" class="overlay" role="dialog" aria-modal="true" aria-labelledby="remove-title" @click.self="removeTarget = null">
      <div class="dialog">
        <h2 id="remove-title">
          {{ removeTarget.userId === myId ? 'Leave this group?' : `Remove ${removeTarget.user.fullName}?` }}
        </h2>
        <p>
          {{
            removeTarget.userId === myId
              ? 'You lose access to its chat and history immediately. Someone can add you back with your user ID.'
              : 'They lose access to the chat and history immediately, on every tab they have open.'
          }}
        </p>
        <p v-if="removeError" class="is-error" role="alert">{{ removeError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="removeTarget = null">Cancel</button>
          <button type="button" class="destructive" :disabled="removing" @click="confirmRemove">
            {{ removing ? 'Removing…' : removeTarget.userId === myId ? 'Leave group' : 'Remove member' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Transfer: state the role swap before it happens -->
    <div v-if="transferOpen" class="overlay" role="dialog" aria-modal="true" aria-labelledby="transfer-title" @click.self="transferOpen = false">
      <div class="dialog">
        <h2 id="transfer-title">Transfer ownership</h2>
        <p>You become an admin; they become the owner. They are notified, and only they can transfer it back.</p>
        <label for="transfer-target" class="label">New owner</label>
        <select id="transfer-target" v-model="transferTarget" class="select">
          <option value="" disabled>Choose a member</option>
          <option v-for="member in transferCandidates" :key="member.userId" :value="member.userId">
            {{ member.user.fullName }} — {{ roleName(member.role) }}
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
.roster-page {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  padding: 16px;
}

.rp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 0.5px solid var(--line);
}

.rp-title {
  font-family: var(--font-display);
  font-size: 21px;
  line-height: 24px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.rp-meta {
  margin-top: 2px;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-10);
}

.primary,
.secondary,
.destructive {
  display: inline-flex;
  align-items: center;
  justify-content: center;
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

.secondary:hover {
  background: var(--ink-2);
}

.destructive {
  background: var(--signal);
  color: #fff;
}

.primary:active:not(:disabled),
.secondary:active:not(:disabled),
.destructive:active:not(:disabled) {
  transform: scale(0.97);
}

.primary:disabled,
.secondary:disabled,
.destructive:disabled {
  opacity: 0.55;
}

.danger-text {
  color: var(--signal);
}

.add-panel {
  margin-top: 12px;
  padding: 12px;
  border-radius: var(--radius-container);
  background: var(--ink-2);
  box-shadow: inset 0 0 0 0.5px var(--line);
}

.label {
  display: block;
  margin-bottom: 6px;
  font-size: 15px;
  line-height: 16px;
  color: var(--ink-11);
}

.add-row {
  display: flex;
  gap: 8px;
}

.add-field {
  flex: 1;
  min-width: 0;
  height: 34px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--surface-top);
  padding-inline: 10px;
  font-size: 16px;
  color: var(--ink-12);
  outline: none;
  box-shadow: inset 0 0 0 0.5px var(--line);
}

.add-field:focus {
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.hint {
  margin-top: 6px;
  font-size: 15px;
  line-height: 17px;
  color: var(--ink-10);
}

.is-error {
  color: var(--signal);
}

.role-error {
  margin-top: 10px;
  font-size: 15px;
  color: var(--signal);
}

.skeleton {
  margin-top: 10px;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 0.5px solid var(--line);
}

.roster-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.member-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 10px 2px;
  border-bottom: 0.5px solid var(--line);
}

.member-main {
  min-width: 0;
}

.member-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 16px;
  line-height: 18px;
  font-weight: 600;
  color: var(--ink-12);
}

.you {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--ink-3);
  font-size: 13px;
  line-height: 16px;
  font-weight: 500;
  color: var(--ink-11);
}

.member-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  line-height: 17px;
  color: var(--ink-10);
}

.role-badge {
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 14px;
  line-height: 20px;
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

.member-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.role-switch {
  display: flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--ink-3);
}

.role-switch button {
  height: 24px;
  padding-inline: 10px;
  border-radius: 999px;
  font-size: 15px;
  color: var(--ink-11);
  transition: background-color var(--dur-hover), color var(--dur-hover);
}

.role-switch button.is-on {
  background: var(--surface-top);
  color: var(--ink-12);
  box-shadow: var(--shadow-toggle);
}

.role-switch button:disabled {
  opacity: 0.45;
}

.icon-button {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-control);
  color: var(--ink-10);
  transition: background-color var(--dur-hover), color var(--dur-hover);
}

.icon-button:hover {
  background: var(--ink-2);
  color: var(--ink-12);
}

.icon-button.danger:hover {
  background: var(--signal-wash);
  color: var(--signal);
}

.rp-foot {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: auto;
  padding-top: 16px;
}

.foot-block h3 {
  font-size: 15px;
  line-height: 16px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-10);
}

.foot-block p {
  margin: 6px 0 10px;
  font-size: 15px;
  line-height: 18px;
  color: var(--ink-11);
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
  max-width: 26rem;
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

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

@media (width < 48rem) {
  .roster-page {
    padding: 14px;
  }

  .member-row {
    grid-template-columns: 34px minmax(0, 1fr) auto;
    grid-template-areas:
      'avatar main badge'
      '. actions actions';
    row-gap: 8px;
  }

  .member-row > :first-child {
    grid-area: avatar;
  }

  .member-main {
    grid-area: main;
  }

  .role-badge {
    grid-area: badge;
  }

  .member-actions {
    grid-area: actions;
    justify-content: flex-end;
  }
}
</style>
