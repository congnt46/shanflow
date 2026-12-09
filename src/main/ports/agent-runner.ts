// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClaudeAuthWithoutConnectors, ClaudeLogin, McpServerConfig, McpServerStatus, ModelId, RecapMode } from '@shared/protocol'
import type { AgentRun, McpAuthCleared, McpAuthStart, ReviveRunParams, StartTurnParams } from './agent-run'
import type { AsideFork, AsideForkParams } from './aside-fork'

export interface McpRosterHandleParams {
  cwd: string
  disabledMcpjson: string[]
  connectorsOff?: boolean
  env?: Record<string, string>
}

export interface McpRosterHandle {
  status(): Promise<McpServerStatus[]>
  settled(timeoutMs?: number): Promise<McpServerStatus[]>
  toggle(name: string, enabled: boolean): Promise<void>
  reconnect(name: string): Promise<void>
  authenticate(name: string): Promise<McpAuthStart>
  clearAuth(name: string): Promise<McpAuthCleared>
  close(): void
}

export interface AgentTurns {
  startTurn(params: StartTurnParams): AgentRun
  reviveRun(params: ReviveRunParams): { run: AgentRun; ready: Promise<void> }
  openAsideFork?(params: AsideForkParams): AsideFork
}

export interface AgentDrafts {
  draftCommitMessage(
    ctx: { diff: string; recentSubjects: string[] },
    model?: ModelId
  ): Promise<{ message: string; costUsd: number } | null>
  draftPr(
    ctx: { diff: string; recentSubjects: string[] },
    model?: ModelId
  ): Promise<{ title: string; body: string; costUsd: number } | null>
  generateGloss(
    input: { diff: string; prompt: string },
    model?: ModelId
  ): Promise<{ text: string; costUsd: number } | null>
  recapChanges(
    input: { mode: RecapMode; diff: string; files: string[]; prompts: string[] },
    model?: ModelId
  ): Promise<{ text: string; costUsd: number } | null>
}

export interface McpProbes {
  testMcpServer(name: string, config: McpServerConfig, cwd: string): Promise<McpServerStatus>
  probeMcpServers(servers: { name: string; config: McpServerConfig }[], cwd: string): Promise<McpServerStatus[]>
  openMcpRosterHandle?(params: McpRosterHandleParams): McpRosterHandle
}

export interface ClaudeAuthReads {
  authWithoutConnectors?(): ClaudeAuthWithoutConnectors | undefined
  claudeAiSignedIn?(): boolean
  claudeLogin?(): ClaudeLogin
}

export type AgentRunner = AgentTurns & AgentDrafts & McpProbes & ClaudeAuthReads
