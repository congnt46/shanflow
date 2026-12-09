// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from './store'
import { navTarget, placeOf, type NavPlace } from './store/slices/nav-history'
import { trace } from './components/lib/trace'
import { focusRowOnMount } from './components/schedules/focus'

type AppState = ReturnType<typeof useStore.getState>

const log = trace('nav')

const OPEN_PAGE: Record<Exclude<NavPlace['view'], 'session'>, (s: AppState) => void> = {
  new: (s) => s.openNew(),
  history: (s) => s.openHistory(),
  schedules: (s) => s.openSchedules(),
  dashboard: (s) => s.openDashboard()
}

export function openSessionAnywhere(s: AppState, id: string): void {
  const projectId = s.sessions.find((x) => x.id === id)?.projectId
  const ws = s.projects.find((p) => p.id === projectId)?.workspaceId
  if (ws && ws !== s.activeWorkspaceId) s.switchWorkspace(ws, id)
  else void s.openSession(id)
}

export function stepPlace(s: AppState, dir: 1 | -1, sessionsOnly = false): void {
  const task = dir === -1 && !sessionsOnly ? taskPage(s) : null
  if (task) {
    focusRowOnMount(task)
    s.openSchedules(null)
    return
  }
  const to = s.stepNav(dir, sessionsOnly)
  if (!to) return
  log('place.step', { dir, view: to.view, sessionsOnly })
  if (to.view === 'session') openSessionAnywhere(s, to.id)
  else OPEN_PAGE[to.view](s)
}

const taskPage = (s: AppState): string | null => (s.view === 'schedules' ? s.scheduleTaskId : null)

export const canStepPlace = (s: AppState, dir: 1 | -1): boolean => (dir === -1 && !!taskPage(s)) || navTarget(s, dir) !== undefined

export function useNavRecorder(): void {
  useEffect(() => {
    const note = (s: AppState): void => {
      const p = placeOf(s)
      if (p) s.notePlace(p)
    }
    note(useStore.getState())
    return useStore.subscribe((s, prev) => {
      if (s.view !== prev.view || s.activeId !== prev.activeId) note(s)
    })
  }, [])
}
