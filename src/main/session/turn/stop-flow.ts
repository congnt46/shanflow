// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentRun, SessionStore, UsageCounter } from '../../ports'
import { engineDims } from '../../analytics/usage-dims'
import type { CompactionWindowResolver } from '../compact/compaction-window'
import type { RunRegistry } from '../run-registry'
import type { IdleParkController } from '../warm/idle-park'
import type { WarmParkManager } from '../warm/warm-park'
import type { WarmPoolSpawner } from '../warm/warm-pool-spawner'
import type { StopUnsend } from './stop-unsend'
import type { AutoTitleController } from './turn-title'
import type { TurnSeams } from './turn-seams'
import { recoveredSteer } from './turn-events'
import { bestEffort } from '../../platform/best-effort'
import { logger } from '../../platform/logger'

const slog = logger('stop-flow')

export interface StopParts {
  registry: RunRegistry
  warmPark: WarmParkManager
  spawner: WarmPoolSpawner
  compaction: CompactionWindowResolver
  idlePark: IdleParkController
  unsend: StopUnsend
  titles: AutoTitleController
  sessions: Pick<SessionStore, 'getSession'>
  usage?: UsageCounter | undefined
}

export class StopFlow {
  private readonly stopping = new WeakMap<AgentRun, Promise<void>>()

  public constructor(
    private readonly parts: StopParts,
    private readonly seams: TurnSeams
  ) {}

  public async interrupt(sessionId: string, opts?: { unsend?: boolean }): Promise<void> {
    const { registry, warmPark, idlePark } = this.parts
    idlePark.clearIdleTimer(sessionId)
    const active = registry.liveRun(sessionId)
    const run = active ?? warmPark.parkedRun(sessionId)
    if (!run) return this.settleOrphan(sessionId)
    if (!active && !(run.hasBackgroundTasks?.() ?? false) && !(run.hasPendingTurns?.() ?? false)) return
    if (active && opts?.unsend) this.parts.unsend.vouch(sessionId)
    const inFlight = this.stopping.get(run)
    if (inFlight) {
      slog.info(`[${sessionId.slice(0, 8)}] interrupt (Stop) joins the one in flight`)
      return inFlight
    }
    slog.info(`[${sessionId.slice(0, 8)}] interrupt (Stop)${opts?.unsend ? ' — unsend vouched' : ''}`)
    const flow = this.stopRun(sessionId, run, active).finally(() => this.stopping.delete(run))
    this.stopping.set(run, flow)
    return flow
  }

  public async stopTask(sessionId: string, taskId: string): Promise<void> {
    const run = this.parts.registry.liveRun(sessionId) ?? this.parts.warmPark.parkedRun(sessionId)
    if (!run) return
    slog.info(`[${sessionId.slice(0, 8)}] stopTask(${taskId.slice(0, 8)})`)
    await bestEffort(slog, `[${sessionId.slice(0, 8)}] stopBackgroundTask (a per-task Stop must never fail)`, () =>
      run.stopBackgroundTask?.(taskId)
    )
  }

  public detachRun(sessionId: string): void {
    const { registry, warmPark, spawner, compaction, idlePark } = this.parts
    idlePark.clearIdleDefer(sessionId)
    registry.liveRun(sessionId)?.kill()
    registry.deleteRun(sessionId)
    warmPark.forget(sessionId)
    spawner.forget(sessionId)
    registry.deleteTarget(sessionId)
    registry.advance(sessionId, 'detach')
    compaction.forget(sessionId)
    this.seams.gates.cancelGates(sessionId)
    this.seams.gates.dropHeldGates(sessionId)
    this.parts.titles.forgetSession(sessionId)
    this.parts.unsend.forgetSession(sessionId)
    this.seams.events.publish('runDetached', sessionId)
  }

  public detachForMove(sessionId: string): void {
    this.detachRun(sessionId)
    this.seams.status.turnSettled(sessionId, 'idle')
  }

  private settleOrphan(sessionId: string): void {
    if (!this.seams.status.isRunning(sessionId)) return
    slog.info(`[${sessionId.slice(0, 8)}] interrupt (Stop) with no run: settles the orphaned turn`)
    this.seams.status.turnSettled(sessionId, 'stopped')
  }

  private async stopRun(sessionId: string, run: AgentRun, active: AgentRun | undefined): Promise<void> {
    this.seams.events.publish('stopRequested', sessionId)
    const answering = !active && (run.hasPendingTurns?.() ?? false)
    if (answering) this.parts.registry.advance(sessionId, 'start')
    if (active || answering) {
      if (!this.parts.registry.isStopped(sessionId)) this.parts.usage?.count('turn.stopped', engineDims(this.parts.sessions.getSession(sessionId)))
      this.parts.registry.advance(sessionId, 'stop')
    }
    const verdicts = (await active?.steering?.recoverOnStop()) ?? []
    for (const v of verdicts.filter((r) => r.recovered)) {
      this.seams.emit({ type: 'steer.returned', sessionId, clientMsgId: v.clientMsgId })
      this.seams.events.publish('steerRecovered', sessionId, recoveredSteer(v))
    }
    if (active || answering) await run.interrupt()
    await bestEffort(slog, `[${sessionId.slice(0, 8)}] reapBackgroundTasks (a Stop must never fail)`, () =>
      run.reapBackgroundTasks?.()
    )
  }
}
