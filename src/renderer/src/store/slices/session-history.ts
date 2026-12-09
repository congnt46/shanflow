// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SubAgentMeta } from '@shared/protocol'
import type { State, ThreadItem, ThreadNotice } from '../types'
import {
  historyRead,
  keepShownIds,
  latestPlan,
  endPlans,
  stampReplayWork,
  type HistoryGap,
  type HistoryRead
} from '../thread-reconcile'
import { historyToThreadItems } from '../../thread/history-items'
import { nextId } from '../ids'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'
import { advertisedWindow } from '../context-window'
import { without } from '../session-sweep'
import { turnRunning } from '../session-status'

const api = window.api
const log = trace('store')

async function fetchHistoryItems(sessionId: string, opts?: { all: true }): Promise<HistoryRead> {
  return historyRead(opts ? await api.getHistory(sessionId, opts) : await api.getHistory(sessionId))
}

async function fetchSubAgentRuns(sessionId: string): Promise<Record<string, ThreadItem[]>> {
  try {
    const runs = await api.getSubAgentRuns(sessionId)
    const out: Record<string, ThreadItem[]> = {}
    for (const [parentId, items] of Object.entries(runs)) {
      out[parentId] = historyToThreadItems(items, nextId)
    }
    return out
  } catch {
    return {}
  }
}

async function fetchSubAgentMeta(sessionId: string): Promise<Record<string, SubAgentMeta>> {
  try {
    return await api.getSubAgentMeta(sessionId)
  } catch {
    return {}
  }
}

export async function fetchWorkflowAgentRun(sessionId: string, agentId: string): Promise<ThreadItem[]> {
  try {
    return historyToThreadItems(await api.getWorkflowAgentHistory(sessionId, agentId), nextId)
  } catch {
    return []
  }
}

export async function fetchSubAgentEffort(sessionId: string, agentId: string): Promise<string | undefined> {
  try {
    return await api.getSubAgentEffort(sessionId, agentId)
  } catch {
    return undefined
  }
}

const TRANSCRIPT_ROLES = new Set<ThreadItem['role']>([
  'user',
  'wake',
  'assistant',
  'notice',
  'action',
  'plan',
  'planRecord',
  'thinking',
  'carried'
])

const TRANSCRIPT_NOTICES = new Set<ThreadNotice['kind']>(['failed', 'stopped'])

function isLiveOnly(it: ThreadItem): boolean {
  if (it.role === 'nestRecord') return it.record.kind === 'report-waits'
  if (it.role === 'notice') return !TRANSCRIPT_NOTICES.has(it.notice.kind)
  if (!TRANSCRIPT_ROLES.has(it.role)) return true
  return it.role === 'user' && !!it.failed
}

const roleId = (it: ThreadItem): string => `${it.role} ${it.id}`

const isOpenCard = (it: ThreadItem): boolean =>
  !TRANSCRIPT_ROLES.has(it.role) && 'status' in it && it.status === 'pending'

function carryOpenCards(prev: ThreadItem[], next: ThreadItem[], upTo: number): ThreadItem[] {
  const out = [...next]
  let carried = false
  prev.slice(0, upTo).forEach((it, i) => {
    if (!isOpenCard(it) || out.some((m) => m.id === it.id)) return
    const anchor = prev.slice(0, i).findLast((p) => out.some((m) => m.id === p.id))
    out.splice(anchor ? out.findIndex((m) => m.id === anchor.id) + 1 : out.length, 0, it)
    carried = true
  })
  return carried ? out : next
}

function withGap(
  gaps: Record<string, HistoryGap>,
  id: string,
  gap: HistoryGap | null
): Record<string, HistoryGap> {
  if (gap) return { ...gaps, [id]: gap }
  const { [id]: _gone, ...rest } = gaps
  return rest
}

export type HistoryState = 'loaded' | 'owed' | 'error'

function enterSession(set: StoreSet, get: StoreGet, id: string): void {
  log('openSession', { sid: id })
  const switching = get().activeId !== id
  if (switching) {
    get().leaveTm()
    get().clearBranchChanges()
  }
  set({
    activeId: id,
    view: 'session',
    agentStack: [],
    magnify: null,
    focusedPeerId: null,
    changesScope: null,
    ...(switching ? { compareBase: null, reviewWalk: null } : {}),
    freshStop: {}
  })
  if (get().unseen[id]) set((s) => ({ unseen: { ...s.unseen, [id]: false } }))
  const session = get().sessions.find((s) => s.id === id)
  if (session) {
    set({ selectedProjectId: session.projectId, playgroundPicked: false })
    get().applyProjectDockPrefs(session.projectId)
  }
  api.resumeSession(id).catch(() => {})
  set((s) => ({ inbox: { ...s.inbox, [id]: 0 } }))
  api.markRead(id).catch(() => {})
  get().loadChanges(id)
  api.gitBranch(id).then((b) => set((s) => ({ branches: { ...s.branches, [id]: b } })))
  if (!get().usage[id]) seedUsage(set, id)
}

