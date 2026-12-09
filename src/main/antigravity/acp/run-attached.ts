// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { HistoryCache } from '../history-cache'
import type { PromptLedger } from '../ledger'
import { promptItems } from '../../transcript'
import type { AcpListener } from './acp-session'
import { lastUserBase } from './compact'
import type { AcpNormalizer } from './normalize'
import type { Live } from './run-deps'
import type { RunParts } from './run-hosts'
import type { SessionUpdate } from './wire/types'

export const ATTACHED_QUIET_MS = 30_000

export interface AttachedHost {
  readonly sessionId: string
  readonly anchor: string
  readonly normalizer: AcpNormalizer
  readonly ledger: PromptLedger
  readonly cache: HistoryCache
  readonly quietMs: number
  cid(): string
  startedAt(): number
  live: Live
  emit(e: AgentEvent): void
  done(): void
}

const SPEAKS: ReadonlySet<SessionUpdate['sessionUpdate']> = new Set(['agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'tool_call_update'])

export class AttachedTurn {
  private prompt: string | undefined = ''
  private spoke = false
  private readonly open = new Set<string>()
  private requests = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  public constructor(private readonly host: AttachedHost) {}

  public listener(base: AcpListener): AcpListener {
    this.quiet()
    return {
      update: (u) => this.update(u, base),
      request: async (req, signal) => {
        this.requests++
        this.quiet()
        try {
          return await base.request(req, signal)
        } finally {
          this.requests--
          this.quiet()
        }
      },
      closed: (why) => base.closed(why)
    }
  }

  public close(): void {
    clearTimeout(this.timer)
    this.opening()
  }

  private update(u: SessionUpdate, base: AcpListener): void {
    this.quiet()
    if (u.sessionUpdate === 'user_message_chunk') {
      if (this.prompt !== undefined && u.content.type === 'text') this.prompt += u.content.text
      return
    }
    this.opening()
    base.update(u)
    this.track(u)
    if (u.sessionUpdate === 'usage_update' && this.settled()) queueMicrotask(() => this.host.done())
  }

  private track(u: SessionUpdate): void {
    if (SPEAKS.has(u.sessionUpdate)) this.spoke = true
    if (u.sessionUpdate !== 'tool_call' && u.sessionUpdate !== 'tool_call_update') return
    if (u.status === 'completed' || u.status === 'failed') this.open.delete(u.toolCallId)
    else if (u.sessionUpdate === 'tool_call' || u.status) this.open.add(u.toolCallId)
  }

  private settled(): boolean {
    return this.spoke && this.open.size === 0 && this.requests === 0
  }

  private opening(): void {
    const text = this.prompt
    if (text === undefined) return
    this.prompt = undefined
    const { host } = this
    if (!text) {
      const base = lastUserBase(host.cache.get(host.cid()) ?? [], host.ledger)
      if (base) host.normalizer.continueFrom(base)
      return
    }
    host.live.pipeline.user(text)
    const { anchor } = host
    for (const item of promptItems(text, [], { id: anchor, at: { at: host.startedAt() }, anchor })) host.emit({ type: 'sync.prompt', sessionId: host.sessionId, item })
  }

  private quiet(): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.requests === 0 && this.open.size === 0) this.host.done()
      else this.quiet()
    }, this.host.quietMs)
    this.timer.unref?.()
  }
}

export function attachedTurn(r: RunParts, live: Live, anchor: string, startedAt: number): AttachedTurn {
  const { deps, params, normalizer, ledger } = r
  const quietMs = deps.attachedQuietMs ?? ATTACHED_QUIET_MS
  return new AttachedTurn({ sessionId: params.sessionId, anchor, normalizer, ledger, cache: deps.cache, quietMs, live, cid: () => r.cid(), startedAt: () => startedAt, emit: (e) => r.emit(e), done: () => r.end({ end: 'completed' }) })
}
