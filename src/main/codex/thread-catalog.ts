// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { realpath } from 'node:fs/promises'
import { codexAgentSessionId, codexModelId } from '@shared/codex'
import type { ExternalSession } from '../ports'
import type { Thread } from './server/protocol/v2/Thread'
import type { ThreadListResponse } from './server/protocol/v2/ThreadListResponse'
import type { RpcConnection } from './server/rpc'

export type CatalogReach = (mayStart: boolean) => RpcConnection | undefined | Promise<RpcConnection>

const PAGE = 100
const TITLE_CHARS = 60

export class CodexThreadCatalog {
  public constructor(private readonly reach: CatalogReach) {}

  public async list(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null> {
    const rpc = await this.reach(opts.mayStart)
    if (!rpc) return null
    const cwd = [...new Set([projectPath, await realpath(projectPath).catch(() => projectPath)])]
    const live = await this.pages(rpc, cwd, false)
    const shelved = await this.pages(rpc, cwd, true)
    return [...live.map(toExternal), ...shelved.map((t) => ({ ...toExternal(t), archived: true }))]
  }

  private async pages(rpc: RpcConnection, cwd: string[], archived: boolean): Promise<Thread[]> {
    const threads: Thread[] = []
    let cursor: string | null = null
    do {
      const page: ThreadListResponse = await rpc.request('thread/list', { cwd, sourceKinds: [], archived, limit: PAGE, cursor })
      threads.push(...page.data)
      cursor = page.data.length ? page.nextCursor : null
    } while (cursor !== null)
    return threads.filter(isTopLevel)
  }
}

function isTopLevel(t: Thread): boolean {
  return !t.ephemeral && t.parentThreadId === null && !(typeof t.source === 'object' && 'subAgent' in t.source)
}

function toExternal(t: Thread): ExternalSession {
  return {
    agentSessionId: codexAgentSessionId(t.id),
    title: t.name ?? t.preview.slice(0, TITLE_CHARS),
    createdAt: t.createdAt * 1000,
    lastActiveAt: t.updatedAt * 1000,
    renamed: t.name !== null,
    engine: 'codex',
    ...(t.model !== null && { model: codexModelId(t.model) })
  }
}
