// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import type { AcpListener } from './acp-session'
import type { AcpReverseHandler, AcpReverseRequest } from './wire/connection'
import type { SessionUpdate } from './wire/types'

const log = logger('antigravity/acp-stray')

const TURN_KINDS: ReadonlySet<SessionUpdate['sessionUpdate']> = new Set(['user_message_chunk', 'agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'tool_call_update', 'plan'])

type Held = { update: SessionUpdate } | { req: AcpReverseRequest; signal: AbortSignal; resolve: (answer: unknown) => void; reject: (err: unknown) => void }

export const cancelledAnswer = (req: AcpReverseRequest): unknown =>
  req.method === 'session/request_permission' ? { outcome: { outcome: 'cancelled' } } : { action: 'cancel' }

export class StrayTurn {
  private held: Held[] | undefined

  public constructor(private readonly start: () => boolean) {}

  public update(update: SessionUpdate): void {
    if (!this.held && (!TURN_KINDS.has(update.sessionUpdate) || !this.raise())) return
    this.held!.push({ update })
  }

  public readonly request: AcpReverseHandler = (req, signal) => {
    if (!this.held && !this.raise()) return Promise.resolve(cancelledAnswer(req))
    return new Promise((resolve, reject) => this.held!.push({ req, signal, resolve, reject }))
  }

  public flush(listener: AcpListener): void {
    for (const h of this.take()) {
      if ('update' in h) listener.update(h.update)
      else listener.request(h.req, h.signal).then(h.resolve, h.reject)
    }
  }

  public reject(): void {
    for (const h of this.take()) if ('req' in h) h.resolve(cancelledAnswer(h.req))
  }

  private raise(): boolean {
    this.held = []
    try {
      if (this.start()) return true
    } catch (err) {
      log.warn(`phone turn did not attach: ${err instanceof Error ? err.message : String(err)}`)
    }
    this.held = undefined
    return false
  }

  private take(): Held[] {
    const held = this.held ?? []
    this.held = undefined
    return held
  }
}
