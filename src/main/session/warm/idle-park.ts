// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentRun, TurnCompleteInfo } from '../../ports'
import type { RunRegistry } from '../run-registry'
import type { WarmParkManager } from './warm-park'
import type { TurnSeams } from '../turn/turn-seams'
import { terminalOf, TurnEnds, type SessionTerminal } from '../turn/turn-ends'

const IDLE_DEFER_MS = 3000

export class IdleParkController {
  public readonly ends: TurnEnds
  private readonly idleDeferTimers = new Map<string, NodeJS.Timeout>()
  private readonly gateBailedSessions = new Set<string>()

  public constructor(
    private registry: RunRegistry,
    private warmPark: WarmParkManager,
    private seams: TurnSeams
  ) {
    this.ends = new TurnEnds((id) => registry.isStopped(id))
  }

  public onTurnComplete(sessionId: string, info: TurnCompleteInfo): void {
    const ctx = this.registry.ctx(sessionId)
    if (ctx?.adoptPending) ctx.adoptPending = false
    this.ends.note(sessionId, info)
    if (info.end === 'planLimit') {
      this.seams.messaging.setQueuePaused(sessionId, true)
      this.registry.advance(sessionId, 'stop')
    }
    if (info.end === 'failed' && this.seams.messaging.queuedSessionIds().includes(sessionId)) {
      this.seams.messaging.setQueuePaused(sessionId, true)
    }
    this.clearIdleDefer(sessionId)
    if (this.registry.liveRun(sessionId)) return this.parkIfIdle(sessionId)
    if (info.end === 'planLimit') this.settle(sessionId, 'stopped')
    else if (info.end === 'failed') this.settle(sessionId, 'error')
    else if (info.end === 'interrupted' && this.registry.isStopped(sessionId)) {
      this.registry.advance(sessionId, 'settle')
      this.settle(sessionId, 'stopped')
    }
    this.seams.events.publish('parkedReplyEnded', sessionId)
  }

  public onGateSettled(sessionId: string): void {
    if (!this.gateBailedSessions.has(sessionId)) return
    if (this.seams.gates.hasOpenGate(sessionId)) return
    this.gateBailedSessions.delete(sessionId)
    this.parkIfIdle(sessionId)
  }

  public finishTurn(sessionId: string, { parked }: { parked: boolean }): void {
    const compact = this.registry.ctx(sessionId)?.prompt === '/compact'
    if (!parked) this.registry.deleteCtx(sessionId)
    else this.registry.ctx(sessionId)?.asks?.splice(0)
    this.registry.deleteTarget(sessionId)
    const facts = this.ends.take(sessionId)
    const { messaging } = this.seams
    const queuedNext = messaging.queuedSessionIds().includes(sessionId) && !messaging.isQueuePaused(sessionId)
    this.settle(sessionId, terminalOf(facts))
    this.seams.events.publish('turnEnded', sessionId, facts, { parked, compact, queuedNext })
    this.seams.events.publish('reviewSignal', sessionId, 'recompute')
  }

  public clearIdleDefer(sessionId: string): void {
    this.gateBailedSessions.delete(sessionId)
    this.clearIdleTimer(sessionId)
  }

  public clearIdleTimer(sessionId: string): void {
    const timer = this.idleDeferTimers.get(sessionId)
    if (!timer) return
    clearTimeout(timer)
    this.idleDeferTimers.delete(sessionId)
  }

  public disposeTimers(): void {
    for (const t of this.idleDeferTimers.values()) clearTimeout(t)
    this.idleDeferTimers.clear()
  }

  private settle(sessionId: string, terminal: SessionTerminal): void {
    this.seams.status.turnSettled(sessionId, terminal === 'stopped' ? 'stopped' : 'idle')
    if (terminal === 'error') this.seams.status.failed(sessionId)
  }

  private parkIfIdle(sessionId: string): void {
    const run = this.registry.liveRun(sessionId)
    if (!run?.isOpenAndEmpty?.()) return
    if (this.seams.gates.hasOpenGate(sessionId)) {
      this.gateBailedSessions.add(sessionId)
      return
    }
    if (run.hasPendingTurns?.() ?? false) {
      this.armIdleDefer(sessionId, run)
      return
    }
    this.parkNow(sessionId, run)
  }

  private parkNow(sessionId: string, run: AgentRun): void {
    this.gateBailedSessions.delete(sessionId)
    this.registry.deleteRun(sessionId)
    this.warmPark.park(sessionId, run)
    this.registry.advance(sessionId, 'settle')
    this.finishTurn(sessionId, { parked: true })
  }

  private armIdleDefer(sessionId: string, run: AgentRun): void {
    this.clearIdleDefer(sessionId)
    this.registry.advance(sessionId, 'defer')
    const timer = setTimeout(() => {
      this.idleDeferTimers.delete(sessionId)
      if (this.registry.liveRun(sessionId) !== run) return
      if (!(run.isOpenAndEmpty?.() ?? false)) return
      if (run.pendingGenerationStreaming?.() || run.pendingGenerationExecuting?.()) return
      while (run.reapMergeOrphan && run.hasPendingTurns?.()) run.reapMergeOrphan()
      this.parkNow(sessionId, run)
    }, IDLE_DEFER_MS)
    this.idleDeferTimers.set(sessionId, timer)
  }
}
