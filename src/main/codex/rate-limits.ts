// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth, EngineLimits, EngineLimitWindow, PlanUsageSample } from '@shared/protocol'
import { logger } from '../platform/logger'
import { IDLE_SHUTDOWN_MS } from './idle-shutdown'
import type { CodexLimitHistory } from './limit-history'
import type { RateLimitFeed, ServerAccess } from './m3-seams'
import { limitKey, mergeSnapshot, readSnapshots, toEngineLimits, walledWindows } from './rate-limit-windows'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { GetAccountRateLimitsResponse } from './server/protocol/v2/GetAccountRateLimitsResponse'
import type { RateLimitSnapshot } from './server/protocol/v2/RateLimitSnapshot'
import type { Turn } from './server/protocol/v2/Turn'
import { RpcError } from './server/rpc'
import type { CodexServerHandle } from './server/supervisor'

const READ_TTL_MS = 15_000
const READ_REFUSED = -32600
const READ_PARAMS = { excludeResetCreditDetails: true }

const log = logger('codex/rate-limits')

export class CodexRateLimits implements RateLimitFeed {
  private readonly listeners = new Set<(limits: EngineLimits) => void>()
  private readonly wallListeners = new Set<(windows: EngineLimitWindow[]) => void>()
  private snapshots: Record<string, RateLimitSnapshot> = {}
  private ordinaryUsageAllowed: boolean | null = null
  private readAtMs: number | undefined
  private seenAtMs: number | undefined
  private epoch = 0
  private refusedGeneration: number | undefined
  private reading: Promise<EngineLimits | null> | undefined
  private shown: EngineLimits | undefined
  private authKey: string | undefined
  private knownLogin: string | undefined

  public constructor(
    private readonly access: ServerAccess,
    private readonly now: () => number = Date.now,
    private readonly weekly?: CodexLimitHistory
  ) {}

  public observe(n: ServerNotification, _generation: number): void {
    if (n.method === 'account/rateLimits/updated') this.merge(n.params.rateLimits)
    else if (n.method === 'account/updated') this.unlatch()
    else if (n.method === 'turn/completed' && hitPlanWall(n.params.turn)) this.walled()
  }

  public serverExited(_generation: number): void {
    this.unlatch()
  }

  public current(): EngineLimits | null {
    return toEngineLimits(this.snapshots, this.ordinaryUsageAllowed, this.now())
  }

  public read(): Promise<EngineLimits | null> {
    if (this.isFresh() || this.heldWhileDown()) return Promise.resolve(this.current())
    if (this.reading) return this.reading
    const reading = this.refresh().finally(() => {
      if (this.reading === reading) this.reading = undefined
    })
    this.reading = reading
    return reading
  }

  public history(): PlanUsageSample[] {
    return this.weekly?.samples() ?? []
  }

  public onChange(listener: (limits: EngineLimits) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  public onWall(listener: (windows: EngineLimitWindow[]) => void): () => void {
    this.wallListeners.add(listener)
    return () => this.wallListeners.delete(listener)
  }

  public accountChanged(auth: EngineAuth): void {
    const key = `${auth.account ?? ''}:${auth.state}`
    if (key !== this.authKey) this.unlatch()
    this.authKey = key
    if (auth.account === undefined) return
    const login = [auth.account, auth.plan, auth.email].join(':')
    const known = this.knownLogin
    this.knownLogin = login
    if (known !== undefined && known !== login) this.forget()
  }

  private async refresh(epoch = this.epoch): Promise<EngineLimits | null> {
    try {
      const handle = await this.access.ensure()
      return handle.generation === this.refusedGeneration ? null : await this.readFrom(handle, epoch)
    } catch (err) {
      log.info(`account/rateLimits/read failed: ${err instanceof Error ? err.message : String(err)}`)
      return this.current()
    }
  }

  private async readFrom(handle: CodexServerHandle, epoch: number): Promise<EngineLimits | null> {
    try {
      const reply = await handle.rpc.request('account/rateLimits/read', READ_PARAMS)
      if (epoch === this.epoch) this.replace(reply)
      return this.current()
    } catch (err) {
      if (!(err instanceof RpcError) || err.code !== READ_REFUSED) throw err
      if (epoch !== this.epoch) return null
      this.refusedGeneration = handle.generation
      this.readAtMs = undefined
      this.seenAtMs = this.now()
      return null
    }
  }

  private replace(reply: GetAccountRateLimitsResponse): void {
    this.snapshots = readSnapshots(reply)
    this.ordinaryUsageAllowed = reply.ordinaryUsageAllowed
    this.readAtMs = this.now()
    this.seenAtMs = this.readAtMs
    this.publish()
  }

  private walled(): void {
    const windows = walledWindows(this.snapshots, this.now())
    for (const listener of this.wallListeners) listener(windows)
    void this.refresh()
  }

  private merge(snapshot: RateLimitSnapshot): void {
    const key = limitKey(snapshot)
    this.snapshots[key] = mergeSnapshot(this.snapshots[key], snapshot)
    this.seenAtMs = this.now()
    this.publish()
  }

  private publish(): void {
    const limits = this.current()
    if (limits) this.weekly?.record(limits)
    if (!limits || isSameView(limits, this.shown)) return
    this.shown = limits
    this.emit(limits)
  }

  private emit(limits: EngineLimits): void {
    for (const listener of this.listeners) listener(limits)
  }

  private isFresh(): boolean {
    return this.readAtMs !== undefined && this.now() - this.readAtMs < READ_TTL_MS
  }

  private heldWhileDown(): boolean {
    return !this.access.current() && this.seenAtMs !== undefined && this.now() - this.seenAtMs < IDLE_SHUTDOWN_MS
  }

  private unlatch(): void {
    this.refusedGeneration = undefined
    this.readAtMs = undefined
  }

  private forget(): void {
    this.epoch++
    this.reading = undefined
    this.seenAtMs = undefined
    this.snapshots = {}
    this.ordinaryUsageAllowed = null
    this.unlatch()
    this.weekly?.clear()
    if (this.shown === undefined) return
    this.shown = undefined
    this.emit({ engine: 'codex', windows: [], at: this.now() })
  }
}

const hitPlanWall = (turn: Turn): boolean => turn.status === 'failed' && turn.error?.codexErrorInfo === 'usageLimitExceeded'

const isSameView = (a: EngineLimits, b: EngineLimits | undefined): boolean =>
  b !== undefined && a.reached === b.reached && JSON.stringify(a.windows) === JSON.stringify(b.windows)
