// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine, AgentEvent, MoveToWorktreeResult, OptionOverrides, QuitFacts, RewindFilesPreview, RewindResult,
  Session, SessionOptions, SessionSetup, IsolationSetup, WorktreeCloseAction
} from '@shared/protocol'
import { GateRegistry } from './gates/gate-registry'
import { PlanDecisionCoordinator } from './plan/plan-decision-coordinator'
import { MessageHub } from './messaging/messaging-delivery'
import { McpCoordinator } from './mcp-coordinator'
import { TurnConfigResolver } from './turn/turn-config'
import { AsideCoordinator } from './aside-coordinator'
import { TimelineCoordinator, type TimelinePushBody } from './timeline-coordinator'
import { RewindFilesCoordinator } from './rewind-files-coordinator'
import { WorktreeCoordinator } from './worktree-coordinator'
import { WorktreeMove } from './worktree-move'
import type { RemoteSyncCoordinator } from './remote-sync/remote-sync-coordinator'
import { remoteOpenFacts, RemoteSyncRouter } from './remote-sync/remote-sync-router'
import { ForeignTurnAttach } from './turn/foreign-turn'
import type { WarmParkManager } from './warm/warm-park'
import { externalEngines, type Ports } from '../ports'
import type { SessionWatcher } from './session-watcher'
import type { TurnEngine } from './turn/turn-engine'
import type { ProjectAdmin } from './project-admin'
import type { VcsFacade } from './vcs-facade'
import type { PlanUsageReader } from './plan/plan-usage-reader'
import type { SessionReads } from './session-reads'
import type { SessionLifecycle } from './session-lifecycle'
import type { Lineage } from './lineage/lineage-wiring'
import type { ComposerReads } from './composer-reads'
import type { AppSkillReads } from './app-skill-reads'
import type { PluginCoordinator } from './plugin-coordinator'
import type { StatusAuthority } from './status/status-authority'
import { buildSessionCollaborators } from './session-collaborators'
import { SessionSweepRegistry } from './session-sweep'
import { SessionScheduleLauncher } from './schedule/schedule-launcher'
import { ScheduleCoreRef, type ScheduleSessionCore } from './schedule/schedule-core'
import type { ScheduleLauncher } from '../ports'

export { PREWARM_DEBOUNCE_MS, WARM_FLOOR } from './turn/turn-engine'

export class SessionManager {
  readonly engine: TurnEngine
  private readonly statusAuthority: StatusAuthority
  public readonly planUsageReader: PlanUsageReader
  public readonly reads: SessionReads
  readonly gates: GateRegistry
  readonly plans: PlanDecisionCoordinator
  readonly messages: MessageHub
  private watcher: SessionWatcher
  readonly mcp: McpCoordinator
  private config: TurnConfigResolver
  readonly asides: AsideCoordinator
  readonly timeline: TimelineCoordinator
  private readonly rewindFilesCoordinator: RewindFilesCoordinator
  public readonly worktrees: WorktreeCoordinator
  public readonly remoteSync: RemoteSyncCoordinator
  public readonly remote: RemoteSyncRouter
  private readonly dropForeignTurns: () => void
  private readonly dropAgyForeign: () => void
  readonly vcs: VcsFacade
  readonly projectAdmin: ProjectAdmin
  private readonly lifecycle: SessionLifecycle
  private readonly lineage: Lineage
  public readonly composerReads: ComposerReads
  public readonly appSkills: AppSkillReads
  public readonly plugins: PluginCoordinator
  private readonly sweeps = new SessionSweepRegistry()
  private readonly scheduleCore = new ScheduleCoreRef()

