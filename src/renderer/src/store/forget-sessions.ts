// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './types'
import type { StoreGet, StoreSet } from './slices/kit'
import { sweepSessionRecords } from './session-sweep'
import { clearChangeTimer } from './slices/review'
import { releaseHolds } from './live-hold'

export function forgetSessions(
  set: StoreSet,
  get: StoreGet,
  ids: ReadonlySet<string>,
  extra: (s: State) => Partial<State> = () => ({})
): void {
  if (ids.size === 0) return
  for (const id of ids) {
    clearChangeTimer(id)
    releaseHolds(id)
  }
  set((s) => ({
    ...[...ids].reduce<State>((acc, id) => ({ ...acc, ...sweepSessionRecords(acc, id) }), s),
    sessions: s.sessions.filter((x) => !ids.has(x.id)),
    ...extra(s)
  }))
  if (ids.has(get().activeId ?? '')) get().openHistory()
}
