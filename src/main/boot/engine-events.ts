// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, AgentEvent, EngineAuth, ExternalEngine } from '@shared/protocol'
import type { EngineLimitFeed, EngineMcpRoster, ExternalEnginePort, UsageCounter } from '../ports'
import type { NearLimitMonitor } from '../session/plan/near-limit-monitor'
import { engineBatch, engineWall } from '../session/plan/engine-limit-readings'
import type { ProjectAdmin } from '../session/project-admin'
import type { SignedIn } from '../analytics/signed-in'

export type EngineLimitSink = Pick<NearLimitMonitor, 'onReadings' | 'onWall'>

type AuthFeed = Pick<ExternalEnginePort, 'onAuthChanged'>

export function wireEngineAuthEvents(
  engine: AuthFeed,
  emit: (e: AgentEvent) => void,
  imports?: Pick<ProjectAdmin, 'onEngineAvailable'>
): void {
  let available = false
  engine.onAuthChanged((auth) => {
    emit({ type: 'engine.auth', auth })
    if (available || auth.state !== 'ready') return
    available = true
    imports?.onEngineAvailable()
  })
}

export function wireEngineEvents(
  engine: AuthFeed & EngineLimitFeed,
  emit: (e: AgentEvent) => void,
  nearLimit?: EngineLimitSink,
  imports?: Pick<ProjectAdmin, 'onEngineAvailable'>
): void {
  wireEngineAuthEvents(engine, emit, imports)
  engine.onLimits((limits) => {
    emit({ type: 'engine.limits', limits })
    nearLimit?.onReadings(engineBatch(limits))
  })
  if (nearLimit) engine.onPlanWall((ws) => nearLimit.onWall(engineWall('codex', ws)))
}

export function countEngineAuth(engine: AuthFeed, usage: UsageCounter, signedIn: SignedIn, id: ExternalEngine = 'codex'): void {
  let last: EngineAuth['state'] | undefined
  engine.onAuthChanged((auth) => {
    if (auth.state === 'cant-start' && last !== 'cant-start') usage.count('engine.startFailed', { engine: id })
    if (auth.state === 'ready') signedIn(id)
    last = auth.state
  })
}

export function wireMcpRosterEvents(rosters: Partial<Record<AgentEngine, EngineMcpRoster>> | undefined, emit: (e: AgentEvent) => void): void {
  for (const roster of Object.values(rosters ?? {})) roster.onChange(() => emit({ type: 'mcp.rosterChanged' }))
}