  constructor(
    private emit: (event: AgentEvent) => void,
    private ports: Ports,
    private onReviewSignal?: (sessionId: string, phase: 'start' | 'recompute') => void,
    onTimelinePush?: (projectId: string, body: TimelinePushBody) => void,
    private onSessionClosed?: (sessionId: string) => void
  ) {
    const c = buildSessionCollaborators(this, {
      emit,
      ports,
      onReviewSignal,
      onTimelinePush,
      sweepSessionState: (id) => this.sweepSessionState(id),
      scheduleCore: this.scheduleCore
    })
    this.engine = c.engine
    this.statusAuthority = c.statusAuthority
    this.planUsageReader = c.planUsageReader
    this.reads = c.reads
    this.gates = c.gates
    this.plans = c.plans
    this.messages = c.messages
    this.watcher = c.watcher
    this.mcp = c.mcp
    this.config = c.config
    this.asides = c.asides
    this.timeline = c.timeline
    this.rewindFilesCoordinator = c.rewindFilesCoordinator
    this.worktrees = c.worktrees
    this.remoteSync = c.remoteSync
    this.remote = new RemoteSyncRouter(c.remoteSync, ports, (id) => remoteOpenFacts(ports.sessionStore, c.config, id))
    const foreign = new ForeignTurnAttach(ports.sessionStore, c.engine)
    this.dropForeignTurns = ports.codexEngine?.onForeignTurn((turn) => foreign.attach(turn)) ?? (() => undefined)
    this.dropAgyForeign = ports.antigravityEngine?.sessionRemote?.onForeignTurn(({ sessionId, turnId }) => c.engine.attachTurn(sessionId, turnId)) ?? (() => undefined)
    this.vcs = c.vcs
    this.projectAdmin = c.projectAdmin
    this.lifecycle = c.lifecycle
    this.lineage = c.lineage
    this.composerReads = c.composerReads
    this.appSkills = c.appSkills
    this.plugins = c.plugins
    this.registerSweeps()
    for (const project of ports.projectStore.listProjects()) {
      void this.worktrees.reconcile(project).catch(() => {})
      void this.mcp.migrateOverrides(project.id).catch(() => {})
    }
  }

  start(): void {
    this.watcher.start()
    this.projectAdmin.watchExternal()
  }

  quitFacts(): QuitFacts {
    return {
      running: this.engine.runCount(),
      queued: this.messages.pendingCount(),
      large: this.engine.largeParkedSessionCount()
    }
  }

  public attachScheduler(modelSupported?: (model: string) => boolean): ScheduleLauncher {
    return new SessionScheduleLauncher({
      ports: this.ports,
      lifecycle: this.lifecycle,
      engine: this.engine,
      config: this.config,
      worktrees: this.worktrees,
      unattended: this.gates.unattended,
      queued: () => this.messages.queuedSessionIds(),
      note: (id, note) => this.gates.note(id, note),
      history: (id) => this.reads.getHistory(id),
      emit: this.emit,
      modelSupported
    })
  }

  public connectScheduler(core: ScheduleSessionCore): void {
    this.scheduleCore.current = core
  }

  dispose(): void {
    this.remoteSync.disposeAll()
    this.dropForeignTurns()
    this.dropAgyForeign()
    this.asides.dispose()
    this.engine.dispose()
    this.watcher.stop()
    this.projectAdmin.unwatchExternal()
  }

  listRunning(): string[] {
    const all = this.ports.presence.runningAgentSessionIds()
    if (all.length === 0) return all
    const managed = new Set<string>([...this.engine.runningIds(), ...this.engine.parkedSessionIds()])
    if (managed.size === 0) return all
    const mineAgentIds = new Set<string>()
    for (const sid of managed) {
      const agentSessionId = this.ports.sessionStore.getSession(sid)?.agentSessionId
      if (agentSessionId) mineAgentIds.add(agentSessionId)
    }
    return mineAgentIds.size === 0 ? all : all.filter((id) => !mineAgentIds.has(id))
  }

  listSessions(): Session[] { return this.lifecycle.listSessions() }
  createSession(projectId: string, title?: string, isolation?: IsolationSetup, setup?: SessionSetup): Promise<Session> { return this.lifecycle.createSession(projectId, title, isolation, setup) }
  resumeSession(sessionId: string): Session { return this.lifecycle.resumeSession(sessionId) }
  public forkSession(sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine): Promise<Session> { return this.lifecycle.forkSession(sessionId, promptCheckpointUuid, engine) }
  public rewindSession(sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean): Promise<RewindResult> { return this.lifecycle.rewindSession(sessionId, promptCheckpointUuid, restoreFiles) }
  public previewRewindFiles(sessionId: string, promptCheckpointUuid: string): Promise<RewindFilesPreview> { return this.lifecycle.previewRewindFiles(sessionId, promptCheckpointUuid) }
  renameSession(sessionId: string, title: string): void { this.lifecycle.renameSession(sessionId, title) }
  archiveSession(sessionId: string): Promise<void> { return this.lifecycle.archiveSession(sessionId) }
  unarchiveSession(sessionId: string): Promise<void> { return this.lifecycle.unarchiveSession(sessionId) }
  listArchivedSessions(): Session[] { return this.lifecycle.listArchivedSessions() }
  deleteSession(sessionId: string, worktree?: WorktreeCloseAction): Promise<void> { return this.lifecycle.deleteSession(sessionId, worktree) }

