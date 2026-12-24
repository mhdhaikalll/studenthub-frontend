<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import AdminConfirmDialog from '@/components/admin/AdminConfirmDialog.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { adminActionMessage, adminApi, type AdminUser, type DeleteMode, type Role } from '@/lib/admin-api'
import { useAuthStore } from '@/stores/auth'

/**
 * The user record, with the two fields the API lets an administrator change,
 * plus account deletion (soft or permanent). Name, programme, email and points
 * have no admin route, so they are shown as read-only facts rather than
 * editable controls that would silently fail.
 */
const props = defineProps<{ open: boolean; user: AdminUser | null }>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  saved: [user: AdminUser]
  deleted: [userId: string]
}>()

const auth = useAuthStore()
const toast = useToast()

const role = ref<Role>('STUDENT')
const verified = ref(true)
const pending = ref(false)
const error = ref('')

// ── Delete ──────────────────────────────────────────────────────────────────
/** Which delete is awaiting confirmation; null when the dialog is closed. */
const deleteMode = ref<DeleteMode | null>(null)
const deleting = ref(false)
const deleteError = ref('')

watch(
  () => [props.open, props.user?.id] as const,
  ([open]) => {
    if (!open || !props.user) return
    role.value = props.user.role
    verified.value = props.user.isEmailVerified
    pending.value = false
    error.value = ''
    deleteMode.value = null
    deleteError.value = ''
  },
  { immediate: true },
)

const isSelf = computed(() => props.user?.id === auth.user?.id)

const roleChanged = computed(() => props.user?.role !== role.value)
const verifiedChanged = computed(() => props.user?.isEmailVerified !== verified.value)
const dirty = computed(() => roleChanged.value || verifiedChanged.value)

const roleDisabled = computed(() => isSelf.value && role.value !== 'ADMIN')

const consequences = computed(() => {
  const lines: string[] = []
  if (roleChanged.value) {
    lines.push(
      role.value === 'ADMIN'
        ? 'They gain every console page on their next request. Their existing session stays valid.'
        : 'They lose the console on their next request and are signed out. If they are the last admin, the server refuses this.',
    )
  }
  if (verifiedChanged.value) {
    lines.push(
      verified.value
        ? 'They can sign in without verifying the address again.'
        : 'Their token is invalidated, they are signed out, and sign-in is refused until they verify the address.',
    )
  }
  return lines
})

async function save() {
  const user = props.user
  if (!user || pending.value || !dirty.value) return
  pending.value = true
  error.value = ''
  try {
    const body: { role?: Role; isEmailVerified?: boolean } = {}
    if (roleChanged.value) body.role = role.value
    if (verifiedChanged.value) body.isEmailVerified = verified.value
    const next = await adminApi.updateUser(user.id, body)
    emit('saved', { ...user, ...next })
    emit('update:open', false)
  } catch (caught) {
    error.value = adminActionMessage(caught, 'The account could not be updated.')
  } finally {
    pending.value = false
  }
}

/** The server refuses both cases; the drawer says why instead of offering a button that fails. */
const deleteBlockedReason = computed(() => {
  if (isSelf.value) return 'You cannot delete your own account.'
  if (props.user?.role === 'ADMIN') return 'Administrators cannot be deleted. Change their role to Student and save first.'
  return ''
})

const deleteCopy = computed(() => {
  const name = props.user?.fullName ?? 'this user'
  return deleteMode.value === 'hard'
    ? {
        title: `Permanently delete ${name}?`,
        body: 'The account and everything it owns are removed from the database. This cannot be undone.',
        consequence:
          'Their discussions, comments, resources and files, owned workspaces, messages, mentoring records, and reports filed by or against them are all deleted.',
        confirmLabel: 'Delete permanently',
      }
    : {
        title: `Delete ${name}?`,
        body: 'The account is anonymised and locked. Their name, email, student ID, bio and avatar are wiped and they can no longer sign in.',
        consequence:
          'Content they posted stays and shows as “Deleted user”. They are signed out immediately. This cannot be undone.',
        confirmLabel: 'Delete account',
      }
})

function askDelete(mode: DeleteMode) {
  if (deleteBlockedReason.value || pending.value) return
  deleteError.value = ''
  deleteMode.value = mode
}

