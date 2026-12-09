// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, SessionStatus } from '@shared/protocol'
import type { State } from '../../store/types'
import { shownStatuses } from '../../store/session-status'
import { effectiveStatus } from '../lib/presence'

const NEEDS_YOU = new Set<SessionStatus>(['awaiting-permission', 'awaiting-input', 'stopped', 'error'])

type CountInput = Pick<State, 'sessions' | 'statuses' | 'tasks'>
type CountState = Pick<State, 'sessions' | 'statuses' | 'presenceLit' | 'runMeta' | 'runPhase' | 'tasks'>

let last: { input: CountInput; byProject: Map<ProjectId, number> } | undefined

const sameInput = (a: CountInput, b: CountInput): boolean =>
  a.sessions === b.sessions && a.statuses === b.statuses && a.tasks === b.tasks

function countsByProject(s: CountState): Map<ProjectId, number> {
  const input = { sessions: s.sessions, statuses: shownStatuses(s), tasks: s.tasks }
  if (last && sameInput(last.input, input)) return last.byProject
  const byProject = new Map<ProjectId, number>()
  for (const x of input.sessions) {
    const n = byProject.get(x.projectId) ?? 0
    byProject.set(x.projectId, n + (NEEDS_YOU.has(effectiveStatus(input.statuses[x.id] ?? x.status, s.tasks[x.id])) ? 1 : 0))
  }
  last = { input, byProject }
  return byProject
}

export const needsYouCount = (s: CountState, projectId: ProjectId): number => countsByProject(s).get(projectId) ?? 0
