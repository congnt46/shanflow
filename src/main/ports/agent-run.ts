// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  AgentQuestion,
  AgentSummary,
  ApprovalFacts,
  ApprovalKind,
  AsideQuestion,
  ChangeType,
  DangerKind,
  DiffLine,
  ElicitationAnswer,
  EnteredWorktree,
  McpServerStatus,
  PermissionMode,
  PlanUsage,
  PromptImage,
  SlashCommand,
  TaskOutputTail,
  WakeTask
} from '@shared/protocol'
import type { AppToolServer } from './app-tool-host'
import type { TurnConfig } from './turn-config'
import type { DiagramCheck } from './diagram-validator'
import type { QuestionAnchor } from './answered-question-store'
import type { PushPromptParams, SteerControl, SteerStopVerdict } from './steer-control'

export type PermissionDecisionClassification = 'user_temporary' | 'user_permanent' | 'user_reject'

export type PermissionScope = 'once' | 'turn' | 'session'

export type McpAuthStart =
  | { kind: 'callback'; url: string }
  | { kind: 'browser'; url: string }
  | { kind: 'none' }
  | { kind: 'unavailable' }

export type McpAuthCleared = 'cleared' | 'unavailable'

export interface McpElicitationRequest {
  server: string
  message: string
  mode: 'form' | 'url'
  url?: string
  schema?: unknown
  title?: string
}

export interface PermissionOutcome {
  decision: 'allow' | 'deny'
  classification: PermissionDecisionClassification
  scope?: PermissionScope | undefined
  cancelled?: true | undefined
  timedOut?: true | undefined
  held?: true | undefined
  turnedOff?: true | undefined
}

export interface EngineApproval extends ApprovalFacts {
  approvalKind: ApprovalKind
  summary: string
  detail: string
}

export interface ToolPermissionRequest {
  toolName: string
  input: Record<string, unknown>
  danger?: DangerKind | undefined
  agentId?: string | undefined
  escalationReason?: string | undefined
  toolUseId?: string | undefined
  approval?: EngineApproval | undefined
  signal?: AbortSignal | undefined
  foreign?: true | undefined
}

export interface TurnChangeFile {
  path: string
  changeType: ChangeType
  additions: number
  deletions: number
  hunks: DiffLine[]
}

export interface TurnChangePoint {
  checkpointUuid?: string | undefined
  prompt: string
  files: TurnChangeFile[]
}

export interface AsideAnswer {
  text: string
  tokens: number
}

export interface AsideBusy {
  busy: true
}

export interface TurnStatusReporter {
  turnAnnounced(source: 'app' | 'steer' | 'resume' | 'self-started'): void
  turnSettled(terminal: 'idle' | 'stopped'): void
}

export interface PeerSendOptions {
  title?: string | undefined
  needsResponse?: boolean | undefined
  signal?: AbortSignal | undefined
}

export interface RunCallbacks {
  emit: (event: AgentEvent) => void
  status: TurnStatusReporter
  requestPermission: (req: ToolPermissionRequest) => Promise<PermissionOutcome>
  askQuestion: (input: Record<string, unknown>, toolUseId: string, signal?: AbortSignal) => Promise<string | null>
  askUserInput?:
    | ((
        questions: AgentQuestion[],
        toolUseId: string,
        signal?: AbortSignal,
        anchor?: QuestionAnchor
      ) => Promise<string[][] | null>)
    | undefined
  elicit?: ((req: McpElicitationRequest, signal: AbortSignal) => Promise<ElicitationAnswer>) | undefined
  onOwnMessage?: (() => void) | undefined
  appTools: readonly AppToolServer[]
  onAgentSessionId: (agentSessionId: string) => void
  onStartFailed?: (() => void) | undefined
  onSubAgentMessage?: ((raw: unknown) => void) | undefined
  subAgentDroppedTokens?: ((agentId: string) => number) | undefined
  onRawSdkMessage?: (raw: unknown) => void
  onInterruptedPartial?: ((id: string, text: string) => void) | undefined
  onTurnComplete?: ((info: TurnCompleteInfo) => void) | undefined
  consumeAutoInitiator?: (() => 'auto-ttl' | 'auto-fill' | undefined) | undefined
  hasCeiling?: (() => boolean) | undefined
  onAutoCompactAt?: ((threshold: number) => void) | undefined
  onChangePoint?: ((point: TurnChangePoint) => void) | undefined
  onExitPlanModeResolved?: ((toolUseId: string, plan: string) => void) | undefined
  onWorktreeMove?: ((to: EnteredWorktree | null) => void) | undefined
  listSkillNames?: ((projectPath: string) => Set<string>) | undefined
  checkDiagram?: ((code: string) => Promise<DiagramCheck>) | undefined
}

