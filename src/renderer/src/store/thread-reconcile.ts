// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryPage, PlanStep, ReplayedWork } from '@shared/protocol'
import { historyToThreadItems } from '../thread/history-items'
import type { CompactMeta, ThreadItem } from './types'
import { nextId } from './ids'

const opensTurn = (role: ThreadItem['role']): boolean => role === 'user' || role === 'wake'

const openerKey = (it: ThreadItem): string | undefined =>
  it.role === 'user' ? (it.promptId ?? it.checkpointUuid) : it.role === 'wake' ? it.id : undefined

export function workAnchors(items: ThreadItem[]): Map<string, string> {
  const out = new Map<string, string>()
  items.forEach((it, i) => {
    const key = openerKey(it)
    const anchor = it.role === 'wake' ? it : items[i + 1]
    if (key !== undefined && anchor && (anchor === it || !opensTurn(anchor.role))) out.set(key, anchor.id)
  })
  return out
}

export interface HistoryGap {
  bytes: number
  items: number
}

export interface HistoryRead {
  items: ThreadItem[]
  work: Record<string, ReplayedWork>
  gap: HistoryGap | null
}

export function historyRead(page: HistoryPage): HistoryRead {
  const gap =
    page.truncatedBytes || page.droppedItems ? { bytes: page.truncatedBytes ?? 0, items: page.droppedItems ?? 0 } : null
  const work: Record<string, ReplayedWork> = {}
  for (const h of page.items) if ((h.kind === 'user' || h.kind === 'wake') && h.id && h.work) work[h.id] = h.work
  return { items: historyToThreadItems(page.items, nextId), work, gap }
}

export function stampReplayWork(work: Record<string, ReplayedWork>, items: ThreadItem[]): Record<string, ReplayedWork> {
  const out: Record<string, ReplayedWork> = {}
  for (const [key, anchor] of workAnchors(items)) if (work[key]) out[anchor] = work[key]
  return out
}

function mainKey(it: ThreadItem): string {
  if (it.role === 'user') return `user ${it.promptId ?? it.checkpointUuid ?? it.id}`
  if (it.role === 'question') return `question ${it.toolUseId}`
  return `${it.role} ${it.id}`
}

const textKey = (tag: string, text: string): string =>
  `${tag} ${text.length}:${text.slice(0, 64)}:${text.length > 128 ? text.slice(-64) : ''}`

function shownKey(it: ThreadItem): string | undefined {
  switch (it.role) {
    case 'user':
      return textKey('u', it.text)
    case 'assistant':
      return textKey('a', it.text)
    case 'notice':
      return textKey('n', it.notice.kind === 'failed' ? it.notice.message : it.notice.kind)
    case 'thinking':
      return textKey('t', it.text)
    case 'wake':
      return `w ${it.tasks.map((t) => t.taskId).join(' ')}`
    case 'plan':
      return 'p'
    default:
      return undefined
  }
}

const figuresKey = (c: CompactMeta): string => `${c.preTokens}`

function withLiveCompactFacts(prev: ThreadItem[], next: ThreadItem[]): ThreadItem[] {
  const live = new Map<string, CompactMeta>()
  for (const p of prev) if (p.role === 'assistant' && p.compact?.initiator) live.set(figuresKey(p.compact), p.compact)
  if (live.size === 0) return next
  let found = false
  const out = next.map((it) => {
    const facts = it.role === 'assistant' && it.compact?.preTokens != null ? live.get(figuresKey(it.compact)) : undefined
    if (!facts) return it
    found = true
    return { ...it, compact: facts } as ThreadItem
  })
  return found ? out : next
}

const LIVE_FACTS = ['gloss', 'checkpointUuid', 'compact', 'send'] as const
type LiveFacts = Partial<Record<(typeof LIVE_FACTS)[number], unknown>>

function adopt(it: ThreadItem, shown: ThreadItem): ThreadItem {
  const out: LiveFacts & { id: string } = { ...it, id: shown.id }
  for (const k of LIVE_FACTS)
    if (out[k] === undefined && (shown as LiveFacts)[k] !== undefined) out[k] = (shown as LiveFacts)[k]
  return out as ThreadItem
}

export function keepShownIds(
  prev: ThreadItem[],
  next: ThreadItem[],
  liveOnly: (it: ThreadItem) => boolean
): ThreadItem[] {
  if (!prev.length) return next
  next = withLiveCompactFacts(prev, next)
  const byKey = new Map(prev.map((p, i) => [mainKey(p), i]))
  const twin = next.map((it) => byKey.get(mainKey(it)))
  const paired = new Set(twin)
  let from = 0
  twin.forEach((i, n) => {
    if (i !== undefined) {
      from = i + 1
      return
    }
    const key = shownKey(next[n]!)
    for (let j = from; key && j < prev.length && !paired.has(j); j++) {
      if (liveOnly(prev[j]!) || shownKey(prev[j]!) !== key) continue
      twin[n] = j
      paired.add(j)
      from = j + 1
      return
    }
  })
  return next.map((it, n) => {
    const i = twin[n]
    return i === undefined ? it : adopt(it, prev[i]!)
  })
}

const opensPlanTurn = (it: ThreadItem): boolean =>
  (it.role === 'user' && !it.steer && !it.steeredIn) || it.role === 'wake'

export function turnPlanIndex(items: ThreadItem[]): number {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.role === 'plan') return i
    if (opensPlanTurn(it)) return -1
  }
  return -1
}

type PlanItem = Extract<ThreadItem, { role: 'plan' }>

export function latestPlanItem(items: ThreadItem[], waiting = false): PlanItem | undefined {
  let carried = false
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.role === 'notice' && it.notice.kind === 'stopped') return undefined
    if (it.role === 'plan') return carried && !(waiting && it.steps.some((p) => p.status !== 'done')) ? undefined : it
    carried ||= opensPlanTurn(it)
  }
  return undefined
}

const ticked = (p: PlanStep): PlanStep => (p.status === 'in-progress' ? { ...p, status: 'done' } : p)

export function endPlans(items: ThreadItem[], running: boolean): ThreadItem[] {
  const last = running ? items.findLastIndex((it) => it.role === 'plan') : -1
  let out: ThreadItem[] | undefined
  items.forEach((it, i) => {
    if (it.role !== 'plan' || i === last || !it.steps.some((p) => p.status === 'in-progress')) return
    out ??= [...items]
    out[i] = { ...it, steps: it.steps.map(ticked) }
  })
  return out ?? items
}

export const latestPlan = (items: ThreadItem[]): PlanStep[] | undefined => latestPlanItem(items)?.steps
