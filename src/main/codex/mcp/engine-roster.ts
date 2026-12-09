// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexThreadId, isCodexAgentSessionId } from '@shared/codex'
import type { McpAuthOutcome, McpRoster, McpRosterRead } from '@shared/protocol'
import type { EngineMcpRoster } from '../../ports'
import type { McpRosterFeed } from '../m3-seams'
import type { CodexAppFacts } from './apps'
import type { McpToggleTarget } from './config-write'
import type { CodexMcpRosterView } from './roster'
import { codexMcpRoster } from './roster-view'
import type { CodexMcpSignIn } from './sign-in'

const threadOf = (agentSessionId: string | undefined): string | undefined =>
  agentSessionId !== undefined && isCodexAgentSessionId(agentSessionId) ? codexThreadId(agentSessionId) : undefined
const keyOf = (cwd: string, threadId: string | undefined): string => `${threadId ?? ''}\n${cwd}`

export class CodexEngineMcpRoster implements EngineMcpRoster {
  private readonly apps = new Map<string, ReadonlyMap<string, CodexAppFacts>>()

  public constructor(private readonly feed: McpRosterFeed, private readonly signer: Pick<CodexMcpSignIn, 'server' | 'app'>) {
    feed.onChange((view) => this.learn(view))
  }

  public async roster(cwd: string, agentSessionId?: string, read?: McpRosterRead): Promise<McpRoster> {
    return codexMcpRoster(await this.feed.read(cwd, threadOf(agentSessionId), read))
  }

  public onChange(listener: () => void): () => void {
    return this.feed.onChange(() => listener())
  }

  public setEnabled(cwd: string, name: string, enabled: boolean, agentSessionId?: string): Promise<void> {
    const threadId = threadOf(agentSessionId)
    const app = this.appOf(cwd, threadId, name)
    const target: McpToggleTarget = app === undefined ? { server: name } : { app: app.id }
    return this.feed.setEnabled(cwd, target, enabled, threadId)
  }

  public signIn(cwd: string, name: string, agentSessionId?: string): Promise<McpAuthOutcome> {
    const app = this.appOf(cwd, threadOf(agentSessionId), name)
    return app === undefined ? this.signer.server(name) : this.signer.app(app)
  }

  private learn(view: CodexMcpRosterView): void {
    const servers = new Set(view.servers.map((s) => s.name))
    const apps = view.apps?.state === 'ready' ? view.apps.apps.filter((a) => !servers.has(a.name)) : []
    this.apps.set(keyOf(view.cwd, view.threadId), new Map(apps.map((a) => [a.name, a])))
  }

  private appOf(cwd: string, threadId: string | undefined, name: string): CodexAppFacts | undefined {
    return (this.apps.get(keyOf(cwd, threadId)) ?? this.apps.get(keyOf(cwd, undefined)))?.get(name)
  }
}
