// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isTurnChromeTool } from '@shared/tool-kind'
import { isInterruptNotice, pruneDeadBranches } from '../transcript'
import { frameBytes, importerTurns, tokensOf, type ImporterTurn } from './carry-estimate'
import type { FrameContentBlock, TranscriptFrame } from './transcript-frame'

export { importerTokens } from './carry-estimate'

export const CARRY_BUDGET_TOKENS = 100_000

export interface CleanedCarry {
  lines: string[]
  turns: number
  summary: boolean
  omitted: number
}

const COMMAND_ECHO = /^\s*<(?:local-)?command-/

export function cleanCarry(raw: string, deadRoots: string[], budget = CARRY_BUDGET_TOKENS): CleanedCarry {
  const lineOf = parsedLines(raw)
  const live = pruneDeadBranches(firstSightings([...lineOf.keys()]), deadRoots)
  const frames = withoutTurnChrome(fromLastCompaction(live).filter((f) => !isNoise(f)))
  const turns = importerTurns(frames)
  const first = turns[0]?.summary ? 1 : 0
  const omitted = overBudget(turns, first, budget)
  const kept = omitted ? [...frames.slice(0, turns[first]!.at), ...frames.slice(turns[first + omitted]!.at)] : frames
  const lines = newestWithin(kept, budget).map((f) => lineOf.get(f)!)
  return { lines, turns: turns.length - first - omitted, summary: first === 1, omitted }
}

function parsedLines(raw: string): Map<TranscriptFrame, string> {
  const out = new Map<TranscriptFrame, string>()
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try {
      const frame: unknown = JSON.parse(line)
      if (typeof frame === 'object' && frame !== null) out.set(frame as TranscriptFrame, line)
    } catch {
    }
  }
  return out
}

function firstSightings(frames: TranscriptFrame[]): TranscriptFrame[] {
  const seen = new Set<string>()
  return frames.filter((f) => {
    if (typeof f.uuid !== 'string' || !f.uuid) return true
    if (seen.has(f.uuid)) return false
    seen.add(f.uuid)
    return true
  })
}

function fromLastCompaction(frames: TranscriptFrame[]): TranscriptFrame[] {
  const at = frames.findLastIndex((f) => f.type === 'system' && f.subtype === 'compact_boundary')
  return at < 0 ? frames : frames.slice(at)
}

const userText = (f: TranscriptFrame): string => {
  const content = f.message?.content
  if (typeof content === 'string') return content
  return (content ?? []).flatMap((b) => (b?.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')
}

function isNoise(f: TranscriptFrame): boolean {
  if (f.isMeta === true) return true
  if (f.type === 'assistant') return f.isApiErrorMessage === true || f.message?.model === '<synthetic>'
  if (f.type !== 'user') return false
  const text = userText(f)
  return COMMAND_ECHO.test(text) || isInterruptNotice(text)
}

function withoutTurnChrome(frames: TranscriptFrame[]): TranscriptFrame[] {
  const chrome = new Set<string>()
  const isChrome = (b: FrameContentBlock): boolean => {
    if (b.type === 'tool_use' && isTurnChromeTool(b.name) && b.id) chrome.add(b.id)
    return b.type === 'tool_use' ? isTurnChromeTool(b.name) : b.type === 'tool_result' && chrome.has(b.tool_use_id ?? '')
  }
  return frames.filter((f) => {
    const content = f.message?.content
    return !Array.isArray(content) || !content.length || !content.every(isChrome)
  })
}

function overBudget(turns: ImporterTurn[], first: number, budget: number): number {
  let bytes = turns.reduce((n, t) => n + t.bytes, 0)
  let k = first
  while (k < turns.length - 1 && tokensOf(bytes) > budget) bytes -= turns[k++]!.bytes
  return k - first
}

function newestWithin(frames: TranscriptFrame[], budget: number): TranscriptFrame[] {
  const turns = importerTurns(frames)
  let bytes = turns.reduce((n, t) => n + t.bytes, 0)
  const start = (turns.at(-1)?.at ?? frames.length) + 1
  let cut = start
  while (cut < frames.length - 1 && tokensOf(bytes) > budget) bytes -= frameBytes(frames[cut++]!)
  return cut === start ? frames : [...frames.slice(0, start), ...frames.slice(cut)]
}
