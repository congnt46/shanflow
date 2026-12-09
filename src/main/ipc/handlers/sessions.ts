// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { clipboard, nativeImage } from 'electron'
import type { AgentEngine, ContextFilters, IsolationSetup, OptionOverrides, SessionSetup, UsageFilters, WorktreeCloseAction } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { nearLimitRoster } from '../../session/plan/near-limit-roster'

export function sessionHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'listSessions'
  | 'listRunning'
  | 'createSession'
  | 'resumeSession'
  | 'forkSession'
  | 'rewindSession'
  | 'previewRewindFiles'
  | 'warmNewSession'
  | 'getHistory'
  | 'getSubAgentRuns'
  | 'getSubAgentMeta'
  | 'getWorkflowAgentHistory'
  | 'getSubAgentEffort'
  | 'getUsage'
  | 'getSupportedModels'
  | 'recheckClaudeModels'
  | 'repairSession'
  | 'getPlanUsage'
  | 'getSavedPlanUsage'
  | 'getPlanUsageHistory'
  | 'getNearLimitWarnings'
  | 'answerNearLimit'
  | 'getNearLimitSessions'
  | 'getContextStats'
  | 'getUsageStats'
  | 'getCachedUsageStats'
  | 'readImageFile'
  | 'copyImage'
  | 'renameSession'
  | 'archiveSession'
  | 'unarchiveSession'
  | 'listArchivedSessions'
  | 'deleteSession'
  | 'moveSession'
> {
  return {
    listSessions: () => ctx.manager.listSessions(),
    listRunning: () => ctx.manager.listRunning(),
    createSession: (projectId: string, title?: string, isolation?: IsolationSetup, setup?: SessionSetup) =>
      ctx.manager.createSession(projectId, title, isolation, setup),
    resumeSession: (sessionId: string) => {
      const session = ctx.manager.resumeSession(sessionId)
      if (process.env.E2E_HEADLESS !== '1') ctx.manager.engine.preWarm(sessionId)
      return session
    },
    forkSession: (sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine) =>
      ctx.manager.forkSession(sessionId, promptCheckpointUuid, engine),
    rewindSession: (sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean) =>
      ctx.manager.rewindSession(sessionId, promptCheckpointUuid, restoreFiles),
    previewRewindFiles: (sessionId: string, promptCheckpointUuid: string) =>
      ctx.manager.previewRewindFiles(sessionId, promptCheckpointUuid),
    warmNewSession: (projectId: string, options?: OptionOverrides) => {
      if (process.env.E2E_HEADLESS !== '1') ctx.manager.engine.preWarmNew(projectId, options)
    },
    getHistory: (sessionId: string, opts?: { all?: boolean }) => ctx.manager.reads.getHistory(sessionId, opts),
    getSubAgentRuns: (sessionId: string) => ctx.manager.reads.getSubAgentRuns(sessionId),
    getSubAgentMeta: (sessionId: string) => ctx.manager.reads.getSubAgentMeta(sessionId),
    getWorkflowAgentHistory: (sessionId: string, agentId: string) =>
      ctx.manager.reads.getWorkflowAgentHistory(sessionId, agentId),
    getSubAgentEffort: (sessionId: string, agentId: string) => ctx.manager.reads.getSubAgentEffort(sessionId, agentId),
    getUsage: (sessionId: string) => ctx.manager.reads.getUsage(sessionId),
    getSupportedModels: () => ctx.supportedModels(),
    recheckClaudeModels: () => ctx.recheckClaudeModels(),
    repairSession: (sessionId: string) => ctx.manager.reads.repairSession(sessionId),
    getPlanUsage: () => ctx.manager.planUsageReader.read(),
    getSavedPlanUsage: async () => ctx.manager.planUsageReader.saved(),
    getPlanUsageHistory: () => ctx.manager.planUsageReader.history(),
    getNearLimitWarnings: () => ctx.nearLimit.standing(),
    answerNearLimit: (windowIds: string[]) => ctx.nearLimit.answer(windowIds),
    getNearLimitSessions: () => nearLimitRoster(ctx.manager.engine, ctx.manager.messages.queuedSessionIds()),
    getContextStats: (filters?: ContextFilters) => ctx.contextStats(filters),
    getUsageStats: (filters?: UsageFilters) => ctx.usageStats(filters),
    getCachedUsageStats: (filters?: UsageFilters) => ctx.cachedUsageStats(filters),
    readImageFile: (path: string) => ctx.readImageData(path),
    copyImage: (dataUrl: string) => {
      clipboard.writeImage(nativeImage.createFromDataURL(dataUrl))
    },
    renameSession: (sessionId: string, title: string) => ctx.manager.renameSession(sessionId, title),
    archiveSession: (sessionId: string) => ctx.manager.archiveSession(sessionId),
    unarchiveSession: (sessionId: string) => ctx.manager.unarchiveSession(sessionId),
    listArchivedSessions: () => ctx.manager.listArchivedSessions(),
    deleteSession: (sessionId: string, worktree?: WorktreeCloseAction) => ctx.manager.deleteSession(sessionId, worktree),
    moveSession: (sessionId: string, targetProjectId: string) => ctx.manager.moveSession(sessionId, targetProjectId)
  }
}
