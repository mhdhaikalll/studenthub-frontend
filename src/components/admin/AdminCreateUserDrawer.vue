<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import * as z from 'zod'
import { adminActionMessage, adminApi } from '@/lib/admin-api'

/**
 * The console's create-account drawer. It uses the only endpoint that creates a
 * user - the public register route - and is explicit about what that means: the
 * password is generated here and handed over once, the account arrives
 * unverified, and it cannot sign in until the address is verified. There is no
 * admin endpoint that creates a verified account, so none is implied.
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; created: [email: string] }>()

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%'
const GROUPS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%']

function generatePassword(length = 14): string {
  const bytes = new Uint32Array(length)
  crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (n) => ALPHABET[n % ALPHABET.length]!)
  // Guarantee one of each class so the account meets the registration rule.
  GROUPS.forEach((group, index) => {
    const n = new Uint32Array(1)
    crypto.getRandomValues(n)
    chars[index] = group[n[0]! % group.length]!
  })
  return chars.join('')
}

const state = reactive({
  fullName: '',
  email: '',
  studentId: '',
  program: '',
  yearOfStudy: 1,
  password: generatePassword(),
})

const showPassword = ref(false)
const pending = ref(false)
const error = ref('')
const done = ref(false)

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter the full name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  studentId: z.string().trim().min(1, 'Enter a student ID').max(30),
  program: z.string().trim().min(1, 'Enter the programme').max(120),
  yearOfStudy: z.coerce.number().int().min(1, 'Between 1 and 10').max(10, 'Between 1 and 10'),
})

const parsed = computed(() => schema.safeParse(state))
const issues = computed(() => new Set(parsed.value.success ? [] : parsed.value.error.issues.map((i) => i.path[0] as string)))
const passwordOk = computed(() => state.password.length >= 8 && state.password.length <= 72)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    Object.assign(state, {
      fullName: '',
      email: '',
      studentId: '',
      program: '',
      yearOfStudy: 1,
      password: generatePassword(),
    })
    showPassword.value = false
    pending.value = false
    error.value = ''
    done.value = false
  },
)

async function copyPassword() {
  try {
    await navigator.clipboard.writeText(state.password)
  } catch {
    /* Clipboard can be refused; the field is selectable, so nothing is lost. */
  }
}

async function submit() {
  if (pending.value || !parsed.value.success || !passwordOk.value) return
  pending.value = true
  error.value = ''
  try {
    await adminApi.createUser({
      email: state.email.trim().toLowerCase(),
      password: state.password,
      fullName: state.fullName.trim(),
      studentId: state.studentId.trim(),
      program: state.program.trim(),
      yearOfStudy: Number(state.yearOfStudy),
    })
    done.value = true
    emit('created', state.email.trim().toLowerCase())
  } catch (caught) {
    error.value = adminActionMessage(caught, 'The account could not be created.')
  } finally {
    pending.value = false
  }
}

const field =
  'mt-1.5 h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]'
