// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpRosterRead } from '@shared/protocol'
import { BROWSER_SERVER, CODEX_BUS_SERVER, COMPUTER_SERVER, TERMINAL_SERVER } from '../../app-mcp-names'
import { logger } from '../../platform/logger'
import { isRecord } from '../approval-facts'
import { classifyRpcError } from '../errors'
import type { EngineFeed, ServerAccess } from '../m3-seams'
import type { ServerNotification } from '../server/protocol/ServerNotification'
import type { ConfigReadResponse } from '../server/protocol/v2/ConfigReadResponse'
import type { McpServerStatus } from '../server/protocol/v2/McpServerStatus'
import type { RpcConnection } from '../server/rpc'
import type { CodexApps, CodexAppsState } from './apps'
import type { CodexMcpConfig, McpToggleTarget } from './config-write'
import { displayUrl } from './display-url'
import { PendingToggles } from './pending-toggles'
import { originOf, serverTables, statusOf, type CodexMcpOrigin, type CodexMcpStatus, type StartupPush } from './status-map'

export interface CodexMcpFacts { name: string; origin: CodexMcpOrigin; transport: 'stdio' | 'http' | 'unknown'; status: CodexMcpStatus; error?: string; enabled: boolean; switchable: boolean; tools: string[]; plugin?: string }

export type CodexMcpRuns = { command: string; args?: string[] } | { url: string }

export interface CodexMcpRosterView { cwd: string; threadId?: string; servers: CodexMcpFacts[]; runs: Record<string, CodexMcpRuns>; apps?: CodexAppsState; configOnly?: true }
export interface RosterDeps { access: ServerAccess; apps: CodexApps; config: CodexMcpConfig }
interface Snapshot { cwd: string; threadId?: string | undefined; config: ConfigReadResponse; listed: McpServerStatus[]; apps?: CodexAppsState; configOnly?: true; at: number }

const APPS_SERVER = 'codex_apps'
const HIDDEN: ReadonlySet<string> = new Set([CODEX_BUS_SERVER, BROWSER_SERVER, TERMINAL_SERVER, COMPUTER_SERVER, APPS_SERVER])
const MAX_PAGES = 20
const log = logger('codex/mcp-roster')

function transportOf(row: McpServerStatus | undefined, table: unknown): CodexMcpFacts['transport'] {
  if (row?.httpOrigin || (isRecord(table) && 'url' in table)) return 'http'
  return row || (isRecord(table) && 'command' in table) ? 'stdio' : 'unknown'
}

function runsOf(table: unknown): CodexMcpRuns | undefined {
  if (!isRecord(table)) return undefined
  if (typeof table.url === 'string') {
    const url = displayUrl(table.url)
    return url === undefined ? undefined : { url }
  }
  if (typeof table.command !== 'string') return undefined
  const args = Array.isArray(table.args) ? table.args.filter((a): a is string => typeof a === 'string') : []
  return args.length ? { command: table.command, args } : { command: table.command }
}

function tablesOf(snap: Snapshot): Record<string, unknown> {
  const project = Object.assign({}, ...(snap.config.layers ?? []).filter((l) => l.name.type === 'project').reverse().map((l) => serverTables(l.config))) as Record<string, unknown>
  return { ...project, ...serverTables(snap.config.config) }
}

function runsByName(tables: Record<string, unknown>, servers: CodexMcpFacts[]): Record<string, CodexMcpRuns> {
  const runs: Record<string, CodexMcpRuns> = {}
  for (const { name } of servers) {
    const found = runsOf(tables[name])
    if (found) runs[name] = found
  }
  return runs
}

function factsOf(snap: Snapshot, pushes: ReadonlyMap<string, StartupPush> | undefined): CodexMcpFacts[] {
  const layers = snap.config.layers ?? []
  const tables = tablesOf(snap)
  const names = new Set([...snap.listed.map((s) => s.name), ...Object.keys(tables)])
  return [...names].filter((name) => !HIDDEN.has(name)).map((name) => {
    const row = snap.listed.find((s) => s.name === name)
    const origin = row?.pluginId ? 'plugin' : originOf(layers, name)
    const enabled = !(isRecord(tables[name]) && tables[name].enabled === false)
    const reading = !enabled ? { status: 'disabled' as const } : origin === 'project' && !row ? { status: 'unknown' as const } : statusOf(row, pushes?.get(name))
    const plugin = row?.pluginId ? { plugin: row.pluginId } : {}
    return { name, origin, transport: transportOf(row, tables[name]), ...reading, enabled, switchable: origin === 'user', tools: Object.keys(row?.tools ?? {}), ...plugin }
  })
}

