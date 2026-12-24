import { ref } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

/** The menu bar outlives routes, so it is told the title but never replays its entrance. */
export const routeTitle = ref('StudentHub')

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (to, _from, saved) => saved ?? { top: 0, behavior: 'instant' as ScrollBehavior },
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/pages/auth/LoginPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Sign in' },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/pages/auth/RegisterPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Create account' },
    },
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('@/pages/auth/VerifyEmailPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Verify email' },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('@/pages/auth/ForgotPasswordPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Reset password' },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/pages/auth/ResetPasswordPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Choose a new password' },
    },
    {
      // The landing page: the only public student-facing surface besides auth.
      // A signed-in student who opens it is sent to their brief, unless they
      // asked to see it again (`?stay=1`) or are returning after a session ended.
      path: '/',
      name: 'landing',
      component: () => import('@/pages/landing/LandingPage.vue'),
      meta: { layout: 'landing', public: true, title: 'StudentHub' },
    },
    {
      // The daily brief used to be `/`. It now has a named home of its own so
      // the landing page can own the root without the app losing a way back.
      path: '/home',
      name: 'home',
      component: () => import('@/pages/home/HomePage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Home' },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('@/pages/users/ProfilePage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Your profile' },
    },
    {
      path: '/profile/edit',
      name: 'profile-edit',
      component: () => import('@/pages/users/ProfileEditPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Edit profile' },
    },
    {
      path: '/users/:id',
      name: 'public-profile',
      component: () => import('@/pages/users/PublicProfilePage.vue'),
      meta: { layout: 'app', adminView: true, public: true, title: 'Student profile' },
    },
    {
      path: '/discussions',
      name: 'discussions',
      component: () => import('@/pages/discussions/DiscussionsPage.vue'),
      // Public: a token only adds per-viewer vote state and the ranked default.
      meta: { layout: 'app', adminView: true, public: true, title: 'Discussions', module: 'discussions' },
    },
    {
      path: '/discussions/new',
      name: 'discussion-new',
      component: () => import('@/pages/discussions/DiscussionComposerPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Ask a question', module: 'discussions' },
    },
    {
      path: '/discussions/:id',
      name: 'discussion',
      component: () => import('@/pages/discussions/DiscussionDetailPage.vue'),
      meta: { layout: 'app', adminView: true, public: true, title: 'Discussion', module: 'discussions' },
    },
    {
      path: '/discussions/:id/edit',
      name: 'discussion-edit',
      component: () => import('@/pages/discussions/DiscussionComposerPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Edit discussion', module: 'discussions' },
    },
    {
      path: '/resources',
      name: 'resources',
      component: () => import('@/pages/resources/ResourcesPage.vue'),
      // Public: a token only adds access flags, bookmarks and the ranked default.
      meta: { layout: 'app', adminView: true, public: true, title: 'Resources', module: 'resources' },
    },
    {
      path: '/saved',
      name: 'saved',
      component: () => import('@/pages/resources/SavedResourcesPage.vue'),
      // Needs a token: the whole page is built from per-viewer flags.
      meta: { layout: 'app', adminView: true, title: 'Saved' },
    },
    {
      path: '/joined',
      name: 'joined',
      component: () => import('@/pages/workspaces/JoinedGroupsPage.vue'),
      // Needs a token: membership only exists for a viewer.
      meta: { layout: 'app', adminView: true, title: 'Joined groups', module: 'workspaces' },
    },
    {
      path: '/resources/upload',
      name: 'resource-upload',
      component: () => import('@/pages/resources/ResourceComposerPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Upload a resource', module: 'resources' },
    },
    {
      path: '/resources/:id',
      name: 'resource',
      component: () => import('@/pages/resources/ResourceDetailPage.vue'),
      meta: { layout: 'app', adminView: true, public: true, title: 'Resource', module: 'resources' },
    },
    {
      path: '/resources/:id/edit',
      name: 'resource-edit',
      component: () => import('@/pages/resources/ResourceComposerPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Edit resource', module: 'resources' },
    },
    {
      path: '/mentors',
      name: 'mentors',
      component: () => import('@/pages/mentoring/MentorsPage.vue'),
      // Public: a token only adds ranked order, matchScore and the suggestion row.
      meta: { layout: 'app', adminView: true, public: true, title: 'Mentors', module: 'mentoring' },
    },
    {
      path: '/mentors/:userId',
      name: 'mentor',
      component: () => import('@/pages/mentoring/MentorDetailPage.vue'),
      meta: { layout: 'app', adminView: true, public: true, title: 'Mentor', module: 'mentoring' },
    },
    {
      path: '/mentoring/profile',
      name: 'mentoring-profile',
      component: () => import('@/pages/mentoring/MentorProfilePage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Your mentoring profile', module: 'mentoring' },
    },
    {
      path: '/mentoring/requests',
      name: 'mentoring-requests',
      component: () => import('@/pages/mentoring/MentoringRequestsPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Mentoring requests', module: 'mentoring' },
    },
    {
      path: '/mentoring/requests/:id',
      name: 'mentoring-request',
      component: () => import('@/pages/mentoring/MentoringRequestDetailPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Mentoring request', module: 'mentoring' },
    },
    // "Mentoring space": the rail entry lands on the programs list.
    {
      path: '/mentoring',
      name: 'mentoring',
      redirect: '/mentoring/spaces',
    },
    {
      path: '/mentoring/spaces',
      name: 'mentoring-spaces',
      component: () => import('@/pages/mentoring/MentoringSpacesPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Mentoring spaces', module: 'mentoring' },
    },
    {
      path: '/mentoring/spaces/:id',
      name: 'mentoring-space',
      component: () => import('@/pages/mentoring/MentoringSpacePage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Mentoring space', module: 'mentoring' },
    },
    {
      path: '/mentoring/spaces/:id/sessions',
      name: 'mentoring-space-sessions',
      component: () => import('@/pages/mentoring/MentoringSpaceSessionsPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Sessions', module: 'mentoring' },
    },
    {
      path: '/mentoring/spaces/:id/sessions/:sessionId',
      name: 'mentoring-session',
      component: () => import('@/pages/mentoring/MentoringSessionPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Session', module: 'mentoring' },
    },
    {
      path: '/mentoring/spaces/:id/summary',
      name: 'mentoring-summary',
      component: () => import('@/pages/mentoring/MentoringSummaryPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Mentoring summary', module: 'mentoring' },
    },
    {
      // Badges moved into the profile's Badges tab. The old address stays as a
      // redirect so the links on the mentoring pages keep working, and there is
      // only ever one catalogue to maintain.
      path: '/mentoring/badges',
      name: 'mentoring-badges',
      redirect: { path: '/profile', query: { tab: 'badges' } },
    },
    {
      // Safety merged into the reports page: its reports are the Mentoring
      // filter, its block list is the Blocked tab. The old address stays as a
      // redirect so saved links and older notifications still land.
      path: '/mentoring/safety',
      name: 'mentoring-safety',
      redirect: { path: '/reports', query: { target: 'MENTORING' } },
    },
    {
      // Groups: one parent route per room, so the four leaves share one identity fetch.
      path: '/workspaces',
      name: 'workspaces',
      component: () => import('@/pages/workspaces/WorkspacesPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Groups', module: 'workspaces' },
    },
    {
      path: '/workspaces/new',
      name: 'workspace-new',
      component: () => import('@/pages/workspaces/WorkspaceCreatePage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Start a group', module: 'workspaces' },
    },
    {
      path: '/workspaces/:id',
      component: () => import('@/pages/workspaces/WorkspacePage.vue'),
      children: [
        {
          path: '',
          name: 'workspace',
          // Only a marker: the room page renders its own chat, so this never mounts.
          component: () => import('@/pages/workspaces/WorkspaceSectionPage.vue'),
          meta: { layout: 'app', adminView: true, title: 'Group', module: 'workspaces' },
        },
        {
          path: 'members',
          name: 'workspace-members',
          component: () => import('@/pages/workspaces/WorkspaceSectionPage.vue'),
          meta: { layout: 'app', adminView: true, title: 'Members', module: 'workspaces' },
        },
        {
          path: 'activity',
          name: 'workspace-activity',
          component: () => import('@/pages/workspaces/WorkspaceSectionPage.vue'),
          meta: { layout: 'app', adminView: true, title: 'Activity', module: 'workspaces' },
        },
        {
          path: 'settings',
          name: 'workspace-settings',
          component: () => import('@/pages/workspaces/WorkspaceSectionPage.vue'),
          meta: { layout: 'app', adminView: true, title: 'Group settings', module: 'workspaces' },
        },
      ],
    },
    {
      path: '/planner',
      name: 'planner',
      component: () => import('@/pages/planner/PlannerPage.vue'),
      // Private by definition: every planner row is scoped to the caller.
      meta: { layout: 'app', adminView: true, title: 'Planner', module: 'planner' },
    },
    {
      path: '/planner/tasks',
      name: 'planner-tasks',
      component: () => import('@/pages/planner/TasksPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Tasks', module: 'planner' },
    },
    {
      // Before the detail route only by convention; both are exact paths.
      path: '/planner/calendar',
      name: 'planner-calendar',
      component: () => import('@/pages/planner/CalendarPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Calendar', module: 'planner' },
    },
    {
      path: '/planner/tasks/:id',
      name: 'planner-task',
      component: () => import('@/pages/planner/TaskDetailPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Task', module: 'planner' },
    },
    {
      // The full log. Private by definition — the API answers 404 for anyone
      // else's rows — and the only surface that pages through read ones.
      path: '/notifications',
      name: 'notifications',
      component: () => import('@/pages/notifications/NotificationsPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Notifications', module: 'notifications' },
    },
    {
      // Device settings. Push is per browser, so this page is about this device,
      // not the account (14-web-push.md §8).
      path: '/settings',
      name: 'settings',
      component: () => import('@/pages/settings/SettingsPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Settings', module: 'settings' },
    },
    {
      // 12-reports.md §2 — the reports the caller filed, across every module.
      // Private by definition: GET /reports is scoped to the authenticated user.
      path: '/reports',
      name: 'reports',
      component: () => import('@/pages/reports/ReportsPage.vue'),
      meta: { layout: 'app', adminView: true, title: 'Reports', module: 'reports' },
    },
    {
      // Admin console: one guard on the parent, seven pages underneath.
      path: '/admin',
      meta: { layout: 'admin', admin: true, title: 'Admin' },
      children: [
        {
          path: '',
          name: 'admin',
          component: () => import('@/pages/admin/AdminDashboardPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Admin overview' },
        },
        {
          path: 'system',
          name: 'admin-system',
          component: () => import('@/pages/admin/AdminSystemPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'System' },
        },
        {
          path: 'users',
          name: 'admin-users',
          component: () => import('@/pages/admin/AdminUsersPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Users' },
        },
        {
          path: 'discussions',
          name: 'admin-discussions',
          component: () => import('@/pages/admin/AdminDiscussionsPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Discussions' },
        },
        {
          path: 'resources',
          name: 'admin-resources',
          component: () => import('@/pages/admin/AdminResourcesPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Resources' },
        },
        {
          path: 'mentors',
          name: 'admin-mentors',
          component: () => import('@/pages/admin/AdminMentorsPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Mentors' },
        },
        {
          path: 'workspaces',
          name: 'admin-workspaces',
          component: () => import('@/pages/admin/AdminWorkspacesPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Groups' },
        },
        {
          path: 'reports',
          name: 'admin-reports',
          component: () => import('@/pages/admin/AdminReportsPage.vue'),
          meta: { layout: 'admin', admin: true, title: 'Reports' },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { layout: 'auth', public: true, title: 'Not found' },
    },
    ...(import.meta.env.DEV
      ? [
          {
            // Dev-only contact sheet for the global states; never in a build.
            path: '/__states',
            name: 'dev-states',
            component: () => import('@/pages/dev/ErrorShowcase.vue'),
            meta: { layout: 'app', adminView: true, public: true, title: 'States' },
          },
        ]
      : []),
  ],
})