function seedUsage(set: StoreSet, id: string): void {
  api.getUsage(id).then((u) => {
    if (!u) return
    set((s) =>
      s.usage[id]
        ? s
        : {
            usage: {
              ...s.usage,
              [id]: {
                ...u,
                contextWindow: u.contextWindow ?? advertisedWindow(s, id),
                costUsd: u.costUsd ?? 0,
                tokens: u.tokens ?? 0
              }
            }
          }
    )
  })
}

type Merge = (s: State, read: HistoryRead) => ThreadItem[] | undefined

function appliedRead(s: State, id: string, read: HistoryRead, thread: ThreadItem[]): Partial<State> {
  const running = turnRunning(s, id)
  const plan = running ? undefined : latestPlan(read.items)
  return {
    threads: { ...s.threads, [id]: endPlans(thread, running) },
    historyState: { ...s.historyState, [id]: running ? 'owed' : 'loaded' },
    historyGap: withGap(s.historyGap, id, read.gap),
    plans: plan ? { ...s.plans, [id]: plan } : s.plans,
    turnWork: { ...stampReplayWork(read.work, thread), ...s.turnWork }
  }
}

async function readHistory(set: StoreSet, id: string, merge: Merge, opts?: { all: true }): Promise<void> {
  try {
    const read = await fetchHistoryItems(id, opts)
    set((s) => {
      const thread = merge(s, read)
      return thread ? appliedRead(s, id, read, thread) : { historyState: { ...s.historyState, [id]: 'owed' } }
    })
  } catch (err) {
    log.error('history.err', { sid: id, err: String(err) })
    set((s) => ({ historyState: { ...s.historyState, [id]: 'error' } }))
  }
  const [runs, meta] = await Promise.all([fetchSubAgentRuns(id), fetchSubAgentMeta(id)])
  set((s) => ({
    subAgentRuns: { ...s.subAgentRuns, [id]: runs },
    subAgentMeta: { ...s.subAgentMeta, [id]: meta }
  }))
}

async function seedHistory(set: StoreSet, id: string): Promise<void> {
  set((s) => ({ threads: { ...s.threads, [id]: s.threads[id] ?? [] }, historyState: without(s.historyState, id) }))
  await readHistory(set, id, (s, read) => {
    const prev = s.threads[id] ?? []
    return prev.some((it) => !isLiveOnly(it)) ? undefined : [...read.items, ...prev]
  })
}

const mergeEarlier =
  (id: string): Merge =>
  (s, read) => {
    const prev = s.threads[id] ?? []
    const first = prev.find((it) => !isLiveOnly(it))
    const next = keepShownIds(prev, read.items, isLiveOnly)
    if (!first) return [...next, ...prev]
    const at = next.findIndex((it) => it.id === first.id)
    return at > 0 ? [...next.slice(0, at), ...prev] : undefined
  }

const mergeReload =
  (id: string): Merge =>
  (s, read) => {
    if (s.unsending[id]) return undefined
    if (turnRunning(s, id)) return mergeEarlier(id)(s, read)
    const prev = s.threads[id] ?? []
    if (read.items.length === 0 && prev.some((it) => TRANSCRIPT_ROLES.has(it.role))) return undefined
    let tailStart = prev.length
    while (tailStart > 0 && isLiveOnly(prev[tailStart - 1]!)) tailStart--
    const kept = keepShownIds(prev, read.items, isLiveOnly)
    const shown = new Set(kept.map(roleId))
    const carriedTail = prev.slice(tailStart).filter((it) => !shown.has(roleId(it)))
    return [...carryOpenCards(prev, kept, tailStart), ...carriedTail]
  }

async function ensureHistory(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  if (get().historyState[id] === 'loaded') return
  if (!get().threads[id]?.length) return seedHistory(set, id)
  await get().reloadHistory(id)
}

async function openSessionImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  enterSession(set, get, id)
  await ensureHistory(set, get, id)
}

function reloadHistoryImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  const all = !!get().historyAll[id]
  log('reloadHistory', { sid: id, all })
  return readHistory(set, id, mergeReload(id), all ? { all: true } : undefined)
}

function loadFullHistoryImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  set((s) => ({ historyAll: { ...s.historyAll, [id]: true } }))
  log('loadFullHistory', { sid: id })
  return readHistory(set, id, mergeReload(id), { all: true })
}

async function repairSessionImpl(set: StoreSet, get: StoreGet, id: string): Promise<number> {
  const fixed = await api.repairSession(id)
  if (fixed > 0 && get().threads[id] !== undefined) await get().reloadHistory(id)
  return fixed
}

export function historyActions(
  set: StoreSet,
  get: StoreGet
): {
  openSession(id: string): Promise<void>
  reloadHistory(id: string): Promise<void>
  retryHistory(id: string): Promise<void>
  loadFullHistory(id: string): Promise<void>
  repairSession(id: string): Promise<number>
} {
  return {
    openSession: (id) => openSessionImpl(set, get, id),
    reloadHistory: (id) => reloadHistoryImpl(set, get, id),
    retryHistory: (id) => ensureHistory(set, get, id),
    loadFullHistory: (id) => loadFullHistoryImpl(set, get, id),
    repairSession: (id) => repairSessionImpl(set, get, id)
  }
}
