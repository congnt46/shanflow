// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { Ports } from '../../ports'
import type { GateRegistry } from '../gates/gate-registry'
import type { MessageHub } from '../messaging/messaging-delivery'
import type { RunStatusReader } from '../run-status'
import type { SessionLifecycle } from '../session-lifecycle'
import type { SessionReads } from '../session-reads'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { TurnEnds } from '../turn/turn-ends'
import type { TurnEngine } from '../turn/turn-engine'
import type { TurnEvents } from '../turn/turn-events'
import type { WorktreeCoordinator } from '../worktree-coordinator'
import { ChildReporter } from './child-reporter'
import { EngineGate } from './engine-gate'
import { SessionSpawner } from './session-spawner'
import { StartPlanner } from './start-planner'
import { TurnOutcomeTracker } from './turn-outcome-tracker'

export interface LineageDeps {
  emit: (event: AgentEvent) => void
  ports: Ports
  gates: GateRegistry
  messages: MessageHub
  engine: TurnEngine
  config: TurnConfigResolver
  worktrees: WorktreeCoordinator
  lifecycle: SessionLifecycle
  events: TurnEvents
  ends: TurnEnds
  status: RunStatusReader
  reads: Pick<SessionReads, 'getHistory'>
}

export interface Lineage {
  spawner: SessionSpawner
  outcomes: Pick<TurnOutcomeTracker, 'outcome'>
  dropSession(sessionId: string): void
  onDetached(parentId: string, childId: string): void
}

export function buildLineage(deps: LineageDeps): Lineage {
  const { emit, ports, gates, messages, engine, config, worktrees, lifecycle, status, reads, ends } = deps
  const planner = new StartPlanner({ ports, worktrees, config, engines: new EngineGate(ports) })
  const spawner = new SessionSpawner({ ports, planner, gate: gates.starts, lifecycle, engine, emit })
  messages.attachSpawner(spawner)
  const tracker = new TurnOutcomeTracker(ports)
  const reporter = new ChildReporter({
    ports,
    status,
    tracker,
    ends,
    history: (id) => reads.getHistory(id),
    deliver: (parentId, row, quiet) => messages.deliverReport(parentId, row, quiet),
    emit
  })
  deps.events.on('agentEvent', (e) => tracker.observe(e))
  subscribeReporter(deps.events, reporter)
  return {
    spawner,
    outcomes: tracker,
    dropSession: (id) => {
      reporter.dropSession(id)
      ends.forget(id)
    },
    onDetached: (parentId, childId) => {
      messages.dropReportRows(parentId, childId)
      reporter.dropSession(childId)
    }
  }
}

function subscribeReporter(events: TurnEvents, reporter: ChildReporter): void {
  events.on('turnEnded', (id, facts, { compact }) => reporter.onTurnEnded(id, facts, compact))
  events.on('sessionStatus', (id, s) => reporter.onStatus(id, s))
  events.on('parkedReplyEnded', (id) => reporter.onParkedReply(id))
  events.on('warmthChanged', () => reporter.onWarmth())
}
