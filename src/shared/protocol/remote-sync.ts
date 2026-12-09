// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BaseEvent } from './domain'
import type { HistoryItem } from './history'

export type RemoteSyncState = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export type RemoteSyncReason =
  | 'stopped'
  | 'superseded'
  | 'jwt-expired'
  | 'creds-untrusted'
  | 'creds-stale-login'
  | 'creds-invalid'
  | 'not-entitled'
  | 'no-token'
  | 'network'
  | 'engine-unsupported'
  | 'chatgpt-sign-in'
  | 'policy-disabled'
  | 'codex-unavailable'
  | 'command-refused'

export type RemoteSyncView = 'resumed' | 'fresh'

export interface RemoteDevice {
  readonly id: string
  readonly name: string
  readonly lastSeenAt?: number
}

export interface RemoteSyncStatus {
  readonly state: RemoteSyncState
  readonly reason?: RemoteSyncReason
  readonly view?: RemoteSyncView
  readonly url?: string
  readonly scope?: 'machine'
  readonly devices?: readonly RemoteDevice[]
}

export interface CodexPairing {
  readonly code: string
  readonly expiresAt: number
}

export type CodexPairingResult = { readonly pairing: CodexPairing } | { readonly status: RemoteSyncStatus }

export function remoteSessionUrl(cseId: string): string {
  return `https://claude.ai/code/${cseId}`
}

export interface RemoteSyncLink {
  readonly cseId: string
  readonly sequenceNum?: number
  readonly epoch?: number
}

export interface RemoteSyncApi {
  startRemoteSync(sessionId: string): Promise<RemoteSyncStatus>
  stopRemoteSync(sessionId: string): Promise<RemoteSyncStatus>
  getRemoteSyncStatus(sessionId: string): Promise<RemoteSyncStatus>
  startCodexPairing(): Promise<CodexPairingResult>
  endCodexPairing(): Promise<void>
  revokeCodexRemoteDevice(deviceId: string): Promise<RemoteSyncStatus>
  watchCodexSession(sessionId: string): Promise<void>
}

export type RemoteSyncEvent =
  | (BaseEvent & { type: 'sync.status'; status: RemoteSyncStatus })
  | (BaseEvent & { type: 'sync.inbound'; text: string; clientMsgId: string })
  | (BaseEvent & { type: 'sync.prompt'; item: Extract<HistoryItem, { kind: 'user' }> })