const label = 'text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[60] flex justify-end">
      <div class="absolute inset-0 bg-[var(--rail)]/45 backdrop-blur-[2px]" @click="!pending && emit('update:open', false)"></div>
      <aside
        class="relative flex h-full w-full max-w-[32rem] flex-col border-l border-[color:var(--line)] bg-[var(--surface-top)] shadow-[var(--shadow-modal)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-user-title"
      >
        <header class="shrink-0 border-b border-[color:var(--line)] px-5 py-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">New account</p>
              <h2 id="create-user-title" class="mt-0.5 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
                Add a user
              </h2>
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

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div v-if="done" class="py-8 text-center">
            <span class="mx-auto grid size-11 place-items-center rounded-full bg-[var(--accent-wash)]">
              <UIcon name="i-lucide-user-plus" class="size-5 text-[var(--accent-ink)]" />
            </span>
            <h3 class="mt-4 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">Account created</h3>
            <p class="mx-auto mt-2 max-w-[40ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              <strong class="text-[var(--ink-12)]">{{ state.email }}</strong> exists and is unverified. Give them the password
              below; they verify the address from their email, then sign in.
            </p>
            <div class="mx-auto mt-4 flex max-w-[24rem] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5">
              <code class="tnum min-w-0 flex-1 truncate text-left text-[length:var(--text-body)] text-[var(--ink-12)]">{{ state.password }}</code>
              <button type="button" class="shrink-0 text-[var(--accent-ink)]" aria-label="Copy password" @click="copyPassword">
                <UIcon name="i-lucide-copy" class="size-4" />
              </button>
            </div>
            <p class="mx-auto mt-3 max-w-[40ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              This password is shown once. It is not stored anywhere you can read it again.
            </p>
          </div>

          <form v-else class="space-y-4" @submit.prevent="submit">
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <label for="cu-name" :class="label">Full name</label>
                <input id="cu-name" v-model="state.fullName" :class="field" maxlength="120" autocomplete="off" />
                <p v-if="issues.has('fullName')" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                  Enter the full name.
                </p>
              </div>
              <div class="sm:col-span-2">
                <label for="cu-email" :class="label">Email</label>
                <input id="cu-email" v-model="state.email" type="email" :class="field" maxlength="254" autocomplete="off" placeholder="name@student.uitm.edu.my" />
                <p v-if="issues.has('email')" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                  Enter a valid email address.
                </p>
              </div>
              <div>
                <label for="cu-sid" :class="label">Student ID</label>
                <input id="cu-sid" v-model="state.studentId" :class="field" maxlength="30" autocomplete="off" />
                <p v-if="issues.has('studentId')" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                  Enter a student ID.
                </p>
              </div>
              <div>
                <label for="cu-year" :class="label">Year of study</label>
                <input id="cu-year" v-model.number="state.yearOfStudy" type="number" min="1" max="10" :class="[field, 'tnum']" />
                <p v-if="issues.has('yearOfStudy')" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                  Between 1 and 10.
                </p>
              </div>
              <div class="sm:col-span-2">
                <label for="cu-program" :class="label">Programme</label>
                <input id="cu-program" v-model="state.program" :class="field" maxlength="120" autocomplete="off" placeholder="Bachelor of Computer Science" />
                <p v-if="issues.has('program')" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                  Enter the programme.
                </p>
              </div>
            </div>

            <div class="rounded-[var(--radius-container)] border border-[color:var(--line)] p-3.5">
              <div class="flex items-center justify-between gap-3">
                <label for="cu-pass" :class="label">Initial password</label>
                <button type="button" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]" @click="state.password = generatePassword()">
                  Generate a new one
                </button>
              </div>
              <div class="mt-1.5 flex items-center gap-1">
                <input
                  id="cu-pass"
                  v-model="state.password"
                  :type="showPassword ? 'text' : 'password'"
                  :class="[field, 'mt-0 flex-1']"
                  maxlength="72"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="grid size-[var(--control-h)] shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]"
                  :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  @click="showPassword = !showPassword"
                >
                  <UIcon :name="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-4" />
                </button>
              </div>
              <p class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]" :class="passwordOk ? 'text-[var(--ink-10)]' : 'text-[var(--signal)]'">
                8 to 72 characters. Share it with the student once; it is never shown again.
              </p>
            </div>

            <div class="rounded-[var(--radius-control)] bg-[var(--ink-2)] p-3.5">
              <p class="flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                <UIcon name="i-lucide-mail-check" class="mt-px size-3.5 shrink-0" />
                The account is created unverified, exactly as the public registration route makes it. The student verifies
                their address before they can sign in. Use <strong class="mx-1 text-[var(--ink-12)]">Verify</strong> on the user later
                only if the address was confirmed another way.
              </p>
            </div>

            <p v-if="error" role="alert" class="rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">
              {{ error }}
            </p>
          </form>
        </div>

        <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-[color:var(--line)] px-5 py-3">
          <template v-if="done">
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
              @click="emit('update:open', false)"
            >
              Close
            </button>
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] hover:bg-[var(--primary-hover)]"
              @click="emit('update:open', false)"
            >
              Done
            </button>
          </template>
          <template v-else>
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
              :disabled="pending || !parsed.success || !passwordOk"
              @click="submit"
            >
              <UIcon v-if="pending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
              {{ pending ? 'Creating…' : 'Create account' }}
            </button>
          </template>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>