async function listPages(rpc: RpcConnection, threadId: string | undefined): Promise<McpServerStatus[]> {
  const rows: McpServerStatus[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const reply: { data: McpServerStatus[]; nextCursor: string | null } = await rpc.request('mcpServerStatus/list', { cursor, detail: 'toolsAndAuthOnly', ...(threadId ? { threadId } : {}) })
    rows.push(...reply.data)
    if ((cursor = reply.nextCursor) === null) return rows
  }
  throw new Error(`mcpServerStatus/list: more than ${MAX_PAGES} pages`)
}

async function listEach(rpc: RpcConnection, threadId: string, names: string[]): Promise<McpServerStatus[]> {
  const rows: McpServerStatus[] = []
  for (const serverName of names) {
    const reply: { data: McpServerStatus[] } = await rpc.request('mcpServerStatus/list', { cursor: null, detail: 'toolsAndAuthOnly', threadId, serverName })
    if (reply.data.some((s) => s.name !== serverName)) return reply.data
    rows.push(...reply.data)
  }
  return rows
}

const keyOf = (cwd: string, threadId: string | undefined): string => `${threadId ?? ''}\n${cwd}`

function flipped(view: CodexMcpRosterView, target: McpToggleTarget, enabled: boolean): CodexMcpRosterView {
  if ('server' in target) return { ...view, servers: view.servers.map((s) => (s.name === target.server ? { ...s, enabled, status: enabled ? 'not-running' : 'disabled' } : s)) }
  if (view.apps?.state !== 'ready') return view
  return { ...view, apps: { state: 'ready', apps: view.apps.apps.map((a) => (a.id === target.app ? { ...a, enabled } : a)) } }
}

function refusal(view: CodexMcpRosterView, target: McpToggleTarget): string | undefined {
  if (!('server' in target)) return view.apps?.state === 'ready' && view.apps.apps.some((a) => a.id === target.app) ? undefined : `the app ${target.app} has no switch: it isn't in this roster`
  const row = view.servers.find((s) => s.name === target.server)
  if (row?.switchable) return undefined
  if (!row) return `${target.server} has no switch: it isn't in this roster`
  return `${row.name} has no switch: it is defined in ${row.origin === 'project' ? "this project's" : 'a'} Codex config the app doesn't write`
}

export class CodexMcpRoster implements EngineFeed {
  private readonly pushes = new Map<string, Map<string, StartupPush>>()
  private readonly listeners = new Set<(view: CodexMcpRosterView) => void>()
  private readonly shown = new Map<string, Snapshot>()
  private readonly listing = new Map<string, Promise<Snapshot>>()
  private readonly toggles = new PendingToggles()
  private fetches = 0

  public constructor(private readonly deps: RosterDeps) {}

  public async read(cwd: string, threadId?: string, read?: McpRosterRead): Promise<CodexMcpRosterView> {
    const held = read === 'cached' ? this.held(cwd, threadId) : undefined
    return this.view(held ?? (await this.listed(cwd, threadId)))
  }

  public async setEnabled(cwd: string, target: McpToggleTarget, enabled: boolean, threadId?: string): Promise<void> {
    const snap = this.shown.get(keyOf(cwd, threadId)) ?? (await this.fetch(cwd, threadId))
    const key = keyOf(snap.cwd, snap.threadId)
    const refused = refusal(this.view(snap), target)
    if (refused) throw new Error(refused)
    const toggle = this.toggles.hold(key, target, enabled)
    this.emit(this.view(snap))
    try {
      await this.deps.config.setEnabled(target, enabled)
      toggle.after = this.fetches
    } catch (err) {
      this.toggles.drop(key, toggle)
      this.emit(this.view(this.shown.get(key) ?? snap))
      throw err
    } finally {
      await this.fetch(cwd, threadId).catch((err: unknown) => log.warn(`roster re-fetch after a toggle failed: ${err instanceof Error ? err.message : String(err)}`))
    }
  }

  public refreshApps(): Promise<CodexAppsState | undefined> {
    return this.deps.apps.read(true, true)
  }

  public heldApps(): CodexAppsState | undefined {
    return this.deps.apps.current
  }

