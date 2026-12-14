import { computed } from 'vue'

export type PlannerMode = 'agenda' | 'tasks' | 'calendar'

export const PLANNER_TABS: { value: PlannerMode; label: string; to: string; icon: string }[] = [
  { value: 'agenda', label: 'Agenda', to: '/planner', icon: 'i-lucide-list-todo' },
  { value: 'tasks', label: 'Tasks', to: '/planner/tasks', icon: 'i-lucide-square-check' },
  { value: 'calendar', label: 'Calendar', to: '/planner/calendar', icon: 'i-lucide-calendar-days' },
]

/**
 * One shared header for the planner's three surfaces. The same title, the same
 * tab strip and the same campus-time fact on every page, so switching between
 * agenda, tasks and calendar never moves the ground under the visitor.
 */
export function usePlannerTabs(active: PlannerMode) {
  return computed(() => PLANNER_TABS.map((tab) => ({ ...tab, active: tab.value === active })))
}