/**
 * The guard order is deliberate. A missing session goes to sign-in with a way
 * back; a signed-in student who guesses an admin URL gets not-found, never a
 * 403. The console is not advertised (13-admin.md section 0). `ensureUser` reads the
 * role once per token, because a reload keeps the token but not the user. The
 * API's role guard is the second line, not the first.
 */
router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (!to.meta.public && !auth.isAuthenticated) {
    return { name: 'login', query: { next: to.fullPath } }
  }

  // A student who already has a session does not need to be sold the product;
  // their brief is where they left it, and an admin at the root is headed to
  // the console. `?stay=1` (they asked to look again) and `?expired=1` (the
  // landing explains what happened) keep the page visible.
  if (to.name === 'landing' && auth.isAuthenticated && to.query.stay !== '1' && to.query.expired !== '1') {
    await auth.ensureUser()
    return auth.isAdmin ? { name: 'admin' } : { name: 'home' }
  }

  if (to.meta.admin) {
    if (!auth.isAuthenticated) return { name: 'login', query: { next: to.fullPath } }
    await auth.ensureUser()
    if (!auth.isAdmin) {
      return { name: 'not-found', params: { pathMatch: to.path.split('/').filter(Boolean) } }
    }
  }

  // An administrator's work is in the console. The student brief is a student
  // surface, so an admin opening it is taken to the desk instead.
  if (to.name === 'home' && auth.isAuthenticated) {
    await auth.ensureUser()
    if (auth.isAdmin) return { name: 'admin' }
  }

  return true
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : null
  document.title = title ? `${title} · StudentHub` : 'StudentHub'
  routeTitle.value = document.title
})

export default router



