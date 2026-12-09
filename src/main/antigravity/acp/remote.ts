// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { agyConversationId } from '@shared/antigravity'
import type { RemoteSyncStatus } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { ForeignSessionTurn, RemoteOpenFacts, SessionRemotePort } from '../../ports'
import type { AcpSession } from './acp-session'
import type { AgyProfile } from './agy-profile'
import { REMOTE_COMMAND } from './palette'
import { remoteCommand } from './remote-command'
import type { AcpSessions, OpenRequest } from './sessions'
import { StrayTurn } from './stray'
import type { SessionUpdate } from './wire/types'

const log = logger('antigravity/acp-remote')

const OFF: RemoteSyncStatus = { state: 'off' }
const CONNECTING: RemoteSyncStatus = { state: 'connecting' }
const UNSUPPORTED: RemoteSyncStatus = { state: 'error', reason: 'engine-unsupported' }
const REFUSED: RemoteSyncStatus = { state: 'error', reason: 'command-refused' }
const STOPPED: RemoteSyncStatus = { state: 'error', reason: 'stopped' }
const LINK = /https:\/\/antigravity\.google(?:\.com)?\/r\/\S+/

export function replyStatus(reply: string): RemoteSyncStatus | undefined {
  const url = LINK.exec(reply)?.[0]
  if (url) return { state: 'connected', url }
  return /remote control on/i.test(reply) ? { state: 'connected' } : undefined
}

export interface RemoteRun {
  readonly done: Promise<unknown>
  interrupt(): Promise<void>
}

export interface AcpRemoteDeps {
  sessions: AcpSessions
  profile: AgyProfile
  liveRun(sessionId: string): RemoteRun | undefined
  openRequest(facts: RemoteOpenFacts): Promise<OpenRequest>
  commandMs?: number | undefined
}

export class AcpRemote implements SessionRemotePort {
  private readonly entries = new Map<string, RemoteSyncStatus>()
  private readonly starting = new Map<string, Promise<void>>()
  private readonly listed = new Map<string, boolean>()
  private readonly statusListeners = new Set<(sessionId: string, status: RemoteSyncStatus) => void>()
  private readonly foreignListeners = new Set<(turn: ForeignSessionTurn) => boolean>()

  public constructor(private readonly deps: AcpRemoteDeps) {}

  public status(sessionId: string): RemoteSyncStatus {
    return this.offered(sessionId) ? (this.entries.get(sessionId) ?? OFF) : UNSUPPORTED
  }

  public heard(sessionId: string, update: SessionUpdate): void {
    if (update.sessionUpdate !== 'available_commands_update') return
    const was = this.offered(sessionId)
    this.listed.set(sessionId, update.availableCommands.some((c) => c.name.replace(/^\//, '') === REMOTE_COMMAND))
    if (this.offered(sessionId) !== was) this.emit(sessionId, this.status(sessionId))
  }

  public ready(sessionId: string): Promise<void> {
    return this.starting.get(sessionId) ?? Promise.resolve()
  }

  public async start(facts: RemoteOpenFacts): Promise<RemoteSyncStatus> {
    const id = facts.sessionId
    const now = this.status(id)
    if (now.reason === 'engine-unsupported' || now.state === 'connecting' || now.state === 'connected') return now
    this.set(id, CONNECTING)
    for (let run = this.deps.liveRun(id); run; run = this.deps.liveRun(id)) await run.done
    if (!this.pending(id)) return this.status(id)
    const gate = this.open(facts)
    this.starting.set(id, gate)
    try {
      await gate
    } finally {
      this.starting.delete(id)
    }
    return this.status(id)
  }

  public async stop(sessionId: string): Promise<RemoteSyncStatus> {
    if (!this.entries.has(sessionId)) return this.status(sessionId)
    this.entries.delete(sessionId)
    this.unshare(this.deps.sessions.current(sessionId))
    this.emit(sessionId, OFF)
    await this.starting.get(sessionId)
    await this.deps.liveRun(sessionId)?.interrupt()
    await this.deps.sessions.drop(sessionId, 'remote off')
    return OFF
  }

  public onStatus(listener: (sessionId: string, status: RemoteSyncStatus) => void): () => void {
    this.statusListeners.add(listener)
    return () => void this.statusListeners.delete(listener)
  }

  public onForeignTurn(listener: (turn: ForeignSessionTurn) => boolean): () => void {
    this.foreignListeners.add(listener)
    return () => void this.foreignListeners.delete(listener)
  }

  public closed(sessionId: string): void {
    if (this.starting.has(sessionId)) return
    const entry = this.entries.get(sessionId)
    if (entry?.state !== 'connecting' && entry?.state !== 'connected') return
    this.entries.delete(sessionId)
    this.emit(sessionId, STOPPED)
  }

  public forget(sessionId: string): void {
    this.entries.delete(sessionId)
    this.listed.delete(sessionId)
  }

  public dispose(): void {
    this.entries.clear()
    this.listed.clear()
  }

  private offered(sessionId: string): boolean {
    return this.deps.profile.remote.command && this.listed.get(sessionId) !== false
  }

  private pending(sessionId: string): boolean {
    return this.entries.get(sessionId)?.state === 'connecting'
  }

  private async open(facts: RemoteOpenFacts): Promise<void> {
    const id = facts.sessionId
    const { sessions } = this.deps
    let session: AcpSession | undefined
    try {
      session = await sessions.open(id, agyConversationId(facts.resume), await this.deps.openRequest(facts))
      if (!this.pending(id)) return
      if (!this.offered(id)) {
        this.entries.delete(id)
        sessions.idle(id)
        return this.emit(id, UNSUPPORTED)
      }
      sessions.share(id)
      const connected = replyStatus(await remoteCommand(session, '/remote-control on', this.deps.commandMs))
      if (!connected) throw new Error('agy did not turn remote control on')
      if (!this.pending(id)) return
      session.stray = new StrayTurn(() => this.foreign(id))
      sessions.idle(id)
      this.set(id, connected)
    } catch (err) {
      log.warn(`phone control not on: ${err instanceof Error ? err.message : String(err)}`)
      if (session) await sessions.drop(id, 'remote refused')
      if (this.pending(id)) this.set(id, REFUSED)
    }
  }

  private unshare(session: AcpSession | undefined): void {
    session?.stray?.reject()
    if (session) session.stray = undefined
  }

  private foreign(sessionId: string): boolean {
    const turn = { sessionId, turnId: randomUUID() }
    return [...this.foreignListeners].some((listener) => listener(turn))
  }

  private set(sessionId: string, status: RemoteSyncStatus): void {
    this.entries.set(sessionId, status)
    this.emit(sessionId, status)
  }

  private emit(sessionId: string, status: RemoteSyncStatus): void {
    for (const listener of this.statusListeners) listener(sessionId, status)
  }
}
