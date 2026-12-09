// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAccountKind } from '@shared/protocol'
import { logger } from '../../platform/logger'
import { isRecord } from '../approval-facts'
import type { AccountRead, ServerAccess } from '../m3-seams'
import type { ServerNotification } from '../server/protocol/ServerNotification'
import type { AppsListResponse } from '../server/protocol/v2/AppsListResponse'
import { RpcError, SERVER_GONE } from '../server/rpc'
import type { CodexServerHandle } from '../server/supervisor'

export interface CodexAppFacts { id: string; name: string; description?: string; enabled: boolean; accessible: boolean; installUrl?: string }
export type CodexAppsState =
  | { state: 'ready'; apps: CodexAppFacts[] }
  | { state: 'unavailable'; reason: string }
  | { state: 'needs-chatgpt-login'; account: Exclude<EngineAccountKind, 'chatgpt' | 'google'> }

export interface AppsDeps extends Pick<ServerAccess, 'ensure'> {
  account(handle: CodexServerHandle): Promise<AccountRead>
}

const PINNED = ['id', 'name', 'description', 'logoUrl', 'logoUrlDark', 'iconAssets', 'iconDarkAssets', 'distributionChannel', 'branding', 'appMetadata', 'labels', 'installUrl', 'isAccessible', 'isEnabled', 'pluginDisplayNames']
const MAX_PAGES = 20
const log = logger('codex/apps')
const text = (err: unknown): string => (err instanceof Error ? err.message : String(err))

function factsOf(app: unknown): CodexAppFacts {
  if (!isRecord(app) || !PINNED.every((key) => key in app)) throw new Error('app/list: an app lacks a pinned key')
  const { id, name, description, installUrl, isEnabled, isAccessible } = app
  if (typeof id !== 'string' || typeof name !== 'string' || typeof isEnabled !== 'boolean' || typeof isAccessible !== 'boolean') throw new Error('app/list: an app of an unexpected shape')
  return { id, name, ...(typeof description === 'string' ? { description } : {}), enabled: isEnabled, accessible: isAccessible, ...(typeof installUrl === 'string' ? { installUrl } : {}) }
}

export function appsState(data: unknown): CodexAppsState {
  try {
    if (!Array.isArray(data)) throw new Error('app/list: data is not a list')
    return { state: 'ready', apps: data.map(factsOf).filter((app) => app.accessible) }
  } catch (err) {
    return { state: 'unavailable', reason: text(err) }
  }
}

export class CodexApps {
  private held: CodexAppsState | undefined
  private reading: Promise<CodexAppsState> | undefined

  public constructor(private readonly deps: AppsDeps) {}

  public async read(served: boolean, forceRefetch = false): Promise<CodexAppsState | undefined> {
    const handle = await this.deps.ensure()
    const account = await this.deps.account(handle).catch((err: unknown): AccountRead => ({ kind: 'unknown', error: text(err) }))
    if (account.kind === 'signed-in' && account.account !== 'chatgpt') return { state: 'needs-chatgpt-login', account: account.account }
    if (!served) return undefined
    if (forceRefetch) return this.listed(handle, true)
    return this.held ?? (this.reading ??= this.listed(handle, false).finally(() => (this.reading = undefined)))
  }

  public get current(): CodexAppsState | undefined {
    return this.held
  }

  public updated(n: ServerNotification): CodexAppsState | undefined {
    if (n.method !== 'app/list/updated') return undefined
    this.held = appsState(n.params.data)
    return this.held
  }

  public serverExited(): void {
    this.held = undefined
  }

  private async listed(handle: CodexServerHandle, forceRefetch: boolean): Promise<CodexAppsState> {
    let gone = false
    const state = await this.pages(handle, forceRefetch).catch((err: unknown): CodexAppsState => {
      gone = err instanceof RpcError && err.code === SERVER_GONE
      return { state: 'unavailable', reason: text(err) }
    })
    if (state.state === 'unavailable') (gone ? log.info : log.warn)(`ChatGPT apps unavailable: ${state.reason}`)
    else this.held = state
    return state
  }

  private async pages(handle: CodexServerHandle, forceRefetch: boolean): Promise<CodexAppsState> {
    const data: unknown[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const reply: AppsListResponse = await handle.rpc.request('app/list', { cursor, ...(forceRefetch ? { forceRefetch } : {}) })
      data.push(...(Array.isArray(reply.data) ? reply.data : [null]))
      cursor = reply.nextCursor
      if (cursor === null) return appsState(data)
    }
    throw new Error(`app/list: more than ${MAX_PAGES} pages`)
  }
}
