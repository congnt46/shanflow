// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CODEX_CREDENTIALS_REJECTED_MESSAGE, isCodexSession } from '@shared/codex'
import type { AgentEvent, FailureKind } from '@shared/protocol'
import { appendItem, filterThread, holdsAnchor, nextId, settleSteers, turnPlanIndex } from '../helpers'
import type { EventHandlers, StoreGet, StoreSet } from './kit'
import { trace } from '../../components/lib/trace'
import { resolveUnsend } from './turn-unsend'
import { releaseHolds } from '../live-hold'
import { endRunPatch } from '../run-end'
import { sessionEngineOf } from '../context-window'
import { patchPhase } from '../run-phase'
import { without } from '../session-sweep'
import { endPlans, workAnchors } from '../thread-reconcile'
import type { State } from '../types'

const evlog = trace('event')

const CARD_FAILURES: ReadonlySet<FailureKind> = new Set(['auth', 'billing', 'refusal', 'model', 'engine'])

function reloadCompacted(get: StoreGet, sid: string): void {
  get().refreshUsage(sid)
  if (get().activeId === sid) get().reloadHistory(sid)
}

export function afterIdle(get: StoreGet, sid: string, before: State): void {
  if (before.runPhase[sid]?.recompacted) {
    evlog('compaction.settled', { sid, reload: get().activeId === sid })
    reloadCompacted(get, sid)
  } else if (get().historyState[sid] === 'owed') get().reloadHistory(sid)
}

function dropAbandonedPlan(s: State, sid: string): Partial<State> {
  const steps = s.plans[sid]
  const abandoned = !!steps?.length && !steps.every((p) => p.status === 'done')
  return abandoned ? { plans: without(s.plans, sid) } : {}
}

function stopPlan(s: State, sid: string): Partial<State> {
  const items = s.threads[sid] ?? []
  const at = turnPlanIndex(items)
  const plan = items[at]
  if (plan?.role !== 'plan' || !plan.steps.some((p) => p.status === 'in-progress')) return s
  const steps = plan.steps.map((p) => (p.status === 'in-progress' ? { ...p, status: 'pending' as const } : p))
  return { threads: { ...s.threads, [sid]: items.with(at, { ...plan, steps }) } }
}

function endTurnPlan(s: State, sid: string): Partial<State> {
  const items = s.threads[sid]
  const ended = items && endPlans(items, false)
  return ended === items ? s : { threads: { ...s.threads, [sid]: ended! } }
}

export const terminalEvents: EventHandlers<
  'turn.interrupted' | 'turn.unsend' | 'turn.completed' | 'turn.error' | 'turn.work'
> = {
  'turn.unsend': (set, get, e) => {
    evlog('turn.unsend', { sid: e.sessionId, unsent: e.unsent })
    resolveUnsend(set, get, e.sessionId, e.unsent)
  },

  'turn.interrupted': (set, get, e) => {
    const sid = e.sessionId
    evlog('turn.interrupted', { sid })
    releaseHolds(sid)
    if (sid === get().activeId) set((s) => ({ freshStop: { ...s.freshStop, [sid]: true } }))
    set((s) => ({ ...endRunPatch(s, sid, 'stopped'), ...dropAbandonedPlan(s, sid) }))
    set((s) => stopPlan(s, sid))
    set((s) => settleSteers(s, sid))
    if (e.checkpointUuid) stampAnchor(set, sid, e.turnId, e.checkpointUuid)
  },

  'turn.completed': (set, get, e) => {
    const sid = e.sessionId
    evlog('turn.completed', { sid, turnId: e.turnId, willContinue: !!e.willContinue })
    set((s) => ({ ...endRunPatch(s, sid, 'completed'), ...keyWorked(s, sid) }))
    if (e.willContinue) {
      set((s) => ({
        threads: filterThread(s.threads, sid, (it) => !(it.role === 'assistant' && it.turnId === e.turnId))
      }))
      get().refreshUsage(sid)
      return
    }
    set((s) => endTurnPlan(s, sid))
    if (get().activeId !== sid) set((s) => ({ unseen: { ...s.unseen, [sid]: true } }))
    if (get().activeId === sid) get().loadChanges(sid)
    if (get().runPhase[sid]?.awaitingCompact) {
      evlog('compact.turn-done', { sid, reload: get().activeId === sid })
      set((s) => patchPhase(s, sid, { awaitingCompact: undefined }))
      reloadCompacted(get, sid)
    }
    if (e.checkpointUuid) stampAnchor(set, sid, e.turnId, e.checkpointUuid)
    set((s) => patchPhase(s, sid, { turnDone: true }))
  },

  'turn.work': (set, _get, e) => {
    set((s) => {
      const anchor = workAnchors(s.threads[e.sessionId] ?? []).get(e.promptId ?? e.turnId)
      if (!anchor) return s
      return { turnWork: { ...s.turnWork, [anchor]: { ...e.work, ...(e.fallback && { fallback: true }) } } }
    })
  },

  'turn.error': (set, get, e) => {
    const sid = e.sessionId
    evlog('turn.error', { sid, turnId: e.turnId, message: e.message })
    releaseHolds(sid)
    set((s) => endRunPatch(s, sid, 'failed'))
    set((s) => stopPlan(s, sid))
    appendItem(set, sid, {
      id: e.itemId ?? nextId(),
      role: 'notice',
      turnId: e.turnId,
      notice: { kind: 'failed', failure: e.failure, message: e.message, ...(e.planLimit ? { planLimit: true } : {}) },
      ...(CARD_FAILURES.has(e.failure) ? { live: true } : {})
    })
    if (e.checkpointUuid) stampAnchor(set, sid, e.turnId, e.checkpointUuid)
    if (e.failure === 'auth') set(signInFailed(get(), e))
  }
}

const isCodex = (s: State, sid: string): boolean => s.sessions.some((x) => x.id === sid && isCodexSession(x))

const keyWorked = (s: State, sid: string): Partial<State> => (s.codexKeyRejected && isCodex(s, sid) ? { codexKeyRejected: false } : {})

function signInFailed(s: State, e: Extract<AgentEvent, { type: 'turn.error' }>): Partial<State> {
  const engine = sessionEngineOf(s, e.sessionId)
  if (engine === 'claude') return { claudeSignedIn: false }
  if (engine !== 'codex') return {}
  const apiKey = s.engineAuth.codex?.account === 'apiKey'
  return { codexFreshLogin: false, codexKeyRejected: apiKey && e.message === CODEX_CREDENTIALS_REJECTED_MESSAGE }
}

function stampAnchor(set: StoreSet, sid: string, turnId: string, uuid: string): void {
  set((s) => {
    const buffered = s.glossBuffer[uuid]
    const items = (s.threads[sid] ?? []).map((it) =>
      holdsAnchor(it) && it.turnId === turnId
        ? { ...it, checkpointUuid: uuid, ...(buffered ? { gloss: buffered } : {}) }
        : it
    )
    const turnIdx = items.findIndex((it) => holdsAnchor(it) && it.turnId === turnId)
    for (let i = (turnIdx < 0 ? items.length : turnIdx) - 1; i >= 0; i--) {
      const it = items[i]!
      if (it.role !== 'user' || it.steeredIn || it.steer) continue
      if (!it.checkpointUuid) items[i] = { ...it, checkpointUuid: uuid }
      break
    }
    const threads = { ...s.threads, [sid]: items }
    if (!buffered) return { threads }
    const { [uuid]: _drop, ...glossBuffer } = s.glossBuffer
    return { threads, glossBuffer }
  })
}
