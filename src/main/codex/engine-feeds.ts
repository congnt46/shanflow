// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AccountGate } from './account'
import { CodexAccountSignIn } from './account-sign-in'
import { CodexAuthCheck } from './auth-check'
import { CodexAvailability, type DownloadOffer } from './availability'
import { DeniedActions } from './denied-actions'
import { CodexLimitHistory, type LimitHistoryStore } from './limit-history'
import type { AuthCheckDeps, AuthMonitor, EngineFeed, McpRosterFeed, ServerAccess } from './m3-seams'
import { CodexApps } from './mcp/apps'
import { CodexMcpConfig } from './mcp/config-write'
import { CodexMcpRoster } from './mcp/roster'
import { CodexRateLimits } from './rate-limits'
import type { ServerNotification } from './server/protocol/ServerNotification'

export type EngineFeedDeps = Omit<AuthCheckDeps, 'readAccount'> & {
  limitHistory?: LimitHistoryStore | undefined
  download?: DownloadOffer | undefined
}

export class EngineFeeds implements EngineFeed {
  public readonly auth: AuthMonitor
  public readonly account: AccountGate
  public readonly limits: CodexRateLimits
  public readonly denials: DeniedActions
  public readonly mcp: McpRosterFeed
  public readonly signIn: CodexAccountSignIn
  private readonly extra: EngineFeed[] = []

  public constructor(deps: EngineFeedDeps) {
    const access: ServerAccess = { current: () => deps.current(), ensure: () => deps.ensure() }
    const auth = new CodexAuthCheck({ ...deps, readAccount: (handle) => this.account.read(handle.rpc, handle.generation) }, new CodexAvailability(Date.now, deps.download))
    this.auth = auth
    this.account = new AccountGate(auth)
    this.limits = new CodexRateLimits(access, Date.now, deps.limitHistory && new CodexLimitHistory(deps.limitHistory))
    this.denials = new DeniedActions(access)
    const apps = new CodexApps({ ensure: access.ensure, account: (handle) => this.account.read(handle.rpc, handle.generation) })
    this.mcp = new CodexMcpRoster({ access, apps, config: new CodexMcpConfig(access) })
    this.auth.onChange((auth) => this.limits.accountChanged(auth))
    this.signIn = new CodexAccountSignIn(access, () => {
      auth.loginReplaced()
      this.account.invalidate()
      return this.auth.reread()
    })
  }

  public add(feed: EngineFeed): void {
    this.extra.push(feed)
  }

  public observe(n: ServerNotification, generation: number): void {
    for (const feed of this.feeds()) feed.observe(n, generation)
  }

  public serverExited(generation: number): void {
    for (const feed of this.feeds()) feed.serverExited(generation)
  }

  private feeds(): EngineFeed[] {
    return [this.auth, this.limits, this.denials, this.mcp, this.signIn, ...this.extra]
  }
}
