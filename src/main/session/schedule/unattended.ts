// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { UNATTENDED_WAIT_MS } from '@shared/schedule-time'
import type { GateDeadlines } from '../gates/pending-gate'

export class UnattendedSessions implements GateDeadlines {
  private readonly sessions = new Map<string, boolean>()

  public constructor(private readonly deadlineMs = UNATTENDED_WAIT_MS) {}

  public mark(sessionId: string): void {
    this.sessions.set(sessionId, false)
  }

  public clear(sessionId: string): void {
    this.sessions.delete(sessionId)
  }

  public isMarked(sessionId: string): boolean {
    return this.sessions.has(sessionId)
  }

  public delayFor(sessionId: string): number | undefined {
    const expired = this.sessions.get(sessionId)
    if (expired === undefined) return undefined
    return expired ? 0 : this.deadlineMs
  }

  public expired(sessionId: string): void {
    if (this.sessions.has(sessionId)) this.sessions.set(sessionId, true)
  }
}
