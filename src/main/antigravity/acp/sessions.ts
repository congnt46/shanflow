// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'node:crypto'
import { logger } from '../../platform/logger'
import type { ProcessTable } from '../../platform/process-table'
import type { HistoryCache } from '../history-cache'
import { AcpSession, type AcpSessionInit, type Meta } from './acp-session'
import type { AgyProfile } from './agy-profile'
import { withCapabilities } from './agy-profile'
import { acpEnv, AcpProcess, AGY_ACP_ARGV, type LadderTimings, type SpawnAgy } from './process'
import type { AcpConversation, AcpMeta, AcpRecordStore } from './record'
import { applySettings, openAcpSession, takesDirectories, type OpenRequest } from './session-open'
import { killPid, STOP_TIMINGS, sweepSurvivors, type KillPid, type StopTimings } from './stop'
import type { InitializeParams, SessionUpdate } from './wire/types'

const IDLE_MS = 10 * 60_000
const MAX_LIVE = 4
const log = logger('antigravity/acp-sessions')

export type { OpenRequest, SessionSettings } from './session-open'
export { AcpSession, type AcpListener, type AcpSessionInit } from './acp-session'

export interface AcpSessionsDeps {
  spawn: SpawnAgy
  env: NodeJS.ProcessEnv
  table: ProcessTable
  clientInfo: InitializeParams['clientInfo']
  profile: AgyProfile
  record: AcpRecordStore
  cache: Pick<HistoryCache, 'closed'>
  observe?: ((sessionId: string, update: SessionUpdate) => void) | undefined
  closed?: ((sessionId: string) => void) | undefined
  idleMs?: number | undefined
  maxLive?: number | undefined
  ladder?: LadderTimings | undefined
  timings?: StopTimings | undefined
  kill?: KillPid | undefined
}

export const fingerprintOf = (req: Pick<OpenRequest, 'cwd' | 'dirs' | 'specs'>): string =>
  createHash('sha256').update(JSON.stringify([req.cwd, req.dirs, req.specs])).digest('hex')

export class AcpSessions {
  private readonly live = new Map<string, AcpSession>()
  private readonly closing = new Set<Promise<void>>()

  public constructor(private readonly deps: AcpSessionsDeps) {}

  public current(sessionId: string): AcpSession | undefined {
    return this.live.get(sessionId)
  }

  public get active(): boolean {
    return this.live.size > 0 || this.closing.size > 0
  }

  public async open(sessionId: string, cid: string, req: OpenRequest): Promise<AcpSession> {
    const fingerprint = fingerprintOf(req)
    const current = this.live.get(sessionId)
    if (current?.cid === cid && current.fingerprint === fingerprint && current.process.alive) {
      await applySettings(current.conn, current.acpSessionId, current.modes, req)
      this.running(sessionId)
      return current
    }
    if (current) await this.drop(sessionId, 'reopen')
    await this.makeRoom()
    return this.start(sessionId, cid, req, fingerprint)
  }

  public running(sessionId: string): void {
    const s = this.live.get(sessionId)
    if (!s) return
    clearTimeout(s.timer)
    s.running = true
    s.usedAt = Date.now()
  }

  public idle(sessionId: string): void {
    const s = this.live.get(sessionId)
    if (!s) return
    s.running = false
    s.usedAt = Date.now()
    clearTimeout(s.timer)
    if (s.shared) return
    s.timer = setTimeout(() => void this.drop(sessionId, 'idle'), this.deps.idleMs ?? IDLE_MS)
    s.timer.unref?.()
  }

  public share(sessionId: string): void {
    const s = this.live.get(sessionId)
    if (!s) return
    s.shared = true
    clearTimeout(s.timer)
  }

  public forget(sessionId: string): AcpSession | undefined {
    const s = this.live.get(sessionId)
    if (!s) return undefined
    clearTimeout(s.timer)
    s.detach()
    this.live.delete(sessionId)
    this.deps.cache.closed(s.cid)
    this.deps.closed?.(sessionId)
    return s
  }

  public drop(sessionId: string, why = 'dropped'): Promise<void> {
    const s = this.forget(sessionId)
    if (!s) return Promise.resolve()
    const closing = this.shutdown(s, why).finally(() => this.closing.delete(closing))
    this.closing.add(closing)
    return closing
  }

  public dropIdle(why: string): void {
    for (const [id, s] of this.live) if (!s.running) void this.drop(id, why)
  }

  public async dispose(): Promise<void> {
    for (const id of [...this.live.keys()]) void this.drop(id, 'dispose')
    await Promise.all([...this.closing])
  }

  private async shutdown(s: AcpSession, why: string): Promise<void> {
    try {
      await sweepSurvivors(s, this.deps.timings ?? STOP_TIMINGS, this.deps.kill ?? killPid)
      await s.process.stop()
    } catch (err) {
      log.warn(`close (${why}) failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private async makeRoom(): Promise<void> {
    const idle = [...this.live.entries()].filter(([, s]) => !s.running && !s.shared).sort((a, b) => a[1].usedAt - b[1].usedAt)
    const over = this.live.size - (this.deps.maxLive ?? MAX_LIVE) + 1
    await Promise.all(idle.slice(0, Math.max(0, over)).map(([id]) => this.drop(id, 'lru')))
  }

  private async start(sessionId: string, cid: string, req: OpenRequest, fingerprint: string): Promise<AcpSession> {
    const conv = this.deps.record.load(cid)
    let proc = await this.spawn(sessionId, req, [])
    const profile = withCapabilities(this.deps.profile, proc.conn.caps)
    if (req.dirs.length && !takesDirectories(proc.conn)) {
      await proc.stop()
      proc = await this.spawn(sessionId, req, req.dirs)
    }
    try {
      const opened = await openAcpSession(proc.conn, profile, conv.meta, req)
      return this.register(sessionId, { cid, process: proc, profile, fingerprint, steps: conv.steps, record: this.deps.record, ...opened, meta: metaOf(conv, opened.acpSessionId, req) })
    } catch (err) {
      void proc.stop()
      throw err
    }
  }

  private register(sessionId: string, init: AcpSessionInit): AcpSession {
    const session = new AcpSession(init)
    const { conn } = session
    conn.onUpdate((_, update) => session.dispatch(update))
    conn.onRequest(session.request)
    conn.onClose((why) => {
      session.lost(why)
      if (this.live.get(sessionId) === session) this.forget(sessionId)
    })
    this.live.set(sessionId, session)
    session.saveMeta({})
    return session
  }

  private async spawn(sessionId: string, req: OpenRequest, argvDirs: string[]): Promise<AcpProcess> {
    const argv = [...AGY_ACP_ARGV, ...argvDirs.flatMap((d) => ['--add-dir', d])]
    const { table, clientInfo, ladder } = this.deps
    const proc = await AcpProcess.open(this.deps.spawn, { argv, env: acpEnv(this.deps.env), cwd: req.cwd }, { table, clientInfo, label: sessionId.slice(0, 8), ...(ladder ? { ladder } : {}) })
    proc.conn.onUpdate((_, update) => this.deps.observe?.(sessionId, update))
    return proc
  }
}

function metaOf(conv: AcpConversation, acpSessionId: string, req: OpenRequest): Meta {
  const { k: _k, ...kept }: Partial<AcpMeta> = conv.meta ?? {}
  return { ...kept, acpSessionId, cwd: req.cwd, dirs: req.dirs, nextIndex: conv.nextIndex }
}