async function confirmDelete() {
  const user = props.user
  const mode = deleteMode.value
  if (!user || !mode || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    const result = await adminApi.deleteUser(user.id, mode)
    const orphaned = result.orphanedFiles?.length ?? 0
    toast.add({
      title: mode === 'hard' ? `${user.fullName} was permanently deleted` : `${user.fullName} was deleted`,
      description: orphaned
        ? `${orphaned} stored ${orphaned === 1 ? 'file' : 'files'} could not be removed and must be cleaned up by hand (see server log).`
        : mode === 'hard'
          ? 'The account and its content are gone.'
          : 'The account is anonymised and can no longer sign in.',
      color: orphaned ? 'warning' : 'primary',
      icon: 'i-lucide-user-x',
    })
    deleteMode.value = null
    emit('deleted', user.id)
    emit('update:open', false)
  } catch (caught) {
    deleteError.value = adminActionMessage(caught, 'The account could not be deleted.')
  } finally {
    deleting.value = false
  }
}

function reset() {
  if (!props.user) return
  role.value = props.user.role
  verified.value = props.user.isEmailVerified
  error.value = ''
}

const label = 'text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]'
</script>

<template>
  <Teleport to="body">
    <div v-if="open && user" class="fixed inset-0 z-[60] flex justify-end">
      <div class="absolute inset-0 bg-[var(--rail)]/45 backdrop-blur-[2px]" @click="!pending && emit('update:open', false)"></div>
      <aside
        class="relative flex h-full w-full max-w-[32rem] flex-col border-l border-[color:var(--line)] bg-[var(--surface-top)] shadow-[var(--shadow-modal)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-user-title"
      >
        <header class="shrink-0 border-b border-[color:var(--line)] px-5 py-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <UserAvatar :name="user.fullName" :size="40" tone="ink" />
              <div class="min-w-0">
                <h2 id="edit-user-title" class="truncate text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
                  {{ user.fullName }}
                </h2>
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ user.email }}</p>
              </div>
            </div>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]"
              aria-label="Close"
              :disabled="pending"
              @click="emit('update:open', false)"
            >
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </div>
        </header>

        <div class="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
          <section>
            <h3 class="text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] uppercase tracking-[0.12em] text-[var(--ink-10)]">
              Record
            </h3>
            <dl class="mt-2 grid gap-2.5 sm:grid-cols-2">
              <div>
                <dt :class="label">Student ID</dt>
                <dd class="tnum mt-1 flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)]">
                  {{ user.studentId }}
                </dd>
              </div>
              <div>
                <dt :class="label">Year of study</dt>
                <dd class="tnum mt-1 flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)]">
                  {{ user.yearOfStudy }}
                </dd>
              </div>
              <div class="sm:col-span-2">
                <dt :class="label">Programme</dt>
                <dd class="mt-1 flex min-h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                  {{ user.program }}
                </dd>
              </div>
              <div>
                <dt :class="label">Points</dt>
                <dd class="tnum mt-1 flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)]">
                  {{ user.points }}
                </dd>
              </div>
              <div>
                <dt :class="label">Joined</dt>
                <dd class="mt-1 flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--ink-2)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)]">
                  <RelativeTime :value="user.createdAt" mode="absolute" />
                </dd>
              </div>
            </dl>
            <p class="mt-2.5 flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <UIcon name="i-lucide-lock" class="mt-px size-3.5 shrink-0" />
              Name, email, programme and points have no administrator route, so they are shown read-only. The student
              edits those from their profile.
            </p>
          </section>

          <section>
            <h3 class="text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] uppercase tracking-[0.12em] text-[var(--ink-10)]">
              Access
            </h3>

            <fieldset class="mt-3">
              <legend :class="label">Role</legend>
              <div class="mt-1.5 grid grid-cols-2 gap-2">
                <label
                  v-for="option in (['STUDENT', 'ADMIN'] as const)"
                  :key="option"
                  class="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 transition-colors"
                  :class="[
                    role === option ? 'border-[var(--primary-bg)] bg-[var(--ink-2)]' : 'border-[color:var(--line)] hover:border-[var(--ink-8)]',
                    roleDisabled && option === 'STUDENT' ? 'cursor-not-allowed opacity-50' : '',
                  ]"
                >
                  <input
                    v-model="role"
                    type="radio"
                    name="user-role"
                    :value="option"
                    class="mt-0.5 size-4 shrink-0 accent-[var(--accent-ink)]"
                    :disabled="roleDisabled && option === 'STUDENT'"
                  />
                  <span>
                    <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                      {{ option === 'ADMIN' ? 'Administrator' : 'Student' }}
                    </span>
                    <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                      {{ option === 'ADMIN' ? 'Console access' : 'Campus app only' }}
                    </span>
                  </span>
                </label>
              </div>
              <p v-if="roleDisabled" class="mt-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                You cannot remove your own admin access. Ask another administrator.
              </p>
            </fieldset>

            <label class="mt-4 flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[color:var(--line)] p-3">
              <input v-model="verified" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-[var(--accent-ink)]" />
              <span class="min-w-0">
                <span class="flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                  Email verified
                  <AdminStatusChip
                    :tone="user.isEmailVerified ? 'success' : 'waiting'"
                    :label="user.isEmailVerified ? 'Currently verified' : 'Currently unverified'"
                  />
                </span>
                <span class="mt-0.5 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Unverifying signs them out and blocks sign-in until they verify again.
                </span>
              </span>
            </label>
          </section>

          <section v-if="consequences.length" class="rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-3">
            <p class="text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)]">When you save</p>
            <ul class="mt-1.5 space-y-1">
              <li v-for="(line, index) in consequences" :key="index" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                {{ line }}
              </li>
            </ul>
          </section>

          <section>
            <h3 class="text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] uppercase tracking-[0.12em] text-[var(--signal)]">
              Delete account
            </h3>
            <div class="mt-3 space-y-2 rounded-[var(--radius-control)] border border-[color:var(--line)] p-3">
              <div class="flex items-start justify-between gap-3">
                <span class="min-w-0">
                  <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Delete</span>
                  <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Anonymise and lock the account. Their posts stay as “Deleted user”.
                  </span>
                </span>
                <button
                  type="button"
                  class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[color:var(--line)] px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)] transition-[background-color,border-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:border-[var(--signal)] hover:bg-[var(--signal-wash)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                  :disabled="Boolean(deleteBlockedReason) || pending"
                  @click="askDelete('soft')"
                >
                  <UIcon name="i-lucide-user-x" class="size-3.5" />
                  Delete
                </button>
              </div>
              <div class="flex items-start justify-between gap-3 border-t border-[color:var(--line)] pt-2">
                <span class="min-w-0">
                  <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Delete permanently</span>
                  <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Remove the account and everything it owns. Cannot be undone.
                  </span>
                </span>
                <button
                  type="button"
                  class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-white transition-[opacity,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:opacity-90 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                  :disabled="Boolean(deleteBlockedReason) || pending"
                  @click="askDelete('hard')"
                >
                  <UIcon name="i-lucide-trash-2" class="size-3.5" />
                  Delete permanently
                </button>
              </div>
              <p v-if="deleteBlockedReason" class="flex items-start gap-2 pt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" />
                {{ deleteBlockedReason }}
              </p>
            </div>
          </section>

          <p v-if="error" role="alert" class="rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">
            {{ error }}
          </p>
        </div>

        <footer class="flex shrink-0 items-center justify-between gap-2 border-t border-[color:var(--line)] px-5 py-3">
          <button
            type="button"
            class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)] disabled:opacity-40"
            :disabled="!dirty || pending"
            @click="reset"
          >
            Reset changes
          </button>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] disabled:opacity-50"
              :disabled="pending"
              @click="emit('update:open', false)"
            >
              Cancel
            </button>
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-60"
              :disabled="pending || !dirty"
              @click="save"
            >
              <UIcon v-if="pending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              {{ pending ? 'Saving…' : 'Save changes' }}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  </Teleport>

  <AdminConfirmDialog
    :open="deleteMode !== null"
    :title="deleteCopy.title"
    :body="deleteCopy.body"
    :consequence="deleteCopy.consequence"
    :confirm-label="deleteCopy.confirmLabel"
    tone="danger"
    :pending="deleting"
    :error="deleteError"
    @update:open="(value) => { if (!value) deleteMode = null }"
    @confirm="confirmDelete"
  />
</template>