  public onChange(listener: (view: CodexMcpRosterView) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  public observe(n: ServerNotification): void {
    const apps = this.deps.apps.updated(n)
    if (apps) for (const snap of this.shown.values()) if (snap.apps?.state !== 'needs-chatgpt-login') this.show({ ...snap, apps })
    if (n.method === 'thread/closed') this.closed(n.params.threadId)
    if (n.method !== 'mcpServer/startupStatus/updated' || n.params.threadId === null) return
    const { threadId, name, status, error, failureReason } = n.params
    this.pushes.set(threadId, (this.pushes.get(threadId) ?? new Map<string, StartupPush>()).set(name, { status, error, failureReason }))
    for (const snap of this.shown.values()) if (snap.threadId === threadId) this.show(snap)
  }

  public serverExited(): void {
    this.pushes.clear()
    this.shown.clear()
    this.toggles.clear()
    this.deps.apps.serverExited()
  }

  private listed(cwd: string, threadId: string | undefined): Promise<Snapshot> {
    const key = keyOf(cwd, threadId)
    const running = this.listing.get(key)
    if (running) return running
    const servers = new Promise<Snapshot>((resolve, reject) => void this.fetch(cwd, threadId, resolve).then(resolve, reject))
    const done = (): void => void this.listing.delete(key)
    this.listing.set(key, servers)
    servers.then(done, done)
    return servers
  }

  private list(rpc: RpcConnection, threadId: string | undefined): Promise<Pick<Snapshot, 'listed' | 'threadId' | 'configOnly'>> {
    const loaded = threadId === undefined ? undefined : this.pushes.get(threadId)
    return (loaded && threadId ? listEach(rpc, threadId, [...loaded.keys()]) : listPages(rpc, threadId)).then((listed) => ({ listed, threadId }), (err: unknown) => {
      if (threadId === undefined || classifyRpcError(err) !== 'not-found') throw err
      return listPages(rpc, undefined).then((listed) => ({ listed, threadId: undefined }))
    }).catch((err: unknown) => {
      log.warn(`mcpServerStatus/list failed, the roster shows the config only: ${err instanceof Error ? err.message : String(err)}`)
      return { listed: [], threadId, configOnly: true as const }
    })
  }

  private async fetch(cwd: string, threadId: string | undefined, onServers?: (snap: Snapshot) => void): Promise<Snapshot> {
    const at = ++this.fetches
    const { rpc } = await this.deps.access.ensure()
    const [config, shown] = await Promise.all([rpc.request('config/read', { cwd, includeLayers: true }), this.list(rpc, threadId)])
    const key = keyOf(cwd, shown.threadId)
    const held = this.shown.get(key)
    const served = shown.listed.some((s) => s.name === APPS_SERVER)
    const heldApps = held?.apps ?? (served ? this.deps.apps.current : undefined)
    const early: Snapshot = { cwd, config, ...shown, ...(heldApps ? { apps: heldApps } : {}), at }
    if (!held || held.at < at) this.show(early)
    onServers?.(held && held.at > at ? held : early)
    const apps = await this.deps.apps.read(served)
    const snap: Snapshot = { cwd, config, ...shown, ...(apps ? { apps } : {}), at }
    const newer = this.shown.get(key)
    if (newer && newer.at > at) return newer
    const pending = this.toggles.of(key).length
    this.toggles.settled(key, at)
    if (apps !== early.apps || this.toggles.of(key).length < pending) this.show(snap)
    return snap
  }

  private held(cwd: string, threadId: string | undefined): Snapshot | undefined {
    const own = this.shown.get(keyOf(cwd, threadId))
    if (own || threadId === undefined || this.pushes.has(threadId)) return own
    return this.shown.get(keyOf(cwd, undefined))
  }

  private closed(threadId: string): void {
    this.pushes.delete(threadId)
    for (const [key, snap] of this.shown) if (snap.threadId === threadId) {
      this.shown.delete(key)
      this.toggles.forget(key)
    }
  }

  private show(snap: Snapshot): void {
    this.shown.set(keyOf(snap.cwd, snap.threadId), snap)
    this.emit(this.view(snap))
  }

  private view(snap: Snapshot): CodexMcpRosterView {
    const servers = factsOf(snap, snap.threadId === undefined ? undefined : this.pushes.get(snap.threadId))
    const runs = runsByName(tablesOf(snap), servers)
    const view = { cwd: snap.cwd, ...(snap.threadId ? { threadId: snap.threadId } : {}), servers, runs, ...(snap.apps ? { apps: snap.apps } : {}), ...(snap.configOnly ? { configOnly: snap.configOnly } : {}) }
    return this.toggles.of(keyOf(snap.cwd, snap.threadId)).reduce((v, t) => flipped(v, t.target, t.enabled), view)
  }

  private emit(view: CodexMcpRosterView): void {
    for (const listener of [...this.listeners]) listener(view)
  }
}
