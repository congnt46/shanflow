// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAuth, EngineBinaryInfo, EngineBinarySource, EngineDownload, EngineState } from '@shared/protocol'
import { logger } from '../platform/logger'
import { planLabel, rejectsLogin, stateOf } from './auth-facts'
import type { BinarySource } from './env'
import { downloadUsable, type CodexUnavailableError } from './errors'
import { CODEX_TESTED_MAX, supportedVersionsLabel, versionSkew } from './version'
import type { AccountRead } from './m3-seams'
import type { PlanType } from './server/protocol/PlanType'
import type { CodexServerHandle } from './server/supervisor'

type AccountFacts = Pick<EngineAuth, 'account' | 'plan' | 'email'>

export type DownloadOffer = Pick<EngineDownload, 'version' | 'bytes'>

export type DownloadState = Pick<EngineDownload, 'received' | 'installing' | 'error' | 'errorDetail'>

const NO_ACCOUNT: AccountFacts = { account: undefined, plan: undefined, email: undefined }
const BINARY_STATES: ReadonlySet<EngineState> = new Set(['missing', 'unsupported', 'cant-start'])

const log = logger('codex/availability')

const engineSource = (source: BinarySource | undefined): EngineBinarySource =>
  source === undefined || source === 'override' ? 'env' : source

const binaryInfo = (path: string, version: string, source: BinarySource | undefined): EngineBinaryInfo => ({
  path,
  version,
  source: engineSource(source),
  testedMax: CODEX_TESTED_MAX,
  skew: versionSkew(version)
})

const newsOf = (a: EngineAuth): string => {
  const { checkedAt: _when, binary, ...facts } = a
  return JSON.stringify([facts.state, facts.account, facts.plan, facts.email, facts.detail, facts.restartPending, facts.modelCount, facts.download, binary])
}

export class CodexAvailability {
  private auth: EngineAuth
  private known = false
  private rejectedGeneration = 0
  private readonly listeners = new Set<(auth: EngineAuth) => void>()

  public constructor(
    private readonly now: () => number = Date.now,
    offer?: DownloadOffer
  ) {
    const download = offer && { version: offer.version, bytes: offer.bytes }
    this.auth = { engine: 'codex', state: 'unknown', checkedAt: now(), supportedVersions: supportedVersionsLabel(), modelCount: 0, download }
  }

  public snapshot(): EngineAuth {
    return this.auth
  }

  public checked(): boolean {
    return this.known
  }

  public onChange(listener: (auth: EngineAuth) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  public binaryReady(handle: CodexServerHandle): void {
    const { binary: path, version, source } = handle
    const binary = path === undefined ? undefined : binaryInfo(path, version, source)
    const state = BINARY_STATES.has(this.auth.state) ? 'unknown' : this.auth.state
    const download = this.auth.download && { ...this.auth.download, usable: undefined }
    this.write({ binary, state, detail: state === this.auth.state ? this.auth.detail : undefined, download })
  }

  public unavailable(err: CodexUnavailableError): void {
    const state = stateOf(err)
    if (state === 'signed-out') return this.account({ kind: 'signed-out' }, this.rejectedGeneration)
    this.known = true
    const download = this.auth.download && { ...this.auth.download, usable: downloadUsable(err) }
    this.write({ state, detail: unavailableDetail(err), binary: foundBinary(err), download })
  }

  public account(read: AccountRead, generation: number): void {
    this.known = true
    const stillRejected = this.auth.state === 'rejected' && generation <= this.rejectedGeneration
    if (read.kind === 'unknown') {
      if (!stillRejected) this.write({ state: 'unknown', detail: undefined, ...NO_ACCOUNT })
      return
    }
    if (read.kind === 'signed-out') return this.write({ state: 'signed-out', detail: undefined, ...NO_ACCOUNT })
    const facts: AccountFacts = { account: read.account, plan: read.plan, email: read.email }
    this.write({ state: stillRejected ? 'rejected' : 'ready', detail: undefined, ...facts })
  }

  public rejected(generation: number): void {
    if (!rejectsLogin(this.auth.account)) {
      log.warn(`a 401 on a ${this.auth.account ?? 'unknown'} account: Codex's own login can't fix it, so the state holds`)
      return
    }
    this.known = true
    this.rejectedGeneration = generation
    this.write({ state: 'rejected', detail: undefined })
  }

  public loginReplaced(): void {
    this.rejectedGeneration = 0
  }

  public plan(planType: PlanType | null): void {
    if (planType !== null) this.write({ plan: planLabel(planType) })
  }

  public download(state: DownloadState): void {
    const current = this.auth.download
    if (!current) return
    if (state.received !== undefined && current.received !== undefined && percent(state.received, current) === percent(current.received, current)) return
    this.write({ download: { version: current.version, bytes: current.bytes, usable: current.usable, ...state } })
  }

  public catalog(modelCount: number): void {
    this.write({ modelCount })
  }

  public restartPending(on: boolean): void {
    this.write({ restartPending: on ? true : undefined })
  }

  private write(patch: Partial<EngineAuth>): void {
    const next: EngineAuth = { ...this.auth, ...patch, checkedAt: this.now() }
    const changed = newsOf(next) !== newsOf(this.auth)
    this.auth = next
    if (!changed) return
    for (const listener of [...this.listeners]) listener(next)
  }
}

const percent = (received: number, d: EngineDownload): number => Math.floor((received * 100) / d.bytes)

function unavailableDetail(err: CodexUnavailableError): string | undefined {
  return err.reason === 'not-found' ? err.found?.path : err.detail
}

function foundBinary(err: CodexUnavailableError): EngineBinaryInfo | undefined {
  if (!err.found || (err.reason !== 'version' && err.reason !== 'not-found')) return undefined
  return binaryInfo(err.found.path, err.reason === 'version' ? err.detail : '', err.found.source)
}