  public async removeWorktree(projectId: string, path: string): Promise<void> {
    const inside = this.ports.sessionStore.listAllSessions().filter((s) => s.projectId === projectId && s.worktree?.path === path)
    for (const s of inside) if (this.engine.isRunning(s.id)) await this.engine.interrupt(s.id)
    for (const s of inside) await this.lifecycle.deleteSession(s.id)
    await this.worktrees.removeListed(projectId, path)
    this.emit({ type: 'sessions.refreshed' })
  }
  public moveToWorktree(sessionId: string, name: string): Promise<MoveToWorktreeResult> {
    return new WorktreeMove(this.ports, { engine: this.engine, worktrees: this.worktrees }).move(sessionId, name)
  }
  moveSession(sessionId: string, targetProjectId: string): void { this.lifecycle.moveSession(sessionId, targetProjectId) }
  public detachSession(childId: string): void { this.lifecycle.detachSession(childId) }
  hasActiveTurn(sessionId: string): boolean { return this.engine.isRunning(sessionId) }

  hasActiveTurnInProject(projectId: string): boolean {
    for (const id of this.engine.runningIds())
      if (this.ports.sessionStore.getSession(id)?.projectId === projectId) return true
    return false
  }

  private sweepSessionState(sessionId: string): void {
    this.sweeps.sweep(sessionId)
  }

  private registerSweeps(): void {
    this.sweeps.register('engine', 'engine.detachRun', (id) => this.engine.detachRun(id))
    this.sweeps.register('content', 'mcp.dropSession', (id) => this.mcp.dropSession(id))
    this.sweeps.register('content', 'messages.dropSession', (id) => this.messages.dropSession(id))
    this.sweeps.register('content', 'lineage.dropSession', (id) => this.lineage.dropSession(id))
    this.sweeps.register('content', 'crossAgents.dropSession', (id) => this.engine.crossAgents.dropSession(id))
    this.sweeps.register('content', 'gates.clearTrust', (id) => this.gates.clearTrust(id))
    this.sweeps.register('content', 'gates.unattended.clear', (id) => this.gates.unattended.clear(id))
    this.sweeps.register('content', 'gates.cardGrants.revoke', (id) => this.gates.cardGrants.revoke(id))
    this.sweeps.register('content', 'gates.asyncQuestions.drop', (id) => this.gates.asyncQuestions.drop(id))
    this.sweeps.register('content', 'statusAuthority.release', (id) => this.statusAuthority.release(id))
    this.sweeps.register('content', 'asides.dropSession', (id) => this.asides.dropSession(id))
    this.sweeps.register('content', 'remoteSync.dropSession', (id) => this.remoteSync.dropSession(id))
    this.sweeps.register('content', 'engine.dropSession', (id) => this.engine.dropSession(id))
    this.sweeps.register('content', 'externalEngines.dropSession', (id) => {
      for (const engine of externalEngines(this.ports)) engine.dropSession(id)
    })
    this.sweeps.register('content', 'staging.sweep', (id) => this.ports.staging.sweep(id))
    this.sweeps.register('content', 'providers.releaseSession', (id) => this.ports.providers?.releaseSession(id))
    this.sweeps.register('content', 'browser.closeSession', (id) => this.ports.browser?.closeSession(id))
    this.sweeps.register('host', 'onSessionClosed', (id) => this.onSessionClosed?.(id))
  }

  private effectiveOptions(session: Session, perCall: OptionOverrides = {}): SessionOptions {
    return this.config.effectiveOptions(session, perCall)
  }

  get warmPark(): WarmParkManager { return this.engine.warmPark }
}
