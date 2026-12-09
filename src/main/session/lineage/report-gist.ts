// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CodeReviewOpenFinding, HistoryItem, HistoryPage, SessionId, StoredNestRecord } from '@shared/protocol'
import { deriveCodeReviews, openFindings, type CodeReviewEvent } from '@shared/code-review'
import { GIST_CUT, GIST_MAX_CHARS } from '@shared/nesting'

export function capGist(text: string): string {
  const t = text.trim()
  if (t.length <= GIST_MAX_CHARS) return t
  const cut = t.slice(0, GIST_MAX_CHARS)
  const lastSpace = cut.search(/\s\S*$/)
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}${GIST_CUT}`
}

const isNextPrompt = (endedAt: number) => (it: HistoryItem): boolean =>
  it.kind === 'user' && it.at !== undefined && it.at > endedAt

function endedTurn(page: HistoryPage, endedAt: number): HistoryItem[] {
  const next = page.items.findIndex(isNextPrompt(endedAt))
  return next < 0 ? page.items : page.items.slice(0, next)
}

export function turnReply(page: HistoryPage, endedAt: number): string | undefined {
  const turn = endedTurn(page, endedAt)
  for (let i = turn.length - 1; i >= 0; i--) {
    const it = turn[i]
    if (it?.kind === 'user') break
    if (it?.kind === 'assistant' && !it.compact && it.text.trim()) return it.text.trim()
  }
  return undefined
}

export function reportGist(page: HistoryPage, endedAt: number, fallback: string): string {
  const reply = turnReply(page, endedAt)
  return capGist(reply ?? fallback)
}

export function startedByUser(page: HistoryPage, endedAt: number): boolean {
  const turn = endedTurn(page, endedAt)
  for (let i = turn.length - 1; i >= 0; i--) {
    const it = turn[i]
    if (it?.kind === 'wake') return false
    if (it?.kind === 'user') return !it.from && !it.nest
  }
  return false
}

export function reportFindings(page: HistoryPage): CodeReviewOpenFinding[] {
  const calls = page.items.flatMap((it): CodeReviewEvent[] =>
    it.kind === 'action' && it.card.codeReview ? [{ kind: 'call', id: it.card.id, call: it.card.codeReview }] : []
  )
  return openFindings(deriveCodeReviews(calls))
}

export function reportsTo(records: readonly StoredNestRecord[], parentId: SessionId): Array<{ at: number }> {
  return records.filter((r) => r.kind === 'reported' && r.peerId === parentId)
}
