// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, SessionId } from './brand'
import type { AgentEngine, IsolationSetup, Session, WorktreeCloseAction } from './domain'
import type { HistoryItem, HistoryPage, SubAgentMeta } from './history'
import type { UsageSnapshot } from './analytics'
import type { SupportedModel } from './models'
import type { OptionOverrides } from './session-options'

export interface RewindFilesPreview {
  files: RewindFileEntry[]
  insertions: number
  deletions: number
  unavailableReason?: 'nothing-to-restore' | 'session-not-live' | 'unclassified'
}

export interface RewindFileEntry {
  path: string
  status: 'reverted' | 'removed'
  insertions?: number
  deletions?: number
}

export type RewindFileRestore = 'restored' | 'skipped' | 'failed'

export interface RewindResult {
  session: Session
  fileRestore?: RewindFileRestore
}

export interface SessionSetup {
  engine?: AgentEngine | undefined
  options?: OptionOverrides | undefined
  extraDirs?: string[] | undefined
}

export interface SessionApi {
  listSessions(): Promise<Session[]>
  listRunning(): Promise<string[]>
  createSession(
    projectId: string,
    title?: string,
    isolation?: IsolationSetup,
    setup?: SessionSetup
  ): Promise<Session>
  resumeSession(sessionId: string): Promise<Session>
  forkSession(sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine): Promise<Session>
  rewindSession(
    sessionId: string,
    promptCheckpointUuid: string,
    restoreFiles?: boolean
  ): Promise<RewindResult>
  previewRewindFiles(sessionId: string, promptCheckpointUuid: string): Promise<RewindFilesPreview>
  warmNewSession(projectId: string, options?: OptionOverrides): Promise<void>
  getHistory(sessionId: string, opts?: { all?: boolean }): Promise<HistoryPage>
  getSubAgentRuns(sessionId: string): Promise<Record<string, HistoryItem[]>>
  getSubAgentMeta(sessionId: string): Promise<Record<string, SubAgentMeta>>
  getWorkflowAgentHistory(sessionId: string, agentId: string): Promise<HistoryItem[]>
  getSubAgentEffort(sessionId: string, agentId: string): Promise<string | undefined>
  getUsage(sessionId: string): Promise<UsageSnapshot | null>
  getSupportedModels(): Promise<SupportedModel[]>
  recheckClaudeModels(): Promise<SupportedModel[]>
  repairSession(sessionId: string): Promise<number>
  renameSession(sessionId: string, title: string): Promise<void>
  archiveSession(sessionId: string): Promise<void>
  unarchiveSession(sessionId: string): Promise<void>
  listArchivedSessions(): Promise<Session[]>
  deleteSession(sessionId: string, worktree?: WorktreeCloseAction): Promise<void>
  moveSession(sessionId: SessionId, targetProjectId: ProjectId): Promise<void>
  readImageFile(path: string): Promise<string | null>
  copyImage(dataUrl: string): Promise<void>
}
