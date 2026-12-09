// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import type { StartTurnParams } from '../ports'

export type RunKind = 'turn' | 'clear' | 'compact' | 'remote'

export const newConversationId = (): string => randomUUID().replaceAll('-', '')

export function kindOf(prompt: string): RunKind {
  const t = prompt.trim()
  if (t === '/clear') return 'clear'
  if (t === '/remote-control' || t.startsWith('/remote-control ')) return 'remote'
  return t === '/compact' || t.startsWith('/compact ') ? 'compact' : 'turn'
}

export function workspacesOf(p: Pick<StartTurnParams, 'cwd' | 'additionalDirectories'>): string[] {
  return [p.cwd, ...(p.additionalDirectories ?? []).filter((d) => d !== p.cwd && existsSync(d))]
}
