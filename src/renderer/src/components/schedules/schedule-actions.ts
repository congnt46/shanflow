// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { RunNowResult, ScheduleDraft, ScheduleTarget, ScheduleView, SessionStatus } from '@shared/protocol'
import { useStore } from '../../store'
import { sessionStatus } from '../../store/session-status'
import { liveRunSession } from '../../store/schedule-selectors'
import { trace } from '../lib/trace'
import { focusRowOnMount } from './focus'
import { deadlineTitle, pendingDeadline } from './list-status'
import type { RunLive } from './run-outcome'
import { firstLine, onceWords } from './when-words'

const log = trace('schedules')
const CLOCK_TICK_MS = 30_000

export function useClock(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS)
    return () => clearInterval(timer)
  }, [])
  return now
}

export const isRepeat = (view: ScheduleView): boolean => view.target.kind === 'session'

export const targetSession = (target: ScheduleTarget): string | undefined =>
  target.kind === 'session' ? target.sessionId : undefined

export const scheduleName = (view: ScheduleView): string => (isRepeat(view) ? firstLine(view.prompt) : view.name)

export const whenSummary = (view: ScheduleView, now: number): string =>
  view.when.kind === 'once' ? onceWords(view.when.at, now) : view.frequency.summary

const WAITING: ReadonlySet<SessionStatus> = new Set(['awaiting-permission', 'awaiting-input'])

export function useRunFacts(view: ScheduleView): RunLive & { needTitle?: string | undefined; needAt?: number | undefined } {
  const sid = view.running ? liveRunSession(view) : undefined
  const status = useStore((s) => (sid ? sessionStatus(s, sid) : undefined))
  const waits = !!sid && !!status && WAITING.has(status)
  const needTitle = useStore((s) => (waits && sid ? deadlineTitle(pendingDeadline(s.threads[sid], s.gateDeadlines)) : undefined))
  const needAt = useStore((s) => (waits && sid ? pendingDeadline(s.threads[sid], s.gateDeadlines)?.at : undefined))
  return { status, needTitle, needAt, unseen: false }
}

export function draftOf(view: ScheduleView): ScheduleDraft {
  return {
    id: view.id,
    projectId: view.projectId,
    name: view.name,
    prompt: view.prompt,
    when: view.when,
    target: view.target,
    engine: view.engine,
    model: view.model,
    effort: view.effort,
    permissionMode: view.permissionMode
  }
}

export interface ScheduleActions {
  runNow(view: ScheduleView): void
  openRun(view: ScheduleView): void
  edit(view: ScheduleView): void
  duplicate(view: ScheduleView): void
  openRepeat(view: ScheduleView): void
  stop(view: ScheduleView): void
  setEnabled(view: ScheduleView, on: boolean): void
}

const HINT_MS = 4000

function flashHint(hint: string): void {
  useStore.setState({ hint })
  setTimeout(() => {
    if (useStore.getState().hint === hint) useStore.setState({ hint: null })
  }, HINT_MS)
}

async function afterRunNow(id: string, result: RunNowResult, openRun: (view: ScheduleView) => void): Promise<void> {
  if (result.started) return
  log.warn('run-now.not-started', { id, why: result.why.kind })
  if (result.why.kind === 'error') return flashHint(`Didn’t start: ${result.why.message}`)
  if (result.why.kind !== 'previous-still-running') return
  await useStore.getState().loadSchedules()
  const fresh = useStore.getState().schedules.find((t) => t.id === id)
  if (fresh) openRun(fresh)
}

export function useScheduleActions(): ScheduleActions {
  const openSession = useStore((s) => s.openSession)
  const openScheduleForm = useStore((s) => s.openScheduleForm)
  const runScheduleNow = useStore((s) => s.runScheduleNow)
  const deleteSchedule = useStore((s) => s.deleteSchedule)
  const openSchedulePopover = useStore((s) => s.openSchedulePopover)
  const setScheduleEnabled = useStore((s) => s.setScheduleEnabled)
  const openRun = (view: ScheduleView): void => {
    const sid = liveRunSession(view)
    if (sid) void openSession(sid)
  }
  return {
    runNow: (view) => {
      if (view.running) return openRun(view)
      log('run-now', { id: view.id })
      void runScheduleNow(view.id).then((result) => afterRunNow(view.id, result, openRun))
    },
    openRun,
    edit: (view) => openScheduleForm(draftOf(view), view.id),
    duplicate: (view) => {
      const { id: _id, ...draft } = draftOf(view)
      openScheduleForm({ ...draft, name: `${view.name} (copy)` })
    },
    openRepeat: (view) => {
      if (view.target.kind === 'session') openSchedulePopover(view.target.sessionId)
    },
    stop: (view) => {
      log('stop-repeat', { id: view.id })
      void deleteSchedule(view.id)
    },
    setEnabled: (view, on) => {
      log(on ? 'resume' : 'pause', { id: view.id })
      focusRowOnMount(view.id)
      void setScheduleEnabled(view.id, on)
    }
  }
}