export interface ReviveRunParams extends TurnConfig, RunCallbacks {
  sessionId: string
  sessionName?: string | undefined
  spawnEnv?: Record<string, string> | undefined
  resume?: string | undefined
  resumeAt?: string | undefined
}

export interface StartTurnParams extends ReviveRunParams {
  prompt: string
  images?: PromptImage[] | undefined
  title?: string | undefined
  revive?: boolean
  wake?: WakeTask[] | undefined
  attach?: { turnId: string } | undefined
}

export type UnsendCandidate = { checkpointUuid: string } | { undelivered: true }

export type TurnEnd = { end: 'completed' | 'interrupted' } | { end: 'failed' | 'planLimit'; message: string }

export type TurnCompleteInfo = TurnEnd & {
  turnId: string
  needsContinue: boolean
  compacted: boolean
  unsend?: UnsendCandidate | undefined
  unanswered?: true | undefined
  returnedSteers?: SteerStopVerdict[] | undefined
}

export interface RewindProbe {
  canRewind: boolean
  files: string[]
  insertions: number
  deletions: number
}

export interface AgentRun {
  interrupt(): Promise<void>
  done: Promise<{ needsContinue: boolean; compacted: boolean; carry?: PushPromptParams[] | undefined; deliberatelyEnded?: boolean }>
  steering?: SteerControl | undefined
  applyLiveMode?: ((mode: PermissionMode) => Promise<void>) | undefined
  close?: (() => void) | undefined
  isOpenAndEmpty?: (() => boolean) | undefined
  hasPendingTurns?: (() => boolean) | undefined
  pendingGenerationStreaming?: (() => boolean) | undefined
  pendingGenerationExecuting?: (() => boolean) | undefined
  reapMergeOrphan?: (() => void) | undefined
  kill(): void
  hasBackgroundTasks?(): boolean
  backgroundTaskCount?(): number
  reapBackgroundTasks?(): Promise<number>
  stopBackgroundTask?(taskId: string): Promise<void>
  readTaskOutput?(taskId: string): Promise<TaskOutputTail | null>
  mcpServerStatus?(): Promise<McpServerStatus[]>
  reconnectMcpServer?(name: string): Promise<void>
  toggleMcpServer?(name: string, enabled: boolean): Promise<void>
  mcpAuthenticate?(name: string): Promise<McpAuthStart>
  mcpClearAuth?(name: string): Promise<McpAuthCleared>
  planUsage?(): Promise<PlanUsage | null>
  apiActiveAt?(): number | undefined
  ready?: Promise<void> | undefined
  askSideQuestion?(ask: AsideQuestion, signal: AbortSignal): Promise<AsideAnswer | AsideBusy | null>
  generateSessionTitle?(description: string): Promise<string | null>
  adoptedTitle?(title: string): void
  listCommands?(): Promise<SlashCommand[]>
  listOutputStyles?(): Promise<string[]>
  skillListingTokens?(): Promise<Record<string, number>>
  listAgents?(): Promise<AgentSummary[]>
  rewindFiles?: ((userMessageId: string, opts?: { dryRun?: boolean }) => Promise<RewindProbe>) | undefined
}
