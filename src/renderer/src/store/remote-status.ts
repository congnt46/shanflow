// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RemoteSyncStatus, Session } from '@shared/protocol'
import { capsOf, sessionEngine } from '@shared/engines'
import { sessionEngineOf } from './context-window'
import type { State } from './types'

const OFF: RemoteSyncStatus = { state: 'off' }
const CODEX_OFF: RemoteSyncStatus = { state: 'off', scope: 'machine' }

export const isMachineRemote = (s: Partial<Pick<State, 'sessions'>>, sessionId: string | null): boolean =>
  capsOf(sessionEngineOf(s, sessionId)).remote === 'codex-env'

export function remoteStatusOf(
  s: Partial<Pick<State, 'sessions' | 'remoteSync' | 'codexRemote'>>,
  sessionId: string | null
): RemoteSyncStatus {
  if (isMachineRemote(s, sessionId)) return s.codexRemote ?? CODEX_OFF
  return (sessionId ? s.remoteSync?.[sessionId] : undefined) ?? OFF
}

export function remoteOffered(s: Pick<State, 'remoteSync'>, session: Session): boolean {
  const remote = capsOf(sessionEngine(session)).remote
  if (remote !== 'session-command') return remote !== false
  const status = s.remoteSync[session.id]
  return session.agentSessionId !== undefined && status !== undefined && status.reason !== 'engine-unsupported'
}

export function activeRemoteOffered(s: Pick<State, 'remoteSync' | 'sessions' | 'activeId'>): boolean {
  const session = s.sessions.find((x) => x.id === s.activeId)
  return session !== undefined && remoteOffered(s, session)
}
