// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserWindow, WebContents } from 'electron'
import type {
  AccountFacts,
  AgentEvent,
  Api,
  ClaudeLogin,
  ClaudeSignIn,
  ClaudeSignInOutcome,
  CommandName,
  ContextFilters,
  ContextStats,
  FileContent,
  ScheduleAnswer,
  SupportedModel,
  UsageFilters,
  UsageStats
} from '@shared/protocol'
import type { SessionManager } from '../session/session-manager'
import type { RemoteSyncRouter } from '../session/remote-sync/remote-sync-router'
import type { NearLimitMonitor } from '../session/plan/near-limit-monitor'
import type {
  SessionStore,
  ProjectStore,
  ProjectLinkStore,
  WorkspaceStore,
  GroupStore,
  SettingsStore,
  StagingService,
  CodexEnginePort,
  ExternalEnginePort,
  BrowserPort,
  ComputerDesktop
} from '../ports'
import type { TerminalManager } from '../terminal/terminal-manager'
import type { PtyCommand } from '../ports'
import type { SmartRunManager } from '../smart-run/smart-run-manager'
import type { AppUpdates } from '../boot/update-wiring'
import type { AnalyticsService } from '../analytics/analytics-service'
import type { ChangesWatchRegistry } from '../changes/changes-watch-registry'
import type { TimelineConsumers } from '../platform/push-consumers'
import type { LocalHistoryCapture } from '../history/local-history'
import type { QuitGate } from '../boot/app-lifecycle'
import type { ScheduleService } from '../schedule/schedule-service'
import type { ToolWindowRegistry } from '../windows/tool-windows'
import type { ProviderManager } from '../provider/manager'

export interface ScheduleIpc
  extends Pick<ScheduleService, 'list' | 'save' | 'delete' | 'setEnabled' | 'runNow' | 'removeForProjects'> {
  answerProposal(requestId: string, answer: ScheduleAnswer): void
}

export type HandlerMap = {
  [K in CommandName]: (
    ...args: [...Parameters<Api[K]>, sender?: WebContents]
  ) => Awaited<ReturnType<Api[K]>> | Promise<Awaited<ReturnType<Api[K]>>>
}

export type HandlersFor<K extends CommandName> = Pick<HandlerMap, K>

export interface HandlerContext {
  manager: SessionManager
  sessionStore: SessionStore
  projectStore: ProjectStore
  projectLinkStore: ProjectLinkStore
  workspaceStore: WorkspaceStore
  workspacesChanged?: () => void
  groupStore: GroupStore
  settingsStore: SettingsStore
  staging: StagingService
  terminalManager: TerminalManager
  smartRuns: SmartRunManager
  schedules: ScheduleIpc
  remoteSync: Pick<RemoteSyncRouter, 'start' | 'stop' | 'status'>
  updates: AppUpdates
  analytics: AnalyticsService
  quit: QuitGate
  watches: ChangesWatchRegistry
  timelineConsumers: TimelineConsumers
  localHistory: LocalHistoryCapture
  nearLimit: NearLimitMonitor
  codexEngine: CodexEnginePort
  antigravityEngine?: ExternalEnginePort | undefined
  browser: BrowserPort
  computer?: ComputerDesktop | undefined
  toolWindows: ToolWindowRegistry
  providers: ProviderManager
  emit(event: AgentEvent): void
  getMainWindow(): BrowserWindow | null
  readImageData(path: string): string | null
  readReviewFile(sessionId: string, relPath: string): FileContent
  detectAccount(): Promise<AccountFacts>
  reconcileLocalHistory(): void
  supportedModels(): Promise<SupportedModel[]>
  recheckClaudeModels(): Promise<SupportedModel[]>
  claudeAuth(): Promise<ClaudeLogin>
  claudeSignIn: ClaudeSignInPort
  contextStats(filters?: ContextFilters): Promise<ContextStats>
  usageStats(filters?: UsageFilters): Promise<UsageStats>
  cachedUsageStats(filters?: UsageFilters): UsageStats | null
}

export interface ClaudeSignInPort {
  status(recheck?: 'read'): Promise<ClaudeSignIn | null>
  signOut(): Promise<boolean>
  startConsole(): Promise<ClaudeSignInOutcome>
  link(): string | null
  submitCode(code: string): void
  cancel(): void
  terminalCommand(): PtyCommand
  terminalEnded(end: { code: number | null; closed: boolean }): void
  claudeCodeFound(): boolean
}
