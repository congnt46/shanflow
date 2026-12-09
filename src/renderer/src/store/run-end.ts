// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { stopTasksOnInterrupt } from '../tasks/task-fold'
import { without } from './session-sweep'
import { settleSteers } from './steer-state'
import { API_LIVE_OFF } from './turn-settle'
import { patchPhase } from './run-phase'
import type { State, ThreadItem } from './types'

export type RunEnd = 'completed' | 'stopped' | 'failed' | 'rejected'

function endRow(it: ThreadItem, end: RunEnd): ThreadItem[] {
  if (it.role === 'thinking' && it.streaming) return end === 'stopped' ? [] : [{ ...it, streaming: undefined }]
  if (it.role !== 'action' || it.card.status !== 'running' || (end !== 'stopped' && end !== 'failed')) return [it]
  return [{ ...it, card: { ...it.card, status: 'error', resultLabel: 'interrupted' } }]
}

function endThread(s: State, sid: string, end: RunEnd): Partial<State> {
  let changed = false
  const items = (s.threads[sid] ?? []).flatMap((it) => {
    const out = endRow(it, end)
    changed ||= out[0] !== it
    return out
  })
  return changed ? { threads: { ...s.threads, [sid]: items } } : {}
}

function reapLiveTasks(s: State, sid: string): Partial<State> {
  const reaped = stopTasksOnInterrupt(s.tasks[sid], Date.now())
  return reaped ? { tasks: { ...s.tasks, [sid]: reaped } } : {}
}

export function endRunPatch(s: State, sid: string, end: RunEnd): Partial<State> {
  const thread = endThread(s, sid, end)
  if (end === 'completed') return { ...thread, ...patchPhase(s, sid, { compacting: undefined, ...API_LIVE_OFF }) }
  return {
    ...thread,
    runMeta: without(s.runMeta, sid),
    runPhase: without(s.runPhase, sid),
    ...(end === 'stopped' ? reapLiveTasks(s, sid) : {})
  }
}

export function settleIdlePatch(s: State, sid: string): Partial<State> {
  return {
    ...settleSteers(s, sid),
    runMeta: without(s.runMeta, sid),
    ...patchPhase(s, sid, {
      recompacted: undefined,
      clearingContext: undefined,
      turnDone: undefined
    })
  }
}
