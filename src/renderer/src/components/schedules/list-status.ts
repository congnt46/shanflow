// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduledRun, ScheduleView, SessionStatus } from '@shared/protocol'
import { formatClock } from '@shared/schedule-time'
import type { ThreadItem } from '../../store/types'
import { taskHasProblem } from '../../store/schedule-selectors'
import { notStarted, type RunFix, type RunGlyph, type RunLive } from './run-outcome'
import { dateWords, dayClock, dayWord, nextWords } from './when-words'

export type RowStatus =
  | { kind: 'none' }
  | { kind: 'next'; text: string; title?: string | undefined }
  | { kind: 'loud'; glyph: RunGlyph; text: string; need?: boolean; fail?: boolean; fix?: RunFix | undefined; title?: string | undefined }

export interface RowFacts {
  live: RunLive
  needTitle?: string | undefined
  now: number
}

export interface PendingDeadline {
  at: number
  denies: boolean
}

export function pendingDeadline(items: readonly ThreadItem[] | undefined, deadlines: Record<string, number>): PendingDeadline | undefined {
  let soonest: PendingDeadline | undefined
  for (const it of items ?? []) {
    const id = pendingRequestId(it)
    const at = id === undefined ? undefined : deadlines[id]
    if (at !== undefined && (soonest === undefined || at < soonest.at)) soonest = { at, denies: deniesOnSilence(it) }
  }
  return soonest
}

function pendingRequestId(it: ThreadItem): string | undefined {
  if (!('status' in it) || it.status !== 'pending') return undefined
  if (it.role === 'permission') return it.request.id
  if (it.role === 'elicitation') return it.elicitation.requestId
  return 'requestId' in it ? it.requestId : undefined
}

const deniesOnSilence = (it: ThreadItem): boolean => it.role === 'permission' && it.request.kind !== 'plan'

export function deadlineTitle(d: PendingDeadline | undefined): string | undefined {
  if (!d) return undefined
  return d.denies ? `Denied at ${formatClock(d.at)} if unanswered` : `Needs you by ${formatClock(d.at)}`
}

export function rowStatus(view: ScheduleView, facts: RowFacts): RowStatus {
  if (!view.enabled) return { kind: 'none' }
  const { status } = facts.live
  if (view.running && (status === 'awaiting-permission' || status === 'awaiting-input')) {
    const permission = status === 'awaiting-permission'
    return { kind: 'loud', glyph: permission ? 'perm' : 'ask', text: 'Needs you', need: true, title: facts.needTitle }
  }
  if (view.running) return { kind: 'loud', glyph: 'run', text: 'Running', title: startedTitle(view) }
  if (taskHasProblem(view)) return problemStatus(view, facts.now)
  if (view.nextFireAt === null) return { kind: 'none' }
  return { kind: 'next', text: nextWords(view.nextFireAt, facts.now), title: nextTitle(view, facts.now) }
}

function startedTitle(view: ScheduleView): string | undefined {
  const run = view.runs.find((r) => r.outcome === 'running')
  return run ? `Started ${formatClock(run.firedAt)}` : undefined
}

function problemStatus(view: ScheduleView, now: number): RowStatus {
  const run = view.runs.find((r) => r.outcome !== 'running')
  const why = run?.outcome === 'failed' ? null : notStarted(run?.why)
  const title = run ? problemTitle(run, now) : undefined
  return { kind: 'loud', glyph: 'x', fail: true, text: why ? why.short : 'Failed', fix: why?.fix, title }
}

function problemTitle(run: ScheduledRun, now: number): string {
  const which = `${dayWord(run.scheduledFor, now)}’s ${formatClock(run.scheduledFor)} run`
  if (run.outcome === 'failed') return `${which} failed: ${run.why?.kind === 'error' ? run.why.message : 'the session ended on an error'}`
  const why = notStarted(run.why)
  return `${which} didn’t start: ${why.title ?? why.text}`
}

function nextTitle(view: ScheduleView, now: number): string | undefined {
  if (view.expiresAt !== undefined) return `Ends ${dateWords(view.expiresAt)}`
  const last = view.runs.find((r) => r.outcome === 'done' && r.endedAt !== undefined)
  return last?.endedAt ? `Last run finished ${dayClock(last.endedAt, now)}` : undefined
}

export function leadGlyph(view: ScheduleView, status: SessionStatus | undefined, unseen: boolean): RunGlyph | null {
  if (view.target.kind === 'session') return null
  if (status === 'awaiting-permission') return 'perm'
  if (status === 'awaiting-input') return 'ask'
  if (status === 'running') return 'run'
  if (taskHasProblem(view)) return view.runs.find((r) => r.outcome !== 'running')?.outcome === 'failed' ? 'error' : 'x'
  return unseen ? 'done' : null
}
