// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readFileSync, rmSync } from 'fs'
import type { ClaudeAccount, ClaudeAuthWithoutConnectors, SupportedModel } from '@shared/protocol'
import { atomicWriteSync } from '../platform/atomic-write'

export interface SavedProbe {
  savedAt: number
  models: SupportedModel[]
  login: ClaudeAuthWithoutConnectors | null
  account: ClaudeAccount
}

export function loadProbe(path: string): SavedProbe | undefined {
  try {
    const saved = JSON.parse(readFileSync(path, 'utf8')) as SavedProbe
    return Array.isArray(saved.models) && typeof saved.savedAt === 'number' ? saved : undefined
  } catch {
    return undefined
  }
}

export function saveProbe(path: string, saved: SavedProbe): void {
  try {
    atomicWriteSync(path, JSON.stringify(saved))
  } catch {
  }
}

export function dropProbe(path: string): void {
  rmSync(path, { force: true })
}
